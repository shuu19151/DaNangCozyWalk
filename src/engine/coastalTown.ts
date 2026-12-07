import { createPalmKit } from './street/palm';
import { registerBuilding } from './buildings/placement';
import { buildingHeight, FLOOR_HEIGHT, GROUND_FLOOR_HEIGHT, WINDOW_HEIGHT, WINDOW_WIDTH } from './buildings/scale';
import { disposeOwnedMeshes } from './disposeOwnedMeshes';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ColliderAABB, QualityLevel, RegionBounds } from '../types/game';
import { mulberry32, type DayCycleSample } from './math';
import {
  createPixelCanvas,
  makeCrispTexture,
  type ProceduralTextureSet,
} from './textures';

/** Register every promenade-road building footprint (called early so later layers can avoid them). */
export function registerCoastalFootprints(layout: CoastalLayout) {
  for (const b of layout.buildings) {
    registerBuilding({ id: `coastal-${b.side}-${b.variant}-${b.x.toFixed(1)}`, layer: 'frontage', x: b.x, z: b.z, w: b.width, d: b.depth, rotY: b.rotY });
  }
}

const SIDE_STREET_HALF_WIDTH = 3.1; // matches the 6.2-wide asphalt in cityBoulevard

export type ShopHouseVariant =
  | 'seafood'
  | 'cafe'
  | 'miniHotel'
  | 'supBikeRental'
  | 'homestay'
  | 'banhMiCart'
  | 'coconutIceCream'
  | 'souvenirShower';

export type SignLabelId =
  | 'QUÁN HẢI SẢN'
  | 'CÀ PHÊ MUỐI'
  | 'THUÊ SUP'
  | 'BÁNH MÌ'
  | 'DỪA TƯƠI'
  | 'KHÁCH SẠN';

export const SIGN_LABELS: readonly SignLabelId[] = [
  'QUÁN HẢI SẢN',
  'CÀ PHÊ MUỐI',
  'THUÊ SUP',
  'BÁNH MÌ',
  'DỪA TƯƠI',
  'KHÁCH SẠN',
] as const;

export interface CoastalBuildingPlacement {
  x: number;
  z: number;
  rotY: number;
  variant: ShopHouseVariant;
  side: 'land' | 'seaward';
  floors: number;
  width: number;
  depth: number;
  height: number;
  wallColor: string;
  trimColor: string;
  awningColor: string;
  signLabel?: SignLabelId;
  hasWaterTank: boolean;
  lowQualityKeep: boolean;
  chunkIndex: number;
}

export interface CoastalPropPlacement {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  kind:
    | 'blueTent'
    | 'greenTent'
    | 'strawUmbrella'
    | 'lounger'
    | 'thung'
    | 'shrub'
    | 'flowerBed'
    | 'bench'
    | 'palm'
    | 'rock'
    | 'headlandTree';
  lowQualityKeep: boolean;
}

export interface CoastalSpecialPlacement {
  x: number;
  z: number;
  rotY: number;
  kind:
    | 'lifeguardTower'
    | 'volleyball'
    | 'kayakRack'
    | 'drinkShack'
    | 'woodenBoat'
    | 'dryingNet'
    | 'fishRack'
    | 'shrine'
    | 'flagpole'
    | 'climbPathStep';
  lowQualityKeep: boolean;
  chunkIndex: number;
}

export interface CoastalLayout {
  buildings: CoastalBuildingPlacement[];
  props: CoastalPropPlacement[];
  specials: CoastalSpecialPlacement[];
}

export function getChunkIndexForX(x: number): number {
  if (x < -46) return 0;
  if (x < -19) return 1;
  if (x <= 19) return 2;
  if (x < 46) return 3;
  if (x < 74) return 4;
  return 5;
}

/**
 * Pure seeded layout generator covering the full Đà Nẵng coastline from x=-70
 * all the way to the Sơn Trà headland (x=102), keeping the playable beach/promenade
 * (x in [-19..19]) and Võ Nguyên Giáp lanes strictly clear.
 */
export function generateCoastalLayout(
  curveOffsetFn: (x: number) => number,
  curveSlopeFn: (x: number) => number,
  bounds: RegionBounds,
  seed = 202604,
): CoastalLayout {
  const rand = mulberry32(seed);
  const buildings: CoastalBuildingPlacement[] = [];
  const props: CoastalPropPlacement[] = [];
  const specials: CoastalSpecialPlacement[] = [];

  const wallPalette = ['#f7efe0', '#f5e3aa', '#cbe3f0', '#eeb49e', '#f5f7f8'];
  const trimPalette = ['#543a27', '#355c6e', '#754632', '#3c5442'];
  const awningPalette = ['#d65742', '#2d8885', '#e3a53b', '#3874a6', '#c96a48'];

  const landSequence: ShopHouseVariant[] = [
    'seafood',
    'miniHotel',
    'cafe',
    'homestay',
    'supBikeRental',
    'miniHotel',
    'seafood',
    'souvenirShower',
  ];
  const seawardSequence: ShopHouseVariant[] = [
    'coconutIceCream',
    'banhMiCart',
    'supBikeRental',
    'cafe',
    'souvenirShower',
    'seafood',
  ];

  // 1. Landside Vietnamese shop-houses & small hotels along the entire road (x = -70 .. +90)
  let lx = -69.0;
  let landIdx = 0;
  while (lx <= 90.0) {
    const nearHeadland = lx > 74;
    const variant = landSequence[landIdx % landSequence.length];
    const isHotel = variant === 'miniHotel' || variant === 'homestay';
    const floors =
      variant === 'miniHotel'
        ? 4 + Math.floor(rand() * 2)
        : variant === 'homestay'
          ? 3
          : 2 + Math.floor(rand() * 2);
    const width = variant === 'miniHotel' ? 3.2 + rand() * 0.7 : 2.6 + rand() * 0.8;
    const depth = variant === 'miniHotel' ? 3.1 : 2.6;
    // Keep clear of the inland side streets: hop to their east edge (lx only ever increases).
    for (const sx of EAST_SEA_PARK.sideStreetXs) {
      if (Math.abs(lx - sx) < SIDE_STREET_HALF_WIDTH + width / 2 + 0.5) lx = sx + SIDE_STREET_HALF_WIDTH + width / 2 + 0.5;
    }
    const height = buildingHeight(floors);
    const setback = 38.4 + rand() * 1.6;
    const cz = curveOffsetFn(lx);
    const rotY = -Math.atan(curveSlopeFn(lx));

    let signLabel: SignLabelId | undefined;
    if (variant === 'seafood') signLabel = 'QUÁN HẢI SẢN';
    else if (variant === 'cafe') signLabel = 'CÀ PHÊ MUỐI';
    else if (variant === 'miniHotel') signLabel = 'KHÁCH SẠN';
    else if (variant === 'supBikeRental') signLabel = 'THUÊ SUP';
    else if (variant === 'banhMiCart') signLabel = 'BÁNH MÌ';
    else if (variant === 'coconutIceCream') signLabel = 'DỪA TƯƠI';

    buildings.push({
      x: lx,
      z: cz - setback,
      rotY,
      variant,
      side: 'land',
      floors,
      width,
      depth,
      height,
      wallColor: wallPalette[(landIdx + Math.floor(rand() * 2)) % wallPalette.length],
      trimColor: trimPalette[landIdx % trimPalette.length],
      awningColor: awningPalette[(landIdx + (isHotel ? 1 : 0)) % awningPalette.length],
      signLabel,
      hasWaterTank: isHotel || landIdx % 3 === 0,
      lowQualityKeep: landIdx % 5 !== 4,
      chunkIndex: getChunkIndexForX(lx),
    });

    // Irregular spacing, tapering gently near the Sơn Trà headland
    const step = nearHeadland ? 5.6 + rand() * 2.4 : 4.2 + rand() * 1.9;
    lx += step;
    landIdx++;
  }

  // 2. Seaward sidewalk kiosks, carts, cafés & shower stalls outside playable [-20..20]
  const seawardWings: Array<[number, number]> = [
    [-68, -22.5],
    [22.5, 86],
  ];
  let seaIdx = 0;
  for (const [startX, endX] of seawardWings) {
    let sx = startX;
    while (sx <= endX) {
      const nearHeadland = sx > 74;
      const variant = seawardSequence[seaIdx % seawardSequence.length];
      const isCart = variant === 'banhMiCart' || variant === 'coconutIceCream';
      const floors = isCart || variant === 'souvenirShower' ? 1 : 2;
      const width = isCart ? 2.0 : 2.7 + rand() * 0.6;
      const depth = isCart ? 1.5 : 2.1;
      const height = isCart ? 1.85 : buildingHeight(floors);
      const cz = curveOffsetFn(sx);
      const rotY = -Math.atan(curveSlopeFn(sx));

      let signLabel: SignLabelId | undefined;
      if (variant === 'seafood') signLabel = 'QUÁN HẢI SẢN';
      else if (variant === 'cafe') signLabel = 'CÀ PHÊ MUỐI';
      else if (variant === 'supBikeRental') signLabel = 'THUÊ SUP';
      else if (variant === 'banhMiCart') signLabel = 'BÁNH MÌ';
      else if (variant === 'coconutIceCream') signLabel = 'DỪA TƯƠI';

      buildings.push({
        x: sx,
        z: cz - 13.6 - rand() * 1.1,
        rotY,
        variant,
        side: 'seaward',
        floors,
        width,
        depth,
        height,
        wallColor: wallPalette[(seaIdx + 2) % wallPalette.length],
        trimColor: trimPalette[(seaIdx + 1) % trimPalette.length],
        awningColor: awningPalette[(seaIdx + 2) % awningPalette.length],
        signLabel,
        hasWaterTank: false,
        lowQualityKeep: seaIdx % 2 === 0,
        chunkIndex: getChunkIndexForX(sx),
      });

      if (seaIdx % 3 === 1) {
        specials.push({
          x: sx + 1.9,
          z: cz - 12.2,
          rotY,
          kind: 'flagpole',
          lowQualityKeep: seaIdx % 6 === 1,
          chunkIndex: getChunkIndexForX(sx + 1.9),
        });
      }

      sx += nearHeadland ? 8.2 + rand() * 2.5 : 5.6 + rand() * 2.6;
      seaIdx++;
    }
  }

  // 3. Landscaped strip between road and inland buildings (z ~ curveZ - 35.4) + behind foreground houses
  for (let px = -70; px <= 90; px += 4.2) {
    const cz = curveOffsetFn(px);
    const rotY = -Math.atan(curveSlopeFn(px));
    const idx = Math.round((px + 70) / 4.2);

    props.push({
      x: px + (rand() - 0.5) * 0.6,
      z: cz - 35.4,
      rotY,
      scale: 0.9 + rand() * 0.25,
      kind: idx % 2 === 0 ? 'flowerBed' : 'shrub',
      lowQualityKeep: idx % 2 === 0,
    });

    if (idx % 3 === 0) {
      props.push({
        x: px + 1.5,
        z: cz - 35.8,
        rotY,
        scale: 0.85 + rand() * 0.2,
        kind: 'palm',
        lowQualityKeep: idx % 6 === 0,
      });
    }
    if (idx % 4 === 1) {
      props.push({
        x: px - 1.4,
        z: cz - 34.7,
        rotY: rotY + Math.PI,
        scale: 0.95,
        kind: 'bench',
        lowQualityKeep: idx % 8 === 1,
      });
    }
  }

  // Landscaped flower beds behind the 4 foreground promenade houses (z = -15.4, strictly non-colliding)
  for (const fx of [-46.8, -40.2, -33.4, -25.5]) {
    props.push({
      x: fx,
      z: -15.45,
      rotY: 0,
      scale: 0.92,
      kind: 'flowerBed',
      lowQualityKeep: true,
    });
  }

  // 4. Beachfront parallel rows all the way from x = -68 to x = +84 (outside playable [-20..20])
  const beachSegments: Array<[number, number]> = [
    [-68, -22.5],
    [22.5, 80],
  ];
  let tentCounter = 0;
  for (const [bStart, bEnd] of beachSegments) {
    let bx = bStart;
    while (bx <= bEnd) {
      const cz = curveOffsetFn(bx);
      const rotY = -Math.atan(curveSlopeFn(bx));
      const gentleFade = bx > 68;
      // Leave walking corridors every 4 clusters
      if (tentCounter % 5 !== 4) {
        props.push({
          x: bx,
          z: cz - 1.4,
          rotY,
          scale: 1,
          kind: tentCounter % 2 === 0 ? 'blueTent' : 'greenTent',
          lowQualityKeep: tentCounter % 2 === 0,
        });
        props.push({
          x: bx + 0.6,
          z: cz + 1.8,
          rotY: rotY + (rand() - 0.5) * 0.4,
          scale: 1,
          kind: 'strawUmbrella',
          lowQualityKeep: tentCounter % 2 === 0,
        });
        props.push({
          x: bx + 1.25,
          z: cz + 2.1,
          rotY,
          scale: 1,
          kind: 'lounger',
          lowQualityKeep: tentCounter % 3 === 0,
        });
        if (!gentleFade && tentCounter % 2 === 1) {
          props.push({
            x: bx - 0.5,
            z: cz + 3.7,
            rotY: rotY + 0.15,
            scale: 0.96,
            kind: 'strawUmbrella',
            lowQualityKeep: false,
          });
        }
      }
      if (tentCounter % 4 === 2 && bx < 72) {
        props.push({
          x: bx + 1.8,
          z: cz + 5.2,
          rotY: (rand() - 0.5) * 0.8,
          scale: 0.95,
          kind: 'thung',
          lowQualityKeep: tentCounter % 8 === 2,
        });
      }

      bx += gentleFade ? 6.8 : 4.8;
      tentCounter++;
    }
  }

  // Lifeguard towers every ~48 units (~150m diorama scale)
  for (const lxTower of [-46, 26, 72]) {
    specials.push({
      x: lxTower,
      z: curveOffsetFn(lxTower) + 2.9,
      rotY: -Math.atan(curveSlopeFn(lxTower)),
      kind: 'lifeguardTower',
      lowQualityKeep: true,
      chunkIndex: getChunkIndexForX(lxTower),
    });
  }

  // Volleyball nets on wider sand stretches
  for (const vx of [-37, 37, 63]) {
    specials.push({
      x: vx,
      z: curveOffsetFn(vx) + 1.2,
      rotY: -Math.atan(curveSlopeFn(vx)),
      kind: 'volleyball',
      lowQualityKeep: vx !== 63,
      chunkIndex: getChunkIndexForX(vx),
    });
  }

  // Kayak & SUP racks + small beach drink shacks
  for (const kx of [-29, 30.5, 57]) {
    specials.push({
      x: kx,
      z: curveOffsetFn(kx) - 3.6,
      rotY: -Math.atan(curveSlopeFn(kx)),
      kind: 'kayakRack',
      lowQualityKeep: kx !== 57,
      chunkIndex: getChunkIndexForX(kx),
    });
  }
  for (const dx of [-41, 43, 68]) {
    specials.push({
      x: dx,
      z: curveOffsetFn(dx) - 4.4,
      rotY: -Math.atan(curveSlopeFn(dx)),
      kind: 'drinkShack',
      lowQualityKeep: dx !== 68,
      chunkIndex: getChunkIndexForX(dx),
    });
  }

  // 5. Sơn Trà Fishing Village (x = 79 .. 95) & Rocky Headland Foot (x = 90 .. 104)
  for (const [bxBoat, dzBoat, rotB] of [
    [80.5, 4.9, 0.35],
    [84.2, 5.2, 0.15],
    [88.0, 4.7, -0.25],
    [91.4, 5.1, -0.45],
  ]) {
    specials.push({
      x: bxBoat,
      z: curveOffsetFn(bxBoat) + dzBoat,
      rotY: rotB,
      kind: 'woodenBoat',
      lowQualityKeep: bxBoat < 89,
      chunkIndex: 5,
    });
  }
  for (const [nx, dzN] of [
    [82.5, 1.5],
    [86.8, 1.9],
    [90.5, 1.2],
  ]) {
    specials.push({
      x: nx,
      z: curveOffsetFn(nx) + dzN,
      rotY: -Math.atan(curveSlopeFn(nx)) + 0.1,
      kind: 'dryingNet',
      lowQualityKeep: nx < 89,
      chunkIndex: 5,
    });
  }
  for (const [fx, dzF] of [
    [81.2, -1.6],
    [85.4, -1.2],
    [89.4, -1.9],
  ]) {
    specials.push({
      x: fx,
      z: curveOffsetFn(fx) + dzF,
      rotY: -Math.atan(curveSlopeFn(fx)),
      kind: 'fishRack',
      lowQualityKeep: fx < 88,
      chunkIndex: 5,
    });
  }

  // Tiny coastal fishing-village shrine near the headland foot
  specials.push({
    x: 92.2,
    z: curveOffsetFn(92.2) - 6.8,
    rotY: -0.45,
    kind: 'shrine',
    lowQualityKeep: true,
    chunkIndex: 5,
  });

  // Short stone/dirt path climbing the Sơn Trà headland slope (x = 93..102)
  for (let s = 0; s < 6; s++) {
    const pxPath = 93.2 + s * 1.45;
    specials.push({
      x: pxPath,
      z: curveOffsetFn(pxPath) - 6.2 - s * 0.55,
      rotY: -0.32,
      kind: 'climbPathStep',
      lowQualityKeep: true,
      chunkIndex: 5,
    });
  }

  // Headland rocks & low coastal trees blending beach into Sơn Trà
  for (let i = 0; i < 16; i++) {
    const rx = 90 + (i % 6) * 2.4 + rand() * 1.4;
    const rz = curveOffsetFn(rx) - 8.5 + Math.floor(i / 6) * 4.8 + (rand() - 0.5) * 2.2;
    props.push({
      x: rx,
      z: rz,
      rotY: rand() * Math.PI * 2,
      scale: 0.8 + rand() * 0.9,
      kind: 'rock',
      lowQualityKeep: i % 2 === 0,
    });
  }
  for (let i = 0; i < 14; i++) {
    const tx = 91.5 + (i % 5) * 2.6 + rand() * 1.2;
    const tz = curveOffsetFn(tx) - 14.0 + Math.floor(i / 5) * 4.4 + (rand() - 0.5) * 2.0;
    props.push({
      x: tx,
      z: tz,
      rotY: rand() * Math.PI * 2,
      scale: 0.85 + rand() * 0.55,
      kind: 'headlandTree',
      lowQualityKeep: i % 2 === 0,
    });
  }

  // Ensure bounds parameter is acknowledged for shore height references if needed
  void bounds;

  // Leave the avenue and the tower forecourts clear of generated storefronts.
  const isHotelFrontage = (x: number) => EAST_SEA_PARK.coastalHotels.some(
    (hotel) => Math.abs(x - hotel.x) < hotel.width / 2 + 2,
  );
  const isShopRow = (x: number) => x > -50 && x < -19;
  return {
    buildings: buildings.filter((building) =>
      building.side === 'land' ? Math.abs(building.x) >= 53 && !isHotelFrontage(building.x) : !isShopRow(building.x),
    ),
    props: props.filter((prop) => Math.abs(prop.x) >= EAST_SEA_PARK.avenueHalfWidth + 2.8 ||
      prop.z > curveOffsetFn(prop.x) - 34.4),
    specials: specials.filter((prop) => prop.kind !== 'flagpole' || !isShopRow(prop.x)),
  };
}

// Footprint half-extents (local x, z) taken from the meshes built below. Tents & umbrellas block only
// at the pole so the player can walk under the canopy. Kinds not listed are never placed on reachable sand.
const PROP_HALF_EXTENTS: Partial<Record<CoastalPropPlacement['kind'], [number, number]>> = {
  blueTent: [0.2, 0.2],
  greenTent: [0.2, 0.2],
  strawUmbrella: [0.2, 0.2],
  lounger: [0.38, 0.83],
  thung: [1.0, 1.0],
};
const SPECIAL_HALF_EXTENTS: Partial<Record<CoastalSpecialPlacement['kind'], [number, number]>> = {
  lifeguardTower: [0.88, 0.88],
  volleyball: [2.05, 0.12],
  kayakRack: [1.15, 0.25],
  drinkShack: [1.2, 0.9],
};

/** Colliders for coastal layout props whose centre lies inside the playable bounds. */
export function getCoastalLayoutColliders(layout: CoastalLayout, bounds: RegionBounds): ColliderAABB[] {
  const colliders: ColliderAABB[] = [];
  const add = (id: string, x: number, z: number, rotY: number, half: [number, number] | undefined, scale = 1) => {
    if (!half) return;
    if (x < bounds.playableMinX || x > bounds.playableMaxX || z < bounds.playableMinZ || z > bounds.playableMaxZ) return;
    const c = Math.abs(Math.cos(rotY));
    const s = Math.abs(Math.sin(rotY));
    const ex = (c * half[0] + s * half[1]) * scale;
    const ez = (s * half[0] + c * half[1]) * scale;
    colliders.push({ id, minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, tag: 'prop' });
  };
  layout.props.forEach((p, i) => add(`coast-${p.kind}-${i}`, p.x, p.z, p.rotY, PROP_HALF_EXTENTS[p.kind], p.scale));
  layout.specials.forEach((sp, i) => add(`coast-${sp.kind}-${i}`, sp.x, sp.z, sp.rotY, SPECIAL_HALF_EXTENTS[sp.kind]));
  return colliders;
}

// ============================================================================
// Cached Pixel-Art Textures (Signboards Atlas + Far NPCs)
// ============================================================================

const townTexCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a crisp pixel-art texture per Vietnamese signboard label.
 * Cached once per label so all matching signs share the exact same GPU texture.
 */
function getSignboardTexture(label: SignLabelId): THREE.CanvasTexture {
  const key = `vn-sign-${label}`;
  const existing = townTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(96, 28);
  const bgColors: Record<SignLabelId, { bg: string; border: string; fg: string }> = {
    'QUÁN HẢI SẢN': { bg: '#9e2b25', border: '#f5d276', fg: '#fff5d6' },
    'CÀ PHÊ MUỐI': { bg: '#3b2c22', border: '#e3ba76', fg: '#f9ebd2' },
    'THUÊ SUP': { bg: '#1e6982', border: '#9ce3f5', fg: '#ffffff' },
    'BÁNH MÌ': { bg: '#d99326', border: '#5c3114', fg: '#fff9e6' },
    'DỪA TƯƠI': { bg: '#266e46', border: '#b2e89c', fg: '#f4ffe8' },
    'KHÁCH SẠN': { bg: '#233b66', border: '#f0cb6e', fg: '#fff4d4' },
  };
  const pal = bgColors[label];

  ctx.fillStyle = pal.border;
  ctx.fillRect(0, 0, 96, 28);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(2, 2, 92, 24);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.14;
  ctx.fillRect(3, 3, 90, 2);
  ctx.globalAlpha = 1;

  ctx.fillStyle = pal.fg;
  ctx.font = 'bold 11px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 48, 15);

  const tex = makeCrispTexture(canvas);
  townTexCache.set(key, tex);
  return tex;
}

function getFarNpcTexture(variant: 0 | 1 | 2 | 3): THREE.CanvasTexture {
  const key = `far-npc-${variant}`;
  const existing = townTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 24);
  const shirt =
    variant === 0
      ? '#e86a56' // beachgoer
      : variant === 1
        ? '#3996b0' // jogger
        : variant === 2
          ? '#a8609e' // vendor
          : '#f2c85b'; // kid
  const pants = variant === 1 ? '#222b38' : variant === 3 ? '#3b6d94' : '#4a5568';

  if (variant === 2) {
    // Nón lá for vendor
    ctx.fillStyle = '#dec07c';
    ctx.fillRect(3, 4, 10, 2);
    ctx.fillRect(5, 2, 6, 2);
  } else if (variant === 0) {
    // Sun hat
    ctx.fillStyle = '#f0dfbd';
    ctx.fillRect(4, 3, 8, 2);
    ctx.fillRect(6, 2, 4, 1);
  } else {
    ctx.fillStyle = variant === 1 ? '#292226' : '#3d2c22';
    ctx.fillRect(6, 3, 4, 2);
  }

  const headY = variant === 3 ? 7 : 5;
  ctx.fillStyle = '#f0b892';
  ctx.fillRect(6, headY, 4, 4);
  ctx.fillStyle = shirt;
  ctx.fillRect(5, headY + 4, 6, variant === 3 ? 5 : 7);
  ctx.fillStyle = pants;
  ctx.fillRect(6, headY + (variant === 3 ? 9 : 11), 2, variant === 3 ? 4 : 6);
  ctx.fillRect(9, headY + (variant === 3 ? 9 : 11), 2, variant === 3 ? 4 : 6);

  const tex = makeCrispTexture(canvas);
  townTexCache.set(key, tex);
  return tex;
}

// ============================================================================
// Geometry Baking Helper (Vertex-Colored Per-Chunk Merging)
// ============================================================================

const _tmpColor = new THREE.Color();
const _tmpMat4 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpVec = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();

function bakeColoredBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex = '#ffffff',
  rotX = 0,
  rotY = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  if (rotX !== 0 || rotY !== 0) {
    _tmpEuler.set(rotX, rotY, 0, 'YXZ');
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpMat4.compose(_tmpVec.set(x, y, z), _tmpQuat, _tmpScale.set(1, 1, 1));
    g.applyMatrix4(_tmpMat4);
  } else {
    g.translate(x, y, z);
  }
  addVertexColor(g, hex);
  return g;
}

function bakeColoredCyl(
  rTop: number,
  rBot: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  hex: string,
  rotX = 0,
  rotZ = 0,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs).toNonIndexed();
  if (rotX !== 0 || rotZ !== 0) {
    _tmpEuler.set(rotX, 0, rotZ, 'YXZ');
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpMat4.compose(_tmpVec.set(x, y, z), _tmpQuat, _tmpScale.set(1, 1, 1));
    g.applyMatrix4(_tmpMat4);
  } else {
    g.translate(x, y, z);
  }
  addVertexColor(g, hex);
  return g;
}

function bakeColoredCone(
  r: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  hex: string,
  rotY = 0,
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, segs).toNonIndexed();
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(x, y, z);
  addVertexColor(g, hex);
  return g;
}

function addVertexColor(geo: THREE.BufferGeometry, hex: string) {
  _tmpColor.set(hex);
  const count = geo.attributes.position.count;
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = _tmpColor.r;
    arr[i * 3 + 1] = _tmpColor.g;
    arr[i * 3 + 2] = _tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

function transformGeoList(geos: THREE.BufferGeometry[], x: number, y: number, z: number, rotY: number) {
  _tmpEuler.set(0, rotY, 0);
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpMat4.compose(_tmpVec.set(x, y, z), _tmpQuat, _tmpScale.set(1, 1, 1));
  for (const g of geos) {
    g.applyMatrix4(_tmpMat4);
  }
}

// ============================================================================
// Coastal Town Rig (Chunked Shop-Houses, Landscape, Beachfront, Fishing Village & Pooled NPCs)
// ============================================================================

export interface CoastalTownRig {
  group: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    cameraYaw: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    duskFactor: number,
  ) => void;
  dispose: () => void;
}

interface TownChunk {
  group: THREE.Group;
  sphere: THREE.Sphere;
  highDetailOnlyMeshes: THREE.Object3D[];
}

export function buildCoastalTownRig(
  textures: ProceduralTextureSet,
  curveOffsetFn: (x: number) => number,
  layout: CoastalLayout,
): CoastalTownRig {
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

  // Shared materials across all 6 coastline chunks
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.plasterWall,
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.02,
    }),
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.08,
    }),
  );
  const metalMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.72,
    }),
  );
  const darkWindowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffe3a3',
      emissive: new THREE.Color('#ffaa42'),
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
  );
  const stringBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff3c4',
      emissive: new THREE.Color('#ffbd54'),
      emissiveIntensity: 0.4,
      roughness: 0.2,
    }),
  );
  const lanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffd4a3',
      emissive: new THREE.Color('#ff6b2b'),
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );

  // Collect per-chunk geometry buckets + global instanced arrays
  interface ChunkBuckets {
    walls: THREE.BufferGeometry[];
    trims: THREE.BufferGeometry[];
    metals: THREE.BufferGeometry[];
    windows: THREE.BufferGeometry[];
    extraWalls: THREE.BufferGeometry[]; // omitted on Low quality
    extraTrims: THREE.BufferGeometry[];
  }
  const chunkBuckets: ChunkBuckets[] = Array.from({ length: 6 }, () => ({
    walls: [],
    trims: [],
    metals: [],
    windows: [],
    extraWalls: [],
    extraTrims: [],
  }));

  const signInstances: Record<SignLabelId, Array<{ x: number; y: number; z: number; rotY: number; w: number; lowKeep: boolean }>> = {
    'QUÁN HẢI SẢN': [],
    'CÀ PHÊ MUỐI': [],
    'THUÊ SUP': [],
    'BÁNH MÌ': [],
    'DỪA TƯƠI': [],
    'KHÁCH SẠN': [],
  };
  const stringLightCoords: Array<[number, number, number]> = [];
  const lanternCoords: Array<[number, number, number]> = [];
  const terraceLightPoolCoords: Array<[number, number, number]> = [];
  const flagMeshes: THREE.Mesh[] = [];

  // 1. Build Vietnamese shop-houses & sidewalk modules into per-chunk merged buckets
  for (const b of layout.buildings) {
    const bucket = chunkBuckets[b.chunkIndex];
    const wTarget = b.lowQualityKeep ? bucket.walls : bucket.extraWalls;
    const tTarget = b.lowQualityKeep ? bucket.trims : bucket.extraTrims;

    const localWalls: THREE.BufferGeometry[] = [];
    const localTrims: THREE.BufferGeometry[] = [];
    const localMetals: THREE.BufferGeometry[] = [];
    const localWins: THREE.BufferGeometry[] = [];

    const w = b.width;
    const d = b.depth;
    const h = b.height;
    const isCart = b.variant === 'banhMiCart' || b.variant === 'coconutIceCream';

    if (isCart) {
      // Street food / coconut / ice-cream cart + canopy + tiny plastic stools
      localWalls.push(bakeColoredBox(w * 0.72, 0.95, d * 0.65, 0, 0.48, 0, b.wallColor));
      localTrims.push(bakeColoredBox(w * 0.78, 0.1, d * 0.72, 0, 0.98, 0, b.trimColor));
      // Striped canopy + poles
      localTrims.push(bakeColoredBox(w, 0.12, d * 1.15, 0, 1.95, 0.15, b.awningColor, 0.12, 0));
      localMetals.push(bakeColoredCyl(0.03, 0.03, 1.0, 5, -w * 0.34, 1.45, -d * 0.25, '#8d99a6'));
      localMetals.push(bakeColoredCyl(0.03, 0.03, 1.0, 5, w * 0.34, 1.45, -d * 0.25, '#8d99a6'));
      if (b.variant === 'banhMiCart') {
        // Glass display top + two red plastic stools
        localWins.push(bakeColoredBox(w * 0.55, 0.45, d * 0.45, 0, 1.22, 0));
        localTrims.push(bakeColoredBox(0.32, 0.28, 0.32, -0.55, 0.14, d * 0.65, '#d6453a'));
        localTrims.push(bakeColoredBox(0.32, 0.28, 0.32, 0.55, 0.14, d * 0.65, '#d6453a'));
      } else {
        // Coconut pile + colorful ice-cream chest
        localTrims.push(bakeColoredBox(0.75, 0.45, 0.55, 0.35, 1.2, 0.1, '#4ca3d9'));
        localTrims.push(bakeColoredCone(0.28, 0.3, 6, -0.35, 1.15, 0.1, '#4d8c3e'));
      }
      stringLightCoords.push([b.x, 1.92, b.z + 0.5]);
    } else if (b.variant === 'souvenirShower') {
      // Compact tiled coastal kiosk / public shower & restroom block
      localWalls.push(bakeColoredBox(w, h, d, 0, h * 0.5, 0, b.wallColor));
      localTrims.push(bakeColoredBox(w + 0.28, 0.18, d + 0.28, 0, h + 0.09, 0, '#3e7d94'));
      localWins.push(bakeColoredBox(w * 0.52, 0.8, 0.12, 0, h * 0.58, d * 0.5 + 0.03));
      // Outdoor beach shower pipes on side
      localMetals.push(bakeColoredCyl(0.035, 0.035, 1.85, 5, w * 0.58, 0.92, 0.2, '#b8c4cf'));
      localMetals.push(bakeColoredBox(0.24, 0.06, 0.16, w * 0.66, 1.82, 0.2, '#d6e0e8'));
    } else {
      // Multi-story Vietnamese coastal shop-house / mini-hotel / café / seafood / SUP rental
      localWalls.push(bakeColoredBox(w, h, d, 0, h * 0.5, 0, b.wallColor));
      // Ground-floor shopfront doorway + awning
      localTrims.push(bakeColoredBox(0.95, 2.3, 0.1, -w * 0.22, 1.15, d * 0.5 + 0.03, b.trimColor));
      localTrims.push(
        bakeColoredBox(w * 0.92, 0.12, 1.05, 0, 2.55, d * 0.5 + 0.48, b.awningColor, 0.22, 0),
      );
      localWins.push(bakeColoredBox(w * 0.4, 1.1, 0.1, w * 0.22, 1.35, d * 0.5 + 0.03));

      // Upper floor balconies, window shutters & hanging plants
      for (let f = 1; f < b.floors; f++) {
        const fy = GROUND_FLOOR_HEIGHT + (f - 1) * FLOOR_HEIGHT;
        const winY = fy + FLOOR_HEIGHT * 0.5;
        // Balcony slab + dark iron/wood rail
        localTrims.push(bakeColoredBox(w * 0.88, 0.1, 0.48, 0, fy, d * 0.5 + 0.22, '#e3dcd0'));
        localMetals.push(bakeColoredBox(w * 0.88, 0.06, 0.06, 0, fy + 0.9, d * 0.5 + 0.44, '#343f4a'));
        // Lit window + louvered shutters
        const shutterX = WINDOW_WIDTH / 2 + 0.1;
        localWins.push(bakeColoredBox(WINDOW_WIDTH, WINDOW_HEIGHT, 0.1, 0, winY, d * 0.5 + 0.03));
        localTrims.push(bakeColoredBox(0.2, WINDOW_HEIGHT, 0.08, -shutterX, winY, d * 0.5 + 0.04, '#2f5d50'));
        localTrims.push(bakeColoredBox(0.2, WINDOW_HEIGHT, 0.08, shutterX, winY, d * 0.5 + 0.04, '#2f5d50'));
        if (f === 1 && (b.variant === 'cafe' || b.variant === 'homestay')) {
          // Hanging plant greenery along balcony edge
          localTrims.push(bakeColoredBox(w * 0.6, 0.22, 0.22, 0, fy + 0.7, d * 0.5 + 0.38, '#4d8a47'));
        }
      }

      // Roof cornice or terracotta cap
      if (b.variant === 'miniHotel') {
        localTrims.push(bakeColoredBox(w + 0.22, 0.22, d + 0.22, 0, h + 0.11, 0, '#dce2e8'));
      } else {
        localTrims.push(bakeColoredCone(w * 0.66, 0.85, 4, 0, h + 0.42, 0, '#b54f38', Math.PI / 4));
      }

      // Stainless steel rooftop water tank (bồn nước inox)
      if (b.hasWaterTank) {
        const tankY = b.variant === 'miniHotel' ? h + 0.55 : h + 0.35;
        localMetals.push(
          bakeColoredCyl(0.26, 0.26, 0.62, 6, -w * 0.22, tankY, -d * 0.15, '#cfd8e0', 0, Math.PI / 2),
        );
      }

      // Variant-specific front terrace details
      if (b.variant === 'seafood') {
        // Open wooden deck + plastic blue/red tables & stools + terrace lanterns
        localTrims.push(bakeColoredBox(w * 1.04, 0.14, 1.5, 0, 0.07, d * 0.5 + 0.85, '#996a42'));
        for (const tx of [-0.65, 0.65]) {
          localTrims.push(bakeColoredBox(0.55, 0.36, 0.55, tx, 0.32, d * 0.5 + 0.95, '#3b7bb8'));
          localTrims.push(bakeColoredBox(0.22, 0.2, 0.22, tx - 0.38, 0.24, d * 0.5 + 0.95, '#cf453a'));
          localTrims.push(bakeColoredBox(0.22, 0.2, 0.22, tx + 0.38, 0.24, d * 0.5 + 0.95, '#cf453a'));
        }
        const cosR = Math.cos(b.rotY);
        const sinR = Math.sin(b.rotY);
        const lzOff = d * 0.5 + 1.05;
        lanternCoords.push([b.x + sinR * lzOff, 0.25 + 2.3, b.z + cosR * lzOff]);
        terraceLightPoolCoords.push([b.x + sinR * lzOff, 0.33, b.z + cosR * lzOff]);
      } else if (b.variant === 'supBikeRental') {
        // Bright surfboards & bicycles leaning outside
        localTrims.push(bakeColoredBox(0.26, 1.25, 0.08, -w * 0.38, 0.65, d * 0.5 + 0.32, '#f2b838', -0.18, 0));
        localTrims.push(bakeColoredBox(0.26, 1.15, 0.08, -w * 0.25, 0.6, d * 0.5 + 0.34, '#36a8b8', -0.18, 0));
        localMetals.push(bakeColoredBox(0.85, 0.45, 0.14, w * 0.28, 0.25, d * 0.5 + 0.4, '#4c5763'));
      }

      // Warm string lights under the ground-floor awning
      const cosR = Math.cos(b.rotY);
      const sinR = Math.sin(b.rotY);
      for (const sxOff of [-w * 0.32, 0, w * 0.32]) {
        const fz = d * 0.5 + 0.85;
        stringLightCoords.push([
          b.x + cosR * sxOff + sinR * fz,
          0.25 + 2.4,
          b.z - sinR * sxOff + cosR * fz,
        ]);
      }
    }

    const baseGroundY = b.side === 'land' ? 0.22 : 0.24;
    transformGeoList(localWalls, b.x, baseGroundY, b.z, b.rotY);
    transformGeoList(localTrims, b.x, baseGroundY, b.z, b.rotY);
    transformGeoList(localMetals, b.x, baseGroundY, b.z, b.rotY);
    transformGeoList(localWins, b.x, baseGroundY, b.z, b.rotY);

    wTarget.push(...localWalls);
    tTarget.push(...localTrims);
    bucket.metals.push(...localMetals);
    bucket.windows.push(...localWins);

    if (b.signLabel) {
      const cosR = Math.cos(b.rotY);
      const sinR = Math.sin(b.rotY);
      const signZ = d * 0.5 + (isCart ? 0.68 : 0.92);
      const signY = baseGroundY + (isCart ? 2.02 : 3.0);
      signInstances[b.signLabel].push({
        x: b.x + sinR * signZ,
        y: signY,
        z: b.z + cosR * signZ,
        rotY: b.rotY,
        w: isCart ? 1.55 : Math.min(2.3, w * 0.72),
        lowKeep: b.lowQualityKeep,
      });
    }
  }

  // 2. Build coastal special structures (lifeguard towers, volleyball, kayak racks, drink shacks, fishing village, shrine, climb path)
  const flagGeo = trackGeo(new THREE.PlaneGeometry(0.75, 0.42));
  flagGeo.translate(0.37, 0, 0);
  const flagMat = trackMat(new THREE.MeshBasicMaterial({ color: '#e63e35', side: THREE.DoubleSide }));

  for (const sp of layout.specials) {
    const bucket = chunkBuckets[sp.chunkIndex];
    const wTarget = sp.lowQualityKeep ? bucket.walls : bucket.extraWalls;
    const tTarget = sp.lowQualityKeep ? bucket.trims : bucket.extraTrims;
    const localWalls: THREE.BufferGeometry[] = [];
    const localTrims: THREE.BufferGeometry[] = [];
    const localMetals: THREE.BufferGeometry[] = [];
    const localWins: THREE.BufferGeometry[] = [];
    let groundY = 0.06;

    if (sp.kind === 'lifeguardTower') {
      for (const [ox, oz] of [
        [-0.65, -0.65],
        [0.65, -0.65],
        [-0.65, 0.65],
        [0.65, 0.65],
      ]) {
        localTrims.push(bakeColoredBox(0.14, 2.2, 0.14, ox, 1.1, oz, '#7a5230'));
      }
      localTrims.push(bakeColoredBox(1.75, 0.14, 1.75, 0, 2.15, 0, '#8c613b'));
      localWalls.push(bakeColoredBox(1.3, 1.15, 1.3, 0, 2.8, 0, '#f2f0ea'));
      localTrims.push(bakeColoredCone(1.15, 0.55, 4, 0, 3.65, 0, '#c93e36', Math.PI / 4));
      localTrims.push(bakeColoredCyl(0.03, 0.03, 1.3, 5, 0.5, 4.1, 0, '#7a5230'));
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(sp.x + 0.5, 4.55, sp.z);
      group.add(flag);
      flagMeshes.push(flag);
    } else if (sp.kind === 'volleyball') {
      localTrims.push(bakeColoredCyl(0.05, 0.05, 1.95, 5, -2.0, 0.97, 0, '#855c38'));
      localTrims.push(bakeColoredCyl(0.05, 0.05, 1.95, 5, 2.0, 0.97, 0, '#855c38'));
      localWalls.push(bakeColoredBox(3.9, 0.72, 0.06, 0, 1.48, 0, '#e8eef2'));
      localTrims.push(bakeColoredBox(4.4, 0.04, 0.08, 0, 0.03, 2.3, '#f2ede0'));
      localTrims.push(bakeColoredBox(4.4, 0.04, 0.08, 0, 0.03, -2.3, '#f2ede0'));
    } else if (sp.kind === 'kayakRack') {
      localTrims.push(bakeColoredBox(0.12, 1.35, 0.12, -0.9, 0.67, 0, '#7a5230'));
      localTrims.push(bakeColoredBox(0.12, 1.35, 0.12, 0.9, 0.67, 0, '#7a5230'));
      localTrims.push(bakeColoredBox(2.2, 0.12, 0.45, 0, 0.45, 0, '#f2b138')); // yellow SUP
      localTrims.push(bakeColoredBox(2.3, 0.14, 0.5, 0, 0.92, 0, '#2ea8a8')); // teal kayak
      localTrims.push(bakeColoredBox(2.1, 0.11, 0.42, 0, 1.28, 0, '#e36446')); // coral board
    } else if (sp.kind === 'drinkShack') {
      localWalls.push(bakeColoredBox(2.4, 1.75, 1.8, 0, 0.87, 0, '#f2e4c9'));
      localTrims.push(bakeColoredCone(1.95, 0.72, 4, 0, 2.1, 0, '#a67b3e', Math.PI / 4));
      localTrims.push(bakeColoredBox(2.2, 0.1, 0.9, 0, 1.4, 1.2, '#3282a8', 0.25, 0));
      localWins.push(bakeColoredBox(1.5, 0.55, 0.1, 0, 1.05, 0.92));
      lanternCoords.push([sp.x, 1.55, sp.z + 1.0]);
    } else if (sp.kind === 'woodenBoat') {
      groundY = 0.04;
      localTrims.push(bakeColoredBox(2.6, 0.48, 0.95, 0, 0.24, 0, '#3e6e94'));
      localWalls.push(bakeColoredBox(2.2, 0.16, 0.78, 0, 0.45, 0, '#d9cbb2'));
      localTrims.push(bakeColoredBox(0.95, 0.22, 0.88, -0.5, 0.54, 0, '#b5493a'));
    } else if (sp.kind === 'dryingNet') {
      localTrims.push(bakeColoredCyl(0.04, 0.05, 1.4, 5, -1.2, 0.7, 0, '#6e4c2e'));
      localTrims.push(bakeColoredCyl(0.04, 0.05, 1.4, 5, 1.2, 0.7, 0, '#6e4c2e'));
      localWalls.push(bakeColoredBox(2.35, 0.82, 0.07, 0, 0.85, 0, '#5a8f8c'));
    } else if (sp.kind === 'fishRack') {
      localTrims.push(bakeColoredBox(2.1, 0.08, 0.85, 0, 0.75, 0, '#9e7545'));
      localTrims.push(bakeColoredCyl(0.04, 0.04, 0.75, 5, -0.9, 0.37, -0.35, '#7a5430'));
      localTrims.push(bakeColoredCyl(0.04, 0.04, 0.75, 5, 0.9, 0.37, 0.35, '#7a5430'));
      for (let f = -2; f <= 2; f++) {
        localMetals.push(bakeColoredBox(0.24, 0.05, 0.55, f * 0.36, 0.82, 0, '#9cb6cc'));
      }
    } else if (sp.kind === 'shrine') {
      groundY = 0.2;
      localWalls.push(bakeColoredBox(2.0, 0.28, 1.8, 0, 0.14, 0, '#cfc4b2'));
      localWalls.push(bakeColoredBox(1.35, 1.25, 1.15, 0, 0.9, 0, '#f0dec0'));
      localTrims.push(bakeColoredCone(1.25, 0.52, 4, 0, 1.78, 0, '#b83c2e', Math.PI / 4));
      localTrims.push(bakeColoredCone(0.85, 0.36, 4, 0, 2.15, 0, '#c94c38', Math.PI / 4));
      lanternCoords.push([sp.x - 0.55, 1.65, sp.z + 0.65]);
      lanternCoords.push([sp.x + 0.55, 1.65, sp.z + 0.65]);
      terraceLightPoolCoords.push([sp.x, 0.24, sp.z + 0.85]);
    } else if (sp.kind === 'flagpole') {
      groundY = 0.24;
      localMetals.push(bakeColoredCyl(0.04, 0.05, 3.1, 5, 0, 1.55, 0, '#cfd8e0'));
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(sp.x, 3.1, sp.z);
      group.add(flag);
      flagMeshes.push(flag);
    } else if (sp.kind === 'climbPathStep') {
      const idxApprox = Math.max(0, Math.round((sp.x - 93.2) / 1.45));
      groundY = 0.2 + idxApprox * 0.22;
      localWalls.push(bakeColoredBox(1.4, 0.18, 1.1, 0, 0.09, 0, '#b5a895'));
    }

    transformGeoList(localWalls, sp.x, groundY, sp.z, sp.rotY);
    transformGeoList(localTrims, sp.x, groundY, sp.z, sp.rotY);
    transformGeoList(localMetals, sp.x, groundY, sp.z, sp.rotY);
    transformGeoList(localWins, sp.x, groundY, sp.z, sp.rotY);

    wTarget.push(...localWalls);
    tTarget.push(...localTrims);
    bucket.metals.push(...localMetals);
    bucket.windows.push(...localWins);
  }

  // Finalize 6 Spatial Chunks with merged per-material draw calls + bounding spheres for culling
  const chunks: TownChunk[] = [];
  const chunkCenters = [-61, -33, 0, 33, 60, 91];
  for (let c = 0; c < 6; c++) {
    const b = chunkBuckets[c];
    const cGroup = new THREE.Group();
    const highOnly: THREE.Object3D[] = [];

    const addMerged = (list: THREE.BufferGeometry[], mat: THREE.Material, isExtra = false) => {
      if (list.length === 0) return;
      const merged = trackGeo(mergeGeometries(list));
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, mat);
      cGroup.add(mesh);
      if (isExtra) highOnly.push(mesh);
    };

    addMerged(b.walls, wallMat, false);
    addMerged(b.trims, trimMat, false);
    addMerged(b.metals, metalMat, false);
    addMerged(b.windows, darkWindowMat, false);
    addMerged(b.extraWalls, wallMat, true);
    addMerged(b.extraTrims, trimMat, true);

    const sphere = new THREE.Sphere(
      new THREE.Vector3(chunkCenters[c], 2.5, curveOffsetFn(chunkCenters[c]) - 15),
      34,
    );
    group.add(cGroup);
    chunks.push({ group: cGroup, sphere, highDetailOnlyMeshes: highOnly });
  }

  // 3. Instanced Vietnamese Pixel-Text Signboards (1 InstancedMesh per label, shared textures)
  const signPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 0.38));
  const signMats: THREE.MeshStandardMaterial[] = [];
  const signInsts: THREE.InstancedMesh[] = [];
  for (const label of SIGN_LABELS) {
    const list = signInstances[label];
    if (list.length === 0) continue;
    list.sort((a, b) => Number(b.lowKeep) - Number(a.lowKeep));
    const lowCount = list.filter((s) => s.lowKeep).length;
    const tex = getSignboardTexture(label);
    const sMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#fff2d6'),
        emissiveIntensity: 0.25,
        roughness: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    signMats.push(sMat);
    const inst = new THREE.InstancedMesh(signPlaneGeo, sMat, list.length);
    const dummy = new THREE.Object3D();
    list.forEach((s, idx) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(s.w, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.userData = { fullCount: list.length, lowCount };
    signInsts.push(inst);
    group.add(inst);
  }

  // 4. Instanced String Lights, Lanterns & Dusk/Night Light Pools
  const dummy = new THREE.Object3D();
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.08, 5, 4));
  const stringBulbInst = new THREE.InstancedMesh(
    bulbGeo,
    stringBulbMat,
    Math.max(1, stringLightCoords.length),
  );
  stringLightCoords.forEach(([sx, sy, sz], idx) => {
    dummy.position.set(sx, sy, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    stringBulbInst.setMatrixAt(idx, dummy.matrix);
  });
  stringBulbInst.count = stringLightCoords.length;
  stringBulbInst.instanceMatrix.needsUpdate = true;
  stringBulbInst.computeBoundingSphere();
  group.add(stringBulbInst);

  const lanternGeo = trackGeo(new THREE.SphereGeometry(0.16, 6, 5));
  lanternGeo.scale(1, 1.25, 1);
  const lanternInst = new THREE.InstancedMesh(
    lanternGeo,
    lanternMat,
    Math.max(1, lanternCoords.length),
  );
  lanternCoords.forEach(([lx, ly, lz], idx) => {
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lanternInst.setMatrixAt(idx, dummy.matrix);
  });
  lanternInst.count = lanternCoords.length;
  lanternInst.instanceMatrix.needsUpdate = true;
  lanternInst.computeBoundingSphere();
  group.add(lanternInst);

  const lightPoolCanvas = (() => {
    const { canvas, ctx } = createPixelCanvas(32, 32);
    const g = ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
    g.addColorStop(0, 'rgba(255, 200, 110, 0.75)');
    g.addColorStop(0.55, 'rgba(255, 168, 70, 0.30)');
    g.addColorStop(1, 'rgba(255, 150, 50, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    return makeCrispTexture(canvas);
  })();
  const terracePoolGeo = trackGeo(new THREE.PlaneGeometry(4.4, 4.4));
  terracePoolGeo.rotateX(-Math.PI / 2);
  const terracePoolMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lightPoolCanvas,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const terracePoolInst = new THREE.InstancedMesh(
    terracePoolGeo,
    terracePoolMat,
    Math.max(1, terraceLightPoolCoords.length),
  );
  terraceLightPoolCoords.forEach(([px, py, pz], idx) => {
    dummy.position.set(px, py, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    terracePoolInst.setMatrixAt(idx, dummy.matrix);
  });
  terracePoolInst.count = terraceLightPoolCoords.length;
  terracePoolInst.instanceMatrix.needsUpdate = true;
  terracePoolInst.computeBoundingSphere();
  group.add(terracePoolInst);

  // 5. Instanced Beach Furniture, Landscaped Shrubs/Flower Beds/Palms, Benches & Headland Props
  const tentTopGeo = trackGeo(new THREE.ConeGeometry(1.6, 0.9, 4));
  tentTopGeo.rotateY(Math.PI / 4);
  tentTopGeo.scale(1.2, 1.0, 1.0);
  tentTopGeo.translate(0, 1.9, 0);
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.62, 5));
  poleGeo.translate(0, 0.81, 0);

  const tentTexBlue = (() => {
    const { canvas, ctx } = createPixelCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = Math.floor(x / 4) % 2 === 0 ? '#2b7cb3' : '#f2ece1';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return makeCrispTexture(canvas);
  })();
  const tentTexGreen = (() => {
    const { canvas, ctx } = createPixelCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = Math.floor(x / 4) % 2 === 0 ? '#2f8a68' : '#f2ece1';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return makeCrispTexture(canvas);
  })();
  const strawTex = (() => {
    const { canvas, ctx } = createPixelCanvas(16, 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        ctx.fillStyle = y > 13 ? '#7a592b' : (x + y) % 3 === 0 ? '#d4ab68' : '#ba8f4d';
        ctx.fillRect(x, y, 1, 1);
      }
    }
    const t = makeCrispTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
    return t;
  })();

  const blueTentMat = trackMat(new THREE.MeshStandardMaterial({ map: tentTexBlue, roughness: 0.72 }));
  const greenTentMat = trackMat(new THREE.MeshStandardMaterial({ map: tentTexGreen, roughness: 0.72 }));
  const strawMat = trackMat(new THREE.MeshStandardMaterial({ map: strawTex, roughness: 0.86 }));
  const woodPoleMat = trackMat(new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.82 }));

  const byKind = (kind: CoastalPropPlacement['kind']) =>
    layout.props.filter((p) => p.kind === kind).sort((a, b) => Number(b.lowQualityKeep) - Number(a.lowQualityKeep));

  const instGroupsToScaleByQuality: THREE.InstancedMesh[] = [];
  const makeSimpleInst = (
    list: CoastalPropPlacement[],
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    yBase: number | ((p: CoastalPropPlacement) => number),
    scaleFn?: (p: CoastalPropPlacement, idx: number) => [number, number, number],
    colorFn?: (idx: number) => string,
  ): THREE.InstancedMesh | null => {
    if (list.length === 0) return null;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const tc = new THREE.Color();
    list.forEach((p, idx) => {
      const yy = typeof yBase === 'function' ? yBase(p) : yBase;
      dummy.position.set(p.x, yy, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      if (scaleFn) {
        const [sx, sy, sz] = scaleFn(p, idx);
        dummy.scale.set(sx, sy, sz);
      } else {
        dummy.scale.setScalar(p.scale);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      if (colorFn) {
        inst.setColorAt(idx, tc.set(colorFn(idx)));
      }
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.userData = {
      fullCount: list.length,
      lowCount: list.filter((p) => p.lowQualityKeep).length,
    };
    group.add(inst);
    instGroupsToScaleByQuality.push(inst);
    return inst;
  };

  const blueList = byKind('blueTent');
  const greenList = byKind('greenTent');
  const strawList = byKind('strawUmbrella');
  makeSimpleInst(blueList, tentTopGeo, blueTentMat, 0.08);
  makeSimpleInst(blueList, poleGeo, woodPoleMat, 0.08);
  makeSimpleInst(greenList, tentTopGeo, greenTentMat, 0.08);
  makeSimpleInst(greenList, poleGeo, woodPoleMat, 0.08);

  const strawTopGeo = trackGeo(new THREE.ConeGeometry(1.34, 0.54, 8));
  strawTopGeo.translate(0, 2.0, 0);
  makeSimpleInst(strawList, strawTopGeo, strawMat, 0.06);
  makeSimpleInst(strawList, poleGeo, woodPoleMat, 0.06);

  // Loungers
  const loungerGeo = trackGeo(new THREE.BoxGeometry(0.75, 0.16, 1.65));
  loungerGeo.translate(0, 0.08, 0);
  const loungerMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.woodPlank, color: '#c48f5a', roughness: 0.78 }));
  makeSimpleInst(byKind('lounger'), loungerGeo, loungerMat, 0.06);

  // Thuyền thúng along far sand
  const thungProfile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.7, 0.04),
    new THREE.Vector2(1.0, 0.34),
    new THREE.Vector2(1.05, 0.56),
    new THREE.Vector2(0.92, 0.56),
    new THREE.Vector2(0.6, 0.1),
    new THREE.Vector2(0, 0.08),
  ];
  const thungGeo = trackGeo(new THREE.LatheGeometry(thungProfile, 10));
  const thungMat = trackMat(new THREE.MeshStandardMaterial({ map: textures.basketWeave, roughness: 0.8 }));
  makeSimpleInst(byKind('thung'), thungGeo, thungMat, 0.05);

  // Landscaped shrubs & flower beds
  const shrubGeo = trackGeo(new THREE.DodecahedronGeometry(0.65, 0));
  shrubGeo.translate(0, 0.45, 0);
  const shrubMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 }));
  makeSimpleInst(
    byKind('shrub'),
    shrubGeo,
    shrubMat,
    0.22,
    (p) => [p.scale * 1.25, p.scale * 0.85, p.scale * 1.15],
    (i) => (i % 2 === 0 ? '#5c8f52' : '#4a7a42'),
  );

  // Flower bed: terracotta planter + colorful blossom crown
  const planterGeo = trackGeo(new THREE.BoxGeometry(1.75, 0.34, 0.72));
  planterGeo.translate(0, 0.17, 0);
  const planterMat = trackMat(new THREE.MeshStandardMaterial({ color: '#b56045', roughness: 0.85 }));
  const flowerSoil = trackGeo(new THREE.BoxGeometry(1.55, 0.07, 0.56).translate(0, 0.34, 0));
  const soilMat = trackMat(new THREE.MeshStandardMaterial({ color: '#514138', roughness: 1 }));
  const flowerList = byKind('flowerBed');
  makeSimpleInst(flowerList, planterGeo, planterMat, 0.22);
  makeSimpleInst(flowerList, flowerSoil, soilMat, 0.22);
  const blooms = [-0.56, -0.28, 0, 0.28, 0.56].map((x, index) =>
    new THREE.IcosahedronGeometry(0.13, 0).translate(x, 0.44 + index % 2 * 0.04, index % 2 * 0.19 - 0.09));
  const flowers = trackGeo(mergeGeometries(blooms));
  blooms.forEach((geometry) => geometry.dispose());
  makeSimpleInst(flowerList, flowers, trackMat(new THREE.MeshStandardMaterial({ roughness: 0.85 })),
    0.22, undefined, (i) => ['#d77682', '#e4b866', '#d96c55'][i % 3]);

  const bSeat = new THREE.BoxGeometry(1.4, 0.1, 0.48).translate(0, 0.4, 0);
  const bBack = new THREE.BoxGeometry(1.4, 0.29, 0.08).translate(0, 0.65, -0.2);
  const benchGeo = trackGeo(mergeGeometries([bSeat, bBack]));
  bSeat.dispose();
  bBack.dispose();
  const bLegs = [-0.53, 0.53].flatMap((x) => [
    new THREE.BoxGeometry(0.09, 0.38, 0.40).translate(x, 0.19, 0),
    new THREE.BoxGeometry(0.06, 0.39, 0.08).translate(x, 0.54, -0.2),
  ]);
  const benchLegs = trackGeo(mergeGeometries(bLegs));
  bLegs.forEach((geometry) => geometry.dispose());
  const benches = byKind('bench');
  makeSimpleInst(benches, benchGeo, trackMat(new THREE.MeshStandardMaterial({ color: '#805535', roughness: 0.87 })), 0.22);
  makeSimpleInst(benches, benchLegs, trackMat(new THREE.MeshStandardMaterial({ color: '#3c4242', roughness: 0.79 })), 0.22);

  // Landscaped extra palms along the road green strip
  const palmList = byKind('palm');
  const updatePalms = createPalmKit(textures.palmBark, textures.palmLeaf, trackGeo, trackMat).build(
    group, palmList.map(({ x, z, rotY, scale }) => ({ x, z, scale, yaw: rotY, ground: 0.22, height: 3.12 })),
    palmList.filter(({ lowQualityKeep }) => lowQualityKeep).length,
  );

  // Headland rocks & coastal trees
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.85, 0));
  rockGeo.scale(1.25, 0.7, 1.05);
  rockGeo.translate(0, 0.35, 0);
  const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }));
  makeSimpleInst(byKind('rock'), rockGeo, rockMat, 0.06, undefined, (i) =>
    ['#6e6c68', '#7d7870', '#5e5d5a'][i % 3],
  );
  makeSimpleInst(
    byKind('headlandTree'),
    shrubGeo,
    shrubMat,
    0.2,
    (p) => [p.scale * 1.4, p.scale * 1.35, p.scale * 1.3],
    (i) => (i % 2 === 0 ? '#3f6e3d' : '#2f5932'),
  );

  // 6. Pooled Far-Stretch Tiny NPC Sprites (Beachgoers, Joggers, Vendors, Kids)
  // Rendered only when near the camera frustum & capped on Low quality
  const farNpcGeo = trackGeo(new THREE.PlaneGeometry(0.82, 1.24));
  farNpcGeo.translate(0, 0.62, 0);
  const farNpcPool: Array<{
    mesh: THREE.Mesh;
    baseX: number;
    baseZ: number;
    roamRange: number;
    speed: number;
    phase: number;
    lowKeep: boolean;
  }> = [];

  const npcPlacements: Array<[number, number, 0 | 1 | 2 | 3, number, number, boolean]> = [
    [-60, 2.2, 0, 2.4, 0.42, true],
    [-52, -3.5, 1, 4.5, 0.85, true],
    [-43, 3.8, 3, 1.8, 0.95, false],
    [-35, -16.8, 2, 1.2, 0.35, true],
    [-28, 3.2, 0, 2.0, 0.48, false],
    [-23, -17.0, 1, 3.6, 0.88, true],
    [23.5, -16.8, 1, 3.8, 0.9, true],
    [27, 4.2, 0, 2.5, 0.45, true],
    [34, 2.8, 3, 2.0, 0.98, false],
    [40, -16.9, 2, 1.0, 0.32, true],
    [46, 3.5, 0, 2.2, 0.44, false],
    [53, -3.2, 1, 4.0, 0.82, true],
    [60, 3.8, 3, 1.6, 0.92, false],
    [66, -16.8, 2, 1.1, 0.3, false],
    [73, 2.4, 0, 2.1, 0.4, true],
    [82, 2.9, 2, 1.4, 0.35, true],
    [88, 1.6, 0, 1.6, 0.45, false],
  ];

  // Share 4 materials across all pooled far NPC sprites
  const farNpcMats: THREE.MeshStandardMaterial[] = ([0, 1, 2, 3] as const).map((variant) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        map: getFarNpcTexture(variant),
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.86,
      }),
    ),
  );

  npcPlacements.forEach(([nx, dz, variant, roam, spd, lowKeep], idx) => {
    const nz = curveOffsetFn(nx) + dz;
    const m = new THREE.Mesh(farNpcGeo, farNpcMats[variant]);
    m.position.set(nx, dz < -10 ? 0.31 : 0.04, nz);
    group.add(m);
    farNpcPool.push({
      mesh: m,
      baseX: nx,
      baseZ: nz,
      roamRange: roam,
      speed: spd,
      phase: idx * 1.35,
      lowKeep,
    });
  });

  // Pre-allocated frustum culling scratch objects (zero GC)
  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();
  const npcTestSphere = new THREE.Sphere(new THREE.Vector3(), 2.0);
  const expandedSphere = new THREE.Sphere();

  return {
    group,
    update: (_dt, elapsed, camera, cameraYaw, quality, sample, duskFactor) => {
      const { nightFactor, goldenFactor } = sample;
      const isLow = quality === 'low';

      // Build camera frustum for chunk & pooled-NPC culling
      projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMatrix);

      for (const ch of chunks) {
        expandedSphere.copy(ch.sphere);
        expandedSphere.radius += 16; // generous margin so chunks never pop at screen edge
        const inView = frustum.intersectsSphere(expandedSphere);
        ch.group.visible = inView;
        if (inView) {
          for (const extra of ch.highDetailOnlyMeshes) {
            extra.visible = !isLow;
          }
        }
      }

      // Reduce instanced counts smoothly on Low quality
      updatePalms(quality);
      for (const inst of instGroupsToScaleByQuality) {
        const { fullCount, lowCount } = inst.userData as { fullCount: number; lowCount: number };
        inst.count = isLow ? lowCount : fullCount;
      }

      // Dusk & night lighting for signboards, string lights, terrace lanterns, windows & light pools
      const warmNight = Math.max(nightFactor, duskFactor * 0.78);
      const glowPulse = Math.max(0, (nightFactor - 0.08) / 0.92 + goldenFactor * 0.35 + duskFactor * 0.45);

      darkWindowMat.emissiveIntensity = 0.22 + warmNight * 1.45;
      stringBulbMat.emissiveIntensity = 0.25 + glowPulse * 2.4;
      lanternMat.emissiveIntensity = 0.3 + glowPulse * 2.6;
      terracePoolInst.visible = warmNight > 0.03;
      terracePoolMat.opacity = Math.min(0.58, warmNight * 0.52);

      for (let i = 0; i < signMats.length; i++) {
        signMats[i].emissiveIntensity = 0.18 + warmNight * 1.15;
      }
      for (let i = 0; i < signInsts.length; i++) {
        const ud = signInsts[i].userData as { fullCount: number; lowCount: number };
        signInsts[i].count = isLow ? ud.lowCount : ud.fullCount;
      }

      // Fluttering flags
      for (let i = 0; i < flagMeshes.length; i++) {
        flagMeshes[i].rotation.y = Math.sin(elapsed * 4.2 + i * 0.9) * 0.28;
      }

      // Legacy mini far NPC sprites replaced by full-scale layered pixel-art ambientPeople
      for (let i = 0; i < farNpcPool.length; i++) {
        farNpcPool[i].mesh.visible = false;
      }
    },
    dispose: () => {
      disposeOwnedMeshes(group, geos, mats);
      lightPoolCanvas.dispose();
      tentTexBlue.dispose();
      tentTexGreen.dispose();
      strawTex.dispose();
    },
  };
}
