// Mid-ground nhà ống (tube-house) layer along the avenue: lots are split off the (bent) avenue edge,
// zoned by distance from the road, and every lot goes through the placement registry.
// Rendering reuses farHorizon's instanced tube-house shader/atlas: one walls mesh + one roofs mesh.
import * as THREE from 'three';
import { AVENUE_JUNCTION_DISTANCE } from '../../data/avenueRoute';
import { AVENUE_SIDEWALK_WIDTH, EAST_SEA_PARK } from '../../data/eastSeaPark';
import type { QualityLevel } from '../../types/game';
import { applyTubeHouseShader, getTubeHouseAtlas } from '../farHorizon';
import { avenueFrameAt, mulberry32 } from '../math';
import { applyCameraOcclusionFade, type OcclusionUniforms } from '../shaders';
import { splitIntoLots } from './lots';
import { footprintOf, placement, type PlacementLayer } from './placement';
import { buildingHeight, FLOOR_HEIGHT } from './scale';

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
