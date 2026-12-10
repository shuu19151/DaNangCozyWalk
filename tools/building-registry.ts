import type { BuildingModule } from '../src/engine/buildings/module';
import { buildMuongThanhTower } from '../src/engine/buildings/muongThanhTower';
import { buildNalodHotel } from '../src/engine/buildings/nalodHotel';

type TrackGeo = <T extends import('three').BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends import('three').Material>(material: T) => T;
type TrackTex = <T extends import('three').Texture>(texture: T) => T;

export interface PreviewBuilding {
  /** Value of the `?b=` URL parameter. */
  id: string;
  name: string;
  build: (trackGeo: TrackGeo, trackMat: TrackMat, trackTex: TrackTex) => BuildingModule;
}

/** Add one line here for each new building module; the preview page and its camera presets need nothing else. */
export const PREVIEW_BUILDINGS: readonly PreviewBuilding[] = [
  {
    id: 'muong-thanh',
    name: 'Mường Thanh Đà Nẵng',
    build: (trackGeo, trackMat, trackTex) => buildMuongThanhTower({}, trackGeo, trackMat, trackTex),
  },
  {
    id: 'nalod',
    name: 'Nalod Hotel',
    build: (trackGeo, trackMat, trackTex) => buildNalodHotel({}, trackGeo, trackMat, trackTex),
  },
];

export function findPreviewBuilding(id: string | null): PreviewBuilding {
  return PREVIEW_BUILDINGS.find((b) => b.id === id) ?? PREVIEW_BUILDINGS[0];
}
