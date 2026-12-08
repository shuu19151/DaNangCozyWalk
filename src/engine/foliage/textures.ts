import * as THREE from 'three';
import { hash2 } from '../math';
import {
  createGrassTileTexture,
  createGrassTuftTexture,
  createGrassWildflowerTexture,
} from './grass';

function makePixelCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function finalizePixelTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  const wrap = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 32x32 procedural palm bark texture with curved horizontal leaf-scar rings
 * and warm dark-to-light tonal variation.
 */
export function createPalmBarkTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makePixelCanvas(32, 32);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const wave = Math.round(Math.sin((x / 32) * Math.PI * 2) * 0.6);
      const ringPos = (y + wave + 32) % 6;
      const n = hash2(x, y, 91);
      let color: string;
      if (ringPos === 0) {
        color = n > 0.35 ? '#4a311e' : '#3d2616';
      } else if (ringPos === 1) {
        color = n > 0.5 ? '#8a6140' : '#7b5537';
      } else if (ringPos === 5) {
        color = '#5b3c25';
      } else {
        color = n > 0.62 ? '#7c5638' : n > 0.25 ? '#6e4b2f' : '#5e3f27';
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return finalizePixelTexture(canvas, 1, 3, false);
}

/**
 * 32x64 alpha-cutout pinnate palm frond texture (base at bottom y=63 -> v=0, tip at top y=0 -> v=1).
 * Features feathered serrated leaflets with sunlit and shaded pixel bands.
 */
export function createPalmFrondTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 64;
  const { canvas, ctx } = makePixelCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  const midX = 15.5;

  // Draw feathered leaflets on both sides of the central rachis
  for (let row = 58; row >= 4; row -= 3) {
    const t = (62 - row) / 58; // 0 near base, 1 near tip
    const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const maxReach = Math.max(2, Math.round(envelope * 14.5));
    const droopUp = Math.round(2 + t * 3); // leaflets angle forward toward tip (-y)

    for (const dir of [-1, 1]) {
      for (let step = 1; step <= maxReach; step++) {
        const frac = step / Math.max(1, maxReach);
        const px = Math.round(midX + dir * step);
        if (px < 0 || px >= w) continue;
        const py = Math.round(row - frac * droopUp + frac * frac * 1.1);
        if (py < 0 || py >= h) continue;

        const jitter = hash2(px, row, 137);
        // Primary sunlit leaflet pixel
        const topCol =
          frac > 0.82
            ? '#244c1a'
            : frac < 0.28
              ? '#5ca141'
              : jitter > 0.55
                ? '#4b8c35'
                : '#3f7c2c';
        ctx.fillStyle = topCol;
        ctx.fillRect(px, py, 1, 1);

        // Second lower-shaded pixel thickness on inner 80% of leaflet (leaves crisp alpha gap between leaflets)
        if (frac < 0.8 && py + 1 < h) {
          ctx.fillStyle = frac > 0.62 ? '#244c1a' : '#316322';
          ctx.fillRect(px, py + 1, 1, 1);
        }
      }
    }
  }

  // Tapered feather tip
  for (let y = 1; y <= 6; y++) {
    ctx.fillStyle = y <= 2 ? '#4b8c35' : '#5ca141';
    ctx.fillRect(15, y, 2, 1);
  }

  // Central rachis (spine) running from base to tip
  for (let y = 3; y < h; y++) {
    const baseShade = y > 56;
    ctx.fillStyle = baseShade ? '#5f7d32' : '#7bb043';
    ctx.fillRect(15, y, 2, 1);
    if (y > 50) {
      ctx.fillStyle = '#4f6e28';
      ctx.fillRect(14, y, 1, 1);
      ctx.fillRect(17, y, 1, 1);
    }
  }

  return finalizePixelTexture(canvas, 1, 1, true);
}

/**
 * 32x32 alpha-cutout pixel-art ornamental shrub leaf cluster with bottom-to-top AO shading.
 */
export function createShrubLeafTexture(): THREE.CanvasTexture {
  const size = 32;
  const { canvas, ctx } = makePixelCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // Overlapping rounded-pixel leaf puffs forming an organic scalloped silhouette
  const puffs: Array<[number, number, number]> = [
    [16, 20, 9],
    [10, 21, 7],
    [22, 21, 7],
    [7, 17, 5],
    [25, 17, 5],
    [12, 13, 7],
    [20, 13, 7],
    [16, 10, 6],
    [9, 10, 4],
    [23, 10, 4],
    [16, 6, 4],
    [13, 25, 5],
    [19, 25, 5],
  ];

  const mask = new Uint8Array(size * size);
  for (const [cx, cy, r] of puffs) {
    for (let y = Math.max(1, cy - r); y <= Math.min(size - 2, cy + r); y++) {
      for (let x = Math.max(1, cx - r); x <= Math.min(size - 2, cx + r); x++) {
        const d = Math.hypot(x - cx, y - cy);
        const edgeNoise = (hash2(x, y, 211) - 0.5) * 1.1;
        if (d + edgeNoise <= r) {
          mask[y * size + x] = 1;
        }
      }
    }
  }

  for (let y = 0; y < size; y++) {
    const heightT = 1 - y / (size - 1); // 0 at bottom, 1 at top
    for (let x = 0; x < size; x++) {
      if (!mask[y * size + x]) continue;
      const isEdge =
        y === 0 ||
        y === size - 1 ||
        x === 0 ||
        x === size - 1 ||
        !mask[(y - 1) * size + x] ||
        !mask[(y + 1) * size + x] ||
        !mask[y * size + (x - 1)] ||
        !mask[y * size + (x + 1)];

      const n = hash2(x, y, 229);
      let color: string;
      if (isEdge && heightT < 0.55) {
        color = '#243d1f';
      } else if (heightT < 0.3) {
        color = n > 0.5 ? '#2d4a26' : '#243d1f';
      } else if (heightT < 0.58) {
        color = n > 0.62 ? '#4f7f3c' : n > 0.25 ? '#467336' : '#355c2b';
      } else if (heightT < 0.82) {
        color = n > 0.55 ? '#689946' : n > 0.2 ? '#56863c' : '#467336';
      } else {
        color = n > 0.45 ? '#7cab52' : '#689946';
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  return finalizePixelTexture(canvas, 1, 1, true);
}

/**
 * 32x32 alpha-cutout tropical blossom accent cluster in bright neutral tones
 * so per-instance colors cleanly tint into warm yellow, coral, or cream.
 */
export function createShrubBlossomTexture(): THREE.CanvasTexture {
  const size = 32;
  const { canvas, ctx } = makePixelCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const blooms: Array<[number, number, number]> = [
    [9, 10, 3],
    [20, 8, 2],
    [15, 16, 3],
    [24, 17, 2],
    [8, 21, 2],
    [18, 24, 2],
  ];

  for (const [bx, by, r] of blooms) {
    // Tiny dark green calyx shadow underneath each flower
    ctx.fillStyle = '#3b5c2c';
    ctx.fillRect(bx - 1, by + r - 1, 3, 2);

    // Petals (neutral light values for clean instance tinting)
    ctx.fillStyle = '#e3dfd8';
    ctx.fillRect(bx - r + 1, by - r + 1, r * 2 - 1, r * 2 - 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx - r, by - 1, r * 2 + 1, 2);
    ctx.fillRect(bx - 1, by - r, 2, r * 2 + 1);

    // Warm golden stamen center
    ctx.fillStyle = '#d9b566';
    ctx.fillRect(bx, by, 1, 1);
  }

  return finalizePixelTexture(canvas, 1, 1, true);
}

const ROUNDED_SHRUB_FLOWER_PALETTES = [
  { shade: '#32a6db', petal: '#65d3f4', center: '#fff3c9' },
  { shade: '#e9a82d', petal: '#ffdb49', center: '#ee7540' },
  { shade: '#d73d54', petal: '#fc6371', center: '#ffe5d0' },
  { shade: '#d8d6bf', petal: '#fff8e3', center: '#f6b64a' },
] as const;

export const ROUNDED_SHRUB_FLOWER_COLORS = ROUNDED_SHRUB_FLOWER_PALETTES.length;

/** One transparent 16 × 16 cell per flower color, ordered left to right. */
export function createRoundedShrubFlowerTexture(): THREE.CanvasTexture {
  const cell = 16;
  const { canvas, ctx } = makePixelCanvas(cell * ROUNDED_SHRUB_FLOWER_COLORS, cell);
  ROUNDED_SHRUB_FLOWER_PALETTES.forEach(({ shade, petal, center }, index) => {
    const x = index * cell;

    ctx.fillStyle = '#35692b';
    ctx.fillRect(x + 7, 8, 2, 7);
    ctx.fillRect(x + 4, 12, 3, 2);
    ctx.fillRect(x + 9, 11, 3, 2);
    ctx.fillStyle = '#679c3b';
    ctx.fillRect(x + 5, 11, 2, 1);
    ctx.fillRect(x + 10, 10, 2, 1);

    // Four square petals, with a darker lower edge and a contrasting center.
    ctx.fillStyle = shade;
    ctx.fillRect(x + 5, 1, 6, 10);
    ctx.fillRect(x + 2, 3, 12, 6);
    ctx.fillStyle = petal;
    ctx.fillRect(x + 5, 1, 6, 9);
    ctx.fillRect(x + 2, 3, 12, 5);
    ctx.fillStyle = center;
    ctx.fillRect(x + 6, 4, 4, 3);
  });
  return finalizePixelTexture(canvas, 1, 1, true);
}

/**
 * 32x32 procedural stippled pixel-art leaf texture for rounded cushion shrub domes.
 * Uses a bright neutral-leaf 5-step ramp (v=0 base dark rim, v=1 sunlit crown) so
 * per-instance colors cleanly tint into warm olive or cooler coastal emerald without
 * muddying hues or crushing undersides to pure black.
 */
export function createShrubDomeTexture(): THREE.CanvasTexture {
  const size = 32;
  const { canvas, ctx } = makePixelCanvas(size, size);

  // 5 stepped luminance stops from deep forest rim (never pure black) to sunlit top cap
  const ramp = ['#3e5e3d', '#64875e', '#92b386', '#bfd8b2', '#e9f3df'] as const;

  for (let y = 0; y < size; y++) {
    // Canvas y=0 maps to UV v=1 (dome apex); y=size-1 maps to UV v=0 (grounded bottom rim)
    const heightT = 1 - y / (size - 1);
    for (let x = 0; x < size; x++) {
      // Medium-contrast 2x2 leaf cluster stipple blended with fine 1px pixel variation
      const cx = Math.floor(x / 2);
      const cy = Math.floor(y / 2);
      const cluster = hash2(cx, cy, 307) - 0.5;
      const fine = hash2(x, y, 313) - 0.5;
      // Subtle scalloped sunlit cap wave so tone transitions feel like overlapping leaf tufts
      const scallop = Math.sin((x / size) * Math.PI * 6 + cy * 0.7) * 0.045;
      const value = heightT + scallop + cluster * 0.24 + fine * 0.14;

      let step: number;
      if (heightT < 0.14 || value < 0.16) {
        step = 0; // crisp dark cushion rim hugging the ground
      } else if (value < 0.36) {
        step = 1;
      } else if (value < 0.6) {
        step = 2;
      } else if (value < 0.82) {
        step = 3;
      } else {
        step = 4;
      }

      ctx.fillStyle = ramp[step];
      ctx.fillRect(x, y, 1, 1);
    }
  }

  return finalizePixelTexture(canvas, 2, 1, false);
}

/**
 * 16x16 alpha-cutout stray sprout & edge leaf-tuft texture perched along the outer
 * silhouette of rounded pixel-art shrubs (neutral-leaf palette for instance tinting).
 */
export function createShrubSproutTexture(): THREE.CanvasTexture {
  const size = 16;
  const { canvas, ctx } = makePixelCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const pixels: Array<[number, number, string]> = [
    // Base leafy notch
    [5, 14, '#4c6e49'], [6, 14, '#64875e'], [7, 14, '#64875e'], [8, 14, '#64875e'], [9, 14, '#4c6e49'],
    [4, 13, '#4c6e49'], [5, 13, '#92b386'], [6, 13, '#92b386'], [7, 13, '#bfd8b2'], [8, 13, '#92b386'], [9, 13, '#64875e'], [10, 13, '#4c6e49'],
    [5, 12, '#64875e'], [6, 12, '#bfd8b2'], [7, 12, '#bfd8b2'], [8, 12, '#92b386'], [9, 12, '#64875e'],
    // Left little sprout
    [5, 11, '#92b386'], [4, 10, '#bfd8b2'], [3, 9, '#e9f3df'], [4, 9, '#bfd8b2'],
    // Center upright tiny shoot
    [7, 11, '#92b386'], [7, 10, '#bfd8b2'], [8, 9, '#e9f3df'], [7, 8, '#e9f3df'],
    // Right stray leaf tip
    [10, 11, '#92b386'], [11, 10, '#bfd8b2'], [12, 10, '#e9f3df'],
  ];

  for (const [px, py, color] of pixels) {
    ctx.fillStyle = color;
    ctx.fillRect(px, py, 1, 1);
  }

  return finalizePixelTexture(canvas, 1, 1, true);
}

export interface FoliageTextureSet {
  palmBark: THREE.CanvasTexture;
  palmFrond: THREE.CanvasTexture;
  shrubLeaf: THREE.CanvasTexture;
  shrubBlossom: THREE.CanvasTexture;
  shrubDome: THREE.CanvasTexture;
  shrubSprout: THREE.CanvasTexture;
  grassTile: THREE.CanvasTexture;
  grassTuft: THREE.CanvasTexture;
  grassWildflower: THREE.CanvasTexture;
  dispose: () => void;
}

export function createFoliageTextures(): FoliageTextureSet {
  const palmBark = createPalmBarkTexture();
  const palmFrond = createPalmFrondTexture();
  const shrubLeaf = createShrubLeafTexture();
  const shrubBlossom = createShrubBlossomTexture();
  const shrubDome = createShrubDomeTexture();
  const shrubSprout = createShrubSproutTexture();
  const grassTile = createGrassTileTexture();
  const grassTuft = createGrassTuftTexture();
  const grassWildflower = createGrassWildflowerTexture();
  return {
    palmBark,
    palmFrond,
    shrubLeaf,
    shrubBlossom,
    shrubDome,
    shrubSprout,
    grassTile,
    grassTuft,
    grassWildflower,
    dispose: () => {
      palmBark.dispose();
      palmFrond.dispose();
      shrubLeaf.dispose();
      shrubBlossom.dispose();
      shrubDome.dispose();
      shrubSprout.dispose();
      grassTile.dispose();
      grassTuft.dispose();
      grassWildflower.dispose();
    },
  };
}
