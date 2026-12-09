import { MUONG_THANH_TOWER, muongThanhTowerHeight } from '../src/engine/buildings/muongThanhTower';

export type PreviewTimeId = 'day' | 'sunset' | 'night';
export type PreviewCameraId = 'overview' | 'front' | 'podium' | 'crown';

export interface PreviewLightingPreset {
  id: PreviewTimeId;
  label: string;
  skyColor: string;
  groundColor: string;
  fogColor: string;
  sunColor: string;
  sunIntensity: number;
  sunPosition: readonly [number, number, number];
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
  nightFactor: number;
}

export interface PreviewCameraPreset {
  id: PreviewCameraId;
  label: string;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const TOWER_TOTAL_HEIGHT = muongThanhTowerHeight();

export const PREVIEW_LIGHTING_PRESETS: Record<PreviewTimeId, PreviewLightingPreset> = {
  day: {
    id: 'day',
    label: 'Ban ngày',
    skyColor: '#9bc6e8',
    groundColor: '#8d9b87',
    fogColor: '#a8cde8',
    sunColor: '#fff5e0',
    sunIntensity: 1.9,
    sunPosition: [95, 165, 115],
    hemiSkyColor: '#bfe0ff',
    hemiGroundColor: '#8d7b60',
    hemiIntensity: 0.72,
    rimColor: '#b9dcff',
    rimIntensity: 0.45,
    exposure: 1.05,
    nightFactor: 0,
  },
  sunset: {
    id: 'sunset',
    label: 'Hoàng hôn',
    skyColor: '#d98c5f',
    groundColor: '#5c4b43',
    fogColor: '#d6916a',
    sunColor: '#ffba73',
    sunIntensity: 1.65,
    sunPosition: [-120, 75, 110],
    hemiSkyColor: '#9ec2e6',
    hemiGroundColor: '#9e6b47',
    hemiIntensity: 0.56,
    rimColor: '#ffcf91',
    rimIntensity: 0.55,
    exposure: 1.08,
    nightFactor: 0.45,
  },
  night: {
    id: 'night',
    label: 'Ban đêm',
    skyColor: '#0e1a28',
    groundColor: '#131b24',
    fogColor: '#122030',
    sunColor: '#84a8d9',
    sunIntensity: 0.52,
    sunPosition: [75, 140, 95],
    hemiSkyColor: '#3a577a',
    hemiGroundColor: '#1a2028',
    hemiIntensity: 0.44,
    rimColor: '#5c84b8',
    rimIntensity: 0.42,
    exposure: 1.15,
    nightFactor: 1.0,
  },
};

export const PREVIEW_CAMERA_PRESETS: Record<PreviewCameraId, PreviewCameraPreset> = {
  overview: {
    id: 'overview',
    label: 'Toàn cảnh',
    position: [180, TOWER_TOTAL_HEIGHT * 0.68, 235],
    target: [0, TOWER_TOTAL_HEIGHT * 0.43, -2],
  },
  front: {
    id: 'front',
    label: 'Mặt tiền',
    position: [0, TOWER_TOTAL_HEIGHT * 0.56, 295],
    target: [0, TOWER_TOTAL_HEIGHT * 0.43, 0],
  },
  podium: {
    id: 'podium',
    label: 'Chân đế',
    position: [28, 17, 54],
    target: [0, 10.5, 7],
  },
  crown: {
    id: 'crown',
    label: 'Đỉnh tháp',
    position: [40, TOWER_TOTAL_HEIGHT + 8, 46],
    target: [0, TOWER_TOTAL_HEIGHT - 10, -2],
  },
};

export function formatTowerSpecText(): string {
  const h = TOWER_TOTAL_HEIGHT.toFixed(1).replace(/\.0$/, '');
  return `${h} m · ${MUONG_THANH_TOWER.podiumW} × ${MUONG_THANH_TOWER.podiumD} m`;
}
