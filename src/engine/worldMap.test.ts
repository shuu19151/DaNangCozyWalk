import { AVENUE_WALK_END_STATION } from '../data/avenueWalk';
import { AVENUE_BEND_END, AVENUE_BEND_START, AVENUE_JUNCTION_DISTANCE, NGO_QUYEN_JUNCTION } from '../data/avenueRoute';
import { avenueFrameAt } from './math';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getZoneById } from '../data/zones';
import { AVENUE_SIDEWALK_START_Z, AVENUE_WALK_END_Z, EAST_SEA_PARK } from '../data/eastSeaPark';
import { COASTAL_WALK_END, COASTAL_WALK_START, coastalTurnaround } from '../data/coastalWalk';
import { getBayCurveOffsetZ } from './bayCurve';
import { MY_KHE_BEACH_REGION } from '../data/regions/myKheBeach';
import { isPlayableMapPoint, mapDistanceMeters, mapHeading, mapToWorld, mapToWorldXZ, worldToMap, worldXZToMap } from '../data/worldMap';
import {
  fromLocalMapPoint, LOCAL_MAP_VIEW, projectMapPoint, REGIONAL_MAP_VIEW,
  toLocalMapPoint, unprojectMapPoint,
} from '../data/mapProjection';
import { getWorldMapPlayer } from '../data/worldMapState';

const regionId = MY_KHE_BEACH_REGION.id;
const zone = getZoneById(regionId)!;
const project = (x: number, z: number) => worldToMap(regionId, x, z)!;

test('Mỹ Khê map projects north and east consistently across land, roads and swimmable sea', () => {
  const shore = project(0, MY_KHE_BEACH_REGION.bounds.shoreZ);
  assert.ok(project(15, 7.8).v < shore.v);
  assert.ok(project(0, 18).u > shore.u);
  assert.ok(project(0, -12).u < shore.u);
  for (const [x, z] of [[0.2, -4.2], [-15, -40], [-28, 19], [-22.5, -27]]) {
    const point = project(x, z);
    const world = mapToWorld(regionId, point)!;
    assert.ok(Math.abs(world.x - x) < 1e-9);
    assert.ok(Math.abs(world.z - z) < 1e-9);
    assert.equal(isPlayableMapPoint(point), true);
  }
  assert.equal(isPlayableMapPoint(project(0, 32)), false);
  assert.equal(isPlayableMapPoint(project(8, -25)), true);
  assert.equal(isPlayableMapPoint(project(40, -10)), false);
  assert.equal(isPlayableMapPoint(project(-40, -50)), false);
});

test('map heading is location independent and follows world east and west', () => {
  const east = { regionId, zone, x: 0, y: 0, z: 15, facingX: 0, facingZ: 1 };
  assert.equal(mapHeading(east), 90);
  assert.equal(mapHeading({ ...east, x: -25, z: -10, facingZ: -1 }), -90);
  assert.ok(Math.abs(mapHeading({ ...east, facingX: 1, facingZ: 0 })) < 15);
});

test('map state handles local place names and regions without a projection', () => {
  const pose = { regionId, zone, x: 0, y: 0.24, z: -11, facingX: 0, facingZ: 1 };
  const park = getWorldMapPlayer(pose);
  assert.equal(park.location, zone.mapLabel);
  assert.deepEqual(park.point, project(0, -11));
  const future = getWorldMapPlayer({ ...pose, regionId: 'future-city', zone });
  assert.equal(future.location, zone.mapLabel);
  assert.equal(future.point, undefined);
});

test('the East Sea Park sidewalk and modeled Ngô Quyền junction hit fixed local pixels', () => {
  const fixtures = [
    { x: -14.5, z: AVENUE_SIDEWALK_START_Z - 2, px: 223.6, py: 129.5 },
    { ...NGO_QUYEN_JUNCTION, px: 61.8599, py: 82.7990 },
  ];
  for (const { x, z, px, py } of fixtures) {
    const p = toLocalMapPoint(project(x, z));
    assert.ok(Math.hypot(p.u * LOCAL_MAP_VIEW.width - px, p.v * LOCAL_MAP_VIEW.height - py) < 0.05);
    assert.equal(isPlayableMapPoint(fromLocalMapPoint(p)), true);
  }
});

test('the local crop includes the beach, swimming bounds, all approach paths and the full avenue', () => {
  const b = MY_KHE_BEACH_REGION.bounds;
  const corners = [
    { x: b.playableMinX, z: b.playableMinZ },
    { x: b.playableMaxX, z: b.swimMaxZ! },
    ...(b.pedestrianPaths ?? []).flatMap((p) => [{ x: p.minX, z: p.minZ }, { x: p.maxX, z: p.maxZ }]),
    ...(b.streetWalkSurfaces ?? []).flatMap(({ vertices }) => vertices),
  ];
  for (const { x, z } of corners) {
    const { u, v } = projectMapPoint(LOCAL_MAP_VIEW, x, z);
    assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1);
  }
});

test('linear map views round-trip metre coordinates and preserve lateral distances', () => {
  for (const view of [LOCAL_MAP_VIEW, REGIONAL_MAP_VIEW]) {
    for (const x of [-15, 0, 15]) {
      for (const z of [-230, -140, EAST_SEA_PARK.secondJunctionZ, AVENUE_WALK_END_Z, -36.4, 24]) {
        const p = projectMapPoint(view, x, z);
        const w = unprojectMapPoint(view, p);
        assert.ok(Math.hypot(x - w.x, z - w.z) < 1e-6);
      }
    }
    const left = projectMapPoint(view, -16.5, -36.4);
    const right = projectMapPoint(view, 16.5, -36.4);
    assert.ok(Math.abs((left.v - right.v) * view.height * view.metresPerPixel - 33) < 1e-6);
  }
  assert.ok(Math.abs(mapDistanceMeters(worldXZToMap(0, 0), worldXZToMap(3, 4)) - 5) < 1e-6);
});

test('the projected avenue centerline measures its real station length in both views', () => {
  for (const view of [LOCAL_MAP_VIEW, REGIONAL_MAP_VIEW]) {
    for (const end of [AVENUE_JUNCTION_DISTANCE, AVENUE_WALK_END_STATION]) {
      const stations = [0, AVENUE_BEND_START, AVENUE_BEND_END, end];
      let sum = 0;
      for (let segment = 1; segment < stations.length; segment++) {
        const start = stations[segment - 1];
        const length = stations[segment] - start;
        const steps = Math.ceil(length / 0.25);
        for (let i = 0; i < steps; i++) {
          const a = avenueFrameAt(start + length * i / steps, 0);
          const b = avenueFrameAt(start + length * (i + 1) / steps, 0);
          const from = projectMapPoint(view, a.x, a.z);
          const to = projectMapPoint(view, b.x, b.z);
          sum += Math.hypot((from.u - to.u) * view.width, (from.v - to.v) * view.height) * view.metresPerPixel;
        }
      }
      assert.ok(Math.abs(sum - end) < 0.01, `projected ${sum} m, expected ${end} m`);
    }
  }
});

test('the new road and both turnarounds round-trip through the map while the Ngô Quyền arms remain outside', () => {
  const junction = mapToWorldXZ(project(NGO_QUYEN_JUNCTION.x, NGO_QUYEN_JUNCTION.z));
  assert.ok(Math.hypot(junction.x - NGO_QUYEN_JUNCTION.x, junction.z - NGO_QUYEN_JUNCTION.z) < 1e-6);
  for (const distance of [115, 145, AVENUE_JUNCTION_DISTANCE, AVENUE_WALK_END_STATION - 1]) {
    for (const offset of [-15, -7, 7, 15]) {
      const { x, z } = avenueFrameAt(distance, offset);
      const point = project(x, z);
      const world = mapToWorld(regionId, point)!;
      assert.ok(Math.hypot(world.x - x, world.z - z) < 1e-5);
      const atPlanter = distance === AVENUE_WALK_END_STATION - 1 && Math.abs(offset) === 15;
      assert.equal(isPlayableMapPoint(point), !atPlanter);
    }
  }
  for (const x of [NGO_QUYEN_JUNCTION.x - 50, NGO_QUYEN_JUNCTION.x + 50]) {
    assert.equal(isPlayableMapPoint(project(x, NGO_QUYEN_JUNCTION.z)), false);
  }
  assert.equal(isPlayableMapPoint(worldXZToMap(junction.x, -265)), false);
});

test('Võ Nguyên Giáp unlocks full west-to-east curved corridor while excluding medians and planters', () => {
  for (const x of [COASTAL_WALK_START + 2.5, -44, 0, 24, 60, COASTAL_WALK_END - 2.5]) {
    const curveZ = getBayCurveOffsetZ(x);
    assert.equal(isPlayableMapPoint(project(x, curveZ - 33.9)), true, `land sidewalk x=${x}`);
    assert.equal(isPlayableMapPoint(project(x, curveZ - 29.4)), true, `land road x=${x}`);
    assert.equal(isPlayableMapPoint(project(x, curveZ - 21.4)), true, `sea road x=${x}`);
    assert.equal(isPlayableMapPoint(project(x, curveZ - 17.3)), true, `sea sidewalk x=${x}`);
  }
  assert.equal(isPlayableMapPoint(project(-50, -25.4)), false);
  assert.equal(isPlayableMapPoint(project(60, getBayCurveOffsetZ(60) - 25.4)), false);
  for (const end of ['west', 'east'] as const) {
    for (const side of ['land', 'sea'] as const) {
      const { x, z } = coastalTurnaround(end, side).planter;
      assert.equal(isPlayableMapPoint(project(x, z)), false, `planter ${end}-${side}`);
    }
  }
  assert.equal(isPlayableMapPoint(project(COASTAL_WALK_START - 2, -25)), false);
  assert.equal(isPlayableMapPoint(project(COASTAL_WALK_END + 2, getBayCurveOffsetZ(COASTAL_WALK_END + 2) - 25)), false);
});
