// Splits one side of a road into building lots. Works on any centreline sampler (straight or bent),
// e.g. `(s) => avenueFrameAt(s, 0)`. Pure logic, unit-tested in lots.test.ts.

export interface Frame {
  x: number;
  z: number;
  /** Same convention as avenueFrameAt: lateral "right of travel" is (cos h, sin h). */
  heading: number;
}

export interface Lot {
  x: number;
  z: number;
  /** Width along the road, depth away from it. */
  w: number;
  d: number;
  /** three.js rotation.y: local +Z (the building front) faces the road. */
  rotY: number;
  /** Centreline distance of the lot centre. */
  s: number;
}

export interface LotOptions {
  frameAt: (s: number) => Frame;
  s0: number;
  s1: number;
  /** +1 = right of travel, -1 = left. */
  side: 1 | -1;
  /** Lateral distance from the centreline to the lot's road-facing edge (half road + sidewalk + setback). */
  offset: number;
  depth: number;
  minWidth: number;
  maxWidth: number;
  rand: () => number;
}

/** Centreline sampler for a straight road from (x0,z0) to (x1,z1); distance 0 at the start. */
export function lineFrame(x0: number, z0: number, x1: number, z1: number): (s: number) => Frame {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const dx = (x1 - x0) / len;
  const dz = (z1 - z0) / len;
  const heading = Math.atan2(dx, -dz); // forward = (sin h, -cos h)
  return (s) => ({ x: x0 + dx * s, z: z0 + dz * s, heading });
}

function pointAt(frameAt: LotOptions['frameAt'], s: number, lateral: number) {
  const f = frameAt(s);
  return { x: f.x + Math.cos(f.heading) * lateral, z: f.z + Math.sin(f.heading) * lateral };
}

export function splitIntoLots(o: LotOptions): Lot[] {
  const lots: Lot[] = [];
  const front = o.side * o.offset;
  const back = o.side * (o.offset + o.depth);
  let s = o.s0;
  while (s < o.s1) {
    const w = o.minWidth + o.rand() * (o.maxWidth - o.minWidth);
    // Arc length per metre of centreline differs at the lot's front and back edge on a bend.
    // Using the smaller one keeps neighbouring lots from overlapping on the inside of the curve.
    const speed = (lateral: number) => {
      const a = pointAt(o.frameAt, s, lateral);
      const b = pointAt(o.frameAt, s + 0.5, lateral);
      return Math.hypot(b.x - a.x, b.z - a.z) / 0.5;
    };
    const k = Math.max(0.15, Math.min(speed(front), speed(back)));
    const ds = w / k;
    if (s + ds > o.s1) break;
    const sc = s + ds / 2;
    const c = pointAt(o.frameAt, sc, o.side * (o.offset + o.depth / 2));
    const h = o.frameAt(sc).heading;
    lots.push({ x: c.x, z: c.z, w, d: o.depth, rotY: Math.atan2(-o.side * Math.cos(h), -o.side * Math.sin(h)), s: sc });
    s += ds;
  }
  return lots;
}
