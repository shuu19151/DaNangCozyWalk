import * as THREE from 'three';
import { coastalTurnaround } from '../../data/coastalWalk';
import { COASTAL_MIDBLOCK_CROSSINGS, COASTAL_MIDBLOCK_CROSSING_CLEARANCE } from '../../data/roadProfiles';
import type { ColliderAABB } from '../../types/game';
import { getBayCurveOffsetZ, getBayCurveSlope } from '../bayCurve';
import { createPalmKit } from '../foliage';
import type { ProceduralTextureSet } from '../textures';
import { createBusShelterKit } from './busShelter';
import { buildStreetLamps, type StreetLampMount } from './streetLamp';

const isMidblockCrosswalk = (x: number, pad = 0.6) =>
  COASTAL_MIDBLOCK_CROSSINGS.some((cx) => Math.abs(x - cx) <= COASTAL_MIDBLOCK_CROSSING_CLEARANCE + pad);

export function buildCoastalRoadside(
  group: THREE.Group,
  textures: Pick<ProceduralTextureSet, 'palmBark' | 'palmFrond'>,
  mats: { curb: THREE.Material; foliage: THREE.Material },
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
) {
  const colliders: ColliderAABB[] = [];

  // Long double row of coconut palms along the green median (outside noses and midblock crosswalks)
  const medPalmCoords: Array<[number, number, number]> = [];
  for (let px = -64; px <= 84; px += 7.4) {
    const cz = getBayCurveOffsetZ(px);
    if (Math.abs(px) > 26.8 && !isMidblockCrosswalk(px)) medPalmCoords.push([px, cz - 24.85, 0.96]);
    const offsetX = px + 3.4;
    if (Math.abs(offsetX) > 26.8 && !isMidblockCrosswalk(offsetX)) {
      medPalmCoords.push([offsetX, getBayCurveOffsetZ(offsetX) - 25.95, 1.04]);
    }
  }
  createPalmKit(textures.palmBark, textures.palmFrond, trackGeo, trackMat).build(
    group, medPalmCoords.map(([x, z, scale], i) => ({ x, z, scale, ground: 0.3, yaw: i * 1.1, height: 4 })),
  );

  // Coastal road street lamps + warm asphalt light pools at night
  const rLampCoords: Array<[number, number]> = [];
  for (let lx = -58; lx <= 82; lx += 11) {
    const cz = getBayCurveOffsetZ(lx);
    // Keep near-side coastal lamps clear of crosswalk ramps (x = ±22.5, -44, 48)
    if (Math.abs(Math.abs(lx) - 22.5) > 2.4 && !isMidblockCrosswalk(lx, 0.4)) {
      rLampCoords.push([lx, cz - 18.0]);
    }
    const inlandX = lx + 5.5;
    // Keep far-side coastal lamps clear of the junction corners, crosswalks, signal poles, and coastal direction sign
    if (Math.abs(inlandX) > 26.8 && Math.abs(inlandX - -29.2) > 2.2 && !isMidblockCrosswalk(inlandX, 0.4)) {
      rLampCoords.push([inlandX, getBayCurveOffsetZ(inlandX) - 32.78]);
    }
  }
  rLampCoords.forEach(([x, z], idx) => {
    const r = 0.24;
    colliders.push({
      id: `coastal-lamp-${idx}`,
      minX: x - r,
      maxX: x + r,
      minZ: z - r,
      maxZ: z + r,
      circleRadius: r,
      tag: 'prop',
    });
  });

  const coastalLamps = buildStreetLamps(group, rLampCoords.map(([x, z]): StreetLampMount => {
    const avenueLamp = Math.abs(x) === 9.7 && z < -38;
    const isLandSide = z - getBayCurveOffsetZ(x) < -25;
    return {
      x, z, ground: isLandSide ? 0.38 : 0.24, kind: 'coastal',
      pool: {
        x: avenueLamp ? x * 0.74 : x,
        y: avenueLamp ? 0.344 : 0.296,
        z: avenueLamp ? z : isLandSide ? z + 2.1 : z - 2.1,
      },
    };
  }), trackGeo, trackMat);

  // Bus stop shelters along sidewalk, facing the coastal road (toward -Z).
  const shelterKit = createBusShelterKit(trackGeo, trackMat);
  for (const bx of [26, 45]) {
    const yaw = Math.PI - Math.atan(getBayCurveSlope(bx));
    const wz = getBayCurveOffsetZ(bx) - 17.3;
    const shelter = shelterKit.create();
    shelter.position.set(bx, 0.31, wz);
    shelter.rotation.y = yaw;
    group.add(shelter);

    const lz = -0.3;
    const cx = bx + Math.sin(yaw) * lz;
    const cz = wz + Math.cos(yaw) * lz;
    colliders.push({
      id: `coastal-shelter-${bx}`,
      minX: cx - 2.02,
      maxX: cx + 2.02,
      minZ: cz - 0.36,
      maxZ: cz + 0.36,
      yaw,
      tag: 'prop',
    });
  }

  // Turnaround stone planters at both ends of Võ Nguyên Giáp (matching Phạm Văn Đồng turnarounds)
  const potGeo = trackGeo(new THREE.CylinderGeometry(0.6, 0.52, 0.46, 12));
  const plantGeo = trackGeo(new THREE.SphereGeometry(0.65, 10, 6));
  for (const end of ['west', 'east'] as const) {
    for (const side of ['land', 'sea'] as const) {
      const { planter } = coastalTurnaround(end, side);
      const groundY = side === 'land' ? 0.38 : 0.24;
      const pot = new THREE.Mesh(potGeo, mats.curb);
      pot.position.set(planter.x, groundY + 0.23, planter.z);
      pot.castShadow = true;
      pot.receiveShadow = true;
      const plant = new THREE.Mesh(plantGeo, mats.foliage);
      plant.position.set(planter.x, groundY + 0.63, planter.z);
      plant.castShadow = true;
      group.add(pot, plant);
    }
  }

  return { lamps: coastalLamps, shelterLights: shelterKit.litMats, colliders };
}
