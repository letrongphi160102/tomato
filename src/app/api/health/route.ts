import { NextResponse } from 'next/server';

import { checkDatabaseHealth } from '@/core/db';
import { checkRedisHealth } from '@/core/redis';

// Requires Node.js runtime to query PostgreSQL over TCP (pg) and local Redis over TCP (ioredis).
export const runtime = 'nodejs';
// Always probe live health on every request; never statically cache.
export const dynamic = 'force-dynamic';

type ServiceState = 'up' | 'down';

interface HealthPayload {
  status: 'ok' | 'degraded';
  checks: {
    database: ServiceState;
    redis: ServiceState;
  };
  timestamp: string;
}

export async function GET(): Promise<NextResponse<HealthPayload>> {
  const [dbHealthy, redisHealthy] = await Promise.all([checkDatabaseHealth(), checkRedisHealth()]);

  const allHealthy = dbHealthy && redisHealthy;

  // Return high-level status only; log technical error details server-side via Pino
  // to avoid leaking infrastructure internals (connection strings, hosts, stack traces).
  const payload: HealthPayload = {
    status: allHealthy ? 'ok' : 'degraded',
    checks: {
      database: dbHealthy ? 'up' : 'down',
      redis: redisHealthy ? 'up' : 'down',
    },
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(payload, {
    status: allHealthy ? 200 : 503,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
