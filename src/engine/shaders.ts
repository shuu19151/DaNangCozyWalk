import * as THREE from 'three';

export interface OcclusionUniforms {
  uCamPos: { value: THREE.Vector3 };
  uPlayerPos: { value: THREE.Vector3 };
}

/**
 * Injects a screen-door Bayer 4x4 dither fade into any MeshStandardMaterial so
 * tall objects (palm trees, roofs, buildings) positioned between the camera and
 * the player softly become semi-transparent without sorting glitches.
 */
export function applyCameraOcclusionFade(
  material: THREE.MeshStandardMaterial,
  uniforms: OcclusionUniforms,
  radius = 1.65,
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCamPos = uniforms.uCamPos;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
    shader.uniforms.uOccRadius = { value: radius };

    shader.vertexShader =
      `varying vec3 vOccWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 occWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          occWp = instanceMatrix * occWp;
        #endif
        occWp = modelMatrix * occWp;
        vOccWorldPos = occWp.xyz;
        `,
      );

    shader.fragmentShader =
      `uniform vec3 uCamPos;\nuniform vec3 uPlayerPos;\nuniform float uOccRadius;\nvarying vec3 vOccWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 seg = uPlayerPos - uCamPos;
        float segLenSq = max(0.001, dot(seg, seg));
        float tProj = clamp(dot(vOccWorldPos - uCamPos, seg) / segLenSq, 0.0, 1.0);
        // Only fade geometry strictly in front of the player (closer to camera)
        if (tProj > 0.04 && tProj < 0.91 && vOccWorldPos.y > 0.4) {
          vec3 closest = uCamPos + seg * tProj;
          float dToRay = length(vOccWorldPos - closest);
          if (dToRay < uOccRadius) {
            float ix = mod(floor(gl_FragCoord.x), 4.0);
            float iy = mod(floor(gl_FragCoord.y), 4.0);
            float bayer = fract((ix * 0.375 + iy * 0.625) + (floor(gl_FragCoord.x * 0.5) * 0.25));
            float fadeMask = smoothstep(uOccRadius, uOccRadius * 0.35, dToRay);
            if (bayer < fadeMask * 0.68) {
              discard;
            }
          }
        }
        #include <dithering_fragment>
        `,
      );
  };
  material.customProgramCacheKey = () => `occ-fade-${radius.toFixed(2)}`;
}

/**
 * Stylized animated ocean shader with:
 * - gentle multi-frequency waves
 * - animated shore foam line along uShoreZ
 * - pixel-stepped water caustics & HDR sun/moon sparkles that catch bloom
 * - horizon fog blending
 */
export function createOceanMaterial(shoreZ: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShoreZ: { value: shoreZ },
      uShallowColor: { value: new THREE.Color('#279d9a') },
      uDeepColor: { value: new THREE.Color('#0f4a6e') },
      uFoamColor: { value: new THREE.Color('#f4eedb') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.6).normalize() },
      uSunColor: { value: new THREE.Color('#ffda99') },
      uFogColor: { value: new THREE.Color('#e3b88d') },
      uFogNear: { value: 46 },
      uFogFar: { value: 145 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uShoreZ;
      varying vec3 vWorldPos;
      varying float vWaveH;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float distFromShore = max(0.0, worldPos.z - uShoreZ);
        float amp = min(0.14, 0.025 + distFromShore * 0.008);
        float w1 = sin(worldPos.x * 0.35 + uTime * 1.45) * cos(worldPos.z * 0.45 - uTime * 1.15);
        float w2 = sin((worldPos.x * 0.18 - worldPos.z * 0.65) + uTime * 2.1);
        float h = (w1 * 0.65 + w2 * 0.35) * amp;
        worldPos.y += h;
        vWaveH = h;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uShoreZ;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;

      varying vec3 vWorldPos;
      varying float vWaveH;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 pxCoord = floor(vWorldPos.xz * 4.5) / 4.5;
        float distFromShore = vWorldPos.z - uShoreZ;
        float depthT = clamp(distFromShore / 20.0, 0.0, 1.0);

        vec3 baseCol = mix(uShallowColor, uDeepColor, smoothstep(0.0, 0.85, depthT));

        float shoreWave = sin(pxCoord.x * 0.42 + uTime * 1.35) * 0.38
                        + sin(pxCoord.x * 0.9 - uTime * 0.9) * 0.18;
        float lapOffset = sin(uTime * 1.7) * 0.35;
        float edgeDist = distFromShore - shoreWave - lapOffset;

        float foamBand = smoothstep(0.95, 0.15, abs(edgeDist - 0.35));
        float ripple2 = smoothstep(0.32, 0.05, abs(edgeDist - 2.1 + sin(uTime * 1.4 + pxCoord.x * 0.3) * 0.25)) * 0.45;
        float cell = step(0.58, sin(pxCoord.x * 2.2 + uTime) * cos(pxCoord.y * 2.4 - uTime * 0.8) * 0.5 + 0.5);
        float foam = clamp(foamBand * (0.65 + 0.35 * cell) + ripple2, 0.0, 1.0);

        vec3 col = mix(baseCol, uFoamColor, foam);

        float crest = smoothstep(0.04, 0.10, vWaveH);
        col += vec3(0.06, 0.11, 0.13) * crest;

        // Bright HDR sun sparkles (> 1.0) localized along sun reflection path
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfDir = normalize(uSunDir + viewDir);
        float spec = pow(max(0.0, dot(vec3(0.0, 1.0, 0.0), halfDir)), 28.0);
        float sparkleNoise = hash21(floor(vWorldPos.xz * 7.0 + vec2(floor(uTime * 3.2), 0.0)));
        float sparkle = step(0.945, sparkleNoise + spec * 0.26) * smoothstep(0.06, 0.52, spec + 0.05);
        col += uSunColor * sparkle * 1.35;

        float shoreAlpha = smoothstep(-0.35, 0.45, distFromShore - shoreWave - lapOffset);

        float camDist = length(cameraPosition - vWorldPos);
        float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
        col = mix(col, uFogColor, fogFactor);

        gl_FragColor = vec4(col, clamp(shoreAlpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

/**
 * Sky gradient dome shader with soft drifting stylized clouds, warm horizon glow, and night stars.
 */
export function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color('#3978c4') },
      uHorizonColor: { value: new THREE.Color('#ebb683') },
      uCloudColor: { value: new THREE.Color('#fcead0') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.7).normalize() },
      uSunGlowColor: { value: new THREE.Color('#ffb259') },
      uStarFactor: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uCloudColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunGlowColor;
      uniform float uStarFactor;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        return 0.65 * noise(p) + 0.35 * noise(p * 2.1);
      }

      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.58));

        float sunDot = max(0.0, dot(normalize(vDir), normalize(uSunDir)));
        col += uSunGlowColor * pow(sunDot, 10.0) * 0.45;
        col += uSunGlowColor * pow(sunDot, 80.0) * 0.72;

        if (vDir.y > 0.03) {
          vec2 cloudUv = vDir.xz / (vDir.y + 0.16) * 1.25 + vec2(uTime * 0.011, uTime * 0.004);
          float c = fbm(cloudUv);
          float cloudMask = smoothstep(0.50, 0.72, c) * smoothstep(0.03, 0.22, vDir.y);
          col = mix(col, uCloudColor, cloudMask * 0.72);
        }

        if (uStarFactor > 0.02 && vDir.y > 0.10) {
          vec2 starCell = floor(vDir.xz / (vDir.y + 0.3) * 42.0);
          float s = hash(starCell);
          if (s > 0.985) {
            float twinkle = 0.6 + 0.4 * sin(uTime * 2.5 + s * 100.0);
            col += vec3(1.0, 0.96, 0.85) * uStarFactor * twinkle * smoothstep(0.10, 0.38, vDir.y);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}
