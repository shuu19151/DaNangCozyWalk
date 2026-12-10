import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  cameraPresetsFor,
  formatSpecText,
  PREVIEW_LIGHTING_PRESETS,
  sizeOf,
  type PreviewCameraId,
  type PreviewTimeId,
} from './building-preview-presets';
import { findPreviewBuilding, PREVIEW_BUILDINGS } from './building-registry';

const stage = document.getElementById('preview-stage');
if (!stage) throw new Error('Missing #preview-stage');

// Tracked procedural assets for clean disposal
const geometries: THREE.BufferGeometry[] = [];
const materials: THREE.Material[] = [];
const textures: THREE.Texture[] = [];
const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
  geometries.push(g);
  return g;
};
const trackMat = <T extends THREE.Material>(m: T) => {
  materials.push(m);
  return m;
};
const trackTex = <T extends THREE.Texture>(t: T) => {
  textures.push(t);
  return t;
};

// The building under test, chosen with ?b=<id> (see building-registry.ts). It lives in its own local frame.
const entry = findPreviewBuilding(new URLSearchParams(location.search).get('b'));
const building = entry.build(trackGeo, trackMat, trackTex);
const spec = building.spec;
const { w: footW, d: footD } = spec.footprint;
const SIZE = sizeOf(spec);
const SCALE = Math.max(SIZE, 40) / 150; // the sun/shadow rig was tuned on the 150 m tower
const cameraPresets = cameraPresetsFor(spec);

document.title = `Xem trước ${entry.name}`;
const nameEl = document.getElementById('building-name');
if (nameEl) nameEl.textContent = entry.name;
const specSizeEl = document.getElementById('spec-size');
if (specSizeEl) specSizeEl.textContent = formatSpecText(spec);
const buildingBtns = document.getElementById('building-buttons');
if (buildingBtns) {
  for (const b of PREVIEW_BUILDINGS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.textContent = b.name;
    btn.setAttribute('aria-pressed', String(b === entry));
    btn.addEventListener('click', () => {
      location.search = `?b=${encodeURIComponent(b.id)}`;
    });
    buildingBtns.appendChild(btn);
  }
}

const isSoftwareGl = (() => {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.setSize(stage.clientWidth || window.innerWidth, stage.clientHeight || window.innerHeight);
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PREVIEW_LIGHTING_PRESETS.day.skyColor);
scene.fog = new THREE.Fog(PREVIEW_LIGHTING_PRESETS.day.fogColor, SIZE * 1.7, SIZE * 4.5);

const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
const envTarget = pmrem.fromScene(room, 0.04);
room.dispose();
pmrem.dispose();
scene.environment = envTarget.texture;
scene.environmentIntensity = 0.42;

const camera = new THREE.PerspectiveCamera(
  38,
  (stage.clientWidth || window.innerWidth) / (stage.clientHeight || window.innerHeight),
  1,
  1400,
);
const initialCam = cameraPresets.overview;
camera.position.set(...initialCam.position);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !isSoftwareGl;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.72;
controls.minDistance = Math.max(5, SIZE * 0.12);
controls.maxDistance = SIZE * 3.2;
controls.target.set(...initialCam.target);
controls.update();

// Studio 3-point lighting rig
const hemiLight = new THREE.HemisphereLight('#bfe0ff', '#8d7b60', 0.72);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff5e0', 1.9);
sunLight.castShadow = !isSoftwareGl;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.left = -Math.max(footW, footD) * 3.4;
sunLight.shadow.camera.right = Math.max(footW, footD) * 3.4;
sunLight.shadow.camera.top = spec.height * 1.24 + 10;
sunLight.shadow.camera.bottom = -spec.height * 0.3 - 5;
sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 500 * SCALE + 60;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.02;
sunLight.target.position.set(0, spec.height * 0.42, 0);
scene.add(sunLight);
scene.add(sunLight.target);

const rimLight = new THREE.DirectionalLight('#b9dcff', 0.45);
rimLight.position.set(-95, 110, -120);
scene.add(rimLight);

// Grounding plane & radial contact shadow
const groundMat = trackMat(new THREE.MeshStandardMaterial({ color: '#8d9b87', roughness: 0.94 }));
const ground = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(720, 64)).rotateX(-Math.PI / 2), groundMat);
ground.receiveShadow = true;
scene.add(ground);

const contactCanvas = document.createElement('canvas');
contactCanvas.width = 128;
contactCanvas.height = 128;
const cCtx = contactCanvas.getContext('2d')!;
const grad = cCtx.createRadialGradient(64, 64, 14, 64, 64, 62);
grad.addColorStop(0, 'rgba(10, 14, 18, 0.48)');
grad.addColorStop(0.65, 'rgba(10, 14, 18, 0.18)');
grad.addColorStop(1, 'rgba(10, 14, 18, 0)');
cCtx.fillStyle = grad;
cCtx.fillRect(0, 0, 128, 128);
const contactTex = trackTex(new THREE.CanvasTexture(contactCanvas));
const contactShadow = new THREE.Mesh(
  trackGeo(new THREE.PlaneGeometry(footW * 1.5, footD * 1.96)).rotateX(-Math.PI / 2),
  trackMat(new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false })),
);
contactShadow.position.y = 0.02;
scene.add(contactShadow);

// The building was built at the top of the file; add it to the scene
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
for (const tex of textures) {
  if (tex !== contactTex) tex.anisotropy = maxAniso;
}
building.group.traverse((obj) => {
  if (obj instanceof THREE.Mesh) {
    obj.castShadow = !isSoftwareGl;
    obj.receiveShadow = true;
  }
});
scene.add(building.group);

// Toggleable scale grid & collider wireframe
const helpersGroup = new THREE.Group();
const gridSize = Math.max(40, Math.ceil((SIZE * 0.8) / 10) * 10);
const grid = new THREE.GridHelper(gridSize, gridSize / 5, '#bda36a', '#55686b');
grid.position.y = 0.04;
const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
for (const gm of gridMats) {
  gm.transparent = true;
  gm.opacity = 0.55;
  gm.polygonOffset = true;
  gm.polygonOffsetFactor = -1;
  gm.polygonOffsetUnits = -1;
}
helpersGroup.add(grid);

// Collider AABBs (yellow, 4 m tall: colliders are 2D) and the declared footprint (cyan, on the ground)
const colliderMat = trackMat(new THREE.LineBasicMaterial({ color: '#ffd36b' }));
for (const col of building.colliders) {
  const cw = col.maxX - col.minX;
  const cd = col.maxZ - col.minZ;
  const ch = 4;
  const edgesGeo = trackGeo(new THREE.EdgesGeometry(trackGeo(new THREE.BoxGeometry(cw, ch, cd))));
  const colliderBox = new THREE.LineSegments(edgesGeo, colliderMat);
  colliderBox.position.set((col.minX + col.maxX) / 2, ch / 2, (col.minZ + col.maxZ) / 2);
  helpersGroup.add(colliderBox);
}
const footprintLine = new THREE.LineSegments(
  trackGeo(new THREE.EdgesGeometry(trackGeo(new THREE.BoxGeometry(footW, 0.02, footD)))),
  trackMat(new THREE.LineBasicMaterial({ color: '#6fe3ff' })),
);
footprintLine.position.y = 0.06;
helpersGroup.add(footprintLine);
scene.add(helpersGroup);

// Pre-allocated camera transition & render pacing
const _camGoalPos = new THREE.Vector3(...initialCam.position);
const _camGoalTarget = new THREE.Vector3(...initialCam.target);
let transitioningCamera = false;
let lastFrameTime = performance.now();
let frameId = 0;
let timerId = 0;
let renderBusy = false;
let renderDirty = false;
let disposed = false;

function afterDraw(done: () => void) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
  if (!sync) {
    timerId = window.setTimeout(done, 40);
    return;
  }
  gl.flush();
  const poll = () => {
    if (disposed) {
      gl.deleteSync(sync);
      return;
    }
    const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (status === gl.UNSIGNALED) {
      timerId = window.setTimeout(poll, 5);
    } else {
      gl.deleteSync(sync);
      timerId = window.setTimeout(done, 60);
    }
  };
  timerId = window.setTimeout(poll, 5);
}

function requestRender() {
  if (disposed) return;
  if (renderBusy) {
    renderDirty = true;
    return;
  }
  renderBusy = true;
  frameId = requestAnimationFrame((now) => {
    if (disposed) return;
    renderDirty = false;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    if (transitioningCamera) {
      const k = 7.5;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, k, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, k, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, k, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, k, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, k, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, k, dt);
      if (
        camera.position.distanceTo(_camGoalPos) < 0.25 &&
        controls.target.distanceTo(_camGoalTarget) < 0.25
      ) {
        camera.position.copy(_camGoalPos);
        controls.target.copy(_camGoalTarget);
        transitioningCamera = false;
      } else {
        renderDirty = true;
      }
    }

    const moved = controls.update();
    if (moved && controls.enableDamping) renderDirty = true;

    renderer.render(scene, camera);
    const done = () => {
      renderBusy = false;
      if (renderDirty && !disposed) requestRender();
    };
    if (isSoftwareGl) afterDraw(done);
    else done();
  });
}

function applyLighting(id: PreviewTimeId) {
  const preset = PREVIEW_LIGHTING_PRESETS[id];
  (scene.background as THREE.Color).set(preset.skyColor);
  if (scene.fog instanceof THREE.Fog) scene.fog.color.set(preset.fogColor);
  groundMat.color.set(preset.groundColor);
  sunLight.color.set(preset.sunColor);
  sunLight.intensity = preset.sunIntensity;
  sunLight.position.set(preset.sunPosition[0] * SCALE, preset.sunPosition[1] * SCALE, preset.sunPosition[2] * SCALE);
  hemiLight.color.set(preset.hemiSkyColor);
  hemiLight.groundColor.set(preset.hemiGroundColor);
  hemiLight.intensity = preset.hemiIntensity;
  rimLight.color.set(preset.rimColor);
  rimLight.intensity = preset.rimIntensity;
  renderer.toneMappingExposure = preset.exposure;
  scene.environmentIntensity = Math.max(0.14, 0.42 - preset.nightFactor * 0.26);
  for (const mat of building.litMats) {
    mat.emissiveIntensity = preset.nightFactor * 0.9;
  }
  requestRender();
}

function applyCameraPreset(id: PreviewCameraId) {
  const preset = cameraPresets[id];
  _camGoalPos.set(...preset.position);
  _camGoalTarget.set(...preset.target);
  if (isSoftwareGl) {
    camera.position.copy(_camGoalPos);
    controls.target.copy(_camGoalTarget);
    transitioningCamera = false;
    controls.update();
  } else {
    transitioningCamera = true;
    lastFrameTime = performance.now();
  }
  requestRender();
}

controls.addEventListener('start', () => {
  transitioningCamera = false;
});
controls.addEventListener('change', requestRender);

// Bind UI buttons
const timeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-time]'));
for (const btn of timeButtons) {
  btn.addEventListener('click', () => {
    const id = btn.dataset.time as PreviewTimeId;
    for (const b of timeButtons) b.setAttribute('aria-pressed', String(b === btn));
    applyLighting(id);
  });
}

const camButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cam]'));
for (const btn of camButtons) {
  btn.addEventListener('click', () => {
    const id = btn.dataset.cam as PreviewCameraId;
    for (const b of camButtons) b.setAttribute('aria-pressed', String(b === btn));
    applyCameraPreset(id);
  });
}

const helpersBtn = document.getElementById('toggle-helpers') as HTMLButtonElement | null;
helpersBtn?.addEventListener('click', () => {
  helpersGroup.visible = !helpersGroup.visible;
  helpersBtn.setAttribute('aria-pressed', String(helpersGroup.visible));
  requestRender();
});

const dockShell = document.getElementById('dock-shell');
const dockToggle = document.getElementById('dock-toggle') as HTMLButtonElement | null;
dockToggle?.addEventListener('click', () => {
  if (!dockShell) return;
  const collapsed = dockShell.classList.toggle('is-collapsed');
  dockToggle.setAttribute('aria-expanded', String(!collapsed));
  dockToggle.textContent = collapsed ? 'Mở điều khiển' : 'Thu gọn điều khiển';
});

const handleResize = () => {
  const w = stage.clientWidth || window.innerWidth;
  const h = stage.clientHeight || window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  requestRender();
};
window.addEventListener('resize', handleResize);

function dispose() {
  if (disposed) return;
  disposed = true;
  cancelAnimationFrame(frameId);
  clearTimeout(timerId);
  window.removeEventListener('resize', handleResize);
  controls.dispose();
  grid.dispose();
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  for (const t of textures) t.dispose();
  envTarget.dispose();
  renderer.dispose();
}
window.addEventListener('pagehide', dispose);

applyLighting('day');
if (!isSoftwareGl) renderer.compile(scene, camera);
requestRender();
