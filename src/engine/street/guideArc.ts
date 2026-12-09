import type { GuideArcEndpoint } from '../../data/roadProfiles';

export const GUIDE_ARC_WIDTH = 0.14;
export const GUIDE_ARC_HALF_WIDTH = GUIDE_ARC_WIDTH * 0.5;
export const GUIDE_ARC_Y = 0.348;

export interface GuideArcGeometryData {
  positions: number[];
  indices: number[];
  totalLen: number;
  segments: number;
  segLen: number;
  halfWidth: number;
  y: number;
}

export function intersectTangentLines(
  start: GuideArcEndpoint,
  end: GuideArcEndpoint,
): [number, number] {
  const [x0, z0] = start.point;
  const [hx0, hz0] = start.heading;
  const [x2, z2] = end.point;
  const [hx2, hz2] = end.heading;

  // Solve x0 + a * hx0 = x2 + b * hx2 and z0 + a * hz0 = z2 + b * hz2
  const denom = hx0 * (-hz2) - hz0 * (-hx2);
  if (Math.abs(denom) < 1e-8) {
    return [(x0 + x2) * 0.5, (z0 + z2) * 0.5];
  }
  const dx = x2 - x0;
  const dz = z2 - z0;
  const a = (dx * (-hz2) - dz * (-hx2)) / denom;
  return [x0 + a * hx0, z0 + a * hz0];
}

export function buildGuideArcGeometryData(
  p0: readonly [number, number],
  p1: readonly [number, number],
  p2: readonly [number, number],
  halfWidth = GUIDE_ARC_HALF_WIDTH,
  dashY = GUIDE_ARC_Y,
): GuideArcGeometryData {
  const sampleCount = 128;
  const cumLen = new Float64Array(sampleCount + 1);
  const pointAt = (t: number): [number, number] => {
    const omt = 1 - t;
    return [
      omt * omt * p0[0] + 2 * omt * t * p1[0] + t * t * p2[0],
      omt * omt * p0[1] + 2 * omt * t * p1[1] + t * t * p2[1],
    ];
  };
  let prev: readonly [number, number] = p0;
  for (let i = 1; i <= sampleCount; i++) {
    const curr = pointAt(i / sampleCount);
    cumLen[i] = cumLen[i - 1] + Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    prev = curr;
  }
  const totalLen = cumLen[sampleCount];
  const tAtArcLength = (s: number) => {
    if (s <= 0) return 0;
    if (s >= totalLen) return 1;
    let lo = 0;
    let hi = sampleCount;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cumLen[mid] <= s) lo = mid;
      else hi = mid;
    }
    const span = cumLen[hi] - cumLen[lo];
    const frac = span > 0 ? (s - cumLen[lo]) / span : 0;
    return (lo + frac) / sampleCount;
  };

  const subSteps = 4;
  let segments = Math.max(1, Math.round(totalLen));
  if (segments % 2 === 0) segments += 1;
  const segLen = totalLen / segments;

  const positions: number[] = [];
  const indices: number[] = [];
  for (let d = 0; d < segments; d += 2) {
    const s0 = d * segLen;
    const s1 = (d + 1) * segLen;
    const base = positions.length / 3;
    for (let k = 0; k <= subSteps; k++) {
      const t = tAtArcLength(s0 + ((s1 - s0) * k) / subSteps);
      const [x, z] = pointAt(t);
      const omt = 1 - t;
      const dx = 2 * omt * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
      const dz = 2 * omt * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      positions.push(x - nx * halfWidth, dashY, z - nz * halfWidth);
      positions.push(x + nx * halfWidth, dashY, z + nz * halfWidth);
      if (k < subSteps) {
        const row = base + k * 2;
        indices.push(row, row + 1, row + 2, row + 1, row + 3, row + 2);
      }
    }
  }

  return { positions, indices, totalLen, segments, segLen, halfWidth, y: dashY };
}
