import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X, AVENUE_CORNER_OUTER_X,
  AVENUE_CORNER_RADIUS, AVENUE_FAR_SIDEWALK_BACK_Z, AVENUE_INLAND_CROSSING_HALF_WIDTH,
  AVENUE_INLAND_CROSSING_Z, AVENUE_SIDEWALK_START_Z, AVENUE_SIDEWALK_WIDTH, EAST_SEA_PARK,
} from '../data/eastSeaPark';
import {
  AVENUE_JUNCTION_DISTANCE, AVENUE_ROUTE_LENGTH, AVENUE_START_Z, NGO_QUYEN_CROSSWALK_DISTANCE,
} from '../data/avenueRoute';
import type { ColliderAABB, QualityLevel } from '../types/game';
import { buildInlandAvenue } from './inlandAvenue';
import { buildBoulevardTraffic } from './boulevardTraffic';
import { buildTrafficSignals, type SignalState } from './street/trafficSignals';
import { buildAvenueStreetscape } from './streetscape';
import { avenueSigns, roadSignTexture } from './street/signs';
import { createBusShelterKit } from './street/busShelter';
import { avenueFrameAt, hash2, type DayCycleSample } from './math';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;

export interface CityBoulevardRig {
  colliders: ColliderAABB[];
  update: (
    dt: number,
    elapsed: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    horizonColor: THREE.Color,
  ) => SignalState;
  dispose: () => void;
}

function makeLaneArrowTexture(kind: 'straight' | 'left' | 'right' | 'leftStraight'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 128);
  ctx.fillStyle = '#e7e1cf';
  ctx.strokeStyle = '#e7e1cf';
  ctx.lineWidth = 8;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  if (kind === 'straight' || kind === 'leftStraight') {
    ctx.fillRect(28, 38, 8, 78);
    ctx.beginPath();
    ctx.moveTo(32, 10);
    ctx.lineTo(14, 42);
    ctx.lineTo(50, 42);
    ctx.closePath();
    ctx.fill();
  }
  if (kind === 'left' || kind === 'leftStraight') {
    ctx.beginPath();
    ctx.moveTo(32, kind === 'left' ? 114 : 92);
    ctx.lineTo(32, 62);
    ctx.quadraticCurveTo(32, 46, 18, 46);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 46);
    ctx.lineTo(22, 32);
    ctx.lineTo(22, 60);
    ctx.closePath();
    ctx.fill();
  }
  if (kind === 'right') {
    ctx.beginPath();
    ctx.moveTo(32, 114);
    ctx.lineTo(32, 62);
    ctx.quadraticCurveTo(32, 46, 46, 46);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(60, 46);
    ctx.lineTo(42, 32);
    ctx.lineTo(42, 60);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}


function makeFacadeTextures(
  cols: number,
  rows: number,
  wallHex: string,
  bandHex: string,
  glassHex: string,
  seed: number,
): { dayTex: THREE.CanvasTexture; nightTex: THREE.CanvasTexture } {
  const cellW = 8;
  const cellH = 8;
  const w = cols * cellW;
  const h = rows * cellH;
  const dayC = document.createElement('canvas');
  dayC.width = w;
  dayC.height = h;
  const dCtx = dayC.getContext('2d')!;

  const nightC = document.createElement('canvas');
  nightC.width = w;
  nightC.height = h;
  const nCtx = nightC.getContext('2d')!;

  dCtx.fillStyle = wallHex;
  dCtx.fillRect(0, 0, w, h);
  nCtx.fillStyle = '#000000';
  nCtx.fillRect(0, 0, w, h);

  const warmTones = ['#ffe29c', '#ffd178', '#fff0c4', '#b8e0f5'];

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    // Horizontal floor band / balcony slab
    dCtx.fillStyle = bandHex;
    dCtx.fillRect(0, y, w, 2);
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      // Large 5x4 window pane inside 8x8 cell
      dCtx.fillStyle = glassHex;
      dCtx.fillRect(x + 1, y + 3, 6, 4);
      dCtx.fillStyle = 'rgba(255,255,255,0.16)';
      dCtx.fillRect(x + 1, y + 3, 6, 1);

      // Calm 29% lit windows at night in warm/cool interior tones
      const rnd = hash2(c, r, seed);
      if (rnd > 0.71) {
        nCtx.fillStyle = warmTones[Math.floor(hash2(c + 7, r + 3, seed) * warmTones.length)];
        nCtx.fillRect(x + 1, y + 3, 6, 4);
      }
    }
  }

  const dayTex = new THREE.CanvasTexture(dayC);
  dayTex.colorSpace = THREE.SRGBColorSpace;
  dayTex.magFilter = THREE.NearestFilter;
  dayTex.minFilter = THREE.NearestFilter;
  dayTex.generateMipmaps = false;

  const nightTex = new THREE.CanvasTexture(nightC);
  nightTex.colorSpace = THREE.SRGBColorSpace;
  nightTex.magFilter = THREE.NearestFilter;
  nightTex.minFilter = THREE.NearestFilter;
  nightTex.generateMipmaps = false;

  return { dayTex, nightTex };
}

function makeLightPoolTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255, 212, 134, 0.85)');
  grad.addColorStop(0.45, 'rgba(255, 184, 92, 0.35)');
  grad.addColorStop(1, 'rgba(255, 168, 70, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHorizonGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 60, 8, 128, 56, 128);
  grad.addColorStop(0, 'rgba(255, 196, 120, 0.58)');
  grad.addColorStop(0.5, 'rgba(220, 152, 92, 0.22)');
  grad.addColorStop(1, 'rgba(90, 80, 110, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFarMountainTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.beginPath();
  ctx.moveTo(0, 64);
  const pts: Array<[number, number]> = [
    [0, 50],
    [24, 38],
    [52, 44],
    [82, 26],
    [110, 32],
    [136, 18],
    [164, 28],
    [198, 22],
    [228, 36],
    [256, 46],
  ];
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(256, 64);
  ctx.closePath();
  ctx.fillStyle = '#4e6f8c';
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

export function mapAsphaltUVs(
  geometry: THREE.BufferGeometry,
  offsetX = 0,
  offsetZ = 0,
  scaleX = 1,
  scaleZ = 1,
) {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (offsetX + position.getX(i) * scaleX) / 6.5,
      (offsetZ + position.getZ(i) * scaleZ) / 6.5);
  }
}

export function mapSidewalkUVs(
  geometry: THREE.BufferGeometry,
  offsetX = 0,
  offsetZ = 0,
  scaleX = 1,
  scaleZ = 1,
) {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (offsetX + position.getX(i) * scaleX) / 3.6,
      (offsetZ + position.getZ(i) * scaleZ) / 3.6);
  }
}

/**
 * Reworked grand inland boulevard (Phạm Văn Đồng) and its channelized T-junction
 * with the coastal road (Võ Nguyên Giáp). Purely non-colliding decoration.
 */
export function buildCityBoulevard(
  group: THREE.Group,
  asphalt: THREE.MeshStandardMaterial,
  sidewalk: THREE.Material,
  grass: THREE.Material,
  palmBark: THREE.Texture,
  palmLeaf: THREE.Texture,
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
): CityBoulevardRig {
  const { avenueHalfWidth: halfW, secondJunctionZ, sideStreetXs } = EAST_SEA_PARK;
  const colliders: ColliderAABB[] = [];
  const ownTextures: THREE.Texture[] = [];
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownTextures.push(t);
    return t;
  };

  const blvdGroup = new THREE.Group();
  blvdGroup.name = 'city-boulevard-rig';
  group.add(blvdGroup);

  // Materials
  const markingWhite = trackMat(new THREE.MeshBasicMaterial({ color: '#e6e0ce' }));
  const markingYellow = trackMat(new THREE.MeshBasicMaterial({ color: '#ebc34d' }));
  const curbMat = trackMat(new THREE.MeshStandardMaterial({
    color: '#e2ddd0',
    emissive: '#3a362e',
    emissiveIntensity: 0.04,
    roughness: 0.78,
  }));
  const sidewalkTileMat = sidewalk;
  const setbackConcreteMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c4bcb0', roughness: 0.88 }));
  const sandLotMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d7c39c', roughness: 0.96 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: '#455059', roughness: 0.46, metalness: 0.58 }));
  const foliageMat = trackMat(new THREE.MeshStandardMaterial({ color: '#4d7c41', roughness: 0.92 }));
  const fenceBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b6da3', roughness: 0.55, metalness: 0.2 }));
  const craneYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e2a72b', roughness: 0.5, metalness: 0.35 }));
  const darkRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: '#535c63', roughness: 0.85 }));
  const lobbyGlowMat = trackMat(new THREE.MeshStandardMaterial({
    color: '#9a7c51', emissive: '#a06533', emissiveIntensity: 0.38, roughness: 0.4,
  }));
  const glassTintMat = trackMat(new THREE.MeshStandardMaterial({ color: '#4e7891', roughness: 0.28, metalness: 0.3 }));

  const groundUnit = trackGeo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

  function strip(
    x: number,
    z: number,
    width: number,
    length: number,
    y: number,
    material: THREE.Material,
    rotY = 0,
  ) {
    const isAsphaltOrGrass = material === asphalt || material === grass;
    const isSidewalk = material === sidewalkTileMat;
    const geometry = isAsphaltOrGrass || isSidewalk ? trackGeo(groundUnit.clone()) : groundUnit;
    if (isAsphaltOrGrass) {
      mapAsphaltUVs(geometry, x, z, width, length);
    } else if (isSidewalk) {
      mapSidewalkUVs(geometry, x, z, width, length);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, 1, length);
    mesh.rotation.y = rotY;
    mesh.receiveShadow = true;
    blvdGroup.add(mesh);
    return mesh;
  }

  function addBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = false,
  ) {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    blvdGroup.add(m);
    return m;
  }

  // ============================================================================
  // 1. GRAND BOULEVARD ASPHALT & SECOND INTERSECTION (straight to horizon)
  // ============================================================================
  const mouthZ = -18.4;
  const coastalEdgeZ = -32.4;
  const stub = avenueFrameAt(AVENUE_ROUTE_LENGTH, 0);
  const farHorizonZ = stub.z - 28;
  const inlandSeamZ = secondJunctionZ - 6.5;
  const farGroundLen = coastalEdgeZ - farHorizonZ;

  // Extended flat urban ground apron behind the coastal road down to the horizon
  strip(36, (coastalEdgeZ + farHorizonZ) / 2, 232, farGroundLen, 0.21, grass);

  // Main T-junction asphalt box (widened for slip lanes and large curb-return radii)
  const junctionBoxW = (halfW + 10.5) * 2;
  strip(0, (mouthZ + coastalEdgeZ) / 2, junctionBoxW, mouthZ - coastalEdgeZ, 0.305, asphalt);

  // Dead-straight grand boulevard asphalt (27 tiles wide, extending far inland)
  strip(0, (coastalEdgeZ + inlandSeamZ) / 2, halfW * 2, coastalEdgeZ - inlandSeamZ, 0.34, asphalt);

  // Compact asphalt under-apron tucked beneath each rounded sidewalk corner arc
  // so no grass peeks through between the avenue and coastal road edges.
  const cornerRadius = AVENUE_CORNER_RADIUS;
  for (const side of [-1, 1]) {
    const padSize = cornerRadius + 0.6;
    strip(
      side * (halfW + padSize * 0.5 - 0.1),
      coastalEdgeZ - padSize * 0.5 + 0.1,
      padSize,
      padSize,
      0.336,
      asphalt,
    );
  }

  // Second signalized intersection cross street (z = -108)
  strip(0, secondJunctionZ, 152, 13.0, 0.342, asphalt);
  // Secondary parallel side streets
  for (const sx of sideStreetXs) {
    strip(sx, (coastalEdgeZ + secondJunctionZ) / 2, 6.2, coastalEdgeZ - secondJunctionZ, 0.341, asphalt);
  }

  // Small landscaped round island at the center of the second intersection (0, -108)
  const roundCurb = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.2, 3.4, 0.18, 20)),
    curbMat,
  );
  roundCurb.position.set(0, 0.42, secondJunctionZ);
  roundCurb.receiveShadow = true;
  const roundGrass = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.85, 2.85, 0.06, 20)),
    grass,
  );
  roundGrass.position.set(0, 0.51, secondJunctionZ);
  const roundRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(3.75, 4.05, 24).rotateX(-Math.PI / 2)),
    markingWhite,
  );
  roundRing.position.set(0, 0.352, secondJunctionZ);
  blvdGroup.add(roundCurb, roundGrass, roundRing);

  // ============================================================================
  // 2. CONTINUOUS ROUNDED-CORNER SIDEWALKS, RAISED CURBS & CROSSWALK RAMPS
  // ============================================================================
  const sidewalkW = AVENUE_SIDEWALK_WIDTH;
  const sidewalkY = 0.38;
  const sidewalkEndZ = secondJunctionZ + 6.8;
  const farBackZ = AVENUE_FAR_SIDEWALK_BACK_Z;
  const cornerOuterX = AVENUE_CORNER_OUTER_X;
  const curbW = 0.26;
  const curbBottomY = 0.28;
  const curbTopY = 0.415;
  const curbH = curbTopY - curbBottomY;
  const curbMidY = (curbBottomY + curbTopY) * 0.5;
  const inlandCrossNorth = AVENUE_INLAND_CROSSING_Z - AVENUE_INLAND_CROSSING_HALF_WIDTH;
  const inlandCrossSouth = AVENUE_INLAND_CROSSING_Z + AVENUE_INLAND_CROSSING_HALF_WIDTH;
  const coastCrossOuter = Math.abs(AVENUE_COAST_CROSSING_X) + AVENUE_COAST_CROSSING_HALF_WIDTH;
  const coastCrossInner = Math.abs(AVENUE_COAST_CROSSING_X) - AVENUE_COAST_CROSSING_HALF_WIDTH;

  const sidewalkSegments: Array<[number, number]> = [
    [AVENUE_SIDEWALK_START_Z, sidewalkEndZ],
  ];

  // Shared tactile-dome & ramp materials (low-contrast warm buff to blend naturally)
  const rampMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d4cec2', roughness: 0.84 }));
  const tactilePadMat = trackMat(new THREE.MeshStandardMaterial({ color: '#cfc196', roughness: 0.88 }));
  const tactileDomeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#bcae80', roughness: 0.86 }));
  const tactileDomeGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.016, 6));
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));

  // Sloped wedge in local space: x ∈ [-0.5, 0.5] (width), z ∈ [-0.5, 0.5] (depth: -0.5 is high end y=1, +0.5 is low end y=0)
  const wedgeGeo = trackGeo(new THREE.BufferGeometry());
  wedgeGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        // Top sloped face (two CCW triangles with +Y/+Z normal)
        -0.5, 1, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5,
        -0.5, 1, -0.5, 0.5, 0, 0.5, 0.5, 1, -0.5,
        // Left flare triangle
        -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, -0.5,
        // Right flare triangle
        0.5, 0, -0.5, 0.5, 1, -0.5, 0.5, 0, 0.5,
      ],
      3,
    ),
  );
  wedgeGeo.computeVertexNormals();

  const domePositions: Array<[number, number, number]> = [];
  const addCurbRamp = (
    cx: number,
    cz: number,
    width: number,
    depth: number,
    highY: number,
    lowY: number,
    rotY: number,
  ) => {
    const rise = Math.max(0.005, highY - lowY);
    const ramp = new THREE.Mesh(wedgeGeo, rampMat);
    ramp.position.set(cx, lowY, cz);
    ramp.rotation.y = rotY;
    ramp.scale.set(width, rise, depth);
    ramp.receiveShadow = true;
    blvdGroup.add(ramp);

    // Subtle tactile warning strip near the lower edge of the ramp
    const padDepth = 0.28;
    const localPadZ = depth * 0.22;
    const padT = 0.5 - localPadZ / depth; // 0 at low edge, 1 at high edge
    const padY = lowY + rise * padT + 0.004;
    const sinR = Math.sin(rotY);
    const cosR = Math.cos(rotY);
    const pad = new THREE.Mesh(groundUnit, tactilePadMat);
    pad.position.set(cx + sinR * localPadZ, padY, cz + cosR * localPadZ);
    pad.rotation.y = rotY;
    pad.scale.set(width - 0.14, 1, padDepth);
    pad.receiveShadow = true;
    blvdGroup.add(pad);

    const cols = Math.max(4, Math.floor((width - 0.3) / 0.28));
    for (let c = 0; c < cols; c++) {
      const lx = -((cols - 1) * 0.26) * 0.5 + c * 0.26;
      for (const lzOff of [-0.06, 0.06]) {
        const lz = localPadZ + lzOff;
        const wx = cx + cosR * lx + sinR * lz;
        const wz = cz - sinR * lx + cosR * lz;
        domePositions.push([wx, padY + 0.008, wz]);
      }
    }
  };

  for (const side of [-1, 1]) {
    // 1) Single continuous L-shaped sidewalk joining coastal & avenue arms with a rounded road-side corner.
    // Note: in THREE.Shape prior to rotateX(-PI/2), shapeY = -worldZ, and CCW winding gives +Y normal.
    const swShape = new THREE.Shape();
    const yRoad = -coastalEdgeZ; // 32.4
    const yBack = -farBackZ; // 35.4
    const yEnd = -sidewalkEndZ; // 101.2
    const arcCenterY = yRoad + cornerRadius; // 34.4

    if (side === -1) {
      swShape.moveTo(-cornerOuterX, yRoad);
      swShape.lineTo(-halfW - cornerRadius, yRoad);
      swShape.absarc(-halfW - cornerRadius, arcCenterY, cornerRadius, -Math.PI / 2, 0, false);
      swShape.lineTo(-halfW, yEnd);
      swShape.lineTo(-halfW - sidewalkW, yEnd);
      swShape.lineTo(-halfW - sidewalkW, yBack);
      swShape.lineTo(-cornerOuterX, yBack);
      swShape.closePath();
    } else {
      swShape.moveTo(halfW + cornerRadius, yRoad);
      swShape.lineTo(cornerOuterX, yRoad);
      swShape.lineTo(cornerOuterX, yBack);
      swShape.lineTo(halfW + sidewalkW, yBack);
      swShape.lineTo(halfW + sidewalkW, yEnd);
      swShape.lineTo(halfW, yEnd);
      swShape.lineTo(halfW, arcCenterY);
      swShape.absarc(halfW + cornerRadius, arcCenterY, cornerRadius, Math.PI, Math.PI * 1.5, false);
      swShape.closePath();
    }

    const swGeo = trackGeo(new THREE.ShapeGeometry(swShape, 14).rotateX(-Math.PI / 2));
    mapSidewalkUVs(swGeo);
    const swMesh = new THREE.Mesh(swGeo, sidewalkTileMat);
    swMesh.position.y = sidewalkY;
    swMesh.receiveShadow = true;
    blvdGroup.add(swMesh);

    // 2) Continuous slightly raised 3D curb along horizontal coastal arm, around rounded corner, and up avenue arm.
    const addCurbBar = (w: number, d: number, cx: number, cz: number) => {
      if (w <= 0.01 || d <= 0.01) return;
      const bar = new THREE.Mesh(unitBoxGeo, curbMat);
      bar.position.set(cx, curbMidY, cz);
      bar.scale.set(w, curbH, d);
      bar.receiveShadow = true;
      blvdGroup.add(bar);
    };

    // Horizontal coastal curb broken cleanly at the coastal crosswalk (±22.5 ± 1.2)
    const outerStubW = cornerOuterX - coastCrossOuter;
    if (outerStubW > 0.02) {
      addCurbBar(outerStubW, curbW, side * (coastCrossOuter + outerStubW * 0.5), coastalEdgeZ - curbW * 0.5);
    }
    const innerRunW = coastCrossInner - (halfW + cornerRadius);
    if (innerRunW > 0.02) {
      addCurbBar(innerRunW, curbW, side * (halfW + cornerRadius + innerRunW * 0.5), coastalEdgeZ - curbW * 0.5);
    }

    // Smooth extruded quarter-circle rounded corner curb arc
    const arcShape = new THREE.Shape();
    const rOut = cornerRadius;
    const rIn = cornerRadius - curbW;
    const acx = side * (halfW + cornerRadius);
    if (side === -1) {
      arcShape.absarc(acx, arcCenterY, rOut, -Math.PI / 2, 0, false);
      arcShape.absarc(acx, arcCenterY, rIn, 0, -Math.PI / 2, true);
    } else {
      arcShape.absarc(acx, arcCenterY, rOut, Math.PI, Math.PI * 1.5, false);
      arcShape.absarc(acx, arcCenterY, rIn, Math.PI * 1.5, Math.PI, true);
    }
    arcShape.closePath();
    const arcCurbGeo = trackGeo(
      new THREE.ExtrudeGeometry(arcShape, { depth: curbH, bevelEnabled: false, curveSegments: 14 })
        .rotateX(-Math.PI / 2),
    );
    const arcCurb = new THREE.Mesh(arcCurbGeo, curbMat);
    arcCurb.position.y = curbBottomY;
    arcCurb.receiveShadow = true;
    blvdGroup.add(arcCurb);

    // Vertical avenue curb broken cleanly at the inland crosswalk (z = -35.8 ± 1.3)
    const southStubLen = (coastalEdgeZ - cornerRadius) - inlandCrossSouth;
    if (southStubLen > 0.02) {
      addCurbBar(curbW, southStubLen, side * (halfW + curbW * 0.5), inlandCrossSouth + southStubLen * 0.5);
    }
    const northRunLen = inlandCrossNorth - sidewalkEndZ;
    addCurbBar(curbW, northRunLen, side * (halfW + curbW * 0.5), (inlandCrossNorth + sidewalkEndZ) * 0.5);

    // 3) Curb ramps lined up with each crosswalk (no poles or props in front)
    // Far-side coastal crosswalk ramp (x = ±22.5, sloping +Z toward the coastal carriageway)
    addCurbRamp(side * 22.5, coastalEdgeZ - 0.44, AVENUE_COAST_CROSSING_HALF_WIDTH * 2, 0.92, 0.382, 0.308, 0);
    // Near-side coastal crosswalk ramp (x = ±22.5, sloping +Z from road lip to promenade)
    addCurbRamp(side * 22.5, mouthZ + 0.36, AVENUE_COAST_CROSSING_HALF_WIDTH * 2, 0.74, 0.312, 0.242, 0);
    // Inland avenue crosswalk ramp (z = -35.8, sloping inward toward the avenue asphalt)
    addCurbRamp(
      side * (halfW + 0.44),
      AVENUE_INLAND_CROSSING_Z,
      AVENUE_INLAND_CROSSING_HALF_WIDTH * 2,
      0.9,
      0.382,
      0.342,
      side === -1 ? Math.PI / 2 : -Math.PI / 2,
    );

    // Solid white road edge line & inner yellow median edge line
    const lineLen = AVENUE_SIDEWALK_START_Z - sidewalkEndZ;
    const lineMidZ = (AVENUE_SIDEWALK_START_Z + sidewalkEndZ) * 0.5;
    strip(side * (halfW - 0.35), lineMidZ, 0.16, lineLen, 0.348, markingWhite);
    strip(side * 2.15, lineMidZ, 0.14, lineLen, 0.348, markingYellow);
  }

  // Instanced tactile domes across all six curb ramps (single draw call)
  const domeInst = new THREE.InstancedMesh(tactileDomeGeo, tactileDomeMat, domePositions.length);
  const domeDummy = new THREE.Object3D();
  domePositions.forEach(([dx, dy, dz], i) => {
    domeDummy.position.set(dx, dy, dz);
    domeDummy.updateMatrix();
    domeInst.setMatrixAt(i, domeDummy.matrix);
  });
  domeInst.instanceMatrix.needsUpdate = true;
  domeInst.computeBoundingSphere();
  blvdGroup.add(domeInst);

  // Wide planted boulevard median (3.6 tiles wide) with gaps & left-turn pockets at intersections
  const medianW = 3.6;
  const medianSegments: Array<[number, number]> = [
    [-44.5, secondJunctionZ + 14.5],
  ];
  for (const [zStart, zEnd] of medianSegments) {
    const len = zStart - zEnd;
    const midZ = (zStart + zEnd) / 2;
    addBox(medianW, 0.14, len, 0, 0.4, midZ, curbMat);
    strip(0, midZ, medianW - 0.52, len - 0.5, 0.475, grass);
    // Rounded end caps on median noses
    for (const endCapZ of [zStart, zEnd]) {
      const cap = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(medianW / 2, medianW / 2, 0.14, 12)),
        curbMat,
      );
      cap.position.set(0, 0.4, endCapZ);
      blvdGroup.add(cap);
    }
  }

  // Double yellow center line through median breaks (left-turn pockets)
  for (const [zStart, zEnd] of [
    [-38.8, -44.2],
    [secondJunctionZ + 7.2, secondJunctionZ + 14.2],
    [secondJunctionZ - 7.2, secondJunctionZ - 14.2],
  ]) {
    const len = Math.abs(zStart - zEnd);
    const midZ = (zStart + zEnd) / 2;
    strip(-0.16, midZ, 0.12, len, 0.35, markingYellow);
    strip(0.16, midZ, 0.12, len, 0.35, markingYellow);
  }

  // White dashed lane dividers (3 lanes each direction: dividers at ±5.6 and ±8.9)
  const dashPositions: Array<[number, number, number, number]> = [];
  for (const side of [-1, 1]) {
    for (const lx of [5.6, 8.9]) {
      for (let z = -40.5; z > secondJunctionZ + 8.5; z -= 5.2) {
        if (Math.abs(z - secondJunctionZ) < 8.5) continue;
        dashPositions.push([side * lx, z, 0.14, 2.4]);
      }
    }
  }
  // Cross-street dashed center lines at z = -108
  for (let x = -72; x <= 72; x += 5.2) {
    if (Math.abs(x) < halfW + 4) continue;
    dashPositions.push([x, secondJunctionZ, 2.4, 0.14]);
  }
  const dashInst = new THREE.InstancedMesh(groundUnit, markingWhite, dashPositions.length);
  const dummy = new THREE.Object3D();
  dashPositions.forEach(([x, z, w, l], idx) => {
    dummy.position.set(x, 0.348, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, 1, l);
    dummy.updateMatrix();
    dashInst.setMatrixAt(idx, dummy.matrix);
  });
  dashInst.instanceMatrix.needsUpdate = true;
  blvdGroup.add(dashInst);

  // Stop lines & wide zebra crossings on EVERY arm of the T-junction and second intersection
  // 1) T-junction inland arm (z = -35.8) + seaward stop line (z = -38.8)
  for (let x = -halfW + 0.65; x <= halfW - 0.65; x += 0.96) {
    strip(x, AVENUE_INLAND_CROSSING_Z, 0.48, 2.6, 0.352, markingWhite);
  }
  strip(-7.6, -38.8, 10.6, 0.42, 0.353, markingWhite);

  // 2) T-junction coastal arms (x = -22.5 and x = +22.5) + stop lines
  for (const cwX of [AVENUE_COAST_CROSSING_X, 22.5]) {
    for (let z = -31.8; z <= -19.0; z += 0.92) {
      if (cwX > 0 && z > -26.4 && z < -24.4) continue;
      strip(cwX, z, 2.4, 0.44, 0.318, markingWhite);
    }
    const stopX = cwX < 0 ? cwX - 2.3 : cwX + 2.3;
    strip(stopX, cwX < 0 ? -21.4 : -29.4, 0.38, 5.4, 0.319, markingWhite);
  }

  // 3) Second signalized intersection crosswalks (all 4 arms at z = -108)
  for (const cz of [secondJunctionZ + 8.0, secondJunctionZ - 8.0]) {
    for (let x = -halfW + 0.7; x <= halfW - 0.7; x += 1.05) {
      if (Math.abs(x) < 1.5) continue;
      strip(x, cz, 0.5, 2.2, 0.352, markingWhite);
    }
  }
  strip(-7.6, secondJunctionZ - 10.5, 10.6, 0.36, 0.353, markingWhite);
  strip(7.6, secondJunctionZ + 10.5, 10.6, 0.36, 0.353, markingWhite);
  for (const cx of [-halfW - 2.2, halfW + 2.2]) {
    for (let z = secondJunctionZ - 5.4; z <= secondJunctionZ + 5.4; z += 1.05) {
      strip(cx, z, 2.1, 0.48, 0.352, markingWhite);
    }
  }

  // Curved dashed white & yellow turning guide arcs across the middle of the T-junction
  function drawGuideArc(
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    steps: number,
    mat: THREE.Material,
  ) {
    for (let i = 0; i < steps; i += 2) {
      const t = (i + 0.5) / steps;
      const omt = 1 - t;
      const x = omt * omt * p0[0] + 2 * omt * t * p1[0] + t * t * p2[0];
      const z = omt * omt * p0[1] + 2 * omt * t * p1[1] + t * t * p2[1];
      const dx = 2 * omt * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
      const dz = 2 * omt * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
      strip(x, z, 0.14, 1.05, 0.318, mat, Math.atan2(dx, dz));
    }
  }
  // Left-turn yellow guide arcs (avenue -> seaward coastal north-bound, and coastal -> inland avenue)
  drawGuideArc([-3.8, -33.6], [-2.5, -21.4], [19.5, -21.4], 22, markingYellow);
  drawGuideArc([-6.8, -33.6], [-4.5, -23.0], [19.5, -23.0], 22, markingWhite);
  drawGuideArc([19.5, -27.8], [4.2, -27.8], [4.2, -33.6], 16, markingYellow);
  // Right-turn white guide arcs
  drawGuideArc([-10.6, -33.6], [-10.6, -29.6], [-19.5, -29.6], 14, markingWhite);
  drawGuideArc([-19.5, -22.2], [7.2, -22.2], [7.2, -33.6], 20, markingWhite);

  // Directional lane arrows painted before the T-junction and second intersection
  const arrLeftMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('left')), transparent: true, depthWrite: false }),
  );
  const arrRightMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('right')), transparent: true, depthWrite: false }),
  );
  const arrStrMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('straight')), transparent: true, depthWrite: false }),
  );
  const arrLeftStrMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('leftStraight')), transparent: true, depthWrite: false }),
  );
  // Seaward approach to T-junction (+Z direction -> rotY = Math.PI so tip faces +Z)
  for (const az of [-43.5, -56.0]) {
    strip(-3.9, az, 1.5, 3.2, 0.352, arrLeftMat, Math.PI);
    strip(-7.2, az, 1.5, 3.2, 0.352, arrLeftMat, Math.PI);
    strip(-10.8, az, 1.5, 3.2, 0.352, arrRightMat, Math.PI);
  }
  // Inland departure arrows (-Z direction -> rotY = 0)
  strip(3.9, -48, 1.5, 3.2, 0.352, arrStrMat, 0);
  strip(7.2, -48, 1.5, 3.2, 0.352, arrStrMat, 0);
  strip(10.8, -48, 1.5, 3.2, 0.352, arrStrMat, 0);
  // Second intersection approach arrows
  strip(3.9, secondJunctionZ + 14.5, 1.5, 3.2, 0.352, arrLeftStrMat, 0);
  strip(7.2, secondJunctionZ + 14.5, 1.5, 3.2, 0.352, arrStrMat, 0);
  strip(-3.9, secondJunctionZ - 14.5, 1.5, 3.2, 0.352, arrLeftStrMat, Math.PI);
  strip(-7.2, secondJunctionZ - 14.5, 1.5, 3.2, 0.352, arrStrMat, Math.PI);

  // ============================================================================
  // 3. INSTANCED PALMS, SHRUBS & PAIRED MEDIAN / SIDEWALK STREET LAMPS
  // ============================================================================
  const trunkParts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 4; s++) {
    const seg = new THREE.CylinderGeometry(0.15 - s * 0.018, 0.17 - s * 0.018, 0.82, 6);
    seg.translate(Math.sin(s * 0.25) * 0.08, 0.4 + s * 0.78, 0);
    trunkParts.push(seg);
  }
  const palmTrunkGeo = trackGeo(mergeGeometries(trunkParts));
  trunkParts.forEach((g) => g.dispose());
  const palmTrunkMat = trackMat(new THREE.MeshStandardMaterial({ map: palmBark, roughness: 0.88 }));

  const frondParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 6; f++) {
    const fr = new THREE.ConeGeometry(0.36, 1.75, 4);
    fr.scale(1, 1, 0.2);
    fr.rotateX(Math.PI * 0.62);
    fr.translate(0, 0.04, 0.85);
    fr.rotateY((f / 6) * Math.PI * 2);
    frondParts.push(fr);
  }
  const palmCanopyGeo = trackGeo(mergeGeometries(frondParts));
  frondParts.forEach((g) => g.dispose());
  const palmCanopyMat = trackMat(new THREE.MeshStandardMaterial({ map: palmLeaf, roughness: 0.76 }));

  const palmCoords: Array<[number, number, number]> = [];
  const shrubCoords: Array<[number, number, number]> = [];

  // Median palms & ornamental shrubs
  for (const [zStart, zEnd] of medianSegments) {
    for (let z = zStart - 3.2; z > zEnd + 3.2; z -= 8.8) {
      palmCoords.push([0, z, 0.82 + hash2(Math.round(z), 1, 12) * 0.22]);
    }
    for (let z = zStart - 1.8; z > zEnd + 1.8; z -= 3.2) {
      shrubCoords.push([(hash2(Math.round(z), 2, 19) - 0.5) * 1.4, z, 0.65 + hash2(Math.round(z), 5, 19) * 0.35]);
    }
  }
  // Roundabout island centerpiece palm & shrubs
  palmCoords.push([0, secondJunctionZ, 1.05]);
  for (let a = 0; a < 6; a++) {
    const ang = (a / 6) * Math.PI * 2;
    shrubCoords.push([Math.cos(ang) * 1.6, secondJunctionZ + Math.sin(ang) * 1.6, 0.75]);
  }
  // Outer setback palms along both sides of the boulevard (kept clear of bus shelters and corner walks)
  const shelterZs: Record<number, number> = { [-1]: -54, [1]: -56 };
  for (const side of [-1, 1]) {
    for (const [zStart, zEnd] of sidewalkSegments) {
      for (let z = zStart - 5.5; z > zEnd + 3; z -= 11.5) {
        if (Math.abs(z - shelterZs[side]) < 3.6) continue;
        palmCoords.push([side * (halfW + sidewalkW + 0.72), z, 0.92 + hash2(Math.round(z), side + 4, 33) * 0.2]);
      }
    }
  }

  const palmTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, palmCoords.length);
  const palmCanopies = new THREE.InstancedMesh(palmCanopyGeo, palmCanopyMat, palmCoords.length);
  const tmpColor = new THREE.Color();
  palmCoords.forEach(([px, pz, sc], i) => {
    const base = Math.abs(px) > halfW && pz < -37 ? 0.29 : 0.46;
    dummy.position.set(px, base, pz);
    dummy.rotation.set(0, i * 1.37, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, base + 3.25 * sc, pz);
    dummy.updateMatrix();
    palmCanopies.setMatrixAt(i, dummy.matrix);
    const shade = 0.88 + hash2(i, 3, 91) * 0.24;
    palmCanopies.setColorAt(i, tmpColor.setRGB(shade * 0.95, shade, shade * 0.88));
  });
  const edgePalms = palmCoords.filter(([x, z]) => Math.abs(x) > halfW && z < -37);
  const treePit = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(1.12, 0.12, 1.12)), curbMat, edgePalms.length);
  const treeSoil = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(0.92, 0.06, 0.92)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#504437', roughness: 1 })), edgePalms.length);
  edgePalms.forEach(([x, z], index) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.position.set(x, 0.27, z);
    dummy.updateMatrix();
    treePit.setMatrixAt(index, dummy.matrix);
    dummy.position.y = 0.31;
    dummy.updateMatrix();
    treeSoil.setMatrixAt(index, dummy.matrix);
  });
  blvdGroup.add(treePit, treeSoil);
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmCanopies.instanceMatrix.needsUpdate = true;
  blvdGroup.add(palmTrunks, palmCanopies);

  const shrubGeo = trackGeo(new THREE.IcosahedronGeometry(0.48, 0));
  const shrubInst = new THREE.InstancedMesh(shrubGeo, foliageMat, shrubCoords.length);
  shrubCoords.forEach(([sx, sz, sc], i) => {
    dummy.position.set(sx, 0.64, sz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(sc * 1.15, sc * 0.65, sc);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(i, dummy.matrix);
    const tint = i % 4 === 0 ? 0x7aa352 : i % 3 === 0 ? 0x426e39 : 0x568447;
    shrubInst.setColorAt(i, tmpColor.setHex(tint));
  });
  shrubInst.instanceMatrix.needsUpdate = true;
  blvdGroup.add(shrubInst);

  // Paired double-arm median street lamps every ~28m + outer sidewalk single lamps
  const medianLampZs: number[] = [];
  for (let z = -47; z > secondJunctionZ; z -= 26) {
    if (Math.abs(z - secondJunctionZ) < 16) continue;
    medianLampZs.push(z);
  }
  const outerLampCoords: Array<[number, number, number]> = []; // [x, z, armDirX]
  for (const side of [-1, 1]) {
    for (const z of [-52, -76, -96]) {
      outerLampCoords.push([side * (halfW + 0.45), z, -side]);
    }
  }

  const totalPosts = medianLampZs.length + outerLampCoords.length;
  const totalBulbs = medianLampZs.length * 2 + outerLampCoords.length;

  const lampPostGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 6));
  lampPostGeo.translate(0, 2.6, 0);
  const lampArmGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.09, 0.09));
  const lampBulbGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.14, 0.24));
  const lampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff4d4',
      emissive: new THREE.Color('#ffbe5e'),
      emissiveIntensity: 0.4,
      toneMapped: false,
    }),
  );
  const poolTex = trackTex(makeLightPoolTexture());
  const poolMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const postInst = new THREE.InstancedMesh(lampPostGeo, steelMat, totalPosts);
  const armInst = new THREE.InstancedMesh(lampArmGeo, steelMat, totalBulbs);
  const bulbInst = new THREE.InstancedMesh(lampBulbGeo, lampBulbMat, totalBulbs);
  const poolInst = new THREE.InstancedMesh(groundUnit, poolMat, totalBulbs);

  let pIdx = 0;
  let bIdx = 0;
  for (const lz of medianLampZs) {
    dummy.position.set(0, 0.44, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1.05, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(pIdx++, dummy.matrix);

    for (const dir of [-1, 1]) {
      dummy.position.set(dir * 0.78, 5.6, lz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      armInst.setMatrixAt(bIdx, dummy.matrix);

      dummy.position.set(dir * 1.45, 5.52, lz);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(bIdx, dummy.matrix);

      dummy.position.set(dir * 3.8, 0.344, lz);
      dummy.scale.set(6.4, 1, 6.4);
      dummy.updateMatrix();
      poolInst.setMatrixAt(bIdx, dummy.matrix);
      bIdx++;
    }
  }
  for (const [lx, lz, armDir] of outerLampCoords) {
    dummy.position.set(lx, 0.38, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.85, 0.88, 0.85);
    dummy.updateMatrix();
    postInst.setMatrixAt(pIdx++, dummy.matrix);

    dummy.position.set(lx + armDir * 0.72, 4.75, lz);
    dummy.scale.set(0.95, 1, 1);
    dummy.updateMatrix();
    armInst.setMatrixAt(bIdx, dummy.matrix);

    dummy.position.set(lx + armDir * 1.32, 4.68, lz);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(bIdx, dummy.matrix);

    dummy.position.set(lx + armDir * 3.2, 0.344, lz);
    dummy.scale.set(5.5, 1, 5.5);
    dummy.updateMatrix();
    poolInst.setMatrixAt(bIdx, dummy.matrix);
    bIdx++;
  }
  postInst.instanceMatrix.needsUpdate = true;
  armInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  blvdGroup.add(postInst, armInst, bulbInst, poolInst);

  const updateInlandSignals = buildInlandAvenue(blvdGroup, {
    asphalt, sidewalk: sidewalkTileMat, curb: curbMat, grass, white: markingWhite, yellow: markingYellow,
  }, trackGeo, trackMat);
  const inlandPlants: Array<[number, number]> = [];
  for (const [start, end] of [
    [AVENUE_START_Z - secondJunctionZ + 19, AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE - 5],
    [AVENUE_JUNCTION_DISTANCE + NGO_QUYEN_CROSSWALK_DISTANCE + 5, AVENUE_ROUTE_LENGTH - 4],
  ]) {
    for (let d = start; d < end; d += 8.8) {
      const frame = avenueFrameAt(d, 0);
      inlandPlants.push([frame.x, frame.z]);
    }
  }
  const inlandTrunks = new THREE.InstancedMesh(palmTrunkGeo, palmTrunkMat, inlandPlants.length);
  const inlandLeaves = new THREE.InstancedMesh(palmCanopyGeo, palmCanopyMat, inlandPlants.length);
  inlandPlants.forEach(([x, z], i) => {
    dummy.rotation.set(0, i * 0.61, 0);
    dummy.scale.setScalar(0.96);
    dummy.position.set(x, 0.47, z);
    dummy.updateMatrix();
    inlandTrunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y += 3.55;
    dummy.updateMatrix();
    inlandLeaves.setMatrixAt(i, dummy.matrix);
  });
  blvdGroup.add(inlandTrunks, inlandLeaves);

  const inlandLampFrames = [];
  for (let d = AVENUE_START_Z - secondJunctionZ + 21;
    d < AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE - 4; d += 16) {
    inlandLampFrames.push(avenueFrameAt(d, halfW + 0.45));
    inlandLampFrames.push(avenueFrameAt(d + 3, -halfW - 0.45));
  }
  const inlandPosts = new THREE.InstancedMesh(lampPostGeo, steelMat, inlandLampFrames.length);
  const inlandBulbs = new THREE.InstancedMesh(lampBulbGeo, lampBulbMat, inlandLampFrames.length);
  inlandLampFrames.forEach(({ x, z, heading }, i) => {
    dummy.rotation.set(0, -heading, 0);
    dummy.scale.setScalar(0.88);
    dummy.position.set(x, 0.38, z);
    dummy.updateMatrix();
    inlandPosts.setMatrixAt(i, dummy.matrix);
    dummy.position.y += 4.56;
    dummy.updateMatrix();
    inlandBulbs.setMatrixAt(i, dummy.matrix);
  });
  blvdGroup.add(inlandPosts, inlandBulbs);

  // ============================================================================
  // 4. MAST-ARM TRAFFIC SIGNALS, POLICE BOOTH, BUS SHELTERS & VIETNAMESE SIGNS
  // ============================================================================
  const signalMounts = [
    { x: -halfW - 0.45, z: -38.6, yaw: Math.PI, arm: 5.6, road: 'avenue' as const, ground: 0.38 },
    { x: -19.8, z: -18.1, yaw: -Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.24 },
    { x: -25.2, z: -32.78, yaw: Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.38 },
    { x: 25.2, z: -18.1, yaw: -Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.24 },
    { x: 19.8, z: -32.78, yaw: Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.38 },
    { x: -halfW - 0.45, z: secondJunctionZ - 6.5, yaw: Math.PI, arm: 5.6, road: 'avenue' as const, ground: 0.38, phaseOffset: 9 },
    { x: halfW + 0.45, z: secondJunctionZ + 6.5, yaw: 0, arm: 5.6, road: 'avenue' as const, ground: 0.38, phaseOffset: 9 },
  ];
  const updateSignals = buildTrafficSignals(blvdGroup, signalMounts, trackGeo, trackMat);

  // Small blue-and-white Police Booth (Chốt CSGT) on the north-west corner setback
  const boothX = halfW + 6.6;
  const boothZ = -37.2;
  const boothWhite = trackMat(new THREE.MeshStandardMaterial({ color: '#eef2f5', roughness: 0.7 }));
  const boothBlue = trackMat(new THREE.MeshStandardMaterial({ color: '#1b5f96', roughness: 0.55 }));
  addBox(2.2, 0.18, 2.2, boothX, 0.46, boothZ, setbackConcreteMat);
  addBox(1.8, 1.1, 1.8, boothX, 1.1, boothZ, boothWhite, true);
  addBox(1.82, 0.24, 1.82, boothX, 1.15, boothZ, boothBlue);
  addBox(1.72, 0.85, 1.72, boothX, 2.05, boothZ, glassTintMat);
  addBox(2.35, 0.22, 2.35, boothX, 2.58, boothZ, boothBlue, true);
  const beaconPolice = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#3ea6ff', toneMapped: false })),
  );
  beaconPolice.position.set(boothX, 2.8, boothZ);
  blvdGroup.add(beaconPolice);

  // Two cozy bus shelters set back behind the outer sidewalk edge so pedestrians pass freely.
  const shelterKit = createBusShelterKit(trackGeo, trackMat);
  const shelterPlacements = [
    [-halfW - sidewalkW - 1.1, -54, 1],
    [halfW + sidewalkW + 1.1, -56, -1],
  ] as const;
  for (const [bx, bz, faceDir] of shelterPlacements) {
    // Paved waiting bay pad flush with the adjacent sidewalk
    addBox(2.2, 0.16, 5.2, bx, 0.30, bz, setbackConcreteMat);
    const shelter = shelterKit.create();
    shelter.position.set(bx, 0.38, bz);
    shelter.rotation.y = (faceDir * Math.PI) / 2;
    blvdGroup.add(shelter);
  }

  const placedSigns = avenueSigns(halfW);
  const signLitMats: THREE.MeshStandardMaterial[] = [...shelterKit.litMats];
  for (const sign of placedSigns) {
    const { x, z, yaw, ground, width, height, lines, mount, speed, background } = sign;
    const rig = new THREE.Group();
    rig.position.set(x, ground, z);
    rig.rotation.y = yaw;
    const boardY = mount === 'posts' || height > 1.0 ? 3.55 : 2.5;
    const postHeight = boardY + height * 0.3;
    for (const postX of mount === 'posts' ? [-width * 0.32, width * 0.32] : [0]) {
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.13, 0.42)), curbMat);
      base.position.set(postX, 0.065, -0.15);
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.17, postHeight, 0.17)), steelMat);
      post.position.set(postX, postHeight / 2, -0.15);
      const bracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.18)), steelMat);
      bracket.position.set(postX, boardY, -0.07);
      rig.add(base, post, bracket);
    }
    const map = roadSignTexture(lines, background ?? '#0f5c96', speed);
    const face = trackMat(new THREE.MeshStandardMaterial({
      map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.08,
      alphaTest: speed ? 0.5 : 0, side: THREE.DoubleSide, roughness: 0.65,
    }));
    signLitMats.push(face);
    const board = new THREE.Mesh(trackGeo(speed ? new THREE.PlaneGeometry(width, height)
      : new THREE.BoxGeometry(width, height, 0.10)), face);
    board.position.set(0, boardY, 0.015);
    rig.add(board);
    blvdGroup.add(rig);
  }

  const updateStreetscape = buildAvenueStreetscape(blvdGroup, halfW, trackGeo, trackMat);

  // ============================================================================
  // 5. SETBACK BUILDINGS ALONG THE AVENUE (ALL SET BACK >= 6-8 TILES FROM ROAD!)
  // ============================================================================
  const nightFacadeMats: THREE.MeshStandardMaterial[] = [];
  const aviationBeacons: THREE.Mesh[] = [];
  const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff2f26', toneMapped: false }));
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.28, 6, 6));

  function makeBuildingMat(
    cols: number,
    rows: number,
    wallHex: string,
    bandHex: string,
    glassHex: string,
    seed: number,
  ) {
    const { dayTex, nightTex } = makeFacadeTextures(cols, rows, wallHex, bandHex, glassHex, seed);
    trackTex(dayTex);
    trackTex(nightTex);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: dayTex,
        emissiveMap: nightTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.0,
        roughness: 0.76,
      }),
    );
    nightFacadeMats.push(mat);
    return mat;
  }

  // --- SOUTH SIDE NEAR JUNCTION (x <= -23, set back 6.5–10 tiles behind sidewalk) ---
  // 1) 6-floor boutique hotel with wide glass lobby & driveway (z = -50)
  const hotelX = -31.5;
  const hotelZ = -51;
  strip(-23.5, hotelZ, 14, 18, 0.35, setbackConcreteMat); // Paved forecourt & driveway
  // Driveway grass planter & awning canopy
  addBox(3.2, 0.25, 6.2, -21.2, 0.48, hotelZ, grass);
  addBox(14.0, 2.8, 16.0, hotelX, 1.75, hotelZ, glassTintMat, true);
  addBox(0.08, 1.7, 4.4, hotelX + 7.06, 1.35, hotelZ, lobbyGlowMat); // Wide lobby podium
  addBox(4.8, 0.32, 8.6, hotelX + 8.5, 3.05, hotelZ, curbMat, true); // Porte-cochère canopy
  addBox(0.28, 2.6, 0.28, hotelX + 10.4, 1.65, hotelZ - 3.6, curbMat);
  addBox(0.28, 2.6, 0.28, hotelX + 10.4, 1.65, hotelZ + 3.6, curbMat);
  const hotelMat = makeBuildingMat(6, 5, '#e6dcc8', '#c9bfa8', '#4f7185', 101);
  addBox(12.2, 11.2, 14.0, hotelX - 0.6, 3.15 + 5.6, hotelZ, hotelMat, true); // 6 floors total (~14.3m)
  addBox(12.6, 0.5, 14.4, hotelX - 0.6, 14.55, hotelZ, darkRoofMat);

  // 2) Row of 3-4 floor Vietnamese shop-houses set back behind parking aprons (z = -69..-91)
  const shophouses = [
    { z: -69, floors: 4, w: 8.5, d: 6.2, wall: '#e2c4a8', roof: '#b55640', seed: 111 },
    { z: -76.5, floors: 3, w: 8.0, d: 6.0, wall: '#d8dec7', roof: '#4e7366', seed: 112 },
    { z: -84, floors: 4, w: 8.6, d: 6.2, wall: '#e8d7ae', roof: '#a86442', seed: 113 },
    { z: -91.5, floors: 3, w: 8.2, d: 5.8, wall: '#cbd8de', roof: '#495f70', seed: 114 },
  ];
  for (const sh of shophouses) {
    const sx = -27.5;
    strip(-20.2, sh.z, 7.6, sh.d + 1.2, 0.35, setbackConcreteMat);
    const shH = sh.floors * 1.95;
    const mat = makeBuildingMat(3, sh.floors, sh.wall, '#cfc7b6', '#465e6e', sh.seed);
    addBox(sh.w + 0.45, 0.22, sh.d + 0.45, sx, 0.35, sh.z, curbMat);
    addBox(sh.w, shH, sh.d, sx, 0.35 + shH / 2, sh.z, mat, true);
    addBox(0.08, 1.55, 1.7, sx + sh.w / 2 + 0.05, 1.12, sh.z, lobbyGlowMat);
    for (let floor = 1; floor < sh.floors; floor++) {
      addBox(0.58, 0.13, sh.d * 0.72, sx + sh.w / 2, 0.35 + floor * 1.95, sh.z, curbMat);
    }
    addBox(sh.w + 0.4, 0.35, sh.d + 0.4, sx, 0.35 + shH + 0.16, sh.z, trackMat(new THREE.MeshStandardMaterial({ color: sh.roof, roughness: 0.8 })));
    addBox(1.5, 0.16, sh.d * 0.88, sx + sh.w / 2 + 0.7, 2.25, sh.z, fenceBlueMat);
  }

  // --- NORTH SIDE NEAR JUNCTION (x >= +23, set back 6.5–10 tiles behind sidewalk) ---
  // 1) Café with open parking lot & outdoor umbrellas (z = -47)
  strip(24.5, -47.5, 16, 13, 0.35, setbackConcreteMat);
  addBox(9.2, 3.6, 8.2, 29.8, 2.15, -47.5, makeBuildingMat(4, 2, '#f0e2ca', '#8f6b47', '#5a7882', 201), true);
  addBox(10.0, 0.35, 9.0, 29.8, 4.1, -47.5, trackMat(new THREE.MeshStandardMaterial({ color: '#6e4f34', roughness: 0.85 })));
  // Low timber fence along setback edge
  addBox(0.18, 0.65, 11.5, 17.6, 0.68, -47.5, curbMat);
  const parasolGeo = trackGeo(new THREE.ConeGeometry(1.15, 0.45, 8));
  for (const uz of [-44.5, -50.2]) {
    addBox(0.09, 2.1, 0.09, 22.8, 1.45, uz, steelMat);
    addBox(0.45, 0.12, 0.45, 22.8, 0.41, uz, curbMat);
    const p = new THREE.Mesh(parasolGeo, trackMat(new THREE.MeshStandardMaterial({ color: '#f0dfc2', roughness: 0.8 })));
    p.position.set(22.8, 2.35, uz);
    blvdGroup.add(p);
  }

  // 2) Petrolimex-style Gas Station (z = -63.5)
  const gsX = 27.5;
  const gsZ = -63.5;
  strip(25.2, gsZ, 17.5, 14.0, 0.35, setbackConcreteMat);
  const gasBlue = trackMat(new THREE.MeshStandardMaterial({ color: '#11589c', roughness: 0.45 }));
  const gasOrange = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f27c24',
      emissive: new THREE.Color('#ff8e33'),
      emissiveIntensity: 0.25,
      roughness: 0.4,
    }),
  );
  // Canopy roof & lit orange fascia
  addBox(11.5, 0.85, 10.5, gsX, 4.9, gsZ, gasBlue, true);
  addBox(11.7, 0.28, 10.7, gsX, 5.2, gsZ, gasOrange);
  for (const [cx, cz] of [
    [-3.6, -3.2],
    [3.6, -3.2],
    [-3.6, 3.2],
    [3.6, 3.2],
  ]) {
    addBox(0.45, 4.6, 0.45, gsX + cx, 2.6, gsZ + cz, boothWhite);
  }
  // Fuel pump islands
  for (const pz of [-2.0, 2.0]) {
    addBox(2.2, 0.2, 0.9, gsX, 0.45, gsZ + pz, curbMat);
    addBox(0.55, 1.35, 0.48, gsX - 0.5, 1.15, gsZ + pz, gasOrange);
    addBox(0.55, 1.35, 0.48, gsX + 0.5, 1.15, gsZ + pz, gasBlue);
  }
  // Glowing price totem near the sidewalk setback
  addBox(0.6, 5.6, 1.3, 19.2, 3.15, gsZ - 5.2, gasBlue);
  addBox(0.65, 1.6, 1.15, 19.2, 4.6, gsZ - 5.2, gasOrange);

  // 3) Vacant sandy lot with corrugated blue-and-white construction fence (z = -79)
  strip(27.5, -79.5, 18.5, 13.5, 0.34, sandLotMat);
  addBox(0.18, 1.65, 13.8, 18.4, 1.18, -79.5, fenceBlueMat);
  addBox(0.22, 0.42, 13.8, 18.4, 1.55, -79.5, boothWhite);
  addBox(18.5, 1.65, 0.18, 27.5, 1.18, -72.6, fenceBlueMat);
  addBox(18.5, 1.65, 0.18, 27.5, 1.18, -86.4, fenceBlueMat);

  // 4) Active construction site with concrete core & slowly slewing Tower Crane (z = -95.5)
  const siteX = 29.0;
  const siteZ = -95.5;
  strip(siteX, siteZ, 18, 12, 0.34, sandLotMat);
  addBox(0.18, 1.65, 12.2, 19.6, 1.18, siteZ, fenceBlueMat);
  addBox(10.5, 6.2, 8.2, siteX + 1.5, 3.45, siteZ, curbMat, true); // Unfinished concrete podium
  // Tower crane mast
  addBox(1.1, 24.5, 1.1, siteX - 3.0, 12.6, siteZ - 1.2, craneYellowMat, true);
  const craneJibGroup = new THREE.Group();
  craneJibGroup.position.set(siteX - 3.0, 24.8, siteZ - 1.2);
  const jibArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(19.5, 0.85, 0.85)), craneYellowMat);
  jibArm.position.set(5.5, 0, 0);
  const counterWeight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 1.3, 1.2)), curbMat);
  counterWeight.position.set(-4.2, -0.1, 0);
  const cranePeak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.9, 2.8, 4)), craneYellowMat);
  cranePeak.position.set(0, 1.6, 0);
  const cable = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 9.5, 4)), steelMat);
  cable.position.set(11.5, -4.8, 0);
  const craneBeacon = new THREE.Mesh(beaconGeo, beaconMat);
  craneBeacon.position.set(0, 3.15, 0);
  aviationBeacons.push(craneBeacon);
  craneJibGroup.add(jibArm, counterWeight, cranePeak, cable, craneBeacon);
  blvdGroup.add(craneJibGroup);

  // --- MID & FAR AVENUE LAYERED SKYLINE (heights rise gently with distance, wide gaps) ---
  const layeredBlocks: Array<{
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    cols: number;
    rows: number;
    wall: string;
    glass: string;
    beacon?: boolean;
    seed: number;
  }> = [
    // Mid-rise blocks (8-12 floors, just past the second intersection at z = -108)
    { x: -30, z: -124, w: 12, d: 11, h: 17, cols: 5, rows: 8, wall: '#dfe2e0', glass: '#56798f', seed: 301 },
    { x: 43, z: -128, w: 13, d: 11, h: 19, cols: 5, rows: 9, wall: '#e2d9c8', glass: '#4f7285', seed: 302 },
    // Taller spaced towers (15-24 floors) farther down with generous gaps between them
    { x: -32, z: -156, w: 12, d: 12, h: 27, cols: 5, rows: 12, wall: '#cfd9e0', glass: '#587d96', beacon: true, seed: 303 },
    { x: 69, z: -157, w: 13, d: 12, h: 29, cols: 6, rows: 13, wall: '#d6dee3', glass: '#527791', beacon: true, seed: 304 },
    { x: -17, z: -169, w: 13, d: 13, h: 35, cols: 6, rows: 15, wall: '#c7d5e0', glass: '#6489a3', beacon: true, seed: 305 },
    { x: 111, z: -169, w: 14, d: 13, h: 38, cols: 6, rows: 16, wall: '#c5d3de', glass: '#5e839e', beacon: true, seed: 306 },
  ];

  for (const tb of layeredBlocks) {
    // Grounding parking lot + podium + trees
    strip(tb.x + (tb.x < 0 ? 4.5 : -4.5), tb.z, tb.w + 8, tb.d + 7, 0.35, setbackConcreteMat);
    addBox(tb.w + 2.2, 3.0, tb.d + 2.0, tb.x, 1.85, tb.z, glassTintMat);
    const mat = makeBuildingMat(tb.cols, tb.rows, tb.wall, '#b8c3c9', tb.glass, tb.seed);
    addBox(tb.w, tb.h, tb.d, tb.x, 3.35 + tb.h / 2, tb.z, mat);
    addBox(tb.w * 0.72, 1.4, tb.d * 0.72, tb.x, 3.35 + tb.h + 0.7, tb.z, darkRoofMat);
    if (tb.beacon) {
      const b = new THREE.Mesh(beaconGeo, beaconMat);
      b.position.set(tb.x, 3.35 + tb.h + 1.8, tb.z);
      blvdGroup.add(b);
      aviationBeacons.push(b);
    }
  }

  // Far end of the avenue: dim warm city glow at night + dark mountain silhouette
  const horizonGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: trackTex(makeHorizonGlowTexture()),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  const horizonGlow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(130, 32)), horizonGlowMat);
  horizonGlow.position.set(stub.x, 14, farHorizonZ - 6);
  blvdGroup.add(horizonGlow);

  const farMtnMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: trackTex(makeFarMountainTexture()),
      color: '#6e8ea8',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const farMtn = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(210, 46)), farMtnMat);
  farMtn.position.set(stub.x, 20, farHorizonZ - 12);
  blvdGroup.add(farMtn);

  // ============================================================================
  // 6. POOLED TRAFFIC & STREET LIFE
  // ============================================================================
  const traffic = buildBoulevardTraffic(secondJunctionZ);
  blvdGroup.add(traffic.group);

  const dayMtnCol = new THREE.Color('#6f91ab');
  const nightMtnCol = new THREE.Color('#192536');

  for (const [index, [x, z]] of [...palmCoords, ...outerLampCoords, ...shrubCoords].entries()) {
    const radius = 0.24;
    colliders.push({ id: `boulevard-prop-${index}`, minX: x - radius, maxX: x + radius,
      minZ: z - radius, maxZ: z + radius, tag: 'prop' });
  }
  signalMounts.forEach((m, index) => {
    const r = 0.24;
    colliders.push({ id: `boulevard-signal-${index}`, minX: m.x - r, maxX: m.x + r,
      minZ: m.z - r, maxZ: m.z + r, tag: 'prop' });
  });
  placedSigns.forEach((s, index) => {
    const r = 0.22;
    colliders.push({ id: `boulevard-sign-${index}`, minX: s.x - r, maxX: s.x + r,
      minZ: s.z - r, maxZ: s.z + r, tag: 'prop' });
  });

  return {
    colliders,
    update: (dt, elapsed, quality, sample, horizonColor) => {
      const { nightFactor, goldenFactor } = sample;
      const sig = traffic.update(dt, elapsed, quality, nightFactor);

      updateSignals(sig, nightFactor, elapsed);
      updateInlandSignals(traffic.inlandSignal, nightFactor, elapsed);
      inlandLeaves.count = inlandTrunks.count = quality === 'low' ? Math.ceil(inlandPlants.length / 2) : inlandPlants.length;
      updateStreetscape(nightFactor);

      // Soft wet-looking sheen on asphalt at night, subtle night-readable curb edge, warm lamp light pools
      const lampGlow = Math.max(0, (nightFactor - 0.08) / 0.92 + goldenFactor * 0.35);
      asphalt.roughness = 0.88 - nightFactor * 0.12;
      curbMat.emissiveIntensity = 0.04 + nightFactor * 0.24;
      lampBulbMat.emissiveIntensity = 0.25 + lampGlow * 2.4;
      poolMat.opacity = Math.min(0.28, lampGlow * 0.29);
      poolInst.visible = lampGlow > 0.06;

      // Calm lit windows (28-32% baked into nightTex) & backlit Vietnamese street signs
      const winGlow = Math.max(0, (nightFactor - 0.14) / 0.86) * 0.95 + goldenFactor * 0.18;
      for (let i = 0; i < nightFacadeMats.length; i++) {
        nightFacadeMats[i].emissiveIntensity = winGlow;
      }
      const signGlow = 0.06 + lampGlow * 0.58;
      for (let i = 0; i < signLitMats.length; i++) {
        signLitMats[i].emissiveIntensity = signGlow;
      }

      // Gently blinking red aviation beacons on tall towers & crane
      const pulse = Math.sin(elapsed * 2.4) > 0.15;
      const showBeacon = nightFactor > 0.12 && pulse;
      for (let i = 0; i < aviationBeacons.length; i++) {
        aviationBeacons[i].visible = showBeacon;
      }

      // Gentle wind slew on the tower crane jib
      craneJibGroup.rotation.y = Math.sin(elapsed * 0.085) * 0.38 - 0.45;

      // Dim hazy city glow & mountain silhouette at the vanishing point
      horizonGlowMat.opacity = Math.min(0.65, nightFactor * 0.58 + goldenFactor * 0.28);
      farMtnMat.color.copy(dayMtnCol).lerp(nightMtnCol, nightFactor).lerp(horizonColor, 0.32);

      return sig;
    },
    dispose: () => {
      // The coastal scenery owns the boulevard meshes and their shared materials.
      blvdGroup.remove(traffic.group);
      traffic.dispose();
      ownTextures.forEach((t) => t.dispose());
    },
  };
}
