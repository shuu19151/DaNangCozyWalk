import type * as THREE from 'three';
import { AVENUE_INLAND_CROSSING_HALF_WIDTH, AVENUE_INLAND_CROSSING_Z } from '../../data/eastSeaPark';
import { AVENUE_MEDIAN_HALF_WIDTH } from '../../data/roadDimensions';
import { AVENUE_MEDIAN_MARKING_CUTOFF_Z } from '../../data/roadProfiles';
import { AVENUE_ROAD_Y, STRAIGHT_MEDIAN } from '../../data/avenueWalk';
import {
  buildMedianNoseArms,
  createRedBrickTexture,
  createStripedPoleTexture,
  shouldSkipMedianCrosswalkStripe,
  type MedianNoseArmSpec,
  type MedianNoseRig,
  type TrackGeometry,
  type TrackMaterial,
  type TrackTexture,
} from './medianNoseKit';

export { createRedBrickTexture, createStripedPoleTexture };
export type { MedianNoseRig };

export const MEDIAN_NOSE_TIP_Z = -33.0;
export const MEDIAN_NOSE_JOIN_Z = STRAIGHT_MEDIAN[0]; // -44.5
export const MEDIAN_NOSE_HALF_WIDTH = AVENUE_MEDIAN_HALF_WIDTH; // 1.8
export const MEDIAN_NOSE_APRON_WIDTH = 0.28;
export const MEDIAN_NOSE_CURB_WIDTH = 0.26;
export const MEDIAN_NOSE_GRASS_WIDTH = 0.68;
export const MEDIAN_NOSE_EDGING_WIDTH = 0.08;
export const MEDIAN_NOSE_MARKING_CUTOFF_Z = AVENUE_MEDIAN_MARKING_CUTOFF_Z;

export const MEDIAN_CROSSWALK_SOUTH_Z =
  AVENUE_INLAND_CROSSING_Z + AVENUE_INLAND_CROSSING_HALF_WIDTH; // -34.5
export const MEDIAN_CROSSWALK_NORTH_Z =
  AVENUE_INLAND_CROSSING_Z - AVENUE_INLAND_CROSSING_HALF_WIDTH; // -37.1

export function shouldSkipCrosswalkStripe(x: number): boolean {
  return shouldSkipMedianCrosswalkStripe(x, 0, MEDIAN_NOSE_HALF_WIDTH);
}

export interface MedianNoseSpec {
  tipZ: number;
  joinZ: number;
  halfWidth: number;
  apronHalfWidth: number;
  crosswalkSouthZ: number;
  crosswalkNorthZ: number;
  markingCutoff: number;
  planterBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  lampPos: { x: number; z: number };
  signPoleXs: readonly [number, number];
  signPoleZ: number;
}

export const MEDIAN_NOSE_SPEC: MedianNoseSpec = {
  tipZ: MEDIAN_NOSE_TIP_Z,
  joinZ: MEDIAN_NOSE_JOIN_Z,
  halfWidth: MEDIAN_NOSE_HALF_WIDTH,
  apronHalfWidth: MEDIAN_NOSE_HALF_WIDTH + MEDIAN_NOSE_APRON_WIDTH,
  crosswalkSouthZ: MEDIAN_CROSSWALK_SOUTH_Z,
  crosswalkNorthZ: MEDIAN_CROSSWALK_NORTH_Z,
  markingCutoff: MEDIAN_NOSE_MARKING_CUTOFF_Z,
  planterBounds: { minX: -0.58, maxX: 0.58, minZ: -42.5, maxZ: -38.3 },
  lampPos: { x: 0.8, z: -34.12 },
  signPoleXs: [-0.32, 0.24],
  signPoleZ: -34.08,
};

const LEAF_TINTS = ['#6ea848', '#5e9942', '#7cb352', '#64a146'];
const BLOSSOM_TINTS = ['#ea5d82', '#f5cb52', '#f2825e', '#f7f0dc'];

export const MEDIAN_NOSE_ARM_SPEC: MedianNoseArmSpec = {
  id: 'pham-van-dong',
  tipDir: '+z',
  centerAcross: 0,
  tip: MEDIAN_NOSE_TIP_Z,
  crossingInner: MEDIAN_CROSSWALK_SOUTH_Z,
  crossingOuter: MEDIAN_CROSSWALK_NORTH_Z,
  join: MEDIAN_NOSE_JOIN_Z,
  markingCutoff: MEDIAN_NOSE_MARKING_CUTOFF_Z,
  halfWidth: MEDIAN_NOSE_HALF_WIDTH,
  apronWidth: MEDIAN_NOSE_APRON_WIDTH,
  curbWidth: MEDIAN_NOSE_CURB_WIDTH,
  grassWidth: MEDIAN_NOSE_GRASS_WIDTH,
  edgingWidth: MEDIAN_NOSE_EDGING_WIDTH,
  apronLip: 0.22,
  curbInset: 0.18,
  brickInset: 0.25,
  tipCurbInset: -0.18,
  tipBrickInset: -0.25,
  rearTurfJoinDist: 1.2,
  rearBrickEndDist: 1.28,
  elevations: {
    tipApronY: AVENUE_ROAD_Y,
    tipApronDepth: 0.004,
    rearApronY: AVENUE_ROAD_Y,
    rearApronDepth: 0.004,
    curbBaseY: 0.335,
    curbTopY: 0.47,
    grassTopY: 0.475,
    grassDepth: 0.005,
    edgingTopY: 0.48,
    edgingDepth: 0.01,
    brickTopY: 0.477,
    brickDepth: 0.007,
  },
  segments: {
    tipOuter: 24,
    tipInner: 20,
    tipEdgingOuter: 24,
    extrudeCurve: 24,
    planter: 16,
  },
  planter: {
    backAlong: MEDIAN_NOSE_SPEC.planterBounds.minZ,
    frontAlong: MEDIAN_NOSE_SPEC.planterBounds.maxZ,
    halfWidth: (MEDIAN_NOSE_SPEC.planterBounds.maxX - MEDIAN_NOSE_SPEC.planterBounds.minX) * 0.5,
    wallThick: 0.12,
    height: 0.24,
    soilHeight: 0.18,
    shrubGround: 0.65,
    shrubs: [-38.9, -39.7, -40.5, -41.3, -42.05].map((z, idx) => ({
      along: z,
      acrossOffset: (idx % 2 === 0 ? 1 : -1) * 0.12,
      yaw: idx * 1.43 + 0.3,
      scaleX: 0.88 + (idx % 3) * 0.06,
      scaleY: 0.86 + ((idx + 1) % 3) * 0.08,
      scaleZ: 0.88 + ((idx + 2) % 3) * 0.06,
      leafTint: LEAF_TINTS[idx % LEAF_TINTS.length],
      blossomTint: BLOSSOM_TINTS[idx % BLOSSOM_TINTS.length],
    })),
  },
  lamp: {
    along: MEDIAN_NOSE_SPEC.lampPos.z,
    acrossOffset: MEDIAN_NOSE_SPEC.lampPos.x,
    plinth: [0.22, 0.14, 0.22],
    collar: [0.055, 0.09, 0.48, 0.38],
    shaft: [0.036, 0.05, 2.85, 2.04],
    lantern: [0.14, 0.09, 0.26, 3.58],
    cap: [0.18, 0.14, 3.78],
  },
  sign: {
    poleAlong: MEDIAN_NOSE_SPEC.signPoleZ,
    poleAcrossOffsets: MEDIAN_NOSE_SPEC.signPoleXs,
    poleRadius: 0.04,
    poleHeight: 2.65,
    poleBase: [0.065, 0.07, 0.06],
    boardSize: [1.12, 0.54, 0.05],
    boardAlongOffset: 0.04,
    boardCenterYOffset: 2.38,
    boardRotationY: 0,
    lines: ['PHẠM VĂN ĐỒNG', '◄ VÕ NGUYÊN GIÁP ►'],
    background: '#0f5c96',
    trackSignTexture: false,
  },
  colliders: {
    tipId: 'median-nose-tip',
    rearId: 'median-nose-rear',
  },
};

export function buildMedianNose(
  group: THREE.Group,
  mats: {
    curb: THREE.Material;
    grass: THREE.Material;
    steel: THREE.Material;
  },
  shrubTextures: { leaf: THREE.Texture; blossom: THREE.Texture },
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
  trackTex: TrackTexture,
): MedianNoseRig {
  return buildMedianNoseArms(
    group,
    [MEDIAN_NOSE_ARM_SPEC],
    { curb: mats.curb, grass: mats.grass },
    shrubTextures,
    trackGeo,
    trackMat,
    trackTex,
    'median-nose-rig',
    3,
    { shrubsBeforeProps: true },
  );
}
