import type { ColliderAABB, WalkSurface } from '../types/game';

// Vertices wind counterclockwise in XZ. Cache inward normals and the
// intersection of adjacent unit-offset edges for radius-aware clamping.
const geometry = new WeakMap<WalkSurface, ReturnType<typeof prepare>>();
function prepare({ vertices }: WalkSurface) {
  const edges = vertices.map((a, i) => {
    const b = vertices[(i + 1) % 4];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: (a.z - b.z) / length, z: (b.x - a.x) / length };
  });
  return {
    vertices: vertices.map((a, i) => {
      const edge = edges[i];
      const previous = edges[(i + 3) % 4];
      const scale = 1 / (1 + edge.x * previous.x + edge.z * previous.z);
      return { ...a, nx: (edge.x + previous.x) * scale, nz: (edge.z + previous.z) * scale };
    }),
    edges,
    minX: Math.min(...vertices.map(({ x }) => x)), maxX: Math.max(...vertices.map(({ x }) => x)),
    minZ: Math.min(...vertices.map(({ z }) => z)), maxZ: Math.max(...vertices.map(({ z }) => z)),
  };
}

function getGeometry(surface: WalkSurface) {
  let data = geometry.get(surface);
  if (!data) {
    data = prepare(surface);
    geometry.set(surface, data);
  }
  return data;
}

export function prepareWalkSurfaces(surfaces: readonly WalkSurface[]) {
  surfaces.forEach(getGeometry);
}

export function walkSurfaceContains(surface: WalkSurface, x: number, z: number, radius = 0) {
  const { vertices, edges, minX, maxX, minZ, maxZ } = getGeometry(surface);
  if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
  for (let i = 0; i < 4; i++) {
    const a = vertices[i];
    const n = edges[i];
    if ((x - a.x) * n.x + (z - a.z) * n.z < radius - 1e-8) return false;
  }
  return true;
}

export function clampToWalkSurface(surface: WalkSurface, x: number, z: number, radius: number,
  out: { x: number; z: number }, best: number): number {
  const { vertices, minX, maxX, minZ, maxZ } = getGeometry(surface);
  if (Math.max(minX - x, x - maxX, 0) ** 2 + Math.max(minZ - z, z - maxZ, 0) ** 2 >= best) return best;
  if (walkSurfaceContains(surface, x, z, radius)) {
    out.x = x;
    out.z = z;
    return 0;
  }
  for (let i = 0; i < 4; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % 4];
    const ax = a.x + a.nx * radius;
    const az = a.z + a.nz * radius;
    const dx = b.x + b.nx * radius - ax;
    const dz = b.z + b.nz * radius - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const distance = (x - px) ** 2 + (z - pz) ** 2;
    if (distance >= best) continue;
    best = distance;
    out.x = px;
    out.z = pz;
  }
  return best;
}

export function obstacleContains(box: ColliderAABB, x: number, z: number) {
  const dx = x - (box.minX + box.maxX) / 2;
  const dz = z - (box.minZ + box.maxZ) / 2;
  if (box.circleRadius !== undefined) return dx * dx + dz * dz < box.circleRadius ** 2;
  const sin = Math.sin(box.yaw ?? 0);
  const cos = Math.cos(box.yaw ?? 0);
  return Math.abs(cos * dx - sin * dz) < (box.maxX - box.minX) / 2 &&
    Math.abs(sin * dx + cos * dz) < (box.maxZ - box.minZ) / 2;
}
