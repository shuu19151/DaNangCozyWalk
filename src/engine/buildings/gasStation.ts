import * as THREE from 'three';
import type { ColliderAABB } from '../../types/game';
import { createStaticBoxBatch } from '../mergeStatic';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;
type TrackTex = <T extends THREE.Texture>(texture: T) => T;

export interface GasStationPlacement {
  x: number;
  z: number;
  /** Ground height of the forecourt pad. */
  y: number;
  /** Rotation about Y; local +Z faces the road. */
  yaw: number;
}

export interface GasStation {
  group: THREE.Group;
  /** Emissive materials the caller brightens at night (canopy lights, signs, shop glass). */
  litMats: THREE.MeshStandardMaterial[];
  colliders: ColliderAABB[];
}

/** Canopy size in local axes: width along X (parallel to the road), depth along Z. */
export const GAS_STATION_CANOPY = { width: 10.7, depth: 11.7, height: 5.55 } as const;

function labelTexture(
  trackTex: TrackTex,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!, width, height);
  const tex = trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function brandTexture(trackTex: TrackTex): THREE.CanvasTexture {
  return labelTexture(trackTex, 512, 80, (ctx, w, h) => {
    ctx.fillStyle = '#11589c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8f6f0';
    ctx.font = 'bold 50px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('XĂNG DẦU', w / 2, h / 2 + 2, w - 40);
  });
}

function priceBoardTexture(trackTex: TrackTex): THREE.CanvasTexture {
  return labelTexture(trackTex, 256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#11589c';
    ctx.fillRect(0, 0, w, h);
    // Orange header band
    ctx.fillStyle = '#f27c24';
    ctx.fillRect(0, 0, w, 96);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('XĂNG DẦU', w / 2, 50, w - 24);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('GIÁ BÁN LẺ (đ/lít)', w / 2, 128, w - 24);
    const rows: Array<[string, string]> = [
      ['RON 95-V', '23.450'],
      ['E5 RON 92', '21.980'],
      ['DO 0,05S', '20.310'],
    ];
    rows.forEach(([fuel, price], i) => {
      const top = 160 + i * 112;
      ctx.fillStyle = '#f8f6f0';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(fuel, w / 2, top + 18, w - 24);
      // LED digit window
      ctx.fillStyle = '#101418';
      ctx.fillRect(22, top + 38, w - 44, 56);
      ctx.fillStyle = '#ff5a3c';
      ctx.font = 'bold 42px monospace';
      ctx.fillText(price, w / 2, top + 68, w - 56);
    });
  });
}

function shopSignTexture(trackTex: TrackTex): THREE.CanvasTexture {
  return labelTexture(trackTex, 512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f27c24';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CỬA HÀNG TIỆN LỢI', w / 2, h / 2 + 2, w - 30);
  });
}

/**
 * Vietnamese roadside fuel station: blue-and-orange canopy with lit underside,
 * two pump islands (four dispensers), a convenience kiosk at the back and a
 * lit price totem by the sidewalk. Static boxes are merged per material.
 */
export function buildGasStation(
  placement: GasStationPlacement,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  trackTex: TrackTex,
): GasStation {
  const group = new THREE.Group();
  group.name = 'gas-station';
  group.position.set(placement.x, placement.y, placement.z);
  group.rotation.y = placement.yaw;

  const std = (params: THREE.MeshStandardMaterialParameters) =>
    trackMat(new THREE.MeshStandardMaterial(params));
  const blue = std({ color: '#11589c', roughness: 0.45 });
  const white = std({ color: '#eef2f5', roughness: 0.6 });
  const concrete = std({ color: '#d9d4c8', roughness: 0.85 });
  const dark = std({ color: '#2a3036', roughness: 0.6, metalness: 0.3 });
  const red = std({ color: '#c8302c', roughness: 0.5 });
  const yellow = std({ color: '#e8b923', roughness: 0.55 });
  const cream = std({ color: '#efe6d4', roughness: 0.8 });
  const orangeLit = std({ color: '#f27c24', emissive: '#ff8e33', emissiveIntensity: 0.25, roughness: 0.4 });
  const ceilingLit = std({ color: '#f4f6f8', emissive: '#fffaf0', emissiveIntensity: 0.1, roughness: 0.3 });
  const displayLit = std({ color: '#1d2a33', emissive: '#7fe0ff', emissiveIntensity: 0.1, roughness: 0.3 });
  const shopGlassLit = std({ color: '#b8d2dc', emissive: '#ffd9a0', emissiveIntensity: 0.1, roughness: 0.2, metalness: 0.1 });

  const brandTex = brandTexture(trackTex);
  const brandMat = std({ map: brandTex, emissiveMap: brandTex, emissive: '#ffffff', emissiveIntensity: 0.1, roughness: 0.5 });
  const priceTex = priceBoardTexture(trackTex);
  const priceMat = std({ map: priceTex, emissiveMap: priceTex, emissive: '#ffffff', emissiveIntensity: 0.1, roughness: 0.5 });
  const shopTex = shopSignTexture(trackTex);
  const shopSignMat = std({ map: shopTex, emissiveMap: shopTex, emissive: '#ffffff', emissiveIntensity: 0.1, roughness: 0.5 });

  const { add: box, flush } = createStaticBoxBatch(group, trackGeo);
  const { width: CW, depth: CD } = GAS_STATION_CANOPY;

  // --- Canopy: white slab, blue fascia, thin lit orange stripe, ceiling light panels ---
  box(CW - 0.3, 0.6, CD - 0.3, 0, 5.0, 0, white, true);
  const fasciaY = 5.1;
  const fasciaH = 0.9;
  box(CW, fasciaH, 0.15, 0, fasciaY, CD / 2 - 0.075, blue);
  box(CW, fasciaH, 0.15, 0, fasciaY, -CD / 2 + 0.075, blue);
  box(0.15, fasciaH, CD, CW / 2 - 0.075, fasciaY, 0, blue);
  box(0.15, fasciaH, CD, -CW / 2 + 0.075, fasciaY, 0, blue);
  const stripeY = 4.72;
  box(CW + 0.08, 0.14, 0.04, 0, stripeY, CD / 2 + 0.02, orangeLit);
  box(CW + 0.08, 0.14, 0.04, 0, stripeY, -CD / 2 - 0.02, orangeLit);
  box(0.04, 0.14, CD + 0.08, CW / 2 + 0.02, stripeY, 0, orangeLit);
  box(0.04, 0.14, CD + 0.08, -CW / 2 - 0.02, stripeY, 0, orangeLit);
  for (const lx of [-3.2, 0, 3.2]) {
    for (const lz of [-2.8, 0.8, 4.2]) {
      box(1.7, 0.04, 0.7, lx, 4.68, lz, ceilingLit);
    }
  }

  // Brand panels on the road face and both ends (seen by traffic along the road)
  const brandGeo = trackGeo(new THREE.PlaneGeometry(4.4, 0.62));
  for (const [px, pz, rot] of [
    [0, CD / 2 + 0.01, 0],
    [CW / 2 + 0.01, 0, Math.PI / 2],
    [-CW / 2 - 0.01, 0, -Math.PI / 2],
  ] as const) {
    const panel = new THREE.Mesh(brandGeo, brandMat);
    panel.position.set(px, 5.16, pz);
    panel.rotation.y = rot;
    group.add(panel);
  }

  // --- Pump islands: curb, columns, dispensers, bollards, extinguisher ---
  const islandLen = 6.2;
  const islandW = 1.1;
  const islandZs = [3.0, -0.6];
  for (const iz of islandZs) {
    box(islandLen, 0.22, islandW, 0, 0.11, iz, concrete);
    box(0.3, 0.24, islandW + 0.04, islandLen / 2 - 0.15, 0.12, iz, yellow);
    box(0.3, 0.24, islandW + 0.04, -islandLen / 2 + 0.15, 0.12, iz, yellow);

    for (const cx of [-2.4, 2.4]) {
      box(0.42, 4.48, 0.42, cx, 0.22 + 2.24, iz, white, true);
      box(0.56, 1.0, 0.56, cx, 0.72, iz, blue);
      box(0.58, 0.12, 0.58, cx, 1.28, iz, orangeLit);
    }

    for (const dx of [-0.95, 0.95]) {
      const base = 0.22;
      box(0.7, 0.12, 0.52, dx, base + 0.06, iz, dark); // plinth
      box(0.62, 1.4, 0.46, dx, base + 0.12 + 0.7, iz, white, true); // body
      box(0.66, 0.32, 0.5, dx, base + 1.52 + 0.16, iz, blue); // head
      box(0.66, 0.06, 0.5, dx, base + 1.52 + 0.35, iz, orangeLit); // head trim
      for (const face of [1, -1]) {
        const fz = iz + face * 0.24;
        box(0.42, 0.28, 0.02, dx, base + 1.12, fz, displayLit); // price/litre display
        box(0.5, 0.36, 0.02, dx, base + 0.62, fz, blue); // lower fuel-grade panel
        box(0.06, 0.62, 0.06, dx + 0.36, base + 0.8, fz - face * 0.12, dark); // hanging hose
        box(0.1, 0.16, 0.12, dx + 0.36, base + 1.18, fz - face * 0.12, dark); // nozzle holster
      }
    }

    // Bollards guarding the island noses
    for (const bx of [islandLen / 2 + 0.35, -islandLen / 2 - 0.35]) {
      box(0.18, 0.8, 0.18, bx, 0.4, iz, yellow);
      box(0.19, 0.12, 0.19, bx, 0.55, iz, dark);
    }
    // Extinguisher + sand bucket beside the first column
    box(0.18, 0.46, 0.18, -2.4 + 0.42, 0.22 + 0.23, iz + 0.38, red);
    box(0.3, 0.3, 0.3, 2.4 - 0.45, 0.22 + 0.15, iz - 0.38, red);
  }

  // --- Convenience kiosk at the back of the forecourt ---
  const kz = -4.85;
  const kW = 6.4;
  const kD = 1.9;
  const kH = 3.0;
  box(kW, kH, kD, 0, kH / 2, kz, cream, true);
  box(kW + 0.4, 0.25, kD + 0.4, 0, kH + 0.12, kz, blue);
  box(4.0, 1.9, 0.04, -0.8, 1.35, kz + kD / 2 + 0.02, shopGlassLit); // shop window
  box(0.08, 1.9, 0.06, 1.2, 1.35, kz + kD / 2 + 0.04, dark); // mullion
  box(1.1, 2.2, 0.05, 2.2, 1.1, kz + kD / 2 + 0.03, dark); // door frame
  box(0.9, 2.05, 0.04, 2.2, 1.05, kz + kD / 2 + 0.06, shopGlassLit); // glass door
  box(0.7, 0.5, 0.4, -kW / 2 - 0.2, 2.2, kz, white); // side AC unit
  box(1.0, 1.1, 0.6, -kW / 2 + 0.6, 0.55, kz + kD / 2 + 0.4, blue); // drinks cooler
  const shopSign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.2, 0.5)), shopSignMat);
  shopSign.position.set(0, 2.62, kz + kD / 2 + 0.02);
  group.add(shopSign);

  // Air & water service post
  box(0.32, 1.2, 0.32, 4.4, 0.6, -3.6, red);
  box(0.36, 0.2, 0.36, 4.4, 1.28, -3.6, white);

  // --- Price totem by the sidewalk ---
  const tx = -5.2;
  const tz = 8.3;
  box(1.7, 0.3, 0.8, tx, 0.15, tz, concrete);
  box(1.4, 5.4, 0.5, tx, 0.3 + 2.7, tz, blue, true);
  box(1.5, 0.5, 0.6, tx, 5.95, tz, orangeLit);
  const priceGeo = trackGeo(new THREE.PlaneGeometry(1.2, 2.4));
  for (const face of [1, -1]) {
    const board = new THREE.Mesh(priceGeo, priceMat);
    board.position.set(tx, 3.6, tz + face * 0.26);
    board.rotation.y = face > 0 ? 0 : Math.PI;
    group.add(board);
  }

  flush();

  // Colliders: local rectangles turned into world-space AABBs
  const cos = Math.cos(placement.yaw);
  const sin = Math.sin(placement.yaw);
  const rects: Array<[string, number, number, number, number]> = [
    ...islandZs.map((iz, i) => [`island-${i}`, 0, iz, islandLen + 0.9, islandW] as [string, number, number, number, number]),
    ['kiosk', 0, kz, kW + 0.8, kD + 1.2],
    ['air', 4.4, -3.6, 0.4, 0.4],
    ['totem', tx, tz, 1.7, 0.8],
  ];
  const colliders: ColliderAABB[] = rects.map(([id, cx, cz, w, d]) => {
    const hx = (Math.abs(cos) * w + Math.abs(sin) * d) / 2;
    const hz = (Math.abs(sin) * w + Math.abs(cos) * d) / 2;
    // three.js Y rotation: world = (x cos + z sin, -x sin + z cos)
    const wx = placement.x + cx * cos + cz * sin;
    const wz = placement.z - cx * sin + cz * cos;
    return { id: `gas-station-${id}`, minX: wx - hx, maxX: wx + hx, minZ: wz - hz, maxZ: wz + hz, tag: 'prop' };
  });

  return {
    group,
    litMats: [orangeLit, ceilingLit, displayLit, shopGlassLit, brandMat, priceMat, shopSignMat],
    colliders,
  };
}
