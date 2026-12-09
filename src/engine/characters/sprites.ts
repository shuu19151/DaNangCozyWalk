import * as THREE from 'three';
import type {
  PlayerAppearance,
  PlayerHairStyle,
  PlayerOutfitColor,
  SpriteDirection,
  SpriteRole,
} from '../../types/game';

/**
 * 5-tone pixel art ramp with hue-shifted shadows (cooler) and highlights (warmer).
 * Index: [0] deepest shadow, [1] shadow, [2] base, [3] light, [4] specular highlight
 */
export type ShadeRamp = readonly [string, string, string, string, string];

export type AnimClip = 'idle' | 'walk' | 'interact' | 'swim' | 'float';

export type HatStyle = 'knit_beanie' | 'non_la' | 'fisherman_hat' | 'sunhat' | 'headscarf' | 'none';
export type PropStyle = 'none' | 'ganh' | 'camera' | 'kite' | 'apron_tray' | 'shaker';

export interface CharacterDesign {
  id: SpriteRole;
  isChild?: boolean;
  handDrawn?: 'tri_lam';
  skin: ShadeRamp;
  hair: ShadeRamp;
  hairStyle: 'tousled' | 'bob' | 'ponytail' | 'bun' | 'short_crop' | 'spiky_kid' | 'undercut';
  hat: HatStyle;
  hatRamp: ShadeRamp;
  hatBandRamp: ShadeRamp;
  shirtRamp: ShadeRamp;
  pantsRamp: ShadeRamp;
  shoesRamp: ShadeRamp;
  accentRamp: ShadeRamp;
  apronRamp?: ShadeRamp;
  prop: PropStyle;
  shortsOrRolled?: boolean;
  hasBackpack?: boolean;
}

// ============================================================================
// Curated 5-Tone Hue-Shifted Material Ramps (Edit colors freely here!)
// ============================================================================

const SKIN_LIGHT: ShadeRamp = ['#8b4c42', '#be7c64', '#ebb08a', '#fad0ad', '#ffe8cf'];
const SKIN_WARM: ShadeRamp = ['#7e443b', '#b3715a', '#e3a57f', '#f4c49e', '#ffdfc2'];
const SKIN_TANNED: ShadeRamp = ['#65352d', '#985942', '#c98762', '#dfaa82', '#f2caa6'];

const HAIR_DARK: ShadeRamp = ['#181322', '#261e2e', '#382d3e', '#524456', '#726273'];
const HAIR_CHESTNUT: ShadeRamp = ['#2b171b', '#472725', '#683c32', '#8f5946', '#b57d60'];
const HAIR_SALT_PEPPER: ShadeRamp = ['#22222c', '#383844', '#555460', '#7a7984', '#a4a3ad'];

const NON_LA_RAMP: ShadeRamp = ['#735830', '#9c7c45', '#cca965', '#ebcc88', '#fff0b8'];
const STRAW_BROWN_RAMP: ShadeRamp = ['#5c4223', '#825f34', '#ad8349', '#cfa668', '#ebca8c'];
const SUNHAT_CREAM_RAMP: ShadeRamp = ['#7b6345', '#a68b61', '#d2b684', '#edd6a6', '#fff2ce'];

const BAND_CRIMSON: ShadeRamp = ['#591a24', '#852832', '#b53b41', '#d95d59', '#f58c7d'];
const BAND_NAVY: ShadeRamp = ['#192640', '#263a5e', '#365582', '#5277a8', '#7da4cf'];
const BAND_CORAL: ShadeRamp = ['#6e252a', '#9c3638', '#cf504a', '#ed7667', '#ffa691'];

const SHOES_SANDAL: ShadeRamp = ['#382217', '#593725', '#825338', '#a87250', '#cc9872'];

const PLAYER_OUTFITS: Record<PlayerOutfitColor, {
  label: string;
  swatch: string;
  shirt: ShadeRamp;
  pants: ShadeRamp;
  shoes: ShadeRamp;
  hat: HatStyle;
  handDrawn?: CharacterDesign['handDrawn'];
  shortsOrRolled: boolean;
  hasBackpack: boolean;
}> = {
  striped_tee: {
    label: 'Măng Đen',
    swatch: '#dee6e7',
    shirt: ['#84949e', '#afbfc7', '#dee6e7', '#f1f2ef', '#fffaf2'],
    pants: ['#51718b', '#779bb3', '#9ec1d6', '#bad8e6', '#deedf1'],
    shoes: ['#424957', '#747f88', '#a5afb1', '#d4d9d5', '#eef0e6'],
    hat: 'knit_beanie',
    handDrawn: 'tri_lam',
    shortsOrRolled: false,
    hasBackpack: false,
  },
  sea_teal: {
    label: 'Xanh biển',
    swatch: '#2e7585',
    shirt: ['#153342', '#1e4d5e', '#2e7585', '#4c9ba6', '#7ec7c9'],
    pants: ['#232a3d', '#333e57', '#485675', '#667696', '#8d9cb8'],
    shoes: SHOES_SANDAL,
    hat: 'non_la',
    shortsOrRolled: true,
    hasBackpack: true,
  },
  terracotta: {
    label: 'Cam đất',
    swatch: '#bd5342',
    shirt: ['#5c2320', '#87362e', '#bd5342', '#de765d', '#f5a184'],
    pants: ['#4d3d2f', '#6e5945', '#967c60', '#b89f80', '#d9c4a5'],
    shoes: SHOES_SANDAL,
    hat: 'non_la',
    shortsOrRolled: true,
    hasBackpack: true,
  },
  cream_linen: {
    label: 'Trắng kem',
    swatch: '#ded5be',
    shirt: ['#665d50', '#8f8472', '#bfb49c', '#ded5be', '#f7f1df'],
    pants: ['#23362c', '#345242', '#497059', '#679176', '#91b89c'],
    shoes: SHOES_SANDAL,
    hat: 'non_la',
    shortsOrRolled: true,
    hasBackpack: true,
  },
  indigo: {
    label: 'Chàm Hội An',
    swatch: '#3a4f8c',
    shirt: ['#1b2345', '#283666', '#3a4f8c', '#5770b3', '#829cd6'],
    pants: ['#4a3829', '#6e543d', '#967454', '#b89470', '#dbba94'],
    shoes: SHOES_SANDAL,
    hat: 'non_la',
    shortsOrRolled: true,
    hasBackpack: true,
  },
};

export const PLAYER_HAIR_OPTIONS: ReadonlyArray<{ id: PlayerHairStyle; label: string }> = [
  { id: 'tousled', label: 'Ngắn gọn' },
  { id: 'bob', label: 'Ngang vai' },
  { id: 'ponytail', label: 'Đuôi ngựa' },
];

export const PLAYER_OUTFIT_OPTIONS: ReadonlyArray<{
  id: PlayerOutfitColor;
  label: string;
  swatch: string;
}> = (Object.keys(PLAYER_OUTFITS) as PlayerOutfitColor[]).map((id) => {
  const { label, swatch } = PLAYER_OUTFITS[id];
  return { id, label, swatch };
});

export const DEFAULT_PLAYER_APPEARANCE: PlayerAppearance = {
  hairStyle: 'tousled',
  outfitColor: 'striped_tee',
};

const SHOES_LEATHER: ShadeRamp = ['#291815', '#42281f', '#633e2c', '#85583f', '#ab7b5c'];
const APRON_CREAM: ShadeRamp = ['#6b6155', '#968b7a', '#c9bea9', '#e8dfd0', '#faf5ea'];

export const CHARACTER_DESIGNS: Record<Exclude<SpriteRole, 'player'>, CharacterDesign> = {
  coconut_seller: {
    id: 'coconut_seller',
    skin: SKIN_WARM,
    hair: HAIR_DARK,
    hairStyle: 'bun',
    hat: 'non_la',
    hatRamp: NON_LA_RAMP,
    hatBandRamp: BAND_CRIMSON,
    shirtRamp: ['#3a224d', '#583570', '#7e4f9c', '#a371bf', '#c99ce0'], // Áo bà ba tím
    pantsRamp: ['#181724', '#242336', '#34334a', '#4c4b66', '#6c6b87'],
    shoesRamp: SHOES_SANDAL,
    accentRamp: ['#59381d', '#82552d', '#b37a42', '#d49d61', '#f0c489'], // Bamboo gánh
    apronRamp: APRON_CREAM,
    prop: 'ganh',
  },
  fisherman: {
    id: 'fisherman',
    skin: SKIN_TANNED,
    hair: HAIR_SALT_PEPPER,
    hairStyle: 'short_crop',
    hat: 'fisherman_hat',
    hatRamp: STRAW_BROWN_RAMP,
    hatBandRamp: BAND_NAVY,
    shirtRamp: ['#192b42', '#264161', '#355c87', '#4f7cad', '#76a4d4'],
    pantsRamp: ['#241c1a', '#3b2e28', '#544339', '#735e50', '#967f6e'],
    shoesRamp: SHOES_SANDAL,
    accentRamp: ['#5e2b1c', '#8a4229', '#ba603b', '#db8258', '#f5ac82'], // Sash
    prop: 'none',
    shortsOrRolled: true,
  },
  tourist: {
    id: 'tourist',
    skin: SKIN_LIGHT,
    hair: HAIR_CHESTNUT,
    hairStyle: 'bob',
    hat: 'sunhat',
    hatRamp: SUNHAT_CREAM_RAMP,
    hatBandRamp: BAND_CORAL,
    shirtRamp: ['#632024', '#943233', '#c94c46', '#e66e60', '#ff9b87'],
    pantsRamp: ['#61594a', '#8c826e', '#bdb299', '#ded5be', '#f7f1df'],
    shoesRamp: SHOES_LEATHER,
    accentRamp: ['#1a1e2b', '#2b3142', '#42495e', '#626b85', '#929eb8'], // Camera
    prop: 'camera',
    shortsOrRolled: true,
  },
  kite_child: {
    id: 'kite_child',
    isChild: true,
    skin: SKIN_LIGHT,
    hair: HAIR_DARK,
    hairStyle: 'spiky_kid',
    hat: 'none',
    hatRamp: NON_LA_RAMP,
    hatBandRamp: BAND_CRIMSON,
    shirtRamp: ['#694815', '#9c6e22', '#d49d35', '#f0c254', '#ffe385'], // Sunny yellow tee
    pantsRamp: ['#1d3247', '#2b4a66', '#3d698c', '#588cb3', '#82b5d9'],
    shoesRamp: ['#5c1e1e', '#8c2d2d', '#bf4541', '#e0675e', '#fa968c'],
    accentRamp: ['#701e33', '#a62e49', '#db4664', '#f26d85', '#ffa1b0'], // Kite
    prop: 'kite',
    shortsOrRolled: true,
  },
  street_food_vendor: {
    id: 'street_food_vendor',
    skin: SKIN_WARM,
    hair: HAIR_DARK,
    hairStyle: 'bun',
    hat: 'headscarf',
    hatRamp: ['#69262e', '#993941', '#c75258', '#e67577', '#ffa3a1'], // Red-rose headscarf
    hatBandRamp: BAND_CORAL,
    shirtRamp: ['#22453b', '#326658', '#478c78', '#66b09a', '#94d6c0'], // Mint áo
    pantsRamp: ['#1e1f29', '#2e303d', '#434657', '#5e6275', '#828699'],
    shoesRamp: SHOES_SANDAL,
    accentRamp: ['#52321e', '#7a4b2c', '#ab6c41', '#cc8e60', '#ebba8d'], // Wooden tray
    apronRamp: APRON_CREAM,
    prop: 'apron_tray',
  },
  bartender: {
    id: 'bartender',
    skin: SKIN_WARM,
    hair: HAIR_DARK,
    hairStyle: 'undercut',
    hat: 'none',
    hatRamp: NON_LA_RAMP,
    hatBandRamp: BAND_NAVY,
    shirtRamp: ['#1c2c38', '#2a4152', '#3a5a70', '#547b94', '#79a4bd'], // Modern camp shirt
    pantsRamp: ['#161821', '#222533', '#323647', '#484e63', '#676e85'],
    shoesRamp: SHOES_LEATHER,
    accentRamp: ['#3b414d', '#5d6575', '#8690a3', '#b3bdd1', '#e2ebf7'], // Metal shaker
    prop: 'shaker',
  },
};

const PLAYER_GOLD_ACCENT: ShadeRamp = ['#6e3d0c', '#a66014', '#de8f26', '#f7b940', '#ffe580'];

function getPlayerDesign(appearance: PlayerAppearance): CharacterDesign {
  const outfit = PLAYER_OUTFITS[appearance.outfitColor];
  return {
    id: 'player',
    skin: SKIN_LIGHT,
    hair: HAIR_DARK,
    hairStyle: appearance.hairStyle,
    hat: outfit.hat,
    handDrawn: outfit.handDrawn,
    hatRamp: NON_LA_RAMP,
    hatBandRamp: PLAYER_GOLD_ACCENT,
    shirtRamp: outfit.shirt,
    pantsRamp: outfit.pants,
    shoesRamp: outfit.shoes,
    accentRamp: PLAYER_GOLD_ACCENT, // Distinct golden-amber coastal backpack & belt
    prop: 'none',
    shortsOrRolled: outfit.shortsOrRolled,
    hasBackpack: outfit.hasBackpack,
  };
}

// ============================================================================
// Offscreen Scratch Canvas + Selective Outline & Sun Rim-Light Post-Pass
// ============================================================================

const CELL_W = 32;
const CELL_H = 48;
const IDLE_FRAMES = 4;
const WALK_FRAMES = 6;
const INTERACT_FRAMES = 4;
const SWIM_FRAMES = 4;
const FLOAT_FRAMES = 2;
export const SHEET_COLS = IDLE_FRAMES + WALK_FRAMES + INTERACT_FRAMES; // 14 (NPCs)
export const PLAYER_SHEET_COLS = SHEET_COLS + SWIM_FRAMES + FLOAT_FRAMES; // 20 (Player)
export const SHEET_ROWS = 4; // down, up, left, right

/** World-space height from the bottom of the 1.34x2.02 sprite plane to the swim waterline row (y=38 of 48). */
export const PLAYER_SWIM_WATERLINE_OFFSET = ((CELL_H - 38) / CELL_H) * 2.02;

export const CLIP_OFFSETS: Record<AnimClip, { start: number; count: number }> = {
  idle: { start: 0, count: IDLE_FRAMES },
  walk: { start: IDLE_FRAMES, count: WALK_FRAMES },
  interact: { start: IDLE_FRAMES + WALK_FRAMES, count: INTERACT_FRAMES },
  swim: { start: SHEET_COLS, count: SWIM_FRAMES },
  float: { start: SHEET_COLS + SWIM_FRAMES, count: FLOAT_FRAMES },
};

const scratchCanvas = document.createElement('canvas');
scratchCanvas.width = CELL_W;
scratchCanvas.height = CELL_H;
const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true })!;
scratchCtx.imageSmoothingEnabled = false;

function fillPx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  w = 1,
  h = 1,
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * Applies selective darkened-neighbor outlines (never pure #000) and subtle warm rim lighting
 * on sun-facing upper-right silhouette edges, then stamps the 32x48 result onto the atlas.
 */
export function finalizeFrameWithOutlineAndRim(
  targetCtx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  w = CELL_W,
  h = CELL_H,
  srcCtx: CanvasRenderingContext2D = scratchCtx,
  isPlayer = false,
) {
  const img = srcCtx.getImageData(0, 0, w, h);
  const src = img.data;
  const outImg = targetCtx.createImageData(w, h);
  const dst = outImg.data;

  // Copy opaque pixels first and apply subtle warm sun-rim light on silhouette edges
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = src[i + 3];
      if (a > 128) {
        let r = src[i];
        let g = src[i + 1];
        let b = src[i + 2];

        const emptyRight = x + 1 >= w || src[(y * w + (x + 1)) * 4 + 3] <= 128;
        const emptyLeft = x - 1 < 0 || src[(y * w + (x - 1)) * 4 + 3] <= 128;
        const emptyTop = y - 1 < 0 || src[((y - 1) * w + x) * 4 + 3] <= 128;

        if (isPlayer) {
          // Stronger warm golden rim light on player silhouette so player pops against NPCs
          if (emptyRight || emptyTop || emptyLeft) {
            const rimMix = emptyTop ? 0.38 : 0.28;
            r = Math.min(255, Math.round(r * (1 - rimMix) + 255 * rimMix));
            g = Math.min(255, Math.round(g * (1 - rimMix) + 228 * rimMix));
            b = Math.min(255, Math.round(b * (1 - rimMix) + 132 * rimMix));
          }
        } else if (emptyRight || emptyTop) {
          const rimMix = emptyRight && emptyTop ? 0.28 : 0.16;
          r = Math.min(255, Math.round(r * (1 - rimMix) + 255 * rimMix));
          g = Math.min(255, Math.round(g * (1 - rimMix) + 234 * rimMix));
          b = Math.min(255, Math.round(b * (1 - rimMix) + 186 * rimMix));
        }

        dst[i] = r;
        dst[i + 1] = g;
        dst[i + 2] = b;
        dst[i + 3] = 255;
      } else {
        // Check 4-neighbors for selective dark outline (cooled darker tint of neighboring pixel)
        const neighbors = [
          y > 0 ? ((y - 1) * w + x) * 4 : -1,
          y + 1 < h ? ((y + 1) * w + x) * 4 : -1,
          x > 0 ? (y * w + (x - 1)) * 4 : -1,
          x + 1 < w ? (y * w + (x + 1)) * 4 : -1,
        ];
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let hits = 0;
        for (const ni of neighbors) {
          if (ni >= 0 && src[ni + 3] > 128) {
            sumR += src[ni];
            sumG += src[ni + 1];
            sumB += src[ni + 2];
            hits++;
          }
        }
        if (hits > 0) {
          const avgR = sumR / hits;
          const avgG = sumG / hits;
          const avgB = sumB / hits;
          if (isPlayer) {
            // Subtle warm amber-bronze outer outline tint on player sprite only
            dst[i] = Math.min(255, Math.max(46, Math.round(avgR * 0.34 + 34)));
            dst[i + 1] = Math.min(255, Math.max(30, Math.round(avgG * 0.27 + 20)));
            dst[i + 2] = Math.min(255, Math.max(18, Math.round(avgB * 0.16 + 8)));
          } else {
            dst[i] = Math.max(18, Math.round(avgR * 0.25 + 6));
            dst[i + 1] = Math.max(14, Math.round(avgG * 0.22 + 4));
            dst[i + 2] = Math.max(24, Math.round(avgB * 0.30 + 12));
          }
          dst[i + 3] = 255;
        }
      }
    }
  }

  targetCtx.putImageData(outImg, ox, oy);
}

// ============================================================================
// Layered Humanoid Pixel Art Renderer (32x48)
// ============================================================================

interface FrameMotion {
  clip: AnimClip;
  bobY: number;
  headBobY: number;
  swayPx: number;
  leftLegDx: number;
  leftLegDy: number;
  rightLegDx: number;
  rightLegDy: number;
  leftArmDy: number;
  rightArmDy: number;
  armSwing: number; // -2..+2 for profile
  blink: boolean;
  happyEyes: boolean;
  waveArm: boolean;
}

function getFrameMotion(clip: AnimClip, localFrame: number): FrameMotion {
  if (clip === 'idle') {
    const f = localFrame % IDLE_FRAMES;
    return {
      clip,
      bobY: f === 1 || f === 2 ? -1 : 0,
      headBobY: f === 2 ? -1 : 0,
      swayPx: f === 1 ? 1 : f === 3 ? -1 : 0,
      leftLegDx: 0,
      leftLegDy: 0,
      rightLegDx: 0,
      rightLegDy: 0,
      leftArmDy: f === 1 || f === 2 ? -1 : 0,
      rightArmDy: f === 1 || f === 2 ? -1 : 0,
      armSwing: 0,
      blink: f === 2,
      happyEyes: false,
      waveArm: false,
    };
  }

  if (clip === 'interact') {
    const f = localFrame % INTERACT_FRAMES;
    return {
      clip,
      bobY: f === 1 || f === 3 ? -1 : 0,
      headBobY: f === 1 ? -1 : f === 2 ? 1 : 0,
      swayPx: f === 1 ? 1 : f === 3 ? -1 : 0,
      leftLegDx: 0,
      leftLegDy: 0,
      rightLegDx: 0,
      rightLegDy: 0,
      leftArmDy: 0,
      rightArmDy: f === 0 ? -4 : f === 1 ? -5 : f === 2 ? -4 : -2,
      armSwing: f === 1 ? -2 : -1,
      blink: false,
      happyEyes: f === 1 || f === 2,
      waveArm: true,
    };
  }

  // 6-frame walk cycle: Contact A, Down A, Passing A, Contact B, Down B, Passing B
  const f = localFrame % WALK_FRAMES;
  const table: Array<Omit<FrameMotion, 'clip' | 'blink' | 'happyEyes' | 'waveArm'>> = [
    // 0: Contact A
    {
      bobY: 0,
      headBobY: 0,
      swayPx: -1,
      leftLegDx: -2,
      leftLegDy: 0,
      rightLegDx: 2,
      rightLegDy: 0,
      leftArmDy: 1,
      rightArmDy: -1,
      armSwing: 2,
    },
    // 1: Down A (absorb step, secondary lag)
    {
      bobY: 1,
      headBobY: 1,
      swayPx: -1,
      leftLegDx: -1,
      leftLegDy: 0,
      rightLegDx: 1,
      rightLegDy: -1,
      leftArmDy: 1,
      rightArmDy: 0,
      armSwing: 1,
    },
    // 2: Passing A (right foot lifts past left)
    {
      bobY: -1,
      headBobY: -1,
      swayPx: 0,
      leftLegDx: 0,
      leftLegDy: 0,
      rightLegDx: 0,
      rightLegDy: -2,
      leftArmDy: 0,
      rightArmDy: 0,
      armSwing: 0,
    },
    // 3: Contact B
    {
      bobY: 0,
      headBobY: 0,
      swayPx: 1,
      leftLegDx: 2,
      leftLegDy: 0,
      rightLegDx: -2,
      rightLegDy: 0,
      leftArmDy: -1,
      rightArmDy: 1,
      armSwing: -2,
    },
    // 4: Down B
    {
      bobY: 1,
      headBobY: 1,
      swayPx: 1,
      leftLegDx: 1,
      leftLegDy: -1,
      rightLegDx: -1,
      rightLegDy: 0,
      leftArmDy: 0,
      rightArmDy: 1,
      armSwing: -1,
    },
    // 5: Passing B (left foot lifts past right)
    {
      bobY: -1,
      headBobY: -1,
      swayPx: 0,
      leftLegDx: 0,
      leftLegDy: -2,
      rightLegDx: 0,
      rightLegDy: 0,
      leftArmDy: 0,
      rightArmDy: 0,
      armSwing: 0,
    },
  ];

  return {
    clip,
    ...table[f],
    blink: false,
    happyEyes: false,
    waveArm: false,
  };
}

function drawLegsAndShoes(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
) {
  const { pantsRamp, shoesRamp, skin, shortsOrRolled, isChild } = design;
  const legTop = baseY + (isChild ? 36 : 33) + m.bobY;
  const footBase = baseY + 44; // soles end at y=46

  if (dir === 'down' || dir === 'up') {
    const legH = shortsOrRolled ? (isChild ? 4 : 6) : isChild ? 7 : 10;
    const drawSingleLeg = (x: number, dy: number, shadeShift: number) => {
      const fy = footBase + dy;
      const pIdx = shadeShift;
      // Pants / shorts
      fillPx(ctx, x, legTop, pantsRamp[1 + pIdx], 4, legH);
      fillPx(ctx, x + 1, legTop, pantsRamp[2 + pIdx], 2, legH);
      if (shortsOrRolled) {
        // Folded cuff + exposed calf/ankle
        fillPx(ctx, x, legTop + legH - 1, pantsRamp[3], 4, 1);
        const calfH = Math.max(2, fy - (legTop + legH));
        fillPx(ctx, x + 1, legTop + legH, skin[2], 2, calfH);
        fillPx(ctx, x + 1, legTop + legH, skin[1], 1, 1);
      }
      // Sandals / Shoes
      fillPx(ctx, x, fy, shoesRamp[2], 4, 2);
      fillPx(ctx, x + 1, fy, shoesRamp[3], 2, 1);
      fillPx(ctx, x, fy + 2, shoesRamp[0], 4, 1); // sole
      if (shortsOrRolled) {
        // Toe / sandal strap hint
        fillPx(ctx, x + 1, fy + 1, skin[2], 2, 1);
        fillPx(ctx, x + 1, fy, shoesRamp[4], 2, 1);
      }
    };

    const lLift = m.leftLegDy < 0 ? m.leftLegDy : m.leftLegDx > 0 ? -1 : 0;
    const rLift = m.rightLegDy < 0 ? m.rightLegDy : m.rightLegDx > 0 ? -1 : 0;
    drawSingleLeg(11, lLift, 0);
    drawSingleLeg(17, rLift, 1);
  } else {
    const facingRight = dir === 'right';
    const legLen = shortsOrRolled ? (isChild ? 4 : 6) : isChild ? 7 : 10;
    const drawSideLeg = (dx: number, dy: number, isBack: boolean) => {
      const lx = 14 + dx;
      const fy = footBase + dy;
      const pBase = isBack ? pantsRamp[0] : pantsRamp[2];
      const pLight = isBack ? pantsRamp[1] : pantsRamp[3];
      fillPx(ctx, lx, legTop, pBase, 4, legLen);
      fillPx(ctx, lx + (facingRight ? 2 : 1), legTop, pLight, 1, legLen);
      if (shortsOrRolled) {
        fillPx(ctx, lx, legTop + legLen - 1, pantsRamp[3], 4, 1);
        const calfH = Math.max(2, fy - (legTop + legLen));
        fillPx(ctx, lx + 1, legTop + legLen, isBack ? skin[1] : skin[2], 2, calfH);
      }
      // Shoe / sandal facing direction
      const toeX = facingRight ? lx : lx - 1;
      fillPx(ctx, toeX, fy, isBack ? shoesRamp[1] : shoesRamp[2], 5, 2);
      fillPx(ctx, toeX + (facingRight ? 2 : 1), fy, shoesRamp[3], 2, 1);
      fillPx(ctx, toeX, fy + 2, shoesRamp[0], 5, 1);
    };

    const backDx = facingRight ? m.leftLegDx : m.rightLegDx;
    const backDy = facingRight ? m.leftLegDy : m.rightLegDy;
    const frontDx = facingRight ? m.rightLegDx : m.leftLegDx;
    const frontDy = facingRight ? m.rightLegDy : m.leftLegDy;

    drawSideLeg(backDx, backDy, true);
    drawSideLeg(frontDx, frontDy, false);
  }
}

function drawBackAccessory(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
) {
  const ty = baseY + (design.isChild ? 26 : 22) + m.bobY;

  // Shoulder pole & baskets behind coconut seller in front/side views
  if (design.prop === 'ganh' && dir !== 'up') {
    const poleY = ty + 1 + Math.round(m.swayPx * 0.4);
    fillPx(ctx, 2, poleY, design.accentRamp[2], 28, 2);
    fillPx(ctx, 3, poleY, design.accentRamp[4], 26, 1);
    // Left & right hanging ropes + woven baskets
    for (const bx of [3, 25]) {
      fillPx(ctx, bx + 1, poleY + 2, design.accentRamp[0], 1, 5);
      fillPx(ctx, bx + 2, poleY + 2, design.accentRamp[1], 1, 5);
      const bskY = poleY + 7 + (m.bobY > 0 ? 1 : 0);
      fillPx(ctx, bx, bskY, design.accentRamp[1], 4, 4);
      fillPx(ctx, bx + 1, bskY + 1, design.accentRamp[3], 2, 2);
      // Tiny green coconuts inside
      fillPx(ctx, bx + 1, bskY - 1, '#4f8f3b', 2, 1);
    }
  }

  // Kite floating above/behind the child
  if (design.prop === 'kite') {
    const kx = dir === 'left' ? 23 : dir === 'right' ? 4 : 23;
    const ky = baseY + 3 + m.swayPx;
    // Taut string down toward hand
    fillPx(ctx, kx + 2, ky + 6, '#e8dec6', 1, 14);
    // Diamond kite
    fillPx(ctx, kx + 2, ky, design.accentRamp[3], 2, 7);
    fillPx(ctx, kx + 1, ky + 1, design.accentRamp[2], 4, 5);
    fillPx(ctx, kx, ky + 2, design.accentRamp[4], 6, 3);
    fillPx(ctx, kx + 2, ky + 2, '#f7d863', 2, 2);
    // Tail ribbons fluttering
    fillPx(ctx, kx + 2 + (m.swayPx > 0 ? 1 : 0), ky + 7, '#58b3d1', 1, 3);
    fillPx(ctx, kx + 3 - (m.swayPx > 0 ? 1 : 0), ky + 10, '#f29f4b', 1, 2);
  }
}

function drawBackHair(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
) {
  const hy = baseY + (design.isChild ? 15 : 10) + m.bobY + m.headBobY;
  const { hair, hairStyle } = design;

  if (hairStyle === 'bob' && dir !== 'up') {
    // Soft bob peeks around neck behind face
    fillPx(ctx, 9, hy + 5, hair[1], 14, 7);
    fillPx(ctx, 10, hy + 6, hair[2], 12, 6);
  } else if (hairStyle === 'ponytail') {
    const sway = m.swayPx;
    if (dir === 'down') {
      fillPx(ctx, 19 + sway, hy + 6, hair[1], 3, 7);
      fillPx(ctx, 20 + sway, hy + 7, hair[3], 1, 5);
    } else if (dir === 'left' || dir === 'right') {
      const px = dir === 'right' ? 7 + sway : 20 + sway;
      fillPx(ctx, px, hy + 5, hair[1], 5, 8);
      fillPx(ctx, px + 1, hy + 6, hair[3], 2, 6);
      fillPx(ctx, px + (dir === 'right' ? 3 : 0), hy + 5, '#d65149', 2, 2); // hair tie
    }
  }
}

function drawTorsoAndOutfit(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
) {
  const { shirtRamp, apronRamp, accentRamp, skin, prop, isChild } = design;
  const ty = baseY + (isChild ? 26 : 22) + m.bobY;
  const th = isChild ? 10 : 12;

  if (design.handDrawn === 'tri_lam') {
    const profile = dir === 'left' || dir === 'right';
    const x = profile ? 10 : 9;
    const width = profile ? 12 : 14;
    fillPx(ctx, x, ty, shirtRamp[1], width, 13);
    fillPx(ctx, x + 1, ty, shirtRamp[2], width - 2, 12);
    for (let row = 2; row < 12; row += 2) {
      fillPx(ctx, x + 1, ty + row, shirtRamp[1], width - 2, 1);
      fillPx(ctx, x + 3, ty + row - 1, shirtRamp[3], width - 6, 1);
    }
    fillPx(ctx, 13, ty, shirtRamp[4], 6, 2);
    if (dir === 'down') fillPx(ctx, 14, ty, skin[2], 4, 1);

    // Canvas strap crosses from the left shoulder to the right hip.
    for (let row = 0; row < 12; row++) {
      const step = Math.floor(row * 0.8);
      const strapX = profile ? 15 : dir === 'down' ? 19 - step : 10 + step;
      fillPx(ctx, strapX, ty + row, '#8d8274', 3, 1);
      fillPx(ctx, strapX + 1, ty + row, '#d2c7b2', 2, 1);
    }
    if (dir !== 'left') {
      const bagX = dir === 'up' ? 19 : 9;
      fillPx(ctx, bagX, ty + 10, '#403d40', 6, 5);
      fillPx(ctx, bagX + 1, ty + 10, '#756d63', 5, 2);
      fillPx(ctx, bagX + 2, ty + 11, '#b1a897', 2, 1);
    }
    return;
  }

  if (dir === 'down' || dir === 'up') {
    // Main torso silhouette (width 12 at x=10..21)
    fillPx(ctx, 10, ty, shirtRamp[1], 12, th);
    fillPx(ctx, 11, ty, shirtRamp[2], 10, th - 1);
    fillPx(ctx, 12, ty + 1, shirtRamp[3], 6, th - 3);
    // Side & hem fold shading
    fillPx(ctx, 10, ty + th - 2, shirtRamp[0], 12, 2);
    fillPx(ctx, 12, ty + th - 3, shirtRamp[1], 2, 2);
    fillPx(ctx, 18, ty + th - 3, shirtRamp[1], 2, 2);

    // Hem sway on walk
    if (m.clip === 'walk' && m.swayPx !== 0) {
      fillPx(ctx, 10 + (m.swayPx > 0 ? 1 : -1), ty + th - 1, shirtRamp[1], 12, 1);
    }

    if (dir === 'down') {
      // Collar / V-neck + neck skin
      fillPx(ctx, 14, ty - 1, skin[1], 4, 2);
      fillPx(ctx, 14, ty, shirtRamp[4], 1, 2);
      fillPx(ctx, 17, ty, shirtRamp[4], 1, 2);
      fillPx(ctx, 15, ty, skin[2], 2, 2);

      // Role-specific torso details
      if (apronRamp) {
        // Apron bib, waist ties & front pocket
        fillPx(ctx, 12, ty + 3, apronRamp[2], 8, th - 2);
        fillPx(ctx, 13, ty + 3, apronRamp[3], 6, th - 3);
        fillPx(ctx, 10, ty + 5, apronRamp[1], 12, 1); // waist strap
        fillPx(ctx, 13, ty + 6, apronRamp[1], 6, 3); // pocket
        fillPx(ctx, 14, ty + 7, apronRamp[4], 4, 1);
      } else if (prop === 'camera') {
        // Crossbody strap & compact camera
        fillPx(ctx, 12, ty + 1, accentRamp[0], 2, 3);
        fillPx(ctx, 14, ty + 3, accentRamp[1], 2, 3);
        fillPx(ctx, 15, ty + 5, accentRamp[1], 5, 4);
        fillPx(ctx, 16, ty + 6, accentRamp[3], 3, 2);
        fillPx(ctx, 17, ty + 6, '#87e3f5', 2, 2); // camera lens glint
      } else if (prop === 'shaker') {
        // Modern camp-collar placket & chest pocket
        fillPx(ctx, 15, ty + 2, shirtRamp[0], 2, 7);
        fillPx(ctx, 15, ty + 3, shirtRamp[4], 1, 1); // button
        fillPx(ctx, 15, ty + 6, shirtRamp[4], 1, 1);
        fillPx(ctx, 18, ty + 3, shirtRamp[1], 3, 3);
      } else {
        // Casual linen placket / belt
        fillPx(ctx, 15, ty + 2, shirtRamp[4], 2, 3);
        fillPx(ctx, 11, ty + th - 2, accentRamp[1], 10, 1);
      }
    } else {
      // Back view (`up`)
      fillPx(ctx, 14, ty - 1, skin[1], 4, 2);
      if (design.hasBackpack) {
        // Woven coastal backpack
        fillPx(ctx, 11, ty + 2, accentRamp[1], 10, 8);
        fillPx(ctx, 12, ty + 2, accentRamp[3], 8, 6);
        fillPx(ctx, 12, ty + 5, accentRamp[0], 8, 1); // flap shadow
        fillPx(ctx, 15, ty + 5, '#f0ce75', 2, 2); // brass buckle
      } else if (apronRamp) {
        // Apron bow tied at back
        fillPx(ctx, 11, ty + 5, apronRamp[2], 10, 1);
        fillPx(ctx, 14, ty + 5, apronRamp[4], 4, 3);
      } else if (design.prop === 'ganh') {
        // Bamboo gánh resting across upper back
        fillPx(ctx, 2, ty + 2, accentRamp[2], 28, 2);
        fillPx(ctx, 3, ty + 2, accentRamp[4], 26, 1);
      }
    }
  } else {
    // Side view (`left` / `right`)
    const facingRight = dir === 'right';
    fillPx(ctx, 11, ty, shirtRamp[1], 10, th);
    fillPx(ctx, 12, ty, shirtRamp[2], 8, th - 1);
    fillPx(ctx, facingRight ? 15 : 12, ty + 1, shirtRamp[3], 4, th - 3);
    fillPx(ctx, 11, ty + th - 2, shirtRamp[0], 10, 2);

    if (design.hasBackpack) {
      const bx = facingRight ? 9 : 20;
      fillPx(ctx, bx, ty + 2, accentRamp[1], 3, 7);
      fillPx(ctx, bx + (facingRight ? 0 : 1), ty + 3, accentRamp[3], 2, 4);
    }
    if (apronRamp) {
      const ax = facingRight ? 16 : 11;
      fillPx(ctx, ax, ty + 3, apronRamp[2], 5, th - 2);
      fillPx(ctx, ax + 1, ty + 4, apronRamp[3], 3, th - 4);
    }
    if (prop === 'camera') {
      const cx = facingRight ? 18 : 11;
      fillPx(ctx, cx, ty + 5, accentRamp[1], 4, 3);
      fillPx(ctx, cx + (facingRight ? 2 : 0), ty + 6, '#87e3f5', 1, 1);
    }
  }
}

function drawArms(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
  side: 'far' | 'near' | 'both',
) {
  const { shirtRamp, skin, prop, accentRamp, isChild } = design;
  const ty = baseY + (isChild ? 26 : 22) + m.bobY;
  const sleeveH = isChild ? 4 : 5;
  const armH = isChild ? 4 : 5;

  const drawSingleFrontArm = (x: number, dy: number, raised: boolean) => {
    const ay = ty + 1 + dy;
    fillPx(ctx, x, ay, shirtRamp[2], 3, sleeveH);
    fillPx(ctx, x, ay + sleeveH - 1, shirtRamp[3], 3, 1);
    if (raised) {
      fillPx(ctx, x, ay - 2, skin[3], 3, 3);
    } else {
      fillPx(ctx, x, ay + sleeveH, skin[2], 3, armH);
      fillPx(ctx, x + 1, ay + sleeveH + 1, skin[3], 1, armH - 2);
    }
  };

  if (dir === 'down' || dir === 'up') {
    if (side === 'both') {
      drawSingleFrontArm(7, m.leftArmDy, false);
      drawSingleFrontArm(22, m.rightArmDy, m.waveArm);

      // Props held in hand
      if (dir === 'down') {
        if (prop === 'shaker' && !m.waveArm) {
          fillPx(ctx, 22, ty + 4, accentRamp[2], 3, 5);
          fillPx(ctx, 23, ty + 3, accentRamp[4], 1, 4);
        } else if (prop === 'apron_tray') {
          fillPx(ctx, 6, ty + 8, accentRamp[2], 6, 2);
          fillPx(ctx, 7, ty + 7, '#f2cf7e', 4, 1);
        }
      }
    }
  } else {
    const facingRight = dir === 'right';
    const swing = side === 'far' ? -m.armSwing : m.armSwing;
    const ax = 14 + swing;
    const ay = ty + 1 + (side === 'near' && m.waveArm ? -3 : 0);
    const sCol = side === 'far' ? shirtRamp[0] : shirtRamp[2];
    const hCol = side === 'far' ? skin[1] : skin[2];

    fillPx(ctx, ax, ay, sCol, 4, sleeveH);
    fillPx(ctx, ax + (facingRight ? 1 : 0), ay + sleeveH, hCol, 3, armH);
    if (side === 'near' && prop === 'shaker' && !m.waveArm) {
      fillPx(ctx, ax + (facingRight ? 3 : -1), ay + sleeveH + 1, accentRamp[3], 2, 4);
    }
  }
}

// Hand-pixelled at atlas resolution. Dots leave the silhouette transparent.
const FACE_TONES: Record<string, string> = {
  h: '#2a2230', t: '#7a5535', f: '#ffe4bf', l: '#fff0d8',
  n: '#edb99a', s: '#d3aa86',
};

// The neutral eye pixels are stamped separately so blinking keeps the cheeks intact.
const TRI_LAM_FACE = [
  '.hhhhhhhhhhhh.',
  '.hhhhhhhhhhhh.',
  '.hhhhhhhhhhhh.',
  '.hhhhhhhhhhhh.',
  '.hhhhhhhhhhhh.', // dark fringe under the beanie
  '.thhhlllhhhlt.', // brows
  '.tllllllllllt.',
  '.tfffffffffft.',
  '.tffffnnfffft.', // nose
  '.sffffffffffs.',
  '..sffffffffs..',
  '...sffffffs...',
  '....sffffs....',
];

const TRI_LAM_PROFILE = [
  '.hhhhhhhhhhh..',
  '.hhhhhhhhhhhh.',
  '.hhhhhhhhhhhh.',
  '.hhhhhhhhhhh..',
  '.hhhhhsllnll..',
  '.hhhhstllllt..',
  '.hhhtstllllt..',
  '.hhstffflfffl.',
  '..hssffflfffn.',
  '..hsfffflffs..',
  '...ssffflffs..',
  '....sfffffs...',
  '.....sfffs....',
];

function drawTriLamFace(ctx: CanvasRenderingContext2D, dir: SpriteDirection, y: number, m: FrameMotion) {
  const front = dir === 'down';
  const rows = front ? TRI_LAM_FACE : TRI_LAM_PROFILE;
  ctx.save();
  if (dir === 'left') {
    ctx.translate(CELL_W, 0);
    ctx.scale(-1, 1);
  }
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const tone = FACE_TONES[row[dx]];
      if (tone) fillPx(ctx, 9 + dx, y + dy, tone);
    }
  });
  for (const x of front ? [12, 18] : [18]) {
    if (m.blink || m.happyEyes) {
      fillPx(ctx, x, y + 6, '#9a6549', 2, 1);
      if (m.happyEyes) fillPx(ctx, x + 1, y + 5, '#9a6549');
    } else {
      fillPx(ctx, x - 1, y + 6, '#fff7e9');
      fillPx(ctx, x, y + 6, '#e79761');
      fillPx(ctx, x + 1, y + 6, '#813d29');
    }
  }
  ctx.restore();
}

function drawHeadAndFace(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
) {
  const { skin, hair, hairStyle, isChild } = design;
  const hy = baseY + (isChild ? 14 : 10) + m.bobY + m.headBobY;
  const headW = 12;
  const headH = isChild ? 12 : 12;
  const hx = 10;

  if (design.handDrawn === 'tri_lam' && dir !== 'up') {
    drawTriLamFace(ctx, dir, hy, m);
    return;
  }

  if (dir === 'up') {
    // Back of head covered in layered hair + subtle ear tips
    fillPx(ctx, hx - 1, hy + 4, skin[1], 1, 3);
    fillPx(ctx, hx + headW, hy + 4, skin[1], 1, 3);
    fillPx(ctx, hx, hy, hair[1], headW, headH);
    fillPx(ctx, hx + 1, hy + 1, hair[2], headW - 2, headH - 3);
    fillPx(ctx, hx + 2, hy + 2, hair[3], headW - 5, 4);
    fillPx(ctx, hx + 1, hy + headH - 2, hair[0], headW - 2, 2);
    if (hairStyle === 'ponytail') {
      const sway = m.swayPx;
      fillPx(ctx, 14 + sway, hy + 5, '#d65149', 4, 2);
      fillPx(ctx, 13 + sway, hy + 7, hair[2], 6, 8);
      fillPx(ctx, 15 + sway, hy + 8, hair[3], 2, 6);
    } else if (hairStyle === 'bun') {
      fillPx(ctx, 13, hy + 5, hair[0], 6, 4);
      fillPx(ctx, 14, hy + 5, hair[3], 4, 2);
    }
    return;
  }

  if (dir === 'down') {
    // Ears
    fillPx(ctx, hx - 1, hy + 5, skin[1], 1, 3);
    fillPx(ctx, hx + headW, hy + 5, skin[1], 1, 3);

    // Base face oval with 5-tone skin shading
    fillPx(ctx, hx + 1, hy, skin[2], headW - 2, headH);
    fillPx(ctx, hx, hy + 2, skin[2], headW, headH - 3);
    // Forehead & cheekbone highlights
    fillPx(ctx, hx + 2, hy + 1, skin[3], headW - 4, 5);
    fillPx(ctx, hx + 3, hy + 2, skin[4], headW - 7, 2);
    // Jaw / chin shadow
    fillPx(ctx, hx + 1, hy + headH - 2, skin[1], headW - 2, 2);
    fillPx(ctx, hx + 2, hy + headH - 1, skin[0], headW - 4, 1);

    // Expressive eyebrows
    fillPx(ctx, hx + 2, hy + 4, hair[1], 3, 1);
    fillPx(ctx, hx + 7, hy + 4, hair[1], 3, 1);

    // Crisp readable eyes
    if (m.blink) {
      fillPx(ctx, hx + 2, hy + 7, hair[0], 3, 1);
      fillPx(ctx, hx + 7, hy + 7, hair[0], 3, 1);
    } else if (m.happyEyes) {
      fillPx(ctx, hx + 2, hy + 6, hair[0], 3, 1);
      fillPx(ctx, hx + 3, hy + 5, hair[0], 1, 1);
      fillPx(ctx, hx + 7, hy + 6, hair[0], 3, 1);
      fillPx(ctx, hx + 8, hy + 5, hair[0], 1, 1);
    } else {
      // Left eye
      fillPx(ctx, hx + 2, hy + 6, '#f7f5f0', 1, 2); // sclera
      fillPx(ctx, hx + 3, hy + 6, '#1f1b2e', 2, 3); // dark iris
      fillPx(ctx, hx + 4, hy + 6, '#ffffff', 1, 1); // catchlight
      // Right eye
      fillPx(ctx, hx + 9, hy + 6, '#f7f5f0', 1, 2);
      fillPx(ctx, hx + 7, hy + 6, '#1f1b2e', 2, 3);
      fillPx(ctx, hx + 8, hy + 6, '#ffffff', 1, 1);
    }

    // Rosy cheeks + nose hint + friendly smile
    fillPx(ctx, hx + 1, hy + 8, '#eb8a7c', 2, 1);
    fillPx(ctx, hx + 9, hy + 8, '#eb8a7c', 2, 1);
    fillPx(ctx, hx + 5, hy + 8, skin[1], 2, 1); // nose shadow
    fillPx(ctx, hx + 5, hy + 10, m.happyEyes ? '#b8544b' : skin[0], 2, 1);
  } else {
    // Profile view (`left` / `right`)
    const facingRight = dir === 'right';
    fillPx(ctx, hx + 1, hy, skin[2], headW - 2, headH);
    fillPx(ctx, hx, hy + 2, skin[2], headW, headH - 3);
    // Profile nose protrusion
    const noseX = facingRight ? hx + headW : hx - 1;
    fillPx(ctx, noseX, hy + 6, skin[3], 1, 3);
    // Highlight on front cheek/forehead
    fillPx(ctx, facingRight ? hx + 5 : hx + 2, hy + 2, skin[3], 5, 5);
    fillPx(ctx, hx + 1, hy + headH - 2, skin[1], headW - 2, 2);

    // Side eye + eyebrow
    const eyeX = facingRight ? hx + 8 : hx + 2;
    fillPx(ctx, eyeX, hy + 4, hair[1], 3, 1);
    if (m.blink) {
      fillPx(ctx, eyeX, hy + 7, hair[0], 2, 1);
    } else {
      fillPx(ctx, eyeX, hy + 6, '#1f1b2e', 2, 3);
      fillPx(ctx, eyeX + (facingRight ? 1 : 0), hy + 6, '#ffffff', 1, 1);
    }
    // Cheek & small smile
    fillPx(ctx, facingRight ? hx + 7 : hx + 3, hy + 8, '#eb8a7c', 2, 1);
    fillPx(ctx, facingRight ? hx + 9 : hx + 2, hy + 10, skin[0], 2, 1);

    // Ear
    const earX = facingRight ? hx + 3 : hx + 7;
    fillPx(ctx, earX, hy + 6, skin[1], 2, 3);
  }
}

function drawFrontHair(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
) {
  if (dir === 'up') return;
  const { hair, hairStyle, isChild } = design;
  const hy = baseY + (isChild ? 14 : 10) + m.bobY + m.headBobY;
  const hx = 10;
  const sway = m.swayPx;

  if (dir === 'down') {
    // Top crown & shaded bangs
    fillPx(ctx, hx + 1, hy - 1, hair[2], 10, 3);
    fillPx(ctx, hx, hy + 1, hair[1], 12, 3);
    fillPx(ctx, hx + 2, hy, hair[3], 7, 2);

    if (hairStyle === 'tousled' || hairStyle === 'spiky_kid') {
      fillPx(ctx, hx + 1, hy + 3, hair[2], 3, 2);
      fillPx(ctx, hx + 5, hy + 3, hair[2], 2, 2);
      fillPx(ctx, hx + 8, hy + 3, hair[2], 3, 2);
      fillPx(ctx, hx, hy + 2, hair[1], 2, 4); // sideburns
      fillPx(ctx, hx + 10, hy + 2, hair[1], 2, 4);
      if (hairStyle === 'spiky_kid') {
        fillPx(ctx, hx + 3, hy - 2, hair[3], 2, 2);
        fillPx(ctx, hx + 7, hy - 2, hair[2], 2, 2);
      }
    } else if (hairStyle === 'bob') {
      // Curtain bangs + cheek-framing locks
      fillPx(ctx, hx, hy + 2, hair[2], 2, 9);
      fillPx(ctx, hx + 10, hy + 2, hair[2], 2, 9);
      fillPx(ctx, hx + 1 + (sway > 0 ? 1 : 0), hy + 9, hair[1], 1, 3);
      fillPx(ctx, hx + 10 + (sway < 0 ? -1 : 0), hy + 9, hair[1], 1, 3);
      fillPx(ctx, hx + 2, hy + 3, hair[3], 3, 2);
      fillPx(ctx, hx + 7, hy + 3, hair[3], 3, 2);
    } else if (hairStyle === 'ponytail' || hairStyle === 'bun') {
      // Swept parting
      fillPx(ctx, hx + 1, hy + 2, hair[3], 4, 2);
      fillPx(ctx, hx + 6, hy + 2, hair[2], 5, 2);
      fillPx(ctx, hx, hy + 3, hair[1], 1, 3);
      fillPx(ctx, hx + 11, hy + 3, hair[1], 1, 3);
    } else if (hairStyle === 'undercut' || hairStyle === 'short_crop') {
      fillPx(ctx, hx + 3, hy - 1, hair[3], 6, 3);
      fillPx(ctx, hx + 1, hy + 2, hair[1], 2, 2);
      fillPx(ctx, hx + 9, hy + 2, hair[1], 2, 2);
    }
  } else {
    // Profile hair
    const facingRight = dir === 'right';
    const backX = facingRight ? hx : hx + 5;
    fillPx(ctx, hx + 1, hy - 1, hair[2], 10, 3);
    fillPx(ctx, backX, hy + 1, hair[1], 7, 6);
    fillPx(ctx, backX + 1, hy + 2, hair[3], 4, 3);
    // Front bang lock
    const bangX = facingRight ? hx + 9 : hx + 1;
    fillPx(ctx, bangX, hy + 2, hair[2], 3, 2);
    if (hairStyle === 'bob') {
      fillPx(ctx, backX, hy + 5, hair[2], 5, 6);
    }
  }
}

function drawHatAndRibbons(
  ctx: CanvasRenderingContext2D,
  design: CharacterDesign,
  dir: SpriteDirection,
  m: FrameMotion,
  baseY: number,
) {
  const { hat, hatRamp, hatBandRamp, isChild } = design;
  if (hat === 'none') return;

  const hy = baseY + (isChild ? 14 : 10) + m.bobY + m.headBobY;
  const sway = m.swayPx;

  if (design.handDrawn === 'tri_lam') {
    // Short runs of contrasting yarn follow the curved crown and folded cuff.
    const yarn = ['#884057', '#bf5359', '#945774', '#c16f67', '#55877b', '#d6aa76'];
    const widths = [6, 10, 12, 14, 14, 16, 16, 16, 16, 14];
    widths.forEach((width, row) => {
      const x = 16 - width / 2;
      const y = hy - 6 + row;
      const band = [0, 0, 1, 1, 2, 3, 4, 4, 5, 2][row];
      fillPx(ctx, x, y, yarn[band], width, 1);
      for (let stitch = 2 + row % 2; stitch < width - 1; stitch += 4) {
        fillPx(ctx, x + stitch, y, yarn[(band + 1) % yarn.length], 1, 1);
      }
    });
    return;
  }

  if (hat === 'non_la') {
    // Classic Vietnamese nón lá: crisp conical geometry with woven ribbing & quai nón
    const topY = hy - 7;
    fillPx(ctx, 15, topY, hatRamp[3], 2, 2);
    fillPx(ctx, 13, topY + 2, hatRamp[2], 6, 2);
    fillPx(ctx, 10, topY + 4, hatRamp[2], 12, 2);
    fillPx(ctx, 7, topY + 6, hatRamp[2], 18, 2);
    fillPx(ctx, 4, topY + 8, hatRamp[1], 24, 2);
    fillPx(ctx, 5, topY + 8, hatRamp[3], 22, 1);
    // Sunlit right slope highlight
    fillPx(ctx, 16, topY + 1, hatRamp[4], 2, 2);
    fillPx(ctx, 16, topY + 3, hatRamp[4], 4, 2);
    fillPx(ctx, 17, topY + 5, hatRamp[4], 5, 2);
    fillPx(ctx, 18, topY + 7, hatRamp[4], 6, 1);
    // Underside shadow
    fillPx(ctx, 5, topY + 9, hatRamp[0], 22, 1);
    // Silk chin ribbon (quai nón) curving neatly below cheeks with subtle sway
    if (dir !== 'up') {
      fillPx(ctx, 11, topY + 11, hatBandRamp[2], 1, 4);
      fillPx(ctx, 20, topY + 11, hatBandRamp[2], 1, 4);
      fillPx(ctx, 12 + (sway > 0 ? 1 : 0), topY + 15, hatBandRamp[1], 8, 1);
      fillPx(ctx, 14 + sway, topY + 16, hatBandRamp[3], 4, 1);
    } else {
      // Back band trim
      fillPx(ctx, 8, topY + 8, hatBandRamp[2], 16, 1);
    }
  } else if (hat === 'fisherman_hat') {
    // Wide weathered woven hat with floppy brim
    const topY = hy - 5;
    fillPx(ctx, 11, topY, hatRamp[2], 10, 4);
    fillPx(ctx, 13, topY + 1, hatRamp[3], 6, 2);
    fillPx(ctx, 11, topY + 3, hatBandRamp[2], 10, 1);
    fillPx(ctx, 5, topY + 4, hatRamp[1], 22, 2);
    fillPx(ctx, 6 + (sway > 0 ? 1 : 0), topY + 4, hatRamp[3], 20, 1);
    fillPx(ctx, 6, topY + 5, hatRamp[0], 20, 1);
  } else if (hat === 'sunhat') {
    // Floppy resort sunhat with coral bow
    const topY = hy - 5;
    fillPx(ctx, 10, topY, hatRamp[3], 12, 4);
    fillPx(ctx, 12, topY + 1, hatRamp[4], 8, 2);
    fillPx(ctx, 10, topY + 3, hatBandRamp[2], 12, 1);
    fillPx(ctx, 4, topY + 4, hatRamp[2], 24, 2);
    fillPx(ctx, 5, topY + 4, hatRamp[4], 22, 1);
    // Decorative bow & trailing ribbon (1px sway)
    const bowX = dir === 'left' ? 9 : 20;
    fillPx(ctx, bowX, topY + 2, hatBandRamp[3], 3, 2);
    fillPx(ctx, bowX + 1 + sway, topY + 4, hatBandRamp[2], 1, 3);
  } else if (hat === 'headscarf') {
    // Tied cozy Vietnamese headscarf over top/back of hair
    const topY = hy - 2;
    fillPx(ctx, 9, topY, hatRamp[2], 14, 4);
    fillPx(ctx, 11, topY, hatRamp[4], 9, 2);
    if (dir === 'up') {
      fillPx(ctx, 9, topY + 3, hatRamp[1], 14, 6);
      fillPx(ctx, 14 + sway, topY + 8, hatRamp[3], 4, 4);
    }
  }
}

function drawHumanoidFrame(
  targetCtx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  design: CharacterDesign,
  dir: SpriteDirection,
  clip: AnimClip,
  localFrame: number,
) {
  scratchCtx.clearRect(0, 0, CELL_W, CELL_H);
  const m = getFrameMotion(clip, localFrame);
  const baseY = 0;

  drawBackAccessory(scratchCtx, design, dir, m, baseY);
  drawBackHair(scratchCtx, design, dir, m, baseY);

  if (dir === 'left' || dir === 'right') {
    drawArms(scratchCtx, design, dir, m, baseY, 'far');
  }

  drawLegsAndShoes(scratchCtx, design, dir, m, baseY);
  drawTorsoAndOutfit(scratchCtx, design, dir, m, baseY);

  if (dir === 'down' || dir === 'up') {
    drawArms(scratchCtx, design, dir, m, baseY, 'both');
  }

  drawHeadAndFace(scratchCtx, design, dir, m, baseY);
  drawFrontHair(scratchCtx, design, dir, m, baseY);

  if (dir === 'left' || dir === 'right') {
    drawArms(scratchCtx, design, dir, m, baseY, 'near');
  }

  drawHatAndRibbons(scratchCtx, design, dir, m, baseY);

  finalizeFrameWithOutlineAndRim(
    targetCtx,
    ox,
    oy,
    CELL_W,
    CELL_H,
    scratchCtx,
    design.id === 'player',
  );
}

/**
 * Renders a 32x48 pixel-art swimming or idle floating frame showing only the
 * character's head, hat/hair, upper shoulders, directional swimming arms,
 * and a crisp waterline foam collar (lower body cleanly submerged).
 */
function drawSwimFrame(
  targetCtx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  design: CharacterDesign,
  dir: SpriteDirection,
  clip: 'swim' | 'float',
  localFrame: number,
) {
  scratchCtx.clearRect(0, 0, CELL_W, CELL_H);
  const isFloat = clip === 'float';
  const f = isFloat ? localFrame % FLOAT_FRAMES : localFrame % SWIM_FRAMES;
  const waterY = 38;
  const baseY = 12; // Shifts head to y~22..33, shoulders to y~33..37, right above waterY=38
  const bobY = isFloat ? (f === 1 ? -1 : 0) : f === 1 || f === 3 ? -1 : 0;

  const m: FrameMotion = {
    clip,
    bobY,
    headBobY: 0,
    swayPx: isFloat ? (f === 1 ? 1 : 0) : f === 0 ? -1 : f === 2 ? 1 : 0,
    leftLegDx: 0,
    leftLegDy: 0,
    rightLegDx: 0,
    rightLegDy: 0,
    leftArmDy: 0,
    rightArmDy: 0,
    armSwing: 0,
    blink: false,
    happyEyes: !isFloat && f === 2,
    waveArm: false,
  };

  const { skin, shirtRamp } = design;
  const shoulderY = baseY + 21 + bobY;

  // Back hair (clipped above waterline below)
  drawBackHair(scratchCtx, design, dir, m, baseY);

  // Far arm for profile freestyle stroke
  if (!isFloat && (dir === 'left' || dir === 'right')) {
    const facingRight = dir === 'right';
    if (f === 2) {
      // Far arm reaching forward over water surface
      const rx = facingRight ? 20 : 6;
      fillPx(scratchCtx, rx, shoulderY - 1, skin[1], 5, 2);
      fillPx(scratchCtx, facingRight ? rx + 4 : rx - 1, shoulderY, skin[2], 2, 2);
    }
  }

  // Upper shoulders & collar peeking cleanly above water surface
  if (dir === 'down' || dir === 'up') {
    fillPx(scratchCtx, 9, shoulderY, shirtRamp[1], 14, 5);
    fillPx(scratchCtx, 10, shoulderY, shirtRamp[2], 12, 4);
    fillPx(scratchCtx, 11, shoulderY, shirtRamp[3], 10, 2);
    // Neck
    fillPx(scratchCtx, 14, shoulderY - 1, skin[1], 4, 2);
    if (dir === 'down') {
      fillPx(scratchCtx, 14, shoulderY, skin[2], 4, 1);
    }
  } else {
    const facingRight = dir === 'right';
    fillPx(scratchCtx, 10, shoulderY, shirtRamp[1], 12, 5);
    fillPx(scratchCtx, 11, shoulderY, shirtRamp[2], 10, 4);
    fillPx(scratchCtx, facingRight ? 13 : 11, shoulderY, shirtRamp[3], 6, 2);
    fillPx(scratchCtx, 14, shoulderY - 1, skin[1], 4, 2);
  }

  // Directional swimming / floating arms above water surface
  if (dir === 'down' || dir === 'up') {
    if (isFloat) {
      // Relaxed arms gently buoyed at sides
      const ay = shoulderY + 2;
      fillPx(scratchCtx, 6, ay, shirtRamp[2], 3, 2);
      fillPx(scratchCtx, 4, ay + 1, skin[2], 3, 2);
      fillPx(scratchCtx, 23, ay, shirtRamp[2], 3, 2);
      fillPx(scratchCtx, 25, ay + 1, skin[2], 3, 2);
    } else if (f === 0) {
      // Reach forward / inward
      fillPx(scratchCtx, 7, shoulderY + 2, shirtRamp[2], 3, 2);
      fillPx(scratchCtx, 9, shoulderY + 3, skin[3], 3, 2);
      fillPx(scratchCtx, 22, shoulderY + 2, shirtRamp[2], 3, 2);
      fillPx(scratchCtx, 20, shoulderY + 3, skin[3], 3, 2);
    } else if (f === 1) {
      // Wide outward breaststroke sweep
      fillPx(scratchCtx, 6, shoulderY + 1, shirtRamp[3], 3, 2);
      fillPx(scratchCtx, 3, shoulderY + 1, skin[3], 4, 2);
      fillPx(scratchCtx, 23, shoulderY + 1, shirtRamp[3], 3, 2);
      fillPx(scratchCtx, 25, shoulderY + 1, skin[3], 4, 2);
    } else if (f === 2) {
      // Pull back with lifted elbows
      fillPx(scratchCtx, 5, shoulderY, shirtRamp[2], 4, 3);
      fillPx(scratchCtx, 2, shoulderY + 2, skin[2], 3, 2);
      fillPx(scratchCtx, 23, shoulderY, shirtRamp[2], 4, 3);
      fillPx(scratchCtx, 27, shoulderY + 2, skin[2], 3, 2);
    } else {
      // Smooth glide recovery
      fillPx(scratchCtx, 7, shoulderY + 2, shirtRamp[1], 3, 2);
      fillPx(scratchCtx, 6, shoulderY + 3, skin[2], 2, 2);
      fillPx(scratchCtx, 22, shoulderY + 2, shirtRamp[1], 3, 2);
      fillPx(scratchCtx, 24, shoulderY + 3, skin[2], 2, 2);
    }
  } else {
    const facingRight = dir === 'right';
    if (isFloat) {
      const fx = facingRight ? 20 : 8;
      const bx = facingRight ? 7 : 21;
      fillPx(scratchCtx, fx, shoulderY + 2, skin[2], 4, 2);
      fillPx(scratchCtx, bx, shoulderY + 2, shirtRamp[2], 4, 2);
    } else if (f === 0) {
      // High arcing freestyle arm recovery
      const ax = facingRight ? 15 : 10;
      fillPx(scratchCtx, ax, shoulderY - 3, shirtRamp[3], 4, 3);
      fillPx(scratchCtx, facingRight ? ax + 3 : ax - 3, shoulderY - 4, skin[3], 4, 2);
    } else if (f === 1) {
      // Forward hand entry into water
      const ax = facingRight ? 20 : 5;
      fillPx(scratchCtx, facingRight ? 18 : 10, shoulderY, shirtRamp[3], 4, 2);
      fillPx(scratchCtx, ax, shoulderY + 1, skin[3], 6, 2);
    } else if (f === 2) {
      // Pulling stroke underneath shoulder
      const ax = facingRight ? 13 : 15;
      fillPx(scratchCtx, ax, shoulderY + 2, shirtRamp[2], 4, 2);
    } else {
      // Trailing arm lifting behind shoulder
      const ax = facingRight ? 6 : 21;
      fillPx(scratchCtx, facingRight ? 9 : 19, shoulderY + 1, shirtRamp[2], 4, 2);
      fillPx(scratchCtx, ax, shoulderY, skin[2], 4, 2);
    }
  }

  // Head, face, front hair, and signature nón lá hat
  drawHeadAndFace(scratchCtx, design, dir, m, baseY);
  drawFrontHair(scratchCtx, design, dir, m, baseY);
  drawHatAndRibbons(scratchCtx, design, dir, m, baseY);

  // Strictly clip any submerged pixels below waterline
  scratchCtx.clearRect(0, waterY, CELL_W, CELL_H - waterY);

  // Bake selective pixel-art outline & rim-light for the above-water body first
  finalizeFrameWithOutlineAndRim(
    targetCtx,
    ox,
    oy,
    CELL_W,
    CELL_H,
    scratchCtx,
    design.id === 'player',
  );

  // Paint crisp retro pixel-art waterline foam collar & tiny stroke droplets directly on top
  const foamHi = '#f4fbfc';
  const foamMid = '#9fe2e8';
  const foamShade = '#4da9bf';
  const collarW = isFloat ? (f === 1 ? 18 : 16) : f === 1 || f === 2 ? 22 : 18;
  const collarX = Math.round(16 - collarW / 2);

  fillPx(targetCtx, ox + collarX, oy + waterY - 1, foamHi, collarW, 1);
  fillPx(targetCtx, ox + collarX + 1, oy + waterY, foamMid, collarW - 2, 1);
  fillPx(targetCtx, ox + collarX + 3, oy + waterY + 1, foamShade, Math.max(4, collarW - 6), 1);

  if (!isFloat) {
    // Subtle splash pixel accents matching active arm stroke
    if (f === 1) {
      if (dir === 'down' || dir === 'up') {
        fillPx(targetCtx, ox + 2, oy + waterY - 2, foamHi, 2, 1);
        fillPx(targetCtx, ox + 28, oy + waterY - 2, foamHi, 2, 1);
      } else {
        const sx = dir === 'right' ? 26 : 4;
        fillPx(targetCtx, ox + sx, oy + waterY - 3, foamHi, 2, 1);
        fillPx(targetCtx, ox + sx + (dir === 'right' ? 1 : -1), oy + waterY - 4, foamMid, 1, 1);
      }
    } else if (f === 2) {
      if (dir === 'down' || dir === 'up') {
        fillPx(targetCtx, ox + 1, oy + waterY - 1, foamMid, 2, 1);
        fillPx(targetCtx, ox + 29, oy + waterY - 1, foamMid, 2, 1);
      } else {
        const bx = dir === 'right' ? 4 : 26;
        fillPx(targetCtx, ox + bx, oy + waterY - 2, foamHi, 2, 1);
      }
    }
  }
}

// ============================================================================
// Sprite Sheet Cache & Three.js CanvasTexture Creation
// ============================================================================

export interface SpriteSheetAsset {
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  cols: number;
  rows: number;
}

const DIRECTION_ROWS: Record<SpriteDirection, number> = {
  down: 0,
  up: 1,
  left: 2,
  right: 3,
};

const bakedCanvasCache = new Map<string, HTMLCanvasElement>();

function getHumanoidCacheKey(role: SpriteRole, appearance?: PlayerAppearance): string {
  if (role === 'player') {
    const a = appearance ?? DEFAULT_PLAYER_APPEARANCE;
    return `player:${a.hairStyle}:${a.outfitColor}`;
  }
  return role;
}

function getOrBakeHumanoidCanvas(
  role: SpriteRole,
  appearance?: PlayerAppearance,
): HTMLCanvasElement {
  const key = getHumanoidCacheKey(role, appearance);
  const existing = bakedCanvasCache.get(key);
  if (existing) return existing;

  const design =
    role === 'player'
      ? getPlayerDesign(appearance ?? DEFAULT_PLAYER_APPEARANCE)
      : CHARACTER_DESIGNS[role];

  const cols = role === 'player' ? PLAYER_SHEET_COLS : SHEET_COLS;
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W * cols;
  canvas.height = CELL_H * SHEET_ROWS;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const dirs: SpriteDirection[] = ['down', 'up', 'left', 'right'];
  for (let r = 0; r < dirs.length; r++) {
    const dir = dirs[r];
    for (let f = 0; f < IDLE_FRAMES; f++) {
      drawHumanoidFrame(ctx, (CLIP_OFFSETS.idle.start + f) * CELL_W, r * CELL_H, design, dir, 'idle', f);
    }
    for (let f = 0; f < WALK_FRAMES; f++) {
      drawHumanoidFrame(ctx, (CLIP_OFFSETS.walk.start + f) * CELL_W, r * CELL_H, design, dir, 'walk', f);
    }
    for (let f = 0; f < INTERACT_FRAMES; f++) {
      drawHumanoidFrame(
        ctx,
        (CLIP_OFFSETS.interact.start + f) * CELL_W,
        r * CELL_H,
        design,
        dir,
        'interact',
        f,
      );
    }
    if (role === 'player') {
      for (let f = 0; f < SWIM_FRAMES; f++) {
        drawSwimFrame(ctx, (CLIP_OFFSETS.swim.start + f) * CELL_W, r * CELL_H, design, dir, 'swim', f);
      }
      for (let f = 0; f < FLOAT_FRAMES; f++) {
        drawSwimFrame(ctx, (CLIP_OFFSETS.float.start + f) * CELL_W, r * CELL_H, design, dir, 'float', f);
      }
    }
  }

  bakedCanvasCache.set(key, canvas);
  return canvas;
}

export function createCharacterSpriteSheet(
  role: SpriteRole,
  appearance?: PlayerAppearance,
): SpriteSheetAsset {
  const cols = role === 'player' ? PLAYER_SHEET_COLS : SHEET_COLS;
  const canvas = getOrBakeHumanoidCanvas(role, appearance);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(1 / cols, 1 / SHEET_ROWS);
  setSpriteCell(texture, 'down', 0, cols, SHEET_ROWS);
  texture.needsUpdate = true;

  return { texture, canvas, cols, rows: SHEET_ROWS };
}

export type CustomFrameOverlay = (
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  dir: SpriteDirection,
  clip: 'idle' | 'walk',
  frame: number,
) => void;

/**
 * Bakes a 10-column (4 idle + 6 walk) x 4-row layered 32x48 pixel-art sheet
 * using the exact same procedural renderer as interactable NPCs.
 */
export function createCustomCharacterSpriteSheet(
  cacheKey: string,
  design: CharacterDesign,
  overlay?: CustomFrameOverlay,
): SpriteSheetAsset {
  const cols = IDLE_FRAMES + WALK_FRAMES;
  let canvas = bakedCanvasCache.get(cacheKey);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = CELL_W * cols;
    canvas.height = CELL_H * SHEET_ROWS;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const dirs: SpriteDirection[] = ['down', 'up', 'left', 'right'];
    for (let r = 0; r < dirs.length; r++) {
      const dir = dirs[r];
      for (let f = 0; f < IDLE_FRAMES; f++) {
        const ox = f * CELL_W;
        const oy = r * CELL_H;
        drawHumanoidFrame(ctx, ox, oy, design, dir, 'idle', f);
        if (overlay) overlay(ctx, ox, oy, dir, 'idle', f);
      }
      for (let f = 0; f < WALK_FRAMES; f++) {
        const ox = (IDLE_FRAMES + f) * CELL_W;
        const oy = r * CELL_H;
        drawHumanoidFrame(ctx, ox, oy, design, dir, 'walk', f);
        if (overlay) overlay(ctx, ox, oy, dir, 'walk', f);
      }
    }
    bakedCanvasCache.set(cacheKey, canvas);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(1 / cols, 1 / SHEET_ROWS);
  setSpriteCell(texture, 'down', 0, cols, SHEET_ROWS);
  texture.needsUpdate = true;

  return { texture, canvas, cols, rows: SHEET_ROWS };
}

export function setSpriteCell(
  texture: THREE.CanvasTexture,
  dir: SpriteDirection,
  frameCol: number,
  cols = SHEET_COLS,
  rows = SHEET_ROWS,
) {
  const row = DIRECTION_ROWS[dir];
  const col = ((frameCol % cols) + cols) % cols;
  // Three.js UV origin is bottom-left
  texture.offset.set(col / cols, 1 - (row + 1) / rows);
}

/**
 * Renders a crisp zoomed-in 64x64 portrait data URL from the cached 32x48 front idle frame.
 */
export function createPortraitDataUrl(
  role: SpriteRole,
  appearance?: PlayerAppearance,
): string {
  const sheet = getOrBakeHumanoidCanvas(role, appearance);
  const big = document.createElement('canvas');
  big.width = 64;
  big.height = 64;
  const bctx = big.getContext('2d')!;
  bctx.imageSmoothingEnabled = false;
  // Crop the head & upper shoulders cleanly for crisp 64x64 UI portrait
  bctx.drawImage(sheet, 0, 0, 32, 32, 0, 0, 64, 64);
  return big.toDataURL();
}

export function createCharacterPreviewDataUrl(appearance: PlayerAppearance): string {
  const sheet = getOrBakeHumanoidCanvas('player', appearance);
  const out = document.createElement('canvas');
  out.width = 64;
  out.height = 96;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(sheet, 0, 0, CELL_W, CELL_H, 0, 0, 64, 96);
  return out.toDataURL();
}

// ============================================================================
// High-Detail Animals (32x32 per frame with 4-5 tone ramps & selective outlines)
// ============================================================================

const animalScratch = document.createElement('canvas');
animalScratch.width = 32;
animalScratch.height = 32;
const animalScratchCtx = animalScratch.getContext('2d', { willReadFrequently: true })!;
animalScratchCtx.imageSmoothingEnabled = false;

/**
 * 32x32 Seagull sprite atlas (4 cols x 2 rows = 128x64):
 * - Row 0: 4-frame wing flap glide cycle
 * - Row 1: 4-frame beach walk / peck cycle
 */
export function createSeagullTexture(): THREE.CanvasTexture {
  const cacheKey = 'animal:seagull';
  let canvas = bakedCanvasCache.get(cacheKey);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const whiteRamp: ShadeRamp = ['#67788f', '#9ab0c7', '#dce6f2', '#f5f8fc', '#ffffff'];
    const wingTip: ShadeRamp = ['#1b2333', '#2b364d', '#3d4a63', '#5a6882', '#7d8ca6'];
    const beakRamp: ShadeRamp = ['#803c14', '#b8621c', '#e68e2e', '#f5b349', '#ffe082'];

    const drawFlyFrame = (col: number, phase: number) => {
      animalScratchCtx.clearRect(0, 0, 32, 32);
      const bodyY = phase === 0 ? 15 : phase === 1 ? 16 : phase === 2 ? 17 : 16;
      const wingLift = phase === 0 ? -7 : phase === 1 ? -2 : phase === 2 ? 5 : -1;

      // Far wing
      fillPx(animalScratchCtx, 13, bodyY + wingLift, whiteRamp[1], 6, 4);
      fillPx(animalScratchCtx, 15, bodyY + wingLift - 1, wingTip[2], 4, 2);

      // Torso & tail
      fillPx(animalScratchCtx, 8, bodyY, whiteRamp[1], 13, 5);
      fillPx(animalScratchCtx, 10, bodyY, whiteRamp[3], 10, 3);
      fillPx(animalScratchCtx, 6, bodyY + 1, whiteRamp[2], 3, 2);
      // Head & beak
      fillPx(animalScratchCtx, 20, bodyY - 2, whiteRamp[4], 5, 4);
      fillPx(animalScratchCtx, 23, bodyY - 1, '#1c2233', 1, 1);
      fillPx(animalScratchCtx, 25, bodyY, beakRamp[2], 4, 2);
      fillPx(animalScratchCtx, 26, bodyY, beakRamp[4], 2, 1);

      // Near wing with primary tip feathers
      fillPx(animalScratchCtx, 10, bodyY + 1 + Math.round(wingLift * 0.8), whiteRamp[3], 9, 4);
      fillPx(animalScratchCtx, 7, bodyY + 1 + wingLift, wingTip[1], 5, 3);
      fillPx(animalScratchCtx, 11, bodyY + 2 + Math.round(wingLift * 0.8), whiteRamp[4], 6, 2);

      // Tucked orange feet
      fillPx(animalScratchCtx, 9, bodyY + 4, beakRamp[1], 3, 1);
      finalizeFrameWithOutlineAndRim(ctx, col * 32, 0, 32, 32, animalScratchCtx);
    };

    const drawWalkFrame = (col: number, f: number) => {
      animalScratchCtx.clearRect(0, 0, 32, 32);
      const peck = f === 2 ? 2 : 0;
      const lFoot = f === 1 ? -1 : 0;
      const rFoot = f === 3 ? -1 : 0;

      // Legs
      fillPx(animalScratchCtx, 13, 24 + lFoot, beakRamp[1], 2, 5);
      fillPx(animalScratchCtx, 13, 28 + lFoot, beakRamp[2], 4, 2);
      fillPx(animalScratchCtx, 17, 24 + rFoot, beakRamp[2], 2, 5);
      fillPx(animalScratchCtx, 17, 28 + rFoot, beakRamp[3], 4, 2);

      // Body & folded slate-tipped wing
      fillPx(animalScratchCtx, 9, 17 + peck, whiteRamp[2], 12, 8);
      fillPx(animalScratchCtx, 11, 17 + peck, whiteRamp[4], 9, 4);
      fillPx(animalScratchCtx, 8, 18 + peck, whiteRamp[1], 9, 4);
      fillPx(animalScratchCtx, 6, 19 + peck, wingTip[2], 4, 3);

      // Head & beak
      fillPx(animalScratchCtx, 18, 12 + peck * 2, whiteRamp[3], 6, 6);
      fillPx(animalScratchCtx, 20, 12 + peck * 2, whiteRamp[4], 3, 3);
      fillPx(animalScratchCtx, 22, 14 + peck * 2, '#1c2233', 1, 1);
      fillPx(animalScratchCtx, 24, 15 + peck * 2, beakRamp[2], 4, 2);

      finalizeFrameWithOutlineAndRim(ctx, col * 32, 32, 32, 32, animalScratchCtx);
    };

    for (let i = 0; i < 4; i++) {
      drawFlyFrame(i, i);
      drawWalkFrame(i, i);
    }
    bakedCanvasCache.set(cacheKey, canvas);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(0.25, 0.5);
  tex.offset.set(0, 0.5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 32x32 Sand Crab sprite atlas (4 cols x 1 row = 128x32) for sideways scuttle.
 */
export function createCrabTexture(): THREE.CanvasTexture {
  const cacheKey = 'animal:crab';
  let canvas = bakedCanvasCache.get(cacheKey);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const shellRamp: ShadeRamp = ['#631b1a', '#9c2d23', '#d64b33', '#f27852', '#ffb085'];
    const legOffsets = [
      [0, -1, 0],
      [-1, 0, -1],
      [0, 1, 0],
      [1, -1, 1],
    ];

    for (let f = 0; f < 4; f++) {
      animalScratchCtx.clearRect(0, 0, 32, 32);
      const bob = f % 2 === 1 ? -1 : 0;
      const [lo0, lo1, lo2] = legOffsets[f];

      // 6 animated legs (3 left, 3 right)
      const drawLeg = (sx: number, dir: number, dy: number) => {
        fillPx(animalScratchCtx, sx, 22 + bob, shellRamp[1], 3 * dir, 2);
        fillPx(animalScratchCtx, sx + 2 * dir, 24 + dy, shellRamp[2], 2 * dir, 4);
        fillPx(animalScratchCtx, sx + 3 * dir, 27 + dy, shellRamp[0], 2 * dir, 2);
      };
      drawLeg(10, -1, lo0);
      drawLeg(9, -1, lo1);
      drawLeg(11, -1, lo2);
      drawLeg(22, 1, -lo0);
      drawLeg(23, 1, -lo1);
      drawLeg(21, 1, -lo2);

      // Pincer claws raised & snapping gently
      const clawY = 10 + (f === 2 ? -1 : 0);
      fillPx(animalScratchCtx, 6, clawY + 4, shellRamp[1], 3, 3);
      fillPx(animalScratchCtx, 4, clawY, shellRamp[2], 5, 5);
      fillPx(animalScratchCtx, 5, clawY, shellRamp[4], 3, 2);
      fillPx(animalScratchCtx, 23, clawY + 4, shellRamp[1], 3, 3);
      fillPx(animalScratchCtx, 23, clawY, shellRamp[2], 5, 5);
      fillPx(animalScratchCtx, 24, clawY, shellRamp[4], 3, 2);

      // Carapace shell
      fillPx(animalScratchCtx, 9, 16 + bob, shellRamp[1], 14, 8);
      fillPx(animalScratchCtx, 10, 15 + bob, shellRamp[2], 12, 8);
      fillPx(animalScratchCtx, 11, 15 + bob, shellRamp[3], 10, 4);
      fillPx(animalScratchCtx, 13, 16 + bob, shellRamp[4], 5, 2);

      // Eyestalks
      fillPx(animalScratchCtx, 12, 12 + bob, shellRamp[1], 2, 3);
      fillPx(animalScratchCtx, 18, 12 + bob, shellRamp[1], 2, 3);
      fillPx(animalScratchCtx, 12, 11 + bob, '#1a151c', 2, 2);
      fillPx(animalScratchCtx, 18, 11 + bob, '#1a151c', 2, 2);

      finalizeFrameWithOutlineAndRim(ctx, f * 32, 0, 32, 32, animalScratchCtx);
    }

    bakedCanvasCache.set(cacheKey, canvas);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(0.25, 1);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 32x32 Stray Coastal Cat sprite atlas (4 cols x 2 rows = 128x64):
 * - Row 0: 4-frame idle (tail curl, ear twitch, blink)
 * - Row 1: 4-frame walk (paw stride + swaying tail)
 */
export function createCatTexture(coat: 'ginger' | 'calico'): THREE.CanvasTexture {
  const cacheKey = `animal:cat:${coat}`;
  let canvas = bakedCanvasCache.get(cacheKey);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const mainFur: ShadeRamp =
      coat === 'ginger'
        ? ['#6e371b', '#a35629', '#d67c3c', '#f0a660', '#ffd096']
        : ['#695f58', '#998e85', '#d6cfc7', '#ede8e1', '#fffcf7'];
    const patchColor = coat === 'ginger' ? mainFur[1] : '#30272d';
    const gingerPatch = '#d67c3c';

    const drawCatFrame = (col: number, row: number, isWalk: boolean, f: number) => {
      animalScratchCtx.clearRect(0, 0, 32, 32);
      const bob = isWalk && f % 2 === 1 ? -1 : 0;
      const tailSwish = f === 1 ? -1 : f === 3 ? 1 : 0;
      const earTwitch = !isWalk && f === 1 ? 1 : 0;

      // Tail curling up cleanly behind body
      fillPx(animalScratchCtx, 5, 13 + tailSwish, mainFur[2], 3, 7);
      fillPx(animalScratchCtx, 4, 11 + tailSwish, mainFur[3], 3, 3);
      fillPx(animalScratchCtx, 6, 18 + tailSwish, patchColor, 3, 3);

      // Paws & legs
      const stride = isWalk ? (f === 0 ? -1 : f === 2 ? 1 : 0) : 0;
      fillPx(animalScratchCtx, 9 - stride, 24, mainFur[1], 3, 6);
      fillPx(animalScratchCtx, 12 + stride, 24, mainFur[2], 3, 6);
      fillPx(animalScratchCtx, 17 - stride, 24, mainFur[1], 3, 6);
      fillPx(animalScratchCtx, 20 + stride, 24, mainFur[3], 3, 6);
      fillPx(animalScratchCtx, 20 + stride, 28, '#fff7eb', 3, 2); // little white socks

      // Torso
      fillPx(animalScratchCtx, 8, 17 + bob, mainFur[2], 15, 8);
      fillPx(animalScratchCtx, 10, 17 + bob, mainFur[3], 11, 4);
      fillPx(animalScratchCtx, 11, 18 + bob, patchColor, 4, 4);
      if (coat === 'calico') {
        fillPx(animalScratchCtx, 15, 17 + bob, gingerPatch, 4, 4);
      }

      // Red collar bell
      fillPx(animalScratchCtx, 20, 18 + bob, '#c93e3e', 3, 3);
      fillPx(animalScratchCtx, 22, 21 + bob, '#ffd45e', 2, 2);

      // Head & pointed ears
      fillPx(animalScratchCtx, 18, 9 + bob, mainFur[2], 9, 9);
      fillPx(animalScratchCtx, 20, 10 + bob, mainFur[3], 6, 5);
      fillPx(animalScratchCtx, 18, 6 + bob + earTwitch, patchColor, 3, 3);
      fillPx(animalScratchCtx, 24, 6 + bob, mainFur[2], 3, 3);
      fillPx(animalScratchCtx, 25, 7 + bob, '#f29e96', 1, 2);

      // Face: green-amber eyes, pink nose, blink on idle f===2
      if (!isWalk && f === 2) {
        fillPx(animalScratchCtx, 21, 13 + bob, '#1e1924', 2, 1);
        fillPx(animalScratchCtx, 25, 13 + bob, '#1e1924', 2, 1);
      } else {
        fillPx(animalScratchCtx, 21, 12 + bob, '#58b86b', 2, 2);
        fillPx(animalScratchCtx, 21, 12 + bob, '#1e1924', 1, 2);
        fillPx(animalScratchCtx, 25, 12 + bob, '#58b86b', 2, 2);
        fillPx(animalScratchCtx, 25, 12 + bob, '#1e1924', 1, 2);
      }
      fillPx(animalScratchCtx, 24, 15 + bob, '#eb8a82', 2, 1);

      finalizeFrameWithOutlineAndRim(ctx, col * 32, row * 32, 32, 32, animalScratchCtx);
    };

    for (let i = 0; i < 4; i++) {
      drawCatFrame(i, 0, false, i);
      drawCatFrame(i, 1, true, i);
    }
    bakedCanvasCache.set(cacheKey, canvas);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(0.25, 0.5);
  tex.offset.set(0, 0.5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 32x32 Crisp golden downward chevron locator arrow with soft outer glow & selective dark border.
 */
export function createPlayerLocatorArrowTexture(): THREE.CanvasTexture {
  const cacheKey = 'ui:player-locator-arrow';
  let canvas = bakedCanvasCache.get(cacheKey);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    // Soft radial golden glow aura behind pixel arrow
    const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255, 226, 112, 0.62)');
    grad.addColorStop(0.55, 'rgba(255, 194, 64, 0.25)');
    grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);

    // Crisp pixel chevron/arrow pointing down
    const rows: Array<[number, number, string]> = [
      // Dark selective outline
      [11, 5, '#472a0b'],
      [10, 6, '#472a0b'],
      [9, 7, '#472a0b'],
      [6, 8, '#472a0b'],
      [5, 9, '#472a0b'],
      [6, 10, '#472a0b'],
      [7, 11, '#472a0b'],
      [8, 12, '#472a0b'],
      [9, 13, '#472a0b'],
      [10, 14, '#472a0b'],
      [11, 15, '#472a0b'],
      [12, 16, '#472a0b'],
      [13, 17, '#472a0b'],
      [14, 18, '#472a0b'],
      [15, 19, '#472a0b'],
    ];
    // Draw outer diamond/arrow silhouette
    fillPx(ctx, 12, 5, '#472a0b', 8, 9);
    fillPx(ctx, 7, 13, '#472a0b', 18, 3);
    fillPx(ctx, 8, 16, '#472a0b', 16, 2);
    fillPx(ctx, 10, 18, '#472a0b', 12, 2);
    fillPx(ctx, 12, 20, '#472a0b', 8, 2);
    fillPx(ctx, 14, 22, '#472a0b', 4, 2);
    fillPx(ctx, 15, 24, '#472a0b', 2, 1);

    // Golden gradient fill inside arrow
    void rows;
    fillPx(ctx, 13, 6, '#ffb830', 6, 8);
    fillPx(ctx, 14, 6, '#ffe066', 4, 7);
    fillPx(ctx, 15, 7, '#fff4b0', 2, 5);

    fillPx(ctx, 8, 14, '#f09c1f', 16, 2);
    fillPx(ctx, 10, 16, '#ffbe38', 12, 2);
    fillPx(ctx, 12, 18, '#ffcf4d', 8, 2);
    fillPx(ctx, 14, 20, '#ffe47a', 4, 2);
    fillPx(ctx, 15, 22, '#fff7c2', 2, 1);

    // Top-left specular glint
    fillPx(ctx, 9, 14, '#fff4b0', 13, 1);
    fillPx(ctx, 14, 7, '#fff8cc', 2, 7);

    bakedCanvasCache.set(cacheKey, canvas);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

