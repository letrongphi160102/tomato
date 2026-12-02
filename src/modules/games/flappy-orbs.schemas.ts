import '@/core/validation/zod-config';
import { z } from 'zod';

import { FLAPPY_ORBS_MAPS, FLAPPY_ORBS_SKINS } from '@/lib/flappy-orbs/catalog';
import {
  MAX_FLAP_DELTAS,
  MAX_SIM_TICKS,
  MIN_FLAP_INTERVAL_TICKS,
} from '@/lib/flappy-orbs/simulation';

const PUBLIC_ID_UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const flappyOrbsRunPublicIdParamSchema = z
  .string()
  .trim()
  .regex(PUBLIC_ID_UUID_V4_REGEX, 'Định danh lượt chơi không hợp lệ.')
  .transform((val) => val.toLowerCase());

export const startFlappyOrbsRunInputSchema = z
  .object({
    mapId: z.enum(FLAPPY_ORBS_MAPS),
    skinId: z.enum(FLAPPY_ORBS_SKINS),
  })
  .strict();

export const finishFlappyOrbsRunInputSchema = z
  .object({
    mapId: z.enum(FLAPPY_ORBS_MAPS),
    skinId: z.enum(FLAPPY_ORBS_SKINS),
    flapDeltas: z
      .array(z.number().int().min(MIN_FLAP_INTERVAL_TICKS).max(MAX_SIM_TICKS))
      .max(MAX_FLAP_DELTAS),
    finalTick: z.number().int().min(1).max(MAX_SIM_TICKS),
  })
  .strict();

export const flappyOrbsLeaderboardQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();
