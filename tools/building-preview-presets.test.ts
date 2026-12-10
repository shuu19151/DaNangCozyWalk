import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cameraPresetsFor,
  formatSpecText,
  PREVIEW_LIGHTING_PRESETS,
} from './building-preview-presets';
import { MUONG_THANH_TOWER_SPEC } from '../src/engine/buildings/muongThanhTower';
import { PREVIEW_BUILDINGS, findPreviewBuilding } from './building-registry';

test('lighting presets cover day, sunset, and night with monotonic nightFactor', () => {
  assert.equal(PREVIEW_LIGHTING_PRESETS.day.nightFactor, 0);
  assert.ok(PREVIEW_LIGHTING_PRESETS.sunset.nightFactor > 0 && PREVIEW_LIGHTING_PRESETS.sunset.nightFactor < 1);
  assert.equal(PREVIEW_LIGHTING_PRESETS.night.nightFactor, 1);
});

test('camera presets stay outside the building and look within its height, tall or small', () => {
  const specs = [
    MUONG_THANH_TOWER_SPEC,
    { footprint: { w: 20, d: 15 }, height: 12 },
    { footprint: { w: 8, d: 6 }, height: 9 },
  ];
  for (const spec of specs) {
    const { w, d } = spec.footprint;
    const minDist = Math.min(w, d, 30);
    for (const preset of Object.values(cameraPresetsFor(spec))) {
      const [px, py, pz] = preset.position;
      const [tx, ty, tz] = preset.target;
      const dist = Math.hypot(px - tx, py - ty, pz - tz);
      assert.ok(dist > minDist, `${preset.id} distance ${dist} too close (${w}×${d}×${spec.height})`);
      assert.ok(ty >= 0 && ty <= spec.height, `${preset.id} target Y ${ty} out of bounds`);
      const inside = Math.abs(px) < w / 2 && Math.abs(pz) < d / 2 && py < spec.height;
      assert.ok(!inside, `${preset.id} camera is inside the building`);
    }
  }
  assert.match(formatSpecText(MUONG_THANH_TOWER_SPEC), /28 × 25\.5 m/);
});

test('registry: unique ids, specs are valid, unknown id falls back to the first building', () => {
  const ids = PREVIEW_BUILDINGS.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(findPreviewBuilding('does-not-exist'), PREVIEW_BUILDINGS[0]);
  assert.equal(findPreviewBuilding(null), PREVIEW_BUILDINGS[0]);
});
