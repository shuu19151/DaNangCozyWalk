import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCAL_MAP_VIEW } from '../data/mapProjection';
import {
  countRevealedCells, createEmptyDiscoveryMask, decodeDiscoveryMask, DISCOVERY_BYTE_LENGTH,
  DISCOVERY_COLS, DISCOVERY_ROWS, encodeDiscoveryMask, isWorldPointRevealed, revealWorldCircle,
} from './discovery';

test('fog uses four metre cells and a circular reveal in scene metres', () => {
  assert.deepEqual([DISCOVERY_COLS, DISCOVERY_ROWS, DISCOVERY_BYTE_LENGTH], [75, 55, 516]);
  const mask = createEmptyDiscoveryMask();
  assert.equal(revealWorldCircle(mask, 0, -80, 25), true);
  assert.equal(revealWorldCircle(mask, 0, -80, 25), false);
  for (const [dx, dz] of [[0, 0], [-21, 0], [21, 0], [0, -21], [0, 21]]) {
    assert.ok(isWorldPointRevealed(mask, dx, -80 + dz));
  }
  for (const [dx, dz] of [[-29, 0], [29, 0], [0, -29], [0, 29]]) {
    assert.equal(isWorldPointRevealed(mask, dx, -80 + dz), false);
  }
  assert.deepEqual(decodeDiscoveryMask(encodeDiscoveryMask(mask)), mask);
  assert.equal(countRevealedCells(decodeDiscoveryMask(btoa('wrong size'))), 0);
});

test('a metre reveal at the edge clips inside the local raster', () => {
  const mask = createEmptyDiscoveryMask();
  const { maxX, minZ, maxZ } = LOCAL_MAP_VIEW.bounds;
  assert.equal(revealWorldCircle(mask, maxX, minZ), true);
  assert.ok(isWorldPointRevealed(mask, maxX - 2, minZ + 2));
  assert.equal(isWorldPointRevealed(mask, maxX + 2, minZ + 2), false);
  assert.equal(isWorldPointRevealed(mask, maxX - 2, maxZ - 2), false);
});
