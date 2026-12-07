import { buildCrosswalkMarks, type CrosswalkMark } from './street/crosswalk';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AVENUE_BEND_END, AVENUE_BEND_START, AVENUE_JUNCTION_DISTANCE, AVENUE_ROUTE_LENGTH,
  AVENUE_SECOND_JUNCTION_Z, AVENUE_START_Z, NGO_QUYEN_ARM_LENGTH,
  NGO_QUYEN_CROSSWALK_DISTANCE, NGO_QUYEN_JUNCTION, NGO_QUYEN_STOP_DISTANCE,
} from '../data/avenueRoute';
import { AVENUE_SIDEWALK_WIDTH, EAST_SEA_PARK } from '../data/eastSeaPark';
import { avenueFrameAt, type AvenueFrame } from './math';
import { buildTrafficSignals } from './street/trafficSignals';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;
type FrameAt = (distance: number, offset: number) => AvenueFrame;

const streetFrame: FrameAt = (distance, offset) => ({
  x: NGO_QUYEN_JUNCTION.x + distance, z: NGO_QUYEN_JUNCTION.z + offset, heading: Math.PI / 2,
});

interface Materials {
  asphalt: THREE.Material;
  sidewalk: THREE.Material;
  curb: THREE.Material;
  grass: THREE.Material;
  white: THREE.Material;
  yellow: THREE.Material;
}

export function buildInlandAvenue(
  group: THREE.Group, materials: Materials, trackGeo: TrackGeometry, trackMat: TrackMaterial,
) {
  const { avenueHalfWidth: half } = EAST_SEA_PARK;
  const { asphalt, sidewalk, curb, grass, white, yellow } = materials;
  const start = AVENUE_START_Z - AVENUE_SECOND_JUNCTION_Z + 6.5;
  const j = AVENUE_JUNCTION_DISTANCE;
  const crossing = NGO_QUYEN_CROSSWALK_DISTANCE;
  const stop = NGO_QUYEN_STOP_DISTANCE;
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  function polygon(points: AvenueFrame[], y: number, material: THREE.Material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(({ x, z }) => [x, y, z]), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(points.flatMap(({ x, z }) => [x / 7, z / 7]), 2));
    const indices: number[] = [];
    for (let i = 1; i < points.length - 1; i++) indices.push(0, i, i + 1);
    // Ensure upward faces regardless of the ordering of the frame's axes.
    const [a, b, c] = points;
    if ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) < 0) indices.reverse();
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const meshes = parts.get(material) ?? [];
    meshes.push(geometry);
    parts.set(material, meshes);
  }

  function ribbon(frame: FrameAt, from: number, to: number, offset: number, width: number, y: number, mat: THREE.Material) {
    const breaks = from < AVENUE_BEND_END && to > AVENUE_BEND_START && frame === avenueFrameAt
      ? [from, ...[AVENUE_BEND_START, AVENUE_BEND_END].filter((d) => d > from && d < to), to]
      : [from, to];
    const left = offset - width / 2;
    const right = offset + width / 2;
    for (let i = 1; i < breaks.length; i++) {
      const a = breaks[i - 1];
      const b = breaks[i];
      const n = frame === avenueFrameAt && a >= AVENUE_BEND_START && b <= AVENUE_BEND_END
        ? Math.max(1, Math.ceil((b - a) / 2)) : 1;
      for (let k = 0; k < n; k++) {
        const d0 = a + (b - a) * k / n;
        const d1 = a + (b - a) * (k + 1) / n;
        polygon([frame(d0, left), frame(d0, right), frame(d1, right), frame(d1, left)], y, mat);
      }
    }
  }

  ribbon(avenueFrameAt, start, AVENUE_ROUTE_LENGTH, 0, half * 2, 0.34, asphalt);
  ribbon(streetFrame, -NGO_QUYEN_ARM_LENGTH, NGO_QUYEN_ARM_LENGTH, 0, half * 2, 0.342, asphalt);
  const arms: Array<[FrameAt, number, number]> = [
    [avenueFrameAt, start, j - crossing - 1.1],
    [avenueFrameAt, j + crossing + 1.1, AVENUE_ROUTE_LENGTH],
    [streetFrame, -NGO_QUYEN_ARM_LENGTH, -crossing - 1.1],
    [streetFrame, crossing + 1.1, NGO_QUYEN_ARM_LENGTH],
  ];
  for (const [frame, from, to] of arms) {
    const avenue = frame === avenueFrameAt;
    const medianFrom = avenue && from === start ? start + 8 : from + 2;
    ribbon(frame, medianFrom, to - 2, 0, 3.6, 0.475, curb);
    ribbon(frame, medianFrom + 0.3, to - 2.3, 0, 3.05, 0.481, grass);
    for (const side of [-1, 1]) {
      const towardJunction = frame === avenueFrameAt ? to < j : to < 0;
      const sidewalkFrom = towardJunction ? from : from + 9;
      const sidewalkTo = towardJunction ? to - 9 : to;
      ribbon(frame, sidewalkFrom, sidewalkTo, side * (half + AVENUE_SIDEWALK_WIDTH / 2), AVENUE_SIDEWALK_WIDTH, 0.38, sidewalk);
      ribbon(frame, sidewalkFrom, sidewalkTo, side * (half + 0.12), 0.24, 0.40, curb);
      ribbon(frame, sidewalkFrom, sidewalkTo, side * (half - 0.35), 0.15, 0.35, white);
      ribbon(frame, medianFrom, to - 2, side * 2.12, 0.14, 0.35, yellow);
      for (let d = from + 1.8; d < to - 1.6; d += 5.2) {
        for (const offset of [5.6, 8.9]) ribbon(frame, d - 1.2, d + 1.2, offset * side, 0.15, 0.351, white);
      }
    }
  }

  const crossingMarks: CrosswalkMark[] = [];
  const signalMounts: Parameters<typeof buildTrafficSignals>[1] = [];
  for (const [frame, center] of [[avenueFrameAt, j], [streetFrame, 0]] as const) {
    const avenue = frame === avenueFrameAt;
    for (const side of [-1, 1]) {
      const d = center + crossing * side;
      for (let offset = -half + 0.55; offset < half - 0.4; offset += 0.92) {
        const { x, z, heading } = frame(d, offset);
        crossingMarks.push({ x, z, y: 0.354, width: 0.47, length: 1.8, yaw: -heading });
      }
      const line = center + stop * side;
      const inbound = -side;
      const stopLine = frame(line, inbound * (half + 1.9) / 2);
      crossingMarks.push({
        x: stopLine.x, z: stopLine.z, y: 0.354, width: half - 1.9,
        length: 0.28, yaw: -stopLine.heading,
      });
      const mount = frame(d + side * 1.35, inbound * (half + 2.0));
      signalMounts.push({
        x: mount.x, z: mount.z,
        yaw: avenue ? -mount.heading + (side > 0 ? Math.PI : 0) : Math.PI / 2 + (side > 0 ? 0 : Math.PI),
        arm: 6.2, road: avenue ? 'avenue' : 'coastal', ground: 0.38,
      });
    }
  }

  // Each slip lane sweeps around a triangular island outside the two through carriageways.
  const bearings = [-Math.PI / 2, -Math.PI / 4, Math.PI / 2, Math.PI * 0.75, Math.PI * 1.5];
  for (let i = 0; i < 4; i++) {
    const a = bearings[i];
    const b = bearings[i + 1];
    const mid = (a + b) / 2;
    const corner = half / Math.sin((b - a) / 2);
    const point = (distance: number, lateral: number): AvenueFrame => ({
      x: NGO_QUYEN_JUNCTION.x + Math.sin(mid) * distance + Math.cos(mid) * lateral,
      z: NGO_QUYEN_JUNCTION.z + Math.cos(mid) * distance - Math.sin(mid) * lateral,
      heading: 0,
    });
    const apron = [point(corner - 6, 0), point(corner + 6, -10), point(corner + 16, 0), point(corner + 6, 10)];
    polygon(apron, 0.346, asphalt);
    polygon([point(corner + 0.7, 0), point(corner + 7, -4), point(corner + 7, 4)], 0.45, curb);
    polygon([point(corner + 1.5, 0), point(corner + 6.6, -3), point(corner + 6.6, 3)], 0.457, grass);
  }

  for (const [material, geometries] of parts) {
    const mesh = new THREE.Mesh(trackGeo(mergeGeometries(geometries)), material);
    mesh.receiveShadow = true;
    group.add(mesh);
    geometries.forEach((geometry) => geometry.dispose());
  }

  buildCrosswalkMarks(group, crossingMarks, white, trackGeo);
  return buildTrafficSignals(group, signalMounts, trackGeo, trackMat);
}
