import * as THREE from 'three';

export interface RoadSignSpec {
  x: number;
  z: number;
  yaw: number;
  ground: number;
  width: number;
  height: number;
  lines: string[];
  mount: 'post' | 'posts';
  speed?: boolean;
  background?: string;
}

const signTexCache = new Map<string, THREE.CanvasTexture>();

export function roadSignTexture(
  lines: string[],
  background = '#0f5c96',
  speed = false,
): THREE.CanvasTexture {
  const key = `${speed ? 'spd' : 'std'}|${background}|${lines.join('\n')}`;
  const cached = signTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  if (speed) {
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fillStyle = '#c82828';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(64, 64, 44, 0, Math.PI * 2);
    ctx.fillStyle = '#f5f4ef';
    ctx.fill();
    ctx.fillStyle = '#181c20';
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lines[0] ?? '60', 64, 66);
  } else {
    canvas.width = 512;
    canvas.height = lines.length >= 3 ? 224 : lines.length === 2 ? 160 : 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#f0eee8';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

    ctx.fillStyle = '#f8f8f5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = lines.length >= 3 ? 34 : lines.length === 2 ? 36 : 38;
    ctx.font = `bold ${fontSize}px sans-serif`;
    const rowH = (canvas.height - 32) / Math.max(1, lines.length);
    lines.forEach((line, idx) => {
      ctx.fillText(line, canvas.width / 2, 16 + rowH * (idx + 0.5), canvas.width - 48);
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  signTexCache.set(key, tex);
  return tex;
}

/**
 * Road signs positioned along the curb edge and spaced cleanly apart from
 * traffic signals, street lamps, and crosswalk ramps so the walking path stays clear.
 */
export function avenueSigns(halfW: number): RoadSignSpec[] {
  const curbWestX = -halfW - 0.45;
  const curbEastX = halfW + 0.45;
  return [
    // Direction sign on west curb, spaced north of the street-name sign and south of the lamp at z=-52
    {
      x: curbWestX,
      z: -47.2,
      yaw: Math.PI,
      ground: 0.38,
      width: 3.6,
      height: 1.55,
      lines: ['← SƠN TRÀ', 'VÕ NGUYÊN GIÁP', 'MỸ KHÊ →'],
      mount: 'post',
      background: '#0f5c96',
    },
    // Boulevard street-name plaque on west curb, spaced clear of the signal pole at z=-38.6
    {
      x: curbWestX,
      z: -42.4,
      yaw: Math.PI / 2,
      ground: 0.38,
      width: 2.35,
      height: 0.62,
      lines: ['ĐƯỜNG PHẠM VĂN ĐỒNG'],
      mount: 'post',
      background: '#13598c',
    },
    // Coastal road direction sign on west far curb, well west of the coastal signal (-25.2) & crosswalk (-22.5)
    {
      x: -29.2,
      z: -32.78,
      yaw: -Math.PI / 2,
      ground: 0.38,
      width: 3.1,
      height: 1.15,
      lines: ['ĐÀ NẴNG ↑', 'VÕ NGUYÊN GIÁP'],
      mount: 'post',
      background: '#1c7c4a',
    },
    // Speed limit signs along the curb edge, staggered away from street lamps (-52, -76, -96)
    {
      x: curbWestX,
      z: -58.5,
      yaw: Math.PI,
      ground: 0.38,
      width: 0.85,
      height: 0.85,
      lines: ['60'],
      mount: 'post',
      speed: true,
    },
    {
      x: curbEastX,
      z: -44.5,
      yaw: 0,
      ground: 0.38,
      width: 0.85,
      height: 0.85,
      lines: ['60'],
      mount: 'post',
      speed: true,
    },
    {
      x: curbEastX,
      z: -88.0,
      yaw: 0,
      ground: 0.38,
      width: 0.85,
      height: 0.85,
      lines: ['60'],
      mount: 'post',
      speed: true,
    },
  ];
}
