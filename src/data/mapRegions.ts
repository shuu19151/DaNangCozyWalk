import { AVENUE_WALK_END_Z, AVENUE_SIDEWALK_WIDTH, EAST_SEA_PARK } from './eastSeaPark';
import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';
import type { RegionBounds } from '../types/game';

/**
 * Low-resolution pixel-art map dimensions (1 map pixel = 1 world tile).
 * World +X is NORTH (up, smaller v), World +Z is EAST / sea (right, larger u).
 * Aspect ratio 380×280 (~1.36:1) frames Da Nang Bay, the full Sơn Trà peninsula
 * out to Mũi Nghê, the Hàn River + 4 bridges, and My Khe Beach accurately.
 */
export const MAP_PIXEL_WIDTH = 380;
export const MAP_PIXEL_HEIGHT = 280;

/** Logical coordinate space used by interactive overlays & zoom math (4x pixel buffer). */
export const MAP_WIDTH = MAP_PIXEL_WIDTH * 4; // 1520
export const MAP_HEIGHT = MAP_PIXEL_HEIGHT * 4; // 1120

/**
 * Shared GPS anchor & scale so the hand-drawn pixel-art geography and the optional
 * OpenStreetMap ("Bản đồ thật") tile overlay align 1:1 with real Da Nang.
 * Anchor: Công viên Biển Đông (world x = 0, z = -10) -> 16.0680° N, 108.2468° E.
 * Scale: 40 real meters per world tile (places Cầu Sông Hàn at z ≈ -64, right at the
 * western end of Phạm Văn Đồng avenue at z = -67).
 */
export const MAP_GEO_ORIGIN = {
  worldX: 0,
  worldZ: -10,
  lat: 16.068,
  lng: 108.2468,
  metersPerTile: 40,
} as const;

const METERS_PER_DEG_LAT = 111_132;
const METERS_PER_DEG_LNG = 111_320 * Math.cos((MAP_GEO_ORIGIN.lat * Math.PI) / 180);

/** Converts real Da Nang (lat, lng) into map world-tile coordinates [x=North, z=East]. */
export function latLngToWorldXZ(lat: number, lng: number): readonly [number, number] {
  const x =
    MAP_GEO_ORIGIN.worldX +
    ((lat - MAP_GEO_ORIGIN.lat) * METERS_PER_DEG_LAT) / MAP_GEO_ORIGIN.metersPerTile;
  const z =
    MAP_GEO_ORIGIN.worldZ +
    ((lng - MAP_GEO_ORIGIN.lng) * METERS_PER_DEG_LNG) / MAP_GEO_ORIGIN.metersPerTile;
  return [x, z] as const;
}

/** World-space footprint captured by the top-down orthographic map camera. */
export const WORLD_MAP_BOUNDS = {
  minZ: -140, // West: Thanh Khê, Hải Châu, Da Nang Airport, Hàn River
  maxZ: 240, // East: Open East Sea & full Sơn Trà peninsula to Mũi Nghê
  minX: -95, // South: South Mỹ Khê toward Ngũ Hành Sơn
  maxX: 185, // North: Da Nang Bay & northern coast of Sơn Trà peninsula
} as const;

export const WORLD_SPAN_Z = WORLD_MAP_BOUNDS.maxZ - WORLD_MAP_BOUNDS.minZ; // 380
export const WORLD_SPAN_X = WORLD_MAP_BOUNDS.maxX - WORLD_MAP_BOUNDS.minX; // 280

export interface MapPoint {
  u: number;
  v: number;
}

export type WorldArea = { minX: number; maxX: number; minZ: number; maxZ: number };

export interface MapRegion {
  id: string;
  name: string;
  shoreZ: number;
  locked?: boolean;
  areas: ReadonlyArray<WorldArea>;
  locations: ReadonlyArray<WorldArea & { name: string }>;
}

/**
 * Real GPS-derived coastline outline of the Sơn Trà peninsula (lat, lng -> [x, z]).
 * Shared by the pixel-art map renderer and the locked-region silhouette overlay.
 */
export const SON_TRA_COAST_GPS: ReadonlyArray<readonly [number, number]> = [
  // Connects from Thọ Quang isthmus along south bay -> Chùa Linh Ứng -> Bãi Đá -> Mũi Nghê -> Bãi Bắc -> North dome -> Tiên Sa
  [16.096, 108.250], // Mân Thái curve north of My Khe
  [16.101, 108.256],
  [16.103, 108.265],
  [16.098, 108.273], // Bãi Bụt west
  [16.098, 108.280], // Chùa Linh Ứng / Tượng Quan Thế Âm headland
  [16.102, 108.286],
  [16.104, 108.294], // Southern cove
  [16.101, 108.301],
  [16.094, 108.306], // Bãi Đá southern tip
  [16.099, 108.313],
  [16.108, 108.315],
  [16.113, 108.326],
  [16.116, 108.338], // Mũi Nghê easternmost tip
  [16.122, 108.330],
  [16.131, 108.324], // Eastern headland north
  [16.138, 108.316], // Hải đăng Tiên Sa ridge
  [16.130, 108.308],
  [16.119, 108.304], // Bãi Bắc (InterContinental cove)
  [16.123, 108.294],
  [16.130, 108.284],
  [16.127, 108.272],
  [16.134, 108.263],
  [16.143, 108.254], // Northern dome peak
  [16.146, 108.243],
  [16.138, 108.234],
  [16.134, 108.227],
  [16.125, 108.223],
  [16.122, 108.213], // Bãi biển Tiên Sa tip
  [16.116, 108.210], // Cảng Tiên Sa pier
  [16.114, 108.218],
  [16.111, 108.227], // QL14B neck back toward Thọ Quang
  [16.106, 108.237],
  [16.100, 108.241],
].map(([lat, lng]) => latLngToWorldXZ(lat, lng));

/** Future locked Da Nang / Hoi An expansion regions rendered as subtle faded silhouettes. */
export interface LockedRegionSilhouette {
  id: string;
  name: string;
  subtitle: string;
  /** World-space polygon vertices [x, z] (north, east). */
  polygon: ReadonlyArray<readonly [number, number]>;
  labelX: number;
  labelZ: number;
}

export const LOCKED_REGIONS: ReadonlyArray<LockedRegionSilhouette> = [
  {
    id: 'son-tra',
    name: 'Bán đảo Sơn Trà',
    subtitle: 'Rừng nguyên sinh, Chùa Linh Ứng & Mũi Nghê',
    polygon: SON_TRA_COAST_GPS,
    labelX: latLngToWorldXZ(16.124, 108.266)[0],
    labelZ: latLngToWorldXZ(16.124, 108.266)[1],
  },
  {
    id: 'cho-han',
    name: 'Chợ Hàn · Hải Châu',
    subtitle: 'Trung tâm thành phố bên bờ tây sông Hàn',
    polygon: [
      latLngToWorldXZ(16.079, 108.211),
      latLngToWorldXZ(16.079, 108.226),
      latLngToWorldXZ(16.064, 108.226),
      latLngToWorldXZ(16.064, 108.211),
    ],
    labelX: latLngToWorldXZ(16.0715, 108.218)[0],
    labelZ: latLngToWorldXZ(16.0715, 108.218)[1],
  },
  {
    id: 'cau-rong',
    name: 'Cầu Rồng · Sông Hàn',
    subtitle: 'Bờ sông biểu tượng của Đà Nẵng',
    polygon: [
      latLngToWorldXZ(16.063, 108.221),
      latLngToWorldXZ(16.063, 108.236),
      latLngToWorldXZ(16.049, 108.236),
      latLngToWorldXZ(16.049, 108.221),
    ],
    labelX: latLngToWorldXZ(16.056, 108.2285)[0],
    labelZ: latLngToWorldXZ(16.056, 108.2285)[1],
  },
  {
    id: 'ngu-hanh-son',
    name: 'Hướng Ngũ Hành Sơn',
    subtitle: 'Lối ven biển phía nam đến Hội An',
    polygon: [
      [-91, -18],
      [-70, -18],
      [-70, 14],
      [-91, 14],
    ],
    labelX: -81,
    labelZ: -2,
  },
];

function regionAreas(bounds: RegionBounds): WorldArea[] {
  return [
    {
      minX: bounds.playableMinX,
      maxX: bounds.playableMaxX,
      minZ: bounds.playableMinZ,
      maxZ: bounds.swimMaxZ ?? bounds.playableMaxZ,
    },
    ...(bounds.pedestrianPaths ?? []),
  ];
}

const beach = MY_KHE_BEACH_REGION;

export const mapRegions: Readonly<Record<string, MapRegion>> = {
  [beach.id]: {
    id: beach.id,
    name: beach.name,
    shoreZ: beach.bounds.shoreZ,
    areas: regionAreas(beach.bounds),
    locations: [
      {
        name: 'Công viên Biển Đông',
        minX: -EAST_SEA_PARK.halfWidth,
        maxX: EAST_SEA_PARK.halfWidth,
        minZ: EAST_SEA_PARK.rearZ,
        maxZ: beach.bounds.promenadeZEnd,
      },
      {
        name: 'Đại lộ Phạm Văn Đồng',
        minX: -EAST_SEA_PARK.avenueHalfWidth - AVENUE_SIDEWALK_WIDTH,
        maxX: EAST_SEA_PARK.avenueHalfWidth + AVENUE_SIDEWALK_WIDTH,
        minZ: AVENUE_WALK_END_Z,
        maxZ: EAST_SEA_PARK.rearZ,
      },
      {
        name: 'Vùng bơi Mỹ Khê',
        minX: beach.bounds.playableMinX,
        maxX: beach.bounds.playableMaxX,
        minZ: beach.bounds.shoreZ,
        maxZ: beach.bounds.swimMaxZ ?? 24,
      },
    ],
  },
};
