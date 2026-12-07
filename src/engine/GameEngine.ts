import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraTuning,
  DialogueState,
  GameHudSnapshot,
  GamePhase,
  InteractableInfo,
  PlayerAppearance,
  PlayerWorldPose,
  QualityLevel,
  RegionDefinition,
} from '../types/game';
import {
  getBoFriendshipLabel,
  pickBoDialogue,
  type BoDialogueContext,
} from '../data/bo-dialogue';
import { getRegionById } from '../data/regions';
import { CozyAudioEngine } from './audio';
import { BO_PALETTE, createBoPortraitDataUrl } from './bo-sprite';
import { CameraRig, DEFAULT_CAMERA_TUNING } from './cameraRig';
import { CompanionEntity } from './companion';
import { DayNightController } from './dayNight';
import { AmbientLifeManager, NpcManager, PlayerEntity } from './entities';
import { InputManager } from './input';
import { groundHeightAt } from './math';
import { PostProcessingPipeline } from './postProcessing';
import { DEFAULT_PLAYER_APPEARANCE } from './sprites';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { PlayerWaterEffects } from './waterEffects';
import { buildRegionWorld, type BuiltWorld } from './worldBuilder';
import { renderWorldMap, type BakedWorldMap } from '../map/mapRenderer';

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase) => void;
  onHudUpdate: (snapshot: GameHudSnapshot) => void;
  onPlayerPose?: (pose: PlayerWorldPose) => void;
  onMapReady?: (bakedMap: BakedWorldMap) => void;
  onDialogueChange: (dialogue: DialogueState | null) => void;
  onMuteChange: (muted: boolean) => void;
  onCameraDistanceChange?: (distance: number) => void;
  onLocatorToggle?: (visible: boolean) => void;
  onBoFriendshipChange?: (points: number) => void;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private locatorScene: THREE.Scene;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;
  private envMapTexture: THREE.Texture;

  private textures: ProceduralTextureSet;
  private cameraRig: CameraRig;
  private postProcessing: PostProcessingPipeline;
  private dayNight: DayNightController;
  private input: InputManager;
  public readonly audio = new CozyAudioEngine();

  private region: RegionDefinition;
  private world!: BuiltWorld;
  private player!: PlayerEntity;
  private companion!: CompanionEntity;
  private npcManager!: NpcManager;
  private ambientLife!: AmbientLifeManager;
  private waterEffects!: PlayerWaterEffects;
  private bakedMap: BakedWorldMap | null = null;

  private phase: GamePhase = 'title';
  private quality: QualityLevel = 'low';
  private playerAppearance: PlayerAppearance = DEFAULT_PLAYER_APPEARANCE;
  private locatorVisible = true;
  private boEnabled = true;
  private boFriendship = 0;
  private recentBoDialogueIds: string[] = [];
  private activeDialogue: DialogueState | null = null;
  private activeNpcId: string | null = null;

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private hudTimer = 0;
  private worldSuspended = false;

  // Pre-allocated scratch math objects (zero GC in loop)
  private readonly _projVec = new THREE.Vector3();
  private readonly _camDir = new THREE.Vector3();
  private readonly _swayQuat = new THREE.Quaternion();
  private readonly _swayEuler = new THREE.Euler();
  private readonly _matPos = new THREE.Vector3();
  private readonly _matQuat = new THREE.Quaternion();
  private readonly _matScale = new THREE.Vector3();
  private readonly _matWork = new THREE.Matrix4();

  constructor(
    container: HTMLElement,
    regionId: string,
    initialQuality: QualityLevel,
    callbacks: EngineCallbacks,
    initialCameraTuning: CameraTuning = DEFAULT_CAMERA_TUNING,
    initialPlayerAppearance: PlayerAppearance = DEFAULT_PLAYER_APPEARANCE,
    initialLocatorVisible = true,
    initialBoEnabled = true,
    initialBoFriendship = 0,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.quality = initialQuality;
    this.playerAppearance = initialPlayerAppearance;
    this.locatorVisible = initialLocatorVisible;
    this.boEnabled = initialBoEnabled;
    this.boFriendship = Math.max(0, Math.floor(initialBoFriendship));

    // 1. Detect software WebGL via renderer string
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Renderer setup
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.quality !== 'low';
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1));
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 3. Scene, Overlay Locator Scene, Environment Reflection & Lighting Rig
    this.scene = new THREE.Scene();
    this.locatorScene = new THREE.Scene();
    this.fog = new THREE.Fog('#eb9e65', 46, 145);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMapTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMapTexture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight('#88bae6', '#b88254', 0.48);
    this.scene.add(this.hemiLight);

    // Single shadow-casting directional sun light
    this.sunLight = new THREE.DirectionalLight('#ffca88', 1.48);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 26;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 100;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 4. Core subsystems
    this.textures = createProceduralTextures();
    this.cameraRig = new CameraRig(width / height, initialCameraTuning);
    this.postProcessing = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.cameraRig.camera,
      this.isSoftwareGl,
      this.quality,
      initialCameraTuning.tiltShiftStrength,
    );
    this.dayNight = new DayNightController(this.scene, this.sunLight, this.hemiLight, this.fog);
    this.input = new InputManager(window);

    // 5. Load initial region
    this.region = getRegionById(regionId);
    this.loadRegion(this.region);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraRig.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointerdown', this.handleUserAudioUnlock, { once: true });
    window.addEventListener('keydown', this.handleUserAudioUnlock, { once: true });
    this.clock.start();
    this.tick();
  }

  private handleUserAudioUnlock = () => {
    this.audio.unlockAndStart();
  };

  public loadRegion(region: RegionDefinition) {
    if (this.world) {
      this.scene.remove(this.world.root);
      this.world.dispose();
    }
    if (this.player) {
      this.scene.remove(this.player.actor.group);
      this.locatorScene.remove(this.player.locatorMesh);
      this.player.dispose();
    }
    if (this.companion) {
      this.scene.remove(this.companion.group);
      this.companion.dispose();
    }
    if (this.npcManager) {
      this.scene.remove(this.npcManager.group);
      this.npcManager.dispose();
    }
    if (this.ambientLife) {
      this.scene.remove(this.ambientLife.group);
      this.ambientLife.dispose();
    }
    if (this.waterEffects) {
      this.scene.remove(this.waterEffects.group);
      this.waterEffects.dispose();
    }

    this.region = region;
    this.world = buildRegionWorld(region, this.textures);
    this.world.coastalScenery.setCamera(this.cameraRig.camera);
    this.scene.add(this.world.root);

    // Render and cache the top-down pixel-art world map once per region load
    this.bakedMap = renderWorldMap(this.renderer, this.world.root, region);
    this.callbacks.onMapReady?.(this.bakedMap);

    this.waterEffects = new PlayerWaterEffects();
    this.scene.add(this.waterEffects.group);

    this.player = new PlayerEntity(
      region.spawn.x,
      region.spawn.z,
      region.spawn.facing,
      region.bounds,
      this.textures,
      this.playerAppearance,
      this.locatorVisible,
    );
    this.scene.add(this.player.actor.group);
    this.locatorScene.add(this.player.locatorMesh);

    this.npcManager = new NpcManager(region.npcs, region.bounds, this.textures);
    this.scene.add(this.npcManager.group);

    this.companion = new CompanionEntity(
      region.spawn.x,
      region.spawn.z,
      region.spawn.facing,
      region.bounds,
      this.world.colliders.concat(this.npcManager.getColliders()),
      this.textures,
      this.boEnabled,
    );
    this.scene.add(this.companion.group);

    this.ambientLife = new AmbientLifeManager(
      region.seagulls,
      region.crabs,
      region.cats,
      region.bounds,
      this.textures,
    );
    this.scene.add(this.ambientLife.group);

    this.cameraRig.resetAfterTitle(
      this.player.actor.x,
      this.player.actor.y,
      this.player.actor.z,
    );
  }

  public getBakedMap(): BakedWorldMap | null {
    return this.bakedMap;
  }

  public setPhase(nextPhase: GamePhase) {
    if (this.phase === nextPhase) return;
    const prev = this.phase;
    this.phase = nextPhase;
    document.body.dataset.state = nextPhase;

    if (nextPhase === 'playing') {
      this.audio.setPaused(this.worldSuspended);
      this.input.clearAll();
      if (prev === 'title') {
        this.cameraRig.resetAfterTitle(
          this.player.actor.x,
          this.player.actor.y,
          this.player.actor.z,
        );
      }
      this.pushHudSnapshot();
      this.publishPlayerPose();
    } else if (nextPhase === 'paused') {
      this.audio.setPaused(true);
      this.input.clearAll();
    } else if (nextPhase === 'title') {
      this.activeDialogue = null;
      this.activeNpcId = null;
      this.companion?.setTalking(false);
      this.callbacks.onDialogueChange(null);
      this.audio.setPaused(false);
      this.input.clearAll();
    }
    this.callbacks.onPhaseChange(nextPhase);
  }

  public setWorldSuspended(suspended: boolean) {
    if (this.worldSuspended === suspended) return;
    this.worldSuspended = suspended;
    this.input.setSuspended(suspended);
    this.audio.setPaused(suspended || this.phase === 'paused');
    if (suspended) this.publishPlayerPose();
  }

  public canPlayerOccupy(regionId: string, x: number, z: number): boolean {
    return this.region.id !== regionId || this.player.canOccupy(x, z, this.region.bounds, this.world.colliders);
  }

  public setQuality(q: QualityLevel) {
    this.quality = q;
    this.postProcessing.applyQuality(q);
    if (!this.isSoftwareGl) {
      const shadowSize = q === 'high' ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.width !== shadowSize) {
        this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }
  }

  public setCameraTuning(tuning: CameraTuning) {
    this.cameraRig.applyTuning(tuning);
    this.postProcessing.setTiltShiftStrength(tuning.tiltShiftStrength);
  }

  public setPlayerAppearance(appearance: PlayerAppearance) {
    this.playerAppearance = appearance;
    this.player?.setAppearance(appearance);
  }

  public setBoEnabled(enabled: boolean) {
    this.boEnabled = enabled;
    if (!enabled && this.activeDialogue?.isCompanion) {
      this.closeDialogue();
    }
    if (this.companion && this.player && this.world && this.npcManager) {
      this.companion.setEnabled(
        enabled,
        this.player.actor.x,
        this.player.actor.z,
        this.player.actor.facing,
        this.region.bounds,
        this.world.colliders.concat(this.npcManager.getColliders()),
      );
    }
    if (this.phase === 'playing') {
      this.pushHudSnapshot();
    }
  }

  public getBoFriendship(): number {
    return this.boFriendship;
  }

  private addBoFriendship(delta: number) {
    this.boFriendship += delta;
    this.callbacks.onBoFriendshipChange?.(this.boFriendship);
  }

  private buildBoDialogueContext(): BoDialogueContext {
    const px = this.player.actor.x;
    const pz = this.player.actor.z;
    const sample = this.dayNight.getSample();
    const isOnBeach = pz > this.region.bounds.promenadeZEnd + 0.25;
    const isNearShoreline = pz > this.region.bounds.shoreZ - 3.6;

    let isNearFood = false;
    for (const b of this.region.buildings) {
      if ((b.style === 'cafe' || b.style === 'shop' || b.style === 'kiosk') && Math.hypot(b.x - px, b.z - pz) < 7.0) {
        isNearFood = true;
        break;
      }
    }
    if (!isNearFood) {
      for (const npc of this.npcManager.npcs) {
        if (
          (npc.spec.spriteRole === 'street_food_vendor' ||
            npc.spec.spriteRole === 'coconut_seller' ||
            npc.spec.spriteRole === 'bartender') &&
          Math.hypot(npc.actor.x - px, npc.actor.z - pz) < 6.0
        ) {
          isNearFood = true;
          break;
        }
      }
    }

    let isNearBoats = false;
    for (const boat of this.region.basketBoats) {
      if (Math.hypot(boat.x - px, boat.z - pz) < 6.5) {
        isNearBoats = true;
        break;
      }
    }

    let isNearLandmark = false;
    for (const sign of this.region.signboards) {
      if (Math.hypot(sign.x - px, sign.z - pz) < 6.5) {
        isNearLandmark = true;
        break;
      }
    }

    return {
      hour24: sample.hour24,
      isOnBeach,
      isNearShoreline,
      isNearFood,
      isNearBoats,
      isNearLandmark,
      isRaining: false,
    };
  }

  public setVolume(v: number) {
    this.audio.setVolume(v);
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.callbacks.onMuteChange(next);
    return next;
  }

  public toggleLocator(): boolean {
    this.locatorVisible = !this.locatorVisible;
    if (this.player) {
      this.player.locatorVisible = this.locatorVisible;
      this.player.locatorMesh.visible = this.locatorVisible;
    }
    this.callbacks.onLocatorToggle?.(this.locatorVisible);
    return this.locatorVisible;
  }

  public rotateCamera(steps: number) {
    if (this.phase !== 'playing') return;
    this.cameraRig.rotateStep(steps);
    this.audio.playUiChime(steps > 0);
  }

  public setVirtualJoystick(x: number, y: number) {
    this.input.setVirtualJoystick(x, y);
  }

  public triggerInteract() {
    if (this.phase !== 'playing') return;

    if (this.activeDialogue) {
      if (this.activeDialogue.lineIndex + 1 < this.activeDialogue.lines.length) {
        const nextIdx = this.activeDialogue.lineIndex + 1;
        this.activeDialogue = {
          ...this.activeDialogue,
          lineIndex: nextIdx,
        };
        if (this.activeDialogue.isCompanion) {
          const expr = this.activeDialogue.lineExpressions?.[nextIdx] ?? 'smile';
          this.companion?.setTalking(true, expr);
        }
        this.audio.playUiChime(true);
        this.callbacks.onDialogueChange(this.activeDialogue);
      } else {
        this.closeDialogue();
      }
      return;
    }

    const nearest = this.findNearestInteractable();
    if (!nearest) return;

    if (nearest.kind === 'npc') {
      const npc = this.region.npcs.find((n) => n.id === nearest.id);
      if (npc) {
        this.activeNpcId = npc.id;
        this.activeDialogue = {
          speaker: npc.name,
          role: npc.role,
          lines: npc.dialogue,
          lineIndex: 0,
          spriteRole: npc.spriteRole,
          portraitBg: npc.portraitBg,
        };
        this.audio.playUiChime(false);
        this.callbacks.onDialogueChange(this.activeDialogue);
      }
    } else if (nearest.kind === 'companion') {
      const ctx = this.buildBoDialogueContext();
      const entry = pickBoDialogue(ctx, this.recentBoDialogueIds);
      this.recentBoDialogueIds.push(entry.id);
      if (this.recentBoDialogueIds.length > 10) {
        this.recentBoDialogueIds.shift();
      }
      this.addBoFriendship(3);
      const lineExpressions = entry.lines.map((l) => l.expression);
      const linePortraitUrls = lineExpressions.map((expr) => createBoPortraitDataUrl(expr));
      this.activeNpcId = null;
      this.companion?.setTalking(true, lineExpressions[0] ?? 'smile');
      this.activeDialogue = {
        speaker: 'Bơ',
        role: getBoFriendshipLabel(this.boFriendship),
        lines: entry.lines.map((l) => l.text),
        lineIndex: 0,
        portraitBg: BO_PALETTE.portraitBg,
        portraitDataUrl: linePortraitUrls[0],
        linePortraitUrls,
        lineExpressions,
        isCompanion: true,
      };
      this.audio.playUiChime(true);
      this.callbacks.onDialogueChange(this.activeDialogue);
    } else {
      const sign = this.region.signboards.find((s) => s.id === nearest.id);
      if (sign) {
        this.activeNpcId = null;
        this.activeDialogue = {
          speaker: sign.title,
          role: 'Thông tin du lịch',
          lines: sign.lines,
          lineIndex: 0,
        };
        this.audio.playUiChime(false);
        this.callbacks.onDialogueChange(this.activeDialogue);
      }
    }
  }

  public closeDialogue() {
    this.activeDialogue = null;
    this.activeNpcId = null;
    this.companion?.setTalking(false);
    this.audio.playUiChime(false);
    this.callbacks.onDialogueChange(null);
  }

  private findNearestInteractable(): InteractableInfo | null {
    const px = this.player.actor.x;
    const pz = this.player.actor.z;
    let bestDist = 2.7;
    let best: InteractableInfo | null = null;

    for (const npc of this.npcManager.npcs) {
      const d = Math.hypot(npc.actor.x - px, npc.actor.z - pz);
      if (d < bestDist) {
        bestDist = d;
        const proj = this.projectToScreen(npc.actor.x, npc.actor.y + 2.35, npc.actor.z);
        best = {
          id: npc.spec.id,
          label: npc.spec.name,
          sublabel: npc.spec.role,
          kind: 'npc',
          worldX: npc.actor.x,
          worldY: npc.actor.y + 2.35,
          worldZ: npc.actor.z,
          screenX: proj.x,
          screenY: proj.y,
          visible: proj.visible,
        };
      }
    }

    for (const sign of this.region.signboards) {
      const d = Math.hypot(sign.x - px, sign.z - pz);
      if (d < bestDist) {
        bestDist = d;
        const sy = groundHeightAt(sign.x, sign.z, this.region.bounds) + 1.95;
        const proj = this.projectToScreen(sign.x, sy, sign.z);
        best = {
          id: sign.id,
          label: sign.title,
          kind: 'sign',
          worldX: sign.x,
          worldY: sy,
          worldZ: sign.z,
          screenX: proj.x,
          screenY: proj.y,
          visible: proj.visible,
        };
      }
    }

    // Companion Bơ has lower priority than NPCs & signboards so she never blocks them.
    // Trigger prompt when standing close (< 1.85) or turned toward her (< 2.55) so E still rotates camera freely while walking.
    if (!best && this.boEnabled && this.companion) {
      const dx = this.companion.x - px;
      const dz = this.companion.z - pz;
      const d = Math.hypot(dx, dz);
      let canTalk = d < 1.85;
      if (!canTalk && d < 2.55 && d > 1e-4) {
        const yaw = this.cameraRig.getYaw();
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        let fx = 0;
        let fz = 0;
        const face = this.player.actor.facing;
        if (face === 'up') {
          fx = -sinY;
          fz = -cosY;
        } else if (face === 'down') {
          fx = sinY;
          fz = cosY;
        } else if (face === 'right') {
          fx = cosY;
          fz = -sinY;
        } else {
          fx = -cosY;
          fz = sinY;
        }
        const dot = (dx * fx + dz * fz) / d;
        canTalk = dot > 0.45;
      }

      if (canTalk) {
        const proj = this.projectToScreen(this.companion.x, this.companion.y + 2.35, this.companion.z);
        best = {
          id: 'companion-bo',
          label: 'Bơ',
          sublabel: 'Bạn đồng hành',
          kind: 'companion',
          worldX: this.companion.x,
          worldY: this.companion.y + 2.35,
          worldZ: this.companion.z,
          screenX: proj.x,
          screenY: proj.y,
          visible: proj.visible,
        };
      }
    }

    return best;
  }

  private projectToScreen(wx: number, wy: number, wz: number): {
    x: number;
    y: number;
    visible: boolean;
  } {
    this._projVec.set(wx, wy, wz).project(this.cameraRig.camera);
    const visible = this._projVec.z >= -1 && this._projVec.z <= 1;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (this._projVec.x * 0.5 + 0.5) * w,
      y: (-this._projVec.y * 0.5 + 0.5) * h,
      visible,
    };
  }

  private renderAll() {
    this.postProcessing.render();
    if (this.phase !== 'title' && this.player?.locatorVisible) {
      this.renderer.setRenderTarget(null);
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.locatorScene, this.cameraRig.camera);
      this.renderer.autoClear = true;
    }
  }

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.cameraRig.resize(width / height);
    this.postProcessing.resize(width, height);
    this.renderAll();
  };

  private tick = () => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);

    if (this.worldSuspended) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }

    // Handle global shortcut inputs
    if (this.input.consumeJustPressed('KeyV')) {
      this.toggleMute();
    }
    if (this.phase !== 'title' && this.input.consumeJustPressed('KeyL')) {
      this.toggleLocator();
      this.audio.playUiChime(this.locatorVisible);
    }

    if (this.phase === 'playing') {
      if (this.input.consumeAnyJustPressed(['Escape', 'KeyP'])) {
        if (this.activeDialogue) {
          this.closeDialogue();
        } else {
          this.setPhase('paused');
        }
      }
    } else if (this.phase === 'paused') {
      if (this.input.consumeAnyJustPressed(['Escape', 'KeyP'])) {
        this.setPhase('playing');
      }
    }

    if (this.phase === 'playing' || this.phase === 'title') {
      this.elapsed += dt;
      this.updateSimulation(dt);
    }

    this.input.endFrame();
    this.renderAll();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateSimulation(dt: number) {
    const yaw = this.cameraRig.getYaw();

    // Animate palm fronds swaying gently in sea breeze
    for (let i = 0; i < this.world.palmBaseMatrices.length; i++) {
      this.world.palmBaseMatrices[i].decompose(this._matPos, this._matQuat, this._matScale);
      const sway = Math.sin(this.elapsed * 1.45 + this.world.palmPhases[i]) * 0.045;
      this._swayEuler.set(sway * 0.6, 0, sway);
      this._swayQuat.setFromEuler(this._swayEuler);
      this._matQuat.multiply(this._swayQuat);
      this._matWork.compose(this._matPos, this._matQuat, this._matScale);
      this.world.palmCanopies.setMatrixAt(i, this._matWork);
    }
    this.world.palmCanopies.instanceMatrix.needsUpdate = true;

    // Gentle rock for basket boats near shoreline
    for (let i = 0; i < this.world.boatBaseMatrices.length; i++) {
      this.world.boatBaseMatrices[i].decompose(this._matPos, this._matQuat, this._matScale);
      const nearWater = this.world.boatZ[i] >= 5.7 ? 1 : 0.25;
      const roll = Math.sin(this.elapsed * 1.6 + i * 1.3) * 0.05 * nearWater;
      this._swayEuler.set(roll, 0, roll * 0.7);
      this._swayQuat.setFromEuler(this._swayEuler);
      this._matQuat.multiply(this._swayQuat);
      this._matWork.compose(this._matPos, this._matQuat, this._matScale);
      this.world.boatHulls.setMatrixAt(i, this._matWork);
    }
    this.world.boatHulls.instanceMatrix.needsUpdate = true;

    if (this.phase === 'title') {
      this.cameraRig.updateTitlePan(this.elapsed);
      this.cameraRig.camera.getWorldDirection(this._camDir);
      const titleYaw = Math.atan2(-this._camDir.x, -this._camDir.z);
      const camPos = this.cameraRig.camera.position;

      this.npcManager.update(
        dt,
        this.elapsed,
        titleYaw,
        999,
        999,
        this.region.bounds,
        null,
        camPos,
      );
      this.player.update(
        dt,
        this.elapsed,
        0,
        0,
        titleYaw,
        this.world.colliders,
        this.region.bounds,
        undefined,
        false,
        camPos,
      );
      this.companion.update({
        dt,
        elapsed: this.elapsed,
        cameraYaw: titleYaw,
        cameraPos: camPos,
        playerX: this.player.actor.x,
        playerY: this.player.actor.y,
        playerZ: this.player.actor.z,
        playerVx: 0,
        playerVz: 0,
        playerFacing: this.player.actor.facing,
        colliders: this.world.colliders,
        bounds: this.region.bounds,
        isRaining: false,
      });
      this.ambientLife.update(dt, this.elapsed, titleYaw, this.region.bounds, camPos);
      this.world.occlusionUniforms.uCamPos.value.copy(camPos);
      this.world.occlusionUniforms.uPlayerPos.value.set(0, -100, 0);
      this.dayNight.update(dt, this.elapsed, this.world, 0, -2, titleYaw, this.quality, false);
      const nfTitle = this.dayNight.getSample().nightFactor;
      this.player.setNightBoost(nfTitle);
      this.companion.setNightBoost(nfTitle);
      this.npcManager.setNightBoost(nfTitle);
      this.ambientLife.setNightBoost(nfTitle);
      return;
    }

    // Playing phase controls
    const wheel = this.input.consumeWheelDelta();
    if (Math.abs(wheel) > 0.01) {
      const nextDist = this.cameraRig.zoomBy(wheel);
      this.callbacks.onCameraDistanceChange?.(Math.round(nextDist * 2) / 2);
    }

    if (this.input.consumeJustPressed('KeyQ')) {
      this.cameraRig.rotateStep(-1);
      this.audio.playUiChime(false);
    }

    const nearby = this.findNearestInteractable();
    const pressedE = this.input.consumeJustPressed('KeyE');
    const pressedAltInteract = this.input.consumeAnyJustPressed(['KeyF', 'Space', 'Enter']);
    const camPos = this.cameraRig.camera.position;

    if (this.activeDialogue) {
      if (pressedE || pressedAltInteract) {
        this.triggerInteract();
      }
      // Freeze player movement & play interact/talk animation during dialogue
      this.player.update(
        dt,
        this.elapsed,
        0,
        0,
        yaw,
        this.world.colliders,
        this.region.bounds,
        undefined,
        true,
        camPos,
      );
    } else {
      if (pressedE) {
        if (nearby) {
          this.triggerInteract();
        } else {
          this.cameraRig.rotateStep(1);
          this.audio.playUiChime(true);
        }
      } else if (pressedAltInteract && nearby) {
        this.triggerInteract();
      }

      const axes = this.input.getMovementAxes();
      const allColliders = this.world.colliders.concat(this.npcManager.getColliders());
      this.player.update(
        dt,
        this.elapsed,
        axes.x,
        axes.y,
        yaw,
        allColliders,
        this.region.bounds,
        (onSand) => this.audio.playFootstep(onSand),
        false,
        camPos,
        (event, waterY) => {
          if (event === 'enter') {
            this.waterEffects.spawnSplash(this.player.actor.x, this.player.actor.z, waterY, 'enter');
            this.audio.playWaterSplash('enter');
          } else if (event === 'exit') {
            this.waterEffects.spawnSplash(this.player.actor.x, this.player.actor.z, waterY, 'exit');
            this.audio.playWaterSplash('exit');
          } else if (event === 'wade_step') {
            this.waterEffects.spawnSplash(this.player.actor.x, this.player.actor.z, waterY, 'soft');
            this.audio.playWaterSplash('soft');
          } else if (event === 'swim_stroke') {
            this.waterEffects.spawnSplash(this.player.actor.x, this.player.actor.z, waterY, 'soft');
            this.audio.playSwimStroke();
          }
        },
      );
    }

    this.npcManager.update(
      dt,
      this.elapsed,
      yaw,
      this.player.actor.x,
      this.player.actor.z,
      this.region.bounds,
      this.activeNpcId,
      camPos,
    );
    this.companion.update({
      dt,
      elapsed: this.elapsed,
      cameraYaw: yaw,
      cameraPos: camPos,
      playerX: this.player.actor.x,
      playerY: this.player.actor.y,
      playerZ: this.player.actor.z,
      playerVx: this.player.actor.vx,
      playerVz: this.player.actor.vz,
      playerFacing: this.player.actor.facing,
      colliders: this.world.colliders.concat(this.npcManager.getColliders()),
      bounds: this.region.bounds,
      isRaining: false,
      onWalkFriendshipPoint: () => this.addBoFriendship(1),
    });
    this.ambientLife.update(dt, this.elapsed, yaw, this.region.bounds, camPos);
    this.cameraRig.updateGameplay(
      dt,
      this.player.actor.x,
      this.player.getCameraFocusY(),
      this.player.actor.z,
      this.player.actor.vx,
      this.player.actor.vz,
    );
    this.player.updateLocator(this.elapsed, yaw, this.cameraRig.getDistance());
    this.world.occlusionUniforms.uCamPos.value.copy(camPos);
    this.world.occlusionUniforms.uPlayerPos.value.set(
      this.player.actor.x,
      this.player.getCameraFocusY() + 0.9,
      this.player.actor.z,
    );
    const playerMoving = Math.hypot(this.player.actor.vx, this.player.actor.vz) > 0.35;
    this.dayNight.update(
      dt,
      this.elapsed,
      this.world,
      this.player.actor.x,
      this.player.actor.z,
      yaw,
      this.quality,
      playerMoving && this.player.movementState === 'WALKING',
    );
    const nf = this.dayNight.getSample().nightFactor;
    this.waterEffects.setDayNightColors(
      this.world.oceanMaterial.uniforms.uFoamColor.value as THREE.Color,
      this.world.oceanMaterial.uniforms.uShallowColor.value as THREE.Color,
      nf,
    );
    this.waterEffects.update(
      dt,
      this.elapsed,
      yaw,
      this.player.actor.x,
      this.player.actor.z,
      this.player.actor.vx,
      this.player.actor.vz,
      this.player.movementState,
      this.region.bounds,
    );
    this.player.setNightBoost(nf);
    this.companion.setNightBoost(nf);
    this.npcManager.setNightBoost(nf);
    this.ambientLife.setNightBoost(nf);

    // Throttle React HUD snapshot updates (~12Hz)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.pushHudSnapshot(nearby);
      this.publishPlayerPose();
    }
  }

  private publishPlayerPose() {
    const { x, y, z } = this.player.actor;
    const facing = this.player.worldFacing;
    this.callbacks.onPlayerPose?.({
      regionId: this.region.id,
      regionName: this.region.name,
      x,
      y,
      z,
      facingX: facing.x,
      facingZ: facing.z,
      boX: this.companion?.x,
      boZ: this.companion?.z,
      boEnabled: this.boEnabled,
      cameraYaw: this.cameraRig.getYaw(),
    });
  }

  private pushHudSnapshot(precomputedNearby?: InteractableInfo | null) {
    const sample = this.dayNight.getSample();
    const nearbyPrompt =
      this.activeDialogue ? null : precomputedNearby !== undefined ? precomputedNearby : this.findNearestInteractable();

    const nearbyNpcTags: GameHudSnapshot['nearbyNpcTags'] = [];
    if (!this.activeDialogue) {
      for (const npc of this.npcManager.npcs) {
        const dist = Math.hypot(
          npc.actor.x - this.player.actor.x,
          npc.actor.z - this.player.actor.z,
        );
        if (dist < 4.5) {
          const proj = this.projectToScreen(npc.actor.x, npc.actor.y + 2.05, npc.actor.z);
          if (proj.visible) {
            nearbyNpcTags.push({
              id: npc.spec.id,
              name: npc.spec.name,
              screenX: proj.x,
              screenY: proj.y,
              variant: 'npc',
            });
          }
        }
      }

      if (this.boEnabled && this.companion) {
        const boDist = Math.hypot(
          this.companion.x - this.player.actor.x,
          this.companion.z - this.player.actor.z,
        );
        const boOccluded = this.companion.isOccludedByBuildings(
          this.cameraRig.camera.position,
          this.world.colliders,
        );
        if (boDist < 5.5 || boOccluded) {
          const proj = this.projectToScreen(
            this.companion.x,
            this.companion.y + 2.05,
            this.companion.z,
          );
          if (proj.visible) {
            nearbyNpcTags.push({
              id: 'companion-bo',
              name: 'Bơ',
              screenX: proj.x,
              screenY: proj.y,
              variant: 'companion',
            });
          }
        }
      }
    }

    this.callbacks.onHudUpdate({
      regionName: this.region.name,
      regionSubtitle: this.region.subtitle,
      timeText: sample.timeText,
      periodLabel: sample.periodLabel,
      dayProgress: this.dayNight.getProgress(),
      cameraQuarterTurn: this.cameraRig.getQuarterTurn(),
      nearbyPrompt,
      nearbyNpcTags,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) return;
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointerdown', this.handleUserAudioUnlock);
    window.removeEventListener('keydown', this.handleUserAudioUnlock);
    this.input.dispose();
    this.audio.dispose();
    this.postProcessing.dispose();
    this.world.dispose();
    this.player.dispose();
    this.companion?.dispose();
    this.npcManager.dispose();
    this.ambientLife.dispose();
    this.waterEffects?.dispose();
    this.textures.dispose();
    this.envMapTexture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
