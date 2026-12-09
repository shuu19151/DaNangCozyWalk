import * as THREE from 'three';
import type {
  AmbientCatSpec,
  AmbientCrabSpec,
  AmbientSeagullSpec,
  ColliderAABB,
  NpcSpec,
  PlayerAppearance,
  PlayerMovementState,
  RegionBounds,
  SpriteDirection,
} from '../../types/game';
import {
  cameraRelativeMove,
  clamp,
  computeWaterAccelLambda,
  computeWaterMoveSpeed,
  damp,
  groundHeightAt,
  resolveMovementWithCollisions,
  resolvePlayerMovementState,
  WALK_SPEED,
  waterDepthAt,
  waterSurfaceYAt,
  worldVelocityToScreenDirection,
} from '../math';
import {
  CLIP_OFFSETS,
  createCatTexture,
  createCharacterSpriteSheet,
  createCrabTexture,
  createPlayerLocatorArrowTexture,
  createSeagullTexture,
  DEFAULT_PLAYER_APPEARANCE,
  PLAYER_SWIM_WATERLINE_OFFSET,
  setSpriteCell,
  type SpriteSheetAsset,
} from './sprites';
import type { ProceduralTextureSet } from '../textures';

function applyCameraDistanceFade(
  mesh: THREE.Mesh,
  material: THREE.Material & { opacity: number; transparent: boolean; alphaTest?: number },
  shadowMaterial: THREE.MeshBasicMaterial,
  baseShadowOpacity: number,
  worldPos: THREE.Vector3,
  cameraPos?: THREE.Vector3,
  minDist = 5.0,
  fullDist = 8.6,
) {
  if (!cameraPos) {
    if (material.opacity !== 1) {
      material.opacity = 1;
      material.transparent = false;
      if ('alphaTest' in material && typeof material.alphaTest === 'number') {
        material.alphaTest = 0.5;
      }
      mesh.visible = true;
      shadowMaterial.opacity = baseShadowOpacity;
    }
    return;
  }
  const dist = worldPos.distanceTo(cameraPos);
  const fade = THREE.MathUtils.smoothstep(dist, minDist, fullDist);
  if (fade >= 0.99) {
    material.opacity = 1;
    material.transparent = false;
    if ('alphaTest' in material && typeof material.alphaTest === 'number') {
      material.alphaTest = 0.5;
    }
    mesh.visible = true;
    shadowMaterial.opacity = baseShadowOpacity;
  } else {
    material.transparent = true;
    material.opacity = fade;
    if ('alphaTest' in material && typeof material.alphaTest === 'number') {
      material.alphaTest = 0.08;
    }
    mesh.visible = fade > 0.03;
    shadowMaterial.opacity = baseShadowOpacity * fade;
  }
}

interface CharacterActor {
  id: string;
  group: THREE.Group;
  spriteMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  sheet: SpriteSheetAsset;
  material: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  facing: SpriteDirection;
  walkDistance: number;
  frameCol: number;
}

function createActor(
  id: string,
  sheet: SpriteSheetAsset,
  shadowTexture: THREE.Texture,
  x: number,
  z: number,
  facing: SpriteDirection,
  bounds: RegionBounds,
): CharacterActor {
  const group = new THREE.Group();
  const y = groundHeightAt(x, z, bounds);
  group.position.set(x, y, z);

  // Keep exact world scale (1.34 x 2.02) anchored strictly at feet
  const geo = new THREE.PlaneGeometry(1.34, 2.02);
  geo.translate(0, 1.01, 0);

  const mat = new THREE.MeshStandardMaterial({
    map: sheet.texture,
    emissiveMap: sheet.texture,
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

  const spriteMesh = new THREE.Mesh(geo, mat);
  spriteMesh.castShadow = true;
  spriteMesh.receiveShadow = false;
  group.add(spriteMesh);

  // Soft ground contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.54, 16);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.025;
  group.add(shadowMesh);

  setSpriteCell(sheet.texture, facing, 0, sheet.cols, sheet.rows);

  return {
    id,
    group,
    spriteMesh,
    shadowMesh,
    sheet,
    material: mat,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    facing,
    walkDistance: 0,
    frameCol: 0,
  };
}

interface PlayerUpdateParams {
  dt: number;
  elapsed: number;
  inputX: number;
  inputY: number;
  cameraYaw: number;
  colliders: ColliderAABB[];
  bounds: RegionBounds;
  onFootstep?: (onSand: boolean) => void;
  isTalking?: boolean;
  cameraPos?: THREE.Vector3;
  onWaterEvent?: (event: 'enter' | 'exit' | 'wade_step' | 'swim_stroke', waterY: number) => void;
  runHeld?: boolean;
}

export class PlayerEntity {
  public readonly actor: CharacterActor;
  public readonly silhouetteMesh: THREE.Mesh;
  public readonly silhouetteMaterial: THREE.MeshBasicMaterial;
  public readonly locatorMesh: THREE.Mesh;
  public readonly locatorMaterial: THREE.MeshBasicMaterial;
  public readonly locatorTexture: THREE.CanvasTexture;
  public locatorVisible = true;
  public movementState: PlayerMovementState = 'WALKING';
  public waterDepth = 0;
  public readonly worldFacing: { x: number; z: number };

  private readonly radius = 0.42;
  private readonly maxSpeed = WALK_SPEED;
  private readonly waterClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 100);
  private stepAccum = 0;
  private swimStrokeAccum = 0;
  private visualY = 0;
  private cameraFocusY = 0;
  private readonly _tempPos = new THREE.Vector3();
  private readonly _worldPos = new THREE.Vector3();
  private readonly _yAxis = new THREE.Vector3(0, 1, 0);

  constructor(
    x: number,
    z: number,
    facing: SpriteDirection,
    bounds: RegionBounds,
    textures: ProceduralTextureSet,
    appearance: PlayerAppearance = DEFAULT_PLAYER_APPEARANCE,
    initialLocatorVisible = true,
  ) {
    const sheet = createCharacterSpriteSheet('player', appearance);
    this.actor = createActor('player', sheet, textures.contactShadow, x, z, facing, bounds);
    this.worldFacing = {
      x: facing === 'right' ? 1 : facing === 'left' ? -1 : 0,
      z: facing === 'down' ? 1 : facing === 'up' ? -1 : 0,
    };
    this.locatorVisible = initialLocatorVisible;
    this.visualY = this.actor.y;
    this.cameraFocusY = this.actor.y;
    this.actor.material.clippingPlanes = [this.waterClipPlane];

    // Semi-transparent warm golden silhouette rendered ONLY when player is behind an occluder
    this.silhouetteMaterial = new THREE.MeshBasicMaterial({
      map: sheet.texture,
      color: '#ffe082',
      alphaTest: 0.48,
      transparent: true,
      opacity: 0.46,
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      side: THREE.DoubleSide,
      clippingPlanes: [this.waterClipPlane],
    });
    this.silhouetteMesh = new THREE.Mesh(this.actor.spriteMesh.geometry, this.silhouetteMaterial);
    this.silhouetteMesh.renderOrder = 45;
    this.actor.group.add(this.silhouetteMesh);

    // Golden bobbing locator arrow (mounted in a separate overlay scene so TiltShift & fog never blur/fade it)
    this.locatorTexture = createPlayerLocatorArrowTexture();
    const locGeo = new THREE.PlaneGeometry(0.68, 0.68);
    this.locatorMaterial = new THREE.MeshBasicMaterial({
      map: this.locatorTexture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.locatorMesh = new THREE.Mesh(locGeo, this.locatorMaterial);
    this.locatorMesh.renderOrder = 999;
    this.locatorMesh.visible = this.locatorVisible;
  }

  public canOccupy(x: number, z: number, bounds: RegionBounds, colliders: ColliderAABB[]): boolean {
    const resolved = resolveMovementWithCollisions(x, z, 0, 0, this.radius, colliders, bounds, true);
    return Math.hypot(resolved.x - x, resolved.z - z) < 0.001;
  }

  public setAppearance(appearance: PlayerAppearance) {
    const nextSheet = createCharacterSpriteSheet('player', appearance);
    const prevTex = this.actor.sheet.texture;
    this.actor.sheet = nextSheet;
    this.actor.material.map = nextSheet.texture;
    this.actor.material.emissiveMap = nextSheet.texture;
    this.actor.material.needsUpdate = true;
    this.silhouetteMaterial.map = nextSheet.texture;
    this.silhouetteMaterial.needsUpdate = true;
    setSpriteCell(
      nextSheet.texture,
      this.actor.facing,
      this.actor.frameCol,
      nextSheet.cols,
      nextSheet.rows,
    );
    prevTex.dispose();
  }

  public setNightBoost(nightFactor: number) {
    this.actor.material.emissiveIntensity = 0.04 + nightFactor * 0.24;
  }

  public getCameraFocusY(): number {
    return this.cameraFocusY;
  }

  public updateLocator(elapsed: number, cameraYaw: number, cameraDistance: number) {
    this.locatorMesh.visible = this.locatorVisible;
    if (!this.locatorVisible) return;

    const bob = Math.sin(elapsed * 3.8) * 0.11;
    const scale = Math.max(0.78, cameraDistance * 0.028);
    const headOffset = this.movementState === 'SWIMMING' ? 1.88 : 2.46;
    this.locatorMesh.position.set(
      this.actor.x,
      this.visualY + headOffset + bob,
      this.actor.z,
    );
    this.locatorMesh.rotation.set(0, cameraYaw, 0, 'YXZ');
    this.locatorMesh.scale.setScalar(scale);
  }

  public update({
    dt, elapsed, inputX, inputY, cameraYaw, colliders, bounds, onFootstep,
    isTalking = false, cameraPos, onWaterEvent, runHeld = false,
  }: PlayerUpdateParams) {
    const prevState = this.movementState;
    const curDepth = waterDepthAt(this.actor.x, this.actor.z, bounds);
    const moveDir = cameraRelativeMove(inputX, inputY, cameraYaw);
    const hasInput = Math.hypot(inputX, inputY) > 0.05;
    const stateSpeed = computeWaterMoveSpeed(this.maxSpeed, prevState, curDepth, runHeld);
    const targetVx = moveDir.x * stateSpeed;
    const targetVz = moveDir.z * stateSpeed;

    // Smooth acceleration & deceleration (stronger inertia/drag in water)
    const accelLambda = computeWaterAccelLambda(prevState, hasInput);
    this.actor.vx = isTalking ? 0 : damp(this.actor.vx, targetVx, accelLambda, dt);
    this.actor.vz = isTalking ? 0 : damp(this.actor.vz, targetVz, accelLambda, dt);

    const speed = Math.hypot(this.actor.vx, this.actor.vz);
    if (speed > 0.05) {
      const next = resolveMovementWithCollisions(
        this.actor.x,
        this.actor.z,
        this.actor.vx * dt,
        this.actor.vz * dt,
        this.radius,
        colliders,
        bounds,
        true,
      );
      const movedDist = Math.hypot(next.x - this.actor.x, next.z - this.actor.z);
      this.actor.x = next.x;
      this.actor.z = next.z;
      this.actor.walkDistance += movedDist;

      this.worldFacing.x = this.actor.vx / speed;
      this.worldFacing.z = this.actor.vz / speed;
      this.actor.facing = worldVelocityToScreenDirection(
        this.actor.vx,
        this.actor.vz,
        cameraYaw,
        this.actor.facing,
      );

      // Update water depth & state immediately after movement
      this.waterDepth = waterDepthAt(this.actor.x, this.actor.z, bounds);
      this.movementState = resolvePlayerMovementState(prevState, this.waterDepth);
      const waterY = waterSurfaceYAt(this.actor.x, this.actor.z, bounds, elapsed);

      if (this.movementState === 'WALKING') {
        this.stepAccum += movedDist;
        if (this.stepAccum >= 0.92) {
          this.stepAccum = 0;
          const onSand = this.actor.z > bounds.promenadeZEnd;
          onFootstep?.(onSand);
        }
      } else if (this.movementState === 'WADING') {
        this.stepAccum += movedDist;
        if (this.stepAccum >= 1.05) {
          this.stepAccum = 0;
          onWaterEvent?.('wade_step', waterY);
        }
      } else {
        this.swimStrokeAccum += movedDist;
        if (this.swimStrokeAccum >= 1.35) {
          this.swimStrokeAccum = 0;
          onWaterEvent?.('swim_stroke', waterY);
        }
      }
    } else {
      this.waterDepth = waterDepthAt(this.actor.x, this.actor.z, bounds);
      this.movementState = resolvePlayerMovementState(prevState, this.waterDepth);
    }

    const waterY = waterSurfaceYAt(this.actor.x, this.actor.z, bounds, elapsed);
    // Emit splash event on entering or leaving the ocean (and transitioning into swimming)
    if (prevState === 'WALKING' && (this.movementState === 'WADING' || this.movementState === 'SWIMMING')) {
      onWaterEvent?.('enter', waterY);
    } else if ((prevState === 'WADING' || prevState === 'SWIMMING') && this.movementState === 'WALKING') {
      onWaterEvent?.('exit', waterY);
    } else if (prevState === 'WADING' && this.movementState === 'SWIMMING') {
      onWaterEvent?.('enter', waterY);
    }

    // Select animation frame based on movement state
    if (this.movementState === 'SWIMMING') {
      if (speed > 0.24) {
        const swimStep = Math.floor(this.actor.walkDistance * 2.5) % CLIP_OFFSETS.swim.count;
        this.actor.frameCol = CLIP_OFFSETS.swim.start + swimStep;
      } else {
        const floatStep = Math.floor(elapsed * 1.45) % CLIP_OFFSETS.float.count;
        this.actor.frameCol = CLIP_OFFSETS.float.start + floatStep;
      }
    } else if (speed > 0.08) {
      // 6-frame walk cycle synchronized tightly to traveled distance (slower cadence in water naturally)
      const cadence = this.movementState === 'WADING' ? 3.2 : 3.6;
      const walkStep = Math.floor(this.actor.walkDistance * cadence) % CLIP_OFFSETS.walk.count;
      this.actor.frameCol = CLIP_OFFSETS.walk.start + walkStep;
    } else if (isTalking) {
      const talkStep = Math.floor(elapsed * 4.5) % CLIP_OFFSETS.interact.count;
      this.actor.frameCol = CLIP_OFFSETS.interact.start + talkStep;
    } else {
      const idleStep = Math.floor(elapsed * 2.2) % CLIP_OFFSETS.idle.count;
      this.actor.frameCol = CLIP_OFFSETS.idle.start + idleStep;
    }

    setSpriteCell(
      this.actor.sheet.texture,
      this.actor.facing,
      this.actor.frameCol,
      this.actor.sheet.cols,
      this.actor.sheet.rows,
    );

    const groundY = groundHeightAt(this.actor.x, this.actor.z, bounds);
    this.actor.y = groundY;

    // Smooth vertical anchor & gentle buoyancy bobbing (prevents snapping between wading and swimming)
    let targetVisualY = groundY;
    let bobOffset = 0;
    if (this.movementState === 'SWIMMING') {
      const buoyBob =
        Math.sin(elapsed * 2.4) * 0.038 + Math.cos(elapsed * 1.55) * 0.018;
      targetVisualY = waterY - PLAYER_SWIM_WATERLINE_OFFSET;
      bobOffset = buoyBob;
    } else if (speed > 0.35) {
      const amp = this.movementState === 'WADING' ? 0.018 : 0.025;
      bobOffset = Math.abs(Math.sin(this.actor.walkDistance * 5.2)) * amp;
    }

    this.visualY = damp(this.visualY, targetVisualY, 11, dt);
    const targetCamY = this.movementState === 'SWIMMING' ? waterY - 0.12 : groundY;
    this.cameraFocusY = damp(this.cameraFocusY, targetCamY, 6.5, dt);

    // Clip submerged pixels cleanly at the animated water surface while wading
    // (ocean shader uses depthWrite: false, so local clipping plane guarantees crisp submersion)
    if (this.movementState === 'WADING') {
      this.waterClipPlane.constant = -(waterY - 0.01);
    } else if (this.movementState === 'SWIMMING') {
      this.waterClipPlane.constant = -(waterY - 0.06);
    } else {
      this.waterClipPlane.constant = 100;
    }

    this.actor.group.position.set(this.actor.x, this.visualY, this.actor.z);

    // Strictly vertical Y-axis-only billboard facing the camera horizontally
    this.actor.spriteMesh.rotation.set(0, cameraYaw, 0, 'YXZ');
    this.actor.spriteMesh.position.y = bobOffset;
    this._tempPos.set(0, 0, 0.12).applyAxisAngle(this._yAxis, cameraYaw);
    this.actor.spriteMesh.position.x = this._tempPos.x;
    this.actor.spriteMesh.position.z = this._tempPos.z;
    this.actor.spriteMesh.castShadow = this.movementState !== 'SWIMMING';

    this.silhouetteMesh.rotation.copy(this.actor.spriteMesh.rotation);
    this.silhouetteMesh.position.copy(this.actor.spriteMesh.position);

    // Fade contact shadow out smoothly as the player enters deeper water
    const waterShadowFade =
      this.movementState === 'SWIMMING'
        ? 0
        : clamp(1 - this.waterDepth / 0.35, 0, 1);
    const effectiveShadowOpacity = 0.72 * waterShadowFade;
    this.actor.shadowMesh.visible = effectiveShadowOpacity > 0.02;

    this._worldPos.set(this.actor.x, this.visualY + 1.0, this.actor.z);
    applyCameraDistanceFade(
      this.actor.spriteMesh,
      this.actor.material,
      this.actor.shadowMesh.material as THREE.MeshBasicMaterial,
      effectiveShadowOpacity,
      this._worldPos,
      cameraPos,
      4.5,
      7.5,
    );
    this.silhouetteMesh.visible = this.actor.spriteMesh.visible;
  }

  public dispose() {
    this.actor.spriteMesh.geometry.dispose();
    this.actor.material.dispose();
    this.silhouetteMaterial.dispose();
    this.locatorMesh.geometry.dispose();
    this.locatorMaterial.dispose();
    this.locatorTexture.dispose();
    this.actor.sheet.texture.dispose();
    this.actor.shadowMesh.geometry.dispose();
    (this.actor.shadowMesh.material as THREE.Material).dispose();
  }
}

export interface ManagedNpc {
  spec: NpcSpec;
  actor: CharacterActor;
  patrolIndex: number;
  pauseTimer: number;
}

export class NpcManager {
  public readonly npcs: ManagedNpc[] = [];
  public readonly group = new THREE.Group();

  constructor(
    specs: NpcSpec[],
    bounds: RegionBounds,
    textures: ProceduralTextureSet,
  ) {
    for (const spec of specs) {
      const sheet = createCharacterSpriteSheet(spec.spriteRole);
      const actor = createActor(
        spec.id,
        sheet,
        textures.contactShadow,
        spec.x,
        spec.z,
        spec.facing,
        bounds,
      );
      this.group.add(actor.group);
      this.npcs.push({
        spec,
        actor,
        patrolIndex: 1,
        pauseTimer: 0,
      });
    }
  }

  public setNightBoost(nightFactor: number) {
    const intensity = 0.04 + nightFactor * 0.24;
    for (const n of this.npcs) {
      n.actor.material.emissiveIntensity = intensity;
    }
  }

  public getColliders(): ColliderAABB[] {
    return this.npcs.map((n) => ({
      id: `npc-${n.spec.id}`,
      minX: n.actor.x - 0.34,
      maxX: n.actor.x + 0.34,
      minZ: n.actor.z - 0.34,
      maxZ: n.actor.z + 0.34,
      tag: 'prop',
    }));
  }

  private readonly _npcWorldPos = new THREE.Vector3();

  public update(
    dt: number,
    elapsed: number,
    cameraYaw: number,
    playerX: number,
    playerZ: number,
    bounds: RegionBounds,
    talkingNpcId: string | null,
    cameraPos?: THREE.Vector3,
  ) {
    for (let idx = 0; idx < this.npcs.length; idx++) {
      const npc = this.npcs[idx];
      const { actor, spec } = npc;
      const distToPlayer = Math.hypot(playerX - actor.x, playerZ - actor.z);

      let moving = false;
      if (talkingNpcId === spec.id) {
        const dx = playerX - actor.x;
        const dz = playerZ - actor.z;
        actor.facing = worldVelocityToScreenDirection(dx, dz, cameraYaw, actor.facing);
        const talkStep = Math.floor(elapsed * 4.5 + idx) % CLIP_OFFSETS.interact.count;
        actor.frameCol = CLIP_OFFSETS.interact.start + talkStep;
      } else if (distToPlayer < 2.2) {
        const dx = playerX - actor.x;
        const dz = playerZ - actor.z;
        actor.facing = worldVelocityToScreenDirection(dx, dz, cameraYaw, actor.facing);
        const idleStep = Math.floor(elapsed * 2.2 + idx * 0.7) % CLIP_OFFSETS.idle.count;
        actor.frameCol = CLIP_OFFSETS.idle.start + idleStep;
      } else if (spec.patrolPoints && spec.patrolPoints.length >= 2) {
        if (npc.pauseTimer > 0) {
          npc.pauseTimer -= dt;
          const idleStep = Math.floor(elapsed * 2.2 + idx * 0.7) % CLIP_OFFSETS.idle.count;
          actor.frameCol = CLIP_OFFSETS.idle.start + idleStep;
        } else {
          const target = spec.patrolPoints[npc.patrolIndex];
          const dx = target.x - actor.x;
          const dz = target.z - actor.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.15) {
            npc.patrolIndex = (npc.patrolIndex + 1) % spec.patrolPoints.length;
            npc.pauseTimer = 2.4;
            const idleStep = Math.floor(elapsed * 2.2 + idx * 0.7) % CLIP_OFFSETS.idle.count;
            actor.frameCol = CLIP_OFFSETS.idle.start + idleStep;
          } else {
            const speed = spec.patrolSpeed ?? 0.8;
            const vx = (dx / dist) * speed;
            const vz = (dz / dist) * speed;
            actor.x += vx * dt;
            actor.z += vz * dt;
            actor.walkDistance += speed * dt;
            actor.facing = worldVelocityToScreenDirection(vx, vz, cameraYaw, actor.facing);
            const walkStep = Math.floor(actor.walkDistance * 3.6) % CLIP_OFFSETS.walk.count;
            actor.frameCol = CLIP_OFFSETS.walk.start + walkStep;
            moving = true;
          }
        }
      } else {
        const idleWorldX =
          spec.facing === 'right' ? 1 : spec.facing === 'left' ? -1 : 0;
        const idleWorldZ =
          spec.facing === 'down' ? 1 : spec.facing === 'up' ? -1 : 0;
        actor.facing = worldVelocityToScreenDirection(
          idleWorldX,
          idleWorldZ,
          cameraYaw,
          spec.facing,
        );
        const idleStep = Math.floor(elapsed * 2.2 + idx * 0.7) % CLIP_OFFSETS.idle.count;
        actor.frameCol = CLIP_OFFSETS.idle.start + idleStep;
      }

      setSpriteCell(
        actor.sheet.texture,
        actor.facing,
        actor.frameCol,
        actor.sheet.cols,
        actor.sheet.rows,
      );
      actor.y = groundHeightAt(actor.x, actor.z, bounds);
      actor.group.position.set(actor.x, actor.y, actor.z);
      actor.spriteMesh.rotation.set(0, cameraYaw, 0, 'YXZ');
      const walkBreath = moving
        ? Math.abs(Math.sin(actor.walkDistance * 5.0)) * 0.025
        : Math.sin(elapsed * 2.2 + actor.x) * 0.01;
      actor.spriteMesh.position.y = Math.max(0, walkBreath);

      this._npcWorldPos.set(actor.x, actor.y + 1.0, actor.z);
      applyCameraDistanceFade(
        actor.spriteMesh,
        actor.material,
        actor.shadowMesh.material as THREE.MeshBasicMaterial,
        0.72,
        this._npcWorldPos,
        cameraPos,
        4.8,
        8.4,
      );
    }
  }

  public dispose() {
    for (const n of this.npcs) {
      n.actor.spriteMesh.geometry.dispose();
      n.actor.material.dispose();
      n.actor.sheet.texture.dispose();
      n.actor.shadowMesh.geometry.dispose();
      (n.actor.shadowMesh.material as THREE.Material).dispose();
    }
  }
}

interface SeagullInstance {
  spec: AmbientSeagullSpec;
  sprite: THREE.Mesh;
  shadow: THREE.Mesh;
  texture: THREE.CanvasTexture;
}

interface CrabInstance {
  spec: AmbientCrabSpec;
  sprite: THREE.Mesh;
  shadow: THREE.Mesh;
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
}

interface CatInstance {
  spec: AmbientCatSpec;
  sprite: THREE.Mesh;
  shadow: THREE.Mesh;
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
}

export class AmbientLifeManager {
  public readonly group = new THREE.Group();
  private seagulls: SeagullInstance[] = [];
  private crabs: CrabInstance[] = [];
  private cats: CatInstance[] = [];

  // Pooled particles (dust motes & falling leaves)
  private dustPoints: THREE.Points;
  private dustPositions: Float32Array;
  private dustSeeds: Float32Array;
  private leafPoints: THREE.Points;
  private leafPositions: Float32Array;
  private leafSeeds: Float32Array;

  private readonly dustCount = 48;
  private readonly leafCount = 24;

  constructor(
    seagullSpecs: AmbientSeagullSpec[],
    crabSpecs: AmbientCrabSpec[],
    catSpecs: AmbientCatSpec[],
    bounds: RegionBounds,
    textures: ProceduralTextureSet,
  ) {
    // Seagulls (32x32 frames, 4x2 atlas) -> ~0.6 tile wingspan, ~0.25 tile body
    const gullGeo = new THREE.PlaneGeometry(0.76, 0.76);
    for (const spec of seagullSpecs) {
      const tex = createSeagullTexture();
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: '#f5f8fc',
        alphaTest: 0.45,
        side: THREE.DoubleSide,
        fog: false,
      });
      const sprite = new THREE.Mesh(gullGeo, mat);

      const sGeo = new THREE.CircleGeometry(0.22, 10);
      sGeo.rotateX(-Math.PI / 2);
      const sMat = new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      const shadow = new THREE.Mesh(sGeo, sMat);
      this.group.add(sprite, shadow);
      this.seagulls.push({ spec, sprite, shadow, texture: tex });
    }

    // Crabs on the sand (32x32 frames, 4x1 atlas) -> ~0.3 tile wide
    const crabGeo = new THREE.PlaneGeometry(0.42, 0.42);
    crabGeo.translate(0, 0.19, 0);
    for (const spec of crabSpecs) {
      const tex = createCrabTexture();
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#cad8f5'),
        emissiveIntensity: 0.04,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const sprite = new THREE.Mesh(crabGeo, mat);
      const sGeo = new THREE.CircleGeometry(0.15, 10);
      sGeo.rotateX(-Math.PI / 2);
      const sMat = new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const shadow = new THREE.Mesh(sGeo, sMat);
      const gy = groundHeightAt(spec.homeX, spec.homeZ, bounds);
      shadow.position.set(spec.homeX, gy + 0.02, spec.homeZ);
      this.group.add(sprite, shadow);
      this.crabs.push({ spec, sprite, shadow, texture: tex, material: mat });
    }

    // Cozy stray coastal cats on the promenade (32x32 frames, 4x2 atlas) -> ~0.5 tile long
    const catGeo = new THREE.PlaneGeometry(0.68, 0.68);
    catGeo.translate(0, 0.31, 0);
    for (const spec of catSpecs) {
      const tex = createCatTexture(spec.coat);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#cad8f5'),
        emissiveIntensity: 0.04,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.88,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const sprite = new THREE.Mesh(catGeo, mat);
      const sGeo = new THREE.CircleGeometry(0.22, 10);
      sGeo.rotateX(-Math.PI / 2);
      const sMat = new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      });
      const shadow = new THREE.Mesh(sGeo, sMat);
      const gy = groundHeightAt(spec.homeX, spec.homeZ, bounds);
      shadow.position.set(spec.homeX, gy + 0.02, spec.homeZ);
      this.group.add(sprite, shadow);
      this.cats.push({ spec, sprite, shadow, texture: tex, material: mat });
    }

    // Floating warm dust motes (pooled Float32Array, zero GC)
    this.dustPositions = new Float32Array(this.dustCount * 3);
    this.dustSeeds = new Float32Array(this.dustCount * 2);
    for (let i = 0; i < this.dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 36;
      this.dustPositions[i * 3 + 1] = 0.6 + Math.random() * 4.5;
      this.dustPositions[i * 3 + 2] = -10 + Math.random() * 19;
      this.dustSeeds[i * 2] = Math.random() * Math.PI * 2;
      this.dustSeeds[i * 2 + 1] = 0.3 + Math.random() * 0.5;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      map: textures.particleCircle,
      size: 0.28,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      alphaTest: 0.1,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.group.add(this.dustPoints);

    // Falling palm leaves
    this.leafPositions = new Float32Array(this.leafCount * 3);
    this.leafSeeds = new Float32Array(this.leafCount * 2);
    for (let i = 0; i < this.leafCount; i++) {
      this.leafPositions[i * 3] = (Math.random() - 0.5) * 34;
      this.leafPositions[i * 3 + 1] = 0.5 + Math.random() * 5.5;
      this.leafPositions[i * 3 + 2] = -12 + Math.random() * 17;
      this.leafSeeds[i * 2] = Math.random() * Math.PI * 2;
      this.leafSeeds[i * 2 + 1] = 0.45 + Math.random() * 0.4;
    }
    const leafGeo = new THREE.BufferGeometry();
    leafGeo.setAttribute('position', new THREE.BufferAttribute(this.leafPositions, 3));
    const leafMat = new THREE.PointsMaterial({
      map: textures.leafParticle,
      size: 0.36,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      alphaTest: 0.2,
    });
    this.leafPoints = new THREE.Points(leafGeo, leafMat);
    this.group.add(this.leafPoints);
  }

  public setNightBoost(nightFactor: number) {
    const intensity = 0.04 + nightFactor * 0.24;
    for (const c of this.crabs) {
      c.material.emissiveIntensity = intensity;
    }
    for (const cat of this.cats) {
      cat.material.emissiveIntensity = intensity;
    }
  }

  private readonly _animalPos = new THREE.Vector3();

  public update(
    dt: number,
    elapsed: number,
    cameraYaw: number,
    bounds: RegionBounds,
    cameraPos?: THREE.Vector3,
  ) {
    // Animate seagulls (vertical Y-axis billboard, 4-frame flap, fade if near camera)
    for (const g of this.seagulls) {
      const a = elapsed * g.spec.speed + g.spec.phase;
      const x = g.spec.centerX + Math.cos(a) * g.spec.radius;
      const z = g.spec.centerZ + Math.sin(a) * (g.spec.radius * 0.65);
      const y = g.spec.height + Math.sin(elapsed * 2.1 + g.spec.phase) * 0.35;
      g.sprite.position.set(x, y, z);
      g.sprite.rotation.set(0, cameraYaw, 0, 'YXZ');
      const flap = Math.floor(elapsed * 6.5 + g.spec.phase) % 4;
      g.texture.offset.set(flap * 0.25, 0.5);
      g.shadow.position.set(x, 0.05, z);
      g.shadow.visible = z < bounds.shoreZ - 0.3;

      this._animalPos.set(x, y, z);
      applyCameraDistanceFade(
        g.sprite,
        g.sprite.material as THREE.MeshBasicMaterial,
        g.shadow.material as THREE.MeshBasicMaterial,
        0.18,
        this._animalPos,
        cameraPos,
        9.0,
        14.5,
      );
    }

    // Animate crabs scuttling sideways (4-frame scuttle)
    for (const c of this.crabs) {
      const wave = Math.sin(elapsed * c.spec.speed + c.spec.phase);
      const x = c.spec.homeX + wave * c.spec.rangeX;
      const z = c.spec.homeZ + Math.cos(elapsed * 0.7 + c.spec.phase) * 0.22;
      const gy = groundHeightAt(x, z, bounds);
      c.sprite.position.set(x, gy, z);
      c.sprite.rotation.set(0, cameraYaw, 0, 'YXZ');
      c.shadow.position.set(x, gy + 0.02, z);
      const frame = Math.floor(elapsed * 7.5 + c.spec.phase) % 4;
      c.texture.offset.x = frame * 0.25;

      this._animalPos.set(x, gy + 0.2, z);
      applyCameraDistanceFade(
        c.sprite,
        c.material,
        c.shadow.material as THREE.MeshBasicMaterial,
        0.48,
        this._animalPos,
        cameraPos,
        4.6,
        8.0,
      );
    }

    // Animate stray cats alternating between walking and cozy idle
    for (const cat of this.cats) {
      const cycleT = (elapsed * cat.spec.speed + cat.spec.phase) % (Math.PI * 2);
      const pausing = Math.sin(cycleT * 0.5) > 0.45;
      const clampedT = pausing ? Math.floor(cycleT / Math.PI) * Math.PI : cycleT;
      const x = cat.spec.homeX + Math.sin(clampedT) * cat.spec.roamX;
      const z = cat.spec.homeZ + Math.cos(clampedT * 0.7) * cat.spec.roamZ;
      const gy = groundHeightAt(x, z, bounds);
      cat.sprite.position.set(x, gy, z);
      cat.sprite.rotation.set(0, cameraYaw, 0, 'YXZ');
      cat.shadow.position.set(x, gy + 0.02, z);

      if (pausing) {
        const idleFrame = Math.floor(elapsed * 2.4 + cat.spec.phase) % 4;
        cat.texture.offset.set(idleFrame * 0.25, 0.5); // row 0 = idle
      } else {
        const walkFrame = Math.floor(elapsed * 6.0 + cat.spec.phase) % 4;
        cat.texture.offset.set(walkFrame * 0.25, 0.0); // row 1 = walk
      }

      this._animalPos.set(x, gy + 0.3, z);
      applyCameraDistanceFade(
        cat.sprite,
        cat.material,
        cat.shadow.material as THREE.MeshBasicMaterial,
        0.52,
        this._animalPos,
        cameraPos,
        4.6,
        8.0,
      );
    }

    // Update dust motes in-place
    for (let i = 0; i < this.dustCount; i++) {
      const seed = this.dustSeeds[i * 2];
      const spd = this.dustSeeds[i * 2 + 1];
      this.dustPositions[i * 3] += Math.sin(elapsed * 0.6 + seed) * dt * 0.25;
      this.dustPositions[i * 3 + 1] += Math.cos(elapsed * spd + seed) * dt * 0.16;
      this.dustPositions[i * 3 + 2] += Math.cos(elapsed * 0.5 + seed) * dt * 0.15;
    }
    this.dustPoints.geometry.attributes.position.needsUpdate = true;

    // Update falling palm leaves in-place
    for (let i = 0; i < this.leafCount; i++) {
      const seed = this.leafSeeds[i * 2];
      const spd = this.leafSeeds[i * 2 + 1];
      this.leafPositions[i * 3] += Math.sin(elapsed * 1.4 + seed) * dt * 0.45;
      this.leafPositions[i * 3 + 1] -= spd * dt;
      this.leafPositions[i * 3 + 2] += Math.cos(elapsed * 1.1 + seed) * dt * 0.22;
      if (this.leafPositions[i * 3 + 1] < 0.25) {
        this.leafPositions[i * 3 + 1] = 5.6;
        this.leafPositions[i * 3] = ((i * 7.3) % 34) - 17;
      }
    }
    this.leafPoints.geometry.attributes.position.needsUpdate = true;
  }

  public dispose() {
    for (const g of this.seagulls) {
      g.sprite.geometry.dispose();
      (g.sprite.material as THREE.Material).dispose();
      g.texture.dispose();
      g.shadow.geometry.dispose();
      (g.shadow.material as THREE.Material).dispose();
    }
    for (const c of this.crabs) {
      c.sprite.geometry.dispose();
      (c.sprite.material as THREE.Material).dispose();
      c.texture.dispose();
      c.shadow.geometry.dispose();
      (c.shadow.material as THREE.Material).dispose();
    }
    for (const cat of this.cats) {
      cat.sprite.geometry.dispose();
      (cat.sprite.material as THREE.Material).dispose();
      cat.texture.dispose();
      cat.shadow.geometry.dispose();
      (cat.shadow.material as THREE.Material).dispose();
    }
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
    this.leafPoints.geometry.dispose();
    (this.leafPoints.material as THREE.Material).dispose();
  }
}
