import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as loginPost } from '@/app/api/v1/auth/login/route';
import {
  GET as messagesGet,
  POST as messagesPost,
} from '@/app/api/v1/conversations/[conversationPublicId]/messages/route';
import { DELETE as conversationDelete } from '@/app/api/v1/conversations/[conversationPublicId]/route';
import { POST as directConversationPost } from '@/app/api/v1/conversations/direct/route';
import { POST as pinResetConfirmPost } from '@/app/api/v1/e2ee/backup/reset/confirm/route';
import { POST as pinResetRequestPost } from '@/app/api/v1/e2ee/backup/reset/request/route';
import { GET as e2eeBackupGet, PUT as e2eeBackupPut } from '@/app/api/v1/e2ee/backup/route';
import { POST as e2eeDevicesPost } from '@/app/api/v1/e2ee/devices/route';
import { GET as e2eeUserKeysGet } from '@/app/api/v1/e2ee/users/[userPublicId]/keys/route';
import { DELETE as messageDeleteForMe } from '@/app/api/v1/messages/[messagePublicId]/for-me/route';
import { PATCH as messageEditPatch } from '@/app/api/v1/messages/[messagePublicId]/route';
import { POST as blockUserPost } from '@/app/api/v1/social/blocks/[userPublicId]/route';
import { POST as followPost } from '@/app/api/v1/social/follow/[userPublicId]/route';
import { GET as userProfileByHandleGet } from '@/app/api/v1/users/[handle]/route';
import { resolvePinSyncState } from '@/components/messages/chat-store-context';
import { getEnv } from '@/core/config/env';
import { generatePublicId, generateUuidV7 } from '@/core/crypto/id';
import { hashPassword } from '@/core/crypto/password';
import { closeDatabasePool, getDb, withRlsContext } from '@/core/db';
import { auditLogs, authIdentities, userE2eeDevices, users } from '@/core/db/schema';
import type { EmailMessage, EmailProvider } from '@/core/email';
import {
  InMemoryRealtimeAdapter,
  resetRealtimeProviderForTesting,
  setRealtimeProviderForTesting,
} from '@/core/realtime';
import {
  CHAT_RATE_LIMITS,
  LoginBruteForceGuard,
  RateLimiter,
  RedisPinResetOtpStore,
  closeRedisClient,
  getRedisClient,
} from '@/core/redis';
import { AuditLogService } from '@/core/security/audit-log.service';
import { CSRF_HEADER_NAME } from '@/core/security/csrf';
import {
  clearMemoryKeystoreForTesting,
  createPinProtectedKeyBackup,
  decryptDirectMessage,
  encryptDirectMessage,
  getOrCreatePrimaryDeviceKeyMaterial,
  listLocalDeviceKeyMaterials,
  reEncryptEditedDirectMessage,
  reEncryptPinProtectedKeyBackup,
  restorePinProtectedKeyBackup,
  saveDeviceKeyMaterial,
} from '@/lib/e2ee';
import {
  AuthRepository,
  AuthService,
  SessionService,
  resetAuthServiceForTesting,
  resetSessionServiceForTesting,
  setAuthServiceForTesting,
  setSessionServiceForTesting,
} from '@/modules/auth';
import {
  ChatRepository,
  ChatService,
  resetChatServiceForTesting,
  setChatServiceForTesting,
  type ChatMessageDto,
  type E2eeKeyBackupDto,
  type UserE2eeKeyBundleDto,
} from '@/modules/chat';
import {
  NotificationRepository,
  NotificationService,
  resetNotificationServiceForTesting,
  setNotificationServiceForTesting,
} from '@/modules/notifications';
import {
  ProfileRepository,
  ProfileService,
  resetProfileServiceForTesting,
  setProfileServiceForTesting,
} from '@/modules/profile';
import {
  SocialRepository,
  SocialService,
  resetSocialServiceForTesting,
  setSocialServiceForTesting,
} from '@/modules/social';

function getTestOrigin(): string {
  return getEnv().ALLOWED_ORIGINS[0] ?? 'http://127.0.0.1:3000';
}

let ipCounter = 210;
function nextTestIp(): string {
  ipCounter += 1;
  return `198.51.100.${(ipCounter % 200) + 20}`;
}

function makeUniqueTag(prefix: string): string {
  return `${prefix}_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 6)}`;
}

class CapturingEmailProvider implements EmailProvider {
  public readonly provider = 'memory' as const;
  public readonly sent: EmailMessage[] = [];
  async send(message: EmailMessage): Promise<void> {
    this.sent.push(message);
  }
}

interface CookieJar {
  at?: string;
  rt?: string;
  csrf?: string;
}

function extractCookies(response: Response, previous: CookieJar = {}): CookieJar {
  const next: CookieJar = { ...previous };
  for (const header of response.headers.getSetCookie()) {
    const first = header.split(';')[0] ?? '';
    const eqIdx = first.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = first.slice(0, eqIdx).trim();
    const value = first.slice(eqIdx + 1).trim();
    const isCleared = /Max-Age=0/i.test(header) || value === '';

    if (name === 'tomato_at' || name === '__Host-tomato_at') {
      next.at = isCleared ? undefined : value;
    } else if (name === 'tomato_rt' || name === '__Host-tomato_rt') {
      next.rt = isCleared ? undefined : value;
    } else if (name === 'tomato_csrf' || name === '__Host-tomato_csrf') {
      next.csrf = isCleared ? undefined : value;
    }
  }
  return next;
}

function createHeaders(
  jar: CookieJar,
  ip: string,
  options: { includeCsrf?: boolean; json?: boolean } = {},
): Record<string, string> {
  const headers: Record<string, string> = {
    origin: getTestOrigin(),
    'sec-fetch-site': 'same-origin',
    'x-forwarded-for': ip,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
  };
  const cookieParts: string[] = [];
  if (jar.at) cookieParts.push(`tomato_at=${jar.at}`);
  if (jar.rt) cookieParts.push(`tomato_rt=${jar.rt}`);
  if (jar.csrf) cookieParts.push(`tomato_csrf=${jar.csrf}`);
  if (cookieParts.length > 0) {
    headers.cookie = cookieParts.join('; ');
  }
  if (options.includeCsrf && jar.csrf) {
    headers[CSRF_HEADER_NAME] = jar.csrf;
  }
  if (options.json) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function extractOtp(email: EmailMessage): string {
  const match = email.text.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error('Không tìm thấy mã OTP 6 chữ số trong email');
  }
  return match[1];
}

interface SeededUser {
  readonly id: string;
  readonly publicId: string;
  readonly handle: string;
  readonly email: string;
  readonly ip: string;
  jar: CookieJar;
}

const createdUserIds: string[] = [];
const TEST_PASSWORD = 'TomatoPhase2_PinInt_Password!88';

async function seedAndLoginUser(prefix: string, fullName: string): Promise<SeededUser> {
  const db = getDb();
  const tag = makeUniqueTag(prefix);
  const id = generateUuidV7();
  const publicId = generatePublicId();
  const email = `${tag}@tomato.test`;
  const handle = tag.toLowerCase();
  const now = new Date();
  const hashed = await hashPassword(TEST_PASSWORD);

  await db.insert(users).values({
    id,
    publicId,
    username: handle,
    handle,
    handleNormalized: handle,
    fullName,
    bio: `Tiểu sử ${fullName}`,
    isPrivate: false,
    showActiveStatus: true,
    showReadReceipts: true,
    gender: 'other',
    dateOfBirth: '1999-06-15',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(authIdentities).values({
    id: generateUuidV7(),
    userId: id,
    provider: 'email_password',
    identifierNormalized: email,
    passwordHash: hashed.hash,
    pepperVersion: hashed.pepperVersion,
    verifiedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  createdUserIds.push(id);
  const ip = nextTestIp();
  const loginRes = await loginPost(
    new Request(`${getTestOrigin()}/api/v1/auth/login`, {
      method: 'POST',
      headers: createHeaders({}, ip, { json: true }),
      body: JSON.stringify({ email, password: TEST_PASSWORD }),
    }),
  );
  expect(loginRes.status).toBe(200);

  return {
    id,
    publicId,
    handle,
    email,
    ip,
    jar: extractCookies(loginRes),
  };
}

let emailProvider: CapturingEmailProvider;
let realtimeAdapter: InMemoryRealtimeAdapter;
let rateLimiter: RateLimiter;

beforeEach(() => {
  const redis = getRedisClient();
  rateLimiter = new RateLimiter(redis, { keyPrefix: `tomato:int:pin:${Date.now()}` });
  const otpStore = new RedisPinResetOtpStore(redis, {
    keyPrefix: `tomato:int:pinotp:${Date.now()}`,
  });
  const loginProtection = new LoginBruteForceGuard(redis, {
    keyPrefix: `tomato:int:bf:${Date.now()}`,
  });
  emailProvider = new CapturingEmailProvider();
  realtimeAdapter = new InMemoryRealtimeAdapter();
  const auditLogService = new AuditLogService();
  const authRepo = new AuthRepository();
  const sessionService = new SessionService({ repository: authRepo, rateLimiter, auditLogService });
  const authService = new AuthService({
    repository: authRepo,
    sessionService,
    rateLimiter,
    loginProtection,
    emailProvider,
    auditLogService,
  });
  const notificationService = new NotificationService({
    repository: new NotificationRepository(),
    rateLimiter,
    realtimeProvider: realtimeAdapter,
  });
  const socialService = new SocialService({
    repository: new SocialRepository(),
    rateLimiter,
    auditLogService,
    notificationService,
  });
  const profileService = new ProfileService({
    repository: new ProfileRepository(),
    socialRepository: new SocialRepository(),
    rateLimiter,
    auditLogService,
  });
  const chatService = new ChatService({
    repository: new ChatRepository(),
    rateLimiter,
    realtimeProvider: realtimeAdapter,
    notificationService,
    pinResetOtpStore: otpStore,
    emailProvider,
    auditLogService,
  });

  setRealtimeProviderForTesting(realtimeAdapter);
  setSessionServiceForTesting(sessionService);
  setAuthServiceForTesting(authService);
  setNotificationServiceForTesting(notificationService);
  setSocialServiceForTesting(socialService);
  setProfileServiceForTesting(profileService);
  setChatServiceForTesting(chatService);
  clearMemoryKeystoreForTesting();
});

afterAll(async () => {
  resetChatServiceForTesting();
  resetProfileServiceForTesting();
  resetSocialServiceForTesting();
  resetNotificationServiceForTesting();
  resetAuthServiceForTesting();
  resetSessionServiceForTesting();
  resetRealtimeProviderForTesting();
  clearMemoryKeystoreForTesting();

  if (createdUserIds.length > 0) {
    await getDb().delete(users).where(inArray(users.id, createdUserIds));
  }
  await closeRedisClient();
  await closeDatabasePool();
});

describe('Integration: Chia sẻ liên kết trang cá nhân (Chặn 2 chiều 404) & Trọn vòng đời Mã PIN 6 số + RLS + Redis', () => {
  it('A chặn B -> B truy cập trực tiếp liên kết chia sẻ /api/v1/users/[handle] trả 404 sạch, không lộ hồ sơ', async () => {
    const origin = getTestOrigin();
    const alice = await seedAndLoginUser('share_a', 'Alice Share');
    const bob = await seedAndLoginUser('share_b', 'Bob Share');

    // Before blocking: Bob can view Alice's profile.
    const okRes = await userProfileByHandleGet(
      new Request(`${origin}/api/v1/users/${alice.handle}`, {
        headers: createHeaders(bob.jar, bob.ip),
      }),
      { params: Promise.resolve({ handle: alice.handle }) },
    );
    expect(okRes.status).toBe(200);

    // Alice blocks Bob.
    const blockRes = await blockUserPost(
      new Request(`${origin}/api/v1/social/blocks/${bob.publicId}`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true }),
      }),
      { params: Promise.resolve({ userPublicId: bob.publicId }) },
    );
    expect(blockRes.status).toBe(200);

    // Bob directly opens Alice's `/u/[handle]` link -> clean 404.
    const blockedRes1 = await userProfileByHandleGet(
      new Request(`${origin}/api/v1/users/${alice.handle}`, {
        headers: createHeaders(bob.jar, bob.ip),
      }),
      { params: Promise.resolve({ handle: alice.handle }) },
    );
    expect(blockedRes1.status).toBe(404);
    expect(await blockedRes1.text()).not.toContain('Alice Share');

    // Reverse direction: Alice opening Bob's link also returns a clean 404 (bidirectional block).
    const blockedRes2 = await userProfileByHandleGet(
      new Request(`${origin}/api/v1/users/${bob.handle}`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ handle: bob.handle }) },
    );
    expect(blockedRes2.status).toBe(404);
  });

  it('Trọn vòng đời Mã PIN (Tạo -> Gửi/Sửa/Xóa M10 -> Trình duyệt mới khôi phục -> Đổi PIN -> Quên PIN Email OTP) kèm kiểm chứng PostgreSQL RLS', async () => {
    const origin = getTestOrigin();
    const alice = await seedAndLoginUser('pin_a', 'Alice PIN');
    const bob = await seedAndLoginUser('pin_b', 'Bob PIN');

    // Mutual follow so messages land in the Primary inbox.
    const f1 = await followPost(
      new Request(`${origin}/api/v1/social/follow/${bob.publicId}`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true }),
      }),
      { params: Promise.resolve({ userPublicId: bob.publicId }) },
    );
    expect(f1.status).toBe(200);
    const f2 = await followPost(
      new Request(`${origin}/api/v1/social/follow/${alice.publicId}`, {
        method: 'POST',
        headers: createHeaders(bob.jar, bob.ip, { includeCsrf: true }),
      }),
      { params: Promise.resolve({ userPublicId: alice.publicId }) },
    );
    expect(f2.status).toBe(200);

    // 1. Both Alice and Bob set up the required 6-digit PIN (atomically saves backup and registers sync key `is_sync_key = true`).
    const aliceInitialPin = await createPinProtectedKeyBackup({
      userPublicId: alice.publicId,
      pin: '123456',
      persistLocally: true,
    });
    const alicePrimary1 = await getOrCreatePrimaryDeviceKeyMaterial(alice.publicId);

    const alicePutBackup = await e2eeBackupPut(
      new Request(`${origin}/api/v1/e2ee/backup`, {
        method: 'PUT',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          ...aliceInitialPin.backup,
          ...aliceInitialPin.publicRegistration,
        }),
      }),
    );
    expect(alicePutBackup.status).toBe(200);

    await e2eeDevicesPost(
      new Request(`${origin}/api/v1/e2ee/devices`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          identityPublicKeyJwk: alicePrimary1.identityPublicKeyJwk,
          signingPublicKeyJwk: alicePrimary1.signingPublicKeyJwk,
          keyFingerprint: alicePrimary1.keyFingerprint,
          deviceLabel: 'Trình duyệt A1',
        }),
      }),
    );

    clearMemoryKeystoreForTesting();
    const bobInitialPin = await createPinProtectedKeyBackup({
      userPublicId: bob.publicId,
      pin: '654321',
      persistLocally: true,
    });
    const bobPrimary1 = await getOrCreatePrimaryDeviceKeyMaterial(bob.publicId);
    const bobPutBackup = await e2eeBackupPut(
      new Request(`${origin}/api/v1/e2ee/backup`, {
        method: 'PUT',
        headers: createHeaders(bob.jar, bob.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          ...bobInitialPin.backup,
          ...bobInitialPin.publicRegistration,
        }),
      }),
    );
    expect(bobPutBackup.status).toBe(200);
    await e2eeDevicesPost(
      new Request(`${origin}/api/v1/e2ee/devices`, {
        method: 'POST',
        headers: createHeaders(bob.jar, bob.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          identityPublicKeyJwk: bobPrimary1.identityPublicKeyJwk,
          signingPublicKeyJwk: bobPrimary1.signingPublicKeyJwk,
          keyFingerprint: bobPrimary1.keyFingerprint,
          deviceLabel: 'Trình duyệt B1',
        }),
      }),
    );

    // 2. Register 11 additional browsers for Alice (> 10 devices) to verify the Sync Key is NEVER evicted or revoked.
    for (let i = 0; i < 11; i += 1) {
      clearMemoryKeystoreForTesting();
      const extraMat = await getOrCreatePrimaryDeviceKeyMaterial(`alice-extra-${i}`);
      const regExtra = await e2eeDevicesPost(
        new Request(`${origin}/api/v1/e2ee/devices`, {
          method: 'POST',
          headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
          body: JSON.stringify({
            identityPublicKeyJwk: extraMat.identityPublicKeyJwk,
            signingPublicKeyJwk: extraMat.signingPublicKeyJwk,
            keyFingerprint: extraMat.keyFingerprint,
            deviceLabel: `Extra ${i}`,
          }),
        }),
      );
      expect(regExtra.status).toBe(200);
    }

    // Bob fetches Alice's public keys -> Alice's Sync Key MUST appear first (`devices[0].isSyncKey === true`),
    // and the auto-revoked browser A1 must be present in `historicalSigningKeys`.
    const aliceBundleForBobRes = await e2eeUserKeysGet(
      new Request(`${origin}/api/v1/e2ee/users/${alice.publicId}/keys`, {
        headers: createHeaders(bob.jar, bob.ip),
      }),
      { params: Promise.resolve({ userPublicId: alice.publicId }) },
    );
    expect(aliceBundleForBobRes.status).toBe(200);
    const aliceBundleForBob = (await aliceBundleForBobRes.json()) as UserE2eeKeyBundleDto;
    expect(aliceBundleForBob.devices[0]?.isSyncKey).toBe(true);
    expect(aliceBundleForBob.devices[0]?.keyFingerprint).toBe(
      aliceInitialPin.publicRegistration.keyFingerprint,
    );
    expect(
      aliceBundleForBob.historicalSigningKeys?.some(
        (k) => k.keyFingerprint === alicePrimary1.keyFingerprint,
      ),
    ).toBe(true);

    const bobBundleForAliceRes = await e2eeUserKeysGet(
      new Request(`${origin}/api/v1/e2ee/users/${bob.publicId}/keys`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ userPublicId: bob.publicId }) },
    );
    const bobBundleForAlice = (await bobBundleForAliceRes.json()) as UserE2eeKeyBundleDto;
    expect(bobBundleForAlice.devices[0]?.isSyncKey).toBe(true);

    // 3. Create a conversation and send 2 messages (msg 1 edited per M10, msg 2 deleted for self per M10).
    const convRes = await directConversationPost(
      new Request(`${origin}/api/v1/conversations/direct`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({ recipientPublicId: bob.publicId }),
      }),
    );
    expect(convRes.status).toBe(201);
    const { conversation } = (await convRes.json()) as { conversation: { public_id: string } };
    const convId = conversation.public_id;

    // Send msg 1 from browser A1 (auto-revoked by the 11 extra devices -> verifies historicalSigningKeys).
    const envMsg1 = await encryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: alice.publicId,
      clientMsgId: 'int_msg_1',
      plaintext: 'Nội dung gốc tin 1',
      senderDevice: alicePrimary1,
      recipientDevices: bobBundleForAlice.devices,
      senderOtherDevices: aliceBundleForBob.devices,
    });
    const send1Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convId}/messages`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          clientMsgId: 'int_msg_1',
          messageType: 'text',
          ciphertext: envMsg1.ciphertext,
          cryptoHeader: envMsg1.cryptoHeader,
        }),
      }),
      { params: Promise.resolve({ conversationPublicId: convId }) },
    );
    expect(send1Res.status).toBe(201);
    const sent1 = ((await send1Res.json()) as { message: ChatMessageDto }).message;

    // Edit msg 1 (M10).
    const editedEnv1 = await reEncryptEditedDirectMessage({
      conversationPublicId: convId,
      senderPublicId: alice.publicId,
      clientMsgId: 'int_msg_1',
      plaintext: 'Nội dung đã sửa tin 1',
      senderDevice: alicePrimary1,
      recipientDevices: bobBundleForAlice.devices,
      senderOtherDevices: aliceBundleForBob.devices,
      previousIv: envMsg1.cryptoHeader.iv,
    });
    const patch1Res = await messageEditPatch(
      new Request(`${origin}/api/v1/messages/${sent1.public_id}`, {
        method: 'PATCH',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          ciphertext: editedEnv1.ciphertext,
          cryptoHeader: editedEnv1.cryptoHeader,
        }),
      }),
      { params: Promise.resolve({ messagePublicId: sent1.public_id }) },
    );
    expect(patch1Res.status).toBe(200);

    // Send msg 2 from Bob, then Alice triggers "Delete for you" (M10).
    const envMsg2 = await encryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: bob.publicId,
      clientMsgId: 'int_msg_2',
      plaintext: 'Tin nhắn Bob gửi rồi Alice xóa 1 phía',
      senderDevice: bobPrimary1,
      recipientDevices: aliceBundleForBob.devices,
      senderOtherDevices: bobBundleForAlice.devices,
    });
    const send2Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convId}/messages`, {
        method: 'POST',
        headers: createHeaders(bob.jar, bob.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          clientMsgId: 'int_msg_2',
          messageType: 'text',
          ciphertext: envMsg2.ciphertext,
          cryptoHeader: envMsg2.cryptoHeader,
        }),
      }),
      { params: Promise.resolve({ conversationPublicId: convId }) },
    );
    expect(send2Res.status).toBe(201);
    const sent2 = ((await send2Res.json()) as { message: ChatMessageDto }).message;

    const delForMeRes = await messageDeleteForMe(
      new Request(`${origin}/api/v1/messages/${sent2.public_id}/for-me`, {
        method: 'DELETE',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true }),
      }),
      { params: Promise.resolve({ messagePublicId: sent2.public_id }) },
    );
    expect(delForMeRes.status).toBe(200);

    // 4. Simulate a NEW browser for Alice (empty IndexedDB):
    clearMemoryKeystoreForTesting();
    const aliceNewBrowser = await getOrCreatePrimaryDeviceKeyMaterial(alice.publicId);
    await e2eeDevicesPost(
      new Request(`${origin}/api/v1/e2ee/devices`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          identityPublicKeyJwk: aliceNewBrowser.identityPublicKeyJwk,
          signingPublicKeyJwk: aliceNewBrowser.signingPublicKeyJwk,
          keyFingerprint: aliceNewBrowser.keyFingerprint,
          deviceLabel: 'Trình duyệt Mới',
        }),
      }),
    );

    // Before entering the PIN: sending msg 3 from the new browser still succeeds and wraps for the Sync Key.
    const aliceOwnKeysRes = await e2eeUserKeysGet(
      new Request(`${origin}/api/v1/e2ee/users/${alice.publicId}/keys`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ userPublicId: alice.publicId }) },
    );
    const aliceOwnBundle = (await aliceOwnKeysRes.json()) as UserE2eeKeyBundleDto;
    expect(aliceOwnBundle.hasKeyBackup).toBe(true);
    expect(resolvePinSyncState(aliceOwnBundle, false)).toBe('needs_restore');

    const envMsg3 = await encryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: alice.publicId,
      clientMsgId: 'int_msg_3',
      plaintext: 'Tin mới gửi trước khi nhập mã PIN',
      senderDevice: aliceNewBrowser,
      recipientDevices: bobBundleForAlice.devices,
      senderOtherDevices: aliceOwnBundle.devices,
    });
    const send3Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convId}/messages`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          clientMsgId: 'int_msg_3',
          messageType: 'text',
          ciphertext: envMsg3.ciphertext,
          cryptoHeader: envMsg3.cryptoHeader,
        }),
      }),
      { params: Promise.resolve({ conversationPublicId: convId }) },
    );
    expect(send3Res.status).toBe(201);

    // Enter the valid PIN `123456` on the new browser -> decrypts 100% of old and new messages,
    // while msg 2 (deleted for self in M10) remains completely hidden.
    const backupGetRes = await e2eeBackupGet(
      new Request(`${origin}/api/v1/e2ee/backup`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
    );
    const { backup: serverBackup } = (await backupGetRes.json()) as { backup: E2eeKeyBackupDto };
    const restoredMat = await restorePinProtectedKeyBackup({
      userPublicId: alice.publicId,
      pin: '123456',
      backup: serverBackup,
    });
    await saveDeviceKeyMaterial(restoredMat, 'backup');

    const msgsRes = await messagesGet(
      new Request(`${origin}/api/v1/conversations/${convId}/messages?limit=25`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ conversationPublicId: convId }) },
    );
    expect(msgsRes.status).toBe(200);
    const { items: aliceMsgs } = (await msgsRes.json()) as { items: ChatMessageDto[] };
    // Contains only msg 1 (edited) and msg 3; msg 2 (deleted for self) is completely absent.
    expect(aliceMsgs.map((m) => m.clientMsgId)).toEqual(['int_msg_1', 'int_msg_3']);

    const verificationDevices = [
      ...aliceOwnBundle.devices,
      ...(aliceOwnBundle.historicalSigningKeys ?? []).map((h) => ({
        devicePublicId: h.keyFingerprint,
        ...h,
      })),
    ];
    const aliceLocalMats = await listLocalDeviceKeyMaterials(alice.publicId);
    const dec1 = await decryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: alice.publicId,
      clientMsgId: aliceMsgs[0]!.clientMsgId,
      ciphertext: aliceMsgs[0]!.ciphertext!,
      cryptoHeader: aliceMsgs[0]!.cryptoHeader!,
      receiverKeyMaterials: aliceLocalMats,
      expectedSenderDevices: verificationDevices,
    });
    const dec3 = await decryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: alice.publicId,
      clientMsgId: aliceMsgs[1]!.clientMsgId,
      ciphertext: aliceMsgs[1]!.ciphertext!,
      cryptoHeader: aliceMsgs[1]!.cryptoHeader!,
      receiverKeyMaterials: aliceLocalMats,
      expectedSenderDevices: verificationDevices,
    });
    expect(dec1.text).toBe('Nội dung đã sửa tin 1');
    expect(dec3.text).toBe('Tin mới gửi trước khi nhập mã PIN');

    // 5. Change PIN (no email needed: `123456` -> `777888`) -> version bumps to 2, browser C restores with `777888` and decrypts 100% of old messages.
    const changed = await reEncryptPinProtectedKeyBackup({
      userPublicId: alice.publicId,
      currentPin: '123456',
      newPin: '777888',
      backup: serverBackup,
      persistLocally: false,
    });
    const changePutRes = await e2eeBackupPut(
      new Request(`${origin}/api/v1/e2ee/backup`, {
        method: 'PUT',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          ...changed.backup,
          ...changed.publicRegistration,
        }),
      }),
    );
    expect(changePutRes.status).toBe(200);
    const { backup: backupV2 } = (await changePutRes.json()) as { backup: E2eeKeyBackupDto };
    expect(backupV2.version).toBe(2);
    expect(backupV2.keyFingerprint).toBe(serverBackup.keyFingerprint);

    // Simulate browser C: restore with new PIN `777888` -> still reads msg 1 sent before the PIN change.
    clearMemoryKeystoreForTesting();
    const restoredV2 = await restorePinProtectedKeyBackup({
      userPublicId: alice.publicId,
      pin: '777888',
      backup: backupV2,
    });
    const dec1OnBrowserC = await decryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: alice.publicId,
      clientMsgId: aliceMsgs[0]!.clientMsgId,
      ciphertext: aliceMsgs[0]!.ciphertext!,
      cryptoHeader: aliceMsgs[0]!.cryptoHeader!,
      receiverKeyMaterials: [restoredV2],
      expectedSenderDevices: verificationDevices,
    });
    expect(dec1OnBrowserC.text).toBe('Nội dung đã sửa tin 1');

    // 6. Forgot PIN flow via Email OTP backed by real Redis:
    const resetReq1 = await pinResetRequestPost(
      new Request(`${origin}/api/v1/e2ee/backup/reset/request`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: '{}',
      }),
    );
    expect(resetReq1.status).toBe(200);
    const resetReqBody1 = (await resetReq1.json()) as {
      maskedEmail: string;
      resendAfterSeconds: number;
    };
    expect(resetReqBody1.maskedEmail).toMatch(/^[a-z0-9]\*\*\*@tomato\.test$/);
    expect(resetReqBody1.resendAfterSeconds).toBe(60);

    // 60s cooldown blocks immediate resend (429).
    const immediateResend = await pinResetRequestPost(
      new Request(`${origin}/api/v1/e2ee/backup/reset/request`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: '{}',
      }),
    );
    expect(immediateResend.status).toBe(429);

    const otp1 = extractOtp(emailProvider.sent[emailProvider.sent.length - 1]!);
    const resetKeypack = await createPinProtectedKeyBackup({
      userPublicId: alice.publicId,
      pin: '998877',
      persistLocally: false,
    });

    // 5 wrong OTP attempts -> Redis automatically invalidates the OTP.
    const badOtp = otp1 === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const failConfirm = await pinResetConfirmPost(
        new Request(`${origin}/api/v1/e2ee/backup/reset/confirm`, {
          method: 'POST',
          headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
          body: JSON.stringify({
            otpCode: badOtp,
            encryptedKeyBlob: resetKeypack.backup.encryptedKeyBlob,
            kdfSalt: resetKeypack.backup.kdfSalt,
            kdfParams: resetKeypack.backup.kdfParams,
            iv: resetKeypack.backup.iv,
            keyFingerprint: resetKeypack.backup.keyFingerprint,
            identityPublicKeyJwk: resetKeypack.publicRegistration.identityPublicKeyJwk,
            signingPublicKeyJwk: resetKeypack.publicRegistration.signingPublicKeyJwk,
            deviceLabel: resetKeypack.publicRegistration.deviceLabel,
          }),
        }),
      );
      expect(failConfirm.status).toBe(400);
    }

    // Clear cooldown to request a second OTP and verify successfully.
    await rateLimiter.reset(
      `chat:e2ee:pin-reset:request:cooldown:user:${alice.id}`,
      CHAT_RATE_LIMITS.pinResetRequestCooldown,
    );
    const resetReq2 = await pinResetRequestPost(
      new Request(`${origin}/api/v1/e2ee/backup/reset/request`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: '{}',
      }),
    );
    expect(resetReq2.status).toBe(200);
    const otp2 = extractOtp(emailProvider.sent[emailProvider.sent.length - 1]!);

    const confirmOk = await pinResetConfirmPost(
      new Request(`${origin}/api/v1/e2ee/backup/reset/confirm`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          otpCode: otp2,
          encryptedKeyBlob: resetKeypack.backup.encryptedKeyBlob,
          kdfSalt: resetKeypack.backup.kdfSalt,
          kdfParams: resetKeypack.backup.kdfParams,
          iv: resetKeypack.backup.iv,
          keyFingerprint: resetKeypack.backup.keyFingerprint,
          identityPublicKeyJwk: resetKeypack.publicRegistration.identityPublicKeyJwk,
          signingPublicKeyJwk: resetKeypack.publicRegistration.signingPublicKeyJwk,
          deviceLabel: resetKeypack.publicRegistration.deviceLabel,
        }),
      }),
    );
    expect(confirmOk.status).toBe(200);
    const confirmBody = (await confirmOk.json()) as {
      backup: E2eeKeyBackupDto;
      device: { isSyncKey: boolean; keyFingerprint: string };
    };
    expect(confirmBody.backup.version).toBe(3);
    expect(confirmBody.backup.keyFingerprint).toBe(resetKeypack.backup.keyFingerprint);
    expect(confirmBody.device.isSyncKey).toBe(true);

    // Reusing the same OTP a second time -> 400.
    const replayConfirm = await pinResetConfirmPost(
      new Request(`${origin}/api/v1/e2ee/backup/reset/confirm`, {
        method: 'POST',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          otpCode: otp2,
          encryptedKeyBlob: resetKeypack.backup.encryptedKeyBlob,
          kdfSalt: resetKeypack.backup.kdfSalt,
          kdfParams: resetKeypack.backup.kdfParams,
          iv: resetKeypack.backup.iv,
          keyFingerprint: resetKeypack.backup.keyFingerprint,
          identityPublicKeyJwk: resetKeypack.publicRegistration.identityPublicKeyJwk,
          signingPublicKeyJwk: resetKeypack.publicRegistration.signingPublicKeyJwk,
          deviceLabel: resetKeypack.publicRegistration.deviceLabel,
        }),
      }),
    );
    expect(replayConfirm.status).toBe(400);

    // Verify DB: Alice has EXACTLY 1 active Sync Key (unique partial index) and audit_logs contains no OTP/PIN.
    const activeSyncDevices = await getDb()
      .select()
      .from(userE2eeDevices)
      .where(eq(userE2eeDevices.userId, alice.id));
    const currentSyncRows = activeSyncDevices.filter((d) => d.isSyncKey && d.revokedAt === null);
    expect(currentSyncRows).toHaveLength(1);
    expect(currentSyncRows[0]?.keyFingerprint).toBe(resetKeypack.backup.keyFingerprint);

    const aliceAuditRows = await getDb()
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, alice.id));
    expect(aliceAuditRows.some((r) => r.action === 'E2EE_PIN_RESET_COMPLETED')).toBe(true);
    expect(JSON.stringify(aliceAuditRows)).not.toContain(otp2);
    expect(JSON.stringify(aliceAuditRows)).not.toContain('998877');

    // Send msg 4 after PIN reset -> browser D restores with new PIN `998877` and decrypts cleanly,
    // with `resolvePinSyncState` === 'synced' (NO repeated PIN prompt for pre-reset msg 1).
    const aliceKeysAfterResetRes = await e2eeUserKeysGet(
      new Request(`${origin}/api/v1/e2ee/users/${alice.publicId}/keys`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ userPublicId: alice.publicId }) },
    );
    const aliceKeysAfterReset = (await aliceKeysAfterResetRes.json()) as UserE2eeKeyBundleDto;
    expect(aliceKeysAfterReset.devices[0]?.keyFingerprint).toBe(resetKeypack.backup.keyFingerprint);
    expect(resolvePinSyncState(aliceKeysAfterReset, true)).toBe('synced');

    const envMsg4 = await encryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: bob.publicId,
      clientMsgId: 'int_msg_4_after_reset',
      plaintext: 'Tin mới sau khi đặt lại mã PIN',
      senderDevice: bobPrimary1,
      recipientDevices: aliceKeysAfterReset.devices,
      senderOtherDevices: bobBundleForAlice.devices,
    });
    const send4Res = await messagesPost(
      new Request(`${origin}/api/v1/conversations/${convId}/messages`, {
        method: 'POST',
        headers: createHeaders(bob.jar, bob.ip, { includeCsrf: true, json: true }),
        body: JSON.stringify({
          clientMsgId: 'int_msg_4_after_reset',
          messageType: 'text',
          ciphertext: envMsg4.ciphertext,
          cryptoHeader: envMsg4.cryptoHeader,
        }),
      }),
      { params: Promise.resolve({ conversationPublicId: convId }) },
    );
    expect(send4Res.status).toBe(201);

    clearMemoryKeystoreForTesting();
    const restoredAfterReset = await restorePinProtectedKeyBackup({
      userPublicId: alice.publicId,
      pin: '998877',
      backup: confirmBody.backup,
    });
    const dec4 = await decryptDirectMessage({
      conversationPublicId: convId,
      senderPublicId: bob.publicId,
      clientMsgId: 'int_msg_4_after_reset',
      ciphertext: envMsg4.ciphertext,
      cryptoHeader: envMsg4.cryptoHeader,
      receiverKeyMaterials: [restoredAfterReset],
    });
    expect(dec4.text).toBe('Tin mới sau khi đặt lại mã PIN');

    // Clear chat (M10) -> verify `cleared_before_seq` hides all prior messages even with the new sync key.
    const delConvRes = await conversationDelete(
      new Request(`${origin}/api/v1/conversations/${convId}`, {
        method: 'DELETE',
        headers: createHeaders(alice.jar, alice.ip, { includeCsrf: true }),
      }),
      { params: Promise.resolve({ conversationPublicId: convId }) },
    );
    expect(delConvRes.status).toBe(200);

    const afterClearMsgsRes = await messagesGet(
      new Request(`${origin}/api/v1/conversations/${convId}/messages?limit=25`, {
        headers: createHeaders(alice.jar, alice.ip),
      }),
      { params: Promise.resolve({ conversationPublicId: convId }) },
    );
    expect(afterClearMsgsRes.status).toBe(200);
    const { items: afterClearItems } = (await afterClearMsgsRes.json()) as {
      items: ChatMessageDto[];
    };
    expect(afterClearItems).toHaveLength(0);

    // Verify PostgreSQL RLS under a non-BYPASSRLS role: Bob cannot read Alice's `user_e2ee_key_backups`.
    await withRlsContext(bob.id, async (tx) => {
      await tx.execute(sql`DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tomato_rls_tester') THEN
            CREATE ROLE tomato_rls_tester NOLOGIN NOBYPASSRLS;
          END IF;
        END $$;`);
      await tx.execute(sql`GRANT USAGE ON SCHEMA public TO tomato_rls_tester`);
      await tx.execute(
        sql`GRANT SELECT ON public.user_e2ee_key_backups, public.user_e2ee_devices TO tomato_rls_tester`,
      );
      await tx.execute(sql`SET LOCAL ROLE tomato_rls_tester`);

      const leakedBackups = await tx.execute<{ user_id: string }>(
        sql`SELECT user_id FROM public.user_e2ee_key_backups WHERE user_id = ${alice.id}::uuid`,
      );
      expect(leakedBackups.rows).toHaveLength(0);

      // Bob can still read Alice's public `is_sync_key = true` key via `user_e2ee_devices`.
      const visibleSyncKey = await tx.execute<{ key_fingerprint: string }>(
        sql`SELECT key_fingerprint FROM public.user_e2ee_devices WHERE user_id = ${alice.id}::uuid AND is_sync_key = true AND revoked_at IS NULL`,
      );
      expect(visibleSyncKey.rows).toHaveLength(1);
      expect(visibleSyncKey.rows[0]?.key_fingerprint).toBe(resetKeypack.backup.keyFingerprint);
    });
  }, 45_000);
});
