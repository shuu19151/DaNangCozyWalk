import * as THREE from 'three';
import { ZONES } from '../data/zones';
import type { RegionDefinition } from '../types/game';
import { groundHeightAt } from './math';

export function createZoneDebugOverlay(region: RegionDefinition) {
  const positions: number[] = [];
  const colors: number[] = [];
  for (const zone of ZONES) {
    if (zone.regionId !== region.id) continue;
    const { minX, maxX, minZ, maxZ } = zone.bounds;
    const corners = [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ], [minX, minZ]];
    const color = new THREE.Color(zone.ambience === 'beach' ? '#64f1ff' : '#ffbf62');
    const curveOffsetZ = 'curveOffsetZ' in zone && zone.curveOffsetZ ? zone.curveOffsetZ : undefined;
    for (let edge = 1; edge < corners.length; edge++) {
      const [ax, az] = corners[edge - 1];
      const [bx, bz] = corners[edge];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
      for (let step = 0; step < steps; step++) {
        for (const index of [step, step + 1]) {
          const x = THREE.MathUtils.lerp(ax, bx, index / steps);
          const z = THREE.MathUtils.lerp(az, bz, index / steps) + (curveOffsetZ ? curveOffsetZ(x) : 0);
          positions.push(x, Math.max(region.bounds.waterLevel ?? 0, groundHeightAt(x, z, region.bounds)) + 0.18, z);
          colors.push(color.r, color.g, color.b);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.LineBasicMaterial({
    vertexColors: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.renderOrder = 1000;
  return lines;
}
