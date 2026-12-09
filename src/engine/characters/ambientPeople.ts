import { disposeOwnedMeshes } from '../disposeOwnedMeshes';
import * as THREE from 'three';
import type { QualityLevel, SpriteDirection } from '../../types/game';
import {
  createCustomCharacterSpriteSheet,
  setSpriteCell,
  type CharacterDesign,
  type CustomFrameOverlay,
  type ShadeRamp,
} from './sprites';
import type { SignalState } from '../street/trafficSignals';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKIN_LIGHT: ShadeRamp = ['#8b4c42', '#be7c64', '#ebb08a', '#fad0ad', '#ffe8cf'];
const SKIN_WARM: ShadeRamp = ['#7e443b', '#b3715a', '#e3a57f', '#f4c49e', '#ffdfc2'];
const SKIN_TANNED: ShadeRamp = ['#65352d', '#985942', '#c98762', '#dfaa82', '#f2caa6'];

const HAIR_BLACK: ShadeRamp = ['#181322', '#261e2e', '#382d3e', '#524456', '#726273'];
const HAIR_BROWN: ShadeRamp = ['#2b171b', '#472725', '#683c32', '#8f5946', '#b57d60'];
const HAIR_AUBURN: ShadeRamp = ['#38181b', '#5e2824', '#8a3e32', '#b35c47', '#d9856a'];
const HAIR_GRAY: ShadeRamp = ['#22222c', '#383844', '#555460', '#7a7984', '#a4a3ad'];

const HAT_NON_LA: ShadeRamp = ['#735830', '#9c7c45', '#cca965', '#ebcc88', '#fff0b8'];
const HAT_SUNHAT: ShadeRamp = ['#7b6345', '#a68b61', '#d2b684', '#edd6a6', '#fff2ce'];
const HAT_STRAW: ShadeRamp = ['#5c4223', '#825f34', '#ad8349', '#cfa668', '#ebca8c'];

const BAND_RED: ShadeRamp = ['#591a24', '#852832', '#b53b41', '#d95d59', '#f58c7d'];
const BAND_BLUE: ShadeRamp = ['#192640', '#263a5e', '#365582', '#5277a8', '#7da4cf'];
const BAND_MINT: ShadeRamp = ['#1c453a', '#2b6656', '#3d8f78', '#5db59b', '#8adbc0'];

const SHOES_DARK: ShadeRamp = ['#1d2029', '#2d3240', '#414859', '#5f687d', '#8791a8'];
const SHOES_WHITE: ShadeRamp = ['#6a707d', '#949ba8', '#c4cbd6', '#e3e8f0', '#f7faff'];
const SHOES_SANDAL: ShadeRamp = ['#382217', '#593725', '#825338', '#a87250', '#cc9872'];

type ExtraAccessory =
  | 'none'
  | 'cap'
  | 'helmet'
  | 'iced_coffee'
  | 'coconut'
  | 'shopping_bag'
  | 'shoulder_bag'
  | 'phone'
  | 'umbrella';

interface AmbientLookDef {
  key: string;
  design: CharacterDesign;
  accessory: ExtraAccessory;
  accessoryColor?: string;
}

function makeAccessoryOverlay(acc: ExtraAccessory, color = '#3c6e9c'): CustomFrameOverlay | undefined {
  if (acc === 'none') return undefined;
  return (ctx, ox, oy, dir, clip, frame) => {
    const bob = clip === 'walk' && (frame === 1 || frame === 4) ? -1 : 0;
    const y0 = oy + bob;

    if (acc === 'cap') {
      ctx.fillStyle = '#1b202b';
      ctx.fillRect(ox + 11, y0 + 10, 10, 4);
      ctx.fillStyle = color;
      ctx.fillRect(ox + 12, y0 + 10, 8, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 15, y0 + 11, 2, 1);
      ctx.fillStyle = color;
      if (dir === 'down') ctx.fillRect(ox + 11, y0 + 13, 10, 1);
      else if (dir === 'left') ctx.fillRect(ox + 8, y0 + 13, 5, 1);
      else if (dir === 'right') ctx.fillRect(ox + 19, y0 + 13, 5, 1);
    } else if (acc === 'helmet') {
      ctx.fillStyle = '#1a1f29';
      ctx.fillRect(ox + 10, y0 + 9, 12, 6);
      ctx.fillStyle = color;
      ctx.fillRect(ox + 11, y0 + 10, 10, 4);
      ctx.fillStyle = '#eef4fa';
      ctx.fillRect(ox + 12, y0 + 10, 3, 1);
    } else if (acc === 'iced_coffee') {
      const hx = dir === 'left' ? 10 : dir === 'right' ? 20 : 21;
      const hy = y0 + 27;
      ctx.fillStyle = '#241712';
      ctx.fillRect(ox + hx, hy, 3, 4);
      ctx.fillStyle = '#c4986a';
      ctx.fillRect(ox + hx + 1, hy + 1, 1, 2);
      ctx.fillStyle = '#e8f4fa';
      ctx.fillRect(ox + hx, hy, 3, 1);
      ctx.fillStyle = '#e04f4f';
      ctx.fillRect(ox + hx + 1, hy - 2, 1, 2);
    } else if (acc === 'coconut') {
      const hx = dir === 'left' ? 10 : dir === 'right' ? 19 : 20;
      const hy = y0 + 27;
      ctx.fillStyle = '#1f4d2c';
      ctx.fillRect(ox + hx, hy, 4, 4);
      ctx.fillStyle = '#4fa359';
      ctx.fillRect(ox + hx + 1, hy + 1, 2, 2);
      ctx.fillStyle = '#f2e8cf';
      ctx.fillRect(ox + hx + 1, hy, 2, 1);
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(ox + hx + 2, hy - 2, 1, 2);
    } else if (acc === 'shopping_bag') {
      const hx = dir === 'left' ? 11 : dir === 'right' ? 18 : 8;
      const hy = y0 + 29;
      ctx.fillStyle = '#242126';
      ctx.fillRect(ox + hx, hy, 4, 5);
      ctx.fillStyle = color;
      ctx.fillRect(ox + hx + 1, hy + 1, 2, 3);
      ctx.fillStyle = '#f2ece1';
      ctx.fillRect(ox + hx + 1, hy - 1, 2, 1);
    } else if (acc === 'shoulder_bag') {
      if (dir === 'down' || dir === 'up') {
        ctx.fillStyle = '#2b201b';
        ctx.fillRect(ox + 13, y0 + 22, 1, 2);
        ctx.fillRect(ox + 14, y0 + 24, 1, 2);
        ctx.fillRect(ox + 15, y0 + 26, 1, 2);
        ctx.fillStyle = color;
        ctx.fillRect(ox + 18, y0 + 27, 4, 4);
      } else {
        const bx = dir === 'left' ? 16 : 12;
        ctx.fillStyle = color;
        ctx.fillRect(ox + bx, y0 + 27, 4, 4);
      }
    } else if (acc === 'phone') {
      if (dir !== 'up') {
        const px = dir === 'left' ? 10 : dir === 'right' ? 19 : 18;
        ctx.fillStyle = '#1d2430';
        ctx.fillRect(ox + px, y0 + 24, 3, 4);
        ctx.fillStyle = '#a8dcff';
        ctx.fillRect(ox + px + 1, y0 + 25, 1, 2);
      }
    } else if (acc === 'umbrella') {
      ctx.fillStyle = '#332c29';
      ctx.fillRect(ox + 20, y0 + 8, 1, 18);
      ctx.fillStyle = '#262129';
      ctx.fillRect(ox + 5, y0 + 3, 22, 5);
      ctx.fillStyle = color;
      ctx.fillRect(ox + 6, y0 + 4, 20, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ox + 9, y0 + 3, 14, 1);
    }
  };
}

// 14 distinct Da Nang ambient pedestrian looks reusing the NPC 32x48 layered generator
const AMBIENT_LOOKS: AmbientLookDef[] = [
  {
    key: 'amb_01_office_coffee',
    design: {
      id: 'player',
      skin: SKIN_LIGHT,
      hair: HAIR_BLACK,
      hairStyle: 'undercut',
      hat: 'none',
      hatRamp: HAT_NON_LA,
      hatBandRamp: BAND_BLUE,
      shirtRamp: ['#5d6b7d', '#8697ad', '#b7c7db', '#d9e5f2', '#f2f7fc'],
      pantsRamp: ['#1a2130', '#273147', '#384663', '#526282', '#7587a8'],
      shoesRamp: SHOES_DARK,
      accentRamp: SHOES_DARK,
      prop: 'none',
    },
    accessory: 'iced_coffee',
  },
  {
    key: 'amb_02_nonla_local',
    design: {
      id: 'coconut_seller',
      skin: SKIN_WARM,
      hair: HAIR_BLACK,
      hairStyle: 'bun',
      hat: 'non_la',
      hatRamp: HAT_NON_LA,
      hatBandRamp: BAND_MINT,
      shirtRamp: ['#1e4a47', '#2e6e69', '#42968f', '#64bdba', '#96e0dc'],
      pantsRamp: ['#1b1e29', '#292e3d', '#3a4154', '#545d73', '#778199'],
      shoesRamp: SHOES_SANDAL,
      accentRamp: HAT_NON_LA,
      prop: 'none',
    },
    accessory: 'shopping_bag',
    accessoryColor: '#d96b52',
  },
  {
    key: 'amb_03_tourist_cam',
    design: {
      id: 'tourist',
      skin: SKIN_LIGHT,
      hair: HAIR_BROWN,
      hairStyle: 'tousled',
      hat: 'none',
      hatRamp: HAT_SUNHAT,
      hatBandRamp: BAND_RED,
      shirtRamp: ['#6e4d1c', '#a3752b', '#dba440', '#f5c762', '#ffe596'],
      pantsRamp: ['#4f4638', '#736652', '#9c8c72', '#bfa184', '#e0cab0'],
      shoesRamp: SHOES_WHITE,
      accentRamp: SHOES_DARK,
      prop: 'camera',
      shortsOrRolled: true,
      hasBackpack: true,
    },
    accessory: 'cap',
    accessoryColor: '#2e5d8a',
  },
  {
    key: 'amb_04_parasol_lady',
    design: {
      id: 'tourist',
      skin: SKIN_LIGHT,
      hair: HAIR_BROWN,
      hairStyle: 'bob',
      hat: 'none',
      hatRamp: HAT_SUNHAT,
      hatBandRamp: BAND_RED,
      shirtRamp: ['#662b42', '#964261', '#c96185', '#e887a7', '#ffb5cd'],
      pantsRamp: ['#665e54', '#8f8476', '#bdb2a2', '#ded5c8', '#f5f0e6'],
      shoesRamp: SHOES_SANDAL,
      accentRamp: BAND_RED,
      prop: 'none',
    },
    accessory: 'umbrella',
    accessoryColor: '#e895b0',
  },
  {
    key: 'amb_05_jogger_m',
    design: {
      id: 'player',
      skin: SKIN_TANNED,
      hair: HAIR_BLACK,
      hairStyle: 'short_crop',
      hat: 'none',
      hatRamp: HAT_STRAW,
      hatBandRamp: BAND_BLUE,
      shirtRamp: ['#1a3d66', '#285a94', '#3b7dc7', '#5ea1eb', '#94c5ff'],
      pantsRamp: ['#1c2026', '#2b313a', '#3e4652', '#596373', '#7d8899'],
      shoesRamp: SHOES_WHITE,
      accentRamp: BAND_BLUE,
      prop: 'none',
      shortsOrRolled: true,
    },
    accessory: 'cap',
    accessoryColor: '#d95338',
  },
  {
    key: 'amb_06_jogger_f',
    design: {
      id: 'player',
      skin: SKIN_LIGHT,
      hair: HAIR_BLACK,
      hairStyle: 'ponytail',
      hat: 'none',
      hatRamp: HAT_SUNHAT,
      hatBandRamp: BAND_MINT,
      shirtRamp: ['#245238', '#367852', '#4ca672', '#70cc96', '#a3ebc0'],
      pantsRamp: ['#212030', '#333147', '#484663', '#656385', '#8c8aad'],
      shoesRamp: SHOES_WHITE,
      accentRamp: BAND_MINT,
      prop: 'none',
      shortsOrRolled: true,
    },
    accessory: 'none',
  },
  {
    key: 'amb_07_coconut_walker',
    design: {
      id: 'player',
      skin: SKIN_WARM,
      hair: HAIR_AUBURN,
      hairStyle: 'bob',
      hat: 'sunhat',
      hatRamp: HAT_SUNHAT,
      hatBandRamp: BAND_BLUE,
      shirtRamp: ['#6b5d4e', '#968572', '#c7b59f', '#e6d8c5', '#faf2e6'],
      pantsRamp: ['#263a54', '#39557a', '#4f74a3', '#6f96c7', '#9bbce3'],
      shoesRamp: SHOES_SANDAL,
      accentRamp: BAND_BLUE,
      prop: 'none',
      shortsOrRolled: true,
    },
    accessory: 'coconut',
  },
  {
    key: 'amb_08_student_bag',
    design: {
      id: 'player',
      skin: SKIN_LIGHT,
      hair: HAIR_BLACK,
      hairStyle: 'tousled',
      hat: 'none',
      hatRamp: HAT_NON_LA,
      hatBandRamp: BAND_RED,
      shirtRamp: ['#4f2a61', '#733e8c', '#9c59bd', '#bd7de0', '#dba8f7'],
      pantsRamp: ['#232833', '#353c4d', '#4a546b', '#67738f', '#8e9ab5'],
      shoesRamp: SHOES_WHITE,
      accentRamp: SHOES_DARK,
      prop: 'none',
      hasBackpack: true,
    },
    accessory: 'phone',
  },
  {
    key: 'amb_09_elder_stroll',
    design: {
      id: 'fisherman',
      skin: SKIN_TANNED,
      hair: HAIR_GRAY,
      hairStyle: 'short_crop',
      hat: 'fisherman_hat',
      hatRamp: HAT_STRAW,
      hatBandRamp: BAND_BLUE,
      shirtRamp: ['#54594e', '#788070', '#a1ab96', '#c4ceb8', '#e2ebd8'],
      pantsRamp: ['#332d26', '#4d4439', '#6b5f50', '#8c7e6c', '#b0a28e'],
      shoesRamp: SHOES_SANDAL,
      accentRamp: HAT_STRAW,
      prop: 'none',
    },
    accessory: 'none',
  },
  {
    key: 'amb_10_coral_bag',
    design: {
      id: 'player',
      skin: SKIN_WARM,
      hair: HAIR_BROWN,
      hairStyle: 'ponytail',
      hat: 'none',
      hatRamp: HAT_SUNHAT,
      hatBandRamp: BAND_RED,
      shirtRamp: ['#692c24', '#9c4336', '#d1614f', '#ed8472', '#ffb1a1'],
      pantsRamp: ['#222c38', '#324152', '#465a70', '#627994', '#89a0ba'],
      shoesRamp: SHOES_WHITE,
      accentRamp: BAND_RED,
      prop: 'none',
    },
    accessory: 'shoulder_bag',
    accessoryColor: '#8c5d3c',
  },
  {
    key: 'amb_11_helmet_commuter',
    design: {
      id: 'player',
      skin: SKIN_WARM,
      hair: HAIR_BLACK,
      hairStyle: 'undercut',
      hat: 'none',
      hatRamp: HAT_NON_LA,
      hatBandRamp: BAND_MINT,
      shirtRamp: ['#24333d', '#364d5c', '#4c6b80', '#6b8fa6', '#96b8cf'],
      pantsRamp: ['#1d2129', '#2b323d', '#3d4654', '#576273', '#7a8699'],
      shoesRamp: SHOES_DARK,
      accentRamp: SHOES_DARK,
      prop: 'none',
    },
    accessory: 'helmet',
    accessoryColor: '#2d7a6e',
  },
  {
    key: 'amb_12_shopper_mint',
    design: {
      id: 'player',
      skin: SKIN_LIGHT,
      hair: HAIR_BLACK,
      hairStyle: 'bob',
      hat: 'none',
      hatRamp: HAT_SUNHAT,
      hatBandRamp: BAND_MINT,
      shirtRamp: ['#28524d', '#3c7871', '#54a399', '#77c7bd', '#a6e8df'],
      pantsRamp: ['#4f453b', '#736557', '#9c8b79', '#bfae9b', '#e0d3c3'],
      shoesRamp: SHOES_SANDAL,
      accentRamp: BAND_MINT,
      prop: 'none',
    },
    accessory: 'shopping_bag',
    accessoryColor: '#e0b248',
  },
  {
    key: 'amb_13_vendor_cart',
    design: {
      id: 'coconut_seller',
      skin: SKIN_TANNED,
      hair: HAIR_BLACK,
      hairStyle: 'bun',
      hat: 'non_la',
      hatRamp: HAT_NON_LA,
      hatBandRamp: BAND_RED,
      shirtRamp: ['#593c24', '#855a36', '#b57e4d', '#d6a06e', '#f2c599'],
      pantsRamp: ['#1d1c26', '#2c2b38', '#3f3d4f', '#5a586e', '#7d7b94'],
      shoesRamp: SHOES_SANDAL,
      accentRamp: HAT_NON_LA,
      apronRamp: ['#6b6155', '#968b7a', '#c9bea9', '#e8dfd0', '#faf5ea'],
      prop: 'none',
    },
    accessory: 'none',
  },
  {
    key: 'amb_14_child',
    design: {
      id: 'kite_child',
      isChild: true,
      skin: SKIN_LIGHT,
      hair: HAIR_BLACK,
      hairStyle: 'spiky_kid',
      hat: 'none',
      hatRamp: HAT_NON_LA,
      hatBandRamp: BAND_RED,
      shirtRamp: ['#632e1a', '#944728', '#c9653a', '#e8885a', '#ffb48a'],
      pantsRamp: ['#213854', '#31547d', '#4573a8', '#6494cc', '#8ebaf0'],
      shoesRamp: SHOES_WHITE,
      accentRamp: BAND_RED,
      prop: 'none',
      shortsOrRolled: true,
    },
    accessory: 'cap',
    accessoryColor: '#f0b840',
  },
];

function toScreenDir(vx: number, vz: number, cameraYaw: number): SpriteDirection {
  const cos = Math.cos(cameraYaw);
  const sin = Math.sin(cameraYaw);
  const screenRight = vx * cos - vz * sin;
  const screenDown = vx * sin + vz * cos;
  if (Math.abs(screenRight) > Math.abs(screenDown) * 1.15) {
    return screenRight >= 0 ? 'right' : 'left';
  }
  return screenDown >= 0 ? 'down' : 'up';
}

function makeDogTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 12;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (let f = 0; f < 2; f++) {
    const ox = f * 16;
    ctx.fillStyle = '#332217';
    ctx.fillRect(ox + 3, 4, 9, 5);
    ctx.fillRect(ox + 10, 2, 4, 4);
    ctx.fillStyle = '#d6a468';
    ctx.fillRect(ox + 4, 5, 7, 3);
    ctx.fillRect(ox + 11, 3, 2, 2);
    ctx.fillStyle = '#b5824a';
    ctx.fillRect(ox + 2, f === 0 ? 3 : 4, 2, 2);
    ctx.fillStyle = '#8c5a32';
    ctx.fillRect(ox + 10, 3, 1, 2);
    ctx.fillStyle = '#cf3c3c';
    ctx.fillRect(ox + 10, 5, 1, 2);
    ctx.fillStyle = '#332217';
    if (f === 0) {
      ctx.fillRect(ox + 4, 9, 2, 3);
      ctx.fillRect(ox + 9, 9, 2, 3);
    } else {
      ctx.fillRect(ox + 5, 9, 2, 3);
      ctx.fillRect(ox + 8, 9, 2, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(0.5, 1);
  tex.needsUpdate = true;
  return tex;
}

function buildPushcartGroup(geos: THREE.BufferGeometry[], mats: THREE.Material[]): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const wheel = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 8);
  wheel.rotateZ(Math.PI / 2);
  geos.push(box, wheel);

  const metalMat = new THREE.MeshLambertMaterial({ color: '#c4cdd4' });
  const bodyMat = new THREE.MeshLambertMaterial({ color: '#2b6f99' });
  const roofMat = new THREE.MeshLambertMaterial({ color: '#d9534f' });
  const glassMat = new THREE.MeshLambertMaterial({ color: '#a8d1e8', transparent: true, opacity: 0.72 });
  const tireMat = new THREE.MeshLambertMaterial({ color: '#252a30' });
  mats.push(metalMat, bodyMat, roofMat, glassMat, tireMat);

  const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(box, m);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    g.add(mesh);
  };
  add(0.68, 0.56, 1.02, 0, 0.48, 0, bodyMat);
  add(0.64, 0.42, 0.92, 0, 0.98, 0, glassMat);
  add(0.76, 0.08, 1.12, 0, 1.46, 0, roofMat);
  add(0.04, 0.44, 0.04, -0.32, 1.24, -0.44, metalMat);
  add(0.04, 0.44, 0.04, 0.32, 1.24, -0.44, metalMat);
  add(0.04, 0.44, 0.04, -0.32, 1.24, 0.44, metalMat);
  add(0.04, 0.44, 0.04, 0.32, 1.24, 0.44, metalMat);
  add(0.58, 0.04, 0.04, 0, 0.92, -0.64, metalMat);
  for (const sx of [-0.36, 0.36]) {
    for (const sz of [-0.32, 0.32]) {
      const w = new THREE.Mesh(wheel, tireMat);
      w.position.set(sx, 0.18, sz);
      g.add(w);
    }
  }
  return g;
}

function buildPushedBikeGroup(geos: THREE.BufferGeometry[], mats: THREE.Material[]): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const wheel = new THREE.CylinderGeometry(0.28, 0.28, 0.05, 8);
  wheel.rotateZ(Math.PI / 2);
  geos.push(box, wheel);

  const frameMat = new THREE.MeshLambertMaterial({ color: '#42877d' });
  const chromeMat = new THREE.MeshLambertMaterial({ color: '#cfd6dc' });
  const tireMat = new THREE.MeshLambertMaterial({ color: '#242930' });
  const basketMat = new THREE.MeshLambertMaterial({ color: '#b58d59' });
  mats.push(frameMat, chromeMat, tireMat, basketMat);

  const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(box, m);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    g.add(mesh);
  };
  const wf = new THREE.Mesh(wheel, tireMat);
  wf.position.set(0, 0.28, 0.48);
  const wr = new THREE.Mesh(wheel, tireMat);
  wr.position.set(0, 0.28, -0.48);
  g.add(wf, wr);
  add(0.04, 0.04, 0.86, 0, 0.5, 0, frameMat);
  add(0.04, 0.42, 0.04, 0, 0.48, -0.14, frameMat);
  add(0.04, 0.54, 0.04, 0, 0.62, 0.42, frameMat);
  add(0.46, 0.035, 0.04, 0, 0.89, 0.38, chromeMat);
  add(0.24, 0.16, 0.18, 0, 0.76, 0.52, basketMat);
  return g;
}

type PedMode =
  | 'promenade'
  | 'sidewalk_boulevard'
  | 'cross_avenue'
  | 'cross_coastal'
  | 'group_idle'
  | 'bench_sit';

interface AmbientPed {
  group: THREE.Group;
  spriteMesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  texture: THREE.CanvasTexture;
  cols: number;
  mode: PedMode;
  x: number;
  z: number;
  baseY: number;
  axisPos: number;
  fixedOffset: number;
  minPos: number;
  maxPos: number;
  dir: -1 | 1;
  speed: number;
  isJogger: boolean;
  isChild: boolean;
  pauseTimer: number;
  pauseCooldown: number;
  pauseLookX: number;
  pauseLookZ: number;
  facingX: number;
  facingZ: number;
  animTime: number;
  phase: number;
  lowKeep: boolean;
  eveningOnly: boolean;
  partnerIndex: number;
  partnerSideOffset: number;
  extraProp?: {
    kind: 'dog' | 'cart' | 'bike';
    obj: THREE.Object3D;
    dogTex?: THREE.CanvasTexture;
  };
}

export interface ObstaclePoint {
  x: number;
  z: number;
  r: number;
}

export interface AmbientPeopleRig {
  group: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    cameraYaw: number,
    quality: QualityLevel,
    nightFactor: number,
    signalState: SignalState,
    outlineBoost: number,
  ) => void;
  dispose: () => void;
}

const SPRITE_W = 1.34;
const SPRITE_H = 2.02;

/**
 * Pooled, non-colliding layered 32x48 pixel-art background pedestrians across
 * My Khe beach promenade, coastal sidewalks, boulevard crosswalks & benches.
 * Same world height and shading style as interactable NPCs, with NO name tag,
 * NO interaction prompt, and NO `!` marker.
 */
export function buildAmbientPeopleRig(
  boulevardHalfWidth: number,
  curveOffsetFn: (x: number) => number,
  extraObstacles: ObstaclePoint[] = [],
): AmbientPeopleRig {
  const rng = mulberry32(430511);
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const spriteGeo = new THREE.PlaneGeometry(SPRITE_W, SPRITE_H);
  spriteGeo.translate(0, SPRITE_H * 0.5, 0);
  geos.push(spriteGeo);

  const shadowGeo = new THREE.CircleGeometry(0.46, 12);
  shadowGeo.rotateX(-Math.PI / 2);
  geos.push(shadowGeo);

  const shadowMat = new THREE.MeshBasicMaterial({
    color: '#0e1726',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  mats.push(shadowMat);

  // Monument, garden beds, signal poles & lamp posts to steer smoothly around
  const obstacles: ObstaclePoint[] = [
    { x: 0, z: -13.0, r: 3.65 },
    { x: -18.3, z: -11.7, r: 2.8 },
    { x: 18.3, z: -11.7, r: 2.8 },
    { x: -boulevardHalfWidth - 1.1, z: -33.2, r: 0.95 },
    { x: boulevardHalfWidth + 1.1, z: -33.2, r: 0.95 },
    { x: -20.5, z: -16.8, r: 0.95 },
    { x: 20.5, z: -16.8, r: 0.95 },
    ...extraObstacles,
  ];

  for (let lx = -96; lx <= 96; lx += 16) {
    obstacles.push({ x: lx, z: -15.4 + curveOffsetFn(lx), r: 0.85 });
  }
  for (let lz = -44; lz >= -130; lz -= 18) {
    obstacles.push({ x: -(boulevardHalfWidth + 0.65), z: lz, r: 0.78 });
    obstacles.push({ x: boulevardHalfWidth + 0.65, z: lz, r: 0.78 });
  }

  const peds: AmbientPed[] = [];

  function spawnPed(opts: {
    lookIdx: number;
    mode: PedMode;
    axisPos: number;
    fixedOffset: number;
    minPos: number;
    maxPos: number;
    dir: -1 | 1;
    speed: number;
    baseY: number;
    isJogger?: boolean;
    lowKeep: boolean;
    eveningOnly?: boolean;
    partnerIndex?: number;
    partnerSideOffset?: number;
    extraProp?: 'dog' | 'cart' | 'bike';
    facingX?: number;
    facingZ?: number;
  }): number {
    const look = AMBIENT_LOOKS[opts.lookIdx % AMBIENT_LOOKS.length];
    const overlay = makeAccessoryOverlay(look.accessory, look.accessoryColor);
    const sheet = createCustomCharacterSpriteSheet(look.key, look.design, overlay);
    texs.push(sheet.texture);

    const mat = new THREE.MeshStandardMaterial({
      map: sheet.texture,
      alphaTest: 0.5,
      transparent: false,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
      emissive: new THREE.Color('#283344'),
      emissiveIntensity: 0,
    });
    mats.push(mat);

    const pedGroup = new THREE.Group();
    const spriteMesh = new THREE.Mesh(spriteGeo, mat);
    spriteMesh.castShadow = false;
    spriteMesh.receiveShadow = false;
    const isChild = Boolean(look.design.isChild);
    if (isChild) spriteMesh.scale.set(0.84, 0.82, 1);
    pedGroup.add(spriteMesh);

    const sh = new THREE.Mesh(shadowGeo, shadowMat);
    sh.position.y = 0.02;
    if (isChild) sh.scale.setScalar(0.75);
    pedGroup.add(sh);

    let extraPropObj: AmbientPed['extraProp'];
    if (opts.extraProp === 'dog') {
      const dogTex = makeDogTexture();
      texs.push(dogTex);
      const dogGeo = new THREE.PlaneGeometry(0.72, 0.54);
      dogGeo.translate(0, 0.27, 0);
      geos.push(dogGeo);
      const dogMat = new THREE.MeshStandardMaterial({
        map: dogTex,
        alphaTest: 0.45,
        roughness: 0.9,
        side: THREE.DoubleSide,
      });
      mats.push(dogMat);
      const dogMesh = new THREE.Mesh(dogGeo, dogMat);
      group.add(dogMesh);
      extraPropObj = { kind: 'dog', obj: dogMesh, dogTex };
    } else if (opts.extraProp === 'cart') {
      const cart = buildPushcartGroup(geos, mats);
      group.add(cart);
      extraPropObj = { kind: 'cart', obj: cart };
    } else if (opts.extraProp === 'bike') {
      const bike = buildPushedBikeGroup(geos, mats);
      group.add(bike);
      extraPropObj = { kind: 'bike', obj: bike };
    }

    group.add(pedGroup);
    const idx = peds.length;
    peds.push({
      group: pedGroup,
      spriteMesh,
      material: mat,
      texture: sheet.texture,
      cols: sheet.cols,
      mode: opts.mode,
      x: 0,
      z: 0,
      baseY: opts.baseY,
      axisPos: opts.axisPos,
      fixedOffset: opts.fixedOffset,
      minPos: opts.minPos,
      maxPos: opts.maxPos,
      dir: opts.dir,
      speed: opts.speed,
      isJogger: Boolean(opts.isJogger),
      isChild,
      pauseTimer: 0,
      pauseCooldown: 6 + rng() * 14,
      pauseLookX: 0,
      pauseLookZ: 1,
      facingX: opts.facingX ?? opts.dir,
      facingZ: opts.facingZ ?? 0,
      animTime: rng() * 6,
      phase: rng() * Math.PI * 2,
      lowKeep: opts.lowKeep,
      eveningOnly: Boolean(opts.eveningOnly),
      partnerIndex: opts.partnerIndex ?? -1,
      partnerSideOffset: opts.partnerSideOffset ?? 0,
      extraProp: extraPropObj,
    });
    return idx;
  }

  // 1. Beach promenade & coastal sidewalk strollers, joggers, dog walker, cyclist pushing bike
  for (let i = 0; i < 8; i++) {
    const dir: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const isJog = i === 1 || i === 5;
    const lookIdx = isJog ? (i === 1 ? 4 : 5) : (i * 3) % 12;
    spawnPed({
      lookIdx,
      mode: 'promenade',
      axisPos: -76 + i * 21 + (rng() - 0.5) * 6,
      fixedOffset: -16.8 + (i % 3) * 0.65,
      minPos: -92,
      maxPos: 92,
      dir,
      speed: isJog ? 2.95 + rng() * 0.45 : 1.15 + rng() * 0.45,
      baseY: 0.34,
      isJogger: isJog,
      lowKeep: i < 4,
      eveningOnly: i >= 6,
      extraProp: i === 2 ? 'dog' : i === 4 ? 'bike' : undefined,
    });
  }

  // Street vendor pushing a cart
  spawnPed({
    lookIdx: 12,
    mode: 'promenade',
    axisPos: -38,
    fixedOffset: -16.2,
    minPos: -82,
    maxPos: -24,
    dir: 1,
    speed: 0.85,
    baseY: 0.34,
    lowKeep: true,
    extraProp: 'cart',
  });

  // Couple walking together
  const coupleLead = spawnPed({
    lookIdx: 0,
    mode: 'promenade',
    axisPos: 34,
    fixedOffset: -16.9,
    minPos: 12,
    maxPos: 86,
    dir: -1,
    speed: 1.05,
    baseY: 0.34,
    lowKeep: true,
  });
  spawnPed({
    lookIdx: 3,
    mode: 'promenade',
    axisPos: 34,
    fixedOffset: -16.1,
    minPos: 12,
    maxPos: 86,
    dir: -1,
    speed: 1.05,
    baseY: 0.34,
    lowKeep: true,
    partnerIndex: coupleLead,
    partnerSideOffset: 0.78,
  });

  // Parent & child strolling together
  const parentLead = spawnPed({
    lookIdx: 6,
    mode: 'promenade',
    axisPos: -52,
    fixedOffset: -16.6,
    minPos: -88,
    maxPos: -10,
    dir: 1,
    speed: 0.98,
    baseY: 0.34,
    lowKeep: true,
  });
  spawnPed({
    lookIdx: 13,
    mode: 'promenade',
    axisPos: -52,
    fixedOffset: -15.85,
    minPos: -88,
    maxPos: -10,
    dir: 1,
    speed: 0.98,
    baseY: 0.34,
    lowKeep: true,
    partnerIndex: parentLead,
    partnerSideOffset: 0.72,
  });

  // 2. Inland avenue crosswalk pedestrians (z ≈ -35.8)
  for (let i = 0; i < 6; i++) {
    const dir: -1 | 1 = i % 2 === 0 ? 1 : -1;
    spawnPed({
      lookIdx: (i * 2 + 1) % 12,
      mode: 'cross_avenue',
      axisPos: dir === 1 ? -boulevardHalfWidth - 1.5 : boulevardHalfWidth + 1.5,
      fixedOffset: -35.8 + (i - 2.5) * 0.45,
      minPos: -boulevardHalfWidth - 1.5,
      maxPos: boulevardHalfWidth + 1.5,
      dir,
      speed: 1.55 + rng() * 0.45,
      baseY: 0.38,
      lowKeep: i < 3,
      eveningOnly: i >= 5,
    });
  }

  // 3. Coastal road crosswalk pedestrians (west x = -22.5, east x = 22.5)
  for (let i = 0; i < 4; i++) {
    const dir: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const cwX = i < 2 ? -22.5 : 22.5;
    spawnPed({
      lookIdx: (i * 3 + 4) % 12,
      mode: 'cross_coastal',
      axisPos: dir === 1 ? -33.4 : -17.4,
      fixedOffset: cwX + (i % 2 === 0 ? -0.52 : 0.52),
      minPos: -33.4,
      maxPos: -17.4,
      dir,
      speed: 1.5 + rng() * 0.4,
      baseY: 0.33,
      lowKeep: i < 2,
    });
  }

  // 4. Inland boulevard wide outer sidewalk walkers & joggers (well clear of lamp posts)
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 && i < 6 ? -1 : 1;
    const dir: -1 | 1 = i < 3 ? -1 : 1;
    const isJog = i === 0 || i === 3;
    spawnPed({
      lookIdx: isJog ? (i === 0 ? 4 : 5) : (i * 2 + 7) % 12,
      mode: 'sidewalk_boulevard',
      axisPos: -44 - (i * 14) % 75,
      fixedOffset: side * (boulevardHalfWidth + 1.85),
      minPos: -128,
      maxPos: -39,
      dir,
      speed: isJog ? 2.85 + rng() * 0.4 : 1.15 + rng() * 0.4,
      baseY: 0.42,
      isJogger: isJog,
      lowKeep: i < 4,
      eveningOnly: i === 4 || i === 5,
    });
  }

  // 5. Small chatting groups
  const groupSpots: Array<{ x: number; z: number; low: boolean; eve?: boolean }> = [
    { x: -13.5, z: -15.2, low: true },
    { x: 14.5, z: -15.0, low: false, eve: true },
    { x: -30.0, z: -16.2, low: false },
  ];
  for (let gIdx = 0; gIdx < groupSpots.length; gIdx++) {
    const sp = groupSpots[gIdx];
    const cz = sp.z + curveOffsetFn(sp.x);
    spawnPed({
      lookIdx: (gIdx * 4 + 2) % 12,
      mode: 'group_idle',
      axisPos: sp.x - 0.55,
      fixedOffset: cz,
      minPos: sp.x - 0.55,
      maxPos: sp.x - 0.55,
      dir: 1,
      speed: 0,
      baseY: 0.34,
      lowKeep: sp.low,
      eveningOnly: sp.eve,
      facingX: 1,
      facingZ: 0.15,
    });
    spawnPed({
      lookIdx: (gIdx * 4 + 9) % 12,
      mode: 'group_idle',
      axisPos: sp.x + 0.55,
      fixedOffset: cz + 0.12,
      minPos: sp.x + 0.55,
      maxPos: sp.x + 0.55,
      dir: -1,
      speed: 0,
      baseY: 0.34,
      lowKeep: sp.low,
      eveningOnly: sp.eve,
      facingX: -1,
      facingZ: -0.1,
    });
  }

  // 6. Bench sitters facing the sea (+Z)
  const benchSpots: Array<{ x: number; z: number; look: number; low: boolean }> = [
    { x: -10.4, z: -14.8, look: 8, low: true },
    { x: 10.6, z: -14.8, look: 11, low: false },
    { x: 28.0, z: -15.7, look: 9, low: false },
  ];
  for (const b of benchSpots) {
    spawnPed({
      lookIdx: b.look,
      mode: 'bench_sit',
      axisPos: b.x,
      fixedOffset: b.z + curveOffsetFn(b.x),
      minPos: b.x,
      maxPos: b.x,
      dir: 1,
      speed: 0,
      baseY: 0.24,
      lowKeep: b.low,
      facingX: 0,
      facingZ: 1,
    });
  }

  return {
    group,
    update: (dt, elapsed, cameraYaw, quality, nightFactor, signalState, outlineBoost) => {
      const clampedDt = Math.min(dt, 0.05);
      const isLow = quality === 'low';
      const isEvening = nightFactor > 0.18;
      const emissiveAmt = outlineBoost * 0.24 + nightFactor * 0.12;

      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        const active = (!isLow || p.lowKeep) && (!p.eveningOnly || isEvening);
        p.group.visible = active;
        if (p.extraProp) p.extraProp.obj.visible = active;
        if (!active) continue;

        let moving = false;
        let vx = 0;
        let vz = 0;

        if (p.partnerIndex >= 0) {
          const lead = peds[p.partnerIndex];
          moving = lead.pauseTimer <= 0 && lead.speed > 0;
          p.axisPos = lead.axisPos - lead.dir * 0.18;
          p.x = lead.x - lead.dir * 0.18;
          p.z = lead.z + p.partnerSideOffset;
          vx = lead.facingX;
          vz = lead.facingZ;
          p.facingX = lead.facingX;
          p.facingZ = lead.facingZ;
        } else if (p.mode === 'promenade') {
          if (p.pauseTimer > 0) {
            p.pauseTimer -= clampedDt;
            moving = false;
            p.facingX = p.pauseLookX;
            p.facingZ = p.pauseLookZ;
          } else {
            moving = true;
            p.axisPos += p.dir * p.speed * clampedDt;
            if (p.axisPos >= p.maxPos) {
              p.axisPos = p.maxPos;
              p.dir = -1;
            } else if (p.axisPos <= p.minPos) {
              p.axisPos = p.minPos;
              p.dir = 1;
            }
            p.pauseCooldown -= clampedDt;
            if (!p.isJogger && !p.extraProp && p.pauseCooldown <= 0) {
              p.pauseTimer = 2.4 + ((p.phase * 1.7) % 3.2);
              p.pauseCooldown = 14 + ((p.phase * 4.3) % 14);
              p.pauseLookX = 0;
              p.pauseLookZ = Math.sin(elapsed + p.phase) > -0.35 ? 1 : -1;
            }
            vx = p.dir * p.speed;
            vz = 0;
            p.facingX = p.dir;
            p.facingZ = 0;
          }
          p.x = p.axisPos;
          p.z = p.fixedOffset + curveOffsetFn(p.x);
        } else if (p.mode === 'sidewalk_boulevard') {
          if (p.pauseTimer > 0) {
            p.pauseTimer -= clampedDt;
            moving = false;
            p.facingX = p.pauseLookX;
            p.facingZ = p.pauseLookZ;
          } else {
            moving = true;
            p.axisPos += p.dir * p.speed * clampedDt;
            if (p.axisPos >= p.maxPos) {
              p.axisPos = p.maxPos;
              p.dir = -1;
            } else if (p.axisPos <= p.minPos) {
              p.axisPos = p.minPos;
              p.dir = 1;
            }
            p.pauseCooldown -= clampedDt;
            if (!p.isJogger && p.pauseCooldown <= 0) {
              p.pauseTimer = 2.0 + ((p.phase * 1.3) % 2.5);
              p.pauseCooldown = 16 + ((p.phase * 3.7) % 12);
              p.pauseLookX = p.fixedOffset < 0 ? -1 : 1;
              p.pauseLookZ = 0;
            }
            vx = 0;
            vz = p.dir * p.speed;
            p.facingX = 0;
            p.facingZ = p.dir;
          }
          p.x = p.fixedOffset;
          p.z = p.axisPos;
        } else if (p.mode === 'cross_avenue') {
          const crossing = p.axisPos > p.minPos && p.axisPos < p.maxPos;
          const crossingTime = (p.maxPos - p.minPos) / p.speed + 0.75;
          moving = crossing || (signalState.pedCrossAvenue && signalState.secondsRemaining >= crossingTime);
          if (moving) {
            p.axisPos += p.dir * p.speed * clampedDt;
            if (p.axisPos >= p.maxPos) {
              p.axisPos = p.maxPos;
              p.dir = -1;
            } else if (p.axisPos <= p.minPos) {
              p.axisPos = p.minPos;
              p.dir = 1;
            }
            p.facingX = p.dir;
            p.facingZ = 0;
          } else {
            const peek = Math.sin(elapsed * 1.5 + p.phase);
            if (peek > 0.65) {
              p.facingX = 0;
              p.facingZ = -1;
            } else if (peek < -0.65) {
              p.facingX = 0;
              p.facingZ = 1;
            } else {
              p.facingX = p.dir;
              p.facingZ = 0;
            }
          }
          p.x = p.axisPos;
          p.z = p.fixedOffset;
        } else if (p.mode === 'cross_coastal') {
          const crossing = p.axisPos > p.minPos && p.axisPos < p.maxPos;
          const crossingTime = (p.maxPos - p.minPos) / p.speed + 0.75;
          moving = crossing || (signalState.pedCrossCoastal && signalState.secondsRemaining >= crossingTime);
          if (moving) {
            p.axisPos += p.dir * p.speed * clampedDt;
            if (p.axisPos >= p.maxPos) {
              p.axisPos = p.maxPos;
              p.dir = -1;
            } else if (p.axisPos <= p.minPos) {
              p.axisPos = p.minPos;
              p.dir = 1;
            }
            p.facingX = 0;
            p.facingZ = p.dir;
          } else {
            const peek = Math.sin(elapsed * 1.45 + p.phase);
            if (peek > 0.65) {
              p.facingX = 1;
              p.facingZ = 0;
            } else if (peek < -0.65) {
              p.facingX = -1;
              p.facingZ = 0;
            } else {
              p.facingX = 0;
              p.facingZ = p.dir;
            }
          }
          p.x = p.fixedOffset;
          p.z = p.axisPos;
        } else {
          moving = false;
          p.x = p.axisPos;
          p.z = p.fixedOffset;
        }

        // Smooth avoidance around monument, garden beds, signal poles & lamp posts
        if (p.mode === 'promenade' || p.mode === 'sidewalk_boulevard') {
          for (let o = 0; o < obstacles.length; o++) {
            const ob = obstacles[o];
            const dx = p.x - ob.x;
            const dz = p.z - ob.z;
            const distSq = dx * dx + dz * dz;
            const minR = ob.r + 0.35;
            if (distSq < minR * minR && distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              const push = minR - dist;
              if (p.mode === 'promenade') {
                p.z += (dz >= 0 ? 1 : -1) * push;
              } else {
                p.x += (dx >= 0 ? 1 : -1) * push;
              }
            }
          }
        }

        // Gentle separation between nearby pedestrians
        if (moving && p.partnerIndex < 0) {
          for (let j = 0; j < peds.length; j++) {
            if (i === j || peds[j].partnerIndex === i) continue;
            const other = peds[j];
            if (!other.group.visible) continue;
            const dx = p.x - other.x;
            const dz = p.z - other.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < 0.72 * 0.72 && dSq > 0.001) {
              const d = Math.sqrt(dSq);
              const push = (0.72 - d) * 0.45;
              p.x += (dx / d) * push;
              p.z += (dz / d) * push;
            }
          }
        }

        const bob =
          moving && p.isJogger ? Math.abs(Math.sin(elapsed * 10.5 + p.phase)) * 0.06 : 0;
        p.group.position.set(p.x, p.baseY + bob, p.z);
        p.spriteMesh.rotation.y = cameraYaw;
        p.material.emissiveIntensity = emissiveAmt;

        const screenDir = toScreenDir(
          moving ? (vx !== 0 || vz !== 0 ? vx : p.facingX) : p.facingX,
          moving ? (vx !== 0 || vz !== 0 ? vz : p.facingZ) : p.facingZ,
          cameraYaw,
        );
        if (moving) {
          const fps = p.isJogger ? 11.5 : p.isChild ? 8.5 : 7.2;
          p.animTime += clampedDt * fps;
          const col = 4 + (Math.floor(p.animTime) % 6);
          setSpriteCell(p.texture, screenDir, col, p.cols, 4);
        } else {
          p.animTime += clampedDt * 2.4;
          const col = Math.floor(p.animTime) % 4;
          setSpriteCell(p.texture, screenDir, col, p.cols, 4);
        }

        if (p.extraProp) {
          const moveYaw = Math.atan2(p.facingX, p.facingZ);
          if (p.extraProp.kind === 'dog') {
            const dog = p.extraProp.obj;
            dog.position.set(p.x + p.dir * 0.85, p.baseY, p.z + 0.32);
            dog.rotation.y = cameraYaw;
            dog.scale.x = p.dir >= 0 ? 1 : -1;
            if (p.extraProp.dogTex) {
              const df = moving ? Math.floor(elapsed * 7 + p.phase) % 2 : 0;
              p.extraProp.dogTex.offset.x = df * 0.5;
            }
          } else if (p.extraProp.kind === 'cart') {
            p.extraProp.obj.position.set(p.x + p.dir * 0.98, p.baseY, p.z);
            p.extraProp.obj.rotation.y = moveYaw;
          } else if (p.extraProp.kind === 'bike') {
            p.extraProp.obj.position.set(p.x + p.dir * 0.15, p.baseY, p.z + 0.52);
            p.extraProp.obj.rotation.y = moveYaw;
          }
        }
      }
    },
    dispose: () => {
      disposeOwnedMeshes(group, geos, mats);
      for (const t of texs) t.dispose();
    },
  };
}
