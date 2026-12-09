import type * as THREE from 'three';
import type { CrosswalkMark } from './crosswalk';

export type LaneArrowKind = 'straight' | 'left' | 'right' | 'leftStraight';

export interface JunctionArmCrosswalk {
  axis: 'x' | 'z';
  at: number;
  start: number;
  end: number;
  step: number;
  width: number;
  length: number;
  y: number;
  skipRange?: readonly [number, number];
}

export interface JunctionArmStopLine {
  x: number;
  z: number;
  width: number;
  length: number;
  y: number;
}

export interface JunctionArmArrow {
  x: number;
  z: number;
  kind: LaneArrowKind;
  rotationY: number;
  width?: number;
  length?: number;
  y?: number;
}

export interface JunctionArmSpec {
  crosswalk: JunctionArmCrosswalk;
  stopLine?: JunctionArmStopLine;
  arrows?: readonly JunctionArmArrow[];
}

export interface JunctionArmArrowTarget {
  materials: Readonly<Record<LaneArrowKind, THREE.Material>>;
  place: (
    x: number,
    z: number,
    width: number,
    length: number,
    y: number,
    material: THREE.Material,
    rotY: number,
  ) => void;
}

export function addJunctionArm(
  arm: JunctionArmSpec,
  marks: CrosswalkMark[],
  arrowTarget?: JunctionArmArrowTarget,
): void {
  const { axis, at, start, end, step, width, length, y, skipRange } = arm.crosswalk;
  for (let pos = start; pos <= end; pos += step) {
    if (skipRange && pos > skipRange[0] && pos < skipRange[1]) continue;
    marks.push(
      axis === 'x'
        ? { x: pos, z: at, width, length, y }
        : { x: at, z: pos, width, length, y },
    );
  }

  if (arm.stopLine) {
    marks.push({ ...arm.stopLine });
  }

  if (arm.arrows && arrowTarget) {
    for (const arrow of arm.arrows) {
      arrowTarget.place(
        arrow.x,
        arrow.z,
        arrow.width ?? 1.5,
        arrow.length ?? 3.2,
        arrow.y ?? 0.352,
        arrowTarget.materials[arrow.kind],
        arrow.rotationY,
      );
    }
  }
}
