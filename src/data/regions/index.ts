import type { RegionDefinition } from '../../types/game';
import { MY_KHE_BEACH_REGION } from './myKheBeach';

export const REGIONS: Record<string, RegionDefinition> = {
  [MY_KHE_BEACH_REGION.id]: MY_KHE_BEACH_REGION,
};

export const DEFAULT_REGION_ID = MY_KHE_BEACH_REGION.id;

export function getRegionById(id: string): RegionDefinition {
  return REGIONS[id] ?? MY_KHE_BEACH_REGION;
}
