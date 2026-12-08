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
  /** Near-junction low/mid-rise blocks are now built directly with setbacks inside cityBoulevard.ts. */
  boulevardBlocks: [] as Array<{
    x: number;
    z: number;
    width: number;
    depth: number;
    floors: number;
    wall: string;
  }>,
  /** Relocated farther down the avenue behind wide setbacks with gaps between them. */
  towers: [
    { x: -42, z: -138, width: 14, depth: 15, floors: 18, glass: '#4c6d85' },
    { x: 60, z: -143, width: 15, depth: 16, floors: 20, glass: '#446782' },
    { x: -32, z: -173, width: 16, depth: 16, floors: 25, glass: '#567891' },
    { x: 91, z: -169, width: 16, depth: 17, floors: 27, glass: '#4d718a' },
  ],
  coastalHotels: [
    // X follows the boulevard. Setbacks are measured from the same curve as the road.
    { x: 49.9, setback: 48, width: 10, depth: 15, floors: 24, bays: 3, balcony: 0.12, glass: '#6295b4' },
    { x: 71, setback: 52, width: 15.5, depth: 20, floors: 33, bays: 6, balcony: 0.46, glass: '#59818f' },
    { x: 90, setback: 53, width: 18, depth: 21, floors: 36, bays: 7, balcony: 0.18, glass: '#516c7d' },
    { x: 102, setback: 81, width: 11, depth: 16, floors: 22, bays: 4, balcony: 0.32, glass: '#718ea1' },
  ],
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
