import {
  MAP_HEIGHT,
  MAP_WIDTH,
  mapRegions,
  WORLD_MAP_BOUNDS,
  WORLD_SPAN_X,
  WORLD_SPAN_Z,
  type MapPoint,
} from './mapRegions';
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

/**
 * Exact orthographic projection from world (x=North, z=East) to normalized map (u=East, v=South).
 * Because every region is rendered by the same top-down orthographic camera, worldToMap
 * matches the baked pixel-art map texture 1:1.
 */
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

export function worldToMap(regionId: string, x: number, z: number): MapPoint | undefined {
  if (!mapRegions[regionId]) return undefined;
  return worldXZToMap(x, z);
}

export function mapToWorld(regionId: string, point: MapPoint) {
  if (!mapRegions[regionId]) return undefined;
  return mapToWorldXZ(point);
}

export function mapHeading(pose: PlayerWorldPose): number {
  // World +X is North (0 deg, up on map), World +Z is East (+90 deg, right on map)
  return (Math.atan2(pose.facingZ, pose.facingX) * 180) / Math.PI;
}

export function playableRegionAt(point: MapPoint): string | undefined {
  return Object.keys(mapRegions).find((id) => {
    const region = mapRegions[id];
    if (!region || region.locked) return false;
    const world = mapToWorldXZ(point);
    return region.areas.some(
      (area) =>
        world.x >= area.minX &&
        world.x <= area.maxX &&
        world.z >= area.minZ &&
        world.z <= area.maxZ,
    );
  });
}

export function isPlayableMapPoint(point: MapPoint): boolean {
  return playableRegionAt(point) !== undefined;
}

export const playableMapAreas = Object.keys(mapRegions).flatMap((id) => {
  const region = mapRegions[id];
  if (!region || region.locked) return [];
  return region.areas.map(({ minX, maxX, minZ, maxZ }) =>
    [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
    ].map(([x, z]) => worldXZToMap(x, z)),
  );
});

export function mapDistanceMeters(a: MapPoint, b: MapPoint): number {
  const wa = mapToWorldXZ(a);
  const wb = mapToWorldXZ(b);
  return Math.hypot(wa.x - wb.x, wa.z - wb.z);
}

export { MAP_WIDTH as LOGICAL_MAP_WIDTH, MAP_HEIGHT as LOGICAL_MAP_HEIGHT };
