import * as THREE from 'three';
import type { RoadCenterline } from './roadStrip';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;

export function buildCurbFace(
  from: number,
  to: number,
  segments: number,
  offset: number,
  { bottomY, topY }: { bottomY: number; topY: number },
  centerline: RoadCenterline,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const point = { x: 0, z: 0, heading: 0 };
  for (let i = 0; i <= segments; i++) {
    centerline(from + ((to - from) * i) / segments, offset, point);
    positions.push(point.x, bottomY, point.z, point.x, topY, point.z);
    if (i < segments) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Batch the tactile domes across the junction's curb ramps. The caller owns the resources. */
export function createCurbRampBatch(
  group: THREE.Group,
  groundUnit: THREE.BufferGeometry,
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
) {
  // Shared tactile-dome & ramp materials (low-contrast warm buff to blend naturally)
  const rampMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d4cec2', roughness: 0.84 }));
  const tactilePadMat = trackMat(new THREE.MeshStandardMaterial({ color: '#cfc196', roughness: 0.88 }));
  const tactileDomeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#bcae80', roughness: 0.86 }));
  const tactileDomeGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.016, 6));

  // Sloped wedge in local space: x ∈ [-0.5, 0.5] (width), z ∈ [-0.5, 0.5] (depth: -0.5 is high end y=1, +0.5 is low end y=0)
  const wedgeGeo = trackGeo(new THREE.BufferGeometry());
  wedgeGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        // Top sloped face (two CCW triangles with +Y/+Z normal)
        -0.5, 1, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5,
        -0.5, 1, -0.5, 0.5, 0, 0.5, 0.5, 1, -0.5,
        // Left flare triangle
        -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, -0.5,
        // Right flare triangle
        0.5, 0, -0.5, 0.5, 1, -0.5, 0.5, 0, 0.5,
      ],
      3,
    ),
  );
  wedgeGeo.computeVertexNormals();

  const domePositions: Array<[number, number, number]> = [];
  const addRamp = (
    cx: number,
    cz: number,
    width: number,
    depth: number,
    highY: number,
    lowY: number,
    rotY: number,
  ) => {
    const rise = Math.max(0.005, highY - lowY);
    const ramp = new THREE.Mesh(wedgeGeo, rampMat);
    ramp.position.set(cx, lowY, cz);
    ramp.rotation.y = rotY;
    ramp.scale.set(width, rise, depth);
    ramp.receiveShadow = true;
    group.add(ramp);

    // Subtle tactile warning strip near the lower edge of the ramp
    const padDepth = 0.28;
    const localPadZ = depth * 0.22;
    const padT = 0.5 - localPadZ / depth; // 0 at low edge, 1 at high edge
    const padY = lowY + rise * padT + 0.004;
    const sinR = Math.sin(rotY);
    const cosR = Math.cos(rotY);
    const pad = new THREE.Mesh(groundUnit, tactilePadMat);
    pad.position.set(cx + sinR * localPadZ, padY, cz + cosR * localPadZ);
    pad.rotation.y = rotY;
    pad.scale.set(width - 0.14, 1, padDepth);
    pad.receiveShadow = true;
    group.add(pad);

    const cols = Math.max(4, Math.floor((width - 0.3) / 0.28));
    for (let c = 0; c < cols; c++) {
      const lx = -((cols - 1) * 0.26) * 0.5 + c * 0.26;
      for (const lzOff of [-0.06, 0.06]) {
        const lz = localPadZ + lzOff;
        const wx = cx + cosR * lx + sinR * lz;
        const wz = cz - sinR * lx + cosR * lz;
        domePositions.push([wx, padY + 0.008, wz]);
      }
    }
  };

  function finish() {
    // Instanced tactile domes across all curb ramps (single draw call)
    const domeInst = new THREE.InstancedMesh(tactileDomeGeo, tactileDomeMat, domePositions.length);
    const domeDummy = new THREE.Object3D();
    domePositions.forEach(([dx, dy, dz], i) => {
      domeDummy.position.set(dx, dy, dz);
      domeDummy.updateMatrix();
      domeInst.setMatrixAt(i, domeDummy.matrix);
    });
    domeInst.instanceMatrix.needsUpdate = true;
    domeInst.computeBoundingSphere();
    group.add(domeInst);
  }

  return { addRamp, finish };
}
