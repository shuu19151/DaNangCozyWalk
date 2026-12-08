import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_GEO_ORIGIN } from '../data/mapRegions';
import { MAP_METERS_PER_UNIT, SCENE_METERS_PER_UNIT } from './units';

test('the scene and map keep their current scales and the GPS origin uses the map scale', () => {
  assert.equal(SCENE_METERS_PER_UNIT, 1);
  assert.equal(MAP_METERS_PER_UNIT, 40);
  assert.equal(MAP_GEO_ORIGIN.metersPerTile, MAP_METERS_PER_UNIT);
});
