/**
 * Feature toggle for the New Year 2027 interactive homepage countdown scene.
 * Flip to `false` (or delete `src/components/home/newyear-2027/` and `public/images/newyear-2027/`)
 * after the holiday season to restore the default homepage immediately.
 */
export const ENABLE_NEW_YEAR_2027_SCENE = true;

/**
 * Exact target instant: 2027-01-01 00:00:00 GMT+7 (Vietnam time) = 2026-12-31 17:00:00 UTC.
 */
export const NEW_YEAR_2027_TARGET_UTC_MS = Date.UTC(2026, 11, 31, 17, 0, 0);

/**
 * Path to the looping lo-fi music box background track.
 */
export const NEW_YEAR_BGM_SRC = '/sounds/newyear-lofi.mp3';
