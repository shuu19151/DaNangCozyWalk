import * as THREE from 'three';

type TrackGeometry = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMaterial = <T extends THREE.Material>(material: T) => T;

export interface BusShelterKit {
  /** One shelter in local space: long axis on X, street side faces +Z, ground at y = 0. */
  create(): THREE.Group;
  /** Emissive materials (canopy lights, info screen) for the caller's night-glow loop. */
  litMats: THREE.MeshStandardMaterial[];
}

/**
 * Cozy cantilever bus shelter: flat canopy with lit panels underneath, one post,
 * bench with backrest, info kiosk with a glowing screen and a small bus sign.
 * Geometry and materials are shared by every shelter and released through the
 * caller's trackGeo/trackMat disposal lists.
 */
export function createBusShelterKit(trackGeo: TrackGeometry, trackMat: TrackMaterial): BusShelterKit {
  const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
    trackMat(new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra }));
  const canopyMat = std('#5d5482', { roughness: 0.5, metalness: 0.3 });
  const trimMat = std('#3e7fb0', { metalness: 0.4 });
  const postMat = std('#9c8fae', { roughness: 0.4, metalness: 0.5 });
  const benchMat = std('#8a76b0');
  const kioskMat = std('#e8d9b0');
  const panelMat = std('#e89a7e');
  const signMat = std('#e0574a', { emissive: '#ff8a6a', emissiveIntensity: 0.06 });
  const lightMat = std('#fff1d6', { emissive: '#ffe4b8', emissiveIntensity: 0.06 });
  const screenMat = std('#3f9be0', { emissive: '#56b4ff', emissiveIntensity: 0.06 });

  const box = new Map<string, THREE.BoxGeometry>();
  const geo = (w: number, h: number, d: number) => {
    const key = `${w}|${h}|${d}`;
    let g = box.get(key);
    if (!g) box.set(key, (g = trackGeo(new THREE.BoxGeometry(w, h, d))));
    return g;
  };

  return {
    litMats: [lightMat, screenMat, signMat],
    create() {
      const group = new THREE.Group();
      const add = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
        const mesh = new THREE.Mesh(geo(w, h, d), mat);
        mesh.position.set(x, y, z);
        mesh.castShadow = mat !== lightMat && mat !== screenMat;
        mesh.receiveShadow = true;
        group.add(mesh);
      };
      // Canopy, blue edge trim and three lit panels underneath.
      add(5.4, 0.16, 1.9, 0, 2.78, 0, canopyMat);
      add(5.5, 0.08, 0.06, 0, 2.74, 0.96, trimMat);
      for (const x of [-1.75, 0, 1.75]) add(1.55, 0.03, 1.3, x, 2.685, 0, lightMat);
      // Single post near the right end, with the bus sign plate on it.
      add(0.16, 2.7, 0.16, 2.2, 1.35, -0.55, postMat);
      add(0.36, 0.5, 0.05, 2.2, 1.55, -0.45, signMat);
      // Bench: seat, backrest, two legs.
      add(2.3, 0.1, 0.45, 0.2, 0.46, -0.35, benchMat);
      add(2.3, 0.32, 0.08, 0.2, 0.78, -0.58, benchMat);
      for (const x of [-0.75, 1.15]) add(0.08, 0.42, 0.36, x, 0.21, -0.35, postMat);
      // Info kiosk: cream cabinet, salmon lower panel, glowing screen facing the street.
      add(0.95, 2.05, 0.5, -1.95, 1.025, -0.5, kioskMat);
      add(0.75, 0.8, 0.02, -1.95, 0.55, -0.24, panelMat);
      add(0.75, 0.55, 0.02, -1.95, 1.55, -0.24, screenMat);
      return group;
    },
  };
}
