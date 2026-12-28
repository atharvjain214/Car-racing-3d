/* ------------------------------------------------------------------ */
/*  LEVEL 0..9: one number gates the realism upgrades.                 */
/*  LEVEL 0 is the original look of the game. Keys 0..9 switch live.   */
/* ------------------------------------------------------------------ */

export const LEVELS = [
  'BASE LOOK', // 0: original look of the game
  'INSTANCING', // 1: instanced city parts (already in the base look)
  'PBR DETAIL', // 2: procedural PBR maps (already in the base look)
  'LIGHT RIM', // 3: cool key light that separates the cars from the street
  'AMBIENT OCCLUSION', // 4: GTAO pass from the depth and normal buffers
  'MIRROR ROAD', // 5: rain puddles and planar reflections (already in the base look)
  'BLOOM BOOST', // 6: stronger emissive bloom on signs, lamps and tail lights
  'MIST', // 7: thicker night mist and haze
  'WEATHER & SHAKE', // 8: camera shake at speed and rain that leans with speed
  'FILM GRADE', // 9: lens color fringe in the corners on top of the film grade
];

export const MAX_LEVEL = LEVELS.length - 1;

export function clampLevel(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return MAX_LEVEL;
  return Math.max(0, Math.min(MAX_LEVEL, n));
}

export function levelLabel(n) {
  return `LEVEL ${n} · ${LEVELS[n]}`;
}
