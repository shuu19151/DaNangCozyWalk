import type * as THREE from 'three';
import type { ColliderAABB } from '../../types/game';

/** Size of a building module in its own local frame (metres). Width runs along local X, depth along local Z. */
export interface BuildingSpec {
  footprint: { w: number; d: number };
  height: number;
}

/**
 * What a building builder returns. Everything is in the building's local frame: origin at the footprint centre
 * on the ground (y = 0), facade facing local +Z, group unrotated, colliders as local AABBs. The caller poses it.
 */
export interface BuildingModule {
  group: THREE.Group;
  spec: BuildingSpec;
  /** Emissive materials the caller brightens at night. */
  litMats: THREE.MeshStandardMaterial[];
  colliders: ColliderAABB[];
  landmarkId?: string;
}
