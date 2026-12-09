import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildMuongThanhTower,
  MUONG_THANH_TOWER,
  muongThanhTowerHeight,
  sampleShaftHalfExtents,
  sampleSplitSeam,
} from './muongThanhTower';

test('tháp cao ~149 m, mặt tiền rộng theo X và không nhô ra ngoài đế 28 × 30 m', () => {
  const h = muongThanhTowerHeight();
  assert.ok(h > 145 && h < 155, `height ${h}`);
  assert.equal(MUONG_THANH_TOWER.podiumW, 28);
  assert.equal(MUONG_THANH_TOWER.podiumD, 30);

  assert.ok(MUONG_THANH_TOWER.shaftBaseW <= MUONG_THANH_TOWER.podiumW);
  assert.ok(MUONG_THANH_TOWER.shaftBaseD <= MUONG_THANH_TOWER.podiumD);
  assert.ok(MUONG_THANH_TOWER.shaftTopW <= MUONG_THANH_TOWER.shaftBaseW);
  assert.ok(MUONG_THANH_TOWER.shaftTopD <= MUONG_THANH_TOWER.shaftBaseD);
  // Front facade runs along X (~26 m) and depth runs along Z (~16-18 m)
  assert.ok(MUONG_THANH_TOWER.shaftBaseW >= 24 && MUONG_THANH_TOWER.shaftBaseW <= 27);
  assert.ok(MUONG_THANH_TOWER.shaftBaseD >= 16 && MUONG_THANH_TOWER.shaftBaseD <= 18.5);

  for (const u of [0, 0.25, 0.4, 0.7, 1]) {
    const ext = sampleShaftHalfExtents(u);
    const seam = sampleSplitSeam(u);
    assert.ok(ext.halfW <= MUONG_THANH_TOWER.podiumW / 2);
    assert.ok(ext.halfD <= MUONG_THANH_TOWER.podiumD / 2);
    assert.ok(seam.xRightRib < ext.halfW && seam.xCutRib > -ext.halfW);
    assert.ok(seam.xCutRib > 0 && seam.xRightRib > seam.xCutRib, 'louver strip sits on the +X right side');
  }
});

test('tháp dựng được hoàn chỉnh với số draw call gọn và mọi phần đều nằm trong footprint 28 × 30 m', () => {
  const noop = () => {};
  const fakeCtx = new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === 'measureText') return () => ({ width: 50 });
        if (prop === 'createLinearGradient') return () => ({ addColorStop: noop });
        return noop;
      },
    },
  );
  const origDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    createElement: () => ({ width: 512, height: 512, getContext: () => fakeCtx }),
  };

  try {
    const tower = buildMuongThanhTower({ x: 0, z: 0, y: 0 }, (g) => g, (m) => m, (t) => t);
    let meshCount = 0;
    const totalBox = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    tower.group.updateMatrixWorld(true);

    tower.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        tmpBox.setFromObject(obj);
        totalBox.union(tmpBox);
      }
    });

    assert.ok(meshCount <= 22, `expected merged low mesh count, got ${meshCount}`);
    assert.ok(totalBox.min.x >= -MUONG_THANH_TOWER.podiumW / 2 - 0.05, `total min.x=${totalBox.min.x}`);
    assert.ok(totalBox.max.x <= MUONG_THANH_TOWER.podiumW / 2 + 0.05, `total max.x=${totalBox.max.x}`);
    assert.ok(totalBox.min.z >= -MUONG_THANH_TOWER.podiumD / 2 - 0.05, `total min.z=${totalBox.min.z}`);
    assert.ok(totalBox.max.z <= MUONG_THANH_TOWER.podiumD / 2 + 0.05, `total max.z=${totalBox.max.z}`);

    const bottomWidth = sampleSplitSeam(0).xRightRib - sampleSplitSeam(0).xCutRib;
    const topWidth = sampleSplitSeam(1).xRightRib - sampleSplitSeam(1).xCutRib;
    assert.ok(bottomWidth >= MUONG_THANH_TOWER.shaftBaseW * 0.4, `bottom louver width ${bottomWidth}`);
    assert.ok(bottomWidth <= MUONG_THANH_TOWER.shaftBaseW * 0.46, `bottom louver width ${bottomWidth}`);
    assert.ok(topWidth < bottomWidth * 0.7, `expected upward taper: top=${topWidth} vs bottom=${bottomWidth}`);
  } finally {
    if (origDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDoc;
  }
});
