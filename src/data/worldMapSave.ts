import { mapLandmarks } from './mapLandmarks';
import { isPlayableMapPoint, worldToMap, type MapPoint } from './worldMap';
import type { WorldMapProgress } from './worldMapState';

const LEGACY_KEY = 'dn_ha_world_map_v1';
const KEY = 'dn_ha_world_map_v2';

function migrateWaypoint(point: MapPoint): MapPoint | undefined {
  // Restore world coordinates from the previous 760 × 690 drawing.
  const offsetY = point.v * 690 - 470;
  const x = -offsetY / 0.77;
  const z = 7.8 + (point.u * 760 - 453 - offsetY * 0.18) / 1.04;
  return worldToMap('my-khe-beach', x, z);
}

export function loadWorldMap(): WorldMapProgress {
  try {
    const current = window.localStorage.getItem(KEY);
    const saved = JSON.parse(current ?? window.localStorage.getItem(LEGACY_KEY) ?? '{}');
    const rawWaypoint = saved?.waypoint;
    const waypoint = Number.isFinite(rawWaypoint?.u) && Number.isFinite(rawWaypoint?.v)
      ? current === null ? migrateWaypoint(rawWaypoint) : rawWaypoint as MapPoint
      : undefined;
    return {
      waypoint: waypoint && isPlayableMapPoint(waypoint)
        ? { u: waypoint.u, v: waypoint.v } : null,
      discovered: mapLandmarks.filter(({ id }) =>
        Array.isArray(saved?.discovered) && saved.discovered.includes(id),
      ).map(({ id }) => id),
    };
  } catch {
    return { waypoint: null, discovered: [] };
  }
}

export function saveWorldMap(progress: WorldMapProgress) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // The map remains usable when browser storage is unavailable.
  }
}
