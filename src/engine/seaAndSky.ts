import { disposeOwnedMeshes } from './disposeOwnedMeshes';
import * as THREE from 'three';
import type { QualityLevel, RegionBounds } from '../types/game';
import { computeDuskFactor, computeSunriseFactor, type DayCycleSample } from './math';

// ============================================================================
// Cached Procedural Pixel-Art Textures for Sea, Clouds & Rainbow
// ============================================================================

const seaSkyTexCache = new Map<string, THREE.CanvasTexture>();

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  w = 1,
  h = 1,
) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function getOrCreatePixelCloudTexture(variant: 0 | 1): THREE.CanvasTexture {
  const key = `cloud-${variant}`;
  const existing = seaSkyTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 4-tone fluffy pixel-art cumulus puffs
  const puffs =
    variant === 0
      ? [
          [16, 16, 10],
          [26, 11, 13],
          [38, 13, 11],
          [48, 17, 9],
        ]
      : [
          [14, 17, 9],
          [24, 13, 11],
          [36, 10, 13],
          [47, 15, 10],
        ];

  const drawDisc = (cx: number, cy: number, r: number, color: string) => {
    ctx.fillStyle = color;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy * 1.35 <= r * r) {
          ctx.fillRect(cx + dx, cy + dy, 1, 1);
        }
      }
    }
  };

  for (const [cx, cy, r] of puffs) drawDisc(cx, cy + 2, r, '#c8d4e6');
  for (const [cx, cy, r] of puffs) drawDisc(cx, cy, r, '#e8eef7');
  for (const [cx, cy, r] of puffs) drawDisc(cx, cy - 2, Math.max(4, r - 2), '#ffffff');
  // Flat soft base
  ctx.fillStyle = '#bcc8de';
  ctx.fillRect(10, 22, 44, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  seaSkyTexCache.set(key, tex);
  return tex;
}

function getOrCreateRainbowTexture(): THREE.CanvasTexture {
  const key = 'rainbow';
  const existing = seaSkyTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const bands = ['#f2726f', '#f5a858', '#f7df6a', '#7cd683', '#66c4e8', '#8d88e8'];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = x - 31.5;
      const dy = 31 - y;
      const dist = Math.hypot(dx, dy);
      if (dist >= 20 && dist <= 31) {
        const idx = Math.min(bands.length - 1, Math.floor(((31 - dist) / 11) * bands.length));
        const edgeAlpha =
          dist < 21.5 || dist > 29.5 || y > 26 ? 0.25 : 0.45;
        ctx.globalAlpha = edgeAlpha;
        ctx.fillStyle = bands[idx];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  seaSkyTexCache.set(key, tex);
  return tex;
}

function getOrCreateFootprintTexture(): THREE.CanvasTexture {
  const key = 'footprint';
  const existing = seaSkyTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 12;
  canvas.height = 12;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = 'rgba(72, 48, 24, 0.72)';
  ctx.fillRect(2, 2, 3, 5);
  ctx.fillRect(7, 4, 3, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  seaSkyTexCache.set(key, tex);
  return tex;
}

function getOrCreateSplashParticleTexture(): THREE.CanvasTexture {
  const key = 'splash';
  const existing = seaSkyTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  px(ctx, 2, 2, '#f5f2e6', 4, 4);
  px(ctx, 3, 1, '#ffffff', 2, 6);
  px(ctx, 1, 3, '#ffffff', 6, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  seaSkyTexCache.set(key, tex);
  return tex;
}

function getOrCreateMiniFishermanTexture(): THREE.CanvasTexture {
  const key = 'mini-fisherman';
  const existing = seaSkyTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 24;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Tiny silhouetted fisherman seated in distant boat with conical hat
  px(ctx, 4, 5, '#2b2024', 8, 2);
  px(ctx, 6, 3, '#d9ba75', 4, 2);
  px(ctx, 4, 5, '#e8cb88', 8, 1);
  px(ctx, 6, 7, '#d49a73', 4, 3);
  px(ctx, 5, 10, '#27476b', 6, 6);
  px(ctx, 6, 11, '#39628f', 4, 4);
  px(ctx, 5, 16, '#382c26', 6, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  seaSkyTexCache.set(key, tex);
  return tex;
}

function getOrCreateSwimmerTexture(): THREE.CanvasTexture {
  const key = 'mini-swimmer';
  const existing = seaSkyTexCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Tiny swimmer head + float ring bobbing in water
  px(ctx, 4, 9, '#f26a4b', 8, 3);
  px(ctx, 5, 8, '#ff9f7d', 6, 1);
  px(ctx, 6, 5, '#f0ba92', 4, 4);
  px(ctx, 6, 4, '#281f24', 4, 2);
  px(ctx, 4, 12, '#d6f2eb', 8, 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  seaSkyTexCache.set(key, tex);
  return tex;
}

// ============================================================================
// Stylized Nearest-Pixel Ocean Shader
// ============================================================================

export function createStylizedOceanMaterial(shoreZ: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShoreZ: { value: shoreZ },
      uShallowColor: { value: new THREE.Color('#69cfc6') },
      uMidColor: { value: new THREE.Color('#2794a8') },
      uDeepColor: { value: new THREE.Color('#114975') },
      uFoamColor: { value: new THREE.Color('#f7f1df') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.35, 0.7).normalize() },
      uSunColor: { value: new THREE.Color('#ffda99') },
      uFogColor: { value: new THREE.Color('#eb9e65') },
      uFogNear: { value: 46 },
      uFogFar: { value: 145 },
      uNightFactor: { value: 0.1 },
      uDuskFactor: { value: 0.0 },
      uSunriseFactor: { value: 0.0 },
      uShowCaustics: { value: 0.0 }, // toggled off on Low quality
    },
    vertexShader: `
      uniform float uTime;
      uniform float uShoreZ;
      varying vec3 vWorldPos;
      varying float vWaveH;

      float bayCurveZ(float x) {
        float t = clamp((x - 24.0) / 76.0, 0.0, 1.0);
        return t * t * 28.0;
      }

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float localShoreZ = uShoreZ + bayCurveZ(worldPos.x);
        float distFromShore = max(0.0, worldPos.z - localShoreZ);
        float amp = min(0.14, 0.02 + distFromShore * 0.006);
        float w1 = sin(worldPos.x * 0.32 + uTime * 1.2) * cos(worldPos.z * 0.42 - uTime * 1.05);
        float w2 = sin((worldPos.x * 0.14 - worldPos.z * 0.55) + uTime * 1.8);
        float h = (w1 * 0.65 + w2 * 0.35) * amp;
        worldPos.y += h;
        vWaveH = h;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uShoreZ;
      uniform vec3 uShallowColor;
      uniform vec3 uMidColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uNightFactor;
      uniform float uDuskFactor;
      uniform float uSunriseFactor;
      uniform float uShowCaustics;

      varying vec3 vWorldPos;
      varying float vWaveH;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 43.21);
        return fract(p.x * p.y);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float bayCurveZ(float x) {
        float t = clamp((x - 24.0) / 76.0, 0.0, 1.0);
        return t * t * 28.0;
      }

      void main() {
        // Low-resolution Nearest-style pixel grid (crisp HD-2D look, no smooth blur)
        vec2 pxCoord = floor(vWorldPos.xz * 3.5) / 3.5;
        float localShoreZ = uShoreZ + bayCurveZ(pxCoord.x);
        float distFromShore = pxCoord.y - localShoreZ;
        if (distFromShore < -2.35) discard;

        // 1. Clean stylized depth color bands: pale turquoise -> bright aqua -> deep blue
        float bandT = clamp(distFromShore / 32.0, 0.0, 1.0);
        // Subtle 7-step stylized banding mixed with smooth falloff
        float quantizedBand = floor(bandT * 7.0) / 7.0;
        float depthMix = mix(bandT, quantizedBand, 0.45);
        vec3 col = distFromShore < 10.0
          ? mix(uShallowColor, uMidColor, smoothstep(0.0, 10.0, distFromShore))
          : mix(uMidColor, uDeepColor, smoothstep(0.28, 1.0, depthMix));

        // 2. Very soft subtle variation in shallow water (no hard-edged dark polygons)
        if (distFromShore > 0.8 && distFromShore < 13.0) {
          float patchNoise = valueNoise(pxCoord * 0.22 + vec2(3.1, 1.7));
          float shallowMask = smoothstep(0.8, 3.0, distFromShore) * (1.0 - smoothstep(7.5, 13.0, distFromShore));
          float softPatch = smoothstep(0.56, 0.88, patchNoise) * shallowMask;
          col = mix(col, col * vec3(0.88, 0.93, 0.90), softPatch * 0.45);
        }

        // 3. Subtle underwater caustics in shallow water (Medium/High quality only)
        if (uShowCaustics > 0.5 && distFromShore > 0.4 && distFromShore < 11.0) {
          vec2 cUv = floor(pxCoord * 1.4 + vec2(uTime * 0.35, -uTime * 0.25));
          float c1 = abs(sin(cUv.x * 1.1 + uTime * 0.8) + cos(cUv.y * 1.3 - uTime * 0.7));
          float caustic = smoothstep(0.35, 0.05, c1) * (1.0 - smoothstep(4.0, 11.0, distFromShore));
          col += mix(vec3(0.14, 0.24, 0.22), vec3(0.06, 0.12, 0.18), uNightFactor) * caustic * 0.55;
        }

        // 4. Very soft, slow-moving cloud shadows (at most ~11% darkening, wide blurred edge)
        float cloudShadowNoise = valueNoise(vWorldPos.xz * 0.028 + vec2(-uTime * 0.012, -uTime * 0.004));
        float cloudShade = smoothstep(0.42, 0.86, cloudShadowNoise) * (1.0 - uNightFactor * 0.65);
        col *= 1.0 - cloudShade * 0.11;

        // 5. Parallel rows of rolling breaking white-foam waves near shore & mid surf
        float surfZone = smoothstep(0.8, 2.4, distFromShore) * (1.0 - smoothstep(13.0, 21.0, distFromShore));
        float wavePhase = distFromShore * 0.34 + uTime * 0.58 + sin(pxCoord.x * 0.14) * 0.45;
        float rowFract = fract(wavePhase);
        float rowMask = 0.65 + 0.35 * sin(pxCoord.x * 0.22 + floor(wavePhase) * 1.7);
        float troughShadow = smoothstep(0.14, 0.0, abs(rowFract - 0.38)) * rowMask * surfZone;
        float crestHighlight = smoothstep(0.11, 0.0, abs(rowFract - 0.52)) * rowMask * surfZone;
        float breakerLine = smoothstep(0.052, 0.0, abs(rowFract - 0.50)) * rowMask * surfZone;
        float foamDither = step(0.48, hash21(floor(pxCoord * 3.5) + vec2(floor(uTime * 1.5), 0.0)));
        float breakerFoam = clamp(breakerLine * (0.72 + foamDither * 0.28), 0.0, 1.0);
        col = mix(col, col * 0.88, troughShadow * 0.38);
        col = mix(col, col + vec3(0.11, 0.18, 0.20), crestHighlight * 0.60);
        col = mix(col, uFoamColor, breakerFoam * 0.80);

        // 6. Non-repeating jittered horizontal pixel streaks for Sun / Moon glitter (zero grid/moire)
        float camDist = length(cameraPosition - vWorldPos);
        float glitterDistFade = (1.0 - smoothstep(32.0, 86.0, camDist)) * smoothstep(2.4, 9.5, distFromShore);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec2 lookXZ = normalize(vec2(-viewDir.x, -viewDir.z));
        if (glitterDistFade > 0.005) {
          float rowWarp = valueNoise(vWorldPos.xz * 0.14 + vec2(0.0, -uTime * 0.08)) * 2.6;
          float zCoord = vWorldPos.z * 1.75 + rowWarp;
          float rowId = floor(zCoord);
          float rowF = fract(zCoord);
          float rowShift = hash21(vec2(rowId, 17.31)) * 13.7 + sin(uTime * 0.35 + rowId) * 0.35;
          float rowScale = 0.44 + hash21(vec2(rowId, 5.17)) * 0.36;
          float xCoord = vWorldPos.x * rowScale + rowShift;
          float colId = floor(xCoord);
          float colF = fract(xCoord);
          vec2 cellId = vec2(colId, rowId);
          float cellSeed = hash21(cellId + vec2(3.7, 9.2));
          float jitterX = 0.22 + hash21(cellId + vec2(11.1, 2.3)) * 0.56;
          float jitterZ = 0.26 + hash21(cellId + vec2(4.9, 19.7)) * 0.48;
          float halfW = 0.14 + hash21(cellId + vec2(8.4, 6.1)) * 0.14;
          float dxS = (colF - jitterX) / halfW;
          float dzS = (rowF - jitterZ) / 0.18;
          float streakShape = exp(-(dxS * dxS + dzS * dzS) * 1.6);
          float shimmer = 0.5 + 0.5 * sin(uTime * 1.9 + cellSeed * 62.83);
          float shimmerGate = smoothstep(0.62, 0.96, shimmer);

          vec2 dayTarget = normalize(vec2(uSunDir.x, abs(uSunDir.z) + 0.35));
          vec2 sunriseTarget = normalize(vec2(0.18, 0.98));
          dayTarget = normalize(mix(dayTarget, sunriseTarget, uSunriseFactor));
          vec2 nightTarget = normalize(vec2(-0.36, 0.9));
          vec2 reflTarget = normalize(mix(dayTarget, nightTarget, uNightFactor));
          float pathAlign = clamp(dot(lookXZ, reflTarget), 0.0, 1.0);
          float pathMask = pow(pathAlign, 4.2);

          float sparse = smoothstep(0.76 - pathMask * 0.14, 0.97, cellSeed);
          float glint = sparse * streakShape * shimmerGate * pathMask * glitterDistFade;
          vec3 glintCol = mix(uSunColor * 1.1, vec3(0.75, 0.88, 1.15), uNightFactor);
          glintCol = mix(glintCol, vec3(1.0, 0.82, 0.50), uSunriseFactor * 0.85);
          col += glintCol * glint * 0.62;
        }

        // 6a. Warm golden-orange sun reflection path on the sea at sunrise (05:30-07:00)
        if (uSunriseFactor > 0.005) {
          vec2 sunriseDir = normalize(vec2(0.18, 0.98));
          float srAlign = clamp(dot(lookXZ, sunriseDir), 0.0, 1.0);
          float srBroad = pow(srAlign, 3.0);
          float srCore = pow(srAlign, 11.0);
          float rippleN = valueNoise(vec2(vWorldPos.x * 0.32, vWorldPos.z * 1.35 - uTime * 0.65));
          float rippleBand = 0.52 + 0.48 * smoothstep(0.28, 0.78, rippleN);
          float srDistFade = smoothstep(1.5, 14.0, distFromShore) * (1.0 - smoothstep(115.0, 165.0, camDist) * 0.25);
          vec3 srCol = mix(vec3(0.98, 0.52, 0.44), vec3(1.00, 0.84, 0.50), srCore);
          col += srCol * (srBroad * 0.24 + srCore * 0.58 * rippleBand) * srDistFade * uSunriseFactor;
        }

        // 6b. Soft warm sunset glow streak on the sea during dusk (17:30-19:00)
        if (uDuskFactor > 0.005) {
          vec2 sonTraDir = normalize(vec2(0.86, 0.34));
          float duskAlign = clamp(dot(lookXZ, sonTraDir), 0.0, 1.0);
          float duskBroad = pow(duskAlign, 2.6);
          float duskCore = pow(duskAlign, 7.5);
          float rippleBand = 0.65 + 0.35 * sin(pxCoord.y * 1.8 - uTime * 1.1 + sin(pxCoord.x * 0.25) * 1.4);
          float seaDistMask = smoothstep(1.5, 16.0, distFromShore);
          vec3 warmStreak = mix(vec3(0.95, 0.42, 0.52), vec3(1.0, 0.68, 0.40), duskCore);
          col += warmStreak * (duskBroad * 0.22 + duskCore * 0.36 * rippleBand) * seaDistMask * uDuskFactor;
        }

        // 7. Natural shoreline transition: dry sand -> darker reflective wet-sand -> organic foam lace -> shallow water
        float swashLoop = sin(uTime * 0.82) * 0.72;
        float edgeWave = sin(pxCoord.x * 0.34 + uTime * 1.0) * 0.26 + sin(pxCoord.x * 0.82 - uTime * 0.6) * 0.09 + swashLoop;
        float wetEdge = distFromShore - edgeWave;

        float laceNoise = valueNoise(pxCoord * 1.9 + vec2(0.0, -uTime * 0.35));
        float mainFoam = smoothstep(0.40, 0.05, abs(wetEdge - 0.14)) * (0.72 + 0.28 * laceNoise);
        float bubbleCell = smoothstep(0.54, 0.82, valueNoise(vWorldPos.xz * 3.6 + vec2(0.0, uTime * 0.45)));
        float innerFoam = smoothstep(0.82, 0.04, abs(wetEdge - 0.52)) * bubbleCell * 0.42;
        float totalFoam = clamp(mainFoam * 0.88 + innerFoam, 0.0, 1.0);
        col = mix(col, uFoamColor, totalFoam);

        // Darker reflective wet-sand strip behind receding wave (never a pale gray seawall)
        float wetBand = smoothstep(-2.15, -0.25, wetEdge) * (1.0 - smoothstep(-0.04, 0.30, wetEdge));
        float shoreAlpha = smoothstep(-0.10, 0.44, wetEdge);

        vec3 skyReflect = mix(uFogColor, uSunColor * 0.85, 0.22 * (1.0 - uNightFactor));
        vec3 wetSandBase = mix(vec3(0.32, 0.23, 0.14), vec3(0.07, 0.09, 0.15), uNightFactor);
        float wetSheen = 0.22 + 0.12 * smoothstep(0.25, 0.85, valueNoise(pxCoord * 1.2 + vec2(uTime * 0.15, 0.0)));
        vec3 wetSandColor = mix(wetSandBase, skyReflect, wetSheen * smoothstep(-1.9, -0.1, wetEdge));

        float waterWeight = clamp(shoreAlpha / max(0.001, shoreAlpha + wetBand * 0.72), 0.0, 1.0);
        vec3 finalCol = mix(wetSandColor, col, waterWeight);
        float finalAlpha = clamp(max(shoreAlpha * 0.94, wetBand * 0.58), 0.0, 0.96);

        // 8. Distance depth fog with a subtle darker deep-sea band to preserve a thin crisp horizon line
        float horizonRim = smoothstep(68.0, 132.0, distFromShore);
        vec3 horizonSeaTint = mix(uDeepColor * vec3(0.82, 0.88, 0.96), vec3(0.18, 0.26, 0.44), uSunriseFactor * 0.55);
        finalCol = mix(finalCol, horizonSeaTint, horizonRim * 0.32 * (1.0 - uNightFactor * 0.5));

        float fogFactor = smoothstep(uFogNear + 12.0, uFogFar + 34.0, camDist);
        float maxFog = mix(0.68, 0.82, uNightFactor);
        maxFog = mix(maxFog, 0.56, uSunriseFactor);
        vec3 seaFogCol = mix(uFogColor, vec3(0.95, 0.62, 0.48), uSunriseFactor * 0.45);
        finalCol = mix(finalCol, seaFogCol, fogFactor * maxFog);

        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

// ============================================================================
// Layered Sky Dome Shader (Gradient, Mist Line, Sun + Light Shafts, Cirrus, Moon & Stars)
// ============================================================================

export function createLayeredSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color('#2f6db8') },
      uHorizonColor: { value: new THREE.Color('#eb9e65') },
      uCloudColor: { value: new THREE.Color('#fcead0') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.25, 0.7).normalize() },
      uSunGlowColor: { value: new THREE.Color('#ffb259') },
      uStarFactor: { value: 0 },
      uDuskFactor: { value: 0 },
      uSunriseFactor: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uCloudColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunGlowColor;
      uniform float uStarFactor;
      uniform float uDuskFactor;
      uniform float uSunriseFactor;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.56));

        // Proper sunrise gradient (05:30-07:00): deep blue top -> lavender -> pink -> warm orange-gold horizon
        if (uSunriseFactor > 0.002) {
          vec3 srGold     = vec3(1.00, 0.68, 0.36); // warm orange-gold horizon glow
          vec3 srPink     = vec3(0.95, 0.56, 0.62); // rosy pink lower sky
          vec3 srLavender = vec3(0.54, 0.48, 0.74); // soft lavender mid sky
          vec3 srZenith   = vec3(0.14, 0.29, 0.58); // clear deep blue upper sky

          vec3 srCol = mix(srGold, srPink, smoothstep(0.0, 0.11, h));
          srCol = mix(srCol, srLavender, smoothstep(0.09, 0.24, h));
          srCol = mix(srCol, srZenith, smoothstep(0.21, 0.52, h));

          // Extra warm golden bloom over the eastern open sea (+Z)
          vec3 eastGlowDir = normalize(vec3(0.18, 0.08, 0.98));
          float eastDot = max(0.0, dot(dir, eastGlowDir));
          float srLow = 1.0 - smoothstep(0.0, 0.28, h);
          srCol += vec3(1.00, 0.68, 0.32) * pow(eastDot, 3.0) * srLow * 0.42;
          srCol += vec3(1.00, 0.86, 0.54) * pow(eastDot, 12.0) * srLow * 0.36;

          col = mix(col, srCol, uSunriseFactor);
        }

        // Time-aware dusk gradient (17:30-19:00): deep blue top -> purple/magenta mid -> orange-pink above Sơn Trà
        if (uDuskFactor > 0.002) {
          vec3 duskHorizon = vec3(1.00, 0.52, 0.38);  // glowing orange-pink low horizon
          vec3 duskMagenta = vec3(0.74, 0.29, 0.50);  // warm magenta lower-mid
          vec3 duskPurple  = vec3(0.35, 0.20, 0.46);  // twilight purple upper-mid
          vec3 duskZenith  = vec3(0.08, 0.14, 0.34);  // deep twilight blue top

          vec3 duskCol = mix(duskHorizon, duskMagenta, smoothstep(0.0, 0.16, h));
          duskCol = mix(duskCol, duskPurple, smoothstep(0.14, 0.36, h));
          duskCol = mix(duskCol, duskZenith, smoothstep(0.32, 0.72, h));

          // Extra glowing orange-pink bloom centered right above the Sơn Trà headland
          vec3 sonTraGlowDir = normalize(vec3(0.88, 0.05, 0.24));
          float sonTraDot = max(0.0, dot(dir, sonTraGlowDir));
          float lowBand = 1.0 - smoothstep(0.0, 0.32, h);
          duskCol += vec3(1.0, 0.56, 0.34) * pow(sonTraDot, 3.0) * lowBand * 0.55;
          duskCol += vec3(1.0, 0.76, 0.52) * pow(sonTraDot, 11.0) * lowBand * 0.42;

          col = mix(col, duskCol, uDuskFactor);
        }

        // Thin lighter sky band right at the horizon for a crisp sea-meets-sky line
        float mistLine = exp(-abs(dir.y) * 42.0);
        vec3 mistTint = mix(uHorizonColor * 1.12 + vec3(0.08, 0.08, 0.09), vec3(1.0, 0.62, 0.48), uDuskFactor * 0.7);
        mistTint = mix(mistTint, vec3(1.00, 0.84, 0.62), uSunriseFactor * 0.85);
        col = mix(col, mistTint, mistLine * 0.42);

        // Visible Sun (complete unclipped disc over the eastern sea at sunrise) + gentle halo + light shafts
        vec3 sunriseSunDir = normalize(vec3(0.18, 0.105, 0.98));
        vec3 sunDirN = normalize(mix(normalize(uSunDir), sunriseSunDir, uSunriseFactor));
        float sunDot = max(0.0, dot(dir, sunDirN));
        float dayVisibility = max(1.0 - smoothstep(0.35, 0.75, uStarFactor), uSunriseFactor);
        vec3 activeSunGlow = mix(uSunGlowColor, vec3(1.00, 0.76, 0.42), uSunriseFactor);
        col += activeSunGlow * pow(sunDot, 14.0) * (0.34 + uSunriseFactor * 0.22) * dayVisibility;
        col += vec3(1.0, 0.92, 0.72) * pow(sunDot, 120.0) * (0.45 + uSunriseFactor * 0.35) * dayVisibility;
        // Crisp complete sun disc
        float sunDisc = smoothstep(0.9968, 0.9984, sunDot);
        vec3 discCore = mix(activeSunGlow * 1.3 + vec3(0.24), vec3(1.08, 0.98, 0.80), uSunriseFactor);
        col = mix(col, discCore, sunDisc * dayVisibility);

        // Subtle diagonal sun light shafts filtering down toward sea
        if (dir.y > 0.0 && dayVisibility > 0.05) {
          float shaftAngle = atan(dir.x - sunDirN.x, dir.y + 0.25);
          float rays = sin(shaftAngle * 18.0 + uTime * 0.12) * 0.5 + 0.5;
          float rayMask = pow(sunDot, 3.6) * pow(rays, 2.0) * (1.0 - smoothstep(0.02, 0.34, dir.y));
          col += activeSunGlow * rayMask * (0.12 + uSunriseFactor * 0.06) * dayVisibility;
        }

        // Thin high cirrus streaks
        if (dir.y > 0.06) {
          vec2 cirrusUv = vec2(dir.x * 3.5 + uTime * 0.008, dir.y * 14.0 + dir.z * 1.4);
          float c = noise(cirrusUv * vec2(1.4, 4.2));
          float cirrus = smoothstep(0.66, 0.84, c) * smoothstep(0.06, 0.25, dir.y) * (1.0 - smoothstep(0.45, 0.75, dir.y));
          vec3 cirrusTint = mix(uCloudColor, vec3(0.46, 0.56, 0.78), uStarFactor);
          cirrusTint = mix(cirrusTint, vec3(1.0, 0.74, 0.54), uSunriseFactor * (1.0 - smoothstep(0.06, 0.36, dir.y)));
          cirrusTint = mix(cirrusTint, vec3(1.0, 0.62, 0.54), uDuskFactor * (1.0 - smoothstep(0.08, 0.42, dir.y)));
          col = mix(col, cirrusTint, cirrus * (0.34 + max(uDuskFactor, uSunriseFactor) * 0.14));
        }

        // Night moon disc, soft moon halo & twinkling pixel stars
        if (uStarFactor > 0.05) {
          vec3 moonDir = normalize(vec3(-0.36, 0.24, 0.9));
          float moonDot = max(0.0, dot(dir, moonDir));
          float moonDisc = smoothstep(0.9972, 0.9988, moonDot);
          col += vec3(0.55, 0.70, 0.95) * pow(moonDot, 22.0) * 0.35 * uStarFactor;
          col = mix(col, vec3(0.96, 0.97, 1.05), moonDisc * uStarFactor);

          if (dir.y > 0.08) {
            vec2 starCell = floor(dir.xz / (dir.y + 0.3) * 46.0);
            float s = hash(starCell);
            if (s > 0.984) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + s * 90.0);
              col += vec3(1.0, 0.96, 0.86) * uStarFactor * twinkle * smoothstep(0.08, 0.34, dir.y);
            }
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

// ============================================================================
// Sea Life, Layered Clouds, Distant Islands, Coastal Lights & Shoreline Props
// ============================================================================

interface CloudPlane {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  baseX: number;
  speed: number;
  layer: number;
}

interface SeaBoatItem {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  driftRange: number;
  speed: number;
  phase: number;
  lanternMat?: THREE.MeshStandardMaterial;
  fisherMesh?: THREE.Mesh;
}

interface SwimmerItem {
  mesh: THREE.Mesh;
  baseX: number;
  baseZ: number;
  phase: number;
}

interface FootprintItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  active: boolean;
}

export interface SeaAndSkyRig {
  group: THREE.Group;
  oceanMaterial: THREE.ShaderMaterial;
  skyMaterial: THREE.ShaderMaterial;
  update: (
    dt: number,
    elapsed: number,
    cameraYaw: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    zenithColor: THREE.Color,
    fogColor: THREE.Color,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    cloudColor: THREE.Color,
    playerX: number,
    playerZ: number,
    playerMoving: boolean,
  ) => void;
  dispose: () => void;
}

export function buildSeaAndSkyRig(bounds: RegionBounds): SeaAndSkyRig {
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

  // 1. Layered Sky Dome
  const skyGeo = trackGeo(new THREE.SphereGeometry(215, 28, 18));
  const skyMaterial = trackMat(createLayeredSkyMaterial());
  const skyMesh = new THREE.Mesh(skyGeo, skyMaterial);
  group.add(skyMesh);

  // 2. Stylized Ocean Mesh (wide enough for curved bay toward Sơn Trà)
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(310, 175, 118, 58));
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMaterial = trackMat(createStylizedOceanMaterial(bounds.shoreZ));
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMaterial);
  oceanMesh.name = 'map-ocean';
  oceanMesh.position.set(10, 0.02, bounds.shoreZ + 82);
  group.add(oceanMesh);

  // 3. Multi-Layer Pixel-Art Cumulus Clouds (drifting across the horizon sky in all directions)
  const cloudPlanes: CloudPlane[] = [];
  const cloudGeo = trackGeo(new THREE.PlaneGeometry(22, 11));
  const cloudSpecs: Array<[number, number, number, number, number, 0 | 1]> = [
    [-68, 15, 112, 0.45, 0, 0],
    [-12, 18, 116, 0.38, 0, 1],
    [46, 14, 110, 0.42, 0, 0],
    [-48, 15, -92, -0.35, 1, 1],
    [16, 18, -96, -0.4, 1, 0],
    [74, 16, -90, -0.3, 1, 1],
    [102, 16, 28, 0.32, 0, 1],
    [-102, 15, 22, -0.34, 0, 0],
    // Extra parallax layer (disabled on Low quality)
    [-92, 23, 130, 0.25, 2, 1],
    [6, 25, 134, 0.22, 2, 0],
    [86, 22, 128, 0.28, 2, 1],
  ];
  const cloudDuskUniform = { value: 0.0 };
  const cloudSunriseUniform = { value: 0.0 };
  for (const [cx, cy, cz, spd, layer, variant] of cloudSpecs) {
    const tex = getOrCreatePixelCloudTexture(variant);
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.85,
        alphaTest: 0.05,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      }),
    );
    // Soft pixel clouds lit warm from below during sunrise & dusk
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCloudDusk = cloudDuskUniform;
      shader.uniforms.uCloudSunrise = cloudSunriseUniform;
      shader.fragmentShader =
        `uniform float uCloudDusk;\nuniform float uCloudSunrise;\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          #ifdef USE_MAP
            if (uCloudSunrise > 0.005) {
              vec3 srTop = vec3(0.76, 0.66, 0.82);
              vec3 srBot = vec3(1.00, 0.78, 0.52);
              vec3 srCloud = mix(srBot, srTop, smoothstep(0.16, 0.82, vMapUv.y));
              diffuseColor.rgb = mix(diffuseColor.rgb, srCloud, uCloudSunrise * 0.82);
            }
            if (uCloudDusk > 0.005) {
              vec3 topCol = vec3(0.44, 0.32, 0.56);
              vec3 botCol = vec3(1.00, 0.62, 0.44);
              vec3 duskCloud = mix(botCol, topCol, smoothstep(0.18, 0.82, vMapUv.y));
              diffuseColor.rgb = mix(diffuseColor.rgb, duskCloud, uCloudDusk * 0.85);
            }
          #endif
          `,
        );
    };
    mat.customProgramCacheKey = () => 'danang-dusk-sunrise-cloud-v2';
    const mesh = new THREE.Mesh(cloudGeo, mat);
    mesh.position.set(cx, cy, cz);
    mesh.scale.setScalar(layer === 2 ? 1.35 : 1.0);
    group.add(mesh);
    cloudPlanes.push({ mesh, material: mat, baseX: cx, speed: spd, layer });
  }

  // 4. (Sơn Trà layered mountain range & base lights are provided by coastalScenery rig)
  const dummy = new THREE.Object3D();

  // 5. Life on the Sea (all small & far out, never foreground)
  const boats: SeaBoatItem[] = [];
  const miniFisherTex = getOrCreateMiniFishermanTexture();
  const miniFisherGeo = trackGeo(new THREE.PlaneGeometry(0.75, 1.15));
  miniFisherGeo.translate(0, 0.57, 0);
  const miniFisherMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: miniFisherTex,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.88,
    }),
  );

  // Distant floating wooden fishing boats with lanterns
  const woodenHullGeo = trackGeo(new THREE.BoxGeometry(2.4, 0.55, 0.95));
  const cabinGeo = trackGeo(new THREE.BoxGeometry(0.9, 0.65, 0.72));
  const boatWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#456f8f', roughness: 0.82 }),
  );
  const boatTrimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#d9cbb2', roughness: 0.8 }),
  );
  const lanternGeo = trackGeo(new THREE.SphereGeometry(0.14, 6, 5));

  const boatPlacements: Array<[number, number, number, number, boolean]> = [
    [-18, 25, 1.5, 0.24, true],
    [12, 29, 1.8, 0.2, true],
    [-2, 37, 2.5, 0.18, false],
    [26, 45, 2.2, 0.16, true],
  ];
  boatPlacements.forEach(([bx, bz, drift, spd, hasFisher], idx) => {
    const bGroup = new THREE.Group();
    const hull = new THREE.Mesh(woodenHullGeo, boatWoodMat);
    hull.position.y = 0.12;
    const cabin = new THREE.Mesh(cabinGeo, boatTrimMat);
    cabin.position.set(-0.35, 0.58, 0);
    bGroup.add(hull, cabin);

    const lanternMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe8a8',
        emissive: new THREE.Color('#ffaa38'),
        emissiveIntensity: 0.5,
      }),
    );
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.set(0.75, 0.72, 0);
    bGroup.add(lantern);

    let fisherMesh: THREE.Mesh | undefined;
    if (hasFisher) {
      fisherMesh = new THREE.Mesh(miniFisherGeo, miniFisherMat);
      fisherMesh.position.set(0.35, 0.35, 0);
      bGroup.add(fisherMesh);
    }

    bGroup.scale.setScalar(0.72);
    bGroup.position.set(bx, 0, bz);
    group.add(bGroup);
    boats.push({
      group: bGroup,
      baseX: bx,
      baseZ: bz,
      driftRange: drift,
      speed: spd,
      phase: idx * 1.7,
      lanternMat,
      fisherMesh,
    });
  });

  // Small sailboat & distant cargo ship on the horizon
  const sailGroup = new THREE.Group();
  const sailHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.45, 0.85)), boatTrimMat);
  const sailCanvas = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.85, 2.3, 3)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#f7f3eb', roughness: 0.75 })),
  );
  sailCanvas.position.y = 1.45;
  sailGroup.add(sailHull, sailCanvas);
  sailGroup.scale.setScalar(0.72);
  sailGroup.position.set(-28, 0.05, 42);
  group.add(sailGroup);

  const cargoGroup = new THREE.Group();
  const cargoHull = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(8.5, 1.3, 2.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#61332e', roughness: 0.85 })),
  );
  const cargoBridge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.1, 1.6, 1.8)),
    boatTrimMat,
  );
  cargoBridge.position.set(-2.4, 1.2, 0);
  cargoGroup.add(cargoHull, cargoBridge);
  cargoGroup.scale.setScalar(0.75);
  cargoGroup.position.set(8, 0.25, 82);
  group.add(cargoGroup);

  // String of night squid-fishing lights along the far horizon
  const squidLightsMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#fff3ba', fog: false }),
  );
  const squidLightGeo = trackGeo(new THREE.SphereGeometry(0.16, 5, 4));
  const squidCount = 12;
  const squidLights = new THREE.InstancedMesh(squidLightGeo, squidLightsMat, squidCount);
  for (let i = 0; i < squidCount; i++) {
    dummy.position.set(-48 + i * 9 + (i % 2) * 2, 0.45, 58 + (i % 3) * 4);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    squidLights.setMatrixAt(i, dummy.matrix);
  }
  squidLights.instanceMatrix.needsUpdate = true;
  group.add(squidLights);

  // Swimmers & Paddleboarder near outer surf (z = 11.5..14.5)
  const swimmers: SwimmerItem[] = [];
  const swimmerTex = getOrCreateSwimmerTexture();
  const swimmerGeo = trackGeo(new THREE.PlaneGeometry(0.65, 0.65));
  swimmerGeo.translate(0, 0.22, 0);
  const swimmerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: swimmerTex,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.85,
    }),
  );
  for (const [sx, sz, ph] of [
    [-7.5, 11.8, 0.4],
    [4.2, 12.6, 2.1],
  ]) {
    const m = new THREE.Mesh(swimmerGeo, swimmerMat);
    m.position.set(sx, 0.02, sz);
    group.add(m);
    swimmers.push({ mesh: m, baseX: sx, baseZ: sz, phase: ph });
  }

  // Paddleboarder gliding gently
  const paddleBoardGroup = new THREE.Group();
  const paddleBoard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.5, 0.1, 0.48)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#e69b3a', roughness: 0.7 })),
  );
  const paddleRider = new THREE.Mesh(miniFisherGeo, miniFisherMat);
  paddleRider.position.set(0, 0.04, 0);
  paddleBoardGroup.add(paddleBoard, paddleRider);
  paddleBoardGroup.position.set(16.5, 0.08, 13.5);
  group.add(paddleBoardGroup);

  // Occasional rare dolphin far out (hidden on Low quality)
  const dolphinGroup = new THREE.Group();
  const dolphinBody = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.45, 7, 5)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#456e8c', roughness: 0.4 })),
  );
  dolphinBody.scale.set(1.9, 0.65, 0.65);
  dolphinGroup.add(dolphinBody);
  dolphinGroup.visible = false;
  group.add(dolphinGroup);

  // Rare daytime Rainbow over the distant sea (hidden on Low quality)
  const rainbowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getOrCreateRainbowTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  const rainbowMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(46, 23)), rainbowMat);
  rainbowMesh.position.set(-18, 9.5, 92);
  group.add(rainbowMesh);

  // 6. Shoreline Details (beach edge only, leaving sand/umbrellas/palms untouched)
  // Tiny splash particles around coastal rocks
  const splashCount = 22;
  const splashPositions = new Float32Array(splashCount * 3);
  const splashSeeds = new Float32Array(splashCount);
  const rockOrigins = [
    [-18.5, 7.1],
    [-16.2, 6.9],
    [16.4, 6.8],
    [18.8, 7.2],
  ];
  for (let i = 0; i < splashCount; i++) {
    const ro = rockOrigins[i % rockOrigins.length];
    splashPositions[i * 3] = ro[0] + (Math.random() - 0.5) * 1.4;
    splashPositions[i * 3 + 1] = 0.1 + Math.random() * 0.35;
    splashPositions[i * 3 + 2] = ro[1] + (Math.random() - 0.5) * 0.8;
    splashSeeds[i] = Math.random() * Math.PI * 2;
  }
  const splashGeo = trackGeo(new THREE.BufferGeometry());
  splashGeo.setAttribute('position', new THREE.BufferAttribute(splashPositions, 3));
  const splashMat = trackMat(
    new THREE.PointsMaterial({
      map: getOrCreateSplashParticleTexture(),
      size: 0.24,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );
  const splashPoints = new THREE.Points(splashGeo, splashMat);
  group.add(splashPoints);

  // Instanced seashells, starfish, pebbles & driftwood along the shore edge
  const shellGeo = trackGeo(new THREE.CircleGeometry(0.12, 6));
  shellGeo.rotateX(-Math.PI / 2);
  const shellMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f5e4d2', roughness: 0.78 }),
  );
  const shellInst = new THREE.InstancedMesh(shellGeo, shellMat, 26);
  const shellColors = ['#f5e4d2', '#eb9075', '#d9ceb8', '#8a7f74'];
  const sColor = new THREE.Color();
  for (let i = 0; i < 26; i++) {
    const sx = -16.5 + ((i * 1.42 + Math.sin(i * 2.1) * 0.9) % 33);
    const sz = bounds.shoreZ - 1.5 + (i % 5) * 0.32;
    dummy.position.set(sx, 0.03, sz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.setScalar(0.75 + (i % 3) * 0.35);
    dummy.updateMatrix();
    shellInst.setMatrixAt(i, dummy.matrix);
    sColor.set(shellColors[i % shellColors.length]);
    shellInst.setColorAt(i, sColor);
  }
  shellInst.instanceMatrix.needsUpdate = true;
  if (shellInst.instanceColor) shellInst.instanceColor.needsUpdate = true;
  group.add(shellInst);

  // Driftwood & tide pools on the beach edge
  const driftGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.1, 0.16));
  const driftMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#876c52', roughness: 0.92 }),
  );
  const driftInst = new THREE.InstancedMesh(driftGeo, driftMat, 5);
  [
    [-12.5, 6.2, 0.4],
    [-3.4, 6.6, -0.2],
    [5.8, 6.4, 0.3],
    [13.8, 5.9, -0.5],
    [-15.2, 5.7, 0.25],
  ].forEach(([dx, dz, rot], idx) => {
    dummy.position.set(dx, 0.05, dz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    driftInst.setMatrixAt(idx, dummy.matrix);
  });
  driftInst.instanceMatrix.needsUpdate = true;
  group.add(driftInst);

  const poolGeo = trackGeo(new THREE.CircleGeometry(0.95, 10));
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3e999e',
      roughness: 0.25,
      metalness: 0.12,
      transparent: true,
      opacity: 0.82,
    }),
  );
  for (const [pxPool, pzPool, sc] of [
    [-14.8, 6.3, 1.0],
    [15.6, 6.0, 0.85],
  ]) {
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(pxPool, 0.025, pzPool);
    pool.scale.set(sc * 1.25, 1, sc * 0.85);
    group.add(pool);
  }

  // Ring buffer of fading wet-sand footprints behind the player near shoreline
  const footprintPool: FootprintItem[] = [];
  const fpGeo = trackGeo(new THREE.PlaneGeometry(0.36, 0.36));
  fpGeo.rotateX(-Math.PI / 2);
  const fpTex = getOrCreateFootprintTexture();
  for (let i = 0; i < 20; i++) {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: fpTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(fpGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    footprintPool.push({ mesh, mat, age: 0, active: false });
  }
  let fpCursor = 0;
  let lastFpX = 0;
  let lastFpZ = 0;

  const nightShallowCol = new THREE.Color('#1d4b5e');
  const nightMidCol = new THREE.Color('#13344d');
  const nightDeepCol = new THREE.Color('#08182e');
  const nightFoamCol = new THREE.Color('#7a9bb8');

  return {
    group,
    oceanMaterial,
    skyMaterial,
    update: (
      dt,
      elapsed,
      cameraYaw,
      quality,
      sample,
      zenithColor,
      fogColor,
      sunDir,
      sunColor,
      cloudColor,
      playerX,
      playerZ,
      playerMoving,
    ) => {
      const { nightFactor } = sample;
      const duskFactor = computeDuskFactor(sample.hour24);
      const sunriseFactor = computeSunriseFactor(sample.hour24);
      const isLow = quality === 'low';

      // Ocean uniforms
      oceanMaterial.uniforms.uTime.value = elapsed;
      oceanMaterial.uniforms.uSunDir.value.copy(sunDir);
      oceanMaterial.uniforms.uSunColor.value.copy(sunColor);
      oceanMaterial.uniforms.uFogColor.value.copy(fogColor);
      oceanMaterial.uniforms.uNightFactor.value = nightFactor;
      oceanMaterial.uniforms.uDuskFactor.value = duskFactor;
      oceanMaterial.uniforms.uSunriseFactor.value = sunriseFactor;
      oceanMaterial.uniforms.uShowCaustics.value = isLow ? 0.0 : 1.0;

      oceanMaterial.uniforms.uShallowColor.value
        .set('#69cfc6')
        .lerp(nightShallowCol, nightFactor);
      oceanMaterial.uniforms.uMidColor.value
        .set('#2794a8')
        .lerp(nightMidCol, nightFactor);
      oceanMaterial.uniforms.uDeepColor.value
        .set('#114975')
        .lerp(nightDeepCol, nightFactor);
      oceanMaterial.uniforms.uFoamColor.value
        .set('#f7f1df')
        .lerp(nightFoamCol, nightFactor * 0.72);

      // Sky uniforms
      skyMaterial.uniforms.uTime.value = elapsed;
      skyMaterial.uniforms.uZenithColor.value.copy(zenithColor);
      skyMaterial.uniforms.uHorizonColor.value.copy(fogColor);
      skyMaterial.uniforms.uCloudColor.value.copy(cloudColor);
      skyMaterial.uniforms.uSunDir.value.copy(sunDir);
      skyMaterial.uniforms.uSunGlowColor.value.copy(sunColor);
      skyMaterial.uniforms.uDuskFactor.value = duskFactor;
      skyMaterial.uniforms.uSunriseFactor.value = sunriseFactor;
      // Stars begin fading in gently during late dusk and shine brightly at night
      const duskStars = duskFactor * Math.max(0, (sample.hour24 - 18.0) / 1.0) * 0.55;
      skyMaterial.uniforms.uStarFactor.value = Math.min(
        1,
        Math.max(0, (nightFactor - 0.45) / 0.55, duskStars),
      );
      cloudDuskUniform.value = duskFactor;
      cloudSunriseUniform.value = sunriseFactor;

      // Parallax drifting pixel-art clouds
      for (const c of cloudPlanes) {
        c.mesh.visible = !isLow || c.layer === 0;
        if (!c.mesh.visible) continue;
        if (Math.abs(c.baseX) < 95) {
          const wrap = (((c.baseX + elapsed * c.speed + 120) % 240) + 240) % 240 - 120;
          c.mesh.position.x = wrap;
        }
        c.mesh.rotation.set(0, cameraYaw, 0, 'YXZ');
        c.material.color.copy(cloudColor);
        c.material.opacity = 0.84 - nightFactor * 0.42;
      }

      // Horizon squid fishing boat lights at night
      squidLights.visible = nightFactor > 0.25;
      if (nightFactor > 0.25) {
        const pulse = 0.78 + Math.sin(elapsed * 2.2) * 0.22;
        squidLightsMat.color.set('#fff3ba').multiplyScalar(pulse * nightFactor * 1.5);
      }

      // Sea boats bobbing + night warm lanterns + vertical mini-fishermen
      for (const b of boats) {
        b.group.position.x = b.baseX + Math.sin(elapsed * b.speed + b.phase) * b.driftRange;
        b.group.position.y = Math.sin(elapsed * 1.4 + b.phase) * 0.08;
        b.group.rotation.z = Math.sin(elapsed * 1.2 + b.phase) * 0.04;
        if (b.fisherMesh) {
          b.fisherMesh.rotation.set(0, cameraYaw, 0, 'YXZ');
        }
        if (b.lanternMat) {
          b.lanternMat.emissiveIntensity = 0.35 + nightFactor * 2.8;
        }
      }

      sailGroup.position.x = -26 + Math.sin(elapsed * 0.05) * 14;
      sailGroup.position.y = 0.05 + Math.sin(elapsed * 1.1) * 0.06;
      cargoGroup.position.x = (((12 + elapsed * 0.28 + 110) % 220) + 220) % 220 - 110;

      // Swimmers & paddleboarder
      for (const s of swimmers) {
        s.mesh.position.x = s.baseX + Math.sin(elapsed * 0.35 + s.phase) * 0.85;
        s.mesh.position.y = 0.02 + Math.sin(elapsed * 1.8 + s.phase) * 0.04;
        s.mesh.rotation.set(0, cameraYaw, 0, 'YXZ');
      }
      paddleBoardGroup.position.x = 16.5 + Math.sin(elapsed * 0.22) * 3.2;
      paddleBoardGroup.position.y = 0.08 + Math.sin(elapsed * 1.5) * 0.04;
      paddleRider.rotation.set(0, cameraYaw, 0, 'YXZ');

      // Rare far dolphin jump (Medium/High quality only)
      const dolphinCycle = elapsed % 34;
      if (!isLow && dolphinCycle < 2.2) {
        const t = dolphinCycle / 2.2;
        dolphinGroup.visible = true;
        dolphinGroup.position.set(
          -8 + t * 4.5,
          Math.sin(t * Math.PI) * 1.65 - 0.15,
          28.5,
        );
        dolphinGroup.rotation.z = (0.5 - t) * 1.1;
      } else {
        dolphinGroup.visible = false;
      }

      // Rare daytime rainbow over the sea (Medium/High quality only)
      const rainbowCycle = elapsed % 75;
      if (!isLow && nightFactor < 0.35 && rainbowCycle > 22 && rainbowCycle < 42) {
        const rt = Math.sin(((rainbowCycle - 22) / 20) * Math.PI);
        rainbowMesh.visible = true;
        rainbowMat.opacity = rt * 0.55;
        rainbowMesh.rotation.set(0, cameraYaw, 0, 'YXZ');
      } else {
        rainbowMesh.visible = false;
      }

      // Rock splash particles
      for (let i = 0; i < splashCount; i++) {
        const ro = rockOrigins[i % rockOrigins.length];
        const phase = (elapsed * 1.8 + splashSeeds[i]) % 1.0;
        splashPositions[i * 3] = ro[0] + Math.sin(splashSeeds[i] * 7.0) * (0.4 + phase * 0.5);
        splashPositions[i * 3 + 1] = 0.08 + Math.sin(phase * Math.PI) * 0.42;
        splashPositions[i * 3 + 2] = ro[1] + Math.cos(splashSeeds[i] * 5.0) * 0.35;
      }
      splashGeo.attributes.position.needsUpdate = true;

      // Wet sand fading footprints behind player near waterline
      if (playerMoving && playerZ > 4.4 && playerZ < bounds.shoreZ - 0.1) {
        if (Math.hypot(playerX - lastFpX, playerZ - lastFpZ) > 0.65) {
          lastFpX = playerX;
          lastFpZ = playerZ;
          const slot = footprintPool[fpCursor];
          fpCursor = (fpCursor + 1) % footprintPool.length;
          slot.active = true;
          slot.age = 0;
          slot.mesh.visible = true;
          slot.mesh.position.set(playerX, 0.03, playerZ);
          slot.mesh.rotation.y = cameraYaw;
          slot.mat.opacity = 0.65;
        }
      }
      for (const fp of footprintPool) {
        if (!fp.active) continue;
        fp.age += dt;
        if (fp.age >= 6.5) {
          fp.active = false;
          fp.mesh.visible = false;
        } else {
          fp.mat.opacity = 0.65 * (1 - fp.age / 6.5);
        }
      }
    },
    dispose: () => {
      disposeOwnedMeshes(group, geos, mats);
    },
  };
}
