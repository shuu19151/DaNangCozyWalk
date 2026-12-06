import { EAST_SEA_PARK } from './eastSeaPark';
import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';
import type { RegionBounds } from '../types/game';

export const MAP_WIDTH = 1340;
export const MAP_HEIGHT = 1024;

export interface MapPoint {
  u: number;
  v: number;
}

type WorldArea = { minX: number; maxX: number; minZ: number; maxZ: number };

interface MapRegion {
  name: string;
  shoreZ: number;
  projection: {
    shoreAnchor: MapPoint;
    eastScale: number;
    northScale: number;
    coastDrift: number;
  };
  areas: ReadonlyArray<WorldArea>;
  locations: ReadonlyArray<WorldArea & { name: string }>;
}

function regionAreas(bounds: RegionBounds): WorldArea[] {
  return [{
    minX: bounds.playableMinX, maxX: bounds.playableMaxX,
    minZ: bounds.playableMinZ, maxZ: bounds.swimMaxZ ?? bounds.playableMaxZ,
  }, ...(bounds.pedestrianPaths ?? [])];
}

const beach = MY_KHE_BEACH_REGION;

export const mapRegions: Readonly<Record<string, MapRegion>> = {
  [beach.id]: {
    name: beach.name,
    shoreZ: beach.bounds.shoreZ,
    projection: {
      shoreAnchor: { u: 644 / MAP_WIDTH, v: 650 / MAP_HEIGHT },
      eastScale: 0.74 / MAP_WIDTH,
      northScale: 1.28 / MAP_HEIGHT,
      coastDrift: 0.035 * MAP_HEIGHT / MAP_WIDTH,
    },
    areas: regionAreas(beach.bounds),
    locations: [{
      name: 'Công viên Biển Đông',
      minX: -EAST_SEA_PARK.halfWidth, maxX: EAST_SEA_PARK.halfWidth,
      minZ: EAST_SEA_PARK.rearZ, maxZ: beach.bounds.promenadeZEnd,
    }],
  },
};
