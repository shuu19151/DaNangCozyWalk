import { mapLandmarks, type LandmarkIconKind } from '../data/mapLandmarks';
import { mapToWorldXZ, worldToMap, worldXZToMap, type MapPoint } from '../data/worldMap';
import type { RegionDefinition } from '../types/game';

export type MarkerCategory =
  | 'landmarks'
  | 'food'
  | 'quests'
  | 'board'
  | 'bus'
  | 'custom';

export interface CustomMapMarker {
  id: string;
  name: string;
  u: number;
  v: number;
  regionId?: string;
}

export const MAX_CUSTOM_MARKERS = 10;

export interface MapMarkerItem {
  id: string;
  category: MarkerCategory;
  name: string;
  description: string;
  u: number;
  v: number;
  worldX: number;
  worldZ: number;
  icon: LandmarkIconKind | 'food' | 'quest' | 'board' | 'bus' | 'pin';
  minZoom: number;
  discovered?: boolean;
  locked?: boolean;
  landmarkId?: string;
}

export const MARKER_CATEGORY_META: ReadonlyArray<{
  id: MarkerCategory;
  label: string;
  color: string;
  symbol: string;
}> = [
  { id: 'landmarks', label: 'Địa danh', color: '#f3d47a', symbol: '★' },
  { id: 'food', label: 'Quán ăn / Cà phê', color: '#f08b5a', symbol: '🍜' },
  { id: 'quests', label: 'Người giao việc (!)', color: '#ffd447', symbol: '!' },
  { id: 'board', label: 'Bảng tin / Chỉ dẫn', color: '#a8d69a', symbol: '▤' },
  { id: 'bus', label: 'Trạm xe buýt', color: '#6ec5e9', symbol: 'B' },
  { id: 'custom', label: 'Điểm đánh dấu', color: '#f5b75c', symbol: '◆' },
];

/** Default coastal bus stops along Võ Nguyên Giáp / Phạm Văn Đồng for My Khe Beach. */
const REGION_BUS_STOPS: Readonly<
  Record<string, ReadonlyArray<{ id: string; name: string; description: string; x: number; z: number }>>
> = {
  'my-khe-beach': [
    {
      id: 'bus-east-sea',
      name: 'Trạm buýt Biển Đông',
      description: 'Tuyến ven biển nối bán đảo Sơn Trà và Ngũ Hành Sơn.',
      x: 16,
      z: -16.5,
    },
    {
      id: 'bus-my-khe-south',
      name: 'Trạm buýt Mỹ Khê Nam',
      description: 'Điểm dừng gần bãi cát phía nam và dãy quán hải sản.',
      x: -46,
      z: -16.5,
    },
  ],
};

/**
 * Builds the full set of interactive map markers directly from the active RegionDefinition,
 * landmark data, and saved custom player pins.
 */
export function buildMapMarkers(
  region: RegionDefinition,
  discoveredIds: ReadonlyArray<string>,
  customMarkers: ReadonlyArray<CustomMapMarker>,
): MapMarkerItem[] {
  const items: MapMarkerItem[] = [];

  // 1. Landmarks (explorable + locked)
  for (const lm of mapLandmarks) {
    // Regional GPS landmarks are enabled with the city overview.
    if (!lm.anchor) continue;
    const pt = worldToMap(lm.anchor.regionId, lm.anchor.x, lm.anchor.z) ?? worldXZToMap(lm.anchor.x, lm.anchor.z);
    items.push({
      id: `lm-${lm.id}`,
      landmarkId: lm.id,
      category: 'landmarks',
      name: lm.name,
      description: lm.description,
      u: pt.u,
      v: pt.v,
      worldX: lm.worldX,
      worldZ: lm.worldZ,
      icon: lm.icon,
      minZoom: lm.minZoom,
      discovered: discoveredIds.includes(lm.id),
      locked: lm.locked,
    });
  }

  // 2. Food stalls & seaside cafes from RegionDefinition.buildings
  for (const b of region.buildings) {
    if (b.style === 'cafe' || b.style === 'kiosk') {
      const pt = worldToMap(region.id, b.x, b.z) ?? worldXZToMap(b.x, b.z);
      items.push({
        id: `food-${b.id}`,
        category: 'food',
        name: b.name,
        description: b.style === 'cafe' ? 'Quán cà phê ven lối dạo biển Mỹ Khê.' : 'Quầy nước giải khát & dừa tươi bên bờ biển.',
        u: pt.u,
        v: pt.v,
        worldX: b.x,
        worldZ: b.z,
        icon: 'food',
        minZoom: 1.5,
      });
    }
  }

  // 3. Street food vendors / notable locals (NPCs)
  for (const npc of region.npcs) {
    const isFood =
      npc.spriteRole === 'street_food_vendor' ||
      npc.spriteRole === 'coconut_seller' ||
      npc.spriteRole === 'bartender';
    const pt = worldToMap(region.id, npc.x, npc.z) ?? worldXZToMap(npc.x, npc.z);
    if (isFood) {
      items.push({
        id: `npc-food-${npc.id}`,
        category: 'food',
        name: `${npc.name} · ${npc.role}`,
        description: npc.dialogue[0] ?? 'Quầy hàng thân thiện ven biển.',
        u: pt.u,
        v: pt.v,
        worldX: npc.x,
        worldZ: npc.z,
        icon: 'food',
        minZoom: 1.85,
      });
    } else if (npc.spriteRole === 'fisherman' || npc.spriteRole === 'tourist') {
      items.push({
        id: `quest-${npc.id}`,
        category: 'quests',
        name: npc.name,
        description: `${npc.role} — Trò chuyện để nghe chuyện thú vị quanh Mỹ Khê.`,
        u: pt.u,
        v: pt.v,
        worldX: npc.x,
        worldZ: npc.z,
        icon: 'quest',
        minZoom: 1.65,
      });
    }
  }

  // 4. Signboards / quest board
  for (const sign of region.signboards) {
    const pt = worldToMap(region.id, sign.x, sign.z) ?? worldXZToMap(sign.x, sign.z);
    items.push({
      id: `board-${sign.id}`,
      category: 'board',
      name: sign.title,
      description: sign.lines[0] ?? 'Bảng thông tin du lịch & chỉ dẫn lối đi.',
      u: pt.u,
      v: pt.v,
      worldX: sign.x,
      worldZ: sign.z,
      icon: 'board',
      minZoom: 1.55,
    });
  }

  // 5. Bus stops
  const stops = REGION_BUS_STOPS[region.id] ?? [];
  for (const stop of stops) {
    const pt = worldToMap(region.id, stop.x, stop.z) ?? worldXZToMap(stop.x, stop.z);
    items.push({
      id: stop.id,
      category: 'bus',
      name: stop.name,
      description: stop.description,
      u: pt.u,
      v: pt.v,
      worldX: stop.x,
      worldZ: stop.z,
      icon: 'bus',
      minZoom: 1.35,
    });
  }

  // 6. Custom player markers (up to 10)
  for (const pin of customMarkers) {
    const { x, z } = mapToWorldXZ(pin);
    items.push({
      id: pin.id,
      category: 'custom',
      name: pin.name,
      description: 'Điểm đánh dấu riêng của bạn.',
      u: pin.u,
      v: pin.v,
      worldX: x,
      worldZ: z,
      icon: 'pin',
      minZoom: 0.5,
    });
  }

  return items;
}

export function createCustomMarker(
  point: MapPoint,
  existingCount: number,
  regionId?: string,
  customName?: string,
): CustomMapMarker {
  return {
    id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: customName?.trim() || `Điểm đánh dấu ${existingCount + 1}`,
    u: point.u,
    v: point.v,
    regionId,
  };
}
