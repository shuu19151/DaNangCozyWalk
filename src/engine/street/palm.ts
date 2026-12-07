import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { QualityLevel } from '../../types/game';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

export interface PalmMount {
  x: number;
  z: number;
  ground: number;
  yaw: number;
  scale: number;
  /** Unscaled height of the crown attachment. Defaults to the Phạm Văn Đồng palm. */
  height?: number;
  /** Tilt in radians around the local Z axis. */
  lean?: number;
  frondTint?: THREE.ColorRepresentation;
}

const DEFAULT_HEIGHT = 3.25;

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

/** Builds one Phạm Văn Đồng palm kit using the caller's existing bark and leaf textures. */
export function createPalmKit(
  bark: THREE.Texture, leaf: THREE.Texture, trackGeo: TrackGeo, trackMat: TrackMat,
) {
  function merge(parts: THREE.BufferGeometry[]) {
    const geometry = trackGeo(mergeGeometries(parts));
    for (const part of parts) part.dispose();
    return geometry;
  }

  const trunk = merge(Array.from({ length: 4 }, (_, s) =>
    new THREE.CylinderGeometry(0.15 - s * 0.018, 0.17 - s * 0.018, 0.82, 6)
      .translate(Math.sin(s * 0.25) * 0.08, 0.4 + s * 0.78, 0),
  ));
  const canopy = merge(Array.from({ length: 6 }, (_, i) =>
    new THREE.ConeGeometry(0.36, 1.75, 4)
      .scale(1, 1, 0.2).rotateX(Math.PI * 0.62).translate(0, 0.04, 0.85)
      .rotateY(i / 6 * Math.PI * 2),
  ));
  const trunkMaterial = trackMat(new THREE.MeshStandardMaterial({ map: bark, roughness: 0.88 }));
  const canopyMaterial = trackMat(new THREE.MeshStandardMaterial({ map: leaf, roughness: 0.76 }));

  return {
    /** Mounts retained at Low must be at the beginning of the list. */
    build(group: THREE.Group, mounts: readonly PalmMount[], lowCount = mounts.length) {
      const trunks = new THREE.InstancedMesh(trunk, trunkMaterial, mounts.length);
      const crowns = new THREE.InstancedMesh(canopy, canopyMaterial, mounts.length);
      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      const hasTint = mounts.some(({ frondTint }) => frondTint !== undefined);
      mounts.forEach((mount, i) => {
        const { x, z, ground, yaw, scale, height = DEFAULT_HEIGHT, lean = 0, frondTint } = mount;
        dummy.rotation.set(0, yaw, lean, 'YXZ');
        dummy.position.set(x, ground, z);
        dummy.scale.set(scale, scale * (height / DEFAULT_HEIGHT), scale);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        const crown = palmCanopyPosition(mount);
        dummy.position.set(crown.x, crown.y, crown.z);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        crowns.setMatrixAt(i, dummy.matrix);
        if (hasTint) crowns.setColorAt(i, tint.set(frondTint ?? 0xffffff));
      });
      trunks.instanceMatrix.needsUpdate = crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      group.add(trunks, crowns);

      return (quality: QualityLevel) => {
        trunks.count = crowns.count = quality === 'low' ? lowCount : mounts.length;
      };
    },
  };
}
