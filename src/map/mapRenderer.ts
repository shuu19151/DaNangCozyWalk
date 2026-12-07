import { getStaticBoxSourceBounds } from '../engine/mergeStatic';
import * as THREE from 'three';
import { EAST_SEA_PARK } from '../data/eastSeaPark';
import {
  latLngToWorldXZ,
  MAP_PIXEL_HEIGHT,
  MAP_PIXEL_WIDTH,
  NGO_QUYEN_CROSSING_LONGITUDE,
  SON_TRA_COAST_GPS,
  WORLD_MAP_BOUNDS,
  WORLD_SPAN_X,
  WORLD_SPAN_Z,
} from '../data/mapRegions';
import { mapToWorld, worldToMap } from '../data/worldMap';
import { getBayCurveOffsetZ } from '../engine/bayCurve';
import type { RegionDefinition } from '../types/game';

export interface BakedWorldMap {
  regionId: string;
  canvas: HTMLCanvasElement;
  dataUrl: string;
  width: number;
  height: number;
}

const mapCache = new Map<string, BakedWorldMap>();

export function invalidateMapCache(regionId?: string): void {
  if (regionId) {
    mapCache.delete(regionId);
  } else {
    mapCache.clear();
  }
}

export function getCachedWorldMap(regionId: string): BakedWorldMap | null {
  return mapCache.get(regionId) ?? null;
}

/** Converts world (x=North, z=East) to low-res map pixel coordinates [0..W, 0..H]. */
function wxToPy(x: number): number {
  return ((WORLD_MAP_BOUNDS.maxX - x) / WORLD_SPAN_X) * MAP_PIXEL_HEIGHT;
}

function wzToPx(z: number): number {
  return ((z - WORLD_MAP_BOUNDS.minZ) / WORLD_SPAN_Z) * MAP_PIXEL_WIDTH;
}

function traceWorldPolygon(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(Math.round(wzToPx(pts[0][1])), Math.round(wxToPy(pts[0][0])));
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(Math.round(wzToPx(pts[i][1])), Math.round(wxToPy(pts[i][0])));
  }
  ctx.closePath();
}

function traceWorldPolyline(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(wzToPx(pts[0][1]), wxToPy(pts[0][0]));
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(wzToPx(pts[i][1]), wxToPy(pts[i][0]));
  }
}

// Flat unlit map palette used when swapping scene meshes during the orthographic capture pass
const MAP_PALETTE = {
  waterShallow: 0x62b4bf,
  waterMid: 0x3b8ea2,
  waterDeep: 0x266c85,
  sand: 0xe6d3a7,
  promenade: 0xdccaa4,
  plaza: 0xdfb8a2,
  road: 0xcab690,
  grass: 0x82a96b,
  foliage: 0x4c7e49,
  mountain: 0x3b6845,
  buildingWarm: 0xd99b72,
  buildingCool: 0x7b9fb0,
  buildingCream: 0xe4d2b2,
  buildingRoof: 0xc87058,
  defaultLand: 0xd6c7a1,
} as const;

function isObscuringMap(box: THREE.Box3): boolean {
  const width = box.max.x - box.min.x;
  const height = box.max.y - box.min.y;
  const depth = box.max.z - box.min.z;
  return box.min.y > 26 || (Math.min(width, depth) < 0.35 && height > 3.5);
}

function classifyMeshColor(
  mesh: THREE.Mesh,
  worldBox: THREE.Box3,
  shoreZ: number,
): number {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const name = (mesh.name || '').toLowerCase();
  const cx = (worldBox.min.x + worldBox.max.x) * 0.5;
  const cz = (worldBox.min.z + worldBox.max.z) * 0.5;
  const h = worldBox.max.y - worldBox.min.y;
  const bayShore = shoreZ + getBayCurveOffsetZ(cx);

  if (name.includes('water') || name.includes('sea') || name.includes('ocean')) {
    if (cz > bayShore + 42) return MAP_PALETTE.waterDeep;
    if (cz > bayShore + 16) return MAP_PALETTE.waterMid;
    return MAP_PALETTE.waterShallow;
  }

  let r = 0.7;
  let g = 0.7;
  let b = 0.6;
  if (mat && 'color' in mat && mat.color instanceof THREE.Color) {
    r = mat.color.r;
    g = mat.color.g;
    b = mat.color.b;
  }

  if (g > r * 1.12 && g > b * 1.08) {
    if (h > 6 || cx > 48 || cx < -72) return MAP_PALETTE.mountain;
    if (h > 1.2) return MAP_PALETTE.foliage;
    return MAP_PALETTE.grass;
  }

  if (cz > bayShore + 2 && h < 1.2 && b >= r * 1.05) {
    if (cz > bayShore + 42) return MAP_PALETTE.waterDeep;
    if (cz > bayShore + 16) return MAP_PALETTE.waterMid;
    return MAP_PALETTE.waterShallow;
  }

  if (h >= 2.0) {
    if (b > r * 1.08) return MAP_PALETTE.buildingCool;
    if (r > b * 1.28 && g < r * 0.8) return MAP_PALETTE.buildingRoof;
    if (r > b * 1.15) return MAP_PALETTE.buildingWarm;
    return MAP_PALETTE.buildingCream;
  }

  if (cz >= bayShore - 14 && cz <= bayShore + 2) return MAP_PALETTE.sand;
  if (cz >= -16 && cz <= -5 && Math.abs(cx) <= 18) return MAP_PALETTE.plaza;
  if (cz >= -28 && cz < -15) return MAP_PALETTE.road;
  return MAP_PALETTE.defaultLand;
}

/**
 * Renders the live 3D worldRoot once through a top-down OrthographicCamera into an offscreen
 * WebGLRenderTarget (2x oversampled), temporarily swapping meshes to flat unlit map materials,
 * and returns a crisp 1-px-per-tile downscaled canvas.
 */
function captureOrthographicPass(
  renderer: THREE.WebGLRenderer,
  worldRoot: THREE.Object3D,
  shoreZ: number,
): HTMLCanvasElement | null {
  const capW = MAP_PIXEL_WIDTH * 2;
  const capH = MAP_PIXEL_HEIGHT * 2;

  const renderTarget = new THREE.WebGLRenderTarget(capW, capH, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const cx = (WORLD_MAP_BOUNDS.minX + WORLD_MAP_BOUNDS.maxX) * 0.5;
  const cz = (WORLD_MAP_BOUNDS.minZ + WORLD_MAP_BOUNDS.maxZ) * 0.5;
  const ortho = new THREE.OrthographicCamera(
    -WORLD_SPAN_Z / 2,
    WORLD_SPAN_Z / 2,
    WORLD_SPAN_X / 2,
    -WORLD_SPAN_X / 2,
    1,
    460,
  );
  ortho.up.set(1, 0, 0);
  ortho.position.set(cx, 220, cz);
  ortho.lookAt(cx, 0, cz);
  ortho.updateMatrixWorld(true);

  const flatMaterials = new Map<number, THREE.MeshBasicMaterial>();
  const hiddenBoxMaterial = new THREE.MeshBasicMaterial({ visible: false });
  const getFlatMat = (hex: number) => {
    let m = flatMaterials.get(hex);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide });
      flatMaterials.set(hex, m);
    }
    return m;
  };

  const savedVisibility: Array<{ obj: THREE.Object3D; visible: boolean }> = [];
  const savedMaterials: Array<{ mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }> = [];
  const tmpBox = new THREE.Box3();

  const captureScene = new THREE.Scene();
  const originalParent = worldRoot.parent;

  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();

  try {
    worldRoot.updateMatrixWorld(true);
    worldRoot.traverse((obj) => {
      if (!obj.visible) return;
      if (obj instanceof THREE.Line || obj instanceof THREE.Points || obj instanceof THREE.Sprite) {
        savedVisibility.push({ obj, visible: obj.visible });
        obj.visible = false;
        return;
      }
      if (obj instanceof THREE.Mesh) {
        const geo = obj.geometry;
        if (geo instanceof THREE.SphereGeometry && (geo.parameters?.radius ?? 0) > 40) {
          savedVisibility.push({ obj, visible: obj.visible });
          obj.visible = false;
          return;
        }
        const sourceBounds = getStaticBoxSourceBounds(geo);
        if (sourceBounds) {
          savedMaterials.push({ mesh: obj, material: obj.material });
          obj.material = sourceBounds.map((bounds) => {
            tmpBox.copy(bounds).applyMatrix4(obj.matrixWorld);
            return isObscuringMap(tmpBox) ? hiddenBoxMaterial : getFlatMat(classifyMeshColor(obj, tmpBox, shoreZ));
          });
          return;
        }
        tmpBox.setFromObject(obj);
        if (isObscuringMap(tmpBox)) {
          savedVisibility.push({ obj, visible: obj.visible });
          obj.visible = false;
          return;
        }
        savedMaterials.push({ mesh: obj, material: obj.material });
        obj.material = getFlatMat(classifyMeshColor(obj, tmpBox, shoreZ));
      }
    });

    captureScene.add(worldRoot);
    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(captureScene, ortho);

    const pixels = new Uint8Array(capW * capH * 4);
    renderer.readRenderTargetPixels(renderTarget, 0, 0, capW, capH, pixels);

    const hiCanvas = document.createElement('canvas');
    hiCanvas.width = capW;
    hiCanvas.height = capH;
    const hiCtx = hiCanvas.getContext('2d');
    if (!hiCtx) return null;
    const hiImg = hiCtx.createImageData(capW, capH);
    const dst = hiImg.data;
    const rowBytes = capW * 4;
    for (let y = 0; y < capH; y++) {
      const srcOffset = (capH - 1 - y) * rowBytes;
      dst.set(pixels.subarray(srcOffset, srcOffset + rowBytes), y * rowBytes);
    }
    hiCtx.putImageData(hiImg, 0, 0);

    const loCanvas = document.createElement('canvas');
    loCanvas.width = MAP_PIXEL_WIDTH;
    loCanvas.height = MAP_PIXEL_HEIGHT;
    const loCtx = loCanvas.getContext('2d');
    if (!loCtx) return null;
    loCtx.imageSmoothingEnabled = false;
    loCtx.drawImage(hiCanvas, 0, 0, MAP_PIXEL_WIDTH, MAP_PIXEL_HEIGHT);
    return loCanvas;
  } catch {
    return null;
  } finally {
    if (originalParent) {
      originalParent.add(worldRoot);
    }
    for (let i = 0; i < savedMaterials.length; i++) {
      savedMaterials[i].mesh.material = savedMaterials[i].material;
    }
    for (let i = 0; i < savedVisibility.length; i++) {
      savedVisibility[i].obj.visible = savedVisibility[i].visible;
    }
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderTarget.dispose();
    hiddenBoxMaterial.dispose();
    flatMaterials.forEach((m) => m.dispose());
  }
}

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

// Real GPS-derived mainland polygons of Da Nang
const WEST_BANK_HAI_CHAU: ReadonlyArray<readonly [number, number]> = [
  [-105, -150], // SW corner off-map
  latLngToWorldXZ(16.071, 108.190), // Thanh Khê bay curve (Nguyễn Tất Thành)
  latLngToWorldXZ(16.072, 108.202),
  latLngToWorldXZ(16.075, 108.210), // Phú Gia shore
  latLngToWorldXZ(16.082, 108.215),
  latLngToWorldXZ(16.091, 108.218), // Thuận Phước west pier
  latLngToWorldXZ(16.097, 108.217),
  latLngToWorldXZ(16.096, 108.221), // Hàn River mouth west bank
  latLngToWorldXZ(16.087, 108.222),
  latLngToWorldXZ(16.079, 108.224),
  latLngToWorldXZ(16.072, 108.224), // Cầu Sông Hàn west
  latLngToWorldXZ(16.061, 108.225), // Cầu Rồng west
  latLngToWorldXZ(16.050, 108.226), // Cầu Trần Thị Lý west
  latLngToWorldXZ(16.038, 108.228),
  [-105, -54], // SE off-map edge of west bank
];

function buildEastBankPolygon(shoreZ: number): ReadonlyArray<readonly [number, number]> {
  return [
    [-105, -44], // SW off-map (east bank of Hàn River)
    latLngToWorldXZ(16.038, 108.232),
    latLngToWorldXZ(16.050, 108.231), // Cầu Trần Thị Lý east
    latLngToWorldXZ(16.061, 108.230), // Cầu Rồng east
    latLngToWorldXZ(16.072, 108.229), // Cầu Sông Hàn east
    latLngToWorldXZ(16.082, 108.228),
    latLngToWorldXZ(16.091, 108.227),
    latLngToWorldXZ(16.096, 108.226), // Thuận Phước east approach
    latLngToWorldXZ(16.099, 108.229),
    // Bến Cá Thọ Quang (distinct harbor bay indent on west side of Sơn Trà neck)
    latLngToWorldXZ(16.093, 108.234),
    latLngToWorldXZ(16.095, 108.238),
    latLngToWorldXZ(16.102, 108.234),
    latLngToWorldXZ(16.106, 108.237), // Meets Sơn Trà isthmus (QL14B)
    latLngToWorldXZ(16.101, 108.252), // Mân Thái northern bay start
    latLngToWorldXZ(16.094, 108.250),
    latLngToWorldXZ(16.086, 108.248),
    [36, shoreZ + 3],
    [24, shoreZ], // Exact 3D playable My Khe shoreline starts here
    [0, shoreZ], // East Sea Park beach
    [-36, shoreZ], // My Khe Beach
    [-60, shoreZ],
    [-80, shoreZ + 4], // Slight natural southeast drift toward Ngũ Hành Sơn
    [-105, shoreZ + 11],
  ];
}

function drawHatchedForest(
  ctx: CanvasRenderingContext2D,
  points: ReadonlyArray<readonly [number, number]>,
  baseColor: string,
  shadeColor: string,
  ridgeColor: string,
  hatchColor: string,
): void {
  if (points.length < 3) return;
  ctx.save();
  traceWorldPolygon(ctx, points);
  ctx.fillStyle = baseColor;
  ctx.fill();
  ctx.clip();

  let minX = MAP_PIXEL_WIDTH;
  let maxX = 0;
  let minY = MAP_PIXEL_HEIGHT;
  let maxY = 0;
  for (const [wx, wz] of points) {
    const px = wzToPx(wz);
    const py = wxToPy(wx);
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }

  // Southeast shaded relief (warm sunlight from northwest)
  const midY = (minY + maxY) * 0.52;
  ctx.fillStyle = shadeColor;
  ctx.fillRect(Math.floor(minX), Math.floor(midY), Math.ceil(maxX - minX + 2), Math.ceil(maxY - midY + 2));

  // Hand-drawn diagonal pixel-art cartographic hatching across forested slopes
  ctx.fillStyle = hatchColor;
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    for (let x = Math.floor(minX); x <= Math.ceil(maxX); x++) {
      if ((x + y) % 5 === 0 && (y > midY - 6 || (x - y + 512) % 3 === 0)) {
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Sunlit forest canopy speckle on upper slopes
  ctx.fillStyle = ridgeColor;
  for (let y = Math.floor(minY); y <= Math.floor(midY + 2); y += 2) {
    for (let x = Math.floor(minX); x <= Math.ceil(maxX); x += 3) {
      if (((x * 19 + y * 31) ^ (x * 7)) % 7 === 0) {
        ctx.fillRect(x, y, 2, 1);
      }
    }
  }
  ctx.restore();

  // Crisp coastal ink edge
  ctx.save();
  traceWorldPolygon(ctx, points);
  ctx.strokeStyle = '#25422d';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawDashedRoad(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  width: number,
  fill: string,
  curb: string,
  centerDash?: string,
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  traceWorldPolyline(ctx, pts);
  ctx.strokeStyle = curb;
  ctx.lineWidth = width + 2;
  ctx.stroke();

  traceWorldPolyline(ctx, pts);
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.stroke();

  if (centerDash) {
    traceWorldPolyline(ctx, pts);
    ctx.strokeStyle = centerDash;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/**
 * Generates (or returns cached) a crisp low-res hand-drawn pixel-art map matching
 * real Da Nang geography (Da Nang Bay, full Sơn Trà peninsula to Mũi Nghê, Bến Cá
 * Thọ Quang, Hàn River & 4 bridges, Hải Châu, and My Khe Beach) combined with a live
 * top-down orthographic capture of the active 3D region.
 */
export function renderWorldMap(
  renderer: THREE.WebGLRenderer,
  worldRoot: THREE.Object3D,
  region: RegionDefinition,
): BakedWorldMap {
  const existing = mapCache.get(region.id);
  if (existing) return existing;

  const W = MAP_PIXEL_WIDTH; // 380
  const H = MAP_PIXEL_HEIGHT; // 280
  const shoreZ = region.bounds.shoreZ;

  // 1. Capture live 3D scene via top-down OrthographicCamera
  const orthoCanvas = captureOrthographicPass(renderer, worldRoot, shoreZ);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 2. Deep ocean base (covers East Sea + Da Nang Bay to the northwest + sea north of Sơn Trà)
  ctx.fillStyle = '#256782';
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal pixel wave glints across open water
  for (let py = 6; py < H - 6; py += 11) {
    for (let k = 0; k < 5; k++) {
      const gx = ((py * 43 + k * 79) % (W - 16)) + 6;
      ctx.fillStyle = k % 2 === 0 ? '#317a96' : '#4a98b0';
      ctx.fillRect(gx, py, 4 + (k % 3), 1);
    }
  }

  const eastBank = buildEastBankPolygon(shoreZ);
  const allLandPolys = [WEST_BANK_HAI_CHAU, eastBank, SON_TRA_COAST_GPS];

  // 3. Layered shallow turquoise bathymetry halos around EVERY real coastline
  //    (mirrors the deep -> mid -> shallow teal water visible in real satellite imagery)
  const haloBands: ReadonlyArray<{ width: number; color: string }> = [
    { width: 46, color: '#2f7b96' },
    { width: 28, color: '#3f95ab' },
    { width: 14, color: '#5cb4c2' },
    { width: 6, color: '#86d1d5' },
    { width: 2.5, color: '#eaf7f4' }, // Crisp light shoreline foam
  ];
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const band of haloBands) {
    ctx.strokeStyle = band.color;
    ctx.lineWidth = band.width;
    for (const poly of allLandPolys) {
      traceWorldPolygon(ctx, poly);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 4. Fill mainland land masses (Hải Châu west bank + An Hải / Mỹ Khê / Thọ Quang east bank)
  for (const poly of [WEST_BANK_HAI_CHAU, eastBank]) {
    ctx.save();
    traceWorldPolygon(ctx, poly);
    ctx.fillStyle = '#ddd0af';
    ctx.fill();
    ctx.clip();

    // Subtle urban city block grid texture inside mainland
    ctx.fillStyle = '#d1c29d';
    for (let y = 0; y < H; y += 7) {
      for (let x = 0; x < W; x += 8) {
        const h = ((x * 29 + y * 17) ^ (x * 11)) & 3;
        if (h !== 0) {
          ctx.fillRect(x, y, 6, 5);
        }
      }
    }

    // Secondary city streets inside the mainland
    ctx.fillStyle = '#e4d8ba';
    for (let x = 8; x < W * 0.48; x += 14) {
      ctx.fillRect(x, 0, 1, H);
    }
    for (let y = 80; y < H; y += 13) {
      ctx.fillRect(0, y, W * 0.48, 1);
    }

    // Da Nang International Airport runways (southwest of Hải Châu, ~16.0539°N 108.2028°E)
    const [apX, apZ] = latLngToWorldXZ(16.0539, 108.2028);
    const apPx = Math.round(wzToPx(apZ));
    const apPy = Math.round(wxToPy(apX));
    ctx.fillStyle = '#b9b49c';
    ctx.fillRect(apPx - 8, apPy - 20, 16, 40);
    ctx.fillStyle = '#8b8a7a';
    ctx.fillRect(apPx - 4, apPy - 18, 2, 36);
    ctx.fillRect(apPx + 2, apPy - 18, 2, 36);

    ctx.restore();

    // Crisp riverbank / embankment stroke
    ctx.save();
    traceWorldPolygon(ctx, poly);
    ctx.strokeStyle = '#9c8b68';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Soft green coastal park along Thanh Khê / Phú Gia (Nguyễn Tất Thành bayfront)
  const bayShoreRoad: ReadonlyArray<readonly [number, number]> = [
    latLngToWorldXZ(16.071, 108.190),
    latLngToWorldXZ(16.072, 108.202),
    latLngToWorldXZ(16.075, 108.210),
    latLngToWorldXZ(16.083, 108.215),
    latLngToWorldXZ(16.093, 108.218),
  ];
  drawDashedRoad(ctx, bayShoreRoad, 2, '#d4c39e', '#8e7d5d');

  // 5. Golden beach sand strip along My Khe -> Mân Thái -> East Sea Park
  ctx.save();
  traceWorldPolygon(ctx, eastBank);
  ctx.clip();
  const sandStrip: ReadonlyArray<readonly [number, number]> = [
    [-105, shoreZ + 11],
    [-80, shoreZ + 4],
    [-60, shoreZ],
    [24, shoreZ],
    [36, shoreZ + 3],
    latLngToWorldXZ(16.086, 108.248),
    latLngToWorldXZ(16.094, 108.250),
    latLngToWorldXZ(16.101, 108.252),
  ];
  traceWorldPolyline(ctx, sandStrip);
  ctx.strokeStyle = '#ece0b9';
  ctx.lineWidth = 18;
  ctx.lineJoin = 'round';
  ctx.stroke();
  traceWorldPolyline(ctx, sandStrip);
  ctx.strokeStyle = '#d7c294';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // 6. Blend live 3D orthographic capture clipped strictly inside the active region's
  //    coastal footprint so real 3D meshes render without stamping over Da Nang Bay
  if (orthoCanvas) {
    ctx.save();
    const rx0 = Math.round(wzToPx(-72));
    const rx1 = Math.round(wzToPx(24));
    const ry0 = Math.round(wxToPy(52));
    const ry1 = Math.round(wxToPy(-66));
    ctx.beginPath();
    ctx.rect(rx0, ry0, rx1 - rx0, ry1 - ry0);
    ctx.clip();
    ctx.globalAlpha = 0.55;
    const source = orthoCanvas.getContext('2d')!.getImageData(0, 0, W, H);
    const capture = document.createElement('canvas');
    capture.width = W;
    capture.height = H;
    const captureCtx = capture.getContext('2d')!;
    const aligned = captureCtx.createImageData(W, H);
    for (let y = ry0; y < ry1; y++) {
      for (let x = rx0; x < rx1; x++) {
        const world = mapToWorld(region.id, { u: (x + 0.5) / W, v: (y + 0.5) / H });
        if (!world) continue;
        const sourceX = Math.floor(wzToPx(world.z));
        const sourceY = Math.floor(wxToPy(world.x));
        if (sourceX < 0 || sourceX >= W || sourceY < 0 || sourceY >= H) continue;
        const from = (sourceY * W + sourceX) * 4;
        aligned.data.set(source.data.subarray(from, from + 4), (y * W + x) * 4);
      }
    }
    captureCtx.putImageData(aligned, 0, 0);
    ctx.drawImage(capture, 0, 0);
    ctx.restore();
  }

  // 7. Re-draw crisp Hàn River center channel sheen & harbor clarity
  const hanRiverCenter: ReadonlyArray<readonly [number, number]> = [
    [-105, -49],
    latLngToWorldXZ(16.038, 108.230),
    latLngToWorldXZ(16.050, 108.2285),
    latLngToWorldXZ(16.061, 108.2275),
    latLngToWorldXZ(16.072, 108.2265),
    latLngToWorldXZ(16.084, 108.2255),
    latLngToWorldXZ(16.095, 108.2235),
    latLngToWorldXZ(16.104, 108.221),
  ];
  ctx.save();
  traceWorldPolyline(ctx, hanRiverCenter);
  ctx.strokeStyle = '#3d8ea3';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.stroke();
  traceWorldPolyline(ctx, hanRiverCenter);
  ctx.strokeStyle = '#2d768d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // 8. Sơn Trà Peninsula — full real forested silhouette with ridges & diagonal hatching
  drawHatchedForest(
    ctx,
    SON_TRA_COAST_GPS,
    '#3f7245',
    '#2d5734',
    '#5e935c',
    '#214127',
  );

  // Higher central forested mountain ridges on Sơn Trà (Đỉnh Bàn Cờ + eastern Mũi Nghê lobe)
  const sonTraMainRidge = [
    [16.112, 108.248],
    [16.126, 108.239],
    [16.137, 108.247],
    [16.132, 108.261],
    [16.122, 108.282],
    [16.110, 108.286],
    [16.107, 108.268],
  ].map(([lat, lng]) => latLngToWorldXZ(lat, lng));
  drawHatchedForest(ctx, sonTraMainRidge, '#4e844f', '#35633a', '#74a86c', '#26492c');

  const sonTraEastRidge = [
    [16.114, 108.313],
    [16.128, 108.313],
    [16.132, 108.320],
    [16.120, 108.328],
    [16.113, 108.322],
  ].map(([lat, lng]) => latLngToWorldXZ(lat, lng));
  drawHatchedForest(ctx, sonTraEastRidge, '#4e844f', '#35633a', '#74a86c', '#26492c');

  // Small sandy coves on Sơn Trà (Bãi biển Tiên Sa, Bãi Bắc, Bãi Bụt)
  const coves: ReadonlyArray<readonly [number, number]> = [
    latLngToWorldXZ(16.121, 108.215), // Tiên Sa
    latLngToWorldXZ(16.119, 108.304), // Bãi Bắc
    latLngToWorldXZ(16.099, 108.275), // Bãi Bụt
  ];
  ctx.fillStyle = '#eadbb5';
  for (const [cx, cz] of coves) {
    ctx.fillRect(Math.round(wzToPx(cz)) - 2, Math.round(wxToPy(cx)) - 1, 5, 2);
  }

  // Tiên Sa port pier jutting slightly southwest into Da Nang Bay
  const [tpX, tpZ] = latLngToWorldXZ(16.116, 108.210);
  ctx.fillStyle = '#d4c39c';
  ctx.fillRect(Math.round(wzToPx(tpZ)) - 4, Math.round(wxToPy(tpX)), 5, 2);

  // Hint of Ngũ Hành Sơn peaks at southern edge of map
  drawHatchedForest(
    ctx,
    [
      [-88, -10],
      [-76, -6],
      [-76, 6],
      [-87, 8],
      [-91, -1],
    ],
    '#4f7d54',
    '#375d3f',
    '#74a274',
    '#27462f',
  );

  // 9. Major real Da Nang roads matching the satellite map
  // Võ Nguyên Giáp -> Hoàng Sa coastal road (curving from south My Khe around Sơn Trà)
  drawDashedRoad(
    ctx,
    [
      [-95, -14],
      [-60, -19],
      [0, -19],
      [24, -19],
      latLngToWorldXZ(16.086, 108.245),
      latLngToWorldXZ(16.096, 108.247),
      latLngToWorldXZ(16.101, 108.256),
      latLngToWorldXZ(16.101, 108.276), // Up to Chùa Linh Ứng
      latLngToWorldXZ(16.104, 108.296),
      latLngToWorldXZ(16.100, 108.306), // Bãi Đá
      latLngToWorldXZ(16.118, 108.308), // InterContinental / Bãi Bắc
    ],
    4,
    '#cbb78e',
    '#8f7d5b',
    '#f2e8cc',
  );

  // AH17 / Ngô Quyền -> QL14B (diagonal artery from An Hải through Thọ Quang out to Tiên Sa)
  drawDashedRoad(
    ctx,
    [
      latLngToWorldXZ(16.044, 108.238),
      latLngToWorldXZ(16.061, NGO_QUYEN_CROSSING_LONGITUDE),
      latLngToWorldXZ(16.074, NGO_QUYEN_CROSSING_LONGITUDE),
      latLngToWorldXZ(16.089, 108.241),
      latLngToWorldXZ(16.098, 108.243),
      latLngToWorldXZ(16.106, 108.237),
      latLngToWorldXZ(16.112, 108.224),
      latLngToWorldXZ(16.119, 108.215), // Tiên Sa
    ],
    3,
    '#dfc589',
    '#8f7b4f',
  );

  // Đại lộ Phạm Văn Đồng (East Sea Park -> Cầu Sông Hàn)
  drawDashedRoad(
    ctx,
    [
      [0, -16],
      [0, -34],
      latLngToWorldXZ(16.071, 108.233),
      latLngToWorldXZ(16.0721, 108.2266),
    ],
    4,
    '#cbb78e',
    '#8f7d5b',
    '#f2e8cc',
  );

  // Võ Văn Kiệt (My Khe -> Cầu Rồng)
  drawDashedRoad(
    ctx,
    [
      [-19, -19],
      latLngToWorldXZ(16.0611, 108.236),
      latLngToWorldXZ(16.0611, 108.2271),
    ],
    3.5,
    '#cbb78e',
    '#8f7d5b',
    '#f2e8cc',
  );

  // Lê Duẩn / Nguyễn Văn Linh west-bank continuations
  drawDashedRoad(
    ctx,
    [
      latLngToWorldXZ(16.0721, 108.224),
      latLngToWorldXZ(16.071, 108.204),
    ],
    2.5,
    '#d0be97',
    '#91805f',
  );
  drawDashedRoad(
    ctx,
    [
      latLngToWorldXZ(16.0611, 108.225),
      latLngToWorldXZ(16.060, 108.206),
    ],
    2.5,
    '#d0be97',
    '#91805f',
  );

  // 10. Four iconic Hàn River bridges in exact real GPS order
  const bridges: ReadonlyArray<{
    from: readonly [number, number];
    to: readonly [number, number];
    deck: string;
    accent: string;
    width: number;
  }> = [
    // Cầu Thuận Phước (long suspension bridge across river mouth into Da Nang Bay)
    {
      from: latLngToWorldXZ(16.091, 108.215),
      to: latLngToWorldXZ(16.098, 108.241),
      deck: '#e9dec0',
      accent: '#c85c48',
      width: 2.5,
    },
    // Cầu Sông Hàn (swing bridge)
    {
      from: latLngToWorldXZ(16.0721, 108.222),
      to: latLngToWorldXZ(16.0721, 108.231),
      deck: '#e8dcc0',
      accent: '#58829a',
      width: 3,
    },
    // Cầu Rồng (golden dragon bridge)
    {
      from: latLngToWorldXZ(16.0611, 108.223),
      to: latLngToWorldXZ(16.0611, 108.232),
      deck: '#f3cb5c',
      accent: '#c27f1d',
      width: 3.5,
    },
    // Cầu Trần Thị Lý
    {
      from: latLngToWorldXZ(16.0504, 108.224),
      to: latLngToWorldXZ(16.0504, 108.233),
      deck: '#e8dcc0',
      accent: '#7f95a3',
      width: 3,
    },
  ];
  for (const br of bridges) {
    ctx.save();
    ctx.lineCap = 'butt';
    // Shadow
    ctx.beginPath();
    ctx.moveTo(wzToPx(br.from[1]), wxToPy(br.from[0]) + 1.5);
    ctx.lineTo(wzToPx(br.to[1]), wxToPy(br.to[0]) + 1.5);
    ctx.strokeStyle = '#1e4859';
    ctx.lineWidth = br.width + 1;
    ctx.stroke();
    // Deck
    traceWorldPolyline(ctx, [br.from, br.to]);
    ctx.strokeStyle = br.deck;
    ctx.lineWidth = br.width;
    ctx.stroke();
    // Accent arch / spine
    traceWorldPolyline(ctx, [br.from, br.to]);
    ctx.strokeStyle = br.accent;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  const localPixel = (x: number, z: number) => {
    const point = worldToMap(region.id, x, z);
    return point ? [point.u * W, point.v * H] : [wzToPx(z), wxToPy(x)];
  };

  // 11. Active playable region detail (East Sea Park, buildings, palms, umbrellas, boats)
  if (region.id === 'my-khe-beach') {
    const plazaTop = Math.round(wxToPy(EAST_SEA_PARK.halfWidth));
    const plazaBot = Math.round(wxToPy(-EAST_SEA_PARK.halfWidth));
    const plazaLeft = Math.round(wzToPx(EAST_SEA_PARK.rearZ));
    const plazaRight = Math.round(wzToPx(region.bounds.promenadeZEnd));
    ctx.fillStyle = '#e0b9a2';
    ctx.fillRect(plazaLeft, plazaTop, plazaRight - plazaLeft, plazaBot - plazaTop);
    ctx.strokeStyle = '#a47e67';
    ctx.lineWidth = 1;
    ctx.strokeRect(plazaLeft + 0.5, plazaTop + 0.5, plazaRight - plazaLeft - 1, plazaBot - plazaTop - 1);

    // Green lawn bands inside East Sea Park
    ctx.fillStyle = '#73a15d';
    ctx.fillRect(plazaLeft + 1, plazaTop + 1, plazaRight - plazaLeft - 2, 3);
    ctx.fillRect(plazaLeft + 1, plazaBot - 4, plazaRight - plazaLeft - 2, 3);

    // Boulevard blocks & skyline towers from EAST_SEA_PARK
    for (const blk of EAST_SEA_PARK.boulevardBlocks) {
      const bx = Math.round(wzToPx(blk.z - blk.depth / 2));
      const by = Math.round(wxToPy(blk.x + blk.width / 2));
      const bw = Math.max(2, Math.round(blk.depth));
      const bh = Math.max(2, Math.round(blk.width));
      ctx.fillStyle = '#8b7b5e';
      ctx.fillRect(bx + 1, by + 1, bw, bh);
      ctx.fillStyle = blk.wall;
      ctx.fillRect(bx, by, bw, bh);
    }
    for (const t of EAST_SEA_PARK.towers) {
      const bx = Math.round(wzToPx(t.z - t.depth * 0.28));
      const by = Math.round(wxToPy(t.x + t.width * 0.28));
      const bw = Math.max(3, Math.round(t.depth * 0.56));
      const bh = Math.max(3, Math.round(t.width * 0.56));
      ctx.fillStyle = '#6b6656';
      ctx.fillRect(bx + 1, by + 1, bw, bh);
      ctx.fillStyle = '#6d8ea0';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#a0bdcc';
      ctx.fillRect(bx, by, bw, 1);
    }
  }

  for (const b of region.buildings) {
    const [bx, by] = localPixel(b.x + b.width / 2, b.z - b.depth / 2).map(Math.round);
    const bw = Math.max(2, Math.round(b.depth));
    const bh = Math.max(2, Math.round(b.width));
    ctx.fillStyle = '#736149';
    ctx.fillRect(bx + 1, by + 1, bw, bh);
    ctx.fillStyle = b.roofColor || b.wallColor;
    ctx.fillRect(bx, by, bw, bh);
  }

  // Green palm / park dots
  for (const palm of region.palmTrees) {
    const [px, py] = localPixel(palm.x, palm.z).map(Math.round);
    ctx.fillStyle = '#2d5630';
    ctx.fillRect(px - 1, py, 2, 2);
    ctx.fillStyle = '#579450';
    ctx.fillRect(px - 1, py - 1, 2, 1);
  }

  const umbrellaColors = ['#d96459', '#f2ae4b', '#5698c4', '#e8dfcc'];
  for (let i = 0; i < region.umbrellas.length; i++) {
    const u = region.umbrellas[i];
    ctx.fillStyle = umbrellaColors[i % umbrellaColors.length];
    ctx.fillRect(Math.round(wzToPx(u.z)), Math.round(wxToPy(u.x)), 2, 2);
  }

  ctx.fillStyle = '#5b4432';
  for (const boat of region.basketBoats) {
    ctx.fillRect(Math.round(wzToPx(boat.z)), Math.round(wxToPy(boat.x)), 2, 2);
  }

  ctx.fillStyle = '#6f736e';
  for (const rock of region.rocks) {
    ctx.fillRect(Math.round(wzToPx(rock.z)), Math.round(wxToPy(rock.x)), 2, 2);
  }

  // 12. Subtle 4×4 Bayer dithering + soft warm vignette + parchment frame
  const img = ctx.getImageData(0, 0, W, H);
  const data = img.data;
  const halfW = W * 0.5;
  const halfH = H * 0.5;

  for (let y = 0; y < H; y++) {
    const dy = (y - halfH) / halfH;
    const bayerRow = BAYER_4X4[y & 3];
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const dx = (x - halfW) / halfW;
      const edgeDist = Math.max(Math.abs(dx), Math.abs(dy));
      const radial = Math.sqrt(dx * dx + dy * dy);

      const vig = radial > 0.78 ? Math.max(0.78, 1 - (radial - 0.78) * 0.34) : 1;
      const dither = (bayerRow[x & 3] - 7.5) * 0.5;
      const warmShift = edgeDist > 0.87 ? (edgeDist - 0.87) * 34 : 0;

      data[idx] = Math.max(0, Math.min(255, Math.round(data[idx] * vig + dither + warmShift * 0.45)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(data[idx + 1] * vig + dither + warmShift * 0.2)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(data[idx + 2] * vig + dither - warmShift * 0.2)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Thin pixel-art parchment frame
  ctx.strokeStyle = '#6f5939';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  ctx.strokeStyle = '#ead7ac';
  ctx.lineWidth = 1;
  ctx.strokeRect(2.5, 2.5, W - 5, H - 5);

  const baked: BakedWorldMap = {
    regionId: region.id,
    canvas,
    dataUrl: canvas.toDataURL('image/png'),
    width: W,
    height: H,
  };
  mapCache.set(region.id, baked);
  return baked;
}
