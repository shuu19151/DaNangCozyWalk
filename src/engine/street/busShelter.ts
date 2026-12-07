import * as THREE from 'three';

type TrackGeo = <T extends THREE.BufferGeometry>(geometry: T) => T;
type TrackMat = <T extends THREE.Material>(material: T) => T;

export interface BusShelterKit {
  create: () => THREE.Group;
  litMats: THREE.MeshStandardMaterial[];
}

/**
 * Shared low-poly bus shelter kit using muted warm slate and concrete tones
 * that harmonize with the surrounding limestone sidewalks and steel poles.
 * Local +Z faces the roadway.
 */
export function createBusShelterKit(trackGeo: TrackGeo, trackMat: TrackMat): BusShelterKit {
  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#454d54', roughness: 0.5, metalness: 0.48 }),
  );
  // Muted warm slate roof + light stone fascia trim (replaces flat blue/purple roof)
  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#5b6268', roughness: 0.78, metalness: 0.14 }),
  );
  const fasciaMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cfc8ba', roughness: 0.82 }),
  );
  const glassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#a8bcc4',
      roughness: 0.25,
      metalness: 0.12,
      transparent: true,
      opacity: 0.42,
    }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#8f6a47', roughness: 0.86 }),
  );
  const mapPanelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e8e2d4',
      emissive: '#f6d8a6',
      emissiveIntensity: 0.1,
      roughness: 0.45,
    }),
  );

  const postGeo = trackGeo(new THREE.BoxGeometry(0.11, 2.38, 0.11));
  const roofGeo = trackGeo(new THREE.BoxGeometry(4.4, 0.12, 1.55));
  const fasciaGeo = trackGeo(new THREE.BoxGeometry(4.48, 0.08, 1.62));
  const backGlassGeo = trackGeo(new THREE.BoxGeometry(3.85, 1.68, 0.05));
  const sideGlassGeo = trackGeo(new THREE.BoxGeometry(0.05, 1.68, 1.15));
  const railGeo = trackGeo(new THREE.BoxGeometry(4.0, 0.07, 0.08));
  const benchSeatGeo = trackGeo(new THREE.BoxGeometry(2.6, 0.08, 0.44));
  const benchLegGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.42, 0.36));
  const boxFrameGeo = trackGeo(new THREE.BoxGeometry(0.95, 1.25, 0.1));
  const boxFaceGeo = trackGeo(new THREE.BoxGeometry(0.8, 1.08, 0.02));

  const create = (): THREE.Group => {
    const g = new THREE.Group();

    // Rear structural posts
    for (const px of [-1.95, 0, 1.95]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(px, 1.19, -0.58);
      post.castShadow = true;
      g.add(post);
    }

    // Top and bottom rear frame rails
    const topRail = new THREE.Mesh(railGeo, frameMat);
    topRail.position.set(0, 2.08, -0.58);
    const botRail = new THREE.Mesh(railGeo, frameMat);
    botRail.position.set(0, 0.34, -0.58);
    g.add(topRail, botRail);

    // Tempered glass back and side windbreak
    const backGlass = new THREE.Mesh(backGlassGeo, glassMat);
    backGlass.position.set(0, 1.21, -0.58);
    const leftGlass = new THREE.Mesh(sideGlassGeo, glassMat);
    leftGlass.position.set(-1.95, 1.21, -0.02);
    g.add(backGlass, leftGlass);

    // Route timetable lightbox on the right side
    const mapFrame = new THREE.Mesh(boxFrameGeo, frameMat);
    mapFrame.position.set(1.25, 1.32, -0.52);
    const mapFace = new THREE.Mesh(boxFaceGeo, mapPanelMat);
    mapFace.position.set(1.25, 1.32, -0.46);
    g.add(mapFrame, mapFace);

    // Warm timber waiting bench
    const seat = new THREE.Mesh(benchSeatGeo, woodMat);
    seat.position.set(-0.45, 0.46, -0.24);
    g.add(seat);
    for (const lx of [-1.45, -0.45, 0.55]) {
      const leg = new THREE.Mesh(benchLegGeo, frameMat);
      leg.position.set(lx, 0.21, -0.24);
      g.add(leg);
    }

    // Gently sloped cantilevered roof with light concrete trim
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 2.44, 0.04);
    roof.rotation.x = 0.05;
    roof.castShadow = true;
    roof.receiveShadow = true;
    const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
    fascia.position.set(0, 2.38, 0.04);
    fascia.rotation.x = 0.05;
    g.add(roof, fascia);

    return g;
  };

  return { create, litMats: [mapPanelMat] };
}
