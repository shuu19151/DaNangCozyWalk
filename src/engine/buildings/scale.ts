// Shared building scale. See SCENE_METERS_PER_UNIT in ../units.ts.
// One scene unit is approximately 1 m, and the player sprite is 2.02 scene units tall.
// Every building group takes its floor/window sizes from here (no per-file magic numbers).

/** Typical upper-floor height (slab to slab). ≈ 1.4 × player height. */
export const FLOOR_HEIGHT = 2.8;
/** Storefront / lobby floor: ~1.3× a normal floor. */
export const GROUND_FLOOR_HEIGHT = 3.6;
/** Window opening, in world units (≈ 0.7 × player height, sill ≈ 0.9 above slab). */
export const WINDOW_WIDTH = 1.2;
export const WINDOW_HEIGHT = 1.4;
/**
 * Deliberate forced-perspective factor for far layers (skyline.ts, farHorizon.ts).
 * FLOOR_HEIGHT * FAR_SCALE ≈ 0.98/floor, close to today's 0.85–1.0, so the far silhouette barely changes.
 */
export const FAR_SCALE = 0.35;

/** Per-floor height of far layers (skyline, farHorizon). */
export const FAR_FLOOR_HEIGHT = FLOOR_HEIGHT * FAR_SCALE;

/** Total height of a building: one storefront floor plus (floors - 1) regular floors. */
export function buildingHeight(floors: number): number {
  return GROUND_FLOOR_HEIGHT + Math.max(0, floors - 1) * FLOOR_HEIGHT;
}
