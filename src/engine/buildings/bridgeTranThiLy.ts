import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPixelCanvas, makeCrispTexture } from '../textures';

// Cầu Trần Thị Lý over the Hàn River: slender tapered sail-shaped inclined concrete pylon with fanned
// cable stays. Built by farHorizon, which owns the river and feeds the shared accent colour.

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

export interface BridgeTranThiLyPlacement {
  x: number;
  /** Ground height of the bridge group origin. */
  y: number;
  z: number;
}

export interface BridgeTranThiLy {
  group: THREE.Group;
  /** `accent` is the current light colour from `sampleBridgeAccent`; `warmNight` = max(night, dusk * 0.72). */
  update: (nightFactor: number, warmNight: number, horizonColor: THREE.Color, accent: THREE.Color) => void;
}

/** Architectural light colours the bridge cycles through. */
export const BRIDGE_ACCENT_PALETTE: readonly THREE.Color[] = [
  new THREE.Color('#ff7eb6'), // soft magenta-pink
  new THREE.Color('#5ce1e6'), // coastal cyan
  new THREE.Color('#ffd166'), // warm gold
  new THREE.Color('#a88bff'), // pastel violet
];

/** Slow colour shift (one palette step every ~12 s); writes into `out` and returns it. */
export function sampleBridgeAccent(elapsed: number, out: THREE.Color): THREE.Color {
  const n = BRIDGE_ACCENT_PALETTE.length;
  const cycle = (elapsed * 0.08) % n;
  const i = Math.floor(cycle);
  return out.copy(BRIDGE_ACCENT_PALETTE[i]).lerp(BRIDGE_ACCENT_PALETTE[(i + 1) % n], cycle - i);
}

const concreteDay = new THREE.Color('#ece6da');
const concreteNight = new THREE.Color('#2d3952');
const cableDay = '#d4dfe8';

const concreteTexCache = new Map<string, THREE.CanvasTexture>();

/** Subtle ribbed concrete pixel-art texture for Cầu Trần Thị Lý sail pylon & deck. */
function getBridgeConcreteTexture(): THREE.CanvasTexture {
  const key = 'bridge-concrete-v1';
  const existing = concreteTexCache.get(key);
  if (existing) return existing;

  const { canvas, ctx } = createPixelCanvas(16, 64);
  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(0, 0, 16, 64);
  // Subtle architectural formwork seams
  for (let y = 0; y < 64; y += 8) {
    ctx.fillStyle = '#d0d9e2';
    ctx.fillRect(0, y, 16, 1);
  }
  // Vertical central spine highlight & edge chamfer shadow
  ctx.fillStyle = '#f5f8fb';
  ctx.fillRect(6, 0, 4, 64);
  ctx.fillStyle = '#c5d0dc';
  ctx.fillRect(0, 0, 2, 64);
  ctx.fillRect(14, 0, 2, 64);
  const tex = makeCrispTexture(canvas);
  tex.wrapT = THREE.RepeatWrapping;
  concreteTexCache.set(key, tex);
  return tex;
}

export function buildBridgeTranThiLy(
  placement: BridgeTranThiLyPlacement,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
): BridgeTranThiLy {
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'bridge-tran-thi-ly';
  bridgeGroup.position.set(placement.x, placement.y, placement.z);

  const bridgeConcreteParts: THREE.BufferGeometry[] = [];
  const bridgeCableParts: THREE.BufferGeometry[] = [];

  // Grounded concrete deck + approach ramps + river piers spanning the Hàn River (z = -9.6..+9.6)
  const deckGeo = new THREE.BoxGeometry(3.4, 0.46, 19.2);
  deckGeo.translate(0, 2.15, 0);
  bridgeConcreteParts.push(deckGeo);
  for (const rz of [-10.8, 10.8]) {
    const ramp = new THREE.BoxGeometry(3.2, 0.42, 3.6);
    ramp.rotateX(rz > 0 ? 0.36 : -0.36);
    ramp.translate(0, 1.48, rz);
    bridgeConcreteParts.push(ramp);
  }
  for (const pz of [-7.4, -0.8, 6.2]) {
    const pier = new THREE.BoxGeometry(2.5, 2.35, 0.85);
    pier.translate(0, 1.05, pz);
    bridgeConcreteParts.push(pier);
  }
  // Wide pedestal footing anchored in river under pylon base
  const footing = new THREE.BoxGeometry(3.8, 1.2, 2.6);
  footing.translate(0, 0.45, 0.8);
  bridgeConcreteParts.push(footing);

  // Slender tapered sail-shaped pylon leaning ~12° west (-Z) like the real Cầu Trần Thị Lý
  const pylonH = 19.6;
  const pylonTiltX = -0.21;
  const pylonShaft = new THREE.CylinderGeometry(0.32, 0.82, pylonH, 4);
  pylonShaft.rotateY(Math.PI / 4);
  pylonShaft.scale(0.88, 1.0, 1.28);
  pylonShaft.translate(0, pylonH * 0.5, 0);
  pylonShaft.rotateX(pylonTiltX);
  pylonShaft.translate(0, 0.8, 0.8);
  bridgeConcreteParts.push(pylonShaft);

  // Subtle horizontal cross-collar bracing at mid-pylon & upper sail fin
  const collar = new THREE.BoxGeometry(2.4, 0.48, 1.4);
  collar.translate(0, 2.6, 0.8);
  bridgeConcreteParts.push(collar);

  // Twin slender V-legs meeting the pylon base
  for (const side of [-1, 1]) {
    const leg = new THREE.CylinderGeometry(0.2, 0.34, 7.6, 4);
    leg.rotateY(Math.PI / 4);
    leg.translate(0, 3.8, 0);
    leg.rotateZ(side * 0.21);
    leg.rotateX(pylonTiltX * 0.55);
    leg.translate(side * 1.55, 0.5, 0.8);
    bridgeConcreteParts.push(leg);
  }

  // Fanned sail cable stays radiating cleanly from the upper tapered pylon to both deck spans
  const addCable = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.042) => {
    const v0 = new THREE.Vector3(x0, y0, z0);
    const v1 = new THREE.Vector3(x1, y1, z1);
    const dir = v1.clone().sub(v0);
    const len = dir.length();
    const mid = v0.clone().add(v1).multiplyScalar(0.5);
    const cyl = new THREE.CylinderGeometry(r, r, len, 4);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    cyl.applyMatrix4(m);
    bridgeCableParts.push(cyl);
  };

  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const py = 7.4 + t * 11.4;
    const pz = 0.8 + Math.sin(pylonTiltX) * py;
    // Main eastern 3-plane sail fan (+Z toward coast)
    const eastDeckZ = 2.0 + t * 7.2;
    addCable(-1.45, 2.38, eastDeckZ, -0.14, py, pz, 0.042);
    addCable(1.45, 2.38, eastDeckZ, 0.14, py, pz, 0.042);
    // Back-stay western sail fan (-Z toward city)
    const westDeckZ = -1.8 - t * 7.4;
    addCable(0, 2.38, westDeckZ, 0, py, pz, 0.046);
  }

  const bridgeConcreteMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: getBridgeConcreteTexture(),
      color: '#e8edf2',
      fog: true,
    }),
  );
  const bridgeCableMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#cfdbe6',
      fog: true,
    }),
  );
  const bridgeMesh = new THREE.Mesh(trackGeo(mergeGeometries(bridgeConcreteParts)), bridgeConcreteMat);
  const cableMesh = new THREE.Mesh(trackGeo(mergeGeometries(bridgeCableParts)), bridgeCableMat);
  bridgeConcreteParts.forEach((g) => g.dispose());
  bridgeCableParts.forEach((g) => g.dispose());
  bridgeGroup.add(bridgeMesh, cableMesh);

  // Lit accent strips along the pylon spine & deck edges (soft bloom at dusk/night)
  const pylonLightParts: THREE.BufferGeometry[] = [];
  const spine = new THREE.CylinderGeometry(0.11, 0.2, pylonH * 0.84, 4);
  spine.rotateY(Math.PI / 4);
  spine.translate(0, pylonH * 0.52, 0);
  spine.rotateX(pylonTiltX);
  spine.translate(0, 0.8, 0.86);
  pylonLightParts.push(spine);
  for (const sx of [-1.72, 1.72]) {
    const rail = new THREE.BoxGeometry(0.12, 0.18, 18.8);
    rail.translate(sx, 2.42, 0);
    pylonLightParts.push(rail);
  }
  const bridgeGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: '#66ccff', fog: false }));
  const bridgeGlowMesh = new THREE.Mesh(trackGeo(mergeGeometries(pylonLightParts)), bridgeGlowMat);
  pylonLightParts.forEach((g) => g.dispose());
  bridgeGroup.add(bridgeGlowMesh);

  return {
    group: bridgeGroup,
    update: (nightFactor, warmNight, horizonColor, accent) => {
      bridgeConcreteMat.color
        .copy(concreteDay)
        .lerp(concreteNight, nightFactor * 0.78)
        .lerp(horizonColor, 0.22);

      bridgeGlowMesh.visible = warmNight > 0.12;
      if (bridgeGlowMesh.visible) {
        bridgeGlowMat.color.copy(accent).multiplyScalar(0.55 + warmNight * 1.35);
      }
      bridgeCableMat.color
        .set(cableDay)
        .lerp(accent, warmNight * 0.88)
        .multiplyScalar(1.0 + warmNight * 0.65);
    },
  };
}
