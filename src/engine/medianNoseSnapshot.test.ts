import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildMedianNose } from './street/medianNose';
import { buildCoastalMedianNoses } from './street/coastalMedianNose';

function installMockDocument(t: test.TestContext) {
  const noop = () => {};
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          imageSmoothingEnabled: false,
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          font: '',
          textAlign: 'left',
          textBaseline: 'alphabetic',
          clearRect: noop,
          fillRect: noop,
          strokeRect: noop,
          fillText: noop,
          beginPath: noop,
          arc: noop,
          fill: noop,
          createRadialGradient: () => ({ addColorStop: noop }),
        }),
      }),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
  });
}

export interface MeshSnapshot {
  vertexCount: number;
  indexCount: number;
  isInstanced: boolean;
  instanceCount: number;
  box: [number, number, number, number, number, number];
  center: [number, number, number];
}

export interface RigSnapshot {
  meshes: MeshSnapshot[];
  totalVertices: number;
  instancedMatrices: number[][][];
  colliders: unknown[];
  litMatCount: number;
  initialBulbEmissive: number;
  lowUpdate: {
    bulbEmissive: number;
    instancedCounts: number[];
  };
  highUpdate: {
    bulbEmissive: number;
    instancedCounts: number[];
  };
}

function round4(n: number): number {
  const v = Math.round(n * 10000) / 10000;
  return Object.is(v, -0) ? 0 : v;
}

export function captureRigSnapshot(
  rigGroup: THREE.Group,
  rig: {
    colliders: unknown[];
    litMats: THREE.MeshStandardMaterial[];
    update: (quality: 'low' | 'medium' | 'high', lampGlow: number) => void;
  },
): RigSnapshot {
  rigGroup.updateMatrixWorld(true);
  const meshes: MeshSnapshot[] = [];
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const instancedMatrices: number[][][] = [];
  let totalVertices = 0;
  const bulbMatRef: { current: THREE.MeshStandardMaterial | null } = { current: null };

  rigGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isInstanced = obj instanceof THREE.InstancedMesh;
    const pos = obj.geometry.attributes.position;
    const vertexCount = pos.count;
    const indexCount = obj.geometry.index?.count ?? 0;
    totalVertices += vertexCount;

    obj.geometry.computeBoundingBox();
    const box = obj.geometry.boundingBox!.clone().applyMatrix4(obj.matrixWorld);
    const center = new THREE.Vector3();
    box.getCenter(center);

    meshes.push({
      vertexCount,
      indexCount,
      isInstanced,
      instanceCount: isInstanced ? obj.count : 1,
      box: [
        round4(box.min.x),
        round4(box.min.y),
        round4(box.min.z),
        round4(box.max.x),
        round4(box.max.y),
        round4(box.max.z),
      ],
      center: [round4(center.x), round4(center.y), round4(center.z)],
    });

    if (isInstanced) {
      instancedMeshes.push(obj);
      const mats: number[][] = [];
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < obj.count; i++) {
        obj.getMatrixAt(i, m4);
        mats.push(Array.from(m4.elements, round4));
      }
      instancedMatrices.push(mats);
    }

    const mat = obj.material;
    if (
      mat instanceof THREE.MeshStandardMaterial &&
      mat.emissive.getHexString() === 'ffbe5e'
    ) {
      bulbMatRef.current = mat;
    }
  });

  const initialBulbEmissive = round4(bulbMatRef.current ? bulbMatRef.current.emissiveIntensity : -1);

  rig.update('low', 0.25);
  const lowUpdate = {
    bulbEmissive: round4(bulbMatRef.current ? bulbMatRef.current.emissiveIntensity : -1),
    instancedCounts: instancedMeshes.map((m) => m.count),
  };

  rig.update('high', 1.0);
  const highUpdate = {
    bulbEmissive: round4(bulbMatRef.current ? bulbMatRef.current.emissiveIntensity : -1),
    instancedCounts: instancedMeshes.map((m) => m.count),
  };

  return {
    meshes,
    totalVertices,
    instancedMatrices,
    colliders: rig.colliders,
    litMatCount: rig.litMats.length,
    initialBulbEmissive,
    lowUpdate,
    highUpdate,
  };
}

function assertRigMatchesBaseline(
  actual: RigSnapshot,
  expected: RigSnapshot,
  label: string,
) {
  assert.equal(actual.meshes.length, expected.meshes.length, `${label}: mesh count`);
  assert.equal(actual.totalVertices, expected.totalVertices, `${label}: totalVertices`);
  assert.equal(actual.litMatCount, expected.litMatCount, `${label}: litMatCount`);
  assert.equal(actual.initialBulbEmissive, expected.initialBulbEmissive, `${label}: initialBulbEmissive`);
  assert.deepEqual(actual.lowUpdate, expected.lowUpdate, `${label}: lowUpdate`);
  assert.deepEqual(actual.highUpdate, expected.highUpdate, `${label}: highUpdate`);
  assert.deepEqual(actual.colliders, expected.colliders, `${label}: colliders`);
  assert.deepEqual(actual.instancedMatrices, expected.instancedMatrices, `${label}: instancedMatrices`);
  for (let i = 0; i < expected.meshes.length; i++) {
    assert.deepEqual(actual.meshes[i], expected.meshes[i], `${label}: mesh[${i}]`);
  }
}

const INLAND_BASELINE: RigSnapshot = {
  meshes: [
    { vertexCount: 600, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-2.0797, 0.34, -34.72, 2.0797, 0.344, -32.72], center: [0, 0.342, -33.72] },
    { vertexCount: 288, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-1.8, 0.335, -34.5, 1.8, 0.47, -33], center: [0, 0.4025, -33.75] },
    { vertexCount: 540, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-1.54, 0.47, -34.68, 1.54, 0.475, -33.26], center: [0, 0.4725, -33.97] },
    { vertexCount: 540, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-0.8599, 0.47, -34.75, 0.8599, 0.48, -33.94], center: [0, 0.475, -34.345] },
    { vertexCount: 240, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-0.777, 0.47, -34.75, 0.777, 0.477, -34.02], center: [0, 0.4735, -34.385] },
    { vertexCount: 84, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-2.08, 0.34, -44.5, 2.08, 0.344, -36.88], center: [0, 0.342, -40.69] },
    { vertexCount: 36, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-1.8, 0.335, -44.5, 1.8, 0.47, -37.1], center: [0, 0.4025, -40.8] },
    { vertexCount: 36, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-1.54, 0.47, -43.3, -0.86, 0.475, -37.28], center: [-1.2, 0.4725, -40.29] },
    { vertexCount: 36, indexCount: 0, isInstanced: false, instanceCount: 1, box: [0.86, 0.47, -43.3, 1.54, 0.475, -37.28], center: [1.2, 0.4725, -40.29] },
    { vertexCount: 36, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-1.54, 0.47, -44.5, 1.54, 0.475, -43.3], center: [0, 0.4725, -43.9] },
    { vertexCount: 96, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-0.86, 0.47, -43.3, 0.86, 0.48, -37.28], center: [0, 0.475, -40.29] },
    { vertexCount: 36, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-0.78, 0.47, -43.22, 0.78, 0.477, -37.35], center: [0, 0.4735, -40.285] },
    { vertexCount: 456, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-0.58, 0.477, -42.5, 0.58, 0.717, -38.3], center: [0, 0.597, -40.4] },
    { vertexCount: 216, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-0.46, 0.477, -42.38, 0.46, 0.657, -38.42], center: [0, 0.567, -40.4] },
    { vertexCount: 60, indexCount: 0, isInstanced: true, instanceCount: 5, box: [-0.294, 0.044, -0.294, 0.294, 0.436, 0.294], center: [0, 0.24, 0] },
    { vertexCount: 28, indexCount: 42, isInstanced: true, instanceCount: 5, box: [-0.4746, -0.008, -0.5259, 0.4644, 0.6587, 0.488], center: [-0.0051, 0.3253, -0.019] },
    { vertexCount: 16, indexCount: 24, isInstanced: true, instanceCount: 5, box: [-0.4988, -0.0033, -0.5729, 0.5201, 0.7114, 0.4494], center: [0.0107, 0.354, -0.0618] },
    { vertexCount: 24, indexCount: 36, isInstanced: false, instanceCount: 1, box: [0.69, 0.477, -34.23, 0.91, 0.617, -34.01], center: [0.8, 0.547, -34.12] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [0.71, 0.617, -34.21, 0.89, 1.097, -34.03], center: [0.8, 0.857, -34.12] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [0.75, 1.092, -34.17, 0.85, 3.942, -34.07], center: [0.8, 2.517, -34.12] },
    { vertexCount: 40, indexCount: 72, isInstanced: false, instanceCount: 1, box: [0.6788, 3.927, -34.26, 0.9212, 4.187, -33.98], center: [0.8, 4.057, -34.12] },
    { vertexCount: 27, indexCount: 36, isInstanced: false, instanceCount: 1, box: [0.6441, 4.187, -34.3, 0.9559, 4.327, -33.94], center: [0.8, 4.257, -34.12] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-0.39, 0.477, -34.15, -0.25, 0.537, -34.01], center: [-0.32, 0.507, -34.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-0.36, 0.477, -34.12, -0.28, 3.127, -34.04], center: [-0.32, 1.802, -34.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [0.17, 0.477, -34.15, 0.31, 0.537, -34.01], center: [0.24, 0.507, -34.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [0.2, 0.477, -34.12, 0.28, 3.127, -34.04], center: [0.24, 1.802, -34.08] },
    { vertexCount: 24, indexCount: 36, isInstanced: false, instanceCount: 1, box: [-0.6, 2.587, -34.065, 0.52, 3.127, -34.015], center: [-0.04, 2.857, -34.04] },
  ],
  totalVertices: 3771,
  instancedMatrices: [
    [
      [0.8407, 0, -0.2601, 0, 0, 0.94, 0, 0, 0.2955, 0, 0.9553, 0, 0.12, 0.65, -38.9, 1],
      [-0.149, 0, -0.9281, 0, 0, 1.02, 0, 0, 0.8689, 0, -0.1395, 0, -0.12, 0.65, -39.7, 1],
      [-0.9998, 0, 0.0184, 0, 0, 0.86, 0, 0, -0.0173, 0, -0.9398, 0, 0.12, 0.65, -40.5, 1],
      [-0.1074, 0, 0.8734, 0, 0, 0.94, 0, 0, -0.9925, 0, -0.1221, 0, -0.12, 0.65, -41.3, 1],
      [0.9076, 0, 0.2445, 0, 0, 1.02, 0, 0, -0.2289, 0, 0.8497, 0, 0.12, 0.65, -42.05, 1],
    ],
    [
      [0.8407, 0, -0.2601, 0, 0, 0.94, 0, 0, 0.2955, 0, 0.9553, 0, 0.12, 0.65, -38.9, 1],
      [-0.149, 0, -0.9281, 0, 0, 1.02, 0, 0, 0.8689, 0, -0.1395, 0, -0.12, 0.65, -39.7, 1],
      [-0.9998, 0, 0.0184, 0, 0, 0.86, 0, 0, -0.0173, 0, -0.9398, 0, 0.12, 0.65, -40.5, 1],
      [-0.1074, 0, 0.8734, 0, 0, 0.94, 0, 0, -0.9925, 0, -0.1221, 0, -0.12, 0.65, -41.3, 1],
      [0.9076, 0, 0.2445, 0, 0, 1.02, 0, 0, -0.2289, 0, 0.8497, 0, 0.12, 0.65, -42.05, 1],
    ],
    [
      [0.5982, 0, -0.681, 0, 0, 0.9776, 0, 0, 0.7738, 0, 0.6798, 0, 0.12, 0.69, -38.9, 1],
      [-0.6305, 0, -0.7347, 0, 0, 1.0608, 0, 0, 0.6878, 0, -0.5903, 0, -0.12, 0.69, -39.7, 1],
      [-0.868, 0, 0.5544, 0, 0, 0.8944, 0, 0, -0.5212, 0, -0.816, 0, 0.12, 0.69, -40.5, 1],
      [0.3759, 0, 0.8248, 0, 0, 0.9776, 0, 0, -0.9373, 0, 0.4271, 0, -0.12, 0.69, -41.3, 1],
      [0.9286, 0, -0.2739, 0, 0, 1.0608, 0, 0, 0.2564, 0, 0.8694, 0, 0.12, 0.69, -42.05, 1],
    ],
  ],
  colliders: [
    { id: 'median-nose-tip', minX: -1.8, maxX: 1.8, minZ: -34.5, maxZ: -33, tag: 'prop' },
    { id: 'median-nose-rear', minX: -1.8, maxX: 1.8, minZ: -44.5, maxZ: -37.099999999999994, tag: 'prop' },
  ],
  litMatCount: 1,
  initialBulbEmissive: 0.35,
  lowUpdate: { bulbEmissive: 0.85, instancedCounts: [3, 3, 3] },
  highUpdate: { bulbEmissive: 2.65, instancedCounts: [5, 5, 5] },
};

test('Phạm Văn Đồng median nose matches frozen pre-refactor snapshot 100%', (t) => {
  installMockDocument(t);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T) => { mats.push(m); return m; };
  const trackTex = <T extends THREE.Texture>(tx: T) => { texs.push(tx); return tx; };

  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const curb = new THREE.MeshStandardMaterial();
  const grass = new THREE.MeshStandardMaterial();
  const steel = new THREE.MeshStandardMaterial();

  const inlandGroup = new THREE.Group();
  const inlandRig = buildMedianNose(
    inlandGroup,
    { curb, grass, steel },
    { leaf: dummyTex, blossom: dummyTex },
    trackGeo,
    trackMat,
    trackTex,
  );
  const inlandSnap = captureRigSnapshot(inlandGroup, inlandRig);
  assertRigMatchesBaseline(inlandSnap, INLAND_BASELINE, 'Phạm Văn Đồng');

  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  texs.forEach((tx) => tx.dispose());
  dummyTex.dispose();
  curb.dispose();
  grass.dispose();
  steel.dispose();
});

const COASTAL_BASELINE: RigSnapshot = {
  meshes: [
    // West arm (26 meshes)
    { vertexCount: 552, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-21.5, 0.305, -26.8175, -19.12, 0.309, -23.9825], center: [-20.31, 0.307, -25.4] },
    { vertexCount: 264, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-21.3, 0.275, -26.54, -19.4, 0.346, -24.26], center: [-20.35, 0.3105, -25.4] },
    { vertexCount: 492, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-21.14, 0.33, -26.3758, -19.56, 0.334, -24.4242], center: [-20.35, 0.332, -25.4] },
    { vertexCount: 456, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-21.14, 0.336, -25.9359, -20, 0.342, -24.8641], center: [-20.57, 0.339, -25.4] },
    { vertexCount: 216, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-21.08, 0.334, -25.8724, -20.06, 0.338, -24.9276], center: [-20.57, 0.336, -25.4] },
    { vertexCount: 84, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-24, 0.305, -26.82, -23.5, 0.309, -23.98], center: [-23.75, 0.307, -25.4] },
    { vertexCount: 180, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-28.5, 0.28, -24.28, -24, 0.285, -23.98], center: [-26.25, 0.2825, -24.13] },
    { vertexCount: 180, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-28.5, 0.28, -26.82, -24, 0.285, -26.52], center: [-26.25, 0.2825, -26.67] },
    { vertexCount: 204, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-28.5, 0.275, -26.54, -23.7, 0.346, -24.26], center: [-26.1, 0.3105, -25.4] },
    { vertexCount: 156, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-27.6, 0.33, -26.38, -23.86, 0.334, -25.94], center: [-25.73, 0.332, -26.16] },
    { vertexCount: 156, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-27.6, 0.33, -24.86, -23.86, 0.334, -24.42], center: [-25.73, 0.332, -24.64] },
    { vertexCount: 60, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-28.5, 0.33, -26.38, -27.6, 0.334, -24.42], center: [-28.05, 0.332, -25.4] },
    { vertexCount: 336, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-27.6, 0.336, -25.94, -23.86, 0.342, -24.86], center: [-25.73, 0.339, -25.4] },
    { vertexCount: 156, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-27.52, 0.334, -25.88, -23.92, 0.338, -24.92], center: [-25.72, 0.336, -25.4] },
    { vertexCount: 504, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-27.15, 0.338, -25.76, -24.55, 0.538, -25.04], center: [-25.85, 0.438, -25.4] },
    { vertexCount: 240, indexCount: 0, isInstanced: false, instanceCount: 1, box: [-27.06, 0.338, -25.67, -24.64, 0.478, -25.13], center: [-25.85, 0.408, -25.4] },
    { vertexCount: 24, indexCount: 36, isInstanced: false, instanceCount: 1, box: [-21.08, 0.338, -25.18, -20.88, 0.468, -24.98], center: [-20.98, 0.403, -25.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-21.062, 0.468, -25.162, -20.898, 0.908, -24.998], center: [-20.98, 0.688, -25.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-21.028, 0.903, -25.128, -20.932, 3.653, -25.032], center: [-20.98, 2.278, -25.08] },
    { vertexCount: 40, indexCount: 72, isInstanced: false, instanceCount: 1, box: [-21.0926, 3.648, -25.21, -20.8674, 3.888, -24.95], center: [-20.98, 3.768, -25.08] },
    { vertexCount: 27, indexCount: 36, isInstanced: false, instanceCount: 1, box: [-21.1229, 3.883, -25.245, -20.8371, 4.013, -24.915], center: [-20.98, 3.948, -25.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-20.725, 0.338, -25.705, -20.595, 0.393, -25.575], center: [-20.66, 0.3655, -25.64] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-20.698, 0.338, -25.678, -20.622, 2.888, -25.602], center: [-20.66, 1.613, -25.64] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-20.725, 0.338, -25.225, -20.595, 0.393, -25.095], center: [-20.66, 0.3655, -25.16] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [-20.698, 0.338, -25.198, -20.622, 2.888, -25.122], center: [-20.66, 1.613, -25.16] },
    { vertexCount: 24, indexCount: 36, isInstanced: false, instanceCount: 1, box: [-20.645, 2.378, -25.88, -20.595, 2.858, -24.92], center: [-20.62, 2.618, -25.4] },
    // East arm (26 meshes, curved along bay)
    { vertexCount: 552, indexCount: 0, isInstanced: false, instanceCount: 1, box: [19.12, 0.305, -26.8175, 21.5, 0.309, -23.9825], center: [20.31, 0.307, -25.4] },
    { vertexCount: 264, indexCount: 0, isInstanced: false, instanceCount: 1, box: [19.4, 0.275, -26.54, 21.3, 0.346, -24.26], center: [20.35, 0.3105, -25.4] },
    { vertexCount: 492, indexCount: 0, isInstanced: false, instanceCount: 1, box: [19.56, 0.33, -26.3758, 21.14, 0.334, -24.4242], center: [20.35, 0.332, -25.4] },
    { vertexCount: 456, indexCount: 0, isInstanced: false, instanceCount: 1, box: [20, 0.336, -25.9359, 21.14, 0.342, -24.8641], center: [20.57, 0.339, -25.4] },
    { vertexCount: 216, indexCount: 0, isInstanced: false, instanceCount: 1, box: [20.06, 0.334, -25.8724, 21.08, 0.338, -24.9276], center: [20.57, 0.336, -25.4] },
    { vertexCount: 84, indexCount: 0, isInstanced: false, instanceCount: 1, box: [23.5, 0.305, -26.82, 24, 0.309, -23.98], center: [23.75, 0.307, -25.4] },
    { vertexCount: 180, indexCount: 0, isInstanced: false, instanceCount: 1, box: [24, 0.28, -24.28, 28.5, 0.285, -23.8818], center: [26.25, 0.2825, -24.0809] },
    { vertexCount: 180, indexCount: 0, isInstanced: false, instanceCount: 1, box: [24, 0.28, -26.82, 28.5, 0.285, -26.4218], center: [26.25, 0.2825, -26.6209] },
    { vertexCount: 204, indexCount: 0, isInstanced: false, instanceCount: 1, box: [23.7, 0.275, -26.54, 28.5, 0.346, -24.1618], center: [26.1, 0.3105, -25.3509] },
    { vertexCount: 156, indexCount: 0, isInstanced: false, instanceCount: 1, box: [23.86, 0.33, -26.38, 27.6, 0.334, -25.8772], center: [25.73, 0.332, -26.1286] },
    { vertexCount: 156, indexCount: 0, isInstanced: false, instanceCount: 1, box: [23.86, 0.33, -24.86, 27.6, 0.334, -24.3572], center: [25.73, 0.332, -24.6086] },
    { vertexCount: 60, indexCount: 0, isInstanced: false, instanceCount: 1, box: [27.6, 0.33, -26.3172, 28.5, 0.334, -24.3218], center: [28.05, 0.332, -25.3195] },
    { vertexCount: 336, indexCount: 0, isInstanced: false, instanceCount: 1, box: [23.86, 0.336, -25.94, 27.6, 0.342, -24.7972], center: [25.73, 0.339, -25.3686] },
    { vertexCount: 156, indexCount: 0, isInstanced: false, instanceCount: 1, box: [23.92, 0.334, -25.88, 27.52, 0.338, -24.8599], center: [25.72, 0.336, -25.37] },
    { vertexCount: 504, indexCount: 0, isInstanced: false, instanceCount: 1, box: [24.55, 0.338, -25.756, 27.15, 0.538, -24.9919], center: [25.85, 0.438, -25.3739] },
    { vertexCount: 240, indexCount: 0, isInstanced: false, instanceCount: 1, box: [24.64, 0.338, -25.666, 27.06, 0.478, -25.0846], center: [25.85, 0.408, -25.3753] },
    { vertexCount: 24, indexCount: 36, isInstanced: false, instanceCount: 1, box: [20.88, 0.338, -25.18, 21.08, 0.468, -24.98], center: [20.98, 0.403, -25.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [20.898, 0.468, -25.162, 21.062, 0.908, -24.998], center: [20.98, 0.688, -25.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [20.932, 0.903, -25.128, 21.028, 3.653, -25.032], center: [20.98, 2.278, -25.08] },
    { vertexCount: 40, indexCount: 72, isInstanced: false, instanceCount: 1, box: [20.8674, 3.648, -25.21, 21.0926, 3.888, -24.95], center: [20.98, 3.768, -25.08] },
    { vertexCount: 27, indexCount: 36, isInstanced: false, instanceCount: 1, box: [20.8371, 3.883, -25.245, 21.1229, 4.013, -24.915], center: [20.98, 3.948, -25.08] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [20.595, 0.338, -25.705, 20.725, 0.393, -25.575], center: [20.66, 0.3655, -25.64] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [20.622, 0.338, -25.678, 20.698, 2.888, -25.602], center: [20.66, 1.613, -25.64] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [20.595, 0.338, -25.225, 20.725, 0.393, -25.095], center: [20.66, 0.3655, -25.16] },
    { vertexCount: 52, indexCount: 96, isInstanced: false, instanceCount: 1, box: [20.622, 0.338, -25.198, 20.698, 2.888, -25.122], center: [20.66, 1.613, -25.16] },
    { vertexCount: 24, indexCount: 36, isInstanced: false, instanceCount: 1, box: [20.595, 2.378, -25.88, 20.645, 2.858, -24.92], center: [20.62, 2.618, -25.4] },
    // Shared instanced shrubs (3 meshes x 10 instances)
    { vertexCount: 60, indexCount: 0, isInstanced: true, instanceCount: 10, box: [-0.294, 0.044, -0.294, 0.294, 0.436, 0.294], center: [0, 0.24, 0] },
    { vertexCount: 28, indexCount: 42, isInstanced: true, instanceCount: 10, box: [-0.4746, -0.008, -0.5259, 0.4644, 0.6587, 0.488], center: [-0.0051, 0.3253, -0.019] },
    { vertexCount: 16, indexCount: 24, isInstanced: true, instanceCount: 10, box: [-0.4988, -0.0033, -0.5729, 0.5201, 0.7114, 0.4494], center: [0.0107, 0.354, -0.0618] },
  ],
  totalVertices: 9430,
  instancedMatrices: [
    [
      [0.7164, 0, -0.0719, 0, 0, 0.74, 0, 0, 0.0719, 0, 0.7164, 0, -26.585, 0.468, -25.32, 1],
      [0.015, 0, -0.7198, 0, 0, 0.82, 0, 0, 0.7198, 0, 0.015, 0, -26.095, 0.468, -25.48, 1],
      [-0.7128, 0, -0.1016, 0, 0, 0.74, 0, 0, 0.1016, 0, -0.7128, 0, -25.605, 0.468, -25.32, 1],
      [-0.1868, 0, 0.6954, 0, 0, 0.82, 0, 0, -0.6954, 0, -0.1868, 0, -25.115, 0.468, -25.48, 1],
      [-0.313, 0, -0.5352, 0, 0, 0.58, 0, 0, 0.5352, 0, -0.313, 0, -19.78, 0.334, -25.4, 1],
      [0.5942, 0, -0.4065, 0, 0, 0.74, 0, 0, 0.4065, 0, 0.5942, 0, 25.115, 0.468, -25.314, 1],
      [-0.332, 0, -0.6389, 0, 0, 0.82, 0, 0, 0.6389, 0, -0.332, 0, 25.605, 0.468, -25.4675, 1],
      [-0.6742, 0, 0.2526, 0, 0, 0.74, 0, 0, -0.2526, 0, -0.6742, 0, 26.095, 0.468, -25.2987, 1],
      [0.1695, 0, 0.6998, 0, 0, 0.82, 0, 0, -0.6998, 0, 0.1695, 0, 26.585, 0.468, -25.4476, 1],
      [0.432, 0, -0.4448, 0, 0, 0.58, 0, 0, 0.4448, 0, 0.432, 0, 19.78, 0.334, -25.4, 1],
    ],
    [
      [0.7164, 0, -0.0719, 0, 0, 0.74, 0, 0, 0.0719, 0, 0.7164, 0, -26.585, 0.468, -25.32, 1],
      [0.015, 0, -0.7198, 0, 0, 0.82, 0, 0, 0.7198, 0, 0.015, 0, -26.095, 0.468, -25.48, 1],
      [-0.7128, 0, -0.1016, 0, 0, 0.74, 0, 0, 0.1016, 0, -0.7128, 0, -25.605, 0.468, -25.32, 1],
      [-0.1868, 0, 0.6954, 0, 0, 0.82, 0, 0, -0.6954, 0, -0.1868, 0, -25.115, 0.468, -25.48, 1],
      [-0.313, 0, -0.5352, 0, 0, 0.58, 0, 0, 0.5352, 0, -0.313, 0, -19.78, 0.334, -25.4, 1],
      [0.5942, 0, -0.4065, 0, 0, 0.74, 0, 0, 0.4065, 0, 0.5942, 0, 25.115, 0.468, -25.314, 1],
      [-0.332, 0, -0.6389, 0, 0, 0.82, 0, 0, 0.6389, 0, -0.332, 0, 25.605, 0.468, -25.4675, 1],
      [-0.6742, 0, 0.2526, 0, 0, 0.74, 0, 0, -0.2526, 0, -0.6742, 0, 26.095, 0.468, -25.2987, 1],
      [0.1695, 0, 0.6998, 0, 0, 0.82, 0, 0, -0.6998, 0, 0.1695, 0, 26.585, 0.468, -25.4476, 1],
      [0.432, 0, -0.4448, 0, 0, 0.58, 0, 0, 0.4448, 0, 0.432, 0, 19.78, 0.334, -25.4, 1],
    ],
    [
      [0.5904, 0, -0.4488, 0, 0, 0.7696, 0, 0, 0.4488, 0, 0.5904, 0, -26.585, 0.508, -25.32, 1],
      [-0.3744, 0, -0.6402, 0, 0, 0.8528, 0, 0, 0.6402, 0, -0.3744, 0, -26.095, 0.508, -25.48, 1],
      [-0.6806, 0, 0.2945, 0, 0, 0.7696, 0, 0, -0.2945, 0, -0.6806, 0, -25.605, 0.508, -25.32, 1],
      [0.2104, 0, 0.7111, 0, 0, 0.8528, 0, 0, -0.7111, 0, 0.2104, 0, -25.115, 0.508, -25.48, 1],
      [-0.563, 0, -0.3014, 0, 0, 0.6032, 0, 0, 0.3014, 0, -0.563, 0, -19.78, 0.374, -25.4, 1],
      [0.3029, 0, -0.6769, 0, 0, 0.7696, 0, 0, 0.6769, 0, 0.3029, 0, 25.115, 0.508, -25.314, 1],
      [-0.6355, 0, -0.3823, 0, 0, 0.8528, 0, 0, 0.3823, 0, -0.6355, 0, 25.605, 0.508, -25.4675, 1],
      [-0.4561, 0, 0.5848, 0, 0, 0.7696, 0, 0, -0.5848, 0, -0.4561, 0, 26.095, 0.508, -25.2987, 1],
      [0.5255, 0, 0.5232, 0, 0, 0.8528, 0, 0, -0.5232, 0, 0.5255, 0, 26.585, 0.508, -25.4476, 1],
      [0.1399, 0, -0.6231, 0, 0, 0.6032, 0, 0, 0.6231, 0, 0.1399, 0, 19.78, 0.374, -25.4, 1],
    ],
  ],
  colliders: [
    { id: 'coastal-median-nose-tip-w', minX: -21.3, maxX: -19.4, minZ: -26.54, maxZ: -24.259999999999998, tag: 'prop' },
    { id: 'coastal-median-nose-rear-w', minX: -28.5, maxX: -23.7, minZ: -26.54, maxZ: -24.259999999999998, tag: 'prop' },
    { id: 'coastal-median-nose-tip-e', minX: 19.4, maxX: 21.3, minZ: -26.54, maxZ: -24.259999999999998, tag: 'prop' },
    { id: 'coastal-median-nose-rear-e', minX: 23.7, maxX: 28.5, minZ: -26.4909175900277, maxZ: -24.210917590027698, tag: 'prop' },
  ],
  litMatCount: 1,
  initialBulbEmissive: 0.35,
  lowUpdate: { bulbEmissive: 0.85, instancedCounts: [6, 6, 6] },
  highUpdate: { bulbEmissive: 2.65, instancedCounts: [10, 10, 10] },
};

test('Võ Nguyên Giáp West and East median noses match frozen geometric snapshot 100%', (t) => {
  installMockDocument(t);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T) => { mats.push(m); return m; };
  const trackTex = <T extends THREE.Texture>(tx: T) => { texs.push(tx); return tx; };

  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const curb = new THREE.MeshStandardMaterial();
  const grass = new THREE.MeshStandardMaterial();

  const coastalGroup = new THREE.Group();
  const coastalRig = buildCoastalMedianNoses(
    coastalGroup,
    { curb, grass },
    { leaf: dummyTex, blossom: dummyTex },
    trackGeo,
    trackMat,
    trackTex,
  );
  const coastalSnap = captureRigSnapshot(coastalGroup, coastalRig);
  assertRigMatchesBaseline(coastalSnap, COASTAL_BASELINE, 'Võ Nguyên Giáp West & East');

  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  texs.forEach((tx) => tx.dispose());
  dummyTex.dispose();
  curb.dispose();
  grass.dispose();
});

test('median nose kit supports all 4 orthogonal directions and tracks marking cutoffs cleanly', async (t) => {
  installMockDocument(t);
  const { buildMedianNoseArms } = await import('./street/medianNoseKit');
  const { MEDIAN_NOSE_ARM_SPEC, MEDIAN_NOSE_SPEC } = await import('./street/medianNose');
  const {
    COASTAL_EAST_NOSE_ARM_SPEC,
    COASTAL_NOSE_JOIN_ABS_X,
    COASTAL_WEST_NOSE_ARM_SPEC,
  } = await import('./street/coastalMedianNose');
  const { COASTAL_MARKING_CLEARANCE, COASTAL_MARKING_RUNS } = await import('../data/roadProfiles');

  assert.equal(MEDIAN_NOSE_ARM_SPEC.markingCutoff, MEDIAN_NOSE_SPEC.markingCutoff);
  assert.equal(MEDIAN_NOSE_SPEC.markingCutoff, -38.8);
  assert.equal(COASTAL_WEST_NOSE_ARM_SPEC.markingCutoff, -COASTAL_MARKING_CLEARANCE);
  assert.equal(COASTAL_EAST_NOSE_ARM_SPEC.markingCutoff, COASTAL_MARKING_CLEARANCE);
  assert.equal(COASTAL_MARKING_RUNS[1][1], COASTAL_WEST_NOSE_ARM_SPEC.markingCutoff);
  assert.equal(COASTAL_MARKING_RUNS[2][0], COASTAL_EAST_NOSE_ARM_SPEC.markingCutoff);
  assert.equal(Math.abs(COASTAL_WEST_NOSE_ARM_SPEC.join), COASTAL_NOSE_JOIN_ABS_X);
  assert.equal(Math.abs(COASTAL_EAST_NOSE_ARM_SPEC.join), COASTAL_NOSE_JOIN_ABS_X);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g; };
  const trackMat = <T extends THREE.Material>(m: T) => { mats.push(m); return m; };
  const trackTex = <T extends THREE.Texture>(tx: T) => { texs.push(tx); return tx; };
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const curb = new THREE.MeshStandardMaterial();
  const grass = new THREE.MeshStandardMaterial();

  const southArm = {
    ...MEDIAN_NOSE_ARM_SPEC,
    id: 'test-south-arm',
    tipDir: '-z' as const,
    tip: 33.0,
    crossingInner: 34.5,
    crossingOuter: 37.1,
    join: 44.5,
    markingCutoff: 38.8,
    planter: {
      ...MEDIAN_NOSE_ARM_SPEC.planter,
      backAlong: 42.5,
      frontAlong: 38.3,
      shrubs: [{ ...MEDIAN_NOSE_ARM_SPEC.planter.shrubs[0], along: 39.5 }],
    },
    lamp: { ...MEDIAN_NOSE_ARM_SPEC.lamp, along: 34.12 },
    sign: { ...MEDIAN_NOSE_ARM_SPEC.sign, poleAlong: 34.08, boardAlongOffset: -0.04 },
    colliders: { tipId: 'south-tip', rearId: 'south-rear' },
  };

  const g = new THREE.Group();
  const rig = buildMedianNoseArms(
    g,
    [southArm],
    { curb, grass },
    { leaf: dummyTex, blossom: dummyTex },
    trackGeo,
    trackMat,
    trackTex,
    'test-4dir-rig',
    1,
  );
  const snap = captureRigSnapshot(g, rig);
  assert.equal(snap.meshes.length, 27);
  assert.equal(snap.colliders.length, 2);
  assert.deepEqual(snap.colliders[0], {
    id: 'south-tip',
    minX: -1.8,
    maxX: 1.8,
    minZ: 33,
    maxZ: 34.5,
    tag: 'prop',
  });
  assert.deepEqual(snap.colliders[1], {
    id: 'south-rear',
    minX: -1.8,
    maxX: 1.8,
    minZ: 37.1,
    maxZ: 44.5,
    tag: 'prop',
  });

  geos.forEach((geo) => geo.dispose());
  mats.forEach((mat) => mat.dispose());
  texs.forEach((tx) => tx.dispose());
  dummyTex.dispose();
  curb.dispose();
  grass.dispose();
});
