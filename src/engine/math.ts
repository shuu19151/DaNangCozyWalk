import { clampToWalkSurface, walkSurfaceContains } from './walkSurfaces';
import {
  AVENUE_BEND_ANGLE, AVENUE_BEND_END, AVENUE_BEND_RADIUS, AVENUE_BEND_START,
  AVENUE_JUNCTION_DISTANCE, AVENUE_ROUTE_LENGTH, AVENUE_START_Z,
  NGO_QUYEN_ARM_LENGTH, NGO_QUYEN_JUNCTION,
} from '../data/avenueRoute';
import { COASTAL_ROAD_EDGES } from '../data/roadDimensions';
import type {
  ColliderAABB,
  PlayerMovementState,
  RegionBounds,
  SpriteDirection,
} from '../types/game';

export interface Vec2 {
  x: number;
  z: number;
}

export const WATER_SURFACE_Y = 0.02;
export const WADE_DEPTH_ENTER = 0.06;
export const WADE_DEPTH_EXIT = 0.03;
export const SWIM_DEPTH_ENTER = 0.62;
export const SWIM_DEPTH_EXIT = 0.5;
export const WALK_SPEED = 4.6;
export const WADE_SPEED_MAX_FACTOR = 0.92;
export const WADE_SPEED_MIN_FACTOR = 0.68;
export const SWIM_SPEED_FACTOR = 0.6;

/**
 * Computes terrain height at world (x, z) so every prop, NPC, and the player
 * sits flush on the ground without floating or sinking.
 */
export function groundHeightAt(x: number, z: number, bounds: RegionBounds): number {
  // Promenade raised stone curb (-15..-5.5)
  if (z <= bounds.promenadeZEnd) {
    let height = 0.24;
    if (z < COASTAL_ROAD_EDGES.seaRoadZ) {
      for (const path of bounds.pedestrianPaths ?? []) {
        if (x >= path.minX && x <= path.maxX && z >= path.minZ && z <= path.maxZ) {
          height = Math.max(height, path.height ?? (z < COASTAL_ROAD_EDGES.landRoadZ ? 0.35 : 0.30));
        }
      }
      // Smooth ramp transitions at the coastal far crossing (x=-22.5) and inland crossing (z=-35.8)
      if (x >= -23.7 && x <= -21.3 && z >= -33.25 && z <= -32.25) {
        const t = clamp((-32.25 - z) / 1.0, 0, 1);
        height = lerp(0.305, 0.38, t);
      } else if (z >= -37.1 && z <= -34.5 && Math.abs(x) >= 13.42 && Math.abs(x) <= 14.35) {
        const t = clamp((Math.abs(x) - 13.42) / 0.93, 0, 1);
        height = lerp(0.34, 0.38, t);
      }
    }
    if (bounds.streetHeight && bounds.streetWalkSurfaces?.some((surface) => walkSurfaceContains(surface, x, z))) {
      return bounds.streetHeight(x, z);
    }
    return height;
  }
  // Gentle slope from promenade edge down to wet shoreline
  const beachSpan = Math.max(0.001, bounds.shoreZ - bounds.promenadeZEnd);
  const t = clamp((z - bounds.promenadeZEnd) / beachSpan, 0, 1);
  // Subtle natural sand berm ripple
  const duneWave = Math.sin(x * 0.22) * Math.cos(z * 0.35) * 0.04 * (1 - t * 0.7);
  const baseBeachHeight = lerp(0.14, -0.04, t);
  if (z > bounds.shoreZ) {
    // Sea bed gently slopes down under water
    const waterDepth = clamp((z - bounds.shoreZ) * 0.12, 0, 1.4);
    return -0.04 - waterDepth;
  }
  return baseBeachHeight + duneWave;
}

/**
 * Matches the ocean vertex shader's gentle wave displacement in world space
 * so character buoyancy, water clipping, and ripples track the rendered sea surface.
 */
export function oceanWaveHeightAt(
  x: number,
  z: number,
  elapsed: number,
  shoreZ: number,
): number {
  const curveT = clamp((x - 24.0) / 76.0, 0, 1);
  const localShoreZ = shoreZ + curveT * curveT * 28.0;
  const distFromShore = Math.max(0, z - localShoreZ);
  const amp = Math.min(0.14, 0.02 + distFromShore * 0.006);
  const w1 = Math.sin(x * 0.32 + elapsed * 1.2) * Math.cos(z * 0.42 - elapsed * 1.05);
  const w2 = Math.sin(x * 0.14 - z * 0.55 + elapsed * 1.8);
  return (w1 * 0.65 + w2 * 0.35) * amp;
}

/**
 * Returns the animated ocean surface world Y at (x, z).
 */
export function waterSurfaceYAt(
  x: number,
  z: number,
  bounds: RegionBounds,
  elapsed = 0,
): number {
  const baseY = bounds.waterLevel ?? WATER_SURFACE_Y;
  if (z < bounds.shoreZ - 0.5) return baseY;
  return baseY + oceanWaveHeightAt(x, z, elapsed, bounds.shoreZ);
}

/**
 * Returns calm water depth (meters/tiles) at world (x, z) using the base water surface
 * and terrain height. Returns 0 on dry land above the water surface.
 */
export function waterDepthAt(x: number, z: number, bounds: RegionBounds): number {
  const baseY = bounds.waterLevel ?? WATER_SURFACE_Y;
  const groundY = groundHeightAt(x, z, bounds);
  return Math.max(0, baseY - groundY);
}

/**
 * Transitions between WALKING, WADING, and SWIMMING with hysteresis bands so
 * walking near threshold depths never flickers between states.
 */
export function resolvePlayerMovementState(
  prevState: PlayerMovementState,
  depth: number,
): PlayerMovementState {
  if (prevState === 'SWIMMING') {
    if (depth < WADE_DEPTH_EXIT) return 'WALKING';
    if (depth < SWIM_DEPTH_EXIT) return 'WADING';
    return 'SWIMMING';
  }
  if (prevState === 'WADING') {
    if (depth >= SWIM_DEPTH_ENTER) return 'SWIMMING';
    if (depth < WADE_DEPTH_EXIT) return 'WALKING';
    return 'WADING';
  }
  // prevState === 'WALKING'
  if (depth >= SWIM_DEPTH_ENTER) return 'SWIMMING';
  if (depth >= WADE_DEPTH_ENTER) return 'WADING';
  return 'WALKING';
}

/**
 * Computes movement speed scaled by movement state and water depth.
 * Swimming speed is 60% of normal walking speed; wading slows smoothly with depth.
 */
export function computeWaterMoveSpeed(
  baseSpeed: number,
  state: PlayerMovementState,
  depth: number,
  runHeld = false,
): number {
  if (state === 'SWIMMING') {
    return baseSpeed * SWIM_SPEED_FACTOR;
  }
  if (state === 'WADING') {
    const span = Math.max(0.001, SWIM_DEPTH_ENTER - WADE_DEPTH_EXIT);
    const t = clamp((depth - WADE_DEPTH_EXIT) / span, 0, 1);
    return baseSpeed * lerp(WADE_SPEED_MAX_FACTOR, WADE_SPEED_MIN_FACTOR, t);
  }
  return runHeld ? baseSpeed * 1.6 : baseSpeed;
}

/**
 * Returns exponential damping rate (lambda) simulating crisp ground traction on land,
 * moderate drag while wading, and smooth buoyancy/resistance while swimming.
 */
export function computeWaterAccelLambda(
  state: PlayerMovementState,
  hasInput: boolean,
): number {
  if (state === 'SWIMMING') {
    return hasInput ? 4.8 : 3.2;
  }
  if (state === 'WADING') {
    return hasInput ? 9.5 : 12.5;
  }
  return hasInput ? 14 : 18;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/**
 * Converts a 2D input vector (right, forward) into world-space XZ movement
 * aligned with the camera yaw angle.
 * Camera sits at offset (+sin(yaw)*dist, height, +cos(yaw)*dist) looking at target.
 * So camera "forward" in XZ is (-sin(yaw), -cos(yaw)), and camera "right" is (cos(yaw), -sin(yaw)).
 */
export function cameraRelativeMove(
  inputX: number,
  inputY: number,
  cameraYaw: number,
): Vec2 {
  const len = Math.hypot(inputX, inputY);
  if (len < 1e-4) {
    return { x: 0, z: 0 };
  }
  const nx = len > 1 ? inputX / len : inputX;
  const ny = len > 1 ? inputY / len : inputY;

  const sinY = Math.sin(cameraYaw);
  const cosY = Math.cos(cameraYaw);

  // inputX > 0 => screen right; inputY > 0 => screen up (forward)
  const forwardX = -sinY;
  const forwardZ = -cosY;
  const rightX = cosY;
  const rightZ = -sinY;

  return {
    x: rightX * nx + forwardX * ny,
    z: rightZ * nx + forwardZ * ny,
  };
}

/**
 * Determines sprite facing direction relative to the current camera view
 * so walking toward/away/left/right on screen matches the 4-dir pixel sprite.
 */
export function worldVelocityToScreenDirection(
  vx: number,
  vz: number,
  cameraYaw: number,
  fallback: SpriteDirection,
): SpriteDirection {
  const speed = Math.hypot(vx, vz);
  if (speed < 0.08) return fallback;

  const sinY = Math.sin(cameraYaw);
  const cosY = Math.cos(cameraYaw);

  // Project velocity onto camera screen right & camera screen forward
  const rightDot = vx * cosY + vz * -sinY;
  const forwardDot = vx * -sinY + vz * -cosY;

  if (Math.abs(rightDot) > Math.abs(forwardDot)) {
    return rightDot >= 0 ? 'right' : 'left';
  }
  return forwardDot >= 0 ? 'up' : 'down';
}

/**
 * Resolves circle-vs-AABB collisions with smooth wall sliding, plus playable boundary clamping.
 */
export function resolveMovementWithCollisions(
  posX: number,
  posZ: number,
  deltaX: number,
  deltaZ: number,
  radius: number,
  colliders: ColliderAABB[],
  bounds: RegionBounds,
  allowSwimming = false,
): Vec2 {
  const effectiveMaxZ =
    allowSwimming && bounds.swimMaxZ !== undefined
      ? Math.max(bounds.playableMaxZ, bounds.swimMaxZ)
      : bounds.playableMaxZ;
  let x = posX + deltaX;
  let z = posZ + deltaZ;

  const nearest = { x, z };
  function constrainToPaths() {
    nearest.x = clamp(x, bounds.playableMinX + radius, bounds.playableMaxX - radius);
    nearest.z = clamp(z, bounds.playableMinZ + radius, effectiveMaxZ - radius);
    let nearestDistance = (x - nearest.x) ** 2 + (z - nearest.z) ** 2;
    if (nearestDistance > 0 && bounds.pedestrianPaths) {
      for (const path of bounds.pedestrianPaths) {
        const pathX = clamp(x, path.minX + radius, path.maxX - radius);
        const pathZ = clamp(z, path.minZ + radius, path.maxZ - radius);
        const distance = (x - pathX) ** 2 + (z - pathZ) ** 2;
        if (distance < nearestDistance) {
          nearest.x = pathX;
          nearest.z = pathZ;
          nearestDistance = distance;
        }
      }
    }
    if (nearestDistance > 0 && bounds.streetWalkSurfaces) {
      for (const surface of bounds.streetWalkSurfaces) {
        nearestDistance = clampToWalkSurface(surface, x, z, radius, nearest, nearestDistance);
        if (nearestDistance === 0) break;
      }
    }
    x = nearest.x;
    z = nearest.z;
  }

  function slideAgainst(box: ColliderAABB) {
    if (box.circleRadius !== undefined) {
      const cx = (box.minX + box.maxX) / 2;
      const cz = (box.minZ + box.maxZ) / 2;
      const dx = x - cx;
      const dz = z - cz;
      const limit = box.circleRadius + radius;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq >= limit * limit) return;
      const distance = Math.sqrt(distanceSq);
      x = cx + (distance > 1e-5 ? dx * limit / distance : limit);
      z = cz + (distance > 1e-5 ? dz * limit / distance : 0);
      return;
    }

    const cx = box.yaw ? (box.minX + box.maxX) / 2 : 0;
    const cz = box.yaw ? (box.minZ + box.maxZ) / 2 : 0;
    if (box.yaw) {
      const range = (box.maxX - box.minX + box.maxZ - box.minZ) / 2 + radius;
      if (Math.abs(x - cx) >= range || Math.abs(z - cz) >= range) return;
    }
    const sin = box.yaw ? Math.sin(box.yaw) : 0;
    const cos = box.yaw ? Math.cos(box.yaw) : 1;
    const localX = cx + cos * (x - cx) - sin * (z - cz);
    const localZ = cz + sin * (x - cx) + cos * (z - cz);
    const dx = localX - clamp(localX, box.minX, box.maxX);
    const dz = localZ - clamp(localZ, box.minZ, box.maxZ);
    const distSq = dx * dx + dz * dz;
    if (distSq >= radius * radius) return;

    let pushX = 0;
    let pushZ = 0;
    if (distSq > 1e-10) {
      const dist = Math.sqrt(distSq);
      const factor = (radius - dist) / dist;
      pushX = dx * factor;
      pushZ = dz * factor;
    } else {
      const left = Math.abs(localX - box.minX);
      const right = Math.abs(box.maxX - localX);
      const top = Math.abs(localZ - box.minZ);
      const bottom = Math.abs(box.maxZ - localZ);
      const pen = Math.min(left, right, top, bottom);
      if (pen === left) pushX = -left - radius;
      else if (pen === right) pushX = right + radius;
      else if (pen === top) pushZ = -top - radius;
      else pushZ = bottom + radius;
    }
    x += cos * pushX + sin * pushZ;
    z += -sin * pushX + cos * pushZ;
  }

  constrainToPaths();
  for (let pass = 0; pass < 2; pass++) {
    for (const box of colliders) slideAgainst(box);
    if (bounds.streetObstacles) {
      for (const box of bounds.streetObstacles) slideAgainst(box);
    }
    constrainToPaths();
  }

  nearest.x = x;
  nearest.z = z;
  return nearest;
}

export interface DayCycleSample {
  hour24: number;
  timeText: string;
  periodLabel: string;
  sunElevation: number; // radians
  sunAzimuth: number; // radians
  sunIntensity: number;
  hemiIntensity: number;
  nightFactor: number; // 0 = day, 1 = night
  goldenFactor: number; // 0..1 peak at sunrise/sunset
}

/**
 * Computes day/night lighting parameters for a 5-minute (300s) cycle.
 * dayProgress in [0, 1): 0.0 = midnight (00:00), 0.25 = 06:00, 0.5 = 12:00, 0.72 = 17:17 golden hour.
 */
export function sampleDayCycle(dayProgress: number): DayCycleSample {
  const p = ((dayProgress % 1) + 1) % 1;
  const hour24 = p * 24;
  const totalMinutes = Math.floor(p * 1440 + 1e-6) % 1440;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const timeText = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

  // Lower sun arc for longer, softer golden-hour shadows
  const sunOrbit = (p - 0.25) * Math.PI * 2;
  const sunElevation = Math.sin(sunOrbit) * (Math.PI * 0.27);
  const sunAzimuth = -0.82 + p * Math.PI * 1.15;

  // Daylight factor smooth curve
  const rawDay = Math.sin(sunOrbit);
  const dayAmount = clamp((rawDay + 0.14) / 0.55, 0, 1);
  const nightFactor = 1 - dayAmount;

  // Golden hour peaks around sunrise (06:00) and sunset (17:25)
  const sunriseDist = Math.abs(hour24 - 6.1);
  const sunsetDist = Math.abs(hour24 - 17.3);
  const goldenFactor = Math.max(
    Math.exp(-(sunriseDist * sunriseDist) / 1.5),
    Math.exp(-(sunsetDist * sunsetDist) / 1.9),
  );

  let periodLabel = 'Ban ngày';
  if (hour24 >= 5 && hour24 < 8) periodLabel = 'Bình minh';
  else if (hour24 >= 8 && hour24 < 11) periodLabel = 'Buổi sáng';
  else if (hour24 >= 11 && hour24 < 14.5) periodLabel = 'Buổi trưa';
  else if (hour24 >= 14.5 && hour24 < 16.5) periodLabel = 'Buổi chiều';
  else if (hour24 >= 16.5 && hour24 < 18.6) periodLabel = 'Hoàng hôn';
  else if (hour24 >= 18.6 && hour24 < 21.5) periodLabel = 'Chập tối';
  else periodLabel = 'Đêm biển';

  return {
    hour24,
    timeText,
    periodLabel,
    sunElevation,
    sunAzimuth,
    sunIntensity: lerp(0.28, 1.38, dayAmount) + goldenFactor * 0.24,
    hemiIntensity: lerp(0.35, 0.58, dayAmount),
    nightFactor,
    goldenFactor,
  };
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Smooth dusk curve peaking between 17:30 and 19:00 (returns 0 during bright day and deep night).
 */
export function computeDuskFactor(hour24: number): number {
  const h = ((hour24 % 24) + 24) % 24;
  return smoothstep01(17.0, 17.65, h) * (1 - smoothstep01(18.75, 19.45, h));
}

/**
 * Smooth sunrise curve peaking between 05:30 and 07:00 (returns 0 outside dawn window).
 */
export function computeSunriseFactor(hour24: number): number {
  const h = ((hour24 % 24) + 24) % 24;
  return smoothstep01(5.1, 5.55, h) * (1 - smoothstep01(6.95, 7.55, h));
}

/** Deterministic 0..1 hash of a 2D integer cell, for procedural pixel textures. */
export function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Small seeded PRNG returning 0..1 floats. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface AvenueFrame {
  x: number;
  z: number;
  heading: number;
}

export function avenueCenterAt(distance: number, out: AvenueFrame = { x: 0, z: 0, heading: 0 }): AvenueFrame {
  if (distance <= AVENUE_BEND_START) {
    out.x = 0;
    out.z = AVENUE_START_Z - distance;
    out.heading = 0;
  } else if (distance < AVENUE_BEND_END) {
    const heading = (distance - AVENUE_BEND_START) / AVENUE_BEND_RADIUS;
    out.x = AVENUE_BEND_RADIUS * (1 - Math.cos(heading));
    out.z = AVENUE_START_Z - AVENUE_BEND_START - AVENUE_BEND_RADIUS * Math.sin(heading);
    out.heading = heading;
  } else {
    const leg = distance - AVENUE_JUNCTION_DISTANCE;
    out.x = NGO_QUYEN_JUNCTION.x + leg * Math.sin(AVENUE_BEND_ANGLE);
    out.z = NGO_QUYEN_JUNCTION.z - leg * Math.cos(AVENUE_BEND_ANGLE);
    out.heading = AVENUE_BEND_ANGLE;
  }
  return out;
}

/** Positive offsets are to the right when traveling inland. */
export function avenueFrameAt(distance: number, offset: number, out?: AvenueFrame): AvenueFrame {
  const frame = avenueCenterAt(distance, out);
  frame.x += Math.cos(frame.heading) * offset;
  frame.z += Math.sin(frame.heading) * offset;
  return frame;
}

/** Signed lateral offset from the nearest segment of the avenue centerline. */
export function avenueOffsetAt(x: number, z: number): number {
  const bendStartZ = AVENUE_START_Z - AVENUE_BEND_START;
  if (z >= bendStartZ) return x;
  const angle = Math.atan2(bendStartZ - z, AVENUE_BEND_RADIUS - x);
  if (angle < AVENUE_BEND_ANGLE) return AVENUE_BEND_RADIUS - Math.hypot(AVENUE_BEND_RADIUS - x, bendStartZ - z);
  return (x - NGO_QUYEN_JUNCTION.x) * Math.cos(AVENUE_BEND_ANGLE) +
    (z - NGO_QUYEN_JUNCTION.z) * Math.sin(AVENUE_BEND_ANGLE);
}

// Broad building clearance for the avenue, the crossing and its slip lanes.
const inlandCenterline = Array.from({ length: Math.ceil((AVENUE_ROUTE_LENGTH - AVENUE_BEND_START) / 2) + 1 },
  (_, i) => avenueCenterAt(Math.min(AVENUE_BEND_START + i * 2, AVENUE_ROUTE_LENGTH)));

export function isInlandRoadNear(x: number, z: number, clearance: number): boolean {
  const dx = x - NGO_QUYEN_JUNCTION.x;
  const dz = z - NGO_QUYEN_JUNCTION.z;
  return (Math.abs(dx) < NGO_QUYEN_ARM_LENGTH + clearance && Math.abs(dz) < clearance) ||
    Math.hypot(dx, dz) < clearance + 21 ||
    inlandCenterline.some((point) => Math.hypot(point.x - x, point.z - z) < clearance + 1);
}
