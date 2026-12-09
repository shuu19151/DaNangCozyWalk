import * as THREE from 'three';
import type { ColliderAABB } from '../../types/game';
import { buildingHeight, FLOOR_HEIGHT } from './scale';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;
type TrackTex = <T extends THREE.Texture>(texture: T) => T;

/** Metres. The podium is the placement footprint; the tower is set back toward the rear (-Z). */
export const MUONG_THANH_TOWER = {
  podiumW: 15.5,
  podiumD: 30,
  podiumFloors: 5,
  /** Tower sections stacked up from the podium roof; each steps in slightly (the real tower tapers). */
  sections: [
    { w: 13.5, d: 22, rows: 16 },
    { w: 12.5, d: 20.5, rows: 16 },
    { w: 11.5, d: 19, rows: 16 },
  ],
  crownH: 3,
} as const;

export function muongThanhTowerHeight(): number {
  const { podiumFloors, sections, crownH } = MUONG_THANH_TOWER;
  return buildingHeight(podiumFloors) + sections.reduce((h, s) => h + s.rows * FLOOR_HEIGHT, 0) + crownH;
}

export interface MuongThanhTowerPlacement {
  x: number;
  z: number;
  /** Ground height. The facade faces local/world +Z (the coastal road); no yaw support. */
  y: number;
}

export interface MuongThanhTower {
  group: THREE.Group;
  /** Emissive materials the caller brightens at night (windows, sign, beacon). */
  litMats: THREE.MeshStandardMaterial[];
  colliders: ColliderAABB[];
}

// Facade tiles repeat in world metres: the tower tile is 8 bays x 4 floors, the podium tile 4 windows x 2 floors.
const TOWER_TILE = { u: 32, v: 4 * FLOOR_HEIGHT };
const PODIUM_TILE = { u: 12, v: 7.4 };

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

/** Dark blue glass curtain wall: 8 bays x 4 floors with pale spandrels and random lit rooms at night. */
function towerFacadeTextures(trackTex: TrackTex) {
  const bayW = 64;
  const floorH = 64;
  const draw = (night: boolean) => makeCanvas(bayW * 8, floorH * 4, (ctx, w, h) => {
    const rand = seeded(77);
    ctx.fillStyle = night ? '#000000' : '#c9cdd0';
    ctx.fillRect(0, 0, w, h);
    for (let f = 0; f < 4; f++) {
      for (let b = 0; b < 8; b++) {
        const x = b * bayW;
        const y = f * floorH;
        const lit = rand() < 0.34;
        const tint = rand();
        if (night) {
          if (lit) {
            ctx.fillStyle = tint < 0.7 ? '#ffd58a' : '#cfe4ff';
            ctx.fillRect(x + 4, y + 5, bayW - 8, floorH - 14);
          }
        } else {
          const g = ctx.createLinearGradient(0, y, 0, y + floorH);
          g.addColorStop(0, `rgb(${34 + tint * 14}, ${74 + tint * 18}, ${128 + tint * 20})`);
          g.addColorStop(1, `rgb(${18 + tint * 8}, ${46 + tint * 10}, ${94 + tint * 12})`);
          ctx.fillStyle = g;
          ctx.fillRect(x + 2, y + 3, bayW - 4, floorH - 12);
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(x + 2, y + 3, bayW - 4, 5);
        }
      }
    }
  });
  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/** Sandy-beige podium with tall blue window strips. */
function podiumFacadeTextures(trackTex: TrackTex) {
  const draw = (night: boolean) => makeCanvas(256, 160, (ctx, w, h) => {
    const rand = seeded(31);
    ctx.fillStyle = night ? '#000000' : '#d8bb8b';
    ctx.fillRect(0, 0, w, h);
    const winW = 36;
    for (let i = 0; i < 4; i++) {
      const x = i * (w / 4) + (w / 4 - winW) / 2;
      const lit = rand() < 0.5;
      if (night) {
        if (lit) {
          ctx.fillStyle = '#ffd58a';
          ctx.fillRect(x, 12, winW, h - 40);
        }
      } else {
        ctx.fillStyle = '#2f5b92';
        ctx.fillRect(x, 12, winW, h - 40);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(x, 12, winW, 8);
        ctx.fillStyle = '#b79a6c';
        ctx.fillRect(x - 3, 8, winW + 6, 4);
      }
    }
  });
  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

function signTextures(trackTex: TrackTex) {
  const text = 'MƯỜNG THANH ĐÀ NẴNG';
  const draw = (night: boolean) => makeCanvas(1024, 96, (ctx, w, h) => {
    ctx.fillStyle = night ? '#000000' : '#c9a873';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = night ? '#ffe2a8' : '#2e1c0e';
    ctx.font = 'bold 70px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 3, w - 60);
  });
  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

/** Box whose side-face UVs are in tile units, so a repeating facade texture keeps a constant metre scale. */
function tiledBox(w: number, h: number, d: number, tile: { u: number; v: number }, trackGeo: TrackGeo) {
  const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z; four vertices each.
  const faceWidth = [d, d, w, w, w, w];
  for (let face = 0; face < 6; face++) {
    if (face === 2 || face === 3) continue;
    for (let i = face * 4; i < face * 4 + 4; i++) {
      uv.setXY(i, (uv.getX(i) * faceWidth[face]) / tile.u, (uv.getY(i) * h) / tile.v);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function buildMuongThanhTower(
  placement: MuongThanhTowerPlacement,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  trackTex: TrackTex,
): MuongThanhTower {
  const { podiumW, podiumD, podiumFloors, sections, crownH } = MUONG_THANH_TOWER;
  const group = new THREE.Group();
  group.name = 'muong-thanh-tower';
  group.position.set(placement.x, placement.y, placement.z);
  const litMats: THREE.MeshStandardMaterial[] = [];

  const litMat = (day: THREE.Texture, night: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const mat = trackMat(new THREE.MeshStandardMaterial({
      map: day, emissiveMap: night, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.8, ...extra,
    }));
    litMats.push(mat);
    return mat;
  };
  const plain = (color: string, roughness = 0.85) => trackMat(new THREE.MeshStandardMaterial({ color, roughness }));

  const podiumTex = podiumFacadeTextures(trackTex);
  const podiumSide = litMat(podiumTex.day, podiumTex.night);
  const towerTex = towerFacadeTextures(trackTex);
  const towerSide = litMat(towerTex.day, towerTex.night, { roughness: 0.3, metalness: 0.25 });
  const roofMat = plain('#9a8566');
  const ribMat = plain('#e6e0cf', 0.6);

  // Podium: 5 floors of beige wall and blue window strips, with a terrace slab on top.
  const podiumH = buildingHeight(podiumFloors);
  const podium = new THREE.Mesh(
    tiledBox(podiumW, podiumH, podiumD, PODIUM_TILE, trackGeo),
    [podiumSide, podiumSide, roofMat, roofMat, podiumSide, podiumSide],
  );
  podium.position.y = podiumH / 2;
  group.add(podium);

  const terrace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(podiumW + 0.8, 0.5, podiumD + 0.8)), roofMat);
  terrace.position.y = podiumH + 0.25;
  group.add(terrace);

  // Name board along the top of the street-facing podium wall.
  const signTex = signTextures(trackTex);
  const signMat = litMat(signTex.day, signTex.night, { roughness: 0.6 });
  const sign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(podiumW - 3, 1.9)), signMat);
  sign.position.set(0, podiumH - 1.5, podiumD / 2 + 0.06);
  group.add(sign);

  // Tower sections, stepped in toward the top and set back from the street edge of the podium.
  const towerZ = -3;
  let y = podiumH + 0.5;
  for (const s of sections) {
    const h = s.rows * FLOOR_HEIGHT;
    const body = new THREE.Mesh(
      tiledBox(s.w, h, s.d, TOWER_TILE, trackGeo),
      [towerSide, towerSide, roofMat, roofMat, towerSide, towerSide],
    );
    body.position.set(0, y + h / 2, towerZ);
    group.add(body);
    // Two pale vertical ribs frame the street face of each section.
    for (const sx of [-1, 1]) {
      const rib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, h, 0.4)), ribMat);
      rib.position.set(sx * (s.w / 2 - 2.2), y + h / 2, towerZ + s.d / 2 + 0.2);
      group.add(rib);
    }
    y += h;
  }

  const top = sections[sections.length - 1];
  const crown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(top.w * 0.8, crownH, top.d * 0.8)), plain('#3d4650'));
  crown.position.set(0, y + crownH / 2, towerZ);
  group.add(crown);

  // Aviation beacon, brightened with the other night materials.
  const beaconMat = trackMat(new THREE.MeshStandardMaterial({
    color: '#4a0c0a', emissive: new THREE.Color('#ff2f26'), emissiveIntensity: 0, roughness: 0.5,
  }));
  litMats.push(beaconMat);
  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.5, 8, 8)), beaconMat);
  beacon.position.set(0, y + crownH + 0.5, towerZ);
  group.add(beacon);

  const pad = 0.35;
  return {
    group,
    litMats,
    colliders: [{
      id: 'muong-thanh-tower',
      minX: placement.x - podiumW / 2 - pad, maxX: placement.x + podiumW / 2 + pad,
      minZ: placement.z - podiumD / 2 - pad, maxZ: placement.z + podiumD / 2 + pad,
      tag: 'building',
    }],
  };
}
