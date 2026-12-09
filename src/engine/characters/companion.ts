import * as THREE from 'three';
import type {
  BoExpression,
  ColliderAABB,
  RegionBounds,
  PlayerMovementState,
  SpriteDirection,
} from '../../types/game';
import {
  BO_CLIP_MAP,
  BO_CELL_H,
  BO_WATERLINE_ROW,
  createBoSpriteSheet,
  type BoAnimClip,
} from './bo-sprite';
import {
  clamp,
  damp,
  groundHeightAt,
  waterDepthAt,
  waterSurfaceYAt,
  resolvePlayerMovementState,
  computeWaterMoveSpeed,
  resolveMovementWithCollisions,
  worldVelocityToScreenDirection,
} from '../math';
import { setSpriteCell, type SpriteSheetAsset } from './sprites';
import type { ProceduralTextureSet } from '../textures';

interface Breadcrumb {
  x: number;
  z: number;
}

export interface CompanionUpdateParams {
  dt: number;
  elapsed: number;
  cameraYaw: number;
  cameraPos: THREE.Vector3;
  playerSwimming?: boolean;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerVx: number;
  playerVz: number;
  playerFacing: SpriteDirection;
  colliders: ColliderAABB[];
  bounds: RegionBounds;
  isRaining: boolean;
  onWalkFriendshipPoint?: () => void;
}

const MAX_BREADCRUMBS = 96;
const BREADCRUMB_SPACING = 0.28;
const FOLLOW_TRAIL_DIST = 1.92;
const STOP_EPS = 0.22;
const RESUME_DIST = 2.28;
const TELEPORT_DIST = 12.0;
const STUCK_TIMEOUT = 2.6;
const WALK_FRIENDSHIP_STEP = 18.0;

function segmentIntersectsAabbXZ(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tmin = 0.0;
  let tmax = 1.0;

  if (Math.abs(dx) < 1e-6) {
    if (ax < minX || ax > maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ax) * inv;
    let t2 = (maxX - ax) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (az < minZ || az > maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - az) * inv;
    let t2 = (maxZ - az) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  return tmax > 0.04 && tmin < 0.96;
}

/**
 * Companion character "Bơ" who follows the player along a breadcrumb trail,
 * plays idle and contextual emotes, steps aside in narrow spaces, and teleports
 * with a soft fade if separated or stuck.
 */
export class CompanionEntity {
  public readonly group: THREE.Group;
  public readonly spriteMesh: THREE.Mesh;
  public readonly silhouetteMesh: THREE.Mesh;
  public readonly shadowMesh: THREE.Mesh;
  public x = 0;
  public y = 0;
  public z = 0;
  public vx = 0;
  public vz = 0;
  public facing: SpriteDirection = 'down';
  public enabled = true;

  private readonly sheet: SpriteSheetAsset;
  private readonly waterClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100);
  private readonly material: THREE.MeshStandardMaterial;
  private readonly silhouetteMat: THREE.MeshBasicMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly baseShadowOpacity = 0.7;
  private readonly radius = 0.38;
  private readonly baseSpeed = 4.6;
  private readonly catchupSpeed = 5.8;

  // Pre-allocated ring buffer for breadcrumb trail (newest at head)
  private readonly crumbs: Breadcrumb[];
  private crumbCount = 0;
  private crumbHead = 0;

  // Follow & settle state
  private isFollowing = false;
  private settleSide = 1;
  private stuckTimer = 0;
  private teleportState: 'none' | 'fade_out' | 'fade_in' = 'none';
  private teleportAlpha = 1;
  private coverAlpha = 1;

  // Animation & emote state
  private movementState: PlayerMovementState = 'WALKING';
  private clip: BoAnimClip = 'idle';
  private animTime = 0;
  private idleWaitTimer = 0;
  private nextEmoteDelay = 5.4;
  private emoteTimer = 0;
  private activeEmote: BoAnimClip | null = null;
  private emoteFacingOverride: SpriteDirection | null = null;
  private isTalking = false;
  private talkExpression: BoExpression = 'smile';

  // Cosmetic friendship walk accumulator
  private walkAccum = 0;

  // Scratch vectors (zero GC in loop)
  private readonly _worldPos = new THREE.Vector3();

  constructor(
    playerX: number,
    playerZ: number,
    playerFacing: SpriteDirection,
    bounds: RegionBounds,
    colliders: ColliderAABB[],
    textures: ProceduralTextureSet,
    initialEnabled = true,
  ) {
    this.enabled = initialEnabled;
    this.sheet = createBoSpriteSheet();
    this.group = new THREE.Group();
    this.group.name = 'Companion_Bo';

    // Exact same humanoid world scale (1.34 x 2.02) anchored at feet
    const geo = new THREE.PlaneGeometry(1.34, 2.02);
    geo.translate(0, 1.01, 0);

    this.material = new THREE.MeshStandardMaterial({
      map: this.sheet.texture,
      clippingPlanes: [this.waterClipPlane],
      emissiveMap: this.sheet.texture,
      emissive: new THREE.Color('#cad8f5'),
      emissiveIntensity: 0.04,
      alphaTest: 0.5,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.spriteMesh = new THREE.Mesh(geo, this.material);
    this.spriteMesh.castShadow = true;
    this.spriteMesh.receiveShadow = false;
    this.group.add(this.spriteMesh);

    // Semi-transparent sage-green occlusion silhouette when Bơ walks behind buildings/props
    this.silhouetteMat = new THREE.MeshBasicMaterial({
      map: this.sheet.texture,
      clippingPlanes: [this.waterClipPlane],
      color: new THREE.Color('#9ec5a8'),
      alphaTest: 0.48,
      transparent: true,
      opacity: 0.44,
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.silhouetteMesh = new THREE.Mesh(geo, this.silhouetteMat);
    this.silhouetteMesh.renderOrder = 44;
    this.group.add(this.silhouetteMesh);

    // Soft ground contact shadow disc
    const shadowGeo = new THREE.CircleGeometry(0.54, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: this.baseShadowOpacity,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadowMesh.position.y = 0.025;
    this.group.add(this.shadowMesh);

    // Pre-allocate breadcrumb buffer
    this.crumbs = new Array<Breadcrumb>(MAX_BREADCRUMBS);
    for (let i = 0; i < MAX_BREADCRUMBS; i++) {
      this.crumbs[i] = { x: playerX, z: playerZ };
    }

    this.teleportNearPlayer(playerX, playerZ, playerFacing, bounds, colliders);
    this.group.visible = this.enabled;
  }

  public setEnabled(
    enabled: boolean,
    playerX: number,
    playerZ: number,
    playerFacing: SpriteDirection,
    bounds: RegionBounds,
    colliders: ColliderAABB[],
  ) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.group.visible = enabled;
    if (enabled) {
      this.teleportNearPlayer(playerX, playerZ, playerFacing, bounds, colliders);
      this.teleportState = 'fade_in';
      this.teleportAlpha = 0.05;
    } else {
      this.vx = 0;
      this.vz = 0;
      this.isTalking = false;
    }
  }

  public setNightBoost(nightFactor: number) {
    this.material.emissiveIntensity = 0.04 + nightFactor * 0.24;
  }

  public setTalking(active: boolean, expression: BoExpression = 'smile') {
    this.isTalking = active;
    this.talkExpression = expression;
    if (active) {
      this.activeEmote = null;
      this.emoteFacingOverride = null;
      this.idleWaitTimer = 0;
      this.animTime = 0;
    }
  }

  public teleportNearPlayer(
    playerX: number,
    playerZ: number,
    playerFacing: SpriteDirection,
    bounds: RegionBounds,
    colliders: ColliderAABB[],
  ) {
    // Preferred spot ~1.75 tiles slightly behind & beside the player
    let offX = -1.45;
    let offZ = -0.85;
    if (playerFacing === 'up') {
      offX = 0.95 * this.settleSide;
      offZ = 1.5;
    } else if (playerFacing === 'down') {
      offX = -0.95 * this.settleSide;
      offZ = -1.5;
    } else if (playerFacing === 'left') {
      offX = 1.55;
      offZ = 0.65 * this.settleSide;
    } else {
      offX = -1.55;
      offZ = 0.65 * this.settleSide;
    }

    const candidates: Array<[number, number]> = [
      [offX, offZ],
      [-offX, offZ],
      [offX, -offZ],
      [1.6, 0],
      [-1.6, 0],
      [0, -1.6],
      [0, 1.6],
    ];

    let bestX = playerX;
    let bestZ = playerZ;
    let bestDist = -1;
    for (let i = 0; i < candidates.length; i++) {
      const [cx, cz] = candidates[i];
      const resolved = resolveMovementWithCollisions(
        playerX,
        playerZ,
        cx,
        cz,
        this.radius,
        colliders,
        bounds,
        true,
      );
      const d = Math.hypot(resolved.x - playerX, resolved.z - playerZ);
      if (d >= 1.15) {
        bestX = resolved.x;
        bestZ = resolved.z;
        bestDist = d;
        break;
      }
      if (d > bestDist) {
        bestX = resolved.x;
        bestZ = resolved.z;
        bestDist = d;
      }
    }

    this.x = bestX;
    this.z = bestZ;
    this.y = groundHeightAt(this.x, this.z, bounds);
    this.vx = 0;
    this.vz = 0;
    this.facing = playerFacing;
    this.stuckTimer = 0;
    this.isFollowing = false;
    this.activeEmote = null;
    this.emoteFacingOverride = null;
    this.idleWaitTimer = 0;
    this.resetTrail(this.x, this.z, playerX, playerZ);
    this.group.position.set(this.x, this.y, this.z);
  }

  private resetTrail(boX: number, boZ: number, playerX: number, playerZ: number) {
    this.crumbCount = 0;
    this.crumbHead = 0;
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.pushBreadcrumb(boX + (playerX - boX) * t, boZ + (playerZ - boZ) * t);
    }
  }

  private pushBreadcrumb(x: number, z: number) {
    if (this.crumbCount === 0) {
      this.crumbs[0].x = x;
      this.crumbs[0].z = z;
      this.crumbHead = 0;
      this.crumbCount = 1;
      return;
    }
    this.crumbHead = (this.crumbHead + 1) % MAX_BREADCRUMBS;
    this.crumbs[this.crumbHead].x = x;
    this.crumbs[this.crumbHead].z = z;
    if (this.crumbCount < MAX_BREADCRUMBS) {
      this.crumbCount++;
    }
  }

  /**
   * Samples the point `distanceBehind` tiles back along the recorded player breadcrumb trail.
   */
  private sampleTrailBehind(
    playerX: number,
    playerZ: number,
    distanceBehind: number,
  ): { x: number; z: number } {
    if (this.crumbCount === 0) {
      return { x: playerX, z: playerZ };
    }
    let remaining = distanceBehind;
    let prevX = playerX;
    let prevZ = playerZ;

    for (let i = 0; i < this.crumbCount; i++) {
      const idx = (this.crumbHead - i + MAX_BREADCRUMBS) % MAX_BREADCRUMBS;
      const c = this.crumbs[idx];
      const segLen = Math.hypot(prevX - c.x, prevZ - c.z);
      if (segLen >= remaining && segLen > 1e-4) {
        const t = remaining / segLen;
        return {
          x: prevX + (c.x - prevX) * t,
          z: prevZ + (c.z - prevZ) * t,
        };
      }
      remaining -= segLen;
      prevX = c.x;
      prevZ = c.z;
    }

    return { x: prevX, z: prevZ };
  }

  public isOccludedByBuildings(
    cameraPos: THREE.Vector3,
    colliders: ColliderAABB[],
  ): boolean {
    if (!this.enabled) return false;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.tag !== 'building') continue;
      if (
        segmentIntersectsAabbXZ(
          cameraPos.x,
          cameraPos.z,
          this.x,
          this.z,
          box.minX,
          box.maxX,
          box.minZ,
          box.maxZ,
        )
      ) {
        return true;
      }
    }
    return false;
  }

  public update(params: CompanionUpdateParams) {
    const {
      dt,
      cameraYaw,
      cameraPos,
      playerX,
      playerY,
      playerZ,
      playerVx,
      playerVz,
      playerFacing,
      colliders,
      bounds,
      isRaining,
      onWalkFriendshipPoint,
    } = params;

    if (!this.enabled) {
      this.group.visible = false;
      return;
    }

    // 1. Record player breadcrumbs as player moves
    if (this.crumbCount === 0) {
      this.pushBreadcrumb(playerX, playerZ);
    } else {
      const latest = this.crumbs[this.crumbHead];
      if (Math.hypot(playerX - latest.x, playerZ - latest.z) >= BREADCRUMB_SPACING) {
        this.pushBreadcrumb(playerX, playerZ);
      }
    }

    const dxToPlayer = playerX - this.x;
    const dzToPlayer = playerZ - this.z;
    const distToPlayer = Math.hypot(dxToPlayer, dzToPlayer);
    const playerSpeed = Math.hypot(playerVx, playerVz);
    const joiningSwim = params.playerSwimming && this.movementState !== 'SWIMMING';
    const playerMoving = playerSpeed > 0.25;

    // 2. Smooth fade-out / teleport / fade-in if too far or stuck
    if (this.teleportState === 'fade_out') {
      this.teleportAlpha = Math.max(0, this.teleportAlpha - dt * 3.8);
      if (this.teleportAlpha <= 0.01) {
        this.teleportNearPlayer(playerX, playerZ, playerFacing, bounds, colliders);
        this.teleportState = 'fade_in';
      }
    } else if (this.teleportState === 'fade_in') {
      this.teleportAlpha = Math.min(1, this.teleportAlpha + dt * 3.2);
      if (this.teleportAlpha >= 0.995) {
        this.teleportAlpha = 1;
        this.teleportState = 'none';
      }
    } else if (
      !this.isTalking &&
      distToPlayer > TELEPORT_DIST
    ) {
      this.teleportState = 'fade_out';
    }

    // 3. Movement & step-aside steering
    let desireVx = 0;
    let desireVz = 0;
    let wantedToMove = false;

    if (this.isTalking || this.teleportState === 'fade_out') {
      this.isFollowing = false;
      this.stuckTimer = 0;
    } else {
      // Hysteresis so Bơ never micro-jitters when stopping
      if (!this.isFollowing && (joiningSwim || distToPlayer > RESUME_DIST || (playerMoving && distToPlayer > FOLLOW_TRAIL_DIST))) {
        this.isFollowing = true;
        this.activeEmote = null;
        this.emoteFacingOverride = null;
        this.idleWaitTimer = 0;
      }

      if (this.isFollowing) {
        const target = this.sampleTrailBehind(playerX, playerZ, FOLLOW_TRAIL_DIST);
        // Subtle lateral offset when player stops so Bơ stands naturally beside/behind
        let tx = target.x;
        let tz = target.z;
        if (!joiningSwim && !playerMoving && this.crumbCount >= 2) {
          const prevIdx = (this.crumbHead - 1 + MAX_BREADCRUMBS) % MAX_BREADCRUMBS;
          const dirX = playerX - this.crumbs[prevIdx].x;
          const dirZ = playerZ - this.crumbs[prevIdx].z;
          const len = Math.hypot(dirX, dirZ);
          if (len > 1e-3) {
            tx += (-dirZ / len) * 0.55 * this.settleSide;
            tz += (dirX / len) * 0.55 * this.settleSide;
          }
        }

        if (params.playerSwimming && resolvePlayerMovementState('WALKING', waterDepthAt(tx, tz, bounds)) !== 'SWIMMING') {
          tz = playerZ;
          tx = playerX + this.settleSide * 1.25;
        }

        const toTx = tx - this.x;
        const toTz = tz - this.z;
        const distToTarget = Math.hypot(toTx, toTz);

        if (distToTarget <= STOP_EPS && !playerMoving && distToPlayer <= RESUME_DIST) {
          this.isFollowing = false;
          this.stuckTimer = 0;
          // Gently alternate left/right shoulder side next time she stops
          if (Math.random() < 0.45) this.settleSide *= -1;
        } else if (distToTarget > 0.04) {
          wantedToMove = true;
          const localSpeed = computeWaterMoveSpeed(this.baseSpeed, this.movementState, waterDepthAt(this.x, this.z, bounds));
          const matchSpeed = Math.max(localSpeed, playerSpeed);
          const speed =
            distToPlayer > 4.2
              ? Math.max(this.catchupSpeed, matchSpeed * 1.2)
              : distToTarget < 0.75 && !playerMoving
                ? matchSpeed * clamp(distToTarget / 0.75, 0.35, 1)
                : matchSpeed;
          desireVx = (toTx / distToTarget) * speed;
          desireVz = (toTz / distToTarget) * speed;
        }
      }

      // Never block narrow passages: if player walks right into Bơ, smoothly slide laterally aside
      if (distToPlayer < 1.25 && distToPlayer > 1e-4) {
        const awayX = -dxToPlayer / distToPlayer;
        const awayZ = -dzToPlayer / distToPlayer;
        const playerTowardBo = playerVx * awayX + playerVz * awayZ;
        if (playerTowardBo > 0.35 || distToPlayer < 0.78) {
          const perpX = -awayZ * this.settleSide;
          const perpZ = awayX * this.settleSide;
          const push = clamp((1.25 - distToPlayer) / 0.9, 0.25, 1.0) * 3.1;
          desireVx += (perpX * 0.82 + awayX * 0.58) * push;
          desireVz += (perpZ * 0.82 + awayZ * 0.58) * push;
          this.activeEmote = null;
          this.emoteFacingOverride = null;
          this.idleWaitTimer = 0;
        }
      }
    }

    const damping = wantedToMove ? 11 : 13;
    this.vx = damp(this.vx, desireVx, damping, dt);
    this.vz = damp(this.vz, desireVz, damping, dt);

    const prevX = this.x;
    const prevZ = this.z;
    const resolved = resolveMovementWithCollisions(
      this.x,
      this.z,
      this.vx * dt,
      this.vz * dt,
      this.radius,
      colliders,
      bounds,
      true,
    );
    this.x = resolved.x;
    this.z = resolved.z;
    this.movementState = resolvePlayerMovementState(this.movementState, waterDepthAt(this.x, this.z, bounds));
    const swimming = this.movementState === 'SWIMMING';
    const surface = waterSurfaceYAt(this.x, this.z, bounds, params.elapsed);
    const waterlineOffset = (1 - BO_WATERLINE_ROW / BO_CELL_H) * 2.02;
    this.y = swimming ? surface - waterlineOffset + Math.sin(params.elapsed * 2.4) * 0.025
      : groundHeightAt(this.x, this.z, bounds);
    this.waterClipPlane.constant = this.movementState === 'WALKING' ? 100 : -(surface - 0.06);
    this.shadowMesh.visible = !swimming;

    const moved = Math.hypot(this.x - prevX, this.z - prevZ);
    const actualSpeed = dt > 1e-4 ? moved / dt : 0;

    // Accumulate cosmetic friendship as Bơ walks with the player
    if (moved > 0.002 && playerMoving) {
      this.walkAccum += moved;
      if (this.walkAccum >= WALK_FRIENDSHIP_STEP) {
        this.walkAccum -= WALK_FRIENDSHIP_STEP;
        onWalkFriendshipPoint?.();
      }
    }

    // Stuck detection → fade-out teleport
    if (
      wantedToMove &&
      distToPlayer > 3.2 &&
      moved < 0.08 * dt * 10
    ) {
      this.stuckTimer += dt;
      if (this.stuckTimer >= STUCK_TIMEOUT && this.teleportState === 'none') {
        this.stuckTimer = 0;
        this.teleportState = 'fade_out';
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
    }

    // 4. Facing direction, idle, & contextual emotes
    if (this.isTalking) {
      this.facing = worldVelocityToScreenDirection(
        dxToPlayer,
        dzToPlayer,
        cameraYaw,
        this.facing,
      );
      this.clip =
        this.talkExpression === 'laugh'
          ? 'laugh'
          : this.talkExpression === 'surprised'
            ? 'wave'
            : 'idle';
    } else if (actualSpeed > 0.35) {
      this.facing = worldVelocityToScreenDirection(this.vx, this.vz, cameraYaw, this.facing);
      this.clip = 'walk';
      this.idleWaitTimer = 0;
      this.activeEmote = null;
      this.emoteFacingOverride = null;
    } else {
      // Idle or emote
      if (isRaining && this.activeEmote !== 'shiver') {
        this.activeEmote = 'shiver';
        this.emoteTimer = 4.0;
        this.emoteFacingOverride = null;
        this.animTime = 0;
      }

      if (this.activeEmote) {
        this.emoteTimer -= dt;
        if (this.emoteFacingOverride) {
          this.facing = this.emoteFacingOverride;
        }
        this.clip = this.activeEmote;
        if (this.emoteTimer <= 0) {
          this.activeEmote = null;
          this.emoteFacingOverride = null;
          this.idleWaitTimer = 0;
          this.nextEmoteDelay = 4.6 + Math.random() * 4.2;
          this.clip = 'idle';
        }
      } else {
        this.clip = 'idle';
        this.idleWaitTimer += dt;
        if (this.idleWaitTimer >= this.nextEmoteDelay) {
          this.startRandomEmote(bounds, cameraYaw, isRaining);
        }
      }
    }

    // 5. Advance sprite frame & update UV
    if (swimming) this.clip = actualSpeed > 0.35 ? 'swim' : 'float';
    const clipSpec = BO_CLIP_MAP[this.clip];
    const animRate =
      this.clip === 'walk'
        ? clipSpec.fps * clamp(actualSpeed / this.baseSpeed, 0.65, 1.35)
        : clipSpec.fps;
    this.animTime += dt * animRate;
    const frameOffset = Math.floor(this.animTime) % clipSpec.count;
    const frameCol = clipSpec.start + frameOffset;
    setSpriteCell(this.sheet.texture, this.facing, frameCol, this.sheet.cols, this.sheet.rows);

    // 6. Position & Y-axis billboard rotation
    this.group.position.set(this.x, this.y, this.z);
    this.spriteMesh.rotation.y = cameraYaw;
    this.silhouetteMesh.rotation.y = cameraYaw;

    // 7. Compute smooth opacity: camera proximity + slight fade when covering the player + teleport fade
    this._worldPos.set(this.x, this.y + 0.95, this.z);
    const camDistBo = this._worldPos.distanceTo(cameraPos);
    const camFade = THREE.MathUtils.smoothstep(camDistBo, 5.0, 8.6);

    const camToPlayerX = playerX - cameraPos.x;
    const camToPlayerZ = playerZ - cameraPos.z;
    const camToPlayerLen = Math.hypot(camToPlayerX, camToPlayerZ);
    let targetCover = 1.0;
    if (camToPlayerLen > 0.5 && distToPlayer < 2.2) {
      const camToBoX = this.x - cameraPos.x;
      const camToBoZ = this.z - cameraPos.z;
      const proj = (camToBoX * camToPlayerX + camToBoZ * camToPlayerZ) / camToPlayerLen;
      if (proj > camToPlayerLen - 2.2 && proj < camToPlayerLen - 0.12) {
        const perp = Math.abs(camToBoX * -camToPlayerZ + camToBoZ * camToPlayerX) / camToPlayerLen;
        if (perp < 0.72 && Math.abs(this.y - playerY) < 1.2) {
          targetCover = 0.48;
        }
      }
    }
    this.coverAlpha = damp(this.coverAlpha, targetCover, 10, dt);

    const finalAlpha = camFade * this.coverAlpha * this.teleportAlpha;
    if (finalAlpha >= 0.99) {
      this.material.opacity = 1;
      this.material.transparent = false;
      this.material.alphaTest = 0.5;
      this.spriteMesh.visible = true;
      this.silhouetteMesh.visible = true;
      this.silhouetteMat.opacity = 0.44;
      this.shadowMat.opacity = this.baseShadowOpacity;
    } else {
      this.material.transparent = true;
      this.material.opacity = finalAlpha;
      this.material.alphaTest = 0.08;
      this.spriteMesh.visible = finalAlpha > 0.03;
      this.silhouetteMesh.visible = finalAlpha > 0.15;
      this.silhouetteMat.opacity = 0.44 * finalAlpha;
      this.shadowMat.opacity = this.baseShadowOpacity * finalAlpha;
    }
    this.group.visible = this.enabled && finalAlpha > 0.02;
  }

  private startRandomEmote(
    bounds: RegionBounds,
    cameraYaw: number,
    isRaining: boolean,
  ) {
    this.animTime = 0;
    this.emoteFacingOverride = null;

    if (isRaining) {
      this.activeEmote = 'shiver';
      this.emoteTimer = 3.6 + Math.random() * 2.0;
      return;
    }

    const onBeachSand = this.z > bounds.promenadeZEnd + 0.85 && this.z < bounds.shoreZ - 0.5;
    const pool: BoAnimClip[] = onBeachSand
      ? ['look_around', 'photo', 'sit_sand', 'sit_sand', 'wave', 'point', 'laugh']
      : ['look_around', 'photo', 'wave', 'point', 'laugh'];

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.activeEmote = chosen;

    if (chosen === 'sit_sand') {
      this.emoteTimer = 6.5 + Math.random() * 4.0;
      // Face toward the sea (+Z) while sitting on the beach
      this.emoteFacingOverride = worldVelocityToScreenDirection(0, 1, cameraYaw, 'down');
    } else if (chosen === 'photo' || chosen === 'point' || chosen === 'look_around') {
      this.emoteTimer = 3.2 + Math.random() * 1.8;
      if (onBeachSand) {
        this.emoteFacingOverride = worldVelocityToScreenDirection(0, 1, cameraYaw, this.facing);
      }
    } else {
      this.emoteTimer = 2.4 + Math.random() * 1.2;
    }
  }

  public dispose() {
    this.spriteMesh.geometry.dispose();
    this.material.dispose();
    this.silhouetteMat.dispose();
    this.shadowMesh.geometry.dispose();
    this.shadowMat.dispose();
    this.sheet.texture.dispose();
  }
}
