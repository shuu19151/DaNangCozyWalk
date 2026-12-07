import type { SpriteDirection } from '../types/game';
import { getZoneById, type ZoneId } from './zones';

const KEY = 'dn_ha_player_position_v1';
const DIRECTIONS: readonly SpriteDirection[] = ['up', 'down', 'left', 'right'];

export interface PlayerSave {
  regionId: string;
  x: number;
  z: number;
  facing: SpriteDirection;
  zoneId?: ZoneId;
}

export function loadPlayer(): PlayerSave | undefined {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    if (typeof saved?.regionId !== 'string' || !Number.isFinite(saved.x) ||
        !Number.isFinite(saved.z) || !DIRECTIONS.includes(saved.facing)) return undefined;
    return { ...saved, zoneId: getZoneById(saved.zoneId)?.id };
  } catch {
    return undefined;
  }
}

export function savePlayer(player: PlayerSave) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(player));
  } catch {
    // Gameplay still works when browser storage is unavailable.
  }
}
