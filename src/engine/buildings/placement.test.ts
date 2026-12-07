import test from 'node:test';
import assert from 'node:assert/strict';
import { PlacementRegistry, footprintOf, type OrientedRect } from './placement';

const rect = (id: string, x: number, z: number, w = 4, d = 4, extra: Partial<OrientedRect> = {}) =>
  footprintOf({ id, layer: 'frontage', x, z, w, d, ...extra });

test('touching footprints do not overlap, intersecting ones do', () => {
  const r = new PlacementRegistry();
  r.add(rect('a', 0, 0));
  assert.equal(r.conflictsOf(rect('b', 4, 0)).length, 0);
  assert.equal(r.conflictsOf(rect('c', 3.9, 0)).length, 1);
});

test('margin widens the clearance on both sides', () => {
  const r = new PlacementRegistry();
  r.add(rect('a', 0, 0, 4, 4, { margin: 1 }));
  assert.equal(r.conflictsOf(rect('b', 4.5, 0)).length, 1); // gap 0.5 < margin 1
  assert.equal(r.conflictsOf(rect('c', 5, 0)).length, 0); // gap exactly 1: clear
});

test('rotated footprint uses its rotated AABB', () => {
  const fp = footprintOf({ id: 'r', layer: 'tower', x: 0, z: 0, w: 10, d: 2, rotY: Math.PI / 2 });
  assert.ok(Math.abs(fp.maxX - 1) < 1e-9 && Math.abs(fp.maxZ - 5) < 1e-9);
});

test('tryPlace refuses overlaps and reserved areas, accepts clear spots', () => {
  const r = new PlacementRegistry();
  r.reserve({ id: 'road', kind: 'road', minX: -10, maxX: 10, minZ: -50, maxZ: 0 });
  assert.equal(r.tryPlace(rect('onRoad', 0, -10)), false);
  assert.equal(r.tryPlace(rect('a', 20, -10)), true);
  assert.equal(r.tryPlace(rect('b', 21, -10)), false);
  assert.equal(r.size, 1);
});

test('findOverlaps reports building pairs and reserved hits once, with spatial hash across cells', () => {
  const r = new PlacementRegistry();
  r.add(rect('a', 100, 100));
  r.add(rect('b', 102, 100));
  r.add(rect('far', 500, 500));
  r.reserve({ id: 'fence', kind: 'fence', minX: 99, maxX: 99.2, minZ: 90, maxZ: 110 });
  const o = r.findOverlaps();
  assert.equal(o.filter((c) => c.with === 'frontage').length, 1);
  assert.equal(o.filter((c) => c.with === 'fence').length, 1); // only 'a' (98..102) reaches the fence at x 99
});

test('same id replaces its earlier footprint', () => {
  const r = new PlacementRegistry();
  r.add(rect('a', 0, 0));
  r.add(rect('a', 50, 0));
  assert.equal(r.size, 1);
  assert.equal(r.conflictsOf(rect('b', 0, 0)).length, 0);
});
