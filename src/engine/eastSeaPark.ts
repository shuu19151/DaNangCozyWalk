import * as THREE from 'three';
import { registerBuilding, reserveArea } from './buildings/placement';
import { buildingHeight, FLOOR_HEIGHT, WINDOW_HEIGHT, WINDOW_WIDTH } from './buildings/scale';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import type { ColliderAABB, RegionBounds } from '../types/game';
import { hash2 } from './math';
import { BUILDINGS_ENABLED } from './buildings/toggle';
import { roadSignTexture } from './street/signs';
import {
  applyGrassWorldUVs,
  createGrassMaterial,
  createShrubKit,
  GRASS_TILE_METERS,
  type ShrubMount,
} from './foliage';
import type { ProceduralTextureSet } from './textures';

/** Avenue towers and coastal hotels of the park; shared by the builder and the early footprint registration. */
export function eastSeaParkTowers(curveOffset: (x: number) => number) {
  if (!BUILDINGS_ENABLED) return [];
  const hotelTowers = EAST_SEA_PARK.coastalHotels.map((hotel) => ({
    ...hotel,
    z: curveOffset(hotel.x) - hotel.setback,
    isAvenueTower: false,
    featureLobby: false,
  }));
  const plazaTowers = EAST_SEA_PARK.towers.map((tower, index) => ({
    ...tower,
    x: index === 0 ? -46 : tower.x,
    z: index === 0 ? tower.z - 12 : tower.z,
    floors: index === 0 ? 15 : tower.floors,
    featureLobby: index === 0,
    bays: tower.width < 17 ? 5 : 7,
    balcony: tower.width < 17 ? 0.16 : 0.46,
    isAvenueTower: true,
  }));
  return [...plazaTowers, ...hotelTowers];
}

const towerFootprintId = (t: { isAvenueTower: boolean; x: number; z: number }) =>
  `esp-${t.isAvenueTower ? 'tower' : 'hotel'}-${t.x}-${Math.round(t.z)}`;

/** Register tower footprints before anything that places buildings around them (mid-ground lots, far houses). */
export function registerEastSeaParkFootprints(curveOffset: (x: number) => number) {
  for (const t of eastSeaParkTowers(curveOffset)) {
    registerBuilding({ id: towerFootprintId(t), layer: 'tower', x: t.x, z: t.z, w: t.width + 1.9, d: t.depth + 1.8 });
  }
}

export function buildEastSeaPark(
  root: THREE.Group,
  bounds: RegionBounds,
  textures: ProceduralTextureSet,
  curveOffset: (x: number) => number,
  windowGlow: THREE.MeshStandardMaterial,
  trackGeo: (geometry: THREE.BufferGeometry) => THREE.BufferGeometry,
  trackMat: (material: THREE.MeshStandardMaterial) => THREE.Material,
): ColliderAABB[] {
  const { halfWidth, rearZ } = EAST_SEA_PARK;
  const beachEdge = bounds.promenadeZEnd;
  const depth = beachEdge - rearZ;
  const centerZ = (beachEdge + rearZ) / 2;
  const stone = trackMat(new THREE.MeshStandardMaterial({ color: '#efcfac', roughness: 0.9 }));
  const concrete = trackMat(new THREE.MeshStandardMaterial({ color: '#c1bcac', roughness: 0.78 }));
  const paving = trackMat(new THREE.MeshStandardMaterial({
    map: textures.plazaStone,
    roughness: 0.92,
  }));

  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }

  const pavingY = 0.246;
  const pavingThickness = 0.016;
  box(halfWidth * 2, 0.06, depth, 0, 0.216, centerZ, stone);
  box(halfWidth * 2 - 1.1, pavingThickness, depth - 1.1, 0, pavingY, centerZ, paving);
  for (const x of [-7.2, 7.2]) {
    box(0.11, 0.015, depth - 1.1, x, 0.251, centerZ, stone);
  }
  box(24, 0.14, 0.56, 0, 0.166, beachEdge + 0.37, stone);
  box(23.5, 0.09, 0.46, 0, 0.117, beachEdge + 0.83, stone);

  const gardenSoil = createGrassMaterial(textures.grassTile, trackMat, 'planter');
  const gardenSoilGeo = trackGeo(new THREE.BoxGeometry(1.13, 0.04, 3.0));
  applyGrassWorldUVs(gardenSoilGeo, GRASS_TILE_METERS);
  const gardens: ColliderAABB[] = [];
  const shrubMounts: ShrubMount[] = [];
  const blossomPalette = ['#f0c45a', '#e0785a', '#f5efe2'] as const;
  const leafTints = ['#ffffff', '#eef5e4', '#e3eed9'] as const;
  for (const [bedIdx, x] of ([-18.3, 18.3] as const).entries()) {
    const z = -11.7;
    box(1.3, 0.14, 3.2, x, 0.30, z, stone);
    const soilMesh = new THREE.Mesh(gardenSoilGeo, gardenSoil);
    soilMesh.position.set(x, 0.38, z);
    soilMesh.receiveShadow = true;
    root.add(soilMesh);
    for (const [slotIdx, dz] of ([-1.0, 0, 0.92] as const).entries()) {
      const idx = bedIdx * 3 + slotIdx;
      const isCenter = slotIdx === 1;
      shrubMounts.push({
        x: x + dz * 0.11,
        z: z + dz,
        ground: 0.39,
        yaw: idx * 1.37 + 0.4,
        scaleX: isCenter ? 1.05 : 0.92,
        scaleY: isCenter ? 0.96 : 0.84 + Math.abs(dz) * 0.16,
        scaleZ: isCenter ? 0.95 : 0.86,
        leafTint: leafTints[idx % leafTints.length],
        blossomTint: blossomPalette[idx % blossomPalette.length],
      });
    }
    gardens.push({
      id: `east-sea-park-garden-${x}`, tag: 'prop',
      minX: x - 0.65, maxX: x + 0.65, minZ: z - 1.6, maxZ: z + 1.6,
    });
  }
  createShrubKit(
    textures.shrubLeaf,
    textures.shrubBlossom,
    trackGeo,
    trackMat,
    { castShadow: true, receiveShadow: true, cardCount: 6 },
  ).build(root, shrubMounts);

  const monumentCollider = buildAuCoMonument(root, pavingY + pavingThickness / 2, trackGeo, trackMat);

  const awning = trackMat(new THREE.MeshStandardMaterial({ color: '#397f7b', roughness: 0.82 }));
  const windows = trackMat(new THREE.MeshStandardMaterial({ color: '#425966', roughness: 0.67 }));
  reserveArea('east-sea-park-plaza', 'plaza', 0, centerZ, halfWidth * 2, depth);
  for (const { x, z, width, depth: blockDepth, floors, wall } of EAST_SEA_PARK.boulevardBlocks) {
    registerBuilding({ id: `esp-block-${x}-${z}`, layer: 'frontage', x, z, w: width, d: blockDepth });
    const blockWall = trackMat(new THREE.MeshStandardMaterial({ color: wall, roughness: 0.87 }));
    const height = buildingHeight(floors);
    const streetSide = x > 0 ? -1 : 1;
    box(width, height, blockDepth, x, 0.24 + height / 2, z, blockWall);
    box(width + 0.18, 0.15, blockDepth + 0.18, x, 0.24 + height, z, concrete);
    box(0.75, 0.13, blockDepth * 0.84, x + streetSide * (width / 2 + 0.26), 2.75, z, awning);
    box(0.09, 2.2, blockDepth * 0.60, x + streetSide * width / 2, 1.4, z, windowGlow);
    for (let floor = 1; floor < floors; floor++) {
      for (const dz of [-0.27, 0.27]) {
        box(0.09, WINDOW_HEIGHT, WINDOW_WIDTH,
          x + streetSide * width / 2, 0.24 + buildingHeight(floor) + FLOOR_HEIGHT * 0.5, z + dz * blockDepth, windows);
      }
    }
  }

  const panelGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const panelMaterial = trackMat(new THREE.MeshStandardMaterial({
    roughness: 0.42,
    metalness: 0.08,
    emissive: '#294252',
    emissiveIntensity: 0.24,
  }));
  for (const { x, z, width, depth: towerDepth, floors, glass, bays, balcony, isAvenueTower, featureLobby } of eastSeaParkTowers(curveOffset)) {
    // Floor 0 is the taller storefront/lobby floor; floorBottom(f) is the slab level under floor f.
    const floorBottom = (f: number) => (f === 0 ? 0 : buildingHeight(f));
    const height = buildingHeight(floors);
    const baseY = 0.24;
    const glazing = trackMat(new THREE.MeshStandardMaterial({
      color: glass,
      roughness: 0.42,
      metalness: 0.12,
      emissive: glass,
      emissiveIntensity: 0.16,
    }));
    const topFloors = balcony > 0.3 ? 3 : 2;
    const setbackFloor = floors - topFloors;
    const shaftHeight = buildingHeight(setbackFloor);
    const crownScale = balcony > 0.3 ? 0.88 : 0.96;
    box(width, shaftHeight, towerDepth, x, baseY + shaftHeight / 2, z, concrete);
    box(width * crownScale, height - shaftHeight, towerDepth * crownScale,
      x, baseY + (height + shaftHeight) / 2, z, concrete);
    box(width + 1.9, 0.28, towerDepth + 1.8, x, baseY + 0.14, z, stone);
    box(width + 1.6, floorBottom(2), towerDepth + 1.4, x, baseY + floorBottom(2) / 2, z, glazing);
    if (featureLobby) {
      const lobby = trackMat(new THREE.MeshStandardMaterial({
        color: '#b58e58', emissive: '#8c5b2c', emissiveIntensity: 0.55, roughness: 0.34,
      }));
      box(4.8, 1.9, 0.10, x, baseY + 1.18, z + towerDepth / 2 + 0.75, lobby);
      box(width * 0.48, 0.65, towerDepth * 0.43, x, baseY + height + 0.85, z, concrete);
      const plaque = trackMat(new THREE.MeshStandardMaterial({ map: roadSignTexture(['BIỂN ĐÔNG'], '#344b54') }));
      box(3.5, 0.48, 0.09, x, baseY + 2.65, z + towerDepth / 2 + 0.77, plaque);
    }

    for (const offset of [-0.42, -0.14, 0.14, 0.42]) {
      box(0.29, floorBottom(2), towerDepth + 1.54,
        x + width * offset, baseY + floorBottom(2) / 2, z, concrete);
    }
    box(width + 1.65, 0.23, towerDepth + 1.5, x, baseY + floorBottom(2), z, concrete);
    box(width * 0.67, 1.1, towerDepth * 0.76, x, baseY + height + 0.55, z, concrete);
    const slabGeometry = trackGeo(new THREE.BoxGeometry(width + 2 * balcony, 0.24, towerDepth + 2 * balcony));
    const slabs = new THREE.InstancedMesh(slabGeometry, concrete, floors);
    const matrix = new THREE.Matrix4();
    for (let floor = 0; floor < floors; floor++) {
      const scale = floor >= setbackFloor ? crownScale : 1;
      matrix.makeScale(scale, 1, scale);
      matrix.setPosition(x, baseY + floorBottom(floor + 1), z);
      slabs.setMatrixAt(floor, matrix);
    }
    slabs.instanceMatrix.needsUpdate = true;
    root.add(slabs);

    const sideBays = Math.max(3, Math.round(bays * towerDepth / width));
    const totalPanels = (floors - 2) * 2 * (bays + sideBays);
    const panels = new THREE.InstancedMesh(panelGeo, panelMaterial, totalPanels);
    const litPanels = new THREE.InstancedMesh(panelGeo, windowGlow, totalPanels);
    let litCount = 0;
    const panel = new THREE.Object3D();
    const glassColor = new THREE.Color(glass);
    const alternateGlass = new THREE.Color('#b5c9d2');
    const tint = new THREE.Color();
    let index = 0;
    for (const face of [0, 1, 2, 3]) {
      const beachfrontFace = face % 2 === 0;
      const columns = beachfrontFace ? bays : sideBays;
      const span = beachfrontFace ? width : towerDepth;
      const sign = face < 2 ? 1 : -1;
      const bayWidth = span / columns;
      for (let floor = 2; floor < floors; floor++) {
        for (let bay = 0; bay < columns; bay++) {
          const scale = floor >= setbackFloor ? crownScale : 1;
          const along = ((bay + 0.5) * bayWidth - span / 2) * scale;
          const y = baseY + floorBottom(floor) + 0.48 * FLOOR_HEIGHT;
          panel.position.set(
            x + (beachfrontFace ? along : sign * (width * scale / 2 + 0.025)),
            y,
            z + (beachfrontFace ? sign * (towerDepth * scale / 2 + 0.025) : along),
          );
          panel.rotation.y = beachfrontFace ? 0 : Math.PI / 2;
          panel.scale.set(bayWidth * scale * (balcony > 0.3 ? 0.83 : 0.94), FLOOR_HEIGHT * 0.79, 0.08);
          panel.updateMatrix();
          const brightness = hash2(bay + face * columns, floor, x + 100);
          tint.copy(glassColor).lerp(alternateGlass, brightness * 0.42);
          if (brightness > 0.94) {
            litPanels.setMatrixAt(litCount++, panel.matrix);
          } else {
            panels.setMatrixAt(index, panel.matrix);
            panels.setColorAt(index++, tint);
          }
        }
      }
    }
    panels.count = index;
    litPanels.count = litCount;
    root.add(panels, litPanels);
  }

  return [...gardens, monumentCollider];
}


function buildAuCoMonument(
  root: THREE.Group,
  pavingTop: number,
  trackGeo: (geometry: THREE.BufferGeometry) => THREE.BufferGeometry,
  trackMat: (material: THREE.MeshStandardMaterial) => THREE.Material,
): ColliderAABB {
  // Mẹ Âu Cơ, with the egg facing the beach side of the square.
  const monumentZ = -13;
  const plinthWidth = 4.8;
  const plinthDepth = 2.8;
  const plinthHeight = 1.55;
  const granite = trackMat(new THREE.MeshStandardMaterial({ color: '#232326', roughness: 0.42 }));
  const whiteStone = trackMat(new THREE.MeshStandardMaterial({ color: '#efede5', roughness: 0.78 }));
  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(plinthWidth, plinthHeight, plinthDepth)), granite);
  plinth.position.set(0, pavingTop + plinthHeight / 2, monumentZ);
  plinth.receiveShadow = true;
  root.add(plinth);
  plinth.castShadow = true;

  const sculpture = new THREE.Group();
  sculpture.position.set(0, pavingTop + plinthHeight, monumentZ);
  root.add(sculpture);

  function addStonePart(geometry: THREE.BufferGeometry, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(geometry, whiteStone);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    sculpture.add(mesh);
    return mesh;
  }

  const sphere = trackGeo(new THREE.SphereGeometry(1, 24, 16));
  function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    const mesh = addStonePart(sphere, x, y, z);
    mesh.scale.set(rx, ry, rz);
    return mesh;
  }

  addStonePart(trackGeo(new RoundedBoxGeometry(1.62, 1.56, 1.35, 3, 0.45)), -1.05, 0.67, -0.29);
  addStonePart(trackGeo(new RoundedBoxGeometry(0.29, 0.49, 0.32, 3, 0.11)), -1.16, 1.56, -0.42);
  ellipsoid(-1.22, 1.88, -0.43, 0.29, 0.17, 0.22).rotation.z = -0.16;
  ellipsoid(-1.27, 1.03, 0.24, 0.50, 0.46, 0.41);
  ellipsoid(-0.53, 1.06, 0.20, 0.39, 0.38, 0.34);

  addStonePart(trackGeo(new RoundedBoxGeometry(1.42, 1.93, 1.43, 4, 0.43)), 1.01, 0.82, -0.12);
  ellipsoid(-0.15, 0.56, 0.49, 0.90, 0.59, 0.68).rotation.z = 0.22;

  return {
    id: 'east-sea-park-monument',
    tag: 'prop',
    minX: -plinthWidth / 2,
    maxX: plinthWidth / 2,
    minZ: monumentZ - plinthDepth / 2,
    maxZ: monumentZ + plinthDepth / 2,
  };
}
