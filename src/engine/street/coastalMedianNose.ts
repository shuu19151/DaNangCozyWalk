import type * as THREE from 'three';
import { AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X } from '../../data/eastSeaPark';
import { COASTAL_ROAD_EDGES } from '../../data/roadDimensions';
import { COASTAL_MARKING_CLEARANCE } from '../../data/roadProfiles';
import { getBayCurveOffsetZ } from '../bayCurve';
import {
  buildMedianNoseArms,
  shouldSkipMedianCrosswalkStripe,
  type MedianNoseArmSpec,
  type MedianNoseRig,
  type TrackGeometry,
  type TrackMaterial,
  type TrackTexture,
} from './medianNoseKit';

export const COASTAL_MEDIAN_CENTER_Z =
  (COASTAL_ROAD_EDGES.landMedianZ + COASTAL_ROAD_EDGES.seaMedianZ) * 0.5; // -25.4
export const COASTAL_MEDIAN_HALF_WIDTH = 1.14; // matches landMedianCurb..seaMedianCurb (-26.54..-24.26)
export const COASTAL_NOSE_TIP_ABS_X = 19.4;
export const COASTAL_NOSE_JOIN_ABS_X = 28.5;
export const COASTAL_NOSE_APRON_WIDTH = 0.28;
export const COASTAL_NOSE_CURB_WIDTH = 0.16;
export const COASTAL_NOSE_GRASS_WIDTH = 0.44;
export const COASTAL_NOSE_EDGING_WIDTH = 0.06;
export const COASTAL_NOSE_MARKING_CUTOFF_ABS_X = COASTAL_MARKING_CLEARANCE; // 25

export const COASTAL_CROSSING_INNER_ABS_X =
  Math.abs(AVENUE_COAST_CROSSING_X) - AVENUE_COAST_CROSSING_HALF_WIDTH; // 21.3
export const COASTAL_CROSSING_OUTER_ABS_X =
  Math.abs(AVENUE_COAST_CROSSING_X) + AVENUE_COAST_CROSSING_HALF_WIDTH; // 23.7

export function shouldSkipCoastalCrosswalkStripe(z: number): boolean {
  return shouldSkipMedianCrosswalkStripe(z, COASTAL_MEDIAN_CENTER_Z, COASTAL_MEDIAN_HALF_WIDTH);
}

export interface CoastalMedianNoseSideSpec {
  side: -1 | 1;
  tipX: number;
  crossingInnerX: number;
  crossingOuterX: number;
  joinX: number;
  markingCutoff: number;
  planterRangeX: readonly [number, number];
}

export const COASTAL_MEDIAN_NOSE_SPECS: readonly CoastalMedianNoseSideSpec[] = ([-1, 1] as const).map(
  (side) => ({
    side,
    tipX: side * COASTAL_NOSE_TIP_ABS_X,
    crossingInnerX: side * COASTAL_CROSSING_INNER_ABS_X,
    crossingOuterX: side * COASTAL_CROSSING_OUTER_ABS_X,
    joinX: side * COASTAL_NOSE_JOIN_ABS_X,
    markingCutoff: side * COASTAL_NOSE_MARKING_CUTOFF_ABS_X,
    planterRangeX:
      side < 0 ? [-27.15, -24.55] : [24.55, 27.15],
  }),
);

export type CoastalMedianNoseRig = MedianNoseRig;

const LEAF_TINTS = ['#6ea848', '#5e9942', '#7cb352', '#64a146'];
const BLOSSOM_TINTS = ['#ea5d82', '#f5cb52', '#f2825e', '#f7f0dc'];

const COASTAL_BRICK_TOP_Y = 0.338;
const COASTAL_GRASS_TOP_Y = 0.334;

function makeCoastalArmSpec(side: -1 | 1): MedianNoseArmSpec {
  const isWest = side < 0;
  const tipDir = isWest ? '+x' : '-x';
  const dir = isWest ? 1 : -1;
  const [plMinX, plMaxX] = isWest ? [-27.15, -24.55] : [24.55, 27.15];

  return {
    id: isWest ? 'vo-nguyen-giap-west' : 'vo-nguyen-giap-east',
    tipDir,
    centerAcross: COASTAL_MEDIAN_CENTER_Z,
    tip: side * COASTAL_NOSE_TIP_ABS_X,
    crossingInner: side * COASTAL_CROSSING_INNER_ABS_X,
    crossingOuter: side * COASTAL_CROSSING_OUTER_ABS_X,
    join: side * COASTAL_NOSE_JOIN_ABS_X,
    markingCutoff: side * COASTAL_NOSE_MARKING_CUTOFF_ABS_X,
    halfWidth: COASTAL_MEDIAN_HALF_WIDTH,
    apronWidth: COASTAL_NOSE_APRON_WIDTH,
    curbWidth: COASTAL_NOSE_CURB_WIDTH,
    grassWidth: COASTAL_NOSE_GRASS_WIDTH,
    edgingWidth: COASTAL_NOSE_EDGING_WIDTH,
    apronLip: 0.2,
    curbInset: 0.16,
    brickInset: 0.22,
    rearTurfJoinDist: 0.9,
    rearBrickEndDist: 0.98,
    elevations: {
      tipApronY: 0.305,
      tipApronDepth: 0.004,
      rearApronY: 0.28,
      rearApronDepth: 0.005,
      curbBaseY: 0.275,
      curbTopY: 0.346,
      grassTopY: COASTAL_GRASS_TOP_Y,
      grassDepth: 0.004,
      edgingTopY: 0.342,
      edgingDepth: 0.006,
      brickTopY: COASTAL_BRICK_TOP_Y,
      brickDepth: 0.004,
    },
    segments: {
      tipOuter: 22,
      tipInner: 18,
      extrudeCurve: 20,
      planter: 14,
    },
    rearApronSplit: {
      splitAlong: side * 24.0,
      junctionApronY: 0.305,
      junctionApronDepth: 0.004,
      outerApronY: 0.28,
      outerApronDepth: 0.005,
    },
    lateralSubdivideStep: 0.65,
    joinSubdivideStep: 0.55,
    curveOffsetZ: isWest ? undefined : getBayCurveOffsetZ,
    rearColliderZShift: isWest ? 0 : getBayCurveOffsetZ(COASTAL_NOSE_JOIN_ABS_X) * 0.5,
    planter: {
      backAlong: isWest ? plMinX : plMaxX,
      frontAlong: isWest ? plMaxX : plMinX,
      halfWidth: 0.36,
      wallThick: 0.09,
      height: 0.2,
      soilHeight: 0.14,
      sideSampleDivisions: 2,
      shrubGround: COASTAL_BRICK_TOP_Y + 0.13,
      shrubs: [0, 1, 2, 3].map((idx) => {
        const t = (idx + 0.5) / 4;
        const sx = plMinX + 0.32 + t * (plMaxX - plMinX - 0.64);
        return {
          along: sx,
          acrossOffset: idx % 2 === 0 ? 0.08 : -0.08,
          yaw: idx * 1.45 + (isWest ? 0.1 : 0.6),
          scaleX: 0.72,
          scaleY: 0.74 + (idx % 2) * 0.08,
          scaleZ: 0.72,
          leafTint: LEAF_TINTS[idx % LEAF_TINTS.length],
          blossomTint: BLOSSOM_TINTS[idx % BLOSSOM_TINTS.length],
          applyCurveToZ: !isWest,
        };
      }),
      tipShrub: {
        along: side * COASTAL_NOSE_TIP_ABS_X - dir * 0.38,
        acrossOffset: 0,
        ground: COASTAL_GRASS_TOP_Y,
        yaw: isWest ? 2.1 : 0.8,
        scaleX: 0.62,
        scaleY: 0.58,
        scaleZ: 0.62,
        leafTint: LEAF_TINTS[isWest ? 0 : 2],
        blossomTint: BLOSSOM_TINTS[isWest ? 1 : 0],
      },
    },
    lamp: {
      along: side * COASTAL_CROSSING_INNER_ABS_X + dir * 0.32,
      acrossOffset: 0.32,
      plinth: [0.2, 0.13, 0.2],
      collar: [0.05, 0.082, 0.44, 0.35],
      shaft: [0.034, 0.048, 2.75, 1.94],
      lantern: [0.13, 0.085, 0.24, 3.43],
      cap: [0.165, 0.13, 3.61],
    },
    sign: {
      poleAlong: side * COASTAL_CROSSING_INNER_ABS_X + dir * 0.64,
      poleAcrossOffsets: [-0.24, 0.24],
      poleRadius: 0.038,
      poleHeight: 2.55,
      poleBase: [0.06, 0.065, 0.055],
      boardSize: [0.96, 0.48, 0.05],
      boardAlongOffset: dir * 0.04,
      boardCenterYOffset: 2.28,
      boardRotationY: isWest ? Math.PI / 2 : -Math.PI / 2,
      lines: ['VÕ NGUYÊN GIÁP', '◄ PHẠM VĂN ĐỒNG ►'],
      background: '#0f5c96',
      trackSignTexture: true,
    },
    colliders: {
      tipId: `coastal-median-nose-tip-${isWest ? 'w' : 'e'}`,
      rearId: `coastal-median-nose-rear-${isWest ? 'w' : 'e'}`,
    },
  };
}

export const COASTAL_WEST_NOSE_ARM_SPEC: MedianNoseArmSpec = makeCoastalArmSpec(-1);
export const COASTAL_EAST_NOSE_ARM_SPEC: MedianNoseArmSpec = makeCoastalArmSpec(1);
export const COASTAL_NOSE_ARM_SPECS: readonly MedianNoseArmSpec[] = [
  COASTAL_WEST_NOSE_ARM_SPEC,
  COASTAL_EAST_NOSE_ARM_SPEC,
];

export function buildCoastalMedianNoses(
  group: THREE.Group,
  mats: {
    curb: THREE.Material;
    grass: THREE.Material;
  },
  shrubTextures: { leaf: THREE.Texture; blossom: THREE.Texture },
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
  trackTex: TrackTexture,
): CoastalMedianNoseRig {
  return buildMedianNoseArms(
    group,
    COASTAL_NOSE_ARM_SPECS,
    mats,
    shrubTextures,
    trackGeo,
    trackMat,
    trackTex,
    'coastal-median-noses-rig',
    6,
  );
}
