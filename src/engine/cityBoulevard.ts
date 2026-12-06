import * as THREE from 'three';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import { hash2 } from './math';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;

export function buildCityBoulevard(
  group: THREE.Group,
  asphaltGrain: THREE.Texture,
  sidewalk: THREE.Material,
  grass: THREE.Material,
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
) {
  const { avenueHalfWidth: halfWidth, avenueEndZ: endZ, sideStreetXs } = EAST_SEA_PARK;
  const asphalt = trackMat(new THREE.MeshStandardMaterial({ map: asphaltGrain, roughness: 0.94 }));
  const marking = trackMat(new THREE.MeshBasicMaterial({ color: '#d8d1bd' }));
  const curb = trackMat(new THREE.MeshStandardMaterial({ color: '#b8b1a1' }));
  const pole = trackMat(new THREE.MeshStandardMaterial({ color: '#474d4d' }));
  const foliage = trackMat(new THREE.MeshStandardMaterial({ color: '#597b44', roughness: 0.94 }));
  const signalRed = trackMat(new THREE.MeshBasicMaterial({ color: '#f06143' }));
  const signalGreen = trackMat(new THREE.MeshBasicMaterial({ color: '#80db79' }));
  const ground = trackGeo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

  function strip(x: number, z: number, width: number, length: number, y: number, material: THREE.Material) {
    const geometry = material === asphalt ? trackGeo(ground.clone()) : ground;
    if (material === asphalt) {
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (x + (uv.getX(i) - 0.5) * width) / 7,
          (z + (uv.getY(i) - 0.5) * length) / 7);
      }
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, 1, length);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // A T-junction at the inland end connects the avenue to a parallel riverfront street.
  const mouthZ = -18.4;
  const coastalEdge = -32.4;
  strip(0, (mouthZ + coastalEdge) / 2, 2 * halfWidth, mouthZ - coastalEdge, 0.30, asphalt);
  strip(0, (coastalEdge + endZ) / 2, 2 * halfWidth, coastalEdge - endZ, 0.35, asphalt);
  strip(-4, endZ + 0.4, 116, 6.4, 0.351, asphalt);
  for (const x of sideStreetXs) {
    strip(x, (endZ - 32.4) / 2, 5, -32.4 - endZ, 0.352, asphalt);
  }
  for (const side of [-1, 1]) {
    const sidewalkStart = -33;
    const sidewalkEnd = endZ + 3.6;
    strip(side * (halfWidth + 1.25), (sidewalkStart + sidewalkEnd) / 2, 2.5,
      sidewalkStart - sidewalkEnd, 0.36, sidewalk);
    strip(side * (halfWidth - 0.15), (sidewalkStart + sidewalkEnd) / 2, 0.12,
      sidewalkStart - sidewalkEnd, 0.365, marking);
    for (let z = -37.5; z >= endZ + 5; z -= 4.6) {
      strip(side * 4, z, 0.12, 2.1, 0.355, marking);
    }
  }

  const medianLength = -37.5 - (endZ + 4);
  const medianZ = -37.5 - medianLength / 2;
  strip(0, medianZ, 2.3, medianLength, 0.37, curb);
  strip(0, medianZ, 1.88, medianLength - 0.3, 0.38, grass);
  const shrub = trackGeo(new THREE.IcosahedronGeometry(0.55, 0));
  for (let z = -39; z > endZ + 5; z -= 3.1) {
    const plant = new THREE.Mesh(shrub, foliage);
    plant.position.set((hash2(Math.round(z), 4, 62) - 0.5) * 0.55, 0.68, z);
    plant.scale.set(1, 0.6, 0.87);
    group.add(plant);
  }

  // The side street crossing and stop bars leave the landscaped island clear.
  for (let x = -halfWidth + 0.38; x < halfWidth; x += 0.68) {
    strip(x, -34.1, 0.34, 1.15, 0.36, marking);
  }
  strip(-3.9, -35.55, 5.7, 0.15, 0.357, marking);
  for (let x = -52; x < 51; x += 4.6) {
    if (Math.abs(x) > 8 && sideStreetXs.every((streetX) => Math.abs(x - streetX) > 3)) {
      strip(x, endZ + 0.4, 2.1, 0.13, 0.355, marking);
    }
  }

  const signalPost = trackGeo(new THREE.CylinderGeometry(0.065, 0.085, 2.6, 6));
  const signalHousing = trackGeo(new THREE.BoxGeometry(0.26, 0.62, 0.24));
  const lens = trackGeo(new THREE.BoxGeometry(0.14, 0.12, 0.027));
  // Signals serve the continuous coastal traffic. Inland lanes have a red phase.
  for (const [x, z, yaw, isCoastal] of [
    [-8.3, -17.9, -Math.PI / 2, true],
    [8.3, -33.5, Math.PI / 2, true],
    [-8.3, -33.5, Math.PI, false],
  ] as const) {
    const signal = new THREE.Group();
    signal.position.set(x, 0.24, z);
    signal.rotation.y = yaw;
    const post = new THREE.Mesh(signalPost, pole);
    post.position.y = 1.3;
    const housing = new THREE.Mesh(signalHousing, pole);
    housing.position.y = 2.62;
    const light = new THREE.Mesh(lens, isCoastal ? signalGreen : signalRed);
    light.position.set(0, isCoastal ? 2.43 : 2.81, 0.13);
    signal.add(post, housing, light);
    group.add(signal);
  }
}
