import test from 'node:test';
import assert from 'node:assert/strict';
import { fromLocalMapPoint, LOCAL_MAP_VIEW, projectMapPoint } from '../data/mapProjection';
import { worldXZToMap } from '../data/worldMap';
import { formatMapClipboardCoords, formatMapSceneCoords } from './mapDevCoords';

test('formatMapSceneCoords and formatMapClipboardCoords format known scene positions to 1 decimal place', () => {
  const cafePoint = worldXZToMap(-23.5, -12.2);
  assert.equal(formatMapSceneCoords(cafePoint), 'x: -23.5  z: -12.2');
  assert.equal(formatMapClipboardCoords(cafePoint), '-23.5, -12.2');

  const samplePoint = worldXZToMap(-47.34, -55.04);
  assert.equal(formatMapSceneCoords(samplePoint), 'x: -47.3  z: -55.0');
  assert.equal(formatMapClipboardCoords(samplePoint), '-47.3, -55.0');
});

test('local map UV converted with fromLocalMapPoint round-trips accurately through mapToWorldXZ', () => {
  const localCafe = projectMapPoint(LOCAL_MAP_VIEW, -23.5, -12.2);
  const canonicalCafe = fromLocalMapPoint(localCafe);
  assert.equal(formatMapSceneCoords(canonicalCafe), 'x: -23.5  z: -12.2');

  const localJunction = projectMapPoint(LOCAL_MAP_VIEW, 0, -25.4);
  const canonicalJunction = fromLocalMapPoint(localJunction);
  assert.equal(formatMapSceneCoords(canonicalJunction), 'x: 0.0  z: -25.4');
});

test('negative zero values near origin normalize to 0.0', () => {
  const nearZero = worldXZToMap(-0.02, -0.04);
  assert.equal(formatMapSceneCoords(nearZero), 'x: 0.0  z: 0.0');
  assert.equal(formatMapClipboardCoords(nearZero), '0.0, 0.0');
});
