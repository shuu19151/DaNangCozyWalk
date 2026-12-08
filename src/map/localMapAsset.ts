import { LOCAL_MAP_VIEW } from '../data/mapProjection';
import { loadPngAsset } from '../engine/pngAsset';
import manifest from './minimap-my-khe.json';
import type { LocalMapImage } from './mapRenderer';

export function hasBundledLocalMap(regionId: string): boolean {
  const { bounds, metresPerPixel, width, height } = LOCAL_MAP_VIEW;
  return regionId === manifest.regionId &&
    manifest.metresPerPixel === metresPerPixel && manifest.width === width && manifest.height === height &&
    manifest.bounds.minX === bounds.minX && manifest.bounds.maxX === bounds.maxX &&
    manifest.bounds.minZ === bounds.minZ && manifest.bounds.maxZ === bounds.maxZ;
}

export async function loadBundledLocalMap(): Promise<LocalMapImage | null> {
  const imageUrl = `${import.meta.env.BASE_URL}assets/road/minimap-my-khe.png`;
  // The first WebGL frame can delay image delivery on software renderers.
  const image = await loadPngAsset(imageUrl, 6000);
  const { regionId, width, height } = manifest;
  if (!image || image.naturalWidth !== width || image.naturalHeight !== height) return null;
  return { regionId, imageUrl, width, height };
}
