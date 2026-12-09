import test from 'node:test';
import assert from 'node:assert/strict';
import { MY_KHE_BEACH_REGION } from '../data/regions/myKheBeach';
import { getBayCurveOffsetZ, getBayCurveSlope } from './bayCurve';
import { planAvenueTubeHouses } from './buildings/tubeHouse';
import { generateCoastalLayout, getCoastalLayoutColliders } from './coastalTown';

test('coastal props inside the playable area get colliders, the rest do not', () => {
  const bounds = MY_KHE_BEACH_REGION.bounds;
  const layout = generateCoastalLayout(getBayCurveOffsetZ, getBayCurveSlope, bounds);
  const colliders = getCoastalLayoutColliders(layout, bounds);

  assert.ok(colliders.length > 0);
  for (const c of colliders) {
    const cx = (c.minX + c.maxX) / 2;
    const cz = (c.minZ + c.maxZ) / 2;
    assert.ok(cx >= bounds.playableMinX && cx <= bounds.playableMaxX, `${c.id} x=${cx}`);
    assert.ok(cz >= bounds.playableMinZ && cz <= bounds.playableMaxZ, `${c.id} z=${cz}`);
  }
  // The western lifeguard tower (x=-46) is now reachable and must block the player
  assert.ok(colliders.some((c) => c.id.includes('lifeguardTower') && c.minX < -46 && c.maxX > -46));
  // Nothing east of the playable area (fishing village, headland rocks) leaks in
  assert.ok(colliders.every((c) => c.maxX < bounds.playableMaxX + 2));
});

test('coastal layout retains palms, benches, beach props, and fishing village without buildings', () => {
  const layout = generateCoastalLayout(getBayCurveOffsetZ, getBayCurveSlope, MY_KHE_BEACH_REGION.bounds);
  assert.equal('buildings' in layout, false);

  const propKinds = new Set(layout.props.map((p) => p.kind));
  for (const expected of ['palm', 'bench', 'blueTent', 'greenTent', 'strawUmbrella', 'lounger', 'thung', 'rock'] as const) {
    assert.ok(propKinds.has(expected), `expected coastal prop ${expected}`);
  }

  const specialKinds = new Set(layout.specials.map((s) => s.kind));
  for (const expected of [
    'lifeguardTower', 'volleyball', 'kayakRack', 'flagpole',
    'woodenBoat', 'dryingNet', 'fishRack', 'shrine', 'climbPathStep',
  ] as const) {
    assert.ok(specialKinds.has(expected), `expected coastal special ${expected}`);
  }
});

test('avenue tube-house planner produces non-empty lots independently', () => {
  const specs = planAvenueTubeHouses();
  assert.ok(specs.length > 10);
});

