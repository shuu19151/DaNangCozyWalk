import { getVergeTexture } from './streetscape';
import type { ColliderAABB } from '../types/game';
import { disposeOwnedMeshes } from './disposeOwnedMeshes';
import { getBayCurveOffsetZ, getBayCurveSlope } from './bayCurve';
import { buildCityBoulevard, mapAsphaltUVs } from './cityBoulevard';
import { createBusShelterKit } from './street/busShelter';
import { AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X, EAST_SEA_PARK } from '../data/eastSeaPark';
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
import { buildCoastalTownRig, type CoastalLayout } from './coastalTown';
import { buildFarHorizonRig } from './farHorizon';
import {
  VehicleAssetLibrary,
  type VehicleInstance,
  type VehicleType,
} from './vehicles';
import { buildAmbientPeopleRig } from './ambientPeople';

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

function getCoastalRoadMarkingTexture(): THREE.CanvasTexture {
  const key = 'coastal-road-markings';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  // One 2-lane carriageway tile (width X = 32 repeated along road, depth V = 32 across road)
  const { canvas, ctx } = createPixelCanvas(32, 32);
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

  // Larger, low-contrast limestone paver pattern with mipmaps to eliminate distant moiré.
  const { canvas, ctx } = createPixelCanvas(64, 64);
  ctx.fillStyle = '#b6b0a5';
  ctx.fillRect(0, 0, 64, 64);

  const tones = ['#cbc5ba', '#c6c0b5', '#cfc9be', '#c3bdb2'];
  const rows = 2;
  const cols = 2;
  const cellW = 64 / cols;
  const cellH = 64 / rows;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? cellW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const px = c * cellW + offset;
      const py = r * cellH;
      const tone = tones[(r * 3 + c + 4) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(px + 1, py + 1, cellW - 2, cellH - 2);
      // Very subtle bevel highlight along top edge
      ctx.fillStyle = 'rgba(255, 252, 246, 0.14)';
      ctx.fillRect(px + 1, py + 1, cellW - 2, 1);
      // Very subtle lower edge shade
      ctx.fillStyle = 'rgba(72, 66, 58, 0.08)';
      ctx.fillRect(px + 1, py + cellH - 2, cellW - 2, 1);
    }
  }

  // Gentle micro-grain so large slabs feel like matte stone without high-contrast noise
  for (let y = 0; y < 64; y += 2) {
    for (let x = 0; x < 64; x += 2) {
      const h = (Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263)) >>> 0;
      if ((h & 7) === 0) {
        ctx.fillStyle = (h & 8) === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(60,55,48,0.035)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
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
  instance: VehicleInstance;
  type: VehicleType;
  laneZ: number;
  dir: 1 | -1;
  x: number;
  baseSpeed: number;
  curSpeed: number;
  phase: number;
}

export interface CoastalSceneryRig {
  colliders: ColliderAABB[];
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
  layout: CoastalLayout,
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
      map: textures.asphaltGrain,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const roadMarkingMat = trackMat(new THREE.MeshStandardMaterial({
    map: getCoastalRoadMarkingTexture(),
    alphaTest: 0.5,
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }));
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: getSidewalkTexture(),
      roughness: 0.85,
    }),
  );
  const vergeDay = new THREE.Color('#dde5d5');
  const vergeNight = new THREE.Color('#819798');
  const medianGrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: getVergeTexture(),
      color: vergeDay,
      roughness: 0.92,
    }),
  );
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e2ddd0',
      emissive: '#3a362e',
      emissiveIntensity: 0.04,
      roughness: 0.78,
    }),
  );

  const { avenueHalfWidth } = EAST_SEA_PARK;
  const cornerOuterX = 24;
  const sidewalkTileScale = 3.6;
  function tileSidewalk(geometry: THREE.BufferGeometry) {
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const zAlongCurve = position.getZ(i) - getBayCurveOffsetZ(x);
      uv.setXY(i, x / sidewalkTileScale, zAlongCurve / sidewalkTileScale);
    }
  }

  // Near sidewalk, seaward 2-lane carriageway, inland 2-lane carriageway, outer far sidewalks
  // (The [-24, 24] far-sidewalk corner zones are built seamlessly inside buildCityBoulevard.)
  const nearWalkGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -16.2, -18.4, 0.24, 1));
  tileSidewalk(nearWalkGeo);
  const roadSeaGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -18.4, -24.4, 0.28));
  const roadLandGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -32.4, -26.4, 0.28));
  const farWalkWestGeo = trackGeo(createCurvedStripGeometry(roadXMin, -cornerOuterX, 12, -32.4, -35.4, 0.38, 1));
  const farWalkEastGeo = trackGeo(createCurvedStripGeometry(cornerOuterX, roadXMax, 18, -32.4, -35.4, 0.38, 1));
  tileSidewalk(farWalkWestGeo);
  tileSidewalk(farWalkEastGeo);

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

  for (const roadGeo of [roadSeaGeo, roadLandGeo]) {
    const markings = new THREE.Mesh(trackGeo(roadGeo.clone()), roadMarkingMat);
    markings.receiveShadow = true;
    group.add(markings);
    mapAsphaltUVs(roadGeo);
    const road = new THREE.Mesh(roadGeo, asphaltMat);
    road.receiveShadow = true;
    group.add(road);
  }

  function tileVerge(geometry: THREE.BufferGeometry) {
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 3, position.getZ(i) / 3);
  }
  tileVerge(farLandGeo);
  const nearWalkMesh = new THREE.Mesh(nearWalkGeo, sidewalkMat);
  nearWalkMesh.receiveShadow = true;
  const farWalkWestMesh = new THREE.Mesh(farWalkWestGeo, sidewalkMat);
  farWalkWestMesh.receiveShadow = true;
  const farWalkEastMesh = new THREE.Mesh(farWalkEastGeo, sidewalkMat);
  farWalkEastMesh.receiveShadow = true;
  group.add(
    nearWalkMesh,
    farWalkWestMesh,
    farWalkEastMesh,
    new THREE.Mesh(farLandGeo, medianGrassMat),
    new THREE.Mesh(farPromGeo, farPromMat),
    new THREE.Mesh(farCurbGeo, curbMat),
  );

  const boulevard = buildCityBoulevard(
    group,
    asphaltMat,
    sidewalkMat,
    medianGrassMat,
    textures.palmBark,
    textures.palmLeaf,
    trackGeo,
    trackMat,
  );

  // Leave the wide channelized T-junction open through the coastal median and its kerbs.
  const junctionClearX = avenueHalfWidth + 6.5;
  const crossingLeft = AVENUE_COAST_CROSSING_X - AVENUE_COAST_CROSSING_HALF_WIDTH;
  const crossingRight = AVENUE_COAST_CROSSING_X + AVENUE_COAST_CROSSING_HALF_WIDTH;
  const eastCrossLeft = 22.5 - AVENUE_COAST_CROSSING_HALF_WIDTH;
  const eastCrossRight = 22.5 + AVENUE_COAST_CROSSING_HALF_WIDTH;
  for (const [from, to] of [[roadXMin, crossingLeft], [crossingRight, -junctionClearX], [junctionClearX, roadXMax]]) {
    const medianGeo = trackGeo(createCurvedStripGeometry(from, to, roadSegs, -24.4, -26.4, 0.33, 24));
    tileVerge(medianGeo);
    group.add(new THREE.Mesh(medianGeo, medianGrassMat));
    for (const cz of [-24.4, -26.4]) {
      const edge = trackGeo(createCurvedStripGeometry(from, to, roadSegs, cz - 0.14, cz + 0.14, 0.34));
      group.add(new THREE.Mesh(edge, curbMat));
    }
  }
  // Near sidewalk curb broken cleanly at both coastal crosswalks (x = ±22.5)
  for (const [from, to] of [
    [roadXMin, crossingLeft],
    [crossingRight, eastCrossLeft],
    [eastCrossRight, roadXMax],
  ]) {
    const edge = trackGeo(createCurvedStripGeometry(from, to, roadSegs, -18.4 - 0.13, -18.4 + 0.13, 0.32));
    group.add(new THREE.Mesh(edge, curbMat));
  }
  // Outer far sidewalk curb stopping cleanly at x = ±24 where the boulevard corner curbs join
  for (const [from, to] of [[roadXMin, -cornerOuterX], [cornerOuterX, roadXMax]]) {
    const segs = from < 0 ? 12 : 18;
    const edgeTop = trackGeo(createCurvedStripGeometry(from, to, segs, -32.4, -32.66, 0.415));
    const edgeFace = trackGeo(new THREE.BufferGeometry());
    const facePos: number[] = [];
    const faceIdx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const x = from + ((to - from) * i) / segs;
      const z = getBayCurveOffsetZ(x) - 32.4;
      facePos.push(x, 0.28, z, x, 0.415, z);
      if (i < segs) {
        const b = i * 2;
        faceIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
    edgeFace.setAttribute('position', new THREE.Float32BufferAttribute(facePos, 3));
    edgeFace.setIndex(faceIdx);
    edgeFace.computeVertexNormals();
    group.add(new THREE.Mesh(edgeTop, curbMat), new THREE.Mesh(edgeFace, curbMat));
  }

  // Crosswalks outside the T-junction (junction crosswalks are drawn by buildCityBoulevard)
  const crosswalkXs = [-44, 48];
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
      cw.position.set(cx, 0.295, czBase + laneMid);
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
    if (Math.abs(px) > junctionClearX + 0.6 && Math.abs(px - AVENUE_COAST_CROSSING_X) > 2.1) medPalmCoords.push([px, cz - 24.85, 0.96]);
    const offsetX = px + 3.4;
    if (Math.abs(offsetX) > junctionClearX + 0.6 && Math.abs(offsetX - AVENUE_COAST_CROSSING_X) > 2.1) {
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
    // Keep near-side coastal lamps clear of both crosswalk ramps (x = ±22.5)
    if (Math.abs(Math.abs(lx) - 22.5) > 2.4) {
      rLampCoords.push([lx, cz - 18.0]);
    }
    const inlandX = lx + 5.5;
    // Keep far-side coastal lamps clear of the junction corners, crosswalks, signal poles, and coastal direction sign
    if (Math.abs(inlandX) > 26.8 && Math.abs(inlandX - -29.2) > 2.2) {
      rLampCoords.push([inlandX, getBayCurveOffsetZ(inlandX) - 32.78]);
    }
  }
  const rLampPosts = new THREE.InstancedMesh(rLampPostGeo, rLampPostMat, rLampCoords.length);
  const rLampBulbs = new THREE.InstancedMesh(rLampBulbGeo, rLampBulbMat, rLampCoords.length);
  const lightPoolGeo = trackGeo(new THREE.PlaneGeometry(4.2, 4.2));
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
    dummy.position.set(lx, lz < -25 ? 0.38 : 0.24, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    rLampPosts.setMatrixAt(idx, dummy.matrix);
    rLampBulbs.setMatrixAt(idx, dummy.matrix);

    const avenueLamp = Math.abs(lx) === 9.7 && lz < -38;
    const poolX = avenueLamp ? lx * 0.74 : lx;
    const poolZ = avenueLamp ? lz : lz < -25 ? lz + 2.1 : lz - 2.1;
    dummy.position.set(poolX, avenueLamp ? 0.344 : 0.296, poolZ);
    dummy.updateMatrix();
    lightPools.setMatrixAt(idx, dummy.matrix);
  });
  rLampPosts.instanceMatrix.needsUpdate = true;
  rLampBulbs.instanceMatrix.needsUpdate = true;
  lightPools.instanceMatrix.needsUpdate = true;
  group.add(rLampPosts, rLampBulbs, lightPools);

  // Bus stop shelters along sidewalk, facing the coastal road (toward -Z).
  const shelterKit = createBusShelterKit(trackGeo, trackMat);
  for (const bx of [26, 45]) {
    const shelter = shelterKit.create();
    shelter.position.set(bx, 0.31, getBayCurveOffsetZ(bx) - 17.3);
    shelter.rotation.y = Math.PI - Math.atan(getBayCurveSlope(bx));
    group.add(shelter);
  }

  // Ambient pooled 3D low-poly traffic (true yaw along the curving coastal road)
  const vehicleLib = new VehicleAssetLibrary();
  const vehicleGroup = new THREE.Group();
  group.add(vehicleGroup);
  const vehicles: TrafficVehicle[] = [];

  const vehicleSpecs: Array<{
    type: VehicleType;
    laneZ: number;
    dir: 1 | -1;
    x: number;
    speed: number;
  }> = [
    // Seaward lanes (-19.7 slow, -22.5 fast -> +X)
    { type: 'moto_solo', laneZ: -19.7, dir: 1, x: -64, speed: 6.2 },
    { type: 'moto_two', laneZ: -19.9, dir: 1, x: -42, speed: 6.6 },
    { type: 'cyclo', laneZ: -19.1, dir: 1, x: -18, speed: 2.5 },
    { type: 'moto_grab', laneZ: -19.7, dir: 1, x: -4, speed: 6.7 },
    { type: 'taxi_mailinh', laneZ: -22.5, dir: 1, x: -52, speed: 8.0 },
    { type: 'hatchback', laneZ: -22.5, dir: 1, x: -12, speed: 8.3 },
    { type: 'moto_cargo', laneZ: -19.8, dir: 1, x: 18, speed: 5.9 },
    { type: 'bus', laneZ: -22.6, dir: 1, x: 38, speed: 5.5 },
    { type: 'moto_shopee', laneZ: -19.6, dir: 1, x: 56, speed: 6.6 },
    // Inland lanes (-27.8 fast, -30.5 slow -> -X)
    { type: 'moto_be', laneZ: -30.5, dir: -1, x: 74, speed: 6.4 },
    { type: 'suv', laneZ: -27.8, dir: -1, x: 46, speed: 8.1 },
    { type: 'moto_solo', laneZ: -30.6, dir: -1, x: 14, speed: 6.5 },
    { type: 'taxi_vinasun', laneZ: -27.9, dir: -1, x: -8, speed: 7.9 },
    { type: 'bicycle', laneZ: -31.1, dir: -1, x: -34, speed: 3.4 },
    // Medium/High extra vehicles
    { type: 'moto_two', laneZ: -19.8, dir: 1, x: 78, speed: 6.4 },
    { type: 'pickup', laneZ: -22.5, dir: 1, x: 64, speed: 8.0 },
    { type: 'xeloi', laneZ: -30.4, dir: -1, x: 58, speed: 5.2 },
    { type: 'minibus', laneZ: -27.8, dir: -1, x: 26, speed: 6.9 },
    { type: 'moto_cargo', laneZ: -30.4, dir: -1, x: -56, speed: 6.1 },
    { type: 'cyclo', laneZ: -31.0, dir: -1, x: 32, speed: 2.4 },
    { type: 'mpv', laneZ: -22.5, dir: 1, x: -30, speed: 7.9 },
    { type: 'truck', laneZ: -27.8, dir: -1, x: -42, speed: 6.0 },
  ];

  vehicleSpecs.forEach((vs, idx) => {
    const inst = vehicleLib.create(vs.type, 5100 + idx * 41);
    vehicleGroup.add(inst.group);
    vehicles.push({
      instance: inst,
      type: vs.type,
      laneZ: vs.laneZ,
      dir: vs.dir,
      x: vs.x,
      baseSpeed: vs.speed,
      curSpeed: vs.speed,
      phase: idx * 1.19,
    });
  });

  // Layered 32x48 pixel-art ambient pedestrians (promenade, crosswalks, boulevard sidewalks & benches)
  const ambientPeople = buildAmbientPeopleRig(
    EAST_SEA_PARK.avenueHalfWidth,
    getBayCurveOffsetZ,
  );
  group.add(ambientPeople.group);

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
    textures,
    getBayCurveOffsetZ,
    layout,
  );
  group.add(coastalTown.group);

  // ==========================================================================
  // Frame Update Loop
  // ==========================================================================
  return {
    group,
    colliders: boulevard.colliders,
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

      medianGrassMat.color.lerpColors(vergeDay, vergeNight, nightFactor);
      curbMat.emissiveIntensity = 0.04 + nightFactor * 0.24;

      // Road lamps & asphalt light pools at dusk/night
      const lampGlow = Math.max(0, (nightFactor - 0.1) / 0.9 + goldenFactor * 0.35 + duskFactor * 0.35);
      rLampBulbMat.emissiveIntensity = 0.5 + lampGlow * 2.8;
      for (const m of shelterKit.litMats) m.emissiveIntensity = 0.06 + lampGlow * 0.58;
      lightPoolMat.opacity = Math.min(0.31, lampGlow * 0.30);

      // Update grand inland boulevard traffic signals, pooled vehicles, pedestrians & night lighting
      const signalState = boulevard.update(dt, elapsed, quality, sample, horizonColor);

      // Ambient coastal road traffic synchronized with the T-junction signal phase
      const activeTrafficLimit = isLow ? 14 : vehicles.length;
      const stopActive = signalState.coastal !== 'green';
      const junctionStopX = 24.8;

      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const active = i < activeTrafficLimit;
        v.instance.group.visible = active;
        if (!active) continue;

        let targetSpeed = v.baseSpeed;
        if (stopActive) {
          const ahead = -junctionStopX - v.x * v.dir - v.instance.length * 0.5;
          if (ahead > -0.3 && ahead < 7) {
            targetSpeed = Math.min(targetSpeed, Math.max(0, ahead - 0.15) * 1.6);
          }
        }

        // Smooth same-lane spacing so coastal vehicles never overlap
        for (let j = 0; j < activeTrafficLimit; j++) {
          if (i === j) continue;
          const other = vehicles[j];
          if (other.dir !== v.dir) continue;
          if (Math.abs(other.laneZ - v.laneZ) > 1.35) continue;
          const gap = (other.x - v.x) * v.dir - (other.instance.length + v.instance.length) * 0.5;
          if (gap > -0.5 && gap < 4.2) {
            if (gap < 1.4) {
              targetSpeed = 0;
              break;
            }
            targetSpeed = Math.min(targetSpeed, other.curSpeed + ((gap - 1.4) / 2.8) * 2.0);
          }
        }

        const braking = targetSpeed < v.curSpeed - 0.8 || (targetSpeed === 0 && v.curSpeed < 1.8);
        const accel = targetSpeed < v.curSpeed ? 6.8 : 3.4;
        v.curSpeed += (targetSpeed - v.curSpeed) * Math.min(1, dt * accel);
        v.x += v.dir * v.curSpeed * dt;
        if (v.x > roadXMax - 2) v.x = roadXMin + 2;
        if (v.x < roadXMin + 2) v.x = roadXMax - 2;

        const wz = getBayCurveOffsetZ(v.x) + v.laneZ;
        const slope = getBayCurveSlope(v.x);
        const yaw = Math.atan2(v.dir, v.dir * slope);

        const speedNorm = Math.min(1, v.curSpeed / 6.0);
        const bobAmp = v.instance.isTwoWheeler ? 0.015 : 0.008;
        const bobY = Math.sin(elapsed * 13.0 + v.phase) * bobAmp * speedNorm;
        const curveLean = v.instance.isTwoWheeler ? slope * v.dir * 0.08 * speedNorm : 0;

        v.instance.group.position.set(v.x, 0.29, wz);
        v.instance.group.rotation.set(0, yaw, 0);
        v.instance.setMotion(curveLean, bobY);
        v.instance.setNightLights(nightFactor, braking, 0, elapsed);
      }

      // Layered 32x48 pixel-art background pedestrians
      ambientPeople.update(
        dt,
        elapsed,
        cameraYaw,
        quality,
        nightFactor,
        signalState,
        duskFactor,
      );
    },
    dispose: () => {
      group.remove(farHorizon.group, distantSkyline.group, coastalTown.group, ambientPeople.group, vehicleGroup);
      boulevard.dispose();
      farHorizon.dispose();
      distantSkyline.dispose();
      coastalTown.dispose();
      ambientPeople.dispose();
      vehicleLib.dispose();
      disposeOwnedMeshes(group, geos, mats);
    },
  };
}
