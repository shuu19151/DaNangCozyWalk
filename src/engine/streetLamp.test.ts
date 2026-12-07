import test from 'node:test';
import assert from 'node:assert/strict';
import { streetLampPartPosition } from './street/streetLamp';

test('lamp parts follow the mount yaw and preserve either arm direction', () => {
  assert.deepEqual(streetLampPartPosition({ x: 4, z: -12 }, -1.45), { x: 2.55, z: -12 });
  const turned = streetLampPartPosition({ x: 4, z: -12, yaw: Math.PI / 2 }, 1.45);
  assert.ok(Math.abs(turned.x - 4) < 1e-9);
  assert.ok(Math.abs(turned.z + 13.45) < 1e-9);
});
