import * as THREE from 'three';
import type { PlayerMovementState, RegionBounds } from '../types/game';
import { waterSurfaceYAt } from './math';

interface RippleSlot {
  active: boolean;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  x: number;
  z: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface WakeSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  z: number;
  rotY: number;
  baseScale: number;
  baseOpacity: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface SplashSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

function createPixelRippleTexture(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size, size);

  const cx = (size - 1) * 0.5;
  const cy = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x - cx, y - cy);
      if (r >= 11.2 && r <= 13.8) {
        // Slightly dashed organic pixel ring
        const ang = Math.atan2(y - cy, x - cx);
        const gap = Math.sin(ang * 4.0) > -0.68;
        if (gap) {
          ctx.fillStyle = r >= 12.1 && r <= 13.0 ? '#ffffff' : 'rgba(220,245,250,0.62)';
          ctx.fillRect(x, y, 1, 1);
        }
      } else if (r >= 7.8 && r <= 9.2) {
        const ang = Math.atan2(y - cy, x - cx);
        if (Math.cos(ang * 3.0 + 0.8) > -0.35) {
          ctx.fillStyle = 'rgba(235,250,255,0.45)';
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPixelWakeTexture(): THREE.CanvasTexture {
  const w = 24;
  const h = 24;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);

  // Subtle retro V-shaped foam chevron pointing along -Z (local +Y on rotated plane)
  for (let i = 0; i < 10; i++) {
    const spread = 2 + Math.floor(i * 0.9);
    const y = 4 + i * 1.6;
    const alpha = Math.max(0.18, 0.88 - i * 0.075);
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    ctx.fillRect(11 - spread, Math.round(y), 2, 2);
    ctx.fillRect(11 + spread, Math.round(y), 2, 2);
    if (i < 6 && i % 2 === 0) {
      ctx.fillStyle = `rgba(220,246,252,${(alpha * 0.55).toFixed(2)})`;
      ctx.fillRect(11, Math.round(y + 1), 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPixelSplashTexture(): THREE.CanvasTexture {
  const size = 8;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = 'rgba(230,248,255,0.75)';
  ctx.fillRect(2, 1, 4, 6);
  ctx.fillRect(1, 2, 6, 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(2, 2, 3, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight pooled pixel-art water interaction effects for the playable character:
 * - Animated concentric ripples while wading, floating, or swimming
 * - Subtle V-shaped foam wake trailing behind the player while moving in water
 * - Small droplet splash bursts on water entry, exit, and swim strokes
 * Tints smoothly with the ocean's day/night foam & shallow colors.
 */
export class PlayerWaterEffects {
  public readonly group = new THREE.Group();

  private readonly rippleGeo: THREE.PlaneGeometry;
  private readonly wakeGeo: THREE.PlaneGeometry;
  private readonly splashGeo: THREE.PlaneGeometry;
  private readonly rippleTex: THREE.CanvasTexture;
  private readonly wakeTex: THREE.CanvasTexture;
  private readonly splashTex: THREE.CanvasTexture;

  private readonly ripples: RippleSlot[] = [];
  private readonly wakes: WakeSlot[] = [];
  private readonly splashes: SplashSlot[] = [];

  private rippleCursor = 0;
  private wakeCursor = 0;
  private splashCursor = 0;
  private rippleTimer = 0;
  private wakeDistAccum = 0;
  private lastX = 0;
  private lastZ = 0;
  private hasLastPos = false;

  private readonly tintColor = new THREE.Color('#f7f1df');
  private readonly wakeColor = new THREE.Color('#c8ecec');
  private readonly _tmpColor = new THREE.Color();

  constructor() {
    this.group.name = 'PlayerWaterEffects';

    this.rippleTex = createPixelRippleTexture();
    this.wakeTex = createPixelWakeTexture();
    this.splashTex = createPixelSplashTexture();

    this.rippleGeo = new THREE.PlaneGeometry(1, 1);
    this.rippleGeo.rotateX(-Math.PI / 2);

    this.wakeGeo = new THREE.PlaneGeometry(1.15, 1.35);
    this.wakeGeo.rotateX(-Math.PI / 2);

    this.splashGeo = new THREE.PlaneGeometry(0.18, 0.18);

    // 10 pooled expanding ripple rings
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.rippleTex,
        color: this.tintColor.clone(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.rippleGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.ripples.push({
        active: false,
        age: 0,
        maxAge: 1.2,
        startScale: 0.5,
        endScale: 1.9,
        baseOpacity: 0.6,
        x: 0,
        z: 0,
        mesh,
        mat,
      });
    }

    // 12 pooled wake chevrons
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.wakeTex,
        color: this.wakeColor.clone(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.wakeGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.wakes.push({
        active: false,
        age: 0,
        maxAge: 1.15,
        x: 0,
        z: 0,
        rotY: 0,
        baseScale: 0.9,
        baseOpacity: 0.5,
        mesh,
        mat,
      });
    }

    // 22 pooled droplet splash billboards
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.splashTex,
        color: this.tintColor.clone(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.splashGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 12;
      this.group.add(mesh);
      this.splashes.push({
        active: false,
        age: 0,
        maxAge: 0.45,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        mesh,
        mat,
      });
    }
  }

  public setDayNightColors(
    foamColor: THREE.Color,
    shallowColor: THREE.Color,
    nightFactor: number,
  ) {
    // Match ocean shader's foam hue; soften slightly at night for cozy moonlit water
    const nightDim = 1 - nightFactor * 0.28;
    this.tintColor.copy(foamColor).multiplyScalar(nightDim);
    this._tmpColor.copy(foamColor).lerp(shallowColor, 0.32).multiplyScalar(nightDim);
    this.wakeColor.copy(this._tmpColor);
  }

  public spawnSplash(
    x: number,
    z: number,
    waterY: number,
    intensity: 'soft' | 'enter' | 'exit',
  ) {
    const count = intensity === 'enter' ? 9 : intensity === 'exit' ? 6 : 4;
    const speedBase = intensity === 'enter' ? 1.55 : intensity === 'exit' ? 1.2 : 0.85;

    for (let i = 0; i < count; i++) {
      const slot = this.splashes[this.splashCursor];
      this.splashCursor = (this.splashCursor + 1) % this.splashes.length;
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.65;
      const spd = speedBase * (0.65 + Math.random() * 0.65);

      slot.active = true;
      slot.age = 0;
      slot.maxAge = (intensity === 'soft' ? 0.3 : 0.42) + Math.random() * 0.16;
      slot.x = x + Math.cos(angle) * 0.18;
      slot.y = waterY + 0.08;
      slot.z = z + Math.sin(angle) * 0.18;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = (intensity === 'enter' ? 2.4 : intensity === 'exit' ? 1.9 : 1.35) + Math.random() * 0.7;
      slot.vz = Math.sin(angle) * spd;
      slot.size = (intensity === 'soft' ? 0.72 : 0.95) + Math.random() * 0.45;
      slot.mesh.visible = true;
      slot.mat.color.copy(this.tintColor);
      slot.mat.opacity = 0.82;
    }

    // Accompanying ripple ring on water entry / exit
    if (intensity !== 'soft') {
      this.spawnRipple(x, z, 0.55, intensity === 'enter' ? 2.35 : 1.95, 1.05, 0.68);
    }
  }

  private spawnRipple(
    x: number,
    z: number,
    startScale: number,
    endScale: number,
    maxAge: number,
    baseOpacity: number,
  ) {
    const slot = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % this.ripples.length;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseOpacity = baseOpacity;
    slot.x = x;
    slot.z = z;
    slot.mesh.visible = true;
    slot.mat.color.copy(this.tintColor);
    slot.mat.opacity = baseOpacity;
  }

  private spawnWake(
    x: number,
    z: number,
    vx: number,
    vz: number,
    isSwimming: boolean,
  ) {
    const slot = this.wakes[this.wakeCursor];
    this.wakeCursor = (this.wakeCursor + 1) % this.wakes.length;
    const len = Math.hypot(vx, vz) || 1;
    const nx = vx / len;
    const nz = vz / len;

    slot.active = true;
    slot.age = 0;
    slot.maxAge = isSwimming ? 1.25 : 0.75;
    slot.x = x - nx * (isSwimming ? 0.36 : 0.2);
    slot.z = z - nz * (isSwimming ? 0.36 : 0.2);
    slot.rotY = Math.atan2(nx, nz) + Math.PI;
    slot.baseScale = isSwimming ? 0.92 : 0.58;
    slot.baseOpacity = isSwimming ? 0.54 : 0.32;
    slot.mesh.visible = true;
    slot.mat.color.copy(this.wakeColor);
    slot.mat.opacity = slot.baseOpacity;
  }

  public update(
    dt: number,
    elapsed: number,
    cameraYaw: number,
    playerX: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    state: PlayerMovementState,
    bounds: RegionBounds,
  ) {
    const speed = Math.hypot(playerVx, playerVz);
    const moving = speed > 0.22;

    if (!this.hasLastPos) {
      this.lastX = playerX;
      this.lastZ = playerZ;
      this.hasLastPos = true;
    }
    const stepDist = Math.hypot(playerX - this.lastX, playerZ - this.lastZ);
    this.lastX = playerX;
    this.lastZ = playerZ;

    // Emit ripples & wake while player is in water
    if (state === 'WADING' || state === 'SWIMMING') {
      const isSwimming = state === 'SWIMMING';
      this.rippleTimer += dt;
      const interval = isSwimming
        ? moving
          ? 0.42
          : 0.92
        : moving
          ? 0.38
          : 1.25;

      if (this.rippleTimer >= interval) {
        this.rippleTimer = 0;
        this.spawnRipple(
          playerX,
          playerZ,
          isSwimming ? 0.58 : 0.42,
          isSwimming ? (moving ? 2.15 : 1.75) : moving ? 1.55 : 1.2,
          isSwimming ? 1.35 : 1.0,
          isSwimming ? (moving ? 0.58 : 0.45) : moving ? 0.48 : 0.32,
        );
      }

      if (moving) {
        this.wakeDistAccum += stepDist;
        const wakeSpacing = isSwimming ? 0.58 : 0.72;
        if (this.wakeDistAccum >= wakeSpacing) {
          this.wakeDistAccum = 0;
          this.spawnWake(playerX, playerZ, playerVx, playerVz, isSwimming);
        }
      }
    } else {
      this.rippleTimer = 0.25;
      this.wakeDistAccum = 0;
    }

    // Update active ripples
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.maxAge;
      const easeOut = 1 - (1 - t) * (1 - t);
      const sc = r.startScale + (r.endScale - r.startScale) * easeOut;
      const wy = waterSurfaceYAt(r.x, r.z, bounds, elapsed) + 0.025;
      r.mesh.position.set(r.x, wy, r.z);
      r.mesh.scale.set(sc, 1, sc);
      r.mat.color.copy(this.tintColor);
      // Smooth fade in briefly then gentle fade out
      const fadeIn = Math.min(1, t * 5.0);
      r.mat.opacity = r.baseOpacity * fadeIn * (1 - t);
    }

    // Update active wake chevrons
    for (let i = 0; i < this.wakes.length; i++) {
      const w = this.wakes[i];
      if (!w.active) continue;
      w.age += dt;
      if (w.age >= w.maxAge) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }
      const t = w.age / w.maxAge;
      const scX = w.baseScale * (1 + t * 0.95);
      const scZ = w.baseScale * (1 + t * 0.45);
      const wy = waterSurfaceYAt(w.x, w.z, bounds, elapsed) + 0.022;
      w.mesh.position.set(w.x, wy, w.z);
      w.mesh.rotation.y = w.rotY;
      w.mesh.scale.set(scX, 1, scZ);
      w.mat.color.copy(this.wakeColor);
      w.mat.opacity = w.baseOpacity * (1 - t) * (1 - t * 0.4);
    }

    // Update active droplet splashes
    for (let i = 0; i < this.splashes.length; i++) {
      const s = this.splashes[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = s.age / s.maxAge;
      s.vy -= 8.8 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const wy = waterSurfaceYAt(s.x, s.z, bounds, elapsed) + 0.02;
      if (s.y < wy) s.y = wy;
      const sc = s.size * (1 - t * 0.55);
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.rotation.set(0, cameraYaw, 0, 'YXZ');
      s.mesh.scale.setScalar(sc);
      s.mat.color.copy(this.tintColor);
      s.mat.opacity = 0.85 * (1 - t);
    }
  }

  public dispose() {
    this.rippleGeo.dispose();
    this.wakeGeo.dispose();
    this.splashGeo.dispose();
    this.rippleTex.dispose();
    this.wakeTex.dispose();
    this.splashTex.dispose();
    for (const r of this.ripples) r.mat.dispose();
    for (const w of this.wakes) w.mat.dispose();
    for (const s of this.splashes) s.mat.dispose();
  }
}
