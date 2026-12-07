import * as THREE from 'three';
import type { BuildingSpec } from '../../types/game';
import type { ProceduralTextureSet } from '../textures';
import { applyCameraOcclusionFade, type OcclusionUniforms } from '../shaders';

/** Promenade building (cafe / kiosk / shop / villa) built from a region's BuildingSpec. */
export function buildCompositeBuilding(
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
