import * as THREE from 'three';
import { AVENUE_JUNCTION_DISTANCE, AVENUE_ROUTE_LENGTH, AVENUE_START_Z, NGO_QUYEN_CROSSWALK_DISTANCE } from '../../data/avenueRoute';
import { createPalmKit } from '../foliage';
import { avenueFrameAt, hash2 } from '../math';
import type { createStaticBoxBatch } from '../mergeStatic';
import { createBusShelterKit } from './busShelter';
import { avenueSigns, roadSignTexture } from './signs';
import { buildStreetLamps, type StreetLampMount } from './streetLamp';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;

interface BoulevardPalmLayout {
  halfW: number;
  sidewalkW: number;
  secondJunctionZ: number;
  medianSegments: ReadonlyArray<readonly [number, number]>;
  sidewalkSegments: ReadonlyArray<readonly [number, number]>;
}

export function buildBoulevardPalms(
  group: THREE.Group,
  palmBark: THREE.Texture,
  palmLeaf: THREE.Texture,
  curbMat: THREE.Material,
  dummy: THREE.Object3D,
  { halfW, sidewalkW, secondJunctionZ, medianSegments, sidewalkSegments }: BoulevardPalmLayout,
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
) {
  const palmKit = createPalmKit(palmBark, palmLeaf, trackGeo, trackMat);

  const palmCoords: Array<[number, number, number]> = [];

  // Median palms
  for (const [zStart, zEnd] of medianSegments) {
    for (let z = zStart - 3.2; z > zEnd + 3.2; z -= 8.8) {
      palmCoords.push([0, z, 0.82 + hash2(Math.round(z), 1, 12) * 0.22]);
    }
  }
  // Roundabout island centerpiece palm
  palmCoords.push([0, secondJunctionZ, 1.05]);
  // Outer setback palms along both sides of the boulevard (kept clear of bus shelters and corner walks)
  const shelterZs: Record<number, number> = { [-1]: -54, [1]: -56 };
  for (const side of [-1, 1]) {
    for (const [zStart, zEnd] of sidewalkSegments) {
      for (let z = zStart - 5.5; z > zEnd + 3; z -= 11.5) {
        if (Math.abs(z - shelterZs[side]) < 3.6) continue;
        palmCoords.push([side * (halfW + sidewalkW + 0.72), z, 0.92 + hash2(Math.round(z), side + 4, 33) * 0.2]);
      }
    }
  }

  palmKit.build(group, palmCoords.map(([x, z, scale], i) => {
    const shade = 0.88 + hash2(i, 3, 91) * 0.24;
    return {
      x, z, scale, ground: Math.abs(x) > halfW && z < -37 ? 0.29 : 0.46,
      yaw: i * 1.37, frondTint: new THREE.Color(shade * 0.95, shade, shade * 0.88),
    };
  }));
  const edgePalms = palmCoords.filter(([x, z]) => Math.abs(x) > halfW && z < -37);
  const treePit = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(1.12, 0.12, 1.12)), curbMat, edgePalms.length);
  const treeSoil = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(0.92, 0.06, 0.92)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#504437', roughness: 1 })), edgePalms.length);
  edgePalms.forEach(([x, z], index) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.position.set(x, 0.27, z);
    dummy.updateMatrix();
    treePit.setMatrixAt(index, dummy.matrix);
    dummy.position.y = 0.31;
    dummy.updateMatrix();
    treeSoil.setMatrixAt(index, dummy.matrix);
  });
  group.add(treePit, treeSoil);

  function buildInland() {
    const inlandPlants: Array<[number, number]> = [];
    for (const [start, end] of [
      [AVENUE_START_Z - secondJunctionZ + 19, AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE - 5],
      [AVENUE_JUNCTION_DISTANCE + NGO_QUYEN_CROSSWALK_DISTANCE + 5, AVENUE_ROUTE_LENGTH - 4],
    ]) {
      for (let d = start; d < end; d += 8.8) {
        const frame = avenueFrameAt(d, 0);
        inlandPlants.push([frame.x, frame.z]);
      }
    }
    return palmKit.build(group, inlandPlants.map(([x, z], i) => ({
      x, z, yaw: i * 0.61, ground: 0.47, scale: 0.96, height: 3.55 / 0.96,
    })), Math.ceil(inlandPlants.length / 2));
  }

  return { palmCoords, buildInland };
}

export function buildBoulevardLamps(
  group: THREE.Group,
  halfW: number,
  secondJunctionZ: number,
  steelMat: THREE.MeshStandardMaterial,
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
) {
  // Paired double-arm median street lamps every ~28m + outer sidewalk single lamps
  const medianLampZs: number[] = [];
  for (let z = -47; z > secondJunctionZ; z -= 26) {
    if (Math.abs(z - secondJunctionZ) < 16) continue;
    medianLampZs.push(z);
  }
  const outerLampCoords: Array<[number, number, -1 | 1]> = []; // [x, z, armDirX]
  for (const side of [-1, 1]) {
    for (const z of [-52, -76, -96]) {
      outerLampCoords.push([side * (halfW + 0.45), z, side === 1 ? -1 : 1]);
    }
  }

  const lampMounts: StreetLampMount[] = [
    ...medianLampZs.map((z): StreetLampMount => ({ x: 0, z, ground: 0.44, kind: 'median' })),
    ...outerLampCoords.map(([x, z, armDirection]): StreetLampMount =>
      ({ x, z, ground: 0.38, kind: 'sidewalk', armDirection })),
  ];

  for (let d = AVENUE_START_Z - secondJunctionZ + 21;
    d < AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE - 4; d += 16) {
    const right = avenueFrameAt(d, halfW + 0.45);
    const left = avenueFrameAt(d + 3, -halfW - 0.45);
    for (const { x, z, heading } of [right, left]) {
      lampMounts.push({ x, z, ground: 0.38, yaw: -heading, kind: 'inland' });
    }
  }
  const streetLamps = buildStreetLamps(group, lampMounts, trackGeo, trackMat, steelMat);
  return { outerLampCoords, streetLamps };
}

interface FurnitureSettings {
  halfW: number;
  sidewalkW: number;
  setbackConcreteMat: THREE.Material;
  glassTintMat: THREE.Material;
  curbMat: THREE.Material;
  steelMat: THREE.Material;
}

export function buildBoulevardFurniture(
  group: THREE.Group,
  { halfW, sidewalkW, setbackConcreteMat, glassTintMat, curbMat, steelMat }: FurnitureSettings,
  addBox: ReturnType<typeof createStaticBoxBatch>['add'],
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
) {
  // Small blue-and-white Police Booth (Chốt CSGT) on the north-west corner setback
  const boothX = halfW + 6.6;
  const boothZ = -37.2;
  const boothWhite = trackMat(new THREE.MeshStandardMaterial({ color: '#eef2f5', roughness: 0.7 }));
  const boothBlue = trackMat(new THREE.MeshStandardMaterial({ color: '#1b5f96', roughness: 0.55 }));
  addBox(2.2, 0.18, 2.2, boothX, 0.46, boothZ, setbackConcreteMat);
  addBox(1.8, 1.1, 1.8, boothX, 1.1, boothZ, boothWhite, true);
  addBox(1.82, 0.24, 1.82, boothX, 1.15, boothZ, boothBlue);
  addBox(1.72, 0.85, 1.72, boothX, 2.05, boothZ, glassTintMat);
  addBox(2.35, 0.22, 2.35, boothX, 2.58, boothZ, boothBlue, true);
  const beaconPolice = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8)),
    trackMat(new THREE.MeshBasicMaterial({ color: '#3ea6ff', toneMapped: false })),
  );
  beaconPolice.position.set(boothX, 2.8, boothZ);
  group.add(beaconPolice);

  // Two cozy bus shelters set back behind the outer sidewalk edge so pedestrians pass freely.
  const shelterKit = createBusShelterKit(trackGeo, trackMat);
  const shelterPlacements = [
    [-halfW - sidewalkW - 1.1, -54, 1],
    [halfW + sidewalkW + 1.1, -56, -1],
  ] as const;
  for (const [bx, bz, faceDir] of shelterPlacements) {
    // Paved waiting bay pad flush with the adjacent sidewalk
    addBox(2.2, 0.16, 5.2, bx, 0.30, bz, setbackConcreteMat);
    const shelter = shelterKit.create();
    shelter.position.set(bx, 0.38, bz);
    shelter.rotation.y = (faceDir * Math.PI) / 2;
    group.add(shelter);
  }

  const placedSigns = avenueSigns(halfW);
  const signLitMats: THREE.MeshStandardMaterial[] = [...shelterKit.litMats];
  for (const sign of placedSigns) {
    const { x, z, yaw, ground, width, height, lines, mount, speed, background } = sign;
    const rig = new THREE.Group();
    rig.position.set(x, ground, z);
    rig.rotation.y = yaw;
    const boardY = mount === 'posts' || height > 1.0 ? 3.55 : 2.5;
    const postHeight = boardY + height * 0.3;
    for (const postX of mount === 'posts' ? [-width * 0.32, width * 0.32] : [0]) {
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.13, 0.42)), curbMat);
      base.position.set(postX, 0.065, -0.15);
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.17, postHeight, 0.17)), steelMat);
      post.position.set(postX, postHeight / 2, -0.15);
      const bracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.14, 0.18)), steelMat);
      bracket.position.set(postX, boardY, -0.07);
      rig.add(base, post, bracket);
    }
    const map = roadSignTexture(lines, background ?? '#0f5c96', speed);
    const face = trackMat(new THREE.MeshStandardMaterial({
      map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.08,
      alphaTest: speed ? 0.5 : 0, side: THREE.DoubleSide, roughness: 0.65,
    }));
    signLitMats.push(face);
    const board = new THREE.Mesh(trackGeo(speed ? new THREE.PlaneGeometry(width, height)
      : new THREE.BoxGeometry(width, height, 0.10)), face);
    board.position.set(0, boardY, 0.015);
    rig.add(board);
    group.add(rig);
  }

  return { boothWhite, placedSigns, signLitMats };
}
