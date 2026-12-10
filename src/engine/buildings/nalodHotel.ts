import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel } from '../../types/game';
import { buildingHeight } from './scale';
import type { BuildingModule, BuildingSpec } from './module';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;
type TrackTex = <T extends THREE.Texture>(texture: T) => T;

/**
 * Nalod hotel (Đà Nẵng), metres, local frame: origin = footprint centre on the ground, facade toward +Z,
 * width along X. A 4-floor stone podium with a glazed lobby behind round columns carries a 15-floor dark-glass
 * tower with a stone slit-window side wall, four white-framed stepped recesses and a roof-top "NALOD" sign.
 */
export const NALOD_HOTEL = {
  w: 28,
  d: 30,
  /** 19 floors in total: 4 podium + 15 tower. */
  floors: 19,
  /** Podium roof over the lobby/centre wing; the stone wing on the left is one floor taller. */
  centreRoofY: 11,
  stoneWingRoofY: 14,
  signH: 2.8,
} as const;

export function nalodHotelBodyHeight(): number {
  return buildingHeight(NALOD_HOTEL.floors);
}

export function nalodHotelHeight(): number {
  return nalodHotelBodyHeight() + NALOD_HOTEL.signH;
}

export const NALOD_HOTEL_SPEC: BuildingSpec = {
  footprint: { w: NALOD_HOTEL.w, d: NALOD_HOTEL.d },
  height: nalodHotelHeight(),
};

export interface NalodHotelOptions {
  quality?: QualityLevel;
}

export type NalodHotel = BuildingModule;

// Tower block (above the podium terrace), local metres.
const TOWER = { x0: -12, x1: 13.9, z0: -15, z1: 7.5 } as const;
/** Constant metres-per-tile for repeating textures. */
const GLASS_TILE = { u: 6.4, v: 5.6 };
const STONE_TILE = { u: 3.2, v: 3.2 };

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

/** Rescale a BoxGeometry's UVs so one texture tile covers tileU × tileV metres on every face. */
function metricBox(w: number, h: number, d: number, tile: { u: number; v: number }) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z; 4 vertices each.
  const faceSize: Array<[number, number]> = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * faceSize[f][0]) / tile.u, (uv.getY(k) * faceSize[f][1]) / tile.v);
    }
  }
  return geo;
}

/** Dark blue-black curtain wall: 4 bays × 2 floors per tile, uneven warm night lighting. */
function glassTextures(trackTex: TrackTex) {
  const cols = 4;
  const rows = 2;
  const cellW = 64;
  const cellH = 112;
  const draw = (night: boolean) =>
    makeCanvas(cols * cellW, rows * cellH, (ctx, w, h) => {
      const rand = seeded(87);
      ctx.fillStyle = night ? '#000000' : '#10202c';
      ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cellW;
          const y = r * cellH;
          const tint = rand();
          if (night) {
            if (rand() < 0.3) {
              ctx.fillStyle = tint < 0.72 ? '#ffd9a0' : '#d6e6ff';
              ctx.fillRect(x + 5, y + 10, cellW - 10, cellH - 34);
            }
          } else {
            const g = ctx.createLinearGradient(0, y, 0, y + cellH);
            g.addColorStop(0, `rgb(${30 + tint * 10}, ${52 + tint * 12}, ${70 + tint * 14})`);
            g.addColorStop(1, `rgb(${17 + tint * 6}, ${32 + tint * 8}, ${46 + tint * 10})`);
            ctx.fillStyle = g;
            ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 22);
            ctx.fillStyle = 'rgba(190, 220, 240, 0.12)';
            ctx.fillRect(x + 2, y + 2, cellW - 4, 4);
            // spandrel band under each floor
            ctx.fillStyle = '#1e2c38';
            ctx.fillRect(x, y + cellH - 18, cellW, 18);
          }
        }
      }
    });
  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/** Warm light travertine cladding with horizontal joints (day only, no emissive). */
function stoneTexture(trackTex: TrackTex) {
  const canvas = makeCanvas(128, 128, (ctx, w, h) => {
    const rand = seeded(23);
    ctx.fillStyle = '#d3c5ab';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(168, 148, 118, 0.22)' : 'rgba(240, 232, 216, 0.26)';
      ctx.fillRect(rand() * w, rand() * h, 8 + rand() * 30, 1 + rand() * 2);
    }
    ctx.fillStyle = 'rgba(150, 130, 100, 0.55)';
    ctx.fillRect(0, 0, w, 2);
    ctx.fillRect(0, h / 2, w, 1);
    ctx.fillRect(0, 0, 1, h);
  });
  return toTexture(trackTex, canvas, true);
}

/**
 * Stone side wall (-X face, one texture over the whole 22.5 × 44.8 m face): vertical column of slit windows
 * near the street (+Z) end, one per floor, lit warmly on some floors at night.
 */
function stoneSlitTextures(trackTex: TrackTex, faceD: number, faceH: number, floors: number, slitOnLeftOfU: boolean) {
  const pxPerM = 18;
  const w = Math.round(faceD * pxPerM);
  const h = Math.round(faceH * pxPerM);
  const floorPx = (h / faceH) * 2.8;
  const draw = (night: boolean) =>
    makeCanvas(w, h, (ctx, cw, ch) => {
      const rand = seeded(311);
      if (night) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, cw, ch);
      } else {
        ctx.fillStyle = '#d6c9b0';
        ctx.fillRect(0, 0, cw, ch);
        for (let i = 0; i < 160; i++) {
          ctx.fillStyle = rand() < 0.5 ? 'rgba(168, 148, 118, 0.2)' : 'rgba(244, 236, 220, 0.25)';
          ctx.fillRect(rand() * cw, rand() * ch, 10 + rand() * 40, 1 + rand() * 2);
        }
      }
      const slitW = 0.75 * pxPerM;
      const slitH = 1.25 * pxPerM;
      // Reference photos: the slit column sits about a third of the way in from the back (u = 1) end.
      const x = slitOnLeftOfU ? cw * 0.3 : cw * 0.64;
      for (let f = 0; f < floors; f++) {
        const y = ch - (f + 0.78) * floorPx - slitH;
        if (night) {
          if (rand() < 0.55) {
            ctx.fillStyle = '#ffd9a0';
            ctx.fillRect(x, y, slitW, slitH);
          }
        } else {
          ctx.fillStyle = '#26333d';
          ctx.fillRect(x, y, slitW, slitH);
          ctx.fillStyle = '#f2ecdf';
          ctx.fillRect(x - 1, y - 2, slitW + 2, 2);
        }
      }
    });
  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

/** Mullioned glazing strip (lobby glass or the dark horizontal band over the columns). */
function glazedStripTextures(trackTex: TrackTex, bays: number, daySpec: { glass: string; mullion: string }, nightRatio: number) {
  const bayW = 32;
  const h = 96;
  const draw = (night: boolean) =>
    makeCanvas(bays * bayW, h, (ctx, w, ch) => {
      const rand = seeded(409);
      ctx.fillStyle = night ? '#000000' : daySpec.mullion;
      ctx.fillRect(0, 0, w, ch);
      for (let i = 0; i < bays; i++) {
        const x = i * bayW;
        if (night) {
          if (rand() < nightRatio) {
            ctx.fillStyle = rand() < 0.8 ? '#ffd9a0' : '#ffeccc';
            ctx.fillRect(x + 3, 6, bayW - 6, ch - 10);
          }
        } else {
          ctx.fillStyle = daySpec.glass;
          ctx.fillRect(x + 3, 6, bayW - 6, ch - 10);
          ctx.fillStyle = 'rgba(220, 240, 250, 0.16)';
          ctx.fillRect(x + 3, 6, bayW - 6, 6);
        }
      }
    });
  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

/** "NALOD" letters with a swan mark on a transparent background; the night map is the glow only. */
function signTextures(trackTex: TrackTex) {
  const draw = (night: boolean) =>
    makeCanvas(1024, 256, (ctx, w, h) => {
      if (night) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
      ctx.font = '600 150px serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      if (!night) {
        ctx.fillStyle = '#4a4338';
        ctx.fillText('NALOD', 50 + 5, h / 2 + 7, 720);
      }
      ctx.fillStyle = night ? '#fff0cc' : '#f1ece2';
      ctx.fillText('NALOD', 50, h / 2 + 2, 720);
      // Swan: neck curve + body sweep
      ctx.fillStyle = night ? '#fff0cc' : '#f1ece2';
      ctx.beginPath();
      ctx.moveTo(800, 190);
      ctx.bezierCurveTo(860, 210, 960, 190, 985, 120);
      ctx.bezierCurveTo(940, 150, 880, 150, 850, 120);
      ctx.bezierCurveTo(900, 100, 920, 60, 880, 40);
      ctx.bezierCurveTo(850, 30, 830, 60, 850, 90);
      ctx.bezierCurveTo(820, 110, 800, 150, 800, 190);
      ctx.closePath();
      ctx.fill();
    });
  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

function mergeTrackedParts(parts: THREE.BufferGeometry[], trackGeo: TrackGeo): THREE.BufferGeometry {
  const prepared = parts.map((part) => {
    const clean = part.index ? part.toNonIndexed() : part;
    if (clean !== part) part.dispose();
    return clean;
  });
  const merged = mergeGeometries(prepared, false);
  for (const part of prepared) part.dispose();
  if (!merged) throw new Error('Failed to merge Nalod geometry parts');
  return trackGeo(merged);
}

export function buildNalodHotel(
  opts: NalodHotelOptions = {},
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  trackTex: TrackTex = (t) => t,
): NalodHotel {
  const quality = opts.quality ?? 'high';
  const low = quality === 'low';
  const { w: W, d: D, centreRoofY, stoneWingRoofY, signH } = NALOD_HOTEL;
  const hw = W / 2;
  const hd = D / 2;
  const bodyTop = nalodHotelBodyHeight();
  const group = new THREE.Group();
  group.name = 'nalod-hotel';
  const litMats: THREE.MeshStandardMaterial[] = [];
  const radial = low ? 8 : 14;

  const litMat = (day: THREE.Texture, night: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: day,
        emissiveMap: night,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
        roughness: 0.7,
        ...extra,
      }),
    );
    litMats.push(mat);
    return mat;
  };
  const plain = (color: string, roughness = 0.85, metalness = 0.05) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const glowingSolid = (dayColor: string, emissiveColor: string, roughness = 0.4, metalness = 0.1) => {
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
  const addMerged = (parts: THREE.BufferGeometry[], mat: THREE.Material) => {
    if (parts.length) group.add(new THREE.Mesh(mergeTrackedParts(parts, trackGeo), mat));
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  /** Box given by min/max corners. */
  const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

  // ---- materials ----
  const glassTex = glassTextures(trackTex);
  const glassMat = litMat(glassTex.day, glassTex.night, { roughness: 0.22, metalness: 0.45 });
  const stoneMat = trackMat(new THREE.MeshStandardMaterial({ map: stoneTexture(trackTex), roughness: 0.82 }));
  const slitTex = stoneSlitTextures(trackTex, TOWER.z1 - TOWER.z0, bodyTop - centreRoofY, NALOD_HOTEL.floors - 4, false);
  const slitMat = litMat(slitTex.day, slitTex.night, { roughness: 0.8 });
  const lobbyTex = glazedStripTextures(trackTex, 20, { glass: '#58757d', mullion: '#2b3a40' }, 0.85);
  const lobbyMat = litMat(lobbyTex.day, lobbyTex.night, { roughness: 0.22, metalness: 0.3 });
  const bandTex = glazedStripTextures(trackTex, 19, { glass: '#16222c', mullion: '#cfc6b2' }, 0.4);
  const bandMat = litMat(bandTex.day, bandTex.night, { roughness: 0.24, metalness: 0.38 });
  const signTex = signTextures(trackTex);
  const signMat = litMat(signTex.day, signTex.night, { roughness: 0.4, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide });
  const whiteMat = plain('#f1eee8', 0.6);
  const greyMat = plain('#9a9588', 0.9);
  const darkMetalMat = plain('#2a323a', 0.45, 0.5);
  const stoneColumnMat = plain('#cdc6b6', 0.6);
  const roofMat = plain('#3c4650', 0.85);
  const notchGlowMat = glowingSolid('#2a3340', '#ffc878', 0.4, 0.15);
  const balustradeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#7fb6c6', roughness: 0.18, metalness: 0.2, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  const greenMat = plain('#4f7a3c', 0.95);
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#4a0c0a', emissive: new THREE.Color('#ff2f26'), emissiveIntensity: 0, roughness: 0.5 }),
  );
  litMats.push(beaconMat);

  // ---- 1. PODIUM ----
  const plinthH = 0.3;
  addMerged([box(W, plinthH, D, 0, plinthH / 2, 0)], greyMat);

  // Left stone wing (one floor taller) and the centre wing behind the lobby; metric UVs keep the stone scale.
  const leftWing = metricBox(9, stoneWingRoofY - plinthH, D, STONE_TILE).translate(-hw + 4.5, plinthH + (stoneWingRoofY - plinthH) / 2, 0);
  const centreZ1 = 10.4;
  const centreCore = metricBox(19, centreRoofY - plinthH, centreZ1 + hd, STONE_TILE).translate(
    -5 + 9.5,
    plinthH + (centreRoofY - plinthH) / 2,
    (-hd + centreZ1) / 2,
  );
  // Upper band overhanging the lobby behind its columns: front face at z = 14.6.
  const bandY0 = 5.4;
  const overhang = metricBox(19, centreRoofY - bandY0, 14.6 - centreZ1, STONE_TILE).translate(
    -5 + 9.5,
    (bandY0 + centreRoofY) / 2,
    (centreZ1 + 14.6) / 2,
  );
  addMerged([leftWing, centreCore, overhang], stoneMat);

  // Ground-floor lobby glass behind the columns (front) and its +X return.
  const lobbyH = bandY0 - plinthH;
  addMerged(
    [
      box(19, lobbyH, 0.1, -5 + 9.5, plinthH + lobbyH / 2, centreZ1 + 0.05),
      box(0.1, lobbyH, 14.6 - centreZ1, hw - 0.05, plinthH + lobbyH / 2, (centreZ1 + 14.6) / 2),
    ],
    lobbyMat,
  );
  // Dark glazed band on the face of the overhang.
  addMerged([box(18.4, 4.1, 0.06, 4.5, 8.05, 14.63)], bandMat);
  // Tall window panel on the stone wing's front face (inset a hair so it stays inside the footprint).
  addMerged([metricBox(4.6, 8, 0.06, GLASS_TILE).translate(-10.5, 8, hd - 0.03)], glassMat);

  // Round columns carrying the overhang.
  const colX = [-3.2, 0.7, 4.6, 8.5, 12.4];
  const colParts: THREE.BufferGeometry[] = [];
  for (const cx of colX) {
    colParts.push(new THREE.CylinderGeometry(0.46, 0.5, bandY0 - plinthH, radial).translate(cx, (bandY0 + plinthH) / 2, 13.2));
  }
  addMerged(colParts, stoneColumnMat);

  // White cornices: soffit slab over the lobby, terrace coping, band fascia.
  addMerged(
    [
      span(-5, hw, bandY0 - 0.28, bandY0, centreZ1, 14.75),
      span(-5, hw, centreRoofY, centreRoofY + 0.32, -hd + 0.2, 14.75),
      span(-hw, -5, stoneWingRoofY, stoneWingRoofY + 0.32, -hd + 0.2, hd - 0.05),
    ],
    whiteMat,
  );

  // Terrace in front of the tower: glass balustrade and a planter row (skipped on low quality).
  const railY0 = centreRoofY + 0.32;
  addMerged([span(-4.8, hw - 0.1, railY0, railY0 + 1.1, 14.3, 14.34)], balustradeMat);
  addMerged([span(-4.8, hw - 0.1, railY0 + 1.1, railY0 + 1.2, 14.28, 14.36)], darkMetalMat);
  if (!low) {
    const planters: THREE.BufferGeometry[] = [];
    planters.push(span(-4.5, 5.5, railY0, railY0 + 0.45, 12.9, 13.7));
    for (let i = 0; i < 6; i++) {
      planters.push(new THREE.SphereGeometry(0.5, 6, 5).translate(-4 + i * 1.7, railY0 + 0.75, 13.3));
    }
    addMerged(planters, greenMat);
  }

  // ---- 2. TOWER (glass front/back/right, stone slit wall on the left) ----
  const tx0 = TOWER.x0;
  const tx1 = TOWER.x1;
  const tz0 = TOWER.z0;
  const tz1 = TOWER.z1;
  const towerH = bodyTop - centreRoofY;
  const towerW = tx1 - tx0;
  const towerD = tz1 - tz0;
  const towerGeo = trackGeo(new THREE.BoxGeometry(towerW, towerH, towerD));
  // Metric UVs on the glass faces; the -X face keeps 0..1 UVs for its one-piece slit texture.
  {
    const uv = towerGeo.attributes.uv as THREE.BufferAttribute;
    const faceSize: Array<[number, number] | null> = [[towerD, towerH], null, [towerW, towerD], [towerW, towerD], [towerW, towerH], [towerW, towerH]];
    for (let f = 0; f < 6; f++) {
      const size = faceSize[f];
      if (!size) continue;
      for (let i = 0; i < 4; i++) {
        const k = f * 4 + i;
        uv.setXY(k, (uv.getX(k) * size[0]) / GLASS_TILE.u, (uv.getY(k) * size[1]) / GLASS_TILE.v);
      }
    }
  }
  const tower = new THREE.Mesh(towerGeo, [glassMat, slitMat, roofMat, roofMat, glassMat, glassMat]);
  tower.position.set((tx0 + tx1) / 2, centreRoofY + towerH / 2, (tz0 + tz1) / 2);
  group.add(tower);

  // White roof parapet ring.
  const rimH = 0.5;
  const rimT = 0.3;
  addMerged(
    [
      span(tx0, tx1, bodyTop, bodyTop + rimH, tz1 - rimT, tz1),
      span(tx0, tx1, bodyTop, bodyTop + rimH, tz0, tz0 + rimT),
      span(tx0, tx0 + rimT, bodyTop, bodyTop + rimH, tz0, tz1),
      span(tx1 - rimT, tx1, bodyTop, bodyTop + rimH, tz0, tz1),
    ],
    whiteMat,
  );
  // Slim white floor-slab edge lines on the front, just above the terrace and every ~5 floors (reads as banding).
  const slabParts: THREE.BufferGeometry[] = [span(tx0, tx1, centreRoofY, centreRoofY + 0.35, tz1, tz1 + 0.12)];
  addMerged(slabParts, whiteMat);

  // Four staggered white-framed recesses on the front glass: [x0, x1, y0, y1].
  const notches: Array<[number, number, number, number]> = [
    [-5.6, 2.4, 44.4, 49.0],
    [-1.5, 3.0, 39.1, 41.8],
    [-1.5, 3.0, 33.5, 35.8],
    [-1.5, 3.0, 27.2, 29.5],
  ];
  const frameParts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];
  const ft = 0.35;
  const fz1 = tz1 + 0.34;
  for (const [x0, x1, y0, y1] of notches) {
    frameParts.push(
      span(x0, x1, y1 - ft, y1, tz1, fz1),
      span(x0, x1, y0, y0 + ft, tz1, fz1),
      span(x0, x0 + ft, y0, y1, tz1, fz1),
      span(x1 - ft, x1, y0, y1, tz1, fz1),
    );
    glowParts.push(span(x0 + ft, x1 - ft, y0 + ft, y1 - ft, tz1, tz1 + 0.06));
  }
  addMerged(frameParts, whiteMat);
  addMerged(glowParts, notchGlowMat);

  // ---- 3. ROOF SIGN, MAST, BEACON ----
  const signW = 8.4;
  const signCx = 6.4;
  const signZ = tz1 - 0.9;
  const signBase = bodyTop + rimH;
  const sign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(signW, signH - rimH)), signMat);
  sign.position.set(signCx, signBase + (signH - rimH) / 2, signZ);
  group.add(sign);
  addMerged(
    [
      span(signCx - signW / 2 + 0.3, signCx - signW / 2 + 0.5, bodyTop, signBase + 0.4, signZ - 0.12, signZ + 0.04),
      span(signCx + signW / 2 - 0.5, signCx + signW / 2 - 0.3, bodyTop, signBase + 0.4, signZ - 0.12, signZ + 0.04),
    ],
    darkMetalMat,
  );
  const mastTop = bodyTop + signH - 0.3;
  const mastH = mastTop - (bodyTop + rimH);
  addMerged([new THREE.CylinderGeometry(0.06, 0.1, mastH, 6).translate(-10.2, bodyTop + rimH + mastH / 2, 2.5)], darkMetalMat);
  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.2, 8, 8)), beaconMat);
  beacon.position.set(-10.2, mastTop + 0.2, 2.5);
  group.add(beacon);

  return {
    group,
    spec: NALOD_HOTEL_SPEC,
    litMats,
    landmarkId: 'nalod-hotel',
    // Local AABB equal to the footprint (the caller converts to world space).
    colliders: [{ id: 'nalod-hotel', minX: -hw, maxX: hw, minZ: -hd, maxZ: hd, tag: 'building' }],
  };
}
