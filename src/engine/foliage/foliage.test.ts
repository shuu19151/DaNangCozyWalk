import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  applyGrassWorldUVs,
  biasNormalsUpward,
  createArchedFrondGeometry,
  createCrossedLeafCardsGeometry,
  createCurvedTrunkGeometry,
  createGrassDetailKit,
  createGrassMaterial,
  createPalmKit,
  createRoundedShrubKit,
  createShrubClusterGeometry,
  createShrubKit,
  GRASS_WILDFLOWER_COLORS,
  palmCanopyPosition,
  SHRUB_SIZE_SPECS,
  updateGrassDayNight,
} from './index';

test('arched frond geometry spans expected length with inverted-V cross-section and unit UVs', () => {
  const geo = createArchedFrondGeometry(2.4, 1.0, 0.5, 0.8, 0.3, 4);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  assert.ok(Math.abs(box.min.z - 0) < 1e-6);
  assert.ok(Math.abs(box.max.z - 2.4) < 1e-6);
  // Inverted-V: spine center at mid-segment sits higher than outer edges
  const pos = geo.attributes.position;
  const midRow = 2 * 3;
  const leftY = pos.getY(midRow);
  const centerY = pos.getY(midRow + 1);
  const rightY = pos.getY(midRow + 2);
  assert.ok(centerY > leftY && centerY > rightY);

  const uv = geo.attributes.uv;
  assert.equal(uv.getY(0), 0);
  assert.equal(uv.getY(pos.count - 1), 1);
  geo.dispose();
});

test('biasNormalsUpward points foliage normals smoothly upward', () => {
  const geo = createCrossedLeafCardsGeometry(6, 0.5, 0.7, 0.3);
  biasNormalsUpward(geo, new THREE.Vector3(0, 0.2, 0), 0.75);
  const norm = geo.attributes.normal;
  let avgY = 0;
  for (let i = 0; i < norm.count; i++) {
    avgY += norm.getY(i);
  }
  avgY /= norm.count;
  assert.ok(avgY > 0.6, `expected average normal Y > 0.6, got ${avgY}`);
  geo.dispose();
});

test('curved trunk geometry tapers from flared base to narrow crown collar', () => {
  const geo = createCurvedTrunkGeometry(3.25, 0.2, 0.1, 0.12, 5, 6);
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  assert.ok(box.min.y <= 0.05);
  assert.ok(box.max.y >= 3.2);
  geo.dispose();
});

test('palm kit builds separate coconut cluster and trims counts on Low quality', () => {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

  const kit = createPalmKit(
    dummyTex,
    dummyTex,
    (g) => { geos.push(g); return g; },
    (m) => { mats.push(m); return m; },
    { variant: 'beach', includeCoconuts: true },
  );
  const mounts = [
    { x: 0, z: 0, ground: 0, yaw: 0, scale: 1 },
    { x: 5, z: -2, ground: 0.2, yaw: 1.2, scale: 1.1 },
    { x: -4, z: 3, ground: 0.1, yaw: 2.4, scale: 0.9 },
  ];
  const handle = kit.buildAnimated(group, mounts, 1);
  // 3 InstancedMeshes: trunks, arched frond crowns, separate coconut clusters
  assert.equal(group.children.length, 3);
  const meshes = group.children as THREE.InstancedMesh[];
  handle.setQuality('low');
  assert.deepEqual(meshes.map((m) => m.count), [1, 1, 1]);
  handle.setQuality('high');
  assert.deepEqual(meshes.map((m) => m.count), [3, 3, 3]);

  // Sway animation updates without throwing
  handle.animate(1.5);
  assert.deepEqual(palmCanopyPosition({ x: 4, z: -12, ground: 0.5, yaw: 0, scale: 2 }), {
    x: 4,
    z: -12,
    y: 7,
  });

  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  dummyTex.dispose();
});

test('shrub kit batches cores, leaf cards, and optional blossoms into InstancedMeshes', () => {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

  const setQuality = createShrubKit(
    dummyTex,
    dummyTex,
    (g) => { geos.push(g); return g; },
    (m) => { mats.push(m); return m; },
  ).build(
    group,
    [
      { x: 0, z: 0, ground: 0.39, blossomTint: '#f0c45a' },
      { x: 1, z: 0, ground: 0.39 },
      { x: 2, z: 0, ground: 0.39, blossomTint: '#e0785a' },
    ],
    2,
  );

  // cores (3), leaf cards (3), blossoms (2)
  assert.equal(group.children.length, 3);
  const [cores, leaves, blossoms] = group.children as THREE.InstancedMesh[];
  assert.equal(cores.count, 3);
  assert.equal(leaves.count, 3);
  assert.equal(blossoms.count, 2);

  setQuality('low');
  assert.equal(cores.count, 2);
  assert.equal(leaves.count, 2);
  assert.equal(blossoms.count, 2);

  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  dummyTex.dispose();
});

test('rounded shrub presets scale monotonically across small, medium, and large with upward normals', () => {
  const heights: number[] = [];
  const widths: number[] = [];

  for (const size of ['small', 'medium', 'large'] as const) {
    const spec = SHRUB_SIZE_SPECS[size];
    const geo = createShrubClusterGeometry(spec.lobes);
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    assert.ok(box.min.y >= -1e-5, `${size} shrub should sit flush on ground, got min.y=${box.min.y}`);
    heights.push(box.max.y - box.min.y);
    widths.push(box.max.x - box.min.x);

    const norm = geo.attributes.normal;
    let avgY = 0;
    for (let i = 0; i < norm.count; i++) avgY += norm.getY(i);
    avgY /= norm.count;
    assert.ok(avgY > 0.65, `${size} shrub normals should bias upward, got ${avgY}`);
    geo.dispose();
  }

  assert.ok(heights[0] < heights[1] && heights[1] < heights[2], `expected ascending heights, got ${heights}`);
  assert.ok(widths[0] < widths[1] && widths[1] < widths[2], `expected ascending widths, got ${widths}`);
});

test('rounded shrub kit batches per active size with sprouts, shadows, optional blossoms, and Low culling', () => {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

  const kit = createRoundedShrubKit(
    dummyTex,
    dummyTex,
    dummyTex,
    (g) => { geos.push(g); return g; },
    (m) => { mats.push(m); return m; },
  );

  const setQuality = kit.build(group, [
    { x: 0, z: 0, ground: 0.22, size: 'small', palette: 'olive', lowQualityKeep: true },
    { x: 1, z: 0, ground: 0.22, size: 'small', palette: 'emerald', lowQualityKeep: false },
    { x: 3, z: 0, ground: 0.22, size: 'medium', palette: 'olive', blossomTint: '#f0c45a', lowQualityKeep: true },
    { x: 6, z: 0, ground: 0.22, size: 'large', palette: 'emerald', lowQualityKeep: false },
  ]);

  // small: dome + sprout + shadow (3)
  // medium: dome + sprout + shadow + blossom (4)
  // large: dome + sprout + shadow (3)
  assert.equal(group.children.length, 10);
  const meshes = group.children as THREE.InstancedMesh[];
  assert.deepEqual(
    meshes.map((m) => m.count),
    [2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
  );

  setQuality('low');
  assert.deepEqual(
    meshes.map((m) => m.count),
    [1, 1, 1, 1, 1, 1, 1, 0, 0, 0],
  );

  setQuality('high');
  assert.deepEqual(
    meshes.map((m) => m.count),
    [2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
  );

  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  dummyTex.dispose();
});

test('rounded shrubs batch the four-color flowers with the matching size, transform and quality', () => {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const leafTexture = new THREE.Texture();
  const flowerTexture = new THREE.Texture();
  const kit = createRoundedShrubKit(
    leafTexture,
    null,
    leafTexture,
    (g) => { geos.push(g); return g; },
    (m) => { mats.push(m); return m; },
    { mixedFlowerTexture: flowerTexture, includeShadow: false },
  );
  const setQuality = kit.build(group, [
    { x: 0, z: 0, ground: 0.2, size: 'small' },
    { x: 1, z: 0, ground: 0.2, size: 'small', flowers: 'mixed', blossomTint: '#ffffff' },
    { x: 2, z: 0, ground: 0.2, size: 'medium', flowers: 'mixed', lowQualityKeep: false },
    { x: 4, z: 0, ground: 0.2, size: 'large', flowers: 'mixed' },
  ]);

  const meshes = group.children as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
  const flowerMeshes = meshes.filter(({ material }) => material.map === flowerTexture);
  assert.deepEqual(flowerMeshes.map((mesh) => mesh.geometry.attributes.position.count / 8), [4, 6, 9]);
  assert.equal(meshes.length, 6);
  const flowerMatrix = new THREE.Matrix4();
  const domeMatrix = new THREE.Matrix4();
  flowerMeshes[0].getMatrixAt(0, flowerMatrix);
  meshes[0].getMatrixAt(1, domeMatrix);
  assert.deepEqual(flowerMatrix.elements, domeMatrix.elements);

  const uv = flowerMeshes[0].geometry.attributes.uv;
  for (let color = 0; color < 4; color++) {
    const cell = Array.from({ length: 8 }, (_, i) => uv.getX(color * 8 + i));
    assert.equal(Math.min(...cell), color / 4);
    assert.equal(Math.max(...cell), (color + 1) / 4);
  }

  setQuality('low');
  assert.deepEqual(flowerMeshes.map(({ count }) => count), [1, 0, 1]);
  setQuality('high');
  assert.deepEqual(flowerMeshes.map(({ count }) => count), [1, 1, 1]);

  meshes.forEach((mesh) => mesh.dispose());
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  leafTexture.dispose();
  flowerTexture.dispose();
});

test('applyGrassWorldUVs maps straight and curved surfaces consistently and updateGrassDayNight keeps night readable', () => {
  const geo = new THREE.PlaneGeometry(8, 4);
  geo.rotateX(-Math.PI / 2);
  applyGrassWorldUVs(geo, 4.0, (x) => x * 0.5, 10, 20);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + 10;
    const wz = pos.getZ(i) + 20;
    assert.ok(Math.abs(uv.getX(i) - wx / 4.0) < 1e-5);
    assert.ok(Math.abs(uv.getY(i) - (wz - wx * 0.5) / 4.0) < 1e-5);
  }
  geo.dispose();

  const mats: THREE.Material[] = [];
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const mat = createGrassMaterial(dummyTex, (m) => { mats.push(m); return m; }, 'lawn');

  updateGrassDayNight(mat, 0, 'lawn');
  assert.equal(mat.emissiveIntensity, 0);

  updateGrassDayNight(mat, 1, 'lawn');
  assert.ok(mat.emissiveIntensity > 0.3, `expected readable moss-green night emissive, got ${mat.emissiveIntensity}`);
  assert.ok(mat.emissive.g > mat.emissive.r, 'night emissive floor should be green-biased');

  mats.forEach((m) => m.dispose());
  dummyTex.dispose();
});

test('grass detail kit batches swaying tufts and pastel wildflowers with Low-quality trimming', () => {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);

  const handle = createGrassDetailKit(
    dummyTex,
    dummyTex,
    (g) => { geos.push(g); return g; },
    (m) => { mats.push(m); return m; },
  ).build(group, [
    { x: 0, z: -25, ground: 0.33, flowerTint: GRASS_WILDFLOWER_COLORS[0], lowQualityKeep: true },
    { x: 2, z: -25, ground: 0.33, lowQualityKeep: false },
    { x: 4, z: -25, ground: 0.33, flowerTint: GRASS_WILDFLOWER_COLORS[1], lowQualityKeep: false },
  ]);

  assert.equal(group.children.length, 2);
  const [tufts, flowers] = group.children as THREE.InstancedMesh[];
  assert.equal(tufts.count, 3);
  assert.equal(flowers.count, 2);

  handle.setQuality('low');
  assert.equal(tufts.count, 1);
  assert.equal(flowers.count, 1);

  handle.setQuality('high');
  assert.equal(tufts.count, 3);
  assert.equal(flowers.count, 2);

  handle.animate(2.5);
  handle.setDayNight(0.8);

  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  dummyTex.dispose();
});
