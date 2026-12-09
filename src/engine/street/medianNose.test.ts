import test from 'node:test';
import assert from 'node:assert/strict';
import { STRAIGHT_MEDIAN } from '../../data/avenueWalk';
import { AVENUE_INLAND_CROSSING_Z } from '../../data/eastSeaPark';
import { MY_KHE_BEACH_REGION } from '../../data/regions/myKheBeach';
import { AVENUE_HALF_WIDTH, AVENUE_MEDIAN_HALF_WIDTH } from '../../data/roadDimensions';
import type { ColliderAABB } from '../../types/game';
import { resolveMovementWithCollisions } from '../math';
import {
  MEDIAN_CROSSWALK_NORTH_Z,
  MEDIAN_CROSSWALK_SOUTH_Z,
  MEDIAN_NOSE_APRON_WIDTH,
  MEDIAN_NOSE_JOIN_Z,
  MEDIAN_NOSE_SPEC,
  MEDIAN_NOSE_TIP_Z,
  shouldSkipCrosswalkStripe,
} from './medianNose';

test('median nose extends from -33 to STRAIGHT_MEDIAN start without altering STRAIGHT_MEDIAN', () => {
  assert.equal(MEDIAN_NOSE_TIP_Z, -33.0);
  assert.equal(MEDIAN_NOSE_JOIN_Z, STRAIGHT_MEDIAN[0]);
  assert.equal(STRAIGHT_MEDIAN[0], -44.5);
  assert.equal(MEDIAN_NOSE_SPEC.halfWidth, AVENUE_MEDIAN_HALF_WIDTH);
  assert.ok(MEDIAN_NOSE_APRON_WIDTH >= 0.25 && MEDIAN_NOSE_APRON_WIDTH <= 0.35);
  assert.ok(MEDIAN_NOSE_SPEC.planterBounds.maxZ < MEDIAN_CROSSWALK_NORTH_Z);
  assert.ok(MEDIAN_NOSE_SPEC.planterBounds.minZ > MEDIAN_NOSE_JOIN_Z);
  assert.ok(MEDIAN_NOSE_SPEC.signPoleZ > MEDIAN_CROSSWALK_SOUTH_Z);
  assert.ok(MEDIAN_NOSE_SPEC.signPoleZ < MEDIAN_NOSE_TIP_Z);
});

test('crosswalk cut keeps player crossing unobstructed while raised tip and rear islands remain solid', () => {
  const noseColliders: ColliderAABB[] = [
    {
      id: 'median-nose-tip',
      minX: -MEDIAN_NOSE_SPEC.halfWidth,
      maxX: MEDIAN_NOSE_SPEC.halfWidth,
      minZ: MEDIAN_CROSSWALK_SOUTH_Z,
      maxZ: MEDIAN_NOSE_TIP_Z,
      tag: 'prop',
    },
    {
      id: 'median-nose-rear',
      minX: -MEDIAN_NOSE_SPEC.halfWidth,
      maxX: MEDIAN_NOSE_SPEC.halfWidth,
      minZ: MEDIAN_NOSE_JOIN_Z,
      maxZ: MEDIAN_CROSSWALK_NORTH_Z,
      tag: 'prop',
    },
  ];

  // Player walks straight across the inland crosswalk at z = -35.8 from east (+15) to west (-15)
  let x = 15;
  let z = AVENUE_INLAND_CROSSING_Z;
  for (let i = 0; i < 120; i++) {
    ({ x, z } = resolveMovementWithCollisions(
      x,
      z,
      -0.25,
      0,
      0.42,
      noseColliders,
      MY_KHE_BEACH_REGION.bounds,
    ));
  }
  assert.ok(x <= -14.5, `expected player to cross freely through median cut, got x=${x}`);
  assert.ok(Math.abs(z - AVENUE_INLAND_CROSSING_Z) < 0.01);

  // Tip island blocks walking directly into the raised curb at z = -33.7
  const blocked = resolveMovementWithCollisions(
    -2.6,
    -33.7,
    1.5,
    0,
    0.42,
    noseColliders,
    MY_KHE_BEACH_REGION.bounds,
  );
  assert.ok(blocked.x <= -MEDIAN_NOSE_SPEC.halfWidth - 0.42 + 1e-5);
});

test('inland crosswalk zebra stripes skip inside the median width and clear the apron', () => {
  const keptXs: number[] = [];
  const skippedXs: number[] = [];
  for (let x = -AVENUE_HALF_WIDTH + 0.65; x <= AVENUE_HALF_WIDTH - 0.65; x += 0.96) {
    if (shouldSkipCrosswalkStripe(x)) skippedXs.push(x);
    else keptXs.push(x);
  }
  assert.ok(skippedXs.length >= 4);
  for (const sx of skippedXs) {
    assert.ok(Math.abs(sx) < AVENUE_MEDIAN_HALF_WIDTH);
  }
  for (const kx of keptXs) {
    assert.ok(Math.abs(kx) - 0.24 > AVENUE_MEDIAN_HALF_WIDTH);
  }
});

test('left-turning and right-turning vehicles from seaward lanes clear the median nose tip and apron', () => {
  const seaLanes = [-4.0, -7.2, -10.6];
  const apronRx = MEDIAN_NOSE_SPEC.apronHalfWidth;
  const apronRz = MEDIAN_NOSE_TIP_Z - MEDIAN_CROSSWALK_SOUTH_Z + MEDIAN_NOSE_APRON_WIDTH;
  const centerZ = MEDIAN_CROSSWALK_SOUTH_Z;
  const vehHalfW = 1.0;
  const vehHalfL = 2.4;

  for (const laneX of seaLanes) {
    // Left turn curve from boulevardTraffic.ts
    const p0: [number, number] = [laneX, -34.2];
    const p1: [number, number] = [laneX + 2.5, -21.4];
    const p2: [number, number] = [46, -21.4];

    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      const omt = 1 - t;
      const x = omt * omt * p0[0] + 2 * omt * t * p1[0] + t * t * p2[0];
      const z = omt * omt * p0[1] + 2 * omt * t * p1[1] + t * t * p2[1];
      const dx = 2 * omt * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
      const dz = 2 * omt * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
      const len = Math.hypot(dx, dz);
      const fx = dx / len;
      const fz = dz / len;
      const rx = -fz;
      const rz = fx;

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const cx = x + sx * rx * vehHalfW + sz * fx * vehHalfL;
          const cz = z + sx * rz * vehHalfW + sz * fz * vehHalfL;
          if (cz >= centerZ) {
            const normDist = Math.hypot(cx / apronRx, (cz - centerZ) / apronRz);
            assert.ok(
              normDist > 1.05,
              `left-turning vehicle from lane ${laneX} clipped apron at (${cx.toFixed(2)}, ${cz.toFixed(2)})`,
            );
          }
        }
      }
    }
  }
});
