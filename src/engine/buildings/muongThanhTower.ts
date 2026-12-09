import * as THREE from 'three';
import type { ColliderAABB } from '../../types/game';
import { buildingHeight, FLOOR_HEIGHT } from './scale';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;
type TrackTex = <T extends THREE.Texture>(texture: T) => T;

/** Metres. The podium is the placement footprint; the tower steps slightly in width/depth upward while staying inside it. */
export const MUONG_THANH_TOWER = {
  podiumW: 15.5,
  podiumD: 30,
  podiumFloors: 6,
  /**
   * Four stacked shaft sections with subtle taper and horizontal offset to read the gentle bow/twist
   * while keeping every section strictly inside the 15.5 x 30 m podium footprint.
   */
  sections: [
    { w: 15.0, d: 27.4, rows: 10, offsetX: 0.0, offsetZ: -0.9 },
    { w: 14.5, d: 26.8, rows: 9, offsetX: 0.14, offsetZ: -0.6 },
    { w: 14.0, d: 26.0, rows: 12, offsetX: 0.22, offsetZ: -1.0 },
    { w: 13.4, d: 25.0, rows: 13, offsetX: 0.14, offsetZ: -1.35 },
  ],
  crownH: 8.8,
} as const;

export function muongThanhTowerHeight(): number {
  const { podiumFloors, sections, crownH } = MUONG_THANH_TOWER;
  return buildingHeight(podiumFloors) + sections.reduce((h, s) => h + s.rows * FLOOR_HEIGHT, 0) + crownH;
}

export interface MuongThanhTowerPlacement {
  x: number;
  z: number;
  /** Ground height. The facade faces local/world +Z (the coastal road); no yaw support. */
  y: number;
}

export interface MuongThanhTower {
  group: THREE.Group;
  /** Emissive materials the caller brightens at night (windows, sign, LED ribs/bands, crown, beacon). */
  litMats: THREE.MeshStandardMaterial[];
  colliders: ColliderAABB[];
}

// Facade tiles repeat in world metres: 8 bays x 12 floors gives varied floor lighting clusters without checkerboards.
const TOWER_TILE = { u: 32, v: 12 * FLOOR_HEIGHT };
const PODIUM_TILE = { u: 16, v: 6 * FLOOR_HEIGHT };

// Kinked diagonal cut along the ±X broad facade (normalized shaft height u in [0, 1]).
const SHAFT_TOTAL_ROWS = MUONG_THANH_TOWER.sections.reduce((acc, s) => acc + s.rows, 0);
const KINK_ROW = MUONG_THANH_TOWER.sections[0].rows + MUONG_THANH_TOWER.sections[1].rows;
const KINK_U = KINK_ROW / SHAFT_TOTAL_ROWS;

function sampleSplitSeam(u: number, offsetZ: number): { zFrontRib: number; zCutRib: number } {
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  if (u <= KINK_U) {
    const t = u / KINK_U;
    return {
      zFrontRib: offsetZ + lerp(10.6, 11.8, t),
      zCutRib: offsetZ + lerp(-1.4, -5.2, t),
    };
  }
  const t = (u - KINK_U) / (1 - KINK_U);
  return {
    zFrontRib: offsetZ + lerp(11.8, 9.2, t),
    zCutRib: offsetZ + lerp(-5.2, -1.2, t),
  };
}

function makeCanvas(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!, w, h);
  return canvas;
}

function toTexture(trackTex: TrackTex, canvas: HTMLCanvasElement, repeat: boolean) {
  const tex = trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Monolithic deep teal-blue curtain glass with thin spandrels, varied floor clusters, and night vertical LED accents. */
function towerGlassTextures(trackTex: TrackTex) {
  const bayW = 64;
  const floorH = 64;
  const cols = 8;
  const rows = 12;
  // Per-floor occupancy bands so some floors glow brightly while mechanical/quiet bands stay dark at night.
  const floorActivity = [0.12, 0.56, 0.42, 0.08, 0.62, 0.48, 0.16, 0.54, 0.36, 0.06, 0.58, 0.28];

  const draw = (night: boolean) =>
    makeCanvas(bayW * cols, floorH * rows, (ctx, w, h) => {
      const rand = seeded(177);
      ctx.fillStyle = night ? '#000000' : '#435d6b';
      ctx.fillRect(0, 0, w, h);

      for (let f = 0; f < rows; f++) {
        const occ = floorActivity[f % floorActivity.length];
        for (let b = 0; b < cols; b++) {
          const x = b * bayW;
          const y = f * floorH;
          const paneRoll = rand();
          const tint = rand();
          if (night) {
            if (paneRoll < occ) {
              const warm = tint < 0.72;
              ctx.fillStyle = warm ? (tint < 0.35 ? '#ffd485' : '#ffe6ad') : '#c4e3ff';
              ctx.fillRect(x + 4, y + 4, bayW - 8, floorH - 12);
              // Subtle curtain shading inside lit suites
              ctx.fillStyle = warm ? 'rgba(130, 82, 24, 0.28)' : 'rgba(42, 86, 130, 0.24)';
              ctx.fillRect(x + 4, y + 4, (bayW - 8) * (0.25 + tint * 0.3), floorH - 12);
            } else if (rand() < 0.22) {
              // Very faint cool moonlight glass hint on dark panes
              ctx.fillStyle = '#071c29';
              ctx.fillRect(x + 3, y + 3, bayW - 6, floorH - 10);
            }
          } else {
            const g = ctx.createLinearGradient(0, y, 0, y + floorH);
            g.addColorStop(0, `rgb(${16 + tint * 10}, ${74 + tint * 16}, ${96 + tint * 20})`);
            g.addColorStop(0.55, `rgb(${11 + tint * 8}, ${56 + tint * 12}, ${78 + tint * 14})`);
            g.addColorStop(1, `rgb(${7 + tint * 6}, ${40 + tint * 10}, ${60 + tint * 12})`);
            ctx.fillStyle = g;
            ctx.fillRect(x + 2, y + 2, bayW - 4, floorH - 8);

            // Crisp thin specular reflection streak near pane top + slim vertical mullion shadow
            ctx.fillStyle = 'rgba(205, 240, 255, 0.16)';
            ctx.fillRect(x + 2, y + 2, bayW - 4, 4);
            ctx.fillStyle = '#143342';
            ctx.fillRect(x, y, 2, floorH);
          }
        }
        // Thin horizontal spandrel line (~10% of floor height so glass dominates)
        if (!night) {
          ctx.fillStyle = '#536f7d';
          ctx.fillRect(0, f * floorH + floorH - 6, w, 6);
        }
      }

      // Staggered vertical white-cyan architectural LED strips on the glass wings at night
      if (night) {
        const bars = [
          { b: 1, fStart: 1, fCount: 4 },
          { b: 3, fStart: 5, fCount: 4 },
          { b: 5, fStart: 2, fCount: 5 },
          { b: 7, fStart: 7, fCount: 4 },
        ];
        for (const bar of bars) {
          const bx = bar.b * bayW - 3;
          const by = bar.fStart * floorH + 4;
          const bh = bar.fCount * floorH - 10;
          ctx.fillStyle = 'rgba(110, 215, 255, 0.42)';
          ctx.fillRect(bx - 3, by - 2, 13, bh + 4);
          ctx.fillStyle = '#d8f4ff';
          ctx.fillRect(bx, by, 7, bh);
        }
      }
    });

  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/** Pale horizontal louver bands with slim recessed glass slots; purple/magenta LED glow at night. */
function towerLouverTextures(trackTex: TrackTex) {
  const bayW = 64;
  const floorH = 64;
  const cols = 8;
  const rows = 12;

  const draw = (night: boolean) =>
    makeCanvas(bayW * cols, floorH * rows, (ctx, w, h) => {
      const rand = seeded(293);
      ctx.fillStyle = night ? '#000000' : '#0f2c3a';
      ctx.fillRect(0, 0, w, h);

      for (let f = 0; f < rows; f++) {
        const y = f * floorH;
        const ledShift = f / rows;
        if (night) {
          // Purple/pink architectural LED wash along each horizontal louver band
          const r = Math.round(188 + Math.sin(ledShift * Math.PI) * 58);
          const g = Math.round(72 + (1 - ledShift) * 44);
          const b = Math.round(224 - ledShift * 36);
          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.fillRect(0, y + floorH - 22, w, 14);
          ctx.fillStyle = 'rgba(255, 196, 245, 0.55)';
          ctx.fillRect(0, y + floorH - 20, w, 4);

          // Occasional warm suite peeking inside the slim recessed glass slot
          for (let bIdx = 0; bIdx < cols; bIdx++) {
            if (rand() < 0.24) {
              ctx.fillStyle = rand() < 0.7 ? '#ffd68c' : '#cde4ff';
              ctx.fillRect(bIdx * bayW + 6, y + 8, bayW - 12, floorH - 36);
            }
          }
        } else {
          // Dark recessed glass slot
          ctx.fillStyle = '#123344';
          ctx.fillRect(0, y + 4, w, floorH - 26);
          // Slim vertical mullions inside the shadow slot
          ctx.fillStyle = '#0a1f2b';
          for (let bIdx = 0; bIdx < cols; bIdx++) {
            ctx.fillRect(bIdx * bayW, y, 4, floorH);
          }
          // Prominent bright pale-white horizontal louver slab band
          ctx.fillStyle = '#e7ebee';
          ctx.fillRect(0, y + floorH - 24, w, 20);
          ctx.fillStyle = '#c5cdd2';
          ctx.fillRect(0, y + floorH - 4, w, 4);
        }
      }
    });

  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/** Sandy-beige stone podium with recessed multi-bay teal-blue glass windows and stone trim bands. */
function podiumFacadeTextures(trackTex: TrackTex) {
  const cols = 8;
  const rows = 6;
  const cellW = 64;
  const cellH = 64;

  const draw = (night: boolean) =>
    makeCanvas(cols * cellW, rows * cellH, (ctx, w, h) => {
      const rand = seeded(311);
      ctx.fillStyle = night ? '#000000' : '#d5b37c';
      ctx.fillRect(0, 0, w, h);

      for (let f = 0; f < rows; f++) {
        const y = f * cellH;
        const isGround = f === rows - 1;
        if (!night) {
          ctx.fillStyle = '#be9b63';
          ctx.fillRect(0, y, w, 5);
        }
        for (let b = 0; b < cols; b++) {
          const x = b * cellW;
          const winX = x + 10;
          const winY = y + (isGround ? 8 : 12);
          const winW = cellW - 20;
          const winH = isGround ? cellH - 12 : cellH - 22;
          const lit = rand() < (isGround ? 0.85 : 0.45);
          if (night) {
            if (lit) {
              ctx.fillStyle = isGround ? '#ffe09c' : '#ffd285';
              ctx.fillRect(winX, winY, winW, winH);
            }
          } else {
            ctx.fillStyle = '#1b4764';
            ctx.fillRect(winX, winY, winW, winH);
            // Center mullion & top sky reflection
            ctx.fillStyle = 'rgba(205, 238, 255, 0.22)';
            ctx.fillRect(winX, winY, winW, 6);
            ctx.fillStyle = '#8b734e';
            ctx.fillRect(winX + winW / 2 - 1, winY, 2, winH);
          }
        }
      }
    });

  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/** High-contrast fascia signboard ("MƯỜNG THANH ĐÀ NẴNG") for the slanted podium eave. */
function signTextures(trackTex: TrackTex) {
  const text = 'MƯỜNG THANH ĐÀ NẴNG';
  const draw = (night: boolean) =>
    makeCanvas(1024, 128, (ctx, w, h) => {
      if (night) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#d99a3e';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#ffe59c';
      } else {
        ctx.fillStyle = '#f6f0e0';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#8c6932';
        ctx.fillRect(0, 0, w, 7);
        ctx.fillRect(0, h - 7, w, 7);
        ctx.fillStyle = '#1b120a';
      }
      ctx.font = 'bold 68px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 2, w - 64);
    });

  return { day: toTexture(trackTex, draw(false), false), night: toTexture(trackTex, draw(true), false) };
}

/** Mullioned glass strip for the ground lobby entrance and rooftop skybar lounge. */
function glazedStripTextures(trackTex: TrackTex, bays: number, warmTint: string) {
  const bayW = 64;
  const h = 96;
  const draw = (night: boolean) =>
    makeCanvas(bays * bayW, h, (ctx, cw, ch) => {
      const rand = seeded(409);
      ctx.fillStyle = night ? '#000000' : '#133244';
      ctx.fillRect(0, 0, cw, ch);
      for (let i = 0; i < bays; i++) {
        const x = i * bayW;
        if (night) {
          if (rand() < 0.78) {
            ctx.fillStyle = warmTint;
            ctx.fillRect(x + 6, 8, bayW - 12, ch - 16);
          }
        } else {
          const g = ctx.createLinearGradient(0, 0, 0, ch);
          g.addColorStop(0, '#225975');
          g.addColorStop(1, '#103142');
          ctx.fillStyle = g;
          ctx.fillRect(x + 4, 6, bayW - 8, ch - 12);
          ctx.fillStyle = 'rgba(210, 240, 255, 0.2)';
          ctx.fillRect(x + 4, 6, bayW - 8, 8);
        }
      }
    });
  return { day: toTexture(trackTex, draw(false), true), night: toTexture(trackTex, draw(true), true) };
}

/** Box whose side-face UVs are in tile units, so a repeating facade texture keeps a constant metre scale. */
function tiledBox(w: number, h: number, d: number, tile: { u: number; v: number }, trackGeo: TrackGeo) {
  const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z; four vertices each.
  const faceWidth = [d, d, w, w, w, w];
  for (let face = 0; face < 6; face++) {
    if (face === 2 || face === 3) continue;
    for (let i = face * 4; i < face * 4 + 4; i++) {
      uv.setXY(i, (uv.getX(i) * faceWidth[face]) / tile.u, (uv.getY(i) * h) / tile.v);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Tapered quad strip placed flush outside a section's ±X wall to depict the pale horizontal-louvered half.
 * UVs are mapped directly in world metres so floor lines match the underlying glass curtain wall.
 */
function buildLouverStripGeometry(
  xPos: number,
  side: 1 | -1,
  y0: number,
  y1: number,
  zFront0: number,
  zCut0: number,
  zFront1: number,
  zCut1: number,
  shaftBaseY: number,
  trackGeo: TrackGeo,
) {
  const geo = trackGeo(new THREE.BufferGeometry());
  const positions = new Float32Array([
    xPos, y0, zCut0,
    xPos, y0, zFront0,
    xPos, y1, zFront1,
    xPos, y1, zCut1,
  ]);
  const normals = new Float32Array([
    side, 0, 0,
    side, 0, 0,
    side, 0, 0,
    side, 0, 0,
  ]);
  const uvs = new Float32Array([
    zCut0 / TOWER_TILE.u, (y0 - shaftBaseY) / TOWER_TILE.v,
    zFront0 / TOWER_TILE.u, (y0 - shaftBaseY) / TOWER_TILE.v,
    zFront1 / TOWER_TILE.u, (y1 - shaftBaseY) / TOWER_TILE.v,
    zCut1 / TOWER_TILE.u, (y1 - shaftBaseY) / TOWER_TILE.v,
  ]);
  const indices = side === 1 ? [0, 3, 2, 0, 2, 1] : [0, 2, 3, 0, 1, 2];
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Slanted penthouse prism in world (Z, Y) extruded along X. */
function buildSlantedPenthouseGeometry(w: number, d: number, lowH: number, highH: number, trackGeo: TrackGeo) {
  const shape = new THREE.Shape();
  const hd = d / 2;
  shape.moveTo(-hd, 0);
  shape.lineTo(hd, 0);
  shape.lineTo(hd, highH);
  shape.lineTo(-hd, lowH);
  shape.closePath();

  const geo = trackGeo(
    new THREE.ExtrudeGeometry(shape, {
      depth: w,
      bevelEnabled: false,
      steps: 1,
    }),
  );
  geo.translate(0, 0, -w / 2);
  // Rotate -90 deg about Y so shape +X maps to world +Z and extrude depth maps to world ±X.
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Stylized sweeping eagle-wing crest for the iconic Muong Thanh rooftop emblem. */
function buildWingCrownGeometry(span: number, height: number, thickness: number, trackGeo: TrackGeo) {
  const half = span / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half * 0.96, height * 0.92);
  shape.quadraticCurveTo(-half * 0.56, height * 0.18, -half * 0.14, height * 0.22);
  shape.lineTo(0, height * 0.58);
  shape.lineTo(half * 0.14, height * 0.22);
  shape.quadraticCurveTo(half * 0.56, height * 0.18, half * 0.96, height * 0.92);
  shape.quadraticCurveTo(half * 0.62, -0.04, 0, 0);
  shape.quadraticCurveTo(-half * 0.62, -0.04, -half * 0.96, height * 0.92);
  shape.closePath();

  const geo = trackGeo(
    new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.1,
      bevelSegments: 2,
      curveSegments: 16,
    }),
  );
  geo.translate(0, 0, -thickness / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildMuongThanhTower(
  placement: MuongThanhTowerPlacement,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  trackTex: TrackTex,
): MuongThanhTower {
  const { podiumW, podiumD, podiumFloors, sections, crownH } = MUONG_THANH_TOWER;
  const group = new THREE.Group();
  group.name = 'muong-thanh-tower';
  group.position.set(placement.x, placement.y, placement.z);
  const litMats: THREE.MeshStandardMaterial[] = [];

  const litMat = (day: THREE.Texture, night: THREE.Texture, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: day,
        emissiveMap: night,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
        roughness: 0.78,
        ...extra,
      }),
    );
    litMats.push(mat);
    return mat;
  };
  const plain = (color: string, roughness = 0.85, metalness = 0.05) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  const glowingSolid = (dayColor: string, emissiveColor: string, roughness = 0.35, metalness = 0.3) => {
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: dayColor,
        emissive: new THREE.Color(emissiveColor),
        emissiveIntensity: 0,
        roughness,
        metalness,
      }),
    );
    litMats.push(mat);
    return mat;
  };

  const podiumTex = podiumFacadeTextures(trackTex);
  const podiumSide = litMat(podiumTex.day, podiumTex.night, { roughness: 0.74 });
  const glassTex = towerGlassTextures(trackTex);
  const glassSide = litMat(glassTex.day, glassTex.night, { roughness: 0.26, metalness: 0.36 });
  const louverTex = towerLouverTextures(trackTex);
  const louverSide = litMat(louverTex.day, louverTex.night, { roughness: 0.62, metalness: 0.08 });

  const stoneBaseMat = plain('#8e7a5a', 0.88);
  const roofMat = plain('#8c785b', 0.82);
  const deckPoolMat = plain('#2a758c', 0.35, 0.15);
  const darkMetalMat = plain('#202a36', 0.42, 0.48);
  const cornerGlassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1a4c66', roughness: 0.18, metalness: 0.52 }),
  );
  // Crisp white-silver daylight ribs that glow bright white-cyan at night.
  const ribGlowMat = glowingSolid('#eef3f6', '#cbe4ff', 0.42, 0.22);

  // 1. TALLER PODIUM (6 floors + stone plinth + terrace deck + projecting canopy + slanted eave fascia sign)
  const podiumH = buildingHeight(podiumFloors);
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW + 0.3, 0.45, podiumD + 0.3)),
    stoneBaseMat,
  );
  plinth.position.y = 0.225;
  group.add(plinth);

  const podium = new THREE.Mesh(
    tiledBox(podiumW, podiumH, podiumD, PODIUM_TILE, trackGeo),
    [podiumSide, podiumSide, roofMat, roofMat, podiumSide, podiumSide],
  );
  podium.position.y = podiumH / 2;
  group.add(podium);

  // Tall glazed corner bay on the +X / +Z corner (matches reference photo's vertical atrium glass bay).
  const cornerBay = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.4, podiumH - 1.8, 3.6)),
    cornerGlassMat,
  );
  cornerBay.position.set(podiumW / 2 - 1.55, (podiumH - 1.8) / 2 + 0.45, podiumD / 2 - 1.65);
  group.add(cornerBay);

  // Terrace slab and subtle turquoise rooftop court surface near the front/rear apron.
  const terrace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW + 0.6, 0.5, podiumD + 0.6)),
    roofMat,
  );
  terrace.position.y = podiumH + 0.25;
  group.add(terrace);

  const deck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW - 2.4, 0.08, 2.2)),
    deckPoolMat,
  );
  deck.position.set(0, podiumH + 0.54, podiumD / 2 - 1.5);
  group.add(deck);

  // Lower porte-cochere entrance canopy projecting toward Võ Nguyên Giáp (+Z) with columns inside collider footprint.
  const lobbyCanopy = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW - 1.2, 0.38, 2.2)),
    darkMetalMat,
  );
  lobbyCanopy.position.set(0, 4.35, podiumD / 2 + 0.95);
  group.add(lobbyCanopy);

  const lobbyTex = glazedStripTextures(trackTex, 6, '#ffe09c');
  const lobbyDoorMat = litMat(lobbyTex.day, lobbyTex.night, { roughness: 0.24, metalness: 0.3 });
  const lobbyGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.2, 3.4, 0.14)),
    lobbyDoorMat,
  );
  lobbyGlass.position.set(0, 2.0, podiumD / 2 + 0.05);
  group.add(lobbyGlass);

  const colGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 4.25, 8));
  for (const sx of [-5.2, 5.2]) {
    const col = new THREE.Mesh(colGeo, stoneBaseMat);
    col.position.set(sx, 2.125, podiumD / 2 + 0.2);
    group.add(col);
  }

  // Projecting upper eave cornice with a slanted fascia facing street level (+Z) holding the high-contrast sign.
  const eaveOverhang = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW + 0.8, 0.35, 1.45)),
    darkMetalMat,
  );
  eaveOverhang.position.set(0, podiumH + 0.32, podiumD / 2 + 0.58);
  group.add(eaveOverhang);

  const fasciaTilt = -0.24; // tilts top forward / bottom back so fascia aims toward street viewers
  const fasciaBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(podiumW + 0.7, 2.1, 0.42)),
    stoneBaseMat,
  );
  fasciaBox.position.set(0, podiumH - 0.55, podiumD / 2 + 0.82);
  fasciaBox.rotation.x = fasciaTilt;
  group.add(fasciaBox);

  const signTex = signTextures(trackTex);
  const signMat = litMat(signTex.day, signTex.night, { roughness: 0.48, metalness: 0.05 });
  const sign = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(podiumW - 0.8, 1.8)), signMat);
  // Offset along fascia normal (0, -sin(tilt), cos(tilt)) so it sits flush on the slanted fascia without z-fighting.
  const normalOffset = 0.24;
  sign.position.set(
    0,
    podiumH - 0.55 - Math.sin(fasciaTilt) * normalOffset,
    podiumD / 2 + 0.82 + Math.cos(fasciaTilt) * normalOffset,
  );
  sign.rotation.x = fasciaTilt;
  group.add(sign);

  // 2. MAIN TOWER SHAFT (44 floors across 4 stepped/offset sections)
  const shaftBaseY = podiumH + 0.5;
  let y = shaftBaseY;
  let rowsDone = 0;

  for (const s of sections) {
    const h = s.rows * FLOOR_HEIGHT;
    const u0 = rowsDone / SHAFT_TOTAL_ROWS;
    const u1 = (rowsDone + s.rows) / SHAFT_TOTAL_ROWS;
    const seam0 = sampleSplitSeam(u0, s.offsetZ);
    const seam1 = sampleSplitSeam(u1, s.offsetZ);

    const body = new THREE.Mesh(
      tiledBox(s.w, h, s.d, TOWER_TILE, trackGeo),
      [glassSide, glassSide, roofMat, roofMat, glassSide, glassSide],
    );
    body.position.set(s.offsetX, y + h / 2, s.offsetZ);
    group.add(body);

    // Subtle horizontal collar trim where sections step in/offset
    const collar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(s.w + 0.18, 0.28, s.d + 0.18)),
      darkMetalMat,
    );
    collar.position.set(s.offsetX, y + 0.14, s.offsetZ);
    group.add(collar);

    // Both broad ±X sides: split louvered wedge + two bright kinked diagonal ribs
    for (const side of [-1, 1] as const) {
      const stripGeo = buildLouverStripGeometry(
        s.offsetX + side * (s.w / 2 + 0.05),
        side,
        y,
        y + h,
        seam0.zFrontRib,
        seam0.zCutRib,
        seam1.zFrontRib,
        seam1.zCutRib,
        shaftBaseY,
        trackGeo,
      );
      group.add(new THREE.Mesh(stripGeo, louverSide));

      // Diagonal ribs framing the louver/glass seam
      const ribPairs: Array<[number, number]> = [
        [seam0.zFrontRib, seam1.zFrontRib],
        [seam0.zCutRib, seam1.zCutRib],
      ];
      for (const [z0, z1] of ribPairs) {
        const dz = z1 - z0;
        const ribLen = Math.hypot(h, dz) + 0.2;
        const rib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, ribLen, 0.48)), ribGlowMat);
        rib.position.set(s.offsetX + side * (s.w / 2 + 0.11), y + h / 2, (z0 + z1) / 2);
        rib.rotation.x = Math.atan2(dz, h);
        group.add(rib);
      }
    }

    // Street-facing +Z and rear -Z framing vertical edge ribs (stepping gently with each offset section)
    for (const zSign of [-1, 1] as const) {
      for (const xSign of [-1, 1] as const) {
        const cornerRib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, h, 0.34)), ribGlowMat);
        cornerRib.position.set(
          s.offsetX + xSign * (s.w / 2 - 1.1),
          y + h / 2,
          s.offsetZ + zSign * (s.d / 2 + 0.12),
        );
        group.add(cornerRib);
      }
    }

    y += h;
    rowsDone += s.rows;
  }

  // 3. SLANTED TECHNICAL PENTHOUSE + MULLIONED SKYBAR BAND + WINGED CROWN + AVIATION BEACON
  const top = sections[sections.length - 1];
  const pentW = top.w * 0.94;
  const pentD = top.d * 0.94;
  const pentLowH = 1.6;
  const pentHighH = 5.4;

  const penthouse = new THREE.Mesh(
    buildSlantedPenthouseGeometry(pentW, pentD, pentLowH, pentHighH, trackGeo),
    darkMetalMat,
  );
  penthouse.position.set(top.offsetX, y, top.offsetZ);
  group.add(penthouse);

  // Mullioned warm skybar / lounge glass band sloped slightly to echo the slanted technical crown
  const skybarTex = glazedStripTextures(trackTex, 12, '#ffcf7d');
  const skybarMat = litMat(skybarTex.day, skybarTex.night, { roughness: 0.22, metalness: 0.32 });
  const skybarGeo = buildSlantedPenthouseGeometry(pentW + 0.18, pentD + 0.18, 1.05, 3.25, trackGeo);
  const sbPos = skybarGeo.attributes.position as THREE.BufferAttribute;
  const sbUv = skybarGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < sbPos.count; i++) {
    sbUv.setXY(i, (sbPos.getX(i) + sbPos.getZ(i)) / 14, Math.min(1, Math.max(0, sbPos.getY(i) / 3.25)));
  }
  sbUv.needsUpdate = true;
  const skybarBand = new THREE.Mesh(skybarGeo, skybarMat);
  skybarBand.position.set(top.offsetX, y + 0.25, top.offsetZ);
  group.add(skybarBand);

  // Thin cantilevered slanted roof visor overhanging the penthouse
  const visor = new THREE.Mesh(
    buildSlantedPenthouseGeometry(pentW + 1.2, pentD + 1.4, 0.42, 0.42, trackGeo),
    darkMetalMat,
  );
  visor.position.set(top.offsetX, y + (pentLowH + pentHighH) / 2, top.offsetZ);
  visor.rotation.x = -Math.atan2(pentHighH - pentLowH, pentD);
  group.add(visor);

  // Sculptural Muong Thanh golden-orange winged crest atop the penthouse
  const crownWingMat = glowingSolid('#e8cf95', '#ff9e2c', 0.28, 0.62);
  const crownPedestal = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(4.6, 1.1, 6.8)),
    darkMetalMat,
  );
  const crownBaseY = y + (pentLowH + pentHighH) / 2 + 0.6;
  crownPedestal.position.set(top.offsetX, crownBaseY, top.offsetZ);
  group.add(crownPedestal);

  const wingSpan = 12.6;
  const wingH = 4.2;
  const wingGeo = buildWingCrownGeometry(wingSpan, wingH, 1.05, trackGeo);
  const wing = new THREE.Mesh(wingGeo, crownWingMat);
  wing.position.set(top.offsetX, crownBaseY + 0.35, top.offsetZ);
  wing.rotation.y = Math.PI / 2;
  group.add(wing);

  // Red aviation beacon atop the central crown spire
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4a0c0a',
      emissive: new THREE.Color('#ff2f26'),
      emissiveIntensity: 0,
      roughness: 0.5,
    }),
  );
  litMats.push(beaconMat);
  const spireH = Math.max(1.2, y + crownH - (crownBaseY + 0.2));
  const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.19, spireH, 8)), darkMetalMat);
  spire.position.set(top.offsetX, crownBaseY + 0.2 + spireH / 2, top.offsetZ);
  group.add(spire);

  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.46, 8, 8)), beaconMat);
  beacon.position.set(top.offsetX, y + crownH + 0.3, top.offsetZ);
  group.add(beacon);

  const pad = 0.35;
  return {
    group,
    litMats,
    colliders: [
      {
        id: 'muong-thanh-tower',
        minX: placement.x - podiumW / 2 - pad,
        maxX: placement.x + podiumW / 2 + pad,
        minZ: placement.z - podiumD / 2 - pad,
        maxZ: placement.z + podiumD / 2 + pad,
        tag: 'building',
      },
    ],
  };
}
