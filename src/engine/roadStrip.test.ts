import test from 'node:test';
import assert from 'node:assert/strict';
import { AVENUE_LANE_DIVIDERS } from '../data/roadDimensions';
import { buildRoadStrip } from './street/roadStrip';

test('a road strip samples both edges and keeps the requested UVs and upward winding', () => {
  const geometry = buildRoadStrip([0, 2, 5], (station, offset, point) => {
    point.x = station;
    point.z = offset + station ** 2;
  }, [-1, 2], 0.5, (_point, i, edge, uv) => uv.set(i * 2, 1 - edge));

  assert.deepEqual([...geometry.attributes.position.array], [
    0, 0.5, -1, 0, 0.5, 2,
    2, 0.5, 3, 2, 0.5, 6,
    5, 0.5, 24, 5, 0.5, 27,
  ]);
  assert.deepEqual([...geometry.attributes.uv.array], [0, 1, 0, 0, 2, 1, 2, 0, 4, 1, 4, 0]);
  assert.deepEqual([...geometry.index!.array], [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]);
  for (let i = 0; i < geometry.attributes.normal.count; i++) {
    assert.equal(geometry.attributes.normal.getY(i), 1);
  }
  geometry.dispose();
});

test('the shared avenue dividers retain their calibrated positions', () => {
  assert.deepEqual(AVENUE_LANE_DIVIDERS, [5.6, 8.9]);
});
