import * as THREE from 'three';
import type { QualityLevel } from '../../types/game';
import {
  createCrossedLeafCardsGeometry,
  createShrubClusterGeometry,
  createShrubFlowerGeometry,
  createShrubShadowDiscGeometry,
  createShrubSproutsGeometry,
  type ShrubLobeSpec,
  type ShrubSproutSpec,
} from './geometry';

type TrackGeo = (geometry: THREE.BufferGeometry) => THREE.BufferGeometry;
type TrackMat = (material: THREE.MeshStandardMaterial) => THREE.Material;

export interface ShrubMount {
  x: number;
  z: number;
  ground: number;
  yaw?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  leafTint?: THREE.ColorRepresentation;
  /** Optional tropical blossom accent tint (e.g. warm yellow, coral, cream). */
  blossomTint?: THREE.ColorRepresentation;
}

export interface ShrubKitOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  cardCount?: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Instanced HD-2D ornamental shrub & flowering planter kit:
 * combines a compact shaded inner core (prevents hollow gaps) with crossed
 * alpha-cutout pixel leaf cards and optional tropical blossom accent cards.
 */
export function createShrubKit(
  leafTexture: THREE.Texture,
  blossomTexture: THREE.Texture | null,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  options: ShrubKitOptions = {},
) {
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  const cardCount = options.cardCount ?? 6;

  // Shaded low-poly inner core grounding the shrub so cards never look paper-thin
  const coreGeo = trackGeo(new THREE.IcosahedronGeometry(0.32, 0));
  coreGeo.scale(1.08, 0.72, 1.08);
  coreGeo.translate(0, 0.24, 0);

  const cardsGeo = trackGeo(createCrossedLeafCardsGeometry(cardCount, 0.54, 0.68, 0.34));
  const blossomGeo = blossomTexture
    ? trackGeo(createCrossedLeafCardsGeometry(3, 0.58, 0.74, 0.38))
    : null;

  const coreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c4a25',
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const leafMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: leafTexture,
      color: '#ffffff',
      alphaTest: 0.45,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const blossomMat = blossomTexture
    ? trackMat(
        new THREE.MeshStandardMaterial({
          map: blossomTexture,
          color: '#ffffff',
          alphaTest: 0.45,
          transparent: false,
          side: THREE.DoubleSide,
          roughness: 0.84,
          metalness: 0.0,
        }),
      )
    : null;

  return {
    build(group: THREE.Group, mounts: readonly ShrubMount[], lowCount = mounts.length) {
      if (mounts.length === 0) {
        return (_quality: QualityLevel) => {};
      }

      const cores = new THREE.InstancedMesh(coreGeo, coreMat, mounts.length);
      const leaves = new THREE.InstancedMesh(cardsGeo, leafMat, mounts.length);
      cores.castShadow = castShadow;
      cores.receiveShadow = receiveShadow;
      leaves.castShadow = castShadow;
      leaves.receiveShadow = receiveShadow;

      const hasLeafTint = mounts.some((m) => m.leafTint !== undefined);
      const floweringMounts =
        blossomGeo && blossomMat ? mounts.filter((m) => m.blossomTint !== undefined) : [];
      const blossoms =
        blossomGeo && blossomMat && floweringMounts.length > 0
          ? new THREE.InstancedMesh(blossomGeo, blossomMat, floweringMounts.length)
          : null;

      mounts.forEach((m, i) => {
        const sx = m.scaleX ?? 1;
        const sy = m.scaleY ?? 1;
        const sz = m.scaleZ ?? 1;
        _dummy.position.set(m.x, m.ground, m.z);
        _dummy.rotation.set(0, m.yaw ?? i * 1.17, 0);
        _dummy.scale.set(sx, sy, sz);
        _dummy.updateMatrix();
        cores.setMatrixAt(i, _dummy.matrix);
        leaves.setMatrixAt(i, _dummy.matrix);
        if (hasLeafTint) {
          leaves.setColorAt(i, _color.set(m.leafTint ?? 0xffffff));
        }
      });

      cores.instanceMatrix.needsUpdate = true;
      leaves.instanceMatrix.needsUpdate = true;
      if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
      cores.computeBoundingSphere();
      leaves.computeBoundingSphere();
      group.add(cores, leaves);

      if (blossoms) {
        floweringMounts.forEach((m, i) => {
          const sx = (m.scaleX ?? 1) * 1.03;
          const sy = (m.scaleY ?? 1) * 1.04;
          const sz = (m.scaleZ ?? 1) * 1.03;
          _dummy.position.set(m.x, m.ground + 0.04, m.z);
          _dummy.rotation.set(0, (m.yaw ?? i * 1.17) + 0.55, 0);
          _dummy.scale.set(sx, sy, sz);
          _dummy.updateMatrix();
          blossoms.setMatrixAt(i, _dummy.matrix);
          blossoms.setColorAt(i, _color.set(m.blossomTint ?? '#f5efe2'));
        });
        blossoms.instanceMatrix.needsUpdate = true;
        if (blossoms.instanceColor) blossoms.instanceColor.needsUpdate = true;
        blossoms.computeBoundingSphere();
        group.add(blossoms);
      }

      const lowFlowerCount = Math.min(floweringMounts.length, Math.max(0, lowCount));
      return (quality: QualityLevel) => {
        const count = quality === 'low' ? lowCount : mounts.length;
        cores.count = count;
        leaves.count = count;
        if (blossoms) blossoms.count = quality === 'low' ? lowFlowerCount : floweringMounts.length;
      };
    },
  };
}

export type ShrubSize = 'small' | 'medium' | 'large';
export type ShrubPalette = 'olive' | 'emerald';

/** Two built-in coastal pixel-art foliage palettes drawn from the approved reference sheet. */
export const SHRUB_PALETTES: Record<ShrubPalette, string> = {
  olive: '#88c448',
  emerald: '#74c48a',
};

export interface ShrubSizeSpec {
  readonly size: ShrubSize;
  readonly width: number;
  readonly height: number;
  readonly lobes: readonly ShrubLobeSpec[];
  readonly sprouts: readonly ShrubSproutSpec[];
  readonly shadowRadiusX: number;
  readonly shadowRadiusZ: number;
  readonly blossomRadius: number;
  readonly blossomHeight: number;
}

/**
 * Standardized 3-tier rounded pixel-art shrub presets calibrated against
 * the 2.02 m player sprite height:
 * - small  (~0.65 × 0.42 m): single compact rounded cushion dome
 * - medium (~1.10 × 0.78 m): 3 overlapping cushion domes (1 crown + 2 lower lobes)
 * - large  (~1.65 × 1.18 m): 6 overlapping cushion domes (2 upper + 1 center + 3 lower)
 */
export const SHRUB_SIZE_SPECS: Record<ShrubSize, ShrubSizeSpec> = {
  small: {
    size: 'small',
    width: 0.65,
    height: 0.42,
    lobes: [
      { x: 0, y: 0, z: 0, rx: 0.325, ry: 0.42, rz: 0.31 },
    ],
    sprouts: [
      { x: 0.14, y: 0.35, z: -0.05, size: 0.16, yaw: 0.4, tilt: 0.22 },
      { x: -0.18, y: 0.31, z: 0.06, size: 0.14, yaw: 2.3, tilt: 0.28 },
      { x: 0.04, y: 0.37, z: 0.14, size: 0.13, yaw: -1.1, tilt: 0.2 },
    ],
    shadowRadiusX: 0.36,
    shadowRadiusZ: 0.34,
    blossomRadius: 0.3,
    blossomHeight: 0.4,
  },
  medium: {
    size: 'medium',
    width: 1.1,
    height: 0.78,
    lobes: [
      // Tall primary crown dome slightly back-left
      { x: -0.04, y: 0.12, z: -0.04, rx: 0.42, ry: 0.66, rz: 0.39 },
      // Lower front-right plump cushion
      { x: 0.24, y: 0, z: 0.12, rx: 0.31, ry: 0.44, rz: 0.3 },
      // Lower front-left plump cushion
      { x: -0.24, y: 0, z: 0.1, rx: 0.31, ry: 0.46, rz: 0.29 },
    ],
    sprouts: [
      { x: -0.1, y: 0.72, z: -0.08, size: 0.2, yaw: 0.3, tilt: 0.18 },
      { x: 0.26, y: 0.62, z: -0.1, size: 0.18, yaw: 1.4, tilt: 0.28 },
      { x: -0.44, y: 0.38, z: 0.08, size: 0.18, yaw: -1.6, tilt: 0.42 },
      { x: 0.46, y: 0.36, z: 0.14, size: 0.17, yaw: 1.7, tilt: 0.42 },
      { x: 0.06, y: 0.68, z: 0.18, size: 0.16, yaw: -0.6, tilt: 0.24 },
    ],
    shadowRadiusX: 0.6,
    shadowRadiusZ: 0.54,
    blossomRadius: 0.52,
    blossomHeight: 0.72,
  },
  large: {
    size: 'large',
    width: 1.65,
    height: 1.18,
    lobes: [
      // 2 upper back cushion domes
      { x: -0.26, y: 0.46, z: -0.22, rx: 0.41, ry: 0.72, rz: 0.38 },
      { x: 0.29, y: 0.4, z: -0.2, rx: 0.38, ry: 0.64, rz: 0.36 },
      // 1 mid-center sunlit cushion
      { x: 0.04, y: 0.28, z: 0.04, rx: 0.39, ry: 0.58, rz: 0.36 },
      // 3 lower front/side grounded cushions
      { x: -0.45, y: 0, z: 0.06, rx: 0.37, ry: 0.56, rz: 0.35 },
      { x: 0.0, y: 0, z: 0.28, rx: 0.36, ry: 0.48, rz: 0.33 },
      { x: 0.46, y: 0, z: 0.12, rx: 0.36, ry: 0.52, rz: 0.34 },
    ],
    sprouts: [
      { x: -0.34, y: 1.1, z: -0.24, size: 0.24, yaw: 0.25, tilt: 0.2 },
      { x: 0.38, y: 0.98, z: -0.22, size: 0.22, yaw: 1.2, tilt: 0.24 },
      { x: 0.06, y: 1.04, z: -0.26, size: 0.2, yaw: -0.8, tilt: 0.22 },
      { x: -0.74, y: 0.46, z: 0.06, size: 0.22, yaw: -1.7, tilt: 0.48 },
      { x: 0.74, y: 0.44, z: 0.12, size: 0.22, yaw: 1.65, tilt: 0.48 },
      { x: -0.58, y: 0.84, z: -0.18, size: 0.19, yaw: -1.2, tilt: 0.36 },
      { x: 0.58, y: 0.78, z: -0.14, size: 0.19, yaw: 1.15, tilt: 0.36 },
      { x: 0.02, y: 0.78, z: 0.22, size: 0.18, yaw: 0.1, tilt: 0.25 },
    ],
    shadowRadiusX: 0.88,
    shadowRadiusZ: 0.78,
    blossomRadius: 0.76,
    blossomHeight: 1.05,
  },
};

export interface RoundedShrubMount {
  x: number;
  z: number;
  ground: number;
  /** Standardized preset size (defaults to 'medium'). */
  size?: ShrubSize;
  /** Reference-sheet foliage palette (defaults to 'olive'). */
  palette?: ShrubPalette;
  /** Optional custom tint override instead of `palette`. */
  tint?: THREE.ColorRepresentation;
  /** Optional tropical blossom accent tint. */
  blossomTint?: THREE.ColorRepresentation;
  /** Draws the four-color pixel flowers when the kit has a mixed flower texture. */
  flowers?: 'mixed';
  yaw?: number;
  /** Uniform scale multiplier applied on top of the size preset. */
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  /** Whether to retain this shrub when QualityLevel is 'low' (defaults to true). */
  lowQualityKeep?: boolean;
}

export interface RoundedShrubKitOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Adds a flat grounded oval contact-shadow disc beneath every bush (defaults to true). */
  includeShadow?: boolean;
  /** Atlas from createRoundedShrubFlowerTexture. The caller owns the texture. */
  mixedFlowerTexture?: THREE.Texture;
}

const SHRUB_SIZES: readonly ShrubSize[] = ['small', 'medium', 'large'];

const ROUNDED_SHRUB_FLOWERS = {
  small: { cardSize: 0.20, anchors: [[-0.16, 0.09], [0.11, 0.15], [0.13, -0.11], [-0.11, -0.15]] },
  medium: { cardSize: 0.23, anchors: [
    [-0.40, 0.22], [0.25, 0.34], [-0.19, 0.09], [0.16, -0.12], [-0.22, -0.23], [0.46, 0.11],
  ] },
  large: { cardSize: 0.28, anchors: [
    [-0.66, 0.21], [-0.16, 0.42], [0.50, 0.31], [-0.14, 0.14], [0.34, 0.05],
    [-0.40, -0.14], [0.27, -0.28], [-0.21, -0.44], [0.53, -0.29],
  ] },
} as const;

/**
 * Instanced HD-2D 3-size rounded pixel-art shrub kit (`small` / `medium` / `large`).
 * Combines overlapping rounded cushion lobes mapped with a crisp stippled pixel-art
 * leaf ramp, alpha-cutout stray edge sprouts, grounded oval contact shadows, and
 * optional tropical blossom accents — batched per active size tier.
 */
export function createRoundedShrubKit(
  domeTexture: THREE.Texture,
  sproutTexture: THREE.Texture | null,
  blossomTexture: THREE.Texture | null,
  trackGeo: TrackGeo,
  trackMat: TrackMat,
  options: RoundedShrubKitOptions = {},
) {
  const castShadow = options.castShadow ?? true;
  const receiveShadow = options.receiveShadow ?? true;
  const includeShadow = options.includeShadow ?? true;

  const domeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: domeTexture,
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  const sproutMat = sproutTexture
    ? trackMat(
        new THREE.MeshStandardMaterial({
          map: sproutTexture,
          color: '#ffffff',
          alphaTest: 0.45,
          transparent: false,
          side: THREE.DoubleSide,
          roughness: 0.88,
          metalness: 0.0,
        }),
      )
    : null;

  const blossomMat = blossomTexture
    ? trackMat(
        new THREE.MeshStandardMaterial({
          map: blossomTexture,
          color: '#ffffff',
          alphaTest: 0.45,
          transparent: false,
          side: THREE.DoubleSide,
          roughness: 0.84,
          metalness: 0.0,
        }),
      )
    : null;

  const shadowMat = includeShadow
    ? trackMat(
        new THREE.MeshStandardMaterial({
          color: '#1b2b18',
          roughness: 1.0,
          metalness: 0.0,
          transparent: true,
          opacity: 0.44,
          depthWrite: false,
        }),
      )
    : null;

  const mixedFlowerMat = options.mixedFlowerTexture
    ? trackMat(new THREE.MeshStandardMaterial({
        map: options.mixedFlowerTexture,
        side: THREE.DoubleSide,
        alphaTest: 0.45,
        roughness: 0.88,
      }))
    : null;

  const geoCache = new Map<
    ShrubSize,
    {
      dome: THREE.BufferGeometry;
      sprout: THREE.BufferGeometry | null;
      shadow: THREE.BufferGeometry | null;
      blossom: THREE.BufferGeometry | null;
      mixedFlowers: THREE.BufferGeometry | null;
    }
  >();

  const getSizeGeos = (size: ShrubSize, needsBlossom: boolean, needsMixedFlowers: boolean) => {
    let entry = geoCache.get(size);
    const spec = SHRUB_SIZE_SPECS[size];
    if (!entry) {
      entry = {
        dome: trackGeo(createShrubClusterGeometry(spec.lobes)),
        sprout: sproutMat ? trackGeo(createShrubSproutsGeometry(spec.sprouts)) : null,
        shadow: shadowMat
          ? trackGeo(createShrubShadowDiscGeometry(spec.shadowRadiusX, spec.shadowRadiusZ))
          : null,
        blossom: null,
        mixedFlowers: null,
      };
      geoCache.set(size, entry);
    }
    if (needsBlossom && blossomMat && !entry.blossom) {
      entry.blossom = trackGeo(
        createCrossedLeafCardsGeometry(3, spec.blossomRadius, spec.blossomHeight, 0.34),
      );
    }
    if (needsMixedFlowers && !entry.mixedFlowers) {
      const { anchors, cardSize } = ROUNDED_SHRUB_FLOWERS[size];
      entry.mixedFlowers = trackGeo(createShrubFlowerGeometry(spec.lobes, anchors, cardSize));
    }
    return entry;
  };

  return {
    build(group: THREE.Group, mounts: readonly RoundedShrubMount[]) {
      if (mounts.length === 0) {
        return (_quality: QualityLevel) => {};
      }

      const updaters: Array<(quality: QualityLevel) => void> = [];

      for (const size of SHRUB_SIZES) {
        const bucket = mounts.filter((m) => (m.size ?? 'medium') === size);
        if (bucket.length === 0) continue;

        // Sort lowQualityKeep items first so Low quality trims cleanly by reducing `.count`
        bucket.sort((a, b) => Number(b.lowQualityKeep !== false) - Number(a.lowQualityKeep !== false));
        const lowCount = bucket.filter((m) => m.lowQualityKeep !== false).length;

        const mixed = mixedFlowerMat ? bucket.filter((m) => m.flowers === 'mixed') : [];
        const flowering = blossomMat
          ? bucket.filter((m) => m.blossomTint !== undefined && (!mixedFlowerMat || m.flowers !== 'mixed'))
          : [];
        const lowFlowerCount = flowering.filter((m) => m.lowQualityKeep !== false).length;
        const lowMixedCount = mixed.filter((m) => m.lowQualityKeep !== false).length;
        const geos = getSizeGeos(size, flowering.length > 0, mixed.length > 0);

        const domes = new THREE.InstancedMesh(geos.dome, domeMat, bucket.length);
        domes.castShadow = castShadow;
        domes.receiveShadow = receiveShadow;

        const sprouts =
          geos.sprout && sproutMat
            ? new THREE.InstancedMesh(geos.sprout, sproutMat, bucket.length)
            : null;
        if (sprouts) {
          sprouts.castShadow = false;
          sprouts.receiveShadow = receiveShadow;
        }

        const shadows =
          geos.shadow && shadowMat
            ? new THREE.InstancedMesh(geos.shadow, shadowMat, bucket.length)
            : null;

        const mixedFlowers = geos.mixedFlowers && mixedFlowerMat && mixed.length > 0
          ? new THREE.InstancedMesh(geos.mixedFlowers, mixedFlowerMat, mixed.length)
          : null;
        let mixedIndex = 0;

        bucket.forEach((m, i) => {
          const baseScale = m.scale ?? 1;
          const sx = (m.scaleX ?? 1) * baseScale;
          const sy = (m.scaleY ?? 1) * baseScale;
          const sz = (m.scaleZ ?? 1) * baseScale;
          const yaw = m.yaw ?? i * 1.17;
          const col = m.tint ?? SHRUB_PALETTES[m.palette ?? 'olive'];

          _dummy.position.set(m.x, m.ground, m.z);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(sx, sy, sz);
          _dummy.updateMatrix();

          domes.setMatrixAt(i, _dummy.matrix);
          domes.setColorAt(i, _color.set(col));

          if (mixedFlowers && m.flowers === 'mixed') {
            mixedFlowers.setMatrixAt(mixedIndex++, _dummy.matrix);
          }
          if (sprouts) {
            sprouts.setMatrixAt(i, _dummy.matrix);
            sprouts.setColorAt(i, _color.set(col));
          }

          if (shadows) {
            _dummy.scale.set(sx, 1, sz);
            _dummy.updateMatrix();
            shadows.setMatrixAt(i, _dummy.matrix);
          }
        });

        domes.instanceMatrix.needsUpdate = true;
        if (domes.instanceColor) domes.instanceColor.needsUpdate = true;
        domes.computeBoundingSphere();
        group.add(domes);

        if (sprouts) {
          sprouts.instanceMatrix.needsUpdate = true;
          if (sprouts.instanceColor) sprouts.instanceColor.needsUpdate = true;
          sprouts.computeBoundingSphere();
          group.add(sprouts);
        }

        if (shadows) {
          shadows.instanceMatrix.needsUpdate = true;
          shadows.computeBoundingSphere();
          group.add(shadows);
        }

        if (mixedFlowers) {
          mixedFlowers.instanceMatrix.needsUpdate = true;
          mixedFlowers.computeBoundingSphere();
          group.add(mixedFlowers);
        }

        let blossoms: THREE.InstancedMesh | null = null;
        if (flowering.length > 0 && geos.blossom && blossomMat) {
          blossoms = new THREE.InstancedMesh(geos.blossom, blossomMat, flowering.length);
          flowering.forEach((m, i) => {
            const baseScale = m.scale ?? 1;
            _dummy.position.set(m.x, m.ground + 0.04, m.z);
            _dummy.rotation.set(0, (m.yaw ?? i * 1.17) + 0.5, 0);
            _dummy.scale.set(
              (m.scaleX ?? 1) * baseScale * 1.03,
              (m.scaleY ?? 1) * baseScale * 1.04,
              (m.scaleZ ?? 1) * baseScale * 1.03,
            );
            _dummy.updateMatrix();
            blossoms!.setMatrixAt(i, _dummy.matrix);
            blossoms!.setColorAt(i, _color.set(m.blossomTint ?? '#f5efe2'));
          });
          blossoms.instanceMatrix.needsUpdate = true;
          if (blossoms.instanceColor) blossoms.instanceColor.needsUpdate = true;
          blossoms.computeBoundingSphere();
          group.add(blossoms);
        }

        updaters.push((quality: QualityLevel) => {
          const count = quality === 'low' ? lowCount : bucket.length;
          domes.count = count;
          if (sprouts) sprouts.count = count;
          if (shadows) shadows.count = count;
          if (mixedFlowers) mixedFlowers.count = quality === 'low' ? lowMixedCount : mixed.length;
          if (blossoms) {
            blossoms.count = quality === 'low' ? lowFlowerCount : flowering.length;
          }
        });
      }

      return (quality: QualityLevel) => {
        for (const update of updaters) update(quality);
      };
    },
  };
}
