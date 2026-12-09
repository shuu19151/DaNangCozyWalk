import * as THREE from 'three';
import { placement, registerBuilding, reportPlacementOverlaps } from './buildings/placement';
import { BUILDINGS_ENABLED } from './buildings/toggle';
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
  RenderStats,
} from '../types/game';
import {
  getBoFriendshipLabel,
  pickBoDialogue,
  type BoDialogueContext,
} from '../data/bo-dialogue';
import { getRegionById } from '../data/regions';
import { savePlayer, type PlayerSave } from '../data/playerSave';
import type { TravelPhoto } from '../data/travelJournal';
import { getZonePeriod } from '../data/zones';
import { CozyAudioEngine } from './audio';
import { BO_PALETTE, createBoPortraitDataUrl } from './characters/bo-sprite';
import { CameraRig, DEFAULT_CAMERA_TUNING } from './cameraRig';
import { CompanionEntity } from './characters/companion';
import { DayNightController } from './dayNight';
import { AmbientLifeManager, NpcManager, PlayerEntity } from './characters/entities';
import { InputManager } from './input';
import { groundHeightAt, worldVelocityToScreenDirection } from './math';
import { PlayerZoneTracker } from './playerZone';
import { createZoneDebugOverlay } from './zoneDebug';
import { PostProcessingPipeline } from './postProcessing';
import { DEFAULT_PLAYER_APPEARANCE } from './characters/sprites';
import { createProceduralTextures, type ProceduralTextureSet, type RoadTextureImages } from './textures';
import { PlayerWaterEffects } from './waterEffects';
import { buildRegionWorld, type BuiltWorld } from './worldBuilder';
import { hasBundledLocalMap, loadBundledLocalMap } from '../map/localMapAsset';
import { renderWorldMap, type LocalMapImage } from '../map/mapRenderer';

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase) => void;
  onHudUpdate: (snapshot: GameHudSnapshot) => void;
  onRenderStats?: (stats: RenderStats) => void;
  onPlayerPose?: (pose: PlayerWorldPose) => void;
  onMapReady?: (bakedMap: LocalMapImage | null) => void;
  onDialogueChange: (dialogue: DialogueState | null) => void;
  onMuteChange: (muted: boolean) => void;
  onCameraDistanceChange?: (distance: number) => void;
  onLocatorToggle?: (visible: boolean) => void;
  onBoFriendshipChange?: (points: number, rewardedIds: string[]) => void;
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
  private environmentTarget: THREE.WebGLRenderTarget;

  private textures: ProceduralTextureSet;
  private cameraRig: CameraRig;
  private postProcessing: PostProcessingPipeline;
  private dayNight: DayNightController;
  private input: InputManager;
  public readonly audio = new CozyAudioEngine();

  private region: RegionDefinition;
  private world!: BuiltWorld;
  private player!: PlayerEntity;
  private playerZone!: PlayerZoneTracker;
  private zoneEntry: number | null = null;
  private zoneDebugOverlay: ReturnType<typeof createZoneDebugOverlay> | null = null;
  private saveTimer = 0;
  private lastSavedPlayer?: PlayerSave;
  private companion!: CompanionEntity;
  private npcManager!: NpcManager;
  private ambientLife!: AmbientLifeManager;
  private waterEffects!: PlayerWaterEffects;
  private bakedMap: LocalMapImage | null = null;

  private phase: GamePhase = 'title';
  private quality: QualityLevel = 'low';
  private playerAppearance: PlayerAppearance = DEFAULT_PLAYER_APPEARANCE;
  private locatorVisible = true;
  private boEnabled = true;
  private rewardedIds: Set<string>;
  private activeBoDialogueId: string | null = null;
  private boFriendship = 0;
  private recentBoDialogueIds: string[] = [];
  private activeDialogue: DialogueState | null = null;
  private activeNpcId: string | null = null;

  private frameId = 0;
  private frameSync: WebGLSync | null = null;
  private disposed = false;
  private clock = new THREE.Clock();
  private elapsed = 0;
  private hudTimer = 0;
  private nextRenderStatsAt = 0;
  private worldSuspended = false;

  // Pre-allocated scratch math objects (zero GC in loop)
  private readonly _projVec = new THREE.Vector3();
  private readonly _camDir = new THREE.Vector3();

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
    rewardedIds: string[] = [],
    savedPlayer?: PlayerSave,
    roadImages?: RoadTextureImages,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.quality = initialQuality;
    this.playerAppearance = initialPlayerAppearance;
    this.locatorVisible = initialLocatorVisible;
    this.boEnabled = initialBoEnabled;
    this.rewardedIds = new Set(rewardedIds);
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
    this.renderer.info.autoReset = false;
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
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0.04);
    room.dispose();
    this.scene.environment = this.environmentTarget.texture;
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
    this.textures = createProceduralTextures(roadImages);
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
    this.loadRegion(this.region, savedPlayer);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraRig.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pagehide', this.persistPlayer);
    window.addEventListener('pointerdown', this.handleUserAudioUnlock, { once: true });
    window.addEventListener('keydown', this.handleUserAudioUnlock, { once: true });
    this.clock.start();
    this.tick();
  }

  private handleUserAudioUnlock = () => {
    this.audio.unlockAndStart();
  };

  private disposeRegion() {
    this.clearZoneDebug();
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
  }

  public loadRegion(region: RegionDefinition, savedPlayer?: PlayerSave) {
    this.disposeRegion();
    this.region = region;
    const mapImage = import.meta.env.PROD && BUILDINGS_ENABLED && hasBundledLocalMap(region.id)
      ? loadBundledLocalMap() : null;
    placement.reset();
    this.world = buildRegionWorld(region, this.textures);
    if (import.meta.env.DEV) {
      for (const b of region.buildings) {
        registerBuilding({ id: `promenade-${b.id}`, layer: 'frontage', x: b.x, z: b.z, w: b.width, d: b.depth });
      }
      reportPlacementOverlaps();
    }
    this.world.coastalScenery.setCamera(this.cameraRig.camera);
    this.scene.add(this.world.root);

    this.loadLocalMap(region, this.world, mapImage);

    this.waterEffects = new PlayerWaterEffects();
    this.scene.add(this.waterEffects.group);

    const createPlayer = ({ x, z, facing }: RegionDefinition['spawn']) => new PlayerEntity(
      x, z, facing, region.bounds, this.textures, this.playerAppearance, this.locatorVisible,
    );
    let restored = savedPlayer?.regionId === region.id ? savedPlayer : undefined;
    this.player = createPlayer(restored ?? region.spawn);
    if (restored && !this.player.canOccupy(restored.x, restored.z, region.bounds, this.world.colliders)) {
      restored = undefined;
      this.player.dispose();
      this.player = createPlayer(region.spawn);
    }
    const start = restored ?? region.spawn;
    this.playerZone = new PlayerZoneTracker(region.id, start.x, start.z, restored?.zoneId);
    this.zoneEntry = null;
    this.scene.add(this.player.actor.group);
    this.locatorScene.add(this.player.locatorMesh);

    this.npcManager = new NpcManager(region.npcs, region.bounds, this.textures);
    this.scene.add(this.npcManager.group);

    this.companion = new CompanionEntity(
      start.x,
      start.z,
      start.facing,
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

  private loadLocalMap(
    region: RegionDefinition, world: BuiltWorld, mapImage: Promise<LocalMapImage | null> | null,
  ) {
    const captureMap = () => renderWorldMap(this.renderer, world.root, region, world.coastalScenery.localMapHidden);
    if (!mapImage) {
      this.bakedMap = captureMap();
      this.callbacks.onMapReady?.(this.bakedMap);
      return;
    }

    this.bakedMap = null;
    this.callbacks.onMapReady?.(null);
    void mapImage.then((image) => {
      if (this.disposed || this.world !== world) return;
      this.bakedMap = image ?? captureMap();
      this.callbacks.onMapReady?.(this.bakedMap);
    });
  }

  public getBakedMap(): LocalMapImage | null {
    return this.bakedMap;
  }

  public getPlayerZone() {
    return this.playerZone.current;
  }

  private clearZoneDebug() {
    if (!this.zoneDebugOverlay) return;
    this.locatorScene.remove(this.zoneDebugOverlay);
    this.zoneDebugOverlay.geometry.dispose();
    this.zoneDebugOverlay.material.dispose();
    this.zoneDebugOverlay = null;
  }

  public toggleZoneDebug() {
    if (this.phase !== 'playing') return;
    if (this.zoneDebugOverlay) {
      this.clearZoneDebug();
    } else {
      this.zoneDebugOverlay = createZoneDebugOverlay(this.region);
      this.locatorScene.add(this.zoneDebugOverlay);
    }
    this.pushHudSnapshot();
  }

  private persistPlayer = () => {
    if (this.phase === 'title') return;
    const { x, z } = this.player.actor;
    const direction = this.player.worldFacing;
    const facing = worldVelocityToScreenDirection(direction.x, direction.z, 0, 'down');
    const zoneId = this.getPlayerZone().id;
    const previous = this.lastSavedPlayer;
    if (previous?.regionId === this.region.id && previous.x === x && previous.z === z &&
        previous.facing === facing && previous.zoneId === zoneId) return;
    const next = { regionId: this.region.id, x, z, facing, zoneId };
    savePlayer(next);
    this.lastSavedPlayer = next;
  };

  public capturePhoto(): TravelPhoto | undefined {
    if (this.phase !== 'playing' || this.worldSuspended || this.activeDialogue) return;
    const zone = this.getPlayerZone();
    const sample = this.dayNight.getSample();
    const source = this.renderer.domElement;
    if (!source.width || !source.height) return;
    const preview = document.createElement('canvas');
    const scale = Math.min(1, 480 / Math.max(source.width, source.height));
    preview.width = Math.max(1, Math.round(source.width * scale));
    preview.height = Math.max(1, Math.round(source.height * scale));
    const ctx = preview.getContext('2d');
    if (!ctx) return;
    this.postProcessing.render();
    ctx.drawImage(source, 0, 0, preview.width, preview.height);
    this.audio.playUiChime(true);
    return {
      id: crypto.randomUUID?.() ?? `${Date.now()}-${performance.now()}`,
      zoneId: zone.id,
      time: sample.timeText,
      period: getZonePeriod(sample.hour24),
      image: preview.toDataURL('image/jpeg', 0.78),
    };
  }

  public setPhase(nextPhase: GamePhase) {
    if (this.phase === nextPhase) return;
    const prev = this.phase;
    if (prev === 'playing') this.persistPlayer();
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
      this.clearZoneDebug();
      this.zoneEntry = null;
      this.activeBoDialogueId = null;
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
    if (suspended) {
      this.persistPlayer();
      this.publishPlayerPose();
    }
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
    this.callbacks.onBoFriendshipChange?.(this.boFriendship, [...this.rewardedIds]);
  }

  private buildBoDialogueContext(): BoDialogueContext {
    const px = this.player.actor.x;
    const pz = this.player.actor.z;
    const sample = this.dayNight.getSample();
    const zone = this.getPlayerZone();
    const isOnBeach = zone.ambience === 'beach' && pz > this.region.bounds.promenadeZEnd + 0.25;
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
      zoneId: zone.id,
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

  public triggerInteract(target?: InteractableInfo) {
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
        if (this.activeBoDialogueId && !this.rewardedIds.has(this.activeBoDialogueId)) {
          this.rewardedIds.add(this.activeBoDialogueId);
          this.addBoFriendship(3);
        }
        this.closeDialogue();
      }
      return;
    }

    const nearest = target ?? this.findNearestInteractable();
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
      this.activeBoDialogueId = entry.id;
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
    this.activeBoDialogueId = null;
    this.activeDialogue = null;
    this.activeNpcId = null;
    this.companion?.setTalking(false);
    this.audio.playUiChime(false);
    this.callbacks.onDialogueChange(null);
  }

  private findNearestInteractable(): InteractableInfo | null {
    const px = this.player.actor.x;
    const pz = this.player.actor.z;
    const facing = this.player.worldFacing;
    type Candidate = Pick<InteractableInfo, 'id' | 'kind' | 'label' | 'sublabel' | 'worldX' | 'worldY' | 'worldZ'>;
    const candidates: Candidate[] = [];
    for (const { actor, spec } of this.npcManager.npcs) {
      candidates.push({ id: spec.id, kind: 'npc', label: spec.name, sublabel: spec.role,
        worldX: actor.x, worldY: actor.y + 2.35, worldZ: actor.z });
    }
    for (const sign of this.region.signboards) {
      candidates.push({ id: sign.id, kind: 'sign', label: sign.title, worldX: sign.x,
        worldY: groundHeightAt(sign.x, sign.z, this.region.bounds) + 1.95, worldZ: sign.z });
    }
    if (this.boEnabled && this.companion) {
      candidates.push({ id: 'companion-bo', kind: 'companion', label: 'Bơ', sublabel: 'Bạn đồng hành',
        worldX: this.companion.x, worldY: this.companion.y + 2.35, worldZ: this.companion.z });
    }
    let best: Candidate | null = null;
    let bestDist = Infinity;
    let bestInFront = false;
    for (const candidate of candidates) {
      const dx = candidate.worldX - px;
      const dz = candidate.worldZ - pz;
      const distance = Math.hypot(dx, dz);
      const inFront = dx * facing.x + dz * facing.z > 0.45 * distance;
      const range = candidate.kind === 'companion' ? (inFront ? 2.55 : 1.85) : 2.7;
      if (distance >= range) continue;
      if (!best || (inFront && !bestInFront) || (bestInFront === inFront && distance < bestDist)) {
        best = candidate;
        bestDist = distance;
        bestInFront = inFront;
      }
    }
    if (!best) return null;
    const screen = this.projectToScreen(best.worldX, best.worldY, best.worldZ);
    return { ...best, screenX: screen.x, screenY: screen.y, visible: screen.visible };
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
    const info = this.renderer.info;
    info.reset();
    this.postProcessing.render();
    if (this.phase !== 'title' && (this.player?.locatorVisible || this.zoneDebugOverlay)) {
      this.renderer.setRenderTarget(null);
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.locatorScene, this.cameraRig.camera);
      this.renderer.autoClear = true;
    }
    const drawCalls = info.render.calls;
    const triangles = info.render.triangles;
    const geometries = info.memory.geometries;
    const textures = info.memory.textures;
    const now = performance.now();
    if (this.callbacks.onRenderStats && now >= this.nextRenderStatsAt) {
      this.nextRenderStatsAt = now + 250;
      this.callbacks.onRenderStats({ drawCalls, triangles, geometries, textures });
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
      if (this.input.consumeJustPressed('F3')) this.toggleZoneDebug();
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
      this.updateSimulation(dt, rawDt);
    }

    this.input.endFrame();
    this.renderAll();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateSimulation(dt: number, realDt = dt) {
    const yaw = this.cameraRig.getYaw();

    this.world.animateProps(this.elapsed);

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
      this.player.update({
        dt, elapsed: this.elapsed, inputX: 0, inputY: 0, cameraYaw: titleYaw,
        colliders: this.world.colliders, bounds: this.region.bounds, isTalking: false, cameraPos: camPos,
      });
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
      const frame = this.dayNight.update(dt, 0, -2);
      this.world.pedestrianTraffic.beginFrame();
      this.world.updateEnvironment(frame, dt, this.elapsed, titleYaw, this.quality, 0, -2, false);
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
      this.player.update({
        dt, elapsed: this.elapsed, inputX: 0, inputY: 0, cameraYaw: yaw,
        colliders: this.world.colliders, bounds: this.region.bounds, isTalking: true, cameraPos: camPos,
      });
    } else {
      if (pressedE) {
        if (nearby) {
          this.triggerInteract(nearby);
        } else {
          this.cameraRig.rotateStep(1);
          this.audio.playUiChime(true);
        }
      } else if (pressedAltInteract && nearby) {
        this.triggerInteract(nearby);
      }

      const axes = this.input.getMovementAxes();
      const allColliders = this.world.colliders.concat(this.npcManager.getColliders(), this.world.pedestrianTraffic.colliders);
      this.player.update({
        dt, elapsed: this.elapsed, inputX: axes.x, inputY: axes.y, cameraYaw: yaw,
        colliders: allColliders, bounds: this.region.bounds, cameraPos: camPos,
        runHeld: this.input.isRunHeld(), isTalking: !!this.activeDialogue,
        onFootstep: (onSand) => this.audio.playFootstep(onSand),
        onWaterEvent: (event, waterY) => {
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
      });
    }

    const { x, z } = this.player.actor;
    if (this.playerZone.update(realDt, x, z)) {
      this.zoneEntry = performance.now();
      this.audio.playZoneChime();
      this.persistPlayer();
    }
    this.saveTimer += realDt;
    if (this.saveTimer >= 1) {
      this.saveTimer %= 1;
      this.persistPlayer();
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
      playerSwimming: this.player.movementState === 'SWIMMING',
      playerVx: this.player.actor.vx,
      playerVz: this.player.actor.vz,
      playerFacing: this.player.actor.facing,
      colliders: this.world.colliders.concat(this.npcManager.getColliders(), this.world.pedestrianTraffic.colliders),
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
    const frame = this.dayNight.update(dt, x, z);
    this.world.pedestrianTraffic.beginFrame(x, z,
      this.companion.enabled ? this.companion.x : undefined,
      this.companion.enabled ? this.companion.z : undefined);
    this.world.updateEnvironment(
      frame, dt, this.elapsed, yaw, this.quality, x, z,
      playerMoving && this.player.movementState === 'WALKING',
    );
    const nf = this.dayNight.getSample().nightFactor;
    const { foam, shallow } = this.world.getWaterColors();
    this.waterEffects.setDayNightColors(foam, shallow, nf);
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
      zone: this.getPlayerZone(),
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
      zone: this.getPlayerZone(),
      zoneEntry: this.zoneEntry !== null && performance.now() - this.zoneEntry < 2000 ? this.zoneEntry : null,
      zoneDebug: this.zoneDebugOverlay !== null,
      timeText: sample.timeText,
      periodLabel: this.getPlayerZone().wording[getZonePeriod(sample.hour24)],
      dayProgress: this.dayNight.getProgress(),
      cameraQuarterTurn: this.cameraRig.getQuarterTurn(),
      nearbyPrompt,
      nearbyNpcTags,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    this.frameSync = sync;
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
        this.frameSync = null;
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.frameSync) {
      (this.renderer.getContext() as WebGL2RenderingContext).deleteSync(this.frameSync);
      this.frameSync = null;
    }
    this.persistPlayer();
    window.removeEventListener('pagehide', this.persistPlayer);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointerdown', this.handleUserAudioUnlock);
    window.removeEventListener('keydown', this.handleUserAudioUnlock);
    this.input.dispose();
    this.audio.dispose();
    this.postProcessing.dispose();
    this.disposeRegion();
    this.textures.dispose();
    this.environmentTarget.dispose();
    this.sunLight.shadow.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
