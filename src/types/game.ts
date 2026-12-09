import type { Zone } from '../data/zones';

export type GamePhase = 'title' | 'playing' | 'paused';

export type QualityLevel = 'low' | 'medium' | 'high';

export type SpriteDirection = 'down' | 'up' | 'left' | 'right';

export type PlayerMovementState = 'WALKING' | 'WADING' | 'SWIMMING';

export type BoExpression = 'smile' | 'laugh' | 'surprised' | 'thoughtful';

export type SpriteRole =
  | 'player'
  | 'coconut_seller'
  | 'fisherman'
  | 'tourist'
  | 'kite_child'
  | 'street_food_vendor'
  | 'bartender';

export type PlayerHairStyle = 'tousled' | 'bob' | 'ponytail';

export type PlayerOutfitColor = 'striped_tee' | 'sea_teal' | 'terracotta' | 'cream_linen' | 'indigo';

export interface PlayerAppearance {
  hairStyle: PlayerHairStyle;
  outfitColor: PlayerOutfitColor;
}

export interface ColliderAABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yaw?: number;
  circleRadius?: number;
  tag?: 'building' | 'water' | 'tree' | 'prop' | 'boundary';
}

export interface BuildingSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  wallColor: string;
  roofColor: string;
  trimColor: string;
  awningColor?: string;
  style: 'cafe' | 'shop' | 'villa' | 'kiosk';
  hasWarmWindow?: boolean;
}

export interface PropInstanceSpec {
  x: number;
  z: number;
  rotationY?: number;
  scale?: number;
  variant?: number;
}

export interface SignboardSpec {
  id: string;
  x: number;
  z: number;
  rotationY?: number;
  title: string;
  lines: string[];
}

export interface NpcSpec {
  id: string;
  name: string;
  role: string;
  spriteRole: Exclude<SpriteRole, 'player'>;
  x: number;
  z: number;
  facing: SpriteDirection;
  patrolPoints?: Array<{ x: number; z: number }>;
  patrolSpeed?: number;
  dialogue: string[];
  portraitBg: string;
}

export interface AmbientSeagullSpec {
  centerX: number;
  centerZ: number;
  radius: number;
  height: number;
  speed: number;
  phase: number;
}

export interface AmbientCrabSpec {
  homeX: number;
  homeZ: number;
  rangeX: number;
  speed: number;
  phase: number;
}

export interface AmbientCatSpec {
  homeX: number;
  homeZ: number;
  roamX: number;
  roamZ: number;
  speed: number;
  phase: number;
  coat: 'ginger' | 'calico';
}

export interface WalkSurface {
  vertices: readonly [
    { x: number; z: number },
    { x: number; z: number },
    { x: number; z: number },
    { x: number; z: number },
  ];
}

export interface RegionBounds {
  width: number; // X tiles, e.g., 40 (-20..+20)
  depth: number; // Z tiles, e.g., 30 (-15..+15)
  tileSize: number;
  playableMinX: number;
  playableMaxX: number;
  playableMinZ: number;
  playableMaxZ: number;
  swimMaxZ?: number; // Offshore swimming boundary (+Z into the sea)
  waterLevel?: number; // Ocean base surface Y level (defaults to 0.02)
  pedestrianPaths?: ReadonlyArray<{ minX: number; maxX: number; minZ: number; maxZ: number; height?: number }>;
  streetWalkSurfaces?: readonly WalkSurface[];
  streetHeight?: (x: number, z: number) => number;
  streetObstacles?: readonly ColliderAABB[];
  shoreZ: number; // Z line where sand meets shallow water
  promenadeZStart: number; // Z where promenade starts (inland)
  promenadeZEnd: number; // Z where promenade meets beach sand
}

export interface RegionDefinition {
  id: string;
  name: string;
  subtitle: string;
  bounds: RegionBounds;
  spawn: { x: number; z: number; facing: SpriteDirection };
  buildings: BuildingSpec[];
  palmTrees: PropInstanceSpec[];
  umbrellas: PropInstanceSpec[];
  basketBoats: PropInstanceSpec[];
  streetLamps: PropInstanceSpec[];
  benches: PropInstanceSpec[];
  rocks: PropInstanceSpec[];
  npcs: NpcSpec[];
  signboards: SignboardSpec[];
  seagulls: AmbientSeagullSpec[];
  crabs: AmbientCrabSpec[];
  cats: AmbientCatSpec[];
}

export interface InteractableInfo {
  id: string;
  label: string;
  sublabel?: string;
  kind: 'npc' | 'sign' | 'companion';
  worldX: number;
  worldY: number;
  worldZ: number;
  screenX: number;
  screenY: number;
  visible: boolean;
}

export interface DialogueState {
  speaker: string;
  role: string;
  lines: string[];
  lineIndex: number;
  spriteRole?: Exclude<SpriteRole, 'player'>;
  portraitBg?: string;
  portraitDataUrl?: string;
  linePortraitUrls?: string[];
  lineExpressions?: BoExpression[];
  isCompanion?: boolean;
}

export interface PlayerWorldPose {
  regionId: string;
  zone: Zone;
  x: number;
  y: number;
  z: number;
  facingX: number;
  facingZ: number;
  boX?: number;
  boZ?: number;
  boEnabled?: boolean;
  cameraYaw?: number;
}

export interface GameHudSnapshot {
  zone: Zone;
  zoneEntry: number | null;
  zoneDebug: boolean;
  timeText: string; // e.g., "16:45"
  periodLabel: string; // e.g., "Hoàng hôn"
  dayProgress: number; // 0..1
  cameraQuarterTurn: number; // 0, 1, 2, 3
  nearbyPrompt: InteractableInfo | null;
  nearbyNpcTags: Array<{
    id: string;
    name: string;
    screenX: number;
    screenY: number;
    variant?: 'npc' | 'companion';
  }>;
}

export interface RenderStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface CameraTuning {
  pitchDeg: number; // 20..60 (default ~34)
  fovDeg: number; // 15..45 (default ~22)
  distance: number; // 16..44 (default ~28)
  heightOffset: number; // -0.5..3.0 (default ~0.85)
  tiltShiftStrength: number; // 0..6 (default ~3.6)
}

