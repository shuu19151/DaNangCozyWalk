import * as THREE from 'three';
import type { ColliderAABB, QualityLevel } from '../../types/game';
import { AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X } from '../../data/eastSeaPark';
import { COASTAL_ROAD_EDGES } from '../../data/roadDimensions';
import { getBayCurveOffsetZ } from '../bayCurve';
import { applyGrassWorldUVs, createShrubKit, GRASS_TILE_METERS, type ShrubMount } from '../foliage';
import { createRedBrickTexture, createStripedPoleTexture } from './medianNose';
import { roadSignTexture } from './signs';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;
type TrackTexture = <T extends THREE.Texture>(texture: T) => T;

export const COASTAL_MEDIAN_CENTER_Z =
  (COASTAL_ROAD_EDGES.landMedianZ + COASTAL_ROAD_EDGES.seaMedianZ) * 0.5; // -25.4
export const COASTAL_MEDIAN_HALF_WIDTH = 1.14; // matches landMedianCurb..seaMedianCurb (-26.54..-24.26)
export const COASTAL_NOSE_TIP_ABS_X = 19.4;
export const COASTAL_NOSE_JOIN_ABS_X = 28.5;
export const COASTAL_NOSE_APRON_WIDTH = 0.28;
export const COASTAL_NOSE_CURB_WIDTH = 0.16;
export const COASTAL_NOSE_GRASS_WIDTH = 0.44;
export const COASTAL_NOSE_EDGING_WIDTH = 0.06;

export const COASTAL_CROSSING_INNER_ABS_X =
  Math.abs(AVENUE_COAST_CROSSING_X) - AVENUE_COAST_CROSSING_HALF_WIDTH; // 21.3
export const COASTAL_CROSSING_OUTER_ABS_X =
  Math.abs(AVENUE_COAST_CROSSING_X) + AVENUE_COAST_CROSSING_HALF_WIDTH; // 23.7

export function shouldSkipCoastalCrosswalkStripe(z: number): boolean {
  return (
    z > COASTAL_MEDIAN_CENTER_Z - COASTAL_MEDIAN_HALF_WIDTH &&
    z < COASTAL_MEDIAN_CENTER_Z + COASTAL_MEDIAN_HALF_WIDTH
  );
}

export interface CoastalMedianNoseSideSpec {
  side: -1 | 1;
  tipX: number;
  crossingInnerX: number;
  crossingOuterX: number;
  joinX: number;
  planterRangeX: readonly [number, number];
}

export const COASTAL_MEDIAN_NOSE_SPECS: readonly CoastalMedianNoseSideSpec[] = ([-1, 1] as const).map(
  (side) => ({
    side,
    tipX: side * COASTAL_NOSE_TIP_ABS_X,
    crossingInnerX: side * COASTAL_CROSSING_INNER_ABS_X,
    crossingOuterX: side * COASTAL_CROSSING_OUTER_ABS_X,
    joinX: side * COASTAL_NOSE_JOIN_ABS_X,
    planterRangeX:
      side < 0 ? [-27.15, -24.55] : [24.55, 27.15],
  }),
);

export interface CoastalMedianNoseRig {
  colliders: ColliderAABB[];
  litMats: THREE.MeshStandardMaterial[];
  update: (quality: QualityLevel, lampGlow: number) => void;
}

function shapeFromPoints(pts: readonly THREE.Vector2[]): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y);
  shape.closePath();
  return shape;
}

function addHoleFromPoints(shape: THREE.Shape, pts: readonly THREE.Vector2[]) {
  const path = new THREE.Path();
  path.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) path.lineTo(pts[i].x, pts[i].y);
  path.closePath();
  shape.holes.push(path);
}

/**
 * Half-ellipse U-curve opening along X (tip at centerX + dirX * rx, clipped at cutX).
 * In THREE.Shape coordinates, shapeY = -worldZ.
 */
function makeClippedHorizontalHalfEllipse(
  centerX: number,
  centerShapeY: number,
  dirX: -1 | 1,
  rx: number,
  rz: number,
  cutX: number,
  segments = 20,
  reverse = false,
): THREE.Vector2[] {
  const ratio = Math.max(-0.99, Math.min(0.99, ((cutX - centerX) * dirX) / rx));
  const startAngle = Math.acos(ratio);
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = reverse ? 1 - i / segments : i / segments;
    const angle = -startAngle + 2 * startAngle * t;
    pts.push(
      new THREE.Vector2(
        centerX + dirX * Math.cos(angle) * rx,
        centerShapeY + Math.sin(angle) * rz,
      ),
    );
  }
  return pts;
}

function sampledRectPoints(
  minX: number,
  maxX: number,
  minShapeY: number,
  maxShapeY: number,
  step = 0.65,
  ccw = true,
): THREE.Vector2[] {
  const count = Math.max(1, Math.ceil((maxX - minX) / step));
  const xs = Array.from({ length: count + 1 }, (_, i) => minX + ((maxX - minX) * i) / count);
  if (ccw) {
    return [
      ...xs.map((x) => new THREE.Vector2(x, minShapeY)),
      ...xs.slice().reverse().map((x) => new THREE.Vector2(x, maxShapeY)),
    ];
  }
  return [
    ...xs.map((x) => new THREE.Vector2(x, maxShapeY)),
    ...xs.slice().reverse().map((x) => new THREE.Vector2(x, minShapeY)),
  ];
}

function applyBrickWorldUVs(geometry: THREE.BufferGeometry, scale = 0.9) {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) * scale, position.getZ(i) * scale);
  }
  uv.needsUpdate = true;
}

function applyBayCurveZ(geometry: THREE.BufferGeometry) {
  const pos = geometry.attributes.position;
  let shifted = false;
  for (let i = 0; i < pos.count; i++) {
    const offset = getBayCurveOffsetZ(pos.getX(i));
    if (offset !== 0) {
      pos.setZ(i, pos.getZ(i) + offset);
      shifted = true;
    }
  }
  if (shifted) {
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  }
}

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
  const noseGroup = new THREE.Group();
  noseGroup.name = 'coastal-median-noses-rig';
  group.add(noseGroup);

  const halfW = COASTAL_MEDIAN_HALF_WIDTH; // 1.14
  const apronW = COASTAL_NOSE_APRON_WIDTH; // 0.28 -> 1.42
  const curbW = COASTAL_NOSE_CURB_WIDTH; // 0.16 -> 0.98
  const grassW = COASTAL_NOSE_GRASS_WIDTH; // 0.44 -> 0.54
  const edgingW = COASTAL_NOSE_EDGING_WIDTH; // 0.06 -> 0.48
  const centerShapeY = -COASTAL_MEDIAN_CENTER_Z; // 25.4

  const apronMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d5d0c5', roughness: 0.86 }));
  const edgingMat = trackMat(new THREE.MeshStandardMaterial({ color: '#eceae2', roughness: 0.8 }));
  const brickTex = trackTex(createRedBrickTexture());
  const brickMat = trackMat(new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.88 }));
  const soilMat = trackMat(new THREE.MeshStandardMaterial({ color: '#4c3e31', roughness: 0.96 }));
  const blackIronMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b2026', roughness: 0.44, metalness: 0.65 }),
  );
  const lampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff4d4',
      emissive: '#ffbe5e',
      emissiveIntensity: 0.35,
      toneMapped: false,
    }),
  );
  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({ map: trackTex(createStripedPoleTexture()), roughness: 0.62 }),
  );

  const litMats: THREE.MeshStandardMaterial[] = [];
  const colliders: ColliderAABB[] = [];
  const shrubMounts: ShrubMount[] = [];

  const curbTopY = 0.346;
  const curbBaseY = 0.275;
  const curbDepth = curbTopY - curbBaseY;
  const grassTopY = 0.334;
  const brickTopY = 0.338;
  const edgingTopY = 0.342;

  const addCurvedExtrude = (
    shape: THREE.Shape,
    depth: number,
    baseY: number,
    material: THREE.Material,
    uvMode?: 'grass' | 'brick',
  ) => {
    const geo = trackGeo(
      new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2),
    );
    applyBayCurveZ(geo);
    if (uvMode === 'grass') applyGrassWorldUVs(geo, GRASS_TILE_METERS, getBayCurveOffsetZ);
    else if (uvMode === 'brick') applyBrickWorldUVs(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.y = baseY;
    mesh.receiveShadow = true;
    noseGroup.add(mesh);
    return mesh;
  };

  // Shared pole/lamp geometries reused across both west & east noses
  const poleH = 2.55;
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.038, poleH, 8));
  const poleBaseGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.065, 0.055, 8));
  const plinthGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.13, 0.2));
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.082, 0.44, 8));
  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.048, 2.75, 8));
  const lanternBodyGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.085, 0.24, 6));
  const lanternCapGeo = trackGeo(new THREE.ConeGeometry(0.165, 0.13, 6));
  const signTex = trackTex(roadSignTexture(['VÕ NGUYÊN GIÁP', '◄ PHẠM VĂN ĐỒNG ►'], '#0f5c96'));
  const signFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.08,
      roughness: 0.6,
    }),
  );
  litMats.push(signFaceMat);
  const signBackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c4c8cc', roughness: 0.65, metalness: 0.3 }),
  );
  const signBoardGeo = trackGeo(new THREE.BoxGeometry(0.96, 0.48, 0.05));

  const leafTints = ['#6ea848', '#5e9942', '#7cb352', '#64a146'];
  const blossomTints = ['#ea5d82', '#f5cb52', '#f2825e', '#f7f0dc'];

  for (const spec of COASTAL_MEDIAN_NOSE_SPECS) {
    const { side, tipX, crossingInnerX, crossingOuterX, joinX, planterRangeX } = spec;
    // Tip points toward the junction (dirX = +1 on west, -1 on east)
    const tipDir: -1 | 1 = side < 0 ? 1 : -1;
    const rxOuter = Math.abs(crossingInnerX - tipX); // 1.90
    const curbCutX = crossingInnerX + tipDir * 0.16; // inner curb back face facing crosswalk
    const brickCutX = crossingInnerX + tipDir * 0.22; // white edging border before crosswalk curb

    // ========================================================================
    // 1. TIP ISLAND (between ±19.4 and ±21.3)
    // ========================================================================
    // Concrete gutter apron flush on junction asphalt (y = 0.305..0.309)
    const tipApronShape = shapeFromPoints(
      makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        rxOuter + apronW,
        halfW + apronW,
        crossingInnerX - tipDir * 0.2,
        22,
        side > 0,
      ),
    );
    addHoleFromPoints(
      tipApronShape,
      makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        rxOuter - 0.02,
        halfW - 0.02,
        crossingInnerX,
        22,
        side < 0,
      ),
    );
    addCurvedExtrude(tipApronShape, 0.004, 0.305, apronMat);

    // Solid raised light-grey curb platform (y = 0.275..0.346)
    const tipCurbShape = shapeFromPoints(
      makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        rxOuter,
        halfW,
        crossingInnerX,
        22,
        side > 0,
      ),
    );
    addCurvedExtrude(tipCurbShape, curbDepth, curbBaseY, mats.curb);

    // Grass band around tip U-curve (clean C-arch polygon with no shared hole boundary)
    const tipGrassRx = rxOuter - curbW; // 1.74
    const tipGrassRz = halfW - curbW; // 0.98
    const tipEdgingRx = tipGrassRx - grassW; // 1.30
    const tipEdgingRz = tipGrassRz - grassW; // 0.54
    const tipGrassPts = [
      ...makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        tipGrassRx,
        tipGrassRz,
        curbCutX,
        22,
        side > 0,
      ),
      ...makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        tipEdgingRx,
        tipEdgingRz,
        curbCutX,
        18,
        side < 0,
      ),
    ];
    addCurvedExtrude(shapeFromPoints(tipGrassPts), 0.004, grassTopY - 0.004, mats.grass, 'grass');

    // Thin white edging framing the red brick pad
    const tipBrickRx = tipEdgingRx - edgingW; // 1.24
    const tipBrickRz = tipEdgingRz - edgingW; // 0.48
    const tipEdgingShape = shapeFromPoints(
      makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        tipEdgingRx,
        tipEdgingRz,
        curbCutX,
        18,
        side > 0,
      ),
    );
    addHoleFromPoints(
      tipEdgingShape,
      makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        tipBrickRx,
        tipBrickRz,
        brickCutX,
        18,
        side < 0,
      ),
    );
    addCurvedExtrude(tipEdgingShape, 0.006, edgingTopY - 0.006, edgingMat);

    // Red brick center pad on tip island
    const tipBrickShape = shapeFromPoints(
      makeClippedHorizontalHalfEllipse(
        crossingInnerX,
        centerShapeY,
        tipDir,
        tipBrickRx,
        tipBrickRz,
        brickCutX,
        18,
        side > 0,
      ),
    );
    addCurvedExtrude(tipBrickShape, 0.004, brickTopY - 0.004, brickMat, 'brick');

    // ========================================================================
    // 2. REAR ISLAND BEHIND CROSSWALK (between ±23.7 and ±28.5)
    // ========================================================================
    const minRearX = Math.min(crossingOuterX, joinX);
    const maxRearX = Math.max(crossingOuterX, joinX);
    const rearCurbInnerX = crossingOuterX - tipDir * 0.16;
    const rearBrickStartX = crossingOuterX - tipDir * 0.22;
    const rearTurfJoinX = joinX + tipDir * 0.9; // ±27.6
    const rearBrickEndX = rearTurfJoinX + tipDir * 0.08; // ±27.52

    // Concrete gutter apron split at |x| = 24 so each side sits flush on its local asphalt (0.305 vs 0.28)
    if (side < 0) {
      // West rear island lies entirely in |x| >= 23.7: split at x = -24.0
      const jMin = -24.0;
      const jMax = crossingOuterX + 0.2; // -23.5 (flush lip along crosswalk)
      const westJunApron = shapeFromPoints([
        new THREE.Vector2(jMin, centerShapeY - halfW - apronW),
        new THREE.Vector2(jMax, centerShapeY - halfW - apronW),
        new THREE.Vector2(jMax, centerShapeY + halfW + apronW),
        new THREE.Vector2(jMin, centerShapeY + halfW + apronW),
        new THREE.Vector2(jMin, centerShapeY + halfW - 0.02),
        new THREE.Vector2(crossingOuterX - 0.02, centerShapeY + halfW - 0.02),
        new THREE.Vector2(crossingOuterX - 0.02, centerShapeY - halfW + 0.02),
        new THREE.Vector2(jMin, centerShapeY - halfW + 0.02),
      ]);
      addCurvedExtrude(westJunApron, 0.004, 0.305, apronMat);

      const westOuterApron = shapeFromPoints([
        ...sampledRectPoints(joinX, -24.0, centerShapeY - halfW - apronW, centerShapeY - halfW + 0.02, 0.65),
      ]);
      addCurvedExtrude(westOuterApron, 0.005, 0.28, apronMat);
      const westOuterApronSea = shapeFromPoints([
        ...sampledRectPoints(joinX, -24.0, centerShapeY + halfW - 0.02, centerShapeY + halfW + apronW, 0.65),
      ]);
      addCurvedExtrude(westOuterApronSea, 0.005, 0.28, apronMat);
    } else {
      // East rear island: [23.5, 24.0] on junction asphalt (0.305), [24.0, 28.5] on curved coastal asphalt (0.28)
      const eastJunMin = crossingOuterX - 0.2; // 23.5
      const eastJunMax = 24.0;
      const eastJunApron = shapeFromPoints([
        new THREE.Vector2(eastJunMax, centerShapeY - halfW - apronW),
        new THREE.Vector2(eastJunMax, centerShapeY - halfW + 0.02),
        new THREE.Vector2(crossingOuterX + 0.02, centerShapeY - halfW + 0.02),
        new THREE.Vector2(crossingOuterX + 0.02, centerShapeY + halfW - 0.02),
        new THREE.Vector2(eastJunMax, centerShapeY + halfW - 0.02),
        new THREE.Vector2(eastJunMax, centerShapeY + halfW + apronW),
        new THREE.Vector2(eastJunMin, centerShapeY + halfW + apronW),
        new THREE.Vector2(eastJunMin, centerShapeY - halfW - apronW),
      ]);
      addCurvedExtrude(eastJunApron, 0.004, 0.305, apronMat);

      const eastOuterApronLand = shapeFromPoints(
        sampledRectPoints(24.0, joinX, centerShapeY - halfW - apronW, centerShapeY - halfW + 0.02, 0.65),
      );
      addCurvedExtrude(eastOuterApronLand, 0.005, 0.28, apronMat);
      const eastOuterApronSea = shapeFromPoints(
        sampledRectPoints(24.0, joinX, centerShapeY + halfW - 0.02, centerShapeY + halfW + apronW, 0.65),
      );
      addCurvedExtrude(eastOuterApronSea, 0.005, 0.28, apronMat);
    }

    // Solid raised curb platform for rear island (y = 0.275..0.346)
    const rearCurbShape = shapeFromPoints(
      sampledRectPoints(minRearX, maxRearX, centerShapeY - halfW, centerShapeY + halfW, 0.65),
    );
    addCurvedExtrude(rearCurbShape, curbDepth, curbBaseY, mats.curb);

    // Grass strips along both sides + full-width turf join at |x| ∈ [27.6, 28.5]
    const brickBayMinX = Math.min(rearCurbInnerX, rearTurfJoinX);
    const brickBayMaxX = Math.max(rearCurbInnerX, rearTurfJoinX);
    const joinTurfMinX = Math.min(rearTurfJoinX, joinX);
    const joinTurfMaxX = Math.max(rearTurfJoinX, joinX);

    const rearGrassLand = shapeFromPoints(
      sampledRectPoints(brickBayMinX, brickBayMaxX, centerShapeY + tipEdgingRz, centerShapeY + tipGrassRz, 0.65),
    );
    const rearGrassSea = shapeFromPoints(
      sampledRectPoints(brickBayMinX, brickBayMaxX, centerShapeY - tipGrassRz, centerShapeY - tipEdgingRz, 0.65),
    );
    const rearGrassJoin = shapeFromPoints(
      sampledRectPoints(joinTurfMinX, joinTurfMaxX, centerShapeY - tipGrassRz, centerShapeY + tipGrassRz, 0.55),
    );
    for (const part of [rearGrassLand, rearGrassSea, rearGrassJoin]) {
      addCurvedExtrude(part, 0.004, grassTopY - 0.004, mats.grass, 'grass');
    }

    // Thin white edging framing rear brick bay
    const brickInnerMinX = Math.min(rearBrickStartX, rearBrickEndX);
    const brickInnerMaxX = Math.max(rearBrickStartX, rearBrickEndX);
    const rearEdgingShape = shapeFromPoints(
      sampledRectPoints(brickBayMinX, brickBayMaxX, centerShapeY - tipEdgingRz, centerShapeY + tipEdgingRz, 0.65),
    );
    addHoleFromPoints(
      rearEdgingShape,
      sampledRectPoints(brickInnerMinX, brickInnerMaxX, centerShapeY - tipBrickRz, centerShapeY + tipBrickRz, 0.65, false),
    );
    addCurvedExtrude(rearEdgingShape, 0.006, edgingTopY - 0.006, edgingMat);

    // Rear red brick paving bay
    const rearBrickShape = shapeFromPoints(
      sampledRectPoints(brickInnerMinX, brickInnerMaxX, centerShapeY - tipBrickRz, centerShapeY + tipBrickRz, 0.65),
    );
    addCurvedExtrude(rearBrickShape, 0.004, brickTopY - 0.004, brickMat, 'brick');

    // ========================================================================
    // 3. LOW BRICK PLANTER WITH FLOWERING SHRUBS BEHIND CROSSWALK
    // ========================================================================
    const [plMinX, plMaxX] = planterRangeX;
    const plHalfW = 0.36;
    const plThick = 0.09;
    const planterFrontEnd = side < 0 ? plMaxX : plMinX;
    const planterBackEnd = side < 0 ? plMinX : plMaxX;
    const planterArcCenterX = planterFrontEnd + tipDir * -plHalfW;

    // Build clean stadium-end planter shape directly along X
    const planterBackSamples = [0.33, 0.66].map(
      (t) => planterArcCenterX + (planterBackEnd - planterArcCenterX) * t,
    );
    const pArcPts = makeClippedHorizontalHalfEllipse(
      planterArcCenterX,
      centerShapeY,
      tipDir,
      plHalfW,
      plHalfW,
      planterArcCenterX,
      14,
      side > 0,
    );
    const planterPolyOuter =
      side < 0
        ? [
            ...planterBackSamples.slice().reverse().map((x) => new THREE.Vector2(x, centerShapeY + plHalfW)),
            new THREE.Vector2(plMinX, centerShapeY + plHalfW),
            new THREE.Vector2(plMinX, centerShapeY - plHalfW),
            ...planterBackSamples.map((x) => new THREE.Vector2(x, centerShapeY - plHalfW)),
            ...pArcPts,
          ]
        : [
            ...planterBackSamples.slice().reverse().map((x) => new THREE.Vector2(x, centerShapeY - plHalfW)),
            new THREE.Vector2(plMaxX, centerShapeY - plHalfW),
            new THREE.Vector2(plMaxX, centerShapeY + plHalfW),
            ...planterBackSamples.map((x) => new THREE.Vector2(x, centerShapeY + plHalfW)),
            ...pArcPts,
          ];
    const innerPlHalfW = plHalfW - plThick;
    const pInnerArcPts = makeClippedHorizontalHalfEllipse(
      planterArcCenterX,
      centerShapeY,
      tipDir,
      innerPlHalfW,
      innerPlHalfW,
      planterArcCenterX,
      14,
      side > 0,
    );
    const planterInnerEndX = planterBackEnd + tipDir * plThick;
    const planterPolyInner =
      side < 0
        ? [
            ...planterBackSamples.slice().reverse().map((x) => new THREE.Vector2(x, centerShapeY + innerPlHalfW)),
            new THREE.Vector2(planterInnerEndX, centerShapeY + innerPlHalfW),
            new THREE.Vector2(planterInnerEndX, centerShapeY - innerPlHalfW),
            ...planterBackSamples.map((x) => new THREE.Vector2(x, centerShapeY - innerPlHalfW)),
            ...pInnerArcPts,
          ]
        : [
            ...planterBackSamples.slice().reverse().map((x) => new THREE.Vector2(x, centerShapeY - innerPlHalfW)),
            new THREE.Vector2(planterInnerEndX, centerShapeY - innerPlHalfW),
            new THREE.Vector2(planterInnerEndX, centerShapeY + innerPlHalfW),
            ...planterBackSamples.map((x) => new THREE.Vector2(x, centerShapeY + innerPlHalfW)),
            ...pInnerArcPts,
          ];

    const planterShape = shapeFromPoints(planterPolyOuter);
    addHoleFromPoints(planterShape, planterPolyInner.slice().reverse());
    addCurvedExtrude(planterShape, 0.2, brickTopY, brickMat, 'brick');

    const soilShape = shapeFromPoints(planterPolyInner);
    addCurvedExtrude(soilShape, 0.14, brickTopY, soilMat);

    // Flowering shrubs along the planter behind the crosswalk + one compact accent shrub in tip grass pocket
    for (let idx = 0; idx < 4; idx++) {
      const t = (idx + 0.5) / 4;
      const sx = plMinX + 0.32 + t * (plMaxX - plMinX - 0.64);
      shrubMounts.push({
        x: sx,
        z: COASTAL_MEDIAN_CENTER_Z + getBayCurveOffsetZ(sx) + (idx % 2 === 0 ? 0.08 : -0.08),
        ground: brickTopY + 0.13,
        yaw: idx * 1.45 + (side > 0 ? 0.6 : 0.1),
        scaleX: 0.72,
        scaleY: 0.74 + (idx % 2) * 0.08,
        scaleZ: 0.72,
        leafTint: leafTints[idx % leafTints.length],
        blossomTint: blossomTints[idx % blossomTints.length],
      });
    }
    shrubMounts.push({
      x: tipX - tipDir * 0.38,
      z: COASTAL_MEDIAN_CENTER_Z,
      ground: grassTopY,
      yaw: side > 0 ? 0.8 : 2.1,
      scaleX: 0.62,
      scaleY: 0.58,
      scaleZ: 0.62,
      leafTint: leafTints[side < 0 ? 0 : 2],
      blossomTint: blossomTints[side < 0 ? 1 : 0],
    });

    // ========================================================================
    // 4. BLACK LAMP POST & TWO RED-AND-WHITE STRIPED SIGN POLES WITH BLUE SIGN
    // ========================================================================
    const lampX = crossingInnerX + tipDir * 0.32;
    const lampZ = COASTAL_MEDIAN_CENTER_Z + 0.32;
    const lampGroup = new THREE.Group();
    lampGroup.position.set(lampX, brickTopY, lampZ);

    const plinth = new THREE.Mesh(plinthGeo, blackIronMat);
    plinth.position.y = 0.065;
    const collar = new THREE.Mesh(collarGeo, blackIronMat);
    collar.position.y = 0.35;
    const shaft = new THREE.Mesh(shaftGeo, blackIronMat);
    shaft.position.y = 1.94;
    const lanternBody = new THREE.Mesh(lanternBodyGeo, lampBulbMat);
    lanternBody.position.y = 3.43;
    const lanternCap = new THREE.Mesh(lanternCapGeo, blackIronMat);
    lanternCap.position.y = 3.61;
    lampGroup.add(plinth, collar, shaft, lanternBody, lanternCap);
    noseGroup.add(lampGroup);

    const poleX = crossingInnerX + tipDir * 0.64;
    const poleZs = [COASTAL_MEDIAN_CENTER_Z - 0.24, COASTAL_MEDIAN_CENTER_Z + 0.24];
    for (const pz of poleZs) {
      const base = new THREE.Mesh(poleBaseGeo, blackIronMat);
      base.position.set(poleX, brickTopY + 0.0275, pz);
      const pole = new THREE.Mesh(poleGeo, stripeMat);
      pole.position.set(poleX, brickTopY + poleH * 0.5, pz);
      noseGroup.add(base, pole);
    }

    const signBoard = new THREE.Mesh(signBoardGeo, [
      signBackMat,
      signBackMat,
      signBackMat,
      signBackMat,
      signFaceMat,
      signFaceMat,
    ]);
    signBoard.position.set(poleX + tipDir * 0.04, brickTopY + 2.28, COASTAL_MEDIAN_CENTER_Z);
    signBoard.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    noseGroup.add(signBoard);

    // ========================================================================
    // 5. COLLIDERS (TIP & REAR RAISED ISLANDS; CROSSWALK CUT STAYS OPEN)
    // ========================================================================
    colliders.push(
      {
        id: `coastal-median-nose-tip-${side < 0 ? 'w' : 'e'}`,
        minX: Math.min(tipX, crossingInnerX),
        maxX: Math.max(tipX, crossingInnerX),
        minZ: COASTAL_MEDIAN_CENTER_Z - halfW,
        maxZ: COASTAL_MEDIAN_CENTER_Z + halfW,
        tag: 'prop',
      },
      {
        id: `coastal-median-nose-rear-${side < 0 ? 'w' : 'e'}`,
        minX: minRearX,
        maxX: maxRearX,
        minZ: COASTAL_MEDIAN_CENTER_Z - halfW + getBayCurveOffsetZ(side > 0 ? joinX : 0) * 0.5,
        maxZ: COASTAL_MEDIAN_CENTER_Z + halfW + getBayCurveOffsetZ(side > 0 ? joinX : 0) * 0.5,
        tag: 'prop',
      },
    );
  }

  const updateShrubs = createShrubKit(
    shrubTextures.leaf,
    shrubTextures.blossom,
    trackGeo,
    trackMat,
    { castShadow: true, receiveShadow: true, cardCount: 6 },
  ).build(noseGroup, shrubMounts, 6);

  return {
    colliders,
    litMats,
    update: (quality, lampGlow) => {
      updateShrubs(quality);
      lampBulbMat.emissiveIntensity = 0.25 + lampGlow * 2.4;
    },
  };
}
