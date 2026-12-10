import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildNalodHotel, NALOD_HOTEL_SPEC, nalodHotelHeight } from './nalodHotel';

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

test('spec: footprint 28 × 30 m, 19 tầng ≈ 54 m thân + biển ≈ 57 m', () => {
  const h = nalodHotelHeight();
  assert.ok(h > 55 && h < 59, `height ${h}`);
  assert.equal(NALOD_HOTEL_SPEC.height, h);
  assert.deepEqual(NALOD_HOTEL_SPEC.footprint, { w: 28, d: 30 });
});

for (const quality of ['high', 'low'] as const) {
  test(`module cục bộ (${quality}): mesh, collider nằm trong footprint; có litMats; group ở gốc`, () => {
    withFakeDocument(() => {
      const hotel = buildNalodHotel({ quality }, (g) => g, (m) => m, (t) => t);
      const { w, d } = NALOD_HOTEL_SPEC.footprint;
      assert.equal(hotel.group.position.length(), 0);
      assert.equal(hotel.group.rotation.y, 0);
      assert.equal(hotel.landmarkId, 'nalod-hotel');
      assert.ok(hotel.litMats.length > 0);

      let meshCount = 0;
      const total = new THREE.Box3();
      const tmp = new THREE.Box3();
      hotel.group.updateMatrixWorld(true);
      hotel.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          meshCount += 1;
          total.union(tmp.setFromObject(obj));
        }
      });
      assert.ok(meshCount <= 30, `mesh count ${meshCount}`);
      const eps = 0.02;
      assert.ok(total.min.x >= -w / 2 - eps && total.max.x <= w / 2 + eps, `x ${total.min.x}..${total.max.x}`);
      assert.ok(total.min.z >= -d / 2 - eps && total.max.z <= d / 2 + eps, `z ${total.min.z}..${total.max.z}`);
      assert.ok(total.min.y >= -eps, `min.y ${total.min.y}`);
      assert.ok(Math.abs(total.max.y - nalodHotelHeight()) < 1, `max.y ${total.max.y}`);
      for (const c of hotel.colliders) {
        assert.ok(c.minX >= -w / 2 && c.maxX <= w / 2 && c.minZ >= -d / 2 && c.maxZ <= d / 2);
      }
    });
  });
}

test('dispose giải phóng mọi geometry, material và texture đã track', () => {
  withFakeDocument(() => {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    const hotel = buildNalodHotel(
      {},
      (g) => (geos.add(g), g),
      (m) => (mats.add(m), m),
      (t) => (texs.add(t), t),
    );
    hotel.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      assert.ok(geos.has(obj.geometry), 'untracked geometry');
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) assert.ok(mats.has(m), 'untracked material');
    });
    let g = 0, m = 0, t = 0;
    geos.forEach((x) => x.addEventListener('dispose', () => g++));
    mats.forEach((x) => x.addEventListener('dispose', () => m++));
    texs.forEach((x) => x.addEventListener('dispose', () => t++));
    geos.forEach((x) => x.dispose());
    mats.forEach((x) => x.dispose());
    texs.forEach((x) => x.dispose());
    assert.ok(geos.size > 0 && mats.size > 0 && texs.size > 0);
    assert.equal(g, geos.size);
    assert.equal(m, mats.size);
    assert.equal(t, texs.size);
    for (const lm of hotel.litMats) assert.ok(mats.has(lm), 'litMat is tracked');
  });
});
