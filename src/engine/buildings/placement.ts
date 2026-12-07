// Footprint registry: every building registers an AABB here so overlaps with other buildings
// or with reserved road/sidewalk/fence/plaza areas can be detected (and avoided with tryPlace).
// Pure logic, no THREE: unit-tested in placement.test.ts. Units are world metres; +X north, +Z east.

export type PlacementLayer = 'frontage' | 'midground' | 'tower' | 'far';
export type ReservedKind = 'road' | 'sidewalk' | 'fence' | 'plaza';

interface Box {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
export interface Footprint extends Box {
  layer: PlacementLayer;
  /** Setback kept clear around the footprint (added to each side). */
  margin: number;
}
export interface Reserved extends Box {
  kind: ReservedKind;
}
export interface Conflict {
  a: string;
  b: string;
  /** What `b` is: another building layer or a reserved kind. */
  with: PlacementLayer | ReservedKind;
}

export interface OrientedRect {
  id: string;
  layer: PlacementLayer;
  x: number;
  z: number;
  /** Size along local X / Z before rotation. */
  w: number;
  d: number;
  rotY?: number;
  margin?: number;
}

/** AABB of a rect rotated about Y (conservative for non-axis-aligned buildings). */
export function footprintOf(r: OrientedRect): Footprint {
  const c = Math.abs(Math.cos(r.rotY ?? 0));
  const s = Math.abs(Math.sin(r.rotY ?? 0));
  const hx = (c * r.w + s * r.d) / 2;
  const hz = (s * r.w + c * r.d) / 2;
  return {
    id: r.id,
    layer: r.layer,
    margin: r.margin ?? 0,
    minX: r.x - hx,
    maxX: r.x + hx,
    minZ: r.z - hz,
    maxZ: r.z + hz,
  };
}

/** Strict overlap: boxes that merely touch do not overlap. */
function hits(a: Box, ma: number, b: Box, mb: number): boolean {
  return (
    a.minX - ma < b.maxX + mb && b.minX - mb < a.maxX + ma &&
    a.minZ - ma < b.maxZ + mb && b.minZ - mb < a.maxZ + ma
  );
}

const CELL = 16; // spatial-hash cell size; far layers register hundreds of tube-houses

export class PlacementRegistry {
  private items: Footprint[] = [];
  private byId = new Map<string, number>();
  private reserved: Reserved[] = [];
  private grid = new Map<string, number[]>();

  get size() {
    return this.items.length;
  }

  reset() {
    this.items = [];
    this.byId.clear();
    this.reserved = [];
    this.grid.clear();
  }

  /** Record a building unconditionally (existing hard-coded placements). Same id replaces. */
  add(fp: Footprint) {
    const old = this.byId.get(fp.id);
    if (old !== undefined) {
      this.items[old] = fp;
      this.rebuildGrid();
      return;
    }
    this.byId.set(fp.id, this.items.length);
    this.items.push(fp);
    this.index(this.items.length - 1);
  }

  reserve(r: Reserved) {
    this.reserved.push(r);
  }

  /** Buildings and reserved areas that `fp` would overlap (excluding an entry with its own id). */
  conflictsOf(fp: Footprint): Conflict[] {
    const out: Conflict[] = [];
    for (const i of this.candidates(fp)) {
      const o = this.items[i];
      if (o.id !== fp.id && hits(fp, fp.margin, o, o.margin)) out.push({ a: fp.id, b: o.id, with: o.layer });
    }
    for (const r of this.reserved) {
      if (hits(fp, fp.margin, r, 0)) out.push({ a: fp.id, b: r.id, with: r.kind });
    }
    return out;
  }

  /** Register `fp` only if it is clear of everything; returns whether it was placed. */
  tryPlace(fp: Footprint): boolean {
    if (this.conflictsOf(fp).length > 0) return false;
    this.add(fp);
    return true;
  }

  /** Every overlapping building pair plus every building/reserved-area hit. */
  findOverlaps(): Conflict[] {
    const out: Conflict[] = [];
    this.items.forEach((fp, i) => {
      for (const j of this.candidates(fp)) {
        if (j > i && hits(fp, fp.margin, this.items[j], this.items[j].margin)) {
          out.push({ a: fp.id, b: this.items[j].id, with: this.items[j].layer });
        }
      }
      for (const r of this.reserved) {
        if (hits(fp, fp.margin, r, 0)) out.push({ a: fp.id, b: r.id, with: r.kind });
      }
    });
    return out;
  }

  /** Describe the entry for an id (used by the dev report). */
  describe(id: string): string {
    const i = this.byId.get(id);
    const b: Box | undefined = i !== undefined ? this.items[i] : this.reserved.find((r) => r.id === id);
    if (!b) return id;
    return `${id} @(${((b.minX + b.maxX) / 2).toFixed(1)}, ${((b.minZ + b.maxZ) / 2).toFixed(1)}) ${(b.maxX - b.minX).toFixed(1)}x${(b.maxZ - b.minZ).toFixed(1)}`;
  }

  private cells(b: Box, m: number): string[] {
    const keys: string[] = [];
    for (let cx = Math.floor((b.minX - m) / CELL); cx <= Math.floor((b.maxX + m) / CELL); cx++) {
      for (let cz = Math.floor((b.minZ - m) / CELL); cz <= Math.floor((b.maxZ + m) / CELL); cz++) {
        keys.push(`${cx},${cz}`);
      }
    }
    return keys;
  }

  private index(i: number) {
    const fp = this.items[i];
    // Margins of neighbours reach into this footprint's cells, so index with a 1-cell pad.
    for (const k of this.cells(fp, fp.margin)) {
      const bucket = this.grid.get(k);
      if (bucket) bucket.push(i);
      else this.grid.set(k, [i]);
    }
  }

  private rebuildGrid() {
    this.grid.clear();
    this.items.forEach((_, i) => this.index(i));
  }

  private candidates(fp: Footprint): Set<number> {
    const found = new Set<number>();
    for (const k of this.cells(fp, fp.margin)) {
      for (const i of this.grid.get(k) ?? []) found.add(i);
    }
    return found;
  }
}

/** Shared registry for the world being built; reset before each region load. */
export const placement = new PlacementRegistry();

/** Convenience: register an existing hard-coded building. */
export function registerBuilding(r: OrientedRect) {
  placement.add(footprintOf(r));
}

/** Convenience: reserve an axis-aligned centre/size area (road, sidewalk, fence, plaza). */
export function reserveArea(id: string, kind: ReservedKind, x: number, z: number, w: number, d: number) {
  placement.reserve({ id, kind, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}

/**
 * Reserve a strip that follows a curve in z: for x in [x0, x1], covers z in [zA, zB] shifted by curveZ(x).
 * Sampled every `step` metres into AABB segments (each spans the curve's min/max over its slice).
 */
export function reserveCurvedStrip(
  id: string, kind: ReservedKind, x0: number, x1: number, step: number, zA: number, zB: number,
  curveZ: (x: number) => number,
) {
  const n = Math.max(1, Math.ceil((x1 - x0) / step));
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k <= 4; k++) {
      const c = curveZ(a + ((b - a) * k) / 4);
      lo = Math.min(lo, c);
      hi = Math.max(hi, c);
    }
    placement.reserve({
      id: `${id}-${i}`, kind, minX: a, maxX: b,
      minZ: Math.min(zA, zB) + lo, maxZ: Math.max(zA, zB) + hi,
    });
  }
}

/** Dev check: log every overlap with both entries' ids and positions. */
export function reportPlacementOverlaps() {
  const overlaps = placement.findOverlaps();
  console.groupCollapsed(`[placement] ${placement.size} buildings, ${overlaps.length} overlaps`);
  for (const o of overlaps) console.warn(`${placement.describe(o.a)}  ✕  ${placement.describe(o.b)}  (${o.with})`);
  console.groupEnd();
  return overlaps;
}
