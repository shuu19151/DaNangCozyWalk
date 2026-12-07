import * as THREE from 'three';
import { createPixelCanvas, makeCrispTexture } from '../textures';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

export interface CrosswalkMark {
  x: number;
  z: number;
  y: number;
  width: number;
  length: number;
  yaw?: number;
}

/** Centered row of stripe planes. Step in world space so skewed slip lanes can set their own pitch. */
export function crosswalkStripes(center: CrosswalkMark, count: number, stepX: number, stepZ: number): CrosswalkMark[] {
  return Array.from({ length: count }, (_, i) => {
    const offset = i - (count - 1) / 2;
    return { ...center, x: center.x + offset * stepX, z: center.z + offset * stepZ };
  });
}

export function buildCrosswalkMarks(
  group: THREE.Group, marks: readonly CrosswalkMark[], material: THREE.Material,
  trackGeo: TrackGeo, receiveShadow = true,
) {
  if (!marks.length) return;
  const geometry = trackGeo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const mesh = new THREE.InstancedMesh(geometry, material, marks.length);
  const dummy = new THREE.Object3D();
  marks.forEach(({ x, y, z, width, length, yaw }, index) => {
    dummy.position.set(x, y, z);
    dummy.rotation.y = yaw ?? 0;
    dummy.scale.set(width, 1, length);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = receiveShadow;
  group.add(mesh);
}

let coastalTexture: THREE.CanvasTexture | undefined;

export function buildCoastalCrosswalks(
  group: THREE.Group, crossings: readonly CrosswalkMark[], trackGeo: TrackGeo, trackMat: TrackMat,
) {
  if (!coastalTexture) {
    const { canvas, ctx } = createPixelCanvas(16, 32);
    ctx.fillStyle = '#eef2f7';
    for (let y = 2; y < 30; y += 5) ctx.fillRect(2, y, 12, 3);
    coastalTexture = makeCrispTexture(canvas);
  }
  const material = trackMat(new THREE.MeshBasicMaterial({
    map: coastalTexture, transparent: true, opacity: 0.85, depthWrite: false,
  }));
  buildCrosswalkMarks(group, crossings, material, trackGeo, false);
}
