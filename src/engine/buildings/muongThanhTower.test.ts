import test from 'node:test';
import assert from 'node:assert/strict';
import { MUONG_THANH_TOWER, muongThanhTowerHeight } from './muongThanhTower';

test('tower is about 150 m tall and its offset sections stay strictly inside the 15.5 x 30 m podium', () => {
  const h = muongThanhTowerHeight();
  assert.ok(h > 145 && h < 155, `height ${h}`);
  assert.equal(MUONG_THANH_TOWER.podiumW, 15.5);
  assert.equal(MUONG_THANH_TOWER.podiumD, 30);

  for (const s of MUONG_THANH_TOWER.sections) {
    assert.ok(s.w <= MUONG_THANH_TOWER.podiumW && s.d <= MUONG_THANH_TOWER.podiumD);
    assert.ok(
      Math.abs(s.offsetX) + s.w / 2 <= MUONG_THANH_TOWER.podiumW / 2,
      `section w=${s.w} offsetX=${s.offsetX} overhangs podiumW=${MUONG_THANH_TOWER.podiumW}`,
    );
    assert.ok(
      Math.abs(s.offsetZ) + s.d / 2 <= MUONG_THANH_TOWER.podiumD / 2,
      `section d=${s.d} offsetZ=${s.offsetZ} overhangs podiumD=${MUONG_THANH_TOWER.podiumD}`,
    );
  }
});
