import * as THREE from 'three';
import { buildStreetLamps, type StreetLampMount } from './street/streetLamp';
import { roadSignTexture } from './street/signs';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;
type Box = [x: number, y: number, z: number, width: number, height: number, depth: number];

export function buildAvenueStreetscape(
  group: THREE.Group,
  halfWidth: number,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
) {
  const boxGeo = trackGeo(new THREE.BoxGeometry());
  const batches = new Map<THREE.Material, Box[]>();
  const material = (color: string) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.88 }));
  const stone = material('#bbb9ae');
  const wood = material('#805333');
  const metal = material('#393f41');
  const soil = material('#4d4336');
  const leaf = material('#435734');
  const petals = material('#d9a460');
  const lampMounts: StreetLampMount[] = [];
  function box(mat: THREE.Material, ...part: Box) {
    const batch = batches.get(mat) ?? [];
    batch.push(part);
    batches.set(mat, batch);
  }

  for (const side of [-1, 1]) {
    const edgeX = side * (halfWidth + 3.3);
    // The mow strip and curb stay beyond the existing sidewalk.
    box(stone, edgeX, 0.276, -67.4, 0.5, 0.132, 60);
    box(soil, edgeX + side * 0.42, 0.23, -67.4, 0.28, 0.04, 60);
    for (const z of [-49, -65, -81, -94]) {
      const x = edgeX + side * 1.2;
      box(stone, x, 0.255, z, 1.65, 0.09, 3.3);
      box(soil, x + side * 2.1, 0.24, z + 3.2, 0.65, 0.08, 2.6);
      box(leaf, x + side * 2.1, 0.47, z + 3.2, 0.52, 0.40, 2.45);
      box(stone, x + side * 2.55, 0.39, z + 3.2, 0.16, 0.36, 2.55);
      box(wood, x, 0.70, z, 0.52, 0.12, 1.7);
      box(wood, x + side * 0.23, 1.01, z, 0.10, 0.37, 1.7);
      for (const dz of [-0.59, 0.59]) {
        box(metal, x, 0.52, z + dz, 0.49, 0.26, 0.10);
        box(metal, x + side * 0.22, 0.82, z + dz, 0.06, 0.36, 0.08);
      }
      box(metal, x, 0.52, z + 1.27, 0.36, 0.48, 0.36);
      box(stone, x + side * 1.0, 0.45, z, 0.62, 0.43, 1.5);
      box(soil, x + side * 1.0, 0.68, z, 0.50, 0.06, 1.35);
      for (const dz of [-0.47, 0, 0.47]) {
        box(leaf, x + side * 1.0, 0.78, z + dz, 0.34, 0.18, 0.32);
        box(petals, x + side * 1.0, 0.89, z + dz, 0.13, 0.09, 0.15);
      }
      lampMounts.push({ x: edgeX + side * 0.48, z: z + 2.3, ground: 0.42, kind: 'bollard' });
    }
  }

  const canopy = trackGeo(new THREE.ConeGeometry(1.14, 0.48, 8));
  const stool = material('#a45838');
  const cooler = material('#49869b');
  for (const [x, z, color, label] of [
    [-halfWidth - 5.8, -40.5, '#d95843', 'NƯỚC MÍA'],
    [halfWidth + 5.8, -42, '#2b88a8', 'DỪA TƯƠI'],
    [-halfWidth - 5.8, -64, '#c48b40', 'BÁNH MÌ'],
  ] as const) {
    box(stone, x, 0.26, z, 2.4, 0.10, 2.0);
    box(metal, x, 0.38, z, 0.40, 0.14, 0.40);
    box(metal, x, 1.44, z, 0.09, 2.26, 0.09);
    box(wood, x, 0.72, z, 1.3, 0.8, 0.62);
    box(stone, x, 1.15, z, 1.48, 0.10, 0.74);
    box(cooler, x + 0.41, 1.32, z, 0.40, 0.24, 0.40);
    for (const dx of [-0.49, -0.29, -0.09]) box(leaf, x + dx, 1.3, z, 0.17, 0.20, 0.17);
    box(metal, x - 0.89, 0.48, z + 0.48, 0.10, 0.32, 0.10);
    box(stool, x - 0.89, 0.66, z + 0.48, 0.33, 0.08, 0.33);
    const shade = new THREE.Mesh(canopy, material(color));
    shade.position.set(x, 2.54, z);
    group.add(shade);
    const labelMat = trackMat(new THREE.MeshStandardMaterial({ map: roadSignTexture([label], '#532f22') }));
    const sign = new THREE.Mesh(boxGeo, labelMat);
    sign.position.set(x, 0.94, z + 0.32);
    sign.scale.set(1.17, 0.29, 0.04);
    group.add(sign);
  }

  const dummy = new THREE.Object3D();
  for (const [mat, parts] of batches) {
    const mesh = new THREE.InstancedMesh(boxGeo, mat, parts.length);
    parts.forEach(([x, y, z, w, h, d], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const lamps = buildStreetLamps(group, lampMounts, trackGeo, trackMat, metal);
  return (night: number) => lamps.update(night * 0.85);
}

let vergeTexture: THREE.CanvasTexture | undefined;

export function getVergeTexture() {
  if (vergeTexture) return vergeTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const colors = ['#405842', '#465e44', '#4a6248', '#3c5440'];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const pattern = Math.imul(x + 23, 374761393) ^ Math.imul(y + 7, 668265263);
      ctx.fillStyle = colors[(pattern ^ (pattern >>> 11)) & 3];
      ctx.fillRect(x, y, 1, 1);
    }
  }
  for (const [x, y] of [[5, 21], [18, 6], [28, 26]]) {
    ctx.fillStyle = '#526c4b';
    ctx.fillRect(x - 1, y, 3, 1);
    ctx.fillRect(x, y - 1, 1, 3);
    ctx.fillStyle = '#828368';
    ctx.fillRect(x, y, 1, 1);
  }
  vergeTexture = new THREE.CanvasTexture(canvas);
  vergeTexture.colorSpace = THREE.SRGBColorSpace;
  vergeTexture.magFilter = THREE.NearestFilter;
  vergeTexture.wrapS = vergeTexture.wrapT = THREE.RepeatWrapping;
  return vergeTexture;
}
