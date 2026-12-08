import { LOCAL_MAP_VIEW } from '../data/mapProjection';
import {
  MAP_GEO_ORIGIN,
  WORLD_MAP_BOUNDS,
  WORLD_SPAN_X,
  WORLD_SPAN_Z,
} from '../data/mapRegions';
import { MAP_METERS_PER_UNIT } from '../engine/units';

/**
 * Feature flag for the optional real-world OpenStreetMap tile overlay ("Bản đồ thật").
 * Set to false to remove the toggle and all external tile requests cleanly.
 */
export const ENABLE_REAL_MAP_LAYER = true;
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

/**
 * Shared real-world Da Nang origin anchored at East Sea Park (Công viên Biển Đông):
 * Map coordinates (x = 0, z = -10) -> 16.0680° N, 108.2468° E in map tiles (40 m each).
 */
const ORIGIN_WORLD_X = MAP_GEO_ORIGIN.worldX;
const ORIGIN_WORLD_Z = MAP_GEO_ORIGIN.worldZ;
const ORIGIN_LAT = MAP_GEO_ORIGIN.lat;
const ORIGIN_LNG = MAP_GEO_ORIGIN.lng;
/** @deprecated Use MAP_METERS_PER_UNIT for the GPS projection scale. */
const METERS_PER_TILE = MAP_METERS_PER_UNIT;
const METERS_PER_DEG_LAT = 111_132;
const METERS_PER_DEG_LNG = 111_320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

export interface MapView {
  x: number;
  y: number;
  zoom: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.9;
export const MAX_ZOOM = 7.5;
export const INITIAL_ZOOM = 1;

export function computeBaseFitSize(viewport: ViewportSize, raster: ViewportSize = LOCAL_MAP_VIEW): ViewportSize {
  const aspect = raster.width / raster.height;
  if (viewport.width <= 0 || viewport.height <= 0) {
    return { width: raster.width * 0.6, height: raster.height * 0.6 };
  }
  const viewAspect = viewport.width / viewport.height;
  if (viewAspect > aspect) {
    const height = viewport.height;
    return { width: height * aspect, height };
  }
  const width = viewport.width;
  return { width, height: width / aspect };
}

export function clampZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

/**
 * Clamps map pan offset so the map never drifts completely outside the viewport.
 */
export function clampMapView(view: MapView, viewport: ViewportSize, raster: ViewportSize = LOCAL_MAP_VIEW): MapView {
  const zoom = clampZoom(view.zoom);
  const fit = computeBaseFitSize(viewport, raster);
  const scaledW = fit.width * zoom;
  const scaledH = fit.height * zoom;

  const minX = viewport.width - scaledW;
  const minY = viewport.height - scaledH;

  let x = view.x;
  let y = view.y;

  if (scaledW <= viewport.width) {
    x = (viewport.width - scaledW) / 2;
  } else {
    const padX = Math.min(48, viewport.width * 0.08);
    x = Math.max(minX - padX, Math.min(padX, x));
  }

  if (scaledH <= viewport.height) {
    y = (viewport.height - scaledH) / 2;
  } else {
    const padY = Math.min(48, viewport.height * 0.08);
    y = Math.max(minY - padY, Math.min(padY, y));
  }

  return { x, y, zoom };
}

/** Centers normalized map coordinate (u, v) in the viewport at the requested zoom. */
export function centerMapOnPoint(
  u: number,
  v: number,
  zoom: number,
  viewport: ViewportSize,
  raster: ViewportSize = LOCAL_MAP_VIEW,
): MapView {
  const z = clampZoom(zoom);
  const fit = computeBaseFitSize(viewport, raster);
  const targetX = viewport.width / 2 - u * fit.width * z;
  const targetY = viewport.height / 2 - v * fit.height * z;
  return clampMapView({ x: targetX, y: targetY, zoom: z }, viewport, raster);
}

/** Smoothly zooms around a local viewport focal point (px, py). */
export function zoomAroundPoint(
  view: MapView,
  nextZoom: number,
  focalX: number,
  focalY: number,
  viewport: ViewportSize,
  raster: ViewportSize = LOCAL_MAP_VIEW,
): MapView {
  const z = clampZoom(nextZoom);
  const ratio = z / view.zoom;
  const x = focalX - (focalX - view.x) * ratio;
  const y = focalY - (focalY - view.y) * ratio;
  return clampMapView({ x, y, zoom: z }, viewport, raster);
}

/** Converts normalized world map (u, v) to approximate Da Nang (lat, lng). */
export function mapUVToLatLng(u: number, v: number): { lat: number; lng: number } {
  const worldZ = WORLD_MAP_BOUNDS.minZ + u * WORLD_SPAN_Z;
  const worldX = WORLD_MAP_BOUNDS.maxX - v * WORLD_SPAN_X;
  const lat = ORIGIN_LAT + ((worldX - ORIGIN_WORLD_X) * METERS_PER_TILE) / METERS_PER_DEG_LAT;
  const lng = ORIGIN_LNG + ((worldZ - ORIGIN_WORLD_Z) * METERS_PER_TILE) / METERS_PER_DEG_LNG;
  return { lat, lng };
}

function latLngToTileXY(lat: number, lng: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const x = ((lng + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

function tileXYToLatLng(tx: number, ty: number, z: number): { lat: number; lng: number } {
  const n = 2 ** z;
  const lng = (tx / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n)));
  const lat = (latRad * 180) / Math.PI;
  return { lat, lng };
}

function latLngToMapUV(lat: number, lng: number): { u: number; v: number } {
  const worldX = ORIGIN_WORLD_X + ((lat - ORIGIN_LAT) * METERS_PER_DEG_LAT) / METERS_PER_TILE;
  const worldZ = ORIGIN_WORLD_Z + ((lng - ORIGIN_LNG) * METERS_PER_DEG_LNG) / METERS_PER_TILE;
  return {
    u: (worldZ - WORLD_MAP_BOUNDS.minZ) / WORLD_SPAN_Z,
    v: (WORLD_MAP_BOUNDS.maxX - worldX) / WORLD_SPAN_X,
  };
}

export interface OsmTilePlacement {
  key: string;
  url: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

/**
 * Computes slippy-map OpenStreetMap tile placements projected directly onto the
 * game map's normalized [0..100%] coordinate box. Zero external map dependencies.
 */
export function getOsmOverlayTiles(zoomLevel: number): OsmTilePlacement[] {
  if (!ENABLE_REAL_MAP_LAYER) return [];
  const z = zoomLevel >= 4.2 ? 14 : zoomLevel >= 2.2 ? 13 : 12;
  const nw = mapUVToLatLng(0, 0);
  const se = mapUVToLatLng(1, 1);

  const tMin = latLngToTileXY(nw.lat, nw.lng, z);
  const tMax = latLngToTileXY(se.lat, se.lng, z);

  const minX = Math.floor(tMin.x);
  const maxX = Math.floor(tMax.x);
  const minY = Math.floor(tMin.y);
  const maxY = Math.floor(tMax.y);

  const tiles: OsmTilePlacement[] = [];
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      const topLeftLL = tileXYToLatLng(tx, ty, z);
      const botRightLL = tileXYToLatLng(tx + 1, ty + 1, z);
      const tl = latLngToMapUV(topLeftLL.lat, topLeftLL.lng);
      const br = latLngToMapUV(botRightLL.lat, botRightLL.lng);
      tiles.push({
        key: `${z}-${tx}-${ty}`,
        url: `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`,
        leftPct: tl.u * 100,
        topPct: tl.v * 100,
        widthPct: (br.u - tl.u) * 100,
        heightPct: (br.v - tl.v) * 100,
      });
    }
  }
  return tiles;
}

export interface EdgeCompassArrow {
  visible: boolean;
  /** CSS rotation in degrees where 0 = pointing straight up. */
  angleDeg: number;
  /** Normalized screen position in pixels. */
  x: number;
  y: number;
  distanceTiles: number;
}

/**
 * Computes a gentle screen-edge compass arrow pointing from the player toward
 * their tracked map destination, accounting for the active camera yaw (Q/E rotation).
 */
export function computeEdgeCompassArrow(
  playerX: number,
  playerZ: number,
  targetX: number,
  targetZ: number,
  cameraYawRad: number,
  viewportW: number,
  viewportH: number,
): EdgeCompassArrow {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const dist = Math.hypot(dx, dz);

  if (dist < 4.5 || viewportW <= 0 || viewportH <= 0) {
    return { visible: false, angleDeg: 0, x: viewportW / 2, y: viewportH / 2, distanceTiles: dist };
  }

  // Camera forward on XZ plane: in Three.js standard orbit yaw around Y,
  // camera offset is (+sin(yaw), +cos(yaw)), so look direction is (-sin(yaw), -cos(yaw)).
  const fwdX = -Math.sin(cameraYawRad);
  const fwdZ = -Math.cos(cameraYawRad);
  // Screen-right vector = cross(forward, up(0,1,0)) = (-fwdZ, fwdX)
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const camRight = dx * rightX + dz * rightZ;
  const camForward = dx * fwdX + dz * fwdZ;

  // Screen space: +sx = right, +sy = down (-camForward)
  const sx = camRight;
  const sy = -camForward;
  const len = Math.hypot(sx, sy) || 1;
  const nx = sx / len;
  const ny = sy / len;

  const padX = Math.min(72, viewportW * 0.12);
  const padY = Math.min(78, viewportH * 0.14);
  const rx = Math.max(40, viewportW / 2 - padX);
  const ry = Math.max(40, viewportH / 2 - padY);

  // Intersect ray (nx, ny) with rounded viewport box
  const tx = Math.abs(nx) > 1e-4 ? rx / Math.abs(nx) : Infinity;
  const ty = Math.abs(ny) > 1e-4 ? ry / Math.abs(ny) : Infinity;
  const t = Math.min(tx, ty);

  const x = viewportW / 2 + nx * t;
  const y = viewportH / 2 + ny * t;
  const angleDeg = (Math.atan2(nx, -ny) * 180) / Math.PI;

  return {
    visible: true,
    angleDeg,
    x,
    y,
    distanceTiles: dist,
  };
}
