import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createStaticBoxBatch, getStaticBoxSourceBounds } from './mergeStatic';

test('static boxes batch by material, shadow flag and cell while preserving source bounds', () => {
  const group = new THREE.Group();
  const curb = new THREE.MeshStandardMaterial();
  const steel = new THREE.MeshStandardMaterial();
  const tracked: THREE.BufferGeometry[] = [];
  const batch = createStaticBoxBatch(group, (geometry) => {
    tracked.push(geometry);
    return geometry;
  });

  batch.add(2, 2, 2, 2, 3, -57, curb, true);
  batch.add(4, 2, 2, 7, 3, -57, curb, true);
  batch.add(2, 2, 2, 2, 3, -57, curb);
  batch.add(2, 2, 2, 2, 3, -57, steel, true);
  batch.add(2, 2, 2, 2, 3, -101, curb, true);
  batch.flush();
  assert.equal(tracked.length, 4);
  const meshes = group.children as THREE.Mesh[];
  assert.equal(meshes.length, 4);
  const merged = meshes.find(({ geometry }) => geometry.groups.length === 2);
  assert.ok(merged);
  assert.equal(merged.material, curb);
  assert.equal(merged.castShadow, true);
  assert.ok(meshes.every(({ receiveShadow }) => receiveShadow));
  assert.equal(merged.geometry.getIndex()?.count, 72);
  const sourceBounds = getStaticBoxSourceBounds(merged.geometry);
  assert.ok(sourceBounds);
  assert.deepEqual(sourceBounds.map(({ min, max }) => [min.toArray(), max.toArray()]), [
    [[1, 2, -58], [3, 4, -56]],
    [[5, 2, -58], [9, 4, -56]],
  ]);
  const sphere = merged.geometry.boundingSphere;
  assert.ok(sphere && sphere.center.distanceTo(new THREE.Vector3(9, 4, -56)) <= sphere.radius + 1e-9);
  batch.flush();
  assert.equal(group.children.length, 4);
});
