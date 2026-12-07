import { disposeOwnedMeshes } from './disposeOwnedMeshes';
import { footprintOf, placement } from './buildings/placement';
import { FAR_FLOOR_HEIGHT } from './buildings/scale';
import { isInlandRoadNear } from './math';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel } from '../types/game';
import { hash2, mulberry32, type DayCycleSample } from './math';
import {
  createPixelCanvas,
  makeCrispTexture,
  setSandWorldUVs,
  type ProceduralTextureSet,
} from './textures';
import { getDistantSkylineSpecs } from './skyline';

// ============================================================================
// Da Nang Geographic Far Terrain & 360° Horizon Ring
//   EAST  (+Z) : Open sea with clean horizon
//   NORTH (+X) : Massive forested Sơn Trà peninsula, Mũi Nghê, Lady Buddha & Linh Ứng
//   WEST  (-Z) : Dense Vietnamese tube-house (nhà ống) city, Hàn River, Cầu Trần Thị Lý & Bà Nà range
//   SOUTH (-X) : Curving southern beach extension & hazy Ngũ Hành Sơn (Marble Mountains)
// ============================================================================

export interface FarHorizonRig {
  group: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    cameraYaw: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    horizonColor: THREE.Color,
    duskFactor: number,
  ) => void;
  dispose: () => void;
}

const horizonTexCache = new Map<string, THREE.CanvasTexture>();

/** Gentle southward bay curve (x < -66) curving subtly seaward along the coast toward Hội An. */
export function getSouthCoastCurveZ(x: number): number {
  if (x >= -66) return 0;
  const t = Math.min(1, (-66 - x) / 110);
  return t * t * 18;
}

function createCurvedRibbon(
  xStart: number,
  xEnd: number,
  segments: number,
  zNearOffset: number,
  zFarOffset: number,
  y: number,
  curveFn: (x: number) => number,
  repeatU = 1,
  repeatV = 1,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, 1, segments, 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const uNorm = pos.getX(i) + 0.5;
    const vNorm = pos.getZ(i) + 0.5;
    const x = xStart + (xEnd - xStart) * uNorm;
    const cz = curveFn(x);
    const z = cz + zNearOffset + (zFarOffset - zNearOffset) * vNorm;
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, uNorm * repeatU, vNorm * repeatV);
  }
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// Cached Procedural Pixel-Art Textures
// ============================================================================

/** High-resolution textured forested Sơn Trà peninsula across 3 depth layers + Mũi Nghê tip. */
function getSonTraTexture(layer: 0 | 1 | 2 | 'tip'): THREE.CanvasTexture {
  const key = `sontra-mass-${layer}-v3`;
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const w = layer === 'tip' ? 256 : 512;
  const h = layer === 'tip' ? 96 : 192;
  const { canvas, ctx } = createPixelCanvas(w, h);

  const palettes: Record<
    0 | 1 | 2 | 'tip',
    {
      sunRidge: string;
      crest: string;
      canopyHi: string;
      canopyMid: string;
      canopyDeep: string;
      gully: string;
      clearing: string;
      rock: string;
    }
  > = {
    0: {
      sunRidge: '#4f7f49',
      crest: '#3d6e3f',
      canopyHi: '#2f5c37',
      canopyMid: '#234a2e',
      canopyDeep: '#193824',
      gully: '#132c1d',
      clearing: '#5d834f',
      rock: '#5e6460',
    },
    1: {
      sunRidge: '#47725d',
      crest: '#386250',
      canopyHi: '#2c5446',
      canopyMid: '#22443b',
      canopyDeep: '#1b3631',
      gully: '#162d2a',
      clearing: '#4f7760',
      rock: '#526061',
    },
    2: {
      sunRidge: '#5c828b',
      crest: '#4c727c',
      canopyHi: '#3f646f',
      canopyMid: '#345662',
      canopyDeep: '#2b4a56',
      gully: '#25404b',
      clearing: '#60858c',
      rock: '#5c707a',
    },
    tip: {
      sunRidge: '#648a92',
      crest: '#547a83',
      canopyHi: '#476c76',
      canopyMid: '#3c5e68',
      canopyDeep: '#32525c',
      gully: '#2b4751',
      clearing: '#62848a',
      rock: '#5f7178',
    },
  };
  const pal = palettes[layer];
  const seed = layer === 'tip' ? 77 : 13 + layer * 29;

  const ridgeYs = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    let ridgeNorm: number;

    if (layer === 'tip') {
      // Narrower neck tapering eastward into the sea toward Mũi Nghê
      const neck = Math.pow(Math.max(0, 1 - u), 1.12);
      const bump =
        0.13 * Math.sin(u * Math.PI * 2.8 + 0.4) +
        0.055 * Math.cos(u * 15.0 + 0.8) +
        0.025 * Math.sin(u * 31.0);
      const startRise = Math.min(1, u / 0.08);
      ridgeNorm = Math.max(0.0, (0.56 * neck + bump) * startRise);
    } else {
      // Broad forested massif with 3 distinct peaks, solidly joined to the mainland on the west (u -> 0)
      const westJoin = u < 0.14 ? 0.24 + 0.76 * Math.sin((u / 0.14) * (Math.PI / 2)) : 1.0;
      const eastDrop =
        u > 0.74 ? Math.max(0.0, Math.cos(((u - 0.74) / 0.26) * (Math.PI / 2))) : 1.0;
      const p1 = (0.64 + layer * 0.03) * Math.exp(-Math.pow((u - (0.28 + layer * 0.02)) / 0.22, 2));
      const p2 = (0.82 + layer * 0.02) * Math.exp(-Math.pow((u - (0.50 - layer * 0.01)) / 0.21, 2));
      const p3 = (0.58 + layer * 0.04) * Math.exp(-Math.pow((u - (0.69 + layer * 0.02)) / 0.18, 2));
      const baseShoulder = 0.34 * (1 - u * 0.35);
      const micro =
        0.032 * Math.sin(u * 19.0 + layer * 1.9) +
        0.018 * Math.cos(u * 39.0 + seed) +
        0.010 * Math.sin(u * 71.0 - seed);
      ridgeNorm = Math.max(0.0, Math.min(0.94, (Math.max(baseShoulder, p1, p2, p3) + micro) * westJoin * eastDrop));
    }
    ridgeYs[x] = Math.floor(h - ridgeNorm * (h - 8));
  }

  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    const ridgeY = ridgeYs[x];
    if (ridgeY >= h - 1) continue;

    // Slope normal approximation for sunlit ridge highlights (sun coming from east/south-east)
    const rLeft = ridgeYs[Math.max(0, x - 3)];
    const rRight = ridgeYs[Math.min(w - 1, x + 3)];
    const slope = rRight - rLeft;

    // Organic forested gully bands & secondary spur ridges
    const gullyWave =
      Math.sin(u * 21.0 + seed * 0.7) * 0.45 +
      Math.cos(u * 37.0 - seed * 0.4) * 0.35 +
      Math.sin(u * 61.0 + seed) * 0.2;

    for (let y = ridgeY; y < h; y++) {
      const depth = (y - ridgeY) / Math.max(1, h - ridgeY);
      // Multi-scale canopy clump texture (coarse clumps + medium crowns for crisp pixel-art foliage)
      const clumpA = hash2(Math.floor(x / 5), Math.floor((y + Math.sin(x * 0.14) * 3) / 4), seed);
      const clumpB = hash2(Math.floor(x / 3), Math.floor(y / 3), seed + 19);
      const crown = clumpA * 0.62 + clumpB * 0.38;

      // Occasional lighter cleared grassy patches on lower/mid slopes
      const clearNoise = hash2(Math.floor(x / 11), Math.floor(y / 8), seed + 53);
      const isClearing = layer === 0 && depth > 0.34 && depth < 0.76 && clearNoise > 0.87 && crown > 0.45;

      // Spur ridge highlight running diagonally down slopes
      const layerNum = layer === 'tip' ? 3 : layer;
      const spur = Math.sin(u * 18.0 + depth * 4.2 + layerNum * 1.3);

      if (y - ridgeY <= 3) {
        ctx.fillStyle = slope < -1 || crown > 0.56 ? pal.sunRidge : pal.crest;
      } else if (layer === 0 && depth > 0.86 && u > 0.48 && crown > 0.36) {
        ctx.fillStyle = pal.rock;
      } else if (isClearing) {
        ctx.fillStyle = crown > 0.65 ? pal.clearing : pal.crest;
      } else if (gullyWave + depth * 0.25 < -0.38 && depth > 0.12 && depth < 0.88) {
        ctx.fillStyle = crown > 0.66 ? pal.canopyDeep : pal.gully;
      } else if (spur > 0.62 && depth < 0.62 && crown > 0.42) {
        ctx.fillStyle = crown > 0.72 ? pal.sunRidge : pal.crest;
      } else if (depth < 0.28) {
        ctx.fillStyle = crown > 0.68 ? pal.crest : crown > 0.36 ? pal.canopyHi : pal.canopyMid;
      } else if (depth < 0.64) {
        ctx.fillStyle = crown > 0.74 ? pal.canopyHi : crown > 0.34 ? pal.canopyMid : pal.canopyDeep;
      } else {
        ctx.fillStyle = crown > 0.64 ? pal.canopyMid : crown > 0.24 ? pal.canopyDeep : pal.gully;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Subtle horizontal atmospheric mist bands tucked into mid-slope valleys (baked in, zero extra draw calls)
  if (layer !== 'tip') {
    const bandY = Math.floor(h * (layer === 0 ? 0.62 : 0.54));
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const wave = Math.sin(u * Math.PI) * (0.55 + 0.45 * Math.sin(u * 11.0 + layer * 2.0));
      const ry = ridgeYs[x];
      for (let dy = -12; dy <= 12; dy++) {
        const y = bandY + dy;
        if (y <= ry + 6 || y >= h - 4) continue;
        const a = Math.exp(-(dy * dy) / 42) * wave * (layer === 0 ? 0.14 : 0.22);
        if (a > 0.03) {
          ctx.fillStyle = `rgba(218, 232, 240, ${a.toFixed(2)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  const tex = makeCrispTexture(canvas);
  horizonTexCache.set(key, tex);
  return tex;
}

/** Crisp pixel-art villa facade texture (cream stucco walls + dark-framed windows) so Sơn Trà villas never look black. */
function getVillaFacadeTexture(): THREE.CanvasTexture {
  const key = 'sontra-villa-facade-v1';
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(24, 16);
  ctx.fillStyle = '#f2eadc';
  ctx.fillRect(0, 0, 24, 16);
  // Subtle roof eave shadow & floor band
  ctx.fillStyle = '#d9cebc';
  ctx.fillRect(0, 0, 24, 2);
  ctx.fillRect(0, 8, 24, 1);
  // Stone plinth base
  ctx.fillStyle = '#bdb5a6';
  ctx.fillRect(0, 14, 24, 2);
  // Upper & lower framed windows
  for (const wx of [3, 10, 17]) {
    ctx.fillStyle = '#5c7282';
    ctx.fillRect(wx, 4, 4, 3);
    ctx.fillStyle = '#8faec2';
    ctx.fillRect(wx, 4, 2, 1);
    ctx.fillStyle = '#5c7282';
    ctx.fillRect(wx, 10, 4, 3);
  }
  const tex = makeCrispTexture(canvas);
  horizonTexCache.set(key, tex);
  return tex;
}

/** Subtle ribbed concrete pixel-art texture for Cầu Trần Thị Lý sail pylon & deck. */
function getBridgeConcreteTexture(): THREE.CanvasTexture {
  const key = 'bridge-concrete-v1';
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 64);
  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(0, 0, 16, 64);
  // Subtle architectural formwork seams
  for (let y = 0; y < 64; y += 8) {
    ctx.fillStyle = '#d0d9e2';
    ctx.fillRect(0, y, 16, 1);
  }
  // Vertical central spine highlight & edge chamfer shadow
  ctx.fillStyle = '#f5f8fb';
  ctx.fillRect(6, 0, 4, 64);
  ctx.fillStyle = '#c5d0dc';
  ctx.fillRect(0, 0, 2, 64);
  ctx.fillRect(14, 0, 2, 64);
  const tex = makeCrispTexture(canvas);
  tex.wrapT = THREE.RepeatWrapping;
  horizonTexCache.set(key, tex);
  return tex;
}

/** Recognizable white Lady Buddha statue (Tượng Quan Thế Âm) on a lotus pedestal. */
function getLadyBuddhaSpriteTexture(): THREE.CanvasTexture {
  const key = 'sontra-lady-buddha-v2';
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(20, 44);
  const px = (x: number, y: number, c: string, w = 1, h = 1) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };

  // Lotus pedestal base
  px(4, 38, '#cfd8e0', 12, 4);
  px(5, 36, '#e2e8ed', 10, 2);
  px(6, 35, '#f2f5f7', 8, 1);
  px(3, 42, '#9ca8b3', 14, 2);
  // Flowing white robes
  px(6, 22, '#e8eef2', 8, 13);
  px(7, 17, '#f5f8fa', 6, 18);
  px(8, 15, '#ffffff', 4, 20);
  // Subtle robe fold shading
  px(6, 26, '#cfd9e2', 1, 9);
  px(13, 25, '#cfd9e2', 1, 10);
  px(11, 21, '#dce4ec', 1, 13);
  // Shoulders & folded hands holding nectar vase
  px(6, 15, '#eef3f7', 8, 4);
  px(8, 18, '#d4dfe8', 4, 2);
  // Head, halo & tall crown veil
  px(7, 7, '#dce5ed', 6, 7);
  px(8, 8, '#ffffff', 4, 6);
  px(9, 4, '#f7fafc', 2, 4);
  px(8, 6, '#eef3f7', 4, 2);

  const tex = makeCrispTexture(canvas);
  horizonTexCache.set(key, tex);
  return tex;
}

/** Soft misty valley ribbon for Sơn Trà & Ngũ Hành Sơn. */
function getValleyMistTexture(): THREE.CanvasTexture {
  const key = 'horizon-valley-mist-v1';
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(160, 28);
  for (let x = 0; x < 160; x++) {
    const u = x / 159;
    const edge = Math.sin(u * Math.PI);
    const wave = 0.65 + 0.35 * Math.sin(u * 14.0) * Math.cos(u * 6.0);
    for (let y = 0; y < 28; y++) {
      const v = y / 27;
      const band = Math.exp(-Math.pow((v - 0.55) / 0.28, 2));
      const a = Math.max(0, Math.min(0.65, edge * wave * band * 0.62));
      if (a > 0.04) {
        ctx.fillStyle = `rgba(232, 240, 248, ${a.toFixed(2)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const tex = makeCrispTexture(canvas);
  horizonTexCache.set(key, tex);
  return tex;
}

/** Fluffy pixel summit cloud hugging mountain peaks. */
function getPeakCloudTexture(): THREE.CanvasTexture {
  const key = 'horizon-peak-cloud-v1';
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(96, 20);
  const drawPuff = (cx: number, cy: number, rx: number, ry: number, col: string) => {
    ctx.fillStyle = col;
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (x < 0 || x >= 96 || y < 0 || y >= 20) continue;
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) ctx.fillRect(x, y, 1, 1);
      }
    }
  };
  drawPuff(26, 12, 16, 4.5, 'rgba(218, 228, 240, 0.55)');
  drawPuff(48, 10, 24, 6, 'rgba(240, 246, 252, 0.68)');
  drawPuff(68, 12, 15, 4.2, 'rgba(222, 232, 244, 0.52)');
  drawPuff(46, 8, 15, 3.6, 'rgba(255, 255, 255, 0.72)');

  const tex = makeCrispTexture(canvas);
  horizonTexCache.set(key, tex);
  return tex;
}

/** Light, hazy pale blue-gray far western mountain range (Bà Nà direction). */
function getBaNaMountainTexture(layer: 0 | 1): THREE.CanvasTexture {
  const key = `bana-range-${layer}-v2`;
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const w = 360;
  const h = 96;
  const { canvas, ctx } = createPixelCanvas(w, h);
  const pal =
    layer === 0
      ? { crest: '#9eb6ca', mid: '#8fa9be', low: '#829db4' }
      : { crest: '#b4c8d8', mid: '#a7bdd0', low: '#9ab2c6' };

  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    const fade = Math.min(1, u / 0.10, (1 - u) / 0.10);
    // Natural undulating distant Trường Sơn / Bà Nà ridgeline (not a dark dome)
    const r =
      (0.24 +
        0.16 * Math.sin(u * Math.PI * 2.5 + layer * 1.1) +
        0.11 * Math.cos(u * Math.PI * 6.2 - layer * 0.8) +
        0.06 * Math.sin(u * 27.0 + layer * 2.5) +
        0.025 * Math.cos(u * 49.0)) *
      fade;
    const ridgeY = Math.floor(h - Math.max(0.02, Math.min(0.74, r)) * (h - 8));
    for (let y = ridgeY; y < h; y++) {
      const d = (y - ridgeY) / Math.max(1, h - ridgeY);
      const n = hash2(Math.floor(x / 4), Math.floor(y / 3), 55 + layer * 17);
      if (y - ridgeY <= 2) ctx.fillStyle = pal.crest;
      else if (d < 0.45) ctx.fillStyle = n > 0.42 ? pal.crest : pal.mid;
      else ctx.fillStyle = n > 0.52 ? pal.mid : pal.low;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = makeCrispTexture(canvas);
  horizonTexCache.set(key, tex);
  return tex;
}

/** Ngũ Hành Sơn (Marble Mountains) — 5 distinct jagged pale limestone karst peaks with green patches & pagoda hints. */
function getMarbleMountainsTexture(layer: 0 | 1): THREE.CanvasTexture {
  const key = `marble-mtns-${layer}-v3`;
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const w = 320;
  const h = 112;
  const { canvas, ctx } = createPixelCanvas(w, h);
  const pal =
    layer === 0
      ? {
          rockHi: '#c8d4dc',
          rockMid: '#aebec9',
          rockShade: '#8fa3b1',
          vegHi: '#749488',
          vegDeep: '#5d7e73',
          roof: '#cc7f58',
        }
      : {
          rockHi: '#cedbe3',
          rockMid: '#bacad5',
          rockShade: '#a4b7c4',
          vegHi: '#8ba7a4',
          vegDeep: '#7b9896',
          roof: '#c48f75',
        };

  // Five distinct asymmetric karst outcrops (different heights, widths, shoulder profiles — never identical bells)
  const peaks: Array<{ u: number; h: number; wL: number; wR: number; flat: number; seed: number }> =
    layer === 0
      ? [
          { u: 0.18, h: 0.44, wL: 0.042, wR: 0.056, flat: 0.85, seed: 11 }, // Kim Sơn (slender spire)
          { u: 0.33, h: 0.66, wL: 0.072, wR: 0.048, flat: 0.72, seed: 23 }, // Hỏa Sơn (twin-shouldered)
          { u: 0.51, h: 0.88, wL: 0.088, wR: 0.078, flat: 0.78, seed: 37 }, // Thủy Sơn (broadest, tallest)
          { u: 0.67, h: 0.52, wL: 0.036, wR: 0.044, flat: 0.92, seed: 51 }, // Mộc Sơn (sharp white limestone tooth)
          { u: 0.80, h: 0.38, wL: 0.068, wR: 0.062, flat: 0.62, seed: 67 }, // Thổ Sơn (low flat-topped ridge)
        ]
      : [
          { u: 0.24, h: 0.34, wL: 0.08, wR: 0.07, flat: 0.75, seed: 13 },
          { u: 0.45, h: 0.50, wL: 0.09, wR: 0.08, flat: 0.70, seed: 29 },
          { u: 0.63, h: 0.40, wL: 0.07, wR: 0.09, flat: 0.74, seed: 43 },
          { u: 0.84, h: 0.28, wL: 0.08, wR: 0.06, flat: 0.68, seed: 59 },
        ];

  const ridgeYs = new Int32Array(w);
  ridgeYs.fill(h);

  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    let peakH = 0;
    let activeSeed = 11;
    for (const pk of peaks) {
      const sideW = u < pk.u ? pk.wL : pk.wR;
      const d = Math.abs(u - pk.u) / sideW;
      if (d > 2.4) continue;
      // Stepped jagged limestone silhouette
      const raw = pk.h * Math.pow(Math.max(0, 1 - Math.pow(d * 0.72, 1.35)), pk.flat);
      const shoulder =
        pk.seed === 23
          ? 0.46 * Math.exp(-Math.pow((u - (pk.u - 0.046)) / 0.028, 2))
          : pk.seed === 37
            ? 0.62 * Math.exp(-Math.pow((u - (pk.u + 0.055)) / 0.034, 2))
            : 0;
      const crag =
        (0.042 * Math.sin(u * 92.0 + pk.seed) + 0.024 * Math.cos(u * 165.0 - pk.seed)) *
        Math.max(0, 1 - d * 0.65);
      const val = Math.max(raw, shoulder) + crag;
      if (val > peakH) {
        peakH = val;
        activeSeed = pk.seed;
      }
    }
    if (peakH < 0.045) continue;
    const ridgeY = Math.floor(h - Math.min(0.93, peakH) * (h - 8));
    ridgeYs[x] = ridgeY;

    for (let y = ridgeY; y < h; y++) {
      const depth = (y - ridgeY) / Math.max(1, h - ridgeY);
      const cx = Math.floor(x / 3);
      const cy = Math.floor(y / 3);
      const n = hash2(cx, cy, 91 + activeSeed + layer * 13);
      const vStreak = hash2(Math.floor(x / 2), Math.floor(y / 7), activeSeed + 5);

      // Green karst scrub clinging to crests and stepped ledges; exposed pale gray-white cliff faces below
      const isVeg =
        (depth < 0.24 && n > 0.34) ||
        (depth >= 0.24 && depth < 0.78 && n > 0.66 && vStreak > 0.38);

      if (isVeg) {
        ctx.fillStyle = n > 0.76 ? pal.vegHi : pal.vegDeep;
      } else if (vStreak > 0.64 || (y - ridgeY <= 3 && n > 0.4)) {
        ctx.fillStyle = pal.rockHi;
      } else if (vStreak < 0.26) {
        ctx.fillStyle = pal.rockShade;
      } else {
        ctx.fillStyle = pal.rockMid;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Subtle hint of tiny terraced pagoda roofs on Thủy Sơn (peak 3) & Hỏa Sơn (peak 2)
  if (layer === 0) {
    const drawMiniPagoda = (px: number, offsetY: number, pw: number) => {
      const ry = ridgeYs[px];
      if (ry >= h - 10) return;
      const py = ry + offsetY;
      ctx.fillStyle = '#dde4e8';
      ctx.fillRect(px - Math.floor(pw / 2), py, pw, 2);
      ctx.fillStyle = pal.roof;
      ctx.fillRect(px - Math.floor(pw / 2) - 1, py - 1, pw + 2, 1);
      ctx.fillRect(px - Math.floor(pw / 2), py - 2, pw, 1);
    };
    drawMiniPagoda(Math.floor(w * 0.50), 10, 6);
    drawMiniPagoda(Math.floor(w * 0.56), 18, 5);
    drawMiniPagoda(Math.floor(w * 0.34), 12, 4);
  }

  // Soft misty veil hugging the base of the 5 peaks
  for (let y = Math.floor(h * 0.68); y < h; y++) {
    const t = (y - h * 0.68) / (h * 0.32);
    for (let x = 0; x < w; x++) {
      if (ridgeYs[x] >= h) continue;
      if (y >= ridgeYs[x]) {
        const wave = 0.7 + 0.3 * Math.sin(x * 0.08 + layer * 2.1);
        const a = Math.min(0.62, t * t * 0.58 * wave);
        if (a > 0.04) {
          ctx.fillStyle = `rgba(210, 224, 236, ${a.toFixed(2)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  const tex = makeCrispTexture(canvas);
  horizonTexCache.set(key, tex);
  return tex;
}

/** Tiled pixel-art urban street-grid ground atlas replacing the empty flat green surface. */
function getUrbanGridGroundTexture(): THREE.CanvasTexture {
  const key = 'danang-urban-ground-v1';
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const size = 128;
  const { canvas, ctx } = createPixelCanvas(size, size);

  // Warm muted urban concrete / courtyard base
  ctx.fillStyle = '#c4beb2';
  ctx.fillRect(0, 0, size, size);

  // Subtle house plot variation inside blocks
  const blockColors = ['#b9b3a6', '#ccc5b8', '#b4b8b0', '#c7bfb0'];
  for (let by = 0; by < 4; by++) {
    for (let bx = 0; bx < 4; bx++) {
      const x0 = bx * 32 + 5;
      const y0 = by * 32 + 5;
      ctx.fillStyle = blockColors[(bx + by * 3) % blockColors.length];
      ctx.fillRect(x0, y0, 22, 22);
      // Small green pocket park on selected blocks
      if ((bx === 1 && by === 2) || (bx === 3 && by === 0)) {
        ctx.fillStyle = '#6e8c5e';
        ctx.fillRect(x0 + 3, y0 + 3, 16, 16);
        ctx.fillStyle = '#5a784c';
        ctx.fillRect(x0 + 6, y0 + 5, 6, 5);
        ctx.fillRect(x0 + 11, y0 + 11, 5, 5);
      } else {
        // Tiny internal lane
        ctx.fillStyle = '#8b8e91';
        ctx.fillRect(x0, y0 + 10, 22, 2);
      }
    }
  }

  // Main asphalt street grid
  ctx.fillStyle = '#6c727a';
  for (let i = 0; i < 4; i++) {
    const p = i * 32;
    ctx.fillRect(p, 0, 5, size);
    ctx.fillRect(0, p, size, 5);
  }
  // Subtle sidewalk edges
  ctx.fillStyle = '#aba69c';
  for (let i = 0; i < 4; i++) {
    const p = i * 32;
    ctx.fillRect(p + 5, 0, 1, size);
    ctx.fillRect(0, p + 5, size, 1);
  }

  const tex = makeCrispTexture(canvas, 1, 1);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  horizonTexCache.set(key, tex);
  return tex;
}

/** Compact pixel facade atlas (4 Vietnamese nhà ống palettes) for instanced tube-houses. */
export function getTubeHouseAtlas(kind: 'day' | 'night'): THREE.CanvasTexture {
  const key = `nha-ong-atlas-${kind}-v1`;
  const existing = horizonTexCache.get(key);
  if (existing) return existing;

  const pw = 32;
  const ph = 64;
  const { canvas, ctx } = createPixelCanvas(pw * 4, ph);

  const pals = [
    { wall: '#e8e0cf', band: '#d4cab6', win: '#5b6f80' }, // warm cream
    { wall: '#e8d8a8', band: '#d1bf8c', win: '#5a6b78' }, // pale yellow
    { wall: '#e3c7b8', band: '#ccb0a1', win: '#5f6f7d' }, // dusty coral-peach
    { wall: '#dce2e6', band: '#c4cdd4', win: '#5c7285' }, // cool white-gray
  ];

  for (let p = 0; p < 4; p++) {
    const ox = p * pw;
    const pal = pals[p];
    ctx.fillStyle = kind === 'day' ? pal.wall : '#000000';
    ctx.fillRect(ox, 0, pw, ph);

    for (let fl = 0; fl < 8; fl++) {
      const fy = fl * 8;
      if (kind === 'day') {
        ctx.fillStyle = pal.band;
        ctx.fillRect(ox, fy, pw, 2);
      }
      for (let col = 0; col < 4; col++) {
        const cx = ox + col * 8;
        if (kind === 'day') {
          ctx.fillStyle = pal.win;
          ctx.fillRect(cx + 2, fy + 3, 4, 3);
        } else {
          const r = hash2(col + p * 7, fl, 31 + p * 11);
          if (r > 0.74) {
            ctx.fillStyle = r > 0.91 ? '#a8d0ff' : '#ffd285';
            ctx.fillRect(cx + 2, fy + 3, 4, 3);
          }
        }
      }
    }
  }

  const tex = makeCrispTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  horizonTexCache.set(key, tex);
  return tex;
}

// ============================================================================
// Shaders (Ridge Rim Light, Tube-House Haze, Hàn River Reflections, Mist Ring)
// ============================================================================

function applyRidgeRimShader(
  mat: THREE.MeshBasicMaterial,
  duskUniform: { value: number },
  nightUniform: { value: number },
  duskWeight: number,
  moonWeight: number,
  cacheKey: string,
) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRidgeDusk = duskUniform;
    shader.uniforms.uRidgeNight = nightUniform;
    shader.uniforms.uDuskRimW = { value: duskWeight };
    shader.uniforms.uMoonRimW = { value: moonWeight };
    shader.fragmentShader =
      `uniform float uRidgeDusk;\nuniform float uRidgeNight;\nuniform float uDuskRimW;\nuniform float uMoonRimW;\n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        #ifdef USE_MAP
          if ((uRidgeDusk > 0.005 || uRidgeNight > 0.15) && diffuseColor.a >= 0.35) {
            float aUp1 = vMapUv.y + 0.022 <= 1.0 ? texture2D(map, vMapUv + vec2(0.0, 0.022)).a : 0.0;
            float aUp2 = vMapUv.y + 0.048 <= 1.0 ? texture2D(map, vMapUv + vec2(0.0, 0.048)).a : 0.0;
            float sharpRim = 1.0 - step(0.35, aUp1);
            float softRim = (1.0 - step(0.35, aUp2)) * 0.4;
            float rimMask = max(sharpRim, softRim);
            if (uRidgeDusk > 0.005) {
              vec3 duskRimCol = mix(vec3(1.0, 0.56, 0.40), vec3(1.0, 0.80, 0.54), sharpRim);
              diffuseColor.rgb = mix(diffuseColor.rgb, duskRimCol, clamp(rimMask * uRidgeDusk * uDuskRimW, 0.0, 0.88));
            }
            if (uRidgeNight > 0.15 && uMoonRimW > 0.01) {
              float mAmt = smoothstep(0.25, 0.85, uRidgeNight) * (1.0 - uRidgeDusk * 0.7);
              vec3 moonRimCol = vec3(0.56, 0.74, 0.98);
              diffuseColor.rgb = mix(diffuseColor.rgb, moonRimCol, clamp(rimMask * mAmt * uMoonRimW, 0.0, 0.62));
            }
          }
        #endif
        `,
      );
  };
  mat.customProgramCacheKey = () => cacheKey;
}

export function applyTubeHouseShader(
  mat: THREE.MeshStandardMaterial,
  dayTex: THREE.Texture,
  nightTex: THREE.Texture,
  nightUniform: { value: number },
  duskUniform: { value: number },
  hazeUniform: { value: THREE.Color },
  /** Stretches the texture/window/haze distance ramps; > 1 for houses nearer than the far layer. */
  distScale = 1,
) {
  const f = (v: number) => (v * distScale).toFixed(1);
  mat.fog = false;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uThDay = { value: dayTex };
    shader.uniforms.uThNight = { value: nightTex };
    shader.uniforms.uThNightF = nightUniform;
    shader.uniforms.uThDuskF = duskUniform;
    shader.uniforms.uThHaze = hazeUniform;

    shader.vertexShader =
      `attribute vec4 aHouseStyle;\nvarying vec4 vHouseStyle;\nvarying vec3 vLocalBox;\nvarying vec3 vWorldP;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vHouseStyle = aHouseStyle;
        vLocalBox = position + 0.5;
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vWorldP = wp.xyz;
        `,
      );

    shader.fragmentShader =
      `uniform sampler2D uThDay;\nuniform sampler2D uThNight;\nuniform float uThNightF;\nuniform float uThDuskF;\nuniform vec3 uThHaze;\nvarying vec4 vHouseStyle;\nvarying vec3 vLocalBox;\nvarying vec3 vWorldP;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // vHouseStyle: x = palette (0..3), y = seed, z = repeatY, w = flatRoofTone (0..1)
        float isRoof = step(0.98, vLocalBox.y);
        float wallU = abs(vLocalBox.x - 0.5) > abs(vLocalBox.z - 0.5) ? vLocalBox.z : vLocalBox.x;
        float pIdx = clamp(floor(vHouseStyle.x + 0.5), 0.0, 3.0);
        float atlasU = (pIdx + clamp(fract(wallU + vHouseStyle.y * 0.25), 0.03, 0.97)) * 0.25;
        float atlasV = fract(vLocalBox.y * vHouseStyle.z);

        float camDist = length(cameraPosition - vWorldP);
        float texKeep = 1.0 - smoothstep(${f(78)}, ${f(128)}, camDist);

        vec3 texCol = texture2D(uThDay, vec2(atlasU, atlasV)).rgb;
        vec3 flatCol = pIdx < 0.5
          ? vec3(0.84, 0.81, 0.75)
          : (pIdx < 1.5 ? vec3(0.85, 0.80, 0.66) : (pIdx < 2.5 ? vec3(0.83, 0.74, 0.70) : vec3(0.81, 0.84, 0.87)));
        vec3 wallDay = mix(flatCol, texCol, texKeep);
        vec3 roofCol = mix(vec3(0.56, 0.58, 0.60), vec3(0.68, 0.36, 0.28), step(0.58, vHouseStyle.w));
        vec3 dayC = mix(wallDay, roofCol, isRoof);

        vec3 nightC = dayC * vec3(0.24, 0.28, 0.42);
        vec3 baseC = mix(dayC, nightC, clamp(uThNightF * 0.88 + uThDuskF * 0.35, 0.0, 0.92));

        // Progressive atmospheric haze matching mountain & horizon palette
        float haze = clamp((camDist - ${f(52)}) / ${f(118)}, 0.06, 0.84);
        vec3 hazeTarget = mix(uThHaze, vec3(0.74, 0.83, 0.93), 0.18 * (1.0 - uThNightF));
        diffuseColor.rgb = mix(baseC, hazeTarget, haze);
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        float isRoofE = step(0.98, vLocalBox.y);
        float glowAmt = clamp(uThNightF + uThDuskF * 0.6, 0.0, 1.0);
        if (isRoofE < 0.5 && glowAmt > 0.05) {
          float wallUE = abs(vLocalBox.x - 0.5) > abs(vLocalBox.z - 0.5) ? vLocalBox.z : vLocalBox.x;
          float pIdxE = clamp(floor(vHouseStyle.x + 0.5), 0.0, 3.0);
          float atlasUE = (pIdxE + clamp(fract(wallUE + vHouseStyle.y * 0.25), 0.03, 0.97)) * 0.25;
          float atlasVE = fract(vLocalBox.y * vHouseStyle.z);
          float camDistE = length(cameraPosition - vWorldP);
          float fadeE = 1.0 - smoothstep(${f(95)}, ${f(158)}, camDistE);
          vec3 winE = texture2D(uThNight, vec2(atlasUE, atlasVE)).rgb;
          totalEmissiveRadiance += winE * glowAmt * fadeE * 0.82;
        }
        `,
      );
  };
  mat.customProgramCacheKey = () => 'danang-tube-house-v1';
}

function createHanRiverMaterial(
  bridgeX: number,
  timeUniform: { value: number },
  nightUniform: { value: number },
  duskUniform: { value: number },
  hazeUniform: { value: THREE.Color },
  bridgeColorUniform: { value: THREE.Color },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: timeUniform,
      uNight: nightUniform,
      uDusk: duskUniform,
      uHaze: hazeUniform,
      uBridgeCol: bridgeColorUniform,
      uBridgeX: { value: bridgeX },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      uniform float uDusk;
      uniform vec3 uHaze;
      uniform vec3 uBridgeCol;
      uniform float uBridgeX;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        // Quantized pixel ripple coordinates
        vec2 px = floor(vWorldPos.xz * 2.0) / 2.0;
        float ripple = sin(px.x * 0.55 + uTime * 1.1) * cos(px.y * 1.4 - uTime * 0.85);
        float bankEdge = min(vUv.y, 1.0 - vUv.y);
        float bankShade = smoothstep(0.0, 0.14, bankEdge);

        vec3 dayCol = mix(vec3(0.42, 0.62, 0.74), vec3(0.62, 0.78, 0.88), 0.5 + ripple * 0.28);
        vec3 duskCol = mix(vec3(0.36, 0.30, 0.50), vec3(0.92, 0.56, 0.48), 0.42 + ripple * 0.25);
        vec3 nightCol = mix(vec3(0.07, 0.13, 0.24), vec3(0.14, 0.22, 0.36), 0.5 + ripple * 0.25);

        vec3 col = mix(dayCol, nightCol, uNight);
        col = mix(col, duskCol, uDusk * 0.75);
        col *= 0.82 + 0.18 * bankShade;

        // Soft colored bridge light reflections shimmering on the Hàn River at dusk/night
        float nightVis = clamp(uNight + uDusk * 0.6, 0.0, 1.0);
        if (nightVis > 0.05) {
          float dx = abs(vWorldPos.x - uBridgeX);
          float reflSpread = exp(-dx * dx / 95.0);
          float coreBand = exp(-dx * dx / 18.0);
          float shimmer = 0.55 + 0.45 * sin(px.y * 2.8 + uTime * 2.1 + sin(px.x * 0.8));
          vec3 warmCityRefl = vec3(1.0, 0.74, 0.40) * (1.0 - smoothstep(0.0, 0.22, bankEdge)) * 0.28;
          vec3 bridgeRefl = mix(vec3(0.45, 0.78, 1.0), uBridgeCol, 0.72) * (reflSpread * 0.38 + coreBand * 0.65) * shimmer;
          col += (bridgeRefl + warmCityRefl * shimmer) * nightVis;
        }

        float camDist = length(cameraPosition - vWorldPos);
        float haze = smoothstep(68.0, 178.0, camDist);
        col = mix(col, uHaze, haze * 0.78);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

// ============================================================================
// Main Builder: buildFarHorizonRig
// ============================================================================

export function buildFarHorizonRig(
  curveOffsetFn: (x: number) => number,
  textures: ProceduralTextureSet,
): FarHorizonRig {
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

  const timeUniform = { value: 0.0 };
  const nightUniform = { value: 0.1 };
  const duskUniform = { value: 0.0 };
  const hazeUniform = { value: new THREE.Color('#eb9e65') };
  const bridgeColorUniform = { value: new THREE.Color('#ff88cc') };
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  // ==========================================================================
  // 0. 360° SEAMLESS HORIZON RING & BASE SKIRTS (ZERO VOID ON ANY COMPASS SIDE)
  // ==========================================================================

  // 0a. Distant open-sea extension skirt (EAST +Z, wrapping NE/SE inside sky dome)
  const seaSkirtMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uDeep: { value: new THREE.Color('#114975') },
        uHaze: hazeUniform,
      },
      vertexShader: `
        varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uDeep;
        uniform vec3 uHaze;
        varying vec3 vWp;
        void main() {
          float dist = length(vWp.xz);
          float t = smoothstep(82.0, 198.0, dist);
          // Slightly darker sea band near the rim so the sea-meets-sky horizon line stays crisp
          vec3 horizonSea = mix(uDeep * vec3(0.86, 0.90, 0.96), uHaze, t * 0.58);
          gl_FragColor = vec4(horizonSea, 1.0);
        }
      `,
      depthWrite: true,
    }),
  );
  const seaSkirtGeo = trackGeo(new THREE.CircleGeometry(206, 40));
  seaSkirtGeo.rotateX(-Math.PI / 2);
  const seaSkirt = new THREE.Mesh(seaSkirtGeo, seaSkirtMat);
  // Placed well below oceanMesh max wave troughs (y >= -0.12) so zero dark navy polygons ever poke through
  seaSkirt.position.set(0, -0.68, 12);
  group.add(seaSkirt);

  // 0b. Urban street-grid inland ground replacing the flat green expanse behind shop-houses
  const urbanGroundTex = getUrbanGridGroundTexture();
  const urbanGroundMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: urbanGroundTex },
        uHaze: hazeUniform,
        uNight: nightUniform,
        uDusk: duskUniform,
      },
      vertexShader: `
        varying vec3 vWp;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uHaze;
        uniform float uNight;
        uniform float uDusk;
        varying vec3 vWp;
        void main() {
          vec2 uv = vWp.xz * 0.042;
          vec3 base = texture2D(uMap, uv).rgb;
          vec3 nightTint = base * vec3(0.22, 0.26, 0.38);
          vec3 col = mix(base, nightTint, clamp(uNight * 0.9 + uDusk * 0.3, 0.0, 0.94));
          // Subtle warm street-grid glow from far west city districts at night
          float dist = length(cameraPosition - vWp);
          float haze = smoothstep(54.0, 175.0, dist);
          col = mix(col, uHaze, haze * 0.92);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  // Keep the backdrop below the straight lawn, and level with it west of the lawn
  // where the southern road overlaps the backdrop.
  for (const [from, to, segments, height] of [
    [-178, -76, 13, 0.22],
    [-76, 24, 13, 0.10],
    [24, 108, 10, 0.24],
  ]) {
    const urbanGroundGeo = trackGeo(createCurvedRibbon(
      from, to, segments, -42.2, -196.0, height,
      (x) => x > 24 ? curveOffsetFn(x) : getSouthCoastCurveZ(x),
    ));
    group.add(new THREE.Mesh(urbanGroundGeo, urbanGroundMat));
  }

  // 0c. 360° Horizon atmospheric mist cylinder (hides all seam lines + adds warm west city glow at night)
  const horizonRingMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uHaze: hazeUniform,
        uNight: nightUniform,
        uDusk: duskUniform,
      },
      vertexShader: `
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uHaze;
        uniform float uNight;
        uniform float uDusk;
        varying vec3 vLocal;
        void main() {
          float hNorm = clamp((vLocal.y + 3.0) / 22.0, 0.0, 1.0);
          vec2 dirXZ = normalize(vLocal.xz);
          // Keep the eastern (+Z) sea horizon crisp by lowering mist cylinder opacity over open sea
          float eastWeight = clamp(dirXZ.y, 0.0, 1.0);
          float alpha = (1.0 - smoothstep(0.10, 0.86, hNorm)) * (1.0 - pow(eastWeight, 1.2) * 0.78);
          vec3 col = uHaze;
          // Warm amber city glow along the WESTERN (-Z) horizon at night (behind Bà Nà silhouette)
          float westWeight = clamp(-dirXZ.y, 0.0, 1.0);
          float cityGlow = pow(westWeight, 1.6) * smoothstep(0.2, 0.9, uNight) * (1.0 - smoothstep(0.15, 0.85, hNorm));
          col += vec3(0.52, 0.30, 0.14) * cityGlow * 0.65;
          gl_FragColor = vec4(col, alpha * 0.78);
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    }),
  );
  const horizonRingGeo = trackGeo(new THREE.CylinderGeometry(196, 196, 22, 48, 1, true));
  // Keep the western mist behind the avenue stub rather than across the intersection.
  const mistPositions = horizonRingGeo.attributes.position;
  for (let i = 0; i < mistPositions.count; i++) {
    const z = mistPositions.getZ(i);
    if (z < 0) mistPositions.setZ(i, z * 1.46);
  }
  const horizonRing = new THREE.Mesh(horizonRingGeo, horizonRingMat);
  horizonRing.position.set(0, 8.0, 0);
  group.add(horizonRing);

  // ==========================================================================
  // 1. NORTH (+X): MASSIVE SƠN TRÀ PENINSULA, MŨI NGHÊ, LADY BUDDHA & LINH ỨNG
  // ==========================================================================
  const sonTraGroup = new THREE.Group();
  group.add(sonTraGroup);

  interface RidgeLayerEntry {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    dayColor: THREE.Color;
    nightColor: THREE.Color;
    baseX: number;
    baseZ: number;
    parallax: number;
    hazeWeight: number;
    lowKeep: boolean;
  }

  const sonTraLayers: RidgeLayerEntry[] = [];
  const sonTraConfigs: Array<{
    key: 0 | 1 | 2 | 'tip';
    x: number;
    z: number;
    w: number;
    h: number;
    rotY: number;
    curve: number;
    dayHex: string;
    nightHex: string;
    parallax: number;
    hazeWeight: number;
    duskRim: number;
    moonRim: number;
    lowKeep: boolean;
  }> = [
    {
      key: 0,
      x: 108,
      z: 18,
      w: 172,
      h: 22.0,
      rotY: -1.26,
      curve: 12,
      dayHex: '#ffffff',
      nightHex: '#13213d',
      parallax: 0.025,
      hazeWeight: 0.12,
      duskRim: 0.42,
      moonRim: 0.34,
      lowKeep: true,
    },
    {
      key: 1,
      x: 128,
      z: 18,
      w: 196,
      h: 30.0,
      rotY: -1.28,
      curve: 15,
      dayHex: '#eef5f6',
      nightHex: '#101d38',
      parallax: 0.05,
      hazeWeight: 0.24,
      duskRim: 0.64,
      moonRim: 0.48,
      lowKeep: true,
    },
    {
      key: 2,
      x: 150,
      z: 24,
      w: 216,
      h: 35.0,
      rotY: -1.30,
      curve: 18,
      dayHex: '#ddeaf0',
      nightHex: '#122242',
      parallax: 0.08,
      hazeWeight: 0.38,
      duskRim: 0.80,
      moonRim: 0.54,
      lowKeep: false,
    },
    {
      // Narrower northeast peninsula neck extending out into the sea toward Mũi Nghê
      key: 'tip',
      x: 120,
      z: 108,
      w: 106,
      h: 13.0,
      rotY: -0.68,
      curve: 6,
      dayHex: '#d5e4ec',
      nightHex: '#152546',
      parallax: 0.055,
      hazeWeight: 0.48,
      duskRim: 0.65,
      moonRim: 0.42,
      lowKeep: true,
    },
  ];

  for (const cfg of sonTraConfigs) {
    const tex = getSonTraTexture(cfg.key);
    const geo = trackGeo(new THREE.PlaneGeometry(cfg.w, cfg.h, 14, 1));
    geo.translate(0, cfg.h * 0.48, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const norm = pos.getX(i) / (cfg.w * 0.5);
      pos.setZ(i, -norm * norm * cfg.curve);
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
    applyRidgeRimShader(
      mat,
      duskUniform,
      nightUniform,
      cfg.duskRim,
      cfg.moonRim,
      `sontra-mass-rim-${cfg.key}-v2`,
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cfg.x, -1.0, cfg.z);
    mesh.rotation.y = cfg.rotY;
    sonTraGroup.add(mesh);
    sonTraLayers.push({
      mesh,
      mat,
      dayColor: new THREE.Color(cfg.dayHex),
      nightColor: new THREE.Color(cfg.nightHex),
      baseX: cfg.x,
      baseZ: cfg.z,
      parallax: cfg.parallax,
      hazeWeight: cfg.hazeWeight,
      lowKeep: cfg.lowKeep,
    });
  }

  // Valley mist & sea-edge mist ribbons around Sơn Trà
  const mistTex = getValleyMistTexture();
  const valleyMistMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  const valleyMistMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(156, 7.5)), valleyMistMat);
  valleyMistMesh.position.set(116, 6.2, 26);
  valleyMistMesh.rotation.y = -1.25;
  const seaMistMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(142, 4.4)), valleyMistMat);
  seaMistMesh.position.set(100, 1.4, 32);
  seaMistMesh.rotation.y = -1.22;
  sonTraGroup.add(valleyMistMesh, seaMistMesh);

  // Summit clouds hugging Sơn Trà peaks (hidden on Low quality)
  const peakCloudTex = getPeakCloudTexture();
  const peakCloudMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: peakCloudTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  const summitClouds: Array<{ mesh: THREE.Mesh; baseZ: number; phase: number }> = [];
  for (const [cx, cy, cz, sc, ph] of [
    [106, 15.8, 12, 1.1, 0.3],
    [124, 22.8, 26, 1.45, 2.0],
    [136, 26.5, 44, 1.3, 3.8],
    [118, 17.2, 54, 1.0, 5.1],
  ]) {
    const cm = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(34, 7.2)), peakCloudMat);
    cm.position.set(cx, cy, cz);
    cm.scale.setScalar(sc);
    sonTraGroup.add(cm);
    summitClouds.push({ mesh: cm, baseZ: cz, phase: ph });
  }

  // White Lady Buddha statue (Tượng Quan Thế Âm) — ~2x larger so she reads clearly from the beach
  const buddhaMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getLadyBuddhaSpriteTexture(),
      color: '#ffffff',
      transparent: true,
      alphaTest: 0.15,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    }),
  );
  const buddhaMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.0, 10.8)), buddhaMat);
  buddhaMesh.position.set(95.5, 8.2, 27.5);
  sonTraGroup.add(buddhaMesh);

  // Linh Ứng Pagoda complex (~2x larger, MeshBasicMaterial tinted by time-of-day so zero pitch-black backfaces)
  const pagWallParts: THREE.BufferGeometry[] = [];
  const pagRoofParts: THREE.BufferGeometry[] = [];
  const addBox = (arr: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    arr.push(b);
  };
  const addRoof = (arr: THREE.BufferGeometry[], r: number, h: number, x: number, y: number, z: number, sx = 1, sz = 1) => {
    const c = new THREE.ConeGeometry(r, h, 4);
    c.rotateY(Math.PI / 4);
    c.scale(sx, 1, sz);
    c.translate(x, y, z);
    arr.push(c);
  };
  // Terraced courtyard platform beneath statue & main hall (well forward of curved mountain plane)
  addBox(pagWallParts, 8.2, 1.3, 19.5, 95.0, 2.2, 27.5);
  // Main sanctuary hall (north of statue)
  addBox(pagWallParts, 5.2, 2.4, 7.6, 94.2, 4.0, 21.6);
  addRoof(pagRoofParts, 4.8, 1.65, 94.2, 5.9, 21.6, 0.85, 1.25);
  addRoof(pagRoofParts, 3.3, 1.35, 94.2, 7.25, 21.6, 0.8, 1.15);
  // Side pavilion (south of statue)
  addBox(pagWallParts, 3.8, 1.9, 4.6, 94.6, 3.7, 33.4);
  addRoof(pagRoofParts, 3.4, 1.3, 94.6, 5.2, 33.4, 0.9, 1.08);
  // Tam Quan entrance gate
  addBox(pagWallParts, 2.4, 2.1, 4.8, 91.6, 3.35, 27.5);
  addRoof(pagRoofParts, 2.8, 1.2, 91.6, 4.9, 27.5, 0.72, 1.22);

  const pagWallMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ece6da', fog: false }));
  const pagRoofMat = trackMat(new THREE.MeshBasicMaterial({ color: '#d96b2c', fog: false }));
  const pagWallMesh = new THREE.Mesh(trackGeo(mergeGeometries(pagWallParts)), pagWallMat);
  const pagRoofMesh = new THREE.Mesh(trackGeo(mergeGeometries(pagRoofParts)), pagRoofMat);
  pagWallParts.forEach((g) => g.dispose());
  pagRoofParts.forEach((g) => g.dispose());
  sonTraGroup.add(pagWallMesh, pagRoofMesh);

  // Small rocky cove (Bãi Đá) just east of Linh Ứng where Sơn Trà meets the sea
  const coveRockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
  coveRockGeo.scale(1.4, 0.68, 1.15);
  const coveRockMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }));
  const coveRocks: Array<[number, number, number, number]> = [
    [98, 0.25, 41, 2.2],
    [101, 0.45, 45, 3.1],
    [104, 0.35, 49, 2.7],
    [107, 0.55, 54, 3.4],
    [102, 0.2, 51, 1.9],
    [110, 0.45, 59, 2.9],
    [96, 0.22, 38, 1.8],
    [113, 0.4, 65, 2.6],
    [105, 0.2, 57, 1.7],
    [100, 0.3, 47, 2.1],
  ];
  const coveRockInst = new THREE.InstancedMesh(coveRockGeo, coveRockMat, coveRocks.length);
  coveRocks.forEach(([rx, ry, rz, sc], i) => {
    dummy.position.set(rx, ry, rz);
    dummy.rotation.set(0, i * 0.9, 0);
    dummy.scale.set(sc, sc * (0.7 + (i % 3) * 0.2), sc * 0.9);
    dummy.updateMatrix();
    coveRockInst.setMatrixAt(i, dummy.matrix);
    coveRockInst.setColorAt(i, tmpCol.set(['#646a6d', '#737673', '#575d60'][i % 3]));
  });
  coveRockInst.instanceMatrix.needsUpdate = true;
  if (coveRockInst.instanceColor) coveRockInst.instanceColor.needsUpdate = true;
  coveRockInst.computeBoundingSphere();
  sonTraGroup.add(coveRockInst);

  // Red-roofed resort villas stepping down the green slope (pixel-art facade + MeshBasicMaterial -> zero black boxes / z-fighting)
  const villaCoords: Array<[number, number, number, number]> = [
    [92.0, 1.1, 10.5, 1.15],
    [94.2, 2.1, 13.8, 1.1],
    [96.6, 3.2, 16.4, 1.18],
    [98.4, 4.1, 12.6, 1.05],
    [93.2, 1.4, 17.6, 1.08],
    [97.2, 3.4, 19.2, 1.02],
    [96.0, 1.9, 36.8, 1.1],
    [98.5, 2.9, 39.2, 1.02],
  ];
  const villaWallGeo = trackGeo(new THREE.BoxGeometry(2.1, 1.1, 1.7));
  const villaRoofGeo = trackGeo(new THREE.ConeGeometry(1.72, 0.68, 4));
  villaRoofGeo.rotateY(Math.PI / 4);
  const villaWinGeo = trackGeo(new THREE.BoxGeometry(2.16, 0.34, 1.76));
  const villaWallMat = trackMat(
    new THREE.MeshBasicMaterial({ map: getVillaFacadeTexture(), color: '#ffffff', fog: false }),
  );
  const villaRoofMat = trackMat(new THREE.MeshBasicMaterial({ color: '#c85238', fog: false }));
  const villaWinMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffd27d', fog: false }));

  const villaWallInst = new THREE.InstancedMesh(villaWallGeo, villaWallMat, villaCoords.length);
  const villaRoofInst = new THREE.InstancedMesh(villaRoofGeo, villaRoofMat, villaCoords.length);
  const villaWinInst = new THREE.InstancedMesh(villaWinGeo, villaWinMat, villaCoords.length);
  villaCoords.forEach(([vx, vy, vz, sc], i) => {
    dummy.position.set(vx, vy + 0.55 * sc, vz);
    dummy.rotation.set(0, -1.24 + (i % 3) * 0.1, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    villaWallInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(vx, vy + 0.52 * sc, vz);
    dummy.scale.set(sc, sc * 0.72, sc * 0.85);
    dummy.updateMatrix();
    villaWinInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(vx, vy + 1.38 * sc, vz);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    villaRoofInst.setMatrixAt(i, dummy.matrix);
  });
  villaWallInst.instanceMatrix.needsUpdate = true;
  villaRoofInst.instanceMatrix.needsUpdate = true;
  villaWinInst.instanceMatrix.needsUpdate = true;
  villaWallInst.computeBoundingSphere();
  villaRoofInst.computeBoundingSphere();
  villaWinInst.computeBoundingSphere();
  sonTraGroup.add(villaWallInst, villaRoofInst, villaWinInst);

  // Tiny village & curving headland road lights at night
  const baseLightsMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffda88', fog: false }));
  const baseLightGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.42));
  const roadLightCoords: Array<[number, number, number]> = [
    [88, 1.0, 8],
    [90, 1.2, 13],
    [92, 1.5, 18],
    [94, 1.8, 23],
    [96, 2.2, 28],
    [98, 2.0, 34],
    [101, 1.7, 40],
    [104, 1.5, 46],
    [107, 1.4, 53],
    [110, 1.3, 60],
    [95, 2.8, 25],
    [97, 3.1, 30],
    [101, 3.8, 19],
    [103, 4.9, 25],
  ];
  const headlandLights = new THREE.InstancedMesh(baseLightGeo, baseLightsMat, roadLightCoords.length);
  roadLightCoords.forEach(([lx, ly, lz], i) => {
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    headlandLights.setMatrixAt(i, dummy.matrix);
  });
  headlandLights.instanceMatrix.needsUpdate = true;
  headlandLights.computeBoundingSphere();
  sonTraGroup.add(headlandLights);

  // ==========================================================================
  // 2. WEST (-Z): DENSE NHÀ ỐNG CITY CARPET, HÀN RIVER, CẦU TRẦN THỊ LÝ & BÀ NÀ
  // ==========================================================================
  const rand = mulberry32(5112026);
  const existingTowers = getDistantSkylineSpecs(curveOffsetFn);

  // River centerline follows coast smoothly behind the riverfront street
  const riverCurveFn = (x: number) => (x > 24 ? curveOffsetFn(x) : getSouthCoastCurveZ(x));
  const riverNearOff = -72.5;
  const riverFarOff = -84.5;
  const riverMidOff = (riverNearOff + riverFarOff) / 2;

  // 2a. Dense Vietnamese tube-houses (nhà ống) in street grid (East bank + West bank)
  interface TubeHouseEntry {
    x: number;
    z: number;
    w: number;
    h: number;
    d: number;
    rotY: number;
    palette: number;
    seed: number;
    roofKind: 'flat' | 'red' | 'gray';
    hasTank: boolean;
    lowKeep: boolean;
  }
  const houses: TubeHouseEntry[] = [];
  const cityTrees: Array<{ x: number; z: number; sc: number; lowKeep: boolean }> = [];

  const bankBands: Array<{ zMin: number; zMax: number; rowStep: number; xMin: number; xMax: number; colStep: number }> = [
    // East bank: between existing shop-house row (-41.5) and Hàn River (-72.5)
    { zMin: -70.2, zMax: -44.2, rowStep: 4.2, xMin: -118, xMax: 84, colStep: 3.1 },
    // West bank mid: behind Hàn River (-84.5) around & behind distant skyline towers
    { zMin: -112.0, zMax: -87.5, rowStep: 5.2, xMin: -136, xMax: 86, colStep: 3.8 },
    // West bank far: hazy urban sprawl stretching toward Bà Nà foothills
    { zMin: -154.0, zMax: -117.0, rowStep: 7.4, xMin: -156, xMax: 92, colStep: 5.4 },
  ];

  let hIdx = 0;
  for (let bIdx = 0; bIdx < bankBands.length; bIdx++) {
    const band = bankBands[bIdx];
    let rowIdx = 0;
    for (let zOff = band.zMax; zOff >= band.zMin; zOff -= band.rowStep) {
      // Every 4th row is an avenue / street gap
      const isAvenue = rowIdx % 4 === 3;
      rowIdx++;
      if (isAvenue) continue;

      let colIdx = 0;
      for (let x = band.xMin; x <= band.xMax; x += band.colStep) {
        colIdx++;
        // Cross-street gap every 6 lots
        if (colIdx % 6 === 0) continue;

        const jx = x + (rand() - 0.5) * 0.55;
        const cz = riverCurveFn(jx);
        const jz = cz + zOff + (rand() - 0.5) * 0.6;

        // Reserve the riverfront streets, the grand inland boulevard corridor, and bridge approaches.
        if (Math.abs(jx - EAST_SEA_PARK.bridgeX) < 4.4 && Math.abs(zOff - riverMidOff) < 16) continue;
        if (jz <= EAST_SEA_PARK.secondJunctionZ - 6.5 &&
            isInlandRoadNear(jx, jz, EAST_SEA_PARK.avenueHalfWidth + 6.5)) continue;
        if (Math.abs(jx) < EAST_SEA_PARK.avenueHalfWidth + 6.5 &&
            jz > EAST_SEA_PARK.secondJunctionZ - 20) continue;
        if (bIdx === 0 && (
          (Math.abs(jx) < EAST_SEA_PARK.avenueHalfWidth + 24 && jz > EAST_SEA_PARK.avenueEndZ - 4) ||
          (jx > -78 && jx < 78 && Math.abs(jz - EAST_SEA_PARK.secondJunctionZ) < 8.5) ||
          (EAST_SEA_PARK.sideStreetXs.some((sx) => Math.abs(jx - sx) < 3.8) && jz > EAST_SEA_PARK.avenueEndZ)
        )) continue;

        const nearParkTower = EAST_SEA_PARK.towers.some((tower) =>
          Math.abs(jx - tower.x) < tower.width / 2 + 2 &&
          Math.abs(jz - tower.z) < tower.depth / 2 + 2,
        );
        const nearHotel = EAST_SEA_PARK.coastalHotels.some((tower) =>
          Math.abs(jx - tower.x) < tower.width / 2 + 2 &&
          Math.abs(jz - (curveOffsetFn(tower.x) - tower.setback)) < tower.depth / 2 + 2,
        );
        const nearBoulevardBlock = EAST_SEA_PARK.boulevardBlocks.some((block) =>
          Math.abs(jx - block.x) < block.width / 2 + 1.6 &&
          Math.abs(jz - block.z) < block.depth / 2 + 1.6,
        );
        if (nearParkTower || nearHotel || nearBoulevardBlock) continue;

        // Avoid clipping existing skyline tower footprints
        let hitsTower = false;
        if (bIdx >= 1) {
          for (let t = 0; t < existingTowers.length; t++) {
            const tw = existingTowers[t];
            if (Math.abs(jx - tw.x) < tw.w * 0.72 + 1.8 && Math.abs(jz - tw.z) < tw.d * 0.72 + 1.8) {
              hitsTower = true;
              break;
            }
          }
        }
        if (hitsTower) continue;

        // Pocket green park squares (~8% of lots)
        const parkHash = hash2(Math.floor(colIdx / 3), Math.floor(rowIdx / 2), 19 + bIdx);
        if (parkHash > 0.87) {
          if (rand() > 0.35) {
            cityTrees.push({
              x: jx,
              z: jz,
              sc: 0.8 + rand() * 0.55,
              lowKeep: cityTrees.length % 3 === 0,
            });
          }
          continue;
        }

        // Narrow 2-5 floor Vietnamese tube-houses (strictly lower than skyline towers h=7.8..15.8)
        const floors = 2 + Math.floor(rand() * 3.6); // 2..5
        const isFar = bIdx === 2;
        const w = (isFar ? 2.4 : 1.55) + rand() * (isFar ? 1.5 : 0.95);
        const d = (isFar ? 2.8 : 2.1) + rand() * (isFar ? 1.4 : 1.0);
        const h = Math.min(5.6, floors * FAR_FLOOR_HEIGHT * (0.94 + rand() * 0.12));
        const rPick = rand();
        const roofKind: 'flat' | 'red' | 'gray' =
          rPick < 0.46 ? 'flat' : rPick < 0.76 ? 'red' : 'gray';

        const house: TubeHouseEntry = {
          x: jx,
          z: jz,
          w,
          h,
          d,
          rotY: (rand() - 0.5) * 0.05,
          palette: Math.floor(rand() * 4),
          seed: hIdx % 31,
          roofKind,
          hasTank: !isFar && roofKind === 'flat' && rand() > 0.52,
          lowKeep: bIdx === 0 ? hIdx % 2 === 0 : bIdx === 1 ? hIdx % 3 === 0 : hIdx % 3 === 0,
        };
        // Near-field buildings, fences and roads register first; skip houses that would sit on them
        // (random draws above stay unconditional so the rest of the city layout is unchanged).
        if (placement.tryPlace(footprintOf({ id: `far-tube-house-${hIdx}`, layer: 'far', x: jx, z: jz, w, d, rotY: house.rotY }))) houses.push(house);
        hIdx++;
      }
    }
  }

  // Sort lowKeep first for zero-allocation Low-quality count scaling
  houses.sort((a, b) => Number(b.lowKeep) - Number(a.lowKeep));
  const lowHouseCount = houses.filter((h) => h.lowKeep).length;

  const thGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const thStyleArr = new Float32Array(houses.length * 4);
  const thMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  applyTubeHouseShader(
    thMat,
    getTubeHouseAtlas('day'),
    getTubeHouseAtlas('night'),
    nightUniform,
    duskUniform,
    hazeUniform,
  );
  const thInst = new THREE.InstancedMesh(thGeo, thMat, houses.length);

  const pitchedHouses: TubeHouseEntry[] = [];
  const tankHouses: TubeHouseEntry[] = [];

  houses.forEach((hs, idx) => {
    dummy.position.set(hs.x, 0.24 + hs.h * 0.5, hs.z);
    dummy.rotation.set(0, hs.rotY, 0);
    dummy.scale.set(hs.w, hs.h, hs.d);
    dummy.updateMatrix();
    thInst.setMatrixAt(idx, dummy.matrix);

    thStyleArr[idx * 4] = hs.palette;
    thStyleArr[idx * 4 + 1] = hs.seed;
    thStyleArr[idx * 4 + 2] = Math.max(0.25, hs.h / 6.8);
    thStyleArr[idx * 4 + 3] = hs.roofKind === 'red' ? 0.8 : 0.2;

    if (hs.roofKind !== 'flat') pitchedHouses.push(hs);
    if (hs.hasTank) tankHouses.push(hs);
  });
  thGeo.setAttribute('aHouseStyle', new THREE.InstancedBufferAttribute(thStyleArr, 4));
  thInst.instanceMatrix.needsUpdate = true;
  thInst.computeBoundingSphere();
  group.add(thInst);

  // Pitched red-tile & slate-gray roofs (InstancedMesh)
  pitchedHouses.sort((a, b) => Number(b.lowKeep) - Number(a.lowKeep));
  const lowRoofCount = pitchedHouses.filter((h) => h.lowKeep).length;
  const thRoofGeo = trackGeo(new THREE.ConeGeometry(0.74, 0.58, 4));
  thRoofGeo.rotateY(Math.PI / 4);
  const thRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, fog: true }),
  );
  const thRoofInst = new THREE.InstancedMesh(thRoofGeo, thRoofMat, Math.max(1, pitchedHouses.length));
  pitchedHouses.forEach((hs, idx) => {
    dummy.position.set(hs.x, 0.24 + hs.h + 0.26, hs.z);
    dummy.rotation.set(0, hs.rotY, 0);
    dummy.scale.set(hs.w * 1.06, 0.95, hs.d * 1.06);
    dummy.updateMatrix();
    thRoofInst.setMatrixAt(idx, dummy.matrix);
    thRoofInst.setColorAt(
      idx,
      tmpCol.set(
        hs.roofKind === 'red'
          ? idx % 2 === 0
            ? '#b8543d'
            : '#c76447'
          : idx % 2 === 0
            ? '#64707a'
            : '#55626d',
      ),
    );
  });
  thRoofInst.count = pitchedHouses.length;
  thRoofInst.instanceMatrix.needsUpdate = true;
  if (thRoofInst.instanceColor) thRoofInst.instanceColor.needsUpdate = true;
  thRoofInst.computeBoundingSphere();
  group.add(thRoofInst);

  // Tiny stainless-steel rooftop water tanks (bồn nước inox) — hidden on Low quality
  const tankGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.44, 5));
  tankGeo.rotateZ(Math.PI / 2);
  const tankMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cfd9e2', roughness: 0.35, metalness: 0.65, fog: true }),
  );
  const tankInst = new THREE.InstancedMesh(tankGeo, tankMat, Math.max(1, tankHouses.length));
  tankHouses.forEach((hs, idx) => {
    dummy.position.set(hs.x + hs.w * 0.18, 0.24 + hs.h + 0.22, hs.z - hs.d * 0.14);
    dummy.rotation.set(0, hs.rotY, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    tankInst.setMatrixAt(idx, dummy.matrix);
  });
  tankInst.count = tankHouses.length;
  tankInst.instanceMatrix.needsUpdate = true;
  tankInst.computeBoundingSphere();
  group.add(tankInst);

  // Neighborhood green park trees inside the street grid
  cityTrees.sort((a, b) => Number(b.lowKeep) - Number(a.lowKeep));
  const lowCityTreeCount = cityTrees.filter((t) => t.lowKeep).length;
  const cTreeGeo = trackGeo(new THREE.DodecahedronGeometry(0.9, 0));
  const cTreeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, fog: true }),
  );
  const cTreeInst = new THREE.InstancedMesh(cTreeGeo, cTreeMat, Math.max(1, cityTrees.length));
  cityTrees.forEach((t, idx) => {
    dummy.position.set(t.x, 0.24 + t.sc * 0.65, t.z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(t.sc * 1.25, t.sc * 0.85, t.sc * 1.2);
    dummy.updateMatrix();
    cTreeInst.setMatrixAt(idx, dummy.matrix);
    cTreeInst.setColorAt(idx, tmpCol.set(idx % 2 === 0 ? '#50754a' : '#3f633e'));
  });
  cTreeInst.count = cityTrees.length;
  cTreeInst.instanceMatrix.needsUpdate = true;
  if (cTreeInst.instanceColor) cTreeInst.instanceColor.needsUpdate = true;
  cTreeInst.computeBoundingSphere();
  group.add(cTreeInst);

  // 2b. Hàn River (wide silver-blue strip running parallel to the coast ~2-3 blocks inland)
  const bridgeX = EAST_SEA_PARK.bridgeX;
  const riverMat = trackMat(
    createHanRiverMaterial(
      bridgeX,
      timeUniform,
      nightUniform,
      duskUniform,
      hazeUniform,
      bridgeColorUniform,
    ),
  );
  const riverGeo = trackGeo(
    createCurvedRibbon(-168, 108, 36, riverNearOff, riverFarOff, 0.29, riverCurveFn, 1, 1),
  );
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  group.add(riverMesh);

  // Concrete riverfront embankments along east & west banks
  const embMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c4bfb4', roughness: 0.85, fog: true }));
  const embEastGeo = trackGeo(
    createCurvedRibbon(-168, 106, 32, riverNearOff + 0.7, riverNearOff - 0.1, 0.34, riverCurveFn),
  );
  const embWestGeo = trackGeo(
    createCurvedRibbon(-168, 106, 32, riverFarOff + 0.1, riverFarOff - 0.7, 0.34, riverCurveFn),
  );
  group.add(new THREE.Mesh(embEastGeo, embMat), new THREE.Mesh(embWestGeo, embMat));

  // Tiny drifting river boats on the Hàn River with warm night lanterns
  const rBoatHullGeo = trackGeo(new THREE.BoxGeometry(2.2, 0.38, 0.72));
  const rBoatMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f0ece4', roughness: 0.75, fog: true }));
  const rBoatLanternGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.32));
  const rBoatLanternMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffd98a', fog: false }));
  const riverBoats: Array<{
    group: THREE.Group;
    baseX: number;
    zOff: number;
    dir: number;
    speed: number;
    lowKeep: boolean;
  }> = [];
  for (const [bx, zo, dir, spd, keep] of [
    [-46, riverMidOff + 1, 1, 0.85, true],
    [14, riverMidOff - 1.7, -1, 0.72, true],
    [-82, riverMidOff - 0.5, 1, 0.65, false],
    [48, riverMidOff + 1.3, -1, 0.78, false],
  ] as Array<[number, number, number, number, boolean]>) {
    const bg = new THREE.Group();
    const hull = new THREE.Mesh(rBoatHullGeo, rBoatMat);
    const light = new THREE.Mesh(rBoatLanternGeo, rBoatLanternMat);
    light.position.y = 0.32;
    bg.add(hull, light);
    bg.position.set(bx, 0.42, riverCurveFn(bx) + zo);
    group.add(bg);
    riverBoats.push({ group: bg, baseX: bx, zOff: zo, dir, speed: spd, lowKeep: keep });
  }

  // 2c. Cầu Trần Thị Lý (slender tapered sail-shaped inclined concrete pylon with fanned cable stays)
  const bridgeGroup = new THREE.Group();
  const bridgeCenterZ = riverCurveFn(bridgeX) + riverMidOff;
  bridgeGroup.position.set(bridgeX, 0.26, bridgeCenterZ);

  const bridgeConcreteParts: THREE.BufferGeometry[] = [];
  const bridgeCableParts: THREE.BufferGeometry[] = [];

  // Grounded concrete deck + approach ramps + river piers spanning the Hàn River (z = -9.6..+9.6)
  const deckGeo = new THREE.BoxGeometry(3.4, 0.46, 19.2);
  deckGeo.translate(0, 2.15, 0);
  bridgeConcreteParts.push(deckGeo);
  for (const rz of [-10.8, 10.8]) {
    const ramp = new THREE.BoxGeometry(3.2, 0.42, 3.6);
    ramp.rotateX(rz > 0 ? 0.36 : -0.36);
    ramp.translate(0, 1.48, rz);
    bridgeConcreteParts.push(ramp);
  }
  for (const pz of [-7.4, -0.8, 6.2]) {
    const pier = new THREE.BoxGeometry(2.5, 2.35, 0.85);
    pier.translate(0, 1.05, pz);
    bridgeConcreteParts.push(pier);
  }
  // Wide pedestal footing anchored in river under pylon base
  const footing = new THREE.BoxGeometry(3.8, 1.2, 2.6);
  footing.translate(0, 0.45, 0.8);
  bridgeConcreteParts.push(footing);

  // Slender tapered sail-shaped pylon leaning ~12° west (-Z) like the real Cầu Trần Thị Lý
  const pylonH = 19.6;
  const pylonTiltX = -0.21;
  const pylonShaft = new THREE.CylinderGeometry(0.32, 0.82, pylonH, 4);
  pylonShaft.rotateY(Math.PI / 4);
  pylonShaft.scale(0.88, 1.0, 1.28);
  pylonShaft.translate(0, pylonH * 0.5, 0);
  pylonShaft.rotateX(pylonTiltX);
  pylonShaft.translate(0, 0.8, 0.8);
  bridgeConcreteParts.push(pylonShaft);

  // Subtle horizontal cross-collar bracing at mid-pylon & upper sail fin
  const collar = new THREE.BoxGeometry(2.4, 0.48, 1.4);
  collar.translate(0, 2.6, 0.8);
  bridgeConcreteParts.push(collar);

  // Twin slender V-legs meeting the pylon base
  for (const side of [-1, 1]) {
    const leg = new THREE.CylinderGeometry(0.2, 0.34, 7.6, 4);
    leg.rotateY(Math.PI / 4);
    leg.translate(0, 3.8, 0);
    leg.rotateZ(side * 0.21);
    leg.rotateX(pylonTiltX * 0.55);
    leg.translate(side * 1.55, 0.5, 0.8);
    bridgeConcreteParts.push(leg);
  }

  // Fanned sail cable stays radiating cleanly from the upper tapered pylon to both deck spans
  const addCable = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.042) => {
    const v0 = new THREE.Vector3(x0, y0, z0);
    const v1 = new THREE.Vector3(x1, y1, z1);
    const dir = v1.clone().sub(v0);
    const len = dir.length();
    const mid = v0.clone().add(v1).multiplyScalar(0.5);
    const cyl = new THREE.CylinderGeometry(r, r, len, 4);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    cyl.applyMatrix4(m);
    bridgeCableParts.push(cyl);
  };

  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const py = 7.4 + t * 11.4;
    const pz = 0.8 + Math.sin(pylonTiltX) * py;
    // Main eastern 3-plane sail fan (+Z toward coast)
    const eastDeckZ = 2.0 + t * 7.2;
    addCable(-1.45, 2.38, eastDeckZ, -0.14, py, pz, 0.042);
    addCable(1.45, 2.38, eastDeckZ, 0.14, py, pz, 0.042);
    // Back-stay western sail fan (-Z toward city)
    const westDeckZ = -1.8 - t * 7.4;
    addCable(0, 2.38, westDeckZ, 0, py, pz, 0.046);
  }

  const bridgeConcreteMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getBridgeConcreteTexture(),
      color: '#e8edf2',
      fog: true,
    }),
  );
  const bridgeCableMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#cfdbe6',
      fog: true,
    }),
  );
  const bridgeMesh = new THREE.Mesh(trackGeo(mergeGeometries(bridgeConcreteParts)), bridgeConcreteMat);
  const cableMesh = new THREE.Mesh(trackGeo(mergeGeometries(bridgeCableParts)), bridgeCableMat);
  bridgeConcreteParts.forEach((g) => g.dispose());
  bridgeCableParts.forEach((g) => g.dispose());
  bridgeGroup.add(bridgeMesh, cableMesh);

  // Lit accent strips along the pylon spine & deck edges (soft bloom at dusk/night)
  const pylonLightParts: THREE.BufferGeometry[] = [];
  const spine = new THREE.CylinderGeometry(0.11, 0.2, pylonH * 0.84, 4);
  spine.rotateY(Math.PI / 4);
  spine.translate(0, pylonH * 0.52, 0);
  spine.rotateX(pylonTiltX);
  spine.translate(0, 0.8, 0.86);
  pylonLightParts.push(spine);
  for (const sx of [-1.72, 1.72]) {
    const rail = new THREE.BoxGeometry(0.12, 0.18, 18.8);
    rail.translate(sx, 2.42, 0);
    pylonLightParts.push(rail);
  }
  const bridgeGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: '#66ccff', fog: false }));
  const bridgeGlowMesh = new THREE.Mesh(trackGeo(mergeGeometries(pylonLightParts)), bridgeGlowMat);
  pylonLightParts.forEach((g) => g.dispose());
  bridgeGroup.add(bridgeGlowMesh);
  group.add(bridgeGroup);

  // 2d. Bà Nà mountain backdrop, beyond the Ngô Quyền junction and approach stub
  const baNaLayers: RidgeLayerEntry[] = [];
  for (const cfg of [
    {
      layer: 0 as const,
      z: -286,
      w: 360,
      h: 22,
      dayHex: '#e6eff6',
      nightHex: '#12203a',
      hazeWeight: 0.68,
      lowKeep: true,
    },
    {
      layer: 1 as const,
      z: -302,
      w: 390,
      h: 28,
      dayHex: '#eef4f9',
      nightHex: '#152542',
      hazeWeight: 0.80,
      lowKeep: false,
    },
  ]) {
    const tex = getBaNaMountainTexture(cfg.layer);
    const geo = trackGeo(new THREE.PlaneGeometry(cfg.w, cfg.h, 16, 1));
    geo.translate(0, cfg.h * 0.46, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const norm = pos.getX(i) / (cfg.w * 0.5);
      pos.setZ(i, norm * norm * 36);
    }
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        color: cfg.dayHex,
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    applyRidgeRimShader(
      mat,
      duskUniform,
      nightUniform,
      0.32,
      0.22,
      `bana-ridge-rim-${cfg.layer}-v1`,
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, -0.5, cfg.z);
    group.add(mesh);
    baNaLayers.push({
      mesh,
      mat,
      dayColor: new THREE.Color(cfg.dayHex),
      nightColor: new THREE.Color(cfg.nightHex),
      baseX: 0,
      baseZ: cfg.z,
      parallax: 0.03 + cfg.layer * 0.025,
      hazeWeight: cfg.hazeWeight,
      lowKeep: cfg.lowKeep,
    });
  }

  // Soft clouds touching the far western Bà Nà peaks (hidden on Low quality)
  const baNaClouds: THREE.Mesh[] = [];
  for (const [cx, cy, cz, sc] of [
    [-68, 17, -280, 1.5],
    [12, 20, -282, 1.7],
    [76, 16, -278, 1.4],
  ]) {
    const cm = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(42, 8)), peakCloudMat);
    cm.position.set(cx, cy, cz);
    cm.scale.setScalar(sc);
    group.add(cm);
    baNaClouds.push(cm);
  }

  // ==========================================================================
  // 3. SOUTH (-X): CURVING SOUTHERN COASTLINE & NGŨ HÀNH SƠN (MARBLE MOUNTAINS)
  // ==========================================================================
  const southGroup = new THREE.Group();
  group.add(southGroup);

  // Curving southern beach sand & coastal road continuation (x = -56..-176), sloping smoothly into the seabed
  const southSandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sand,
      color: '#f2e8d4',
      roughness: 0.96,
      fog: true,
    }),
  );
  const southSandGeo = trackGeo(
    createCurvedRibbon(-176, -56, 22, -16.0, 10.2, 0.08, getSouthCoastCurveZ, 20, 1),
  );
  const sSandPos = southSandGeo.attributes.position;
  for (let i = 0; i < sSandPos.count; i++) {
    const localZ = sSandPos.getZ(i) - getSouthCoastCurveZ(sSandPos.getX(i));
    const t = Math.max(0, Math.min(1, (localZ - -5.5) / (7.8 - -5.5)));
    sSandPos.setY(i, localZ > 7.8 ? -0.04 - (localZ - 7.8) * 0.14 : 0.14 - t * 0.18);
  }
  southSandGeo.computeVertexNormals();
  setSandWorldUVs(southSandGeo);

  const southRoadMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#70757c', roughness: 0.9, fog: true }),
  );
  const southRoadGeo = trackGeo(
    createCurvedRibbon(-176, -74, 16, -18.4, -42.5, 0.24, getSouthCoastCurveZ, 12, 1),
  );
  southGroup.add(new THREE.Mesh(southSandGeo, southSandMat), new THREE.Mesh(southRoadGeo, southRoadMat));

  // Ngũ Hành Sơn (Marble Mountains) — 5 distinct jagged pale limestone peaks veiled in southern mist
  const marbleLayers: RidgeLayerEntry[] = [];
  for (const cfg of [
    {
      layer: 0 as const,
      x: -144,
      z: -10,
      w: 126,
      h: 15.0,
      dayHex: '#e6eff4',
      nightHex: '#152442',
      hazeWeight: 0.56,
      lowKeep: true,
    },
    {
      layer: 1 as const,
      x: -162,
      z: -16,
      w: 146,
      h: 18.0,
      dayHex: '#edf4f8',
      nightHex: '#18294a',
      hazeWeight: 0.74,
      lowKeep: false,
    },
  ]) {
    const tex = getMarbleMountainsTexture(cfg.layer);
    const geo = trackGeo(new THREE.PlaneGeometry(cfg.w, cfg.h, 8, 1));
    geo.translate(0, cfg.h * 0.48, 0);
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        color: cfg.dayHex,
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    applyRidgeRimShader(
      mat,
      duskUniform,
      nightUniform,
      0.34,
      0.22,
      `marble-ridge-rim-${cfg.layer}-v2`,
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cfg.x, -0.5, cfg.z);
    mesh.rotation.y = 1.42;
    southGroup.add(mesh);
    marbleLayers.push({
      mesh,
      mat,
      dayColor: new THREE.Color(cfg.dayHex),
      nightColor: new THREE.Color(cfg.nightHex),
      baseX: cfg.x,
      baseZ: cfg.z,
      parallax: 0.04 + cfg.layer * 0.03,
      hazeWeight: cfg.hazeWeight,
      lowKeep: cfg.lowKeep,
    });
  }

  const southMistMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(138, 4.8)), valleyMistMat);
  southMistMesh.position.set(-136, 1.4, -8);
  southMistMesh.rotation.y = 1.42;
  southGroup.add(southMistMesh);

  // ==========================================================================
  // Pre-allocated scratch colors for zero-GC per-frame updates
  // ==========================================================================
  const deepDaySea = new THREE.Color('#114975');
  const deepNightSea = new THREE.Color('#08182e');
  const goldenTint = new THREE.Color('#f2b88a');
  const whiteCol = new THREE.Color('#ffffff');
  const buddhaNightCol = new THREE.Color('#eef6ff');
  const bridgePalette = [
    new THREE.Color('#ff7eb6'), // soft magenta-pink
    new THREE.Color('#5ce1e6'), // coastal cyan
    new THREE.Color('#ffd166'), // warm gold
    new THREE.Color('#a88bff'), // pastel violet
  ];
  const pagWallDay = new THREE.Color('#ece6da');
  const pagWallNight = new THREE.Color('#2d3952');
  const pagRoofDay = new THREE.Color('#d4662a');
  const pagRoofNight = new THREE.Color('#3b2c38');
  const rockDay = new THREE.Color('#ffffff');
  const rockNight = new THREE.Color('#1d2b44');

  const updateRidgeList = (
    list: RidgeLayerEntry[],
    isLow: boolean,
    nightFactor: number,
    goldenFactor: number,
    horizonColor: THREE.Color,
    cameraYaw: number,
    axis: 'x' | 'z',
  ) => {
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      l.mesh.visible = !isLow || l.lowKeep;
      if (!l.mesh.visible) continue;
      l.mat.color.copy(l.dayColor).lerp(l.nightColor, nightFactor * 0.9);
      if (goldenFactor > 0.05 && nightFactor < 0.72) {
        l.mat.color.lerp(goldenTint, goldenFactor * 0.14 * l.hazeWeight * 2.0);
      }
      l.mat.color.lerp(horizonColor, l.hazeWeight);
      if (axis === 'x') {
        l.mesh.position.x = l.baseX + Math.sin(cameraYaw) * l.parallax * 14;
      } else {
        l.mesh.position.z = l.baseZ + Math.cos(cameraYaw) * l.parallax * 10;
      }
    }
  };

  return {
    group,
    update: (dt, elapsed, cameraYaw, quality, sample, horizonColor, duskFactor) => {
      const { nightFactor, goldenFactor } = sample;
      const isLow = quality === 'low';
      const warmNight = Math.max(nightFactor, duskFactor * 0.72);

      timeUniform.value = elapsed;
      nightUniform.value = nightFactor;
      duskUniform.value = duskFactor;
      hazeUniform.value.copy(horizonColor);

      // Sea horizon skirt matches deep ocean day/night tone
      seaSkirtMat.uniforms.uDeep.value.copy(deepDaySea).lerp(deepNightSea, nightFactor);

      // 1. Update Sơn Trà, Bà Nà & Ngũ Hành Sơn layered ridges
      updateRidgeList(sonTraLayers, isLow, nightFactor, goldenFactor, horizonColor, cameraYaw, 'x');
      updateRidgeList(baNaLayers, isLow, nightFactor, goldenFactor, horizonColor, cameraYaw, 'z');
      updateRidgeList(marbleLayers, isLow, nightFactor, goldenFactor, horizonColor, cameraYaw, 'x');

      // Valley mist & summit clouds
      valleyMistMat.color.copy(horizonColor).lerp(whiteCol, 0.24 * (1 - nightFactor));
      valleyMistMat.opacity = (0.50 - nightFactor * 0.28) * (isLow ? 0.65 : 1.0);
      peakCloudMat.color
        .copy(whiteCol)
        .lerp(goldenTint, Math.max(goldenFactor * 0.55, duskFactor * 0.75))
        .lerp(horizonColor, nightFactor * 0.75);
      peakCloudMat.opacity = (0.68 - nightFactor * 0.5) * (isLow ? 0.0 : 1.0);

      for (let i = 0; i < summitClouds.length; i++) {
        const sc = summitClouds[i];
        sc.mesh.visible = !isLow && nightFactor < 0.78;
        if (sc.mesh.visible) {
          sc.mesh.position.z = sc.baseZ + Math.sin(elapsed * 0.14 + sc.phase) * 4.0;
          sc.mesh.rotation.set(0, cameraYaw, 0, 'YXZ');
        }
      }
      for (let i = 0; i < baNaClouds.length; i++) {
        baNaClouds[i].visible = !isLow && nightFactor < 0.78;
      }

      // Lady Buddha soft illumination, Linh Ứng pagoda & rocky cove haze tinting
      buddhaMesh.rotation.set(0, cameraYaw, 0, 'YXZ');
      buddhaMat.color
        .copy(whiteCol)
        .lerp(buddhaNightCol, nightFactor)
        .multiplyScalar(1.0 + warmNight * 0.65);

      pagWallMat.color.copy(pagWallDay).lerp(pagWallNight, nightFactor * 0.85).lerp(horizonColor, 0.14);
      pagRoofMat.color.copy(pagRoofDay).lerp(pagRoofNight, nightFactor * 0.85).lerp(horizonColor, 0.14);
      coveRockMat.color.copy(rockDay).lerp(rockNight, nightFactor * 0.86).lerp(horizonColor, 0.16);

      // Resort villas on Sơn Trà slope
      const activeVillas = isLow ? 4 : villaCoords.length;
      villaWallInst.count = activeVillas;
      villaRoofInst.count = activeVillas;
      villaWinInst.count = activeVillas;
      villaWallMat.color.copy(pagWallDay).lerp(pagWallNight, nightFactor * 0.85).lerp(horizonColor, 0.16);
      villaRoofMat.color.copy(pagRoofDay).lerp(pagRoofNight, nightFactor * 0.85).lerp(horizonColor, 0.16);
      villaWinInst.visible = warmNight > 0.18;
      if (villaWinInst.visible) {
        villaWinMat.color.set('#ffd27d').multiplyScalar(0.6 + warmNight * 1.15);
      }

      // Tiny village & curving headland road lights at night
      headlandLights.visible = warmNight > 0.2;
      if (headlandLights.visible) {
        headlandLights.count = isLow ? 8 : roadLightCoords.length;
        baseLightsMat.color
          .set('#ffd988')
          .multiplyScalar((0.86 + Math.sin(elapsed * 2.1) * 0.14) * warmNight * 1.45);
      }

      // 2. Dense tube-house city quality scaling
      thInst.count = isLow ? lowHouseCount : houses.length;
      thRoofInst.count = isLow ? lowRoofCount : pitchedHouses.length;
      tankInst.visible = !isLow;
      cTreeInst.count = isLow ? lowCityTreeCount : cityTrees.length;

      // Cầu Trần Thị Lý slow color-shifting architectural lights & concrete tint at dusk/night
      const cycle = (elapsed * 0.08) % bridgePalette.length;
      const cIdx = Math.floor(cycle);
      const cNext = (cIdx + 1) % bridgePalette.length;
      bridgeColorUniform.value.copy(bridgePalette[cIdx]).lerp(bridgePalette[cNext], cycle - cIdx);

      bridgeConcreteMat.color
        .copy(pagWallDay)
        .lerp(pagWallNight, nightFactor * 0.78)
        .lerp(horizonColor, 0.22);

      bridgeGlowMesh.visible = warmNight > 0.12;
      if (bridgeGlowMesh.visible) {
        bridgeGlowMat.color.copy(bridgeColorUniform.value).multiplyScalar(0.55 + warmNight * 1.35);
      }
      bridgeCableMat.color
        .set('#d4dfe8')
        .lerp(bridgeColorUniform.value, warmNight * 0.88)
        .multiplyScalar(1.0 + warmNight * 0.65);

      // Hàn River drifting boats
      rBoatLanternMat.color.set('#ffd98a').multiplyScalar(0.4 + warmNight * 1.4);
      for (let i = 0; i < riverBoats.length; i++) {
        const rb = riverBoats[i];
        rb.group.visible = !isLow || rb.lowKeep;
        if (!rb.group.visible) continue;
        rb.baseX += rb.dir * rb.speed * dt;
        if (rb.baseX > 88) rb.baseX = -112;
        if (rb.baseX < -112) rb.baseX = 88;
        rb.group.position.set(rb.baseX, 0.42 + Math.sin(elapsed * 1.6 + i) * 0.03, riverCurveFn(rb.baseX) + rb.zOff);
      }
    },
    dispose: () => {
      disposeOwnedMeshes(group, geos, mats);
    },
  };
}
