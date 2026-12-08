import { MAX_CUSTOM_MARKERS, type CustomMapMarker, type MarkerCategory } from '../map/mapMarkers';
import { createEmptyDiscoveryMask, encodeDiscoveryMask, revealWorldCircle } from '../map/discovery';
import { mapLandmarks } from './mapLandmarks';
import { loadPlayer, type PlayerSave } from './playerSave';
import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';
import type { MapPoint } from './worldMap';
import type { WorldMapProgress } from './worldMapState';

const KEY = 'dn_ha_world_map_v4';
const OLD_KEYS = ['dn_ha_world_map_v3', 'dn_ha_world_map_v2', 'dn_ha_world_map_v1'];
const landmarkIds = new Set(mapLandmarks.map(({ id }) => id));
const validCategories = new Set<MarkerCategory>(['landmarks', 'food', 'quests', 'board', 'bus', 'custom']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMapPoint(value: unknown): value is MapPoint {
  return isRecord(value) && typeof value.u === 'number' && typeof value.v === 'number' &&
    value.u >= 0 && value.u <= 1 && value.v >= 0 && value.v <= 1;
}

function sanitizeCustomMarkers(raw: unknown): CustomMapMarker[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomMapMarker[] = [];
  for (const item of raw as unknown[]) {
    if (out.length >= MAX_CUSTOM_MARKERS) break;
    if (!isRecord(item) || !isMapPoint(item) || typeof item.id !== 'string' || typeof item.name !== 'string') {
      continue;
    }
    out.push({
      id: item.id,
      name: item.name.slice(0, 40) || 'Điểm đánh dấu',
      u: item.u,
      v: item.v,
      regionId: typeof item.regionId === 'string' ? item.regionId : undefined,
    });
  }
  return out;
}

function readSave(storage: Pick<Storage, 'getItem'>, key: string) {
  try {
    const raw = storage.getItem(key);
    const parsed: unknown = raw === null ? null : JSON.parse(raw);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** Restores v4, or keeps only non-positional progress from the newest valid older save. */
export function readWorldMapProgress(
  storage: Pick<Storage, 'getItem'>,
  savedPlayer?: PlayerSave,
): WorldMapProgress {
  const current = readSave(storage, KEY);
  let saved = current;
  for (const key of OLD_KEYS) {
    if (saved) break;
    saved = readSave(storage, key);
  }
  if (!saved) return { waypoint: null, discovered: [] };

  const { discovered, trackedLandmarkId, hiddenCategories, minimapRotate } = saved;
  const progress: WorldMapProgress = {
    waypoint: null,
    discovered: Array.isArray(discovered)
      ? discovered.filter((id): id is string => typeof id === 'string' && landmarkIds.has(id))
      : [],
    trackedLandmarkId: typeof trackedLandmarkId === 'string' && landmarkIds.has(trackedLandmarkId)
      ? trackedLandmarkId : null,
    hiddenCategories: Array.isArray(hiddenCategories)
      ? hiddenCategories.filter((category): category is MarkerCategory =>
        typeof category === 'string' && validCategories.has(category as MarkerCategory))
      : [],
    minimapRotate: minimapRotate === true,
  };

  if (current) {
    progress.waypoint = isMapPoint(current.waypoint) ? { u: current.waypoint.u, v: current.waypoint.v } : null;
    progress.customMarkers = sanitizeCustomMarkers(current.customMarkers);
    if (typeof current.revealedMask === 'string') progress.revealedMask = current.revealedMask;
  } else if (savedPlayer?.regionId === MY_KHE_BEACH_REGION.id) {
    const mask = createEmptyDiscoveryMask();
    revealWorldCircle(mask, savedPlayer.x, savedPlayer.z);
    progress.revealedMask = encodeDiscoveryMask(mask);
  }

  return progress;
}

export function loadWorldMap(): WorldMapProgress {
  try {
    return readWorldMapProgress(window.localStorage, loadPlayer());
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
