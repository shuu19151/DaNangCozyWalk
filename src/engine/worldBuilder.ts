import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingSpec, ColliderAABB, QualityLevel, RegionDefinition } from '../types/game';
import { setSandWorldUVs, type ProceduralTextureSet } from './textures';
import { groundHeightAt } from './math';
import { buildSeaAndSkyRig } from './seaAndSky';
import { buildCoastalSceneryRig, type CoastalSceneryRig } from './coastalScenery';
import { getBayCurveOffsetZ, getBayCurveSlope } from './bayCurve';
import type { DayNightFrame } from './dayNight';
import { disposeOwnedMeshes } from './disposeOwnedMeshes';
import { buildBeachActivities } from './beachActivities';
import { buildEastSeaPark } from './eastSeaPark';
import { generateCoastalLayout, getCoastalLayoutColliders } from './coastalTown';
import {
  applyCameraOcclusionFade,
  type OcclusionUniforms,
} from './shaders';

export interface BuiltWorld {
  root: THREE.Group;
  colliders: ColliderAABB[];
  coastalScenery: CoastalSceneryRig;
  animateProps: (elapsed: number) => void;
  updateEnvironment: (
    frame: DayNightFrame, dt: number, elapsed: number, cameraYaw: number,
    quality: QualityLevel, playerX: number, playerZ: number, playerMoving: boolean,
  ) => void;
  getWaterColors: () => { foam: THREE.Color; shallow: THREE.Color };
  occlusionUniforms: OcclusionUniforms;
  dispose: () => void;
}

function createSandGeometry(region: RegionDefinition): THREE.BufferGeometry {
  const { bounds } = region;
  // Straight western & playable coastal terrain spanning x = [-95.5 .. +22.5], joining curved farBeach at x=22
  const width = 118;
  const depth = 143;
  const segX = 48;
  const segZ = 48;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  // Span X [-95.5 .. +22.5], Z [-115 .. +28] so seabed smoothly covers the entire swim zone
  geo.translate(-36.5, 0, -43.5);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let y = groundHeightAt(x, z, bounds);
    if (z < bounds.promenadeZEnd - 0.3) y = Math.min(y - 0.05, 0.19);
    // Keep the rendered sand below the inland lawn, including its western fallback.
    if (z < -34.4) y = Math.min(y, 0.11);
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  setSandWorldUVs(geo);
  return geo;
}

function buildCompositeBuilding(
  spec: BuildingSpec,
  textures: ProceduralTextureSet,
  windowGlowMaterial: THREE.MeshStandardMaterial,
  occlusionUniforms: OcclusionUniforms,
  groundY: number,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(spec.x, groundY, spec.z);

  const w = spec.width;
  const d = spec.depth;
  const h = spec.height;

  // 1. Stone foundation plinth
  const plinthMat = new THREE.MeshStandardMaterial({
    map: textures.promenadeTile,
    color: '#d4c8b4',
    roughness: 0.9,
    metalness: 0.02,
  });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.3, d + 0.55), plinthMat);
  plinth.position.y = 0.15;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // 2. Main plaster body (fades if blocking player from camera)
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.plasterWall,
    color: spec.wallColor,
    roughness: 0.86,
    metalness: 0.02,
  });
  applyCameraOcclusionFade(wallMat, occlusionUniforms, 2.2);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  body.position.y = 0.3 + h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 3. Timber corner pillars & horizontal beam molding
  const trimMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: spec.trimColor,
    roughness: 0.68,
    metalness: 0.05,
  });
  applyCameraOcclusionFade(trimMat, occlusionUniforms, 2.0);
  const postGeo = new THREE.BoxGeometry(0.2, h + 0.06, 0.2);
  const corners = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ];
  for (const [cx, cz] of corners) {
    const post = new THREE.Mesh(postGeo, trimMat);
    post.position.set(cx, 0.3 + h / 2, cz);
    post.castShadow = true;
    group.add(post);
  }
  const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.12, d + 0.14), trimMat);
  belt.position.y = 0.3 + h * 0.55;
  group.add(belt);

  // 4. Pitched terracotta/coastal tile roof
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.terracottaRoof,
    color: spec.roofColor,
    roughness: 0.56,
    metalness: 0.06,
  });
  applyCameraOcclusionFade(roofMat, occlusionUniforms, 2.5);
  const roofHeight = spec.style === 'kiosk' ? 1.15 : 1.6;
  const roofShape = new THREE.Shape();
  const rw = w / 2 + 0.48;
  roofShape.moveTo(-rw, 0);
  roofShape.lineTo(0, roofHeight);
  roofShape.lineTo(rw, 0);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: d + 0.9,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  roofGeo.translate(0, 0, -(d + 0.9) / 2);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.position.y = 0.3 + h;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // 5. Roof ridge beam
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, d + 1.05), trimMat);
  ridge.position.y = 0.3 + h + roofHeight + 0.04;
  group.add(ridge);

  // 6. Front striped awning facing the promenade (+Z) + hanging warm lantern
  if (spec.awningColor) {
    const awningMat = new THREE.MeshStandardMaterial({
      map: textures.awningStripe,
      color: spec.awningColor,
      roughness: 0.68,
      metalness: 0.02,
    });
    applyCameraOcclusionFade(awningMat, occlusionUniforms, 2.0);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.12, 1.38), awningMat);
    awning.position.set(0, 0.3 + h * 0.56, d / 2 + 0.62);
    awning.rotation.x = 0.28;
    awning.castShadow = true;
    group.add(awning);

    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, h * 0.52, 8);
    for (const sx of [-w * 0.38, w * 0.38]) {
      const pole = new THREE.Mesh(poleGeo, trimMat);
      pole.position.set(sx, 0.3 + h * 0.26, d / 2 + 1.15);
      pole.castShadow = true;
      group.add(pole);
    }

    const lantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      windowGlowMaterial,
    );
    lantern.scale.set(1, 1.22, 1);
    lantern.position.set(0, 0.3 + h * 0.44, d / 2 + 0.94);
    group.add(lantern);
  }

  // 7. Wooden doorway + warm windows flanked by louvered shutters (front + sides)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.65, 0.14), trimMat);
  door.position.set(-w * 0.2, 0.3 + 0.82, d / 2 + 0.03);
  group.add(door);

  const shutterMat = new THREE.MeshStandardMaterial({
    map: textures.windowShutter,
    color: '#ffffff',
    roughness: 0.72,
  });
  applyCameraOcclusionFade(shutterMat, occlusionUniforms, 2.0);
  const winFrameGeo = new THREE.BoxGeometry(0.96, 0.82, 0.12);
  const winPaneGeo = new THREE.BoxGeometry(0.74, 0.62, 0.16);
  const shutterGeo = new THREE.BoxGeometry(0.24, 0.76, 0.14);

  const frontWins: Array<[number, number]> =
    w >= 5.0
      ? [
          [w * 0.24, 0.3 + h * 0.38],
          [-w * 0.26, 0.3 + h * 0.76],
          [w * 0.26, 0.3 + h * 0.76],
        ]
      : [
          [w * 0.24, 0.3 + h * 0.38],
          [w * 0.22, 0.3 + h * 0.74],
        ];

  for (const [wx, wy] of frontWins) {
    const frame = new THREE.Mesh(winFrameGeo, trimMat);
    frame.position.set(wx, wy, d / 2 + 0.02);
    group.add(frame);

    const pane = new THREE.Mesh(winPaneGeo, windowGlowMaterial);
    pane.position.set(wx, wy, d / 2 + 0.03);
    group.add(pane);

    const shL = new THREE.Mesh(shutterGeo, shutterMat);
    shL.position.set(wx - 0.56, wy, d / 2 + 0.04);
    const shR = new THREE.Mesh(shutterGeo, shutterMat);
    shR.position.set(wx + 0.56, wy, d / 2 + 0.04);
    group.add(shL, shR);
  }

  // Side windows with shutters so Q/E camera angles reveal rich wall detail
  for (const sideSign of [-1, 1]) {
    const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.82, 0.96), trimMat);
    sideFrame.position.set(sideSign * (w / 2 + 0.02), 0.3 + h * 0.55, 0);
    const sidePane = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.74), windowGlowMaterial);
    sidePane.position.set(sideSign * (w / 2 + 0.03), 0.3 + h * 0.55, 0);
    const sideSh1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 0.24), shutterMat);
    sideSh1.position.set(sideSign * (w / 2 + 0.04), 0.3 + h * 0.55, -0.56);
    const sideSh2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 0.24), shutterMat);
    sideSh2.position.set(sideSign * (w / 2 + 0.04), 0.3 + h * 0.55, 0.56);
    group.add(sideFrame, sidePane, sideSh1, sideSh2);
  }

  // 8. Hanging wooden signboard on facade centered above awning
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.36, 0.12), trimMat);
  signBoard.position.set(0, 0.3 + h * 0.62, d / 2 + 0.14);
  group.add(signBoard);

  // 9. Coconut display stand for kiosk
  if (spec.style === 'kiosk') {
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 0.62), trimMat);
    counter.position.set(-1.1, 0.3 + 0.36, d / 2 + 1.05);
    counter.castShadow = true;
    group.add(counter);

    const cocoMat = new THREE.MeshStandardMaterial({ color: '#458935', roughness: 0.55 });
    const cocoGeo = new THREE.SphereGeometry(0.14, 7, 6);
    for (let c = 0; c < 4; c++) {
      const coco = new THREE.Mesh(cocoGeo, cocoMat);
      coco.position.set(-1.45 + c * 0.24, 0.3 + 0.82, d / 2 + 1.05);
      group.add(coco);
    }
  }

  return group;
}

function buildSignboardProp(
  x: number,
  z: number,
  groundY: number,
  textures: ProceduralTextureSet,
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, groundY, z);

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodPlank,
    color: '#8f5b34',
    roughness: 0.72,
  });
  const boardMat = new THREE.MeshStandardMaterial({
    map: textures.plasterWall,
    color: '#f2e8cf',
    roughness: 0.85,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.terracottaRoof,
    color: '#b84c2e',
    roughness: 0.55,
  });

  const postGeo = new THREE.CylinderGeometry(0.06, 0.07, 1.35, 8);
  const postL = new THREE.Mesh(postGeo, woodMat);
  postL.position.set(-0.55, 0.675, 0);
  postL.castShadow = true;
  const postR = new THREE.Mesh(postGeo, woodMat);
  postR.position.set(0.55, 0.675, 0);
  postR.castShadow = true;
  group.add(postL, postR);

  const backing = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.82, 0.1), woodMat);
  backing.position.set(0, 1.02, 0);
  backing.castShadow = true;
  const face = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.65, 0.13), boardMat);
  face.position.set(0, 1.02, 0);
  group.add(backing, face);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.12, 0.42), roofMat);
  cap.position.set(0, 1.5, 0);
  cap.castShadow = true;
  group.add(cap);

  return group;
}

export function buildRegionWorld(
  region: RegionDefinition,
  textures: ProceduralTextureSet,
): BuiltWorld {
  const root = new THREE.Group();
  const colliders: ColliderAABB[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const occlusionUniforms: OcclusionUniforms = {
    uCamPos: { value: new THREE.Vector3(0, 15, 25) },
    uPlayerPos: { value: new THREE.Vector3(0, 1, 0) },
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // 1. Enriched Sky Dome, Stylized Ocean, Clouds, Sea Life & Shoreline Details
  const seaAndSky = buildSeaAndSkyRig(region.bounds);
  const { oceanMaterial } = seaAndSky;
  root.add(seaAndSky.group);

  const layout = generateCoastalLayout(getBayCurveOffsetZ, getBayCurveSlope, region.bounds);
  const coastalScenery = buildCoastalSceneryRig(region.bounds, textures, layout);
  root.add(coastalScenery.group);
  colliders.push(...coastalScenery.colliders);
  colliders.push(...getCoastalLayoutColliders(layout, region.bounds));

  // 2. Extended Sandy Beach & Inland Terrain
  const sandGeo = trackGeo(createSandGeometry(region));
  const sandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sand,
      color: '#ffffff',
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.receiveShadow = true;
  root.add(sandMesh);

  // 3. Coastal Promenade Walkway & Stone Curb (joins curved farPromenade cleanly at x=22)
  const promDepth = 11.0;
  const promGeo = trackGeo(new THREE.BoxGeometry(118, 0.34, promDepth));
  const promMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.promenadeTile,
      color: '#ffffff',
      roughness: 0.86,
      metalness: 0.03,
    }),
  );
  const promMesh = new THREE.Mesh(promGeo, promMat);
  promMesh.position.set(-36.5, 0.07, region.bounds.promenadeZEnd - promDepth / 2);
  promMesh.receiveShadow = true;
  root.add(promMesh);

  const curbGeo = trackGeo(new THREE.BoxGeometry(118, 0.14, 0.34));
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cfc2ad',
      roughness: 0.82,
    }),
  );
  const curbMesh = new THREE.Mesh(curbGeo, curbMat);
  curbMesh.position.set(-36.5, 0.21, region.bounds.promenadeZEnd + 0.06);
  curbMesh.receiveShadow = true;
  root.add(curbMesh);

  if (region.id === 'my-khe-beach') {
    colliders.push(...buildBeachActivities(root, region.bounds, trackGeo, trackMat));
  }

  // Inland lawn ground under the city skyline towers (behind far sidewalk z = -34)
  const grassGeo = trackGeo(new THREE.BoxGeometry(118, 0.12, 88));
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.grassTile,
      color: '#a9bd8d',
      roughness: 0.94,
    }),
  );
  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  grassMesh.position.set(-36.5, 0.08, -77.5);
  grassMesh.receiveShadow = true;
  root.add(grassMesh);

  // Low courtyard shrubs tucked tightly behind the 4 foreground promenade houses (z = -14.8..-15.4)
  const backdropFoliageGeo = trackGeo(new THREE.DodecahedronGeometry(0.85, 0));
  const backdropFoliageMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.palmLeaf,
      color: '#7da260',
      roughness: 0.88,
    }),
  );
  const backdropCount = 12;
  const backdropTrees = new THREE.InstancedMesh(
    backdropFoliageGeo,
    backdropFoliageMat,
    backdropCount,
  );
  backdropTrees.receiveShadow = true;
  const bDummy = new THREE.Object3D();
  for (let i = 0; i < backdropCount; i++) {
    const bx = -51 + i * 2.95 + Math.sin(i * 1.9) * 0.4;
    const bz = -15.0 - (i % 2) * 0.4;
    const sc = 0.72 + (i % 3) * 0.18;
    bDummy.position.set(bx, 0.24 + sc * 0.55, bz);
    bDummy.rotation.set(0, i * 0.7, 0);
    bDummy.scale.set(sc * 1.1, sc * 1.05, sc * 1.0);
    bDummy.updateMatrix();
    backdropTrees.setMatrixAt(i, bDummy.matrix);
  }
  backdropTrees.instanceMatrix.needsUpdate = true;
  backdropTrees.computeBoundingSphere();
  root.add(backdropTrees);

  // 5. (Ocean mesh is provided by seaAndSky rig)

  // Shared emissive materials controlled by day/night cycle (HDR > 1.0 at dusk/night for selective bloom)
  const windowGlowMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffe3a3',
      emissive: new THREE.Color('#ffaa42'),
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.1,
    }),
  );

  const lampGlowMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff4d2',
      emissive: new THREE.Color('#ffbd59'),
      emissiveIntensity: 0.85,
      roughness: 0.15,
    }),
  );

  if (region.id === 'my-khe-beach') {
    colliders.push(...buildEastSeaPark(
      root, region.bounds, textures, getBayCurveOffsetZ, windowGlowMaterial, trackGeo, trackMat,
    ));
  }

  // Collect AO contact shadow blob placements under buildings & props
  const aoBlobs: Array<{ x: number; y: number; z: number; sx: number; sz: number }> = [];

  // 6. Composite Buildings along the Promenade
  for (const b of region.buildings) {
    const gy = groundHeightAt(b.x, b.z, region.bounds);
    const bGroup = buildCompositeBuilding(b, textures, windowGlowMaterial, occlusionUniforms, gy);
    root.add(bGroup);
    colliders.push({
      id: b.id,
      minX: b.x - b.width / 2 - 0.35,
      maxX: b.x + b.width / 2 + 0.35,
      minZ: b.z - b.depth / 2 - 0.35,
      maxZ: b.z + b.depth / 2 + 0.6,
      tag: 'building',
    });
    aoBlobs.push({
      x: b.x,
      y: gy + 0.015,
      z: b.z + 0.15,
      sx: b.width * 1.48,
      sz: b.depth * 1.52,
    });
  }

  // 7. Interactive Signboards
  for (const sign of region.signboards) {
    const gy = groundHeightAt(sign.x, sign.z, region.bounds);
    const signGroup = buildSignboardProp(sign.x, sign.z, gy, textures);
    root.add(signGroup);
    colliders.push({
      id: sign.id,
      minX: sign.x - 0.72,
      maxX: sign.x + 0.72,
      minZ: sign.z - 0.25,
      maxZ: sign.z + 0.25,
      tag: 'prop',
    });
    aoBlobs.push({ x: sign.x, y: gy + 0.015, z: sign.z, sx: 1.9, sz: 1.0 });
  }

  // 8. Instanced Palm Trees (with camera-occlusion dither fade)
  const trunkParts: THREE.BufferGeometry[] = [];
  const segCount = 5;
  for (let s = 0; s < segCount; s++) {
    const r0 = 0.22 - s * 0.025;
    const r1 = 0.22 - (s + 1) * 0.025;
    const seg = new THREE.CylinderGeometry(r1, r0, 0.88, 7);
    seg.translate(Math.sin(s * 0.25) * 0.16, 0.42 + s * 0.82, 0);
    seg.rotateZ(-s * 0.045);
    trunkParts.push(seg);
  }
  const mergedTrunkGeo = trackGeo(mergeGeometries(trunkParts));
  trunkParts.forEach((g) => g.dispose());

  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.palmBark,
      color: '#ffffff',
      roughness: 0.88,
    }),
  );
  applyCameraOcclusionFade(trunkMat, occlusionUniforms, 1.35);

  const frondParts: THREE.BufferGeometry[] = [];
  const frondCount = 7;
  for (let f = 0; f < frondCount; f++) {
    const angle = (f / frondCount) * Math.PI * 2;
    const frond = new THREE.ConeGeometry(0.45, 2.3, 4);
    frond.scale(1.0, 1.0, 0.22);
    frond.rotateX(Math.PI * 0.62);
    frond.translate(0, 0.05, 1.05);
    frond.rotateY(angle);
    frondParts.push(frond);
  }
  for (let c = 0; c < 3; c++) {
    const ca = (c / 3) * Math.PI * 2 + 0.4;
    const coco = new THREE.SphereGeometry(0.16, 6, 5);
    coco.translate(Math.cos(ca) * 0.2, -0.22, Math.sin(ca) * 0.2);
    frondParts.push(coco);
  }
  const mergedCanopyGeo = trackGeo(mergeGeometries(frondParts));
  frondParts.forEach((g) => g.dispose());

  const canopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.palmLeaf,
      color: '#ffffff',
      roughness: 0.72,
    }),
  );
  applyCameraOcclusionFade(canopyMat, occlusionUniforms, 1.9);

  const palmCount = region.palmTrees.length;
  const palmTrunks = new THREE.InstancedMesh(mergedTrunkGeo, trunkMat, palmCount);
  palmTrunks.castShadow = true;
  palmTrunks.receiveShadow = true;
  const palmCanopies = new THREE.InstancedMesh(mergedCanopyGeo, canopyMat, palmCount);
  palmCanopies.castShadow = true;

  const palmBaseMatrices: THREE.Matrix4[] = [];
  const palmPhases: number[] = [];
  const dummy = new THREE.Object3D();
  const tempColor = new THREE.Color();

  region.palmTrees.forEach((p, idx) => {
    const sc = p.scale ?? 1.0;
    const ry = p.rotationY ?? 0;
    const gy = groundHeightAt(p.x, p.z, region.bounds);

    dummy.position.set(p.x, gy - 0.04, p.z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);

    const crownOffset = new THREE.Vector3(0.28 * sc, 4.35 * sc, 0).applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      ry,
    );
    dummy.position.set(p.x + crownOffset.x, gy + crownOffset.y, p.z + crownOffset.z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    palmCanopies.setMatrixAt(idx, dummy.matrix);
    palmBaseMatrices.push(dummy.matrix.clone());
    palmPhases.push(idx * 0.85);

    tempColor.setHSL(0.26 + ((idx % 5) - 2) * 0.012, 0.45, 0.88 + (idx % 3) * 0.04);
    palmCanopies.setColorAt(idx, tempColor);

    aoBlobs.push({ x: p.x, y: gy + 0.015, z: p.z, sx: 1.5 * sc, sz: 1.5 * sc });

    if (
      p.x >= region.bounds.playableMinX &&
      p.x <= region.bounds.playableMaxX &&
      p.z >= region.bounds.playableMinZ &&
      p.z <= region.bounds.playableMaxZ
    ) {
      colliders.push({
        id: `palm-${idx}`,
        minX: p.x - 0.35,
        maxX: p.x + 0.35,
        minZ: p.z - 0.35,
        maxZ: p.z + 0.35,
        tag: 'tree',
      });
    }
  });
  palmTrunks.instanceMatrix.needsUpdate = true;
  palmCanopies.instanceMatrix.needsUpdate = true;
  if (palmCanopies.instanceColor) palmCanopies.instanceColor.needsUpdate = true;
  palmTrunks.computeBoundingSphere();
  palmCanopies.computeBoundingSphere();
  root.add(palmTrunks, palmCanopies);

  // 9. Instanced Beach Umbrellas & Lounge Mats
  const umbPoleParts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.05, 0.06, 2.25, 7)];
  umbPoleParts[0].translate(0, 1.125, 0);
  const lounger = new THREE.BoxGeometry(0.85, 0.14, 1.75);
  lounger.translate(0.75, 0.07, 0);
  umbPoleParts.push(lounger);
  const mergedUmbBaseGeo = trackGeo(mergeGeometries(umbPoleParts));
  umbPoleParts.forEach((g) => g.dispose());

  const umbBaseMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodPlank,
      color: '#be9768',
      roughness: 0.74,
    }),
  );

  const umbTopGeo = trackGeo(new THREE.ConeGeometry(1.45, 0.58, 8));
  umbTopGeo.translate(0, 2.15, 0);
  const umbTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.umbrellaStripe,
      color: '#ffffff',
      roughness: 0.62,
    }),
  );
  applyCameraOcclusionFade(umbTopMat, occlusionUniforms, 1.5);

  const umbCount = region.umbrellas.length;
  const umbBases = new THREE.InstancedMesh(mergedUmbBaseGeo, umbBaseMat, umbCount);
  const umbTops = new THREE.InstancedMesh(umbTopGeo, umbTopMat, umbCount);
  umbBases.castShadow = true;
  umbBases.receiveShadow = true;
  umbTops.castShadow = true;

  const umbColors = ['#f5f0e6', '#fae0b8', '#cdebe4'];
  region.umbrellas.forEach((u, idx) => {
    const gy = groundHeightAt(u.x, u.z, region.bounds);
    dummy.position.set(u.x, gy, u.z);
    dummy.rotation.set(0, u.rotationY ?? 0, 0);
    dummy.scale.setScalar(u.scale ?? 1);
    dummy.updateMatrix();
    umbBases.setMatrixAt(idx, dummy.matrix);
    umbTops.setMatrixAt(idx, dummy.matrix);

    tempColor.set(umbColors[(u.variant ?? idx) % umbColors.length]);
    umbTops.setColorAt(idx, tempColor);

    aoBlobs.push({ x: u.x + 0.35, y: gy + 0.015, z: u.z, sx: 2.8, sz: 2.4 });

    colliders.push({
      id: `umbrella-${idx}`,
      minX: u.x - 0.55,
      maxX: u.x + 0.55,
      minZ: u.z - 0.55,
      maxZ: u.z + 0.55,
      tag: 'prop',
    });
  });
  umbBases.instanceMatrix.needsUpdate = true;
  umbTops.instanceMatrix.needsUpdate = true;
  if (umbTops.instanceColor) umbTops.instanceColor.needsUpdate = true;
  umbBases.computeBoundingSphere();
  umbTops.computeBoundingSphere();
  root.add(umbBases, umbTops);

  // 10. Instanced Thuyền Thúng
  const boatProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.75, 0.04),
    new THREE.Vector2(1.05, 0.35),
    new THREE.Vector2(1.12, 0.62),
    new THREE.Vector2(0.98, 0.62),
    new THREE.Vector2(0.88, 0.35),
    new THREE.Vector2(0.58, 0.1),
    new THREE.Vector2(0.0, 0.08),
  ];
  const boatLathe = new THREE.LatheGeometry(boatProfile, 14);
  const oar = new THREE.BoxGeometry(0.08, 0.05, 1.85);
  oar.rotateY(0.35);
  oar.translate(0.15, 0.62, 0);
  const mergedBoatGeo = trackGeo(mergeGeometries([boatLathe, oar]));
  boatLathe.dispose();
  oar.dispose();

  const boatMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.basketWeave,
      color: '#ffffff',
      roughness: 0.78,
    }),
  );
  const boatCount = region.basketBoats.length;
  const boatHulls = new THREE.InstancedMesh(mergedBoatGeo, boatMat, boatCount);
  boatHulls.castShadow = true;
  boatHulls.receiveShadow = true;

  const boatBaseMatrices: THREE.Matrix4[] = [];
  const boatZ: number[] = [];

  region.basketBoats.forEach((b, idx) => {
    const gy = groundHeightAt(b.x, b.z, region.bounds);
    dummy.position.set(b.x, gy - 0.02, b.z);
    dummy.rotation.set(0.06, b.rotationY ?? 0, 0.04);
    dummy.scale.setScalar(b.scale ?? 1);
    dummy.updateMatrix();
    boatHulls.setMatrixAt(idx, dummy.matrix);
    boatBaseMatrices.push(dummy.matrix.clone());
    boatZ.push(b.z);

    aoBlobs.push({ x: b.x, y: gy + 0.012, z: b.z, sx: 2.35, sz: 2.35 });

    colliders.push({
      id: `boat-${idx}`,
      minX: b.x - 1.05,
      maxX: b.x + 1.05,
      minZ: b.z - 1.05,
      maxZ: b.z + 1.05,
      tag: 'prop',
    });
  });
  boatHulls.instanceMatrix.needsUpdate = true;
  boatHulls.computeBoundingSphere();
  root.add(boatHulls);

  // 11. Instanced Promenade Street Lamps + Warm Night PointLights
  const lampBase = new THREE.CylinderGeometry(0.16, 0.22, 0.35, 8);
  lampBase.translate(0, 0.175, 0);
  const lampStem = new THREE.CylinderGeometry(0.06, 0.09, 2.75, 8);
  lampStem.translate(0, 1.55, 0);
  const lampArm = new THREE.BoxGeometry(0.1, 0.08, 0.55);
  lampArm.translate(0, 2.9, 0.22);
  const lampCap = new THREE.ConeGeometry(0.28, 0.22, 6);
  lampCap.translate(0, 2.86, 0.44);
  const mergedLampPostGeo = trackGeo(mergeGeometries([lampBase, lampStem, lampArm, lampCap]));
  lampBase.dispose();
  lampStem.dispose();
  lampArm.dispose();
  lampCap.dispose();

  const lampPostMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#25313d',
      roughness: 0.45,
      metalness: 0.65,
    }),
  );
  const lampBulbGeo = trackGeo(new THREE.OctahedronGeometry(0.18, 0));
  lampBulbGeo.translate(0, 2.66, 0.44);

  const lampCount = region.streetLamps.length;
  const lampPosts = new THREE.InstancedMesh(mergedLampPostGeo, lampPostMat, lampCount);
  const lampBulbs = new THREE.InstancedMesh(lampBulbGeo, lampGlowMaterial, lampCount);
  lampPosts.castShadow = true;

  const lampPointLights: THREE.PointLight[] = [];

  region.streetLamps.forEach((l, idx) => {
    const gy = groundHeightAt(l.x, l.z, region.bounds);
    dummy.position.set(l.x, gy, l.z);
    dummy.rotation.set(0, l.rotationY ?? 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lampPosts.setMatrixAt(idx, dummy.matrix);
    lampBulbs.setMatrixAt(idx, dummy.matrix);

    aoBlobs.push({ x: l.x, y: gy + 0.015, z: l.z, sx: 0.9, sz: 0.9 });

    colliders.push({
      id: `lamp-${idx}`,
      minX: l.x - 0.25,
      maxX: l.x + 0.25,
      minZ: l.z - 0.25,
      maxZ: l.z + 0.25,
      tag: 'prop',
    });

    if (idx < 7 && idx % 2 === 0) {
      const pl = new THREE.PointLight('#ffae4a', 0, 12, 1.8);
      pl.position.set(l.x, gy + 2.6, l.z + 0.45);
      root.add(pl);
      lampPointLights.push(pl);
    }
  });
  lampPosts.instanceMatrix.needsUpdate = true;
  lampBulbs.instanceMatrix.needsUpdate = true;
  lampPosts.computeBoundingSphere();
  lampBulbs.computeBoundingSphere();
  root.add(lampPosts, lampBulbs);

  // 12. Instanced Promenade Benches
  const benchSeat = new THREE.BoxGeometry(1.6, 0.1, 0.55);
  benchSeat.translate(0, 0.45, 0);
  const benchBack = new THREE.BoxGeometry(1.6, 0.42, 0.08);
  benchBack.translate(0, 0.72, -0.24);
  const legL = new THREE.BoxGeometry(0.1, 0.45, 0.48);
  legL.translate(-0.65, 0.225, 0);
  const legR = new THREE.BoxGeometry(0.1, 0.45, 0.48);
  legR.translate(0.65, 0.225, 0);
  const mergedBenchGeo = trackGeo(mergeGeometries([benchSeat, benchBack, legL, legR]));
  benchSeat.dispose();
  benchBack.dispose();
  legL.dispose();
  legR.dispose();

  const benchMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodPlank,
      color: '#c98d5c',
      roughness: 0.74,
    }),
  );
  const benchCount = region.benches.length;
  const benchesMesh = new THREE.InstancedMesh(mergedBenchGeo, benchMat, benchCount);
  benchesMesh.castShadow = true;
  benchesMesh.receiveShadow = true;

  region.benches.forEach((b, idx) => {
    const gy = groundHeightAt(b.x, b.z, region.bounds);
    dummy.position.set(b.x, gy, b.z);
    dummy.rotation.set(0, b.rotationY ?? 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    benchesMesh.setMatrixAt(idx, dummy.matrix);

    aoBlobs.push({ x: b.x, y: gy + 0.015, z: b.z, sx: 2.1, sz: 1.0 });

    colliders.push({
      id: `bench-${idx}`,
      minX: b.x - 0.85,
      maxX: b.x + 0.85,
      minZ: b.z - 0.35,
      maxZ: b.z + 0.35,
      tag: 'prop',
    });
  });
  benchesMesh.instanceMatrix.needsUpdate = true;
  benchesMesh.computeBoundingSphere();
  root.add(benchesMesh);

  // 13. Instanced Coastal Rocks
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(0.75, 0));
  rockGeo.scale(1.2, 0.65, 1.0);
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#7c7770',
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const rockCount = region.rocks.length;
  const rocksMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocksMesh.castShadow = true;
  rocksMesh.receiveShadow = true;
  region.rocks.forEach((r, idx) => {
    const gy = groundHeightAt(r.x, r.z, region.bounds);
    const sc = r.scale ?? 1.0;
    dummy.position.set(r.x, gy + 0.15 * sc, r.z);
    dummy.rotation.set(0.1 * idx, r.rotationY ?? 0, 0.05 * idx);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    rocksMesh.setMatrixAt(idx, dummy.matrix);

    tempColor.setHSL(0.08, 0.08, 0.48 + (idx % 4) * 0.06);
    rocksMesh.setColorAt(idx, tempColor);

    aoBlobs.push({ x: r.x, y: gy + 0.015, z: r.z, sx: 1.7 * sc, sz: 1.5 * sc });

    const maxColliderZ = region.bounds.swimMaxZ ?? region.bounds.playableMaxZ;
    if (
      r.x >= region.bounds.playableMinX &&
      r.x <= region.bounds.playableMaxX &&
      r.z >= region.bounds.playableMinZ &&
      r.z <= maxColliderZ
    ) {
      colliders.push({
        id: `rock-${idx}`,
        minX: r.x - 0.65 * sc,
        maxX: r.x + 0.65 * sc,
        minZ: r.z - 0.55 * sc,
        maxZ: r.z + 0.55 * sc,
        tag: 'prop',
      });
    }
  });
  rocksMesh.instanceMatrix.needsUpdate = true;
  if (rocksMesh.instanceColor) rocksMesh.instanceColor.needsUpdate = true;
  rocksMesh.computeBoundingSphere();
  root.add(rocksMesh);

  // 14. Instanced Soft AO Contact Shadow Blobs at base of buildings, trees, umbrellas, boats & props
  const aoGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
  );
  const aoMesh = new THREE.InstancedMesh(aoGeo, aoMat, aoBlobs.length);
  aoBlobs.forEach((blob, idx) => {
    dummy.position.set(blob.x, blob.y, blob.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(blob.sx, 1, blob.sz);
    dummy.updateMatrix();
    aoMesh.setMatrixAt(idx, dummy.matrix);
  });
  aoMesh.instanceMatrix.needsUpdate = true;
  aoMesh.computeBoundingSphere();
  root.add(aoMesh);

  const swayQuat = new THREE.Quaternion();
  const swayEuler = new THREE.Euler();
  const matPos = new THREE.Vector3();
  const matQuat = new THREE.Quaternion();
  const matScale = new THREE.Vector3();
  const matWork = new THREE.Matrix4();
  const waterColors = {
    foam: oceanMaterial.uniforms.uFoamColor.value as THREE.Color,
    shallow: oceanMaterial.uniforms.uShallowColor.value as THREE.Color,
  };

  return {
    root,
    colliders,
    coastalScenery,
    occlusionUniforms,
    animateProps: (elapsed) => {
      // Animate palm fronds swaying gently in sea breeze
      for (let i = 0; i < palmBaseMatrices.length; i++) {
        palmBaseMatrices[i].decompose(matPos, matQuat, matScale);
        const sway = Math.sin(elapsed * 1.45 + palmPhases[i]) * 0.045;
        swayEuler.set(sway * 0.6, 0, sway);
        swayQuat.setFromEuler(swayEuler);
        matQuat.multiply(swayQuat);
        matWork.compose(matPos, matQuat, matScale);
        palmCanopies.setMatrixAt(i, matWork);
      }
      palmCanopies.instanceMatrix.needsUpdate = true;

      // Gentle rock for basket boats near shoreline
      for (let i = 0; i < boatBaseMatrices.length; i++) {
        boatBaseMatrices[i].decompose(matPos, matQuat, matScale);
        const nearWater = boatZ[i] >= 5.7 ? 1 : 0.25;
        const roll = Math.sin(elapsed * 1.6 + i * 1.3) * 0.05 * nearWater;
        swayEuler.set(roll, 0, roll * 0.7);
        swayQuat.setFromEuler(swayEuler);
        matQuat.multiply(swayQuat);
        matWork.compose(matPos, matQuat, matScale);
        boatHulls.setMatrixAt(i, matWork);
      }
      boatHulls.instanceMatrix.needsUpdate = true;
    },
    updateEnvironment: (frame, dt, elapsed, cameraYaw, quality, playerX, playerZ, playerMoving) => {
      const { sample, zenithColor, horizonColor, sunDirection, sunColor, cloudColor } = frame;
      seaAndSky.update(dt, elapsed, cameraYaw, quality, sample, zenithColor, horizonColor,
        sunDirection, sunColor, cloudColor, playerX, playerZ, playerMoving);
      coastalScenery.update(dt, elapsed, cameraYaw, quality, sample, horizonColor);

      const { nightFactor, goldenFactor } = sample;
      const lampWarmth = Math.max(0, (nightFactor - 0.08) / 0.92 + goldenFactor * 0.42);
      lampGlowMaterial.emissiveIntensity = 0.65 + lampWarmth * 3.1;
      windowGlowMaterial.emissiveIntensity = 0.42 + lampWarmth * 1.9;
      const intensity = Math.max(0, lampWarmth * 4.2 * (1 - (1 - nightFactor) * 0.62));
      for (const lamp of lampPointLights) lamp.intensity = intensity;
    },
    getWaterColors: () => waterColors,
    dispose: () => {
      root.remove(seaAndSky.group, coastalScenery.group);
      seaAndSky.dispose();
      coastalScenery.dispose();
      disposeOwnedMeshes(root, disposableGeos, disposableMats);
    },
  };
}
