import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel } from '../../types/game';
import { applyCameraOcclusionFade, type OcclusionUniforms } from '../shaders';
import {
  biasNormalsUpward,
  createArchedFrondGeometry,
  createCurvedTrunkGeometry,
} from './geometry';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

export interface PalmMount {
  x: number;
  z: number;
  ground: number;
  yaw: number;
  scale: number;
  /** Unscaled height of the crown attachment. Defaults to the boulevard palm (3.25). */
  height?: number;
  /** Tilt in radians around the local Z axis. */
  lean?: number;
  frondTint?: THREE.ColorRepresentation;
  /** Optional custom sway phase offset (used by animated beach palms). */
  swayPhase?: number;
}

export interface PalmKitOptions {
  /** Render the separate brown/olive coconut cluster under the crown (default: true). */
  includeCoconuts?: boolean;
  /** Tighter crown radius suited for roadside clearance vs. full beach canopy (default: 'street'). */
  variant?: 'beach' | 'street';
  /** Apply camera-occlusion dither fade to trunks, fronds, and coconuts. */
  occlusion?: OcclusionUniforms;
  /** Enable directional shadow casting on trunks and crowns (default: false). */
  castShadow?: boolean;
  /** Trunk subtle horizontal arch curvature in world units (default: 0.14 beach, 0.08 street). */
  trunkCurve?: number;
}

export interface AnimatedPalmHandle {
  setQuality: (quality: QualityLevel) => void;
  animate: (elapsed: number) => void;
}

const DEFAULT_HEIGHT = 3.25;

// Pre-allocated scratch math objects for zero-GC crown breeze animation
const _dummy = new THREE.Object3D();
const _tint = new THREE.Color();
const _swayQuat = new THREE.Quaternion();
const _swayEuler = new THREE.Euler();
const _matPos = new THREE.Vector3();
const _matQuat = new THREE.Quaternion();
const _matScale = new THREE.Vector3();
const _matWork = new THREE.Matrix4();

export function palmCanopyPosition(mount: PalmMount) {
  const lean = mount.lean ?? 0;
  const height = (mount.height ?? DEFAULT_HEIGHT) * mount.scale;
  const offset = Math.sin(lean) * height;
  return {
    x: mount.x - Math.cos(mount.yaw) * offset,
    y: mount.ground + Math.cos(lean) * height,
    z: mount.z + Math.sin(mount.yaw) * offset,
  };
}

function buildTwoTierCrownGeometry(variant: 'beach' | 'street'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const isBeach = variant === 'beach';
  const lowerCount = isBeach ? 6 : 5;
  const upperCount = isBeach ? 5 : 4;
  const spanScale = isBeach ? 1.0 : 0.84;

  // Lower drooping tier
  for (let i = 0; i < lowerCount; i++) {
    const angle = (i / lowerCount) * Math.PI * 2;
    const len = (2.35 + (i % 2) * 0.22) * spanScale;
    const width = 1.08 * spanScale;
    const frond = createArchedFrondGeometry(len, width, 0.42 * spanScale, 0.88 * spanScale, 0.28, 4);
    frond.rotateX(0.08 + (i % 2) * 0.05);
    frond.translate(0, -0.04, 0.08);
    frond.rotateY(angle);
    parts.push(frond);
  }

  // Upper rising tier staggered between lower fronds for rich HD-2D silhouette
  for (let i = 0; i < upperCount; i++) {
    const angle = ((i + 0.5) / upperCount) * Math.PI * 2 + 0.22;
    const len = (1.78 + (i % 2) * 0.16) * spanScale;
    const width = 0.94 * spanScale;
    const frond = createArchedFrondGeometry(len, width, 0.68 * spanScale, 0.36 * spanScale, 0.32, 4);
    frond.rotateX(-0.34);
    frond.translate(0, 0.12, 0.04);
    frond.rotateY(angle);
    parts.push(frond);
  }

  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return biasNormalsUpward(merged, new THREE.Vector3(0, -0.35, 0), 0.66);
}

function buildCoconutClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Compact brown crownshaft collar anchoring fronds to trunk tip
  const collar = new THREE.CylinderGeometry(0.16, 0.13, 0.26, 6);
  collar.translate(0, -0.1, 0);
  parts.push(collar);

  const count = 4;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.45;
    const nut = new THREE.SphereGeometry(0.145, 6, 5);
    nut.scale(0.95, 1.15, 0.95);
    nut.translate(Math.cos(angle) * 0.21, -0.22 - (i % 2) * 0.05, Math.sin(angle) * 0.21);
    parts.push(nut);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Unified HD-2D pixel-art palm kit shared by Mỹ Khê beach palms,
 * Phạm Văn Đồng boulevard palms, coastal median palms, and coastal town palms.
 */
export function createPalmKit(
  bark: THREE.Texture,
  frond: THREE.Texture,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  options: PalmKitOptions = {},
) {
  const variant = options.variant ?? 'street';
  const includeCoconuts = options.includeCoconuts ?? true;
  const castShadow = options.castShadow ?? false;
  const trunkCurve = options.trunkCurve ?? (variant === 'beach' ? 0.15 : 0.07);

  const trunkGeo = trackGeo(
    createCurvedTrunkGeometry(
      DEFAULT_HEIGHT,
      variant === 'beach' ? 0.21 : 0.175,
      variant === 'beach' ? 0.11 : 0.095,
      trunkCurve,
      5,
      variant === 'beach' ? 7 : 6,
    ),
  );
  const canopyGeo = trackGeo(buildTwoTierCrownGeometry(variant));
  const coconutGeo = includeCoconuts ? trackGeo(buildCoconutClusterGeometry()) : null;

  const trunkMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      map: bark,
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const canopyMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      map: frond,
      color: '#ffffff',
      alphaTest: 0.45,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
    }),
  );
  const coconutMaterial = includeCoconuts
    ? trackMat(
        new THREE.MeshStandardMaterial({
          color: '#6b4c2d',
          roughness: 0.84,
          metalness: 0.0,
        }),
      )
    : null;

  if (options.occlusion) {
    applyCameraOcclusionFade(trunkMaterial, options.occlusion, 1.35);
    applyCameraOcclusionFade(canopyMaterial, options.occlusion, 1.9);
    if (coconutMaterial) {
      applyCameraOcclusionFade(coconutMaterial, options.occlusion, 1.6);
    }
  }

  function populate(
    group: THREE.Group,
    mounts: readonly PalmMount[],
    lowCount: number,
    recordBaseMatrices: boolean,
  ) {
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMaterial, mounts.length);
    const crowns = new THREE.InstancedMesh(canopyGeo, canopyMaterial, mounts.length);
    const coconuts =
      coconutGeo && coconutMaterial
        ? new THREE.InstancedMesh(coconutGeo, coconutMaterial, mounts.length)
        : null;

    trunks.castShadow = castShadow;
    trunks.receiveShadow = castShadow;
    crowns.castShadow = castShadow;

    const hasTint = mounts.some(({ frondTint }) => frondTint !== undefined);
    const baseMatrices: THREE.Matrix4[] = [];
    const phases: number[] = [];

    mounts.forEach((mount, i) => {
      const { x, z, ground, yaw, scale, height = DEFAULT_HEIGHT, lean = 0, frondTint } = mount;
      _dummy.rotation.set(0, yaw, lean, 'YXZ');
      _dummy.position.set(x, ground, z);
      _dummy.scale.set(scale, scale * (height / DEFAULT_HEIGHT), scale);
      _dummy.updateMatrix();
      trunks.setMatrixAt(i, _dummy.matrix);

      const crown = palmCanopyPosition(mount);
      // Slight horizontal offset matching the trunk curve top when upright
      const tipCurveOffset = Math.sin(0.9 * Math.PI * 0.85) * trunkCurve * scale * 0.35;
      const cx = crown.x + Math.cos(yaw) * tipCurveOffset;
      const cz = crown.z - Math.sin(yaw) * tipCurveOffset;
      _dummy.position.set(cx, crown.y, cz);
      _dummy.rotation.set(0, yaw, lean * 0.45, 'YXZ');
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      crowns.setMatrixAt(i, _dummy.matrix);
      if (coconuts) {
        coconuts.setMatrixAt(i, _dummy.matrix);
        // Alternate warm brown ripe nuts and muted olive-green young nuts
        _tint.setHex(i % 3 === 0 ? 0x627834 : i % 2 === 0 ? 0x6e4b2a : 0x5c3e24);
        coconuts.setColorAt(i, _tint);
      }
      if (recordBaseMatrices) {
        baseMatrices.push(_dummy.matrix.clone());
        phases.push(mount.swayPhase ?? i * 0.85);
      }
      if (hasTint) {
        crowns.setColorAt(i, _tint.set(frondTint ?? 0xffffff));
      }
    });

    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    group.add(trunks, crowns);

    if (coconuts) {
      coconuts.instanceMatrix.needsUpdate = true;
      if (coconuts.instanceColor) coconuts.instanceColor.needsUpdate = true;
      coconuts.computeBoundingSphere();
      group.add(coconuts);
    }

    const setQuality = (quality: QualityLevel) => {
      const nextCount = quality === 'low' ? lowCount : mounts.length;
      trunks.count = nextCount;
      crowns.count = nextCount;
      if (coconuts) coconuts.count = nextCount;
    };

    const animate = (elapsed: number) => {
      for (let i = 0; i < baseMatrices.length; i++) {
        baseMatrices[i].decompose(_matPos, _matQuat, _matScale);
        const sway = Math.sin(elapsed * 1.45 + phases[i]) * 0.042;
        const twist = Math.cos(elapsed * 0.95 + phases[i] * 1.3) * 0.018;
        _swayEuler.set(sway * 0.6, twist, sway);
        _swayQuat.setFromEuler(_swayEuler);
        _matQuat.multiply(_swayQuat);
        _matWork.compose(_matPos, _matQuat, _matScale);
        crowns.setMatrixAt(i, _matWork);
      }
      crowns.instanceMatrix.needsUpdate = true;
    };

    return { setQuality, animate };
  }

  return {
    /** Mounts retained at Low must be at the beginning of the list. */
    build(group: THREE.Group, mounts: readonly PalmMount[], lowCount = mounts.length) {
      return populate(group, mounts, lowCount, false).setQuality;
    },
    /** Builds instanced palms with zero-GC sea-breeze crown sway animation support. */
    buildAnimated(
      group: THREE.Group,
      mounts: readonly PalmMount[],
      lowCount = mounts.length,
    ): AnimatedPalmHandle {
      return populate(group, mounts, lowCount, true);
    },
  };
}
