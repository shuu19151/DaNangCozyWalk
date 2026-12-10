import type { PedestrianTraffic } from './traffic/pedestrianTraffic';
import { reserveCurvedStrip } from './buildings/placement';
import { buildCoastalCrosswalks } from './street/crosswalk';
import {
  applyGrassWorldUVs,
  createGrassDetailKit,
  createGrassMaterial,
  GRASS_TILE_METERS,
  GRASS_WILDFLOWER_COLORS,
  updateGrassDayNight,
  type GrassTuftMount,
} from './foliage';
import type { ColliderAABB } from '../types/game';
import { disposeOwnedMeshes } from './disposeOwnedMeshes';
import { getBayCurveOffsetZ, getBayCurveSlope } from './bayCurve';
import { buildCityBoulevard, mapAsphaltUVs } from './cityBoulevard';
import { buildCoastalMedianNoses, COASTAL_NOSE_JOIN_ABS_X } from './street/coastalMedianNose';
import { buildCoastalRoadside } from './street/coastalRoadside';
import { AVENUE_HALF_WIDTH } from '../data/roadDimensions';
import { AVENUE_CORNER_OUTER_X } from '../data/eastSeaPark';
import {
  COASTAL_LAND_SIDEWALK_RUNS, COASTAL_MARKING_RUNS, COASTAL_MEDIAN_RUNS, COASTAL_MIDBLOCK_CROSSINGS,
  COASTAL_MIDBLOCK_CROSSING_CLEARANCE, COASTAL_NEAR_CURB_RUNS, COASTAL_ROAD_END, COASTAL_ROAD_PROFILE,
  COASTAL_ROAD_START,
} from '../data/roadProfiles';
import { buildRoadStrip, type RoadStripPoint } from './street/roadStrip';
import { buildCurbFace } from './street/curb';
import { RAISED_ROAD_CURB } from './street/curbProfiles';
import { buildRoad, type RoadStripSamples } from './street/road';
import * as THREE from 'three';
import type { QualityLevel, RegionBounds } from '../types/game';
import { computeDuskFactor, hash2, type DayCycleSample } from './math';
import {
  setSandWorldUVs,
  type ProceduralTextureSet,
} from './textures';
import { buildCoastalTownRig, type CoastalLayout } from './coastalTown';
import { buildTubeHouseRig, planAvenueTubeHouses } from './buildings/tubeHouse';
import { buildMuongThanhTower, MUONG_THANH_TOWER_SPEC } from './buildings/muongThanhTower';
import { collidersAt, footprintAt, placement } from './buildings/placement';
import type { OcclusionUniforms } from './shaders';
import { buildFarHorizonRig } from './farHorizon';
import { BUILDINGS_ENABLED } from './buildings/toggle';
import {
  VehicleAssetLibrary,
  type VehicleInstance,
  type VehicleType,
} from './traffic/vehicles';
import { buildAmbientPeopleRig } from './characters/ambientPeople';

// ============================================================================
// Ribbon Mesh Helper Along Bay Curve
// ============================================================================

function sampleCoastalStrip(x: number, offset: number, out: RoadStripPoint) {
  out.x = x;
  out.z = getBayCurveOffsetZ(x) + offset;
}

function sampleCoastalStripRange(from: number, to: number, segments: number, repeatU = 1): RoadStripSamples {
  // Preserve the original PlaneGeometry's float32 samples.
  const samples = Array.from({ length: segments + 1 }, (_, i) => Math.fround(i / segments - 0.5) + 0.5);
  return {
    stations: samples.map((u) => from + u * (to - from)),
    projectUV: (_point, i, edge, uv) => uv.set(samples[i] * repeatU, edge),
  };
}

function buildCoastalSceneryStrip(
  from: number, to: number, segments: number, startOffset: number, endOffset: number, height: number, repeatU = 1,
): THREE.BufferGeometry {
  const { stations, projectUV } = sampleCoastalStripRange(from, to, segments, repeatU);
  return buildRoadStrip(stations, sampleCoastalStrip, [Math.min(startOffset, endOffset), Math.max(startOffset, endOffset)],
    height, (point, i, edge, uv) => projectUV(point, i, startOffset > endOffset ? (edge === 0 ? 1 : 0) : edge, uv));
}

// ============================================================================
// Vehicle Pool Item
// ============================================================================

interface TrafficVehicle {
  instance: VehicleInstance;
  type: VehicleType;
  laneZ: number;
  dir: 1 | -1;
  x: number;
  baseSpeed: number;
  curSpeed: number;
  phase: number;
}

export interface CoastalSceneryRig {
  colliders: ColliderAABB[];
  group: THREE.Group;
  setCamera: (camera: THREE.Camera) => void;
  localMapHidden: readonly THREE.Object3D[];
  update: (
    dt: number,
    elapsed: number,
    cameraYaw: number,
    quality: QualityLevel,
    sample: DayCycleSample,
    horizonColor: THREE.Color,
  ) => void;
  dispose: () => void;
}

export function buildCoastalSceneryRig(
  bounds: RegionBounds,
  textures: ProceduralTextureSet,
  layout: CoastalLayout,
  occlusionUniforms: OcclusionUniforms,
  pedestrians: PedestrianTraffic,
): CoastalSceneryRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const ownTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownTextures.push(t);
    return t;
  };

  let activeCamera: THREE.Camera | null = null;
  const dummy = new THREE.Object3D();

  // ==========================================================================
  // 1. 360° FAR TERRAIN & HORIZON RING (Delegated to farHorizon.ts)
  // ==========================================================================
  // Built after the near-field boulevard below so far tube-houses can avoid it via the placement registry.
  let farHorizon!: ReturnType<typeof buildFarHorizonRig>;

  // ==========================================================================
  // 3. VÕ NGUYÊN GIÁP COASTAL ROAD, SIDEWALKS, PALM MEDIAN, LAMPS & TRAFFIC
  // ==========================================================================
  const roadXMin = COASTAL_ROAD_START;
  const roadXMax = COASTAL_ROAD_END;
  const roadSegs = 28;
  const { bands } = COASTAL_ROAD_PROFILE;
  const landSidewalkZ = bands.landSidewalk.edges[1];
  const landRoadZ = bands.landRoad.edges[0];
  const seaRoadZ = bands.seaRoad.edges[0];
  const seaSidewalkZ = bands.seaSidewalk.edges[0];
  // Buildings stay clear of the full road corridor, including gaps in the rendered median and curbs.
  reserveCurvedStrip('coastal-road', 'road', roadXMin, roadXMax, 1, landRoadZ, seaRoadZ, getBayCurveOffsetZ);
  reserveCurvedStrip('coastal-walk-land', 'sidewalk', roadXMin, roadXMax, 1, landSidewalkZ, landRoadZ, getBayCurveOffsetZ);
  reserveCurvedStrip('coastal-walk-sea', 'sidewalk', roadXMin, roadXMax, 1, seaRoadZ, seaSidewalkZ, getBayCurveOffsetZ);

  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'map-asphalt',
      map: textures.asphaltGrain,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const roadMarkingMat = trackMat(new THREE.MeshStandardMaterial({
    name: 'map-road-marking',
    map: textures.coastalRoadMarkings,
    alphaTest: 0.5,
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }));
  const sidewalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'map-sidewalk',
      map: textures.sidewalkPavers,
      roughness: 0.85,
    }),
  );
  const lawnGrassMat = createGrassMaterial(textures.grassTile, trackMat, 'lawn');
  const medianGrassMat = createGrassMaterial(textures.grassTile, trackMat, 'median');
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e2ddd0',
      emissive: '#3a362e',
      emissiveIntensity: 0.04,
      roughness: 0.78,
    }),
  );

  const road = buildRoad(sampleCoastalStrip, COASTAL_ROAD_PROFILE, group, {
    asphalt: asphaltMat, sidewalk: sidewalkMat, grass: medianGrassMat, curb: curbMat,
  }, trackGeo);
  const roadSamples = sampleCoastalStripRange(roadXMin, roadXMax, roadSegs);
  const sidewalkTileScale = 3.6;
  function tileSidewalk(geometry: THREE.BufferGeometry) {
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const zAlongCurve = position.getZ(i) - getBayCurveOffsetZ(x);
      uv.setXY(i, x / sidewalkTileScale, zAlongCurve / sidewalkTileScale);
    }
  }

  // Near sidewalk, seaward 2-lane carriageway, inland 2-lane carriageway, outer far sidewalks
  // (The [-24, 24] far-sidewalk corner zones are built seamlessly inside buildCityBoulevard.)
  const nearWalkGeo = road.createBand('seaSidewalk', roadSamples);
  tileSidewalk(nearWalkGeo);
  const roadSeaGeo = road.createBand('seaRoad', roadSamples);
  const roadLandGeo = road.createBand('landRoad', roadSamples);
  const [farWalkWestGeo, farWalkEastGeo] = COASTAL_LAND_SIDEWALK_RUNS.map(([from, to, segments]) =>
    road.createBand('landSidewalk', sampleCoastalStripRange(from, to, segments)));
  tileSidewalk(farWalkWestGeo);
  tileSidewalk(farWalkEastGeo);

  // Inland ground extending beneath the distant city skyline towers along the curved boulevard
  const farLandGeo = trackGeo(buildCoastalSceneryStrip(roadXMin, roadXMax + 14, roadSegs, -34.0, -126.0, 0.22, 16));
  // Headland grass & continuing coastal road past the east turnaround (x = 94..124) toward Sơn Trà
  const eastHeadlandGrassGeo = trackGeo(buildCoastalSceneryStrip(roadXMax - 0.2, roadXMax + 30, 12, -35.5, -5.0, 0.21, 5));
  const eastRoadContinueGeo = trackGeo(buildCoastalSceneryStrip(roadXMax, roadXMax + 30, 12, -32.4, -19.2, 0.275, 4));
  // Curved eastern continuation of promenade walkway & curb (x = 22..98)
  const farPromMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.promenadeTile,
      color: '#ffffff',
      roughness: 0.86,
      metalness: 0.03,
    }),
  );
  const farPromGeo = trackGeo(buildCoastalSceneryStrip(22, 98, 20, seaSidewalkZ, bounds.promenadeZEnd, 0.24));
  // Same paver size as the straight promenade box (118 wide from x=-95.5, 11 deep), rows following the bay curve
  const farPromPos = farPromGeo.attributes.position;
  const farPromUv = farPromGeo.attributes.uv;
  for (let i = 0; i < farPromPos.count; i++) {
    const x = farPromPos.getX(i);
    const zAlongCurve = farPromPos.getZ(i) - getBayCurveOffsetZ(x);
    farPromUv.setXY(i, (x + 95.5) / 118, (bounds.promenadeZEnd - zAlongCurve) / 11);
  }
  const farCurbGeo = trackGeo(buildCoastalSceneryStrip(22, 98, 20, bounds.promenadeZEnd - 0.11, bounds.promenadeZEnd + 0.23, 0.28, 1));

  const sampleCoastalMarkingRun = (from: number, to: number): RoadStripSamples => {
    const segments = Math.max(1, Math.round(((to - from) / (roadXMax - roadXMin)) * roadSegs));
    return {
      stations: Array.from({ length: segments + 1 }, (_, i) => from + ((to - from) * i) / segments),
      projectUV: (point, _i, edge, uv) =>
        uv.set((point.x - COASTAL_ROAD_START) / (COASTAL_ROAD_END - COASTAL_ROAD_START), edge),
    };
  };

  for (const band of ['seaRoad', 'landRoad'] as const) {
    for (const [from, to] of COASTAL_MARKING_RUNS) {
      const markings = new THREE.Mesh(road.createBand(band, sampleCoastalMarkingRun(from, to)), roadMarkingMat);
      markings.receiveShadow = true;
      group.add(markings);
    }
  }

  for (const roadGeo of [roadSeaGeo, roadLandGeo]) {
    mapAsphaltUVs(roadGeo);
    const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }
  for (const cx of COASTAL_MIDBLOCK_CROSSINGS) {
    const gapGeo = trackGeo(
      buildCoastalSceneryStrip(
        cx - COASTAL_MIDBLOCK_CROSSING_CLEARANCE - 0.1,
        cx + COASTAL_MIDBLOCK_CROSSING_CLEARANCE + 0.1,
        2,
        bands.median.edges[1] - 0.05,
        bands.median.edges[0] + 0.05,
        bands.seaRoad.height,
      ),
    );
    mapAsphaltUVs(gapGeo);
    const gapMesh = new THREE.Mesh(gapGeo, asphaltMat);
    gapMesh.receiveShadow = true;
    group.add(gapMesh);
  }

  applyGrassWorldUVs(farLandGeo, GRASS_TILE_METERS, getBayCurveOffsetZ);
  applyGrassWorldUVs(eastHeadlandGrassGeo, GRASS_TILE_METERS, getBayCurveOffsetZ);
  mapAsphaltUVs(eastRoadContinueGeo);
  const nearWalkMesh = new THREE.Mesh(nearWalkGeo, sidewalkMat);
  nearWalkMesh.receiveShadow = true;
  const farWalkWestMesh = new THREE.Mesh(farWalkWestGeo, sidewalkMat);
  farWalkWestMesh.receiveShadow = true;
  const farWalkEastMesh = new THREE.Mesh(farWalkEastGeo, sidewalkMat);
  farWalkEastMesh.receiveShadow = true;
  const farLandMesh = new THREE.Mesh(farLandGeo, lawnGrassMat);
  farLandMesh.receiveShadow = true;
  const eastHeadlandGrassMesh = new THREE.Mesh(eastHeadlandGrassGeo, lawnGrassMat);
  eastHeadlandGrassMesh.receiveShadow = true;
  const eastRoadContinueMesh = new THREE.Mesh(eastRoadContinueGeo, asphaltMat);
  eastRoadContinueMesh.receiveShadow = true;
  group.add(
    nearWalkMesh,
    farWalkWestMesh,
    farWalkEastMesh,
    farLandMesh,
    eastHeadlandGrassMesh,
    eastRoadContinueMesh,
    new THREE.Mesh(farPromGeo, farPromMat),
    new THREE.Mesh(farCurbGeo, curbMat),
  );

  const boulevard = buildCityBoulevard(
    group,
    asphaltMat,
    sidewalkMat,
    medianGrassMat,
    textures.palmBark,
    textures.palmFrond,
    trackGeo,
    trackMat,
    pedestrians,
    { leaf: textures.shrubLeaf, blossom: textures.shrubBlossom },
  );

  // 150 m Mường Thanh tower (replaces the old blvd-hotel). Facade faces +Z toward the avenue.
  // It reserves its 28 × 25.5 m footprint first so the procedural tube-house row skips the lots it covers.
  const towerPose = { x: -38.9, z: -52.75, yaw: 0 };
  const towerGroundY = 0.22;
  const towerFootprint = footprintAt('muong-thanh-tower', 'tower', MUONG_THANH_TOWER_SPEC, towerPose);
  const towerFits = BUILDINGS_ENABLED && placement.tryPlace(towerFootprint);
  if (BUILDINGS_ENABLED && !towerFits) {
    console.warn('[placement] muong-thanh-tower refused:', placement.conflictsOf(towerFootprint).map((c) => `${placement.describe(c.a)} ✕ ${placement.describe(c.b)} (${c.with})`));
  }

  // Mid-ground tube-houses fill the avenue lots the near field left free; far houses then avoid them too.
  const tubeHouses = buildTubeHouseRig(BUILDINGS_ENABLED ? planAvenueTubeHouses() : [], occlusionUniforms, trackGeo, trackMat);
  group.add(tubeHouses.group);

  const muongThanhTower = towerFits ? buildMuongThanhTower({}, trackGeo, trackMat, trackTex) : null;
  if (muongThanhTower) {
    muongThanhTower.group.position.set(towerPose.x, towerGroundY, towerPose.z);
    muongThanhTower.group.rotation.y = towerPose.yaw;
    group.add(muongThanhTower.group);
  }
  const muongThanhColliders = muongThanhTower ? collidersAt(muongThanhTower.colliders, towerPose) : [];

  farHorizon = buildFarHorizonRig(getBayCurveOffsetZ, textures);
  group.add(farHorizon.group);

  // Leave the channelized T-junction, median noses, and midblock crosswalks open; coastalMedianNose renders |x| ∈ [19.4, 28.5].
  let renderedMedianRuns: Array<readonly [number, number]> = COASTAL_MEDIAN_RUNS.flatMap(([from, to]) => {
    if (to <= -COASTAL_NOSE_JOIN_ABS_X || from >= COASTAL_NOSE_JOIN_ABS_X) return [[from, to] as const];
    const clippedFrom = from < 0 && to <= 0 ? from : Math.max(from, COASTAL_NOSE_JOIN_ABS_X);
    const clippedTo = from < 0 && to <= 0 ? Math.min(to, -COASTAL_NOSE_JOIN_ABS_X) : to;
    return clippedTo - clippedFrom > 0.2 ? [[clippedFrom, clippedTo] as const] : [];
  });
  for (const cx of COASTAL_MIDBLOCK_CROSSINGS) {
    const cutA = cx - COASTAL_MIDBLOCK_CROSSING_CLEARANCE;
    const cutB = cx + COASTAL_MIDBLOCK_CROSSING_CLEARANCE;
    renderedMedianRuns = renderedMedianRuns.flatMap(([from, to]) => {
      if (cutB <= from || cutA >= to) return [[from, to] as const];
      const parts: Array<readonly [number, number]> = [];
      if (cutA - from > 0.2) parts.push([from, cutA] as const);
      if (to - cutB > 0.2) parts.push([cutB, to] as const);
      return parts;
    });
  }

  for (const [from, to] of renderedMedianRuns) {
    const medianGeo = road.createBand('median', sampleCoastalStripRange(from, to, roadSegs, 24));
    applyGrassWorldUVs(medianGeo, GRASS_TILE_METERS, getBayCurveOffsetZ);
    const medianMesh = new THREE.Mesh(medianGeo, medianGrassMat);
    medianMesh.receiveShadow = true;
    group.add(medianMesh);
    const samples = sampleCoastalStripRange(from, to, roadSegs);
    road.addBand('seaMedianCurb', samples);
    road.addBand('landMedianCurb', samples);
  }

  const coastalMedianNoses = buildCoastalMedianNoses(
    group,
    { curb: curbMat, grass: medianGrassMat },
    { leaf: textures.shrubLeaf, blossom: textures.shrubBlossom },
    trackGeo,
    trackMat,
    trackTex,
  );

  // Layer-2 swaying grass blade tufts & sparse pastel wildflowers across medians and coastal verge
  const tuftMounts: GrassTuftMount[] = [];
  const pickFlower = (idx: number, seed: number): string | undefined =>
    hash2(idx, 19, seed) < 0.28
      ? GRASS_WILDFLOWER_COLORS[Math.floor(hash2(idx, 29, seed) * GRASS_WILDFLOWER_COLORS.length)]
      : undefined;

  // 1) Võ Nguyên Giáp coastal median tufts (outside the brick/planter nose zones)
  let tuftIdx = 0;
  for (const [from, to] of renderedMedianRuns) {
    for (let tx = Math.max(-78, from + 1.2); tx <= Math.min(82, to - 1.2); tx += 2.35) {
      if (hash2(tuftIdx, 3, 613) < 0.28) {
        tuftIdx++;
        continue;
      }
      const jitterX = (hash2(tuftIdx, 5, 613) - 0.5) * 1.1;
      const wx = tx + jitterX;
      if (COASTAL_MIDBLOCK_CROSSINGS.some((cx) => Math.abs(wx - cx) <= COASTAL_MIDBLOCK_CROSSING_CLEARANCE + 0.2)) {
        tuftIdx++;
        continue;
      }
      const wz = getBayCurveOffsetZ(wx) - 25.4 + (hash2(tuftIdx, 7, 613) - 0.5) * 1.15;
      tuftMounts.push({
        x: wx,
        z: wz,
        ground: 0.33,
        yaw: (hash2(tuftIdx, 11, 613) - 0.5) * 1.4,
        scale: 0.85 + hash2(tuftIdx, 13, 613) * 0.38,
        flowerTint: pickFlower(tuftIdx, 613),
        lowQualityKeep: tuftIdx % 3 === 0,
      });
      tuftIdx++;
    }
  }

  // 2) Coastal inland verge lawn along Võ Nguyên Giáp (skipping Phạm Văn Đồng avenue opening)
  for (let tx = -72; tx <= 74; tx += 2.6) {
    if (Math.abs(tx) < AVENUE_CORNER_OUTER_X - 1.5) continue;
    for (let row = 0; row < 4; row++) {
      const id = tuftIdx++;
      if (hash2(id, 3, 641) < 0.42) continue;
      const wx = tx + (hash2(id, 5, 641) - 0.5) * 1.9;
      const depthOffset = 36.1 + row * 2.55 + (hash2(id, 7, 641) - 0.5) * 1.4;
      const wz = getBayCurveOffsetZ(wx) - depthOffset;
      tuftMounts.push({
        x: wx,
        z: wz,
        ground: 0.22,
        yaw: (hash2(id, 11, 641) - 0.5) * 1.6,
        scale: 0.9 + hash2(id, 13, 641) * 0.45,
        flowerTint: pickFlower(id, 641),
        lowQualityKeep: row < 2 && id % 3 === 0,
      });
    }
  }

  // 3) Phạm Văn Đồng boulevard straight median tufts
  for (let tz = -46.5; tz >= -112; tz -= 2.4) {
    const id = tuftIdx++;
    if (hash2(id, 3, 673) < 0.25) continue;
    const wx = (hash2(id, 5, 673) - 0.5) * 2.1;
    const wz = tz + (hash2(id, 7, 673) - 0.5) * 1.1;
    tuftMounts.push({
      x: wx,
      z: wz,
      ground: 0.475,
      yaw: (hash2(id, 11, 673) - 0.5) * 1.5,
      scale: 0.88 + hash2(id, 13, 673) * 0.36,
      flowerTint: pickFlower(id, 673),
      lowQualityKeep: id % 3 === 0,
    });
  }

  const grassDetails = createGrassDetailKit(
    textures.grassTuft,
    textures.grassWildflower,
    trackGeo,
    trackMat,
  ).build(group, tuftMounts);

  for (const [from, to] of COASTAL_NEAR_CURB_RUNS) {
    road.addBand('seaCurb', sampleCoastalStripRange(from, to, roadSegs));
  }
  for (const [from, to, segments] of COASTAL_LAND_SIDEWALK_RUNS) {
    road.addBand('landCurb', sampleCoastalStripRange(from, to, segments));
    const edgeFace = trackGeo(buildCurbFace(from, to, segments, landRoadZ, RAISED_ROAD_CURB, sampleCoastalStrip));
    group.add(new THREE.Mesh(edgeFace, curbMat));
  }

  // Crosswalks outside the T-junction (junction crosswalks are drawn by buildCityBoulevard)
  const crossings = COASTAL_MIDBLOCK_CROSSINGS.flatMap((x) => {
    const curveZ = getBayCurveOffsetZ(x);
    const yaw = -Math.atan(getBayCurveSlope(x));
    return [-21.4, -29.4].map((laneMid) => ({
      x, z: curveZ + laneMid, y: 0.295, width: 3.2, length: 5.6, yaw,
    }));
  });
  buildCoastalCrosswalks(group, crossings, trackGeo, trackMat);

  const roadside = buildCoastalRoadside(
    group,
    textures,
    { curb: curbMat, foliage: medianGrassMat },
    trackGeo,
    trackMat,
  );
  const benchColliders: ColliderAABB[] = layout.props
    .filter((p) => p.kind === 'bench')
    .map((p, idx) => ({
      id: `coastal-sidewalk-bench-${idx}`,
      minX: p.x - 0.68,
      maxX: p.x + 0.68,
      minZ: p.z - 0.25,
      maxZ: p.z + 0.25,
      yaw: p.rotY,
      tag: 'prop',
    }));

  // Ambient pooled 3D low-poly traffic (true yaw along the curving coastal road)
  const vehicleLib = new VehicleAssetLibrary();
  const vehicleGroup = new THREE.Group();
  group.add(vehicleGroup);
  const vehicles: TrafficVehicle[] = [];

  const vehicleSpecs: Array<{
    type: VehicleType;
    laneZ: number;
    dir: 1 | -1;
    x: number;
    speed: number;
  }> = [
    // Seaward lanes (-19.7 slow, -22.5 fast -> +X)
    { type: 'moto_solo', laneZ: -19.7, dir: 1, x: -64, speed: 6.2 },
    { type: 'moto_two', laneZ: -19.9, dir: 1, x: -42, speed: 6.6 },
    { type: 'cyclo', laneZ: -19.1, dir: 1, x: -18, speed: 2.5 },
    { type: 'moto_grab', laneZ: -19.7, dir: 1, x: -4, speed: 6.7 },
    { type: 'taxi_mailinh', laneZ: -22.5, dir: 1, x: -52, speed: 8.0 },
    { type: 'hatchback', laneZ: -22.5, dir: 1, x: -12, speed: 8.3 },
    { type: 'moto_cargo', laneZ: -19.8, dir: 1, x: 18, speed: 5.9 },
    { type: 'bus', laneZ: -22.6, dir: 1, x: 38, speed: 5.5 },
    { type: 'moto_shopee', laneZ: -19.6, dir: 1, x: 56, speed: 6.6 },
    // Inland lanes (-27.8 fast, -30.5 slow -> -X)
    { type: 'moto_be', laneZ: -30.5, dir: -1, x: 74, speed: 6.4 },
    { type: 'suv', laneZ: -27.8, dir: -1, x: 46, speed: 8.1 },
    { type: 'moto_solo', laneZ: -30.6, dir: -1, x: 14, speed: 6.5 },
    { type: 'taxi_vinasun', laneZ: -27.9, dir: -1, x: -8, speed: 7.9 },
    { type: 'bicycle', laneZ: -31.1, dir: -1, x: -34, speed: 3.4 },
    // Medium/High extra vehicles
    { type: 'moto_two', laneZ: -19.8, dir: 1, x: 78, speed: 6.4 },
    { type: 'pickup', laneZ: -22.5, dir: 1, x: 64, speed: 8.0 },
    { type: 'xeloi', laneZ: -30.4, dir: -1, x: 58, speed: 5.2 },
    { type: 'minibus', laneZ: -27.8, dir: -1, x: 26, speed: 6.9 },
    { type: 'moto_cargo', laneZ: -30.4, dir: -1, x: -56, speed: 6.1 },
    { type: 'cyclo', laneZ: -31.0, dir: -1, x: 32, speed: 2.4 },
    { type: 'mpv', laneZ: -22.5, dir: 1, x: -30, speed: 7.9 },
    { type: 'truck', laneZ: -27.8, dir: -1, x: -42, speed: 6.0 },
  ];

  vehicleSpecs.forEach((vs, idx) => {
    const inst = vehicleLib.create(vs.type, 5100 + idx * 41);
    vehicleGroup.add(inst.group);
    vehicles.push({
      instance: inst,
      type: vs.type,
      laneZ: vs.laneZ,
      dir: vs.dir,
      x: vs.x,
      baseSpeed: vs.speed,
      curSpeed: vs.speed,
      phase: idx * 1.19,
    });
  });

  // Layered 32x48 pixel-art ambient pedestrians (promenade, crosswalks, boulevard sidewalks & benches)
  const ambientPeople = buildAmbientPeopleRig(
    AVENUE_HALF_WIDTH,
    getBayCurveOffsetZ,
  );
  group.add(ambientPeople.group);

  // ==========================================================================
  // 4. FAR & MID BEACH DETAILS (Curving Sand Extension, Tents, Straw Umbrellas, Towers, Beachgoers)
  // ==========================================================================
  // Curving far-east beach sand connecting x=22..106 smoothly to the curving shoreline
  const farBeachGeo = trackGeo(
    buildCoastalSceneryStrip(22, 106, 22, bounds.promenadeZEnd, bounds.shoreZ + 0.8, 0.08, 18),
  );
  const farBeachPos = farBeachGeo.attributes.position;
  for (let i = 0; i < farBeachPos.count; i++) {
    const wz = farBeachPos.getZ(i) - getBayCurveOffsetZ(farBeachPos.getX(i));
    const t = Math.max(0, Math.min(1, (wz - bounds.promenadeZEnd) / (bounds.shoreZ - bounds.promenadeZEnd)));
    farBeachPos.setY(i, 0.14 - t * 0.18);
  }
  farBeachGeo.computeVertexNormals();
  setSandWorldUVs(farBeachGeo);
  const farSandMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sand,
      color: '#ffffff',
      roughness: 0.95,
    }),
  );
  group.add(new THREE.Mesh(farBeachGeo, farSandMat));

  // Coastal shop-houses, stalls, landscaped strip, beachfront rows, fishing village & pooled NPCs
  const coastalTown = buildCoastalTownRig(
    textures,
    getBayCurveOffsetZ,
    layout,
  );
  group.add(coastalTown.group);

  // ==========================================================================
  // Frame Update Loop
  // ==========================================================================
  const coastalPose = { x: 0, z: 0, yaw: 0 };
  function sampleCoastal(v: typeof vehicles[number], distance: number, out: typeof coastalPose) {
    out.x = v.x + v.dir * distance;
    out.z = getBayCurveOffsetZ(out.x) + v.laneZ;
    out.yaw = Math.atan2(v.dir, v.dir * getBayCurveSlope(out.x));
  }

  return {
    group,
    colliders: [
      ...boulevard.colliders,
      ...coastalMedianNoses.colliders,
      ...roadside.colliders,
      ...benchColliders,
      ...muongThanhColliders,
    ],
    localMapHidden: [farHorizon.group, ambientPeople.group, vehicleGroup],
    setCamera: (camera: THREE.Camera) => {
      activeCamera = camera;
    },
    update: (dt, elapsed, cameraYaw, quality, sample, horizonColor) => {
      const { nightFactor, goldenFactor } = sample;
      const duskFactor = computeDuskFactor(sample.hour24);
      const isLow = quality === 'low';

      // Update 360° far terrain & horizon ring (Sơn Trà, Hàn river, Bà Nà, Ngũ Hành Sơn)
      farHorizon.update(dt, elapsed, cameraYaw, quality, sample, horizonColor, duskFactor);
      tubeHouses.update(nightFactor, duskFactor, horizonColor, quality);

      // Update coastal beachfront props, fishing village & pooled NPCs
      if (activeCamera) {
        coastalTown.update(dt, elapsed, activeCamera, cameraYaw, quality, sample, duskFactor);
      }

      updateGrassDayNight(lawnGrassMat, nightFactor, 'lawn');
      updateGrassDayNight(medianGrassMat, nightFactor, 'median');
      grassDetails.animate(elapsed);
      grassDetails.setDayNight(nightFactor);
      grassDetails.setQuality(quality);
      curbMat.emissiveIntensity = 0.04 + nightFactor * 0.24;
      for (const m of muongThanhTower?.litMats ?? []) m.emissiveIntensity = nightFactor * 0.9;

      // Road lamps & asphalt light pools at dusk/night
      const lampGlow = Math.max(0, (nightFactor - 0.1) / 0.9 + goldenFactor * 0.35 + duskFactor * 0.35);
      roadside.lamps.update(0.5 + lampGlow * 2.8, Math.min(0.31, lampGlow * 0.30));
      for (const m of roadside.shelterLights) m.emissiveIntensity = 0.06 + lampGlow * 0.58;
      coastalMedianNoses.update(quality, lampGlow);
      for (const m of coastalMedianNoses.litMats) m.emissiveIntensity = 0.06 + lampGlow * 0.58;

      // Update grand inland boulevard traffic signals, pooled vehicles, pedestrians & night lighting
      const signalState = boulevard.update(dt, elapsed, quality, sample, horizonColor);

      // Ambient coastal road traffic synchronized with the T-junction signal phase
      const activeTrafficLimit = isLow ? 14 : vehicles.length;
      const stopActive = signalState.coastal !== 'green';
      const junctionStopX = 24.8;

      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        const active = i < activeTrafficLimit;
        v.instance.group.visible = active;
        if (!active) continue;

        let targetSpeed = v.baseSpeed;
        if (stopActive) {
          const ahead = -junctionStopX - v.x * v.dir - v.instance.length * 0.5;
          if (ahead > -0.3 && ahead < 7) {
            targetSpeed = Math.min(targetSpeed, Math.max(0, ahead - 0.15) * 1.6);
          }
        }

        // Smooth same-lane spacing so coastal vehicles never overlap
        for (let j = 0; j < activeTrafficLimit; j++) {
          if (i === j) continue;
          const other = vehicles[j];
          if (other.dir !== v.dir) continue;
          if (Math.abs(other.laneZ - v.laneZ) > 1.35) continue;
          const gap = (other.x - v.x) * v.dir - (other.instance.length + v.instance.length) * 0.5;
          if (gap > -0.5 && gap < 4.2) {
            if (gap < 1.4) {
              targetSpeed = 0;
              break;
            }
            targetSpeed = Math.min(targetSpeed, other.curSpeed + ((gap - 1.4) / 2.8) * 2.0);
          }
        }

        targetSpeed = pedestrians.speedLimit(v.instance, targetSpeed, v, sampleCoastal);
        let braking = targetSpeed < v.curSpeed - 0.8 || (targetSpeed === 0 && v.curSpeed < 1.8);
        const accel = targetSpeed < v.curSpeed ? 6.8 : 3.4;
        v.curSpeed += (targetSpeed - v.curSpeed) * Math.min(1, dt * accel);
        const travel = pedestrians.limitTravel(v.instance, v.curSpeed * dt, v, sampleCoastal);
        if (travel === 0 && v.curSpeed > 0) {
          v.curSpeed = 0;
          braking = true;
        }
        v.x += v.dir * travel;
        const wrapMinX = roadXMin - 8;
        const wrapMaxX = roadXMax + 8;
        if (v.x > wrapMaxX || v.x < wrapMinX) {
          const spawnX = v.dir === 1 ? wrapMinX : wrapMaxX;
          sampleCoastal(v, (spawnX - v.x) * v.dir, coastalPose);
          if (pedestrians.isClear(v.instance, coastalPose.x, coastalPose.z, coastalPose.yaw, 1)) v.x = spawnX;
          else v.x = v.dir === 1 ? wrapMaxX : wrapMinX;
        }

        const wz = getBayCurveOffsetZ(v.x) + v.laneZ;
        const slope = getBayCurveSlope(v.x);
        const yaw = Math.atan2(v.dir, v.dir * slope);

        const speedNorm = Math.min(1, v.curSpeed / 6.0);
        const bobAmp = v.instance.isTwoWheeler ? 0.015 : 0.008;
        const bobY = Math.sin(elapsed * 13.0 + v.phase) * bobAmp * speedNorm;
        const curveLean = v.instance.isTwoWheeler ? slope * v.dir * 0.08 * speedNorm : 0;

        v.instance.group.position.set(v.x, 0.29, wz);
        v.instance.group.rotation.set(0, yaw, 0);
        v.instance.setMotion(curveLean, bobY);
        v.instance.setNightLights(nightFactor, braking, 0, elapsed);
        pedestrians.record(v.instance);
      }

      // Layered 32x48 pixel-art background pedestrians
      ambientPeople.update(
        dt,
        elapsed,
        cameraYaw,
        quality,
        nightFactor,
        signalState,
        duskFactor,
      );
    },
    dispose: () => {
      group.remove(tubeHouses.group, farHorizon.group, coastalTown.group, ambientPeople.group, vehicleGroup);
      boulevard.dispose();
      tubeHouses.dispose();
      farHorizon.dispose();
      coastalTown.dispose();
      ambientPeople.dispose();
      vehicleLib.dispose();
      ownTextures.forEach((t) => t.dispose());
      disposeOwnedMeshes(group, geos, mats);
    },
  };
}
