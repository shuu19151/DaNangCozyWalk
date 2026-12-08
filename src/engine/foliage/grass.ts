import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel } from '../../types/game';
import { hash2 } from '../math';
import { biasNormalsUpward } from './geometry';

type TrackGeo = (geometry: THREE.BufferGeometry) => THREE.BufferGeometry;
type TrackMat = (material: THREE.MeshStandardMaterial) => THREE.Material;

export type GrassVariant = 'lawn' | 'median' | 'planter';

/** Default world-space tile span in meters (1 64x64 pixel tile covers 4.0 x 4.0 m). */
export const GRASS_TILE_METERS = 4.0;

/** Four sparse pastel wildflower tints matching the approved reference palette. */
export const GRASS_WILDFLOWER_COLORS = [
  '#f2a8b8', // soft pastel pink
  '#f3d776', // warm butter yellow
  '#f4f1e4', // cream white
  '#ef9f82', // pale coral
] as const;

interface GrassColorPreset {
  day: string;
  night: string;
  nightEmissive: string;
  nightEmissiveStrength: number;
}

const GRASS_PRESETS: Record<GrassVariant, GrassColorPreset> = {
  lawn: {
    day: '#e8f0df',
    night: '#7a9e88',
    nightEmissive: '#223a2c',
    nightEmissiveStrength: 0.62,
  },
  median: {
    day: '#eef5e4',
    night: '#82a890',
    nightEmissive: '#264131',
    nightEmissiveStrength: 0.65,
  },
  planter: {
    day: '#dfe4c9',
    night: '#7a9480',
    nightEmissive: '#233627',
    nightEmissiveStrength: 0.56,
  },
};

const _dayCol = new THREE.Color();
const _nightCol = new THREE.Color();
const _emissiveCol = new THREE.Color();
const _dummy = new THREE.Object3D();
const _tint = new THREE.Color();

function makePixelCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function finalizePixelTexture(
  canvas: HTMLCanvasElement,
  clamp: boolean,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  const wrap = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.needsUpdate = true;
  return tex;
}

/** Toroidal (seamlessly wrapping) bilinear value noise over a `period x period` lattice. */
function wrappedNoise(x: number, y: number, period: number, seed: number): number {
  const fx = ((x % period) + period) % period;
  const fy = ((y % period) + period) % period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = hash2(x0, y0, seed);
  const n10 = hash2(x1, y0, seed);
  const n01 = hash2(x0, y1, seed);
  const n11 = hash2(x1, y1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * 64x64 seamless procedural pixel-art coastal grass ground tile (`NearestFilter`, no mipmaps).
 * Uses wrapped organic low-frequency patches + subtle blade wisps with zero hard grid borders
 * or repeating bright cross-dots. Harmonized with the `olive` / `emerald` rounded shrub kit.
 */
export function createGrassTileTexture(): THREE.CanvasTexture {
  const size = 64;
  const { canvas, ctx } = makePixelCanvas(size, size);

  // Calm 4-tone moss/leaf-green palette (kept slightly quieter than foreground 3D shrubs)
  const tones = ['#4f733d', '#5d8448', '#699050', '#749b58'] as const;
  const toneIndex = new Uint8Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Soft macro organic patches (wrap cleanly across 0..64)
      const macro = wrappedNoise(x / 16, y / 16, 4, 503);
      // Medium jagged leaf-patch edges so boundaries feel hand-pixeled
      const med = wrappedNoise(x / 8, y / 8, 8, 521);
      // Very fine low-contrast grain
      const micro = hash2(x, y, 541);
      const val = macro * 0.56 + med * 0.30 + micro * 0.14;

      let step: number;
      if (val < 0.31) {
        step = 0;
      } else if (val < 0.62) {
        step = 1;
      } else if (val < 0.81) {
        step = 2;
      } else {
        step = 3;
      }
      toneIndex[y * size + x] = step;
      ctx.fillStyle = tones[step];
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // Subtle sparse 2px/3px grass blade wisps baked softly into the ground (wrapped coordinates)
  const wispCount = 38;
  for (let i = 0; i < wispCount; i++) {
    const wx = Math.floor(hash2(i, 3, 577) * size);
    const wy = Math.floor(hash2(i, 7, 577) * size);
    const baseStep = toneIndex[wy * size + wx];
    const shadeCol = baseStep >= 2 ? tones[baseStep - 1] : '#456735';
    const tipCol = baseStep <= 2 ? tones[baseStep + 1] : '#7ea561';

    ctx.fillStyle = shadeCol;
    ctx.fillRect(wx, wy, 1, 1);
    ctx.fillRect((wx + 1) % size, (wy + size - 1) % size, 1, 1);
    if (hash2(i, 11, 577) > 0.45) {
      ctx.fillStyle = tipCol;
      ctx.fillRect((wx + size - 1) % size, (wy + size - 1) % size, 1, 1);
    }
  }

  return finalizePixelTexture(canvas, false);
}

/**
 * 32x16 alpha-cutout pixel-art grass blade tuft texture (base at bottom y=15 -> v=0).
 * Thin windswept darker-green grass blades rooted cleanly at the bottom edge.
 */
export function createGrassTuftTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 16;
  const { canvas, ctx } = makePixelCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // [baseX, heightPx, leanPx, shade]
  const blades: Array<[number, number, number, 'dark' | 'mid' | 'light']> = [
    [4, 7, -1.8, 'dark'],
    [7, 10, -0.8, 'mid'],
    [10, 8, 1.2, 'dark'],
    [13, 12, 1.6, 'mid'],
    [16, 13, 2.2, 'light'],
    [19, 10, 1.4, 'dark'],
    [22, 11, 2.4, 'mid'],
    [25, 8, 1.8, 'light'],
    [27, 6, 2.0, 'dark'],
  ];

  for (const [bx, bh, lean, shade] of blades) {
    for (let s = 0; s < bh; s++) {
      const t = s / Math.max(1, bh - 1);
      const px = Math.round(bx + lean * t * t);
      const py = h - 1 - s;
      if (px < 0 || px >= w || py < 0 || py >= h) continue;

      if (t < 0.3) {
        ctx.fillStyle = '#33532c';
      } else if (t < 0.72) {
        ctx.fillStyle = shade === 'dark' ? '#3d6334' : shade === 'mid' ? '#4a753c' : '#588645';
      } else {
        ctx.fillStyle = shade === 'dark' ? '#4a753c' : '#689650';
      }
      ctx.fillRect(px, py, 1, 1);
    }
  }

  return finalizePixelTexture(canvas, true);
}

/**
 * 16x16 alpha-cutout tiny pastel wildflower cluster texture (1-2 small 4-petal '+' blooms
 * in bright neutral white so per-instance color cleanly tints into pink/yellow/cream/coral).
 */
export function createGrassWildflowerTexture(): THREE.CanvasTexture {
  const size = 16;
  const { canvas, ctx } = makePixelCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  // Subtle neutral-grayish stems so tinting stays soft and never turns neon
  ctx.fillStyle = '#5e7a56';
  ctx.fillRect(5, 9, 1, 6);
  ctx.fillRect(11, 11, 1, 4);
  ctx.fillRect(4, 14, 3, 1);
  ctx.fillRect(10, 14, 3, 1);

  const drawBloom = (cx: number, cy: number) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - 2, cy, 5, 1);
    ctx.fillRect(cx, cy - 2, 1, 5);
    ctx.fillStyle = '#ebe8e0';
    ctx.fillRect(cx - 1, cy - 1, 3, 3);
    ctx.fillStyle = '#d4bc74';
    ctx.fillRect(cx, cy, 1, 1);
  };

  drawBloom(5, 7);
  drawBloom(11, 9);

  return finalizePixelTexture(canvas, true);
}

/**
 * Maps world-space UVs (`u = x / tileSize`, `v = zAlongCurve / tileSize`) onto any
 * horizontal lawn geometry (straight boxes, planes, or curved coastal ribbons) so all
 * grass surfaces share identical pixel density per meter.
 */
export function applyGrassWorldUVs(
  geometry: THREE.BufferGeometry,
  tileSize = GRASS_TILE_METERS,
  curveOffsetFn?: (x: number) => number,
  offsetX = 0,
  offsetZ = 0,
): THREE.BufferGeometry {
  const pos = geometry.attributes.position;
  let uv = geometry.attributes.uv;
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geometry.setAttribute('uv', uv);
  }
  const inv = 1 / Math.max(0.25, tileSize);
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + offsetX;
    const wz = pos.getZ(i) + offsetZ;
    const zAlong = curveOffsetFn ? wz - curveOffsetFn(wx) : wz;
    uv.setXY(i, wx * inv, zAlong * inv);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Creates a unified `MeshStandardMaterial` for a grass surface variant (`lawn`, `median`, `planter`).
 */
export function createGrassMaterial(
  grassTexture: THREE.Texture,
  trackMat: TrackMat,
  variant: GrassVariant = 'lawn',
): THREE.MeshStandardMaterial {
  const preset = GRASS_PRESETS[variant];
  const mat = new THREE.MeshStandardMaterial({
    map: grassTexture,
    color: preset.day,
    emissive: '#000000',
    emissiveIntensity: 0,
    roughness: 0.94,
    metalness: 0.0,
  });
  mat.userData.mapBaseColor = mat.color.clone();
  trackMat(mat);
  return mat;
}

/**
 * Updates a unified grass material for the current `nightFactor` (0 = full day, 1 = night).
 * Adds a gentle moss-green emissive floor at night so lawns stay calmly readable instead
 * of crushing to pitch black. Zero per-frame allocations.
 */
export function updateGrassDayNight(
  material: THREE.MeshStandardMaterial,
  nightFactor: number,
  variant: GrassVariant = 'lawn',
): void {
  const t = Math.max(0, Math.min(1, nightFactor));
  const preset = GRASS_PRESETS[variant];
  _dayCol.set(preset.day);
  _nightCol.set(preset.night);
  material.color.lerpColors(_dayCol, _nightCol, t);

  if (t > 0.001) {
    _emissiveCol.set(preset.nightEmissive);
    material.emissive.copy(_emissiveCol);
    material.emissiveIntensity = t * preset.nightEmissiveStrength;
  } else {
    material.emissive.setRGB(0, 0, 0);
    material.emissiveIntensity = 0;
  }
}

export interface GrassTuftMount {
  x: number;
  z: number;
  ground: number;
  yaw?: number;
  scale?: number;
  tint?: THREE.ColorRepresentation;
  /** Optional pastel wildflower tint placed beside/inside this grass tuft. */
  flowerTint?: THREE.ColorRepresentation;
  /** Keep this tuft visible on `low` quality (defaults to true). */
  lowQualityKeep?: boolean;
}

export interface GrassDetailHandle {
  animate: (elapsed: number) => void;
  setDayNight: (nightFactor: number) => void;
  setQuality: (quality: QualityLevel) => void;
}

function attachGrassWindShader(
  material: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
  swayUniform: { value: number },
  phaseScale: number,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTime = timeUniform;
    shader.uniforms.uGrassSway = swayUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGrassTime;
        uniform float uGrassSway;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float grassTip = clamp(uv.y, 0.0, 1.0);
        float grassBend = grassTip * grassTip * uGrassSway;
        vec3 instOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float grassPhase = uGrassTime * 1.85 + (instOrigin.x + position.x) * ${phaseScale.toFixed(2)} + (instOrigin.z + position.z) * 0.21;
        transformed.x += sin(grassPhase) * grassBend;
        transformed.z += cos(grassPhase * 0.73) * grassBend * 0.45;`,
      );
  };
  material.customProgramCacheKey = () => `grass-wind-${phaseScale.toFixed(2)}`;
}

function createGrassTuftCardGeometry(width = 0.64, height = 0.30): THREE.BufferGeometry {
  const a = new THREE.PlaneGeometry(width, height);
  a.translate(0, height * 0.5, 0);
  a.rotateX(-0.18);

  const b = new THREE.PlaneGeometry(width * 0.86, height * 0.92);
  b.translate(0, height * 0.46, 0);
  b.rotateX(-0.18);
  b.rotateY(Math.PI * 0.34);
  b.translate(0.04, 0, -0.05);

  const merged = mergeGeometries([a, b]);
  a.dispose();
  b.dispose();
  return biasNormalsUpward(merged, new THREE.Vector3(0, height * 0.2, 0), 0.8);
}

function createWildflowerCardGeometry(width = 0.32, height = 0.26): THREE.BufferGeometry {
  const a = new THREE.PlaneGeometry(width, height);
  a.translate(0, height * 0.5, 0);
  a.rotateX(-0.24);
  return biasNormalsUpward(a, new THREE.Vector3(0, height * 0.2, 0), 0.85);
}

/**
 * Layer-2 instanced grass detail kit: builds sparse, GPU-swaying alpha-cutout pixel
 * grass blade tufts and tiny pastel 4-petal wildflower cards with zero per-frame GC.
 */
export function createGrassDetailKit(
  tuftTexture: THREE.Texture,
  flowerTexture: THREE.Texture | null,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
) {
  const timeUniform = { value: 0 };
  const swayUniform = { value: 0.085 };

  const tuftGeo = trackGeo(createGrassTuftCardGeometry());
  const flowerGeo = flowerTexture ? trackGeo(createWildflowerCardGeometry()) : null;

  const tuftMat = new THREE.MeshStandardMaterial({
    map: tuftTexture,
    color: '#e8f0df',
    emissive: '#000000',
    emissiveIntensity: 0,
    alphaTest: 0.45,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
  });
  attachGrassWindShader(tuftMat, timeUniform, swayUniform, 0.27);
  trackMat(tuftMat);

  const flowerMat = flowerTexture
    ? new THREE.MeshStandardMaterial({
        map: flowerTexture,
        color: '#ffffff',
        emissive: '#000000',
        emissiveIntensity: 0,
        alphaTest: 0.45,
        transparent: false,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.0,
      })
    : null;
  if (flowerMat) {
    attachGrassWindShader(flowerMat, timeUniform, swayUniform, 0.31);
    trackMat(flowerMat);
  }

  return {
    build(group: THREE.Group, mounts: readonly GrassTuftMount[]): GrassDetailHandle {
      if (mounts.length === 0) {
        return {
          animate: () => {},
          setDayNight: () => {},
          setQuality: () => {},
        };
      }

      const sorted = [...mounts].sort(
        (a, b) => Number(b.lowQualityKeep !== false) - Number(a.lowQualityKeep !== false),
      );
      const lowTuftCount = sorted.filter((m) => m.lowQualityKeep !== false).length;

      const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, sorted.length);
      tufts.castShadow = false;
      tufts.receiveShadow = true;

      sorted.forEach((m, i) => {
        const sc = m.scale ?? 1;
        _dummy.position.set(m.x, m.ground, m.z);
        _dummy.rotation.set(0, m.yaw ?? (i * 0.91) % Math.PI, 0);
        _dummy.scale.set(sc, sc * (0.9 + (i % 3) * 0.1), sc);
        _dummy.updateMatrix();
        tufts.setMatrixAt(i, _dummy.matrix);
        tufts.setColorAt(i, _tint.set(m.tint ?? '#ffffff'));
      });
      tufts.instanceMatrix.needsUpdate = true;
      if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
      tufts.computeBoundingSphere();
      group.add(tufts);

      const flowering = flowerGeo && flowerMat
        ? sorted.filter((m) => m.flowerTint !== undefined)
        : [];
      const lowFlowerCount = flowering.filter((m) => m.lowQualityKeep !== false).length;

      let flowers: THREE.InstancedMesh | null = null;
      if (flowering.length > 0 && flowerGeo && flowerMat) {
        flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, flowering.length);
        flowers.castShadow = false;
        flowers.receiveShadow = true;

        flowering.forEach((m, i) => {
          const sc = (m.scale ?? 1) * (0.92 + (i % 3) * 0.08);
          _dummy.position.set(m.x + 0.08, m.ground + 0.01, m.z + 0.06);
          _dummy.rotation.set(0, (m.yaw ?? 0) * 0.35 + (i % 2 === 0 ? 0.15 : -0.15), 0);
          _dummy.scale.set(sc, sc, sc);
          _dummy.updateMatrix();
          flowers!.setMatrixAt(i, _dummy.matrix);
          flowers!.setColorAt(i, _tint.set(m.flowerTint!));
        });
        flowers.instanceMatrix.needsUpdate = true;
        if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
        flowers.computeBoundingSphere();
        group.add(flowers);
      }

      return {
        animate(elapsed: number) {
          timeUniform.value = elapsed;
        },
        setDayNight(nightFactor: number) {
          const t = Math.max(0, Math.min(1, nightFactor));
          updateGrassDayNight(tuftMat, t, 'lawn');
          if (flowerMat) {
            _dayCol.set('#ffffff');
            _nightCol.set('#8b9b96');
            flowerMat.color.lerpColors(_dayCol, _nightCol, t);
            if (t > 0.001) {
              flowerMat.emissive.set('#2c3530');
              flowerMat.emissiveIntensity = t * 0.45;
            } else {
              flowerMat.emissive.setRGB(0, 0, 0);
              flowerMat.emissiveIntensity = 0;
            }
          }
        },
        setQuality(quality: QualityLevel) {
          const isLow = quality === 'low';
          tufts.count = isLow ? lowTuftCount : sorted.length;
          if (flowers) {
            flowers.count = isLow ? lowFlowerCount : flowering.length;
          }
          swayUniform.value = isLow ? 0.035 : 0.085;
        },
      };
    },
  };
}
