import type { PlayerWorldPose } from '../types/game';
import {
  decodeDiscoveryMask,
  DEFAULT_REVEAL_RADIUS_METRES,
  encodeDiscoveryMask,
  LANDMARK_REVEAL_RADIUS_METRES,
  revealWorldCircle,
} from '../map/discovery';
import type { CustomMapMarker, MarkerCategory } from '../map/mapMarkers';
import { mapLandmarks } from './mapLandmarks';
import { mapHeading, worldToMap, type MapPoint } from './worldMap';

export interface WorldMapProgress {
  waypoint: MapPoint | null;
  discovered: string[];
  /** Compact base64-encoded fog-of-war bit array (added field; backwards compatible). */
  revealedMask?: string;
  /** Up to 10 custom player pin markers with optional names (added field). */
  customMarkers?: CustomMapMarker[];
  /** Optional tracked landmark ID set via "Đặt làm điểm đến" (added field). */
  trackedLandmarkId?: string | null;
  /** Optional hidden legend categories (added field). */
  hiddenCategories?: MarkerCategory[];
  /** Corner minimap orientation preference: true = rotate with camera, false = north-up (added field). */
  minimapRotate?: boolean;
}

export interface WorldMapPlayer {
  pose: PlayerWorldPose;
  point: MapPoint | undefined;
  heading: number;
  location: string;
}

export function getWorldMapPlayer(pose: PlayerWorldPose): WorldMapPlayer {
  return {
    pose,
    point: worldToMap(pose.regionId, pose.x, pose.z),
    heading: mapHeading(pose),
    location: pose.zone.mapLabel,
  };
}

/** A tracked landmark is resolved by ID, independently of saved waypoint UVs. */
export function getMapWaypoint(progress: WorldMapProgress): MapPoint | null {
  if (!progress.trackedLandmarkId) return progress.waypoint;
  const anchor = mapLandmarks.find(({ id }) => id === progress.trackedLandmarkId)?.anchor;
  return anchor ? worldToMap(anchor.regionId, anchor.x, anchor.z) ?? null : null;
}

/**
 * Discovers nearby landmarks and reveals the compact fog-of-war bit array (25 m radius)
 * around the player's position. Returns the exact same reference if nothing changed.
 */
export function discoverLandmarks(
  progress: WorldMapProgress,
  pose: PlayerWorldPose,
): WorldMapProgress {
  const nearby = mapLandmarks.filter(
    ({ id, anchor }) =>
      anchor?.regionId === pose.regionId &&
      !progress.discovered.includes(id) &&
      Math.hypot(anchor.x - pose.x, anchor.z - pose.z) <= 14,
  );

  const mask = decodeDiscoveryMask(progress.revealedMask);
  let maskChanged = revealWorldCircle(mask, pose.x, pose.z, DEFAULT_REVEAL_RADIUS_METRES);
  for (const { anchor } of nearby) {
    if (anchor && revealWorldCircle(mask, anchor.x, anchor.z, LANDMARK_REVEAL_RADIUS_METRES)) {
      maskChanged = true;
    }
  }

  if (!nearby.length && !maskChanged && progress.revealedMask) {
    return progress;
  }

  return {
    ...progress,
    discovered: nearby.length
      ? [...progress.discovered, ...nearby.map(({ id }) => id)]
      : progress.discovered,
    revealedMask: encodeDiscoveryMask(mask),
  };
}
