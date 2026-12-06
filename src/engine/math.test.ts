import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cameraRelativeMove,
  groundHeightAt,
  resolveMovementWithCollisions,
  sampleDayCycle,
  worldVelocityToScreenDirection,
} from './math';
import type { ColliderAABB, RegionBounds } from '../types/game';

const bounds: RegionBounds = {
  width: 40,
  depth: 30,
  tileSize: 1,
  playableMinX: -19,
  playableMaxX: 19,
  playableMinZ: -14,
  playableMaxZ: 7.4,
  shoreZ: 7.8,
  promenadeZStart: -14,
  promenadeZEnd: -5.5,
};

test('cameraRelativeMove moves along screen axes at 0 and 90 degree yaw', () => {
  const m0 = cameraRelativeMove(1, 0, 0);
  assert.ok(Math.abs(m0.x - 1) < 1e-6);
  assert.ok(Math.abs(m0.z) < 1e-6);

  const mUp0 = cameraRelativeMove(0, 1, 0);
  assert.ok(Math.abs(mUp0.x) < 1e-6);
  assert.ok(Math.abs(mUp0.z + 1) < 1e-6);

  // Rotated +90 deg (Math.PI / 2): screen right maps to -Z
  const m90 = cameraRelativeMove(1, 0, Math.PI / 2);
  assert.ok(Math.abs(m90.x) < 1e-6);
  assert.ok(Math.abs(m90.z + 1) < 1e-6);
});

test('worldVelocityToScreenDirection maps velocity relative to camera', () => {
  assert.equal(worldVelocityToScreenDirection(1, 0, 0, 'down'), 'right');
  assert.equal(worldVelocityToScreenDirection(-1, 0, 0, 'down'), 'left');
  assert.equal(worldVelocityToScreenDirection(0, -1, 0, 'down'), 'up');
  assert.equal(worldVelocityToScreenDirection(0, 1, 0, 'up'), 'down');
  // At 90 deg yaw, moving -Z is screen right
  assert.equal(worldVelocityToScreenDirection(0, -1, Math.PI / 2, 'down'), 'right');
});

test('resolveMovementWithCollisions slides smoothly along AABB and clamps to bounds', () => {
  const colliders: ColliderAABB[] = [
    { id: 'cafe', minX: -2, maxX: 2, minZ: -8, maxZ: -5, tag: 'building' },
  ];

  // Moving diagonally into south face of cafe pushes Z out while allowing X slide
  const res = resolveMovementWithCollisions(0, -4.4, 0.5, -0.5, 0.45, colliders, bounds);
  assert.ok(res.z >= -5 + 0.45 - 1e-5, `expected z >= -4.55, got ${res.z}`);
  assert.ok(res.x > 0.2, `expected x slide > 0.2, got ${res.x}`);

  // Water shoreline clamp prevents walking into deep ocean
  const clamped = resolveMovementWithCollisions(0, 6.8, 0, 2.0, 0.45, colliders, bounds);
  assert.ok(clamped.z <= bounds.playableMaxZ - 0.45 + 1e-5);
});

test('groundHeightAt transitions cleanly from promenade to sand to sea bed', () => {
  const promY = groundHeightAt(0, -8, bounds);
  const drySandY = groundHeightAt(0, 0, bounds);
  const seaY = groundHeightAt(0, 12, bounds);
  assert.equal(promY, 0.24);
  assert.ok(drySandY < promY && drySandY > 0);
  assert.ok(seaY < -0.1);
});

test('sampleDayCycle produces valid Vietnamese periods, sunset golden hour, and night lamps', () => {
  const golden = sampleDayCycle(17.3 / 24);
  assert.equal(golden.periodLabel, 'Hoàng hôn');
  assert.ok(golden.goldenFactor > 0.7);
  assert.equal(golden.timeText, '17:18');

  const night = sampleDayCycle(22.5 / 24);
  assert.equal(night.periodLabel, 'Đêm biển');
  assert.ok(night.nightFactor > 0.85);

  const noon = sampleDayCycle(12 / 24);
  assert.equal(noon.periodLabel, 'Buổi trưa');
  assert.equal(noon.nightFactor, 0);
});
