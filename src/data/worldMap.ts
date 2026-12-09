import { MAP_HEIGHT, MAP_WIDTH, mapRegions, type MapPoint } from './mapRegions';
import { projectMapPoint, REGIONAL_MAP_VIEW, unprojectMapPoint } from './mapProjection';
import { AVENUE_STREET_OUTLINE } from './avenueWalk';
import { COASTAL_STREET_OUTLINE } from './coastalWalk';
import { AVENUE_SIDEWALK_START_Z, AVENUE_WALK_END_Z } from './eastSeaPark';
import { obstacleContains, walkSurfaceContains } from '../engine/walkSurfaces';
import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';
import type { PlayerWorldPose } from '../types/game';

export {
  MAP_WIDTH,
  MAP_HEIGHT,
  MAP_PIXEL_WIDTH,
  MAP_PIXEL_HEIGHT,
  type MapPoint,
} from './mapRegions';

/** Projects scene metres into canonical normalized map coordinates. */
export function worldXZToMap(x: number, z: number): MapPoint {
  return projectMapPoint(REGIONAL_MAP_VIEW, x, z);
}

export function mapToWorldXZ(point: MapPoint): { x: number; z: number } {
  return unprojectMapPoint(REGIONAL_MAP_VIEW, point);
}

export function worldToMap(regionId: string, x: number, z: number): MapPoint | undefined {
  return Object.hasOwn(mapRegions, regionId) ? worldXZToMap(x, z) : undefined;
}

export function mapToWorld(regionId: string, point: MapPoint): { x: number; z: number } | undefined {
  return Object.hasOwn(mapRegions, regionId) ? mapToWorldXZ(point) : undefined;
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
    const { streetWalkSurfaces, streetObstacles } = MY_KHE_BEACH_REGION.bounds;
    if (id === MY_KHE_BEACH_REGION.id && streetObstacles?.some((box) => obstacleContains(box, world.x, world.z))) {
      return false;
    }
    return (id === MY_KHE_BEACH_REGION.id && streetWalkSurfaces?.some(
      (surface) => walkSurfaceContains(surface, world.x, world.z),
    )) || region.areas.some(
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
  // The older sidewalk rectangles are contained in the avenue outline.
  const areas = region.areas
    .filter(({ minZ, maxZ }) => id !== MY_KHE_BEACH_REGION.id ||
      minZ !== AVENUE_WALK_END_Z || maxZ !== AVENUE_SIDEWALK_START_Z)
    .map(({ minX, maxX, minZ, maxZ }) => [
      worldXZToMap(minX, minZ), worldXZToMap(maxX, minZ),
      worldXZToMap(maxX, maxZ), worldXZToMap(minX, maxZ),
    ]);
  if (id === MY_KHE_BEACH_REGION.id) {
    areas.push(AVENUE_STREET_OUTLINE.map(({ x, z }) => worldToMap(id, x, z)!));
    areas.push(COASTAL_STREET_OUTLINE.map(({ x, z }) => worldToMap(id, x, z)!));
  }
  return areas;
});

/** Straight-line horizontal distance in metres. */
export function mapDistanceMeters(a: MapPoint, b: MapPoint): number {
  const wa = mapToWorldXZ(a);
  const wb = mapToWorldXZ(b);
  return Math.hypot(wa.x - wb.x, wa.z - wb.z);
}

export { MAP_WIDTH as LOGICAL_MAP_WIDTH, MAP_HEIGHT as LOGICAL_MAP_HEIGHT };
