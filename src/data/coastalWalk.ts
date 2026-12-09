import type { ColliderAABB, WalkSurface } from '../types/game';
import { getBayCurveOffsetZ, getBayCurveSlope } from '../engine/bayCurve';
import { clamp, lerp } from '../engine/math';
import { prepareWalkSurfaces } from '../engine/walkSurfaces';
import {
  AVENUE_COAST_CROSSING_HALF_WIDTH,
  AVENUE_COAST_CROSSING_X,
  AVENUE_CORNER_RADIUS,
} from './eastSeaPark';
import { AVENUE_HALF_WIDTH, AVENUE_SIDEWALK_WIDTH, COASTAL_ROAD_EDGES } from './roadDimensions';
import {
  COASTAL_MIDBLOCK_CROSSINGS,
  COASTAL_MIDBLOCK_CROSSING_CLEARANCE,
  COASTAL_ROAD_END,
  COASTAL_ROAD_PROFILE,
  COASTAL_ROAD_START,
} from './roadProfiles';
import { avenueStreetHeight } from './avenueWalk';

const { landSidewalk, landRoad, seaRoad, seaSidewalk } = COASTAL_ROAD_PROFILE.bands;

export const COASTAL_WALK_START = COASTAL_ROAD_START;
export const COASTAL_WALK_END = COASTAL_ROAD_END;
export const COASTAL_LAND_OUTER_Z = COASTAL_ROAD_EDGES.landSidewalkZ;
export const COASTAL_SEA_OUTER_Z = COASTAL_ROAD_EDGES.seaSidewalkZ;
export const COASTAL_CURVE_START_X = 24;
export const COASTAL_MEDIAN_CENTER_Z =
  (COASTAL_ROAD_EDGES.landMedianZ + COASTAL_ROAD_EDGES.seaMedianZ) * 0.5;
export const COASTAL_MEDIAN_HALF_WIDTH = 1.14;
export const COASTAL_NOSE_JOIN_X = 28.5;

export function coastalStations(start: number, end: number): number[] {
  const anchors = [
    start,
    ...(COASTAL_CURVE_START_X > start && COASTAL_CURVE_START_X < end ? [COASTAL_CURVE_START_X] : []),
    end,
  ];
  return anchors.flatMap((a, index) => {
    const b = anchors[index + 1];
    if (b === undefined) return [a];
    if (b <= COASTAL_CURVE_START_X) return [a];
    const steps = Math.ceil((b - a) / 4);
    return Array.from({ length: steps }, (_, i) => a + ((b - a) * i) / steps);
  });
}

function coastalFrameAt(x: number, dz: number): { x: number; z: number } {
  return { x, z: getBayCurveOffsetZ(x) + dz };
}

function coastalQuad(startX: number, endX: number, topZ: number, bottomZ: number): WalkSurface {
  // Counterclockwise in XZ so inward normals point into the quad.
  return {
    vertices: [
      coastalFrameAt(startX, topZ),
      coastalFrameAt(endX, topZ),
      coastalFrameAt(endX, bottomZ),
      coastalFrameAt(startX, bottomZ),
    ],
  };
}

const walkStations = coastalStations(COASTAL_WALK_START, COASTAL_WALK_END);
const outlineStations = [
  COASTAL_WALK_START,
  ...walkStations.filter((x) => x > COASTAL_WALK_START && x < COASTAL_WALK_END),
  COASTAL_WALK_END,
];

export const COASTAL_STREET_OUTLINE = [
  ...outlineStations.map((x) => coastalFrameAt(x, COASTAL_LAND_OUTER_Z)),
  ...outlineStations.slice().reverse().map((x) => coastalFrameAt(x, COASTAL_SEA_OUTER_Z)),
];

// Adjacent quads overlap by >= 1.0m (> player diameter) so curve seams never block movement.
export const COASTAL_STREET_WALK: readonly WalkSurface[] = walkStations.slice(1).map((endX, i) => {
  const rawStart = walkStations[i];
  const startX =
    rawStart === COASTAL_WALK_START
      ? rawStart
      : rawStart === COASTAL_CURVE_START_X
        ? rawStart - 1.0
        : rawStart - 0.8;
  const clampedEnd =
    endX === COASTAL_WALK_END
      ? endX
      : endX === COASTAL_CURVE_START_X
        ? endX
        : Math.min(COASTAL_WALK_END, endX + 0.8);
  return coastalQuad(startX, clampedEnd, COASTAL_LAND_OUTER_Z, COASTAL_SEA_OUTER_Z);
});

prepareWalkSurfaces(COASTAL_STREET_WALK);

export function coastalTurnaround(end: 'west' | 'east', side: 'land' | 'sea') {
  const dz =
    side === 'land'
      ? (COASTAL_ROAD_EDGES.landSidewalkZ + COASTAL_ROAD_EDGES.landRoadZ) * 0.5
      : (COASTAL_ROAD_EDGES.seaSidewalkZ + COASTAL_ROAD_EDGES.seaRoadZ) * 0.5;
  const signDz =
    side === 'land'
      ? COASTAL_ROAD_EDGES.landSidewalkZ + 0.35
      : COASTAL_ROAD_EDGES.seaSidewalkZ - 0.35;
  const planterX = end === 'west' ? COASTAL_WALK_START + 1.4 : COASTAL_WALK_END - 1.4;
  const signX = end === 'west' ? COASTAL_WALK_START + 3.2 : COASTAL_WALK_END - 3.2;
  const slope = getBayCurveSlope(signX);
  const rotationY = -Math.atan(slope);
  return {
    planter: coastalFrameAt(planterX, dz),
    sign: {
      ...coastalFrameAt(signX, signDz),
      rotationY,
    },
  };
}

function circle(id: string, x: number, z: number, radius: number): ColliderAABB {
  return {
    id,
    minX: x - radius,
    maxX: x + radius,
    minZ: z - radius,
    maxZ: z + radius,
    circleRadius: radius,
    tag: 'prop',
  };
}

function clipIntervals(
  start: number,
  end: number,
  cuts: readonly number[],
  halfCut: number,
): Array<[number, number]> {
  let runs: Array<[number, number]> = [[start, end]];
  for (const cx of cuts) {
    const cutStart = cx - halfCut;
    const cutEnd = cx + halfCut;
    runs = runs.flatMap(([a, b]) => {
      if (cutEnd <= a || cutStart >= b) return [[a, b] as [number, number]];
      const out: Array<[number, number]> = [];
      if (cutStart > a + 0.1) out.push([a, cutStart]);
      if (cutEnd < b - 0.1) out.push([cutEnd, b]);
      return out;
    });
  }
  return runs;
}

function buildWestMedianColliders(): ColliderAABB[] {
  return clipIntervals(
    COASTAL_WALK_START,
    -COASTAL_NOSE_JOIN_X,
    COASTAL_MIDBLOCK_CROSSINGS,
    COASTAL_MIDBLOCK_CROSSING_CLEARANCE,
  ).map(([minX, maxX], i) => ({
    id: i === 0 ? 'coastal-median-west' : `coastal-median-west-${i}`,
    minX,
    maxX,
    minZ: COASTAL_MEDIAN_CENTER_Z - COASTAL_MEDIAN_HALF_WIDTH,
    maxZ: COASTAL_MEDIAN_CENTER_Z + COASTAL_MEDIAN_HALF_WIDTH,
    tag: 'prop',
  }));
}

function buildEastMedianColliders(): ColliderAABB[] {
  const colliders: ColliderAABB[] = [];
  let idx = 0;
  for (const [start, end] of clipIntervals(
    COASTAL_NOSE_JOIN_X,
    COASTAL_WALK_END,
    COASTAL_MIDBLOCK_CROSSINGS,
    COASTAL_MIDBLOCK_CROSSING_CLEARANCE,
  )) {
    const steps = Math.ceil((end - start) / 4);
    for (let i = 0; i < steps; i++) {
      const rawA = start + ((end - start) * i) / steps;
      const rawB = start + ((end - start) * (i + 1)) / steps;
      const a = i === 0 ? rawA : rawA - 0.5;
      const b = i === steps - 1 ? rawB : rawB + 0.5;
      const mid = (a + b) * 0.5;
      const halfLength = (b - a) * 0.5;
      const cz = getBayCurveOffsetZ(mid) + COASTAL_MEDIAN_CENTER_Z;
      colliders.push({
        id: `coastal-median-east-${idx++}`,
        minX: mid - halfLength,
        maxX: mid + halfLength,
        minZ: cz - COASTAL_MEDIAN_HALF_WIDTH,
        maxZ: cz + COASTAL_MEDIAN_HALF_WIDTH,
        yaw: -Math.atan(getBayCurveSlope(mid)),
        tag: 'prop',
      });
    }
  }
  return colliders;
}

export const COASTAL_STREET_OBSTACLES: readonly ColliderAABB[] = [
  ...buildWestMedianColliders(),
  ...buildEastMedianColliders(),
  ...(['west', 'east'] as const).flatMap((end) =>
    (['land', 'sea'] as const).map((side) => {
      const { x, z } = coastalTurnaround(end, side).planter;
      return circle(`coastal-planter-${end}-${side}`, x, z, 0.6);
    }),
  ),
];

export function coastalStreetHeight(x: number, z: number): number {
  const dz = z - getBayCurveOffsetZ(x);
  const absX = Math.abs(x);
  const junctionBlend = clamp((24.5 - absX) / 1.0, 0, 1);
  const roadY = lerp(seaRoad.height, 0.305, junctionBlend);

  // T-junction rounded sidewalk corners (|x| in [13.5, 24], z in [-35.4, -32.4]).
  if (dz <= COASTAL_ROAD_EDGES.landRoadZ) {
    const nearWestCross = Math.abs(x - AVENUE_COAST_CROSSING_X) <= AVENUE_COAST_CROSSING_HALF_WIDTH;
    const nearEastCross = Math.abs(x - -AVENUE_COAST_CROSSING_X) <= AVENUE_COAST_CROSSING_HALF_WIDTH;
    if ((nearWestCross || nearEastCross) && dz >= -33.35) {
      const t = clamp((-32.25 - dz) / 1.1, 0, 1);
      return lerp(0.305, landSidewalk.height, t);
    }

    if (absX < AVENUE_HALF_WIDTH + AVENUE_CORNER_RADIUS && dz > -34.4) {
      const cx = AVENUE_HALF_WIDTH + AVENUE_CORNER_RADIUS;
      const cz = -34.4;
      if (Math.hypot(absX - cx, dz - cz) > AVENUE_CORNER_RADIUS) {
        return absX < AVENUE_HALF_WIDTH ? lerp(0.305, 0.34, clamp((-32.4 - dz) / 0.8, 0, 1)) : 0.336;
      }
    }

    const ramp = clamp((COASTAL_ROAD_EDGES.landRoadZ + 0.25 - dz) / 0.55, 0, 1);
    return lerp(roadY, landSidewalk.height, ramp);
  }

  // Seaward sidewalk transitions smoothly to promenade level (0.24).
  if (dz >= COASTAL_ROAD_EDGES.seaRoadZ) {
    const ramp = clamp((dz - (COASTAL_ROAD_EDGES.seaRoadZ - 0.15)) / 0.55, 0, 1);
    return lerp(roadY, seaSidewalk.height, ramp);
  }

  // Median strip (open at T-junction, T-junction crosswalks, and midblock crosswalks).
  if (dz >= COASTAL_ROAD_EDGES.landMedianZ && dz <= COASTAL_ROAD_EDGES.seaMedianZ) {
    if (
      absX < 19.4 ||
      Math.abs(absX - 22.5) <= AVENUE_COAST_CROSSING_HALF_WIDTH ||
      COASTAL_MIDBLOCK_CROSSINGS.some((cx) => Math.abs(x - cx) <= COASTAL_MIDBLOCK_CROSSING_CLEARANCE)
    ) {
      return roadY;
    }
    return COASTAL_ROAD_PROFILE.bands.median.height;
  }

  void landRoad;
  return roadY;
}

export function myKheStreetHeight(x: number, z: number): number {
  if (z < COASTAL_ROAD_EDGES.landSidewalkZ) {
    return avenueStreetHeight(x, z);
  }
  if (
    z <= COASTAL_ROAD_EDGES.landRoadZ &&
    Math.abs(x) <= AVENUE_HALF_WIDTH + AVENUE_SIDEWALK_WIDTH + 0.1 &&
    (Math.abs(x) < AVENUE_HALF_WIDTH || z < -34.4)
  ) {
    const aveY = avenueStreetHeight(x, z);
    if (Math.abs(x) < AVENUE_HALF_WIDTH && z > -33.0) {
      return lerp(0.305, aveY, clamp((-32.4 - z) / 0.6, 0, 1));
    }
    return aveY;
  }
  return coastalStreetHeight(x, z);
}
