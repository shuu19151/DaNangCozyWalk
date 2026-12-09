import { AVENUE_SECOND_JUNCTION_Z } from './avenueRoute';
import { AVENUE_HALF_WIDTH, AVENUE_SIDEWALK_WIDTH, COASTAL_ROAD_EDGES } from './roadDimensions';

export { AVENUE_SIDEWALK_WIDTH } from './roadDimensions';

export const EAST_SEA_PARK = {
  halfWidth: 17,
  bridgeX: -48,
  rearZ: COASTAL_ROAD_EDGES.seaSidewalkZ,
  /** Half-width of the grand inland boulevard (27 tiles total: 3-4 lanes each way + wide planted median). */
  avenueHalfWidth: AVENUE_HALF_WIDTH,
  /** Far inland reach of the straight boulevard toward the horizon haze. */
  avenueEndZ: -210,
  /** Second major signalized intersection (roundabout island + crosswalks). */
  secondJunctionZ: AVENUE_SECOND_JUNCTION_Z,
  sideStreetXs: [-59, 59],
};

export const AVENUE_WALK_END_Z = EAST_SEA_PARK.secondJunctionZ + 8;
export const AVENUE_SIDEWALK_START_Z = -34.4;
export const AVENUE_COAST_CROSSING_X = -22.5;
export const AVENUE_COAST_CROSSING_HALF_WIDTH = 1.2;
export const AVENUE_INLAND_CROSSING_Z = -35.8;
export const AVENUE_INLAND_CROSSING_HALF_WIDTH = 1.3;

export const AVENUE_CORNER_RADIUS = 2.0;
export const AVENUE_CORNER_OUTER_X = 24.0;
export const AVENUE_FAR_SIDEWALK_BACK_Z = COASTAL_ROAD_EDGES.landSidewalkZ;

const { avenueHalfWidth } = EAST_SEA_PARK;
export const AVENUE_WALK_ANCHOR = { x: -avenueHalfWidth - AVENUE_SIDEWALK_WIDTH / 2, z: -45 };
export const AVENUE_APPROACH = {
  minX: AVENUE_COAST_CROSSING_X - AVENUE_COAST_CROSSING_HALF_WIDTH,
  maxX: -avenueHalfWidth,
  minZ: AVENUE_FAR_SIDEWALK_BACK_Z,
  maxZ: COASTAL_ROAD_EDGES.landRoadZ,
  height: 0.38,
};

export const AVENUE_WALK_PATHS = [
  { minX: AVENUE_COAST_CROSSING_X - AVENUE_COAST_CROSSING_HALF_WIDTH,
    maxX: AVENUE_COAST_CROSSING_X + AVENUE_COAST_CROSSING_HALF_WIDTH,
    minZ: -33.5, maxZ: -17, height: 0.305 },
  { minX: -avenueHalfWidth - 1, maxX: avenueHalfWidth + 1,
    minZ: AVENUE_INLAND_CROSSING_Z - AVENUE_INLAND_CROSSING_HALF_WIDTH,
    maxZ: AVENUE_INLAND_CROSSING_Z + AVENUE_INLAND_CROSSING_HALF_WIDTH, height: 0.34 },
  { minX: -avenueHalfWidth - AVENUE_SIDEWALK_WIDTH, maxX: -avenueHalfWidth,
    minZ: AVENUE_WALK_END_Z, maxZ: AVENUE_SIDEWALK_START_Z, height: 0.38 },
  { minX: avenueHalfWidth, maxX: avenueHalfWidth + AVENUE_SIDEWALK_WIDTH,
    minZ: AVENUE_WALK_END_Z, maxZ: AVENUE_SIDEWALK_START_Z, height: 0.38 },
  AVENUE_APPROACH,
];
