import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AVENUE_DEPARTURE_YELLOW_LINE_END,
  AVENUE_MEDIAN_EDGE_LINE_OFFSET_X,
  AVENUE_MEDIAN_MARKING_CUTOFF_Z,
  AVENUE_NOSE_YELLOW_LINE_END,
  COASTAL_EAST_YELLOW_LINE_END,
  COASTAL_LAND_YELLOW_STRIPE_Z,
  COASTAL_MARKING_CLEARANCE,
  COASTAL_ROAD_MARKINGS_TEX_HEIGHT,
  COASTAL_ROAD_PROFILE,
  COASTAL_SEA_YELLOW_STRIPE_Z,
  COASTAL_WEST_YELLOW_LINE_END,
  COASTAL_YELLOW_STRIPE_PIXEL_HEIGHT,
  COASTAL_YELLOW_STRIPE_PIXEL_Y,
  T_JUNCTION_GUIDE_ARC_SPECS,
} from '../data/roadProfiles';
import { getBayCurveOffsetZ } from './bayCurve';
import { buildGuideArcGeometryData, intersectTangentLines } from './street/guideArc';

function edgeMidpoint(positions: number[], vertexIndex: number): [number, number, number] {
  const a = vertexIndex * 3;
  const b = (vertexIndex + 1) * 3;
  return [
    (positions[a] + positions[b]) * 0.5,
    (positions[a + 1] + positions[b + 1]) * 0.5,
    (positions[a + 2] + positions[b + 2]) * 0.5,
  ];
}

function edgeWidth(positions: number[], vertexIndex: number): number {
  const a = vertexIndex * 3;
  const b = (vertexIndex + 1) * 3;
  return Math.hypot(positions[b] - positions[a], positions[b + 2] - positions[a + 2]);
}

function unit(x: number, z: number): [number, number] {
  const len = Math.hypot(x, z);
  return [x / len, z / len];
}

test('coastal yellow stripe world Z values derive from pixel rows and band edges', () => {
  const centerRow = COASTAL_YELLOW_STRIPE_PIXEL_Y + COASTAL_YELLOW_STRIPE_PIXEL_HEIGHT * 0.5;
  const expectedV = 1 - centerRow / COASTAL_ROAD_MARKINGS_TEX_HEIGHT;
  assert.equal(expectedV, 30 / 32);

  const [seaRoadZ, seaMedianZ] = COASTAL_ROAD_PROFILE.bands.seaRoad.edges;
  const [landRoadZ, landMedianZ] = COASTAL_ROAD_PROFILE.bands.landRoad.edges;
  assert.ok(Math.abs(COASTAL_SEA_YELLOW_STRIPE_Z - (seaRoadZ + expectedV * (seaMedianZ - seaRoadZ))) < 1e-12);
  assert.ok(Math.abs(COASTAL_LAND_YELLOW_STRIPE_Z - (landRoadZ + expectedV * (landMedianZ - landRoadZ))) < 1e-12);
  assert.ok(Math.abs(COASTAL_SEA_YELLOW_STRIPE_Z - (-24.025)) < 1e-12);
  assert.ok(Math.abs(COASTAL_LAND_YELLOW_STRIPE_Z - (-26.775)) < 1e-12);

  assert.deepEqual(AVENUE_NOSE_YELLOW_LINE_END.point, [
    -AVENUE_MEDIAN_EDGE_LINE_OFFSET_X,
    AVENUE_MEDIAN_MARKING_CUTOFF_Z,
  ]);
  assert.deepEqual(AVENUE_DEPARTURE_YELLOW_LINE_END.point, [
    AVENUE_MEDIAN_EDGE_LINE_OFFSET_X,
    AVENUE_MEDIAN_MARKING_CUTOFF_Z,
  ]);
  assert.deepEqual(COASTAL_EAST_YELLOW_LINE_END.point, [
    COASTAL_MARKING_CLEARANCE,
    COASTAL_SEA_YELLOW_STRIPE_Z + getBayCurveOffsetZ(COASTAL_MARKING_CLEARANCE),
  ]);
  assert.deepEqual(COASTAL_WEST_YELLOW_LINE_END.point, [
    -COASTAL_MARKING_CLEARANCE,
    COASTAL_SEA_YELLOW_STRIPE_Z + getBayCurveOffsetZ(-COASTAL_MARKING_CLEARANCE),
  ]);
});

test('both T-junction turning guide arcs start and end flush at yellow line ends with matching tangents', () => {
  assert.equal(T_JUNCTION_GUIDE_ARC_SPECS.length, 2);

  for (const arc of T_JUNCTION_GUIDE_ARC_SPECS) {
    const p0 = arc.start.point;
    const p2 = arc.end.point;
    const p1 = intersectTangentLines(arc.start, arc.end);

    // Control point must lie forward along start heading and backward from end along end heading
    const startVec = unit(p1[0] - p0[0], p1[1] - p0[1]);
    const endVec = unit(p2[0] - p1[0], p2[1] - p1[1]);
    assert.ok(Math.hypot(startVec[0] - arc.start.heading[0], startVec[1] - arc.start.heading[1]) < 1e-9);
    assert.ok(Math.hypot(endVec[0] - arc.end.heading[0], endVec[1] - arc.end.heading[1]) < 1e-9);

    const data = buildGuideArcGeometryData(p0, p1, p2);
    const totalVertices = data.positions.length / 3;
    const subSteps = 4;
    const verticesPerDash = (subSteps + 1) * 2;
    assert.equal(totalVertices % verticesPerDash, 0);

    // First point of first dash equals line end p0 at y = 0.348, width = 0.14
    const firstMid = edgeMidpoint(data.positions, 0);
    assert.ok(Math.abs(firstMid[0] - p0[0]) < 1e-9, `${arc.id} start x mismatch`);
    assert.ok(Math.abs(firstMid[1] - 0.348) < 1e-9, `${arc.id} y mismatch`);
    assert.ok(Math.abs(firstMid[2] - p0[1]) < 1e-9, `${arc.id} start z mismatch`);
    assert.ok(Math.abs(edgeWidth(data.positions, 0) - 0.14) < 1e-9);

    // Last point of last dash equals line end p2 at y = 0.348, width = 0.14
    const lastPairIdx = totalVertices - 2;
    const lastMid = edgeMidpoint(data.positions, lastPairIdx);
    assert.ok(Math.abs(lastMid[0] - p2[0]) < 1e-9, `${arc.id} end x mismatch`);
    assert.ok(Math.abs(lastMid[1] - 0.348) < 1e-9, `${arc.id} y mismatch`);
    assert.ok(Math.abs(lastMid[2] - p2[1]) < 1e-9, `${arc.id} end z mismatch`);
    assert.ok(Math.abs(edgeWidth(data.positions, lastPairIdx) - 0.14) < 1e-9);

    // First dash initial edge direction matches start heading; last dash final edge direction matches end heading
    const firstNextMid = edgeMidpoint(data.positions, 2);
    const actualStartDir = unit(firstNextMid[0] - firstMid[0], firstNextMid[2] - firstMid[2]);
    assert.ok(
      Math.hypot(actualStartDir[0] - arc.start.heading[0], actualStartDir[1] - arc.start.heading[1]) < 0.03,
      `${arc.id} initial dash tangent (${actualStartDir}) did not match start heading (${arc.start.heading})`,
    );

    const lastPrevMid = edgeMidpoint(data.positions, lastPairIdx - 2);
    const actualEndDir = unit(lastMid[0] - lastPrevMid[0], lastMid[2] - lastPrevMid[2]);
    assert.ok(
      Math.hypot(actualEndDir[0] - arc.end.heading[0], actualEndDir[1] - arc.end.heading[1]) < 0.03,
      `${arc.id} final dash tangent (${actualEndDir}) did not match end heading (${arc.end.heading})`,
    );

    // No gap larger than one dash gap (segLen)
    const dashCount = totalVertices / verticesPerDash;
    assert.equal(data.segments % 2, 1);
    assert.equal(dashCount, (data.segments + 1) / 2);
    for (let d = 0; d < dashCount - 1; d++) {
      const dashEnd = edgeMidpoint(data.positions, d * verticesPerDash + subSteps * 2);
      const nextDashStart = edgeMidpoint(data.positions, (d + 1) * verticesPerDash);
      const chordGap = Math.hypot(nextDashStart[0] - dashEnd[0], nextDashStart[2] - dashEnd[2]);
      assert.ok(chordGap <= data.segLen + 1e-3, `${arc.id} gap ${chordGap} exceeded segLen ${data.segLen}`);
    }
  }
});
