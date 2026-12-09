import * as THREE from 'three';
import type { ColliderAABB, QualityLevel } from '../../types/game';
import { applyGrassWorldUVs, createShrubKit, GRASS_TILE_METERS, type ShrubMount } from '../foliage';
import { hash2 } from '../math';
import { createPixelCanvas, makeCrispTexture } from '../textures';
import { roadSignTexture } from './signs';

export type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
export type TrackMaterial = <T extends THREE.Material>(material: T) => T;
export type TrackTexture = <T extends THREE.Texture>(texture: T) => T;

export type OrthogonalTipDir = '+z' | '-z' | '+x' | '-x';

export interface MedianNoseApronSplit {
  /** Longitudinal world coordinate where junction apron meets outer coastal apron. */
  splitAlong: number;
  junctionApronY: number;
  junctionApronDepth: number;
  outerApronY: number;
  outerApronDepth: number;
}

export interface MedianNosePlanterSpec {
  /** Longitudinal bounds [backAlong, frontAlong] in world coordinates along arm axis. */
  backAlong: number;
  frontAlong: number;
  halfWidth: number;
  wallThick: number;
  height: number;
  soilHeight: number;
  /** Number of longitudinal sample divisions along straight side walls when curving (0 = none). */
  sideSampleDivisions?: number;
  shrubGround: number;
  shrubs: readonly {
    along: number;
    acrossOffset: number;
    yaw: number;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
    leafTint: string;
    blossomTint?: string;
    applyCurveToZ?: boolean;
  }[];
  tipShrub?: {
    along: number;
    acrossOffset: number;
    ground: number;
    yaw: number;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
    leafTint: string;
    blossomTint?: string;
  };
}

export interface MedianNoseLampSpec {
  along: number;
  acrossOffset: number;
  plinth: readonly [number, number, number];
  collar: readonly [number, number, number, number]; // [rTop, rBot, h, y]
  shaft: readonly [number, number, number, number]; // [rTop, rBot, h, y]
  lantern: readonly [number, number, number, number]; // [rTop, rBot, h, y]
  cap: readonly [number, number, number]; // [r, h, y]
}

export interface MedianNoseSignSpec {
  poleAlong: number;
  poleAcrossOffsets: readonly [number, number];
  poleRadius: number;
  poleHeight: number;
  poleBase: readonly [number, number, number]; // [rTop, rBot, h]
  boardSize: readonly [number, number, number]; // [w, h, d]
  boardAlongOffset: number;
  boardCenterYOffset: number;
  boardRotationY: number;
  lines: string[];
  background: string;
  trackSignTexture?: boolean;
}

export interface MedianNoseArmSpec {
  id: string;
  tipDir: OrthogonalTipDir;
  /** Center coordinate along the perpendicular axis (X for ±z arms, Z for ±x arms). */
  centerAcross: number;
  /** World coordinate of tip apex along the arm's axis. */
  tip: number;
  /** World coordinate of crosswalk inner edge (facing tip island). */
  crossingInner: number;
  /** World coordinate of crosswalk outer edge (facing rear island). */
  crossingOuter: number;
  /** World coordinate where rear island joins the straight/curved median. */
  join: number;
  /** World coordinate where longitudinal avenue/roadway edge markings must stop. */
  markingCutoff: number;
  halfWidth: number;
  apronWidth: number;
  curbWidth: number;
  grassWidth: number;
  edgingWidth: number;
  apronLip: number;
  curbInset: number;
  brickInset: number;
  /** Optional tip-island curb/brick cut inset override (defaults to curbInset / brickInset). */
  tipCurbInset?: number;
  tipBrickInset?: number;
  rearTurfJoinDist: number;
  rearBrickEndDist: number;
  elevations: {
    tipApronY: number;
    tipApronDepth: number;
    rearApronY: number;
    rearApronDepth: number;
    curbBaseY: number;
    curbTopY: number;
    grassTopY: number;
    grassDepth: number;
    edgingTopY: number;
    edgingDepth: number;
    brickTopY: number;
    brickDepth: number;
  };
  segments: {
    tipOuter: number;
    tipInner: number;
    tipEdgingOuter?: number;
    extrudeCurve: number;
    planter: number;
  };
  /** Optional split elevation apron for rear island (e.g. junction asphalt -> coastal asphalt). */
  rearApronSplit?: MedianNoseApronSplit;
  /** Optional longitudinal subdivision step for rear island strips when curved. */
  lateralSubdivideStep?: number;
  /** Optional narrower step for rear turf join strip when curved. */
  joinSubdivideStep?: number;
  /** Optional horizontal Z curve distortion (used by curved coastal arm). */
  curveOffsetZ?: (x: number) => number;
  /** Optional Z offset applied to the rear collider AABB (matches legacy bay-curve collar). */
  rearColliderZShift?: number;
  planter: MedianNosePlanterSpec;
  lamp: MedianNoseLampSpec;
  sign: MedianNoseSignSpec;
  colliders: {
    tipId: string;
    rearId: string;
  };
}

export interface MedianNoseRig {
  colliders: ColliderAABB[];
  litMats: THREE.MeshStandardMaterial[];
  update: (quality: QualityLevel, lampGlow: number) => void;
}

export function shouldSkipMedianCrosswalkStripe(
  acrossCoord: number,
  centerAcross: number,
  halfWidth: number,
): boolean {
  return Math.abs(acrossCoord - centerAcross) < halfWidth;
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

export interface MedianNoseSharedResources {
  apronMat: THREE.MeshStandardMaterial;
  edgingMat: THREE.MeshStandardMaterial;
  brickMat: THREE.MeshStandardMaterial;
  soilMat: THREE.MeshStandardMaterial;
  blackIronMat: THREE.MeshStandardMaterial;
  lampBulbMat: THREE.MeshStandardMaterial;
  stripeMat: THREE.MeshStandardMaterial;
  signBackMat: THREE.MeshStandardMaterial;
}

export function createMedianNoseSharedResources(
  trackMat: TrackMaterial,
  trackTex: TrackTexture,
): MedianNoseSharedResources {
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
  const signBackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c4c8cc', roughness: 0.65, metalness: 0.3 }),
  );
  return {
    apronMat,
    edgingMat,
    brickMat,
    soilMat,
    blackIronMat,
    lampBulbMat,
    stripeMat,
    signBackMat,
  };
}

function applyBrickWorldUVs(geometry: THREE.BufferGeometry, scale = 0.9) {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) * scale, position.getZ(i) * scale);
  }
  uv.needsUpdate = true;
}

function applyHorizontalCurveZ(geometry: THREE.BufferGeometry, curveOffsetZ: (x: number) => number) {
  const pos = geometry.attributes.position;
  let shifted = false;
  for (let i = 0; i < pos.count; i++) {
    const offset = curveOffsetZ(pos.getX(i));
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

interface AxisBasis {
  dirSign: 1 | -1;
  isXAxis: boolean;
  /** Converts world (along, acrossOffset) to THREE.Shape (shapeX, shapeY = -worldZ). */
  toShapePoint: (along: number, acrossOffset: number) => THREE.Vector2;
  /** Converts world (along, acrossOffset) to world (x, z). */
  toWorldXZ: (along: number, acrossOffset: number) => [number, number];
  /** Tip unit vector in THREE.Shape space. */
  tipShapeVec: readonly [number, number];
  /** Unit vector in THREE.Shape space corresponding to +1 acrossOffset. */
  acrossShapeVec: readonly [number, number];
}

function createAxisBasis(tipDir: OrthogonalTipDir, centerAcross: number): AxisBasis {
  switch (tipDir) {
    case '+z':
      return {
        dirSign: 1,
        isXAxis: false,
        toShapePoint: (along, acrossOffset) => new THREE.Vector2(centerAcross + acrossOffset, -along),
        toWorldXZ: (along, acrossOffset) => [centerAcross + acrossOffset, along],
        tipShapeVec: [0, -1],
        acrossShapeVec: [1, 0],
      };
    case '-z':
      return {
        dirSign: -1,
        isXAxis: false,
        toShapePoint: (along, acrossOffset) => new THREE.Vector2(centerAcross + acrossOffset, -along),
        toWorldXZ: (along, acrossOffset) => [centerAcross + acrossOffset, along],
        tipShapeVec: [0, 1],
        acrossShapeVec: [1, 0],
      };
    case '+x':
      return {
        dirSign: 1,
        isXAxis: true,
        toShapePoint: (along, acrossOffset) => new THREE.Vector2(along, -(centerAcross + acrossOffset)),
        toWorldXZ: (along, acrossOffset) => [along, centerAcross + acrossOffset],
        tipShapeVec: [1, 0],
        acrossShapeVec: [0, -1],
      };
    case '-x':
      return {
        dirSign: -1,
        isXAxis: true,
        toShapePoint: (along, acrossOffset) => new THREE.Vector2(along, -(centerAcross + acrossOffset)),
        toWorldXZ: (along, acrossOffset) => [along, centerAcross + acrossOffset],
        tipShapeVec: [-1, 0],
        acrossShapeVec: [0, -1],
      };
  }
}

function ensureWinding(pts: THREE.Vector2[], wantClockwise: boolean): THREE.Vector2[] {
  const isCW = THREE.ShapeUtils.isClockWise(pts);
  return isCW === wantClockwise ? pts : pts.slice().reverse();
}

function shapeFromPoints(pts: THREE.Vector2[]): THREE.Shape {
  const ccw = ensureWinding(pts, false);
  const shape = new THREE.Shape();
  shape.moveTo(ccw[0].x, ccw[0].y);
  for (let i = 1; i < ccw.length; i++) shape.lineTo(ccw[i].x, ccw[i].y);
  shape.closePath();
  return shape;
}

function addHoleFromPoints(shape: THREE.Shape, pts: THREE.Vector2[]) {
  const cw = ensureWinding(pts, true);
  const path = new THREE.Path();
  path.moveTo(cw[0].x, cw[0].y);
  for (let i = 1; i < cw.length; i++) path.lineTo(cw[i].x, cw[i].y);
  path.closePath();
  shape.holes.push(path);
}

/**
 * Generates an orthogonal U-tip half-ellipse in THREE.Shape coordinates,
 * clipped cleanly at `cutAlong` along the arm's axis. Always CCW in shape space.
 */
function makeClippedArmHalfEllipse(
  basis: AxisBasis,
  centerAlong: number,
  rAlong: number,
  rAcross: number,
  cutAlong: number,
  segments: number,
  reverse = false,
): THREE.Vector2[] {
  const signedCutOffset = (cutAlong - centerAlong) * basis.dirSign;
  const ratio = Math.max(-0.99, Math.min(0.99, signedCutOffset / rAlong));
  const halfSpan = Math.acos(ratio);
  const centerShape = basis.toShapePoint(centerAlong, 0);
  const [tx, ty] = basis.tipShapeVec;
  const [ax, ay] = basis.acrossShapeVec;

  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = reverse ? 1 - i / segments : i / segments;
    const delta = -halfSpan + 2 * halfSpan * t;
    const alongComp = Math.cos(delta) * rAlong;
    const acrossComp = Math.sin(delta) * rAcross;
    pts.push(
      new THREE.Vector2(
        centerShape.x + alongComp * tx + acrossComp * ax,
        centerShape.y + alongComp * ty + acrossComp * ay,
      ),
    );
  }
  return pts;
}

function makeSubdividedRectPoints(
  basis: AxisBasis,
  alongA: number,
  alongB: number,
  acrossA: number,
  acrossB: number,
  subdivideStep?: number,
): THREE.Vector2[] {
  const minAlong = Math.min(alongA, alongB);
  const maxAlong = Math.max(alongA, alongB);
  const minAcross = Math.min(acrossA, acrossB);
  const maxAcross = Math.max(acrossA, acrossB);
  if (!subdivideStep || subdivideStep <= 0) {
    return ensureWinding(
      [
        basis.toShapePoint(minAlong, minAcross),
        basis.toShapePoint(maxAlong, minAcross),
        basis.toShapePoint(maxAlong, maxAcross),
        basis.toShapePoint(minAlong, maxAcross),
      ],
      false,
    );
  }
  const count = Math.max(1, Math.ceil((maxAlong - minAlong) / subdivideStep));
  const samples = Array.from({ length: count + 1 }, (_, i) => minAlong + ((maxAlong - minAlong) * i) / count);
  return ensureWinding(
    [
      ...samples.map((s) => basis.toShapePoint(s, minAcross)),
      ...samples.slice().reverse().map((s) => basis.toShapePoint(s, maxAcross)),
    ],
    false,
  );
}

export interface MedianNoseBuilderContext {
  noseGroup: THREE.Group;
  shared: MedianNoseSharedResources;
  litMats: THREE.MeshStandardMaterial[];
  colliders: ColliderAABB[];
  shrubMounts: ShrubMount[];
  addArm: (spec: MedianNoseArmSpec) => void;
  finish: () => MedianNoseRig;
}

export function createMedianNoseBuilder(
  group: THREE.Group,
  mats: { curb: THREE.Material; grass: THREE.Material },
  shrubTextures: { leaf: THREE.Texture; blossom: THREE.Texture },
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
  trackTex: TrackTexture,
  rigName: string,
  lowShrubCount: number,
  options?: { shrubsBeforeProps?: boolean },
): MedianNoseBuilderContext {
  const noseGroup = new THREE.Group();
  noseGroup.name = rigName;
  group.add(noseGroup);

  const shared = createMedianNoseSharedResources(trackMat, trackTex);
  const litMats: THREE.MeshStandardMaterial[] = [];
  const colliders: ColliderAABB[] = [];
  const shrubMounts: ShrubMount[] = [];
  const deferredProps: Array<() => void> = [];
  const shrubsBeforeProps = options?.shrubsBeforeProps ?? false;

  // Cache sign materials & pole/lamp geometries across arms that share dimensions
  const signFaceCache = new Map<string, THREE.MeshStandardMaterial>();
  const boxGeoCache = new Map<string, THREE.BoxGeometry>();
  const cylGeoCache = new Map<string, THREE.CylinderGeometry>();
  const coneGeoCache = new Map<string, THREE.ConeGeometry>();

  const getBoxGeo = (w: number, h: number, d: number) => {
    const key = `${w}|${h}|${d}`;
    let geo = boxGeoCache.get(key);
    if (!geo) {
      geo = trackGeo(new THREE.BoxGeometry(w, h, d));
      boxGeoCache.set(key, geo);
    }
    return geo;
  };
  const getCylGeo = (rt: number, rb: number, h: number, seg: number) => {
    const key = `${rt}|${rb}|${h}|${seg}`;
    let geo = cylGeoCache.get(key);
    if (!geo) {
      geo = trackGeo(new THREE.CylinderGeometry(rt, rb, h, seg));
      cylGeoCache.set(key, geo);
    }
    return geo;
  };
  const getConeGeo = (r: number, h: number, seg: number) => {
    const key = `${r}|${h}|${seg}`;
    let geo = coneGeoCache.get(key);
    if (!geo) {
      geo = trackGeo(new THREE.ConeGeometry(r, h, seg));
      coneGeoCache.set(key, geo);
    }
    return geo;
  };

  const addArm = (spec: MedianNoseArmSpec) => {
    const basis = createAxisBasis(spec.tipDir, spec.centerAcross);
    const dir = basis.dirSign;
    const halfW = spec.halfWidth;
    const apronW = spec.apronWidth;
    const curbW = spec.curbWidth;
    const grassW = spec.grassWidth;
    const edgingW = spec.edgingWidth;
    const el = spec.elevations;

    const addExtrude = (
      shape: THREE.Shape,
      depth: number,
      baseY: number,
      material: THREE.Material,
      uvMode?: 'grass' | 'brick',
    ) => {
      const geo = trackGeo(
        new THREE.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: false,
          curveSegments: spec.segments.extrudeCurve,
        }).rotateX(-Math.PI / 2),
      );
      if (spec.curveOffsetZ) applyHorizontalCurveZ(geo, spec.curveOffsetZ);
      if (uvMode === 'grass') applyGrassWorldUVs(geo, GRASS_TILE_METERS, spec.curveOffsetZ);
      else if (uvMode === 'brick') applyBrickWorldUVs(geo);
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.y = baseY;
      mesh.receiveShadow = true;
      noseGroup.add(mesh);
      return mesh;
    };

    // ======================================================================
    // 1. TIP ISLAND (between crossingInner and tip)
    // ======================================================================
    const tipCenterAlong = spec.crossingInner;
    const tipRAlong = Math.abs(spec.tip - spec.crossingInner);
    const tipCurbCutAlong = spec.crossingInner + dir * (spec.tipCurbInset ?? spec.curbInset);
    const tipBrickCutAlong = spec.crossingInner + dir * (spec.tipBrickInset ?? spec.brickInset);
    const tipApronCutAlong = spec.crossingInner - dir * spec.apronLip;

    const tipApronShape = shapeFromPoints(
      makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipRAlong + apronW,
        halfW + apronW,
        tipApronCutAlong,
        spec.segments.tipOuter,
      ),
    );
    addHoleFromPoints(
      tipApronShape,
      makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipRAlong - 0.02,
        halfW - 0.02,
        tipCenterAlong,
        spec.segments.tipOuter,
      ),
    );
    addExtrude(tipApronShape, el.tipApronDepth, el.tipApronY, shared.apronMat);

    const tipCurbShape = shapeFromPoints(
      makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipRAlong,
        halfW,
        tipCenterAlong,
        spec.segments.tipOuter,
      ),
    );
    addExtrude(tipCurbShape, el.curbTopY - el.curbBaseY, el.curbBaseY, mats.curb);

    const tipGrassRAlong = tipRAlong - curbW;
    const tipGrassRAcross = halfW - curbW;
    const tipEdgingRAlong = tipGrassRAlong - grassW;
    const tipEdgingRAcross = tipGrassRAcross - grassW;
    const tipGrassPts = [
      ...makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipGrassRAlong,
        tipGrassRAcross,
        tipCurbCutAlong,
        spec.segments.tipOuter,
      ),
      ...makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipEdgingRAlong,
        tipEdgingRAcross,
        tipCurbCutAlong,
        spec.segments.tipInner,
        true,
      ),
    ];
    addExtrude(
      shapeFromPoints(tipGrassPts),
      el.grassDepth,
      el.grassTopY - el.grassDepth,
      mats.grass,
      'grass',
    );

    const tipBrickRAlong = tipEdgingRAlong - edgingW;
    const tipBrickRAcross = tipEdgingRAcross - edgingW;
    const tipEdgingShape = shapeFromPoints(
      makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipEdgingRAlong,
        tipEdgingRAcross,
        tipCurbCutAlong,
        spec.segments.tipEdgingOuter ?? spec.segments.tipInner,
      ),
    );
    addHoleFromPoints(
      tipEdgingShape,
      makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipBrickRAlong,
        tipBrickRAcross,
        tipBrickCutAlong,
        spec.segments.tipInner,
      ),
    );
    addExtrude(
      tipEdgingShape,
      el.edgingDepth,
      el.edgingTopY - el.edgingDepth,
      shared.edgingMat,
    );

    const tipBrickShape = shapeFromPoints(
      makeClippedArmHalfEllipse(
        basis,
        tipCenterAlong,
        tipBrickRAlong,
        tipBrickRAcross,
        tipBrickCutAlong,
        spec.segments.tipInner,
      ),
    );
    addExtrude(
      tipBrickShape,
      el.brickDepth,
      el.brickTopY - el.brickDepth,
      shared.brickMat,
      'brick',
    );

    // ======================================================================
    // 2. REAR ISLAND BEHIND CROSSWALK (between crossingOuter and join)
    // ======================================================================
    const rearFront = spec.crossingOuter;
    const rearBack = spec.join;
    const rearCurbInner = rearFront - dir * spec.curbInset;
    const rearBrickStart = rearFront - dir * spec.brickInset;
    const rearTurfJoin = rearBack + dir * spec.rearTurfJoinDist;
    const rearBrickEnd = rearBack + dir * spec.rearBrickEndDist;
    const subStep = spec.lateralSubdivideStep;
    const joinStep = spec.joinSubdivideStep ?? subStep;

    if (spec.rearApronSplit) {
      const sp = spec.rearApronSplit;
      const lipAlong = rearFront + dir * spec.apronLip;
      const junSplit = sp.splitAlong;
      const rearJunApron = shapeFromPoints([
        basis.toShapePoint(junSplit, -halfW - apronW),
        basis.toShapePoint(lipAlong, -halfW - apronW),
        basis.toShapePoint(lipAlong, halfW + apronW),
        basis.toShapePoint(junSplit, halfW + apronW),
        basis.toShapePoint(junSplit, halfW - 0.02),
        basis.toShapePoint(rearFront - dir * 0.02, halfW - 0.02),
        basis.toShapePoint(rearFront - dir * 0.02, -halfW + 0.02),
        basis.toShapePoint(junSplit, -halfW + 0.02),
      ]);
      addExtrude(rearJunApron, sp.junctionApronDepth, sp.junctionApronY, shared.apronMat);

      const outerApronNeg = shapeFromPoints(
        makeSubdividedRectPoints(basis, rearBack, junSplit, -halfW - apronW, -halfW + 0.02, subStep),
      );
      const outerApronPos = shapeFromPoints(
        makeSubdividedRectPoints(basis, rearBack, junSplit, halfW - 0.02, halfW + apronW, subStep),
      );
      addExtrude(outerApronPos, sp.outerApronDepth, sp.outerApronY, shared.apronMat);
      addExtrude(outerApronNeg, sp.outerApronDepth, sp.outerApronY, shared.apronMat);
    } else {
      const lipAlong = rearFront + dir * spec.apronLip;
      const rearApronShape = shapeFromPoints([
        basis.toShapePoint(rearBack, -halfW - apronW),
        basis.toShapePoint(lipAlong, -halfW - apronW),
        basis.toShapePoint(lipAlong, halfW + apronW),
        basis.toShapePoint(rearBack, halfW + apronW),
        basis.toShapePoint(rearBack, halfW - 0.02),
        basis.toShapePoint(rearFront - dir * 0.02, halfW - 0.02),
        basis.toShapePoint(rearFront - dir * 0.02, -halfW + 0.02),
        basis.toShapePoint(rearBack, -halfW + 0.02),
      ]);
      addExtrude(rearApronShape, el.rearApronDepth, el.rearApronY, shared.apronMat);
    }

    const rearCurbShape = shapeFromPoints(
      makeSubdividedRectPoints(basis, rearBack, rearFront, -halfW, halfW, subStep),
    );
    addExtrude(rearCurbShape, el.curbTopY - el.curbBaseY, el.curbBaseY, mats.curb);

    const rearGrassNeg = shapeFromPoints(
      makeSubdividedRectPoints(basis, rearTurfJoin, rearCurbInner, -tipGrassRAcross, -tipEdgingRAcross, subStep),
    );
    const rearGrassPos = shapeFromPoints(
      makeSubdividedRectPoints(basis, rearTurfJoin, rearCurbInner, tipEdgingRAcross, tipGrassRAcross, subStep),
    );
    const rearGrassJoin = shapeFromPoints(
      makeSubdividedRectPoints(basis, rearBack, rearTurfJoin, -tipGrassRAcross, tipGrassRAcross, joinStep),
    );
    for (const grassPart of [rearGrassNeg, rearGrassPos, rearGrassJoin]) {
      addExtrude(grassPart, el.grassDepth, el.grassTopY - el.grassDepth, mats.grass, 'grass');
    }

    const rearEdgingShape = shapeFromPoints(
      makeSubdividedRectPoints(basis, rearTurfJoin, rearCurbInner, -tipEdgingRAcross, tipEdgingRAcross, subStep),
    );
    addHoleFromPoints(
      rearEdgingShape,
      makeSubdividedRectPoints(basis, rearBrickEnd, rearBrickStart, -tipBrickRAcross, tipBrickRAcross, subStep),
    );
    addExtrude(
      rearEdgingShape,
      el.edgingDepth,
      el.edgingTopY - el.edgingDepth,
      shared.edgingMat,
    );

    const rearBrickShape = shapeFromPoints(
      makeSubdividedRectPoints(basis, rearBrickEnd, rearBrickStart, -tipBrickRAcross, tipBrickRAcross, subStep),
    );
    addExtrude(
      rearBrickShape,
      el.brickDepth,
      el.brickTopY - el.brickDepth,
      shared.brickMat,
      'brick',
    );

    // ======================================================================
    // 3. LOW BRICK PLANTER WITH FLOWERING SHRUBS
    // ======================================================================
    const pl = spec.planter;
    const plHalfW = pl.halfWidth;
    const plThick = pl.wallThick;
    const plArcCenterAlong = pl.frontAlong - dir * plHalfW;
    const plInnerBackAlong = pl.backAlong + dir * plThick;
    const plInnerHalfW = plHalfW - plThick;

    const sideSamples = pl.sideSampleDivisions && pl.sideSampleDivisions > 0
      ? Array.from(
          { length: pl.sideSampleDivisions },
          (_, i) => plArcCenterAlong + (pl.backAlong - plArcCenterAlong) * ((i + 1) / (pl.sideSampleDivisions! + 1)),
        )
      : [];

    const buildStadiumLoop = (backA: number, r: number) => {
      const arcPts = makeClippedArmHalfEllipse(
        basis,
        plArcCenterAlong,
        r,
        r,
        plArcCenterAlong,
        spec.segments.planter,
        true,
      );
      return [
        ...sideSamples.map((s) => basis.toShapePoint(s, -r)),
        basis.toShapePoint(backA, -r),
        basis.toShapePoint(backA, r),
        ...sideSamples.slice().reverse().map((s) => basis.toShapePoint(s, r)),
        ...arcPts,
      ];
    };

    const planterOuterPts = buildStadiumLoop(pl.backAlong, plHalfW);
    const planterInnerPts = buildStadiumLoop(plInnerBackAlong, plInnerHalfW);

    const planterShape = shapeFromPoints(planterOuterPts);
    addHoleFromPoints(planterShape, planterInnerPts);
    addExtrude(planterShape, pl.height, el.brickTopY, shared.brickMat, 'brick');

    const soilShape = shapeFromPoints(planterInnerPts);
    addExtrude(soilShape, pl.soilHeight, el.brickTopY, shared.soilMat);

    for (const s of pl.shrubs) {
      const [wx, wz] = basis.toWorldXZ(s.along, s.acrossOffset);
      const curveShift = s.applyCurveToZ && spec.curveOffsetZ ? spec.curveOffsetZ(wx) : 0;
      shrubMounts.push({
        x: wx,
        z: wz + curveShift,
        ground: pl.shrubGround,
        yaw: s.yaw,
        scaleX: s.scaleX,
        scaleY: s.scaleY,
        scaleZ: s.scaleZ,
        leafTint: s.leafTint,
        blossomTint: s.blossomTint,
      });
    }
    if (pl.tipShrub) {
      const ts = pl.tipShrub;
      const [wx, wz] = basis.toWorldXZ(ts.along, ts.acrossOffset);
      shrubMounts.push({
        x: wx,
        z: wz,
        ground: ts.ground,
        yaw: ts.yaw,
        scaleX: ts.scaleX,
        scaleY: ts.scaleY,
        scaleZ: ts.scaleZ,
        leafTint: ts.leafTint,
        blossomTint: ts.blossomTint,
      });
    }

    // ======================================================================
    // 4. LAMP POST & TWO STRIPED SIGN POLES WITH DIRECTIONAL SIGN
    // ======================================================================
    const emitFurnishings = () => {
      const lp = spec.lamp;
      const [lampX, lampZ] = basis.toWorldXZ(lp.along, lp.acrossOffset);
      const lampGroup = new THREE.Group();
      lampGroup.position.set(lampX, el.brickTopY, lampZ);

      const plinth = new THREE.Mesh(getBoxGeo(lp.plinth[0], lp.plinth[1], lp.plinth[2]), shared.blackIronMat);
      plinth.position.y = lp.plinth[1] * 0.5;
      const collar = new THREE.Mesh(
        getCylGeo(lp.collar[0], lp.collar[1], lp.collar[2], 8),
        shared.blackIronMat,
      );
      collar.position.y = lp.collar[3];
      const shaft = new THREE.Mesh(
        getCylGeo(lp.shaft[0], lp.shaft[1], lp.shaft[2], 8),
        shared.blackIronMat,
      );
      shaft.position.y = lp.shaft[3];
      const lanternBody = new THREE.Mesh(
        getCylGeo(lp.lantern[0], lp.lantern[1], lp.lantern[2], 6),
        shared.lampBulbMat,
      );
      lanternBody.position.y = lp.lantern[3];
      const lanternCap = new THREE.Mesh(getConeGeo(lp.cap[0], lp.cap[1], 6), shared.blackIronMat);
      lanternCap.position.y = lp.cap[2];
      lampGroup.add(plinth, collar, shaft, lanternBody, lanternCap);
      noseGroup.add(lampGroup);

      const sg = spec.sign;
      const poleGeo = getCylGeo(sg.poleRadius, sg.poleRadius, sg.poleHeight, 8);
      const poleBaseGeo = getCylGeo(sg.poleBase[0], sg.poleBase[1], sg.poleBase[2], 8);
      for (const acrossOff of sg.poleAcrossOffsets) {
        const [px, pz] = basis.toWorldXZ(sg.poleAlong, acrossOff);
        const base = new THREE.Mesh(poleBaseGeo, shared.blackIronMat);
        base.position.set(px, el.brickTopY + sg.poleBase[2] * 0.5, pz);
        const pole = new THREE.Mesh(poleGeo, shared.stripeMat);
        pole.position.set(px, el.brickTopY + sg.poleHeight * 0.5, pz);
        noseGroup.add(base, pole);
      }

      const signKey = `${sg.background}|${sg.lines.join('\n')}`;
      let signFaceMat = signFaceCache.get(signKey);
      if (!signFaceMat) {
        const rawTex = roadSignTexture(sg.lines, sg.background);
        const signTex = sg.trackSignTexture ? trackTex(rawTex) : rawTex;
        signFaceMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: signTex,
            emissiveMap: signTex,
            emissive: '#ffffff',
            emissiveIntensity: 0.08,
            roughness: 0.6,
          }),
        );
        signFaceCache.set(signKey, signFaceMat);
        litMats.push(signFaceMat);
      }

      const signAcrossCenter = (sg.poleAcrossOffsets[0] + sg.poleAcrossOffsets[1]) * 0.5;
      const [boardX, boardZ] = basis.toWorldXZ(sg.poleAlong + sg.boardAlongOffset, signAcrossCenter);
      const signBoard = new THREE.Mesh(getBoxGeo(sg.boardSize[0], sg.boardSize[1], sg.boardSize[2]), [
        shared.signBackMat,
        shared.signBackMat,
        shared.signBackMat,
        shared.signBackMat,
        signFaceMat,
        signFaceMat,
      ]);
      signBoard.position.set(boardX, el.brickTopY + sg.boardCenterYOffset, boardZ);
      signBoard.rotation.y = sg.boardRotationY;
      noseGroup.add(signBoard);
    };
    if (shrubsBeforeProps) deferredProps.push(emitFurnishings);
    else emitFurnishings();

    // ======================================================================
    // 5. COLLIDERS (TIP & REAR RAISED ISLANDS; CROSSWALK CUT STAYS OPEN)
    // ======================================================================
    const tipMinAlong = Math.min(spec.tip, spec.crossingInner);
    const tipMaxAlong = Math.max(spec.tip, spec.crossingInner);
    const rearMinAlong = Math.min(spec.crossingOuter, spec.join);
    const rearMaxAlong = Math.max(spec.crossingOuter, spec.join);
    const rearShift = spec.rearColliderZShift ?? 0;

    if (basis.isXAxis) {
      colliders.push(
        {
          id: spec.colliders.tipId,
          minX: tipMinAlong,
          maxX: tipMaxAlong,
          minZ: spec.centerAcross - halfW,
          maxZ: spec.centerAcross + halfW,
          tag: 'prop',
        },
        {
          id: spec.colliders.rearId,
          minX: rearMinAlong,
          maxX: rearMaxAlong,
          minZ: spec.centerAcross - halfW + rearShift,
          maxZ: spec.centerAcross + halfW + rearShift,
          tag: 'prop',
        },
      );
    } else {
      colliders.push(
        {
          id: spec.colliders.tipId,
          minX: spec.centerAcross - halfW,
          maxX: spec.centerAcross + halfW,
          minZ: tipMinAlong,
          maxZ: tipMaxAlong,
          tag: 'prop',
        },
        {
          id: spec.colliders.rearId,
          minX: spec.centerAcross - halfW,
          maxX: spec.centerAcross + halfW,
          minZ: rearMinAlong + rearShift,
          maxZ: rearMaxAlong + rearShift,
          tag: 'prop',
        },
      );
    }
  };

  const finish = (): MedianNoseRig => {
    const updateShrubs = createShrubKit(
      shrubTextures.leaf,
      shrubTextures.blossom,
      trackGeo,
      trackMat,
      { castShadow: true, receiveShadow: true, cardCount: 6 },
    ).build(noseGroup, shrubMounts, lowShrubCount);

    for (const emit of deferredProps) emit();

    return {
      colliders,
      litMats,
      update: (quality, lampGlow) => {
        updateShrubs(quality);
        shared.lampBulbMat.emissiveIntensity = 0.25 + lampGlow * 2.4;
      },
    };
  };

  return {
    noseGroup,
    shared,
    litMats,
    colliders,
    shrubMounts,
    addArm,
    finish,
  };
}

export function buildMedianNoseArms(
  group: THREE.Group,
  arms: readonly MedianNoseArmSpec[],
  mats: { curb: THREE.Material; grass: THREE.Material },
  shrubTextures: { leaf: THREE.Texture; blossom: THREE.Texture },
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
  trackTex: TrackTexture,
  rigName: string,
  lowShrubCount: number,
  options?: { shrubsBeforeProps?: boolean },
): MedianNoseRig {
  const builder = createMedianNoseBuilder(
    group,
    mats,
    shrubTextures,
    trackGeo,
    trackMat,
    trackTex,
    rigName,
    lowShrubCount,
    options,
  );
  for (const spec of arms) builder.addArm(spec);
  return builder.finish();
}
