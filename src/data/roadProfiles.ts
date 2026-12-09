import { getBayCurveOffsetZ } from '../engine/bayCurve';
import {
  AVENUE_HALF_WIDTH, AVENUE_LANE_DIVIDERS, AVENUE_MEDIAN_HALF_WIDTH, AVENUE_SIDEWALK_WIDTH, COASTAL_ROAD_EDGES,
} from './roadDimensions';
import { AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X, AVENUE_CORNER_OUTER_X } from './eastSeaPark';
import { COASTAL_MEDIAN_CURB, COASTAL_NEAR_CURB, RAISED_ROAD_CURB } from '../engine/street/curbProfiles';

export type RoadEdges = readonly [number, number];

export interface RoadBand<Surface extends string = string> {
  edges: RoadEdges;
  height: number;
  surface: Surface;
}

export interface RoadProfile<Band extends string, Surface extends string> {
  bands: Readonly<Record<Band, RoadBand<Surface>>>;
}

const avenueOuterEdge = AVENUE_HALF_WIDTH + AVENUE_SIDEWALK_WIDTH;
const avenueRoadHeight = 0.34;
const avenueSidewalkHeight = 0.38;
const inlandMedianGrassHalfWidth = AVENUE_MEDIAN_HALF_WIDTH - 0.3;
const [innerDivider, outerDivider] = AVENUE_LANE_DIVIDERS;

export const AVENUE_MEDIAN_EDGE_LINE_OFFSET_X = 2.15;
export const AVENUE_MEDIAN_MARKING_CUTOFF_Z = -38.8;

export const AVENUE_ROAD_PROFILE = {
  bands: {
    leftSidewalk: { edges: [-avenueOuterEdge, -AVENUE_HALF_WIDTH], height: avenueSidewalkHeight, surface: 'sidewalk' },
    road: { edges: [-AVENUE_HALF_WIDTH, AVENUE_HALF_WIDTH], height: avenueRoadHeight, surface: 'asphalt' },
    rightSidewalk: { edges: [AVENUE_HALF_WIDTH, avenueOuterEdge], height: avenueSidewalkHeight, surface: 'sidewalk' },
    medianCurb: { edges: [-AVENUE_MEDIAN_HALF_WIDTH, AVENUE_MEDIAN_HALF_WIDTH], height: 0.44, surface: 'curb' },
    medianGrass: {
      edges: [-inlandMedianGrassHalfWidth, inlandMedianGrassHalfWidth], height: 0.47, surface: 'grass',
    },
  },
  laneDashes: {
    offsets: [-outerDivider, -innerDivider, innerDivider, outerDivider],
    interval: 4.6,
    width: 0.13,
    length: 2.35,
    height: avenueRoadHeight + 0.01,
  },
} as const;

const { landSidewalkZ, landRoadZ, landMedianZ, seaMedianZ, seaRoadZ, seaSidewalkZ } = COASTAL_ROAD_EDGES;

export const COASTAL_ROAD_PROFILE = {
  bands: {
    landSidewalk: { edges: [landRoadZ, landSidewalkZ], height: 0.38, surface: 'sidewalk' },
    landCurb: { edges: [landRoadZ, landRoadZ - RAISED_ROAD_CURB.width], height: RAISED_ROAD_CURB.topY, surface: 'curb' },
    landRoad: { edges: [landRoadZ, landMedianZ], height: 0.28, surface: 'asphalt' },
    landMedianCurb: {
      edges: [landMedianZ - COASTAL_MEDIAN_CURB.halfWidth, landMedianZ + COASTAL_MEDIAN_CURB.halfWidth],
      height: COASTAL_MEDIAN_CURB.topY,
      surface: 'curb',
    },
    median: { edges: [seaMedianZ, landMedianZ], height: 0.33, surface: 'grass' },
    seaMedianCurb: {
      edges: [seaMedianZ - COASTAL_MEDIAN_CURB.halfWidth, seaMedianZ + COASTAL_MEDIAN_CURB.halfWidth],
      height: COASTAL_MEDIAN_CURB.topY,
      surface: 'curb',
    },
    seaRoad: { edges: [seaRoadZ, seaMedianZ], height: 0.28, surface: 'asphalt' },
    seaCurb: {
      edges: [seaRoadZ - COASTAL_NEAR_CURB.halfWidth, seaRoadZ + COASTAL_NEAR_CURB.halfWidth],
      height: COASTAL_NEAR_CURB.topY,
      surface: 'curb',
    },
    seaSidewalk: { edges: [seaSidewalkZ, seaRoadZ], height: 0.24, surface: 'sidewalk' },
  },
} as const;

export const COASTAL_ROAD_START = -76;
export const COASTAL_ROAD_END = 94;
export const COASTAL_JUNCTION_CLEARANCE = AVENUE_HALF_WIDTH + 6.5;
export const COASTAL_MARKING_CLEARANCE = 25;
export const COASTAL_MIDBLOCK_CROSSINGS = [-44, 48] as const;
export const COASTAL_MIDBLOCK_CROSSING_CLEARANCE = 2.0;

const crossingLeft = AVENUE_COAST_CROSSING_X - AVENUE_COAST_CROSSING_HALF_WIDTH;
const crossingRight = AVENUE_COAST_CROSSING_X + AVENUE_COAST_CROSSING_HALF_WIDTH;
const eastCrossLeft = 22.5 - AVENUE_COAST_CROSSING_HALF_WIDTH;
const eastCrossRight = 22.5 + AVENUE_COAST_CROSSING_HALF_WIDTH;
const [westMidCrossX, eastMidCrossX] = COASTAL_MIDBLOCK_CROSSINGS;

// The land sidewalk and curb join the rounded corners constructed at the T-junction.
export const COASTAL_LAND_SIDEWALK_RUNS = [
  [COASTAL_ROAD_START, -AVENUE_CORNER_OUTER_X, 12],
  [AVENUE_CORNER_OUTER_X, COASTAL_ROAD_END, 18],
] as const;

export const COASTAL_MEDIAN_RUNS = [
  [COASTAL_ROAD_START, crossingLeft],
  [crossingRight, -COASTAL_JUNCTION_CLEARANCE],
  [COASTAL_JUNCTION_CLEARANCE, COASTAL_ROAD_END],
] as const;

export const COASTAL_MARKING_RUNS = [
  [COASTAL_ROAD_START, westMidCrossX - COASTAL_MIDBLOCK_CROSSING_CLEARANCE],
  [westMidCrossX + COASTAL_MIDBLOCK_CROSSING_CLEARANCE, -COASTAL_MARKING_CLEARANCE],
  [COASTAL_MARKING_CLEARANCE, eastMidCrossX - COASTAL_MIDBLOCK_CROSSING_CLEARANCE],
  [eastMidCrossX + COASTAL_MIDBLOCK_CROSSING_CLEARANCE, COASTAL_ROAD_END],
] as const;

export const COASTAL_NEAR_CURB_RUNS = [
  [COASTAL_ROAD_START, crossingLeft],
  [crossingRight, eastCrossLeft],
  [eastCrossRight, COASTAL_ROAD_END],
] as const;

export const COASTAL_ROAD_MARKINGS_TEX_HEIGHT = 32;
export const COASTAL_YELLOW_STRIPE_PIXEL_Y = 1;
export const COASTAL_YELLOW_STRIPE_PIXEL_HEIGHT = 2;

/**
 * Derive world Z of each coastal yellow stripe from coastal-road-markings.png (32x32)
 * and COASTAL_ROAD_PROFILE band edges:
 * - Yellow stripe occupies image rows y = 1..2 from top (y in [1, 3], center y = 2.0).
 * - THREE.Texture has flipY = true, so texture V = 1 - y / 32 = 1 - 2 / 32 = 30 / 32 = 0.9375.
 * - buildRoad.createBand maps edge=0 (V=0) -> edges[0] and edge=1 (V=1) -> edges[1],
 *   reversing geometry offsets when edges[0] > edges[1] so V=1 always stays on edges[1]:
 *   - seaRoad edges [seaRoadZ, seaMedianZ] = [-18.4, -24.4]:
 *     z = -18.4 + 0.9375 * (-24.4 - (-18.4)) = -24.025 (and +0.0048476... from bayCurve at x = +25 => -24.020152...).
 *   - landRoad edges [landRoadZ, landMedianZ] = [-32.4, -26.4]:
 *     z = -32.4 + 0.9375 * (-26.4 - (-32.4)) = -26.775 (bayCurve at x = -25 is 0).
 */
const coastalYellowStripeCenterPixelY =
  COASTAL_YELLOW_STRIPE_PIXEL_Y + COASTAL_YELLOW_STRIPE_PIXEL_HEIGHT * 0.5;
export const COASTAL_YELLOW_STRIPE_V =
  1 - coastalYellowStripeCenterPixelY / COASTAL_ROAD_MARKINGS_TEX_HEIGHT;

const [seaOutsideZ, seaMedianSideZ] = COASTAL_ROAD_PROFILE.bands.seaRoad.edges;
export const COASTAL_SEA_YELLOW_STRIPE_Z =
  seaOutsideZ + COASTAL_YELLOW_STRIPE_V * (seaMedianSideZ - seaOutsideZ);

const [landOutsideZ, landMedianSideZ] = COASTAL_ROAD_PROFILE.bands.landRoad.edges;
export const COASTAL_LAND_YELLOW_STRIPE_Z =
  landOutsideZ + COASTAL_YELLOW_STRIPE_V * (landMedianSideZ - landOutsideZ);

export interface GuideArcEndpoint {
  readonly point: readonly [number, number];
  readonly heading: readonly [number, number];
}

export const AVENUE_NOSE_YELLOW_LINE_END: GuideArcEndpoint = {
  point: [-AVENUE_MEDIAN_EDGE_LINE_OFFSET_X, AVENUE_MEDIAN_MARKING_CUTOFF_Z],
  heading: [0, 1],
};

export const COASTAL_EAST_YELLOW_LINE_END: GuideArcEndpoint = {
  point: [
    COASTAL_MARKING_CLEARANCE,
    COASTAL_SEA_YELLOW_STRIPE_Z + getBayCurveOffsetZ(COASTAL_MARKING_CLEARANCE),
  ],
  heading: [1, 0],
};

export const COASTAL_WEST_YELLOW_LINE_END: GuideArcEndpoint = {
  point: [
    -COASTAL_MARKING_CLEARANCE,
    COASTAL_SEA_YELLOW_STRIPE_Z + getBayCurveOffsetZ(-COASTAL_MARKING_CLEARANCE),
  ],
  heading: [1, 0],
};

export const AVENUE_DEPARTURE_YELLOW_LINE_END: GuideArcEndpoint = {
  point: [AVENUE_MEDIAN_EDGE_LINE_OFFSET_X, AVENUE_MEDIAN_MARKING_CUTOFF_Z],
  heading: [0, -1],
};

export const T_JUNCTION_GUIDE_ARC_SPECS = [
  {
    id: 'avenue-to-east-coastal',
    start: AVENUE_NOSE_YELLOW_LINE_END,
    end: COASTAL_EAST_YELLOW_LINE_END,
  },
  {
    id: 'west-coastal-to-avenue',
    start: COASTAL_WEST_YELLOW_LINE_END,
    end: AVENUE_DEPARTURE_YELLOW_LINE_END,
  },
] as const;

