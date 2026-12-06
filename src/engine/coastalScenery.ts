import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel, RegionBounds } from '../types/game';
import type { DayCycleSample } from './math';
import type { ProceduralTextureSet } from './textures';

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

function createCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function toNearestTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function hash2(x: number, y: number, seed = 42): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function getMountainLayerTexture(layer: 0 | 1 | 2 | 3): THREE.CanvasTexture {
  const key = `mtn-layer-${layer}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const w = 320;
  const h = 96;
  const { canvas, ctx } = createCanvas(w, h);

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

  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getMountainMistTexture(): THREE.CanvasTexture {
  const key = 'mtn-mist';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(64, 16);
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
  const tex = toNearestTex(canvas, 2, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getSummitWispTexture(): THREE.CanvasTexture {
  const key = 'mtn-wisp';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(48, 12);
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
  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getLadyBuddhaTexture(): THREE.CanvasTexture {
  const key = 'lady-buddha';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(20, 44);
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

  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getAsphaltRoadTexture(): THREE.CanvasTexture {
  const key = 'coastal-road-asphalt';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  // One 2-lane carriageway tile (width X = 32 repeated along road, depth V = 32 across road)
  const { canvas, ctx } = createCanvas(32, 32);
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

  const tex = toNearestTex(canvas, 28, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getCrosswalkTexture(): THREE.CanvasTexture {
  const key = 'coastal-crosswalk';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(16, 32);
  ctx.clearRect(0, 0, 16, 32);
  ctx.fillStyle = '#eef2f7';
  for (let y = 2; y < 30; y += 5) {
    ctx.fillRect(2, y, 12, 3);
  }
  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getSidewalkTexture(): THREE.CanvasTexture {
  const key = 'coastal-sidewalk';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(16, 16);
  ctx.fillStyle = '#999286';
  ctx.fillRect(0, 0, 16, 16);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#c4baa8' : '#b8ae9c';
      ctx.fillRect(c * 8 + 1, r * 8 + 1, 6, 6);
    }
  }
  const tex = toNearestTex(canvas, 44, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getBeachTentTexture(variant: 'blue' | 'green'): THREE.CanvasTexture {
  const key = `beach-tent-${variant}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(16, 16);
  const c1 = variant === 'blue' ? '#2c7eb5' : '#2f8a68';
  const c2 = '#f2ece1';
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = Math.floor(x / 4) % 2 === 0 ? c1 : c2;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getStrawUmbrellaTexture(): THREE.CanvasTexture {
  const key = 'straw-umbrella';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = hash2(x, y, 505);
      ctx.fillStyle = y > 13 ? '#7a592b' : n > 0.6 ? '#d4ab68' : n > 0.25 ? '#ba8f4d' : '#9c7538';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = toNearestTex(canvas, 2, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getLightPoolTexture(): THREE.CanvasTexture {
  const key = 'road-light-pool';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(32, 32);
  const g = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
  g.addColorStop(0, 'rgba(255, 205, 112, 0.72)');
  g.addColorStop(0.5, 'rgba(255, 178, 74, 0.30)');
  g.addColorStop(1, 'rgba(255, 165, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getMotoSpriteTexture(variant: 0 | 1 | 2): THREE.CanvasTexture {
  const key = `traffic-moto-${variant}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(24, 20);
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

  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getCycloSpriteTexture(): THREE.CanvasTexture {
  const key = 'traffic-cyclo';
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(28, 22);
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

  const tex = toNearestTex(canvas, 1, 1);
  sceneryTexCache.set(key, tex);
  return tex;
}

function getBeachgoerTexture(variant: 0 | 1 | 2): THREE.CanvasTexture {
  const key = `beachgoer-${variant}`;
  const existing = sceneryTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createCanvas(16, 24);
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

  const tex = toNearestTex(canvas, 1, 1);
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
// City Skyline Shader Injection (Varied Pixel Facades + Night Lit Windows)
// ============================================================================

function applySkylineFacadeShader(
  material: THREE.MeshStandardMaterial,
  nightUniform: { value: number },
  fogColorUniform: { value: THREE.Color },
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyNight = nightUniform;
    shader.uniforms.uSkyHaze = fogColorUniform;

    shader.vertexShader =
      `attribute vec4 aTowerStyle;\nvarying vec4 vTowerStyle;\nvarying vec3 vLocalBoxPos;\nvarying vec3 vSkyWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vTowerStyle = aTowerStyle;
        vLocalBoxPos = position + 0.5;
        vec4 twp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          twp = instanceMatrix * twp;
        #endif
        twp = modelMatrix * twp;
        vSkyWorldPos = twp.xyz;
        `,
      );

    shader.fragmentShader =
      `uniform float uSkyNight;\nuniform vec3 uSkyHaze;\nvarying vec4 vTowerStyle;\nvarying vec3 vLocalBoxPos;\nvarying vec3 vSkyWorldPos;\n` +
      `float skyHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // vTowerStyle: x=palette (0=slate blue glass, 1=crisp white, 2=warm beige), y=seed, z=floors, w=cols
        vec3 facadeDay = vTowerStyle.x < 0.5
          ? vec3(0.34, 0.46, 0.58)
          : (vTowerStyle.x < 1.5 ? vec3(0.92, 0.93, 0.95) : vec3(0.88, 0.82, 0.72));
        vec3 facadeNight = facadeDay * vec3(0.24, 0.28, 0.42);
        diffuseColor.rgb = mix(facadeDay, facadeNight, uSkyNight);

        // Pixel window grid on side walls (avoid roof top where vLocalBoxPos.y > 0.985)
        float isRoof = step(0.985, vLocalBoxPos.y);
        float wallU = abs(vLocalBoxPos.x - 0.5) > abs(vLocalBoxPos.z - 0.5) ? vLocalBoxPos.z : vLocalBoxPos.x;
        vec2 winGrid = vec2(wallU * vTowerStyle.w, vLocalBoxPos.y * vTowerStyle.z);
        vec2 winCell = floor(winGrid);
        vec2 winF = fract(winGrid);
        float inPane = step(0.22, winF.x) * step(winF.x, 0.78) * step(0.26, winF.y) * step(winF.y, 0.78) * (1.0 - isRoof);
        vec3 dayGlass = vec3(0.20, 0.31, 0.44);
        diffuseColor.rgb = mix(diffuseColor.rgb, dayGlass, inPane * (1.0 - uSkyNight) * 0.78);
        float distHaze = clamp((length(cameraPosition - vSkyWorldPos) - 58.0) / 85.0, 0.0, 0.34);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSkyHaze, distHaze);
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        float isRoofE = step(0.985, vLocalBoxPos.y);
        float wallUE = abs(vLocalBoxPos.x - 0.5) > abs(vLocalBoxPos.z - 0.5) ? vLocalBoxPos.z : vLocalBoxPos.x;
        vec2 winGridE = vec2(wallUE * vTowerStyle.w, vLocalBoxPos.y * vTowerStyle.z);
        vec2 winCellE = floor(winGridE);
        vec2 winFE = fract(winGridE);
        float inPaneE = step(0.22, winFE.x) * step(winFE.x, 0.78) * step(0.26, winFE.y) * step(winFE.y, 0.78) * (1.0 - isRoofE);
        float paneSeedE = skyHash(winCellE + vec2(vTowerStyle.y * 13.7, vTowerStyle.y * 5.3));
        float litMask = step(0.38, paneSeedE) * inPaneE * uSkyNight;
        vec3 winLightCol = paneSeedE > 0.72 ? vec3(0.75, 0.92, 1.35) : vec3(1.45, 1.12, 0.62);
        totalEmissiveRadiance += winLightCol * litMask * 1.15;
        `,
      );
  };
  material.customProgramCacheKey = () => 'danang-skyline-facade-v1';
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

  const skyNightUniform = { value: 0.1 };
  const skyHazeUniform = { value: new THREE.Color('#eb9e65') };

  // ==========================================================================
  // 1. SƠN TRÀ MOUNTAIN RANGE (4 layered pixel-art ridge strips, mist & Lady Buddha)
  // ==========================================================================
  const mountainGroup = new THREE.Group();
  group.add(mountainGroup);

  const mtnLayers: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseColor: THREE.Color;
    nightColor: THREE.Color;
    baseX: number;
    parallax: number;
    layer: 0 | 1 | 2 | 3;
  }> = [];

  const layerConfigs: Array<{
    layer: 0 | 1 | 2 | 3;
    x: number;
    z: number;
    width: number;
    height: number;
    rotY: number;
    dayHex: string;
    nightHex: string;
    parallax: number;
  }> = [
    {
      layer: 0,
      x: 102,
      z: 26,
      width: 118,
      height: 5.6,
      rotY: -1.16,
      dayHex: '#ffffff',
      nightHex: '#1b2b47',
      parallax: 0.04,
    },
    {
      layer: 1,
      x: 115,
      z: 28,
      width: 132,
      height: 7.2,
      rotY: -1.18,
      dayHex: '#f0f6fa',
      nightHex: '#192a4a',
      parallax: 0.06,
    },
    {
      layer: 2,
      x: 130,
      z: 30,
      width: 146,
      height: 9.0,
      rotY: -1.2,
      dayHex: '#e6f0f7',
      nightHex: '#1b2f54',
      parallax: 0.09,
    },
    {
      layer: 3,
      x: 146,
      z: 32,
      width: 162,
      height: 11.0,
      rotY: -1.22,
      dayHex: '#dce9f2',
      nightHex: '#213660',
      parallax: 0.12,
    },
  ];

  for (const cfg of layerConfigs) {
    const tex = getMountainLayerTexture(cfg.layer);
    const geo = trackGeo(new THREE.PlaneGeometry(cfg.width, cfg.height, 8, 1));
    geo.translate(0, cfg.height * 0.48, 0);
    // Curve the ridge slightly so the peninsula wraps naturally into the bay
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const norm = lx / (cfg.width * 0.5);
      pos.setZ(i, -norm * norm * 10);
    }
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        color: cfg.dayHex,
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cfg.x, -0.4, cfg.z);
    mesh.rotation.y = cfg.rotY;
    mountainGroup.add(mesh);
    mtnLayers.push({
      mesh,
      mat,
      baseColor: new THREE.Color(cfg.dayHex),
      nightColor: new THREE.Color(cfg.nightHex),
      baseX: cfg.x,
      parallax: cfg.parallax,
      layer: cfg.layer,
    });
  }

  // Soft mist band where Sơn Trà meets the sea
  const mistMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getMountainMistTexture(),
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  const mistMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(126, 3.2)), mistMat);
  mistMesh.position.set(99, 0.9, 25);
  mistMesh.rotation.y = -1.16;
  mountainGroup.add(mistMesh);

  // Thin white cloud wisps hugging the Sơn Trà summits
  const wispMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getSummitWispTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  const summitWisps: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }> = [];
  for (const [wx, wy, wz, ph] of [
    [100, 4.6, 10, 0.2],
    [114, 5.8, 26, 2.1],
    [122, 4.9, 46, 4.3],
  ]) {
    const w = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(24, 3.4)), wispMat);
    w.position.set(wx, wy, wz);
    mountainGroup.add(w);
    summitWisps.push({ mesh: w, baseX: wx, baseZ: wz, phase: ph });
  }

  // Lady Buddha statue (Chùa Linh Ứng) glowing softly on the mid-lower slope facing the bay
  const buddhaMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getLadyBuddhaTexture(),
      color: '#ffffff',
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  const buddhaMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.7, 3.4)), buddhaMat);
  buddhaMesh.position.set(99, 2.0, 27);
  mountainGroup.add(buddhaMesh);

  // Tiny village lights at the base of Sơn Trà at night
  const baseLightsMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffda88', fog: false }));
  const baseLightGeo = trackGeo(new THREE.BoxGeometry(0.45, 0.45, 0.45));
  const baseLightCoords: Array<[number, number, number]> = [
    [88, 1.0, 10],
    [90, 1.3, 15],
    [93, 1.0, 21],
    [95, 1.3, 27],
    [98, 1.1, 34],
    [101, 1.3, 41],
    [104, 1.0, 49],
  ];
  const baseLights = new THREE.InstancedMesh(baseLightGeo, baseLightsMat, baseLightCoords.length);
  const dummy = new THREE.Object3D();
  baseLightCoords.forEach(([lx, ly, lz], idx) => {
    dummy.position.set(lx, ly, lz);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    baseLights.setMatrixAt(idx, dummy.matrix);
  });
  baseLights.instanceMatrix.needsUpdate = true;
  mountainGroup.add(baseLights);

  // ==========================================================================
  // 2. ĐÀ NẴNG BAYFRONT CITY SKYLINE (High-rises, Rooftops, Cranes & Aviation Lights)
  // ==========================================================================
  interface TowerSpec {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    palette: 0 | 1 | 2;
    seed: number;
    isFar: boolean;
    hasBeacon: boolean;
  }

  // Sparse, airy high-rise clusters separated by wide low-rise neighborhood gaps.
  // Keep center towers (|x| < 26) at z <= -52 so yaw=180 camera never clips.
  const towers: TowerSpec[] = [
    // Cluster A (West bay, x = -58..-44)
    { x: -56.5, z: -53.0, w: 3.8, h: 19.0, d: 3.8, palette: 0, seed: 1, isFar: true, hasBeacon: false },
    { x: -50.2, z: -57.0, w: 3.0, h: 13.5, d: 3.2, palette: 1, seed: 2, isFar: true, hasBeacon: false },
    { x: -44.5, z: -54.0, w: 3.2, h: 10.5, d: 3.2, palette: 2, seed: 3, isFar: true, hasBeacon: false },

    // Cluster B (Mid-west behind coastal road, x = -14..+4, z <= -52)
    { x: -12.0, z: -55.0, w: 4.0, h: 24.5, d: 4.0, palette: 0, seed: 11, isFar: false, hasBeacon: true },
    { x: -5.5, z: -54.0, w: 2.8, h: 15.0, d: 2.8, palette: 1, seed: 12, isFar: false, hasBeacon: false },
    { x: 2.0, z: -58.0, w: 3.6, h: 12.5, d: 3.4, palette: 2, seed: 13, isFar: true, hasBeacon: false },

    // Cluster C (Mid-bay curve landmark cluster, x = 32..46)
    { x: 33.5, z: getBayCurveOffsetZ(33.5) - 42.0, w: 4.1, h: 26.5, d: 4.0, palette: 0, seed: 21, isFar: false, hasBeacon: true },
    { x: 38.6, z: getBayCurveOffsetZ(38.6) - 41.0, w: 2.7, h: 14.5, d: 2.8, palette: 1, seed: 22, isFar: false, hasBeacon: false },
    { x: 43.2, z: getBayCurveOffsetZ(43.2) - 44.0, w: 3.8, h: 16.0, d: 3.6, palette: 0, seed: 23, isFar: false, hasBeacon: false },
    { x: 35.8, z: getBayCurveOffsetZ(35.8) - 53.0, w: 3.2, h: 18.5, d: 3.2, palette: 2, seed: 24, isFar: true, hasBeacon: false },

    // Cluster D (Far bay curve approaching Sơn Trà, x = 68..78)
    { x: 69.0, z: getBayCurveOffsetZ(69.0) - 40.5, w: 3.2, h: 17.5, d: 3.2, palette: 0, seed: 31, isFar: true, hasBeacon: false },
    { x: 73.0, z: getBayCurveOffsetZ(73.0) - 43.5, w: 2.6, h: 13.5, d: 2.8, palette: 1, seed: 32, isFar: true, hasBeacon: false },
    { x: 76.8, z: getBayCurveOffsetZ(76.8) - 41.0, w: 3.0, h: 15.0, d: 3.0, palette: 0, seed: 33, isFar: true, hasBeacon: false },
    { x: 71.5, z: getBayCurveOffsetZ(71.5) - 50.5, w: 2.8, h: 11.5, d: 2.8, palette: 2, seed: 34, isFar: true, hasBeacon: false },
  ];

  const towerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const styleArr = new Float32Array(towers.length * 4);
  const towerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.78,
      metalness: 0.08,
    }),
  );
  applySkylineFacadeShader(towerMat, skyNightUniform, skyHazeUniform);

  const towerInst = new THREE.InstancedMesh(towerGeo, towerMat, towers.length);
  const roofBoxGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.14, 0.42));
  const roofBoxMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#7b8794', roughness: 0.75 }),
  );
  const roofInst = new THREE.InstancedMesh(roofBoxGeo, roofBoxMat, towers.length);

  const beaconCoords: Array<{ x: number; y: number; z: number; phase: number }> = [];

  towers.forEach((t, idx) => {
    dummy.position.set(t.x, 0.25 + t.h / 2, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(t.w, t.h, t.d);
    dummy.updateMatrix();
    towerInst.setMatrixAt(idx, dummy.matrix);

    styleArr[idx * 4] = t.palette;
    styleArr[idx * 4 + 1] = t.seed;
    styleArr[idx * 4 + 2] = Math.max(6, Math.round(t.h * 1.15));
    styleArr[idx * 4 + 3] = Math.max(3, Math.round(t.w * 1.4));

    dummy.position.set(t.x, 0.25 + t.h + 0.35, t.z);
    dummy.scale.set(t.w, 4.5, t.d);
    dummy.updateMatrix();
    roofInst.setMatrixAt(idx, dummy.matrix);

    if (t.hasBeacon) {
      beaconCoords.push({ x: t.x, y: 0.25 + t.h + 1.0, z: t.z, phase: idx * 0.9 });
    }
  });
  towerGeo.setAttribute('aTowerStyle', new THREE.InstancedBufferAttribute(styleArr, 4));
  towerInst.instanceMatrix.needsUpdate = true;
  roofInst.instanceMatrix.needsUpdate = true;
  group.add(towerInst, roofInst);

  // Blinking red aviation warning lights on the tallest towers
  const beaconMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#ff3838', fog: false }),
  );
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.24, 5, 4));
  const beaconMeshes: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  for (const b of beaconCoords) {
    const m = new THREE.Mesh(beaconGeo, beaconMat.clone());
    trackMat(m.material);
    m.position.set(b.x, b.y, b.z);
    group.add(m);
    beaconMeshes.push({ mesh: m, phase: b.phase });
  }

  // Construction cranes on top of 2 mid-height towers
  const craneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e09a28', roughness: 0.6 }),
  );
  const cranePost = new THREE.BoxGeometry(0.32, 7.5, 0.32);
  cranePost.translate(0, 3.75, 0);
  const craneJib = new THREE.BoxGeometry(8.2, 0.35, 0.35);
  craneJib.translate(1.8, 7.2, 0);
  const craneCounter = new THREE.BoxGeometry(1.1, 0.7, 0.7);
  craneCounter.translate(-2.0, 6.9, 0);
  const craneGeo = trackGeo(mergeGeometries([cranePost, craneJib, craneCounter]));
  cranePost.dispose();
  craneJib.dispose();
  craneCounter.dispose();
  for (const [cx, cy, cz, rot] of [
    [2.0, 12.75, -58.0, 0.45],
    [43.2, 16.25, getBayCurveOffsetZ(43.2) - 44.0, -0.7],
  ]) {
    const crane = new THREE.Mesh(craneGeo, craneMat);
    crane.position.set(cx, cy, cz);
    crane.rotation.y = rot;
    group.add(crane);
  }

  // Low-rise coastal neighborhood houses & green tree clusters across the wide gaps
  const lowHouses: Array<{ x: number; z: number; w: number; h: number; d: number; roofHex: string; wallHex: string }> = [];
  const roofPalette = ['#c95d44', '#3e7b8a', '#b86c4d', '#5c6b78', '#d48256'];
  const wallPalette = ['#f2eadc', '#e8dfd0', '#eef0f2'];
  for (let i = 0; i < 42; i++) {
    const hx = -64 + ((i * 17.3) % 146) + Math.sin(i * 2.7) * 2.2;
    const rowDepth = 40.5 + ((i * 11) % 28);
    const hz = getBayCurveOffsetZ(hx) - rowDepth;
    // Skip coordinates overlapping any tall tower footprint
    const hitsTower = towers.some((t) => Math.abs(hx - t.x) < t.w * 0.75 + 2.4 && Math.abs(hz - t.z) < t.d * 0.75 + 2.4);
    if (hitsTower) continue;
    lowHouses.push({
      x: hx,
      z: hz,
      w: 2.4 + (i % 3) * 0.75,
      h: 1.5 + (i % 3) * 0.7,
      d: 2.2 + ((i + 1) % 3) * 0.65,
      roofHex: roofPalette[i % roofPalette.length],
      wallHex: wallPalette[i % wallPalette.length],
    });
  }

  const lowBodyGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const lowRoofGeo = trackGeo(new THREE.ConeGeometry(0.76, 0.65, 4));
  lowRoofGeo.rotateY(Math.PI / 4);
  const lowBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }));
  const lowRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }));
  const lowBodyInst = new THREE.InstancedMesh(lowBodyGeo, lowBodyMat, lowHouses.length);
  const lowRoofInst = new THREE.InstancedMesh(lowRoofGeo, lowRoofMat, lowHouses.length);
  const cTmp = new THREE.Color();
  lowHouses.forEach((lh, idx) => {
    const slopeRot = -Math.atan(getBayCurveSlope(lh.x));
    dummy.position.set(lh.x, 0.22 + lh.h * 0.5, lh.z);
    dummy.rotation.set(0, slopeRot, 0);
    dummy.scale.set(lh.w, lh.h, lh.d);
    dummy.updateMatrix();
    lowBodyInst.setMatrixAt(idx, dummy.matrix);
    lowBodyInst.setColorAt(idx, cTmp.set(lh.wallHex));

    dummy.position.set(lh.x, 0.22 + lh.h + 0.34, lh.z);
    dummy.rotation.set(0, slopeRot, 0);
    dummy.scale.set(lh.w * 1.12, 1.05, lh.d * 1.12);
    dummy.updateMatrix();
    lowRoofInst.setMatrixAt(idx, dummy.matrix);
    lowRoofInst.setColorAt(idx, cTmp.set(lh.roofHex));
  });
  lowBodyInst.instanceMatrix.needsUpdate = true;
  lowRoofInst.instanceMatrix.needsUpdate = true;
  if (lowBodyInst.instanceColor) lowBodyInst.instanceColor.needsUpdate = true;
  if (lowRoofInst.instanceColor) lowRoofInst.instanceColor.needsUpdate = true;
  group.add(lowBodyInst, lowRoofInst);

  // Leafy neighborhood tree clumps tucked between the low-rise houses
  const townTreeGeo = trackGeo(new THREE.DodecahedronGeometry(0.95, 0));
  const townTreeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }));
  const townTreeCoords: Array<[number, number, number]> = [];
  for (let i = 0; i < 24; i++) {
    const tx = -60 + i * 6.0 + Math.cos(i * 1.9) * 1.8;
    const tz = getBayCurveOffsetZ(tx) - (38.5 + ((i * 7) % 24));
    const hitsTower = towers.some((t) => Math.abs(tx - t.x) < t.w * 0.7 + 1.8 && Math.abs(tz - t.z) < t.d * 0.7 + 1.8);
    if (!hitsTower) {
      townTreeCoords.push([tx, tz, 0.85 + (i % 3) * 0.28]);
    }
  }
  const townTreeInst = new THREE.InstancedMesh(townTreeGeo, townTreeMat, townTreeCoords.length);
  townTreeCoords.forEach(([tx, tz, sc], idx) => {
    dummy.position.set(tx, 0.22 + sc * 0.72, tz);
    dummy.rotation.set(0, idx * 0.8, 0);
    dummy.scale.set(sc * 1.2, sc * 0.85, sc * 1.1);
    dummy.updateMatrix();
    townTreeInst.setMatrixAt(idx, dummy.matrix);
    townTreeInst.setColorAt(idx, cTmp.set(idx % 2 === 0 ? '#57874e' : '#436e3d'));
  });
  townTreeInst.instanceMatrix.needsUpdate = true;
  if (townTreeInst.instanceColor) townTreeInst.instanceColor.needsUpdate = true;
  group.add(townTreeInst);

  // Trim coastal shopfronts / cafés along the far sidewalk edge (z ~ -36)
  const shopMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f0e7d6', roughness: 0.85 }),
  );
  const shopWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffe8b2',
      emissive: new THREE.Color('#ffaa40'),
      emissiveIntensity: 0.5,
      roughness: 0.25,
    }),
  );
  const shopGeo = trackGeo(new THREE.BoxGeometry(4.0, 2.2, 2.0));
  const shopWinGeo = trackGeo(new THREE.BoxGeometry(3.0, 0.9, 2.06));
  const shopCount = 12;
  const shopInst = new THREE.InstancedMesh(shopGeo, shopMat, shopCount);
  const shopWinInst = new THREE.InstancedMesh(shopWinGeo, shopWindowMat, shopCount);
  const shopRoofInst = new THREE.InstancedMesh(lowRoofGeo, lowRoofMat, shopCount);
  for (let i = 0; i < shopCount; i++) {
    const sx = -46 + i * 10.5;
    const sz = getBayCurveOffsetZ(sx) - 36.2;
    const rot = -Math.atan(getBayCurveSlope(sx));
    const scaleW = 0.88 + (i % 3) * 0.14;
    const scaleH = 0.9 + (i % 2) * 0.16;
    dummy.position.set(sx, 0.31 + 1.1 * scaleH, sz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(scaleW, scaleH, 1);
    dummy.updateMatrix();
    shopInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(sx, 0.31 + 0.82 * scaleH, sz);
    dummy.updateMatrix();
    shopWinInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sx, 0.31 + 2.2 * scaleH + 0.34, sz);
    dummy.scale.set(4.35 * scaleW, 1.05, 2.3);
    dummy.updateMatrix();
    shopRoofInst.setMatrixAt(i, dummy.matrix);
    shopRoofInst.setColorAt(i, cTmp.set(roofPalette[(i + 1) % roofPalette.length]));
  }
  shopInst.instanceMatrix.needsUpdate = true;
  shopWinInst.instanceMatrix.needsUpdate = true;
  shopRoofInst.instanceMatrix.needsUpdate = true;
  if (shopRoofInst.instanceColor) shopRoofInst.instanceColor.needsUpdate = true;
  group.add(shopInst, shopWinInst, shopRoofInst);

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

  // Near sidewalk, seaward 2-lane carriageway, green median, inland 2-lane carriageway, far sidewalk
  const nearWalkGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -16.2, -18.4, 0.31, 44));
  const roadSeaGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -18.4, -24.4, 0.28, 28));
  const medianGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -24.4, -26.4, 0.33, 24));
  const roadLandGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -32.4, -26.4, 0.28, 28));
  const farWalkGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, -32.4, -34.4, 0.31, 44));
  // Inland lawn ground under the city skyline towers along the curved boulevard
  const farLandGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax + 14, roadSegs, -34.0, -96.0, 0.22, 16));
  // Curved eastern continuation of promenade walkway & curb (x = 22..98)
  const farPromMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.promenadeTile,
      color: '#ffffff',
      roughness: 0.86,
      metalness: 0.03,
    }),
  );
  const farPromGeo = trackGeo(createCurvedStripGeometry(22, 98, 20, -16.2, bounds.promenadeZEnd, 0.24, 18));
  const farCurbGeo = trackGeo(createCurvedStripGeometry(22, 98, 20, bounds.promenadeZEnd - 0.11, bounds.promenadeZEnd + 0.23, 0.28, 1));

  group.add(
    new THREE.Mesh(nearWalkGeo, sidewalkMat),
    new THREE.Mesh(roadSeaGeo, asphaltMat),
    new THREE.Mesh(medianGeo, medianGrassMat),
    new THREE.Mesh(roadLandGeo, asphaltMat),
    new THREE.Mesh(farWalkGeo, sidewalkMat),
    new THREE.Mesh(farLandGeo, medianGrassMat),
    new THREE.Mesh(farPromGeo, farPromMat),
    new THREE.Mesh(farCurbGeo, curbMat),
  );

  // Median curb edges
  for (const cz of [-18.4, -24.4, -26.4, -32.4]) {
    const cGeo = trackGeo(createCurvedStripGeometry(roadXMin, roadXMax, roadSegs, cz - 0.14, cz + 0.14, 0.34, 1));
    group.add(new THREE.Mesh(cGeo, curbMat));
  }

  // Crosswalks at regular intervals
  const crosswalkXs = [-26, -2, 22, 48];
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
    medPalmCoords.push([px, cz - 24.85, 0.96]);
    medPalmCoords.push([px + 3.4, cz - 25.95, 1.04]);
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
    rLampCoords.push([lx + 5.5, cz - 32.9]);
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

    const poolZ = lz < -25 ? lz + 2.1 : lz - 2.1;
    dummy.position.set(lx, 0.305, poolZ);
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
  for (const bx of [-16, 15, 45]) {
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
  const farSandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sand,
      color: '#ffffff',
      roughness: 0.95,
    }),
  );
  group.add(new THREE.Mesh(farBeachGeo, farSandMat));

  // Neat rows of Blue & Green Beach Tents / Canopies (far/mid areas only, outside [-20..20])
  const tentTopGeo = trackGeo(new THREE.ConeGeometry(1.65, 0.95, 4));
  tentTopGeo.rotateY(Math.PI / 4);
  tentTopGeo.scale(1.2, 1.0, 1.0);
  tentTopGeo.translate(0, 1.95, 0);
  const tentPostGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.65, 5));
  tentPostGeo.translate(0, 0.82, 0);

  const blueTentMat = trackMat(
    new THREE.MeshStandardMaterial({ map: getBeachTentTexture('blue'), roughness: 0.72 }),
  );
  const greenTentMat = trackMat(
    new THREE.MeshStandardMaterial({ map: getBeachTentTexture('green'), roughness: 0.72 }),
  );
  const poleWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.8 }),
  );

  const blueTentCoords: Array<[number, number]> = [];
  const greenTentCoords: Array<[number, number]> = [];
  for (let i = 0; i < 9; i++) {
    const bx = 24 + i * 7.2;
    const bz = getBayCurveOffsetZ(bx) - 1.5;
    if (i % 2 === 0) blueTentCoords.push([bx, bz]);
    else greenTentCoords.push([bx, bz]);
  }
  for (const bx of [-25, -33, -41, -49]) {
    blueTentCoords.push([bx, -1.2]);
    greenTentCoords.push([bx - 3.6, 2.2]);
  }

  const blueTents = new THREE.InstancedMesh(tentTopGeo, blueTentMat, blueTentCoords.length);
  const greenTents = new THREE.InstancedMesh(tentTopGeo, greenTentMat, greenTentCoords.length);
  const allTentPosts = new THREE.InstancedMesh(
    tentPostGeo,
    poleWoodMat,
    blueTentCoords.length + greenTentCoords.length,
  );
  blueTentCoords.forEach(([tx, tz], idx) => {
    dummy.position.set(tx, 0.08, tz);
    dummy.rotation.set(0, -Math.atan(getBayCurveSlope(tx)), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    blueTents.setMatrixAt(idx, dummy.matrix);
    allTentPosts.setMatrixAt(idx, dummy.matrix);
  });
  greenTentCoords.forEach(([tx, tz], idx) => {
    dummy.position.set(tx, 0.08, tz);
    dummy.rotation.set(0, -Math.atan(getBayCurveSlope(tx)), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    greenTents.setMatrixAt(idx, dummy.matrix);
    allTentPosts.setMatrixAt(blueTentCoords.length + idx, dummy.matrix);
  });
  blueTents.instanceMatrix.needsUpdate = true;
  greenTents.instanceMatrix.needsUpdate = true;
  allTentPosts.instanceMatrix.needsUpdate = true;
  group.add(blueTents, greenTents, allTentPosts);

  // Round thatched straw umbrellas arranged in neat lines along mid/far sand
  const strawTopGeo = trackGeo(new THREE.ConeGeometry(1.38, 0.55, 8));
  strawTopGeo.translate(0, 2.05, 0);
  const strawMat = trackMat(
    new THREE.MeshStandardMaterial({ map: getStrawUmbrellaTexture(), roughness: 0.86 }),
  );
  const strawCoords: Array<[number, number]> = [];
  for (let i = 0; i < 12; i++) {
    const ux = 23 + i * 5.6;
    const uz = getBayCurveOffsetZ(ux) + (i % 2 === 0 ? 2.4 : 4.2);
    strawCoords.push([ux, uz]);
  }
  for (let i = 0; i < 6; i++) {
    strawCoords.push([-23 - i * 6.2, i % 2 === 0 ? 2.6 : 0.4]);
  }
  const strawTops = new THREE.InstancedMesh(strawTopGeo, strawMat, strawCoords.length);
  const strawPoles = new THREE.InstancedMesh(tentPostGeo, poleWoodMat, strawCoords.length);
  strawCoords.forEach(([ux, uz], idx) => {
    dummy.position.set(ux, 0.06, uz);
    dummy.rotation.set(0, idx * 0.6, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    strawTops.setMatrixAt(idx, dummy.matrix);
    strawPoles.setMatrixAt(idx, dummy.matrix);
  });
  strawTops.instanceMatrix.needsUpdate = true;
  strawPoles.instanceMatrix.needsUpdate = true;
  group.add(strawTops, strawPoles);

  // Lifeguard towers with small red/yellow coastal flags
  const towerWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.72 }),
  );
  const towerRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c93e36', roughness: 0.68 }),
  );
  const flagMeshes: THREE.Mesh[] = [];
  const flagGeo = trackGeo(new THREE.PlaneGeometry(0.75, 0.42));
  flagGeo.translate(0.37, 0, 0);
  const flagMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#e63e35', side: THREE.DoubleSide }),
  );

  for (const lx of [-24, 28, 64]) {
    const lz = getBayCurveOffsetZ(lx) + 3.2;
    const lg = new THREE.Group();
    const legGeo = trackGeo(new THREE.BoxGeometry(0.14, 2.2, 0.14));
    for (const [ox, oz] of [
      [-0.65, -0.65],
      [0.65, -0.65],
      [-0.65, 0.65],
      [0.65, 0.65],
    ]) {
      const leg = new THREE.Mesh(legGeo, poleWoodMat);
      leg.position.set(ox, 1.1, oz);
      lg.add(leg);
    }
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.14, 1.75)), poleWoodMat);
    deck.position.y = 2.15;
    const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 1.15, 1.3)), towerWhiteMat);
    cab.position.y = 2.8;
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.15, 0.55, 4)), towerRedMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 3.65;
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 5)), poleWoodMat);
    pole.position.set(0.5, 4.1, 0);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(0.5, 4.55, 0);
    lg.add(deck, cab, roof, pole, flag);
    lg.position.set(lx, 0.05, lz);
    group.add(lg);
    flagMeshes.push(flag);
  }

  // Distant beachgoers (tiny sprites) along mid/far sand
  const beachgoers: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number; stroll: boolean }> = [];
  const bgGeo = trackGeo(new THREE.PlaneGeometry(0.85, 1.28));
  bgGeo.translate(0, 0.64, 0);
  const bgPlacements: Array<[number, number, 0 | 1 | 2, boolean]> = [
    [25, 5.2, 0, true],
    [32, 6.2, 1, false],
    [40, 8.8, 2, true],
    [48, 10.6, 0, false],
    [57, 13.8, 1, true],
    [68, 18.2, 2, false],
    [-26, 4.8, 1, true],
    [-34, 5.4, 2, false],
    [-44, 4.2, 0, true],
    [76, 22.5, 0, false],
  ];
  bgPlacements.forEach(([bx, dz, v, stroll], idx) => {
    const bz = getBayCurveOffsetZ(bx) + dz;
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: getBeachgoerTexture(v),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.85,
      }),
    );
    const m = new THREE.Mesh(bgGeo, mat);
    m.position.set(bx, 0.02, bz);
    group.add(m);
    beachgoers.push({ mesh: m, baseX: bx, baseZ: bz, phase: idx * 1.4, stroll });
  });

  // ==========================================================================
  // Frame Update Loop
  // ==========================================================================
  const tmpColor = new THREE.Color();

  return {
    group,
    update: (dt, elapsed, cameraYaw, quality, sample, horizonColor) => {
      const { nightFactor, goldenFactor } = sample;
      const isLow = quality === 'low';

      skyNightUniform.value = nightFactor;
      skyHazeUniform.value.copy(horizonColor);

      // Sơn Trà day/night tinting, atmospheric haze matching horizon, & parallax wisps
      const layerHazeWeights = [0.14, 0.28, 0.46, 0.64];
      for (const l of mtnLayers) {
        l.mat.color.copy(l.baseColor).lerp(l.nightColor, nightFactor * 0.88);
        if (goldenFactor > 0.05 && nightFactor < 0.7) {
          tmpColor.set('#f2b88a');
          l.mat.color.lerp(tmpColor, goldenFactor * 0.16 * (l.layer / 3));
        }
        l.mat.color.lerp(horizonColor, layerHazeWeights[l.layer]);
        l.mesh.position.x = l.baseX + Math.sin(cameraYaw) * l.parallax * 14;
      }

      mistMat.color.copy(horizonColor).lerp(tmpColor.set('#ffffff'), 0.25 * (1 - nightFactor));
      mistMat.opacity = (0.52 - nightFactor * 0.28) * (isLow ? 0.75 : 1.0);
      wispMat.opacity = (0.72 - nightFactor * 0.55) * (isLow ? 0.0 : 1.0);
      for (const w of summitWisps) {
        w.mesh.visible = !isLow && nightFactor < 0.78;
        if (w.mesh.visible) {
          w.mesh.position.z = w.baseZ + Math.sin(elapsed * 0.15 + w.phase) * 3.5;
          w.mesh.rotation.set(0, cameraYaw, 0, 'YXZ');
        }
      }

      // Lady Buddha glows subtly white in daylight and warmly visible at night
      buddhaMesh.rotation.set(0, cameraYaw, 0, 'YXZ');
      buddhaMat.color
        .set('#ffffff')
        .lerp(new THREE.Color('#eef6ff'), nightFactor)
        .multiplyScalar(1.0 + nightFactor * 0.55);

      baseLights.visible = nightFactor > 0.22;
      if (baseLights.visible) {
        baseLightsMat.color
          .set('#ffd988')
          .multiplyScalar((0.85 + Math.sin(elapsed * 2.3) * 0.15) * nightFactor * 1.4);
      }

      // Blinking red aviation lights on tallest skyline towers
      for (const b of beaconMeshes) {
        const blink = Math.sin(elapsed * 3.1 + b.phase) > 0.25 ? 1.0 : 0.15;
        (b.mesh.material as THREE.MeshBasicMaterial).color
          .set('#ff3535')
          .multiplyScalar(blink * (0.45 + nightFactor * 1.4));
      }

      // Road lamps, shopfronts & asphalt light pools at night
      const lampGlow = Math.max(0, (nightFactor - 0.1) / 0.9 + goldenFactor * 0.35);
      rLampBulbMat.emissiveIntensity = 0.5 + lampGlow * 2.8;
      shopWindowMat.emissiveIntensity = 0.35 + lampGlow * 1.9;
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

      // Fluttering beach safety flags & distant strolling beachgoers
      flagMeshes.forEach((f, idx) => {
        f.rotation.y = Math.sin(elapsed * 4.5 + idx) * 0.28;
      });
      const activeBg = isLow ? 6 : beachgoers.length;
      for (let i = 0; i < beachgoers.length; i++) {
        const bg = beachgoers[i];
        bg.mesh.visible = i < activeBg;
        if (!bg.mesh.visible) continue;
        if (bg.stroll) {
          bg.mesh.position.x = bg.baseX + Math.sin(elapsed * 0.32 + bg.phase) * 2.2;
        }
        bg.mesh.rotation.set(0, cameraYaw, 0, 'YXZ');
      }
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
