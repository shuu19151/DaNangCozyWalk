import type { PedestrianTraffic } from './pedestrianTraffic';
import { AVENUE_ROAD_Y, AVENUE_SIDEWALK_Y, STRAIGHT_MEDIAN } from '../data/avenueWalk';
import { createStaticBoxBatch } from './mergeStatic';
import { reserveArea } from './buildings/placement';
import { buildBoulevardBuildings } from './buildings/boulevardBuildings';
import { applyGrassWorldUVs, GRASS_TILE_METERS } from './foliage';
import { buildCrosswalkMarks, type CrosswalkMark } from './street/crosswalk';
import { addJunctionArm, type JunctionArmSpec, type LaneArrowKind } from './street/junctionArm';
import { buildBoulevardFurniture, buildBoulevardLamps, buildBoulevardPalms } from './street/boulevardRoadside';
import { buildMedianNose, MEDIAN_NOSE_SPEC, shouldSkipCrosswalkStripe } from './street/medianNose';
import { shouldSkipCoastalCrosswalkStripe } from './street/coastalMedianNose';
import { createShrubBlossomTexture, createShrubLeafTexture } from './foliage/textures';
import * as THREE from 'three';
import {
  AVENUE_COAST_CROSSING_HALF_WIDTH, AVENUE_COAST_CROSSING_X, AVENUE_CORNER_OUTER_X,
  AVENUE_CORNER_RADIUS, AVENUE_FAR_SIDEWALK_BACK_Z, AVENUE_INLAND_CROSSING_HALF_WIDTH,
  AVENUE_INLAND_CROSSING_Z, AVENUE_SIDEWALK_START_Z, EAST_SEA_PARK,
} from '../data/eastSeaPark';
import {
  AVENUE_HALF_WIDTH, AVENUE_LANE_DIVIDERS, AVENUE_MEDIAN_HALF_WIDTH, AVENUE_SIDEWALK_WIDTH, COASTAL_ROAD_EDGES,
} from '../data/roadDimensions';
import {
  AVENUE_ROUTE_LENGTH,
} from '../data/avenueRoute';
import type { ColliderAABB, QualityLevel } from '../types/game';
import { buildInlandAvenue } from './inlandAvenue';
import { buildBoulevardTraffic } from './boulevardTraffic';
import { buildTrafficSignals, type SignalState } from './street/trafficSignals';
import { buildAvenueStreetscape } from './streetscape';
import { createCurbRampBatch } from './street/curb';
import { RAISED_ROAD_CURB } from './street/curbProfiles';
import { avenueFrameAt, type DayCycleSample } from './math';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;

export interface CityBoulevardRig {
  colliders: ColliderAABB[];
  update: (
    dt: number,
    elapsed: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    horizonColor: THREE.Color,
  ) => SignalState;
  dispose: () => void;
}

function makeLaneArrowTexture(kind: 'straight' | 'left' | 'right' | 'leftStraight'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 128);
  ctx.fillStyle = '#e7e1cf';
  ctx.strokeStyle = '#e7e1cf';
  ctx.lineWidth = 8;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  if (kind === 'straight' || kind === 'leftStraight') {
    ctx.fillRect(28, 38, 8, 78);
    ctx.beginPath();
    ctx.moveTo(32, 10);
    ctx.lineTo(14, 42);
    ctx.lineTo(50, 42);
    ctx.closePath();
    ctx.fill();
  }
  if (kind === 'left' || kind === 'leftStraight') {
    ctx.beginPath();
    ctx.moveTo(32, kind === 'left' ? 114 : 92);
    ctx.lineTo(32, 62);
    ctx.quadraticCurveTo(32, 46, 18, 46);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 46);
    ctx.lineTo(22, 32);
    ctx.lineTo(22, 60);
    ctx.closePath();
    ctx.fill();
  }
  if (kind === 'right') {
    ctx.beginPath();
    ctx.moveTo(32, 114);
    ctx.lineTo(32, 62);
    ctx.quadraticCurveTo(32, 46, 46, 46);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(60, 46);
    ctx.lineTo(42, 32);
    ctx.lineTo(42, 60);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}


function makeHorizonGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 60, 8, 128, 56, 128);
  grad.addColorStop(0, 'rgba(255, 196, 120, 0.58)');
  grad.addColorStop(0.5, 'rgba(220, 152, 92, 0.22)');
  grad.addColorStop(1, 'rgba(90, 80, 110, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFarMountainTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.beginPath();
  ctx.moveTo(0, 64);
  const pts: Array<[number, number]> = [
    [0, 50],
    [24, 38],
    [52, 44],
    [82, 26],
    [110, 32],
    [136, 18],
    [164, 28],
    [198, 22],
    [228, 36],
    [256, 46],
  ];
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(256, 64);
  ctx.closePath();
  ctx.fillStyle = '#4e6f8c';
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

export function mapAsphaltUVs(
  geometry: THREE.BufferGeometry,
  offsetX = 0,
  offsetZ = 0,
  scaleX = 1,
  scaleZ = 1,
) {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (offsetX + position.getX(i) * scaleX) / 6.5,
      (offsetZ + position.getZ(i) * scaleZ) / 6.5);
  }
}

export function mapSidewalkUVs(
  geometry: THREE.BufferGeometry,
  offsetX = 0,
  offsetZ = 0,
  scaleX = 1,
  scaleZ = 1,
) {
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (offsetX + position.getX(i) * scaleX) / 3.6,
      (offsetZ + position.getZ(i) * scaleZ) / 3.6);
  }
}

/**
 * Reworked grand inland boulevard (Phạm Văn Đồng) and its channelized T-junction
 * with the coastal road (Võ Nguyên Giáp).
 */
export function buildCityBoulevard(
  group: THREE.Group,
  asphalt: THREE.MeshStandardMaterial,
  sidewalk: THREE.Material,
  grass: THREE.Material,
  palmBark: THREE.Texture,
  palmLeaf: THREE.Texture,
  trackGeo: TrackGeometry,
  trackMat: TrackMaterial,
  pedestrians: PedestrianTraffic,
  shrubTextures?: { leaf: THREE.Texture; blossom: THREE.Texture },
): CityBoulevardRig {
  const { secondJunctionZ, sideStreetXs } = EAST_SEA_PARK;
  const halfW = AVENUE_HALF_WIDTH;
  const colliders: ColliderAABB[] = [];
  const ownTextures: THREE.Texture[] = [];
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownTextures.push(t);
    return t;
  };

  const blvdGroup = new THREE.Group();
  blvdGroup.name = 'city-boulevard-rig';
  group.add(blvdGroup);

  // Materials
  const crossingMarks: CrosswalkMark[] = [];
  const markingWhite = trackMat(new THREE.MeshBasicMaterial({ name: 'map-road-marking', color: '#e6e0ce' }));
  const markingYellow = trackMat(new THREE.MeshBasicMaterial({ color: '#ebc34d' }));
  const curbMat = trackMat(new THREE.MeshStandardMaterial({
    color: '#e2ddd0',
    emissive: '#3a362e',
    emissiveIntensity: 0.04,
    roughness: 0.78,
  }));
  const sidewalkTileMat = sidewalk;
  const setbackConcreteMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c4bcb0', roughness: 0.88 }));
  const sandLotMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d7c39c', roughness: 0.96 }));
  const steelMat = trackMat(new THREE.MeshStandardMaterial({ color: '#455059', roughness: 0.46, metalness: 0.58 }));
  const fenceBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b6da3', roughness: 0.55, metalness: 0.2 }));
  const craneYellowMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e2a72b', roughness: 0.5, metalness: 0.35 }));
  const darkRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: '#535c63', roughness: 0.85 }));
  const lobbyGlowMat = trackMat(new THREE.MeshStandardMaterial({
    color: '#9a7c51', emissive: '#a06533', emissiveIntensity: 0.38, roughness: 0.4,
  }));
  const glassTintMat = trackMat(new THREE.MeshStandardMaterial({ color: '#4e7891', roughness: 0.28, metalness: 0.3 }));

  const groundUnit = trackGeo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

  function strip(
    x: number,
    z: number,
    width: number,
    length: number,
    y: number,
    material: THREE.Material,
    rotY = 0,
  ) {
    const isAsphaltOrGrass = material === asphalt || material === grass;
    const isSidewalk = material === sidewalkTileMat;
    const geometry = isAsphaltOrGrass || isSidewalk ? trackGeo(groundUnit.clone()) : groundUnit;
    if (isAsphaltOrGrass) {
      mapAsphaltUVs(geometry, x, z, width, length);
    } else if (isSidewalk) {
      mapSidewalkUVs(geometry, x, z, width, length);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, 1, length);
    mesh.rotation.y = rotY;
    mesh.receiveShadow = true;
    blvdGroup.add(mesh);
    return mesh;
  }

  const { add: addBox, flush: flushStaticBoxes } = createStaticBoxBatch(blvdGroup, trackGeo);

  // ============================================================================
  // 1. GRAND BOULEVARD ASPHALT & SECOND INTERSECTION (straight to horizon)
  // ============================================================================
  const { seaRoadZ: mouthZ, landRoadZ: coastalEdgeZ } = COASTAL_ROAD_EDGES;
  const stub = avenueFrameAt(AVENUE_ROUTE_LENGTH, 0);
  const farHorizonZ = stub.z - 28;
  const inlandSeamZ = secondJunctionZ - 6.5;
  const farGroundLen = coastalEdgeZ - farHorizonZ;

  // Extended flat urban ground apron behind the coastal road down to the horizon
  strip(36, (coastalEdgeZ + farHorizonZ) / 2, 232, farGroundLen, 0.18, grass);

  // Main T-junction asphalt box (widened for slip lanes and large curb-return radii)
  const junctionBoxW = (halfW + 10.5) * 2;
  strip(0, (mouthZ + coastalEdgeZ) / 2, junctionBoxW, mouthZ - coastalEdgeZ, 0.305, asphalt);

  // Dead-straight grand boulevard asphalt (27 tiles wide, extending far inland)
  strip(0, (coastalEdgeZ + inlandSeamZ) / 2, halfW * 2, coastalEdgeZ - inlandSeamZ, AVENUE_ROAD_Y, asphalt);

  // Compact asphalt under-apron tucked beneath each rounded sidewalk corner arc
  // so no grass peeks through between the avenue and coastal road edges.
  const cornerRadius = AVENUE_CORNER_RADIUS;
  for (const side of [-1, 1]) {
    const padSize = cornerRadius + 0.6;
    strip(
      side * (halfW + padSize * 0.5 - 0.1),
      coastalEdgeZ - padSize * 0.5 + 0.1,
      padSize,
      padSize,
      0.336,
      asphalt,
    );
  }

  // Second signalized intersection cross street (z = -108)
  strip(0, secondJunctionZ, 152, 13.0, 0.342, asphalt);
  // Secondary parallel side streets
  for (const sx of sideStreetXs) {
    strip(sx, (coastalEdgeZ + secondJunctionZ) / 2, 6.2, coastalEdgeZ - secondJunctionZ, 0.341, asphalt);
  }

  reserveArea('second-junction-cross-street', 'road', 0, secondJunctionZ, 152, 13.0);
  for (const sx of sideStreetXs) {
    reserveArea(`side-street-${sx}`, 'road', sx, (coastalEdgeZ + secondJunctionZ) / 2, 6.2, coastalEdgeZ - secondJunctionZ);
  }
  reserveArea('second-junction-roundabout', 'road', 0, secondJunctionZ, 8.1, 8.1); // island + ring, r = 4.05

  // Small landscaped round island at the center of the second intersection (0, -108)
  const roundCurb = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.2, 3.4, 0.18, 20)),
    curbMat,
  );
  roundCurb.position.set(0, 0.42, secondJunctionZ);
  roundCurb.receiveShadow = true;
  const roundGrass = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.85, 2.85, 0.06, 20)),
    grass,
  );
  roundGrass.position.set(0, 0.51, secondJunctionZ);
  const roundRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(3.75, 4.05, 24).rotateX(-Math.PI / 2)),
    markingWhite,
  );
  roundRing.position.set(0, 0.352, secondJunctionZ);
  blvdGroup.add(roundCurb, roundGrass, roundRing);

  // ============================================================================
  // 2. CONTINUOUS ROUNDED-CORNER SIDEWALKS, RAISED CURBS & CROSSWALK RAMPS
  // ============================================================================
  const sidewalkW = AVENUE_SIDEWALK_WIDTH;
  const sidewalkY = AVENUE_SIDEWALK_Y;
  const sidewalkEndZ = secondJunctionZ + 6.8;
  const farBackZ = AVENUE_FAR_SIDEWALK_BACK_Z;
  const cornerOuterX = AVENUE_CORNER_OUTER_X;
  const { width: curbW, bottomY: curbBottomY, topY: curbTopY } = RAISED_ROAD_CURB;
  const curbH = curbTopY - curbBottomY;
  const curbMidY = (curbBottomY + curbTopY) * 0.5;
  const inlandCrossNorth = AVENUE_INLAND_CROSSING_Z - AVENUE_INLAND_CROSSING_HALF_WIDTH;
  const inlandCrossSouth = AVENUE_INLAND_CROSSING_Z + AVENUE_INLAND_CROSSING_HALF_WIDTH;
  const coastCrossOuter = Math.abs(AVENUE_COAST_CROSSING_X) + AVENUE_COAST_CROSSING_HALF_WIDTH;
  const coastCrossInner = Math.abs(AVENUE_COAST_CROSSING_X) - AVENUE_COAST_CROSSING_HALF_WIDTH;

  const sidewalkSegments: Array<[number, number]> = [
    [AVENUE_SIDEWALK_START_Z, sidewalkEndZ],
  ];

  const { addRamp: addCurbRamp, finish: finishCurbRamps } =
    createCurbRampBatch(blvdGroup, groundUnit, trackGeo, trackMat);
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));

  for (const side of [-1, 1]) {
    // 1) Single continuous L-shaped sidewalk joining coastal & avenue arms with a rounded road-side corner.
    // Note: in THREE.Shape prior to rotateX(-PI/2), shapeY = -worldZ, and CCW winding gives +Y normal.
    const swShape = new THREE.Shape();
    const yRoad = -coastalEdgeZ; // 32.4
    const yBack = -farBackZ; // 35.4
    const yEnd = -sidewalkEndZ; // 101.2
    const arcCenterY = yRoad + cornerRadius; // 34.4

    if (side === -1) {
      swShape.moveTo(-cornerOuterX, yRoad);
      swShape.lineTo(-halfW - cornerRadius, yRoad);
      swShape.absarc(-halfW - cornerRadius, arcCenterY, cornerRadius, -Math.PI / 2, 0, false);
      swShape.lineTo(-halfW, yEnd);
      swShape.lineTo(-halfW - sidewalkW, yEnd);
      swShape.lineTo(-halfW - sidewalkW, yBack);
      swShape.lineTo(-cornerOuterX, yBack);
      swShape.closePath();
    } else {
      swShape.moveTo(halfW + cornerRadius, yRoad);
      swShape.lineTo(cornerOuterX, yRoad);
      swShape.lineTo(cornerOuterX, yBack);
      swShape.lineTo(halfW + sidewalkW, yBack);
      swShape.lineTo(halfW + sidewalkW, yEnd);
      swShape.lineTo(halfW, yEnd);
      swShape.lineTo(halfW, arcCenterY);
      swShape.absarc(halfW + cornerRadius, arcCenterY, cornerRadius, Math.PI, Math.PI * 1.5, false);
      swShape.closePath();
    }

    const swGeo = trackGeo(new THREE.ShapeGeometry(swShape, 14).rotateX(-Math.PI / 2));
    mapSidewalkUVs(swGeo);
    const swMesh = new THREE.Mesh(swGeo, sidewalkTileMat);
    swMesh.position.y = sidewalkY;
    swMesh.receiveShadow = true;
    blvdGroup.add(swMesh);

    // 2) Continuous slightly raised 3D curb along horizontal coastal arm, around rounded corner, and up avenue arm.
    const addCurbBar = (w: number, d: number, cx: number, cz: number) => {
      if (w <= 0.01 || d <= 0.01) return;
      const bar = new THREE.Mesh(unitBoxGeo, curbMat);
      bar.position.set(cx, curbMidY, cz);
      bar.scale.set(w, curbH, d);
      bar.receiveShadow = true;
      blvdGroup.add(bar);
    };

    // Horizontal coastal curb broken cleanly at the coastal crosswalk (±22.5 ± 1.2)
    const outerStubW = cornerOuterX - coastCrossOuter;
    if (outerStubW > 0.02) {
      addCurbBar(outerStubW, curbW, side * (coastCrossOuter + outerStubW * 0.5), coastalEdgeZ - curbW * 0.5);
    }
    const innerRunW = coastCrossInner - (halfW + cornerRadius);
    if (innerRunW > 0.02) {
      addCurbBar(innerRunW, curbW, side * (halfW + cornerRadius + innerRunW * 0.5), coastalEdgeZ - curbW * 0.5);
    }

    // Smooth extruded quarter-circle rounded corner curb arc
    const arcShape = new THREE.Shape();
    const rOut = cornerRadius;
    const rIn = cornerRadius - curbW;
    const acx = side * (halfW + cornerRadius);
    if (side === -1) {
      arcShape.absarc(acx, arcCenterY, rOut, -Math.PI / 2, 0, false);
      arcShape.absarc(acx, arcCenterY, rIn, 0, -Math.PI / 2, true);
    } else {
      arcShape.absarc(acx, arcCenterY, rOut, Math.PI, Math.PI * 1.5, false);
      arcShape.absarc(acx, arcCenterY, rIn, Math.PI * 1.5, Math.PI, true);
    }
    arcShape.closePath();
    const arcCurbGeo = trackGeo(
      new THREE.ExtrudeGeometry(arcShape, { depth: curbH, bevelEnabled: false, curveSegments: 14 })
        .rotateX(-Math.PI / 2),
    );
    const arcCurb = new THREE.Mesh(arcCurbGeo, curbMat);
    arcCurb.position.y = curbBottomY;
    arcCurb.receiveShadow = true;
    blvdGroup.add(arcCurb);

    // Vertical avenue curb broken cleanly at the inland crosswalk (z = -35.8 ± 1.3)
    const southStubLen = (coastalEdgeZ - cornerRadius) - inlandCrossSouth;
    if (southStubLen > 0.02) {
      addCurbBar(curbW, southStubLen, side * (halfW + curbW * 0.5), inlandCrossSouth + southStubLen * 0.5);
    }
    const northRunLen = inlandCrossNorth - sidewalkEndZ;
    addCurbBar(curbW, northRunLen, side * (halfW + curbW * 0.5), (inlandCrossNorth + sidewalkEndZ) * 0.5);

    // 3) Curb ramps lined up with each crosswalk (no poles or props in front)
    // Far-side coastal crosswalk ramp (x = ±22.5, sloping +Z toward the coastal carriageway)
    addCurbRamp(side * 22.5, coastalEdgeZ - 0.44, AVENUE_COAST_CROSSING_HALF_WIDTH * 2, 0.92, 0.382, 0.308, 0);
    // Near-side coastal crosswalk ramp (x = ±22.5, sloping +Z from road lip to promenade)
    addCurbRamp(side * 22.5, mouthZ + 0.36, AVENUE_COAST_CROSSING_HALF_WIDTH * 2, 0.74, 0.312, 0.242, 0);
    // Inland avenue crosswalk ramp (z = -35.8, sloping inward toward the avenue asphalt)
    addCurbRamp(
      side * (halfW + 0.44),
      AVENUE_INLAND_CROSSING_Z,
      AVENUE_INLAND_CROSSING_HALF_WIDTH * 2,
      0.9,
      0.382,
      0.342,
      side === -1 ? Math.PI / 2 : -Math.PI / 2,
    );

    // Solid white road edge line & inner yellow median edge line (between stop lines)
    const markingStartZ = MEDIAN_NOSE_SPEC.markingCutoff;
    const markingEndZ = secondJunctionZ + 10.5;
    const lineLen = markingStartZ - markingEndZ;
    const lineMidZ = (markingStartZ + markingEndZ) * 0.5;
    strip(side * (halfW - 0.35), lineMidZ, 0.16, lineLen, 0.348, markingWhite);
    strip(side * 2.15, lineMidZ, 0.14, lineLen, 0.348, markingYellow);
  }

  finishCurbRamps();

  // Wide planted boulevard median (3.6 tiles wide) with gaps & left-turn pockets at intersections
  const medianW = AVENUE_MEDIAN_HALF_WIDTH * 2;
  const medianSegments = [STRAIGHT_MEDIAN];
  for (const [zStart, zEnd] of medianSegments) {
    const len = zStart - zEnd;
    const midZ = (zStart + zEnd) / 2;
    addBox(medianW, 0.14, len, 0, 0.4, midZ, curbMat);
    const medianTurfGeo = trackGeo(new THREE.PlaneGeometry(medianW - 0.52, len - 0.5));
    medianTurfGeo.rotateX(-Math.PI / 2);
    applyGrassWorldUVs(medianTurfGeo, GRASS_TILE_METERS, undefined, 0, midZ);
    const medianTurf = new THREE.Mesh(medianTurfGeo, grass);
    medianTurf.position.set(0, 0.475, midZ);
    medianTurf.receiveShadow = true;
    blvdGroup.add(medianTurf);
    // Rounded end cap on far median nose (T-junction end at -44.5 connects to medianNose)
    const cap = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(medianW / 2, medianW / 2, 0.14, 12)),
      curbMat,
    );
    cap.position.set(0, 0.4, zEnd);
    blvdGroup.add(cap);
  }

  // Double yellow center line through median breaks (left-turn pockets)
  for (const [zStart, zEnd] of [
    [secondJunctionZ + 7.2, secondJunctionZ + 14.2],
    [secondJunctionZ - 7.2, secondJunctionZ - 14.2],
  ]) {
    const len = Math.abs(zStart - zEnd);
    const midZ = (zStart + zEnd) / 2;
    strip(-0.16, midZ, 0.12, len, 0.35, markingYellow);
    strip(0.16, midZ, 0.12, len, 0.35, markingYellow);
  }

  // White dashed lane dividers (3 lanes each direction: dividers at ±5.6 and ±8.9)
  const dashPositions: Array<[number, number, number, number]> = [];
  for (const side of [-1, 1]) {
    for (const lx of AVENUE_LANE_DIVIDERS) {
      for (let z = -40.5; z > secondJunctionZ + 8.5; z -= 5.2) {
        if (Math.abs(z - secondJunctionZ) < 8.5) continue;
        dashPositions.push([side * lx, z, 0.14, 2.4]);
      }
    }
  }
  // Cross-street dashed center lines at z = -108
  for (let x = -72; x <= 72; x += 5.2) {
    if (Math.abs(x) < halfW + 4) continue;
    dashPositions.push([x, secondJunctionZ, 2.4, 0.14]);
  }
  const dashInst = new THREE.InstancedMesh(groundUnit, markingWhite, dashPositions.length);
  const dummy = new THREE.Object3D();
  dashPositions.forEach(([x, z, w, l], idx) => {
    dummy.position.set(x, 0.348, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w, 1, l);
    dummy.updateMatrix();
    dashInst.setMatrixAt(idx, dummy.matrix);
  });
  dashInst.instanceMatrix.needsUpdate = true;
  blvdGroup.add(dashInst);

  const mark = (x: number, z: number, width: number, length: number, y: number) =>
    crossingMarks.push({ x, z, width, length, y });

  // Stop lines & wide zebra crossings on EVERY arm of the T-junction and second intersection
  // 1) T-junction inland arm (z = -35.8) + seaward stop line (z = -38.8)
  for (let x = -halfW + 0.65; x <= halfW - 0.65; x += 0.96) {
    if (shouldSkipCrosswalkStripe(x)) continue;
    mark(x, AVENUE_INLAND_CROSSING_Z, 0.48, 2.6, 0.352);
  }
  mark(-7.6, MEDIAN_NOSE_SPEC.markingCutoff, 10.6, 0.42, 0.353);

  // 2) T-junction coastal arms (x = -22.5 and x = +22.5) + stop lines
  for (const cwX of [AVENUE_COAST_CROSSING_X, 22.5]) {
    for (let z = -31.8; z <= -19.0; z += 0.92) {
      if (shouldSkipCoastalCrosswalkStripe(z)) continue;
      mark(cwX, z, 2.4, 0.44, 0.318);
    }
    const stopX = cwX < 0 ? cwX - 2.3 : cwX + 2.3;
    mark(stopX, cwX < 0 ? -21.4 : -29.4, 0.38, 5.4, 0.319);
  }

  // Directional lane arrows painted before the T-junction and second intersection
  const arrLeftMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('left')), transparent: true, depthWrite: false }),
  );
  const arrRightMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('right')), transparent: true, depthWrite: false }),
  );
  const arrStrMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('straight')), transparent: true, depthWrite: false }),
  );
  const arrLeftStrMat = trackMat(
    new THREE.MeshBasicMaterial({ map: trackTex(makeLaneArrowTexture('leftStraight')), transparent: true, depthWrite: false }),
  );
  const arrowMaterials: Record<LaneArrowKind, THREE.Material> = {
    left: arrLeftMat,
    right: arrRightMat,
    straight: arrStrMat,
    leftStraight: arrLeftStrMat,
  };

  // 3) Second signalized intersection crosswalks, stop lines, and approach arrows (all 4 arms at z = -108)
  const secondJunctionArms: JunctionArmSpec[] = [
    {
      crosswalk: {
        axis: 'x',
        at: secondJunctionZ + 8.0,
        start: -halfW + 0.7,
        end: halfW - 0.7,
        step: 1.05,
        width: 0.5,
        length: 2.2,
        y: 0.352,
        skipRange: [-1.5, 1.5],
      },
      stopLine: { x: 7.6, z: secondJunctionZ + 10.5, width: 10.6, length: 0.36, y: 0.353 },
      arrows: [
        { x: 3.9, z: secondJunctionZ + 14.5, kind: 'leftStraight', rotationY: 0 },
        { x: 7.2, z: secondJunctionZ + 14.5, kind: 'straight', rotationY: 0 },
      ],
    },
    {
      crosswalk: {
        axis: 'x',
        at: secondJunctionZ - 8.0,
        start: -halfW + 0.7,
        end: halfW - 0.7,
        step: 1.05,
        width: 0.5,
        length: 2.2,
        y: 0.352,
        skipRange: [-1.5, 1.5],
      },
      stopLine: { x: -7.6, z: secondJunctionZ - 10.5, width: 10.6, length: 0.36, y: 0.353 },
      arrows: [
        { x: -3.9, z: secondJunctionZ - 14.5, kind: 'leftStraight', rotationY: Math.PI },
        { x: -7.2, z: secondJunctionZ - 14.5, kind: 'straight', rotationY: Math.PI },
      ],
    },
    {
      crosswalk: {
        axis: 'z',
        at: -halfW - 2.2,
        start: secondJunctionZ - 5.4,
        end: secondJunctionZ + 5.4,
        step: 1.05,
        width: 2.1,
        length: 0.48,
        y: 0.352,
      },
    },
    {
      crosswalk: {
        axis: 'z',
        at: halfW + 2.2,
        start: secondJunctionZ - 5.4,
        end: secondJunctionZ + 5.4,
        step: 1.05,
        width: 2.1,
        length: 0.48,
        y: 0.352,
      },
    },
  ];
  for (const arm of secondJunctionArms) {
    addJunctionArm(arm, crossingMarks, { materials: arrowMaterials, place: strip });
  }

  buildCrosswalkMarks(blvdGroup, crossingMarks, markingWhite, trackGeo);

  // Curved dashed yellow turning guide arcs across the middle of the T-junction
  function drawGuideArc(
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    mat: THREE.Material,
  ) {
    const sampleCount = 128;
    const cumLen = new Float64Array(sampleCount + 1);
    const pointAt = (t: number): [number, number] => {
      const omt = 1 - t;
      return [
        omt * omt * p0[0] + 2 * omt * t * p1[0] + t * t * p2[0],
        omt * omt * p0[1] + 2 * omt * t * p1[1] + t * t * p2[1],
      ];
    };
    let prev = p0;
    for (let i = 1; i <= sampleCount; i++) {
      const curr = pointAt(i / sampleCount);
      cumLen[i] = cumLen[i - 1] + Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
      prev = curr;
    }
    const totalLen = cumLen[sampleCount];
    const tAtArcLength = (s: number) => {
      if (s <= 0) return 0;
      if (s >= totalLen) return 1;
      let lo = 0;
      let hi = sampleCount;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (cumLen[mid] <= s) lo = mid;
        else hi = mid;
      }
      const span = cumLen[hi] - cumLen[lo];
      const frac = span > 0 ? (s - cumLen[lo]) / span : 0;
      return (lo + frac) / sampleCount;
    };

    const halfWidth = 0.07;
    const dashY = 0.348;
    const subSteps = 4;
    let segments = Math.max(1, Math.round(totalLen));
    if (segments % 2 === 0) segments += 1;
    const segLen = totalLen / segments;

    const positions: number[] = [];
    const indices: number[] = [];
    for (let d = 0; d < segments; d += 2) {
      const s0 = d * segLen;
      const s1 = (d + 1) * segLen;
      const base = positions.length / 3;
      for (let k = 0; k <= subSteps; k++) {
        const t = tAtArcLength(s0 + ((s1 - s0) * k) / subSteps);
        const [x, z] = pointAt(t);
        const omt = 1 - t;
        const dx = 2 * omt * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
        const dz = 2 * omt * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        positions.push(x - nx * halfWidth, dashY, z - nz * halfWidth);
        positions.push(x + nx * halfWidth, dashY, z + nz * halfWidth);
        if (k < subSteps) {
          const row = base + k * 2;
          indices.push(row, row + 1, row + 2, row + 1, row + 3, row + 2);
        }
      }
    }

    const geometry = trackGeo(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.receiveShadow = true;
    blvdGroup.add(mesh);
  }
  // Left-turn yellow guide arcs (avenue -> seaward coastal east-bound, and coastal -> inland avenue)
  drawGuideArc([-3.8, -33.6], [-2.5, -21.4], [19.5, -21.4], markingYellow);
  drawGuideArc([-19.5, -22.2], [7.2, -22.2], [7.2, -33.6], markingYellow);

  // Seaward approach to T-junction (+Z direction -> rotY = Math.PI so tip faces +Z)
  for (const az of [-43.5, -56.0]) {
    strip(-3.9, az, 1.5, 3.2, 0.352, arrLeftMat, Math.PI);
    strip(-7.2, az, 1.5, 3.2, 0.352, arrLeftMat, Math.PI);
    strip(-10.8, az, 1.5, 3.2, 0.352, arrRightMat, Math.PI);
  }
  // Inland departure arrows (-Z direction -> rotY = 0)
  strip(3.9, -48, 1.5, 3.2, 0.352, arrStrMat, 0);
  strip(7.2, -48, 1.5, 3.2, 0.352, arrStrMat, 0);
  strip(10.8, -48, 1.5, 3.2, 0.352, arrStrMat, 0);

  // ============================================================================
  // 3. AVENUE LANDSCAPING AND STREET LAMPS
  // ============================================================================
  const avenuePalms = buildBoulevardPalms(blvdGroup, palmBark, palmLeaf, curbMat, dummy, {
    halfW, sidewalkW, secondJunctionZ, medianSegments, sidewalkSegments,
  }, trackGeo, trackMat);

  const updateInlandSignals = buildInlandAvenue(blvdGroup, {
    asphalt, sidewalk: sidewalkTileMat, curb: curbMat, grass, white: markingWhite, yellow: markingYellow,
  }, trackGeo, trackMat);
  const updateInlandPalms = avenuePalms.buildInland();
  const { streetLamps, outerLampCoords } =
    buildBoulevardLamps(blvdGroup, halfW, secondJunctionZ, steelMat, trackGeo, trackMat);

  // ============================================================================
  // 4. MAST-ARM TRAFFIC SIGNALS, POLICE BOOTH, BUS SHELTERS & VIETNAMESE SIGNS
  // ============================================================================
  const signalMounts = [
    { x: -halfW - 0.45, z: -38.6, yaw: Math.PI, arm: 5.6, road: 'avenue' as const, ground: 0.38 },
    { x: -19.8, z: -18.1, yaw: -Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.24 },
    { x: -25.2, z: -32.78, yaw: Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.38 },
    { x: 25.2, z: -18.1, yaw: -Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.24 },
    { x: 19.8, z: -32.78, yaw: Math.PI / 2, arm: 5.2, road: 'coastal' as const, ground: 0.38 },
    { x: -halfW - 0.45, z: secondJunctionZ - 6.5, yaw: Math.PI, arm: 5.6, road: 'avenue' as const, ground: 0.38, phaseOffset: 9 },
    { x: halfW + 0.45, z: secondJunctionZ + 6.5, yaw: 0, arm: 5.6, road: 'avenue' as const, ground: 0.38, phaseOffset: 9 },
  ];
  const updateSignals = buildTrafficSignals(blvdGroup, signalMounts, trackGeo, trackMat);

  const { boothWhite, placedSigns, signLitMats } = buildBoulevardFurniture(blvdGroup, {
    halfW, sidewalkW, setbackConcreteMat, glassTintMat, curbMat, steelMat,
  }, addBox, trackGeo, trackMat);

  const resolvedShrubTextures = shrubTextures ?? {
    leaf: trackTex(createShrubLeafTexture()),
    blossom: trackTex(createShrubBlossomTexture()),
  };
  const medianNose = buildMedianNose(
    blvdGroup,
    { curb: curbMat, grass, steel: steelMat },
    resolvedShrubTextures,
    trackGeo,
    trackMat,
    trackTex,
  );
  colliders.push(...medianNose.colliders);
  signLitMats.push(...medianNose.litMats);

  const updateStreetscape = buildAvenueStreetscape(blvdGroup, halfW, trackGeo, trackMat);

  // ============================================================================
  // 5. SETBACK BUILDINGS ALONG THE AVENUE (ALL SET BACK >= 6-8 TILES FROM ROAD!)
  // ============================================================================
  // Reserved ground the placement registry keeps buildings off (road, sidewalks)
  reserveArea('avenue-road', 'road', 0, (coastalEdgeZ + inlandSeamZ) / 2, halfW * 2, coastalEdgeZ - inlandSeamZ);
  for (const side of [-1, 1]) {
    reserveArea(`avenue-sidewalk-${side < 0 ? 'W' : 'E'}`, 'sidewalk', side * (halfW + sidewalkW / 2),
      (AVENUE_SIDEWALK_START_Z + sidewalkEndZ) / 2, sidewalkW, AVENUE_SIDEWALK_START_Z - sidewalkEndZ);
  }

  const buildings = buildBoulevardBuildings(blvdGroup, {
    grass, curbMat, steelMat, setbackConcreteMat, sandLotMat, fenceBlueMat, craneYellowMat,
    darkRoofMat, lobbyGlowMat, glassTintMat, boothWhite,
  }, { addBox, strip, trackGeo, trackMat, trackTex });
  colliders.push(...buildings.colliders);
  signLitMats.push(...buildings.litMats);

  flushStaticBoxes();

  // Far end of the avenue: dim warm city glow at night + dark mountain silhouette
  const horizonGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: trackTex(makeHorizonGlowTexture()),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  const horizonGlow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(130, 32)), horizonGlowMat);
  horizonGlow.position.set(stub.x, 14, farHorizonZ - 6);
  blvdGroup.add(horizonGlow);

  const farMtnMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: trackTex(makeFarMountainTexture()),
      color: '#6e8ea8',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  const farMtn = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(210, 46)), farMtnMat);
  farMtn.position.set(stub.x, 20, farHorizonZ - 12);
  blvdGroup.add(farMtn);

  // ============================================================================
  // 6. POOLED TRAFFIC & STREET LIFE
  // ============================================================================
  const traffic = buildBoulevardTraffic(secondJunctionZ, pedestrians);
  blvdGroup.add(traffic.group);

  const dayMtnCol = new THREE.Color('#6f91ab');
  const nightMtnCol = new THREE.Color('#192536');

  for (const [index, [x, z]] of [...avenuePalms.palmCoords, ...outerLampCoords].entries()) {
    const radius = 0.24;
    colliders.push({ id: `boulevard-prop-${index}`, minX: x - radius, maxX: x + radius,
      minZ: z - radius, maxZ: z + radius, tag: 'prop' });
  }
  signalMounts.forEach((m, index) => {
    const r = 0.24;
    colliders.push({ id: `boulevard-signal-${index}`, minX: m.x - r, maxX: m.x + r,
      minZ: m.z - r, maxZ: m.z + r, tag: 'prop' });
  });
  placedSigns.forEach((s, index) => {
    const r = 0.22;
    colliders.push({ id: `boulevard-sign-${index}`, minX: s.x - r, maxX: s.x + r,
      minZ: s.z - r, maxZ: s.z + r, tag: 'prop' });
  });

  return {
    colliders,
    update: (dt, elapsed, quality, sample, horizonColor) => {
      const { nightFactor, goldenFactor } = sample;
      const sig = traffic.update(dt, elapsed, quality, nightFactor);

      updateSignals(sig, nightFactor, elapsed);
      updateInlandSignals(sig, nightFactor, elapsed);
      updateInlandPalms(quality);
      updateStreetscape(nightFactor);

      // Soft wet-looking sheen on asphalt at night, subtle night-readable curb edge, warm lamp light pools
      const lampGlow = Math.max(0, (nightFactor - 0.08) / 0.92 + goldenFactor * 0.35);
      asphalt.roughness = 0.88 - nightFactor * 0.12;
      curbMat.emissiveIntensity = 0.04 + nightFactor * 0.24;
      streetLamps.update(0.25 + lampGlow * 2.4, Math.min(0.28, lampGlow * 0.29), lampGlow > 0.06);
      medianNose.update(quality, lampGlow);

      buildings.update(nightFactor, goldenFactor, elapsed);
      // Backlit Vietnamese street signs, bus shelters and gas station.
      const signGlow = 0.06 + lampGlow * 0.58;
      for (let i = 0; i < signLitMats.length; i++) {
        signLitMats[i].emissiveIntensity = signGlow;
      }

      // Dim hazy city glow & mountain silhouette at the vanishing point
      horizonGlowMat.opacity = Math.min(0.65, nightFactor * 0.58 + goldenFactor * 0.28);
      farMtnMat.color.copy(dayMtnCol).lerp(nightMtnCol, nightFactor).lerp(horizonColor, 0.32);

      return sig;
    },
    dispose: () => {
      // The coastal scenery owns the boulevard meshes and their shared materials.
      blvdGroup.remove(traffic.group);
      traffic.dispose();
      ownTextures.forEach((t) => t.dispose());
    },
  };
}
