import type { PlayerWorldPose } from '../types/game';
import { mapLandmarks } from './mapLandmarks';
import { mapRegions } from './mapRegions';
import { mapHeading, worldToMap, type MapPoint } from './worldMap';

export interface WorldMapProgress {
  waypoint: MapPoint | null;
  discovered: string[];
}

export interface WorldMapPlayer {
  pose: PlayerWorldPose;
  point: MapPoint | undefined;
  heading: number;
  location: string;
}

export function getWorldMapPlayer(pose: PlayerWorldPose): WorldMapPlayer {
  const region = mapRegions[pose.regionId];
  const local = region?.locations.find((area) =>
    pose.x > area.minX && pose.x < area.maxX && pose.z >= area.minZ && pose.z <= area.maxZ,
  );
  return {
    pose,
    point: worldToMap(pose.regionId, pose.x, pose.z),
    heading: mapHeading(pose),
    location: local?.name ?? region?.name ?? pose.regionName,
  };
}

export function discoverLandmarks(progress: WorldMapProgress, pose: PlayerWorldPose): WorldMapProgress {
  const nearby = mapLandmarks.filter(({ id, anchor }) =>
    anchor?.regionId === pose.regionId && !progress.discovered.includes(id) &&
    Math.hypot(anchor.x - pose.x, anchor.z - pose.z) <= 12,
  );
  return nearby.length ? { ...progress, discovered: [...progress.discovered, ...nearby.map(({ id }) => id)] } : progress;
}
