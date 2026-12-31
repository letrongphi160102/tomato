import type { BaitId } from '@/games/mini-fishing/config/balance';

export interface BaitDefinition {
  readonly id: BaitId;
  readonly name: { readonly vi: string; readonly en: string };
}

export const BAIT_IDS: readonly BaitId[] = Object.freeze(['trun_dat', 'cam', 'tep', 'bap']);

export const BAITS: readonly BaitDefinition[] = Object.freeze([
  Object.freeze({ id: 'trun_dat', name: Object.freeze({ vi: 'Trùn đất', en: 'Earthworm' }) }),
  Object.freeze({ id: 'cam', name: Object.freeze({ vi: 'Cám', en: 'Bran' }) }),
  Object.freeze({ id: 'tep', name: Object.freeze({ vi: 'Tép', en: 'Small shrimp' }) }),
  Object.freeze({ id: 'bap', name: Object.freeze({ vi: 'Bắp', en: 'Corn' }) }),
]);

export function isBaitId(value: string | null | undefined): value is BaitId {
  return value === 'trun_dat' || value === 'cam' || value === 'tep' || value === 'bap';
}
