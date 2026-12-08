import * as THREE from 'three';
import { reserveOriented } from './buildings/placement';
import {
  AVENUE_JUNCTION_DISTANCE,
  NGO_QUYEN_ARM_LENGTH,
  NGO_QUYEN_CROSSWALK_DISTANCE,
  NGO_QUYEN_JUNCTION,
  NGO_QUYEN_SIGNAL_OFFSET,
} from '../data/avenueRoute';
import { AVENUE_ROAD_PROFILE } from '../data/roadProfiles';
import {
  AVENUE_SIDEWALK_Y, INLAND_MEDIANS, INLAND_SEAM_STATION,
  AVENUE_WALK_END_STATION, NGO_QUYEN_HALF_DEPTH, avenueStationAtZ, avenueStations, avenueTurnaround,
} from '../data/avenueWalk';
import { avenueFrameAt } from './math';
import { buildRoad, type RoadStripSamples } from './street/road';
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

function sampleAvenueStrip(from: number, to: number, uvScale: number): RoadStripSamples {
  return {
    stations: avenueStations(from, to),
    projectUV: ({ x, z }, _stationIndex, _edge, uv) => uv.set(x / uvScale, z / uvScale),
  };
}

export function buildInlandAvenue(
  group: THREE.Group,
  mats: InlandMaterials,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
): (sig: SignalState, nightFactor: number, elapsed: number) => void {
  const { bands, laneDashes } = AVENUE_ROAD_PROFILE;
  const halfW = bands.road.edges[1];
  const startDist = INLAND_SEAM_STATION;
  const endDist = AVENUE_WALK_END_STATION;
  const road = buildRoad(avenueFrameAt, AVENUE_ROAD_PROFILE, group, mats, trackGeo);

  // Reserve the road and sidewalks along the bent centreline in 4 m yawed slices.
  const reservations = [
    { id: 'inland-avenue-road', kind: 'road', edges: bands.road.edges },
    { id: 'inland-avenue-sidewalk-L', kind: 'sidewalk', edges: bands.leftSidewalk.edges },
    { id: 'inland-avenue-sidewalk-R', kind: 'sidewalk', edges: bands.rightSidewalk.edges },
  ] as const;
  const sliceLen = 4;
  for (let dist = startDist, i = 0; dist < endDist; dist += sliceLen, i++) {
    const mid = Math.min(dist + sliceLen / 2, endDist);
    for (const { id, kind, edges: [left, right] } of reservations) {
      const center = avenueFrameAt(mid, (left + right) / 2);
      // Local X follows the frame offset direction (cos h, sin h).
      reserveOriented(`${id}-${i}`, kind, center.x, center.z,
        right - left, sliceLen * 1.05, -center.heading);
    }
  }

  road.addBand('road', sampleAvenueStrip(startDist, endDist, 6.5), true);
  road.addLaneDashes(laneDashes, startDist + 3, endDist - 5, mats.white,
    ({ z }) => Math.abs(z - NGO_QUYEN_JUNCTION.z) > NGO_QUYEN_HALF_DEPTH + 1.6);

  for (const side of [-1, 1]) {
    const sidewalk = side < 0 ? 'leftSidewalk' : 'rightSidewalk';
    const [left, right] = bands[sidewalk].edges;
    // Clip each sidewalk edge to the east/west edges of Ngô Quyền's deck.
    const edgeStation = (offset: number, near: boolean) =>
      avenueStationAtZ(NGO_QUYEN_JUNCTION.z + (near ? 1 : -1) * NGO_QUYEN_HALF_DEPTH, offset);
    for (const near of [true, false]) {
      const leftEdge = edgeStation(left, near);
      const rightEdge = edgeStation(right, near);
      const seam = near ? Math.min(leftEdge, rightEdge) - 0.8 : Math.max(leftEdge, rightEdge) + 0.8;
      const from = near ? startDist : seam;
      const to = near ? seam : endDist;
      if (to > from) road.addBand(sidewalk, sampleAvenueStrip(from, to, 3.6), true);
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
    const centerOffset = (left + right) / 2;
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
    road.addBand('medianCurb', sampleAvenueStrip(d0, d1, 4));
    road.addBand('medianGrass', sampleAvenueStrip(d0 + 0.4, d1 - 0.4, 4));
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
