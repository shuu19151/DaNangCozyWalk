import * as THREE from 'three';
import type { ColliderAABB, QualityLevel } from '../../types/game';
import { AVENUE_INLAND_CROSSING_HALF_WIDTH, AVENUE_INLAND_CROSSING_Z } from '../../data/eastSeaPark';
import { AVENUE_MEDIAN_HALF_WIDTH } from '../../data/roadDimensions';
import { AVENUE_ROAD_Y, STRAIGHT_MEDIAN } from '../../data/avenueWalk';
import { applyGrassWorldUVs, createShrubKit, GRASS_TILE_METERS, type ShrubMount } from '../foliage';
import { hash2 } from '../math';
import { createPixelCanvas, makeCrispTexture } from '../textures';
import { roadSignTexture } from './signs';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;
type TrackTexture = <T extends THREE.Texture>(texture: T) => T;

export const MEDIAN_NOSE_TIP_Z = -33.0;
export const MEDIAN_NOSE_JOIN_Z = STRAIGHT_MEDIAN[0]; // -44.5
export const MEDIAN_NOSE_HALF_WIDTH = AVENUE_MEDIAN_HALF_WIDTH; // 1.8
export const MEDIAN_NOSE_APRON_WIDTH = 0.28;
export const MEDIAN_NOSE_CURB_WIDTH = 0.26;
export const MEDIAN_NOSE_GRASS_WIDTH = 0.68;
export const MEDIAN_NOSE_EDGING_WIDTH = 0.08;

export const MEDIAN_CROSSWALK_SOUTH_Z =
  AVENUE_INLAND_CROSSING_Z + AVENUE_INLAND_CROSSING_HALF_WIDTH; // -34.5
export const MEDIAN_CROSSWALK_NORTH_Z =
  AVENUE_INLAND_CROSSING_Z - AVENUE_INLAND_CROSSING_HALF_WIDTH; // -37.1

export function shouldSkipCrosswalkStripe(x: number): boolean {
  return Math.abs(x) < MEDIAN_NOSE_HALF_WIDTH;
}

export interface MedianNoseSpec {
  tipZ: number;
  joinZ: number;
  halfWidth: number;
  apronHalfWidth: number;
  crosswalkSouthZ: number;
  crosswalkNorthZ: number;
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
  planterBounds: { minX: -0.58, maxX: 0.58, minZ: -42.5, maxZ: -38.3 },
  lampPos: { x: 0.8, z: -34.12 },
  signPoleXs: [-0.32, 0.24],
  signPoleZ: -34.08,
};

export interface MedianNoseRig {
  colliders: ColliderAABB[];
  litMats: THREE.MeshStandardMaterial[];
  update: (quality: QualityLevel, lampGlow: number) => void;
}

export function createRedBrickTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createPixelCanvas(32, 32);
  ctx.fillStyle = '#9c8c7a';
  ctx.fillRect(0, 0, 32, 32);

  const brickTones = ['#b85442', '#c35d49', '#a94838', '#c96954', '#b04f3d'];
  const rows = 8;
  const cols = 4;
  const rowH = 32 / rows;
  const colW = 32 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = Math.round(c * colW + offset);
      const by = r * rowH;
      const tone = brickTones[Math.floor(hash2(c + 4, r, 317) * brickTones.length)];
      ctx.fillStyle = tone;
      ctx.fillRect(bx + 1, by + 1, colW - 1, rowH - 1);
      ctx.fillStyle = 'rgba(255, 224, 200, 0.14)';
      ctx.fillRect(bx + 1, by + 1, colW - 1, 1);
    }
  }
  return makeCrispTexture(canvas, 1, 1);
}

export function createStripedPoleTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createPixelCanvas(8, 32);
  const bands = 8;
  const bandH = 32 / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#d62b2b' : '#f4f2ec';
    ctx.fillRect(0, i * bandH, 8, bandH);
  }
  return makeCrispTexture(canvas, 1, 2);
}

function applyBrickWorldUVs(geometry: THREE.BufferGeometry, scale = 0.9) {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) * scale, position.getZ(i) * scale);
  }
  uv.needsUpdate = true;
}

/**
 * Creates a U-shaped tip profile in THREE.Shape coordinates (shapeY = -worldZ),
 * clipped cleanly along a flat horizontal back line `backShapeY` (e.g. -crosswalkSouthZ).
 */
function makeClippedHalfEllipsePath(
  centerShapeY: number,
  rx: number,
  rz: number,
  backShapeY: number,
  segments = 24,
  reverse = false,
): THREE.Vector2[] {
  const ratio = Math.max(-0.99, Math.min(0.99, (centerShapeY - backShapeY) / rz));
  const insetAngle = Math.asin(ratio);
  const startA = Math.PI + insetAngle;
  const endA = Math.PI * 2 - insetAngle;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = reverse ? 1 - i / segments : i / segments;
    const a = startA + (endA - startA) * t;
    pts.push(new THREE.Vector2(Math.cos(a) * rx, centerShapeY + Math.sin(a) * rz));
  }
  return pts;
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

function rectPoints(minX: number, maxX: number, minY: number, maxY: number, ccw = true): THREE.Vector2[] {
  return ccw
    ? [
        new THREE.Vector2(minX, minY),
        new THREE.Vector2(maxX, minY),
        new THREE.Vector2(maxX, maxY),
        new THREE.Vector2(minX, maxY),
      ]
    : [
        new THREE.Vector2(minX, minY),
        new THREE.Vector2(minX, maxY),
        new THREE.Vector2(maxX, maxY),
        new THREE.Vector2(maxX, minY),
      ];
}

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
  const noseGroup = new THREE.Group();
  noseGroup.name = 'median-nose-rig';
  group.add(noseGroup);

  const halfW = MEDIAN_NOSE_HALF_WIDTH; // 1.80
  const apronW = MEDIAN_NOSE_APRON_WIDTH; // 0.28 -> outer ±2.08
  const curbW = MEDIAN_NOSE_CURB_WIDTH; // 0.26 -> inner ±1.54
  const grassW = MEDIAN_NOSE_GRASS_WIDTH; // 0.68 -> inner ±0.86
  const edgingW = MEDIAN_NOSE_EDGING_WIDTH; // 0.08 -> brick ±0.78

  const tipCenterShapeY = -MEDIAN_CROSSWALK_SOUTH_Z; // 34.50
  const tipRz = MEDIAN_NOSE_TIP_Z - MEDIAN_CROSSWALK_SOUTH_Z; // 1.50
  const tipBackShapeY = -MEDIAN_CROSSWALK_SOUTH_Z; // 34.50
  const tipCurbBackShapeY = -(MEDIAN_CROSSWALK_SOUTH_Z - 0.18); // 34.32
  const tipEdgingBackShapeY = -(MEDIAN_CROSSWALK_SOUTH_Z - 0.25); // 34.25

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

  const addFlatExtrude = (
    shape: THREE.Shape,
    depth: number,
    baseY: number,
    material: THREE.Material,
    uvMode?: 'grass' | 'brick',
  ) => {
    const geo = trackGeo(
      new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2),
    );
    if (uvMode === 'grass') applyGrassWorldUVs(geo, GRASS_TILE_METERS);
    else if (uvMode === 'brick') applyBrickWorldUVs(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.y = baseY;
    mesh.receiveShadow = true;
    noseGroup.add(mesh);
    return mesh;
  };

  // ============================================================================
  // 1. TIP ISLAND (z = -34.50 to -33.00): concrete apron, raised curb, grass, edging, brick
  // ============================================================================
  // Flat concrete gutter apron flush on asphalt (y = 0.340..0.344), wrapping U-tip and crosswalk lip
  const tipApronShape = shapeFromPoints(
    makeClippedHalfEllipsePath(
      tipCenterShapeY,
      halfW + apronW,
      tipRz + apronW,
      -(MEDIAN_CROSSWALK_SOUTH_Z - 0.22),
    ),
  );
  addHoleFromPoints(
    tipApronShape,
    makeClippedHalfEllipsePath(tipCenterShapeY, halfW - 0.02, tipRz - 0.02, tipBackShapeY, 24, true),
  );
  addFlatExtrude(tipApronShape, 0.004, AVENUE_ROAD_Y, apronMat);

  // Solid raised curb sub-base & perimeter ring (y = 0.335..0.470, matching STRAIGHT_MEDIAN top = 0.47)
  const tipCurbBaseShape = shapeFromPoints(
    makeClippedHalfEllipsePath(tipCenterShapeY, halfW, tipRz, tipBackShapeY),
  );
  addFlatExtrude(tipCurbBaseShape, 0.135, 0.335, mats.curb);

  // Grass band (y = 0.470..0.475) as a clean C-arch polygon (no coincident hole edge)
  const tipGrassRx = halfW - curbW; // 1.54
  const tipGrassRz = tipRz - curbW; // 1.24
  const tipEdgingRx = tipGrassRx - grassW; // 0.86
  const tipEdgingRz = tipGrassRz - grassW; // 0.56
  const tipGrassShape = shapeFromPoints([
    ...makeClippedHalfEllipsePath(tipCenterShapeY, tipGrassRx, tipGrassRz, tipCurbBackShapeY, 24, false),
    ...makeClippedHalfEllipsePath(tipCenterShapeY, tipEdgingRx, tipEdgingRz, tipCurbBackShapeY, 20, true),
  ]);
  addFlatExtrude(tipGrassShape, 0.005, 0.47, mats.grass, 'grass');

  // Thin white edging (y = 0.470..0.480)
  const tipBrickRx = tipEdgingRx - edgingW; // 0.78
  const tipBrickRz = tipEdgingRz - edgingW; // 0.48
  const tipEdgingShape = shapeFromPoints(
    makeClippedHalfEllipsePath(tipCenterShapeY, tipEdgingRx, tipEdgingRz, tipCurbBackShapeY),
  );
  addHoleFromPoints(
    tipEdgingShape,
    makeClippedHalfEllipsePath(tipCenterShapeY, tipBrickRx, tipBrickRz, tipEdgingBackShapeY, 20, true),
  );
  addFlatExtrude(tipEdgingShape, 0.01, 0.47, edgingMat);

  // Red brick center paving (y = 0.470..0.477)
  const tipBrickShape = shapeFromPoints(
    makeClippedHalfEllipsePath(tipCenterShapeY, tipBrickRx, tipBrickRz, tipEdgingBackShapeY, 20),
  );
  addFlatExtrude(tipBrickShape, 0.007, 0.47, brickMat, 'brick');

  // ============================================================================
  // 2. REAR ISLAND BEHIND CROSSWALK (z = -44.50 to -37.10)
  // ============================================================================
  const rearFrontZ = MEDIAN_CROSSWALK_NORTH_Z; // -37.10
  const rearBackZ = MEDIAN_NOSE_JOIN_Z; // -44.50
  const rearCurbInnerZ = rearFrontZ - 0.18; // -37.28
  const rearBrickStartZ = rearFrontZ - 0.25; // -37.35
  const rearBrickEndZ = -43.22;
  const rearTurfJoinZ = -43.3;

  // Concrete gutter apron along sides & crosswalk lip (flush y = 0.340..0.344) as a U-bracket polygon
  const rearApronShape = shapeFromPoints([
    new THREE.Vector2(-halfW - apronW, -rearBackZ),
    new THREE.Vector2(-halfW - apronW, -(rearFrontZ + 0.22)),
    new THREE.Vector2(halfW + apronW, -(rearFrontZ + 0.22)),
    new THREE.Vector2(halfW + apronW, -rearBackZ),
    new THREE.Vector2(halfW - 0.02, -rearBackZ),
    new THREE.Vector2(halfW - 0.02, -rearFrontZ + 0.02),
    new THREE.Vector2(-halfW + 0.02, -rearFrontZ + 0.02),
    new THREE.Vector2(-halfW + 0.02, -rearBackZ),
  ]);
  addFlatExtrude(rearApronShape, 0.004, AVENUE_ROAD_Y, apronMat);

  // Solid raised curb platform (y = 0.335..0.470, connects seamlessly into STRAIGHT_MEDIAN at -44.5)
  const rearCurbShape = shapeFromPoints(rectPoints(-halfW, halfW, -rearBackZ, -rearFrontZ));
  addFlatExtrude(rearCurbShape, 0.135, 0.335, mats.curb);

  // Grass bands on left/right sides + full-width turf join at z = -43.3..-44.5
  const rearGrassLeft = shapeFromPoints(
    rectPoints(-tipGrassRx, -tipEdgingRx, -rearTurfJoinZ, -rearCurbInnerZ),
  );
  const rearGrassRight = shapeFromPoints(
    rectPoints(tipEdgingRx, tipGrassRx, -rearTurfJoinZ, -rearCurbInnerZ),
  );
  const rearGrassJoin = shapeFromPoints(
    rectPoints(-tipGrassRx, tipGrassRx, -rearBackZ, -rearTurfJoinZ),
  );
  for (const grassPart of [rearGrassLeft, rearGrassRight, rearGrassJoin]) {
    addFlatExtrude(grassPart, 0.005, 0.47, mats.grass, 'grass');
  }

  // Thin white edging framing the rear red brick bay (y = 0.470..0.480)
  const rearEdgingShape = shapeFromPoints(
    rectPoints(-tipEdgingRx, tipEdgingRx, -rearTurfJoinZ, -rearCurbInnerZ),
  );
  addHoleFromPoints(
    rearEdgingShape,
    rectPoints(-tipBrickRx, tipBrickRx, -rearBrickEndZ, -rearBrickStartZ, false),
  );
  addFlatExtrude(rearEdgingShape, 0.01, 0.47, edgingMat);

  // Red brick center paving behind crosswalk (y = 0.470..0.477)
  const rearBrickShape = shapeFromPoints(
    rectPoints(-tipBrickRx, tipBrickRx, -rearBrickEndZ, -rearBrickStartZ),
  );
  addFlatExtrude(rearBrickShape, 0.007, 0.47, brickMat, 'brick');

  // ============================================================================
  // 3. LOW BRICK PLANTER WITH FLOWERING SHRUBS BEHIND CROSSWALK
  // ============================================================================
  const { minX: plMinX, maxX: plMaxX, minZ: plMinZ, maxZ: plMaxZ } = MEDIAN_NOSE_SPEC.planterBounds;
  const planterHalfW = (plMaxX - plMinX) * 0.5; // 0.58
  const planterArcCenterShapeY = -(plMaxZ - planterHalfW); // 38.88
  const wallThick = 0.12;

  const planterOuterPts = [
    new THREE.Vector2(plMinX, -plMinZ),
    ...makeClippedHalfEllipsePath(planterArcCenterShapeY, planterHalfW, planterHalfW, planterArcCenterShapeY, 16),
    new THREE.Vector2(plMaxX, -plMinZ),
  ];
  const planterShape = shapeFromPoints(planterOuterPts);
  const innerHalfW = planterHalfW - wallThick;
  const planterInnerPts = [
    new THREE.Vector2(plMinX + wallThick, -plMinZ - wallThick),
    ...makeClippedHalfEllipsePath(
      planterArcCenterShapeY,
      innerHalfW,
      innerHalfW,
      planterArcCenterShapeY,
      16,
    ),
    new THREE.Vector2(plMaxX - wallThick, -plMinZ - wallThick),
  ];
  addHoleFromPoints(planterShape, planterInnerPts.slice().reverse());
  addFlatExtrude(planterShape, 0.24, 0.477, brickMat, 'brick');

  // Soil bed inside the planter
  const soilShape = shapeFromPoints(planterInnerPts);
  addFlatExtrude(soilShape, 0.18, 0.477, soilMat);

  // Flowering shrubs inside the planter (reusing createShrubKit)
  const leafTints = ['#6ea848', '#5e9942', '#7cb352', '#64a146'];
  const blossomTints = ['#ea5d82', '#f5cb52', '#f2825e', '#f7f0dc'];
  const shrubMounts: ShrubMount[] = [-38.9, -39.7, -40.5, -41.3, -42.05].map((z, idx) => ({
    x: (idx % 2 === 0 ? 1 : -1) * 0.12,
    z,
    ground: 0.65,
    yaw: idx * 1.43 + 0.3,
    scaleX: 0.88 + (idx % 3) * 0.06,
    scaleY: 0.86 + ((idx + 1) % 3) * 0.08,
    scaleZ: 0.88 + ((idx + 2) % 3) * 0.06,
    leafTint: leafTints[idx % leafTints.length],
    blossomTint: blossomTints[idx % blossomTints.length],
  }));
  const updateShrubs = createShrubKit(
    shrubTextures.leaf,
    shrubTextures.blossom,
    trackGeo,
    trackMat,
    { castShadow: true, receiveShadow: true, cardCount: 6 },
  ).build(noseGroup, shrubMounts, 3);

  // ============================================================================
  // 4. BLACK LAMP POST & TWO RED-AND-WHITE STRIPED SIGN POLES WITH BLUE SIGN
  // ============================================================================
  // Black decorative lamp post near the tip
  const { x: lampX, z: lampZ } = MEDIAN_NOSE_SPEC.lampPos;
  const lampGroup = new THREE.Group();
  lampGroup.position.set(lampX, 0.477, lampZ);

  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.22)), blackIronMat);
  plinth.position.y = 0.07;
  const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.09, 0.48, 8)), blackIronMat);
  collar.position.y = 0.38;
  const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.05, 2.85, 8)), blackIronMat);
  shaft.position.y = 2.04;
  const lanternBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.09, 0.26, 6)), lampBulbMat);
  lanternBody.position.y = 3.58;
  const lanternCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.18, 0.14, 6)), blackIronMat);
  lanternCap.position.y = 3.78;
  lampGroup.add(plinth, collar, shaft, lanternBody, lanternCap);
  noseGroup.add(lampGroup);

  // Two red-and-white striped sign poles with blue directional sign near the tip
  const poleH = 2.65;
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, poleH, 8));
  const poleBaseGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.07, 0.06, 8));
  const signZ = MEDIAN_NOSE_SPEC.signPoleZ;
  for (const px of MEDIAN_NOSE_SPEC.signPoleXs) {
    const base = new THREE.Mesh(poleBaseGeo, blackIronMat);
    base.position.set(px, 0.477 + 0.03, signZ);
    const pole = new THREE.Mesh(poleGeo, stripeMat);
    pole.position.set(px, 0.477 + poleH * 0.5, signZ);
    noseGroup.add(base, pole);
  }

  const signTex = roadSignTexture(['PHẠM VĂN ĐỒNG', '◄ VÕ NGUYÊN GIÁP ►'], '#0f5c96');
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
  const signCenterX = (MEDIAN_NOSE_SPEC.signPoleXs[0] + MEDIAN_NOSE_SPEC.signPoleXs[1]) * 0.5;
  const signBoard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.12, 0.54, 0.05)),
    [signBackMat, signBackMat, signBackMat, signBackMat, signFaceMat, signFaceMat],
  );
  signBoard.position.set(signCenterX, 0.477 + 2.38, signZ + 0.04);
  noseGroup.add(signBoard);

  // ============================================================================
  // 5. COLLIDERS (TIP & REAR RAISED ISLANDS ONLY; CROSSWALK PASSAGE STAYS OPEN)
  // ============================================================================
  const colliders: ColliderAABB[] = [
    {
      id: 'median-nose-tip',
      minX: -halfW,
      maxX: halfW,
      minZ: MEDIAN_CROSSWALK_SOUTH_Z,
      maxZ: MEDIAN_NOSE_TIP_Z,
      tag: 'prop',
    },
    {
      id: 'median-nose-rear',
      minX: -halfW,
      maxX: halfW,
      minZ: MEDIAN_NOSE_JOIN_Z,
      maxZ: MEDIAN_CROSSWALK_NORTH_Z,
      tag: 'prop',
    },
  ];

  return {
    colliders,
    litMats,
    update: (quality, lampGlow) => {
      updateShrubs(quality);
      lampBulbMat.emissiveIntensity = 0.25 + lampGlow * 2.4;
    },
  };
}
