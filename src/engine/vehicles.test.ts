import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VehicleAssetLibrary, type VehicleType } from './vehicles';

function materials(group: THREE.Group) {
  const result = new Set<THREE.MeshLambertMaterial | THREE.MeshBasicMaterial>();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof THREE.MeshLambertMaterial || material instanceof THREE.MeshBasicMaterial) {
        result.add(material);
      }
    }
  });
  return [...result];
}

test('vehicle liveries share tracked resources without sharing animated lights', (t) => {
  const noop = () => {};
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true, value: {
      createElement: () => ({
        getContext: () => ({
          clearRect: noop, fillRect: noop, strokeRect: noop, fillText: noop,
          createRadialGradient: () => ({ addColorStop: noop }),
        }),
      }),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
  });

  const library = new VehicleAssetLibrary();
  const cases: Array<[VehicleType, number, number]> = [
    ['moto_grab', 12, 10], ['moto_be', 12, 10], ['moto_shopee', 12, 10],
    ['taxi_mailinh', 32, 12], ['taxi_vinasun', 32, 12], ['truck', 32, 16],
    ['bus', 64, 20], ['bus', 16, 6],
  ];
  const disposals = new Map<THREE.EventDispatcher<{ dispose: object }>, number>();
  for (const [type, width, height] of cases) {
    const a = library.create(type, 27);
    const b = library.create(type, 27);
    const aMats = materials(a.group);
    const bMats = materials(b.group);
    const livery = aMats.find(({ map }) => {
      const image = map?.image as { width: number; height: number } | undefined;
      return image?.width === width && image.height === height;
    });
    assert.ok(livery?.map, `missing ${type} ${width}×${height} livery`);
    assert.ok(bMats.includes(livery), `${type} livery material should be shared`);

    for (const resource of [livery, livery.map]) {
      disposals.set(resource, 0);
      resource.addEventListener('dispose', () => disposals.set(resource, disposals.get(resource)! + 1));
    }

    const headlight = (list: typeof aMats) => list.find((mat) =>
      mat instanceof THREE.MeshBasicMaterial && mat.color.getHexString() === 'e9e6d8',
    );
    const headA = headlight(aMats);
    const headB = headlight(bMats);
    assert.ok(headA && headB);
    assert.notEqual(headA, headB);
    a.setNightLights(1, true, 1, 0);
    assert.equal(headB.color.getHexString(), 'e9e6d8');
  }

  library.dispose();
  assert.ok([...disposals.values()].every((count) => count === 1));
});
