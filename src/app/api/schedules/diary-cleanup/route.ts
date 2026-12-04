import { timingSafeEqual } from 'node:crypto';
import { handleSchedule } from '@vercel/schedules';

import { logger } from '@/core/logger';
import { createErrorResponse } from '@/core/security/http-response';
import { getDiaryService } from '@/modules/diary';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EXPECTED_SCHEDULE_NAME = 'diary-cleanup';

function isValidLocalCronAuthorization(request: Request): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret || configuredSecret.length < 16) {
    return false;
  }
  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  const expected = `Bearer ${configuredSecret}`;
  const a = Buffer.from(authHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  return timingSafeEqual(a, b);
}

const scheduleHandler = handleSchedule(async (metadata) => {
  if (metadata.name !== EXPECTED_SCHEDULE_NAME) {
    logger.warn(
      { component: 'diary-schedule', event: 'unexpected_schedule_name' },
      'Bỏ qua yêu cầu lịch dọn dẹp không đúng định danh',
    );
    return;
  }

  const stats = await getDiaryService().runMaintenanceCleanup();
  logger.info(
    {
      component: 'diary-schedule',
      event: 'diary_maintenance_cleanup_completed',
      deletedOutboxCount: stats.deletedOutboxCount,
      failedOutboxCount: stats.failedOutboxCount,
      deletedOrphanPendingCount: stats.deletedOrphanPendingCount,
      failedOrphanPendingCount: stats.failedOrphanPendingCount,
    },
    'Hoàn tất dọn dẹp dữ liệu ảnh nhật ký định kỳ',
  );
});

/**
 * Private Vercel Schedule endpoint (`schedule/v1beta`) draining failed outbox deletions
 * and purging abandoned pending diary uploads older than 2 hours.
 * Defense-in-depth: outside Vercel's private trigger network (`process.env.VERCEL !== '1'`),
 * rejects forged CloudEvent headers unless a valid `CRON_SECRET` Bearer token is presented.
 */
export async function POST(request: Request): Promise<Response> {
  const isVercelRuntime = process.env.VERCEL === '1';
  if (!isVercelRuntime && !isValidLocalCronAuthorization(request)) {
    return createErrorResponse({
      status: 403,
      code: 'FORBIDDEN',
      message: 'Bạn không có quyền thực hiện thao tác này.',
    });
  }

  return scheduleHandler(request);
}
