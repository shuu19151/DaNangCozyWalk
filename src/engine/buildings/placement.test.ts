import test from 'node:test';
import assert from 'node:assert/strict';
import { PlacementRegistry, collidersAt, footprintAt, footprintOf, localToWorldXZ, placement, reserveCurvedStrip, reserveOriented, type OrientedRect } from './placement';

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

test('curved strip reservation follows the curve and blocks only on the road', () => {
  placement.reset();
  const curve = (x: number) => (x <= 24 ? 0 : Math.min(1, (x - 24) / 76) ** 2 * 28);
  reserveCurvedStrip('road', 'road', -76, 94, 8, -32.4, -18.4, curve);
  const at = (x: number, z: number) => placement.conflictsOf(footprintOf({ id: 't', layer: 'frontage', x, z, w: 2, d: 2 })).length;
  assert.equal(at(0, -25), 1); // straight section
  assert.equal(at(90, -25 + curve(90)), 1); // on the bent road
  assert.equal(at(90, -25), 0); // road has curved away from the straight line
  assert.equal(at(0, -38), 0); // landside setback is clear
  placement.reset();
});

test('yawed entries use an oriented test; their AABB is only a pre-check', () => {
  const r = new PlacementRegistry();
  // 10 x 1 bar running along the x = z diagonal (local X points to (+x, +z) for rotY = -45°)
  r.add(footprintOf({ id: 'bar', layer: 'frontage', x: 0, z: 0, w: 10, d: 1, rotY: -Math.PI / 4 }));
  const square = (id: string, x: number, z: number) => footprintOf({ id, layer: 'frontage', x, z, w: 2, d: 2 });
  assert.equal(r.conflictsOf(square('off-diagonal', 4, -4)).length, 0); // inside the bar's AABB corner, clear of the bar
  assert.equal(r.conflictsOf(square('on-diagonal', 3, 3)).length, 1);
});

test('oriented test honours margins and two yawed rects', () => {
  const r = new PlacementRegistry();
  r.add(footprintOf({ id: 'a', layer: 'frontage', x: 0, z: 0, w: 6, d: 2, rotY: Math.PI / 6, margin: 1 }));
  const near = footprintOf({ id: 'b', layer: 'frontage', x: 0, z: 3.4, w: 6, d: 2, rotY: Math.PI / 6 });
  const far = footprintOf({ id: 'c', layer: 'frontage', x: 0, z: 5, w: 6, d: 2, rotY: Math.PI / 6 });
  assert.equal(r.conflictsOf(near).length, 1);
  assert.equal(r.conflictsOf(far).length, 0);
});

test('reserved oriented strips block only along their yaw', () => {
  placement.reset();
  reserveOriented('diag', 'road', 0, 0, 20, 4, -Math.PI / 4);
  const at = (x: number, z: number) => placement.conflictsOf(footprintOf({ id: 't', layer: 'frontage', x, z, w: 2, d: 2 })).length;
  assert.equal(at(5, 5), 1);
  assert.equal(at(5, -5), 0);
  placement.reset();
});

const SPEC = { footprint: { w: 28, d: 25.5 } };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !== ${b}`);

test('pose yaw 0: facade +Z, footprint AABB and colliders are plain translations', () => {
  const pose = { x: -38.9, z: -52.75, yaw: 0 };
  const fp = footprintAt('t', 'tower', SPEC, pose);
  near(fp.minX, -52.9); near(fp.maxX, -24.9); near(fp.minZ, -65.5); near(fp.maxZ, -40);
  const [c] = collidersAt([{ id: 'c', minX: -14, maxX: 14, minZ: -12.75, maxZ: 12.75 }], pose);
  near(c.minX, -52.9); near(c.maxX, -24.9); near(c.minZ, -65.5); near(c.maxZ, -40);
  const front = localToWorldXZ(pose, 0, 12.75);
  near(front.x, -38.9); near(front.z, -40);
});

test('pose yaw 90°: facade turns to +X, footprint swaps (w, d)', () => {
  const pose = { x: 10, z: 20, yaw: Math.PI / 2 };
  const front = localToWorldXZ(pose, 0, 1); // local +Z -> (sin, cos) = (1, 0)
  near(front.x, 11); near(front.z, 20);
  const fp = footprintAt('t', 'tower', SPEC, pose);
  near(fp.maxX - fp.minX, 25.5); near(fp.maxZ - fp.minZ, 28);
  // A collider sitting at the local front edge ends up on the +X side.
  const [c] = collidersAt([{ id: 'c', minX: -14, maxX: 14, minZ: 10, maxZ: 12.75 }], pose);
  near(c.minX, 20); near(c.maxX, 22.75); near(c.minZ, 6); near(c.maxZ, 34);
  // 270°: facade toward -X
  const f270 = localToWorldXZ({ x: 0, z: 0, yaw: (3 * Math.PI) / 2 }, 0, 1);
  near(f270.x, -1); near(f270.z, 0);
});
