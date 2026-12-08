import { MAP_METERS_PER_UNIT, SCENE_METERS_PER_UNIT } from '../engine/units';
import { MAP_GEO_ORIGIN, WORLD_MAP_BOUNDS as REGIONAL_TILE_BOUNDS, type MapPoint } from './mapRegions';

interface MapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function defineMapView(bounds: MapBounds, metresPerPixel: number) {
  const spanX = bounds.maxX - bounds.minX;
  const spanZ = bounds.maxZ - bounds.minZ;
  return { bounds, spanX, spanZ, metresPerPixel,
    width: spanZ / metresPerPixel, height: spanX / metresPerPixel };
}

/** Geographic viewport. Its normalized coordinates are the canonical saved MapPoint. */
export const REGIONAL_MAP_VIEW = defineMapView({
  minX: MAP_GEO_ORIGIN.worldX + (REGIONAL_TILE_BOUNDS.minX - MAP_GEO_ORIGIN.worldX) * MAP_METERS_PER_UNIT,
  maxX: MAP_GEO_ORIGIN.worldX + (REGIONAL_TILE_BOUNDS.maxX - MAP_GEO_ORIGIN.worldX) * MAP_METERS_PER_UNIT,
  minZ: MAP_GEO_ORIGIN.worldZ + (REGIONAL_TILE_BOUNDS.minZ - MAP_GEO_ORIGIN.worldZ) * MAP_METERS_PER_UNIT,
  maxZ: MAP_GEO_ORIGIN.worldZ + (REGIONAL_TILE_BOUNDS.maxZ - MAP_GEO_ORIGIN.worldZ) * MAP_METERS_PER_UNIT,
}, MAP_METERS_PER_UNIT);

/** Scene-metre crop. It uses the same north-up projection at a finer raster resolution. */
export const LOCAL_MAP_VIEW = defineMapView(
  { minX: -105, maxX: 115, minZ: -260, maxZ: 40 },
  SCENE_METERS_PER_UNIT,
);

type MapViewProjection = ReturnType<typeof defineMapView>;

/** Projects scene metres to normalized viewport coordinates. +X is north and +Z is east. */
export function projectMapPoint(view: MapViewProjection, x: number, z: number): MapPoint {
  return { u: (z - view.bounds.minZ) / view.spanZ, v: (view.bounds.maxX - x) / view.spanX };
}

export function unprojectMapPoint(view: MapViewProjection, { u, v }: MapPoint) {
  return { x: view.bounds.maxX - v * view.spanX, z: view.bounds.minZ + u * view.spanZ };
}

export function toLocalMapPoint(point: MapPoint): MapPoint {
  const { x, z } = unprojectMapPoint(REGIONAL_MAP_VIEW, point);
  return projectMapPoint(LOCAL_MAP_VIEW, x, z);
}

export function fromLocalMapPoint(point: MapPoint): MapPoint {
  const { x, z } = unprojectMapPoint(LOCAL_MAP_VIEW, point);
  return projectMapPoint(REGIONAL_MAP_VIEW, x, z);
}
