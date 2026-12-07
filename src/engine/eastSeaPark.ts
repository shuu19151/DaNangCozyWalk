import * as THREE from 'three';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import type { ColliderAABB, RegionBounds } from '../types/game';
import { hash2 } from './math';
import type { ProceduralTextureSet } from './textures';

export function buildEastSeaPark(
  root: THREE.Group,
  bounds: RegionBounds,
  textures: ProceduralTextureSet,
  curveOffset: (x: number) => number,
  windowGlow: THREE.MeshStandardMaterial,
  trackGeo: (geometry: THREE.BufferGeometry) => THREE.BufferGeometry,
  trackMat: (material: THREE.MeshStandardMaterial) => THREE.Material,
): ColliderAABB[] {
  const { halfWidth, rearZ, towers } = EAST_SEA_PARK;
  const beachEdge = bounds.promenadeZEnd;
  const depth = beachEdge - rearZ;
  const centerZ = (beachEdge + rearZ) / 2;
  const stone = trackMat(new THREE.MeshStandardMaterial({ color: '#efcfac', roughness: 0.9 }));
  const plinth = trackMat(new THREE.MeshStandardMaterial({ color: '#495562', roughness: 0.8 }));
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

  box(halfWidth * 2, 0.06, depth, 0, 0.216, centerZ, stone);
  box(halfWidth * 2 - 1.1, 0.016, depth - 1.1, 0, 0.246, centerZ, paving);
  for (const x of [-7.2, 7.2]) {
    box(0.11, 0.015, depth - 1.1, x, 0.251, centerZ, stone);
  }
  box(24, 0.14, 0.56, 0, 0.166, beachEdge + 0.37, stone);
  box(23.5, 0.09, 0.46, 0, 0.117, beachEdge + 0.83, stone);

  const gardenSoil = trackMat(new THREE.MeshStandardMaterial({
    map: textures.grassTile, color: '#94a66f', roughness: 0.94,
  }));
  const shrubMaterial = trackMat(new THREE.MeshStandardMaterial({ color: '#537340', roughness: 0.96 }));
  const shrubShape = trackGeo(new THREE.IcosahedronGeometry(0.48, 1));
  const gardens: ColliderAABB[] = [];
  for (const x of [-18.3, 18.3]) {
    const z = -11.7;
    box(1.3, 0.14, 3.2, x, 0.30, z, stone);
    box(1.13, 0.04, 3.00, x, 0.38, z, gardenSoil);
    for (const dz of [-1.0, 0, 0.92]) {
      const shrub = new THREE.Mesh(shrubShape, shrubMaterial);
      shrub.position.set(x + dz * 0.13, 0.61, z + dz);
      shrub.scale.set(0.92, 0.65 + Math.abs(dz) * 0.27, 0.71);
      shrub.castShadow = true;
      shrub.receiveShadow = true;
      root.add(shrub);
    }
    gardens.push({
      id: `east-sea-park-garden-${x}`, tag: 'prop',
      minX: x - 0.65, maxX: x + 0.65, minZ: z - 1.6, maxZ: z + 1.6,
    });
  }

  // Low stone platform and a stylized seabird monument on the avenue axis.
  const monumentZ = -13;
  box(5.2, 0.13, 2.8, 0, 0.305, monumentZ, stone);
  box(4.2, 0.12, 2.1, 0, 0.43, monumentZ, stone);
  box(3, 0.46, 1.38, 0, 0.70, monumentZ, plinth);
  const wings = new THREE.Shape();
  wings.moveTo(-1.36, 2.05);
  wings.lineTo(-0.38, 1.48);
  wings.lineTo(0, 1.67);
  wings.lineTo(0.43, 1.49);
  wings.lineTo(1.33, 2.18);
  wings.lineTo(1.04, 1.42);
  wings.lineTo(0.2, 0.83);
  wings.lineTo(-0.17, 0.83);
  wings.lineTo(-1.04, 1.39);
  wings.closePath();
  const sculpture = new THREE.Mesh(trackGeo(new THREE.ExtrudeGeometry(wings, {
    depth: 0.26,
    bevelEnabled: false,
  })), stone);
  sculpture.position.set(0, 0.10, monumentZ - 0.13);
  sculpture.castShadow = true;
  root.add(sculpture);

  const awning = trackMat(new THREE.MeshStandardMaterial({ color: '#397f7b', roughness: 0.82 }));
  const windows = trackMat(new THREE.MeshStandardMaterial({ color: '#425966', roughness: 0.67 }));
  for (const { x, z, width, depth: blockDepth, floors, wall } of EAST_SEA_PARK.boulevardBlocks) {
    const blockWall = trackMat(new THREE.MeshStandardMaterial({ color: wall, roughness: 0.87 }));
    const height = floors * 1.85;
    const streetSide = x > 0 ? -1 : 1;
    box(width, height, blockDepth, x, 0.24 + height / 2, z, blockWall);
    box(width + 0.18, 0.15, blockDepth + 0.18, x, 0.24 + height, z, concrete);
    box(0.75, 0.13, blockDepth * 0.84, x + streetSide * (width / 2 + 0.26), 1.88, z, awning);
    box(0.09, 0.96, blockDepth * 0.60, x + streetSide * width / 2, 1.03, z, windowGlow);
    for (let floor = 1; floor < floors; floor++) {
      for (const dz of [-0.27, 0.27]) {
        box(0.09, 0.85, blockDepth * 0.31,
          x + streetSide * width / 2, 1.10 + floor * 1.85, z + dz * blockDepth, windows);
      }
    }
  }

  const hotelTowers = EAST_SEA_PARK.coastalHotels.map((hotel) => ({
    ...hotel,
    z: curveOffset(hotel.x) - hotel.setback,
    isAvenueTower: false,
  }));
  const plazaTowers = towers.map((tower) => ({
    ...tower,
    bays: tower.width < 17 ? 5 : 7,
    balcony: tower.width < 17 ? 0.16 : 0.46,
    isAvenueTower: true,
  }));
  const panelGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const panelMaterial = trackMat(new THREE.MeshStandardMaterial({
    roughness: 0.42,
    metalness: 0.08,
    emissive: '#294252',
    emissiveIntensity: 0.24,
  }));
  for (const { x, z, width, depth: towerDepth, floors, glass, bays, balcony, isAvenueTower } of [...plazaTowers, ...hotelTowers]) {
    const floorHeight = isAvenueTower ? 1.45 : 2.9;
    const height = floors * floorHeight;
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
    const shaftHeight = setbackFloor * floorHeight;
    const crownScale = balcony > 0.3 ? 0.88 : 0.96;
    box(width, shaftHeight, towerDepth, x, baseY + shaftHeight / 2, z, concrete);
    box(width * crownScale, height - shaftHeight, towerDepth * crownScale,
      x, baseY + (height + shaftHeight) / 2, z, concrete);
    box(width + 1.6, floorHeight * 2, towerDepth + 1.4, x, baseY + floorHeight, z, glazing);

    for (const offset of [-0.42, -0.14, 0.14, 0.42]) {
      box(0.29, floorHeight * 2, towerDepth + 1.54,
        x + width * offset, baseY + floorHeight, z, concrete);
    }
    box(width + 1.65, 0.23, towerDepth + 1.5, x, baseY + 2 * floorHeight, z, concrete);
    box(width * 0.67, 1.1, towerDepth * 0.76, x, baseY + height + 0.55, z, concrete);
    const slabGeometry = trackGeo(new THREE.BoxGeometry(width + 2 * balcony, 0.24, towerDepth + 2 * balcony));
    const slabs = new THREE.InstancedMesh(slabGeometry, concrete, floors);
    const matrix = new THREE.Matrix4();
    for (let floor = 0; floor < floors; floor++) {
      const scale = floor >= setbackFloor ? crownScale : 1;
      matrix.makeScale(scale, 1, scale);
      matrix.setPosition(x, baseY + (floor + 1) * floorHeight, z);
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
          const y = baseY + (floor + 0.48) * floorHeight;
          panel.position.set(
            x + (beachfrontFace ? along : sign * (width * scale / 2 + 0.025)),
            y,
            z + (beachfrontFace ? sign * (towerDepth * scale / 2 + 0.025) : along),
          );
          panel.rotation.y = beachfrontFace ? 0 : Math.PI / 2;
          panel.scale.set(bayWidth * scale * (balcony > 0.3 ? 0.83 : 0.94), floorHeight * 0.79, 0.08);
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

  return [...gardens, {
    id: 'east-sea-park-monument',
    tag: 'prop',
    minX: -2.6,
    maxX: 2.6,
    minZ: monumentZ - 1.4,
    maxZ: monumentZ + 1.4,
  }];
}
