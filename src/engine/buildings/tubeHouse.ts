// Mid-ground nhà ống (tube-house) layer along the avenue: lots are split off the (bent) avenue edge,
// zoned by distance from the road, and every lot goes through the placement registry.
// Rendering reuses farHorizon's instanced tube-house shader/atlas: one walls mesh + one roofs mesh.
import * as THREE from 'three';
import { AVENUE_JUNCTION_DISTANCE } from '../../data/avenueRoute';
import { AVENUE_SIDEWALK_WIDTH, EAST_SEA_PARK } from '../../data/eastSeaPark';
import type { QualityLevel } from '../../types/game';
import { avenueFrameAt, hash2, mulberry32 } from '../math';
import { applyCameraOcclusionFade, type OcclusionUniforms } from '../shaders';
import { createPixelCanvas, makeCrispTexture } from '../textures';
import { splitIntoLots } from './lots';
import { footprintOf, placement, type PlacementLayer } from './placement';
import { buildingHeight, FLOOR_HEIGHT } from './scale';

const tubeHouseAtlasCache = new Map<string, THREE.CanvasTexture>();

/** Compact pixel facade atlas (4 Vietnamese nhà ống palettes) for instanced tube-houses. */
export function getTubeHouseAtlas(kind: 'day' | 'night'): THREE.CanvasTexture {
  const key = `nha-ong-atlas-${kind}-v1`;
  const existing = tubeHouseAtlasCache.get(key);
  if (existing) return existing;

  const pw = 32;
  const ph = 64;
  const { canvas, ctx } = createPixelCanvas(pw * 4, ph);

  const pals = [
    { wall: '#e8e0cf', band: '#d4cab6', win: '#5b6f80' }, // warm cream
    { wall: '#e8d8a8', band: '#d1bf8c', win: '#5a6b78' }, // pale yellow
    { wall: '#e3c7b8', band: '#ccb0a1', win: '#5f6f7d' }, // dusty coral-peach
    { wall: '#dce2e6', band: '#c4cdd4', win: '#5c7285' }, // cool white-gray
  ];

  for (let p = 0; p < 4; p++) {
    const ox = p * pw;
    const pal = pals[p];
    ctx.fillStyle = kind === 'day' ? pal.wall : '#000000';
    ctx.fillRect(ox, 0, pw, ph);

    for (let fl = 0; fl < 8; fl++) {
      const fy = fl * 8;
      if (kind === 'day') {
        ctx.fillStyle = pal.band;
        ctx.fillRect(ox, fy, pw, 2);
      }
      for (let col = 0; col < 4; col++) {
        const cx = ox + col * 8;
        if (kind === 'day') {
          ctx.fillStyle = pal.win;
          ctx.fillRect(cx + 2, fy + 3, 4, 3);
        } else {
          const r = hash2(col + p * 7, fl, 31 + p * 11);
          if (r > 0.74) {
            ctx.fillStyle = r > 0.91 ? '#a8d0ff' : '#ffd285';
            ctx.fillRect(cx + 2, fy + 3, 4, 3);
          }
        }
      }
    }
  }

  const tex = makeCrispTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tubeHouseAtlasCache.set(key, tex);
  return tex;
}

export function applyTubeHouseShader(
  mat: THREE.MeshStandardMaterial,
  dayTex: THREE.Texture,
  nightTex: THREE.Texture,
  nightUniform: { value: number },
  duskUniform: { value: number },
  hazeUniform: { value: THREE.Color },
  /** Stretches the texture/window/haze distance ramps; > 1 for houses nearer than the far layer. */
  distScale = 1,
) {
  const f = (v: number) => (v * distScale).toFixed(1);
  mat.fog = false;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uThDay = { value: dayTex };
    shader.uniforms.uThNight = { value: nightTex };
    shader.uniforms.uThNightF = nightUniform;
    shader.uniforms.uThDuskF = duskUniform;
    shader.uniforms.uThHaze = hazeUniform;

    shader.vertexShader =
      `attribute vec4 aHouseStyle;\nvarying vec4 vHouseStyle;\nvarying vec3 vLocalBox;\nvarying vec3 vWorldP;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vHouseStyle = aHouseStyle;
        vLocalBox = position + 0.5;
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vWorldP = wp.xyz;
        `,
      );

    shader.fragmentShader =
      `uniform sampler2D uThDay;\nuniform sampler2D uThNight;\nuniform float uThNightF;\nuniform float uThDuskF;\nuniform vec3 uThHaze;\nvarying vec4 vHouseStyle;\nvarying vec3 vLocalBox;\nvarying vec3 vWorldP;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // vHouseStyle: x = palette (0..3), y = seed, z = repeatY, w = flatRoofTone (0..1)
        float isRoof = step(0.98, vLocalBox.y);
        float wallU = abs(vLocalBox.x - 0.5) > abs(vLocalBox.z - 0.5) ? vLocalBox.z : vLocalBox.x;
        float pIdx = clamp(floor(vHouseStyle.x + 0.5), 0.0, 3.0);
        float atlasU = (pIdx + clamp(fract(wallU + vHouseStyle.y * 0.25), 0.03, 0.97)) * 0.25;
        float atlasV = fract(vLocalBox.y * vHouseStyle.z);

        float camDist = length(cameraPosition - vWorldP);
        float texKeep = 1.0 - smoothstep(${f(78)}, ${f(128)}, camDist);

        vec3 texCol = texture2D(uThDay, vec2(atlasU, atlasV)).rgb;
        vec3 flatCol = pIdx < 0.5
          ? vec3(0.84, 0.81, 0.75)
          : (pIdx < 1.5 ? vec3(0.85, 0.80, 0.66) : (pIdx < 2.5 ? vec3(0.83, 0.74, 0.70) : vec3(0.81, 0.84, 0.87)));
        vec3 wallDay = mix(flatCol, texCol, texKeep);
        vec3 roofCol = mix(vec3(0.56, 0.58, 0.60), vec3(0.68, 0.36, 0.28), step(0.58, vHouseStyle.w));
        vec3 dayC = mix(wallDay, roofCol, isRoof);

        vec3 nightC = dayC * vec3(0.24, 0.28, 0.42);
        vec3 baseC = mix(dayC, nightC, clamp(uThNightF * 0.88 + uThDuskF * 0.35, 0.0, 0.92));

        // Progressive atmospheric haze matching mountain & horizon palette
        float haze = clamp((camDist - ${f(52)}) / ${f(118)}, 0.06, 0.84);
        vec3 hazeTarget = mix(uThHaze, vec3(0.74, 0.83, 0.93), 0.18 * (1.0 - uThNightF));
        diffuseColor.rgb = mix(baseC, hazeTarget, haze);
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        float isRoofE = step(0.98, vLocalBox.y);
        float glowAmt = clamp(uThNightF + uThDuskF * 0.6, 0.0, 1.0);
        if (isRoofE < 0.5 && glowAmt > 0.05) {
          float wallUE = abs(vLocalBox.x - 0.5) > abs(vLocalBox.z - 0.5) ? vLocalBox.z : vLocalBox.x;
          float pIdxE = clamp(floor(vHouseStyle.x + 0.5), 0.0, 3.0);
          float atlasUE = (pIdxE + clamp(fract(wallUE + vHouseStyle.y * 0.25), 0.03, 0.97)) * 0.25;
          float atlasVE = fract(vLocalBox.y * vHouseStyle.z);
          float camDistE = length(cameraPosition - vWorldP);
          float fadeE = 1.0 - smoothstep(${f(95)}, ${f(158)}, camDistE);
          vec3 winE = texture2D(uThNight, vec2(atlasUE, atlasVE)).rgb;
          totalEmissiveRadiance += winE * glowAmt * fadeE * 0.82;
        }
        `,
      );
  };
  mat.customProgramCacheKey = () => 'danang-tube-house-v1';
}

export interface TubeHouse {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotY: number;
  palette: number;
  seed: number;
  roofKind: 'flat' | 'red' | 'gray';
  layer: PlacementLayer;
  lowKeep: boolean;
}

const BASE_Y = 0.2; // just under the road/lot surfaces (0.18-0.35) so footings never float
const ROOF_HEIGHT = 1.4;
/** The far-layer shader fades windows/textures and adds haze from ~80-160 m; mid-ground houses must stay readable out to ~200 m. */
const MIDGROUND_DIST_SCALE = 3;
const SIDEWALK_OUTER = EAST_SEA_PARK.avenueHalfWidth + AVENUE_SIDEWALK_WIDTH;
const FRONTAGE_OFFSET = SIDEWALK_OUTER + 2;
const FRONTAGE_DEPTH = 7;

/** Zones by distance from the road: shops first, then taller tube-houses behind them (towers sit farther back). */
const ZONES = [
  { layer: 'frontage', offset: FRONTAGE_OFFSET, depth: FRONTAGE_DEPTH, minWidth: 4.5, maxWidth: 6.5, minFloors: 1, maxFloors: 3, lowKeepEvery: 1 },
  { layer: 'midground', offset: FRONTAGE_OFFSET + FRONTAGE_DEPTH + 1.5, depth: 11, minWidth: 3.6, maxWidth: 5.2, minFloors: 3, maxFloors: 6, lowKeepEvery: 3 },
  // Second mid-ground row, behind the hard-coded near-field lots and before the x = ±59 side streets
  { layer: 'midground', offset: FRONTAGE_OFFSET + FRONTAGE_DEPTH + 1.5 + 11 + 1, depth: 11, minWidth: 3.6, maxWidth: 5.2, minFloors: 3, maxFloors: 6, lowKeepEvery: 3 },
] as const;

/** Split both sides of the avenue into lots and keep those the registry accepts. */
export function planAvenueTubeHouses(): TubeHouse[] {
  const rand = mulberry32(4107);
  const houses: TubeHouse[] = [];
  // Stay clear of the coastal junction and of the Ngô Quyền crossing at the far end.
  const s0 = 6;
  const s1 = AVENUE_JUNCTION_DISTANCE - 24;
  for (const zone of ZONES) {
    for (const side of [1, -1] as const) {
      const lots = splitIntoLots({
        frameAt: (s) => avenueFrameAt(s, 0), s0, s1, side,
        offset: zone.offset, depth: zone.depth, minWidth: zone.minWidth, maxWidth: zone.maxWidth, rand,
      });
      lots.forEach((lot, i) => {
        const floors = zone.minFloors + Math.floor(rand() * (zone.maxFloors - zone.minFloors + 1));
        const roll = rand();
        const palette = Math.floor(rand() * 4);
        const id = `tube-${zone.layer}${zone.offset}-${side > 0 ? 'R' : 'L'}-${i}`;
        const placed = placement.tryPlace(footprintOf({
          id, layer: zone.layer, x: lot.x, z: lot.z, w: lot.w, d: lot.d, rotY: lot.rotY,
        }));
        if (!placed) return;
        houses.push({
          x: lot.x, z: lot.z, w: lot.w, d: lot.d, h: buildingHeight(floors), rotY: lot.rotY, palette,
          seed: houses.length % 31,
          roofKind: roll < 0.46 ? 'flat' : roll < 0.76 ? 'red' : 'gray',
          layer: zone.layer,
          lowKeep: i % zone.lowKeepEvery === 0,
        });
      });
    }
  }
  return houses;
}

export interface TubeHouseRig {
  group: THREE.Group;
  update: (nightFactor: number, duskFactor: number, horizonColor: THREE.Color, quality: QualityLevel) => void;
  count: number;
  /** Frees instance buffers; geometries/materials are released by the owner via trackGeo/trackMat. */
  dispose: () => void;
}

export function buildTubeHouseRig(
  houses: TubeHouse[],
  occlusion: OcclusionUniforms,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): TubeHouseRig {
  const group = new THREE.Group();
  group.name = 'midground-tube-houses';
  // lowKeep first so Low quality can just shrink `count`
  houses.sort((a, b) => Number(b.lowKeep) - Number(a.lowKeep));
  const lowCount = houses.filter((h) => h.lowKeep).length;

  const nightUniform = { value: 0 };
  const duskUniform = { value: 0 };
  const hazeUniform = { value: new THREE.Color('#eb9e65') };

  const geo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const style = new Float32Array(houses.length * 4);
  const mat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.02 }));
  // Both helpers set onBeforeCompile: run the occlusion fade first, then chain the tube-house shader.
  applyCameraOcclusionFade(mat, occlusion, 2.6);
  const occlusionCompile = mat.onBeforeCompile;
  applyTubeHouseShader(mat, getTubeHouseAtlas('day'), getTubeHouseAtlas('night'), nightUniform, duskUniform, hazeUniform, MIDGROUND_DIST_SCALE);
  const tubeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    occlusionCompile.call(mat, shader, renderer);
    tubeCompile.call(mat, shader, renderer);
  };
  mat.customProgramCacheKey = () => `danang-tube-house-v1-occlusion-${MIDGROUND_DIST_SCALE}`; // differs from the far-layer program

  const walls = new THREE.InstancedMesh(geo, mat, Math.max(1, houses.length));
  const dummy = new THREE.Object3D();
  houses.forEach((hs, i) => {
    dummy.position.set(hs.x, BASE_Y + hs.h / 2, hs.z);
    dummy.rotation.set(0, hs.rotY, 0);
    dummy.scale.set(hs.w, hs.h, hs.d);
    dummy.updateMatrix();
    walls.setMatrixAt(i, dummy.matrix);
    style[i * 4] = hs.palette;
    style[i * 4 + 1] = hs.seed;
    style[i * 4 + 2] = hs.h / (8 * FLOOR_HEIGHT); // the atlas tile holds 8 floors
    style[i * 4 + 3] = hs.roofKind === 'red' ? 0.8 : 0.2;
  });
  geo.setAttribute('aHouseStyle', new THREE.InstancedBufferAttribute(style, 4));
  walls.count = houses.length;
  walls.instanceMatrix.needsUpdate = true;
  walls.computeBoundingSphere();
  group.add(walls);

  const pitched = houses.filter((h) => h.roofKind !== 'flat'); // keeps lowKeep-first order
  const lowRoofCount = pitched.filter((h) => h.lowKeep).length;
  const roofGeo = trackGeo(new THREE.ConeGeometry(0.74, 0.58, 4));
  roofGeo.rotateY(Math.PI / 4);
  const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 }));
  applyCameraOcclusionFade(roofMat, occlusion, 2.6);
  const roofs = new THREE.InstancedMesh(roofGeo, roofMat, Math.max(1, pitched.length));
  const tint = new THREE.Color();
  pitched.forEach((hs, i) => {
    dummy.position.set(hs.x, BASE_Y + hs.h + ROOF_HEIGHT / 2, hs.z);
    dummy.rotation.set(0, hs.rotY, 0);
    dummy.scale.set(hs.w * 1.06, ROOF_HEIGHT / 0.58, hs.d * 1.06);
    dummy.updateMatrix();
    roofs.setMatrixAt(i, dummy.matrix);
    roofs.setColorAt(i, tint.set(hs.roofKind === 'red' ? (i % 2 ? '#b8543d' : '#c76447') : i % 2 ? '#64707a' : '#55626d'));
  });
  roofs.count = pitched.length;
  roofs.instanceMatrix.needsUpdate = true;
  if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
  roofs.computeBoundingSphere();
  group.add(roofs);

  return {
    group,
    count: houses.length,
    dispose: () => {
      walls.dispose();
      roofs.dispose();
    },
    update: (nightFactor, duskFactor, horizonColor, quality) => {
      nightUniform.value = nightFactor;
      duskUniform.value = duskFactor;
      hazeUniform.value.copy(horizonColor);
      const low = quality === 'low';
      walls.count = low ? lowCount : houses.length;
      roofs.count = low ? lowRoofCount : pitched.length;
    },
  };
}
