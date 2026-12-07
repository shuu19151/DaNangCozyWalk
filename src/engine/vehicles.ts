import * as THREE from 'three';

export type VehicleType =
  | 'moto_solo'
  | 'moto_two'
  | 'moto_cargo'
  | 'moto_grab'
  | 'moto_be'
  | 'moto_shopee'
  | 'taxi_mailinh'
  | 'taxi_vinasun'
  | 'hatchback'
  | 'suv'
  | 'mpv'
  | 'minibus'
  | 'bus'
  | 'pickup'
  | 'truck'
  | 'xeloi'
  | 'cyclo'
  | 'bicycle';

export interface VehicleInstance {
  group: THREE.Group;
  type: VehicleType;
  length: number;
  width: number;
  isTwoWheeler: boolean;
  setNightLights: (
    nightFactor: number,
    braking: boolean,
    turnDir: -1 | 0 | 1,
    elapsed: number,
  ) => void;
  setMotion: (leanRad: number, bobY: number) => void;
}

function makePixelCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function toPixelTexture(canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function shadeHex(hex: string, factor: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(Math.max(0, Math.min(2, factor)));
  return '#' + c.getHexString();
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  a.lerp(b, t);
  return '#' + a.getHexString();
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Shared procedural low-poly 3D vehicle factory.
 * Local coordinate convention:
 *   +Z = front (direction of travel)
 *   +Y = up
 *   -X = vehicle right (+X = vehicle left)
 *   y = 0 = road surface (wheels rest flush on y = 0)
 */
export class VehicleAssetLibrary {
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly matCache = new Map<string, THREE.MeshLambertMaterial>();
  private readonly texCache = new Map<string, THREE.CanvasTexture>();

  private readonly shadowTex: THREE.CanvasTexture;
  private readonly headlightConeTex: THREE.CanvasTexture;
  private readonly unitBox: THREE.BoxGeometry;
  private readonly unitPlane: THREE.PlaneGeometry;
  private readonly wheelCyl: THREE.CylinderGeometry;
  private readonly nonLaCone: THREE.ConeGeometry;

  private readonly tireMat: THREE.MeshLambertMaterial;
  private readonly hubMat: THREE.MeshLambertMaterial;
  private readonly darkMetalMat: THREE.MeshLambertMaterial;
  private readonly chromeMat: THREE.MeshLambertMaterial;
  private readonly seatMat: THREE.MeshLambertMaterial;
  private readonly glassMat: THREE.MeshLambertMaterial;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly plateWhiteMat: THREE.MeshLambertMaterial;
  private readonly plateYellowMat: THREE.MeshLambertMaterial;

  constructor() {
    this.unitBox = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    this.unitPlane = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    this.unitPlane.rotateX(-Math.PI / 2);

    this.wheelCyl = this.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
    this.wheelCyl.rotateZ(Math.PI / 2);

    this.nonLaCone = this.trackGeo(new THREE.ConeGeometry(0.28, 0.16, 10));

    this.shadowTex = this.buildContactShadowTexture();
    this.headlightConeTex = this.buildHeadlightConeTexture();

    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.shadowTex,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      }),
    );

    this.tireMat = this.solidMat('#252930');
    this.hubMat = this.solidMat('#aeb6bf');
    this.darkMetalMat = this.solidMat('#3a424d');
    this.chromeMat = this.solidMat('#ced6de');
    this.seatMat = this.solidMat('#2c2827');
    this.glassMat = this.trackMat(
      new THREE.MeshLambertMaterial({ map: this.buildWindowTexture() }),
    );
    this.plateWhiteMat = this.trackMat(
      new THREE.MeshLambertMaterial({ map: this.buildPlateTexture('#eef1f4', '#242b33') }),
    );
    this.plateYellowMat = this.trackMat(
      new THREE.MeshLambertMaterial({ map: this.buildPlateTexture('#f3c536', '#242b33') }),
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private solidMat(hex: string): THREE.MeshLambertMaterial {
    const key = `solid:${hex}`;
    const existing = this.matCache.get(key);
    if (existing) return existing;
    const m = this.trackMat(new THREE.MeshLambertMaterial({ color: hex }));
    this.matCache.set(key, m);
    return m;
  }

  private panelMat(
    hex: string,
    stripeHex?: string,
    stripeY = 0.55,
    stripeH = 0.14,
  ): THREE.MeshLambertMaterial {
    const key = `panel:${hex}:${stripeHex ?? ''}:${stripeY}:${stripeH}`;
    const existing = this.matCache.get(key);
    if (existing) return existing;

    const [c, ctx] = makePixelCanvas(16, 16);
    const border = shadeHex(hex, 0.62);
    const hi = mixHex(hex, '#ffffff', 0.16);
    const sh = shadeHex(hex, 0.84);

    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = hi;
    ctx.fillRect(1, 1, 14, 2);
    ctx.fillStyle = sh;
    ctx.fillRect(1, 12, 14, 3);
    if (stripeHex) {
      const sy = Math.floor(stripeY * 16);
      const shPx = Math.max(1, Math.round(stripeH * 16));
      ctx.fillStyle = stripeHex;
      ctx.fillRect(1, sy, 14, shPx);
    }
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 15, 15);

    const tex = this.trackTex(toPixelTexture(c));
    const m = this.trackMat(new THREE.MeshLambertMaterial({ map: tex }));
    this.matCache.set(key, m);
    return m;
  }

  private buildContactShadowTexture(): THREE.CanvasTexture {
    const [c, ctx] = makePixelCanvas(32, 32);
    const g = ctx.createRadialGradient(16, 16, 3, 16, 16, 15);
    g.addColorStop(0, 'rgba(12, 16, 24, 0.85)');
    g.addColorStop(0.55, 'rgba(12, 16, 24, 0.42)');
    g.addColorStop(1, 'rgba(12, 16, 24, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return this.trackTex(tex);
  }

  private buildHeadlightConeTexture(): THREE.CanvasTexture {
    const [c, ctx] = makePixelCanvas(32, 48);
    ctx.clearRect(0, 0, 32, 48);
    for (let y = 0; y < 48; y++) {
      const t = y / 47;
      const halfWidth = 4 + t * 11.5;
      const alphaY = Math.pow(1 - t, 1.65) * 0.42;
      for (let x = 0; x < 32; x++) {
        const dx = Math.abs(x - 15.5) / halfWidth;
        if (dx >= 1) continue;
        const alphaX = Math.pow(1 - dx * dx, 1.4);
        const a = Math.max(0, Math.min(1, alphaY * alphaX));
        if (a < 0.01) continue;
        ctx.fillStyle = `rgba(255, 232, 178, ${a.toFixed(3)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return this.trackTex(tex);
  }

  private buildWindowTexture(): THREE.CanvasTexture {
    const [c, ctx] = makePixelCanvas(16, 12);
    ctx.fillStyle = '#334d63';
    ctx.fillRect(0, 0, 16, 12);
    ctx.fillStyle = '#4f7391';
    ctx.fillRect(1, 1, 14, 4);
    ctx.fillStyle = '#89b4cf';
    for (let i = 0; i < 6; i++) ctx.fillRect(2 + i, 1 + i, 2, 1);
    ctx.fillStyle = '#6d99b5';
    for (let i = 0; i < 4; i++) ctx.fillRect(9 + i, 1 + i, 1, 1);
    ctx.strokeStyle = '#1f2e3b';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 15, 11);
    return this.trackTex(toPixelTexture(c));
  }

  private buildPlateTexture(bg: string, fg: string): THREE.CanvasTexture {
    const [c, ctx] = makePixelCanvas(12, 5);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 12, 5);
    ctx.strokeStyle = shadeHex(bg, 0.55);
    ctx.strokeRect(0.5, 0.5, 11, 4);
    ctx.fillStyle = fg;
    ctx.fillRect(2, 2, 1, 1);
    ctx.fillRect(4, 2, 2, 1);
    ctx.fillRect(7, 2, 1, 1);
    ctx.fillRect(9, 2, 1, 1);
    return this.trackTex(toPixelTexture(c));
  }

  private buildBusSideTexture(
    bodyHex: string,
    stripeHex: string,
    routeNum: string,
  ): THREE.CanvasTexture {
    const key = `bus:${bodyHex}:${stripeHex}:${routeNum}`;
    const cached = this.texCache.get(key);
    if (cached) return cached;

    const [c, ctx] = makePixelCanvas(64, 20);
    ctx.fillStyle = bodyHex;
    ctx.fillRect(0, 0, 64, 20);
    ctx.fillStyle = mixHex(bodyHex, '#ffffff', 0.22);
    ctx.fillRect(1, 1, 62, 2);
    ctx.fillStyle = stripeHex;
    ctx.fillRect(1, 12, 62, 3);
    ctx.fillStyle = shadeHex(bodyHex, 0.78);
    ctx.fillRect(1, 16, 62, 3);

    for (let wx = 4; wx <= 52; wx += 8) {
      ctx.fillStyle = '#2d465c';
      ctx.fillRect(wx, 4, 6, 6);
      ctx.fillStyle = '#5c85a6';
      ctx.fillRect(wx + 1, 4, 4, 2);
      ctx.fillStyle = '#8db8d4';
      ctx.fillRect(wx + 1, 5, 2, 1);
    }
    ctx.fillStyle = '#243544';
    ctx.fillRect(2, 4, 2, 14);
    ctx.fillRect(34, 4, 3, 14);
    ctx.strokeStyle = shadeHex(bodyHex, 0.6);
    ctx.strokeRect(0.5, 0.5, 63, 19);

    const tex = this.trackTex(toPixelTexture(c));
    this.texCache.set(key, tex);
    return tex;
  }

  private buildBusFrontSignTexture(routeNum: string): THREE.CanvasTexture {
    const key = `bussign:${routeNum}`;
    const cached = this.texCache.get(key);
    if (cached) return cached;
    const [c, ctx] = makePixelCanvas(16, 6);
    ctx.fillStyle = '#1b232c';
    ctx.fillRect(0, 0, 16, 6);
    ctx.fillStyle = '#ffcf54';
    ctx.font = 'bold 5px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(routeNum, 8, 3.5);
    const tex = this.trackTex(toPixelTexture(c));
    this.texCache.set(key, tex);
    return tex;
  }

  private buildTaxiSideTexture(variant: 'mailinh' | 'vinasun'): THREE.CanvasTexture {
    const key = `taxi:${variant}`;
    const cached = this.texCache.get(key);
    if (cached) return cached;
    const [c, ctx] = makePixelCanvas(32, 12);
    if (variant === 'mailinh') {
      ctx.fillStyle = '#1d8a4b';
      ctx.fillRect(0, 0, 32, 12);
      ctx.fillStyle = '#29a95f';
      ctx.fillRect(1, 1, 30, 2);
      ctx.fillStyle = '#f2f5f3';
      ctx.fillRect(6, 5, 20, 2);
      ctx.fillStyle = '#f5cb42';
      ctx.fillRect(10, 8, 12, 1);
      ctx.strokeStyle = '#11522c';
    } else {
      ctx.fillStyle = '#edf1f2';
      ctx.fillRect(0, 0, 32, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(1, 1, 30, 2);
      ctx.fillStyle = '#1f8a4c';
      ctx.fillRect(1, 6, 30, 2);
      ctx.fillStyle = '#d13b3b';
      ctx.fillRect(1, 8, 30, 1);
      ctx.strokeStyle = '#9aa5ad';
    }
    ctx.strokeRect(0.5, 0.5, 31, 11);
    const tex = this.trackTex(toPixelTexture(c));
    this.texCache.set(key, tex);
    return tex;
  }

  private buildTruckBoxTexture(brandColor: string): THREE.CanvasTexture {
    const key = `truckbox:${brandColor}`;
    const cached = this.texCache.get(key);
    if (cached) return cached;
    const [c, ctx] = makePixelCanvas(32, 16);
    ctx.fillStyle = '#e8ecf0';
    ctx.fillRect(0, 0, 32, 16);
    ctx.fillStyle = '#d4dce3';
    for (let x = 3; x < 30; x += 4) ctx.fillRect(x, 1, 1, 14);
    ctx.fillStyle = brandColor;
    ctx.fillRect(1, 7, 30, 3);
    ctx.fillStyle = mixHex(brandColor, '#ffffff', 0.35);
    ctx.fillRect(6, 4, 8, 2);
    ctx.strokeStyle = '#9aa4ae';
    ctx.strokeRect(0.5, 0.5, 31, 15);
    const tex = this.trackTex(toPixelTexture(c));
    this.texCache.set(key, tex);
    return tex;
  }

  private buildDeliveryBoxTexture(bg: string, label: string): THREE.CanvasTexture {
    const key = `dbox:${bg}:${label}`;
    const cached = this.texCache.get(key);
    if (cached) return cached;
    const [c, ctx] = makePixelCanvas(12, 10);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 12, 10);
    ctx.fillStyle = mixHex(bg, '#ffffff', 0.25);
    ctx.fillRect(1, 1, 10, 2);
    ctx.fillStyle = label === 'be' ? '#1c263d' : '#ffffff';
    ctx.fillRect(3, 4, 6, 2);
    ctx.strokeStyle = shadeHex(bg, 0.58);
    ctx.strokeRect(0.5, 0.5, 11, 9);
    const tex = this.trackTex(toPixelTexture(c));
    this.texCache.set(key, tex);
    return tex;
  }

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ): THREE.Mesh {
    const m = new THREE.Mesh(this.unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  private addWheel(
    parent: THREE.Object3D,
    radius: number,
    width: number,
    x: number,
    z: number,
    withHub = true,
  ): void {
    const tire = new THREE.Mesh(this.wheelCyl, this.tireMat);
    tire.scale.set(width, radius * 2, radius * 2);
    tire.position.set(x, radius, z);
    parent.add(tire);
    if (withHub) {
      const hub = new THREE.Mesh(this.wheelCyl, this.hubMat);
      hub.scale.set(width + 0.015, radius * 0.96, radius * 0.96);
      hub.position.set(x, radius, z);
      parent.add(hub);
    }
  }

  private addShadow(parent: THREE.Object3D, w: number, l: number): void {
    const sh = new THREE.Mesh(this.unitPlane, this.shadowMat);
    sh.scale.set(w, 1, l);
    sh.position.set(0, 0.018, 0);
    sh.renderOrder = 1;
    parent.add(sh);
  }

  private addRider(
    parent: THREE.Object3D,
    rng: () => number,
    opts: {
      z: number;
      ySeat: number;
      isPassenger?: boolean;
      jacketHex?: string;
      helmetHex?: string;
      allowNonLa?: boolean;
      leanForward?: number;
    },
  ): void {
    const skins = ['#f2cbb0', '#e8bb9c', '#dfb08f'];
    const jackets = [
      '#3a6ea5',
      '#d96b43',
      '#4f8c6c',
      '#e3b84f',
      '#6c5a8a',
      '#c94d5d',
      '#e8e4da',
      '#4b5663',
      '#488b9c',
      '#c7869a',
    ];
    const pantsPalette = ['#2c3542', '#3c4959', '#4a433d', '#242933'];
    const helmets = ['#e8ecef', '#2b323b', '#d94848', '#2f6db5', '#e6b83e', '#589c78', '#cf7fa0'];

    const skinMat = this.solidMat(skins[Math.floor(rng() * skins.length)]);
    const jacketMat = this.solidMat(
      opts.jacketHex ?? jackets[Math.floor(rng() * jackets.length)],
    );
    const pantsMat = this.solidMat(pantsPalette[Math.floor(rng() * pantsPalette.length)]);
    const helmetMat = this.solidMat(
      opts.helmetHex ?? helmets[Math.floor(rng() * helmets.length)],
    );
    const shoeMat = this.solidMat('#262a30');

    const riderGroup = new THREE.Group();
    riderGroup.position.set(0, opts.ySeat, opts.z);
    if (opts.leanForward) riderGroup.rotation.x = opts.leanForward;
    parent.add(riderGroup);

    const legSpread = opts.isPassenger ? 0.16 : 0.14;
    this.addBox(riderGroup, 0.11, 0.24, 0.14, -legSpread, -0.08, 0.06, pantsMat);
    this.addBox(riderGroup, 0.11, 0.24, 0.14, legSpread, -0.08, 0.06, pantsMat);
    this.addBox(riderGroup, 0.09, 0.24, 0.1, -legSpread, -0.26, 0.08, pantsMat);
    this.addBox(riderGroup, 0.09, 0.24, 0.1, legSpread, -0.26, 0.08, pantsMat);
    this.addBox(riderGroup, 0.09, 0.06, 0.14, -legSpread, -0.37, 0.1, shoeMat);
    this.addBox(riderGroup, 0.09, 0.06, 0.14, legSpread, -0.37, 0.1, shoeMat);

    this.addBox(riderGroup, 0.34, 0.42, 0.2, 0, 0.22, -0.01, jacketMat);
    if (!opts.isPassenger && rng() < 0.25) {
      this.addBox(riderGroup, 0.24, 0.28, 0.11, 0, 0.24, -0.15, this.solidMat('#3a404a'));
    }

    const armLen = opts.isPassenger ? 0.24 : 0.38;
    const armZ = opts.isPassenger ? 0.12 : 0.2;
    const armY = opts.isPassenger ? 0.2 : 0.29;
    const leftArm = this.addBox(riderGroup, 0.09, 0.09, armLen, 0.19, armY, armZ, jacketMat);
    const rightArm = this.addBox(riderGroup, 0.09, 0.09, armLen, -0.19, armY, armZ, jacketMat);
    if (!opts.isPassenger) {
      leftArm.rotation.x = 0.22;
      rightArm.rotation.x = 0.22;
      leftArm.rotation.y = 0.12;
      rightArm.rotation.y = -0.12;
      this.addBox(riderGroup, 0.06, 0.06, 0.06, 0.22, 0.25, 0.38, skinMat);
      this.addBox(riderGroup, 0.06, 0.06, 0.06, -0.22, 0.25, 0.38, skinMat);
    }

    this.addBox(riderGroup, 0.1, 0.07, 0.1, 0, 0.46, 0.01, skinMat);
    this.addBox(riderGroup, 0.22, 0.22, 0.22, 0, 0.59, 0.02, skinMat);

    this.addBox(riderGroup, 0.035, 0.03, 0.015, -0.05, 0.6, 0.132, this.solidMat('#221f20'));
    this.addBox(riderGroup, 0.035, 0.03, 0.015, 0.05, 0.6, 0.132, this.solidMat('#221f20'));
    if (rng() < 0.42) {
      const maskHex = rng() < 0.55 ? '#dfeef5' : '#3a424d';
      this.addBox(riderGroup, 0.16, 0.08, 0.02, 0, 0.535, 0.132, this.solidMat(maskHex));
    }

    if (Boolean(opts.allowNonLa) && rng() < 0.18) {
      this.addBox(riderGroup, 0.24, 0.12, 0.24, 0, 0.66, 0.01, this.solidMat('#241c19'));
      const hat = new THREE.Mesh(this.nonLaCone, this.solidMat('#dfd1a4'));
      hat.position.set(0, 0.77, 0.01);
      riderGroup.add(hat);
    } else {
      this.addBox(riderGroup, 0.27, 0.17, 0.28, 0, 0.66, 0.0, helmetMat);
      this.addBox(riderGroup, 0.25, 0.08, 0.08, 0, 0.59, -0.11, helmetMat);
      this.addBox(riderGroup, 0.22, 0.035, 0.08, 0, 0.67, 0.15, this.darkMetalMat);
    }
  }

  public create(type: VehicleType, seed: number): VehicleInstance {
    const rng = mulberry32(seed);
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);

    const headLightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#e9e6d8' }));
    const tailLightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#8a1e24' }));
    const leftTurnMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#8a5d1c' }));
    const rightTurnMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#8a5d1c' }));
    const coneMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.headlightConeTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    let roofSignMat: THREE.MeshBasicMaterial | null = null;

    let length = 2.0;
    let width = 0.8;
    let isTwoWheeler = false;
    let baseConeOpacity = 0.5;

    const addHeadlightCone = (w: number, len: number, zFront: number, maxOp = 0.5) => {
      len *= 0.72;
      baseConeOpacity = maxOp * 0.72;
      const cone = new THREE.Mesh(this.unitPlane, coneMat);
      cone.scale.set(w, 1, len);
      cone.position.set(0, 0.032, zFront + len * 0.5);
      cone.renderOrder = 2;
      group.add(cone);
    };

    if (
      type === 'moto_solo' ||
      type === 'moto_two' ||
      type === 'moto_cargo' ||
      type === 'moto_grab' ||
      type === 'moto_be' ||
      type === 'moto_shopee'
    ) {
      isTwoWheeler = true;
      length = 1.95;
      width = 0.72;
      this.addShadow(group, 0.92, 2.05);

      const bikeColors = ['#c43737', '#2f5e9e', '#e3e6ea', '#2f3640', '#2b8064', '#5c6b7a', '#8c3b55'];
      const bikeHex =
        type === 'moto_grab'
          ? '#26333d'
          : type === 'moto_be'
            ? '#242e47'
            : type === 'moto_shopee'
              ? '#c9492c'
              : bikeColors[Math.floor(rng() * bikeColors.length)];
      const bodyMat = this.panelMat(bikeHex);

      const wr = 0.25;
      this.addWheel(bodyPivot, wr, 0.12, 0, 0.58, true);
      this.addWheel(bodyPivot, wr, 0.13, 0, -0.58, true);

      this.addBox(bodyPivot, 0.22, 0.2, 0.86, 0, 0.3, -0.02, this.darkMetalMat);
      this.addBox(bodyPivot, 0.34, 0.24, 0.76, 0, 0.48, -0.34, bodyMat);
      this.addBox(bodyPivot, 0.07, 0.08, 0.54, -0.17, 0.27, -0.44, this.chromeMat);
      this.addBox(bodyPivot, 0.16, 0.05, 0.32, 0, 0.52, 0.58, bodyMat);
      this.addBox(bodyPivot, 0.18, 0.06, 0.24, 0, 0.51, -0.76, this.darkMetalMat);
      this.addBox(bodyPivot, 0.3, 0.12, 0.78, 0, 0.65, -0.26, this.seatMat);

      const shield = this.addBox(bodyPivot, 0.34, 0.52, 0.2, 0, 0.64, 0.44, bodyMat);
      shield.rotation.x = -0.22;
      const forkL = this.addBox(bodyPivot, 0.045, 0.54, 0.045, 0.09, 0.52, 0.52, this.chromeMat);
      const forkR = this.addBox(bodyPivot, 0.045, 0.54, 0.045, -0.09, 0.52, 0.52, this.chromeMat);
      forkL.rotation.x = -0.22;
      forkR.rotation.x = -0.22;

      this.addBox(bodyPivot, 0.58, 0.05, 0.06, 0, 0.94, 0.38, this.darkMetalMat);
      this.addBox(bodyPivot, 0.24, 0.12, 0.18, 0, 0.96, 0.42, bodyMat);
      this.addBox(bodyPivot, 0.025, 0.14, 0.025, 0.22, 1.04, 0.38, this.darkMetalMat);
      this.addBox(bodyPivot, 0.025, 0.14, 0.025, -0.22, 1.04, 0.38, this.darkMetalMat);
      this.addBox(bodyPivot, 0.09, 0.06, 0.025, 0.25, 1.11, 0.38, this.chromeMat);
      this.addBox(bodyPivot, 0.09, 0.06, 0.025, -0.25, 1.11, 0.38, this.chromeMat);

      this.addBox(bodyPivot, 0.14, 0.09, 0.04, 0, 0.95, 0.51, headLightMat);
      this.addBox(bodyPivot, 0.14, 0.07, 0.04, 0, 0.59, -0.73, tailLightMat);
      this.addBox(bodyPivot, 0.05, 0.05, 0.04, 0.11, 0.59, -0.73, leftTurnMat);
      this.addBox(bodyPivot, 0.05, 0.05, 0.04, -0.11, 0.59, -0.73, rightTurnMat);
      this.addBox(bodyPivot, 0.045, 0.045, 0.03, 0.12, 0.78, 0.52, leftTurnMat);
      this.addBox(bodyPivot, 0.045, 0.045, 0.03, -0.12, 0.78, 0.52, rightTurnMat);
      this.addBox(bodyPivot, 0.14, 0.09, 0.02, 0, 0.46, -0.77, this.plateWhiteMat);

      addHeadlightCone(1.15, 2.55, 0.52, 0.48);

      if (type === 'moto_grab') {
        this.addRider(bodyPivot, rng, {
          z: -0.02,
          ySeat: 0.7,
          jacketHex: '#18a34a',
          helmetHex: '#169643',
          leanForward: 0.08,
        });
        const boxMat = this.trackMat(
          new THREE.MeshLambertMaterial({ map: this.buildDeliveryBoxTexture('#18a34a', 'grab') }),
        );
        this.addBox(bodyPivot, 0.46, 0.42, 0.44, 0, 0.92, -0.48, boxMat);
      } else if (type === 'moto_be') {
        this.addRider(bodyPivot, rng, {
          z: -0.02,
          ySeat: 0.7,
          jacketHex: '#f2c229',
          helmetHex: '#1c263d',
          leanForward: 0.08,
        });
        const boxMat = this.trackMat(
          new THREE.MeshLambertMaterial({ map: this.buildDeliveryBoxTexture('#f2c229', 'be') }),
        );
        this.addBox(bodyPivot, 0.46, 0.42, 0.44, 0, 0.92, -0.48, boxMat);
      } else if (type === 'moto_shopee') {
        this.addRider(bodyPivot, rng, {
          z: -0.02,
          ySeat: 0.7,
          jacketHex: '#eb5528',
          helmetHex: '#eb5528',
          leanForward: 0.08,
        });
        const boxMat = this.trackMat(
          new THREE.MeshLambertMaterial({ map: this.buildDeliveryBoxTexture('#eb5528', 'shopee') }),
        );
        this.addBox(bodyPivot, 0.46, 0.42, 0.44, 0, 0.92, -0.48, boxMat);
      } else if (type === 'moto_two') {
        this.addRider(bodyPivot, rng, { z: 0.02, ySeat: 0.7, leanForward: 0.08 });
        this.addRider(bodyPivot, rng, { z: -0.34, ySeat: 0.73, isPassenger: true, allowNonLa: true });
      } else if (type === 'moto_cargo') {
        this.addRider(bodyPivot, rng, { z: 0.02, ySeat: 0.7, leanForward: 0.1, allowNonLa: true });
        const cargoKind = Math.floor(rng() * 4);
        if (cargoKind === 0) {
          const foamMat = this.panelMat('#e8edf0');
          this.addBox(bodyPivot, 0.56, 0.34, 0.44, 0, 0.88, -0.48, foamMat);
          this.addBox(bodyPivot, 0.52, 0.3, 0.4, 0, 1.2, -0.48, foamMat);
          this.addBox(bodyPivot, 0.58, 0.04, 0.04, 0, 1.04, -0.48, this.solidMat('#c94338'));
        } else if (cargoKind === 1) {
          this.addBox(bodyPivot, 0.52, 0.36, 0.46, 0, 0.89, -0.46, this.panelMat('#b88b5a'));
          this.addBox(bodyPivot, 0.42, 0.24, 0.36, 0.02, 1.19, -0.46, this.panelMat('#c99d6b'));
        } else if (cargoKind === 2) {
          const basketMat = this.panelMat('#b0834c');
          this.addBox(bodyPivot, 0.26, 0.32, 0.38, -0.31, 0.74, -0.46, basketMat);
          this.addBox(bodyPivot, 0.26, 0.32, 0.38, 0.31, 0.74, -0.46, basketMat);
          this.addBox(bodyPivot, 0.22, 0.08, 0.32, -0.31, 0.93, -0.46, this.solidMat('#e68a2e'));
          this.addBox(bodyPivot, 0.22, 0.08, 0.32, 0.31, 0.93, -0.46, this.solidMat('#e3c13b'));
        } else {
          this.addBox(bodyPivot, 0.68, 0.38, 0.4, 0, 0.9, -0.46, this.panelMat('#3d6d96'));
          this.addBox(bodyPivot, 0.7, 0.04, 0.05, 0, 0.9, -0.46, this.solidMat('#e0c35a'));
        }
      } else {
        this.addRider(bodyPivot, rng, { z: -0.02, ySeat: 0.7, leanForward: 0.08, allowNonLa: true });
      }
    } else if (type === 'bicycle') {
      isTwoWheeler = true;
      length = 1.75;
      width = 0.58;
      this.addShadow(group, 0.65, 1.78);

      const frameColors = ['#3b7d7a', '#c94c4c', '#e6c55c', '#4a6ea8', '#e8e6e0'];
      const frameMat = this.solidMat(frameColors[Math.floor(rng() * frameColors.length)]);
      const wr = 0.29;
      this.addWheel(bodyPivot, wr, 0.055, 0, 0.54, true);
      this.addWheel(bodyPivot, wr, 0.055, 0, -0.54, true);

      this.addBox(bodyPivot, 0.04, 0.04, 0.95, 0, 0.52, 0.0, frameMat);
      this.addBox(bodyPivot, 0.04, 0.44, 0.04, 0, 0.5, -0.16, frameMat);
      const stem = this.addBox(bodyPivot, 0.04, 0.56, 0.04, 0, 0.62, 0.46, frameMat);
      stem.rotation.x = -0.18;
      this.addBox(bodyPivot, 0.52, 0.035, 0.04, 0, 0.92, 0.4, this.chromeMat);
      this.addBox(bodyPivot, 0.28, 0.18, 0.2, 0, 0.79, 0.56, this.panelMat('#b38b59'));
      this.addBox(bodyPivot, 0.16, 0.06, 0.24, 0, 0.74, -0.18, this.seatMat);
      this.addBox(bodyPivot, 0.06, 0.05, 0.03, 0, 0.62, -0.68, tailLightMat);
      this.addBox(bodyPivot, 0.06, 0.05, 0.03, 0, 0.85, 0.66, headLightMat);

      this.addRider(bodyPivot, rng, { z: -0.14, ySeat: 0.76, allowNonLa: true, leanForward: 0.14 });
    } else if (type === 'cyclo') {
      length = 2.45;
      width = 1.06;
      this.addShadow(group, 1.24, 2.55);

      const frameMat = this.solidMat('#2b5c8a');
      const canopyMat = this.panelMat(rng() < 0.5 ? '#c43e3e' : '#266b52', '#e8d8b0', 0.78, 0.14);
      const wr = 0.31;
      this.addWheel(bodyPivot, wr, 0.065, -0.46, 0.42, true);
      this.addWheel(bodyPivot, wr, 0.065, 0.46, 0.42, true);
      this.addWheel(bodyPivot, wr, 0.065, 0, -0.82, true);

      this.addBox(bodyPivot, 0.84, 0.12, 0.88, 0, 0.34, 0.52, this.darkMetalMat);
      this.addBox(bodyPivot, 0.82, 0.42, 0.12, 0, 0.6, 0.12, frameMat);
      this.addBox(bodyPivot, 0.08, 0.32, 0.68, -0.39, 0.52, 0.48, frameMat);
      this.addBox(bodyPivot, 0.08, 0.32, 0.68, 0.39, 0.52, 0.48, frameMat);
      this.addBox(bodyPivot, 0.72, 0.12, 0.46, 0, 0.45, 0.36, this.solidMat('#8f2d2d'));
      this.addBox(bodyPivot, 0.03, 0.66, 0.03, -0.38, 0.96, 0.22, this.chromeMat);
      this.addBox(bodyPivot, 0.03, 0.66, 0.03, 0.38, 0.96, 0.22, this.chromeMat);
      const hood = this.addBox(bodyPivot, 0.86, 0.1, 0.68, 0, 1.3, 0.42, canopyMat);
      hood.rotation.x = 0.08;

      this.addBox(bodyPivot, 0.06, 0.08, 0.96, 0, 0.42, -0.34, frameMat);
      this.addBox(bodyPivot, 0.05, 0.46, 0.05, 0, 0.62, -0.46, frameMat);
      this.addBox(bodyPivot, 0.54, 0.04, 0.04, 0, 0.96, 0.06, this.chromeMat);
      this.addBox(bodyPivot, 0.18, 0.07, 0.24, 0, 0.88, -0.48, this.seatMat);

      this.addRider(bodyPivot, rng, { z: 0.36, ySeat: 0.54, isPassenger: true, allowNonLa: true });
      this.addRider(bodyPivot, rng, {
        z: -0.44,
        ySeat: 0.9,
        jacketHex: '#4f7d9c',
        allowNonLa: true,
        leanForward: 0.14,
      });

      this.addBox(bodyPivot, 0.1, 0.07, 0.04, 0, 0.38, 0.97, headLightMat);
      this.addBox(bodyPivot, 0.1, 0.06, 0.04, 0, 0.56, -1.04, tailLightMat);
      addHeadlightCone(1.1, 2.0, 0.96, 0.35);
    } else if (type === 'xeloi') {
      length = 3.1;
      width = 1.24;
      this.addShadow(group, 1.44, 3.25);

      const bedMat = this.panelMat(rng() < 0.5 ? '#2c5c8f' : '#2e6b4f');
      const wr = 0.27;
      this.addWheel(bodyPivot, wr, 0.13, 0, 1.02, true);
      this.addWheel(bodyPivot, wr + 0.03, 0.15, -0.54, -0.68, true);
      this.addWheel(bodyPivot, wr + 0.03, 0.15, 0.54, -0.68, true);

      this.addBox(bodyPivot, 0.32, 0.42, 0.64, 0, 0.5, 0.62, this.panelMat('#8a2e2e'));
      this.addBox(bodyPivot, 0.58, 0.05, 0.06, 0, 0.98, 0.86, this.darkMetalMat);
      this.addBox(bodyPivot, 0.32, 0.12, 0.48, 0, 0.72, 0.42, this.seatMat);

      this.addBox(bodyPivot, 1.18, 0.14, 1.65, 0, 0.46, -0.62, this.darkMetalMat);
      this.addBox(bodyPivot, 1.2, 0.38, 0.08, 0, 0.72, 0.18, bedMat);
      this.addBox(bodyPivot, 1.2, 0.34, 0.08, 0, 0.7, -1.42, bedMat);
      this.addBox(bodyPivot, 0.08, 0.36, 1.64, -0.56, 0.71, -0.62, bedMat);
      this.addBox(bodyPivot, 0.08, 0.36, 1.64, 0.56, 0.71, -0.62, bedMat);

      this.addBox(bodyPivot, 0.46, 0.36, 0.52, -0.24, 0.71, -0.35, this.panelMat('#c49866'));
      this.addBox(bodyPivot, 0.44, 0.42, 0.48, 0.24, 0.74, -0.45, this.panelMat('#dfe6eb'));
      this.addBox(bodyPivot, 0.86, 0.28, 0.52, 0, 0.68, -1.04, this.panelMat('#3d73a3'));

      this.addRider(bodyPivot, rng, { z: 0.44, ySeat: 0.76, leanForward: 0.08, allowNonLa: true });

      this.addBox(bodyPivot, 0.16, 0.1, 0.04, 0, 0.88, 1.0, headLightMat);
      this.addBox(bodyPivot, 0.16, 0.08, 0.04, -0.44, 0.54, -1.47, tailLightMat);
      this.addBox(bodyPivot, 0.16, 0.08, 0.04, 0.44, 0.54, -1.47, tailLightMat);
      this.addBox(bodyPivot, 0.08, 0.07, 0.04, 0.54, 0.54, -1.47, leftTurnMat);
      this.addBox(bodyPivot, 0.08, 0.07, 0.04, -0.54, 0.54, -1.47, rightTurnMat);
      addHeadlightCone(1.4, 2.8, 1.0, 0.46);
    } else if (type === 'taxi_mailinh' || type === 'taxi_vinasun') {
      length = 3.95;
      width = 1.68;
      this.addShadow(group, 1.98, 4.18);

      const isMaiLinh = type === 'taxi_mailinh';
      const baseHex = isMaiLinh ? '#1d8a4b' : '#edf1f2';
      const bodyMat = this.panelMat(baseHex);
      const sideMat = this.trackMat(
        new THREE.MeshLambertMaterial({
          map: this.buildTaxiSideTexture(isMaiLinh ? 'mailinh' : 'vinasun'),
        }),
      );
      const lower = new THREE.Mesh(this.unitBox, [
        sideMat,
        sideMat,
        bodyMat,
        bodyMat,
        bodyMat,
        bodyMat,
      ]);
      lower.scale.set(1.66, 0.58, 3.88);
      lower.position.set(0, 0.55, 0);
      bodyPivot.add(lower);

      this.addBox(bodyPivot, 1.68, 0.16, 0.16, 0, 0.34, 1.92, this.darkMetalMat);
      this.addBox(bodyPivot, 1.68, 0.16, 0.16, 0, 0.34, -1.92, this.darkMetalMat);
      this.addBox(bodyPivot, 0.78, 0.2, 0.05, 0, 0.54, 1.95, this.solidMat('#232930'));

      this.addBox(bodyPivot, 1.44, 0.48, 1.96, 0, 1.06, -0.06, bodyMat);
      this.addBox(bodyPivot, 1.32, 0.36, 0.06, 0, 1.05, 0.92, this.glassMat);
      this.addBox(bodyPivot, 1.3, 0.34, 0.06, 0, 1.05, -1.04, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.34, 1.62, -0.72, 1.05, -0.06, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.34, 1.62, 0.72, 1.05, -0.06, this.glassMat);
      this.addBox(bodyPivot, 0.14, 0.09, 0.1, -0.84, 0.88, 0.62, bodyMat);
      this.addBox(bodyPivot, 0.14, 0.09, 0.1, 0.84, 0.88, 0.62, bodyMat);

      roofSignMat = this.trackMat(
        new THREE.MeshBasicMaterial({ color: isMaiLinh ? '#f7f2c8' : '#ffe88c' }),
      );
      this.addBox(bodyPivot, 0.44, 0.14, 0.2, 0, 1.37, 0.08, roofSignMat);

      this.addWheel(bodyPivot, 0.3, 0.2, -0.78, 1.22);
      this.addWheel(bodyPivot, 0.3, 0.2, 0.78, 1.22);
      this.addWheel(bodyPivot, 0.3, 0.2, -0.78, -1.2);
      this.addWheel(bodyPivot, 0.3, 0.2, 0.78, -1.2);

      this.addBox(bodyPivot, 0.3, 0.13, 0.05, -0.58, 0.61, 1.94, headLightMat);
      this.addBox(bodyPivot, 0.3, 0.13, 0.05, 0.58, 0.61, 1.94, headLightMat);
      this.addBox(bodyPivot, 0.12, 0.1, 0.05, 0.75, 0.61, 1.94, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.1, 0.05, -0.75, 0.61, 1.94, rightTurnMat);
      this.addBox(bodyPivot, 0.32, 0.13, 0.05, -0.58, 0.63, -1.94, tailLightMat);
      this.addBox(bodyPivot, 0.32, 0.13, 0.05, 0.58, 0.63, -1.94, tailLightMat);
      this.addBox(bodyPivot, 0.12, 0.1, 0.05, 0.75, 0.63, -1.94, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.1, 0.05, -0.75, 0.63, -1.94, rightTurnMat);
      this.addBox(bodyPivot, 0.38, 0.12, 0.03, 0, 0.44, 1.97, this.plateYellowMat);
      this.addBox(bodyPivot, 0.38, 0.12, 0.03, 0, 0.52, -1.96, this.plateYellowMat);

      addHeadlightCone(2.2, 3.4, 1.92, 0.52);
    } else if (type === 'hatchback' || type === 'suv' || type === 'mpv') {
      const palette = [
        '#e8ecef',
        '#c2c9d1',
        '#3a4452',
        '#b8393d',
        '#2f5d8c',
        '#697582',
        '#d1b993',
        '#355c55',
      ];
      const bodyMat = this.panelMat(palette[Math.floor(rng() * palette.length)]);
      const isHatch = type === 'hatchback';
      const isMpv = type === 'mpv';
      length = isHatch ? 3.35 : isMpv ? 4.35 : 4.15;
      width = isHatch ? 1.56 : 1.76;
      const lowerH = isHatch ? 0.54 : isMpv ? 0.62 : 0.66;
      const cabinH = isHatch ? 0.48 : isMpv ? 0.58 : 0.54;
      const cabinL = isHatch ? 1.98 : isMpv ? 2.86 : 2.38;
      const cabinZ = isHatch ? -0.34 : isMpv ? -0.32 : -0.34;
      const wr = isHatch ? 0.28 : 0.34;

      this.addShadow(group, width + 0.32, length + 0.24);
      this.addBox(bodyPivot, width, lowerH, length, 0, wr + lowerH * 0.46, 0, bodyMat);
      this.addBox(bodyPivot, width + 0.02, 0.14, 0.14, 0, wr + 0.06, length * 0.5, this.darkMetalMat);
      this.addBox(bodyPivot, width + 0.02, 0.14, 0.14, 0, wr + 0.06, -length * 0.5, this.darkMetalMat);
      this.addBox(bodyPivot, width * 0.46, 0.2, 0.05, 0, wr + lowerH * 0.42, length * 0.5 + 0.02, this.solidMat('#242a32'));

      const cabinY = wr + lowerH * 0.94 + cabinH * 0.48;
      this.addBox(bodyPivot, width - 0.18, cabinH, cabinL, 0, cabinY, cabinZ, bodyMat);
      this.addBox(bodyPivot, width - 0.3, cabinH - 0.12, 0.06, 0, cabinY, cabinZ + cabinL * 0.5, this.glassMat);
      this.addBox(bodyPivot, width - 0.32, cabinH - 0.14, 0.06, 0, cabinY, cabinZ - cabinL * 0.5, this.glassMat);
      this.addBox(bodyPivot, 0.05, cabinH - 0.14, cabinL - 0.28, -(width - 0.18) * 0.5, cabinY, cabinZ, this.glassMat);
      this.addBox(bodyPivot, 0.05, cabinH - 0.14, cabinL - 0.28, (width - 0.18) * 0.5, cabinY, cabinZ, this.glassMat);

      if (type === 'suv') {
        this.addBox(bodyPivot, 0.06, 0.06, cabinL - 0.3, -width * 0.34, cabinY + cabinH * 0.5 + 0.03, cabinZ, this.darkMetalMat);
        this.addBox(bodyPivot, 0.06, 0.06, cabinL - 0.3, width * 0.34, cabinY + cabinH * 0.5 + 0.03, cabinZ, this.darkMetalMat);
      }

      this.addBox(bodyPivot, 0.14, 0.09, 0.1, -width * 0.52, wr + lowerH * 0.92, cabinZ + cabinL * 0.32, bodyMat);
      this.addBox(bodyPivot, 0.14, 0.09, 0.1, width * 0.52, wr + lowerH * 0.92, cabinZ + cabinL * 0.32, bodyMat);

      const wx = width * 0.47;
      const wz = length * 0.32;
      this.addWheel(bodyPivot, wr, 0.21, -wx, wz);
      this.addWheel(bodyPivot, wr, 0.21, wx, wz);
      this.addWheel(bodyPivot, wr, 0.21, -wx, -wz);
      this.addWheel(bodyPivot, wr, 0.21, wx, -wz);

      const ly = wr + lowerH * 0.56;
      const zf = length * 0.5 + 0.015;
      this.addBox(bodyPivot, 0.28, 0.13, 0.05, -width * 0.34, ly, zf, headLightMat);
      this.addBox(bodyPivot, 0.28, 0.13, 0.05, width * 0.34, ly, zf, headLightMat);
      this.addBox(bodyPivot, 0.11, 0.1, 0.05, width * 0.45, ly, zf, leftTurnMat);
      this.addBox(bodyPivot, 0.11, 0.1, 0.05, -width * 0.45, ly, zf, rightTurnMat);
      this.addBox(bodyPivot, 0.3, 0.13, 0.05, -width * 0.34, ly + 0.03, -zf, tailLightMat);
      this.addBox(bodyPivot, 0.3, 0.13, 0.05, width * 0.34, ly + 0.03, -zf, tailLightMat);
      this.addBox(bodyPivot, 0.11, 0.1, 0.05, width * 0.45, ly + 0.03, -zf, leftTurnMat);
      this.addBox(bodyPivot, 0.11, 0.1, 0.05, -width * 0.45, ly + 0.03, -zf, rightTurnMat);
      this.addBox(bodyPivot, 0.36, 0.12, 0.03, 0, wr + 0.16, zf + 0.02, this.plateWhiteMat);
      this.addBox(bodyPivot, 0.36, 0.12, 0.03, 0, wr + 0.24, -zf - 0.02, this.plateWhiteMat);

      addHeadlightCone(2.15, 3.3, length * 0.5, 0.5);
    } else if (type === 'pickup') {
      length = 4.5;
      width = 1.8;
      this.addShadow(group, 2.12, 4.72);
      const colors = ['#c4572d', '#3e4c59', '#e6eaed', '#2a4d73', '#6b705c'];
      const bodyMat = this.panelMat(colors[Math.floor(rng() * colors.length)]);
      const wr = 0.36;

      this.addBox(bodyPivot, 1.78, 0.62, 4.44, 0, 0.66, 0, bodyMat);
      this.addBox(bodyPivot, 1.54, 0.12, 1.56, 0, 0.94, -1.36, this.solidMat('#292f36'));
      if (rng() < 0.65) {
        this.addBox(bodyPivot, 0.72, 0.34, 0.56, -0.26, 1.12, -1.04, this.panelMat('#b88c5c'));
      }
      this.addBox(bodyPivot, 1.62, 0.6, 1.72, 0, 1.26, 0.26, bodyMat);
      this.addBox(bodyPivot, 1.46, 0.44, 0.06, 0, 1.26, 1.12, this.glassMat);
      this.addBox(bodyPivot, 1.44, 0.38, 0.06, 0, 1.26, -0.6, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.42, 1.42, -0.81, 1.26, 0.26, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.42, 1.42, 0.81, 1.26, 0.26, this.glassMat);
      this.addBox(bodyPivot, 1.82, 0.18, 0.16, 0, 0.4, 2.22, this.darkMetalMat);
      this.addBox(bodyPivot, 1.82, 0.18, 0.16, 0, 0.4, -2.22, this.darkMetalMat);
      this.addBox(bodyPivot, 0.9, 0.26, 0.05, 0, 0.68, 2.24, this.solidMat('#222830'));
      this.addBox(bodyPivot, 0.16, 0.12, 0.1, -0.92, 1.1, 0.86, this.darkMetalMat);
      this.addBox(bodyPivot, 0.16, 0.12, 0.1, 0.92, 1.1, 0.86, this.darkMetalMat);

      this.addWheel(bodyPivot, wr, 0.24, -0.84, 1.38);
      this.addWheel(bodyPivot, wr, 0.24, 0.84, 1.38);
      this.addWheel(bodyPivot, wr, 0.24, -0.84, -1.32);
      this.addWheel(bodyPivot, wr, 0.24, 0.84, -1.32);

      this.addBox(bodyPivot, 0.3, 0.14, 0.05, -0.64, 0.72, 2.23, headLightMat);
      this.addBox(bodyPivot, 0.3, 0.14, 0.05, 0.64, 0.72, 2.23, headLightMat);
      this.addBox(bodyPivot, 0.12, 0.11, 0.05, 0.81, 0.72, 2.23, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.11, 0.05, -0.81, 0.72, 2.23, rightTurnMat);
      this.addBox(bodyPivot, 0.18, 0.28, 0.05, -0.76, 0.74, -2.23, tailLightMat);
      this.addBox(bodyPivot, 0.18, 0.28, 0.05, 0.76, 0.74, -2.23, tailLightMat);
      this.addBox(bodyPivot, 0.1, 0.1, 0.05, 0.76, 0.56, -2.23, leftTurnMat);
      this.addBox(bodyPivot, 0.1, 0.1, 0.05, -0.76, 0.56, -2.23, rightTurnMat);
      this.addBox(bodyPivot, 0.38, 0.12, 0.03, 0, 0.48, 2.26, this.plateWhiteMat);
      this.addBox(bodyPivot, 0.38, 0.12, 0.03, 0, 0.5, -2.26, this.plateWhiteMat);

      addHeadlightCone(2.35, 3.55, 2.22, 0.52);
    } else if (type === 'minibus') {
      length = 4.95;
      width = 1.92;
      this.addShadow(group, 2.25, 5.18);
      const colors = ['#e6eaed', '#cdd4db', '#39628a'];
      const hex = colors[Math.floor(rng() * colors.length)];
      const bodyMat = this.panelMat(hex, '#2c5d8a', 0.68, 0.09);
      const wr = 0.34;

      this.addBox(bodyPivot, 1.9, 1.56, 4.86, 0, 1.12, 0, bodyMat);
      this.addBox(bodyPivot, 1.86, 0.72, 0.42, 0, 0.7, 2.48, this.panelMat(hex));
      this.addBox(bodyPivot, 1.05, 0.16, 1.4, 0, 1.96, -0.2, this.solidMat('#d8dee3'));
      this.addBox(bodyPivot, 1.66, 0.58, 0.06, 0, 1.44, 2.42, this.glassMat);
      this.addBox(bodyPivot, 1.58, 0.52, 0.06, 0, 1.42, -2.44, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.54, 4.1, -0.95, 1.42, -0.1, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.54, 4.1, 0.95, 1.42, -0.1, this.glassMat);
      this.addBox(bodyPivot, 1.92, 0.18, 0.16, 0, 0.36, 2.66, this.darkMetalMat);
      this.addBox(bodyPivot, 1.92, 0.18, 0.16, 0, 0.36, -2.46, this.darkMetalMat);
      this.addBox(bodyPivot, 0.16, 0.22, 0.1, -1.02, 1.24, 1.95, this.darkMetalMat);
      this.addBox(bodyPivot, 0.16, 0.22, 0.1, 1.02, 1.24, 1.95, this.darkMetalMat);

      this.addWheel(bodyPivot, wr, 0.22, -0.88, 1.58);
      this.addWheel(bodyPivot, wr, 0.22, 0.88, 1.58);
      this.addWheel(bodyPivot, wr, 0.22, -0.88, -1.48);
      this.addWheel(bodyPivot, wr, 0.22, 0.88, -1.48);

      this.addBox(bodyPivot, 0.3, 0.15, 0.05, -0.68, 0.68, 2.69, headLightMat);
      this.addBox(bodyPivot, 0.3, 0.15, 0.05, 0.68, 0.68, 2.69, headLightMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, 0.85, 0.68, 2.69, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, -0.85, 0.68, 2.69, rightTurnMat);
      this.addBox(bodyPivot, 0.2, 0.34, 0.05, -0.8, 0.82, -2.45, tailLightMat);
      this.addBox(bodyPivot, 0.2, 0.34, 0.05, 0.8, 0.82, -2.45, tailLightMat);
      this.addBox(bodyPivot, 0.12, 0.1, 0.05, 0.8, 0.6, -2.45, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.1, 0.05, -0.8, 0.6, -2.45, rightTurnMat);
      this.addBox(bodyPivot, 0.4, 0.12, 0.03, 0, 0.44, 2.71, this.plateYellowMat);
      this.addBox(bodyPivot, 0.4, 0.12, 0.03, 0, 0.56, -2.47, this.plateYellowMat);

      addHeadlightCone(2.45, 3.65, 2.66, 0.52);
    } else if (type === 'truck') {
      length = 5.4;
      width = 2.02;
      this.addShadow(group, 2.38, 5.65);

      const cabColors = ['#e8ecef', '#2f65a3', '#c7443c'];
      const brandColors = ['#2b75b8', '#d95734', '#1f8a5b', '#e0a92b'];
      const cabMat = this.panelMat(cabColors[Math.floor(rng() * cabColors.length)]);
      const boxSideMat = this.trackMat(
        new THREE.MeshLambertMaterial({
          map: this.buildTruckBoxTexture(brandColors[Math.floor(rng() * brandColors.length)]),
        }),
      );
      const boxTopMat = this.panelMat('#e2e7eb');
      const wr = 0.38;

      this.addBox(bodyPivot, 1.56, 0.24, 5.1, 0, 0.52, -0.05, this.darkMetalMat);
      this.addBox(bodyPivot, 1.88, 1.56, 1.54, 0, 1.24, 1.86, cabMat);
      this.addBox(bodyPivot, 1.66, 0.6, 0.06, 0, 1.52, 2.63, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.52, 0.84, -0.94, 1.52, 2.0, this.glassMat);
      this.addBox(bodyPivot, 0.05, 0.52, 0.84, 0.94, 1.52, 2.0, this.glassMat);
      this.addBox(bodyPivot, 1.1, 0.28, 0.05, 0, 0.96, 2.64, this.solidMat('#252b33'));
      this.addBox(bodyPivot, 1.94, 0.2, 0.16, 0, 0.44, 2.64, this.darkMetalMat);
      this.addBox(bodyPivot, 0.14, 0.34, 0.08, -1.04, 1.46, 2.38, this.darkMetalMat);
      this.addBox(bodyPivot, 0.14, 0.34, 0.08, 1.04, 1.46, 2.38, this.darkMetalMat);

      const cargo = new THREE.Mesh(this.unitBox, [
        boxSideMat,
        boxSideMat,
        boxTopMat,
        boxTopMat,
        boxTopMat,
        boxTopMat,
      ]);
      cargo.scale.set(2.02, 1.92, 3.62);
      cargo.position.set(0, 1.62, -0.84);
      bodyPivot.add(cargo);
      this.addBox(bodyPivot, 0.04, 1.84, 0.03, 0, 1.62, -2.66, this.solidMat('#7f8a94'));

      this.addWheel(bodyPivot, wr, 0.24, -0.86, 1.72);
      this.addWheel(bodyPivot, wr, 0.24, 0.86, 1.72);
      this.addWheel(bodyPivot, wr, 0.32, -0.86, -1.42);
      this.addWheel(bodyPivot, wr, 0.32, 0.86, -1.42);

      this.addBox(bodyPivot, 0.32, 0.16, 0.05, -0.68, 0.72, 2.65, headLightMat);
      this.addBox(bodyPivot, 0.32, 0.16, 0.05, 0.68, 0.72, 2.65, headLightMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, 0.86, 0.72, 2.65, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, -0.86, 0.72, 2.65, rightTurnMat);
      this.addBox(bodyPivot, 0.3, 0.14, 0.05, -0.7, 0.56, -2.64, tailLightMat);
      this.addBox(bodyPivot, 0.3, 0.14, 0.05, 0.7, 0.56, -2.64, tailLightMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, 0.88, 0.56, -2.64, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, -0.88, 0.56, -2.64, rightTurnMat);
      this.addBox(bodyPivot, 0.42, 0.13, 0.03, 0, 0.48, 2.69, this.plateYellowMat);
      this.addBox(bodyPivot, 0.42, 0.13, 0.03, 0, 0.54, -2.65, this.plateYellowMat);

      addHeadlightCone(2.6, 3.8, 2.64, 0.55);
    } else {
      length = 7.2;
      width = 2.18;
      this.addShadow(group, 2.55, 7.55);

      const variants: Array<{ body: string; stripe: string; route: string }> = [
        { body: '#e8eef2', stripe: '#226bb3', route: '05' },
        { body: '#276cb5', stripe: '#f2c335', route: '01' },
        { body: '#e8f0eb', stripe: '#228c56', route: '11' },
      ];
      const v = variants[Math.floor(rng() * variants.length)];
      const sideMat = this.trackMat(
        new THREE.MeshLambertMaterial({
          map: this.buildBusSideTexture(v.body, v.stripe, v.route),
        }),
      );
      const endMat = this.panelMat(v.body, v.stripe, 0.62, 0.14);
      const roofMat = this.panelMat(mixHex(v.body, '#ffffff', 0.25));
      const wr = 0.42;

      const shell = new THREE.Mesh(this.unitBox, [
        sideMat,
        sideMat,
        roofMat,
        this.darkMetalMat,
        endMat,
        endMat,
      ]);
      shell.scale.set(2.16, 2.08, 7.12);
      shell.position.set(0, 1.42, 0);
      bodyPivot.add(shell);

      this.addBox(bodyPivot, 1.92, 0.86, 0.06, 0, 1.66, 3.57, this.glassMat);
      const signMat = this.trackMat(
        new THREE.MeshBasicMaterial({ map: this.buildBusFrontSignTexture(v.route) }),
      );
      this.addBox(bodyPivot, 0.92, 0.26, 0.06, 0, 2.26, 3.57, signMat);
      this.addBox(bodyPivot, 1.78, 0.62, 0.06, 0, 1.74, -3.57, this.glassMat);
      this.addBox(bodyPivot, 1.24, 0.22, 2.2, 0, 2.56, 0.4, this.solidMat('#d5dce2'));
      this.addBox(bodyPivot, 0.9, 0.14, 0.9, 0, 2.52, -1.8, this.solidMat('#d5dce2'));
      this.addBox(bodyPivot, 0.16, 0.36, 0.1, -1.18, 1.56, 3.42, this.darkMetalMat);
      this.addBox(bodyPivot, 0.16, 0.36, 0.1, 1.18, 1.56, 3.42, this.darkMetalMat);
      this.addBox(bodyPivot, 2.18, 0.2, 0.14, 0, 0.42, 3.58, this.darkMetalMat);
      this.addBox(bodyPivot, 2.18, 0.2, 0.14, 0, 0.42, -3.58, this.darkMetalMat);

      this.addWheel(bodyPivot, wr, 0.28, -0.96, 2.18);
      this.addWheel(bodyPivot, wr, 0.28, 0.96, 2.18);
      this.addWheel(bodyPivot, wr, 0.32, -0.96, -2.06);
      this.addWheel(bodyPivot, wr, 0.32, 0.96, -2.06);

      this.addBox(bodyPivot, 0.34, 0.16, 0.05, -0.78, 0.72, 3.58, headLightMat);
      this.addBox(bodyPivot, 0.34, 0.16, 0.05, 0.78, 0.72, 3.58, headLightMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, 0.98, 0.72, 3.58, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, -0.98, 0.72, 3.58, rightTurnMat);
      this.addBox(bodyPivot, 0.34, 0.18, 0.05, -0.78, 0.78, -3.58, tailLightMat);
      this.addBox(bodyPivot, 0.34, 0.18, 0.05, 0.78, 0.78, -3.58, tailLightMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, 0.98, 0.78, -3.58, leftTurnMat);
      this.addBox(bodyPivot, 0.12, 0.12, 0.05, -0.98, 0.78, -3.58, rightTurnMat);
      this.addBox(bodyPivot, 0.44, 0.14, 0.03, 0, 0.52, 3.61, this.plateYellowMat);
      this.addBox(bodyPivot, 0.44, 0.14, 0.03, 0, 0.54, -3.61, this.plateYellowMat);

      addHeadlightCone(2.85, 4.1, 3.56, 0.56);
    }

    const headDay = new THREE.Color('#dfe0d8');
    const headNight = new THREE.Color('#fff1c7');
    const tailDay = new THREE.Color('#7a2228');
    const tailNight = new THREE.Color('#d92935');
    const brakeColor = new THREE.Color('#ff2e3b');
    const turnOff = new THREE.Color('#755320');
    const turnOn = new THREE.Color('#ffbe2e');
    const roofDay = new THREE.Color(type === 'taxi_mailinh' ? '#d9dccf' : '#e0d39f');
    const roofNight = new THREE.Color(type === 'taxi_mailinh' ? '#fffbe0' : '#ffea80');

    const setNightLights = (
      nightFactor: number,
      braking: boolean,
      turnDir: -1 | 0 | 1,
      elapsed: number,
    ) => {
      const nf = Math.max(0, Math.min(1, nightFactor));
      headLightMat.color.lerpColors(headDay, headNight, nf);
      if (braking) {
        tailLightMat.color.copy(brakeColor);
      } else {
        tailLightMat.color.lerpColors(tailDay, tailNight, nf);
      }
      coneMat.opacity = nf > 0.06 ? Math.pow(nf, 0.9) * baseConeOpacity : 0;

      const blink = turnDir !== 0 && Math.floor(elapsed * 2.8) % 2 === 0;
      leftTurnMat.color.copy(blink && turnDir === 1 ? turnOn : turnOff);
      rightTurnMat.color.copy(blink && turnDir === -1 ? turnOn : turnOff);

      if (roofSignMat) {
        roofSignMat.color.lerpColors(roofDay, roofNight, nf);
      }
    };

    const setMotion = (leanRad: number, bobY: number) => {
      bodyPivot.rotation.z = leanRad;
      bodyPivot.position.y = bobY;
    };

    return {
      group,
      type,
      length,
      width,
      isTwoWheeler,
      setNightLights,
      setMotion,
    };
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const t of this.textures) t.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.textures.length = 0;
    this.materials.length = 0;
    this.matCache.clear();
    this.texCache.clear();
  }
}
