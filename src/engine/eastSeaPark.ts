import * as THREE from 'three';
import { reserveArea } from './buildings/placement';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import type { ColliderAABB, RegionBounds } from '../types/game';
import {
  applyGrassWorldUVs,
  createGrassMaterial,
  createShrubKit,
  GRASS_TILE_METERS,
  type ShrubMount,
} from './foliage';
import type { ProceduralTextureSet } from './textures';

export function buildEastSeaPark(
  root: THREE.Group,
  bounds: RegionBounds,
  textures: ProceduralTextureSet,
  trackGeo: (geometry: THREE.BufferGeometry) => THREE.BufferGeometry,
  trackMat: (material: THREE.MeshStandardMaterial) => THREE.Material,
): ColliderAABB[] {
  const { halfWidth, rearZ } = EAST_SEA_PARK;
  const beachEdge = bounds.promenadeZEnd;
  const depth = beachEdge - rearZ;
  const centerZ = (beachEdge + rearZ) / 2;
  const stone = trackMat(new THREE.MeshStandardMaterial({ color: '#efcfac', roughness: 0.9 }));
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

  reserveArea('east-sea-park-plaza', 'plaza', 0, centerZ, halfWidth * 2, depth);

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
