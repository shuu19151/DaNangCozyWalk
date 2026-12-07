import test from 'node:test';
import assert from 'node:assert/strict';
import { getZoneById } from '../data/zones';
import { AVENUE_SIDEWALK_START_Z, AVENUE_WALK_END_Z, EAST_SEA_PARK } from '../data/eastSeaPark';
import { MY_KHE_BEACH_REGION } from '../data/regions/myKheBeach';
import { isPlayableMapPoint, mapHeading, mapToWorld, mapToWorldXZ, worldToMap, worldXZToMap } from '../data/worldMap';
import { AVENUE_END_Z_ON_MAP, CROSS_Z_ON_MAP, latLngToWorldXZ } from '../data/mapRegions';
import { mapLandmarks } from '../data/mapLandmarks';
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
  assert.equal(isPlayableMapPoint(project(8, -25)), false);
  const lighthouse = mapLandmarks.find(({ icon }) => icon === 'lighthouse')!;
  assert.equal(isPlayableMapPoint(worldXZToMap(lighthouse.worldX, lighthouse.worldZ)), false);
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

test('Phạm Văn Đồng sidewalk projects to the corner next to East Sea Park', () => {
  const point = project(-14.5, AVENUE_SIDEWALK_START_Z - 2);
  const corner = worldXZToMap(-3.2, -22.8);
  assert.ok(Math.abs(point.u - corner.u) < 0.001);
  assert.ok(Math.abs(point.v - corner.v) < 0.001);
  assert.ok(isPlayableMapPoint(point));
  assert.deepEqual(project(0, -10), worldXZToMap(0, -10));
});

test('the second junction and turnaround signs map east of Ngô Quyền and the Hàn River', () => {
  const [, eastBankZ] = latLngToWorldXZ(16.072, 108.229);
  assert.ok(AVENUE_END_Z_ON_MAP + 3 < -22.8);
  const junction = mapToWorldXZ(project(0, EAST_SEA_PARK.secondJunctionZ));
  assert.ok(Math.abs(junction.z - AVENUE_END_Z_ON_MAP) < 1e-6);

  for (const x of [-15, 15]) {
    for (const z of [AVENUE_WALK_END_Z, AVENUE_WALK_END_Z - 0.35]) {
      const end = mapToWorldXZ(project(x, z));
      assert.ok(end.z > eastBankZ);
      assert.ok(end.z > CROSS_Z_ON_MAP);
      assert.ok(end.z > AVENUE_END_Z_ON_MAP && end.z - AVENUE_END_Z_ON_MAP <= 3 + 1e-6);
    }
  }
});

test('the avenue projection is invertible and monotonic through each depth anchor', () => {
  const depths = [
    -140, EAST_SEA_PARK.secondJunctionZ, AVENUE_WALK_END_Z,
    AVENUE_SIDEWALK_START_Z, EAST_SEA_PARK.rearZ, 0,
  ];
  for (const x of [-15, 0, 15]) {
    for (const z of depths) {
      const world = mapToWorld(regionId, project(x, z))!;
      assert.ok(Math.hypot(world.x - x, world.z - z) < 1e-6);
    }
    for (let z = -140; z < 0; z += 0.25) {
      assert.ok(project(x, z + 0.25).u > project(x, z).u);
    }
  }
});
