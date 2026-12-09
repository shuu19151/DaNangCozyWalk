import { AVENUE_WALK_END_STATION, avenueTurnaround } from '../data/avenueWalk';
import { COASTAL_WALK_END, COASTAL_WALK_START, coastalTurnaround } from '../data/coastalWalk';
import {
  AVENUE_BEND_END, AVENUE_BEND_RADIUS, AVENUE_BEND_START, AVENUE_JUNCTION_DISTANCE,
  AVENUE_START_Z, NGO_QUYEN_JUNCTION,
} from '../data/avenueRoute';
import { AVENUE_WALK_ANCHOR } from '../data/eastSeaPark';
import { MY_KHE_BEACH_REGION } from '../data/regions/myKheBeach';
import { playableRegionAt, worldToMap } from '../data/worldMap';
import { getBayCurveOffsetZ } from './bayCurve';
import { resolvePlayerZone } from './playerZone';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  avenueCenterAt,
  avenueFrameAt,
  cameraRelativeMove,
  computeWaterAccelLambda,
  computeWaterMoveSpeed,
  groundHeightAt,
  resolveMovementWithCollisions,
  resolvePlayerMovementState,
  sampleDayCycle,
  SWIM_DEPTH_ENTER,
  SWIM_DEPTH_EXIT,
  SWIM_SPEED_FACTOR,
  WADE_DEPTH_ENTER,
  WADE_DEPTH_EXIT,
  WALK_SPEED,
  waterDepthAt,
  waterSurfaceYAt,
  worldVelocityToScreenDirection,
} from './math';
import type { ColliderAABB, PlayerMovementState, RegionBounds } from '../types/game';

const bounds: RegionBounds = {
  width: 40,
  depth: 30,
  tileSize: 1,
  playableMinX: -19,
  playableMaxX: 19,
  playableMinZ: -14,
  playableMaxZ: 7.4,
  shoreZ: 7.8,
  promenadeZStart: -14,
  promenadeZEnd: -5.5,
};

const swimBounds: RegionBounds = {
  ...bounds,
  playableMaxZ: 7.2,
  swimMaxZ: 24.0,
  waterLevel: 0.02,
};

test('cameraRelativeMove moves along screen axes at 0 and 90 degree yaw', () => {
  const m0 = cameraRelativeMove(1, 0, 0);
  assert.ok(Math.abs(m0.x - 1) < 1e-6);
  assert.ok(Math.abs(m0.z) < 1e-6);

  const mUp0 = cameraRelativeMove(0, 1, 0);
  assert.ok(Math.abs(mUp0.x) < 1e-6);
  assert.ok(Math.abs(mUp0.z + 1) < 1e-6);

  // Rotated +90 deg (Math.PI / 2): screen right maps to -Z
  const m90 = cameraRelativeMove(1, 0, Math.PI / 2);
  assert.ok(Math.abs(m90.x) < 1e-6);
  assert.ok(Math.abs(m90.z + 1) < 1e-6);
});

test('worldVelocityToScreenDirection maps velocity relative to camera', () => {
  assert.equal(worldVelocityToScreenDirection(1, 0, 0, 'down'), 'right');
  assert.equal(worldVelocityToScreenDirection(-1, 0, 0, 'down'), 'left');
  assert.equal(worldVelocityToScreenDirection(0, -1, 0, 'down'), 'up');
  assert.equal(worldVelocityToScreenDirection(0, 1, 0, 'up'), 'down');
  // At 90 deg yaw, moving -Z is screen right
  assert.equal(worldVelocityToScreenDirection(0, -1, Math.PI / 2, 'down'), 'right');
});

test('resolveMovementWithCollisions slides smoothly along AABB and clamps to bounds', () => {
  const colliders: ColliderAABB[] = [
    { id: 'cafe', minX: -2, maxX: 2, minZ: -8, maxZ: -5, tag: 'building' },
  ];

  // Moving diagonally into south face of cafe pushes Z out while allowing X slide
  const res = resolveMovementWithCollisions(0, -4.4, 0.5, -0.5, 0.45, colliders, bounds);
  assert.ok(res.z >= -5 + 0.45 - 1e-5, `expected z >= -4.55, got ${res.z}`);
  assert.ok(res.x > 0.2, `expected x slide > 0.2, got ${res.x}`);

  // Water shoreline clamp prevents land entities from walking into deep ocean
  const clamped = resolveMovementWithCollisions(0, 6.8, 0, 2.0, 0.45, colliders, bounds);
  assert.ok(clamped.z <= bounds.playableMaxZ - 0.45 + 1e-5);
});

test('groundHeightAt transitions cleanly from promenade to sand to sea bed', () => {
  const promY = groundHeightAt(0, -8, bounds);
  const drySandY = groundHeightAt(0, 0, bounds);
  const seaY = groundHeightAt(0, 12, bounds);
  assert.equal(promY, 0.24);
  assert.ok(drySandY < promY && drySandY > 0);
  assert.ok(seaY < -0.1);
});

test('sampleDayCycle produces valid Vietnamese periods, sunset golden hour, and night lamps', () => {
  const golden = sampleDayCycle(17.3 / 24);
  assert.equal(golden.periodLabel, 'Hoàng hôn');
  assert.ok(golden.goldenFactor > 0.7);
  assert.equal(golden.timeText, '17:18');

  const night = sampleDayCycle(22.5 / 24);
  assert.equal(night.periodLabel, 'Đêm biển');
  assert.ok(night.nightFactor > 0.85);

  const noon = sampleDayCycle(12 / 24);
  assert.equal(noon.periodLabel, 'Buổi trưa');
  assert.equal(noon.nightFactor, 0);
});

test('waterDepthAt increases smoothly from dry sand to shoreline to offshore ocean', () => {
  assert.equal(waterDepthAt(0, -8, swimBounds), 0);
  assert.equal(waterDepthAt(0, 0, swimBounds), 0);

  const shoreDepth = waterDepthAt(0, swimBounds.shoreZ + 0.1, swimBounds);
  const shallowDepth = waterDepthAt(0, swimBounds.shoreZ + 2.0, swimBounds);
  const deepDepth = waterDepthAt(0, swimBounds.shoreZ + 6.0, swimBounds);

  assert.ok(shoreDepth >= WADE_DEPTH_ENTER, `expected shore depth >= ${WADE_DEPTH_ENTER}, got ${shoreDepth}`);
  assert.ok(shallowDepth > shoreDepth && shallowDepth < SWIM_DEPTH_ENTER);
  assert.ok(deepDepth > SWIM_DEPTH_ENTER);

  const surfY = waterSurfaceYAt(0, swimBounds.shoreZ + 8.0, swimBounds, 2.5);
  assert.ok(Math.abs(surfY - 0.02) < 0.2);
});

test('resolvePlayerMovementState transitions cleanly with hysteresis and returns to shore', () => {
  let state: PlayerMovementState = 'WALKING';

  // Dry land -> stays WALKING
  state = resolvePlayerMovementState(state, 0);
  assert.equal(state, 'WALKING');

  // Inside deadband below WADE_DEPTH_ENTER -> still WALKING (no flicker)
  state = resolvePlayerMovementState(state, (WADE_DEPTH_EXIT + WADE_DEPTH_ENTER) * 0.5);
  assert.equal(state, 'WALKING');

  // Cross shallow enter threshold -> WADING
  state = resolvePlayerMovementState(state, WADE_DEPTH_ENTER + 0.01);
  assert.equal(state, 'WADING');

  // Slight dip inside deadband above WADE_DEPTH_EXIT -> stays WADING
  state = resolvePlayerMovementState(state, (WADE_DEPTH_EXIT + WADE_DEPTH_ENTER) * 0.5);
  assert.equal(state, 'WADING');

  // Enter deep water -> SWIMMING
  state = resolvePlayerMovementState(state, SWIM_DEPTH_ENTER + 0.02);
  assert.equal(state, 'SWIMMING');

  // Inside swim hysteresis deadband -> stays SWIMMING
  state = resolvePlayerMovementState(state, (SWIM_DEPTH_EXIT + SWIM_DEPTH_ENTER) * 0.5);
  assert.equal(state, 'SWIMMING');

  // Swim back toward shallow water -> WADING
  state = resolvePlayerMovementState(state, SWIM_DEPTH_EXIT - 0.02);
  assert.equal(state, 'WADING');

  // Walk back onto sandy beach -> WALKING
  state = resolvePlayerMovementState(state, WADE_DEPTH_EXIT - 0.01);
  assert.equal(state, 'WALKING');
});

test('swimming speed is 60% of walking speed and wading slows progressively with stronger water drag', () => {
  const walkSpd = computeWaterMoveSpeed(WALK_SPEED, 'WALKING', 0);
  const shallowWadeSpd = computeWaterMoveSpeed(WALK_SPEED, 'WADING', 0.1);
  const deepWadeSpd = computeWaterMoveSpeed(WALK_SPEED, 'WADING', 0.55);
  const swimSpd = computeWaterMoveSpeed(WALK_SPEED, 'SWIMMING', 1.1);

  assert.equal(walkSpd, WALK_SPEED);
  assert.ok(shallowWadeSpd < walkSpd && deepWadeSpd < shallowWadeSpd);
  assert.ok(Math.abs(swimSpd - WALK_SPEED * SWIM_SPEED_FACTOR) < 1e-6);
  assert.ok(Math.abs(swimSpd / walkSpd - 0.6) < 1e-6);

  // Water resistance reduces accel/decel lambda smoothly
  assert.ok(computeWaterAccelLambda('SWIMMING', true) < computeWaterAccelLambda('WADING', true));
  assert.ok(computeWaterAccelLambda('WADING', true) < computeWaterAccelLambda('WALKING', true));
  assert.ok(computeWaterAccelLambda('SWIMMING', false) < computeWaterAccelLambda('WALKING', false));
});

test('swimming allows crossing shore, respects offshore boundary, and preserves solid collisions', () => {
  const colliders: ColliderAABB[] = [
    { id: 'boat-0', minX: 7.5, maxX: 9.7, minZ: 4.2, maxZ: 6.3, tag: 'prop' },
    { id: 'rock-sea', minX: -1.0, maxX: 1.0, minZ: 11.0, maxZ: 13.0, tag: 'prop' },
  ];

  // Player (allowSwimming=true) walks past playableMaxZ into ocean
  const intoSea = resolveMovementWithCollisions(0, 6.8, 0, 3.0, 0.42, colliders, swimBounds, true);
  assert.ok(intoSea.z > swimBounds.shoreZ, `expected z > shoreZ, got ${intoSea.z}`);

  // Land entity (allowSwimming=false) stays clamped at playableMaxZ
  const landBound = resolveMovementWithCollisions(0, 6.8, 0, 3.0, 0.42, colliders, swimBounds, false);
  assert.ok(landBound.z <= swimBounds.playableMaxZ - 0.42 + 1e-5);

  // Offshore rock still blocks swimming player
  const hitRock = resolveMovementWithCollisions(0, 10.4, 0, 1.2, 0.42, colliders, swimBounds, true);
  assert.ok(hitRock.z <= 11.0 - 0.42 + 1e-5, `expected blocked by rock, got z=${hitRock.z}`);

  // Offshore boundary clamps player at swimMaxZ - radius
  const farOut = resolveMovementWithCollisions(3, 23.0, 0, 5.0, 0.42, colliders, swimBounds, true);
  assert.ok(farOut.z <= swimBounds.swimMaxZ! - 0.42 + 1e-5);

  // Returning to shore transitions cleanly from SWIMMING -> WADING -> WALKING
  let curZ = 15.0;
  let state: PlayerMovementState = resolvePlayerMovementState('WALKING', waterDepthAt(3, curZ, swimBounds));
  assert.equal(state, 'SWIMMING');
  let sawWading = false;
  while (curZ > 2.0) {
    const next = resolveMovementWithCollisions(3, curZ, 0, -0.5, 0.42, colliders, swimBounds, true);
    curZ = next.z;
    state = resolvePlayerMovementState(state, waterDepthAt(3, curZ, swimBounds));
    if (state === 'WADING') sawWading = true;
  }
  assert.ok(sawWading, 'expected to pass through WADING while returning to shore');
  assert.equal(state, 'WALKING');
});

test('holding run increases land speed and preserves wading and swimming speeds', () => {
  assert.equal(computeWaterMoveSpeed(WALK_SPEED, 'WALKING', 0, true), WALK_SPEED * 1.6);
  for (const state of ['WADING', 'SWIMMING'] as const) {
    assert.equal(computeWaterMoveSpeed(WALK_SPEED, state, 1, true), computeWaterMoveSpeed(WALK_SPEED, state, 1));
  }
});


test('the coast connects to the avenue, and either sidewalk leads down to the traffic lanes', () => {
  const { bounds, id } = MY_KHE_BEACH_REGION;
  const radius = 0.42;
  const waypoints = [
    [-22.5, -16.8], [-22.5, -33.05], [-15, -33.05],
    [-15, -35.8], [15, -35.8], [15, -99], [15, -35.8],
    [-15, -35.8], [-15, -99],
  ];
  let [x, z] = waypoints[0];
  for (const [targetX, targetZ] of waypoints.slice(1)) {
    const steps = Math.ceil(Math.hypot(targetX - x, targetZ - z) / 0.1);
    for (let step = steps; step > 0; step--) {
      ({ x, z } = resolveMovementWithCollisions(
        x, z, (targetX - x) / step, (targetZ - z) / step, radius, [], bounds,
      ));
    }
    assert.ok(Math.hypot(x - targetX, z - targetZ) < 0.01, `blocked before ${targetX}, ${targetZ}`);
  }
  assert.equal(resolveMovementWithCollisions(x, z, 0, -5, radius, [], bounds).z, -104);
  assert.equal(resolveMovementWithCollisions(x, z, 5, 0, radius, [], bounds).x, -10);
  assert.equal(groundHeightAt(x, z, bounds), 0.38);
  assert.equal(playableRegionAt(worldToMap(id, AVENUE_WALK_ANCHOR.x, AVENUE_WALK_ANCHOR.z)!), id);
  assert.equal(playableRegionAt(worldToMap(id, -8, -70)!), id);
  assert.equal(playableRegionAt(worldToMap(id, 0, -70)!), undefined);
});

test('connected pedestrian paths admit crossings and keep the player on sidewalks', () => {
  const connected: RegionBounds = {
    ...bounds,
    pedestrianPaths: [
      { minX: -1.6, maxX: 1.6, minZ: -22, maxZ: -13 },
      { minX: -8, maxX: 8, minZ: -22, maxZ: -20 },
      { minX: 6, maxX: 8, minZ: -30, maxZ: -20 },
    ],
  };
  const step = (x: number, z: number, dx: number, dz: number) =>
    resolveMovementWithCollisions(x, z, dx, dz, 0.42, [], connected);

  assert.deepEqual(step(0, -13.5, 0, -0.2), { x: 0, z: -13.7 });
  assert.deepEqual(step(4, -13.5, 0, -0.2), { x: 4, z: -13.58 });
  assert.deepEqual(step(1, -21, 0.3, 0), { x: 1.3, z: -21 });
  assert.deepEqual(step(7, -21.2, 0, -0.3), { x: 7, z: -21.5 });
  assert.deepEqual(step(6.5, -25, -0.3, 0), { x: 6.42, z: -25 });

  const swimming = { ...connected, swimMaxZ: swimBounds.swimMaxZ };
  assert.deepEqual(
    resolveMovementWithCollisions(0, 9, 0, 0.5, 0.42, [], swimming, true),
    { x: 0, z: 9.5 },
  );
  assert.deepEqual(
    resolveMovementWithCollisions(0, -13.5, 0, -0.2, 0.42, [], swimming, true),
    { x: 0, z: -13.7 },
  );
});


test('Phạm Văn Đồng runs west from the park and turns 45 degrees north before Ngô Quyền', () => {
  assert.deepEqual(avenueCenterAt(0), { x: 0, z: AVENUE_START_Z, heading: 0 });
  assert.equal(avenueCenterAt(AVENUE_BEND_START - 1).heading, 0);
  assert.equal(avenueCenterAt(AVENUE_BEND_END + 1).heading, Math.PI / 4);
  assert.deepEqual(avenueCenterAt(AVENUE_JUNCTION_DISTANCE), NGO_QUYEN_JUNCTION);
  const stub = avenueCenterAt(AVENUE_JUNCTION_DISTANCE + 8);
  assert.ok(stub.x > NGO_QUYEN_JUNCTION.x && stub.z < NGO_QUYEN_JUNCTION.z);
  assert.ok(Math.abs((stub.x - NGO_QUYEN_JUNCTION.x) + (stub.z - NGO_QUYEN_JUNCTION.z)) < 1e-9);
});

test('the inland route and lane offsets are continuous across both arc joints', () => {
  for (const joint of [AVENUE_BEND_START, AVENUE_BEND_END]) {
    for (const offset of [-15, 0, 15]) {
      const before = avenueFrameAt(joint - 1e-7, offset);
      const after = avenueFrameAt(joint + 1e-7, offset);
      assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 1e-6);
      assert.ok(Math.abs(after.heading - before.heading) < 1e-6);
    }
  }

  const mid = AVENUE_BEND_START + AVENUE_BEND_RADIUS * Math.PI / 8;
  const center = avenueCenterAt(mid);
  const scratch = { x: 0, z: 0, heading: 0 };
  assert.equal(avenueFrameAt(mid, 10.6, scratch), scratch);
  assert.ok(scratch.x > center.x && scratch.z > center.z);
  assert.ok(Math.abs(Math.hypot(scratch.x - center.x, scratch.z - center.z) - 10.6) < 1e-9);
});

test('both sides of Phạm Văn Đồng reach the turnarounds across Ngô Quyền at walk and run speeds', () => {
  const { bounds } = MY_KHE_BEACH_REGION;
  for (const step of [0.14, 0.32]) {
    for (const side of [-1, 1]) {
      const radius = step === 0.14 ? 0.38 : 0.42;
      const offset = side * 8.4;
      const end = AVENUE_WALK_END_STATION - 1;
      let p = avenueFrameAt(2, offset);
      for (const direction of [1, -1]) {
        const start = direction === 1 ? 2 : end;
        const destination = direction === 1 ? end : 2;
        for (let d = start; direction * (destination - d) >= 0; d += direction * step) {
          const next = avenueFrameAt(d, offset);
          const actual = resolveMovementWithCollisions(p.x, p.z, next.x - p.x, next.z - p.z, radius, [], bounds);
          assert.ok(Math.hypot(actual.x - next.x, actual.z - next.z) < 0.03,
            `side ${side}, station ${d.toFixed(2)}, got ${actual.x}, ${actual.z}`);
          p = { ...actual, heading: next.heading };
        }
      }
      const limit = avenueFrameAt(AVENUE_WALK_END_STATION + 2, offset);
      const actual = resolveMovementWithCollisions(limit.x, limit.z, 0, 0, radius, [], bounds);
      assert.ok(Math.hypot(actual.x - limit.x, actual.z - limit.z) > 2);
    }
  }
});

test('road elevations change at the curb and solid landscaping is excluded', () => {
  const { bounds } = MY_KHE_BEACH_REGION;
  assert.equal(groundHeightAt(8, -74, bounds), 0.34);
  assert.ok(groundHeightAt(13.5, -74, bounds) > 0.34);
  assert.equal(groundHeightAt(15, -74, bounds), 0.38);
  for (const { x, z } of [{ x: 0, z: -108 }, { x: 0, z: -70 }, avenueTurnaround(1).planter]) {
    const resolved = resolveMovementWithCollisions(x, z, 0, 0, 0.42, [], bounds);
    assert.ok(Math.hypot(resolved.x - x, resolved.z - z) >= 1);
  }
});

test('Võ Nguyên Giáp allows continuous west-to-east walking on sidewalks and lanes at walk and run speeds', () => {
  const { bounds } = MY_KHE_BEACH_REGION;
  for (const step of [0.14, 0.32]) {
    const radius = step === 0.14 ? 0.38 : 0.42;
    for (const dz of [-33.9, -29.4, -21.4, -17.3]) {
      let x = 0;
      let z = dz;
      for (const targetX of [COASTAL_WALK_START + 3.5, COASTAL_WALK_END - 3.5]) {
        const dir = Math.sign(targetX - x);
        while (dir * (targetX - x) > step) {
          const nextX = x + dir * step;
          const nextZ = getBayCurveOffsetZ(nextX) + dz;
          const actual = resolveMovementWithCollisions(x, z, nextX - x, nextZ - z, radius, [], bounds);
          assert.ok(
            Math.hypot(actual.x - nextX, actual.z - nextZ) < 0.04,
            `blocked at dz=${dz}, x=${nextX.toFixed(2)}, got (${actual.x.toFixed(2)}, ${actual.z.toFixed(2)})`,
          );
          x = actual.x;
          z = actual.z;
        }
      }
    }
  }
});

test('eastern curved Võ Nguyên Giáp keeps street elevation above water and blocks medians and turnarounds', () => {
  const { bounds } = MY_KHE_BEACH_REGION;
  for (const x of [76, 82, 90, COASTAL_WALK_END - 0.5]) {
    const curveZ = getBayCurveOffsetZ(x);
    assert.ok(curveZ - 17.3 > bounds.promenadeZEnd, `expected east curveZ-17.3 > ${bounds.promenadeZEnd}`);
    assert.equal(groundHeightAt(x, curveZ - 33.9, bounds), 0.38);
    assert.equal(groundHeightAt(x, curveZ - 21.4, bounds), 0.28);
    assert.equal(groundHeightAt(x, curveZ - 17.3, bounds), 0.24);
    assert.equal(waterDepthAt(x, curveZ - 17.3, bounds), 0);
  }

  for (const obstacle of [
    { x: -50, z: -25.4 },
    { x: 65, z: getBayCurveOffsetZ(65) - 25.4 },
    coastalTurnaround('west', 'land').planter,
    coastalTurnaround('east', 'sea').planter,
  ]) {
    const resolved = resolveMovementWithCollisions(obstacle.x, obstacle.z, 0, 0, 0.42, [], bounds);
    assert.ok(Math.hypot(resolved.x - obstacle.x, resolved.z - obstacle.z) >= 0.9);
  }

  const westClamp = resolveMovementWithCollisions(COASTAL_WALK_START + 0.5, -21.4, -3, 0, 0.42, [], bounds);
  assert.ok(westClamp.x >= COASTAL_WALK_START + 0.41);
  const eastClamp = resolveMovementWithCollisions(
    COASTAL_WALK_END - 0.5,
    getBayCurveOffsetZ(COASTAL_WALK_END - 0.5) - 21.4,
    3,
    0,
    0.42,
    [],
    bounds,
  );
  assert.ok(eastClamp.x <= COASTAL_WALK_END - 0.41);
});

test('resolvePlayerZone distinguishes Mỹ Khê beach, curved Võ Nguyên Giáp, and Phạm Văn Đồng', () => {
  const regionId = MY_KHE_BEACH_REGION.id;
  assert.equal(resolvePlayerZone(regionId, 0, -4).id, 'my-khe-beach');
  assert.equal(resolvePlayerZone(regionId, 0, -25).id, 'vo-nguyen-giap');
  assert.equal(resolvePlayerZone(regionId, -60, -30).id, 'vo-nguyen-giap');
  assert.equal(resolvePlayerZone(regionId, 90, getBayCurveOffsetZ(90) - 18).id, 'vo-nguyen-giap');
  assert.equal(resolvePlayerZone(regionId, 0, -45).id, 'pham-van-dong');
  // Hysteresis keeps my-khe-beach until crossing the border margin, then switches cleanly
  assert.equal(resolvePlayerZone(regionId, 0, -17.3, 'my-khe-beach').id, 'vo-nguyen-giap');
  assert.equal(resolvePlayerZone(regionId, 0, 2.0, 'vo-nguyen-giap').id, 'my-khe-beach');
});

test('midblock crosswalks at x=-44 and x=48 cross cleanly between seaward and landward sidewalks', () => {
  const { bounds } = MY_KHE_BEACH_REGION;
  for (const crossX of [-44, 48]) {
    const curveZ = getBayCurveOffsetZ(crossX);
    assert.equal(groundHeightAt(crossX, curveZ - 25.4, bounds), 0.28);
    let x = crossX;
    let z = curveZ - 17.5;
    const targetZ = curveZ - 34.0;
    for (let step = 0; step < 30 && z > targetZ; step++) {
      const actual = resolveMovementWithCollisions(x, z, 0, -0.6, 0.42, [], bounds);
      assert.ok(actual.z < z - 0.3, `blocked crossing at x=${crossX} z=${z}`);
      x = actual.x;
      z = actual.z;
    }
    assert.ok(z <= targetZ, `did not reach land sidewalk at x=${crossX}: z=${z}`);
  }
});
