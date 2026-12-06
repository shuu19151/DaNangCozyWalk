import * as THREE from 'three';
import type { CameraTuning } from '../types/game';
import { clamp, damp } from './math';

export const DEFAULT_CAMERA_TUNING: CameraTuning = {
  pitchDeg: 32,
  fovDeg: 24,
  distance: 30,
  heightOffset: 1.45,
  tiltShiftStrength: 3.6,
};

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  private target = new THREE.Vector3(0, 1.45, -4);
  private playerBaseY = 0.2;
  private lookAheadX = 0;
  private lookAheadZ = 0;

  private currentYaw = 0;
  private targetYaw = 0;
  private quarterTurn = 0; // 0..3

  private currentDistance = DEFAULT_CAMERA_TUNING.distance;
  private targetDistance = DEFAULT_CAMERA_TUNING.distance;
  private pitchDeg = DEFAULT_CAMERA_TUNING.pitchDeg;
  private heightOffset = DEFAULT_CAMERA_TUNING.heightOffset;

  private readonly minDistance = 16;
  private readonly maxDistance = 44;

  constructor(aspect: number, initialTuning: CameraTuning = DEFAULT_CAMERA_TUNING) {
    this.pitchDeg = initialTuning.pitchDeg;
    this.currentDistance = initialTuning.distance;
    this.targetDistance = initialTuning.distance;
    this.heightOffset = initialTuning.heightOffset;

    this.camera = new THREE.PerspectiveCamera(initialTuning.fovDeg, aspect, 0.5, 290);
    this.snapTo(0, 0.2, -4);
  }

  public applyTuning(tuning: CameraTuning) {
    this.pitchDeg = clamp(tuning.pitchDeg, 20, 60);
    this.heightOffset = clamp(tuning.heightOffset, -0.5, 3.0);
    this.targetDistance = clamp(tuning.distance, this.minDistance, this.maxDistance);
    this.currentDistance = this.targetDistance;

    const clampedFov = clamp(tuning.fovDeg, 15, 45);
    if (Math.abs(this.camera.fov - clampedFov) > 0.01) {
      this.camera.fov = clampedFov;
      this.camera.updateProjectionMatrix();
    }
    this.target.y = this.playerBaseY + this.heightOffset;
    this.applyCameraTransform();
  }

  public getYaw(): number {
    return this.currentYaw;
  }

  public getQuarterTurn(): number {
    return ((this.quarterTurn % 4) + 4) % 4;
  }

  public getDistance(): number {
    return this.targetDistance;
  }

  public rotateStep(deltaSteps: number) {
    this.quarterTurn += deltaSteps;
    this.targetYaw = this.quarterTurn * (Math.PI / 2);
  }

  /**
   * Mouse wheel zoom changes distance only, never pitch.
   */
  public zoomBy(deltaY: number): number {
    const step = Math.sign(deltaY) * 1.8;
    this.targetDistance = clamp(this.targetDistance + step, this.minDistance, this.maxDistance);
    return this.targetDistance;
  }

  public snapTo(x: number, y: number, z: number) {
    this.lookAheadX = 0;
    this.lookAheadZ = 0;
    this.playerBaseY = y;
    this.target.set(x, y + this.heightOffset, z);
    this.applyCameraTransform();
  }

  public updateGameplay(
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx = 0,
    playerVz = 0,
  ) {
    // Subtle look-ahead in the walking direction
    const desiredAheadX = clamp(playerVx * 0.34, -1.35, 1.35);
    const desiredAheadZ = clamp(playerVz * 0.34, -1.35, 1.35);
    this.lookAheadX = damp(this.lookAheadX, desiredAheadX, 4.2, dt);
    this.lookAheadZ = damp(this.lookAheadZ, desiredAheadZ, 4.2, dt);
    this.playerBaseY = damp(this.playerBaseY, playerY, 7.5, dt);

    this.target.x = damp(this.target.x, playerX + this.lookAheadX, 7.5, dt);
    this.target.y = damp(this.target.y, playerY + this.heightOffset, 7.5, dt);
    this.target.z = damp(this.target.z, playerZ + this.lookAheadZ, 7.5, dt);

    this.currentYaw = damp(this.currentYaw, this.targetYaw, 8.5, dt);
    this.currentDistance = damp(this.currentDistance, this.targetDistance, 9.0, dt);
    this.applyCameraTransform();
  }

  /**
   * Serene title-screen live camera pan showcasing the oblique miniature coastline,
   * thuyền thúng, Sơn Trà peninsula, animated waves, and sunset sky horizon.
   */
  public updateTitlePan(elapsed: number) {
    const panX = Math.sin(elapsed * 0.12) * 3.5 + 3.5;
    const targetZ = 5.4 + Math.cos(elapsed * 0.1) * 0.6;
    this.target.set(panX + 7.5, 2.35, targetZ + 1.8);
    const yaw = -1.08 + Math.sin(elapsed * 0.08) * 0.08;
    const dist = 28.0;
    const titlePitch = THREE.MathUtils.degToRad(13.5);
    const horizDist = Math.cos(titlePitch) * dist;
    const vertDist = Math.sin(titlePitch) * dist;
    this.camera.position.set(
      this.target.x + Math.sin(yaw) * horizDist,
      1.6 + vertDist,
      this.target.z + Math.cos(yaw) * horizDist,
    );
    this.camera.lookAt(this.target);
  }

  public resetAfterTitle(playerX: number, playerY: number, playerZ: number) {
    this.quarterTurn = 0;
    this.targetYaw = 0;
    this.currentYaw = 0;
    this.snapTo(playerX, playerY, playerZ);
  }

  private applyCameraTransform() {
    const pitchRad = THREE.MathUtils.degToRad(this.pitchDeg);
    const horizDist = Math.cos(pitchRad) * this.currentDistance;
    const vertDist = Math.sin(pitchRad) * this.currentDistance;

    const camX = this.target.x + Math.sin(this.currentYaw) * horizDist;
    const camY = this.playerBaseY + 0.65 + vertDist;
    const camZ = this.target.z + Math.cos(this.currentYaw) * horizDist;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.target);
  }

  public resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
