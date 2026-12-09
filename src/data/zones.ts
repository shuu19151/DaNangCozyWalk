import { AVENUE_WALK_MAX_X, AVENUE_WALK_MIN_Z } from './avenueWalk';
import {
  COASTAL_LAND_OUTER_Z,
  COASTAL_SEA_OUTER_Z,
  COASTAL_WALK_END,
  COASTAL_WALK_START,
} from './coastalWalk';
import { EAST_SEA_PARK } from './eastSeaPark';
import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';
import { getBayCurveOffsetZ } from '../engine/bayCurve';

export type ZonePeriod = 'dawn' | 'morning' | 'afternoon' | 'sunset' | 'night';

export interface ZoneBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface ZoneDefinition {
  id: string;
  regionId: string;
  name: string;
  subtitle: string;
  mapLabel: string;
  ambience: 'beach' | 'street';
  bounds: ZoneBounds;
  curveOffsetZ?: (x: number) => number;
  wording: Record<ZonePeriod, string>;
}

const coast = MY_KHE_BEACH_REGION.bounds;
const avenueOuterEdge = Math.max(...EAST_SEA_PARK.sideStreetXs.map(Math.abs));

export const ZONES = [
  {
    id: 'my-khe-beach',
    regionId: MY_KHE_BEACH_REGION.id,
    name: 'Bãi biển Mỹ Khê',
    subtitle: 'Bãi biển, lối dạo và quảng trường',
    mapLabel: 'Bãi biển Mỹ Khê',
    ambience: 'beach',
    bounds: {
      minX: coast.playableMinX,
      maxX: coast.playableMaxX,
      minZ: COASTAL_SEA_OUTER_Z,
      maxZ: coast.swimMaxZ ?? coast.playableMaxZ,
    },
    wording: {
      dawn: 'Sáng sớm',
      morning: 'Buổi sáng',
      afternoon: 'Chiều',
      sunset: 'Hoàng hôn',
      night: 'Đêm biển',
    },
  },
  {
    id: 'vo-nguyen-giap',
    regionId: MY_KHE_BEACH_REGION.id,
    name: 'Đường Võ Nguyên Giáp',
    subtitle: 'Đại lộ ven biển Mỹ Khê',
    mapLabel: 'Đường Võ Nguyên Giáp',
    ambience: 'street',
    bounds: {
      minX: COASTAL_WALK_START,
      maxX: COASTAL_WALK_END,
      minZ: COASTAL_LAND_OUTER_Z,
      maxZ: COASTAL_SEA_OUTER_Z,
    },
    curveOffsetZ: getBayCurveOffsetZ,
    wording: {
      dawn: 'Sáng biển',
      morning: 'Sáng phố',
      afternoon: 'Chiều gió biển',
      sunset: 'Hoàng hôn biển',
      night: 'Đêm ven biển',
    },
  },
  {
    id: 'pham-van-dong',
    regionId: MY_KHE_BEACH_REGION.id,
    name: 'Đại lộ Phạm Văn Đồng',
    subtitle: 'Vỉa hè và các dãy phố',
    mapLabel: 'Đại lộ Phạm Văn Đồng',
    ambience: 'street',
    bounds: {
      minX: -avenueOuterEdge,
      maxX: Math.max(avenueOuterEdge, AVENUE_WALK_MAX_X),
      minZ: AVENUE_WALK_MIN_Z,
      maxZ: COASTAL_LAND_OUTER_Z,
    },
    wording: {
      dawn: 'Sáng phố',
      morning: 'Sáng phố',
      afternoon: 'Chiều phố',
      sunset: 'Chiều phố',
      night: 'Đêm phố',
    },
  },
  // Add Cầu Rồng, Chợ Hàn, Sơn Trà and Hội An here as their playable bounds become available.
] as const satisfies readonly ZoneDefinition[];

export type Zone = (typeof ZONES)[number];
export type ZoneId = Zone['id'];
export const MY_KHE_ZONE = ZONES[0];

export function getZoneById(id: unknown): Zone | undefined {
  return ZONES.find((zone) => zone.id === id);
}

export function getZonePeriod(hour: number): ZonePeriod {
  if (hour < 5 || hour >= 18.6) return 'night';
  if (hour < 8) return 'dawn';
  if (hour < 12) return 'morning';
  if (hour < 16.5) return 'afternoon';
  return 'sunset';
}
