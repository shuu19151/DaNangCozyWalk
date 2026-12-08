import * as THREE from 'three';
import type { ColliderAABB } from '../../types/game';
import { hash2 } from '../math';
import type { createStaticBoxBatch } from '../mergeStatic';
import { buildGasStation } from './gasStation';
import { registerBuilding, reserveArea } from './placement';
import { buildingHeight, FLOOR_HEIGHT, GROUND_FLOOR_HEIGHT } from './scale';
import { BUILDINGS_ENABLED } from './toggle';

interface BoulevardMaterials {
  grass: THREE.Material;
  curbMat: THREE.Material;
  steelMat: THREE.Material;
  setbackConcreteMat: THREE.Material;
  sandLotMat: THREE.Material;
  fenceBlueMat: THREE.Material;
  craneYellowMat: THREE.Material;
  darkRoofMat: THREE.Material;
  lobbyGlowMat: THREE.Material;
  glassTintMat: THREE.Material;
  boothWhite: THREE.Material;
}

interface BoulevardBuildingTools {
  addBox: ReturnType<typeof createStaticBoxBatch>['add'];
  strip: (x: number, z: number, width: number, length: number, y: number, material: THREE.Material) => void;
  trackGeo: <T extends THREE.BufferGeometry>(geometry: T) => T;
  trackMat: <T extends THREE.Material>(material: T) => T;
  trackTex: <T extends THREE.Texture>(texture: T) => T;
}

function makeFacadeTextures(
  cols: number,
  rows: number,
  wallHex: string,
  bandHex: string,
  glassHex: string,
  seed: number,
): { dayTex: THREE.CanvasTexture; nightTex: THREE.CanvasTexture } {
  const cellW = 8;
  const cellH = 8;
  const w = cols * cellW;
  const h = rows * cellH;
  const dayC = document.createElement('canvas');
  dayC.width = w;
  dayC.height = h;
  const dCtx = dayC.getContext('2d')!;

  const nightC = document.createElement('canvas');
  nightC.width = w;
  nightC.height = h;
  const nCtx = nightC.getContext('2d')!;

  dCtx.fillStyle = wallHex;
  dCtx.fillRect(0, 0, w, h);
  nCtx.fillStyle = '#000000';
  nCtx.fillRect(0, 0, w, h);

  const warmTones = ['#ffe29c', '#ffd178', '#fff0c4', '#b8e0f5'];

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    // Horizontal floor band / balcony slab
    dCtx.fillStyle = bandHex;
    dCtx.fillRect(0, y, w, 2);
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      // Large 5x4 window pane inside 8x8 cell
      dCtx.fillStyle = glassHex;
      dCtx.fillRect(x + 1, y + 3, 6, 4);
      dCtx.fillStyle = 'rgba(255,255,255,0.16)';
      dCtx.fillRect(x + 1, y + 3, 6, 1);

      // Calm 29% lit windows at night in warm/cool interior tones
      const rnd = hash2(c, r, seed);
      if (rnd > 0.71) {
        nCtx.fillStyle = warmTones[Math.floor(hash2(c + 7, r + 3, seed) * warmTones.length)];
        nCtx.fillRect(x + 1, y + 3, 6, 4);
      }
    }
  }

  const dayTex = new THREE.CanvasTexture(dayC);
  dayTex.colorSpace = THREE.SRGBColorSpace;
  dayTex.magFilter = THREE.NearestFilter;
  dayTex.minFilter = THREE.NearestFilter;
  dayTex.generateMipmaps = false;

  const nightTex = new THREE.CanvasTexture(nightC);
  nightTex.colorSpace = THREE.SRGBColorSpace;
  nightTex.magFilter = THREE.NearestFilter;
  nightTex.minFilter = THREE.NearestFilter;
  nightTex.generateMipmaps = false;

  return { dayTex, nightTex };
}

/** Setback buildings share the boulevard's batch and resource ownership. */
export function buildBoulevardBuildings(
  group: THREE.Group,
  {
    grass, curbMat, steelMat, setbackConcreteMat, sandLotMat, fenceBlueMat, craneYellowMat,
    darkRoofMat, lobbyGlowMat, glassTintMat, boothWhite,
  }: BoulevardMaterials,
  { addBox, strip, trackGeo, trackMat, trackTex }: BoulevardBuildingTools,
) {
  const colliders: ColliderAABB[] = [];
  const litMats: THREE.MeshStandardMaterial[] = [];
  const nightFacadeMats: THREE.MeshStandardMaterial[] = [];
  const aviationBeacons: THREE.Mesh[] = [];
  const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff2f26', toneMapped: false }));
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.28, 6, 6));

  function makeBuildingMat(
    cols: number,
    rows: number,
    wallHex: string,
    bandHex: string,
    glassHex: string,
    seed: number,
  ) {
    const { dayTex, nightTex } = makeFacadeTextures(cols, rows, wallHex, bandHex, glassHex, seed);
    trackTex(dayTex);
    trackTex(nightTex);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: dayTex,
        emissiveMap: nightTex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.0,
        roughness: 0.76,
      }),
    );
    nightFacadeMats.push(mat);
    return mat;
  }

  const craneJibGroup = new THREE.Group();
  if (BUILDINGS_ENABLED) {
    // --- SOUTH SIDE NEAR JUNCTION (x <= -23, set back 6.5–10 tiles behind sidewalk) ---
    // 1) 6-floor boutique hotel with wide glass lobby & driveway (z = -50)
    const hotelX = -31.5;
    const hotelZ = -51;
    strip(-23.5, hotelZ, 14, 18, 0.35, setbackConcreteMat); // Paved forecourt & driveway
    // Driveway grass planter & awning canopy
    addBox(3.2, 0.25, 6.2, -21.2, 0.48, hotelZ, grass);
    addBox(14.0, GROUND_FLOOR_HEIGHT, 16.0, hotelX, 0.35 + GROUND_FLOOR_HEIGHT / 2, hotelZ, glassTintMat, true);
    addBox(0.08, 2.4, 4.4, hotelX + 7.06, 1.55, hotelZ, lobbyGlowMat); // Wide lobby podium
    addBox(4.8, 0.32, 8.6, hotelX + 8.5, 3.05, hotelZ, curbMat, true); // Porte-cochère canopy
    addBox(0.28, 2.6, 0.28, hotelX + 10.4, 1.65, hotelZ - 3.6, curbMat);
    addBox(0.28, 2.6, 0.28, hotelX + 10.4, 1.65, hotelZ + 3.6, curbMat);
    const hotelMat = makeBuildingMat(6, 5, '#e6dcc8', '#c9bfa8', '#4f7185', 101);
    registerBuilding({ id: 'blvd-hotel', layer: 'frontage', x: hotelX, z: hotelZ, w: 14, d: 16 });
    const hotelBodyH = 5 * FLOOR_HEIGHT;
    const hotelBodyY = 0.35 + GROUND_FLOOR_HEIGHT; // 6 floors total
    addBox(12.2, hotelBodyH, 14.0, hotelX - 0.6, hotelBodyY + hotelBodyH / 2, hotelZ, hotelMat, true);
    addBox(12.6, 0.5, 14.4, hotelX - 0.6, hotelBodyY + hotelBodyH + 0.2, hotelZ, darkRoofMat);

    // 2) Row of 3-4 floor Vietnamese shop-houses set back behind parking aprons (z = -69..-91)
    const shophouses = [
      { z: -69, floors: 4, w: 8.5, d: 6.2, wall: '#e2c4a8', roof: '#b55640', seed: 111 },
      { z: -76.5, floors: 3, w: 8.0, d: 6.0, wall: '#d8dec7', roof: '#4e7366', seed: 112 },
      { z: -84, floors: 4, w: 8.6, d: 6.2, wall: '#e8d7ae', roof: '#a86442', seed: 113 },
      { z: -91.5, floors: 3, w: 8.2, d: 5.8, wall: '#cbd8de', roof: '#495f70', seed: 114 },
    ];
    for (const sh of shophouses) {
      const sx = -27.5;
      strip(-20.2, sh.z, 7.6, sh.d + 1.2, 0.35, setbackConcreteMat);
      registerBuilding({ id: `blvd-shophouse-${sh.z}`, layer: 'frontage', x: sx, z: sh.z, w: sh.w + 0.45, d: sh.d + 0.45 });
      const shH = buildingHeight(sh.floors);
      const mat = makeBuildingMat(3, sh.floors, sh.wall, '#cfc7b6', '#465e6e', sh.seed);
      addBox(sh.w + 0.45, 0.22, sh.d + 0.45, sx, 0.35, sh.z, curbMat);
      addBox(sh.w, shH, sh.d, sx, 0.35 + shH / 2, sh.z, mat, true);
      addBox(0.08, 2.3, 1.7, sx + sh.w / 2 + 0.05, 1.5, sh.z, lobbyGlowMat);
      for (let floor = 1; floor < sh.floors; floor++) {
        addBox(0.58, 0.13, sh.d * 0.72, sx + sh.w / 2, 0.35 + buildingHeight(floor), sh.z, curbMat);
      }
      addBox(sh.w + 0.4, 0.35, sh.d + 0.4, sx, 0.35 + shH + 0.16, sh.z, trackMat(new THREE.MeshStandardMaterial({ color: sh.roof, roughness: 0.8 })));
      addBox(1.5, 0.16, sh.d * 0.88, sx + sh.w / 2 + 0.7, 2.25, sh.z, fenceBlueMat);
    }

    // --- NORTH SIDE NEAR JUNCTION (x >= +23, set back 6.5–10 tiles behind sidewalk) ---
    // 1) Café with open parking lot & outdoor umbrellas (z = -47)
    strip(24.5, -47.5, 16, 13, 0.35, setbackConcreteMat);
    registerBuilding({ id: 'blvd-cafe', layer: 'frontage', x: 29.8, z: -47.5, w: 10, d: 9 });
    addBox(9.2, buildingHeight(2), 8.2, 29.8, 0.35 + buildingHeight(2) / 2, -47.5, makeBuildingMat(4, 2, '#f0e2ca', '#8f6b47', '#5a7882', 201), true);
    addBox(10.0, 0.35, 9.0, 29.8, 0.35 + buildingHeight(2) + 0.17, -47.5, trackMat(new THREE.MeshStandardMaterial({ color: '#6e4f34', roughness: 0.85 })));
    // Low timber fence along setback edge
    addBox(0.18, 0.65, 11.5, 17.6, 0.68, -47.5, curbMat);
    const parasolGeo = trackGeo(new THREE.ConeGeometry(1.15, 0.45, 8));
    for (const uz of [-44.5, -50.2]) {
      addBox(0.09, 2.1, 0.09, 22.8, 1.45, uz, steelMat);
      addBox(0.45, 0.12, 0.45, 22.8, 0.41, uz, curbMat);
      const p = new THREE.Mesh(parasolGeo, trackMat(new THREE.MeshStandardMaterial({ color: '#f0dfc2', roughness: 0.8 })));
      p.position.set(22.8, 2.35, uz);
      group.add(p);
    }

    // 2) Gas station (z = -63.5), canopy facing the avenue (local +Z -> world -X)
    const gsX = 27.5;
    const gsZ = -63.5;
    strip(25.2, gsZ, 17.5, 14.0, 0.35, setbackConcreteMat);
    registerBuilding({ id: 'blvd-gas-station', layer: 'frontage', x: gsX, z: gsZ, w: 11.7, d: 10.7 });
    const gasStation = buildGasStation({ x: gsX, z: gsZ, y: 0.35, yaw: -Math.PI / 2 }, trackGeo, trackMat, trackTex);
    group.add(gasStation.group);
    colliders.push(...gasStation.colliders);
    litMats.push(...gasStation.litMats);

    // 3) Vacant sandy lot with corrugated blue-and-white construction fence (z = -79)
    strip(27.5, -79.5, 18.5, 13.5, 0.34, sandLotMat);
    reserveArea('fence-lot-west', 'fence', 18.4, -79.5, 0.18, 13.8);
    reserveArea('fence-lot-north', 'fence', 27.5, -72.6, 18.5, 0.18);
    reserveArea('fence-lot-south', 'fence', 27.5, -86.4, 18.5, 0.18);
    reserveArea('fence-site-west', 'fence', 19.6, -95.5, 0.18, 12.2);
    addBox(0.18, 1.65, 13.8, 18.4, 1.18, -79.5, fenceBlueMat);
    addBox(0.22, 0.42, 13.8, 18.4, 1.55, -79.5, boothWhite);
    addBox(18.5, 1.65, 0.18, 27.5, 1.18, -72.6, fenceBlueMat);
    addBox(18.5, 1.65, 0.18, 27.5, 1.18, -86.4, fenceBlueMat);

    // 4) Active construction site with concrete core & slowly slewing Tower Crane (z = -95.5)
    const siteX = 29.0;
    const siteZ = -95.5;
    strip(siteX, siteZ, 18, 12, 0.34, sandLotMat);
    addBox(0.18, 1.65, 12.2, 19.6, 1.18, siteZ, fenceBlueMat);
    registerBuilding({ id: 'blvd-construction-podium', layer: 'frontage', x: siteX + 1.5, z: siteZ, w: 10.5, d: 8.2 });
    addBox(10.5, 6.2, 8.2, siteX + 1.5, 3.45, siteZ, curbMat, true); // Unfinished concrete podium
    // Tower crane mast
    const craneTopY = 34; // above the tallest neighbouring block
    addBox(1.1, craneTopY - 0.3, 1.1, siteX - 3.0, 0.3 + (craneTopY - 0.3) / 2, siteZ - 1.2, craneYellowMat, true);
    craneJibGroup.position.set(siteX - 3.0, craneTopY + 0.3, siteZ - 1.2);
    const jibArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(19.5, 0.85, 0.85)), craneYellowMat);
    jibArm.position.set(5.5, 0, 0);
    const counterWeight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 1.3, 1.2)), curbMat);
    counterWeight.position.set(-4.2, -0.1, 0);
    const cranePeak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.9, 2.8, 4)), craneYellowMat);
    cranePeak.position.set(0, 1.6, 0);
    const cable = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 9.5, 4)), steelMat);
    cable.position.set(11.5, -4.8, 0);
    const craneBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    craneBeacon.position.set(0, 3.15, 0);
    aviationBeacons.push(craneBeacon);
    craneJibGroup.add(jibArm, counterWeight, cranePeak, cable, craneBeacon);
    group.add(craneJibGroup);

    // --- MID & FAR AVENUE LAYERED SKYLINE (heights rise gently with distance, wide gaps) ---
    const layeredBlocks: Array<{
      x: number;
      z: number;
      w: number;
      d: number;
      cols: number;
      rows: number;
      wall: string;
      glass: string;
      beacon?: boolean;
      seed: number;
    }> = [
      // Mid-rise blocks (8-12 floors, just past the second intersection at z = -108)
      { x: -30, z: -124, w: 12, d: 11, cols: 5, rows: 8, wall: '#dfe2e0', glass: '#56798f', seed: 301 },
      { x: 43, z: -128, w: 13, d: 11, cols: 5, rows: 9, wall: '#e2d9c8', glass: '#4f7285', seed: 302 },
      // Taller spaced towers (15-24 floors) farther down with generous gaps between them
      { x: -30, z: -156, w: 12, d: 12, cols: 5, rows: 12, wall: '#cfd9e0', glass: '#587d96', beacon: true, seed: 303 },
      { x: 69, z: -160, w: 13, d: 12, cols: 6, rows: 13, wall: '#d6dee3', glass: '#527791', beacon: true, seed: 304 },
      { x: 42, z: -170, w: 13, d: 13, cols: 6, rows: 15, wall: '#c7d5e0', glass: '#6489a3', beacon: true, seed: 305 },
      { x: 111, z: -169, w: 14, d: 13, cols: 6, rows: 16, wall: '#c5d3de', glass: '#5e839e', beacon: true, seed: 306 },
    ];

    for (const tb of layeredBlocks) {
      // Grounding parking lot + podium + trees
      strip(tb.x + (tb.x < 0 ? 4.5 : -4.5), tb.z, tb.w + 8, tb.d + 7, 0.35, setbackConcreteMat);
      registerBuilding({ id: `blvd-block-${tb.seed}`, layer: 'tower', x: tb.x, z: tb.z, w: tb.w + 2.2, d: tb.d + 2.0 });
      // glass podium = storefront floor; rows of the facade texture sit on top of it
      const bodyH = tb.rows * FLOOR_HEIGHT;
      const bodyY = 0.35 + GROUND_FLOOR_HEIGHT;
      addBox(tb.w + 2.2, GROUND_FLOOR_HEIGHT, tb.d + 2.0, tb.x, 0.35 + GROUND_FLOOR_HEIGHT / 2, tb.z, glassTintMat);
      const mat = makeBuildingMat(tb.cols, tb.rows, tb.wall, '#b8c3c9', tb.glass, tb.seed);
      addBox(tb.w, bodyH, tb.d, tb.x, bodyY + bodyH / 2, tb.z, mat);
      addBox(tb.w * 0.72, 1.4, tb.d * 0.72, tb.x, bodyY + bodyH + 0.7, tb.z, darkRoofMat);
      if (tb.beacon) {
        const b = new THREE.Mesh(beaconGeo, beaconMat);
        b.position.set(tb.x, bodyY + bodyH + 1.8, tb.z);
        group.add(b);
        aviationBeacons.push(b);
      }
    }
  }

  return {
    colliders,
    litMats,
    update(nightFactor: number, goldenFactor: number, elapsed: number) {
      // Window glow is painted into each facade's emissive texture.
      const winGlow = Math.max(0, (nightFactor - 0.14) / 0.86) * 0.95 + goldenFactor * 0.18;
      for (let i = 0; i < nightFacadeMats.length; i++) {
        nightFacadeMats[i].emissiveIntensity = winGlow;
      }

      // Gently blinking red aviation beacons on tall towers & crane
      const pulse = Math.sin(elapsed * 2.4) > 0.15;
      const showBeacon = nightFactor > 0.12 && pulse;
      for (let i = 0; i < aviationBeacons.length; i++) {
        aviationBeacons[i].visible = showBeacon;
      }

      // Gentle wind slew on the tower crane jib
      craneJibGroup.rotation.y = Math.sin(elapsed * 0.085) * 0.38 - 0.45;
    },
  };
}
