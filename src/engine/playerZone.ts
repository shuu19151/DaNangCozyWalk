import { ZONES, getZoneById, type Zone } from '../data/zones';

export const ZONE_CHECK_INTERVAL = 0.25;
const BORDER_MARGIN = 0.65;

function contains(zone: Zone, x: number, z: number, margin = 0): boolean {
  const { minX, maxX, minZ, maxZ } = zone.bounds;
  const offsetZ = 'curveOffsetZ' in zone && zone.curveOffsetZ ? zone.curveOffsetZ(x) : 0;
  return x >= minX - margin && x <= maxX + margin &&
    z >= minZ + offsetZ - margin && z <= maxZ + offsetZ + margin;
}

export function resolvePlayerZone(
  regionId: string,
  x: number,
  z: number,
  priorId?: string,
): Zone {
  const prior = getZoneById(priorId);
  if (prior?.regionId === regionId && contains(prior, x, z, BORDER_MARGIN)) return prior;

  const fallback = ZONES.find((zone) => zone.regionId === regionId) ?? ZONES[0];
  return ZONES.find((zone) => zone.regionId === regionId && contains(zone, x, z)) ?? fallback;
}

export class PlayerZoneTracker {
  private elapsed = 0;
  public current: Zone;

  constructor(private readonly regionId: string, x: number, z: number, savedId?: string) {
    this.current = resolvePlayerZone(regionId, x, z, savedId);
  }

  update(dt: number, x: number, z: number): boolean {
    this.elapsed += dt;
    if (this.elapsed < ZONE_CHECK_INTERVAL) return false;
    this.elapsed %= ZONE_CHECK_INTERVAL;

    const next = resolvePlayerZone(this.regionId, x, z, this.current.id);
    if (next === this.current) return false;
    this.current = next;
    return true;
  }
}
