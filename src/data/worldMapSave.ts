import { MAX_CUSTOM_MARKERS, type CustomMapMarker, type MarkerCategory } from '../map/mapMarkers';
import { mapLandmarks } from './mapLandmarks';
import { isPlayableMapPoint, type MapPoint } from './worldMap';
import type { WorldMapProgress } from './worldMapState';

const LEGACY_KEY = 'dn_ha_world_map_v1';
const KEY = 'dn_ha_world_map_v2';

const VALID_CATEGORIES = new Set<MarkerCategory>([
  'landmarks',
  'food',
  'quests',
  'board',
  'bus',
  'custom',
]);

function sanitizeCustomMarkers(raw: unknown): CustomMapMarker[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomMapMarker[] = [];
  for (const item of raw) {
    if (out.length >= MAX_CUSTOM_MARKERS) break;
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as CustomMapMarker).id === 'string' &&
      typeof (item as CustomMapMarker).name === 'string' &&
      Number.isFinite((item as CustomMapMarker).u) &&
      Number.isFinite((item as CustomMapMarker).v)
    ) {
      const m = item as CustomMapMarker;
      out.push({
        id: m.id,
        name: m.name.slice(0, 40) || 'Điểm đánh dấu',
        u: Math.max(0, Math.min(1, m.u)),
        v: Math.max(0, Math.min(1, m.v)),
        regionId: typeof m.regionId === 'string' ? m.regionId : undefined,
      });
    }
  }
  return out;
}

export function loadWorldMap(): WorldMapProgress {
  try {
    const current = window.localStorage.getItem(KEY);
    const saved = JSON.parse(current ?? window.localStorage.getItem(LEGACY_KEY) ?? '{}');
    const rawWaypoint = saved?.waypoint;
    const waypoint =
      Number.isFinite(rawWaypoint?.u) && Number.isFinite(rawWaypoint?.v)
        ? ({ u: rawWaypoint.u, v: rawWaypoint.v } as MapPoint)
        : undefined;

    const validLandmarkIds = new Set(mapLandmarks.map((l) => l.id));
    const discovered = Array.isArray(saved?.discovered)
      ? saved.discovered.filter((id: unknown): id is string => typeof id === 'string' && validLandmarkIds.has(id))
      : [];

    const trackedLandmarkId =
      typeof saved?.trackedLandmarkId === 'string' && validLandmarkIds.has(saved.trackedLandmarkId)
        ? saved.trackedLandmarkId
        : null;

    const hiddenCategories = Array.isArray(saved?.hiddenCategories)
      ? saved.hiddenCategories.filter((c: unknown): c is MarkerCategory =>
          typeof c === 'string' && VALID_CATEGORIES.has(c as MarkerCategory),
        )
      : [];

    return {
      waypoint: waypoint && (isPlayableMapPoint(waypoint) || trackedLandmarkId)
        ? { u: Math.max(0, Math.min(1, waypoint.u)), v: Math.max(0, Math.min(1, waypoint.v)) }
        : null,
      discovered,
      revealedMask: typeof saved?.revealedMask === 'string' ? saved.revealedMask : undefined,
      customMarkers: sanitizeCustomMarkers(saved?.customMarkers),
      trackedLandmarkId,
      hiddenCategories,
      minimapRotate: typeof saved?.minimapRotate === 'boolean' ? saved.minimapRotate : false,
    };
  } catch {
    return {
      waypoint: null,
      discovered: [],
      customMarkers: [],
      trackedLandmarkId: null,
      hiddenCategories: [],
      minimapRotate: false,
    };
  }
}

export function saveWorldMap(progress: WorldMapProgress) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // The map remains usable when browser storage is unavailable.
  }
}
