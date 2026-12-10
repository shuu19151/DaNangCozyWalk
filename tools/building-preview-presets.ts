import type { BuildingSpec } from '../src/engine/buildings/module';

export type PreviewTimeId = 'day' | 'sunset' | 'night';
export type PreviewCameraId = 'overview' | 'side' | 'front' | 'streetUp' | 'base' | 'top';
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

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Largest dimension of the building; every distance below scales with it. */
export function sizeOf(spec: BuildingSpec): number {
  return Math.max(spec.footprint.w, spec.footprint.d, spec.height);
}

/**
 * Camera presets for any building module, in its local frame (origin = footprint centre on the ground,
 * facade toward +Z, width along X). Everything derives from the spec so a new building needs no tuning.
 */
export function cameraPresetsFor(spec: BuildingSpec): Record<PreviewCameraId, PreviewCameraPreset> {
  const { w, d } = spec.footprint;
  const h = spec.height;
  const s = sizeOf(spec);
  const halfD = d / 2;
  const frontDist = s * 1.9 + halfD;
  return {
    overview: {
      id: 'overview',
      label: 'Toàn cảnh',
      position: [s * 1.04, h * 0.56, s * 1.4],
      target: [0, h * 0.43, 0],
    },
    side: {
      id: 'side',
      label: 'Từ phía bắc (+X)',
      position: [s * 1.65, h * 0.46, s * 0.73],
      target: [0, h * 0.43, 0],
    },
    front: {
      id: 'front',
      label: 'Mặt tiền',
      position: [0, h * 0.48, frontDist],
      target: [0, h * 0.44, 0],
    },
    streetUp: {
      id: 'streetUp',
      label: 'Từ dưới lên mặt tiền',
      position: [0, 1.8, halfD + clamp(h * 0.5, 18, 80)],
      target: [0, clamp(h * 0.2, 4, 30), halfD - 6.75],
    },
    base: {
      id: 'base',
      label: 'Chân đế',
      position: [w * 0.4, 2.2, halfD + clamp(w, 14, 30)],
      target: [0, Math.min(8.2, h * 0.4), halfD - 3.5],
    },
    top: {
      id: 'top',
      label: 'Đỉnh',
      position: [w * 1.15, h + 4, halfD + Math.max(s * 0.37, 20)],
      target: [0, Math.max(h - 8, h * 0.6), 0],
    },
  };
}

export function formatSpecText(spec: BuildingSpec): string {
  const h = spec.height.toFixed(1).replace(/\.0$/, '');
  return `${h} m · ${spec.footprint.w} × ${spec.footprint.d} m`;
}
