import { disposeOwnedMeshes } from './disposeOwnedMeshes';
import { footprintOf, placement } from './buildings/placement';
import { BUILDINGS_ENABLED } from './buildings/toggle';
import { FAR_FLOOR_HEIGHT } from './buildings/scale';
import { applyTubeHouseShader, getTubeHouseAtlas } from './farHorizon';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel } from '../types/game';
import { hash2, type DayCycleSample } from './math';

export interface DistantTowerSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  palette: 0 | 1 | 2 | 3 | 4;
  seed: number;
  tier: 'slim' | 'stepped' | 'crown';
  lowQualityKeep: boolean;
  hasBeacon: boolean;
  hasAntenna: boolean;
}

export interface DistantSkylineRig {
  group: THREE.Group;
  update: (
    elapsed: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    horizonColor: THREE.Color,
    duskFactor: number,
  ) => void;
  dispose: () => void;
}

const skylineTexCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates crisp architectural pixel-art facade + night window-mask textures.
 * Each cell is 8x8 texels (well above the >=3x3 minimum) with floor slab bands,
 * spandrels, balcony lines, and calm 28% lit window distribution (zero pixel noise).
 */
function getFacadeAtlasTexture(kind: 'day' | 'night'): THREE.CanvasTexture {
  const key = `skyline-atlas-${kind}-v4`;
  const existing = skylineTexCache.get(key);
  if (existing) return existing;

  // 5 varied pastel & glass palettes packed horizontally into 5 columns of 64px -> 320 x 128
  // Each palette section: 8 window cols * 8px = 64px wide; 16 floors * 8px = 128px tall.
  const palW = 64;
  const palH = 128;
  const palCount = 5;
  const canvas = document.createElement('canvas');
  canvas.width = palW * palCount;
  canvas.height = palH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const palettes = [
    // 0: Sky-blue curtain-wall glass tower
    {
      wall: '#c7dff2',
      band: '#9ebfd9',
      spandrel: '#88aecb',
      balcony: '#759cbb',
      pane: '#5e8eb5',
      glint: '#a9cce6',
    },
    // 1: Crisp pearl-white & slate-blue coastal tower
    {
      wall: '#eef2f6',
      band: '#d0dae4',
      spandrel: '#b9c7d6',
      balcony: '#9fb0c2',
      pane: '#7896b3',
      glint: '#b8cde0',
    },
    // 2: Soft warm butter-cream & sandstone tower
    {
      wall: '#f0e7d5',
      band: '#dacfb8',
      spandrel: '#c7bba3',
      balcony: '#b0a58e',
      pane: '#7c94a8',
      glint: '#b7cad6',
    },
    // 3: Mint-aqua coastal glass tower
    {
      wall: '#cde6e4',
      band: '#a4ccc9',
      spandrel: '#8cbab6',
      balcony: '#76a4a1',
      pane: '#5c9191',
      glint: '#a9d4d2',
    },
    // 4: Soft blush-coral pastel hotel tower
    {
      wall: '#eedad2',
      band: '#d9c0b6',
      spandrel: '#c7aba0',
      balcony: '#b0958b',
      pane: '#7a8ea3',
      glint: '#b7c7d6',
    },
  ];

  for (let p = 0; p < palCount; p++) {
    const ox = p * palW;
    const pal = palettes[p];

    if (kind === 'day') {
      ctx.fillStyle = pal.wall;
      ctx.fillRect(ox, 0, palW, palH);
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(ox, 0, palW, palH);
    }

    for (let floor = 0; floor < 16; floor++) {
      const fy = floor * 8;
      if (kind === 'day') {
        // Horizontal floor slab band (2 texels) + subtle balcony rail (1 texel)
        ctx.fillStyle = pal.band;
        ctx.fillRect(ox, fy, palW, 2);
        ctx.fillStyle = pal.balcony;
        ctx.fillRect(ox, fy + 6, palW, 1);
      }

      for (let col = 0; col < 8; col++) {
        const cx = ox + col * 8;
        const winSeed = hash2(col + p * 11, floor, 19 + p * 7);

        if (kind === 'day') {
          // Solid 4x3 glass pane + 1px spandrel header + calm sky reflection highlight
          ctx.fillStyle = pal.spandrel;
          ctx.fillRect(cx + 2, fy + 2, 4, 1);
          ctx.fillStyle = pal.pane;
          ctx.fillRect(cx + 2, fy + 3, 4, 3);
          if ((p === 0 || p === 3) && (floor + col) % 4 === 0) {
            ctx.fillStyle = pal.glint;
            ctx.fillRect(cx + 2, fy + 3, 2, 1);
          }
        } else {
          // Night map: ~28% of windows calmly lit in warm cream-gold or soft cool blue.
          if (winSeed > 0.72) {
            const isCool = hash2(col, floor, 93 + p) > 0.68;
            ctx.fillStyle = isCool ? '#9ec8ff' : '#ffd998';
            ctx.fillRect(cx + 2, fy + 3, 4, 3);
          } else if (winSeed > 0.685 && winSeed <= 0.72) {
            // Subtle slow-switch pool (toggled smoothly in shader every ~24s -> ~2-3/min)
            ctx.fillStyle = '#feaa44';
            ctx.fillRect(cx + 2, fy + 3, 4, 3);
          }
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  skylineTexCache.set(key, tex);
  return tex;
}

function applyDistantSkylineShader(
  material: THREE.MeshStandardMaterial,
  dayTex: THREE.Texture,
  nightTex: THREE.Texture,
  nightUniform: { value: number },
  duskUniform: { value: number },
  hazeUniform: { value: THREE.Color },
  timeUniform: { value: number },
  lowQualityUniform: { value: number },
) {
  material.fog = false;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDayAtlas = { value: dayTex };
    shader.uniforms.uNightAtlas = { value: nightTex };
    shader.uniforms.uSkyNight = nightUniform;
    shader.uniforms.uSkyDusk = duskUniform;
    shader.uniforms.uSkyHaze = hazeUniform;
    shader.uniforms.uSkyTime = timeUniform;
    shader.uniforms.uSkyLowQ = lowQualityUniform;

    shader.vertexShader =
      `attribute vec4 aTowerStyle;\nvarying vec4 vTowerStyle;\nvarying vec3 vLocalBoxPos;\nvarying vec3 vSkyWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vTowerStyle = aTowerStyle;
        vLocalBoxPos = position + 0.5;
        vec4 twp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          twp = instanceMatrix * twp;
        #endif
        twp = modelMatrix * twp;
        vSkyWorldPos = twp.xyz;
        `,
      );

    shader.fragmentShader =
      `uniform sampler2D uDayAtlas;\nuniform sampler2D uNightAtlas;\nuniform float uSkyNight;\nuniform float uSkyDusk;\nuniform vec3 uSkyHaze;\nuniform float uSkyTime;\nuniform float uSkyLowQ;\nvarying vec4 vTowerStyle;\nvarying vec3 vLocalBoxPos;\nvarying vec3 vSkyWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // vTowerStyle: x = palette (0..4), y = seed, z = repeatY, w = repeatX
        float isRoof = step(0.985, vLocalBoxPos.y);
        float wallU = abs(vLocalBoxPos.x - 0.5) > abs(vLocalBoxPos.z - 0.5) ? vLocalBoxPos.z : vLocalBoxPos.x;
        float palIdx = clamp(floor(vTowerStyle.x + 0.5), 0.0, 4.0);
        float uTile = fract(wallU * vTowerStyle.w + vTowerStyle.y * 0.125);
        float atlasU = (palIdx + clamp(uTile, 0.02, 0.98)) / 5.0;
        float atlasV = fract(vLocalBoxPos.y * vTowerStyle.z);

        vec3 texDay = texture2D(uDayAtlas, vec2(atlasU, atlasV)).rgb;
        vec3 flatDay = palIdx < 0.5
          ? vec3(0.68, 0.80, 0.91)
          : (palIdx < 1.5
            ? vec3(0.86, 0.90, 0.94)
            : (palIdx < 2.5
              ? vec3(0.88, 0.85, 0.78)
              : (palIdx < 3.5 ? vec3(0.71, 0.84, 0.84) : vec3(0.88, 0.80, 0.77))));
        vec3 roofDay = vec3(0.68, 0.75, 0.84);

        float camDist = length(cameraPosition - vSkyWorldPos);
        // Smoothly fade window grid to flat pastel/glass tone on the farthest towers to eliminate moire
        float fadeStart = mix(112.0, 92.0, uSkyLowQ);
        float fadeEnd = mix(154.0, 128.0, uSkyLowQ);
        float detailFade = 1.0 - smoothstep(fadeStart, fadeEnd, camDist);
        vec3 dayCol = mix(flatDay, texDay, detailFade);
        dayCol = mix(dayCol, roofDay, isRoof);

        vec3 duskSilhouette = mix(vec3(0.30, 0.27, 0.44), vec3(0.14, 0.18, 0.30), uSkyNight);
        vec3 baseCol = mix(dayCol, duskSilhouette, clamp(uSkyNight * 0.92 + uSkyDusk * 0.55, 0.0, 0.96));

        // Atmospheric perspective increasing smoothly with distance (keeps closer towers readable & lighter than Sơn Trà)
        float hazeAmt = clamp(0.28 + (camDist - 80.0) / 135.0, 0.28, 0.72);
        vec3 paleBlueHaze = mix(uSkyHaze, vec3(0.76, 0.86, 0.96), 0.26 * (1.0 - uSkyNight));
        diffuseColor.rgb = mix(baseCol, paleBlueHaze, hazeAmt);
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        float isRoofE = step(0.985, vLocalBoxPos.y);
        float wallUE = abs(vLocalBoxPos.x - 0.5) > abs(vLocalBoxPos.z - 0.5) ? vLocalBoxPos.z : vLocalBoxPos.x;
        float palIdxE = clamp(floor(vTowerStyle.x + 0.5), 0.0, 4.0);
        float uTileE = fract(wallUE * vTowerStyle.w + vTowerStyle.y * 0.125);
        float atlasUE = (palIdxE + clamp(uTileE, 0.02, 0.98)) / 5.0;
        float atlasVE = fract(vLocalBoxPos.y * vTowerStyle.z);

        float camDistE = length(cameraPosition - vSkyWorldPos);
        float detailFadeE = 1.0 - smoothstep(mix(118.0, 98.0, uSkyLowQ), mix(158.0, 134.0, uSkyLowQ), camDistE);
        vec3 texNight = texture2D(uNightAtlas, vec2(atlasUE, atlasVE)).rgb;

        // Calm slow switching (~2-3 cells per minute, zero rapid flicker)
        float isSwitchCell = step(0.95, texNight.r) * step(texNight.b, 0.35);
        float slowBucket = floor(uSkyTime / 24.0 + vTowerStyle.y * 0.37);
        float slowOn = step(0.48, fract(sin(slowBucket * 91.7 + vTowerStyle.y * 17.3) * 43758.5));
        float switchMask = mix(1.0, slowOn, isSwitchCell);

        float winMask = step(0.15, texNight.r + texNight.b) * (1.0 - isRoofE) * detailFadeE * switchMask;
        float nightGlowAmt = clamp(uSkyNight + uSkyDusk * 0.65, 0.0, 1.0);
        totalEmissiveRadiance += texNight * winMask * nightGlowAmt * 0.96;
        `,
      );
  };
  material.customProgramCacheKey = () => 'danang-distant-skyline-v4';
}

export function getDistantSkylineSpecs(
  curveOffsetFn: (x: number) => number,
): DistantTowerSpec[] {
  // Placed 2.5x-3.5x farther back from Võ Nguyên Giáp (z = curveZ - 78..-122)
  // and scaled down (h = 7.5..15.8) so tallest roofs & spires remain inside frame
  // and read as a hazy distant city lighter than the Sơn Trà ridge.
  const specs: DistantTowerSpec[] = [
    // Cluster 1: Far West (x = -76..-56)
    { x: -74, z: -84, w: 3.1, h: 11.2, d: 3.0, palette: 0, seed: 1, tier: 'crown', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },
    { x: -68.5, z: -92, w: 2.5, h: 8.8, d: 2.5, palette: 4, seed: 2, tier: 'slim', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },

    // Cluster 2: Mid-West Bayfront (cleared west of inland boulevard)
    { x: -49, z: -98, w: 2.8, h: 11.0, d: 2.8, palette: 4, seed: 13, tier: 'crown', lowQualityKeep: false, hasBeacon: false, hasAntenna: false },

    // Cluster 3: Flanking Far Avenue Vista (framing the straight boulevard corridor)
    { x: -54, z: -120, w: 2.5, h: 10.4, d: 2.5, palette: 2, seed: 22, tier: 'slim', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },
    { x: 26, z: -128, w: 3.1, h: 12.2, d: 3.0, palette: 4, seed: 23, tier: 'crown', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },

    // Cluster 4: Mid-East Bay Curve (x = 34..54)
    { x: 35, z: curveOffsetFn(35) - 82, w: 3.4, h: 15.8, d: 3.2, palette: 3, seed: 31, tier: 'stepped', lowQualityKeep: true, hasBeacon: true, hasAntenna: true },
    { x: 40.5, z: curveOffsetFn(40.5) - 88, w: 2.5, h: 10.8, d: 2.5, palette: 1, seed: 32, tier: 'slim', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },
    { x: 46, z: curveOffsetFn(46) - 80, w: 3.0, h: 12.4, d: 2.9, palette: 2, seed: 33, tier: 'crown', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },
    { x: 52, z: curveOffsetFn(52) - 96, w: 2.8, h: 9.8, d: 2.7, palette: 4, seed: 34, tier: 'slim', lowQualityKeep: false, hasBeacon: false, hasAntenna: false },

    // Cluster 5: Far Bay Approaching Sơn Trà (x = 68..84)
    { x: 69, z: curveOffsetFn(69) - 78, w: 2.9, h: 11.4, d: 2.8, palette: 0, seed: 41, tier: 'crown', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },
    { x: 74.5, z: curveOffsetFn(74.5) - 85, w: 2.4, h: 9.0, d: 2.4, palette: 4, seed: 42, tier: 'slim', lowQualityKeep: true, hasBeacon: false, hasAntenna: false },
    { x: 80.5, z: curveOffsetFn(80.5) - 80, w: 2.6, h: 7.8, d: 2.6, palette: 2, seed: 43, tier: 'slim', lowQualityKeep: false, hasBeacon: false, hasAntenna: false },
  ];
  return specs;
}

export function buildDistantSkylineRig(
  curveOffsetFn: (x: number) => number,
): DistantSkylineRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const skyNightUniform = { value: 0.1 };
  const skyDuskUniform = { value: 0.0 };
  const skyHazeUniform = { value: new THREE.Color('#eb9e65') };
  const skyTimeUniform = { value: 0.0 };
  const skyLowQUniform = { value: 0.0 };

  const specs = BUILDINGS_ENABLED ? getDistantSkylineSpecs(curveOffsetFn) : [];
  // Sort so lowQualityKeep towers come first -> we can adjust inst.count dynamically on Low quality!
  specs.sort((a, b) => Number(b.lowQualityKeep) - Number(a.lowQualityKeep));
  const lowTowerCount = specs.filter((s) => s.lowQualityKeep).length;

  // Build main tower tiers + setbacks into a single instanced tower list (with stepped upper blocks)
  interface BoxEntry {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    palette: 0 | 1 | 2 | 3 | 4;
    seed: number;
    lowKeep: boolean;
  }
  const boxes: BoxEntry[] = [];
  const crowns: Array<{ x: number; y: number; z: number; w: number; d: number; lowKeep: boolean }> = [];
  const antennas: Array<{ x: number; y: number; z: number; lowKeep: boolean }> = [];
  const beacons: Array<{ x: number; y: number; z: number; phase: number; lowKeep: boolean }> = [];

  specs.forEach((s, idx) => {
    // Built after the near field and mid-ground lots: skip towers that would stand on them.
    if (!placement.tryPlace(footprintOf({ id: `skyline-${idx}`, layer: 'far', x: s.x, z: s.z, w: s.w, d: s.d }))) return;
    if (s.tier === 'stepped') {
      const lowerH = s.h * 0.68;
      const upperH = s.h * 0.34;
      boxes.push({
        x: s.x,
        y: 0.22 + lowerH * 0.5,
        z: s.z,
        w: s.w,
        h: lowerH,
        d: s.d,
        palette: s.palette,
        seed: s.seed,
        lowKeep: s.lowQualityKeep,
      });
      boxes.push({
        x: s.x,
        y: 0.22 + lowerH + upperH * 0.5,
        z: s.z,
        w: s.w * 0.72,
        h: upperH,
        d: s.d * 0.72,
        palette: s.palette,
        seed: s.seed + 5,
        lowKeep: s.lowQualityKeep,
      });
      crowns.push({
        x: s.x,
        y: 0.22 + lowerH + upperH + 0.25,
        z: s.z,
        w: s.w * 0.42,
        d: s.d * 0.42,
        lowKeep: s.lowQualityKeep,
      });
    } else {
      boxes.push({
        x: s.x,
        y: 0.22 + s.h * 0.5,
        z: s.z,
        w: s.w,
        h: s.h,
        d: s.d,
        palette: s.palette,
        seed: s.seed,
        lowKeep: s.lowQualityKeep,
      });
      if (s.tier === 'crown') {
        crowns.push({
          x: s.x,
          y: 0.22 + s.h + 0.28,
          z: s.z,
          w: s.w * 0.56,
          d: s.d * 0.56,
          lowKeep: s.lowQualityKeep,
        });
      }
    }

    const topY = 0.22 + (s.tier === 'stepped' ? s.h * 1.02 : s.h);
    if (s.hasAntenna) {
      antennas.push({ x: s.x, y: topY + 0.45, z: s.z, lowKeep: s.lowQualityKeep });
    }
    if (s.hasBeacon) {
      beacons.push({
        x: s.x,
        y: topY + (s.hasAntenna ? 1.95 : 0.65),
        z: s.z,
        phase: idx * 1.1,
        lowKeep: s.lowQualityKeep,
      });
    }
  });

  // Sort boxes so lowKeep entries come first for cheap count culling
  boxes.sort((a, b) => Number(b.lowKeep) - Number(a.lowKeep));
  const lowBoxCount = boxes.filter((b) => b.lowKeep).length;

  const dayAtlas = getFacadeAtlasTexture('day');
  const nightAtlas = getFacadeAtlasTexture('night');

  const towerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const styleArr = new Float32Array(boxes.length * 4);
  const towerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.84,
      metalness: 0.04,
    }),
  );
  applyDistantSkylineShader(
    towerMat,
    dayAtlas,
    nightAtlas,
    skyNightUniform,
    skyDuskUniform,
    skyHazeUniform,
    skyTimeUniform,
    skyLowQUniform,
  );

  const towerInst = new THREE.InstancedMesh(towerGeo, towerMat, boxes.length);
  const dummy = new THREE.Object3D();
  boxes.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    towerInst.setMatrixAt(idx, dummy.matrix);

    styleArr[idx * 4] = b.palette;
    styleArr[idx * 4 + 1] = b.seed;
    // Atlas spans 16 floors; one floor = FAR_FLOOR_HEIGHT world units (shared far-layer scale)
    styleArr[idx * 4 + 2] = Math.max(0.4, b.h / (16 * FAR_FLOOR_HEIGHT));
    styleArr[idx * 4 + 3] = Math.max(0.5, b.w / 3.0);
  });
  towerGeo.setAttribute('aTowerStyle', new THREE.InstancedBufferAttribute(styleArr, 4));
  towerInst.instanceMatrix.needsUpdate = true;
  towerInst.computeBoundingSphere();
  group.add(towerInst);

  // Rooftop mechanical crowns & spire antennas
  crowns.sort((a, b) => Number(b.lowKeep) - Number(a.lowKeep));
  const lowCrownCount = crowns.filter((c) => c.lowKeep).length;
  const crownGeo = trackGeo(new THREE.BoxGeometry(1, 0.55, 1));
  const crownMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#9fb0c4', roughness: 0.8, fog: false }),
  );
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, crowns.length);
  crowns.forEach((c, idx) => {
    dummy.position.set(c.x, c.y, c.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(c.w, 1, c.d);
    dummy.updateMatrix();
    crownInst.setMatrixAt(idx, dummy.matrix);
  });
  crownInst.instanceMatrix.needsUpdate = true;
  crownInst.computeBoundingSphere();
  group.add(crownInst);

  const antGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.07, 1.8, 4));
  antGeo.translate(0, 0.9, 0);
  const antInst = new THREE.InstancedMesh(antGeo, crownMat, antennas.length);
  antennas.forEach((a, idx) => {
    dummy.position.set(a.x, a.y, a.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    antInst.setMatrixAt(idx, dummy.matrix);
  });
  antInst.instanceMatrix.needsUpdate = true;
  antInst.computeBoundingSphere();
  group.add(antInst);

  // Scaled-down cranes atop 2 mid-distant buildings
  const craneMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#d99b38', roughness: 0.65, fog: false }),
  );
  const cPost = new THREE.BoxGeometry(0.18, 3.6, 0.18);
  cPost.translate(0, 1.8, 0);
  const cJib = new THREE.BoxGeometry(4.4, 0.2, 0.2);
  cJib.translate(1.0, 3.45, 0);
  const cCounter = new THREE.BoxGeometry(0.65, 0.42, 0.42);
  cCounter.translate(-1.1, 3.3, 0);
  const craneGeo = trackGeo(mergeGeometries([cPost, cJib, cCounter]));
  cPost.dispose();
  cJib.dispose();
  cCounter.dispose();
  const craneMeshes: THREE.Mesh[] = [];
  const cranes = BUILDINGS_ENABLED ? [
    [-21.0, 11.22, -83.0, 0.5],
    [46.0, 12.62, curveOffsetFn(46) - 80.0, -0.65],
  ] : [];
  for (const [cx, cy, cz, rot] of cranes) {
    const cm = new THREE.Mesh(craneGeo, craneMat);
    cm.position.set(cx, cy, cz);
    cm.rotation.y = rot;
    group.add(cm);
    craneMeshes.push(cm);
  }

  // Low-rise blocks and tree clumps around the base of the skyline clusters
  const baseBlockData: Array<{ x: number; z: number; w: number; h: number; d: number; hex: string }> = [];
  const baseBlockColors = ['#d2dce6', '#dfe4ea', '#d6d4cc', '#c7d3df'];
  specs.forEach((s, i) => {
    for (let k = 0; k < 2; k++) {
      const ox = (k === 0 ? -1 : 1) * (2.6 + (i % 3) * 1.1);
      const oz = (k === 0 ? 3.4 : -3.2) + Math.sin(i * 1.7 + k) * 1.4;
      baseBlockData.push({
        x: s.x + ox,
        z: s.z + oz,
        w: 2.2 + ((i + k) % 2) * 0.8,
        h: 1.6 + ((i + k) % 3) * 0.75,
        d: 2.1 + (i % 2) * 0.6,
        hex: baseBlockColors[(i + k) % baseBlockColors.length],
      });
    }
  });
  const baseBlockGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  // Same facade/window/haze shader as the far tube-houses, so these low-rises light up at night
  // like their neighbours instead of staying as flat dark boxes.
  const baseBlockMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, fog: false }),
  );
  applyTubeHouseShader(
    baseBlockMat, getTubeHouseAtlas('day'), getTubeHouseAtlas('night'),
    skyNightUniform, skyDuskUniform, skyHazeUniform,
  );
  const baseBlockStyle = new Float32Array(baseBlockData.length * 4);
  baseBlockData.forEach((bb, i) => {
    baseBlockStyle.set([i % 4, i % 31, bb.h / (8 * FAR_FLOOR_HEIGHT), i % 3 === 0 ? 0.8 : 0.2], i * 4);
  });
  baseBlockGeo.setAttribute('aHouseStyle', new THREE.InstancedBufferAttribute(baseBlockStyle, 4));
  const baseBlockInst = new THREE.InstancedMesh(baseBlockGeo, baseBlockMat, baseBlockData.length);
  const tmpCol = new THREE.Color();
  baseBlockData.forEach((bb, idx) => {
    dummy.position.set(bb.x, 0.22 + bb.h * 0.5, bb.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(bb.w, bb.h, bb.d);
    dummy.updateMatrix();
    baseBlockInst.setMatrixAt(idx, dummy.matrix);
  });
  baseBlockInst.instanceMatrix.needsUpdate = true;
  baseBlockInst.computeBoundingSphere();
  group.add(baseBlockInst);

  const baseTreeGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
  const baseTreeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, fog: false }),
  );
  const baseTreeInst = new THREE.InstancedMesh(baseTreeGeo, baseTreeMat, specs.length * 2);
  specs.forEach((s, idx) => {
    for (let k = 0; k < 2; k++) {
      const i = idx * 2 + k;
      const sc = 0.85 + ((idx + k) % 3) * 0.22;
      dummy.position.set(s.x + (k === 0 ? 1.8 : -2.2), 0.22 + sc * 0.65, s.z + 4.4);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(sc * 1.25, sc * 0.82, sc * 1.15);
      dummy.updateMatrix();
      baseTreeInst.setMatrixAt(i, dummy.matrix);
      baseTreeInst.setColorAt(i, tmpCol.set(i % 2 === 0 ? '#5c7f63' : '#4f7058'));
    }
  });
  baseTreeInst.instanceMatrix.needsUpdate = true;
  if (baseTreeInst.instanceColor) baseTreeInst.instanceColor.needsUpdate = true;
  baseTreeInst.computeBoundingSphere();
  group.add(baseTreeInst);

  // Blinking red aviation warning lights on the tallest towers (HDR > 1.0 when on for subtle bloom)
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.19, 5, 4));
  const beaconMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }> = [];
  for (const b of beacons) {
    const bMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff3535', fog: false }));
    const m = new THREE.Mesh(beaconGeo, bMat);
    m.position.set(b.x, b.y, b.z);
    group.add(m);
    beaconMeshes.push({ mesh: m, mat: bMat, phase: b.phase });
  }

  const nightBaseCol = new THREE.Color('#27324a');
  const nightTreeCol = new THREE.Color('#203042');
  const nightCraneCol = new THREE.Color('#3d384a');

  return {
    group,
    update: (elapsed, quality, sample, horizonColor, duskFactor) => {
      const { nightFactor } = sample;
      const isLow = quality === 'low';

      skyNightUniform.value = nightFactor;
      skyDuskUniform.value = duskFactor;
      skyHazeUniform.value.copy(horizonColor);
      skyTimeUniform.value = elapsed;
      skyLowQUniform.value = isLow ? 1.0 : 0.0;

      // Low quality reduces distant tower count & auxiliary detail
      towerInst.count = isLow ? lowBoxCount : boxes.length;
      crownInst.count = isLow ? lowCrownCount : crowns.length;
      antInst.visible = !isLow;
      baseBlockInst.count = isLow ? Math.min(lowTowerCount * 2, baseBlockData.length) : baseBlockData.length;
      baseTreeInst.count = isLow ? Math.min(lowTowerCount * 2, specs.length * 2) : specs.length * 2;
      craneMeshes.forEach((cm, idx) => {
        cm.visible = !isLow || idx === 1;
      });

      // Tint non-shader crowns, base blocks & trees to match atmospheric haze
      const baseDayTint = tmpCol.set('#d5e2ee').lerp(nightBaseCol, nightFactor * 0.88);
      crownMat.color.copy(baseDayTint).lerp(horizonColor, 0.55);
      baseTreeMat.color
        .set('#a8c4ab')
        .lerp(nightTreeCol, nightFactor * 0.88)
        .lerp(horizonColor, 0.55);
      // Low albedo × dim moonlight rendered these as black blobs; a faint night glow keeps the canopies readable.
      baseTreeMat.emissive.set('#2b4a3f').multiplyScalar(nightFactor * 0.8);
      craneMat.color
        .set('#d99b38')
        .lerp(nightCraneCol, nightFactor * 0.85)
        .lerp(horizonColor, 0.45);

      for (const b of beaconMeshes) {
        const blink = Math.sin(elapsed * 2.4 + b.phase) > 0.35 ? 1.0 : 0.1;
        b.mat.color
          .set('#ff3535')
          .multiplyScalar(blink * (0.4 + Math.max(nightFactor, duskFactor * 0.7) * 1.5));
      }
    },
    dispose: () => {
      disposeOwnedMeshes(group, geos, mats);
    },
  };
}
