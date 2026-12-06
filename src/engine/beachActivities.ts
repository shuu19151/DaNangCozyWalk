import * as THREE from 'three';
import type { ColliderAABB, RegionBounds } from '../types/game';
import { groundHeightAt } from './math';

export function buildBeachActivities(
  root: THREE.Group,
  bounds: RegionBounds,
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
): ColliderAABB[] {
  const palette = ['#e56d53', '#f5c24e', '#4ba8af', '#638cc2'].map((color) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.65 })),
  );
  const rope = trackMat(new THREE.MeshStandardMaterial({ color: '#e9dac1', roughness: 0.95 }));
  const cube = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const blocks: ColliderAABB[] = [];

  function block(x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(cube, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.receiveShadow = true;
    mesh.castShadow = h >= 0.3;
    root.add(mesh);
    return mesh;
  }

  function obstacle(id: string, x: number, z: number, width: number, depth: number) {
    blocks.push({
      id, tag: 'prop',
      minX: x - width / 2, maxX: x + width / 2,
      minZ: z - depth / 2, maxZ: z + depth / 2,
    });
  }

  // Inflatable slide and landing pad, separated from the central route to the water.
  const slideX = -12.7;
  const y = groundHeightAt(slideX, -1.8, bounds);
  block(slideX, y + 0.12, -1.65, 3.5, 0.27, 4.4, palette[2]);
  block(slideX, y + 0.94, -2.9, 2.75, 1.86, 1.25, palette[0]);
  const ramp = block(slideX, y + 1.01, -1.52, 1.9, 0.18, 2.7, palette[1]);
  ramp.rotation.x = 0.53;
  for (const dx of [-1.11, 1.11]) {
    const rail = block(slideX + dx, y + 1.21, -1.52, 0.28, 0.30, 2.7, palette[3]);
    rail.rotation.x = 0.53;
  }
  obstacle('beach-slide', slideX, -1.65, 3.5, 4.4);

  const tube = trackGeo(new THREE.TorusGeometry(1.13, 0.18, 6, 12, Math.PI));
  for (const [x, z, accent] of [[-7.3, -2.5, 0], [-7.3, -0.7, 2]]) {
    const height = groundHeightAt(x, z, bounds);
    const arch = new THREE.Mesh(tube, palette[accent]);
    arch.position.set(x, height + 0.68, z);
    root.add(arch);
    for (const dx of [-1.13, 1.13]) {
      block(x + dx, height + 0.34, z, 0.38, 0.68, 0.38, palette[1]);
      obstacle(`beach-arch-${z}-${dx}`, x + dx, z, 0.4, 0.4);
    }
  }

  // A small court west of the playground keeps the sand between plaza and sea open.
  const courtX = -27.5;
  const courtZ = 1.75;
  const courtY = groundHeightAt(courtX, courtZ, bounds);
  for (const x of [courtX - 2, courtX + 2]) {
    block(x, courtY + 0.92, courtZ, 0.08, 1.84, 0.08, palette[3]);
    obstacle(`beach-volleyball-post-${x}`, x, courtZ, 0.13, 0.13);
  }
  for (let row = 0; row < 5; row++) {
    block(courtX, courtY + 1.1 + row * 0.17, courtZ, 4, 0.022, 0.028, rope);
  }
  for (let col = 1; col < 16; col++) {
    block(courtX - 2 + col * 0.25, courtY + 1.44, courtZ, 0.025, 0.69, 0.028, rope);
  }
  for (const z of [courtZ - 2.35, courtZ + 2.35]) {
    block(courtX, groundHeightAt(courtX, z, bounds) + 0.028, z, 4.3, 0.027, 0.11, rope);
  }

  // Low loungers pair with the existing umbrellas east of the plaza.
  for (const [x, z] of [[5.3, 0.2], [8.2, 2.2], [11.8, -1.0], [14.6, 0.9]]) {
    const height = groundHeightAt(x, z, bounds);
    block(x, height + 0.13, z, 0.58, 0.19, 1.48, palette[2]);
    const headrest = block(x, height + 0.28, z - 0.5, 0.58, 0.12, 0.55, palette[1]);
    headrest.rotation.x = -0.35;
    obstacle(`beach-lounger-${x}`, x, z, 0.58, 1.48);
  }
  return blocks;
}
