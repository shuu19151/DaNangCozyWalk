import { WORLD_MAP_BOUNDS, WORLD_SPAN_X, WORLD_SPAN_Z } from '../data/mapRegions';

/**
 * Compact bit-array fog-of-war discovery mask.
 * Resolution: 4×4 world tiles per bit over the 280×260 world footprint (70×65 = 4550 bits = 569 bytes).
 */
export const DISCOVERY_COLS = 70;
export const DISCOVERY_ROWS = 65;
export const DISCOVERY_CELL_SIZE_Z = WORLD_SPAN_Z / DISCOVERY_COLS; // 4.0 tiles
export const DISCOVERY_CELL_SIZE_X = WORLD_SPAN_X / DISCOVERY_ROWS; // 4.0 tiles
export const DISCOVERY_BYTE_LENGTH = Math.ceil((DISCOVERY_COLS * DISCOVERY_ROWS) / 8);

export const DEFAULT_REVEAL_RADIUS_TILES = 25;
export const LANDMARK_REVEAL_RADIUS_TILES = 34;

export function createEmptyDiscoveryMask(): Uint8Array {
  return new Uint8Array(DISCOVERY_BYTE_LENGTH);
}

export function getBit(mask: Uint8Array, col: number, row: number): boolean {
  if (col < 0 || col >= DISCOVERY_COLS || row < 0 || row >= DISCOVERY_ROWS) return false;
  const idx = row * DISCOVERY_COLS + col;
  return ((mask[idx >> 3] >> (idx & 7)) & 1) === 1;
}

export function setBit(mask: Uint8Array, col: number, row: number): boolean {
  if (col < 0 || col >= DISCOVERY_COLS || row < 0 || row >= DISCOVERY_ROWS) return false;
  const idx = row * DISCOVERY_COLS + col;
  const byteIdx = idx >> 3;
  const bitMask = 1 << (idx & 7);
  if ((mask[byteIdx] & bitMask) !== 0) return false;
  mask[byteIdx] |= bitMask;
  return true;
}

/**
 * Reveals a circular radius around world (x=North, z=East).
 * Returns true only if at least one previously hidden cell became revealed.
 */
export function revealWorldCircle(
  mask: Uint8Array,
  worldX: number,
  worldZ: number,
  radiusTiles = DEFAULT_REVEAL_RADIUS_TILES,
): boolean {
  const centerU = (worldZ - WORLD_MAP_BOUNDS.minZ) / WORLD_SPAN_Z;
  const centerV = (WORLD_MAP_BOUNDS.maxX - worldX) / WORLD_SPAN_X;
  const centerCol = centerU * DISCOVERY_COLS;
  const centerRow = centerV * DISCOVERY_ROWS;
  const radCols = radiusTiles / DISCOVERY_CELL_SIZE_Z;
  const radRows = radiusTiles / DISCOVERY_CELL_SIZE_X;

  const minC = Math.max(0, Math.floor(centerCol - radCols - 1));
  const maxC = Math.min(DISCOVERY_COLS - 1, Math.ceil(centerCol + radCols + 1));
  const minR = Math.max(0, Math.floor(centerRow - radRows - 1));
  const maxR = Math.min(DISCOVERY_ROWS - 1, Math.ceil(centerRow + radRows + 1));
  const rSq = radiusTiles * radiusTiles;

  let changed = false;
  for (let r = minR; r <= maxR; r++) {
    const cellX = WORLD_MAP_BOUNDS.maxX - (r + 0.5) * DISCOVERY_CELL_SIZE_X;
    const dx = cellX - worldX;
    const dxSq = dx * dx;
    for (let c = minC; c <= maxC; c++) {
      const cellZ = WORLD_MAP_BOUNDS.minZ + (c + 0.5) * DISCOVERY_CELL_SIZE_Z;
      const dz = cellZ - worldZ;
      if (dxSq + dz * dz <= rSq) {
        if (setBit(mask, c, r)) changed = true;
      }
    }
  }
  return changed;
}

export function isWorldPointRevealed(mask: Uint8Array, worldX: number, worldZ: number): boolean {
  const col = Math.floor(((worldZ - WORLD_MAP_BOUNDS.minZ) / WORLD_SPAN_Z) * DISCOVERY_COLS);
  const row = Math.floor(((WORLD_MAP_BOUNDS.maxX - worldX) / WORLD_SPAN_X) * DISCOVERY_ROWS);
  return getBit(mask, col, row);
}

export function encodeDiscoveryMask(mask: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < mask.length; i++) {
    binary += String.fromCharCode(mask[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(mask).toString('base64');
}

export function decodeDiscoveryMask(encoded?: string | null): Uint8Array {
  const out = createEmptyDiscoveryMask();
  if (!encoded || typeof encoded !== 'string') return out;
  try {
    if (typeof atob === 'function') {
      const binary = atob(encoded);
      const len = Math.min(out.length, binary.length);
      for (let i = 0; i < len; i++) {
        out[i] = binary.charCodeAt(i);
      }
    } else {
      const buf = Buffer.from(encoded, 'base64');
      out.set(buf.subarray(0, out.length));
    }
  } catch {
    // Corrupted mask falls back cleanly to empty mask
  }
  return out;
}

export function countRevealedCells(mask: Uint8Array): number {
  let total = 0;
  for (let r = 0; r < DISCOVERY_ROWS; r++) {
    for (let c = 0; c < DISCOVERY_COLS; c++) {
      if (getBit(mask, c, r)) total++;
    }
  }
  return total;
}

/**
 * Renders the parchment fog-of-war overlay onto a crisp low-res pixel canvas (280×260 by default):
 * - Unvisited cells get a soft warm parchment haze with subtle hand-drawn "unknown" cross-hatch
 * - Frontier cells bordering explored territory get a crisp dotted cartographic outline
 * - Explored cells remain completely transparent so the runtime world map shows clearly
 */
export function drawDiscoveryFogCanvas(
  mask: Uint8Array,
  target?: HTMLCanvasElement,
  width = 380,
  height = 280,
): HTMLCanvasElement {
  const canvas = target ?? document.createElement('canvas');
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const img = ctx.createImageData(width, height);
  const data = img.data;

  const scaleX = DISCOVERY_COLS / width;
  const scaleY = DISCOVERY_ROWS / height;

  for (let py = 0; py < height; py++) {
    const r = Math.min(DISCOVERY_ROWS - 1, Math.floor(py * scaleY));
    const rPrev = py > 0 ? Math.floor((py - 1) * scaleY) : r;
    const rNext = py < height - 1 ? Math.min(DISCOVERY_ROWS - 1, Math.floor((py + 1) * scaleY)) : r;
    for (let px = 0; px < width; px++) {
      const c = Math.min(DISCOVERY_COLS - 1, Math.floor(px * scaleX));
      if (getBit(mask, c, r)) continue;

      const idx = (py * width + px) * 4;

      // Check 4-connected neighbors for frontier dotted outline
      const cPrev = px > 0 ? Math.floor((px - 1) * scaleX) : c;
      const cNext = px < width - 1 ? Math.min(DISCOVERY_COLS - 1, Math.floor((px + 1) * scaleX)) : c;
      const adjN = r > 0 && getBit(mask, c, r - 1);
      const adjS = r < DISCOVERY_ROWS - 1 && getBit(mask, c, r + 1);
      const adjW = c > 0 && getBit(mask, c - 1, r);
      const adjE = c < DISCOVERY_COLS - 1 && getBit(mask, c + 1, r);
      const isEdge =
        (rPrev !== r && getBit(mask, c, rPrev)) ||
        (rNext !== r && getBit(mask, c, rNext)) ||
        (cPrev !== c && getBit(mask, cPrev, r)) ||
        (cNext !== c && getBit(mask, cNext, r));

      if (isEdge) {
        // Dotted hand-drawn sepia frontier line
        if (((px + py) & 3) < 2) {
          data[idx] = 104;
          data[idx + 1] = 86;
          data[idx + 2] = 60;
          data[idx + 3] = 200;
        } else {
          data[idx] = 228;
          data[idx + 1] = 213;
          data[idx + 2] = 180;
          data[idx + 3] = 115;
        }
        continue;
      }

      // Soft feather ring on cells immediately next to revealed areas
      const nearExplored = adjN || adjS || adjW || adjE;
      // Subtle paper grain + diagonal hand-drawn unknown hatching
      const grain = ((px * 37 + py * 17) ^ (px * 13 - py * 29)) & 7;
      const hatch = ((px + py) % 9 === 0 && ((px - py + 512) % 3 !== 0)) ? 1 : 0;

      if (hatch) {
        data[idx] = 184;
        data[idx + 1] = 166;
        data[idx + 2] = 132;
        data[idx + 3] = nearExplored ? 128 : 162;
      } else {
        data[idx] = 214 + grain;
        data[idx + 1] = 198 + grain;
        data[idx + 2] = 164 + Math.floor(grain * 0.7);
        data[idx + 3] = nearExplored ? 112 : 148;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}
