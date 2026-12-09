import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, MeshBasicMaterial } from 'three';
import { AVENUE_BEND_START, AVENUE_BEND_END } from '../../data/avenueRoute';
import { AVENUE_STREET_WALK } from '../../data/avenueWalk';
import { AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X, AVENUE_CORNER_OUTER_X } from '../../data/eastSeaPark';
import {
  AVENUE_ROAD_PROFILE, COASTAL_LAND_SIDEWALK_RUNS, COASTAL_MARKING_CLEARANCE, COASTAL_MARKING_RUNS,
  COASTAL_MEDIAN_RUNS, COASTAL_MIDBLOCK_CROSSINGS, COASTAL_MIDBLOCK_CROSSING_CLEARANCE,
  COASTAL_NEAR_CURB_RUNS, COASTAL_JUNCTION_CLEARANCE, COASTAL_ROAD_END, COASTAL_ROAD_PROFILE,
  COASTAL_ROAD_START,
} from '../../data/roadProfiles';
import { avenueFrameAt } from '../math';
import { buildRoad } from './road';
import { walkSurfaceContains } from '../walkSurfaces';

test('the seaward carriageway keeps its reversed texture edges and upward faces', () => {
  const material = new MeshBasicMaterial();
  const { createBand } = buildRoad((station, offset, point) => {
    point.x = station;
    point.z = offset;
  }, COASTAL_ROAD_PROFILE, new Group(), {
    asphalt: material, sidewalk: material, curb: material, grass: material,
  }, (geometry) => geometry);

  const geometry = createBand('seaRoad', {
    stations: [0, 1],
    projectUV: (_point, index, edge, uv) => uv.set(index, edge),
  });

  try {
    const [outside, inside] = COASTAL_ROAD_PROFILE.bands.seaRoad.edges;
    const { position, uv, normal } = geometry.attributes;
    assert.ok(Math.abs(position.getZ(0) - inside) < 1e-5);
    assert.ok(Math.abs(position.getZ(1) - outside) < 1e-5);
    assert.deepEqual(Array.from(uv.array), [0, 1, 0, 0, 1, 1, 1, 0]);
    assert.equal(normal.getY(0), 1);
  } finally {
    geometry.dispose();
    material.dispose();
  }
});

test('the coastal curb and median keep their crosswalk and junction gaps', () => {
  const [westCurb, middleCurb, eastCurb] = COASTAL_NEAR_CURB_RUNS;
  assert.equal(westCurb[1], AVENUE_COAST_CROSSING_X - AVENUE_COAST_CROSSING_HALF_WIDTH);
  assert.equal(middleCurb[0], AVENUE_COAST_CROSSING_X + AVENUE_COAST_CROSSING_HALF_WIDTH);
  assert.equal(middleCurb[1], 22.5 - AVENUE_COAST_CROSSING_HALF_WIDTH);
  assert.equal(eastCurb[0], 22.5 + AVENUE_COAST_CROSSING_HALF_WIDTH);
  assert.equal(COASTAL_MEDIAN_RUNS[1][1], -COASTAL_JUNCTION_CLEARANCE);
  assert.equal(COASTAL_MEDIAN_RUNS[2][0], COASTAL_JUNCTION_CLEARANCE);
  assert.equal(COASTAL_LAND_SIDEWALK_RUNS[0][1], -AVENUE_CORNER_OUTER_X);
  assert.equal(COASTAL_LAND_SIDEWALK_RUNS[1][0], AVENUE_CORNER_OUTER_X);
});

test('the coastal marking runs skip the T-junction and mid-block crosswalks and reach both road ends', () => {
  const [westMidX, eastMidX] = COASTAL_MIDBLOCK_CROSSINGS;
  const clearance = COASTAL_MIDBLOCK_CROSSING_CLEARANCE;
  assert.deepEqual(COASTAL_MARKING_RUNS, [
    [COASTAL_ROAD_START, westMidX - clearance],
    [westMidX + clearance, -COASTAL_MARKING_CLEARANCE],
    [COASTAL_MARKING_CLEARANCE, eastMidX - clearance],
    [eastMidX + clearance, COASTAL_ROAD_END],
  ]);
  assert.equal(COASTAL_MARKING_RUNS[0][0], COASTAL_ROAD_START);
  assert.equal(COASTAL_MARKING_RUNS.at(-1)?.[1], COASTAL_ROAD_END);
  for (const x of [...COASTAL_MIDBLOCK_CROSSINGS, -24.8, 0, 24.8]) {
    assert.equal(
      COASTAL_MARKING_RUNS.some(([from, to]) => x > from && x < to),
      false,
    );
  }
});

test('the walk surface is continuous on both sidewalks through the avenue bend seams', () => {
  const { leftSidewalk, rightSidewalk } = AVENUE_ROAD_PROFILE.bands;
  for (const seam of [AVENUE_BEND_START, AVENUE_BEND_END]) {
    for (const step of [-0.2, 0, 0.2]) {
      for (const { edges: [left, right] } of [leftSidewalk, rightSidewalk]) {
        const { x, z } = avenueFrameAt(seam + step, (left + right) / 2);
        assert.ok(AVENUE_STREET_WALK.some((surface) => walkSurfaceContains(surface, x, z, 0.42)));
      }
    }
  }
});
