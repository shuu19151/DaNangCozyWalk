import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROUNDED_SHRUB_FLOWER_COLORS } from './textures';

const _pos = new THREE.Vector3();
const _norm = new THREE.Vector3();
const _radial = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Blends vertex normals toward +Y and radially outward from `center` so
 * DoubleSide alpha-cutout foliage cards shade softly across all lighting angles.
 */
export function biasNormalsUpward(
  geometry: THREE.BufferGeometry,
  center: THREE.Vector3 = new THREE.Vector3(0, 0, 0),
  upwardBias = 0.65,
): THREE.BufferGeometry {
  geometry.computeVertexNormals();
  const posAttr = geometry.attributes.position;
  let normAttr = geometry.attributes.normal;
  if (!normAttr) {
    normAttr = new THREE.BufferAttribute(new Float32Array(posAttr.count * 3), 3);
    geometry.setAttribute('normal', normAttr);
  }
  const clampedBias = Math.max(0, Math.min(1, upwardBias));
  for (let i = 0; i < posAttr.count; i++) {
    _pos.fromBufferAttribute(posAttr, i);
    _radial.subVectors(_pos, center);
    if (_radial.lengthSq() < 1e-6) {
      _radial.set(0, 1, 0);
    } else {
      _radial.normalize();
    }
    _norm.copy(_radial).lerp(_up, clampedBias).normalize();
    normAttr.setXYZ(i, _norm.x, _norm.y, _norm.z);
  }
  normAttr.needsUpdate = true;
  return geometry;
}

/**
 * Builds an arched, V-folded palm frond ribbon extending from (0, 0, 0) along +Z.
 * Low-poly (~4 segments × 4 tris = 16 tris per frond) with UV v=0 at base, v=1 at tip.
 */
export function createArchedFrondGeometry(
  length: number,
  width: number,
  archRise: number,
  tipDrop: number,
  vFold = 0.28,
  segments = 4,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    const z = t * length;
    const y = Math.sin(t * Math.PI * 0.82) * archRise - t * t * tipDrop;
    // Slight width taper at root and tip while keeping generous mid-frond span
    const taper = 0.48 + 0.52 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92);
    const halfW = width * 0.5 * taper;
    const edgeY = y - halfW * vFold;

    // Left edge (u=0), spine center (u=0.5), right edge (u=1)
    positions.push(-halfW, edgeY, z, 0, y, z, halfW, edgeY, z);
    uvs.push(0, t, 0.5, t, 1, t);

    if (s < segments) {
      const row0 = s * 3;
      const row1 = (s + 1) * 3;
      // Left half (CCW looking from +Y)
      indices.push(row0, row1, row0 + 1, row0 + 1, row1, row1 + 1);
      // Right half (CCW looking from +Y)
      indices.push(row0 + 1, row1 + 1, row0 + 2, row0 + 2, row1 + 1, row1 + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a multi-segment gently curved, tapered palm trunk with a subtly flared root collar.
 */
export function createCurvedTrunkGeometry(
  height: number,
  baseRadius = 0.21,
  topRadius = 0.105,
  curveX = 0.14,
  segments = 5,
  radialSegments = 7,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segH = height / segments;

  for (let s = 0; s < segments; s++) {
    const t0 = s / segments;
    const t1 = (s + 1) / segments;
    const flare = s === 0 ? 1.24 : 1.0;
    const rBottom = THREE.MathUtils.lerp(baseRadius, topRadius, t0) * flare;
    const rTop = THREE.MathUtils.lerp(baseRadius, topRadius, t1);
    const seg = new THREE.CylinderGeometry(rTop, rBottom, segH * 1.06, radialSegments, 1, false);
    const midT = (t0 + t1) * 0.5;
    const ox = Math.sin(midT * Math.PI * 0.85) * curveX;
    const tilt = -Math.cos(midT * Math.PI * 0.85) * (curveX / Math.max(0.5, height)) * 1.1;
    seg.rotateZ(tilt);
    seg.translate(ox, midT * height, 0);
    parts.push(seg);
  }

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Builds a cluster of crossed, outward-tilted alpha-cutout pixel leaf cards
 * suitable for ornamental shrubs and low park foliage.
 */
export function createCrossedLeafCardsGeometry(
  cardCount = 6,
  radius = 0.56,
  height = 0.72,
  tilt = 0.34,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < cardCount; i++) {
    const angle = (i / cardCount) * Math.PI * 2 + (i % 2) * 0.18;
    const w = radius * (i % 2 === 0 ? 1.72 : 1.48);
    const h = height * (i % 2 === 0 ? 1.04 : 0.88);
    const card = new THREE.PlaneGeometry(w, h);
    card.rotateX(-tilt);
    const offsetR = radius * (i % 2 === 0 ? 0.24 : 0.34);
    card.translate(0, h * 0.46, offsetR);
    card.rotateY(angle);
    parts.push(card);
  }

  // Soft crown cap card tilted gently near top so overhead 32° camera sees full volume
  const topCard = new THREE.PlaneGeometry(radius * 1.6, radius * 1.6);
  topCard.rotateX(-Math.PI * 0.42);
  topCard.translate(0, height * 0.68, 0);
  parts.push(topCard);

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return biasNormalsUpward(merged, new THREE.Vector3(0, height * 0.25, 0), 0.72);
}

export interface ShrubLobeSpec {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

export interface ShrubSproutSpec {
  x: number;
  y: number;
  z: number;
  size: number;
  yaw: number;
  tilt: number;
}

const CUSHION_MIN_RAW_Y = Math.cos(Math.PI * 0.68);

/**
 * Builds a single plump, rounded dome cushion with a gently flattened base sitting
 * flush on y = 0 and upward-biased vertex normals so undersides never crush to black.
 * UV v maps 0 at the grounded rim to 1 at the sunlit apex.
 */
export function createRoundedCushionLobeGeometry(
  rx: number,
  ry: number,
  rz: number,
  widthSegments = 10,
  heightSegments = 6,
): THREE.BufferGeometry {
  // Partial sphere slightly past the equator (0..0.68*PI) so the bottom tucks softly inward
  const geo = new THREE.SphereGeometry(1, widthSegments, heightSegments, 0, Math.PI * 2, 0, Math.PI * 0.68);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  const rawSpan = 1 - CUSHION_MIN_RAW_Y;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);

    const t = Math.max(0, Math.min(1, (py - CUSHION_MIN_RAW_Y) / rawSpan)); // 0 at base, 1 at apex
    // Flatten bottom skirt slightly so each lobe plants firmly on sidewalks and grass
    const shapedY = Math.pow(t, 0.86) * ry;
    const baseBulge = t < 0.25 ? 0.92 + (t / 0.25) * 0.08 : 1.0;

    pos.setXYZ(i, px * rx * baseBulge, shapedY, pz * rz * baseBulge);
    uv.setY(i, t);
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;

  return biasNormalsUpward(geo, new THREE.Vector3(0, ry * 0.22, 0), 0.68);
}

/**
 * Merges multiple overlapping rounded cushion lobes into a single shrub cluster geometry.
 * Each lobe retains its own upward-biased normal center so individual pillow domes catch
 * distinct sunlit top highlights.
 */
export function createShrubClusterGeometry(
  lobes: readonly ShrubLobeSpec[],
  widthSegments = 10,
  heightSegments = 6,
): THREE.BufferGeometry {
  const parts = lobes.map((l) => {
    const lobe = createRoundedCushionLobeGeometry(l.rx, l.ry, l.rz, widthSegments, heightSegments);
    lobe.translate(l.x, l.y, l.z);
    return lobe;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Builds small angled alpha-cutout stray sprout leaf cards along a shrub's silhouette.
 */
export function createShrubSproutsGeometry(sprouts: readonly ShrubSproutSpec[]): THREE.BufferGeometry {
  const parts = sprouts.map((s) => {
    const card = new THREE.PlaneGeometry(s.size, s.size);
    card.translate(0, s.size * 0.42, 0);
    card.rotateX(s.tilt);
    card.rotateY(s.yaw);
    card.translate(s.x, s.y, s.z);
    return card;
  });
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return biasNormalsUpward(merged, new THREE.Vector3(0, 0.1, 0), 0.82);
}

/** Anchors each flower to the highest cushion under it, with two cutout cards for orbiting views. */
export function createShrubFlowerGeometry(
  lobes: readonly ShrubLobeSpec[],
  anchors: ReadonlyArray<readonly [x: number, z: number]>,
  cardSize: number,
): THREE.BufferGeometry {
  const cards = anchors.flatMap(([x, z], index) => {
    let y = 0;
    for (const lobe of lobes) {
      const inEllipse = ((x - lobe.x) / lobe.rx) ** 2 + ((z - lobe.z) / lobe.rz) ** 2;
      if (inEllipse > 1) continue;
      const rawY = Math.sqrt(1 - inEllipse);
      const t = (rawY - CUSHION_MIN_RAW_Y) / (1 - CUSHION_MIN_RAW_Y);
      y = Math.max(y, lobe.y + Math.pow(t, 0.86) * lobe.ry);
    }
    const color = index % ROUNDED_SHRUB_FLOWER_COLORS;
    const yaw = Math.atan2(z, x);
    return [yaw, yaw + Math.PI / 2].map((angle) => {
      const card = new THREE.PlaneGeometry(cardSize, cardSize);
      const uv = card.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setX(i, (color + uv.getX(i)) / ROUNDED_SHRUB_FLOWER_COLORS);
      }
      return card.translate(0, cardSize * 0.38, 0).rotateX(-0.36)
        .rotateY(angle).translate(x, y - cardSize * 0.1, z);
    });
  });
  const merged = mergeGeometries(cards);
  cards.forEach((card) => card.dispose());
  return merged;
}

/**
 * Builds a flat, grounded oval contact-shadow disc hovering slightly above y = 0
 * to prevent z-fighting on sidewalks and stone pavers.
 */
export function createShrubShadowDiscGeometry(
  radiusX: number,
  radiusZ: number,
  segments = 12,
  liftY = 0.014,
): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(1, segments);
  geo.rotateX(-Math.PI / 2);
  geo.scale(radiusX, 1, radiusZ);
  // Subtle directional offset mimicking classic top-right sunlit pixel-art contact shadow
  geo.translate(-radiusX * 0.06, liftY, radiusZ * 0.08);
  return geo;
}
