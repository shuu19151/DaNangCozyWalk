import test from 'node:test';
import assert from 'node:assert/strict';
import { crosswalkStripes } from './street/crosswalk';

test('slip-lane stripes stay centered and retain their yaw on either side', () => {
  for (const side of [-1, 1]) {
    const center = { x: side * 18, z: -37, y: 0.348, width: 0.26, length: 1.45, yaw: side * Math.PI / 4 };
    const stripes = crosswalkStripes(center, 5, side * 0.28, 0.28);
    assert.equal(stripes.length, 5);
    assert.deepEqual(stripes[2], center);
    assert.ok(Math.abs(stripes[0].x - (center.x - side * 0.56)) < 1e-9);
    assert.ok(Math.abs(stripes[4].z - (center.z + 0.56)) < 1e-9);
    assert.ok(stripes.every((stripe) => stripe.yaw === center.yaw));
  }
});
