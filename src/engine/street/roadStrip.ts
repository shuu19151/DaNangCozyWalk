import { BufferGeometry, Float32BufferAttribute, Vector2 } from 'three';

export interface RoadStripPoint {
  x: number;
  z: number;
  heading: number;
}

export type RoadCenterline = (station: number, offset: number, out: RoadStripPoint) => void;
export type StripUV = (point: RoadStripPoint, stationIndex: number, edge: 0 | 1, out: Vector2) => void;

/** Joins two sampled edges. Their order must give an upward face along the station direction. */
export function buildRoadStrip(
  stations: readonly number[],
  centerline: RoadCenterline,
  offsets: readonly [number, number],
  height: number,
  projectUV: StripUV,
): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const point = { x: 0, z: 0, heading: 0 };
  const uv = new Vector2();

  for (const [i, station] of stations.entries()) {
    for (const edge of [0, 1] as const) {
      centerline(station, offsets[edge], point);
      projectUV(point, i, edge, uv);
      positions.push(point.x, height, point.z);
      uvs.push(uv.x, uv.y);
    }
    if (i < stations.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
