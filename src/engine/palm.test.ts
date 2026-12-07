import test from 'node:test';
import assert from 'node:assert/strict';
import { palmCanopyPosition } from './street/palm';

test('crown height and lean follow each palm mount', () => {
  const mount = { x: 4, z: -12, ground: 0.5, yaw: 0, scale: 2 };
  assert.deepEqual(palmCanopyPosition(mount), { x: 4, z: -12, y: 7 });
  const leaning = palmCanopyPosition({ ...mount, yaw: Math.PI / 2, height: 4, lean: Math.PI / 6 });
  assert.ok(Math.abs(leaning.x - 4) < 1e-9);
  assert.ok(Math.abs(leaning.z + 8) < 1e-9);
  assert.ok(Math.abs(leaning.y - (0.5 + Math.sqrt(48))) < 1e-9);
});
