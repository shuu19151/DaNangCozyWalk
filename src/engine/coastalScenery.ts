import { buildCityBoulevard } from './cityBoulevard';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel, RegionBounds } from '../types/game';
import { computeDuskFactor, hash2, type DayCycleSample } from './math';
import {
  createPixelCanvas,
  makeCrispTexture,
  setSandWorldUVs,
  type ProceduralTextureSet,
} from './textures';
import { buildDistantSkylineRig } from './skyline';
import { buildCoastalTownRig } from './coastalTown';
import { buildFarHorizonRig } from './farHorizon';

/**
 * Gentle bay curve offset along +Z for x > 24 so the Võ Nguyên Giáp coastline,
 * sandy beach, palm median, and sea curve naturally toward Sơn Trà peninsula.
 * Playable region (x in [-18.5..18.5]) remains 100% straight and unchanged.
 */
export function getBayCurveOffsetZ(x: number): number {
  if (x <= 24) return 0;
  const t = Math.min(1, (x - 24) / 76);
  return t * t * 28;
}

export function getBayCurveSlope(x: number): number {
  if (x <= 24 || x >= 100) return 0;
  const t = (x - 24) / 76;
  return (2 * t * 28) / 76;
}

// ============================================================================
// Cached Procedural Pixel-Art Textures
// ============================================================================

const sceneryTexCache = new Map<string, THREE.CanvasTexture>();

function getMountainLayerTexture(layer: 0 | 1 | 2 | 3): THREE.CanvasTexture {
  const key = `mtn-layer-${layer}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const w = 320;
  const h = 96;
  const { canvas, ctx } = createPixelCanvas(w, h);

  // Atmospheric perspective palette: dark forest near layer -> misty blue-gray -> pale horizon blue
  const palettes: Record<
    0 | 1 | 2 | 3,
    { ridge: string; body: string; deep: string; mist: string }
  > = {
    0: { ridge: '#32613f', body: '#23472e', deep: '#183322', mist: '#3a6051' },
    1: { ridge: '#456d78', body: '#345663', deep: '#294552', mist: '#527882' },
    2: { ridge: '#5d8299', body: '#4a6d85', deep: '#3e5e73', mist: '#7092a6' },
    3: { ridge: '#7da0b8', body: '#698ba3', deep: '#5c7e96', mist: '#8cadc4' },
  };
  const pal = palettes[layer];

  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    // Taper gently into the sea at the far tip (u > 0.62) and smoothly on the bay/city flank
    const endTaper = u > 0.62 ? Math.max(0, 1 - Math.pow((u - 0.62) / 0.38, 1.35)) : 1;
    const leftSlope = u < 0.08 ? 0.42 + (u / 0.08) * 0.58 : 1;

    // Multi-peak jagged-yet-smooth Sơn Trà ridgeline (Monkey Mountain + Bàn Cờ peaks)
    const baseRidge =
      0.38 +
      Math.sin(u * Math.PI * 1.12 + layer * 0.45) * 0.22 +
      Math.sin(u * 14.0 + layer * 1.7) * 0.075 +
      Math.cos(u * 27.0 - layer * 0.9) * 0.035;
    const ridgeH = Math.max(
      0.04,
      Math.min(0.88, baseRidge * endTaper * leftSlope + (layer === 2 ? 0.07 : 0)),
    );
    const topY = Math.floor((1 - ridgeH) * (h - 5));

    for (let y = topY; y < h; y++) {
      const depthT = (y - topY) / Math.max(1, h - topY);
      const n = hash2(x, y, 10 + layer * 37);

      if (y <= topY + 2) {
        ctx.fillStyle = pal.ridge;
      } else if (depthT > 0.80) {
        ctx.fillStyle = n > 0.45 ? pal.mist : pal.body;
      } else if (layer === 0) {
        // Organic clumped tropical forest canopy pixels (no diagonal striping)
        const patch = hash2(Math.floor(x / 5), Math.floor(y / 3), 88);
        const fine = patch * 0.6 + n * 0.4;
        ctx.fillStyle = fine > 0.68 ? pal.ridge : fine < 0.32 ? pal.deep : pal.body;
      } else {
        ctx.fillStyle = n > 0.72 ? pal.ridge : n < 0.25 ? pal.deep : pal.body;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getMountainMistTexture(): THREE.CanvasTexture {
  const key = 'mtn-mist';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(64, 16);
  for (let y = 0; y < 16; y++) {
    const vFade = Math.sin((y / 15) * Math.PI);
    for (let x = 0; x < 64; x++) {
      const n = hash2(x, y, 71);
      const alpha = Math.max(0, vFade * 0.55 - n * 0.18);
      if (alpha > 0.08) {
        ctx.fillStyle = `rgba(218, 232, 244, ${alpha.toFixed(2)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = makeCrispTexture(canvas, 2, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getSummitWispTexture(): THREE.CanvasTexture {
  const key = 'mtn-wisp';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(48, 12);
  for (let y = 2; y < 10; y++) {
    for (let x = 4; x < 44; x++) {
      const dx = (x - 24) / 20;
      const dy = (y - 6) / 3.8;
      const d = dx * dx + dy * dy;
      if (d < 1.0 && hash2(x, y, 91) > d * 0.72) {
        ctx.fillStyle = d < 0.45 ? 'rgba(255,255,255,0.78)' : 'rgba(232,242,252,0.45)';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getLadyBuddhaTexture(): THREE.CanvasTexture {
  const key = 'lady-buddha';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(20, 44);
  // Subtle halo glow behind statue
  const grad = ctx.createRadialGradient(10, 18, 2, 10, 20, 12);
  grad.addColorStop(0, 'rgba(255, 252, 240, 0.42)');
  grad.addColorStop(1, 'rgba(255, 252, 240, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 20, 44);

  // Lotus pedestal
  ctx.fillStyle = '#d4dce6';
  ctx.fillRect(4, 37, 12, 4);
  ctx.fillStyle = '#eef4fa';
  ctx.fillRect(5, 35, 10, 2);
  // Flowing white robe silhouette
  ctx.fillStyle = '#e8eff7';
  ctx.fillRect(6, 17, 8, 18);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(7, 15, 6, 19);
  ctx.fillStyle = '#cdd8e6';
  ctx.fillRect(6, 23, 2, 12);
  // Shoulders & crown/head
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(8, 9, 4, 6);
  ctx.fillRect(9, 6, 2, 3);

  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getAsphaltRoadTexture(): THREE.CanvasTexture {
  const key = 'coastal-road-asphalt';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  // One 2-lane carriageway tile (width X = 32 repeated along road, depth V = 32 across road)
  const { canvas, ctx } = createPixelCanvas(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = hash2(x, y, 303);
      ctx.fillStyle = n > 0.72 ? '#3f454f' : n < 0.25 ? '#2f343d' : '#373c46';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  // Crisp white dashed lane divider down the middle
  ctx.fillStyle = '#eef2f5';
  ctx.fillRect(4, 15, 12, 2);
  ctx.fillRect(22, 15, 8, 2);

  // Crisp yellow center-edge line along median side (top edge) and white shoulder stripe (bottom)
  ctx.fillStyle = '#f2c144';
  ctx.fillRect(0, 1, 32, 2);
  ctx.fillStyle = '#d8dee6';
  ctx.fillRect(0, 29, 32, 1);

  const tex = makeCrispTexture(canvas, 28, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getCrosswalkTexture(): THREE.CanvasTexture {
  const key = 'coastal-crosswalk';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 32);
  ctx.clearRect(0, 0, 16, 32);
  ctx.fillStyle = '#eef2f7';
  for (let y = 2; y < 30; y += 5) {
    ctx.fillRect(2, y, 12, 3);
  }
  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getSidewalkTexture(): THREE.CanvasTexture {
  const key = 'coastal-sidewalk';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 16);
  ctx.fillStyle = '#999286';
  ctx.fillRect(0, 0, 16, 16);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#c4baa8' : '#b8ae9c';
      ctx.fillRect(c * 8 + 1, r * 8 + 1, 6, 6);
    }
  }
  const tex = makeCrispTexture(canvas, 44, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getBeachTentTexture(variant: 'blue' | 'green'): THREE.CanvasTexture {
  const key = `beach-tent-${variant}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 16);
  const c1 = variant === 'blue' ? '#2c7eb5' : '#2f8a68';
  const c2 = '#f2ece1';
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = Math.floor(x / 4) % 2 === 0 ? c1 : c2;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getStrawUmbrellaTexture(): THREE.CanvasTexture {
  const key = 'straw-umbrella';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = hash2(x, y, 505);
      ctx.fillStyle = y > 13 ? '#7a592b' : n > 0.6 ? '#d4ab68' : n > 0.25 ? '#ba8f4d' : '#9c7538';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = makeCrispTexture(canvas, 2, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getLightPoolTexture(): THREE.CanvasTexture {
  const key = 'road-light-pool';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(32, 32);
  const g = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
  g.addColorStop(0, 'rgba(255, 205, 112, 0.72)');
  g.addColorStop(0.5, 'rgba(255, 178, 74, 0.30)');
  g.addColorStop(1, 'rgba(255, 165, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getMotoSpriteTexture(variant: 0 | 1 | 2): THREE.CanvasTexture {
  const key = `traffic-moto-${variant}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(24, 20);
  const jacket = variant === 0 ? '#2b82b8' : variant === 1 ? '#d45842' : '#4a9e67';
  const bike = variant === 0 ? '#222833' : variant === 1 ? '#8a2b2b' : '#d4d8e0';
  const hasPassenger = variant !== 2;

  // Wheels
  ctx.fillStyle = '#181a20';
  ctx.fillRect(3, 14, 5, 5);
  ctx.fillRect(15, 14, 5, 5);
  ctx.fillStyle = '#7b8494';
  ctx.fillRect(5, 16, 1, 1);
  ctx.fillRect(17, 16, 1, 1);

  // Scooter body
  ctx.fillStyle = bike;
  ctx.fillRect(5, 11, 13, 4);
  ctx.fillRect(15, 7, 3, 5);
  // Headlight + taillight hints
  ctx.fillStyle = '#fff1a8';
  ctx.fillRect(18, 9, 2, 2);
  ctx.fillStyle = '#e04238';
  ctx.fillRect(4, 11, 2, 2);

  // Rider
  ctx.fillStyle = jacket;
  ctx.fillRect(10, 6, 5, 6);
  ctx.fillStyle = '#f2c39d';
  ctx.fillRect(11, 3, 3, 3);
  ctx.fillStyle = '#1c3554'; // helmet
  ctx.fillRect(11, 1, 4, 3);

  if (hasPassenger) {
    ctx.fillStyle = variant === 0 ? '#e89d41' : '#a85ea8';
    ctx.fillRect(6, 7, 4, 5);
    ctx.fillStyle = '#e8b68e';
    ctx.fillRect(7, 4, 3, 3);
    ctx.fillStyle = '#f0e8dc';
    ctx.fillRect(6, 2, 4, 2);
  }

  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getCycloSpriteTexture(): THREE.CanvasTexture {
  const key = 'traffic-cyclo';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(28, 22);
  // 3 wheels
  ctx.fillStyle = '#1d2026';
  ctx.fillRect(3, 15, 5, 5);
  ctx.fillRect(19, 15, 5, 5);
  // Canopy & passenger seat in front (right)
  ctx.fillStyle = '#2c6e8f';
  ctx.fillRect(13, 5, 10, 4);
  ctx.fillStyle = '#a83e38';
  ctx.fillRect(14, 11, 8, 5);
  // Driver pedaling behind + conical hat
  ctx.fillStyle = '#486e4a';
  ctx.fillRect(5, 8, 5, 7);
  ctx.fillStyle = '#d9b56c';
  ctx.fillRect(4, 4, 7, 2);
  ctx.fillRect(6, 3, 3, 1);

  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getBeachgoerTexture(variant: 0 | 1 | 2): THREE.CanvasTexture {
  const key = `beachgoer-${variant}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 24);
  const topCol = variant === 0 ? '#e86a56' : variant === 1 ? '#3ba8b8' : '#f2c85b';
  const hatCol = variant === 0 ? '#f0dfbd' : '#d6b26f';
  ctx.fillStyle = hatCol;
  ctx.fillRect(4, 3, 8, 2);
  ctx.fillRect(6, 2, 4, 1);
  ctx.fillStyle = '#f0b892';
  ctx.fillRect(6, 5, 4, 4);
  ctx.fillStyle = topCol;
  ctx.fillRect(5, 9, 6, 7);
  ctx.fillStyle = '#e6aa82';
  ctx.fillRect(6, 16, 2, 6);
  ctx.fillRect(9, 16, 2, 6);

  const tex = makeCrispTexture(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

// ============================================================================
// Ribbon Mesh Helper Along Bay Curve
// ============================================================================

function createCurvedStripGeometry(
  xMin: number,
  xMax: number,
  segmentsX: number,
  zStartOffset: number,
  zEndOffset: number,
  yHeight: number,
  repeatU = 1,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, segmentsX, 1);
  geo.rotateX(-Math.PI / 2);
  const zMin = Math.min(zStartOffset, zEndOffset);
  const zMax = Math.max(zStartOffset, zEndOffset);
  const flipV = zStartOffset > zEndOffset;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    // Original PlaneGeometry rotated X: x in [-0.5..0.5], z in [-0.5..0.5]
    const uNorm = pos.getX(i) + 0.5;
    const vNorm = pos.getZ(i) + 0.5;
    const wx = xMin + uNorm * (xMax - xMin);
    const curveZ = getBayCurveOffsetZ(wx);
    const wz = curveZ + zMin + vNorm * (zMax - zMin);
    pos.setXYZ(i, wx, yHeight, wz);
    uv.setXY(i, uNorm * repeatU, flipV ? 1 - vNorm : vNorm);
  }
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// Vehicle Pool Item
// ============================================================================

interface TrafficVehicle {
  kind: 'moto' | 'car' | 'taxi' | 'bus' | 'cyclo';
  laneZ: number;
  dir: 1 | -1;
  x: number;
  baseSpeed: number;
  curSpeed: number;
  mesh: THREE.Object3D;
  spriteMesh?: THREE.Mesh;
  lightsGroup?: THREE.Group;
  isBillboard: boolean;
}

export interface CoastalSceneryRig {
  group: THREE.Group;
  setCamera: (camera: THREE.Camera) => void;
  update: (
    dt: number,
    elapsed: number,
    cameraYaw: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    horizonColor: THREE.Color,
  ) => void;
  dispose: () => void;
}

export function buildCoastalSceneryRig(
  bounds: RegionBounds,
  textures: ProceduralTextureSet,
): CoastalSceneryRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  let activeCamera: THREE.Camera | null = null;
  const dummy = new THREE.Object3D();

  // ==========================================================================
  // 1. 360° FAR TERRAIN & HORIZON RING (Delegated to farHorizon.ts)
  // ==========================================================================
  const farHorizon = buildFarHorizonRig(getBayCurveOffsetZ, textures);
  group.add(farHorizon.group);

  // ==========================================================================
  // 2. ĐÀ NẴNG DISTANT CITY SKYLINE (Delegated to skyline.ts)
  // ==========================================================================
  const distantSkyline = buildDistantSkylineRig(getBayCurveOffsetZ);
  group.add(distantSkyline.group);

  // ==========================================================================
  // 3. VÕ NGUYÊN GIÁP COASTAL ROAD, SIDEWALKS, PALM MEDIAN, LAMPS & TRAFFIC
  // ==========================================================================
  const roadXMin = -76;
  const roadXMax = 94;
  const roadSegs = 28;

  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: getAsphaltRoadTexture(),
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: getSidewalkTexture(),
      roughness: 0.85,
    }),
  );
  const medianGrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.grassTile,
      color: '#8db572',
      roughness: 0.92,
    }),
  );
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cfc4b2', roughness: 0.82 }),
  );

  const { avenueHalfWidth } = EAST_SEA_PARK;
  // Near sidewalk, seaward 2-lane carriageway, green median, inland 2-lane carriageway, far sidewalk
  const nearWalkGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -16.2, -18.4, 0.24, 44));
  const roadSeaGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -18.4, -24.4, 0.28));

  const roadLandGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -32.4, -26.4, 0.28));
  const farWalkGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -32.4, -34.4, 0.31, 44));
  // Inland ground extending beneath the distant city skyline towers along the curved boulevard
  const farLandGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax + 14, roadSegs, -34.0, -126.0, 0.22, 16));
  // Curved eastern continuation of promenade walkway & curb (x = 22..98)
  const farPromMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.promenadeTile,
      color: '#ffffff',
      roughness: 0.86,
      metalness: 0.03,
    }),
  );
  const farPromGeo = trackGeo(createCurvedStripGeometry(22, 98, 20, -16.2, bounds.promenadeZEnd, 0.24));
  // Same paver size as the straight promenade box (118 wide from x=-95.5, 11 deep), rows following the bay curve
  const farPromPos = farPromGeo.attributes.position;
  const farPromUv = farPromGeo.attributes.uv;
  for (let i = 0; i < farPromPos.count; i++) {
    const x = farPromPos.getX(i);
    const zAlongCurve = farPromPos.getZ(i) - getBayCurveOffsetZ(x);
    farPromUv.setXY(i, (x + 95.5) / 118, (bounds.promenadeZEnd - zAlongCurve) / 11);
  }
  const farCurbGeo = trackGeo(createCurvedStripGeometry(22, 98, 20, bounds.promenadeZEnd - 0.11, bounds.promenadeZEnd + 0.23, 0.28, 1));

  group.add(
    new THREE.Mesh(nearWalkGeo, sidewalkMat),
    new THREE.Mesh(roadSeaGeo, asphaltMat),

    new THREE.Mesh(roadLandGeo, asphaltMat),
    new THREE.Mesh(farWalkGeo, sidewalkMat),
    new THREE.Mesh(farLandGeo, medianGrassMat),
    new THREE.Mesh(farPromGeo, farPromMat),
    new THREE.Mesh(farCurbGeo, curbMat),
  );

  buildCityBoulevard(group, textures.asphaltGrain, sidewalkMat, medianGrassMat, trackGeo, trackMat);

  // Leave the junction open through the median and its kerbs.
  for (const [from, to] of [[roadXMin, -avenueHalfWidth], [avenueHalfWidth, roadXMax]]) {
    const medianGeo = trackGeo(createCurvedStripGeometry(from, to, roadSegs, -24.4, -26.4, 0.33, 24));
    group.add(new THREE.Mesh(medianGeo, medianGrassMat));
    for (const cz of [-18.4, -24.4, -26.4, -32.4]) {
      const edge = trackGeo(createCurvedStripGeometry(from, to, roadSegs, cz - 0.14, cz + 0.14, 0.34));
      group.add(new THREE.Mesh(edge, curbMat));
    }
  }

  // Crosswalks at regular intervals
  const crosswalkXs = [-26, 0, 22, 48];
  const cwMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getCrosswalkTexture(),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  const cwGeo = trackGeo(new THREE.PlaneGeometry(3.2, 5.6));
  cwGeo.rotateX(-Math.PI / 2);
  for (const cx of crosswalkXs) {
    const czBase = getBayCurveOffsetZ(cx);
    const rot = -Math.atan(getBayCurveSlope(cx));
    for (const laneMid of [-21.4, -29.4]) {
      const cw = new THREE.Mesh(cwGeo, cwMat);
      cw.position.set(cx, cx === 0 ? 0.315 : 0.295, czBase + laneMid);
      cw.rotation.y = rot;
      group.add(cw);
    }
  }

  // Long double row of coconut palms along the green median
  const medTrunkParts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < 5; s++) {
    const seg = new THREE.CylinderGeometry(0.18 - s * 0.02, 0.2 - s * 0.02, 0.82, 6);
    seg.translate(Math.sin(s * 0.2) * 0.12, 0.4 + s * 0.76, 0);
    medTrunkParts.push(seg);
  }
  const medTrunkGeo = trackGeo(mergeGeometries(medTrunkParts));
  medTrunkParts.forEach((g) => g.dispose());
  const medTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.palmBark, roughness: 0.88 }),
  );

  const medFronds: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 6; f++) {
    const fr = new THREE.ConeGeometry(0.4, 2.0, 4);
    fr.scale(1, 1, 0.22);
    fr.rotateX(Math.PI * 0.62);
    fr.translate(0, 0.04, 0.95);
    fr.rotateY((f / 6) * Math.PI * 2);
    medFronds.push(fr);
  }
  const medCanopyGeo = trackGeo(mergeGeometries(medFronds));
  medFronds.forEach((g) => g.dispose());
  const medCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.palmLeaf, roughness: 0.74 }),
  );

  const medPalmCoords: Array<[number, number, number]> = [];
  for (let px = -64; px <= 84; px += 7.4) {
    const cz = getBayCurveOffsetZ(px);
    if (Math.abs(px) > avenueHalfWidth + 0.5) medPalmCoords.push([px, cz - 24.85, 0.96]);
    const offsetX = px + 3.4;
    if (Math.abs(offsetX) > avenueHalfWidth + 0.5) {
      medPalmCoords.push([offsetX, getBayCurveOffsetZ(offsetX) - 25.95, 1.04]);
    }
  }
  const medTrunks = new THREE.InstancedMesh(medTrunkGeo, medTrunkMat, medPalmCoords.length);
  const medCanopies = new THREE.InstancedMesh(medCanopyGeo, medCanopyMat, medPalmCoords.length);
  medPalmCoords.forEach(([px, pz, sc], idx) => {
    dummy.position.set(px, 0.3, pz);
    dummy.rotation.set(0, idx * 1.1, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    medTrunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(px, 0.3 + 4.0 * sc, pz);
    dummy.updateMatrix();
    medCanopies.setMatrixAt(idx, dummy.matrix);
  });
  medTrunks.instanceMatrix.needsUpdate = true;
  medCanopies.instanceMatrix.needsUpdate = true;
  group.add(medTrunks, medCanopies);

  // Coastal road street lamps + warm asphalt light pools at night
  const rLampPostGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6));
  rLampPostGeo.translate(0, 1.6, 0);
  const rLampPostMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2b3642', roughness: 0.5, metalness: 0.55 }),
  );
  const rLampBulbGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.24));
  rLampBulbGeo.translate(0, 3.25, 0);
  const rLampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff4d2',
      emissive: new THREE.Color('#ffbd59'),
      emissiveIntensity: 0.6,
    }),
  );
  const rLampCoords: Array<[number, number]> = [];
  for (let lx = -58; lx <= 82; lx += 11) {
    const cz = getBayCurveOffsetZ(lx);
    rLampCoords.push([lx, cz - 17.8]);
    const inlandX = lx + 5.5;
    if (Math.abs(inlandX) > avenueHalfWidth + 0.8) {
      rLampCoords.push([inlandX, getBayCurveOffsetZ(inlandX) - 32.9]);
    }
  }
  for (const z of [-41, -51, -61]) {
    rLampCoords.push([-9.7, z], [9.7, z - 1.4]);
  }
  const rLampPosts = new THREE.InstancedMesh(rLampPostGeo, rLampPostMat, rLampCoords.length);
  const rLampBulbs = new THREE.InstancedMesh(rLampBulbGeo, rLampBulbMat, rLampCoords.length);
  const lightPoolGeo = trackGeo(new THREE.PlaneGeometry(5.5, 5.5));
  lightPoolGeo.rotateX(-Math.PI / 2);
  const lightPoolMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getLightPoolTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const lightPools = new THREE.InstancedMesh(lightPoolGeo, lightPoolMat, rLampCoords.length);
  rLampCoords.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 0.31, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    rLampPosts.setMatrixAt(idx, dummy.matrix);
    rLampBulbs.setMatrixAt(idx, dummy.matrix);

    const avenueLamp = Math.abs(lx) === 9.7 && lz < -38;
    const poolX = avenueLamp ? lx * 0.74 : lx;
    const poolZ = avenueLamp ? lz : lz < -25 ? lz + 2.1 : lz - 2.1;
    dummy.position.set(poolX, avenueLamp ? 0.365 : 0.305, poolZ);
    dummy.updateMatrix();
    lightPools.setMatrixAt(idx, dummy.matrix);
  });
  rLampPosts.instanceMatrix.needsUpdate = true;
  rLampBulbs.instanceMatrix.needsUpdate = true;
  lightPools.instanceMatrix.needsUpdate = true;
  group.add(rLampPosts, rLampBulbs, lightPools);

  // Bus stop shelters along sidewalk
  const shelterRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2b7ea8', roughness: 0.45 }),
  );
  const shelterFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c4cdd6', roughness: 0.4, metalness: 0.6 }),
  );
  for (const bx of [26, 45]) {
    const bz = getBayCurveOffsetZ(bx) - 17.3;
    const rot = -Math.atan(getBayCurveSlope(bx));
    const sGroup = new THREE.Group();
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.14, 1.3)), shelterRoofMat);
    roof.position.y = 2.05;
    const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 1.85, 0.1)), shelterFrameMat);
    back.position.set(0, 1.0, 0.52);
    const bench = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.12, 0.45)), shelterFrameMat);
    bench.position.set(0, 0.45, 0.25);
    sGroup.add(roof, back, bench);
    sGroup.position.set(bx, 0.31, bz);
    sGroup.rotation.y = rot;
    group.add(sGroup);
  }

  // Ambient pooled traffic (motorbikes, cars, taxis, bus, cyclo)
  const vehicles: TrafficVehicle[] = [];
  const headMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fff3ba', fog: false }));
  const tailMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff3d3d', fog: false }));
  const lampDotGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.16));

  const carBodyGeo = trackGeo(new THREE.BoxGeometry(2.3, 0.65, 1.15));
  const carCabinGeo = trackGeo(new THREE.BoxGeometry(1.3, 0.48, 1.0));
  const busBodyGeo = trackGeo(new THREE.BoxGeometry(4.6, 1.45, 1.35));

  const motoGeo = trackGeo(new THREE.PlaneGeometry(1.35, 1.12));
  motoGeo.translate(0, 0.56, 0);
  const cycloGeo = trackGeo(new THREE.PlaneGeometry(1.6, 1.25));
  cycloGeo.translate(0, 0.62, 0);

  const carColors = ['#dce3eb', '#3b5875', '#8f3934', '#4d6b57'];
  const taxiMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e3b334', roughness: 0.45 }));
  const busMat = trackMat(new THREE.MeshStandardMaterial({ color: '#337cb0', roughness: 0.5 }));
  const winStripMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#27394d', roughness: 0.25 }),
  );

  const vehicleSpecs: Array<{
    kind: TrafficVehicle['kind'];
    laneZ: number;
    dir: 1 | -1;
    x: number;
    speed: number;
    variant: 0 | 1 | 2;
  }> = [
    // Seaward lanes (-19.7 slow, -22.5 fast -> +X)
    { kind: 'moto', laneZ: -19.7, dir: 1, x: -62, speed: 6.2, variant: 0 },
    { kind: 'moto', laneZ: -19.9, dir: 1, x: -41, speed: 6.8, variant: 1 },
    { kind: 'cyclo', laneZ: -19.3, dir: 1, x: -18, speed: 2.5, variant: 0 },
    { kind: 'moto', laneZ: -19.7, dir: 1, x: -4, speed: 6.5, variant: 2 },
    { kind: 'taxi', laneZ: -22.5, dir: 1, x: -52, speed: 8.0, variant: 0 },
    { kind: 'car', laneZ: -22.5, dir: 1, x: -12, speed: 8.4, variant: 0 },
    { kind: 'moto', laneZ: -19.8, dir: 1, x: 18, speed: 6.1, variant: 0 },
    { kind: 'bus', laneZ: -22.6, dir: 1, x: 38, speed: 5.6, variant: 0 },
    { kind: 'moto', laneZ: -19.6, dir: 1, x: 56, speed: 6.6, variant: 1 },
    // Inland lanes (-27.8 fast, -30.5 slow -> -X)
    { kind: 'moto', laneZ: -30.5, dir: -1, x: 74, speed: 6.3, variant: 2 },
    { kind: 'car', laneZ: -27.8, dir: -1, x: 46, speed: 8.2, variant: 1 },
    { kind: 'moto', laneZ: -30.6, dir: -1, x: 14, speed: 6.7, variant: 0 },
    { kind: 'taxi', laneZ: -27.9, dir: -1, x: -8, speed: 7.9, variant: 0 },
    { kind: 'moto', laneZ: -30.4, dir: -1, x: -34, speed: 6.4, variant: 1 },
    // Medium/High extra vehicles
    { kind: 'moto', laneZ: -19.8, dir: 1, x: 78, speed: 6.4, variant: 2 },
    { kind: 'car', laneZ: -22.5, dir: 1, x: 64, speed: 8.1, variant: 2 },
    { kind: 'moto', laneZ: -30.5, dir: -1, x: 58, speed: 6.9, variant: 0 },
    { kind: 'bus', laneZ: -27.8, dir: -1, x: 26, speed: 5.5, variant: 0 },
    { kind: 'moto', laneZ: -30.4, dir: -1, x: -56, speed: 6.2, variant: 1 },
    { kind: 'cyclo', laneZ: -31.0, dir: -1, x: 32, speed: 2.4, variant: 0 },
  ];

  vehicleSpecs.forEach((vs, idx) => {
    const vGroup = new THREE.Group();
    const lightsGroup = new THREE.Group();
    let spriteMesh: THREE.Mesh | undefined;
    let isBillboard = false;

    if (vs.kind === 'moto' || vs.kind === 'cyclo') {
      isBillboard = true;
      const tex =
        vs.kind === 'cyclo' ? getCycloSpriteTexture() : getMotoSpriteTexture(vs.variant);
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          map: tex,
          alphaTest: 0.5,
          side: THREE.DoubleSide,
          roughness: 0.8,
        }),
      );
      spriteMesh = new THREE.Mesh(vs.kind === 'cyclo' ? cycloGeo : motoGeo, mat);
      spriteMesh.scale.x = vs.dir;
      vGroup.add(spriteMesh);

      const hl = new THREE.Mesh(lampDotGeo, headMat);
      hl.position.set(vs.dir * 0.55, 0.52, 0);
      const tl = new THREE.Mesh(lampDotGeo, tailMat);
      tl.position.set(-vs.dir * 0.55, 0.45, 0);
      lightsGroup.add(hl, tl);
      vGroup.add(lightsGroup);
    } else if (vs.kind === 'bus') {
      const body = new THREE.Mesh(busBodyGeo, busMat);
      body.position.y = 0.8;
      const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.1, 0.48, 1.38)), winStripMat);
      win.position.y = 1.05;
      vGroup.add(body, win);
      for (const lz of [-0.42, 0.42]) {
        const hl = new THREE.Mesh(lampDotGeo, headMat);
        hl.position.set(vs.dir * 2.32, 0.48, lz);
        const tl = new THREE.Mesh(lampDotGeo, tailMat);
        tl.position.set(-vs.dir * 2.32, 0.55, lz);
        lightsGroup.add(hl, tl);
      }
      vGroup.add(lightsGroup);
    } else {
      const cMat =
        vs.kind === 'taxi'
          ? taxiMat
          : trackMat(
              new THREE.MeshStandardMaterial({
                color: carColors[idx % carColors.length],
                roughness: 0.45,
              }),
            );
      const body = new THREE.Mesh(carBodyGeo, cMat);
      body.position.y = 0.4;
      const cabin = new THREE.Mesh(carCabinGeo, winStripMat);
      cabin.position.set(-vs.dir * 0.1, 0.9, 0);
      vGroup.add(body, cabin);
      for (const lz of [-0.36, 0.36]) {
        const hl = new THREE.Mesh(lampDotGeo, headMat);
        hl.position.set(vs.dir * 1.18, 0.42, lz);
        const tl = new THREE.Mesh(lampDotGeo, tailMat);
        tl.position.set(-vs.dir * 1.18, 0.45, lz);
        lightsGroup.add(hl, tl);
      }
      vGroup.add(lightsGroup);
    }

    group.add(vGroup);
    vehicles.push({
      kind: vs.kind,
      laneZ: vs.laneZ,
      dir: vs.dir,
      x: vs.x,
      baseSpeed: vs.speed,
      curSpeed: vs.speed,
      mesh: vGroup,
      spriteMesh,
      lightsGroup,
      isBillboard,
    });
  });

  // ==========================================================================
  // 4. FAR & MID BEACH DETAILS (Curving Sand Extension, Tents, Straw Umbrellas, Towers, Beachgoers)
  // ==========================================================================
  // Curving far-east beach sand connecting x=22..106 smoothly to the curving shoreline
  const farBeachGeo = trackGeo(
    createCurvedStripGeometry(22, 106, 22, bounds.promenadeZEnd, bounds.shoreZ + 0.8, 0.08, 18),
  );
  const farBeachPos = farBeachGeo.attributes.position;
  for (let i = 0; i < farBeachPos.count; i++) {
    const wz = farBeachPos.getZ(i) - getBayCurveOffsetZ(farBeachPos.getX(i));
    const t = Math.max(0, Math.min(1, (wz - bounds.promenadeZEnd) / (bounds.shoreZ - bounds.promenadeZEnd)));
    farBeachPos.setY(i, 0.14 - t * 0.18);
  }
  farBeachGeo.computeVertexNormals();
  setSandWorldUVs(farBeachGeo);
  const farSandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sand,
      color: '#ffffff',
      roughness: 0.95,
    }),
  );
  group.add(new THREE.Mesh(farBeachGeo, farSandMat));

  // Coastal shop-houses, stalls, landscaped strip, beachfront rows, fishing village & pooled NPCs
  const coastalTown = buildCoastalTownRig(
    bounds,
    textures,
    getBayCurveOffsetZ,
    getBayCurveSlope,
  );
  group.add(coastalTown.group);

  // ==========================================================================
  // Frame Update Loop
  // ==========================================================================
  return {
    group,
    setCamera: (camera: THREE.Camera) => {
      activeCamera = camera;
    },
    update: (dt, elapsed, cameraYaw, quality, sample, horizonColor) => {
      const { nightFactor, goldenFactor } = sample;
      const duskFactor = computeDuskFactor(sample.hour24);
      const isLow = quality === 'low';

      // Update 360° far terrain & horizon ring (Sơn Trà, tube-house city, Hàn river, Bà Nà, Ngũ Hành Sơn)
      farHorizon.update(dt, elapsed, cameraYaw, quality, sample, horizonColor, duskFactor);

      // Update distant hazy skyline & coastal beachfront town
      distantSkyline.update(elapsed, quality, sample, horizonColor, duskFactor);
      if (activeCamera) {
        coastalTown.update(dt, elapsed, activeCamera, cameraYaw, quality, sample, duskFactor);
      }

      // Road lamps & asphalt light pools at dusk/night
      const lampGlow = Math.max(0, (nightFactor - 0.1) / 0.9 + goldenFactor * 0.35 + duskFactor * 0.35);
      rLampBulbMat.emissiveIntensity = 0.5 + lampGlow * 2.8;
      lightPoolMat.opacity = Math.min(0.62, lampGlow * 0.55);

      // Ambient traffic (crosswalk stop cycle every 18s for 3.2s)
      const activeTrafficLimit = isLow ? 13 : vehicles.length;
      const crosswalkPhase = elapsed % 18;
      const stopActive = crosswalkPhase > 13.5 && crosswalkPhase < 16.8;

      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        v.mesh.visible = i < activeTrafficLimit;
        if (!v.mesh.visible) continue;

        let targetSpeed = v.baseSpeed;
        if (stopActive) {
          // Check if approaching a crosswalk within stopping distance (1.2..5.5 units ahead)
          for (const cx of crosswalkXs) {
            const ahead = (cx - v.x) * v.dir;
            if (ahead > 1.0 && ahead < 5.2) {
              targetSpeed = 0;
              break;
            }
          }
        }
        v.curSpeed += (targetSpeed - v.curSpeed) * Math.min(1, dt * 5.0);
        v.x += v.dir * v.curSpeed * dt;
        if (v.x > roadXMax - 2) v.x = roadXMin + 2;
        if (v.x < roadXMin + 2) v.x = roadXMax - 2;

        const wz = getBayCurveOffsetZ(v.x) + v.laneZ;
        v.mesh.position.set(v.x, 0.29, wz);

        if (v.isBillboard) {
          v.mesh.rotation.set(0, cameraYaw, 0, 'YXZ');
          if (v.spriteMesh) {
            const screenDir = Math.cos(cameraYaw) * v.dir >= 0 ? 1 : -1;
            v.spriteMesh.scale.x = screenDir;
          }
        } else {
          v.mesh.rotation.set(0, -Math.atan(getBayCurveSlope(v.x)), 0);
        }

        if (v.lightsGroup) {
          v.lightsGroup.visible = nightFactor > 0.16;
        }
      }
    },
    dispose: () => {
      farHorizon.dispose();
      distantSkyline.dispose();
      coastalTown.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
