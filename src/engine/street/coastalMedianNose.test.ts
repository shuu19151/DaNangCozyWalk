import test from 'node:test';
import assert from 'node:assert/strict';
import { AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X } from '../../data/eastSeaPark';
import { MY_KHE_BEACH_REGION } from '../../data/regions/myKheBeach';
import { COASTAL_ROAD_EDGES } from '../../data/roadDimensions';
import { COASTAL_JUNCTION_CLEARANCE, COASTAL_MEDIAN_RUNS } from '../../data/roadProfiles';
import type { ColliderAABB } from '../../types/game';
import { getBayCurveOffsetZ } from '../bayCurve';
import { resolveMovementWithCollisions } from '../math';
import {
  COASTAL_MEDIAN_CENTER_Z,
  COASTAL_MEDIAN_HALF_WIDTH,
  COASTAL_MEDIAN_NOSE_SPECS,
  COASTAL_NOSE_APRON_WIDTH,
  COASTAL_NOSE_JOIN_ABS_X,
  COASTAL_NOSE_TIP_ABS_X,
  shouldSkipCoastalCrosswalkStripe,
} from './coastalMedianNose';

test('coastal median noses span ±19.4 to ±28.5 on both arms without altering COASTAL_MEDIAN_RUNS', () => {
  assert.equal(COASTAL_MEDIAN_CENTER_Z, (COASTAL_ROAD_EDGES.landMedianZ + COASTAL_ROAD_EDGES.seaMedianZ) * 0.5);
  assert.equal(COASTAL_MEDIAN_HALF_WIDTH, 1.14);
  assert.equal(COASTAL_NOSE_TIP_ABS_X, 19.4);
  assert.equal(COASTAL_NOSE_JOIN_ABS_X, 28.5);
  assert.ok(COASTAL_NOSE_APRON_WIDTH >= 0.25 && COASTAL_NOSE_APRON_WIDTH <= 0.35);

  // roadProfiles.ts stays intact for roadProfile.test.ts
  assert.deepEqual(COASTAL_MEDIAN_RUNS[1], [
    AVENUE_COAST_CROSSING_X + AVENUE_COAST_CROSSING_HALF_WIDTH,
    -COASTAL_JUNCTION_CLEARANCE,
  ]);
  assert.equal(COASTAL_MEDIAN_RUNS[2][0], COASTAL_JUNCTION_CLEARANCE);

  assert.equal(COASTAL_MEDIAN_NOSE_SPECS.length, 2);
  for (const spec of COASTAL_MEDIAN_NOSE_SPECS) {
    const absTip = Math.abs(spec.tipX);
    const absInner = Math.abs(spec.crossingInnerX);
    const absOuter = Math.abs(spec.crossingOuterX);
    const absJoin = Math.abs(spec.joinX);
    assert.equal(absTip, 19.4);
    assert.equal(absInner, 21.3);
    assert.equal(absOuter, 23.7);
    assert.equal(absJoin, 28.5);

    const [pMinX, pMaxX] = spec.planterRangeX;
    assert.ok(Math.min(Math.abs(pMinX), Math.abs(pMaxX)) > absOuter);
    assert.ok(Math.max(Math.abs(pMinX), Math.abs(pMaxX)) < absJoin);
  }
});

test('coastal crosswalk cut stays walkable while raised tip and rear nose islands remain solid', () => {
  const noseColliders: ColliderAABB[] = COASTAL_MEDIAN_NOSE_SPECS.flatMap((spec) => [
    {
      id: `coastal-median-nose-tip-${spec.side < 0 ? 'w' : 'e'}`,
      minX: Math.min(spec.tipX, spec.crossingInnerX),
      maxX: Math.max(spec.tipX, spec.crossingInnerX),
      minZ: COASTAL_MEDIAN_CENTER_Z - COASTAL_MEDIAN_HALF_WIDTH,
      maxZ: COASTAL_MEDIAN_CENTER_Z + COASTAL_MEDIAN_HALF_WIDTH,
      tag: 'prop',
    },
    {
      id: `coastal-median-nose-rear-${spec.side < 0 ? 'w' : 'e'}`,
      minX: Math.min(spec.crossingOuterX, spec.joinX),
      maxX: Math.max(spec.crossingOuterX, spec.joinX),
      minZ: COASTAL_MEDIAN_CENTER_Z - COASTAL_MEDIAN_HALF_WIDTH + getBayCurveOffsetZ(spec.side > 0 ? spec.joinX : 0) * 0.5,
      maxZ: COASTAL_MEDIAN_CENTER_Z + COASTAL_MEDIAN_HALF_WIDTH + getBayCurveOffsetZ(spec.side > 0 ? spec.joinX : 0) * 0.5,
      tag: 'prop',
    },
  ]);

  // Player walks straight through the west coastal crosswalk at x = -22.5 (-16.8 -> -33.05)
  let x = AVENUE_COAST_CROSSING_X;
  let z = -16.8;
  for (let i = 0; i < 140; i++) {
    ({ x, z } = resolveMovementWithCollisions(
      x,
      z,
      0,
      -0.14,
      0.42,
      noseColliders,
      MY_KHE_BEACH_REGION.bounds,
    ));
  }
  assert.ok(z <= -32.8, `expected player to cross freely through coastal median cut, got z=${z}`);
  assert.ok(Math.abs(x - AVENUE_COAST_CROSSING_X) < 0.01);

  // Tip and rear raised islands block walking into them outside the crosswalk cut
  const freeWalkBounds = {
    ...MY_KHE_BEACH_REGION.bounds,
    playableMinZ: -40,
    playableMaxX: 40,
    pedestrianPaths: undefined,
    streetWalkSurfaces: undefined,
  };
  const blockedTip = resolveMovementWithCollisions(
    -20.2,
    -23.2,
    0,
    -1.2,
    0.42,
    noseColliders,
    freeWalkBounds,
  );
  assert.ok(blockedTip.z >= COASTAL_MEDIAN_CENTER_Z + COASTAL_MEDIAN_HALF_WIDTH + 0.42 - 1e-5);

  const blockedRear = resolveMovementWithCollisions(
    -25.0,
    -27.5,
    0,
    1.2,
    0.42,
    noseColliders,
    freeWalkBounds,
  );
  assert.ok(blockedRear.z <= COASTAL_MEDIAN_CENTER_Z - COASTAL_MEDIAN_HALF_WIDTH - 0.42 + 1e-5);
});

test('coastal crosswalk zebra stripes skip inside the median width and clear the concrete apron', () => {
  const keptZs: number[] = [];
  const skippedZs: number[] = [];
  for (let z = -31.8; z <= -19.0; z += 0.92) {
    if (shouldSkipCoastalCrosswalkStripe(z)) skippedZs.push(z);
    else keptZs.push(z);
  }
  assert.ok(skippedZs.length >= 2);
  for (const sz of skippedZs) {
    assert.ok(Math.abs(sz - COASTAL_MEDIAN_CENTER_Z) < COASTAL_MEDIAN_HALF_WIDTH);
  }
  for (const kz of keptZs) {
    // Each stripe has length 0.44 (half-length 0.22); stripes must clear the raised curb and sit clear of the apron edge
    const edgeDist = Math.abs(kz - COASTAL_MEDIAN_CENTER_Z) - 0.22;
    assert.ok(
      edgeDist > COASTAL_MEDIAN_HALF_WIDTH + COASTAL_NOSE_APRON_WIDTH * 0.5,
      `stripe at z=${kz.toFixed(2)} is too close to median apron`,
    );
  }
});

test('turning vehicles from seaward lanes clear both west and east coastal median nose aprons', () => {
  const seaLanes = [-4.0, -7.2, -10.6];
  const apronOuterMinX = COASTAL_NOSE_TIP_ABS_X - COASTAL_NOSE_APRON_WIDTH; // 19.12
  const apronMinZ = COASTAL_MEDIAN_CENTER_Z - COASTAL_MEDIAN_HALF_WIDTH - COASTAL_NOSE_APRON_WIDTH; // -26.82
  const apronMaxZ = COASTAL_MEDIAN_CENTER_Z + COASTAL_MEDIAN_HALF_WIDTH + COASTAL_NOSE_APRON_WIDTH; // -23.98
  const vehHalfW = 1.0;
  const vehHalfL = 2.4;

  const checkCurve = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    label: string,
  ) => {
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
          if (Math.abs(cx) >= apronOuterMinX) {
            assert.ok(
              cz < apronMinZ || cz > apronMaxZ,
              `${label} clipped coastal median apron at (${cx.toFixed(2)}, ${cz.toFixed(2)})`,
            );
          }
        }
      }
    }
  };

  for (const laneX of seaLanes) {
    checkCurve([laneX, -34.2], [laneX + 2.5, -21.4], [46, -21.4], `left turn lane ${laneX}`);
    checkCurve([laneX, -34.2], [laneX, -29.4], [-46, -29.4], `right turn lane ${laneX}`);
  }
});
