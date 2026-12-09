import test from 'node:test';
import assert from 'node:assert/strict';
import { PedestrianTraffic } from './pedestrianTraffic';
import { avenueFrameAt } from '../math';

const car = { width: 1.9, length: 4.2 };
const motorbike = { width: 0.7, length: 1.8 };
const sampleLine = (z: number, distance: number, out: { x: number; z: number; yaw: number }) => {
  out.x = 0;
  out.z = z + distance;
  out.yaw = 0;
};

test('cars yield to the player and Bo in their lane and resume when they step out', () => {
  const traffic = new PedestrianTraffic();
  traffic.beginFrame(10, 0, 0, 5);
  assert.ok(traffic.speedLimit(car, 9, 0, sampleLine) < 9);
  assert.equal(traffic.limitTravel(car, 0.45, 2.2, sampleLine), 0);
  traffic.beginFrame(0, 5, 10, 0);
  assert.equal(traffic.limitTravel(motorbike, 0.45, 3.5, sampleLine), 0);
  traffic.beginFrame(5, 5, -5, 5);
  assert.equal(traffic.speedLimit(car, 9, 0, sampleLine), 9);
  assert.equal(traffic.limitTravel(car, 0.45, 2.2, sampleLine), 0.45);
});

test('a vehicle looks ahead on the bent avenue and rejects an occupied spawn footprint', () => {
  const traffic = new PedestrianTraffic();
  const walker = avenueFrameAt(140, 7);
  traffic.beginFrame(walker.x, walker.z);
  const sampleCurve = (station: number, distance: number, out: { x: number; z: number; yaw: number }) => {
    const { x, z, heading } = avenueFrameAt(station + distance, 7);
    out.x = x;
    out.z = z;
    out.yaw = Math.PI - heading;
  };
  assert.ok(traffic.speedLimit(car, 9, 134, sampleCurve) < 9);
  assert.equal(traffic.isClear(car, walker.x, walker.z, Math.PI - walker.heading, 1), false);
});
