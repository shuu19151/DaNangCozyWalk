import test from 'node:test';
import assert from 'node:assert/strict';
import { Material, MeshBasicMaterial } from 'three';
import { AVENUE_SECOND_JUNCTION_Z } from '../data/avenueRoute';
import { AVENUE_HALF_WIDTH } from '../data/roadDimensions';
import type { CrosswalkMark } from './street/crosswalk';
import { addJunctionArm, type LaneArrowKind } from './street/junctionArm';

test('addJunctionArm reproduces the exact second-junction stripes, stop lines, and arrows', () => {
  const halfW = AVENUE_HALF_WIDTH;
  const secondJunctionZ = AVENUE_SECOND_JUNCTION_Z;

  const expectedMarks: CrosswalkMark[] = [];
  for (const cz of [secondJunctionZ + 8.0, secondJunctionZ - 8.0]) {
    for (let x = -halfW + 0.7; x <= halfW - 0.7; x += 1.05) {
      if (Math.abs(x) < 1.5) continue;
      expectedMarks.push({ x, z: cz, width: 0.5, length: 2.2, y: 0.352 });
    }
  }
  expectedMarks.push({ x: -7.6, z: secondJunctionZ - 10.5, width: 10.6, length: 0.36, y: 0.353 });
  expectedMarks.push({ x: 7.6, z: secondJunctionZ + 10.5, width: 10.6, length: 0.36, y: 0.353 });
  for (const cx of [-halfW - 2.2, halfW + 2.2]) {
    for (let z = secondJunctionZ - 5.4; z <= secondJunctionZ + 5.4; z += 1.05) {
      expectedMarks.push({ x: cx, z, width: 2.1, length: 0.48, y: 0.352 });
    }
  }

  const materials: Record<LaneArrowKind, MeshBasicMaterial> = {
    straight: new MeshBasicMaterial(),
    left: new MeshBasicMaterial(),
    right: new MeshBasicMaterial(),
    leftStraight: new MeshBasicMaterial(),
  };

  try {
    const actualMarks: CrosswalkMark[] = [];
    const placedArrows: Array<{
      x: number;
      z: number;
      width: number;
      length: number;
      y: number;
      material: Material;
      rotY: number;
    }> = [];
    const arrowTarget = {
      materials,
      place: (
        x: number,
        z: number,
        width: number,
        length: number,
        y: number,
        material: Material,
        rotY: number,
      ) => {
        placedArrows.push({ x, z, width, length, y, material, rotY });
      },
    };

    // North/South arms (stop lines ordered to match expectedMarks)
    addJunctionArm(
      {
        crosswalk: {
          axis: 'x',
          at: secondJunctionZ + 8.0,
          start: -halfW + 0.7,
          end: halfW - 0.7,
          step: 1.05,
          width: 0.5,
          length: 2.2,
          y: 0.352,
          skipRange: [-1.5, 1.5],
        },
        arrows: [
          { x: 3.9, z: secondJunctionZ + 14.5, kind: 'leftStraight', rotationY: 0 },
          { x: 7.2, z: secondJunctionZ + 14.5, kind: 'straight', rotationY: 0 },
        ],
      },
      actualMarks,
      arrowTarget,
    );
    addJunctionArm(
      {
        crosswalk: {
          axis: 'x',
          at: secondJunctionZ - 8.0,
          start: -halfW + 0.7,
          end: halfW - 0.7,
          step: 1.05,
          width: 0.5,
          length: 2.2,
          y: 0.352,
          skipRange: [-1.5, 1.5],
        },
        stopLine: { x: -7.6, z: secondJunctionZ - 10.5, width: 10.6, length: 0.36, y: 0.353 },
        arrows: [
          { x: -3.9, z: secondJunctionZ - 14.5, kind: 'leftStraight', rotationY: Math.PI },
          { x: -7.2, z: secondJunctionZ - 14.5, kind: 'straight', rotationY: Math.PI },
        ],
      },
      actualMarks,
      arrowTarget,
    );
    // Verify second stop line placement matches the old loop ordering
    const southWithStop: CrosswalkMark[] = [];
    addJunctionArm(
      {
        crosswalk: {
          axis: 'x',
          at: secondJunctionZ + 8.0,
          start: -halfW + 0.7,
          end: halfW - 0.7,
          step: 1.05,
          width: 0.5,
          length: 2.2,
          y: 0.352,
          skipRange: [-1.5, 1.5],
        },
        stopLine: { x: 7.6, z: secondJunctionZ + 10.5, width: 10.6, length: 0.36, y: 0.353 },
      },
      southWithStop,
    );
    actualMarks.push(southWithStop.at(-1)!);

    for (const cx of [-halfW - 2.2, halfW + 2.2]) {
      addJunctionArm(
        {
          crosswalk: {
            axis: 'z',
            at: cx,
            start: secondJunctionZ - 5.4,
            end: secondJunctionZ + 5.4,
            step: 1.05,
            width: 2.1,
            length: 0.48,
            y: 0.352,
          },
        },
        actualMarks,
      );
    }

    assert.deepEqual(actualMarks, expectedMarks);
    assert.deepEqual(placedArrows, [
      { x: 3.9, z: secondJunctionZ + 14.5, width: 1.5, length: 3.2, y: 0.352, material: materials.leftStraight, rotY: 0 },
      { x: 7.2, z: secondJunctionZ + 14.5, width: 1.5, length: 3.2, y: 0.352, material: materials.straight, rotY: 0 },
      { x: -3.9, z: secondJunctionZ - 14.5, width: 1.5, length: 3.2, y: 0.352, material: materials.leftStraight, rotY: Math.PI },
      { x: -7.2, z: secondJunctionZ - 14.5, width: 1.5, length: 3.2, y: 0.352, material: materials.straight, rotY: Math.PI },
    ]);
  } finally {
    Object.values(materials).forEach((m) => m.dispose());
  }
});
