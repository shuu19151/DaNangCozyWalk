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
