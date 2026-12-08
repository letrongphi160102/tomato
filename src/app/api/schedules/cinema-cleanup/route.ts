import { timingSafeEqual } from 'node:crypto';
import { handleSchedule } from '@vercel/schedules';

import { logger } from '@/core/logger';
import { createErrorResponse } from '@/core/security/http-response';
import { getCinemaService } from '@/modules/cinema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EXPECTED_SCHEDULE_NAME = 'cinema-cleanup';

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
      { component: 'cinema-schedule', event: 'unexpected_schedule_name' },
      'Bỏ qua yêu cầu lịch dọn dẹp phòng chiếu không đúng định danh',
    );
    return;
  }

  const stats = await getCinemaService().runMaintenanceCleanup();
  logger.info(
    {
      component: 'cinema-schedule',
      event: 'cinema_maintenance_cleanup_completed',
      closedIdleCount: stats.closedIdleCount,
      purgedEndedCount: stats.purgedEndedCount,
    },
    'Hoàn tất dọn dẹp phòng chiếu định kỳ',
  );
});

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
