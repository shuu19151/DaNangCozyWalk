import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildMuongThanhTower,
  MUONG_THANH_TOWER,
  MUONG_THANH_TOWER_SPEC,
  muongThanhTowerHeight,
  sampleShaftHalfExtents,
  sampleSplitSeam,
} from './muongThanhTower';

function withFakeDocument<T>(fn: () => T): T {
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
    return fn();
  } finally {
    if (origDoc === undefined) delete (globalThis as { document?: unknown }).document;
    else (globalThis as { document?: unknown }).document = origDoc;
  }
}

test('spec: footprint 28 × 25.5 m, cao 145–155 m, thân tháp nằm gọn trong đế', () => {
  const h = muongThanhTowerHeight();
  assert.ok(h > 145 && h < 155, `height ${h}`);
  assert.equal(MUONG_THANH_TOWER_SPEC.height, h);
  assert.deepEqual(MUONG_THANH_TOWER_SPEC.footprint, { w: 28, d: 25.5 });
  assert.equal(MUONG_THANH_TOWER.podiumW, 28);
  assert.equal(MUONG_THANH_TOWER.podiumD, 25.5);

  assert.ok(MUONG_THANH_TOWER.shaftBaseW <= MUONG_THANH_TOWER.podiumW);
  assert.ok(MUONG_THANH_TOWER.shaftBaseD <= MUONG_THANH_TOWER.podiumD);
  assert.ok(MUONG_THANH_TOWER.shaftTopW <= MUONG_THANH_TOWER.shaftBaseW);
  assert.ok(MUONG_THANH_TOWER.shaftTopD <= MUONG_THANH_TOWER.shaftBaseD);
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

test('module cục bộ: mọi mesh, collider nằm trong footprint; có litMats; group ở gốc, không xoay', () => {
  withFakeDocument(() => {
    const tower = buildMuongThanhTower({}, (g) => g, (m) => m, (t) => t);
    const { w, d } = MUONG_THANH_TOWER_SPEC.footprint;

    assert.equal(tower.group.position.length(), 0);
    assert.equal(tower.group.rotation.y, 0);
    assert.equal(tower.spec, MUONG_THANH_TOWER_SPEC);
    assert.ok(tower.litMats.length > 0, 'litMats not empty');

    let meshCount = 0;
    const totalBox = new THREE.Box3();
    const tmpBox = new THREE.Box3();
    tower.group.updateMatrixWorld(true);
    tower.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount += 1;
        totalBox.union(tmpBox.setFromObject(obj));
      }
    });
    assert.ok(meshCount <= 22, `expected merged low mesh count, got ${meshCount}`);
    const eps = 0.05;
    assert.ok(totalBox.min.x >= -w / 2 - eps && totalBox.max.x <= w / 2 + eps, `x ${totalBox.min.x}..${totalBox.max.x}`);
    assert.ok(totalBox.min.z >= -d / 2 - eps && totalBox.max.z <= d / 2 + eps, `z ${totalBox.min.z}..${totalBox.max.z}`);
    assert.ok(totalBox.min.y >= -eps, `min.y ${totalBox.min.y}`);
    assert.ok(Math.abs(totalBox.max.y - muongThanhTowerHeight()) < 1, `max.y ${totalBox.max.y}`);

    assert.ok(tower.colliders.length > 0);
    for (const c of tower.colliders) {
      assert.ok(c.minX >= -w / 2 && c.maxX <= w / 2 && c.minZ >= -d / 2 && c.maxZ <= d / 2, `collider ${c.id}`);
    }

    const bottomWidth = sampleSplitSeam(0).xRightRib - sampleSplitSeam(0).xCutRib;
    const topWidth = sampleSplitSeam(1).xRightRib - sampleSplitSeam(1).xCutRib;
    assert.ok(bottomWidth >= MUONG_THANH_TOWER.shaftBaseW * 0.4);
    assert.ok(bottomWidth <= MUONG_THANH_TOWER.shaftBaseW * 0.46);
    assert.ok(topWidth < bottomWidth * 0.7);
  });
});

test('dispose giải phóng mọi geometry, material và texture đã track', () => {
  withFakeDocument(() => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    const tower = buildMuongThanhTower(
      {},
      (g) => (geos.add(g), g),
      (m) => (mats.add(m), m),
      (t) => (texs.add(t), t),
    );

    // Every mesh must use only tracked resources.
    tower.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      assert.ok(geos.has(obj.geometry), 'untracked geometry');
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) {
        assert.ok(mats.has(m), 'untracked material');
      }
    });

    let disposedGeo = 0;
    let disposedMat = 0;
    let disposedTex = 0;
    const seenGeo = new Set<THREE.BufferGeometry>();
    geos.forEach((g) => g.addEventListener('dispose', () => seenGeo.add(g)));
    mats.forEach((m) => m.addEventListener('dispose', () => disposedMat++));
    texs.forEach((t) => t.addEventListener('dispose', () => disposedTex++));
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
    disposedGeo = seenGeo.size;

    assert.ok(geos.size > 0 && mats.size > 0 && texs.size > 0);
    assert.equal(disposedGeo, geos.size);
    assert.equal(disposedMat, mats.size);
    assert.equal(disposedTex, texs.size);
    for (const m of tower.litMats) assert.ok(mats.has(m), 'litMat is tracked');
  });
});
