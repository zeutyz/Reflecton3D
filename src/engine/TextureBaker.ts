import * as THREE from 'three';
import { LIGHTING_PRESETS } from './LightingManager';
import { ensureUvAttribute } from './GeometryOps';
import type { DirectionalBounceSummary } from './GIProbeVolumeManager';
import type {
  BakeResolution,
  BakeTargetMode,
  LightingState,
  SceneLightInfo,
} from '@/types/lab';

export interface BakeResult {
  material: THREE.Material;
  texture: THREE.CanvasTexture;
  previewDataUrl: string;
  resolution: BakeResolution;
  generatedUv: boolean;
}

const BAKE_VERTEX_SHADER = /* glsl */ `
  uniform mat4 uModelMatrix;
  uniform mat3 uNormalMat;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = uModelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(uNormalMat * normal);
    // Project directly into UV clip space [-1..1]
    gl_Position = vec4(uv.x * 2.0 - 1.0, uv.y * 2.0 - 1.0, 0.0, 1.0);
  }
`;

const BAKE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec3 uBaseColor;
  uniform float uHasMap;
  uniform sampler2D uMap;
  uniform float uMetalness;
  uniform float uRoughness;
  uniform vec3 uEmissive;
  uniform float uEmissiveIntensity;
  uniform float uClearcoat;
  uniform float uTransmission;
  uniform vec3 uAttenuationColor;
  uniform float uEnvIntensity;
  uniform float uExposure;
  uniform vec3 uCameraPos;

  uniform vec3 uKeyDir;
  uniform vec3 uKeyColor;
  uniform float uKeyIntensity;
  uniform vec3 uFillDir;
  uniform vec3 uFillColor;
  uniform float uFillIntensity;
  uniform vec3 uRimDir;
  uniform vec3 uRimColor;
  uniform float uRimIntensity;
  uniform vec3 uHemiSky;
  uniform vec3 uHemiGround;
  uniform float uHemiIntensity;

  // Authored Scene Lights (up to 4 custom Sun/Area/Spot/Point lights)
  uniform int uCustomLightCount;
  uniform vec3 uCustomLightPos[4];
  uniform vec3 uCustomLightColor[4];
  uniform float uCustomLightIntensity[4];
  uniform float uCustomLightIsDirectional[4];

  // Multi-Probe GI Volume 6-axis indirect bounce
  uniform float uHasGiProbe;
  uniform vec3 uGiPosX;
  uniform vec3 uGiNegX;
  uniform vec3 uGiPosY;
  uniform vec3 uGiNegY;
  uniform vec3 uGiPosZ;
  uniform vec3 uGiNegZ;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  vec3 evalStudioEnv(vec3 dir, float rough) {
    float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 skyGrad = mix(uHemiGround, uHemiSky, pow(up, 0.85));
    // Softbox highlights aligned with key/rim directions for realistic metallic/glossy reflection bake
    float keyBox = smoothstep(0.72 - rough * 0.45, 0.98, dot(dir, uKeyDir));
    float rimBox = smoothstep(0.74 - rough * 0.45, 0.98, dot(dir, uRimDir));
    float topStrip = smoothstep(0.70 - rough * 0.4, 0.97, dir.y);
    return skyGrad * 0.85 + uKeyColor * keyBox * 1.45 + uRimColor * rimBox * 1.15 + vec3(0.95) * topStrip * 0.65;
  }

  vec3 evalDirectLight(vec3 N, vec3 V, vec3 L, vec3 lightColor, float intensity, vec3 albedo, float metal, float rough) {
    float NdotL = max(dot(N, L), 0.0);
    if (NdotL <= 0.0) return vec3(0.0);
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float VdotH = max(dot(V, H), 0.0);

    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);

    float alpha = max(0.03, rough * rough);
    float specPow = mix(180.0, 6.0, alpha);
    float specNorm = (specPow + 2.0) / 8.0;
    vec3 spec = F * pow(NdotH, specPow) * specNorm * 0.25;
    vec3 diff = (1.0 - metal) * albedo / 3.14159265;

    return (diff + spec) * lightColor * intensity * NdotL;
  }

  vec3 acesFilm(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(uCameraPos - vWorldPos);
    if (dot(N, V) < 0.0) {
      // Gently bias backfacing normals toward view so baked UV islands stay evenly lit
      N = normalize(mix(N, -N, 0.35));
    }

    vec3 albedo = uBaseColor;
    if (uHasMap > 0.5) {
      vec3 texCol = texture2D(uMap, vUv).rgb;
      // Convert sRGB texture sample to linear
      albedo *= pow(texCol, vec3(2.2));
    }

    float rough = clamp(uRoughness, 0.04, 1.0);
    float metal = clamp(uMetalness, 0.0, 1.0);

    vec3 color = vec3(0.0);
    color += evalDirectLight(N, V, uKeyDir, uKeyColor, uKeyIntensity, albedo, metal, rough);
    color += evalDirectLight(N, V, uFillDir, uFillColor, uFillIntensity, albedo, metal, rough);
    color += evalDirectLight(N, V, uRimDir, uRimColor, uRimIntensity, albedo, metal, rough);

    // Authored Scene Lights (direct contribution from custom Sun/Area/Spot/Point lights)
    for (int i = 0; i < 4; i++) {
      if (i >= uCustomLightCount) break;
      vec3 L = uCustomLightIsDirectional[i] > 0.5
        ? normalize(uCustomLightPos[i])
        : normalize(uCustomLightPos[i] - vWorldPos);
      float dist = length(uCustomLightPos[i] - vWorldPos);
      float atten = uCustomLightIsDirectional[i] > 0.5
        ? 1.0
        : 1.0 / (1.0 + dist * dist * 0.12);
      color += evalDirectLight(
        N,
        V,
        L,
        uCustomLightColor[i],
        uCustomLightIntensity[i] * atten,
        albedo,
        metal,
        rough
      );
    }

    // Hemisphere diffuse IBL
    float hemiMix = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 hemiIrradiance = mix(uHemiGround, uHemiSky, hemiMix) * uHemiIntensity * uEnvIntensity;
    color += (1.0 - metal) * albedo * hemiIrradiance * 0.9;

    // Baked 3D GI Probe Volume indirect bounce (6-axis directional bounce!)
    if (uHasGiProbe > 0.5) {
      vec3 n2 = N * N;
      vec3 giBounce =
        (N.x >= 0.0 ? uGiPosX : uGiNegX) * n2.x +
        (N.y >= 0.0 ? uGiPosY : uGiNegY) * n2.y +
        (N.z >= 0.0 ? uGiPosZ : uGiNegZ) * n2.z;
      color += (1.0 - metal * 0.65) * albedo * giBounce * 1.15;
    }

    // Specular IBL reflection
    vec3 R = reflect(-V, N);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 envSpec = evalStudioEnv(R, rough) * uEnvIntensity;
    color += envSpec * mix(F0, vec3(1.0), fresnel * (1.0 - rough * 0.7)) * (0.45 + 0.55 * (1.0 - rough));

    // Optical glass / transmission tint approximation baked into UV surface
    if (uTransmission > 0.02) {
      vec3 refrEnv = evalStudioEnv(normalize(mix(-V, -N, 0.35)), rough * 0.6) * uAttenuationColor;
      color = mix(color, refrEnv * uEnvIntensity + envSpec * (0.35 + 0.65 * fresnel), uTransmission * 0.78);
    }

    // Clearcoat crisp rim glint
    if (uClearcoat > 0.01) {
      vec3 coatSpec = evalStudioEnv(R, 0.06) * (0.04 + 0.96 * fresnel) * uClearcoat * uEnvIntensity;
      color += coatSpec * 0.55;
    }

    // Emissive contribution
    color += uEmissive * uEmissiveIntensity;

    // Subtle geometric ground-facing ambient occlusion gradient
    float ao = mix(0.76, 1.0, smoothstep(-0.6, 0.5, N.y));
    color *= ao;

    // Exposure + ACES Filmic + Linear->sRGB
    color = acesFilm(color * uExposure);
    color = pow(color, vec3(1.0 / 2.2));

    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Dilates baked UV islands outward into empty (alpha=0) border pixels so mipmap filtering
 * never produces dark seams along UV chart boundaries.
 */
export function dilateBakedPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  iterations = 6,
): Uint8ClampedArray<ArrayBuffer> {
  let curr = new Uint8ClampedArray(rgba);
  let next = new Uint8ClampedArray(rgba);

  for (let pass = 0; pass < iterations; pass++) {
    next.set(curr);
    let changed = false;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (curr[idx + 3] > 10) continue;

        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = (ny * width + nx) * 4;
            if (curr[nIdx + 3] > 10) {
              r += curr[nIdx];
              g += curr[nIdx + 1];
              b += curr[nIdx + 2];
              count += 1;
            }
          }
        }

        if (count > 0) {
          next[idx] = Math.round(r / count);
          next[idx + 1] = Math.round(g / count);
          next[idx + 2] = Math.round(b / count);
          next[idx + 3] = 255;
          changed = true;
        }
      }
    }

    const tmp = curr;
    curr = next;
    next = tmp;
    if (!changed) break;
  }

  // Ensure any remaining untouched background pixels are neutral studio gray with full alpha
  for (let i = 0; i < curr.length; i += 4) {
    if (curr[i + 3] <= 10) {
      curr[i] = 48;
      curr[i + 1] = 50;
      curr[i + 2] = 56;
      curr[i + 3] = 255;
    }
  }

  return curr;
}

function rotateLightDir(pos: [number, number, number], envRotationDeg: number): THREE.Vector3 {
  const vec = new THREE.Vector3(...pos).normalize();
  vec.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(envRotationDeg));
  return vec;
}

function buildBakeShaderMaterial(
  srcMat: THREE.Material,
  modelMatrix: THREE.Matrix4,
  normalMatrix: THREE.Matrix3,
  cameraPos: THREE.Vector3,
  lighting: LightingState,
  sceneLights: SceneLightInfo[] = [],
  giBounce: DirectionalBounceSummary | null = null,
): THREE.ShaderMaterial {
  const preset = LIGHTING_PRESETS[lighting.preset];
  const std = srcMat as THREE.MeshStandardMaterial;
  const phys = srcMat as THREE.MeshPhysicalMaterial;
  const isPhys = Boolean((srcMat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial);

  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  dummyTex.needsUpdate = true;

  const baseColor = std.color ? std.color.clone() : new THREE.Color('#cccccc');
  const emissive = std.emissive ? std.emissive.clone() : new THREE.Color('#000000');
  const attColor = isPhys && phys.attenuationColor ? phys.attenuationColor.clone() : new THREE.Color('#ffffff');

  const enabledCustom = sceneLights.filter((l) => l.enabled && l.intensity > 0.01).slice(0, 4);
  const customPos: THREE.Vector3[] = [];
  const customColor: THREE.Color[] = [];
  const customInt: number[] = [];
  const customDir: number[] = [];
  for (let i = 0; i < 4; i++) {
    const l = enabledCustom[i];
    if (l) {
      customPos.push(new THREE.Vector3(...l.position));
      customColor.push(new THREE.Color(l.color));
      customInt.push(l.kind === 'area' ? l.intensity * 0.45 : l.intensity);
      customDir.push(l.kind === 'sun' ? 1.0 : 0.0);
    } else {
      customPos.push(new THREE.Vector3(0, 5, 0));
      customColor.push(new THREE.Color('#000000'));
      customInt.push(0);
      customDir.push(1.0);
    }
  }

  const rigScale =
    lighting.preset !== 'none' && lighting.presetRigEnabled ? lighting.lightIntensity : 0;
  const envScale = lighting.preset === 'none' ? 0.08 : lighting.environmentIntensity;

  return new THREE.ShaderMaterial({
    vertexShader: BAKE_VERTEX_SHADER,
    fragmentShader: BAKE_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uModelMatrix: { value: modelMatrix.clone() },
      uNormalMat: { value: normalMatrix.clone() },
      uBaseColor: { value: baseColor },
      uHasMap: { value: std.map ? 1.0 : 0.0 },
      uMap: { value: std.map ?? dummyTex },
      uMetalness: { value: typeof std.metalness === 'number' ? std.metalness : 0.0 },
      uRoughness: { value: typeof std.roughness === 'number' ? std.roughness : 0.5 },
      uEmissive: { value: emissive },
      uEmissiveIntensity: { value: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 0.0 },
      uClearcoat: { value: isPhys && typeof phys.clearcoat === 'number' ? phys.clearcoat : 0.0 },
      uTransmission: { value: isPhys && typeof phys.transmission === 'number' ? phys.transmission : 0.0 },
      uAttenuationColor: { value: attColor },
      uEnvIntensity: { value: envScale },
      uExposure: { value: lighting.exposure },
      uCameraPos: { value: cameraPos.clone() },
      uKeyDir: { value: rotateLightDir(preset.keyPosition, lighting.envRotation) },
      uKeyColor: { value: new THREE.Color(preset.keyColor) },
      uKeyIntensity: { value: preset.keyIntensity * rigScale },
      uFillDir: { value: rotateLightDir(preset.fillPosition, lighting.envRotation) },
      uFillColor: { value: new THREE.Color(preset.fillColor) },
      uFillIntensity: { value: preset.fillIntensity * rigScale },
      uRimDir: { value: rotateLightDir(preset.rimPosition, lighting.envRotation) },
      uRimColor: { value: new THREE.Color(preset.rimColor) },
      uRimIntensity: { value: preset.rimIntensity * rigScale },
      uHemiSky: { value: new THREE.Color(preset.hemiSky) },
      uHemiGround: { value: new THREE.Color(preset.hemiGround) },
      uHemiIntensity: { value: preset.hemiIntensity * rigScale },
      uCustomLightCount: { value: enabledCustom.length },
      uCustomLightPos: { value: customPos },
      uCustomLightColor: { value: customColor },
      uCustomLightIntensity: { value: customInt },
      uCustomLightIsDirectional: { value: customDir },
      uHasGiProbe: { value: giBounce ? 1.0 : 0.0 },
      uGiPosX: { value: giBounce ? giBounce.posX.clone() : new THREE.Color(0, 0, 0) },
      uGiNegX: { value: giBounce ? giBounce.negX.clone() : new THREE.Color(0, 0, 0) },
      uGiPosY: { value: giBounce ? giBounce.posY.clone() : new THREE.Color(0, 0, 0) },
      uGiNegY: { value: giBounce ? giBounce.negY.clone() : new THREE.Color(0, 0, 0) },
      uGiPosZ: { value: giBounce ? giBounce.posZ.clone() : new THREE.Color(0, 0, 0) },
      uGiNegZ: { value: giBounce ? giBounce.negZ.clone() : new THREE.Color(0, 0, 0) },
    },
  });
}

export class TextureBaker {
  public bakeMesh(params: {
    renderer: THREE.WebGLRenderer;
    mesh: THREE.Mesh;
    camera: THREE.Camera;
    lighting: LightingState;
    resolution: BakeResolution;
    targetMode: BakeTargetMode;
    sceneLights?: SceneLightInfo[];
    giBounce?: DirectionalBounceSummary | null;
  }): BakeResult {
    const {
      renderer,
      mesh,
      camera,
      lighting,
      resolution,
      targetMode,
      sceneLights = [],
      giBounce = null,
    } = params;

    const generatedUv = ensureUvAttribute(mesh.geometry);
    mesh.updateMatrixWorld(true);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const cameraPos = new THREE.Vector3();
    camera.getWorldPosition(cameraPos);

    // Build offscreen UV-space bake scene
    const bakeScene = new THREE.Scene();
    const bakeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const shaderMats = srcMats.map((m) =>
      buildBakeShaderMaterial(
        m,
        mesh.matrixWorld,
        normalMatrix,
        cameraPos,
        lighting,
        sceneLights,
        giBounce,
      ),
    );

    const bakeMesh = new THREE.Mesh(
      mesh.geometry,
      shaderMats.length === 1 ? shaderMats[0] : shaderMats,
    );
    bakeMesh.frustumCulled = false;
    bakeScene.add(bakeMesh);

    const rt = new THREE.WebGLRenderTarget(resolution, resolution, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    });

    // Save renderer state
    const prevTarget = renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevToneMapping = renderer.toneMapping;

    const rawPixels = new Uint8Array(resolution * resolution * 4);

    try {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(bakeScene, bakeCamera);
      renderer.readRenderTargetPixels(rt, 0, 0, resolution, resolution, rawPixels);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.toneMapping = prevToneMapping;
      rt.dispose();
      shaderMats.forEach((sm) => sm.dispose());
    }

    // Flip Y from WebGL bottom-up readback into standard 2D Canvas top-down coordinates
    const flipped = new Uint8ClampedArray(resolution * resolution * 4);
    const rowBytes = resolution * 4;
    for (let y = 0; y < resolution; y++) {
      const srcRow = (resolution - 1 - y) * rowBytes;
      const dstRow = y * rowBytes;
      flipped.set(rawPixels.subarray(srcRow, srcRow + rowBytes), dstRow);
    }

    // Bleed UV islands outward so mipmap filtering never produces black seam artifacts
    const dilated = dilateBakedPixels(flipped, resolution, resolution, 6);

    const canvas = document.createElement('canvas');
    canvas.width = resolution;
    canvas.height = resolution;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.putImageData(new ImageData(dilated, resolution, resolution), 0, 0);
    }

    const previewDataUrl = canvas.toDataURL('image/png');

    const texture = new THREE.CanvasTexture(canvas);
    texture.name = `${mesh.name || 'Mesh'}_PreBaked_${resolution}`;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = true; // Canvas top-down aligns with standard Three.js UV origin (0,0)=bottom-left
    texture.needsUpdate = true;

    const material =
      targetMode === 'unlit-basic'
        ? new THREE.MeshBasicMaterial({
            name: `${mesh.name || 'Mesh'}_Baked_Unlit`,
            map: texture,
            toneMapped: false, // Already ACES tone-mapped in the UV bake pass
          })
        : new THREE.MeshStandardMaterial({
            name: `${mesh.name || 'Mesh'}_Baked_Hybrid`,
            map: texture,
            roughness: 0.72,
            metalness: 0.08,
          });

    return {
      material,
      texture,
      previewDataUrl,
      resolution,
      generatedUv,
    };
  }
}
