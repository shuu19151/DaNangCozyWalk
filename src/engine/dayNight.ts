import * as THREE from 'three';
import { sampleDayCycle, type DayCycleSample } from './math';

// 5 real minutes per full 24-hour cycle
export const FULL_DAY_SECONDS = 300;

export class DayNightController {
  // Start at 17:08 (warm golden-hour light with longer soft shadows)
  private dayProgress = 17.13 / 24;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;
  private scene: THREE.Scene;

  private lastSample: DayCycleSample;

  private readonly dayZenith = new THREE.Color('#2f6db8');
  private readonly goldenZenith = new THREE.Color('#48629e');
  private readonly nightZenith = new THREE.Color('#0a142c');

  private readonly dayHorizon = new THREE.Color('#9cd1e8');
  private readonly goldenHorizon = new THREE.Color('#eb9e65');
  private readonly nightHorizon = new THREE.Color('#16284d');

  private readonly daySun = new THREE.Color('#ffe9c4');
  private readonly goldenSun = new THREE.Color('#ff9447');
  private readonly nightMoon = new THREE.Color('#6f96cf');

  private readonly dayHemiSky = new THREE.Color('#8ac4f0');
  private readonly nightHemiSky = new THREE.Color('#213966');
  private readonly dayHemiGround = new THREE.Color('#b88b5b');
  private readonly nightHemiGround = new THREE.Color('#121724');

  private readonly curZenith = new THREE.Color();
  private readonly curHorizon = new THREE.Color();
  private readonly curSun = new THREE.Color();
  private readonly curCloud = new THREE.Color();
  private readonly sunVec = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    fog: THREE.Fog,
  ) {
    this.scene = scene;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.fog = fog;
    this.lastSample = sampleDayCycle(this.dayProgress);
  }

  public getProgress(): number {
    return this.dayProgress;
  }

  public getSample(): DayCycleSample {
    return this.lastSample;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
  ) {
    this.dayProgress = (this.dayProgress + dt / FULL_DAY_SECONDS) % 1;
    const sample = sampleDayCycle(this.dayProgress);
    this.lastSample = sample;

    const { nightFactor, goldenFactor, sunElevation, sunAzimuth } = sample;

    // Lower sun elevation at golden hour casts longer, softer diorama shadows
    const elev = nightFactor > 0.85 ? 0.45 : Math.max(0.18, sunElevation);
    const dist = 40;
    const sx = Math.cos(elev) * Math.sin(sunAzimuth) * dist;
    const sy = Math.sin(elev) * dist;
    const sz = Math.cos(elev) * Math.cos(sunAzimuth) * dist;

    this.sunLight.position.set(playerX + sx, sy, playerZ + sz);
    this.sunLight.target.position.set(playerX, 0, playerZ);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.intensity = sample.sunIntensity;

    this.curZenith
      .copy(this.dayZenith)
      .lerp(this.goldenZenith, goldenFactor * 0.88)
      .lerp(this.nightZenith, nightFactor);

    this.curHorizon
      .copy(this.dayHorizon)
      .lerp(this.goldenHorizon, goldenFactor * 0.92)
      .lerp(this.nightHorizon, nightFactor);

    this.curSun
      .copy(this.daySun)
      .lerp(this.goldenSun, goldenFactor * 0.92)
      .lerp(this.nightMoon, nightFactor);

    this.sunLight.color.copy(this.curSun);

    this.hemiLight.color
      .copy(this.dayHemiSky)
      .lerp(this.goldenHorizon, goldenFactor * 0.32)
      .lerp(this.nightHemiSky, nightFactor);
    this.hemiLight.groundColor
      .copy(this.dayHemiGround)
      .lerp(this.nightHemiGround, nightFactor);
    this.hemiLight.intensity = sample.hemiIntensity;

    this.fog.color.copy(this.curHorizon);
    this.scene.background = this.curHorizon;

    this.curCloud
      .set('#f7ebd8')
      .lerp(this.goldenHorizon, goldenFactor * 0.6)
      .lerp(new THREE.Color('#223359'), nightFactor);

    this.sunVec.set(sx, Math.max(2, sy), sz).normalize();
    return {
      sample,
      zenithColor: this.curZenith,
      horizonColor: this.curHorizon,
      sunDirection: this.sunVec,
      sunColor: this.curSun,
      cloudColor: this.curCloud,
    };
  }
}

export type DayNightFrame = ReturnType<DayNightController['update']>;
