import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ColliderAABB } from '../../types/game';
import { buildingHeight, FLOOR_HEIGHT } from './scale';
import type { BuildingModule, BuildingSpec } from './module';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;
type TrackTex = <T extends THREE.Texture>(texture: T) => T;

/**
 * Metres, in the module's local frame (origin = footprint centre on the ground, facade toward local +Z).
 * The podium occupies 28 (X) × 25.5 (Z) with its main street facade facing +Z (Võ Nguyên Giáp).
 * The tapered shaft (~26 m wide along X × ~17.6 m deep along Z) rises continuously inside the podium footprint.
 */
export const MUONG_THANH_TOWER = {
  podiumW: 28,
  podiumD: 25.5,
  podiumFloors: 6,
  shaftBaseW: 26.0,
  shaftBaseD: 17.6,
  shaftTopW: 24.4,
  shaftTopD: 16.2,
  shaftFloors: 44,
  crownH: 8.8,
} as const;

export function muongThanhTowerHeight(): number {
  const { podiumFloors, shaftFloors, crownH } = MUONG_THANH_TOWER;
  return buildingHeight(podiumFloors) + shaftFloors * FLOOR_HEIGHT + crownH;
}

export const MUONG_THANH_TOWER_SPEC: BuildingSpec = {
  footprint: { w: MUONG_THANH_TOWER.podiumW, d: MUONG_THANH_TOWER.podiumD },
  height: muongThanhTowerHeight(),
};

/** litMats cover windows, sign, canopy ceiling, LED ribs/bands, crown and beacon. */
export type MuongThanhTower = BuildingModule;

/**
 * The tower was designed against a 30 m deep podium whose front edge sits at z = +15. Its parts are authored in
 * that "design frame" and the whole body is slid back so the front edge lands on the footprint's front (+D/2);
 * only the podium's rear mass is shortened to the new depth.
 */
const DESIGN_FRONT_Z = 15;

// World-metre tiling: 24 floor pitch per tile reduces night LED staircase repetition while keeping spandrels dense (~55 bands).
const TOWER_TILE = { u: 26, v: 24 * FLOOR_HEIGHT };
const KINK_U = 0.4;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function sampleShaftHalfExtents(u: number): { halfW: number; halfD: number } {
  return {
    halfW: lerp(MUONG_THANH_TOWER.shaftBaseW, MUONG_THANH_TOWER.shaftTopW, u) * 0.5,
    halfD: lerp(MUONG_THANH_TOWER.shaftBaseD, MUONG_THANH_TOWER.shaftTopD, u) * 0.5,
  };
}

/**
 * Diagonal split along the ±Z broad facades (normalized shaft height u in [0, 1]).
 * Facing -Z from Võ Nguyên Giáp (+Z), right is +X. The light louver wedge sits on the +X right side:
 * ~43% of the 26 m base width, narrowing upward with a slight architectural kink to ~25% at the top.
 */
export function sampleSplitSeam(u: number): { xCutRib: number; xRightRib: number } {
  if (u <= KINK_U) {
    const t = u / KINK_U;
    return {
      xCutRib: lerp(1.35, 2.45, t),
      xRightRib: lerp(12.55, 12.25, t),
    };
  }
  const t = (u - KINK_U) / (1 - KINK_U);
  return {
    xCutRib: lerp(2.45, 5.65, t),
    xRightRib: lerp(12.25, 11.78, t),
  };
}

function makeCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!, w, h);
  return canvas;
}

function toTexture(trackTex: TrackTex, canvas: HTMLCanvasElement, repeat: boolean) {
  const tex = trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * Monolithic deep teal-blue curtain glass with ultra-thin dense horizontal spandrels (~6%),
 * uneven multi-floor night lighting, vertical white-cyan LED bars, and purple/pink LED accents.
 */
function towerGlassTextures(trackTex: TrackTex) {
  const bayW = 32;
  const floorH = 64;
  const cols = 16;
  const rows = 32;
  const floorActivity = [
    0.07, 0.56, 0.42, 0.05, 0.60, 0.48, 0.14, 0.52,
    0.32, 0.04, 0.58, 0.28, 0.10, 0.46, 0.36, 0.07,
    0.20, 0.62, 0.12, 0.48, 0.06, 0.54, 0.38, 0.16,
    0.50, 0.08, 0.44, 0.26, 0.60, 0.10, 0.34, 0.22,
  ];

  const draw = (night: boolean) =>
    makeCanvas(bayW * cols, floorH * rows, (ctx, w, h) => {
      const rand = seeded(177);
      ctx.fillStyle = night ? '#000000' : '#365564';
      ctx.fillRect(0, 0, w, h);

      for (let f = 0; f < rows; f++) {
        const occ = floorActivity[f % floorActivity.length];
        for (let b = 0; b < cols; b++) {
          const x = b * bayW;
          const y = f * floorH;
          const paneRoll = rand();
          const tint = rand();
          if (night) {
            if (paneRoll < occ) {
              const warm = tint < 0.72;
              ctx.fillStyle = warm ? (tint < 0.35 ? '#ffd280' : '#ffe4a8') : '#bce0ff';
              ctx.fillRect(x + 2, y + 6, bayW - 4, floorH - 14);
              ctx.fillStyle = warm ? 'rgba(130, 82, 24, 0.32)' : 'rgba(42, 86, 130, 0.28)';
              ctx.fillRect(x + 2, y + 6, (bayW - 4) * (0.25 + tint * 0.35), floorH - 14);
            } else if (rand() < 0.18) {
              ctx.fillStyle = '#071b27';
              ctx.fillRect(x + 2, y + 4, bayW - 4, floorH - 10);
            }
          } else {
            const g = ctx.createLinearGradient(0, y, 0, y + floorH);
            g.addColorStop(0, `rgb(${16 + tint * 10}, ${76 + tint * 15}, ${102 + tint * 18})`);
            g.addColorStop(0.55, `rgb(${11 + tint * 8}, ${57 + tint * 12}, ${80 + tint * 14})`);
            g.addColorStop(1, `rgb(${7 + tint * 5}, ${42 + tint * 9}, ${62 + tint * 12})`);
            ctx.fillStyle = g;
            ctx.fillRect(x + 1, y + 1, bayW - 2, floorH - 5);

            ctx.fillStyle = 'rgba(208, 243, 255, 0.16)';
            ctx.fillRect(x + 1, y + 1, bayW - 2, 3);
            ctx.fillStyle = '#143444';
            ctx.fillRect(x, y, 1, floorH);
          }
        }
        // Very slim horizontal spandrel (~6% of floor pitch) so teal glass dominates
        if (!night) {
          ctx.fillStyle = '#5d7b89';
          ctx.fillRect(0, f * floorH + floorH - 4, w, 4);
        }
      }

      if (night) {
        // Staggered vertical white-cyan architectural LED strips distributed organically across height
        const whiteCyanBars = [
          { b: 2, fStart: 1, fCount: 5 },
          { b: 13, fStart: 3, fCount: 6 },
          { b: 5, fStart: 8, fCount: 5 },
          { b: 10, fStart: 12, fCount: 6 },
          { b: 1, fStart: 17, fCount: 5 },
          { b: 8, fStart: 20, fCount: 6 },
          { b: 14, fStart: 24, fCount: 5 },
          { b: 4, fStart: 26, fCount: 5 },
        ];
        for (const bar of whiteCyanBars) {
          const bx = bar.b * bayW - 2;
          const by = bar.fStart * floorH + 4;
          const bh = bar.fCount * floorH - 8;
          ctx.fillStyle = 'rgba(115, 218, 255, 0.45)';
          ctx.fillRect(bx - 3, by - 2, 11, bh + 4);
          ctx.fillStyle = '#dcf6ff';
          ctx.fillRect(bx, by, 5, bh);
        }

        // Purple/pink architectural LED accent strips on the glass curtain wall
        const magentaBars = [
          { b: 3, fStart: 4, fCount: 5 },
          { b: 11, fStart: 15, fCount: 6 },
          { b: 6, fStart: 23, fCount: 5 },
        ];
        for (const bar of magentaBars) {
          const bx = bar.b * bayW - 2;
          const by = bar.fStart * floorH + 6;
          const bh = bar.fCount * floorH - 12;
          ctx.fillStyle = 'rgba(224, 82, 245, 0.5)';
          ctx.fillRect(bx - 3, by - 2, 11, bh + 4);
          ctx.fillStyle = '#ff7ad9';
          ctx.fillRect(bx, by, 5, bh);
        }
      }
    });

  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/**
 * Slim, dense horizontal white louver bands over recessed teal glass slots;
 * purple/pink LED horizontal washes + uneven suite glow at night.
 */
function towerLouverTextures(trackTex: TrackTex) {
  const bayW = 32;
  const floorH = 64;
  const cols = 16;
  const rows = 16;
  const floorActivity = [
    0.10, 0.42, 0.30, 0.08, 0.46, 0.34, 0.14, 0.40,
    0.26, 0.06, 0.44, 0.22, 0.10, 0.38, 0.28, 0.12,
  ];

  const draw = (night: boolean) =>
    makeCanvas(bayW * cols, floorH * rows, (ctx, w, h) => {
      const rand = seeded(293);
      ctx.fillStyle = night ? '#000000' : '#12384a';
      ctx.fillRect(0, 0, w, h);

      for (let f = 0; f < rows; f++) {
        const y = f * floorH;
        const ledShift = f / rows;
        const occ = floorActivity[f % floorActivity.length];
        if (night) {
          const r = Math.round(192 + Math.sin(ledShift * Math.PI) * 56);
          const g = Math.round(70 + (1 - ledShift) * 44);
          const b = Math.round(228 - ledShift * 34);
          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.fillRect(0, y + floorH - 12, w, 8);
          ctx.fillStyle = 'rgba(255, 198, 246, 0.65)';
          ctx.fillRect(0, y + floorH - 11, w, 2);

          for (let bIdx = 0; bIdx < cols; bIdx++) {
            if (rand() < occ) {
              ctx.fillStyle = rand() < 0.72 ? '#ffd68c' : '#cde4ff';
              ctx.fillRect(bIdx * bayW + 3, y + 6, bayW - 6, floorH - 22);
            }
          }
        } else {
          const g = ctx.createLinearGradient(0, y, 0, y + floorH - 12);
          g.addColorStop(0, '#194f68');
          g.addColorStop(1, '#103446');
          ctx.fillStyle = g;
          ctx.fillRect(0, y + 2, w, floorH - 14);

          ctx.fillStyle = '#0b2533';
          for (let bIdx = 0; bIdx < cols; bIdx++) {
            ctx.fillRect(bIdx * bayW, y, 2, floorH);
          }

          // Fine intermediate silver louver line so horizontal rhythm stays dense and delicate
          ctx.fillStyle = 'rgba(222, 232, 238, 0.45)';
          ctx.fillRect(0, y + 24, w, 3);

          // Slim bright pale-white horizontal floor louver band (~17% of floor height)
          ctx.fillStyle = '#eef2f5';
          ctx.fillRect(0, y + floorH - 12, w, 9);
          ctx.fillStyle = '#c5cfd6';
          ctx.fillRect(0, y + floorH - 3, w, 3);
        }
      }
    });

  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/** Light-grey veined stone cladding for the 4 large round porte-cochère columns. */
function marbleColumnTexture(trackTex: TrackTex) {
  const canvas = makeCanvas(256, 256, (ctx, w, h) => {
    const rand = seeded(521);
    ctx.fillStyle = '#cfd3d4';
    ctx.fillRect(0, 0, w, h);

    // Subtle stone drum bands
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = 'rgba(92, 98, 102, 0.24)';
      ctx.fillRect(0, y, w, 2);
      ctx.fillStyle = 'rgba(244, 246, 248, 0.22)';
      ctx.fillRect(0, y + 2, w, 3);
    }

    // Soft natural grey marble veining
    for (let i = 0; i < 42; i++) {
      const y = rand() * h;
      const len = 36 + rand() * 110;
      const x = rand() * w;
      ctx.fillStyle = rand() < 0.55 ? 'rgba(130, 138, 142, 0.26)' : 'rgba(238, 241, 242, 0.30)';
      ctx.fillRect(x, y, len, 2 + rand() * 4);
    }
  });
  return toTexture(trackTex, canvas, true);
}

/** Tall 3-floor champagne-mullioned curtain glass for the +Z upper podium above the canopy. */
function podiumCurtainTextures(trackTex: TrackTex) {
  const cols = 14;
  const rows = 3;
  const cellW = 48;
  const cellH = 88;
  const draw = (night: boolean) =>
    makeCanvas(cols * cellW, rows * cellH, (ctx, w, h) => {
      const rand = seeded(431);
      ctx.fillStyle = night ? '#000000' : '#264b5c';
      ctx.fillRect(0, 0, w, h);

      for (let r = 0; r < rows; r++) {
        const y = r * cellH;
        for (let c = 0; c < cols; c++) {
          const x = c * cellW;
          const tint = rand();
          if (night) {
            if (rand() < 0.54) {
              ctx.fillStyle = tint < 0.7 ? '#ffd68c' : '#cde4ff';
              ctx.fillRect(x + 4, y + 5, cellW - 8, cellH - 14);
            }
            if (c === 1 || c === cols - 2) {
              ctx.fillStyle = 'rgba(202, 102, 255, 0.62)';
              ctx.fillRect(x + 4, y + 3, 5, cellH - 6);
            }
          } else {
            const g = ctx.createLinearGradient(0, y, 0, y + cellH);
            g.addColorStop(0, `rgb(${32 + tint * 10}, ${96 + tint * 14}, ${126 + tint * 16})`);
            g.addColorStop(1, `rgb(${21 + tint * 8}, ${68 + tint * 10}, ${94 + tint * 12})`);
            ctx.fillStyle = g;
            ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 7);
            ctx.fillStyle = 'rgba(216, 244, 255, 0.22)';
            ctx.fillRect(x + 2, y + 2, cellW - 4, 6);
            // Slim vertical intermediate glazing bar
            ctx.fillStyle = '#183c4c';
            ctx.fillRect(x + cellW / 2 - 1, y + 2, 2, cellH - 7);
          }
        }
        // Dark structural slab shadow band so vertical champagne pilasters stay continuous
        if (!night) {
          ctx.fillStyle = '#203846';
          ctx.fillRect(0, y + cellH - 5, w, 5);
        }
      }
    });

  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

/** Warm sandy-beige side/rear podium masonry with glazed ground portico bays and upper window strips. */
function podiumSideTextures(trackTex: TrackTex) {
  const cols = 8;
  const rows = 5;
  const cellW = 64;
  const cellH = 64;

  const draw = (night: boolean) =>
    makeCanvas(cols * cellW, rows * cellH, (ctx, w, h) => {
      const rand = seeded(311);
      ctx.fillStyle = night ? '#000000' : '#d5b277';
      ctx.fillRect(0, 0, w, h);

      for (let f = 0; f < rows; f++) {
        const y = f * cellH;
        const isGround = f === rows - 1;
        if (!night) {
          ctx.fillStyle = '#bd975c';
          ctx.fillRect(0, y, w, 5);
        }
        for (let b = 0; b < cols; b++) {
          const x = b * cellW;
          const winX = isGround ? x + 6 : x + 9;
          const winY = isGround ? y + 6 : y + 12;
          const winW = isGround ? cellW - 12 : cellW - 18;
          const winH = isGround ? cellH - 8 : cellH - 22;
          const lit = rand() < (isGround ? 0.8 : 0.42);
          if (night) {
            if (lit) {
              ctx.fillStyle = isGround ? '#ffe09c' : '#ffd285';
              ctx.fillRect(winX, winY, winW, winH);
            }
          } else {
            ctx.fillStyle = '#174961';
            ctx.fillRect(winX, winY, winW, winH);
            ctx.fillStyle = 'rgba(205, 242, 255, 0.24)';
            ctx.fillRect(winX, winY, winW, 5);
            ctx.fillStyle = '#8b724b';
            ctx.fillRect(winX + winW / 2 - 1, winY, 2, winH);
          }
        }
      }
    });

  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

/** Warm sandy-beige fascia with crisp raised champagne-gold lettering ("MƯỜNG THANH ĐÀ NẴNG"). */
function signTextures(trackTex: TrackTex) {
  const text = 'MƯỜNG THANH ĐÀ NẴNG';
  const draw = (night: boolean) =>
    makeCanvas(1536, 160, (ctx, w, h) => {
      if (night) {
        ctx.fillStyle = '#2d2010';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#5c411d';
        ctx.fillRect(0, 0, w, 8);
        ctx.fillRect(0, h - 8, w, 8);
      } else {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#c8a366');
        bg.addColorStop(0.5, '#d7b479');
        bg.addColorStop(1, '#bd985c');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#99753f';
        ctx.fillRect(0, 0, w, 8);
        ctx.fillRect(0, h - 8, w, 8);
      }

      ctx.font = '900 84px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Crisp recessed dark drop shadow for physical depth even from far street level
      ctx.fillStyle = night ? '#000000' : '#35220a';
      ctx.fillText(text, w / 2 + 4, h / 2 + 7, w - 84);

      if (!night) {
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#5a3d14';
        ctx.strokeText(text, w / 2, h / 2 + 2, w - 84);
      }

      ctx.fillStyle = night ? '#ffe394' : '#f7dfb1';
      ctx.fillText(text, w / 2, h / 2 + 2, w - 84);
    });

  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

/** Mullioned dark glass strip for the ground lobby entrance and rooftop skybar lounge. */
function glazedStripTextures(trackTex: TrackTex, bays: number, warmTint: string, withPortalAccent = false) {
  const bayW = 64;
  const h = 112;
  const draw = (night: boolean) =>
    makeCanvas(bays * bayW, h, (ctx, cw, ch) => {
      const rand = seeded(409);
      ctx.fillStyle = night ? '#000000' : '#112a38';
      ctx.fillRect(0, 0, cw, ch);
      for (let i = 0; i < bays; i++) {
        const x = i * bayW;
        const isCenterPortal = withPortalAccent && (i === Math.floor(bays / 2) - 1 || i === Math.floor(bays / 2));
        if (night) {
          if (isCenterPortal) {
            ctx.fillStyle = '#ffb578';
            ctx.fillRect(x + 4, 18, bayW - 8, ch - 22);
          } else if (rand() < 0.82) {
            ctx.fillStyle = warmTint;
            ctx.fillRect(x + 5, 10, bayW - 10, ch - 18);
          }
        } else {
          const g = ctx.createLinearGradient(0, 0, 0, ch);
          g.addColorStop(0, '#1e4e68');
          g.addColorStop(1, '#0e2836');
          ctx.fillStyle = g;
          ctx.fillRect(x + 3, 6, bayW - 6, ch - 10);
          ctx.fillStyle = 'rgba(210, 240, 255, 0.2)';
          ctx.fillRect(x + 3, 6, bayW - 6, 8);
          if (isCenterPortal) {
            ctx.fillStyle = 'rgba(182, 54, 48, 0.58)';
            ctx.fillRect(x + 8, 22, bayW - 16, 26);
          }
        }
      }
    });
  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/**
 * Single monolithic tapered shaft frustum from (baseW, baseD) at y0 to (topW, topD) at y1.
 * Maps world-metre UVs seamlessly across the full 123 m height without horizontal section breaks.
 */
function buildTaperedShaftGeometry(
  baseW: number,
  baseD: number,
  topW: number,
  topD: number,
  y0: number,
  y1: number,
  trackGeo: TrackGeo,
) {
  const hw0 = baseW / 2;
  const hd0 = baseD / 2;
  const hw1 = topW / 2;
  const hd1 = topD / 2;
  const h = y1 - y0;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const dVec = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0: number,
    u1: number,
    v0: number,
    v1: number,
  ) => {
    const base = positions.length / 3;
    a.set(...p0);
    b.set(...p1);
    c.set(...p2);
    dVec.set(...p3);
    e1.subVectors(b, a);
    e2.subVectors(dVec, a);
    n.crossVectors(e1, e2).normalize();
    for (const pt of [a, b, c, dVec]) {
      positions.push(pt.x, pt.y, pt.z);
      normals.push(n.x, n.y, n.z);
    }
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // +X face (width along Z: +hd -> -hd)
  pushQuad([hw0, y0, hd0], [hw0, y0, -hd0], [hw1, y1, -hd1], [hw1, y1, hd1], 0, baseD / TOWER_TILE.u, 0, h / TOWER_TILE.v);
  // -X face (width along Z: -hd -> +hd)
  pushQuad([-hw0, y0, -hd0], [-hw0, y0, hd0], [-hw1, y1, hd1], [-hw1, y1, -hd1], 0, baseD / TOWER_TILE.u, 0, h / TOWER_TILE.v);
  // +Z face (width along X: -hw -> +hw)
  pushQuad([-hw0, y0, hd0], [hw0, y0, hd0], [hw1, y1, hd1], [-hw1, y1, hd1], 0, baseW / TOWER_TILE.u, 0, h / TOWER_TILE.v);
  // -Z face (width along X: +hw -> -hw)
  pushQuad([hw0, y0, -hd0], [-hw0, y0, -hd0], [-hw1, y1, -hd1], [hw1, y1, -hd1], 0, baseW / TOWER_TILE.u, 0, h / TOWER_TILE.v);
  // +Y roof cap
  pushQuad([-hw1, y1, hd1], [hw1, y1, hd1], [hw1, y1, -hd1], [-hw1, y1, -hd1], 0, 1, 0, 1);

  const geo = trackGeo(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Continuous 2-segment kinked louver wedge sitting flush on the tapered ±Z shaft walls,
 * positioned on the +X right side when viewed from Võ Nguyên Giáp (+Z), merged into 1 draw call.
 */
function buildMergedLouverWedges(shaftBaseY: number, shaftH: number, trackGeo: TrackGeo) {
  const us = [0, KINK_U, 1];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const side of [-1, 1] as const) {
    for (let seg = 0; seg < us.length - 1; seg++) {
      const u0 = us[seg];
      const u1 = us[seg + 1];
      const y0 = shaftBaseY + u0 * shaftH;
      const y1 = shaftBaseY + u1 * shaftH;
      const z0 = side * (sampleShaftHalfExtents(u0).halfD + 0.04);
      const z1 = side * (sampleShaftHalfExtents(u1).halfD + 0.04);
      const seam0 = sampleSplitSeam(u0);
      const seam1 = sampleSplitSeam(u1);

      const base = positions.length / 3;
      positions.push(
        seam0.xCutRib, y0, z0,
        seam0.xRightRib, y0, z0,
        seam1.xRightRib, y1, z1,
        seam1.xCutRib, y1, z1,
      );
      for (let k = 0; k < 4; k++) normals.push(0, 0, side);
      uvs.push(
        seam0.xCutRib / TOWER_TILE.u, (y0 - shaftBaseY) / TOWER_TILE.v,
        seam0.xRightRib / TOWER_TILE.u, (y0 - shaftBaseY) / TOWER_TILE.v,
        seam1.xRightRib / TOWER_TILE.u, (y1 - shaftBaseY) / TOWER_TILE.v,
        seam1.xCutRib / TOWER_TILE.u, (y1 - shaftBaseY) / TOWER_TILE.v,
      );
      if (side === 1) {
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      } else {
        indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    }
  }

  const geo = trackGeo(new THREE.BufferGeometry());
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Merge multiple parts into a single tracked BufferGeometry and dispose intermediate buffers. */
function mergeTrackedParts(parts: THREE.BufferGeometry[], trackGeo: TrackGeo): THREE.BufferGeometry {
  const prepared = parts.map((part) => {
    const clean = part.index ? part.toNonIndexed() : part;
    if (clean !== part) part.dispose();
    return clean;
  });
  const merged = mergeGeometries(prepared, false);
  for (const part of prepared) part.dispose();
  if (!merged) throw new Error('Failed to merge tower geometry parts');
  return trackGeo(merged);
}

const UP_Y = new THREE.Vector3(0, 1, 0);

/** Oriented structural beam spanning two 3D endpoints for merging into continuous ribs and trusses. */
function makeBeamBetween(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  thickX: number,
  thickZ: number,
  overlap = 0.16,
): THREE.BufferGeometry {
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length() + overlap;
  dir.normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(UP_Y, dir);
  const geo = new THREE.BoxGeometry(thickX, len, thickZ);
  geo.applyQuaternion(quat);
  geo.translate(mid.x, mid.y, mid.z);
  return geo;
}

/** Slanted penthouse prism in world (X, Y) extruded along Z so roof tilts gently across the +Z facade. */
function buildSlantedPenthouseShapeGeo(w: number, d: number, lowH: number, highH: number) {
  const shape = new THREE.Shape();
  const hw = w / 2;
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, highH);
  shape.lineTo(-hw, lowH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: false,
    steps: 1,
  });
  geo.translate(0, 0, -d / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Slender twin spread eagle wings for the rooftop emblem facing +Z (wingspan along X).
 */
function buildSpreadWingsGeometry(span: number, height: number, thickness: number, trackGeo: TrackGeo) {
  const half = span / 2;
  const shape = new THREE.Shape();
  shape.moveTo(0, height * 0.04);
  shape.quadraticCurveTo(half * 0.42, height * 0.12, half, height * 0.88);
  shape.lineTo(half * 0.88, height * 0.96);
  shape.lineTo(half * 0.78, height * 0.76);
  shape.lineTo(half * 0.68, height * 0.82);
  shape.lineTo(half * 0.56, height * 0.62);
  shape.quadraticCurveTo(half * 0.34, height * 0.36, half * 0.14, height * 0.24);
  shape.lineTo(half * 0.07, height * 0.50);
  shape.lineTo(0, height * 0.64);
  shape.lineTo(-half * 0.07, height * 0.50);
  shape.lineTo(-half * 0.14, height * 0.24);
  shape.quadraticCurveTo(-half * 0.34, height * 0.36, -half * 0.56, height * 0.62);
  shape.lineTo(-half * 0.68, height * 0.82);
  shape.lineTo(-half * 0.78, height * 0.76);
  shape.lineTo(-half * 0.88, height * 0.96);
  shape.lineTo(-half, height * 0.88);
  shape.quadraticCurveTo(-half * 0.42, height * 0.12, 0, height * 0.04);
  shape.closePath();

  const geo = trackGeo(
    new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
      curveSegments: 16,
    }),
  );
  geo.translate(0, 0, -thickness / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildMuongThanhTower(
  _opts: Record<string, never> = {},
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  trackTex: TrackTex,
): MuongThanhTower {
  const { podiumW, podiumD, podiumFloors, shaftBaseW, shaftBaseD, shaftTopW, shaftTopD, shaftFloors, crownH } =
    MUONG_THANH_TOWER;
  const root = new THREE.Group();
  root.name = 'muong-thanh-tower';
  // Parts below are authored in the design frame (front edge at z = +15); `group` slides it into the footprint.
  const group = new THREE.Group();
  const frameShiftZ = podiumD / 2 - DESIGN_FRONT_Z;
  group.position.z = frameShiftZ;
  root.add(group);
  /** Rear edge of the podium in the design frame. */
  const rearZ = -podiumD / 2 - frameShiftZ;
  const litMats: THREE.MeshStandardMaterial[] = [];

  const litMat = (day: THREE.Texture, night: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: day,
        emissiveMap: night,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
        roughness: 0.78,
        ...extra,
      }),
    );
    litMats.push(mat);
    return mat;
  };
  const plain = (color: string, roughness = 0.85, metalness = 0.05) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const glowingSolid = (dayColor: string, emissiveColor: string, roughness = 0.35, metalness = 0.3) => {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: dayColor,
        emissive: new THREE.Color(emissiveColor),
        emissiveIntensity: 0,
        roughness,
        metalness,
      }),
    );
    litMats.push(mat);
    return mat;
  };

  const podiumSideTex = podiumSideTextures(trackTex);
  const podiumSideMat = litMat(podiumSideTex.day, podiumSideTex.night, { roughness: 0.76 });
  const podiumCurtainTex = podiumCurtainTextures(trackTex);
  const podiumCurtainMat = litMat(podiumCurtainTex.day, podiumCurtainTex.night, { roughness: 0.24, metalness: 0.38 });

  const glassTex = towerGlassTextures(trackTex);
  const glassSide = litMat(glassTex.day, glassTex.night, { roughness: 0.24, metalness: 0.42 });
  const louverTex = towerLouverTextures(trackTex);
  const louverSide = litMat(louverTex.day, louverTex.night, { roughness: 0.58, metalness: 0.08 });

  const stonePlinthMat = plain('#b5ae9f', 0.86);
  const sandyBeigeMat = plain('#d4b177', 0.78);
  const roofMat = plain('#978568', 0.82);
  const deckPoolMat = plain('#2a758c', 0.32, 0.16);
  const bronzeMat = plain('#b38f52', 0.34, 0.58);
  const champagnePilasterMat = plain('#cfa96c', 0.44, 0.42);
  const darkMetalMat = plain('#222d39', 0.42, 0.48);
  const ribGlowMat = glowingSolid('#f0f5f8', '#cde8ff', 0.38, 0.24);
  const canopyGlowCeilMat = glowingSolid('#e7cf96', '#ffad42', 0.52, 0.08);
  const balustradeGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5fa4bc',
      roughness: 0.18,
      metalness: 0.22,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
  );

  // 1. PODIUM (28 × 25.5 m, 6 floors = 17.6 m): strict containment inside [-14..14] × [-12.75..12.75] after the frame shift
  const podiumH = buildingHeight(podiumFloors);
  const lobbyFloorY = 0.38;
  const canopyBottomY = 5.46;
  const canopyH = 0.76;
  const canopyTopY = canopyBottomY + canopyH; // 6.22 m
  const upperCurtainTopY = 15.20;
  const lobbyWallZ = 11.15; // Deep shaded porte-cochère setback behind the 4 round columns
  const upperCurtainZ = 11.95; // 3 upper glass floors sit proudly over lobby yet behind canopy edge

  // Lower podium masonry core stops at z = +11.02 so the ground-floor lobby curtain glass at z = +11.15 sits cleanly exposed
  const groundCoreFrontZ = 11.02;
  const groundCoreD = groundCoreFrontZ - rearZ;
  const groundCoreCenterZ = (rearZ + groundCoreFrontZ) / 2;
  const groundCoreH = canopyTopY - lobbyFloorY;
  const podiumLowerCore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW - 0.1, groundCoreH, groundCoreD)),
    [podiumSideMat, podiumSideMat, sandyBeigeMat, stonePlinthMat, sandyBeigeMat, podiumSideMat],
  );
  podiumLowerCore.position.set(0, lobbyFloorY + groundCoreH / 2, groundCoreCenterZ);
  group.add(podiumLowerCore);

  // Upper podium masonry mass (from y = canopyTopY to podiumH, z = -15 to z = +11.85)
  const coreFrontZ = 11.85;
  const coreD = coreFrontZ - rearZ;
  const coreCenterZ = (rearZ + coreFrontZ) / 2;
  const upperCoreH = podiumH - canopyTopY;
  const podiumCore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW - 0.1, upperCoreH, coreD)),
    [podiumSideMat, podiumSideMat, roofMat, stonePlinthMat, sandyBeigeMat, podiumSideMat],
  );
  podiumCore.position.set(0, canopyTopY + upperCoreH / 2, coreCenterZ);
  group.add(podiumCore);

  // Granite ground plinth, front portico cheek piers, upper frieze band, and stepped cornice (merged 1 mesh)
  const masonryParts: THREE.BufferGeometry[] = [];
  masonryParts.push(new THREE.BoxGeometry(podiumW, lobbyFloorY, DESIGN_FRONT_Z - rearZ).translate(0, lobbyFloorY / 2, (DESIGN_FRONT_Z + rearZ) / 2));
  for (const sx of [-1, 1] as const) {
    masonryParts.push(
      new THREE.BoxGeometry(0.68, groundCoreH, 0.92).translate(sx * (podiumW / 2 - 0.34), lobbyFloorY + groundCoreH / 2, 11.44),
    );
  }
  // Side & front cornice frieze band (y = 15.20..17.60, projecting to z = +12.42, inside +15.0)
  masonryParts.push(new THREE.BoxGeometry(podiumW - 0.04, podiumH - upperCurtainTopY, 0.85).translate(0, (podiumH + upperCurtainTopY) / 2, 12.0));
  // Two-stepped sandy-beige cornice lip above signage casting crisp shadow band
  masonryParts.push(new THREE.BoxGeometry(podiumW, 0.38, 1.56).translate(0, podiumH - 0.14, 12.24));
  masonryParts.push(new THREE.BoxGeometry(podiumW, 0.22, 1.66).translate(0, podiumH - 0.04, 12.30));
  const sideLipFrontZ = 12.7;
  masonryParts.push(new THREE.BoxGeometry(0.42, 0.44, sideLipFrontZ - rearZ).translate(-podiumW / 2 + 0.21, podiumH - 0.14, (sideLipFrontZ + rearZ) / 2));
  masonryParts.push(new THREE.BoxGeometry(0.42, 0.44, sideLipFrontZ - rearZ).translate(podiumW / 2 - 0.21, podiumH - 0.14, (sideLipFrontZ + rearZ) / 2));
  // Rooftop podium deck coping slab on front terrace
  masonryParts.push(new THREE.BoxGeometry(podiumW - 0.2, 0.24, 3.6).translate(0, podiumH + 0.12, 10.65));
  group.add(new THREE.Mesh(mergeTrackedParts(masonryParts, trackGeo), sandyBeigeMat));

  // Rooftop pool/terrace apron near the front podium terrace
  const deckPool = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW - 4.4, 0.08, 2.2)),
    deckPoolMat,
  );
  deckPool.position.set(-1.0, podiumH + 0.25, 10.7);
  group.add(deckPool);

  // Recessed ground lobby curtain wall (+Z front + front-side glazed returns)
  const lobbyTex = glazedStripTextures(trackTex, 14, '#ffe09c', true);
  const lobbyMat = litMat(lobbyTex.day, lobbyTex.night, { roughness: 0.22, metalness: 0.34 });
  const lobbyParts: THREE.BufferGeometry[] = [];
  const lobbyH = canopyBottomY - lobbyFloorY;
  lobbyParts.push(new THREE.BoxGeometry(podiumW - 1.4, lobbyH, 0.2).translate(0, lobbyFloorY + lobbyH / 2, lobbyWallZ));
  // Glazed side storefront bays along front half of ±X podium flanks
  for (const sx of [-1, 1]) {
    lobbyParts.push(new THREE.BoxGeometry(0.16, lobbyH - 0.25, 7.2).translate(sx * (podiumW / 2 - 0.04), lobbyFloorY + (lobbyH - 0.25) / 2, 7.2));
  }
  group.add(new THREE.Mesh(mergeTrackedParts(lobbyParts, trackGeo), lobbyMat));

  // Crisp dark-bronze mullions + entry portal frame on the recessed ground lobby wall
  const lobbyFrameParts: THREE.BufferGeometry[] = [];
  lobbyFrameParts.push(new THREE.BoxGeometry(podiumW - 1.3, 0.16, 0.28).translate(0, lobbyFloorY + 3.45, lobbyWallZ + 0.06));
  for (let i = 0; i <= 10; i++) {
    const lx = -13.0 + (i * 26.0) / 10;
    lobbyFrameParts.push(new THREE.BoxGeometry(0.14, lobbyH, 0.26).translate(lx, lobbyFloorY + lobbyH / 2, lobbyWallZ + 0.06));
  }
  lobbyFrameParts.push(new THREE.BoxGeometry(5.6, 0.24, 0.42).translate(0, lobbyFloorY + 3.62, lobbyWallZ + 0.18));
  group.add(new THREE.Mesh(mergeTrackedParts(lobbyFrameParts, trackGeo), darkMetalMat));

  // 4 large round light-grey veined stone columns supporting the bronze porte-cochère canopy (strictly inside the 28 × 25.5 footprint)
  const columnTex = marbleColumnTexture(trackTex);
  const stoneColumnMat = trackMat(new THREE.MeshStandardMaterial({ map: columnTex, color: '#ffffff', roughness: 0.64, metalness: 0.05 }));
  const colPositionsX = [-11.4, -3.85, 3.85, 11.4];
  const colZ = 14.15; // outer face at +14.59 <= +15.0
  const colParts: THREE.BufferGeometry[] = [];
  for (const cx of colPositionsX) {
    colParts.push(new THREE.CylinderGeometry(0.41, 0.45, canopyBottomY - lobbyFloorY, 14).translate(cx, (canopyBottomY + lobbyFloorY) / 2, colZ));
    colParts.push(new THREE.CylinderGeometry(0.51, 0.54, 0.34, 14).translate(cx, lobbyFloorY + 0.17, colZ));
  }
  group.add(new THREE.Mesh(mergeTrackedParts(colParts, trackGeo), stoneColumnMat));

  // Warm backlit canopy ceiling panel (y = 5.62, recessed above crisp bronze coffer ribs)
  const canopyW = 27.2; // [-13.6, +13.6]
  const canopyFrontZ = 14.85; // strictly inside +15.0
  const canopyBackZ = 11.0;
  const canopyD = canopyFrontZ - canopyBackZ; // 3.85 m
  const canopyCenterZ = (canopyFrontZ + canopyBackZ) / 2; // 12.925 m
  const canopyCeiling = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(canopyW - 0.5, 0.1, canopyD - 0.36)),
    canopyGlowCeilMat,
  );
  canopyCeiling.position.set(0, canopyBottomY + 0.16, canopyCenterZ);
  group.add(canopyCeiling);

  // Thick bronze/champagne-gold porte-cochère fascia + top cap + deep diagonal/coffered underside beams
  const bronzeParts: THREE.BufferGeometry[] = [];
  // Main canopy top slab + perimeter fascia beams
  bronzeParts.push(new THREE.BoxGeometry(canopyW, 0.32, canopyD).translate(0, canopyTopY - 0.16, canopyCenterZ));
  bronzeParts.push(new THREE.BoxGeometry(canopyW + 0.24, 0.24, canopyD + 0.16).translate(0, canopyTopY + 0.04, canopyCenterZ));
  bronzeParts.push(new THREE.BoxGeometry(canopyW, canopyH - 0.22, 0.28).translate(0, canopyBottomY + (canopyH - 0.22) / 2, canopyFrontZ - 0.14));
  bronzeParts.push(new THREE.BoxGeometry(0.28, canopyH - 0.22, canopyD).translate(-canopyW / 2 + 0.14, canopyBottomY + (canopyH - 0.22) / 2, canopyCenterZ));
  bronzeParts.push(new THREE.BoxGeometry(0.28, canopyH - 0.22, canopyD).translate(canopyW / 2 - 0.14, canopyBottomY + (canopyH - 0.22) / 2, canopyCenterZ));
  // Longitudinal coffer beam + transverse + crisp diamond/diagonal coffer ribs hanging clearly below canopy ceiling
  bronzeParts.push(new THREE.BoxGeometry(canopyW - 0.4, 0.16, 0.15).translate(0, canopyBottomY + 0.02, canopyCenterZ));
  const bayCount = 9;
  for (let i = 0; i <= bayCount; i++) {
    const bx = -canopyW / 2 + 0.3 + (i * (canopyW - 0.6)) / bayCount;
    bronzeParts.push(new THREE.BoxGeometry(0.14, 0.16, canopyD - 0.2).translate(bx, canopyBottomY + 0.02, canopyCenterZ));
    if (i < bayCount) {
      const nextX = -canopyW / 2 + 0.3 + ((i + 1) * (canopyW - 0.6)) / bayCount;
      bronzeParts.push(
        makeBeamBetween(
          new THREE.Vector3(bx, canopyBottomY + 0.01, canopyBackZ + 0.22),
          new THREE.Vector3(nextX, canopyBottomY + 0.01, canopyFrontZ - 0.22),
          0.11,
          0.14,
          0.02,
        ),
        makeBeamBetween(
          new THREE.Vector3(nextX, canopyBottomY + 0.01, canopyBackZ + 0.22),
          new THREE.Vector3(bx, canopyBottomY + 0.01, canopyFrontZ - 0.22),
          0.11,
          0.14,
          0.02,
        ),
      );
    }
  }
  // Column bronze capitals
  for (const cx of colPositionsX) {
    bronzeParts.push(new THREE.CylinderGeometry(0.50, 0.44, 0.24, 14).translate(cx, canopyBottomY - 0.06, colZ));
  }
  group.add(new THREE.Mesh(mergeTrackedParts(bronzeParts, trackGeo), bronzeMat));

  // 3 tall upper podium curtain-glass floors above the canopy (z = +11.95)
  const upperCurtainH = upperCurtainTopY - canopyTopY;
  const upperCurtainWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW - 1.1, upperCurtainH, 0.16)),
    podiumCurtainMat,
  );
  upperCurtainWall.position.set(0, canopyTopY + upperCurtainH / 2, upperCurtainZ);
  group.add(upperCurtainWall);

  // Champagne-gold vertical pilasters across the 3 curtain floors + beveled corner piers + canopy tie rods + terrace railing posts
  const champagneParts: THREE.BufferGeometry[] = [];
  const pilasterCount = 15;
  for (let i = 0; i < pilasterCount; i++) {
    const px = -12.9 + (i * 25.8) / (pilasterCount - 1);
    champagneParts.push(
      new THREE.BoxGeometry(0.30, upperCurtainH + 0.1, 0.38).translate(px, canopyTopY + upperCurtainH / 2, upperCurtainZ + 0.14),
    );
  }
  // Slightly angled outer corner wing piers framing the curtain wall
  for (const sx of [-1, 1] as const) {
    champagneParts.push(
      new THREE.BoxGeometry(0.78, upperCurtainH + 0.1, 0.68)
        .rotateY(sx * 0.28)
        .translate(sx * 13.52, canopyTopY + upperCurtainH / 2, upperCurtainZ - 0.12),
    );
  }
  // Slim canopy tie rods anchoring back to the facade
  for (const tx of [-12.2, -5.5, 5.5, 12.2]) {
    champagneParts.push(
      makeBeamBetween(
        new THREE.Vector3(tx, canopyTopY + 0.06, canopyFrontZ - 0.8),
        new THREE.Vector3(tx, canopyTopY + 2.8, upperCurtainZ + 0.15),
        0.07,
        0.07,
        0.02,
      ),
    );
  }
  // Slim terrace glass balustrade top handrail & vertical posts (y = 17.6..18.75)
  const railZ = 12.55;
  const railH = 1.05;
  champagneParts.push(new THREE.BoxGeometry(podiumW - 0.4, 0.08, 0.10).translate(0, podiumH + railH, railZ));
  for (const sx of [-1, 1]) {
    champagneParts.push(new THREE.BoxGeometry(0.10, 0.08, 3.6).translate(sx * (podiumW / 2 - 0.2), podiumH + railH, railZ - 1.75));
  }
  for (let i = 0; i <= 12; i++) {
    const rx = -13.6 + (i * 27.2) / 12;
    champagneParts.push(new THREE.BoxGeometry(0.08, railH, 0.08).translate(rx, podiumH + railH / 2, railZ));
  }
  group.add(new THREE.Mesh(mergeTrackedParts(champagneParts, trackGeo), champagnePilasterMat));

  // Slim translucent teal glass balustrade panels on top of the podium cornice
  const railGlassParts: THREE.BufferGeometry[] = [];
  railGlassParts.push(new THREE.BoxGeometry(podiumW - 0.5, railH - 0.12, 0.05).translate(0, podiumH + railH / 2, railZ));
  for (const sx of [-1, 1]) {
    railGlassParts.push(new THREE.BoxGeometry(0.05, railH - 0.12, 3.5).translate(sx * (podiumW / 2 - 0.2), podiumH + railH / 2, railZ - 1.75));
  }
  group.add(new THREE.Mesh(mergeTrackedParts(railGlassParts, trackGeo), balustradeGlassMat));

  // Raised-style sandy-beige frieze signboard ("MƯỜNG THANH ĐÀ NẴNG") along +Z cornice
  const signTex = signTextures(trackTex);
  const signMat = litMat(signTex.day, signTex.night, { roughness: 0.46, metalness: 0.16 });
  const sign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(podiumW - 0.4, 2.2)), signMat);
  sign.position.set(0, upperCurtainTopY + 1.15, 12.44);
  group.add(sign);

  // 2. MONOLITHIC TAPERED SHAFT (44 floors = 123.2 m, centered at (0,0), zero horizontal seams)
  const shaftBaseY = podiumH + 0.24;
  const shaftH = shaftFloors * FLOOR_HEIGHT;
  const shaftTopY = shaftBaseY + shaftH;

  const shaftGeo = buildTaperedShaftGeometry(shaftBaseW, shaftBaseD, shaftTopW, shaftTopD, shaftBaseY, shaftTopY, trackGeo);
  const shaftMesh = new THREE.Mesh(shaftGeo, glassSide);
  group.add(shaftMesh);

  // Merged louver wedges on both ±Z broad faces (positioned on the +X right side when viewed from +Z)
  const louverMesh = new THREE.Mesh(buildMergedLouverWedges(shaftBaseY, shaftH, trackGeo), louverSide);
  group.add(louverMesh);

  // Merge all diagonal seam ribs and 4 corner edge ribs into 1 mesh
  const ribParts: THREE.BufferGeometry[] = [];
  const yKink = shaftBaseY + KINK_U * shaftH;
  const ext0 = sampleShaftHalfExtents(0);
  const extK = sampleShaftHalfExtents(KINK_U);
  const ext1 = sampleShaftHalfExtents(1);
  const seam0 = sampleSplitSeam(0);
  const seamK = sampleSplitSeam(KINK_U);
  const seam1 = sampleSplitSeam(1);

  for (const side of [-1, 1] as const) {
    const z0 = side * (ext0.halfD + 0.08);
    const zK = side * (extK.halfD + 0.08);
    const z1 = side * (ext1.halfD + 0.08);
    for (const [x0, xK, x1] of [
      [seam0.xCutRib, seamK.xCutRib, seam1.xCutRib],
      [seam0.xRightRib, seamK.xRightRib, seam1.xRightRib],
    ]) {
      ribParts.push(
        makeBeamBetween(new THREE.Vector3(x0, shaftBaseY, z0), new THREE.Vector3(xK, yKink, zK), 0.44, 0.24),
        makeBeamBetween(new THREE.Vector3(xK, yKink, zK), new THREE.Vector3(x1, shaftTopY, z1), 0.44, 0.24),
      );
    }
  }
  for (const xSign of [-1, 1] as const) {
    for (const zSign of [-1, 1] as const) {
      ribParts.push(
        makeBeamBetween(
          new THREE.Vector3(xSign * (ext0.halfW + 0.05), shaftBaseY, zSign * (ext0.halfD - 0.22)),
          new THREE.Vector3(xSign * (ext1.halfW + 0.05), shaftTopY, zSign * (ext1.halfD - 0.22)),
          0.32,
          0.38,
          0.04,
        ),
      );
    }
  }
  group.add(new THREE.Mesh(mergeTrackedParts(ribParts, trackGeo), ribGlowMat));

  // 3. SLANTED TECHNICAL PENTHOUSE + MULLIONED SKYBAR + SPREAD WINGED CROWN + AVIATION BEACON
  const pentW = shaftTopW * 0.94;
  const pentD = shaftTopD * 0.92;
  const pentLowH = 2.0;
  const pentHighH = 4.6;
  const crownBaseY = shaftTopY + (pentLowH + pentHighH) / 2 + 0.65;
  const spireH = Math.max(1.2, shaftTopY + crownH - (crownBaseY + 0.15));

  const darkParts: THREE.BufferGeometry[] = [];
  darkParts.push(buildSlantedPenthouseShapeGeo(pentW, pentD, pentLowH, pentHighH).translate(0, shaftTopY, 0));
  darkParts.push(
    buildSlantedPenthouseShapeGeo(pentW + 1.1, pentD + 1.0, 0.42, 0.42)
      .rotateZ(Math.atan2(pentHighH - pentLowH, pentW))
      .translate(0, shaftTopY + (pentLowH + pentHighH) / 2, 0),
  );
  darkParts.push(new THREE.BoxGeometry(4.6, 0.85, 3.0).translate(0, crownBaseY, 0));
  darkParts.push(new THREE.CylinderGeometry(0.1, 0.16, spireH, 8).translate(0, crownBaseY + 0.15 + spireH / 2, 0));
  group.add(new THREE.Mesh(mergeTrackedParts(darkParts, trackGeo), darkMetalMat));

  // Mullioned warm skybar / lounge glass band sloped cleanly beneath the visor
  const skybarTex = glazedStripTextures(trackTex, 12, '#ffcf7d');
  const skybarMat = litMat(skybarTex.day, skybarTex.night, { roughness: 0.22, metalness: 0.32 });
  const skybarGeo = trackGeo(buildSlantedPenthouseShapeGeo(pentW + 0.16, pentD + 0.16, 1.3, 3.0));
  const sbPos = skybarGeo.attributes.position as THREE.BufferAttribute;
  const sbUv = skybarGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < sbPos.count; i++) {
    sbUv.setXY(i, (sbPos.getX(i) + sbPos.getZ(i)) / 14, Math.min(1, Math.max(0, sbPos.getY(i) / 3.0)));
  }
  sbUv.needsUpdate = true;
  const skybarBand = new THREE.Mesh(skybarGeo, skybarMat);
  skybarBand.position.set(0, shaftTopY + 0.25, 0);
  group.add(skybarBand);

  // Slender twin spread eagle wings facing +Z road, placed forward of the spire so the mast never bisects the emblem
  const crownWingMat = glowingSolid('#f0cf88', '#ff9b24', 0.24, 0.62);
  const wingGeo = buildSpreadWingsGeometry(8.8, 2.25, 0.28, trackGeo);
  const wing = new THREE.Mesh(wingGeo, crownWingMat);
  wing.position.set(0, crownBaseY + 0.34, 1.05);
  group.add(wing);

  // Red aviation beacon atop the central spire
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4a0c0a',
      emissive: new THREE.Color('#ff2f26'),
      emissiveIntensity: 0,
      roughness: 0.5,
    }),
  );
  litMats.push(beaconMat);
  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.42, 8, 8)), beaconMat);
  beacon.position.set(0, shaftTopY + crownH + 0.25, 0);
  group.add(beacon);

  return {
    group: root,
    spec: MUONG_THANH_TOWER_SPEC,
    litMats,
    landmarkId: 'muong-thanh-da-nang',
    // Local AABB, exactly the footprint (the caller converts to world space).
    colliders: [
      {
        id: 'muong-thanh-tower',
        minX: -podiumW / 2,
        maxX: podiumW / 2,
        minZ: -podiumD / 2,
        maxZ: podiumD / 2,
        tag: 'building',
      },
    ],
  };
}
