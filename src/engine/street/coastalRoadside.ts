import type * as THREE from 'three';
import { AVENUE_COAST_CROSSING_X } from '../../data/eastSeaPark';
import { COASTAL_JUNCTION_CLEARANCE } from '../../data/roadProfiles';
import { getBayCurveOffsetZ, getBayCurveSlope } from '../bayCurve';
import { createPalmKit } from '../foliage';
import type { ProceduralTextureSet } from '../textures';
import { createBusShelterKit } from './busShelter';
import { buildStreetLamps, type StreetLampMount } from './streetLamp';

export function buildCoastalRoadside(
  group: THREE.Group,
  textures: Pick<ProceduralTextureSet, 'palmBark' | 'palmFrond'>,
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
) {
  // Long double row of coconut palms along the green median
  const medPalmCoords: Array<[number, number, number]> = [];
  for (let px = -64; px <= 84; px += 7.4) {
    const cz = getBayCurveOffsetZ(px);
    if (Math.abs(px) > COASTAL_JUNCTION_CLEARANCE + 0.6 && Math.abs(px - AVENUE_COAST_CROSSING_X) > 2.1) medPalmCoords.push([px, cz - 24.85, 0.96]);
    const offsetX = px + 3.4;
    if (Math.abs(offsetX) > COASTAL_JUNCTION_CLEARANCE + 0.6 && Math.abs(offsetX - AVENUE_COAST_CROSSING_X) > 2.1) {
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
    // Keep near-side coastal lamps clear of both crosswalk ramps (x = ±22.5)
    if (Math.abs(Math.abs(lx) - 22.5) > 2.4) {
      rLampCoords.push([lx, cz - 18.0]);
    }
    const inlandX = lx + 5.5;
    // Keep far-side coastal lamps clear of the junction corners, crosswalks, signal poles, and coastal direction sign
    if (Math.abs(inlandX) > 26.8 && Math.abs(inlandX - -29.2) > 2.2) {
      rLampCoords.push([inlandX, getBayCurveOffsetZ(inlandX) - 32.78]);
    }
  }
  const coastalLamps = buildStreetLamps(group, rLampCoords.map(([x, z]): StreetLampMount => {
    const avenueLamp = Math.abs(x) === 9.7 && z < -38;
    return {
      x, z, ground: z < -25 ? 0.38 : 0.24, kind: 'coastal',
      pool: {
        x: avenueLamp ? x * 0.74 : x,
        y: avenueLamp ? 0.344 : 0.296,
        z: avenueLamp ? z : z < -25 ? z + 2.1 : z - 2.1,
      },
    };
  }), trackGeo, trackMat);

  // Bus stop shelters along sidewalk, facing the coastal road (toward -Z).
  const shelterKit = createBusShelterKit(trackGeo, trackMat);
  for (const bx of [26, 45]) {
    const shelter = shelterKit.create();
    shelter.position.set(bx, 0.31, getBayCurveOffsetZ(bx) - 17.3);
    shelter.rotation.y = Math.PI - Math.atan(getBayCurveSlope(bx));
    group.add(shelter);
  }

  return { lamps: coastalLamps, shelterLights: shelterKit.litMats };
}
