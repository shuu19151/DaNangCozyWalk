import * as THREE from 'three';
import { reserveOriented } from './buildings/placement';
import {
  AVENUE_JUNCTION_DISTANCE,
  AVENUE_ROUTE_LENGTH,
  AVENUE_SECOND_JUNCTION_Z,
  AVENUE_START_Z,
  NGO_QUYEN_ARM_LENGTH,
  NGO_QUYEN_CROSSWALK_DISTANCE,
  NGO_QUYEN_JUNCTION,
  NGO_QUYEN_SIGNAL_OFFSET,
} from '../data/avenueRoute';
import { AVENUE_SIDEWALK_WIDTH, EAST_SEA_PARK } from '../data/eastSeaPark';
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
  steps: number,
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

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const d = dStart + (dEnd - dStart) * t;
    avenueFrameAt(d, offsetLeft, fL);
    avenueFrameAt(d, offsetRight, fR);
    positions.push(fL.x, y, fL.z, fR.x, y, fR.z);
    uvs.push(fL.x / uvScale, fL.z / uvScale, fR.x / uvScale, fR.z / uvScale);
    if (i < steps) {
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
  const startDist = AVENUE_START_Z - (AVENUE_SECOND_JUNCTION_Z - 6.5);
  const steps = 28;

  // Reserve the road and sidewalks along the (bent) centreline in 4 m yawed slices
  const sliceLen = 4;
  const sidewalkEnd = AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE;
  for (let dist = startDist, i = 0; dist < AVENUE_ROUTE_LENGTH; dist += sliceLen, i++) {
    const mid = Math.min(dist + sliceLen / 2, AVENUE_ROUTE_LENGTH);
    const c = avenueFrameAt(mid, 0);
    // Frame offset direction is (cos h, sin h): local X of the slice, so rotY = -heading.
    reserveOriented(`inland-avenue-road-${i}`, 'road', c.x, c.z, halfW * 2, sliceLen * 1.05, -c.heading);
    if (mid > sidewalkEnd) continue;
    for (const side of [-1, 1]) {
      const sw = avenueFrameAt(mid, side * (halfW + swW / 2));
      reserveOriented(`inland-avenue-sidewalk-${side < 0 ? 'L' : 'R'}-${i}`, 'sidewalk', sw.x, sw.z, swW, sliceLen * 1.05, -c.heading);
    }
  }

  const roadMesh = new THREE.Mesh(
    trackGeo(buildRibbon(startDist, AVENUE_ROUTE_LENGTH, steps, -halfW, halfW, 0.34, 6.5)),
    mats.asphalt,
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  for (const side of [-1, 1]) {
    const inner = side * halfW;
    const outer = side * (halfW + swW);
    const swGeo = trackGeo(
      buildRibbon(
        startDist,
        AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE,
        22,
        Math.min(inner, outer),
        Math.max(inner, outer),
        0.38,
        3.6,
      ),
    );
    const swMesh = new THREE.Mesh(swGeo, mats.sidewalk);
    swMesh.receiveShadow = true;
    group.add(swMesh);

    const curbA = side * halfW;
    const curbB = side * (halfW + 0.26);
    const curbGeo = trackGeo(
      buildRibbon(
        startDist,
        AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE,
        22,
        Math.min(curbA, curbB),
        Math.max(curbA, curbB),
        0.415,
        3.6,
      ),
    );
    group.add(new THREE.Mesh(curbGeo, mats.curb));
  }

  // Median segments before and after Ngô Quyền junction
  for (const [d0, d1] of [
    [startDist + 8, AVENUE_JUNCTION_DISTANCE - NGO_QUYEN_CROSSWALK_DISTANCE - 3],
    [AVENUE_JUNCTION_DISTANCE + NGO_QUYEN_CROSSWALK_DISTANCE + 3, AVENUE_ROUTE_LENGTH - 2],
  ] as const) {
    if (d1 <= d0) continue;
    const medCurb = new THREE.Mesh(
      trackGeo(buildRibbon(d0, d1, 14, -1.8, 1.8, 0.44, 4)),
      mats.curb,
    );
    const medGrass = new THREE.Mesh(
      trackGeo(buildRibbon(d0 + 0.4, d1 - 0.4, 14, -1.5, 1.5, 0.47, 4)),
      mats.grass,
    );
    group.add(medCurb, medGrass);
  }

  // Ngô Quyền cross-avenue deck
  const crossGeo = trackGeo(
    new THREE.PlaneGeometry(NGO_QUYEN_ARM_LENGTH * 2, 18).rotateX(-Math.PI / 2),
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
