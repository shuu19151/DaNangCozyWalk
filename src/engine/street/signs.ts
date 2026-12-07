import * as THREE from 'three';

const signTextures = new Map<string, THREE.CanvasTexture>();

function makeDirectionSignTexture(lines: string[], bg = '#0f5c96', accent = '#ffffff'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 246, 86);
  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = lines.length >= 3 ? 20 : 25;
  ctx.font = `bold ${fontSize}px system-ui, sans-serif`;
  const step = 74 / Math.max(1, lines.length);
  lines.forEach((line, index) => {
    const arrow = line.match(/[←→↑]/)?.[0];
    const label = line.replace(/[←→↑]/, '').trim();
    const y = Math.round(12 + step * (index + 0.5));
    ctx.fillText(label, arrow ? 140 : 128, y, arrow ? 194 : 232);
    if (!arrow) return;
    ctx.save();
    ctx.translate(24, y);
    ctx.rotate(arrow === '↑' ? 0 : arrow === '←' ? -Math.PI / 2 : Math.PI / 2);
    for (let row = 0; row < 4; row++) {
      ctx.fillRect(-row * 2 - 1, -8 + row * 2, row * 4 + 2, 2);
    }
    ctx.fillRect(-2, 0, 4, 8);
    ctx.restore();
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeSpeedSignTexture(limit: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.beginPath();
  ctx.arc(32, 32, 29, 0, Math.PI * 2);
  ctx.fillStyle = '#f8f6ee';
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#cf2e2a';
  ctx.stroke();
  ctx.fillStyle = '#1d2226';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(limit, 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function roadSignTexture(lines: string[], background: string, speed?: string) {
  const key = JSON.stringify([lines, background, speed]);
  let texture = signTextures.get(key);
  if (!texture) {
    texture = speed ? makeSpeedSignTexture(speed) : makeDirectionSignTexture(lines, background);
    texture.magFilter = THREE.NearestFilter;
    signTextures.set(key, texture);
  }
  return texture;
}

type RoadSign = {
  x: number; z: number; yaw: number; ground: number; width: number; height: number;
  lines: string[]; mount: 'posts' | 'bracket'; background?: string; speed?: string;
};

export function avenueSigns(halfWidth: number): RoadSign[] {
  return [
    { x: -halfWidth - 3.8, z: -44.5, yaw: Math.PI, ground: 0.21, width: 4.2, height: 1.65, mount: 'posts',
      lines: ['← SƠN TRÀ', 'VÕ NGUYÊN GIÁP', 'MỸ KHÊ →'] },
    { x: halfWidth + 3.8, z: -42, yaw: 0, ground: 0.21, width: 4, height: 1.45, mount: 'posts',
      lines: ['↑ CẦU SÔNG HÀN', 'TT TP. ĐÀ NẴNG'] },
    ...[-24.5, 24.5].map((x): RoadSign => ({
      x, z: -34, yaw: 0, ground: 0.31, width: 3.4, height: 1.25, mount: 'posts', background: '#196f4b',
      lines: x < 0 ? ['ĐÀ NẴNG ↑', 'VÕ NGUYÊN GIÁP'] : ['SƠN TRÀ →', 'CHÙA LINH ỨNG'],
    })),
    { x: -16.85, z: -37, yaw: 0, ground: 0.21, width: 3, height: 0.48, mount: 'bracket', lines: ['ĐƯỜNG PHẠM VĂN ĐỒNG'] },
    { x: -24.8, z: -18, yaw: 0, ground: 0.24, width: 3, height: 0.48, mount: 'bracket', lines: ['ĐƯỜNG VÕ NGUYÊN GIÁP'] },
    ...[[17, -50], [-17, -52], [17, -94]].map(([x, z]): RoadSign => ({
      x, z, yaw: x < 0 ? Math.PI : 0, ground: 0.21, width: 0.9, height: 0.9, mount: 'bracket', lines: [],
      speed: x < 0 ? '50' : '60',
    })),
  ];
}
