import * as THREE from 'three';
import { createPixelCanvas } from '../textures';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

export interface StreetLampMount {
  x: number;
  z: number;
  ground: number;
  yaw?: number;
  kind: 'median' | 'sidewalk' | 'inland' | 'coastal' | 'bollard';
  armDirection?: -1 | 1;
  pool?: { x: number; z: number; y: number };
}

const atlasWidth = 256;
const atlasHeight = 128;
const boulevardPool = { x: 48, y: 32, size: 64 };
const coastalPool = { x: 168, y: 48, size: 32 };
let poolTexture: THREE.DataTexture | undefined;

// A padded atlas preserves both original radial gradients in a single cached texture.
function getPoolTexture(): THREE.DataTexture {
  if (poolTexture) return poolTexture;
  const pixels = new Uint8Array(atlasWidth * atlasHeight * 4);
  for (const { tile, stops } of [
    { tile: boulevardPool, stops: [[0, 'rgba(255, 212, 134, 0.85)'], [0.45, 'rgba(255, 184, 92, 0.35)'], [1, 'rgba(255, 168, 70, 0)']] },
    { tile: coastalPool, stops: [[0, 'rgba(255, 205, 112, 0.72)'], [0.5, 'rgba(255, 178, 74, 0.30)'], [1, 'rgba(255, 165, 60, 0)']] },
  ] as const) {
    const source = createPixelCanvas(tile.size, tile.size);
    const center = tile.size / 2;
    const gradient = source.ctx.createRadialGradient(center, center, 2, center, center, center - 1);
    for (const [stop, color] of stops) gradient.addColorStop(stop, color);
    source.ctx.fillStyle = gradient;
    source.ctx.fillRect(0, 0, tile.size, tile.size);
    const tilePixels = source.ctx.getImageData(0, 0, tile.size, tile.size).data;
    const stride = tile.size * 4;
    for (let row = 0; row < tile.size; row++) {
      const destination = ((atlasHeight - tile.y - row - 1) * atlasWidth + tile.x) * 4;
      pixels.set(tilePixels.subarray(row * stride, (row + 1) * stride), destination);
    }
  }
  poolTexture = new THREE.DataTexture(pixels, atlasWidth, atlasHeight);
  poolTexture.minFilter = THREE.LinearMipmapLinearFilter;
  poolTexture.magFilter = THREE.LinearFilter;
  poolTexture.generateMipmaps = true;
  poolTexture.needsUpdate = true;
  poolTexture.colorSpace = THREE.SRGBColorSpace;
  return poolTexture;
}

/** Transform a lamp part's local horizontal offset, using the same yaw as the post. */
export function streetLampPartPosition(mount: Pick<StreetLampMount, 'x' | 'z' | 'yaw'>, offset: number) {
  const yaw = mount.yaw ?? 0;
  return { x: mount.x + Math.cos(yaw) * offset, z: mount.z - Math.sin(yaw) * offset };
}

function createPool(
  coastal: boolean, trackGeo: TrackGeo, trackMat: TrackMat,
) {
  const geometry = trackGeo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const tile = coastal ? coastalPool : boulevardPool;
  const uv = geometry.attributes.uv;
  const bottom = atlasHeight - tile.y - tile.size;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (tile.x + uv.getX(i) * tile.size) / atlasWidth,
      (bottom + uv.getY(i) * tile.size) / atlasHeight);
  }
  const material = trackMat(new THREE.MeshBasicMaterial({
    map: getPoolTexture(), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  if (coastal) {
    // Sample the coastal tile at level zero with its original nearest filtering.
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        #ifdef USE_MAP
          vec2 atlasSize = vec2(${atlasWidth}.0, ${atlasHeight}.0);
          vec2 origin = vec2(${tile.x}.0, ${bottom}.0);
          vec2 pixel = clamp(floor(vMapUv * atlasSize - origin), vec2(0.0), vec2(${tile.size - 1}.0));
          diffuseColor *= texelFetch(map, ivec2(origin + pixel), 0);
        #endif
      `);
    };
  }
  return { geometry, material };
}

/** All GPU meshes and materials belong to the caller, while the atlas is module-cached. */
export function buildStreetLamps(
  group: THREE.Group, mounts: readonly StreetLampMount[],
  trackGeo: TrackGeo, trackMat: TrackMat, postMaterial?: THREE.MeshStandardMaterial,
) {
  const kind = mounts[0]?.kind;
  const coastal = kind === 'coastal';
  const bollard = kind === 'bollard';
  const postMat = postMaterial ?? trackMat(new THREE.MeshStandardMaterial({
    color: '#2b3642', roughness: 0.5, metalness: 0.55,
  }));
  const bulbMaterial = trackMat(new THREE.MeshStandardMaterial(
    coastal ? { color: '#fff4d2', emissive: '#ffbd59', emissiveIntensity: 0.6 }
      : bollard ? { color: '#ffe2ac', emissive: '#ffbd70' }
        : { color: '#fff4d4', emissive: '#ffbe5e', emissiveIntensity: 0.4, toneMapped: false },
  ));
  const post = trackGeo(bollard ? new THREE.BoxGeometry(0.15, 0.37, 0.15)
    : new THREE.CylinderGeometry(coastal ? 0.06 : 0.08, coastal ? 0.08 : 0.12, coastal ? 3.2 : 5.2, 6));
  if (!bollard) post.translate(0, coastal ? 1.6 : 2.6, 0);
  const bulb = trackGeo(coastal ? new THREE.BoxGeometry(0.24, 0.16, 0.24)
    : bollard ? new THREE.BoxGeometry(0.19, 0.1, 0.19) : new THREE.BoxGeometry(0.45, 0.14, 0.24));
  if (coastal) bulb.translate(0, 3.25, 0);

  const arm = mounts.some(({ kind: style }) => style === 'median' || style === 'sidewalk')
    ? trackGeo(new THREE.BoxGeometry(1.5, 0.09, 0.09)) : undefined;
  const pool = mounts.some(({ kind: style }) => style !== 'inland' && style !== 'bollard')
    ? createPool(coastal, trackGeo, trackMat) : undefined;

  const batches = new Map<THREE.Material, Map<THREE.BufferGeometry, THREE.Matrix4[]>>();
  const dummy = new THREE.Object3D();
  function add(
    geometry: THREE.BufferGeometry, material: THREE.Material, mount: StreetLampMount,
    offset: number, y: number, sx = 1, sy = 1, sz = 1,
  ) {
    const { x, z } = streetLampPartPosition(mount, offset);
    dummy.position.set(x, mount.ground + y, z);
    dummy.rotation.y = mount.yaw ?? 0;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    const geometries = batches.get(material) ?? new Map<THREE.BufferGeometry, THREE.Matrix4[]>();
    const matrices = geometries.get(geometry) ?? [];
    matrices.push(dummy.matrix.clone());
    geometries.set(geometry, matrices);
    batches.set(material, geometries);
  }

  for (const mount of mounts) {
    if (mount.kind === 'coastal' || mount.kind === 'inland' || mount.kind === 'bollard') {
      const scale = mount.kind === 'inland' ? 0.88 : 1;
      add(post, postMat, mount, 0, 0, scale, scale, scale);
      add(bulb, bulbMaterial, mount, 0, mount.kind === 'inland' ? 4.56 : mount.kind === 'bollard' ? 0.20 : 0, scale, scale, scale);
      if (pool && mount.pool) {
        const { x, z, y } = mount.pool;
        add(pool.geometry, pool.material, { ...mount, x, z, ground: y }, 0, 0, 4.2, 1, 4.2);
      }
      continue;
    }
    const median = mount.kind === 'median';
    add(post, postMat, mount, 0, 0, median ? 1 : 0.85, median ? 1.05 : 0.88, median ? 1 : 0.85);
    for (const dir of median ? [-1, 1] : [mount.armDirection ?? 1]) {
      if (arm) add(arm, postMat, mount, dir * (median ? 0.78 : 0.72), median ? 5.16 : 4.37, median ? 1 : 0.95);
      add(bulb, bulbMaterial, mount, dir * (median ? 1.45 : 1.32), median ? 5.08 : 4.30, median ? 1 : 0.95);
      const size = median ? 6.4 : 5.5;
      if (pool) add(pool.geometry, pool.material, mount, dir * (median ? 3.8 : 3.2), 0.344 - mount.ground, size, 1, size);
    }
  }

  let pools: THREE.InstancedMesh | undefined;
  for (const [material, geometries] of batches) {
    for (const [geometry, matrices] of geometries) {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.receiveShadow = bollard;
      group.add(mesh);
      if (geometry === pool?.geometry) pools = mesh;
    }
  }

  return {
    update(emissiveIntensity: number, opacity = 0, showPools = true) {
      bulbMaterial.emissiveIntensity = emissiveIntensity;
      if (pool) pool.material.opacity = opacity;
      if (pools) pools.visible = showPools;
    },
  };
}
