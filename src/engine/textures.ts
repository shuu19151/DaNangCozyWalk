import * as THREE from 'three';
import {
  COASTAL_ROAD_MARKINGS_TEX_HEIGHT,
  COASTAL_YELLOW_STRIPE_PIXEL_HEIGHT,
  COASTAL_YELLOW_STRIPE_PIXEL_Y,
} from '../data/roadProfiles';
import { hash2 } from './math';
import { loadPngAsset } from './pngAsset';
import { createFoliageTextures } from './foliage/textures';

export function createPixelCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

export function makeCrispTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  return configureCrispTexture(new THREE.CanvasTexture(canvas), repeatX, repeatY, isColor);
}

function configureCrispTexture<T extends THREE.Texture>(
  tex: T, repeatX: number, repeatY: number, isColor = true,
): T {
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sets UVs from world X/Z so every mesh using `textures.sand` shows the same grain size.
 * Matches the playable sand plane (x -95.5..22.5, z -115..20), so seams line up.
 */
export function setSandWorldUVs(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + 95.5) / 118, (20 - pos.getZ(i)) / 135);
  }
  uv.needsUpdate = true;
}

export interface RoadTextureImages {
  asphalt?: HTMLImageElement;
  sidewalk?: HTMLImageElement;
  coastalMarkings?: HTMLImageElement;
}

export async function loadRoadTextureImages(): Promise<RoadTextureImages> {
  const root = `${import.meta.env.BASE_URL}assets/road/`;
  const [asphalt, sidewalk, coastalMarkings] = await Promise.all([
    loadPngAsset(root + 'asphalt.png'),
    loadPngAsset(root + 'sidewalk.png'),
    loadPngAsset(root + 'coastal-road-markings.png'),
  ]);
  return {
    asphalt: asphalt?.naturalWidth === 24 && asphalt.naturalHeight === 24 ? asphalt : undefined,
    sidewalk: sidewalk?.naturalWidth === 64 && sidewalk.naturalHeight === 64 ? sidewalk : undefined,
    coastalMarkings: coastalMarkings?.naturalWidth === 32 && coastalMarkings.naturalHeight === 32
      ? coastalMarkings : undefined,
  };
}

function createAsphaltTexture(image?: HTMLImageElement): THREE.Texture {
  if (image) return configureCrispTexture(new THREE.Texture(image), 2, 2);
  const asphalt = createPixelCanvas(24, 24);
  const asphaltShades = ['#3e444d', '#414750', '#444a53', '#474d56'];
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      asphalt.ctx.fillStyle = asphaltShades[Math.floor(hash2(x, y, 81) * asphaltShades.length)];
      asphalt.ctx.fillRect(x, y, 1, 1);
    }
  }
  return makeCrispTexture(asphalt.canvas, 2, 2);
}

function createCoastalRoadMarkingTexture(image?: HTMLImageElement): THREE.Texture {
  if (image) return configureCrispTexture(new THREE.Texture(image), 28, 1);

  // One 2-lane carriageway tile (width X = 32 repeated along road, depth V = 32 across road)
  const { canvas, ctx } = createPixelCanvas(32, COASTAL_ROAD_MARKINGS_TEX_HEIGHT);
  // Crisp white dashed lane divider down the middle
  ctx.fillStyle = '#eef2f5';
  ctx.fillRect(4, 15, 12, 2);
  ctx.fillRect(22, 15, 8, 2);

  // Crisp yellow center-edge line along median side (top edge) and white shoulder stripe (bottom)
  ctx.fillStyle = '#f2c144';
  ctx.fillRect(0, COASTAL_YELLOW_STRIPE_PIXEL_Y, 32, COASTAL_YELLOW_STRIPE_PIXEL_HEIGHT);
  ctx.fillStyle = '#d8dee6';
  ctx.fillRect(0, 29, 32, 1);

  return makeCrispTexture(canvas, 28, 1);
}

function createSidewalkCanvas(): HTMLCanvasElement {

  // Larger, low-contrast limestone paver pattern with mipmaps to eliminate distant moiré.
  const { canvas, ctx } = createPixelCanvas(64, 64);
  ctx.fillStyle = '#b6b0a5';
  ctx.fillRect(0, 0, 64, 64);

  const tones = ['#cbc5ba', '#c6c0b5', '#cfc9be', '#c3bdb2'];
  const rows = 2;
  const cols = 2;
  const cellW = 64 / cols;
  const cellH = 64 / rows;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 1 ? cellW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const px = c * cellW + offset;
      const py = r * cellH;
      const tone = tones[(r * 3 + c + 4) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(px + 1, py + 1, cellW - 2, cellH - 2);
      // Very subtle bevel highlight along top edge
      ctx.fillStyle = 'rgba(255, 252, 246, 0.14)';
      ctx.fillRect(px + 1, py + 1, cellW - 2, 1);
      // Very subtle lower edge shade
      ctx.fillStyle = 'rgba(72, 66, 58, 0.08)';
      ctx.fillRect(px + 1, py + cellH - 2, cellW - 2, 1);
    }
  }

  // Gentle micro-grain so large slabs feel like matte stone without high-contrast noise
  for (let y = 0; y < 64; y += 2) {
    for (let x = 0; x < 64; x += 2) {
      const h = (Math.imul(x + 17, 374761393) ^ Math.imul(y + 31, 668265263)) >>> 0;
      if ((h & 7) === 0) {
        ctx.fillStyle = (h & 8) === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(60,55,48,0.035)';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  return canvas;
}

function createSidewalkTexture(image?: HTMLImageElement): THREE.Texture {
  const tex = image ? new THREE.Texture(image) : new THREE.CanvasTexture(createSidewalkCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextureSet {
  sand: THREE.CanvasTexture;
  promenadeTile: THREE.CanvasTexture;
  plazaStone: THREE.CanvasTexture;
  asphaltGrain: THREE.Texture;
  sidewalkPavers: THREE.Texture;
  coastalRoadMarkings: THREE.Texture;
  grassTile: THREE.CanvasTexture;
  grassTuft: THREE.CanvasTexture;
  grassWildflower: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  terracottaRoof: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  windowShutter: THREE.CanvasTexture;
  palmBark: THREE.CanvasTexture;
  palmLeaf: THREE.CanvasTexture;
  palmFrond: THREE.CanvasTexture;
  shrubLeaf: THREE.CanvasTexture;
  shrubBlossom: THREE.CanvasTexture;
  shrubDome: THREE.CanvasTexture;
  shrubSprout: THREE.CanvasTexture;
  awningStripe: THREE.CanvasTexture;
  umbrellaStripe: THREE.CanvasTexture;
  basketWeave: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  particleCircle: THREE.CanvasTexture;
  leafParticle: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(roadImages: RoadTextureImages = {}): ProceduralTextureSet {
  // 1. Rich warm golden Mỹ Khê sand (not washed out!)
  const sandC = createPixelCanvas(32, 32);
  const sandPalette = ['#d8b878', '#cfb06e', '#c5a361', '#e2c58a', '#b89454'];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const r = hash2(x, y, 11);
      const wave = Math.sin((x + y * 0.5) * 0.45) * 0.12;
      const v = r + wave;
      let col = sandPalette[1];
      if (v > 0.92) col = sandPalette[3];
      else if (v > 0.65) col = sandPalette[0];
      else if (v < 0.18) col = sandPalette[4];
      else if (v < 0.38) col = sandPalette[2];
      sandC.ctx.fillStyle = col;
      sandC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const sand = makeCrispTexture(sandC.canvas, 28, 16);

  // 2. Promenade stone pavers with mortar & warm edge highlights
  const promC = createPixelCanvas(32, 32);
  promC.ctx.fillStyle = '#857766';
  promC.ctx.fillRect(0, 0, 32, 32);
  const stoneColors = ['#baa992', '#b09e87', '#a6947c', '#c3b29b'];
  for (let row = 0; row < 4; row++) {
    const y0 = row * 8;
    const offset = (row % 2) * 8;
    for (let col = -1; col < 3; col++) {
      const x0 = col * 16 + offset;
      const tone = stoneColors[(row * 3 + col + 4) % stoneColors.length];
      promC.ctx.fillStyle = tone;
      promC.ctx.fillRect(x0 + 1, y0 + 1, 14, 6);
      promC.ctx.fillStyle = '#cfbfa8';
      promC.ctx.fillRect(x0 + 1, y0 + 1, 14, 1);
      for (let sx = 0; sx < 14; sx += 3) {
        if (hash2(x0 + sx, y0 + 3, 29) > 0.62) {
          promC.ctx.fillStyle = '#96856f';
          promC.ctx.fillRect(x0 + 1 + sx, y0 + 3, 1, 1);
        }
      }
    }
  }
  const promenadeTile = makeCrispTexture(promC.canvas, 30, 5);

  const plaza = createPixelCanvas(32, 32);
  const roseStone = ['#ce8d80', '#d49b8e', '#c6867b', '#dba89a'];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const col = Math.floor(x / 8);
      const row = Math.floor(y / 8);
      const pale = ((row + col) % 2 === 0 ? x % 8 : 7 - x % 8) < y % 8;
      plaza.ctx.fillStyle = x % 8 === 0 || y % 8 === 0 ? '#b48f85'
        : pale ? '#ead6c7' : roseStone[Math.floor(hash2(x, y, 57) * roseStone.length)];
      plaza.ctx.fillRect(x, y, 1, 1);
    }
  }
  const plazaStone = makeCrispTexture(plaza.canvas, 12, 4);

  const asphaltGrain = createAsphaltTexture(roadImages.asphalt);
  const sidewalkPavers = createSidewalkTexture(roadImages.sidewalk);
  const coastalRoadMarkings = createCoastalRoadMarkingTexture(roadImages.coastalMarkings);

  // 4. Plaster wall with subtle brick speckle & base trim
  const wallC = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (y >= 14) {
        wallC.ctx.fillStyle = '#cfc4b1';
      } else {
        const r = hash2(x, y, 88);
        wallC.ctx.fillStyle = r > 0.75 ? '#f5efe2' : r > 0.28 ? '#eae1ce' : '#ded2bd';
      }
      wallC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const plasterWall = makeCrispTexture(wallC.canvas, 2, 1);

  // 5. Detailed Vietnamese terracotta / coastal tile roof (16x16)
  const roofC = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const row = Math.floor(y / 4);
      const isEdge = y % 4 === 3;
      const ridge = (x + (row % 2) * 2) % 4 === 0;
      const highlight = (x + (row % 2) * 2) % 4 === 2 && y % 4 === 1;
      if (isEdge) {
        roofC.ctx.fillStyle = '#752f1b';
      } else if (ridge) {
        roofC.ctx.fillStyle = '#994025';
      } else if (highlight) {
        roofC.ctx.fillStyle = '#d46c44';
      } else {
        roofC.ctx.fillStyle = hash2(x, y, 61) > 0.5 ? '#b84f2d' : '#a94524';
      }
      roofC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const terracottaRoof = makeCrispTexture(roofC.canvas, 3, 2);

  // 6. Warm wood plank with distinct grain & knots (16x16)
  const woodC = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    const seam = y % 4 === 0;
    for (let x = 0; x < 16; x++) {
      if (seam) {
        woodC.ctx.fillStyle = '#4e2e19';
      } else {
        const grain = hash2(Math.floor(x / 2), y, 71);
        woodC.ctx.fillStyle = grain > 0.65 ? '#9c663e' : grain > 0.25 ? '#84522f' : '#6f4224';
      }
      woodC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const woodPlank = makeCrispTexture(woodC.canvas, 2, 2);

  // 7. Pixel-art wooden window shutter texture (16x16)
  const shutC = createPixelCanvas(16, 16);
  shutC.ctx.fillStyle = '#3a574a';
  shutC.ctx.fillRect(0, 0, 16, 16);
  // Frame border
  shutC.ctx.strokeStyle = '#253930';
  shutC.ctx.lineWidth = 2;
  shutC.ctx.strokeRect(1, 1, 14, 14);
  for (let y = 3; y < 13; y += 2) {
    shutC.ctx.fillStyle = '#4d7362';
    shutC.ctx.fillRect(3, y, 10, 1);
    shutC.ctx.fillStyle = '#2a4136';
    shutC.ctx.fillRect(3, y + 1, 10, 1);
  }
  const windowShutter = makeCrispTexture(shutC.canvas, 1, 1);

  // 8. Procedural HD-2D foliage textures (bark, alpha frond, shrub cards, rounded dome, sprout & unified grass)
  const foliageTextures = createFoliageTextures();
  const {
    palmBark,
    palmFrond,
    shrubLeaf,
    shrubBlossom,
    shrubDome,
    shrubSprout,
    grassTile,
    grassTuft,
    grassWildflower,
  } = foliageTextures;

  // 9. Palm leaf pixel texture (16x16)
  const leafC = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const spine = y === 7 || y === 8;
      leafC.ctx.fillStyle = spine
        ? '#6c9d3a'
        : hash2(x, y, 105) > 0.45
          ? '#438230'
          : '#346b24';
      leafC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const palmLeaf = makeCrispTexture(leafC.canvas, 1, 1);

  // 10. Striped cafe awning (16x16)
  const awnC = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const stripe = Math.floor(x / 4) % 2 === 0;
      awnC.ctx.fillStyle = stripe ? '#f2e8d2' : '#c95034';
      if (y >= 14) awnC.ctx.fillStyle = stripe ? '#d4c6a8' : '#9c3620';
      awnC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const awningStripe = makeCrispTexture(awnC.canvas, 3, 1);

  // 11. Beach umbrella stripes (16x16)
  const umbC = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const stripe = Math.floor(x / 4) % 2 === 0;
      umbC.ctx.fillStyle = stripe ? '#f2ead9' : '#267da8';
      umbC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const umbrellaStripe = makeCrispTexture(umbC.canvas, 2, 1);

  // 12. Woven bamboo basket boat (thuyền thúng) texture (16x16)
  const weaveC = createPixelCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const checker = ((Math.floor(x / 2) + Math.floor(y / 2)) % 2) === 0;
      const darkRim = y < 2;
      weaveC.ctx.fillStyle = darkRim
        ? '#332418'
        : checker
          ? '#ae8048'
          : '#8d6433';
      weaveC.ctx.fillRect(x, y, 1, 1);
    }
  }
  const basketWeave = makeCrispTexture(weaveC.canvas, 4, 2);

  // 13. Soft radial contact shadow / AO blob (32x32)
  const shadowC = createPixelCanvas(32, 32);
  const grad = shadowC.ctx.createRadialGradient(16, 16, 2, 16, 16, 15);
  grad.addColorStop(0, 'rgba(10, 14, 26, 0.82)');
  grad.addColorStop(0.52, 'rgba(10, 14, 26, 0.42)');
  grad.addColorStop(1, 'rgba(10, 14, 26, 0)');
  shadowC.ctx.fillStyle = grad;
  shadowC.ctx.fillRect(0, 0, 32, 32);
  const contactShadow = new THREE.CanvasTexture(shadowC.canvas);
  contactShadow.minFilter = THREE.LinearFilter;
  contactShadow.magFilter = THREE.LinearFilter;
  contactShadow.generateMipmaps = false;

  // 14. Crisp pixel dust mote (8x8)
  const dustC = createPixelCanvas(8, 8);
  dustC.ctx.fillStyle = 'rgba(255, 240, 188, 0.9)';
  dustC.ctx.fillRect(3, 2, 2, 4);
  dustC.ctx.fillRect(2, 3, 4, 2);
  const particleCircle = makeCrispTexture(dustC.canvas, 1, 1);

  // 15. Pixel falling leaf (8x8)
  const fallLeafC = createPixelCanvas(8, 8);
  fallLeafC.ctx.fillStyle = '#659838';
  fallLeafC.ctx.fillRect(2, 1, 4, 2);
  fallLeafC.ctx.fillRect(1, 2, 5, 3);
  fallLeafC.ctx.fillStyle = '#8ec050';
  fallLeafC.ctx.fillRect(2, 2, 3, 2);
  fallLeafC.ctx.fillStyle = '#4e7728';
  fallLeafC.ctx.fillRect(5, 4, 2, 2);
  const leafParticle = makeCrispTexture(fallLeafC.canvas, 1, 1);

  const allTextures = [
    sand,
    promenadeTile,
    plazaStone,
    asphaltGrain,
    sidewalkPavers,
    coastalRoadMarkings,
    grassTile,
    grassTuft,
    grassWildflower,
    plasterWall,
    terracottaRoof,
    woodPlank,
    windowShutter,
    palmBark,
    palmLeaf,
    palmFrond,
    shrubLeaf,
    shrubBlossom,
    shrubDome,
    shrubSprout,
    awningStripe,
    umbrellaStripe,
    basketWeave,
    contactShadow,
    particleCircle,
    leafParticle,
  ];

  return {
    sand,
    promenadeTile,
    plazaStone,
    asphaltGrain,
    sidewalkPavers,
    coastalRoadMarkings,
    grassTile,
    grassTuft,
    grassWildflower,
    plasterWall,
    terracottaRoof,
    woodPlank,
    windowShutter,
    palmBark,
    palmLeaf,
    palmFrond,
    shrubLeaf,
    shrubBlossom,
    shrubDome,
    shrubSprout,
    awningStripe,
    umbrellaStripe,
    basketWeave,
    contactShadow,
    particleCircle,
    leafParticle,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
