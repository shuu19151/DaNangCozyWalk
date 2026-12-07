import test from 'node:test';
import assert from 'node:assert/strict';
import { lineFrame, splitIntoLots, type Frame, type Lot } from './lots';
import { PlacementRegistry, footprintOf } from './placement';
import { mulberry32 } from '../math';

const base = { minWidth: 4, maxWidth: 6, depth: 10, offset: 20 };

/** Front direction of a lot in world XZ (local +Z rotated by rotY). */
const front = (l: Lot) => [Math.sin(l.rotY), Math.cos(l.rotY)];

test('straight road: widths in range, lots tile the span without overlap, fronts face the road', () => {
  for (const side of [1, -1] as const) {
    const lots = splitIntoLots({ ...base, frameAt: lineFrame(0, 0, 0, -100), s0: 0, s1: 100, side, rand: mulberry32(7) });
    assert.ok(lots.length >= 18);
    for (const l of lots) {
      assert.ok(l.w >= 4 && l.w <= 6);
      assert.ok(Math.abs(l.x - side * 25) < 1e-9); // centre = offset + depth / 2 off the centreline
      assert.ok(front(l)[0] * -side > 0.99); // front points back toward x = 0
    }
    const reg = new PlacementRegistry();
    lots.forEach((l, i) => reg.add(footprintOf({ id: `l${i}`, layer: 'midground', x: l.x, z: l.z, w: l.w, d: l.d, rotY: l.rotY })));
    assert.equal(reg.findOverlaps().length, 0);
    const last = lots[lots.length - 1];
    assert.ok(100 - (-last.z + last.w / 2) < 6); // leftover shorter than one max-width lot
  }
});

test('bent road (45° arc, r = 52): no overlaps on either side and fronts face the centreline', () => {
  const R = 52;
  const frameAt = (s: number): Frame => {
    const h = Math.min(s / R, Math.PI / 4);
    return { x: R * (1 - Math.cos(h)), z: -R * Math.sin(h), heading: h };
  };
  for (const side of [1, -1] as const) {
    const lots = splitIntoLots({ ...base, offset: 18, depth: 11, frameAt, s0: 0, s1: R * Math.PI / 4, side, rand: mulberry32(3) });
    assert.ok(lots.length >= 2);
    const reg = new PlacementRegistry();
    lots.forEach((l, i) => reg.add(footprintOf({ id: `l${i}`, layer: 'midground', x: l.x, z: l.z, w: l.w, d: l.d, rotY: l.rotY })));
    assert.equal(reg.findOverlaps().length, 0);
    for (const l of lots) {
      const c = frameAt(l.s);
      const toRoad = [c.x - l.x, c.z - l.z];
      const len = Math.hypot(toRoad[0], toRoad[1]);
      const f = front(l);
      assert.ok((f[0] * toRoad[0] + f[1] * toRoad[1]) / len > 0.95);
    }
  }
});

test('inner side of a bend gets fewer lots than the outer side', () => {
  const R = 52;
  const frameAt = (s: number): Frame => {
    const h = Math.min(s / R, Math.PI / 4);
    return { x: R * (1 - Math.cos(h)), z: -R * Math.sin(h), heading: h };
  };
  const count = (side: 1 | -1) => splitIntoLots({ ...base, offset: 18, frameAt, s0: 0, s1: R * Math.PI / 4, side, rand: mulberry32(5) }).length;
  assert.ok(count(1) < count(-1)); // the bend turns toward +x, i.e. the right side is the inside
});
