import * as THREE from 'three';

export type SignalPhase = 'green' | 'yellow' | 'red';

export interface SignalState {
  coastal: SignalPhase;
  avenue: SignalPhase;
  pedCrossCoastal: boolean;
  pedCrossAvenue: boolean;
  secondsRemaining: number;
}

export interface SignalMount {
  x: number;
  z: number;
  yaw: number;
  arm: number;
  road: 'coastal' | 'avenue';
  ground: number;
  phaseOffset?: number;
}

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

const GREEN_SEC = 13;
const YELLOW_SEC = 3;
const HALF_CYCLE = GREEN_SEC + YELLOW_SEC;
const FULL_CYCLE = HALF_CYCLE * 2;

export function sampleSignalState(elapsed: number, out?: SignalState): SignalState {
  const t = ((elapsed % FULL_CYCLE) + FULL_CYCLE) % FULL_CYCLE;
  let coastal: SignalPhase;
  let avenue: SignalPhase;
  let secondsRemaining: number;

  if (t < GREEN_SEC) {
    coastal = 'green';
    avenue = 'red';
    secondsRemaining = GREEN_SEC - t;
  } else if (t < HALF_CYCLE) {
    coastal = 'yellow';
    avenue = 'red';
    secondsRemaining = HALF_CYCLE - t;
  } else if (t < HALF_CYCLE + GREEN_SEC) {
    coastal = 'red';
    avenue = 'green';
    secondsRemaining = HALF_CYCLE + GREEN_SEC - t;
  } else {
    coastal = 'red';
    avenue = 'yellow';
    secondsRemaining = FULL_CYCLE - t;
  }

  const target = out ?? {
    coastal: 'green',
    avenue: 'red',
    pedCrossCoastal: false,
    pedCrossAvenue: true,
    secondsRemaining: GREEN_SEC,
  };
  target.coastal = coastal;
  target.avenue = avenue;
  target.pedCrossCoastal = coastal === 'red' && avenue === 'green';
  target.pedCrossAvenue = avenue === 'red' && coastal === 'green';
  target.secondsRemaining = secondsRemaining;
  return target;
}

interface SignalLensGroup {
  road: 'coastal' | 'avenue';
  phaseOffset: number;
  red: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
  green: THREE.MeshStandardMaterial;
  pedRed: THREE.MeshStandardMaterial;
  pedGreen: THREE.MeshStandardMaterial;
}

export function buildTrafficSignals(
  group: THREE.Group,
  mounts: SignalMount[],
  trackGeo: TrackGeo,
  trackMat: TrackMat,
): (sig: SignalState, nightFactor: number, elapsed: number) => void {
  const poleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#2b333b', roughness: 0.48, metalness: 0.56 }),
  );
  const baseMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#c8c1b4', roughness: 0.84 }),
  );
  const housingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b2026', roughness: 0.62, metalness: 0.3 }),
  );

  const baseGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.16, 0.46));
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.12, 5.7, 8));
  const collarGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.24, 0.26));
  const armUnitGeo = trackGeo(new THREE.BoxGeometry(1, 0.12, 0.12));
  const headGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.96, 0.28));
  const visorGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.06, 0.16));
  const lensGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 8));
  lensGeo.rotateX(Math.PI / 2);
  const pedHeadGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.56, 0.22));
  const pedLensGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.16, 0.04));

  const lensGroups = new Map<string, SignalLensGroup>();
  const getLensGroup = (road: 'coastal' | 'avenue', phaseOffset: number): SignalLensGroup => {
    const key = `${road}:${phaseOffset}`;
    const existing = lensGroups.get(key);
    if (existing) return existing;
    const makeLens = (color: string) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.08,
          roughness: 0.3,
          toneMapped: false,
        }),
      );
    const created: SignalLensGroup = {
      road,
      phaseOffset,
      red: makeLens('#ff3b30'),
      yellow: makeLens('#ffcc00'),
      green: makeLens('#34d058'),
      pedRed: makeLens('#ff453a'),
      pedGreen: makeLens('#30d158'),
    };
    lensGroups.set(key, created);
    return created;
  };

  for (const mount of mounts) {
    const rig = new THREE.Group();
    rig.position.set(mount.x, mount.ground, mount.z);
    rig.rotation.y = mount.yaw;

    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 0.08;
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 2.85;
    const collar = new THREE.Mesh(collarGeo, poleMat);
    collar.position.y = 5.45;
    const arm = new THREE.Mesh(armUnitGeo, poleMat);
    arm.scale.x = mount.arm;
    arm.position.set(-mount.arm * 0.5, 5.45, 0);
    rig.add(base, pole, collar, arm);

    const lenses = getLensGroup(mount.road, mount.phaseOffset ?? 0);
    const headOffsets = mount.arm >= 5 ? [-mount.arm * 0.48, -mount.arm * 0.86] : [-mount.arm * 0.7];
    for (const hx of headOffsets) {
      const head = new THREE.Mesh(headGeo, housingMat);
      head.position.set(hx, 5.05, 0);
      rig.add(head);

      const aspects: Array<[number, THREE.MeshStandardMaterial]> = [
        [0.28, lenses.red],
        [0, lenses.yellow],
        [-0.28, lenses.green],
      ];
      for (const [dy, mat] of aspects) {
        const frontLens = new THREE.Mesh(lensGeo, mat);
        frontLens.position.set(hx, 5.05 + dy, 0.14);
        const backLens = new THREE.Mesh(lensGeo, mat);
        backLens.position.set(hx, 5.05 + dy, -0.14);
        const visor = new THREE.Mesh(visorGeo, housingMat);
        visor.position.set(hx, 5.05 + dy + 0.12, 0.19);
        rig.add(frontLens, backLens, visor);
      }
    }

    const pedHead = new THREE.Mesh(pedHeadGeo, housingMat);
    pedHead.position.set(-0.22, 2.65, 0);
    const pRed = new THREE.Mesh(pedLensGeo, lenses.pedRed);
    pRed.position.set(-0.22, 2.78, 0.11);
    const pGreen = new THREE.Mesh(pedLensGeo, lenses.pedGreen);
    pGreen.position.set(-0.22, 2.52, 0.11);
    rig.add(pedHead, pRed, pGreen);

    group.add(rig);
  }

  const scratch = sampleSignalState(0);

  return (sig, nightFactor, elapsed) => {
    const litBoost = 1.65 + nightFactor * 1.45;
    const dimLevel = 0.04;
    for (const lg of lensGroups.values()) {
      const state =
        lg.phaseOffset === 0 ? sig : sampleSignalState(elapsed + lg.phaseOffset, scratch);
      const phase = lg.road === 'coastal' ? state.coastal : state.avenue;
      lg.red.emissiveIntensity = phase === 'red' ? litBoost : dimLevel;
      lg.yellow.emissiveIntensity = phase === 'yellow' ? litBoost : dimLevel;
      lg.green.emissiveIntensity = phase === 'green' ? litBoost : dimLevel;

      const pedGo = lg.road === 'coastal' ? state.pedCrossCoastal : state.pedCrossAvenue;
      lg.pedGreen.emissiveIntensity = pedGo ? litBoost * 0.85 : dimLevel;
      lg.pedRed.emissiveIntensity = pedGo ? dimLevel : litBoost * 0.85;
    }
  };
}
