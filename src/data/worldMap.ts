import {
  AVENUE_END_Z_ON_MAP,
  MAP_HEIGHT,
  MAP_WIDTH,
  mapRegions,
  WORLD_MAP_BOUNDS,
  WORLD_SPAN_X,
  WORLD_SPAN_Z,
  type MapPoint,
} from './mapRegions';
import { EAST_SEA_PARK, AVENUE_SIDEWALK_START_Z, AVENUE_SIDEWALK_WIDTH, AVENUE_WALK_END_Z } from './eastSeaPark';
import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';
import type { PlayerWorldPose } from '../types/game';

export {
  MAP_WIDTH,
  MAP_HEIGHT,
  MAP_PIXEL_WIDTH,
  MAP_PIXEL_HEIGHT,
  WORLD_MAP_BOUNDS,
  WORLD_SPAN_X,
  WORLD_SPAN_Z,
  type MapPoint,
} from './mapRegions';

// Cartographic coordinates for GPS landmarks and the city-wide backdrop.
export function worldXZToMap(x: number, z: number): MapPoint {
  return {
    u: (z - WORLD_MAP_BOUNDS.minZ) / WORLD_SPAN_Z,
    v: (WORLD_MAP_BOUNDS.maxX - x) / WORLD_SPAN_X,
  };
}

export function mapToWorldXZ(point: MapPoint): { x: number; z: number } {
  return {
    x: WORLD_MAP_BOUNDS.maxX - point.v * WORLD_SPAN_X,
    z: WORLD_MAP_BOUNDS.minZ + point.u * WORLD_SPAN_Z,
  };
}

// The modeled avenue is wider and longer than its footprint on the city map.
// Keep the plaza and beach at their original scale and fit the inland approach
// to the illustrated turn from Võ Nguyên Giáp into Phạm Văn Đồng.
const worldDepths = [
  -140, EAST_SEA_PARK.secondJunctionZ, AVENUE_WALK_END_Z,
  AVENUE_SIDEWALK_START_Z - 2, AVENUE_SIDEWALK_START_Z, EAST_SEA_PARK.rearZ,
];
// Preserve the calibrated sidewalk corner just inland of the coastal road.
const mapDepths = [-140, AVENUE_END_Z_ON_MAP, AVENUE_END_Z_ON_MAP + 3, -22.8, -21.6, EAST_SEA_PARK.rearZ];
const sidewalkEdge = EAST_SEA_PARK.avenueHalfWidth + AVENUE_SIDEWALK_WIDTH;
const districtEdge = 48;

function interpolate(value: number, from: number[], to: number[]): number {
  for (let i = 1; i < from.length; i++) {
    if (value < from[0] || value > from[i]) continue;
    const t = (value - from[i - 1]) / (from[i] - from[i - 1]);
    return to[i - 1] + t * (to[i] - to[i - 1]);
  }
  return value;
}

function avenueMapEdge(z: number): number {
  const blend = Math.min(1, Math.max(0, (EAST_SEA_PARK.rearZ - z) /
    (EAST_SEA_PARK.rearZ - AVENUE_SIDEWALK_START_Z)));
  const westBlend = Math.min(1, Math.max(0, (z + 140) / (AVENUE_WALK_END_Z + 140)));
  return sidewalkEdge + (3.6 - sidewalkEdge) * blend * westBlend;
}

export function worldToMap(regionId: string, x: number, z: number): MapPoint | undefined {
  if (!mapRegions[regionId]) return undefined;
  if (regionId !== MY_KHE_BEACH_REGION.id) return worldXZToMap(x, z);
  const mappedX = Math.sign(x) * interpolate(Math.abs(x),
    [0, sidewalkEdge, districtEdge], [0, avenueMapEdge(z), districtEdge]);
  return worldXZToMap(mappedX, interpolate(z, worldDepths, mapDepths));
}

export function mapToWorld(regionId: string, point: MapPoint) {
  if (!mapRegions[regionId]) return undefined;
  const world = mapToWorldXZ(point);
  if (regionId !== MY_KHE_BEACH_REGION.id) return world;
  const z = interpolate(world.z, mapDepths, worldDepths);
  return {
    x: Math.sign(world.x) * interpolate(Math.abs(world.x),
      [0, avenueMapEdge(z), districtEdge], [0, sidewalkEdge, districtEdge]),
    z,
  };
}

export function mapHeading(pose: PlayerWorldPose): number {
  // World +X is North (0 deg, up on map), World +Z is East (+90 deg, right on map)
  return (Math.atan2(pose.facingZ, pose.facingX) * 180) / Math.PI;
}

export function playableRegionAt(point: MapPoint): string | undefined {
  return Object.keys(mapRegions).find((id) => {
    const region = mapRegions[id];
    if (!region || region.locked) return false;
    const world = mapToWorld(id, point);
    if (!world) return false;
    const epsilon = 1e-8;
    return region.areas.some(
      (area) =>
        world.x >= area.minX - epsilon &&
        world.x <= area.maxX + epsilon &&
        world.z >= area.minZ - epsilon &&
        world.z <= area.maxZ + epsilon,
    );
  });
}

export function isPlayableMapPoint(point: MapPoint): boolean {
  return playableRegionAt(point) !== undefined;
}

export const playableMapAreas = Object.keys(mapRegions).flatMap((id) => {
  const region = mapRegions[id];
  if (!region || region.locked) return [];
  return region.areas.map(({ minX, maxX, minZ, maxZ }) => {
    const depths = [minZ, ...worldDepths.filter((z) => z > minZ && z < maxZ), maxZ];
    return [
      ...depths.map((z) => worldToMap(id, minX, z)!),
      ...depths.reverse().map((z) => worldToMap(id, maxX, z)!),
    ];
  });
});

export function mapDistanceMeters(a: MapPoint, b: MapPoint): number {
  const wa = mapToWorldXZ(a);
  const wb = mapToWorldXZ(b);
  return Math.hypot(wa.x - wb.x, wa.z - wb.z);
}

export { MAP_WIDTH as LOGICAL_MAP_WIDTH, MAP_HEIGHT as LOGICAL_MAP_HEIGHT };
