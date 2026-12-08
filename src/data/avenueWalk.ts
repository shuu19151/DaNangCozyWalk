import type { ColliderAABB, WalkSurface } from '../types/game';
import { avenueFrameAt, avenueOffsetAt } from '../engine/math';
import { prepareWalkSurfaces } from '../engine/walkSurfaces';
import {
  AVENUE_BEND_END, AVENUE_BEND_START, AVENUE_ROUTE_LENGTH, AVENUE_START_Z, AVENUE_JUNCTION_DISTANCE, NGO_QUYEN_CROSSWALK_DISTANCE,
  NGO_QUYEN_JUNCTION,
} from './avenueRoute';
import { EAST_SEA_PARK } from './eastSeaPark';
import { AVENUE_ROAD_PROFILE } from './roadProfiles';

const { road, leftSidewalk, rightSidewalk, medianCurb } = AVENUE_ROAD_PROFILE.bands;
const halfWidth = road.edges[1];
const leftOuter = leftSidewalk.edges[0];
const rightOuter = rightSidewalk.edges[1];
const medianHalfWidth = medianCurb.edges[1];
export const AVENUE_ROAD_Y = road.height;
export const AVENUE_SIDEWALK_Y = rightSidewalk.height;
export const AVENUE_WALK_START = 0;
export const AVENUE_WALK_END_STATION = AVENUE_ROUTE_LENGTH + 12;
export const AVENUE_ROTARY_STATION = AVENUE_START_Z - EAST_SEA_PARK.secondJunctionZ;
export const INLAND_SEAM_STATION = AVENUE_ROTARY_STATION + 6.5;
export const NGO_QUYEN_HALF_DEPTH = 12;

export function avenueStations(start: number, end: number): number[] {
  const anchors = [
    start,
    ...[AVENUE_BEND_START, AVENUE_BEND_END].filter((distance) => distance > start && distance < end),
    end,
  ];
  return anchors.flatMap((a, index) => {
    const b = anchors[index + 1];
    if (b === undefined) return [a];
    const steps = Math.ceil((b - a) / 3);
    return Array.from({ length: steps }, (_, i) => a + (b - a) * i / steps);
  });
}

function avenueQuad(start: number, end: number, left: number, right: number): WalkSurface {
  return { vertices: [
    avenueFrameAt(start, left),
    avenueFrameAt(end, left),
    avenueFrameAt(end, right),
    avenueFrameAt(start, right),
  ] };
}

const stations = avenueStations(AVENUE_WALK_START, AVENUE_WALK_END_STATION);
export const AVENUE_STREET_OUTLINE = [
  ...stations.map((distance) => avenueFrameAt(distance, leftOuter)),
  ...stations.slice().reverse().map((distance) => avenueFrameAt(distance, rightOuter)),
];
// Adjacent navigation quads overlap by more than the player's diameter.
export const AVENUE_STREET_WALK = stations.slice(1).map((end, i) =>
  avenueQuad(Math.max(AVENUE_WALK_START, stations[i] - 0.8),
    Math.min(AVENUE_WALK_END_STATION, end + 0.8), leftOuter, rightOuter));

prepareWalkSurfaces(AVENUE_STREET_WALK);

export const STRAIGHT_MEDIAN = [-44.5, EAST_SEA_PARK.secondJunctionZ + 14.5] as const;
export const INLAND_MEDIANS = [
  [INLAND_SEAM_STATION + 8, AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE - 3],
  [AVENUE_JUNCTION_DISTANCE + NGO_QUYEN_CROSSWALK_DISTANCE + 3, AVENUE_ROUTE_LENGTH - 2],
] as const;

function circle(id: string, x: number, z: number, radius: number): ColliderAABB {
  return { id, minX: x - radius, maxX: x + radius,
    minZ: z - radius, maxZ: z + radius, circleRadius: radius };
}

export const AVENUE_STREET_OBSTACLES: readonly ColliderAABB[] = [
  circle('rotary-island', 0, EAST_SEA_PARK.secondJunctionZ, 3.4),
  { id: 'straight-median', minX: medianCurb.edges[0], maxX: medianHalfWidth,
    minZ: STRAIGHT_MEDIAN[1], maxZ: STRAIGHT_MEDIAN[0] },
  ...STRAIGHT_MEDIAN.map((z, i) => circle('straight-median-end-' + i, 0, z, medianHalfWidth)),
  ...INLAND_MEDIANS.flatMap(([start, end], index) => {
    if (end <= start) return [];
    const slices = avenueStations(start, end);
    return slices.slice(1).map((b, i) => {
      const a = slices[i];
      const center = avenueFrameAt((a + b) / 2, 0);
      const halfLength = (b - a) / 2 + 0.05;
      return { id: `inland-median-${index}-${i}`,
        minX: center.x + medianCurb.edges[0], maxX: center.x + medianHalfWidth,
        minZ: center.z - halfLength, maxZ: center.z + halfLength, yaw: -center.heading };
    });
  }),
  ...[-1, 1].map((side) => {
    const { x, z } = avenueTurnaround(side).planter;
    return circle('avenue-planter-' + side, x, z, 0.6);
  }),
];

export const AVENUE_WALK_MIN_Z = Math.min(...AVENUE_STREET_OUTLINE.map(({ z }) => z));
export const AVENUE_WALK_MAX_X = Math.max(...AVENUE_STREET_OUTLINE.map(({ x }) => x));

export function avenueTurnaround(side: number) {
  const sidewalkCenter = (halfWidth + rightOuter) / 2;
  return {
    planter: avenueFrameAt(AVENUE_WALK_END_STATION - 1.4, side * sidewalkCenter),
    sign: avenueFrameAt(AVENUE_WALK_END_STATION - 3.2, side * (rightOuter - 0.25)),
  };
}

export function avenueStreetHeight(x: number, z: number): number {
  const offset = Math.abs(avenueOffsetAt(x, z));
  const rotaryGap = Math.abs(z - EAST_SEA_PARK.secondJunctionZ) - 6.5;
  const junctionGap = Math.abs(z - NGO_QUYEN_JUNCTION.z) - NGO_QUYEN_HALF_DEPTH;
  if (rotaryGap <= 0 || junctionGap <= 0) return 0.342;
  const ramp = Math.max(0, Math.min(1, (offset - halfWidth + 0.5) / 1));
  const crossingRamp = Math.min(1, rotaryGap / 0.8, junctionGap / 2.2);
  return AVENUE_ROAD_Y + (AVENUE_SIDEWALK_Y - AVENUE_ROAD_Y) * ramp * crossingRamp;
}

export function avenueStationAtZ(z: number, offset = 0): number {
  let lo = AVENUE_WALK_START;
  let hi = AVENUE_WALK_END_STATION + 24;
  const frame = { x: 0, z: 0, heading: 0 };
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (avenueFrameAt(mid, offset, frame).z > z) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
