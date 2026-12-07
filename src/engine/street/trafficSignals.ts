import * as THREE from 'three';

export type SignalColor = 'green' | 'yellow' | 'red';

export interface SignalState {
  secondsRemaining: number;
  coastal: SignalColor;
  avenue: SignalColor;
  /** True when pedestrians may safely cross the inland avenue arm (avenue traffic is RED). */
  pedCrossAvenue: boolean;
  /** True when pedestrians may safely cross the coastal road (coastal traffic is RED). */
  pedCrossCoastal: boolean;
}

const phases = [
  { end: 23, coastal: 'green', avenue: 'red', pedCrossAvenue: true, pedCrossCoastal: false },
  { end: 25, coastal: 'yellow', avenue: 'red', pedCrossAvenue: false, pedCrossCoastal: false },
  { end: 27, coastal: 'red', avenue: 'red', pedCrossAvenue: false, pedCrossCoastal: false },
  { end: 43, coastal: 'red', avenue: 'green', pedCrossAvenue: false, pedCrossCoastal: true },
  { end: 45, coastal: 'red', avenue: 'yellow', pedCrossAvenue: false, pedCrossCoastal: false },
  { end: 47, coastal: 'red', avenue: 'red', pedCrossAvenue: false, pedCrossCoastal: false },
] as const;

export function sampleSignalState(elapsed: number, out?: SignalState): SignalState {
  const cycle = phases[phases.length - 1].end;
  const time = ((elapsed % cycle) + cycle) % cycle;
  let phase = phases[0] as (typeof phases)[number];
  for (const candidate of phases) {
    if (time < candidate.end) {
      phase = candidate;
      break;
    }
  }
  if (!out) return { ...phase, secondsRemaining: phase.end - time };
  out.avenue = phase.avenue;
  out.coastal = phase.coastal;
  out.pedCrossAvenue = phase.pedCrossAvenue;
  out.pedCrossCoastal = phase.pedCrossCoastal;
  out.secondsRemaining = phase.end - time;
  return out;
}

interface SignalMount {
  x: number;
  z: number;
  yaw: number;
  arm: number;
  road: 'coastal' | 'avenue';
  ground: number;
  phaseOffset?: number;
}

const signalDisplays = new Map<string, THREE.CanvasTexture>();

function displayTexture(text: string, color: string) {
  const key = color + text;
  let texture = signalDisplays.get(key);
  if (texture) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 24;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141a1e';
  ctx.fillRect(0, 0, 32, 24);
  ctx.fillStyle = color;
  if (text === 'walk' || text === 'stop') {
    ctx.fillRect(14, 3, 4, 4);
    ctx.fillRect(14, 8, 4, 7);
    ctx.fillRect(11, 9, 3, 6);
    ctx.fillRect(18, 9, 3, text === 'walk' ? 3 : 6);
    ctx.fillRect(text === 'walk' ? 10 : 13, 15, 3, 6);
    ctx.fillRect(text === 'walk' ? 19 : 17, 15, 3, 6);
  } else {
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, 16, 19);
  }
  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  signalDisplays.set(key, texture);
  return texture;
}

export function buildTrafficSignals(
  group: THREE.Group,
  mounts: SignalMount[],
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T,
  trackMat: <T extends THREE.Material>(material: T) => T,
) {
  const housing = trackMat(new THREE.MeshStandardMaterial({ color: '#252b30', roughness: 0.82 }));
  const concrete = trackMat(new THREE.MeshStandardMaterial({ color: '#bcbab1' }));
  const cube = trackGeo(new THREE.BoxGeometry());
  const lens = trackGeo(new THREE.CircleGeometry(0.108, 10));
  const plane = trackGeo(new THREE.PlaneGeometry());
  // Cache all countdown frames before the first animation update.
  const countdownTextures = Array.from({ length: 24 }, (_, second) => displayTexture(String(second), '#ffcf38'));
  const colors = { red: '#ff4638', yellow: '#ffcf38', green: '#45ee79' };
  const makeFace = (mount: SignalMount) => ({
    road: mount.road,
    phaseOffset: mount.phaseOffset,
    indicators: Object.entries(colors).map(([color, hex]) => ({
      color, hex, material: trackMat(new THREE.MeshBasicMaterial({ color: '#18211f', toneMapped: false })),
    })),
    countdown: trackMat(new THREE.MeshBasicMaterial({ map: countdownTextures[0] })),
    pedestrian: trackMat(new THREE.MeshBasicMaterial({ map: displayTexture('stop', '#ff4c40') })),
  });
  const faces = new Map<string, ReturnType<typeof makeFace>>();
  const batches = new Map<THREE.Material, Map<THREE.BufferGeometry, THREE.Matrix4[]>>();
  for (const mount of mounts) {
    const rig = new THREE.Group();
    rig.position.set(mount.x, mount.ground, mount.z);
    rig.rotation.y = mount.yaw;


    function box(x: number, y: number, z: number, width: number, height: number, depth: number, material = housing) {
      const mesh = new THREE.Mesh(cube, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(width, height, depth);
      rig.add(mesh);
    }

    box(0, 0.08, 0, 0.56, 0.16, 0.56, concrete);
    box(0, 2.63, 0, 0.22, 5.1, 0.22);
    box(-mount.arm / 2, 5.07, 0, mount.arm, 0.13, 0.17);
    const key = `${mount.road}:${mount.phaseOffset ?? 0}`;
    let face = faces.get(key);
    if (!face) {
      face = makeFace(mount);
      faces.set(key, face);
    }
    const { indicators, countdown, pedestrian } = face;
    for (const [x, y] of [[-mount.arm * 0.54, 4.58], [-mount.arm * 0.91, 4.58], [0, 3.27]]) {
      box(x, y, 0.04, 0.38, 1.08, 0.30);
      indicators.forEach(({ material }, index) => {
        const lamp = new THREE.Mesh(lens, material);
        lamp.position.set(x, y + 0.20 - index * 0.28, 0.196);
        rig.add(lamp);
      });
      const display = new THREE.Mesh(plane, countdown);
      display.scale.set(0.24, 0.16, 1);
      display.position.set(x, y + 0.42, 0.198);
      rig.add(display);
    }
    box(-0.13, 2.12, 0, 0.26, 0.35, 0.40);
    const pedestrianFace = new THREE.Mesh(plane, pedestrian);
    pedestrianFace.rotation.y = -Math.PI / 2;
    pedestrianFace.position.set(-0.266, 2.12, 0);
    pedestrianFace.scale.set(0.32, 0.26, 1);
    rig.add(pedestrianFace);
    rig.updateMatrixWorld(true);
    for (const child of rig.children) {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.Material)) continue;
      const geometries = batches.get(child.material) ?? new Map<THREE.BufferGeometry, THREE.Matrix4[]>();
      const matrices = geometries.get(child.geometry) ?? [];
      matrices.push(child.matrixWorld.clone());
      geometries.set(child.geometry, matrices);
      batches.set(child.material, geometries);
    }
  }
  for (const [material, geometries] of batches) {
    for (const [geometry, matrices] of geometries) {
      const instances = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, index) => instances.setMatrixAt(index, matrix));
      group.add(instances);
    }
  }

  return (primary: SignalState, night: number, elapsed: number) => {
    for (const { road, phaseOffset, indicators, countdown, pedestrian } of faces.values()) {
      const state = phaseOffset ? sampleSignalState(elapsed + phaseOffset) : primary;
      for (const { color, hex, material } of indicators) {
        const lit = state[road] === color;
        material.color.set(lit ? hex : '#18211f').multiplyScalar(lit ? 1 + night * 0.35 : 1);
      }
      const walk = road === 'avenue' ? state.pedCrossAvenue : state.pedCrossCoastal;
      pedestrian.map = displayTexture(walk ? 'walk' : 'stop', walk ? '#4ef088' : '#ff4c40');
      countdown.map = countdownTextures[Math.ceil(state.secondsRemaining)];
    }
  };
}
