import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeDiscoveryMask, isWorldPointRevealed } from '../map/discovery';
import type { PlayerSave } from './playerSave';
import { worldXZToMap } from './worldMap';
import { readWorldMapProgress } from './worldMapSave';
import { getMapWaypoint } from './worldMapState';

const old = {
  waypoint: { u: 0.4, v: 0.5 },
  customMarkers: [{ id: 'old-pin', name: 'Old pin', u: 0.4, v: 0.5 }],
  revealedMask: btoa('legacy bytes'),
  discovered: ['east-sea-park', 'unknown'],
  trackedLandmarkId: 'east-sea-park',
  hiddenCategories: ['bus', 'unknown'],
  minimapRotate: true,
};
const player: PlayerSave = { regionId: 'my-khe-beach', x: 38, z: -222, facing: 'up' };
const storage = (values: Record<string, string>) => ({ getItem: (key: string) => values[key] ?? null });

test('v1, v2 and v3 retain only IDs and preferences and rebuild fog from the saved player', () => {
  for (const version of [1, 2, 3]) {
    const progress = readWorldMapProgress(storage({ ['dn_ha_world_map_v' + version]: JSON.stringify(old) }), player);
    assert.deepEqual(progress.discovered, ['east-sea-park']);
    assert.equal(progress.trackedLandmarkId, 'east-sea-park');
    assert.deepEqual(progress.hiddenCategories, ['bus']);
    assert.equal(progress.minimapRotate, true);
    assert.equal(progress.waypoint, null);
    assert.equal(progress.customMarkers, undefined);
    assert.deepEqual(getMapWaypoint(progress), worldXZToMap(0, -10));
    const mask = decodeDiscoveryMask(progress.revealedMask);
    assert.ok(isWorldPointRevealed(mask, player.x, player.z));
    assert.equal(isWorldPointRevealed(mask, 0, -10), false);
  }
});

test('v4 takes precedence, preserves new pins and rejects a corrupt payload when loading', () => {
  const saved = { ...old, trackedLandmarkId: null,
    customMarkers: [...old.customMarkers, { id: 'bad', name: 'Out of bounds', u: -1, v: 0.5 }],
  };
  const values = { dn_ha_world_map_v4: JSON.stringify(saved), dn_ha_world_map_v3: JSON.stringify(old) };
  let progress = readWorldMapProgress(storage(values), player);
  assert.deepEqual(progress.waypoint, saved.waypoint);
  assert.deepEqual(progress.customMarkers?.map(({ id }) => id), ['old-pin']);
  progress = readWorldMapProgress(storage({ ...values, dn_ha_world_map_v4: '{' }), player);
  assert.equal(progress.waypoint, null);
  assert.equal(progress.customMarkers, undefined);
});

test('a saved regional landmark ID survives without using its old waypoint in the local map', () => {
  const saved = { ...old, trackedLandmarkId: 'mui-nghe' };
  const progress = readWorldMapProgress(storage({ dn_ha_world_map_v3: JSON.stringify(saved) }), player);
  assert.equal(progress.trackedLandmarkId, 'mui-nghe');
  assert.equal(getMapWaypoint(progress), null);
});
