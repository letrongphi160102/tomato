import '@/core/validation/zod-config';
import { z } from 'zod';

import { extractYoutubeVideoId } from '@/core/cinema/youtube-url';
import {
  CINEMA_DANMAKU_POSITIONS,
  CINEMA_ROOM_CONTROL_MODES,
  CINEMA_ROOM_VISIBILITIES,
} from '@/core/db/schema/enums';
import type { RateLimitRule } from '@/core/redis/rate-limiter';
import { sanitizeChatPlaintext } from '@/lib/e2ee/utils';
import { CINEMA_MESSAGES } from '@/modules/cinema/cinema.messages';

export const CINEMA_MAX_PARTICIPANTS = 6;
export const CINEMA_MAX_QUEUE_ITEMS = 50;
export const CINEMA_CHAT_MAX_LENGTH = 300;
export const CINEMA_ROOM_TITLE_MAX_LENGTH = 80;
export const CINEMA_MEMBER_STALE_MS = 90_000;
export const CINEMA_IDLE_ROOM_EXPIRE_MS = 24 * 60 * 60 * 1000;
export const CINEMA_ENDED_ROOM_PURGE_MS = 24 * 60 * 60 * 1000;
export const CINEMA_CHAT_DEFAULT_LIMIT = 50;
export const CINEMA_CHAT_MAX_LIMIT = 100;

export const CINEMA_ALLOWED_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export const CINEMA_DANMAKU_COLORS = [
  '#FFFFFF',
  '#FFE066',
  '#FF7B7B',
  '#7CE8FF',
  '#9CFF9E',
  '#F5A8FF',
] as const;

export type CinemaDanmakuColor = (typeof CINEMA_DANMAKU_COLORS)[number];

export const CINEMA_REACTION_EMOJIS = [
  'laugh',
  'fire',
  'heart',
  'shock',
  'popcorn',
  'clap',
  'cry',
  'tomato',
] as const;

export type CinemaReactionEmoji = (typeof CINEMA_REACTION_EMOJIS)[number];

export const CINEMA_INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CINEMA_INVITE_CODE_LENGTH = 6;
export const CINEMA_INVITE_CODE_REGEX = /^[A-HJ-NP-Z2-9]{6}$/;

const PUBLIC_UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_VOICE_SDP_LENGTH = 32_768;
const MAX_VOICE_ICE_CANDIDATE_LENGTH = 2_048;

export const cinemaPublicIdParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(PUBLIC_UUID_V4_REGEX, CINEMA_MESSAGES.notFound);

export const cinemaInviteCodeSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase().replace(/[^A-Z0-9]/g, ''))
  .pipe(z.string().regex(CINEMA_INVITE_CODE_REGEX, CINEMA_MESSAGES.invalidInviteCode));

const youtubeUrlFieldSchema = z
  .string()
  .trim()
  .min(1, CINEMA_MESSAGES.invalidYoutubeUrl)
  .max(512, CINEMA_MESSAGES.invalidYoutubeUrl)
  .refine((val) => extractYoutubeVideoId(val) !== null, {
    message: CINEMA_MESSAGES.invalidYoutubeUrl,
  });

const sanitizedRoomTitleSchema = z
  .string()
  .transform((val) => sanitizeChatPlaintext(val).replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(1, 'Vui lòng nhập tên phòng chiếu.')
      .max(CINEMA_ROOM_TITLE_MAX_LENGTH, 'Tên phòng chiếu tối đa 80 ký tự.'),
  );

export const createCinemaRoomInputSchema = z
  .object({
    title: sanitizedRoomTitleSchema,
    visibility: z.enum(CINEMA_ROOM_VISIBILITIES).default('mutual_friends'),
    controlMode: z.enum(CINEMA_ROOM_CONTROL_MODES).default('host_only'),
    initialYoutubeUrl: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined))
      .refine((val) => val === undefined || extractYoutubeVideoId(val) !== null, {
        message: CINEMA_MESSAGES.invalidYoutubeUrl,
      }),
  })
  .strict();

export const joinCinemaByCodeInputSchema = z
  .object({
    inviteCode: cinemaInviteCodeSchema,
  })
  .strict();

export const joinCinemaRoomInputSchema = z
  .object({
    inviteCode: z
      .string()
      .trim()
      .optional()
      .transform((val) => {
        if (!val) {
          return undefined;
        }
        return val.toUpperCase().replace(/[^A-Z0-9]/g, '');
      })
      .refine((val) => val === undefined || CINEMA_INVITE_CODE_REGEX.test(val), {
        message: CINEMA_MESSAGES.invalidInviteCode,
      }),
  })
  .strict();

export const updateCinemaRoomSettingsInputSchema = z
  .object({
    title: sanitizedRoomTitleSchema.optional(),
    visibility: z.enum(CINEMA_ROOM_VISIBILITIES).optional(),
    controlMode: z.enum(CINEMA_ROOM_CONTROL_MODES).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.title !== undefined || data.visibility !== undefined || data.controlMode !== undefined,
    { message: CINEMA_MESSAGES.validationFailed },
  );

export const addCinemaQueueItemInputSchema = z
  .object({
    youtubeUrl: youtubeUrlFieldSchema,
  })
  .strict();

export const reorderCinemaQueueInputSchema = z
  .object({
    orderedItemPublicIds: z
      .array(cinemaPublicIdParamSchema)
      .min(1, CINEMA_MESSAGES.invalidQueueOrder)
      .max(CINEMA_MAX_QUEUE_ITEMS, CINEMA_MESSAGES.invalidQueueOrder)
      .refine((ids) => new Set(ids).size === ids.length, {
        message: CINEMA_MESSAGES.invalidQueueOrder,
      }),
  })
  .strict();

const playbackRateSchema = z
  .number()
  .refine(
    (value) => (CINEMA_ALLOWED_PLAYBACK_RATES as readonly number[]).includes(value),
    'Tốc độ phát không được hỗ trợ.',
  );

export const syncCinemaPlaybackInputSchema = z
  .object({
    action: z.enum([
      'play',
      'pause',
      'seek',
      'rate',
      'select_item',
      'report_duration',
      'track_ended',
    ]),
    itemPublicId: cinemaPublicIdParamSchema.optional(),
    positionSec: z.number().finite().min(0).max(86_400).optional(),
    playbackRate: playbackRateSchema.optional(),
    durationSec: z.number().int().min(1).max(86_400).optional(),
    expectedStateVersion: z.number().int().min(1).max(1_000_000_000).optional(),
  })
  .strict();

export const cinemaMessagesQuerySchema = z
  .object({
    afterSeq: z
      .string()
      .optional()
      .transform((val) => (val ? Number(val) : 0))
      .pipe(z.number().int().min(0).max(1_000_000_000)),
    limit: z
      .string()
      .optional()
      .transform((val) => (val ? Number(val) : CINEMA_CHAT_DEFAULT_LIMIT))
      .pipe(z.number().int().min(1).max(CINEMA_CHAT_MAX_LIMIT)),
  })
  .strict();

export const sendCinemaChatInputSchema = z
  .object({
    body: z
      .string()
      .transform((val) => sanitizeChatPlaintext(val).trim())
      .pipe(
        z
          .string()
          .min(1, CINEMA_MESSAGES.invalidChatBody)
          .max(CINEMA_CHAT_MAX_LENGTH, CINEMA_MESSAGES.invalidChatBody),
      ),
    flyAsDanmaku: z.boolean().default(true),
    danmakuColor: z.enum(CINEMA_DANMAKU_COLORS).default('#FFFFFF'),
    danmakuPosition: z.enum(CINEMA_DANMAKU_POSITIONS).default('scroll'),
    videoTimeSec: z.number().finite().min(0).max(86_400).nullable().optional(),
  })
  .strict();

export const sendCinemaReactionInputSchema = z
  .object({
    emoji: z.enum(CINEMA_REACTION_EMOJIS),
  })
  .strict();

export const updateCinemaVoiceStateInputSchema = z
  .object({
    voiceJoined: z.boolean(),
    voiceMuted: z.boolean().optional(),
  })
  .strict();

export const cinemaVoiceSignalPayloadSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('offer'),
      sdp: z.string().min(1).max(MAX_VOICE_SDP_LENGTH),
    })
    .strict(),
  z
    .object({
      type: z.literal('answer'),
      sdp: z.string().min(1).max(MAX_VOICE_SDP_LENGTH),
    })
    .strict(),
  z
    .object({
      type: z.literal('ice-candidate'),
      candidate: z.string().max(MAX_VOICE_ICE_CANDIDATE_LENGTH),
      sdpMid: z.string().max(64).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
      usernameFragment: z.string().max(256).nullable().optional(),
    })
    .strict(),
]);

export const sendCinemaVoiceSignalInputSchema = z
  .object({
    targetPublicId: cinemaPublicIdParamSchema,
    signal: cinemaVoiceSignalPayloadSchema,
  })
  .strict();

export const CINEMA_RATE_LIMITS = {
  createRoomByUser: { limit: 5, windowSeconds: 600, strategy: 'sliding_window' },
  joinByCodeByUser: { limit: 10, windowSeconds: 300, strategy: 'sliding_window' },
  playbackByUser: { limit: 25, windowSeconds: 10, strategy: 'sliding_window' },
  queueMutateByUser: { limit: 20, windowSeconds: 60, strategy: 'sliding_window' },
  chatByUser: { limit: 12, windowSeconds: 10, strategy: 'sliding_window' },
  reactionByUser: { limit: 18, windowSeconds: 10, strategy: 'sliding_window' },
  voiceStateByUser: { limit: 20, windowSeconds: 60, strategy: 'sliding_window' },
  voiceSignalByUser: { limit: 150, windowSeconds: 60, strategy: 'sliding_window' },
  settingsByUser: { limit: 15, windowSeconds: 60, strategy: 'sliding_window' },
  heartbeatByUser: { limit: 20, windowSeconds: 60, strategy: 'fixed_window' },
} as const satisfies Record<string, RateLimitRule>;

export type CreateCinemaRoomInput = z.infer<typeof createCinemaRoomInputSchema>;
export type JoinCinemaByCodeInput = z.infer<typeof joinCinemaByCodeInputSchema>;
export type JoinCinemaRoomInput = z.infer<typeof joinCinemaRoomInputSchema>;
export type UpdateCinemaRoomSettingsInput = z.infer<typeof updateCinemaRoomSettingsInputSchema>;
export type AddCinemaQueueItemInput = z.infer<typeof addCinemaQueueItemInputSchema>;
export type ReorderCinemaQueueInput = z.infer<typeof reorderCinemaQueueInputSchema>;
export type SyncCinemaPlaybackInput = z.infer<typeof syncCinemaPlaybackInputSchema>;
export type CinemaMessagesQuery = z.infer<typeof cinemaMessagesQuerySchema>;
export type SendCinemaChatInput = z.infer<typeof sendCinemaChatInputSchema>;
export type SendCinemaReactionInput = z.infer<typeof sendCinemaReactionInputSchema>;
export type UpdateCinemaVoiceStateInput = z.infer<typeof updateCinemaVoiceStateInputSchema>;
export type CinemaVoiceSignalPayload = z.infer<typeof cinemaVoiceSignalPayloadSchema>;
export type SendCinemaVoiceSignalInput = z.infer<typeof sendCinemaVoiceSignalInputSchema>;
