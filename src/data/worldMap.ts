import { MAP_HEIGHT, MAP_WIDTH, mapRegions, type MapPoint } from './mapRegions';
import type { PlayerWorldPose } from '../types/game';

export { MAP_WIDTH, MAP_HEIGHT, type MapPoint } from './mapRegions';

export function worldToMap(regionId: string, x: number, z: number): MapPoint | undefined {
  const region = mapRegions[regionId];
  if (!region) return undefined;
  const { projection, shoreZ } = region;
  // World +X is north (up on screen), and +Z is east (toward the sea).
  const north = -x * projection.northScale;
  return {
    u: projection.shoreAnchor.u + (z - shoreZ) * projection.eastScale + north * projection.coastDrift,
    v: projection.shoreAnchor.v + north,
  };
}

export function mapToWorld(regionId: string, point: MapPoint) {
  const region = mapRegions[regionId];
  if (!region) return undefined;
  const { projection, shoreZ } = region;
  const north = point.v - projection.shoreAnchor.v;
  return {
    x: -north / projection.northScale,
    z: shoreZ + (point.u - projection.shoreAnchor.u - north * projection.coastDrift) / projection.eastScale,
  };
}

export function mapHeading(pose: PlayerWorldPose): number {
  const a = worldToMap(pose.regionId, pose.x, pose.z);
  const b = worldToMap(pose.regionId, pose.x + pose.facingX, pose.z + pose.facingZ);
  if (!a || !b) return 0;
  return Math.atan2((b.u - a.u) * MAP_WIDTH, (a.v - b.v) * MAP_HEIGHT) * 180 / Math.PI;
}

export function playableRegionAt(point: MapPoint): string | undefined {
  return Object.keys(mapRegions).find((id) => {
    const world = mapToWorld(id, point);
    const region = mapRegions[id];
    return world && region && region.areas.some((area) =>
      world.x >= area.minX && world.x <= area.maxX && world.z >= area.minZ && world.z <= area.maxZ,
    );
  });
}

export function isPlayableMapPoint(point: MapPoint): boolean {
  return playableRegionAt(point) !== undefined;
}

export const playableMapAreas = Object.keys(mapRegions).flatMap((id) => {
  const region = mapRegions[id];
  if (!region) return [];
  return region.areas.map(({ minX, maxX, minZ, maxZ }) =>
    [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]].map(([x, z]) => worldToMap(id, x, z)!),
  );
});
