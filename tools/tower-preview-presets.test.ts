import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTowerSpecText,
  PREVIEW_CAMERA_PRESETS,
  PREVIEW_LIGHTING_PRESETS,
  TOWER_TOTAL_HEIGHT,
} from './tower-preview-presets';

test('lighting presets cover day, sunset, and night with monotonic nightFactor', () => {
  assert.equal(PREVIEW_LIGHTING_PRESETS.day.nightFactor, 0);
  assert.ok(PREVIEW_LIGHTING_PRESETS.sunset.nightFactor > 0 && PREVIEW_LIGHTING_PRESETS.sunset.nightFactor < 1);
  assert.equal(PREVIEW_LIGHTING_PRESETS.night.nightFactor, 1);
});

test('camera presets stay well outside tower geometry and focus within tower height', () => {
  for (const preset of Object.values(PREVIEW_CAMERA_PRESETS)) {
    const [px, py, pz] = preset.position;
    const [tx, ty, tz] = preset.target;
    const dist = Math.hypot(px - tx, py - ty, pz - tz);
    assert.ok(dist > 30, `${preset.id} distance ${dist} too close`);
    assert.ok(ty >= 0 && ty <= TOWER_TOTAL_HEIGHT, `${preset.id} target Y ${ty} out of bounds`);
  }
  assert.match(formatTowerSpecText(), /15\.5 × 30 m/);
});
