import * as THREE from 'three';
import type { QualityLevel } from '../../types/game';
import {
  AVENUE_JUNCTION_DISTANCE, AVENUE_ROUTE_LENGTH, AVENUE_START_Z, NGO_QUYEN_ARM_LENGTH,
  NGO_QUYEN_JUNCTION, NGO_QUYEN_SIGNAL_OFFSET, NGO_QUYEN_STOP_DISTANCE,
} from '../../data/avenueRoute';
import { avenueFrameAt, hash2 } from '../math';
import type { PedestrianTraffic } from './pedestrianTraffic';
import {
  VehicleAssetLibrary,
  type VehicleInstance,
  type VehicleType,
} from './vehicles';

import { sampleSignalState, type SignalState } from '../street/trafficSignals';

interface PooledVehicle {
  instance: VehicleInstance;
  type: VehicleType;
  /** -1 = moving inland (-Z), +1 = moving seaward toward T-junction (+Z). */
  dirZ: -1 | 1;
  /** Lane index within direction (0 = inner/left-turn, 1 = center, 2 = outer/motorbike). */
  lane: number;
  laneX: number;
  /** Signed longitudinal station on the avenue, or world Z during the coastal turn. */
  z: number;
  x: number;
  yaw: number;
  baseSpeed: number;
  curSpeed: number;
  length: number;
  turnChoice: 'left' | 'right';
  turning: boolean;
  turnT: number;
  turnP0X: number;
  turnP0Z: number;
  turnP1X: number;
  turnP1Z: number;
  turnP2X: number;
  turnP2Z: number;
  lean: number;
  phase: number;
  lowKeep: boolean;
}

export interface BoulevardTrafficRig {
  group: THREE.Group;
  inlandSignal: SignalState;
  update: (dt: number, elapsed: number, quality: QualityLevel, nightFactor: number) => SignalState;
  dispose: () => void;
}

/**
 * Builds pooled 3D low-poly pixel-art traffic along the grand inland boulevard:
 * motorbikes (solo, two-rider, cargo, Grab green, Be yellow, Shopee orange),
 * bicycles, Mai Linh & Vinasun taxis, hatchbacks, SUVs, MPVs, pickups,
 * 16-seat minibuses, delivery trucks, city buses, and three-wheeled xe lôi.
 * Every vehicle rotates around true path yaw with brake lights, turn signals,
 * subtle turn lean, and suspension bob.
 */
export function buildBoulevardTraffic(
  secondJunctionZ: number,
  pedestrians: PedestrianTraffic,
): BoulevardTrafficRig {
  const group = new THREE.Group();
  const lib = new VehicleAssetLibrary();

  // Stop line for seaward (+Z) vehicles approaching the T-junction
  const STOP_LINE_SEAWARD = -38.8;
  // Secondary intersection stop lines
  const STOP_2_INLAND = secondJunctionZ + 10.5;
  const STOP_2_SEAWARD = secondJunctionZ - 10.5;
  const ROAD_Y = 0.36;
  const endZ = AVENUE_START_Z - AVENUE_ROUTE_LENGTH;
  const signal = sampleSignalState(0);
  const secondSignal = sampleSignalState(9);
  const inlandSignal = sampleSignalState(NGO_QUYEN_SIGNAL_OFFSET);
  const frame = { x: 0, z: 0, heading: 0 };
  const junctionStation = AVENUE_START_Z - AVENUE_JUNCTION_DISTANCE;

  // Vietnam right-hand traffic:
  // Seaward (+Z, toward beach): right side is -X (lanes at -4.0, -7.2, -10.6)
  // Inland (-Z, away from beach): right side is +X (lanes at +4.0, +7.2, +10.6)
  const SEA_LANES = [-4.0, -7.2, -10.6];
  const IN_LANES = [4.0, 7.2, 10.6];

  const vehicles: PooledVehicle[] = [];
  const span = Math.max(40, Math.abs(endZ) - 56);

  // Curated Vietnamese traffic mix (36 pooled vehicles total, 18 active on Low quality)
  const motoTypes: VehicleType[] = [
    'moto_solo',
    'moto_two',
    'moto_grab',
    'moto_cargo',
    'moto_solo',
    'moto_shopee',
    'moto_two',
    'moto_be',
    'moto_solo',
    'bicycle',
    'moto_cargo',
    'moto_solo',
    'moto_grab',
    'moto_two',
    'moto_shopee',
    'moto_solo',
    'bicycle',
    'moto_be',
    'moto_two',
    'moto_grab',
    'moto_solo',
    'moto_cargo',
  ];

  motoTypes.forEach((vType, i) => {
    const dirZ: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const isBike = vType === 'bicycle';
    const lane = isBike ? 2 : i % 5 === 0 ? 1 : 2;
    const jitter = isBike ? (dirZ === 1 ? -0.65 : 0.65) : (hash2(i, 3, 19) - 0.5) * 1.25;
    const baseX = (dirZ === 1 ? SEA_LANES[lane] : IN_LANES[lane]) + jitter;
    const z = endZ + 12 + ((i * 19.7) % span);
    const inst = lib.create(vType, 1100 + i * 37);
    group.add(inst.group);

    vehicles.push({
      instance: inst,
      type: vType,
      dirZ,
      lane,
      laneX: baseX,
      z,
      x: baseX,
      yaw: dirZ === 1 ? 0 : Math.PI,
      baseSpeed: isBike ? 3.8 + hash2(i, 4, 17) * 0.9 : 7.0 + hash2(i, 7, 11) * 2.4,
      curSpeed: isBike ? 3.6 : 6.4,
      length: inst.length + 0.55,
      turnChoice: lane === 2 ? 'right' : i % 3 === 0 ? 'left' : 'right',
      turning: false,
      turnT: 0,
      turnP0X: 0,
      turnP0Z: 0,
      turnP1X: 0,
      turnP1Z: 0,
      turnP2X: 0,
      turnP2Z: 0,
      lean: 0,
      phase: i * 1.37,
      lowKeep: i < 11,
    });
  });

  const fourWheelTypes: VehicleType[] = [
    'taxi_mailinh',
    'taxi_vinasun',
    'hatchback',
    'suv',
    'mpv',
    'pickup',
    'minibus',
    'taxi_mailinh',
    'truck',
    'bus',
    'xeloi',
    'hatchback',
    'taxi_vinasun',
    'suv',
  ];

  fourWheelTypes.forEach((vType, i) => {
    const dirZ: -1 | 1 = i % 2 === 0 ? 1 : -1;
    const isHeavy = vType === 'bus' || vType === 'truck' || vType === 'minibus' || vType === 'xeloi';
    const lane = isHeavy ? 1 : i % 3 === 0 ? 0 : 1;
    const baseX = dirZ === 1 ? SEA_LANES[lane] : IN_LANES[lane];
    const z = endZ + 18 + ((i * 25.4 + 11) % (span - 4));
    const inst = lib.create(vType, 2200 + i * 53);
    group.add(inst.group);

    const speed =
      vType === 'bus'
        ? 5.6
        : vType === 'truck'
          ? 6.2
          : vType === 'xeloi'
            ? 5.4
            : vType === 'minibus'
              ? 7.2
              : 8.2 + hash2(i, 13, 31) * 1.9;

    vehicles.push({
      instance: inst,
      type: vType,
      dirZ,
      lane,
      laneX: baseX,
      z,
      x: baseX,
      yaw: dirZ === 1 ? 0 : Math.PI,
      baseSpeed: speed,
      curSpeed: speed * 0.9,
      length: inst.length + 0.95,
      turnChoice: lane === 0 ? 'left' : 'right',
      turning: false,
      turnT: 0,
      turnP0X: 0,
      turnP0Z: 0,
      turnP1X: 0,
      turnP1Z: 0,
      turnP2X: 0,
      turnP2Z: 0,
      lean: 0,
      phase: i * 2.13,
      lowKeep: i < 7,
    });
  });

  function startJunctionTurn(v: PooledVehicle) {
    v.turning = true;
    v.turnT = 0;
    v.turnP0X = v.x;
    v.turnP0Z = v.z;
    if (v.turnChoice === 'right') {
      // Right turn from -X seaward lanes onto south-bound (-X) inland coastal carriageway
      v.turnP1X = v.x;
      v.turnP1Z = -29.4;
      v.turnP2X = -46;
      v.turnP2Z = -29.4;
    } else {
      // Left turn across junction onto north-bound (+X) seaward coastal carriageway
      v.turnP1X = v.x + 2.5;
      v.turnP1Z = -21.4;
      v.turnP2X = 46;
      v.turnP2Z = -21.4;
    }
  }

  const arterial = (['taxi_mailinh', 'moto_two', 'suv', 'moto_grab', 'pickup', 'moto_solo'] as const)
    .map((type, i) => {
      const instance = lib.create(type, 4600 + i * 17);
      group.add(instance.group);
      return { instance, distance: -75 + i * 26, direction: i % 2 ? -1 : 1, lane: i % 3, speed: 6 };
    });

  const pose = { x: 0, z: 0, yaw: 0 };
  function sampleAvenue(v: PooledVehicle, distance: number, out: typeof pose) {
    avenueFrameAt(AVENUE_START_Z - v.z - v.dirZ * distance, v.laneX, frame);
    out.x = frame.x;
    out.z = frame.z;
    out.yaw = (v.dirZ === 1 ? 0 : Math.PI) - frame.heading;
  }

  function turnLength(v: PooledVehicle) {
    return v.turnChoice === 'right' ? 38 : 54;
  }

  function sampleTurn(v: PooledVehicle, distance: number, out: typeof pose) {
    const t = Math.min(1, v.turnT + distance / turnLength(v));
    const omt = 1 - t;
    out.x = omt * omt * v.turnP0X + 2 * omt * t * v.turnP1X + t * t * v.turnP2X;
    out.z = omt * omt * v.turnP0Z + 2 * omt * t * v.turnP1Z + t * t * v.turnP2Z;
    const dx = 2 * omt * (v.turnP1X - v.turnP0X) + 2 * t * (v.turnP2X - v.turnP1X);
    const dz = 2 * omt * (v.turnP1Z - v.turnP0Z) + 2 * t * (v.turnP2Z - v.turnP1Z);
    out.yaw = Math.atan2(dx, dz);
  }

  function sampleArterial(v: typeof arterial[number], distance: number, out: typeof pose) {
    out.x = NGO_QUYEN_JUNCTION.x + v.distance + v.direction * distance;
    out.z = NGO_QUYEN_JUNCTION.z + v.direction * (4 + 3.3 * v.lane);
    out.yaw = v.direction * Math.PI / 2;
  }

  return {
    group,
    inlandSignal,
    update: (dt, elapsed, quality, nightFactor) => {
      const clampedDt = Math.min(dt, 0.05);
      const isLow = quality === 'low';
      const sig = sampleSignalState(elapsed, signal);
      const sig2 = sampleSignalState(elapsed + 9, secondSignal);
      sampleSignalState(elapsed + NGO_QUYEN_SIGNAL_OFFSET, inlandSignal);

      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const active = !isLow || v.lowKeep;
        v.instance.group.visible = active;
        if (!active) continue;

        let braking = false;
        let turnDir: -1 | 0 | 1 = 0;
        let targetLean = 0;

        if (v.turning) {
          const arcLen = turnLength(v);
          const target = pedestrians.speedLimit(v.instance, v.baseSpeed * 0.82, v, sampleTurn);
          braking = target < v.curSpeed - 0.4 || target < 0.1;
          v.curSpeed += (target - v.curSpeed) * Math.min(1, clampedDt * (braking ? 7.5 : 4.5));
          const travel = pedestrians.limitTravel(v.instance, v.curSpeed * clampedDt, v, sampleTurn);
          if (travel === 0 && v.curSpeed > 0) {
            v.curSpeed = 0;
            braking = true;
          }
          v.turnT = Math.min(1, v.turnT + travel / arcLen);
          turnDir = v.turnChoice === 'left' ? 1 : -1;
          targetLean = (v.turnChoice === 'left' ? -1 : 1) * Math.sin(v.turnT * Math.PI) *
            (v.instance.isTwoWheeler ? 0.16 : 0.028);
          sampleTurn(v, 0, pose);
          v.x = pose.x;
          v.z = pose.z;
          v.yaw = pose.yaw;

          if (v.turnT >= 1) {
            const spawnZ = endZ + 4 + hash2(i, Math.floor(elapsed), 13) * 14;
            avenueFrameAt(AVENUE_START_Z - spawnZ, v.laneX, frame);
            if (pedestrians.isClear(v.instance, frame.x, frame.z, -frame.heading, 1)) {
              v.turning = false;
              v.turnT = 0;
              v.z = spawnZ;
              targetLean = 0;
              turnDir = 0;
            }
          }
        } else {
          let targetSpeed = v.baseSpeed;

          // Signal turn indicator when approaching T-junction stop line
          if (v.dirZ === 1 && v.z > STOP_LINE_SEAWARD - 14) {
            turnDir = v.turnChoice === 'left' ? 1 : -1;
          }

          // 1. Primary T-junction signal (seaward +Z traffic stops at STOP_LINE_SEAWARD)
          if (v.dirZ === 1 && sig.avenue !== 'green') {
            const distToStop = STOP_LINE_SEAWARD - (v.z + v.length * 0.5);
            if (distToStop >= -0.3 && distToStop < 7.8) {
              targetSpeed = Math.min(targetSpeed, Math.max(0, distToStop - 0.15) * 1.6);
            }
          }

          // 2. Secondary signalized intersection at z = secondJunctionZ
          if (sig2.avenue !== 'green') {
            if (v.dirZ === 1) {
              const d2 = STOP_2_SEAWARD - (v.z + v.length * 0.5);
              if (d2 >= -0.3 && d2 < 6.8) targetSpeed = Math.min(targetSpeed, Math.max(0, d2 - 0.15) * 1.6);
            } else {
              const d2 = v.z - v.length * 0.5 - STOP_2_INLAND;
              if (d2 >= -0.3 && d2 < 6.8) targetSpeed = Math.min(targetSpeed, Math.max(0, d2 - 0.15) * 1.6);
            }
          }

          if (inlandSignal.avenue !== 'green') {
            const stop = junctionStation - v.dirZ * NGO_QUYEN_STOP_DISTANCE;
            const gap = (stop - v.z) * v.dirZ - v.length * 0.5;
            if (gap >= -0.3 && gap < 12) {
              targetSpeed = Math.min(targetSpeed, Math.max(0, gap - 0.15) * 1.5);
            }
          }

          // 3. Queue smoothly behind the closest active vehicle ahead in the same lane
          for (let j = 0; j < vehicles.length; j++) {
            if (i === j) continue;
            const other = vehicles[j];
            if (other.turning || other.dirZ !== v.dirZ) continue;
            if (isLow && !other.lowKeep) continue;
            if (Math.abs(other.laneX - v.laneX) > 1.45) continue;
            const gap = (other.z - v.z) * v.dirZ - (other.length + v.length) * 0.5;
            if (gap > -0.8 && gap < 4.8) {
              if (gap < 1.55) {
                targetSpeed = 0;
                break;
              }
              const factor = (gap - 1.55) / 3.25;
              targetSpeed = Math.min(targetSpeed, other.curSpeed + factor * 2.4);
            }
          }

          targetSpeed = pedestrians.speedLimit(v.instance, targetSpeed, v, sampleAvenue);
          braking = targetSpeed < v.curSpeed - 0.8 || (targetSpeed === 0 && v.curSpeed < 1.8);
          const accel = targetSpeed < v.curSpeed ? 7.5 : 3.2;
          v.curSpeed += (targetSpeed - v.curSpeed) * Math.min(1, clampedDt * accel);
          const travel = pedestrians.limitTravel(v.instance, v.curSpeed * clampedDt, v, sampleAvenue);
          if (travel === 0 && v.curSpeed > 0) {
            v.curSpeed = 0;
            braking = true;
          }
          v.z += v.dirZ * travel;
          v.x = v.laneX;
          v.yaw = v.dirZ === 1 ? 0 : Math.PI;

          if (v.dirZ === 1 && v.z >= -34.2) {
            startJunctionTurn(v);
          }
          if (v.dirZ === -1 && v.z < endZ) {
            const spawnZ = -31.5 - hash2(i, Math.floor(elapsed * 0.5), 29) * 5;
            if (pedestrians.isClear(v.instance, v.laneX, spawnZ, Math.PI, 1)) v.z = spawnZ;
            else {
              v.z = endZ;
              v.curSpeed = 0;
              braking = true;
            }
          }
        }

        // Smooth lean + subtle suspension bob proportional to speed
        v.lean += (targetLean - v.lean) * Math.min(1, clampedDt * 8.0);
        const speedNorm = Math.min(1, v.curSpeed / 6.0);
        const bobAmp = v.instance.isTwoWheeler ? 0.016 : 0.009;
        const bobY = Math.sin(elapsed * 13.5 + v.phase) * bobAmp * speedNorm;

        if (v.turning) {
          v.instance.group.position.set(v.x, ROAD_Y, v.z);
          v.instance.group.rotation.set(0, v.yaw, 0);
        } else {
          avenueFrameAt(AVENUE_START_Z - v.z, v.laneX, frame);
          v.instance.group.position.set(frame.x, ROAD_Y, frame.z);
          v.instance.group.rotation.set(0, (v.dirZ === 1 ? 0 : Math.PI) - frame.heading, 0);
        }
        v.instance.setMotion(v.lean, bobY);
        v.instance.setNightLights(nightFactor, braking, turnDir, elapsed);
        pedestrians.record(v.instance);
      }

      for (let i = 0; i < arterial.length; i++) {
        const v = arterial[i];
        v.instance.group.visible = !isLow || i < 3;
        if (!v.instance.group.visible) continue;
        const line = -v.direction * NGO_QUYEN_STOP_DISTANCE;
        const gap = (line - v.distance) * v.direction - v.instance.length / 2;
        const signalSpeed = inlandSignal.coastal !== 'green' && gap >= -0.2 && gap < 12
          ? Math.min(8, Math.max(0, gap - 0.1) * 1.5) : 8;
        let target = signalSpeed;
        for (let j = 0; j < arterial.length; j++) {
          const other = arterial[j];
          if (j === i || (isLow && j >= 3) || other.direction !== v.direction || other.lane !== v.lane) continue;
          const gap = (other.distance - v.distance) * v.direction - (v.instance.length + other.instance.length) / 2;
          if (gap >= -0.3 && gap < 6) target = Math.min(target, Math.max(0, gap - 0.5) * 1.6);
        }
        target = pedestrians.speedLimit(v.instance, target, v, sampleArterial);
        let braking = target < v.speed - 0.4 || target < 0.1;
        v.speed += (target - v.speed) * clampedDt * (braking ? 7.5 : 3.2);
        const travel = pedestrians.limitTravel(v.instance, v.speed * clampedDt, v, sampleArterial);
        if (travel === 0 && v.speed > 0) {
          v.speed = 0;
          braking = true;
        }
        v.distance += v.direction * travel;
        if (Math.abs(v.distance) > NGO_QUYEN_ARM_LENGTH) {
          const spawn = -v.direction * NGO_QUYEN_ARM_LENGTH;
          if (pedestrians.isClear(v.instance, NGO_QUYEN_JUNCTION.x + spawn,
            NGO_QUYEN_JUNCTION.z + v.direction * (4 + 3.3 * v.lane), v.direction * Math.PI / 2, 1)) {
            v.distance = spawn;
          } else {
            v.distance = -spawn;
            v.speed = 0;
            braking = true;
          }
        }
        v.instance.group.position.set(NGO_QUYEN_JUNCTION.x + v.distance, ROAD_Y,
          NGO_QUYEN_JUNCTION.z + v.direction * (4 + 3.3 * v.lane));
        v.instance.group.rotation.y = v.direction * Math.PI / 2;
        v.instance.setNightLights(nightFactor, braking, 0, elapsed);
        pedestrians.record(v.instance);
      }

      return sig;
    },
    dispose: () => {
      lib.dispose();
    },
  };
}
