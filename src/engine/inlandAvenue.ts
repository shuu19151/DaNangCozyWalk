import * as THREE from 'three';
import { reserveOriented } from './buildings/placement';
import {
  AVENUE_JUNCTION_DISTANCE,
  NGO_QUYEN_ARM_LENGTH,
  NGO_QUYEN_CROSSWALK_DISTANCE,
  NGO_QUYEN_JUNCTION,
  NGO_QUYEN_SIGNAL_OFFSET,
} from '../data/avenueRoute';
import { AVENUE_SIDEWALK_WIDTH, EAST_SEA_PARK } from '../data/eastSeaPark';
import {
  AVENUE_ROAD_Y, AVENUE_SIDEWALK_Y, INLAND_MEDIANS, INLAND_SEAM_STATION,
  AVENUE_WALK_END_STATION, NGO_QUYEN_HALF_DEPTH, avenueStationAtZ, avenueStations, avenueTurnaround,
} from '../data/avenueWalk';
import { avenueFrameAt } from './math';
import { buildTrafficSignals, type SignalState } from './street/trafficSignals';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

interface InlandMaterials {
  asphalt: THREE.Material;
  sidewalk: THREE.Material;
  curb: THREE.Material;
  grass: THREE.Material;
  white: THREE.Material;
  yellow: THREE.Material;
}

function buildRibbon(
  dStart: number,
  dEnd: number,
  offsetLeft: number,
  offsetRight: number,
  y: number,
  uvScale: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const fL = { x: 0, z: 0, heading: 0 };
  const fR = { x: 0, z: 0, heading: 0 };

  const stations = avenueStations(dStart, dEnd);
  for (let i = 0; i < stations.length; i++) {
    const d = stations[i];
    avenueFrameAt(d, offsetLeft, fL);
    avenueFrameAt(d, offsetRight, fR);
    positions.push(fL.x, y, fL.z, fR.x, y, fR.z);
    uvs.push(fL.x / uvScale, fL.z / uvScale, fR.x / uvScale, fR.z / uvScale);
    if (i < stations.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildInlandAvenue(
  group: THREE.Group,
  mats: InlandMaterials,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
): (sig: SignalState, nightFactor: number, elapsed: number) => void {
  const halfW = EAST_SEA_PARK.avenueHalfWidth;
  const swW = AVENUE_SIDEWALK_WIDTH;
  const startDist = INLAND_SEAM_STATION;

  // Reserve the road and sidewalks along the (bent) centreline in 4 m yawed slices
  const sliceLen = 4;
  for (let dist = startDist, i = 0; dist < AVENUE_WALK_END_STATION; dist += sliceLen, i++) {
    const mid = Math.min(dist + sliceLen / 2, AVENUE_WALK_END_STATION);
    const c = avenueFrameAt(mid, 0);
    // Frame offset direction is (cos h, sin h): local X of the slice, so rotY = -heading.
    reserveOriented(`inland-avenue-road-${i}`, 'road', c.x, c.z, halfW * 2, sliceLen * 1.05, -c.heading);
    for (const side of [-1, 1]) {
      const sw = avenueFrameAt(mid, side * (halfW + swW / 2));
      reserveOriented(`inland-avenue-sidewalk-${side < 0 ? 'L' : 'R'}-${i}`, 'sidewalk', sw.x, sw.z, swW, sliceLen * 1.05, -c.heading);
    }
  }

  const roadMesh = new THREE.Mesh(
    trackGeo(buildRibbon(startDist, AVENUE_WALK_END_STATION, -halfW, halfW, AVENUE_ROAD_Y, 6.5)),
    mats.asphalt,
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const marks = [];
  for (let distance = startDist + 3; distance < AVENUE_WALK_END_STATION - 5; distance += 4.6) {
    for (const offset of [-8.9, -5.6, 5.6, 8.9]) {
      const frame = avenueFrameAt(distance, offset);
      if (Math.abs(frame.z - NGO_QUYEN_JUNCTION.z) > NGO_QUYEN_HALF_DEPTH + 1.6) marks.push(frame);
    }
  }
  const laneMarks = new THREE.InstancedMesh(
    trackGeo(new THREE.PlaneGeometry(0.13, 2.35).rotateX(-Math.PI / 2)), mats.white, marks.length,
  );
  const transform = new THREE.Object3D();
  marks.forEach(({ x, z, heading }, index) => {
    transform.position.set(x, AVENUE_ROAD_Y + 0.01, z);
    transform.rotation.y = -heading;
    transform.updateMatrix();
    laneMarks.setMatrixAt(index, transform.matrix);
  });
  laneMarks.computeBoundingSphere();
  group.add(laneMarks);

  for (const side of [-1, 1]) {
    const inner = side * halfW;
    const outer = side * (halfW + swW);
    // Clip each sidewalk edge to the east/west edges of Ngô Quyền's deck.
    const edgeStation = (offset: number, near: boolean) =>
      avenueStationAtZ(NGO_QUYEN_JUNCTION.z + (near ? 1 : -1) * NGO_QUYEN_HALF_DEPTH, offset);
    const left = Math.min(inner, outer);
    const right = Math.max(inner, outer);
    for (const near of [true, false]) {
      const leftEdge = edgeStation(left, near);
      const rightEdge = edgeStation(right, near);
      const seam = near ? Math.min(leftEdge, rightEdge) - 0.8 : Math.max(leftEdge, rightEdge) + 0.8;
      const from = near ? startDist : seam;
      const to = near ? seam : AVENUE_WALK_END_STATION;
      if (to > from) {
        const mesh = new THREE.Mesh(
          trackGeo(buildRibbon(from, to, left, right, AVENUE_SIDEWALK_Y, 3.6)), mats.sidewalk,
        );
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      const positions = [];
      for (const [distance, offset, height] of [
        [seam, left, AVENUE_SIDEWALK_Y], [leftEdge, left, 0.343],
        [rightEdge, right, 0.343], [seam, right, AVENUE_SIDEWALK_Y],
      ]) {
        const { x, z } = avenueFrameAt(distance, offset);
        positions.push(x, height, z);
      }
      const rampGeo = new THREE.BufferGeometry();
      rampGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      rampGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 1, 0], 2));
      rampGeo.setIndex(near ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
      rampGeo.computeVertexNormals();
      group.add(new THREE.Mesh(trackGeo(rampGeo), mats.sidewalk));
    }
    const centerOffset = (inner + outer) / 2;
    for (let z = -NGO_QUYEN_HALF_DEPTH + 0.5; z < NGO_QUYEN_HALF_DEPTH; z += 0.93) {
      const distance = avenueStationAtZ(NGO_QUYEN_JUNCTION.z + z, centerOffset);
      const center = avenueFrameAt(distance, centerOffset);
      const stripe = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.2, 0.45).rotateX(-Math.PI / 2)), mats.white);
      stripe.position.set(center.x, 0.354, center.z);
      group.add(stripe);
    }
    const { planter } = avenueTurnaround(side);
    const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.6, 0.52, 0.46, 12)), mats.curb);
    const plant = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.65, 10, 6)), mats.grass);
    pot.position.set(planter.x, AVENUE_SIDEWALK_Y + 0.23, planter.z);
    plant.position.set(planter.x, AVENUE_SIDEWALK_Y + 0.63, planter.z);
    group.add(pot, plant);
  }

  for (const [d0, d1] of INLAND_MEDIANS) {
    if (d1 <= d0) continue;
    const medCurb = new THREE.Mesh(
      trackGeo(buildRibbon(d0, d1, -1.8, 1.8, 0.44, 4)),
      mats.curb,
    );
    const medGrass = new THREE.Mesh(
      trackGeo(buildRibbon(d0 + 0.4, d1 - 0.4, -1.5, 1.5, 0.47, 4)),
      mats.grass,
    );
    group.add(medCurb, medGrass);
  }

  // Ngô Quyền cross-avenue deck
  const crossGeo = trackGeo(
    new THREE.PlaneGeometry(NGO_QUYEN_ARM_LENGTH * 2, NGO_QUYEN_HALF_DEPTH * 2).rotateX(-Math.PI / 2),
  );
  const crossPos = crossGeo.attributes.position;
  const crossUv = crossGeo.attributes.uv;
  for (let i = 0; i < crossPos.count; i++) {
    crossUv.setXY(
      i,
      (NGO_QUYEN_JUNCTION.x + crossPos.getX(i)) / 6.5,
      (NGO_QUYEN_JUNCTION.z + crossPos.getZ(i)) / 6.5,
    );
  }
  const crossRoad = new THREE.Mesh(crossGeo, mats.asphalt);
  crossRoad.position.set(NGO_QUYEN_JUNCTION.x, 0.342, NGO_QUYEN_JUNCTION.z);
  crossRoad.receiveShadow = true;
  group.add(crossRoad);

  // Subtle center yellow line on Ngô Quyền
  const centerLine = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(NGO_QUYEN_ARM_LENGTH * 2, 0.24).rotateX(-Math.PI / 2)),
    mats.yellow,
  );
  centerLine.position.set(NGO_QUYEN_JUNCTION.x, 0.348, NGO_QUYEN_JUNCTION.z);
  group.add(centerLine);

  // Signals at Ngô Quyền junction (placed on curb side)
  const leftPost = avenueFrameAt(
    AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE - 1.5,
    -halfW - 0.45,
  );
  const rightPost = avenueFrameAt(
    AVENUE_JUNCTION_DISTANCE + NGO_QUYEN_CROSSWALK_DISTANCE + 1.5,
    halfW + 0.45,
  );
  return buildTrafficSignals(
    group,
    [
      {
        x: leftPost.x,
        z: leftPost.z,
        yaw: Math.PI - leftPost.heading,
        arm: 5.4,
        road: 'avenue',
        ground: 0.38,
        phaseOffset: NGO_QUYEN_SIGNAL_OFFSET,
      },
      {
        x: rightPost.x,
        z: rightPost.z,
        yaw: -rightPost.heading,
        arm: 5.4,
        road: 'avenue',
        ground: 0.38,
        phaseOffset: NGO_QUYEN_SIGNAL_OFFSET,
      },
    ],
    trackGeo,
    trackMat,
  );
}
