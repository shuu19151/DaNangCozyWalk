/** Cross-section measurements in scene metres. Coastal Z offsets are relative to the bay curve. */
export const COASTAL_ROAD_EDGES = {
  landSidewalkZ: -35.4,
  landRoadZ: -32.4,
  landMedianZ: -26.4,
  seaMedianZ: -24.4,
  seaRoadZ: -18.4,
  seaSidewalkZ: -16.2,
} as const;

export const AVENUE_HALF_WIDTH = 13.5;
export const AVENUE_SIDEWALK_WIDTH = 3;
export const AVENUE_MEDIAN_HALF_WIDTH = 1.8;

/** Positive offsets from the avenue centerline, as fractions of its half-width. */
export const AVENUE_LANE_DIVIDERS = [
  (AVENUE_HALF_WIDTH * 56) / 135,
  (AVENUE_HALF_WIDTH * 89) / 135,
] as const;
