import { mapToWorldXZ, type MapPoint } from '../data/worldMap';

function formatTenths(value: number): string {
  const fixed = value.toFixed(1);
  return fixed === '-0.0' ? '0.0' : fixed;
}

/** Formats canonical regional MapPoint into dev scene-metre readout (`x: -47.3  z: -55.0`). */
export function formatMapSceneCoords(point: MapPoint): string {
  const { x, z } = mapToWorldXZ(point);
  return `x: ${formatTenths(x)}  z: ${formatTenths(z)}`;
}

/** Formats canonical regional MapPoint into clipboard-ready scene-metre pair (`-47.3, -55.0`). */
export function formatMapClipboardCoords(point: MapPoint): string {
  const { x, z } = mapToWorldXZ(point);
  return `${formatTenths(x)}, ${formatTenths(z)}`;
}
