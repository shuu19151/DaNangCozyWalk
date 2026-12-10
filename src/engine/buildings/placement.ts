// Footprint registry: every building registers an AABB here so overlaps with other buildings
// or with reserved road/sidewalk/fence/plaza areas can be detected (and avoided with tryPlace).
// Pure logic, no THREE: unit-tested in placement.test.ts. Units are world metres; +X north, +Z east.

export type PlacementLayer = 'frontage' | 'midground' | 'tower' | 'far';
export type ReservedKind = 'road' | 'sidewalk' | 'fence' | 'plaza';

/** Oriented rect: centre, half extents along local X/Z, yaw (three.js rotation.y). */
export interface Obb {
  x: number;
  z: number;
  hw: number;
  hd: number;
  rotY: number;
}

interface Box {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Present for yawed entries; the AABB above is only the fast pre-check. */
  obb?: Obb;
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
  const rotY = r.rotY ?? 0;
  return {
    id: r.id,
    layer: r.layer,
    margin: r.margin ?? 0,
    minX: r.x - hx,
    maxX: r.x + hx,
    minZ: r.z - hz,
    maxZ: r.z + hz,
    obb: Math.abs(rotY) > 1e-6 ? { x: r.x, z: r.z, hw: r.w / 2, hd: r.d / 2, rotY } : undefined,
  };
}

/** Where a building module stands: its footprint centre on the ground plane and yaw about Y (three.js rotation.y). */
export interface BuildingPose {
  x: number;
  z: number;
  /** Radians. Turns the module's local +Z (facade) toward world (x, z) = (sin yaw, cos yaw). */
  yaw: number;
}

/** Local → world for a point on the ground plane (matches three.js rotation.y = yaw plus translation). */
export function localToWorldXZ(pose: BuildingPose, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(pose.yaw);
  const s = Math.sin(pose.yaw);
  return { x: pose.x + c * lx + s * lz, z: pose.z - s * lx + c * lz };
}

/** Placement footprint of a module with local size `spec.footprint` at `pose` (exact OBB, AABB pre-check). */
export function footprintAt(id: string, layer: PlacementLayer, spec: { footprint: { w: number; d: number } }, pose: BuildingPose, margin = 0): Footprint {
  return footprintOf({ id, layer, x: pose.x, z: pose.z, w: spec.footprint.w, d: spec.footprint.d, rotY: pose.yaw, margin });
}

/**
 * World-space AABBs for local colliders. A yawed box becomes the AABB of its rotated corners, so
 * quarter turns (0/90/180/270°) are exact and other angles are conservative.
 */
export function collidersAt<T extends { minX: number; maxX: number; minZ: number; maxZ: number }>(
  colliders: readonly T[],
  pose: BuildingPose,
): T[] {
  return colliders.map((col) => {
    const pts = [
      localToWorldXZ(pose, col.minX, col.minZ),
      localToWorldXZ(pose, col.maxX, col.minZ),
      localToWorldXZ(pose, col.minX, col.maxZ),
      localToWorldXZ(pose, col.maxX, col.maxZ),
    ];
    return {
      ...col,
      minX: Math.min(...pts.map((p) => p.x)),
      maxX: Math.max(...pts.map((p) => p.x)),
      minZ: Math.min(...pts.map((p) => p.z)),
      maxZ: Math.max(...pts.map((p) => p.z)),
    };
  });
}

function obbOf(b: Box): Obb {
  return b.obb ?? { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, hw: (b.maxX - b.minX) / 2, hd: (b.maxZ - b.minZ) / 2, rotY: 0 };
}

/** Separating-axis test on two oriented rects, each grown by its margin. Touching is not overlap. */
function obbHits(a: Obb, ma: number, b: Obb, mb: number): boolean {
  const axes: Array<[number, number]> = [];
  for (const o of [a, b]) {
    axes.push([Math.cos(o.rotY), -Math.sin(o.rotY)], [Math.sin(o.rotY), Math.cos(o.rotY)]);
  }
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  for (const [ux, uz] of axes) {
    const radius = (o: Obb, m: number) => {
      const lx = Math.cos(o.rotY);
      const lz = -Math.sin(o.rotY);
      return (o.hw + m) * Math.abs(lx * ux + lz * uz) + (o.hd + m) * Math.abs(lz * ux - lx * uz);
    };
    if (Math.abs(dx * ux + dz * uz) >= radius(a, ma) + radius(b, mb)) return false;
  }
  return true;
}

/** Strict overlap: boxes that merely touch do not overlap. */
function hits(a: Box, ma: number, b: Box, mb: number): boolean {
  const aabb =
    a.minX - ma < b.maxX + mb && b.minX - mb < a.maxX + ma &&
    a.minZ - ma < b.maxZ + mb && b.minZ - mb < a.maxZ + ma;
  if (!aabb || (!a.obb && !b.obb)) return aabb;
  return obbHits(obbOf(a), ma, obbOf(b), mb);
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

/** Reserve a yawed rect (centre/size, three.js rotation.y) as a road, sidewalk, fence or plaza. */
export function reserveOriented(id: string, kind: ReservedKind, x: number, z: number, w: number, d: number, rotY: number) {
  const f = footprintOf({ id, layer: 'frontage', x, z, w, d, rotY });
  placement.reserve({ id, kind, minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ, obb: f.obb });
}

/**
 * Reserve a strip that follows a curve in z: for x in [x0, x1], covers z in [zA, zB] shifted by curveZ(x).
 * Sampled every `step` metres into yawed slices that follow the curve tangent.
 */
export function reserveCurvedStrip(
  id: string, kind: ReservedKind, x0: number, x1: number, step: number, zA: number, zB: number,
  curveZ: (x: number) => number,
) {
  const n = Math.max(1, Math.ceil((x1 - x0) / step));
  const thickness = Math.abs(zB - zA);
  const midZ = (zA + zB) / 2;
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    const za = curveZ(a);
    const zb = curveZ(b);
    const theta = Math.atan2(zb - za, b - a);
    // 5% extra length so neighbouring slices overlap instead of leaving gaps at bends
    reserveOriented(`${id}-${i}`, kind, (a + b) / 2, midZ + (za + zb) / 2, Math.hypot(b - a, zb - za) * 1.05,
      thickness * Math.cos(theta), -theta);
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
