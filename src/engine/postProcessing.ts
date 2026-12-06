import * as THREE from 'three';
import {
  BloomEffect,
  Effect,
  EffectComposer,
  EffectPass,
  RenderPass,
  VignetteEffect,
} from 'postprocessing';
import type { QualityLevel } from '../types/game';

/**
 * Miniature Tilt-Shift DOF + subtle far-horizon depth blur + slight contrast/saturation grade.
 * Keeps a crisp focus band across the center of the screen while progressively blurring
 * top (far background/sky) and bottom (foreground) edges.
 */
const TILT_SHIFT_FRAGMENT = `
uniform float blurAmount;
uniform float focusCenter;
uniform float focusRadius;

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float dist = abs(uv.y - focusCenter);
  // Extra gentle softness in the far upper third for background DOF
  float farExtra = smoothstep(0.66, 0.96, uv.y) * 0.25;
  float blurMask = clamp(smoothstep(focusRadius, focusRadius + 0.32, dist) + farExtra, 0.0, 1.0);

  vec3 graded = inputColor.rgb;

  if (blurMask > 0.005 && blurAmount > 0.0001) {
    vec2 s1 = texelSize * (1.1 + blurMask * blurAmount);
    vec2 s2 = texelSize * (2.2 + blurMask * blurAmount * 1.85);
    vec4 acc = inputColor * 0.20;
    acc += texture2D(inputBuffer, uv + vec2(s1.x, 0.0)) * 0.08;
    acc += texture2D(inputBuffer, uv - vec2(s1.x, 0.0)) * 0.08;
    acc += texture2D(inputBuffer, uv + vec2(0.0, s1.y)) * 0.08;
    acc += texture2D(inputBuffer, uv - vec2(0.0, s1.y)) * 0.08;
    acc += texture2D(inputBuffer, uv + vec2(s1.x, s1.y)) * 0.06;
    acc += texture2D(inputBuffer, uv + vec2(-s1.x, s1.y)) * 0.06;
    acc += texture2D(inputBuffer, uv + vec2(s1.x, -s1.y)) * 0.06;
    acc += texture2D(inputBuffer, uv + vec2(-s1.x, -s1.y)) * 0.06;

    acc += texture2D(inputBuffer, uv + vec2(s2.x, 0.0)) * 0.06;
    acc += texture2D(inputBuffer, uv - vec2(s2.x, 0.0)) * 0.06;
    acc += texture2D(inputBuffer, uv + vec2(0.0, s2.y)) * 0.06;
    acc += texture2D(inputBuffer, uv - vec2(0.0, s2.y)) * 0.06;

    graded = mix(inputColor.rgb, acc.rgb, blurMask * 0.92);
  }

  // Subtle HD-2D contrast & saturation punch
  float luma = dot(graded, vec3(0.299, 0.587, 0.114));
  graded = mix(vec3(luma), graded, 1.12);
  graded = clamp((graded - 0.5) * 1.07 + 0.5, 0.0, 1.0);

  outputColor = vec4(graded, inputColor.a);
}
`;

class TiltShiftEffect extends Effect {
  constructor({ blurAmount = 3.6, focusCenter = 0.50, focusRadius = 0.12 } = {}) {
    super('TiltShiftEffect', TILT_SHIFT_FRAGMENT, {
      uniforms: new Map<string, THREE.Uniform<number>>([
        ['blurAmount', new THREE.Uniform(blurAmount)],
        ['focusCenter', new THREE.Uniform(focusCenter)],
        ['focusRadius', new THREE.Uniform(focusRadius)],
      ]),
    });
  }

  public setStrength(amount: number) {
    const u = this.uniforms.get('blurAmount');
    if (u) u.value = amount;
  }
}

export class PostProcessingPipeline {
  private composer: EffectComposer | null = null;
  private bloomEffect: BloomEffect | null = null;
  private tiltShiftEffect: TiltShiftEffect | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private quality: QualityLevel = 'low';
  private baseTiltShiftStrength = 3.6;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    isSoftwareGl: boolean,
    initialQuality: QualityLevel,
    initialTiltShiftStrength = 3.6,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;
    this.quality = initialQuality;
    this.baseTiltShiftStrength = initialTiltShiftStrength;

    if (!this.isSoftwareGl) {
      this.initComposer();
    }
  }

  private initComposer() {
    try {
      const composer = new EffectComposer(this.renderer, {
        frameBufferType: THREE.HalfFloatType,
      });
      const renderPass = new RenderPass(this.scene, this.camera);
      composer.addPass(renderPass);

      // High luminance threshold so only true emissives (lamps, lanterns, water sparkles) glow
      const bloom = new BloomEffect({
        mipmapBlur: true,
        luminanceThreshold: 0.94,
        luminanceSmoothing: 0.14,
        intensity: 0.32,
      });

      const tiltShift = new TiltShiftEffect({
        blurAmount: this.baseTiltShiftStrength,
        focusCenter: 0.50,
        focusRadius: 0.12,
      });

      const vignette = new VignetteEffect({
        eskil: false,
        offset: 0.28,
        darkness: 0.48,
      });

      const effectPass = new EffectPass(this.camera, bloom, tiltShift, vignette);
      composer.addPass(effectPass);

      this.composer = composer;
      this.bloomEffect = bloom;
      this.tiltShiftEffect = tiltShift;
      this.applyQuality(this.quality);
    } catch {
      this.composer = null;
    }
  }

  public setTiltShiftStrength(strength: number) {
    this.baseTiltShiftStrength = strength;
    this.syncTiltShift();
  }

  private syncTiltShift() {
    if (!this.tiltShiftEffect) return;
    const scale =
      this.quality === 'low' ? 0.55 : this.quality === 'medium' ? 0.85 : 1.05;
    this.tiltShiftEffect.setStrength(this.baseTiltShiftStrength * scale);
  }

  public applyQuality(quality: QualityLevel) {
    this.quality = quality;

    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }

    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      if (this.bloomEffect) this.bloomEffect.intensity = 0.22;
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      this.renderer.shadowMap.enabled = true;
      if (this.bloomEffect) this.bloomEffect.intensity = 0.34;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      if (this.bloomEffect) this.bloomEffect.intensity = 0.44;
    }

    this.syncTiltShift();
    this.composer?.setSize(window.innerWidth, window.innerHeight);
  }

  public resize(width: number, height: number) {
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
  }

  public render() {
    if (this.isSoftwareGl || !this.composer) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  public dispose() {
    this.composer?.dispose();
    this.composer = null;
  }
}
