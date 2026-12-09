import * as THREE from 'three';
import type { BoExpression, SpriteDirection } from '../../types/game';
import {
  finalizeFrameWithOutlineAndRim,
  setSpriteCell,
  type ShadeRamp,
  type SpriteSheetAsset,
} from './sprites';

// ============================================================================
// Editable Palette for Companion "Bơ" (5-tone hue-shifted ramps)
// Index: [0] deepest shadow, [1] shadow, [2] base, [3] light, [4] highlight
// ============================================================================

export const BO_PALETTE = {
  /** Dark brown-black wavy shoulder-length hair with subtle warm specular highlights */
  hair: ['#140f17', '#211922', '#31252f', '#4a3b44', '#6b585f'] as ShadeRamp,
  /** Light skin tone with cool-rose shadows and warm highlights */
  skin: ['#8d5048', '#c3856f', '#f0bb99', '#fcd8ba', '#ffeedb'] as ShadeRamp,
  /** Soft cheek blush */
  blush: '#ef9c92',
  /** Warm friendly smile / lip tone */
  lip: '#b36158',
  /** Dark expressive eye tone */
  eye: '#1c1824',
  /** Thin clear-framed glasses (translucent-looking pale cool frame + tiny white glint) */
  glassesFrame: '#bfd0de',
  glassesBridge: '#9ab0c4',
  glassesGlint: '#ffffff',
  /** Oversized navy blazer (double-breasted, boxy shoulders, notch lapels, cuff folds) */
  blazer: ['#10192b', '#1a2842', '#26395c', '#3b527c', '#58729e'] as ShadeRamp,
  /** Subtle horn/brass-tinted dark blazer buttons */
  button: '#121826',
  buttonHi: '#5a6a87',
  /** Sage-green fitted t-shirt visible under the open/double-breasted blazer */
  sageTee: ['#374f41', '#52705e', '#769982', '#9abaa3', '#c2dbc7'] as ShadeRamp,
  /** Black high-waisted wide-leg trousers with deep slate-indigo fold highlights */
  trousers: ['#0e1017', '#181c26', '#242936', '#383f50', '#50596e'] as ShadeRamp,
  /** White chunky sneakers with light gray sole line */
  sneaker: ['#7e8794', '#a8b1bd', '#d6dde6', '#eef2f7', '#ffffff'] as ShadeRamp,
  sneakerSole: '#aeb6c2',
  /** Thin silver bracelet on left wrist + tiny warm glint accent */
  bracelet: '#dce6f0',
  braceletGlint: '#ffe49e',
  /** Tiny smartphone for the "take a photo" emote */
  phoneBody: '#283244',
  phoneScreen: '#9ce0ff',
  phoneFlash: '#fff4c4',
  /** Portrait card background tint (soft muted sage-slate) */
  portraitBg: '#233b35',
};

// ============================================================================
// Single-Atlas Sprite Sheet Layout (32x48 per cell, 26 cols x 4 direction rows)
// ============================================================================

export const BO_CELL_W = 32;
export const BO_CELL_H = 48;
export const BO_WATERLINE_ROW = 25;
export const BO_SHEET_ROWS = 4;

export type BoAnimClip =
  | 'idle'
  | 'walk'
  | 'wave'
  | 'laugh'
  | 'look_around'
  | 'point'
  | 'photo'
  | 'shiver'
  | 'swim'
  | 'float'
  | 'sit_sand';

export const BO_CLIP_MAP: Record<BoAnimClip, { start: number; count: number; fps: number }> = {
  idle: { start: 0, count: 4, fps: 3.2 },
  walk: { start: 4, count: 6, fps: 9.0 },
  wave: { start: 10, count: 2, fps: 4.5 },
  laugh: { start: 12, count: 2, fps: 5.5 },
  look_around: { start: 14, count: 2, fps: 1.6 },
  point: { start: 16, count: 2, fps: 2.4 },
  photo: { start: 18, count: 2, fps: 2.2 },
  shiver: { start: 20, count: 2, fps: 11.0 },
  swim: { start: 26, count: 4, fps: 6 },
  float: { start: 30, count: 2, fps: 2 },
  sit_sand: { start: 22, count: 4, fps: 2.4 },
};

export const BO_SHEET_COLS = 32;

let cachedBoSheetCanvas: HTMLCanvasElement | null = null;
const cachedBoPortraits = new Map<BoExpression, string>();

const boScratch = document.createElement('canvas');
boScratch.width = BO_CELL_W;
boScratch.height = BO_CELL_H;
const boScratchCtx = boScratch.getContext('2d', { willReadFrequently: true })!;
boScratchCtx.imageSmoothingEnabled = false;

function px(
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

interface BoPose {
  bobY: number;
  headBobY: number;
  hairBounceY: number;
  swayX: number;
  blink: boolean;
  laughEyes: boolean;
  lookShiftX: number;
  leftLegDx: number;
  leftLegDy: number;
  rightLegDx: number;
  rightLegDy: number;
  hemSway: number;
  armSwing: number;
  isSitting: boolean;
  isWaving: boolean;
  wavePhase: number;
  isPointing: boolean;
  isPhoto: boolean;
  photoFlash: boolean;
  isShiver: boolean;
  handsClasped: boolean;
}

function getBoPose(clip: BoAnimClip, f: number): BoPose {
  const base: BoPose = {
    bobY: 0,
    headBobY: 0,
    hairBounceY: 0,
    swayX: 0,
    blink: false,
    laughEyes: false,
    lookShiftX: 0,
    leftLegDx: 0,
    leftLegDy: 0,
    rightLegDx: 0,
    rightLegDy: 0,
    hemSway: 0,
    armSwing: 0,
    isSitting: false,
    isWaving: false,
    wavePhase: 0,
    isPointing: false,
    isPhoto: false,
    photoFlash: false,
    isShiver: false,
    handsClasped: false,
  };

  if (clip === 'swim' || clip === 'float') {
    base.bobY = f % 2;
    base.armSwing = clip === 'swim' ? [3, 1, -3, -1][f] : 0;
    base.hairBounceY = -base.bobY;
    return base;
  }

  if (clip === 'idle') {
    base.handsClasped = true;
    base.bobY = f === 1 || f === 2 ? -1 : 0;
    base.headBobY = f === 2 ? -1 : 0;
    base.hairBounceY = f === 3 ? 1 : 0;
    base.swayX = f === 3 ? 1 : 0;
    base.blink = f === 2;
    return base;
  }

  if (clip === 'walk') {
    // 6-frame smooth walk cycle with secondary hair bounce (1-2px lag) & trouser/blazer sway
    const table: Array<[number, number, number, number, number, number, number, number]> = [
      // [bobY, hairBounce, lDx, lDy, rDx, rDy, hemSway, armSwing]
      [0, 1, -2, -1, 2, 0, -1, 2],
      [-1, 0, -1, -2, 1, 0, -1, 1],
      [0, -1, 0, 0, 0, 0, 0, 0],
      [0, 1, 2, 0, -2, -1, 1, -2],
      [-1, 0, 1, 0, -1, -2, 1, -1],
      [0, -1, 0, 0, 0, 0, 0, 0],
    ];
    const [bobY, hairB, lDx, lDy, rDx, rDy, hem, arm] = table[f % 6];
    base.bobY = bobY;
    base.headBobY = bobY;
    base.hairBounceY = hairB;
    base.leftLegDx = lDx;
    base.leftLegDy = lDy;
    base.rightLegDx = rDx;
    base.rightLegDy = rDy;
    base.hemSway = hem;
    base.armSwing = arm;
    return base;
  }

  if (clip === 'wave') {
    base.isWaving = true;
    base.wavePhase = f % 2;
    base.bobY = f === 1 ? -1 : 0;
    base.hairBounceY = f === 1 ? 1 : 0;
    return base;
  }

  if (clip === 'laugh') {
    base.laughEyes = true;
    base.handsClasped = true;
    base.bobY = f === 0 ? -1 : 1;
    base.headBobY = f === 0 ? -1 : 0;
    base.hairBounceY = f === 1 ? 1 : 0;
    return base;
  }

  if (clip === 'look_around') {
    base.handsClasped = true;
    base.lookShiftX = f === 0 ? -1 : 1;
    base.bobY = 0;
    return base;
  }

  if (clip === 'point') {
    base.isPointing = true;
    base.bobY = f === 1 ? -1 : 0;
    return base;
  }

  if (clip === 'photo') {
    base.isPhoto = true;
    base.photoFlash = f === 1;
    base.bobY = 0;
    return base;
  }

  if (clip === 'shiver') {
    base.isShiver = true;
    base.swayX = f === 0 ? -1 : 1;
    base.bobY = 0;
    return base;
  }

  // sit_sand (4-frame loop)
  base.isSitting = true;
  base.bobY = f === 1 || f === 2 ? 0 : 1;
  base.hairBounceY = f === 2 ? 1 : 0;
  base.blink = f === 3;
  return base;
}

function drawBoBackHair(
  ctx: CanvasRenderingContext2D,
  dir: SpriteDirection,
  p: BoPose,
  ox: number,
  oy: number,
) {
  const h = BO_PALETTE.hair;
  const hy = oy + 8 + p.headBobY;
  const hb = p.hairBounceY;

  if (dir === 'down') {
    // Soft wavy shoulder-length lengths framing the blazer collar behind ears
    px(ctx, ox + 9, hy + 5, h[1], 14, 11 + hb);
    px(ctx, ox + 8, hy + 9, h[2], 3, 7 + hb);
    px(ctx, ox + 21, hy + 9, h[2], 3, 7 + hb);
    // Wavy flared ends resting on boxy blazer shoulders
    px(ctx, ox + 7, hy + 13 + hb, h[1], 3, 3);
    px(ctx, ox + 22, hy + 13 + hb, h[1], 3, 3);
    px(ctx, ox + 8, hy + 15 + hb, h[0], 2, 2);
    px(ctx, ox + 22, hy + 15 + hb, h[0], 2, 2);
    // Subtle highlight pixels
    px(ctx, ox + 9, hy + 11 + hb, h[3], 1, 2);
    px(ctx, ox + 22, hy + 11 + hb, h[3], 1, 2);
  } else if (dir === 'left' || dir === 'right') {
    const flip = dir === 'left' ? 1 : -1;
    const backX = flip === 1 ? ox + 17 : ox + 9;
    px(ctx, backX, hy + 4, h[1], 6, 12 + hb);
    px(ctx, backX + (flip === 1 ? 1 : 0), hy + 7, h[2], 4, 8 + hb);
    // Soft wavy ends kicking slightly outward
    px(ctx, backX + (flip === 1 ? 3 : -1), hy + 13 + hb, h[1], 4, 3);
    px(ctx, backX + (flip === 1 ? 2 : 0), hy + 15 + hb, h[0], 3, 2);
    px(ctx, backX + (flip === 1 ? 2 : 1), hy + 10 + hb, h[3], 1, 3);
  }
}

function drawBoLegs(
  ctx: CanvasRenderingContext2D,
  dir: SpriteDirection,
  p: BoPose,
  ox: number,
  oy: number,
) {
  const tr = BO_PALETTE.trousers;
  const sn = BO_PALETTE.sneaker;
  const sole = BO_PALETTE.sneakerSole;

  if (p.isSitting) {
    // Relaxed sitting-on-sand pose: wide-leg black trousers tucked/extended & white chunky sneakers
    const sy = oy + 36;
    if (dir === 'down' || dir === 'up') {
      px(ctx, ox + 9, sy, tr[1], 14, 5);
      px(ctx, ox + 10, sy + 1, tr[2], 5, 4);
      px(ctx, ox + 17, sy + 1, tr[2], 5, 4);
      px(ctx, ox + 12, sy + 1, tr[3], 1, 3);
      px(ctx, ox + 19, sy + 1, tr[3], 1, 3);
      // Chunky white sneakers peeking forward
      px(ctx, ox + 9, sy + 5, sn[3], 5, 3);
      px(ctx, ox + 10, sy + 5, sn[4], 3, 2);
      px(ctx, ox + 9, sy + 7, sole, 5, 1);
      px(ctx, ox + 18, sy + 5, sn[3], 5, 3);
      px(ctx, ox + 19, sy + 5, sn[4], 3, 2);
      px(ctx, ox + 18, sy + 7, sole, 5, 1);
    } else {
      const forward = dir === 'right' ? 1 : -1;
      const fx = forward === 1 ? ox + 14 : ox + 9;
      px(ctx, ox + 11, sy, tr[1], 9, 5);
      px(ctx, fx, sy + 2, tr[2], 8, 4);
      px(ctx, fx + 2, sy + 2, tr[3], 2, 3);
      const sx = forward === 1 ? ox + 21 : ox + 6;
      px(ctx, sx, sy + 4, sn[3], 5, 3);
      px(ctx, sx + 1, sy + 4, sn[4], 3, 2);
      px(ctx, sx, sy + 6, sole, 5, 1);
    }
    return;
  }

  const hipY = oy + 31 + p.bobY;
  if (dir === 'down' || dir === 'up') {
    // High-waisted black wide-leg trousers with vertical fold highlights
    const ly = hipY + p.leftLegDy;
    const ry = hipY + p.rightLegDy;
    const lShift = Math.round(p.hemSway * 0.5);
    const rShift = Math.round(p.hemSway * 0.5);

    // Waistband join
    px(ctx, ox + 10, hipY - 1, tr[0], 12, 3);
    // Left trouser leg (wide drape)
    px(ctx, ox + 10 + lShift, ly, tr[1], 5, 11);
    px(ctx, ox + 11 + lShift, ly + 1, tr[2], 3, 9);
    px(ctx, ox + 12 + lShift, ly + 2, tr[3], 1, 7);
    // Right trouser leg (wide drape)
    px(ctx, ox + 17 + rShift, ry, tr[1], 5, 11);
    px(ctx, ox + 18 + rShift, ry + 1, tr[2], 3, 9);
    px(ctx, ox + 19 + rShift, ry + 2, tr[3], 1, 7);
    // Inner gap shadow
    px(ctx, ox + 15, hipY + 1, tr[0], 2, 3);

    // White chunky sneakers with light gray sole line
    const lsY = Math.min(oy + 42, ly + 10);
    const rsY = Math.min(oy + 42, ry + 10);
    px(ctx, ox + 10 + lShift, lsY, sn[3], 5, 3);
    px(ctx, ox + 11 + lShift, lsY, sn[4], 3, 2);
    px(ctx, ox + 10 + lShift, lsY + 2, sole, 5, 1);

    px(ctx, ox + 17 + rShift, rsY, sn[3], 5, 3);
    px(ctx, ox + 18 + rShift, rsY, sn[4], 3, 2);
    px(ctx, ox + 17 + rShift, rsY + 2, sole, 5, 1);
  } else {
    // Side view: wide-leg trousers swinging cleanly with step
    const dirSign = dir === 'right' ? 1 : -1;
    const backDx = p.leftLegDx * dirSign;
    const frontDx = p.rightLegDx * dirSign;

    // Far leg (darker)
    px(ctx, ox + 13 + backDx, hipY + p.leftLegDy, tr[0], 5, 11);
    px(ctx, ox + 14 + backDx, hipY + 1 + p.leftLegDy, tr[1], 3, 9);
    const bsY = Math.min(oy + 42, hipY + 10 + p.leftLegDy);
    px(ctx, ox + 12 + backDx + (dirSign > 0 ? 1 : 0), bsY, sn[2], 5, 3);
    px(ctx, ox + 12 + backDx + (dirSign > 0 ? 1 : 0), bsY + 2, sole, 5, 1);

    // Near leg (wide trouser with crisp fold line)
    px(ctx, ox + 13 + frontDx, hipY + p.rightLegDy, tr[1], 6, 11);
    px(ctx, ox + 14 + frontDx, hipY + 1 + p.rightLegDy, tr[2], 4, 9);
    px(ctx, ox + 15 + frontDx + (dirSign > 0 ? 1 : 0), hipY + 2 + p.rightLegDy, tr[3], 1, 7);
    const fsY = Math.min(oy + 42, hipY + 10 + p.rightLegDy);
    const toeShift = dirSign > 0 ? 1 : -1;
    px(ctx, ox + 13 + frontDx + toeShift, fsY, sn[3], 6, 3);
    px(ctx, ox + 14 + frontDx + toeShift, fsY, sn[4], 4, 2);
    px(ctx, ox + 13 + frontDx + toeShift, fsY + 2, sole, 6, 1);
  }
}

function drawBoTorso(
  ctx: CanvasRenderingContext2D,
  dir: SpriteDirection,
  p: BoPose,
  ox: number,
  oy: number,
) {
  const bz = BO_PALETTE.blazer;
  const sg = BO_PALETTE.sageTee;
  const ty = oy + (p.isSitting ? 25 : 21) + p.bobY;
  const hs = p.hemSway;

  if (dir === 'down') {
    // Slightly boxy oversized navy blazer body
    px(ctx, ox + 9, ty, bz[2], 14, 10);
    px(ctx, ox + 8, ty + 1, bz[1], 16, 4); // slightly boxy shoulders
    px(ctx, ox + 9, ty, bz[3], 14, 2); // upper shoulder highlight
    px(ctx, ox + 9 + hs, ty + 9, bz[1], 14, 4); // long oversized blazer hem
    px(ctx, ox + 9 + hs, ty + 12, bz[0], 14, 1); // bottom hem shadow

    // Sage-green fitted t-shirt visible at center V under blazer
    px(ctx, ox + 14, ty + 1, sg[2], 4, 8);
    px(ctx, ox + 15, ty + 1, sg[3], 2, 6);
    px(ctx, ox + 14, ty + 1, sg[4], 3, 1); // crewneck top light
    px(ctx, ox + 14, ty + 8, sg[1], 4, 1); // tuck shadow into high-waisted trousers

    // Notch lapels flanking the sage tee
    px(ctx, ox + 12, ty + 1, bz[3], 2, 6);
    px(ctx, ox + 18, ty + 1, bz[3], 2, 6);
    px(ctx, ox + 13, ty + 6, bz[4], 1, 2);
    px(ctx, ox + 18, ty + 6, bz[4], 1, 2);
    px(ctx, ox + 11, ty + 2, bz[1], 1, 5);
    px(ctx, ox + 20, ty + 2, bz[1], 1, 5);

    // Double-breasted closure with two visible buttons
    px(ctx, ox + 12 + hs, ty + 8, bz[2], 8, 4);
    px(ctx, ox + 13 + hs, ty + 8, BO_PALETTE.button, 1, 1);
    px(ctx, ox + 18 + hs, ty + 8, BO_PALETTE.button, 1, 1);
    px(ctx, ox + 13 + hs, ty + 10, BO_PALETTE.buttonHi, 1, 1);
    px(ctx, ox + 18 + hs, ty + 10, BO_PALETTE.buttonHi, 1, 1);
    // Subtle vertical center placket shadow
    px(ctx, ox + 16 + hs, ty + 8, bz[1], 1, 4);
  } else if (dir === 'up') {
    // Back of oversized navy blazer
    px(ctx, ox + 8, ty + 1, bz[1], 16, 4);
    px(ctx, ox + 9, ty, bz[2], 14, 10);
    px(ctx, ox + 9, ty, bz[3], 14, 2);
    px(ctx, ox + 9 + hs, ty + 9, bz[1], 14, 4);
    px(ctx, ox + 9 + hs, ty + 12, bz[0], 14, 1);
    // Center back seam & vent
    px(ctx, ox + 16, ty + 3, bz[1], 1, 7);
    px(ctx, ox + 15 + hs, ty + 10, bz[0], 2, 3);
  } else {
    // Side view of oversized blazer + peek of sage t-shirt at front chest
    const right = dir === 'right';
    px(ctx, ox + 11, ty, bz[2], 10, 11);
    px(ctx, ox + 11, ty, bz[3], 10, 2);
    px(ctx, ox + 11 + hs, ty + 9, bz[1], 10, 4);
    px(ctx, ox + 11 + hs, ty + 12, bz[0], 10, 1);
    // Front lapel & sage-green tee glimpse
    const fx = right ? ox + 19 : ox + 11;
    px(ctx, fx, ty + 1, sg[2], 2, 6);
    px(ctx, fx + (right ? 0 : 1), ty + 1, sg[3], 1, 4);
    px(ctx, fx + (right ? -1 : 2), ty + 1, bz[3], 1, 7);
  }
}

function drawBoArms(
  ctx: CanvasRenderingContext2D,
  dir: SpriteDirection,
  p: BoPose,
  ox: number,
  oy: number,
  pass: 'far' | 'near' | 'both',
) {
  const bz = BO_PALETTE.blazer;
  const sk = BO_PALETTE.skin;
  const ty = oy + (p.isSitting ? 25 : 21) + p.bobY;

  if (pass === 'both') {
    if (dir === 'down') {
      if (p.handsClasped) {
        // Relaxed standing pose: long blazer sleeves down with small cuff fold, hands clasped in front
        px(ctx, ox + 7, ty + 2, bz[1], 3, 7);
        px(ctx, ox + 8, ty + 2, bz[2], 2, 6);
        px(ctx, ox + 22, ty + 2, bz[1], 3, 7);
        px(ctx, ox + 22, ty + 2, bz[2], 2, 6);
        // Forearms angled inward with cuff fold
        px(ctx, ox + 9, ty + 8, bz[2], 4, 2);
        px(ctx, ox + 19, ty + 8, bz[2], 4, 2);
        px(ctx, ox + 12, ty + 8, bz[3], 1, 2); // cuff fold
        px(ctx, ox + 19, ty + 8, bz[3], 1, 2); // cuff fold
        // Clasped hands + thin silver bracelet on left wrist (viewer right = x+18)
        px(ctx, ox + 13, ty + 8, sk[2], 6, 3);
        px(ctx, ox + 14, ty + 8, sk[3], 4, 2);
        px(ctx, ox + 18, ty + 8, BO_PALETTE.bracelet, 1, 2);
        px(ctx, ox + 18, ty + 8, BO_PALETTE.braceletGlint, 1, 1);
      } else if (p.isWaving) {
        // Left arm (viewer right) raised waving cheerfully!
        px(ctx, ox + 7, ty + 2, bz[1], 3, 9);
        px(ctx, ox + 8, ty + 10, sk[2], 2, 2);
        const wx = p.wavePhase === 0 ? 0 : 1;
        px(ctx, ox + 22, ty - 2, bz[2], 3, 6);
        px(ctx, ox + 23 + wx, ty - 5, bz[3], 3, 4);
        px(ctx, ox + 24 + wx, ty - 7, sk[3], 2, 3);
        px(ctx, ox + 23 + wx, ty - 5, BO_PALETTE.bracelet, 2, 1);
        px(ctx, ox + 24 + wx, ty - 5, BO_PALETTE.braceletGlint, 1, 1);
      } else if (p.isPhoto) {
        // Both hands holding up a tiny smartphone to take a photo
        px(ctx, ox + 7, ty + 1, bz[2], 3, 5);
        px(ctx, ox + 22, ty + 1, bz[2], 3, 5);
        px(ctx, ox + 10, ty - 1, bz[3], 3, 3);
        px(ctx, ox + 19, ty - 1, bz[3], 3, 3);
        px(ctx, ox + 13, ty - 1, sk[2], 2, 2);
        px(ctx, ox + 17, ty - 1, sk[2], 2, 2);
        px(ctx, ox + 18, ty, BO_PALETTE.braceletGlint, 1, 1);
        // Tiny phone
        px(ctx, ox + 14, ty - 4, BO_PALETTE.phoneBody, 4, 5);
        px(ctx, ox + 15, ty - 3, p.photoFlash ? BO_PALETTE.phoneFlash : BO_PALETTE.phoneScreen, 2, 3);
      } else if (p.isPointing) {
        px(ctx, ox + 7, ty + 2, bz[1], 3, 8);
        px(ctx, ox + 8, ty + 10, sk[2], 2, 2);
        px(ctx, ox + 22, ty + 2, bz[2], 5, 3);
        px(ctx, ox + 26, ty + 2, bz[3], 1, 3); // cuff
        px(ctx, ox + 27, ty + 2, sk[3], 2, 2);
        px(ctx, ox + 26, ty + 2, BO_PALETTE.braceletGlint, 1, 1);
      } else if (p.isShiver) {
        // Hugging oversized blazer closed against the rain
        px(ctx, ox + 8, ty + 3, bz[2], 6, 4);
        px(ctx, ox + 18, ty + 3, bz[2], 6, 4);
        px(ctx, ox + 13, ty + 4, sk[2], 2, 2);
        px(ctx, ox + 17, ty + 4, sk[2], 2, 2);
        px(ctx, ox + 18, ty + 4, BO_PALETTE.bracelet, 1, 1);
      } else {
        // Walking / sitting arms with small cuff folds & thin silver bracelet on left wrist (viewer right)
        const lSwing = Math.round(p.armSwing * 0.5);
        const rSwing = -lSwing;
        px(ctx, ox + 7, ty + 2 + lSwing, bz[1], 3, 8);
        px(ctx, ox + 8, ty + 2 + lSwing, bz[2], 2, 7);
        px(ctx, ox + 7, ty + 9 + lSwing, bz[3], 3, 1); // cuff fold
        px(ctx, ox + 8, ty + 10 + lSwing, sk[2], 2, 2);

        px(ctx, ox + 22, ty + 2 + rSwing, bz[1], 3, 8);
        px(ctx, ox + 22, ty + 2 + rSwing, bz[2], 2, 7);
        px(ctx, ox + 22, ty + 9 + rSwing, bz[3], 3, 1); // cuff fold
        px(ctx, ox + 22, ty + 10 + rSwing, BO_PALETTE.bracelet, 2, 1);
        px(ctx, ox + 23, ty + 10 + rSwing, BO_PALETTE.braceletGlint, 1, 1);
        px(ctx, ox + 22, ty + 11 + rSwing, sk[2], 2, 1);
      }
    } else {
      // Back view (up)
      const lSwing = Math.round(p.armSwing * 0.5);
      const rSwing = -lSwing;
      px(ctx, ox + 7, ty + 2 + lSwing, bz[1], 3, 8);
      px(ctx, ox + 7, ty + 9 + lSwing, bz[3], 3, 1);
      px(ctx, ox + 8, ty + 10 + lSwing, sk[1], 2, 2);
      px(ctx, ox + 22, ty + 2 + rSwing, bz[1], 3, 8);
      px(ctx, ox + 22, ty + 9 + rSwing, bz[3], 3, 1);
      px(ctx, ox + 22, ty + 10 + rSwing, sk[1], 2, 2);
      // Left wrist is on viewer-left in back view
      px(ctx, ox + 7, ty + 10 + lSwing, BO_PALETTE.bracelet, 2, 1);
    }
    return;
  }

  // Profile arms (left/right)
  const dirSign = dir === 'right' ? 1 : -1;
  const swing = (pass === 'near' ? p.armSwing : -p.armSwing) * dirSign;
  const ax = ox + 14 + swing;
  if (pass === 'near' && p.isPhoto) {
    const pxOut = dir === 'right' ? ox + 17 : ox + 9;
    px(ctx, pxOut, ty, bz[2], 6, 3);
    px(ctx, dir === 'right' ? ox + 22 : ox + 8, ty, sk[3], 2, 2);
    px(ctx, dir === 'right' ? ox + 23 : ox + 7, ty - 3, BO_PALETTE.phoneBody, 2, 4);
    if (p.photoFlash) {
      px(ctx, dir === 'right' ? ox + 25 : ox + 6, ty - 2, BO_PALETTE.phoneFlash, 1, 2);
    }
    return;
  }
  if (pass === 'near' && p.isPointing) {
    const pxOut = dir === 'right' ? ox + 16 : ox + 7;
    px(ctx, pxOut, ty + 2, bz[2], 8, 3);
    px(ctx, dir === 'right' ? ox + 24 : ox + 5, ty + 2, sk[3], 2, 2);
    return;
  }
  if (pass === 'near' && p.isWaving) {
    const wy = p.wavePhase === 0 ? -4 : -5;
    px(ctx, ox + 15, ty + wy, bz[2], 3, 7);
    px(ctx, ox + 15, ty + wy - 2, sk[3], 2, 2);
    return;
  }

  px(ctx, ax, ty + 2, pass === 'near' ? bz[2] : bz[0], 3, 8);
  if (pass === 'near') {
    px(ctx, ax, ty + 2, bz[3], 1, 6);
    px(ctx, ax, ty + 9, bz[3], 3, 1); // cuff fold
    if (dir === 'left') {
      // Left wrist visible on near arm when facing left
      px(ctx, ax, ty + 10, BO_PALETTE.bracelet, 3, 1);
      px(ctx, ax + 1, ty + 10, BO_PALETTE.braceletGlint, 1, 1);
    }
    px(ctx, ax + 1, ty + 10, sk[2], 2, 2);
  } else {
    px(ctx, ax + 1, ty + 10, sk[1], 2, 2);
  }
}

function drawBoHeadAndHair(
  ctx: CanvasRenderingContext2D,
  dir: SpriteDirection,
  p: BoPose,
  ox: number,
  oy: number,
) {
  const sk = BO_PALETTE.skin;
  const h = BO_PALETTE.hair;
  const hy = oy + (p.isSitting ? 12 : 8) + p.headBobY;
  const hb = p.hairBounceY;
  const ls = p.lookShiftX;

  // Neck
  px(ctx, ox + 14, hy + 11, sk[1], 4, 3);

  if (dir === 'down') {
    // Head oval (12x11 readable HD-2D proportions)
    px(ctx, ox + 10, hy + 2, sk[2], 12, 10);
    px(ctx, ox + 11, hy + 1, sk[3], 10, 2);
    px(ctx, ox + 11, hy + 11, sk[2], 10, 1);
    px(ctx, ox + 11, hy + 3, sk[3], 8, 5); // soft face light

    // Soft blush pixels
    px(ctx, ox + 11, hy + 8, BO_PALETTE.blush, 2, 1);
    px(ctx, ox + 19, hy + 8, BO_PALETTE.blush, 2, 1);

    // Eyes (warm, readable; blink or laugh crescent)
    if (p.blink) {
      px(ctx, ox + 12 + ls, hy + 7, BO_PALETTE.eye, 2, 1);
      px(ctx, ox + 18 + ls, hy + 7, BO_PALETTE.eye, 2, 1);
    } else if (p.laughEyes) {
      px(ctx, ox + 12, hy + 6, BO_PALETTE.eye, 2, 1);
      px(ctx, ox + 18, hy + 6, BO_PALETTE.eye, 2, 1);
    } else {
      px(ctx, ox + 12 + ls, hy + 6, BO_PALETTE.eye, 2, 2);
      px(ctx, ox + 18 + ls, hy + 6, BO_PALETTE.eye, 2, 2);
      px(ctx, ox + 12 + ls, hy + 6, '#ffffff', 1, 1);
      px(ctx, ox + 18 + ls, hy + 6, '#ffffff', 1, 1);
    }

    // Thin clear-framed glasses with tiny specular lens glint
    px(ctx, ox + 11, hy + 5, BO_PALETTE.glassesFrame, 4, 1);
    px(ctx, ox + 17, hy + 5, BO_PALETTE.glassesFrame, 4, 1);
    px(ctx, ox + 15, hy + 6, BO_PALETTE.glassesBridge, 2, 1);
    px(ctx, ox + 11, hy + 8, BO_PALETTE.glassesFrame, 4, 1);
    px(ctx, ox + 17, hy + 8, BO_PALETTE.glassesFrame, 4, 1);
    px(ctx, ox + 14, hy + 6, BO_PALETTE.glassesGlint, 1, 1);
    px(ctx, ox + 20, hy + 6, BO_PALETTE.glassesGlint, 1, 1);

    // Warm friendly smile
    if (p.laughEyes) {
      px(ctx, ox + 14, hy + 9, BO_PALETTE.lip, 4, 2);
      px(ctx, ox + 15, hy + 9, '#fff5f0', 2, 1);
    } else {
      px(ctx, ox + 14, hy + 10, BO_PALETTE.lip, 4, 1);
      px(ctx, ox + 15, hy + 10, '#cf7d72', 2, 1);
    }

    // Crown & side-swept fringe (dark brown-black with subtle warm highlights)
    px(ctx, ox + 9, hy - 1, h[1], 14, 4);
    px(ctx, ox + 10, hy - 2, h[2], 12, 3);
    px(ctx, ox + 11, hy - 1, h[3], 8, 1);
    px(ctx, ox + 13, hy - 1, h[4], 3, 1); // specular crown highlight
    // Side-swept bangs draping gently left-to-right across forehead
    px(ctx, ox + 9, hy + 2, h[2], 6, 3);
    px(ctx, ox + 15, hy + 2, h[2], 4, 2);
    px(ctx, ox + 19, hy + 2, h[1], 4, 3);
    px(ctx, ox + 10, hy + 4, h[3], 3, 1);
    // Side locks framing cheeks
    px(ctx, ox + 9, hy + 4, h[1], 2, 9 + hb);
    px(ctx, ox + 21, hy + 4, h[1], 2, 9 + hb);
    px(ctx, ox + 10, hy + 6, h[2], 1, 5);
    px(ctx, ox + 21, hy + 6, h[2], 1, 5);
  } else if (dir === 'up') {
    // Back view: full dark brown-black shoulder-length wavy hair flowing over the navy blazer collar
    px(ctx, ox + 9, hy - 1, h[1], 14, 15 + hb);
    px(ctx, ox + 10, hy - 2, h[2], 12, 14 + hb);
    // Wavy contoured ends over the blazer collar
    px(ctx, ox + 8, hy + 6, h[1], 16, 8 + hb);
    px(ctx, ox + 8, hy + 12 + hb, h[0], 4, 3);
    px(ctx, ox + 12, hy + 13 + hb, h[1], 8, 3);
    px(ctx, ox + 20, hy + 12 + hb, h[0], 4, 3);
    px(ctx, ox + 10, hy + 14 + hb, h[0], 3, 2);
    px(ctx, ox + 19, hy + 14 + hb, h[0], 3, 2);
    // Subtle wave highlight ribbon & warm sheen
    px(ctx, ox + 11, hy + 1, h[3], 9, 2);
    px(ctx, ox + 13, hy + 1, h[4], 4, 1);
    px(ctx, ox + 10, hy + 7, h[3], 3, 1);
    px(ctx, ox + 15, hy + 8, h[3], 3, 1);
    px(ctx, ox + 19, hy + 7, h[3], 3, 1);
    px(ctx, ox + 11, hy + 11 + hb, h[2], 10, 2);
  } else {
    // Profile head (left / right)
    const right = dir === 'right';
    const fx = right ? ox + 11 : ox + 10;
    px(ctx, fx, hy + 2, sk[2], 11, 10);
    px(ctx, fx + (right ? 1 : 0), hy + 1, sk[3], 9, 3);
    px(ctx, fx, hy + 10, sk[1], 11, 2);

    // Side eye + blush + clear glasses lens
    const ex = right ? ox + 19 : ox + 11;
    if (p.blink || p.laughEyes) {
      px(ctx, ex, hy + 6, BO_PALETTE.eye, 2, 1);
    } else {
      px(ctx, ex, hy + 6, BO_PALETTE.eye, 2, 2);
      px(ctx, ex + (right ? 1 : 0), hy + 6, '#ffffff', 1, 1);
    }
    px(ctx, right ? ox + 17 : ox + 13, hy + 8, BO_PALETTE.blush, 2, 1);
    // Thin clear-frame temple & front rim + glint
    px(ctx, right ? ox + 18 : ox + 10, hy + 5, BO_PALETTE.glassesFrame, 4, 1);
    px(ctx, right ? ox + 18 : ox + 10, hy + 8, BO_PALETTE.glassesFrame, 4, 1);
    px(ctx, right ? ox + 15 : ox + 14, hy + 6, BO_PALETTE.glassesBridge, 3, 1);
    px(ctx, right ? ox + 21 : ox + 10, hy + 6, BO_PALETTE.glassesGlint, 1, 1);
    // Friendly profile smile hint
    px(ctx, right ? ox + 19 : ox + 11, hy + 10, BO_PALETTE.lip, 2, 1);

    // Crown & side-swept fringe in profile
    px(ctx, ox + 9, hy - 1, h[1], 13, 4);
    px(ctx, ox + 10, hy - 2, h[2], 11, 3);
    px(ctx, ox + 12, hy - 1, h[3], 6, 1);
    px(ctx, ox + 14, hy - 1, h[4], 2, 1);
    // Side wave covering ear & nape
    const sideX = right ? ox + 9 : ox + 16;
    px(ctx, sideX, hy + 2, h[2], 7, 10 + hb);
    px(ctx, sideX + (right ? 1 : 2), hy + 4, h[3], 2, 4);
    // Swept fringe over forehead
    px(ctx, right ? ox + 16 : ox + 10, hy + 2, h[2], 5, 3);
    px(ctx, right ? ox + 19 : ox + 10, hy + 4, h[3], 2, 1);
  }
}

function drawBoFrame(
  targetCtx: CanvasRenderingContext2D,
  cellX: number,
  cellY: number,
  dir: SpriteDirection,
  clip: BoAnimClip,
  localFrame: number,
) {
  boScratchCtx.clearRect(0, 0, BO_CELL_W, BO_CELL_H);
  const p = getBoPose(clip, localFrame);
  const ox = p.swayX;
  const oy = 0;

  drawBoBackHair(boScratchCtx, dir, p, ox, oy);
  if (dir === 'left' || dir === 'right') {
    drawBoArms(boScratchCtx, dir, p, ox, oy, 'far');
  }
  drawBoLegs(boScratchCtx, dir, p, ox, oy);
  drawBoTorso(boScratchCtx, dir, p, ox, oy);
  if (dir === 'down' || dir === 'up') {
    drawBoArms(boScratchCtx, dir, p, ox, oy, 'both');
  }
  drawBoHeadAndHair(boScratchCtx, dir, p, ox, oy);
  if (dir === 'left' || dir === 'right') {
    drawBoArms(boScratchCtx, dir, p, ox, oy, 'near');
  }

  if (clip === 'swim' || clip === 'float') {
    boScratchCtx.clearRect(0, BO_WATERLINE_ROW, BO_CELL_W, BO_CELL_H - BO_WATERLINE_ROW);
  }

  // Reuse the exact existing selective outline & sun/moon rim-light pass
  finalizeFrameWithOutlineAndRim(
    targetCtx,
    cellX,
    cellY,
    BO_CELL_W,
    BO_CELL_H,
    boScratchCtx,
    false,
  );
}

function getOrBakeBoSheetCanvas(): HTMLCanvasElement {
  if (cachedBoSheetCanvas) return cachedBoSheetCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = BO_CELL_W * BO_SHEET_COLS;
  canvas.height = BO_CELL_H * BO_SHEET_ROWS;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const dirs: SpriteDirection[] = ['down', 'up', 'left', 'right'];
  const clips = Object.keys(BO_CLIP_MAP) as BoAnimClip[];

  for (let r = 0; r < dirs.length; r++) {
    const dir = dirs[r];
    for (const clip of clips) {
      const meta = BO_CLIP_MAP[clip];
      for (let f = 0; f < meta.count; f++) {
        drawBoFrame(ctx, (meta.start + f) * BO_CELL_W, r * BO_CELL_H, dir, clip, f);
      }
    }
  }

  cachedBoSheetCanvas = canvas;
  return canvas;
}

/**
 * Creates Bơ's packed single-atlas CanvasTexture sprite sheet (32x48 frames, NearestFilter).
 */
export function createBoSpriteSheet(): SpriteSheetAsset {
  const canvas = getOrBakeBoSheetCanvas();
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(1 / BO_SHEET_COLS, 1 / BO_SHEET_ROWS);
  setSpriteCell(texture, 'down', 0, BO_SHEET_COLS, BO_SHEET_ROWS);
  texture.needsUpdate = true;

  return { texture, canvas, cols: BO_SHEET_COLS, rows: BO_SHEET_ROWS };
}

/**
 * Generates a crisp 96x96 (from 48x48 pixel-art) bust portrait data URL for Bơ
 * with 4 distinct expressions: smile, laugh, surprised, thoughtful.
 */
export function createBoPortraitDataUrl(expression: BoExpression = 'smile'): string {
  const existing = cachedBoPortraits.get(expression);
  if (existing) return existing;

  const size = 48;
  const raw = document.createElement('canvas');
  raw.width = size;
  raw.height = size;
  const ctx = raw.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const h = BO_PALETTE.hair;
  const sk = BO_PALETTE.skin;
  const bz = BO_PALETTE.blazer;
  const sg = BO_PALETTE.sageTee;

  // Subtle radial warm backdrop glow inside sage-slate frame
  ctx.fillStyle = BO_PALETTE.portraitBg;
  ctx.fillRect(0, 0, size, size);
  px(ctx, 8, 6, '#2d4b43', 32, 34);
  px(ctx, 13, 10, '#36584f', 22, 24);

  // Back wavy shoulder-length hair mass
  px(ctx, 10, 12, h[0], 28, 28);
  px(ctx, 11, 11, h[1], 26, 26);
  px(ctx, 9, 22, h[1], 6, 15);
  px(ctx, 33, 22, h[1], 6, 15);
  px(ctx, 8, 30, h[0], 5, 8);
  px(ctx, 35, 30, h[0], 5, 8);
  px(ctx, 11, 27, h[2], 3, 7);
  px(ctx, 34, 27, h[2], 3, 7);
  px(ctx, 12, 29, h[3], 1, 4);
  px(ctx, 35, 29, h[3], 1, 4);

  // Oversized navy blazer shoulders & bust
  px(ctx, 5, 35, bz[0], 38, 13);
  px(ctx, 6, 36, bz[1], 36, 12);
  px(ctx, 7, 36, bz[2], 34, 11);
  px(ctx, 8, 36, bz[3], 10, 2);
  px(ctx, 30, 36, bz[3], 10, 2);

  // Sage-green fitted t-shirt under blazer
  px(ctx, 18, 36, sg[2], 12, 12);
  px(ctx, 20, 37, sg[3], 8, 10);
  px(ctx, 19, 36, sg[4], 10, 1);

  // Blazer notch lapels & double-breasted buttons
  px(ctx, 14, 36, bz[3], 4, 12);
  px(ctx, 30, 36, bz[3], 4, 12);
  px(ctx, 16, 40, bz[4], 2, 6);
  px(ctx, 30, 40, bz[4], 2, 6);
  px(ctx, 12, 38, bz[1], 2, 10);
  px(ctx, 34, 38, bz[1], 2, 10);
  px(ctx, 15, 44, BO_PALETTE.button, 2, 2);
  px(ctx, 31, 44, BO_PALETTE.button, 2, 2);

  // Neck
  px(ctx, 20, 30, sk[1], 8, 7);
  px(ctx, 21, 31, sk[2], 6, 5);
  px(ctx, 20, 30, sk[0], 8, 2); // chin cast shadow

  // Face oval
  px(ctx, 14, 13, sk[2], 20, 17);
  px(ctx, 15, 11, sk[3], 18, 4);
  px(ctx, 15, 29, sk[2], 18, 2);
  px(ctx, 17, 31, sk[1], 14, 1);
  px(ctx, 16, 14, sk[3], 15, 11);
  px(ctx, 14, 24, sk[1], 2, 4);
  px(ctx, 32, 24, sk[1], 2, 4);

  // Soft cheek blush
  px(ctx, 15, 24, BO_PALETTE.blush, 4, 2);
  px(ctx, 29, 24, BO_PALETTE.blush, 4, 2);

  // Eyebrows
  if (expression === 'surprised') {
    px(ctx, 16, 16, h[1], 5, 1);
    px(ctx, 27, 16, h[1], 5, 1);
  } else if (expression === 'thoughtful') {
    px(ctx, 16, 18, h[1], 5, 1);
    px(ctx, 27, 17, h[1], 5, 1);
  } else {
    px(ctx, 16, 17, h[1], 5, 1);
    px(ctx, 27, 17, h[1], 5, 1);
  }

  // Eyes per expression
  if (expression === 'laugh') {
    // Happy curved crescent eyes
    px(ctx, 17, 21, BO_PALETTE.eye, 4, 1);
    px(ctx, 16, 22, BO_PALETTE.eye, 1, 1);
    px(ctx, 21, 22, BO_PALETTE.eye, 1, 1);
    px(ctx, 27, 21, BO_PALETTE.eye, 4, 1);
    px(ctx, 26, 22, BO_PALETTE.eye, 1, 1);
    px(ctx, 31, 22, BO_PALETTE.eye, 1, 1);
  } else if (expression === 'surprised') {
    px(ctx, 17, 19, BO_PALETTE.eye, 4, 4);
    px(ctx, 27, 19, BO_PALETTE.eye, 4, 4);
    px(ctx, 18, 20, '#ffffff', 2, 1);
    px(ctx, 28, 20, '#ffffff', 2, 1);
  } else if (expression === 'thoughtful') {
    // Eyes glancing slightly right/up
    px(ctx, 18, 20, BO_PALETTE.eye, 3, 3);
    px(ctx, 28, 20, BO_PALETTE.eye, 3, 3);
    px(ctx, 19, 20, '#ffffff', 1, 1);
    px(ctx, 29, 20, '#ffffff', 1, 1);
  } else {
    // Warm friendly smile eyes
    px(ctx, 17, 20, BO_PALETTE.eye, 3, 3);
    px(ctx, 28, 20, BO_PALETTE.eye, 3, 3);
    px(ctx, 17, 20, '#ffffff', 1, 1);
    px(ctx, 28, 20, '#ffffff', 1, 1);
  }

  // Thin clear-framed glasses with crisp specular lens glints
  ctx.fillStyle = BO_PALETTE.glassesFrame;
  // Left rim
  ctx.fillRect(15, 18, 7, 1);
  ctx.fillRect(15, 24, 7, 1);
  ctx.fillRect(15, 19, 1, 5);
  ctx.fillRect(21, 19, 1, 5);
  // Right rim
  ctx.fillRect(26, 18, 7, 1);
  ctx.fillRect(26, 24, 7, 1);
  ctx.fillRect(26, 19, 1, 5);
  ctx.fillRect(32, 19, 1, 5);
  // Bridge
  px(ctx, 22, 20, BO_PALETTE.glassesBridge, 4, 1);
  // Lens glints
  px(ctx, 20, 19, BO_PALETTE.glassesGlint, 1, 2);
  px(ctx, 31, 19, BO_PALETTE.glassesGlint, 1, 2);

  // Subtle nose pixel
  px(ctx, 23, 24, sk[1], 2, 1);

  // Mouth per expression
  if (expression === 'laugh') {
    px(ctx, 20, 26, BO_PALETTE.lip, 8, 3);
    px(ctx, 21, 26, '#fff6f0', 6, 1);
    px(ctx, 22, 28, '#e0867e', 4, 1);
  } else if (expression === 'surprised') {
    px(ctx, 22, 26, BO_PALETTE.lip, 4, 3);
    px(ctx, 23, 27, '#e39088', 2, 1);
  } else if (expression === 'thoughtful') {
    px(ctx, 22, 27, BO_PALETTE.lip, 4, 1);
    px(ctx, 26, 26, BO_PALETTE.lip, 1, 1);
    // Tiny raised hand near chin with silver bracelet glint
    px(ctx, 28, 31, sk[3], 4, 4);
    px(ctx, 28, 35, BO_PALETTE.bracelet, 4, 1);
    px(ctx, 30, 35, BO_PALETTE.braceletGlint, 1, 1);
  } else {
    px(ctx, 21, 27, BO_PALETTE.lip, 6, 1);
    px(ctx, 20, 26, BO_PALETTE.lip, 1, 1);
    px(ctx, 27, 26, BO_PALETTE.lip, 1, 1);
  }

  // Crown & side-swept wavy fringe
  px(ctx, 12, 7, h[0], 24, 6);
  px(ctx, 13, 6, h[1], 22, 6);
  px(ctx, 14, 7, h[2], 20, 5);
  // Specular hair highlight band
  px(ctx, 16, 9, h[3], 14, 2);
  px(ctx, 19, 9, h[4], 6, 1);
  // Side-swept fringe draping gently across forehead
  px(ctx, 12, 11, h[2], 12, 5);
  px(ctx, 13, 15, h[1], 8, 2);
  px(ctx, 24, 11, h[2], 7, 4);
  px(ctx, 30, 11, h[1], 6, 6);
  px(ctx, 15, 13, h[3], 5, 1);
  px(ctx, 26, 13, h[3], 3, 1);
  // Soft side locks framing cheeks
  px(ctx, 11, 14, h[1], 3, 18);
  px(ctx, 34, 14, h[1], 3, 18);
  px(ctx, 12, 16, h[2], 2, 12);
  px(ctx, 34, 16, h[2], 2, 12);

  // Upscale 2x crisp Nearest for 96x96 UI portrait
  const out = document.createElement('canvas');
  out.width = 96;
  out.height = 96;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(raw, 0, 0, size, size, 0, 0, 96, 96);

  const url = out.toDataURL();
  cachedBoPortraits.set(expression, url);
  return url;
}
