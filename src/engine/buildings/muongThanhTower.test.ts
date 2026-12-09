import test from 'node:test';
import assert from 'node:assert/strict';
import { MUONG_THANH_TOWER, muongThanhTowerHeight } from './muongThanhTower';

test('tower is about 150 m tall and its tower sections never overhang the podium', () => {
  const h = muongThanhTowerHeight();
  assert.ok(h > 145 && h < 155, `height ${h}`);
  for (const s of MUONG_THANH_TOWER.sections) {
    assert.ok(s.w <= MUONG_THANH_TOWER.podiumW && s.d <= MUONG_THANH_TOWER.podiumD);
  }
});
