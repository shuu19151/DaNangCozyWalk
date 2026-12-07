import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BRIDGE_ACCENT_PALETTE, sampleBridgeAccent } from './bridgeTranThiLy';

const at = (elapsed: number) => sampleBridgeAccent(elapsed, new THREE.Color());

test('accent starts on the first palette colour and reaches each colour every 12.5 s', () => {
  assert.ok(at(0).equals(BRIDGE_ACCENT_PALETTE[0]));
  assert.ok(at(12.5).equals(BRIDGE_ACCENT_PALETTE[1]));
});

test('accent wraps around the palette and blends continuously', () => {
  const n = BRIDGE_ACCENT_PALETTE.length;
  const near = at(n * 12.5 - 1e-6);
  assert.ok(Math.abs(near.r - BRIDGE_ACCENT_PALETTE[0].r) < 1e-3 && Math.abs(near.g - BRIDGE_ACCENT_PALETTE[0].g) < 1e-3);
  const mid = at(6.25);
  const [a, b] = [BRIDGE_ACCENT_PALETTE[0], BRIDGE_ACCENT_PALETTE[1]];
  assert.ok(Math.abs(mid.r - (a.r + b.r) / 2) < 1e-6);
});
