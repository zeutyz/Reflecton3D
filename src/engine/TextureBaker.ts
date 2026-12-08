import * as THREE from 'three';
import { LIGHTING_PRESETS } from './LightingManager';
import {
  ensureUvAttribute,
  generateNonOverlappingAtlasUv,
  inspectUv0,
} from './GeometryOps';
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
  ownedTextures: THREE.Texture[];
  previewDataUrl: string;
  resolution: BakeResolution;
  generatedUv: boolean;
  repackedUv1: boolean;
}

const BAKE_VERTEX_SHADER = /* glsl */ `
  uniform mat4 uModelMatrix;
  uniform mat3 uNormalMat;
  uniform float uUseUv1;
  attribute vec2 uv1;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vSampleUv;

  void main() {
    vSampleUv = uv;
    vec2 targetUv = uUseUv1 > 0.5 ? uv1 : uv;
    vec4 wp = uModelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(uNormalMat * normal);
    // Project directly into UV clip space [-1..1]
    gl_Position = vec4(targetUv.x * 2.0 - 1.0, targetUv.y * 2.0 - 1.0, 0.0, 1.0);
  }
`;

const BAKE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uIrradianceOnly; // 1.0 = Hybrid PBR LightMap (indirect GI + AO + soft fill), 0.0 = Full Unlit Bake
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

  // Authored Scene Lights (up to 8 custom Sun/Area/Spot/Point lights with real beam directions & spot cones)
  uniform int uCustomLightCount;
  uniform vec3 uCustomLightPos[8];
  uniform vec3 uCustomLightDir[8];
  uniform vec3 uCustomLightColor[8];
  uniform float uCustomLightIntensity[8];
  uniform float uCustomLightKind[8]; // 0=sun, 1=area, 2=spot, 3=point
  uniform float uCustomLightSpotCos[8];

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
  varying vec2 vSampleUv;

  vec3 evalStudioEnv(vec3 dir, float rough) {
    float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 skyGrad = mix(uHemiGround, uHemiSky, pow(up, 0.85));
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

    // Geometric sky/ground AO factor
    float ao = mix(0.68, 1.0, smoothstep(-0.65, 0.55, N.y));

    // Baked 3D GI Probe Volume 6-axis indirect bounce
    vec3 giBounce = vec3(0.0);
    if (uHasGiProbe > 0.5) {
      vec3 n2 = N * N;
      giBounce =
        (N.x >= 0.0 ? uGiPosX : uGiNegX) * n2.x +
        (N.y >= 0.0 ? uGiPosY : uGiNegY) * n2.y +
        (N.z >= 0.0 ? uGiPosZ : uGiNegZ) * n2.z;
    }

    // Hemisphere diffuse IBL
    float hemiMix = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 hemiIrradiance = mix(uHemiGround, uHemiSky, hemiMix) * max(uHemiIntensity, 0.22) * uEnvIntensity;

    // MODE A: Hybrid PBR LightMap — pure indirect GI + soft fill + AO (preserves live PBR metallics & reflections!)
    if (uIrradianceOnly > 0.5) {
      vec3 irradiance = hemiIrradiance * 0.65 + giBounce * 1.35;
      // Add soft diffuse wrap from authored custom lights so bounced fill lifts dark crevices realistically
      for (int i = 0; i < 8; i++) {
        if (i >= uCustomLightCount) break;
        vec3 L;
        float atten = 1.0;
        if (uCustomLightKind[i] < 0.5) {
          L = normalize(-uCustomLightDir[i]);
        } else {
          vec3 toL = uCustomLightPos[i] - vWorldPos;
          float dist = max(0.25, length(toL));
          L = toL / dist;
          atten = 1.0 / (1.0 + dist * dist * 0.14);
          if (uCustomLightKind[i] > 1.5 && uCustomLightKind[i] < 2.5) {
            float spotDot = dot(-L, normalize(uCustomLightDir[i]));
            atten *= smoothstep(uCustomLightSpotCos[i] - 0.12, uCustomLightSpotCos[i] + 0.06, spotDot);
          }
        }
        float wrap = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
        irradiance += uCustomLightColor[i] * uCustomLightIntensity[i] * atten * wrap * 0.24;
      }

      irradiance *= ao;
      // Soft shoulder into [0..1] sRGB for glTF/Three.js lightMap (avoids crushing or clipping)
      vec3 mapped = irradiance / (vec3(1.0) + irradiance * 0.45);
      mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));
      gl_FragColor = vec4(mapped, 1.0);
      return;
    }

    // MODE B: Full Unlit Bake — complete direct + specular + GI + AO + ACES for zero-light mobile renderers
    vec3 albedo = uBaseColor;
    if (uHasMap > 0.5) {
      // WebGL2 SRGB8_ALPHA8 textures already decode sRGB->linear in hardware (no double pow(2.2)!)
      vec3 texCol = texture2D(uMap, vSampleUv).rgb;
      albedo *= texCol;
    }

    float rough = clamp(uRoughness, 0.04, 1.0);
    float metal = clamp(uMetalness, 0.0, 1.0);

    vec3 color = vec3(0.0);
    color += evalDirectLight(N, V, uKeyDir, uKeyColor, uKeyIntensity, albedo, metal, rough);
    color += evalDirectLight(N, V, uFillDir, uFillColor, uFillIntensity, albedo, metal, rough);
    color += evalDirectLight(N, V, uRimDir, uRimColor, uRimIntensity, albedo, metal, rough);

    for (int i = 0; i < 8; i++) {
      if (i >= uCustomLightCount) break;
      vec3 L;
      float atten = 1.0;
      if (uCustomLightKind[i] < 0.5) {
        L = normalize(-uCustomLightDir[i]);
      } else {
        vec3 toL = uCustomLightPos[i] - vWorldPos;
        float dist = max(0.25, length(toL));
        L = toL / dist;
        atten = 1.0 / (1.0 + dist * dist * 0.12);
        if (uCustomLightKind[i] > 1.5 && uCustomLightKind[i] < 2.5) {
          float spotDot = dot(-L, normalize(uCustomLightDir[i]));
          atten *= smoothstep(uCustomLightSpotCos[i] - 0.12, uCustomLightSpotCos[i] + 0.06, spotDot);
        }
      }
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

    color += (1.0 - metal) * albedo * hemiIrradiance * 0.9;
    if (uHasGiProbe > 0.5) {
      color += (1.0 - metal * 0.6) * albedo * giBounce * 1.15;
    }

    vec3 R = reflect(-V, N);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 envSpec = evalStudioEnv(R, rough) * uEnvIntensity;
    color += envSpec * mix(F0, vec3(1.0), fresnel * (1.0 - rough * 0.7)) * (0.45 + 0.55 * (1.0 - rough));

    if (uTransmission > 0.02) {
      vec3 refrEnv = evalStudioEnv(normalize(mix(-V, -N, 0.35)), rough * 0.6) * uAttenuationColor;
      color = mix(color, refrEnv * uEnvIntensity + envSpec * (0.35 + 0.65 * fresnel), uTransmission * 0.78);
    }

    if (uClearcoat > 0.01) {
      vec3 coatSpec = evalStudioEnv(R, 0.06) * (0.04 + 0.96 * fresnel) * uClearcoat * uEnvIntensity;
      color += coatSpec * 0.55;
    }

    color += uEmissive * uEmissiveIntensity;
    color *= ao;

    color = acesFilm(color * uExposure);
    color = pow(color, vec3(1.0 / 2.2));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const DILATE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const DILATE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform sampler2D uTex;
  uniform vec2 uTexelSize;
  uniform float uFinalPass;
  varying vec2 vUv;

  void main() {
    vec4 center = texture2D(uTex, vUv);
    if (center.a > 0.04) {
      gl_FragColor = vec4(center.rgb, 1.0);
      return;
    }
    vec3 sum = vec3(0.0);
    float count = 0.0;
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        if (dx == 0 && dy == 0) continue;
        vec4 s = texture2D(uTex, vUv + vec2(float(dx), float(dy)) * uTexelSize);
        if (s.a > 0.04) {
          sum += s.rgb;
          count += 1.0;
        }
      }
    }
    if (count > 0.0) {
      gl_FragColor = vec4(sum / count, 1.0);
    } else if (uFinalPass > 0.5) {
      gl_FragColor = vec4(0.22, 0.23, 0.25, 1.0);
    } else {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
    }
  }
`;

/**
 * CPU pixel dilation helper (kept exported for unit tests & non-WebGL fallbacks).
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

function computeLightEmissionDir(l: SceneLightInfo): THREE.Vector3 {
  const euler = new THREE.Euler(
    THREE.MathUtils.degToRad(l.rotationDeg[0]),
    THREE.MathUtils.degToRad(l.rotationDeg[1]),
    THREE.MathUtils.degToRad(l.rotationDeg[2]),
    'XYZ',
  );
  return new THREE.Vector3(0, 0, -1).applyEuler(euler).normalize();
}

export class TextureBaker {
  private readonly whiteDummyTex: THREE.DataTexture;
  private dilateScene: THREE.Scene | null = null;
  private dilateCamera: THREE.OrthographicCamera | null = null;
  private dilateMat: THREE.ShaderMaterial | null = null;
  private dilateQuad: THREE.Mesh | null = null;

  constructor() {
    this.whiteDummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.whiteDummyTex.needsUpdate = true;
  }

  private ensureDilatePipeline(): void {
    if (this.dilateScene) return;
    this.dilateScene = new THREE.Scene();
    this.dilateCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.dilateMat = new THREE.ShaderMaterial({
      vertexShader: DILATE_VERTEX_SHADER,
      fragmentShader: DILATE_FRAGMENT_SHADER,
      uniforms: {
        uTex: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
        uFinalPass: { value: 0.0 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.dilateQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.dilateMat);
    this.dilateScene.add(this.dilateQuad);
  }

  private buildBakeShaderMaterial(
    srcMat: THREE.Material,
    modelMatrix: THREE.Matrix4,
    normalMatrix: THREE.Matrix3,
    cameraPos: THREE.Vector3,
    lighting: LightingState,
    sceneLights: SceneLightInfo[],
    giBounce: DirectionalBounceSummary | null,
    irradianceOnly: boolean,
    useUv1: boolean,
  ): THREE.ShaderMaterial {
    const preset = LIGHTING_PRESETS[lighting.preset];
    const std = srcMat as THREE.MeshStandardMaterial;
    const phys = srcMat as THREE.MeshPhysicalMaterial;
    const isPhys = Boolean((srcMat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial);

    const baseColor = std.color ? std.color.clone() : new THREE.Color('#cccccc');
    const emissive = std.emissive ? std.emissive.clone() : new THREE.Color('#000000');
    const attColor =
      isPhys && phys.attenuationColor ? phys.attenuationColor.clone() : new THREE.Color('#ffffff');

    const enabledCustom = sceneLights.filter((l) => l.enabled && l.intensity > 0.01).slice(0, 8);
    const customPos: THREE.Vector3[] = [];
    const customDir: THREE.Vector3[] = [];
    const customColor: THREE.Color[] = [];
    const customInt: number[] = [];
    const customKind: number[] = [];
    const customSpotCos: number[] = [];

    for (let i = 0; i < 8; i++) {
      const l = enabledCustom[i];
      if (l) {
        customPos.push(new THREE.Vector3(...l.position));
        customDir.push(computeLightEmissionDir(l));
        customColor.push(new THREE.Color(l.color));
        customInt.push(l.kind === 'area' ? l.intensity * 0.45 : l.intensity);
        customKind.push(l.kind === 'sun' ? 0 : l.kind === 'area' ? 1 : l.kind === 'spot' ? 2 : 3);
        customSpotCos.push(Math.cos(THREE.MathUtils.degToRad(l.angleDeg || 35)));
      } else {
        customPos.push(new THREE.Vector3(0, 5, 0));
        customDir.push(new THREE.Vector3(0, -1, 0));
        customColor.push(new THREE.Color('#000000'));
        customInt.push(0);
        customKind.push(0);
        customSpotCos.push(0.5);
      }
    }

    const hasWorldEnv = lighting.preset !== 'none' || Boolean(lighting.customEnvName);
    const rigScale =
      lighting.preset !== 'none' && lighting.presetRigEnabled ? lighting.lightIntensity : 0;
    const envScale = hasWorldEnv ? lighting.environmentIntensity : 0.08;

    return new THREE.ShaderMaterial({
      vertexShader: BAKE_VERTEX_SHADER,
      fragmentShader: BAKE_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uIrradianceOnly: { value: irradianceOnly ? 1.0 : 0.0 },
        uUseUv1: { value: useUv1 ? 1.0 : 0.0 },
        uModelMatrix: { value: modelMatrix.clone() },
        uNormalMat: { value: normalMatrix.clone() },
        uBaseColor: { value: baseColor },
        uHasMap: { value: std.map ? 1.0 : 0.0 },
        uMap: { value: std.map ?? this.whiteDummyTex },
        uMetalness: { value: typeof std.metalness === 'number' ? std.metalness : 0.0 },
        uRoughness: { value: typeof std.roughness === 'number' ? std.roughness : 0.5 },
        uEmissive: { value: emissive },
        uEmissiveIntensity: {
          value: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 0.0,
        },
        uClearcoat: {
          value: isPhys && typeof phys.clearcoat === 'number' ? phys.clearcoat : 0.0,
        },
        uTransmission: {
          value: isPhys && typeof phys.transmission === 'number' ? phys.transmission : 0.0,
        },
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
        uCustomLightDir: { value: customDir },
        uCustomLightColor: { value: customColor },
        uCustomLightIntensity: { value: customInt },
        uCustomLightKind: { value: customKind },
        uCustomLightSpotCos: { value: customSpotCos },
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
    const uvCheck = inspectUv0(mesh.geometry);
    let repackedUv1 = false;
    let useUv1 = false;

    // If UV0 tiles outside [0,1] (like 37.5% of triangles in Blender architectural/metal GLBs),
    // pack a clean 6-direction non-overlapping lightmap atlas into uv1 while keeping uv0 intact!
    if (uvCheck.outOfUnitRange) {
      if (!mesh.geometry.getAttribute('uv1')) {
        generateNonOverlappingAtlasUv(mesh.geometry, 'uv1');
      }
      repackedUv1 = true;
      useUv1 = true;
    } else if (!mesh.geometry.getAttribute('uv1')) {
      // Provide uv1 attribute for GLSL attribute binding even when baking into uv0
      mesh.geometry.setAttribute('uv1', mesh.geometry.getAttribute('uv'));
    }

    mesh.updateMatrixWorld(true);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const cameraPos = new THREE.Vector3();
    camera.getWorldPosition(cameraPos);

    const irradianceOnly = targetMode === 'lit-hybrid';

    const bakeScene = new THREE.Scene();
    const bakeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const primarySrcMat = srcMats[0];
    const shaderMats = srcMats.map((m) =>
      this.buildBakeShaderMaterial(
        m,
        mesh.matrixWorld,
        normalMatrix,
        cameraPos,
        lighting,
        sceneLights,
        giBounce,
        irradianceOnly,
        useUv1,
      ),
    );

    const bakeMesh = new THREE.Mesh(
      mesh.geometry,
      shaderMats.length === 1 ? shaderMats[0] : shaderMats,
    );
    bakeMesh.frustumCulled = false;
    bakeScene.add(bakeMesh);

    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    };
    const rtA = new THREE.WebGLRenderTarget(resolution, resolution, rtOpts);
    const rtB = new THREE.WebGLRenderTarget(resolution, resolution, rtOpts);
    this.ensureDilatePipeline();

    const prevTarget = renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevToneMapping = renderer.toneMapping;

    const rawPixels = new Uint8Array(resolution * resolution * 4);

    try {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(rtA);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(bakeScene, bakeCamera);

      // 4 fast GPU ping-pong dilation passes (<1ms vs 250ms CPU loop!)
      let srcRt = rtA;
      let dstRt = rtB;
      const dilatePasses = 4;
      (this.dilateMat!.uniforms.uTexelSize.value as THREE.Vector2).set(
        1 / resolution,
        1 / resolution,
      );
      for (let p = 0; p < dilatePasses; p++) {
        this.dilateMat!.uniforms.uTex.value = srcRt.texture;
        this.dilateMat!.uniforms.uFinalPass.value = p === dilatePasses - 1 ? 1.0 : 0.0;
        renderer.setRenderTarget(dstRt);
        renderer.clear(true, false, false);
        renderer.render(this.dilateScene!, this.dilateCamera!);
        const tmp = srcRt;
        srcRt = dstRt;
        dstRt = tmp;
      }

      renderer.readRenderTargetPixels(srcRt, 0, 0, resolution, resolution, rawPixels);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.toneMapping = prevToneMapping;
      rtA.dispose();
      rtB.dispose();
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

    const canvas = document.createElement('canvas');
    canvas.width = resolution;
    canvas.height = resolution;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.putImageData(new ImageData(flipped, resolution, resolution), 0, 0);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.name = `${mesh.name || 'Mesh'}_PreBaked_${resolution}`;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = true;
    texture.channel = useUv1 ? 1 : 0;
    texture.needsUpdate = true;

    let material: THREE.Material;
    if (targetMode === 'unlit-basic') {
      material = new THREE.MeshBasicMaterial({
        name: `${mesh.name || 'Mesh'}_Baked_Unlit`,
        map: texture,
        side: primarySrcMat?.side ?? THREE.FrontSide,
        toneMapped: false,
      });
    } else {
      // Hybrid PBR: clone live Standard/Physical material so metallics, roughnessMap, normalMap & DoubleSide stay 100% live!
      const cloned =
        primarySrcMat instanceof THREE.MeshStandardMaterial
          ? primarySrcMat.clone()
          : new THREE.MeshStandardMaterial({
              color: '#cccccc',
              roughness: 0.55,
              metalness: 0.1,
              side: primarySrcMat?.side ?? THREE.FrontSide,
            });
      cloned.name = `${mesh.name || 'Mesh'}_Baked_Hybrid`;
      cloned.lightMap = texture;
      cloned.lightMapIntensity = 0.72;
      cloned.needsUpdate = true;
      material = cloned;
    }

    material.userData = {
      ...material.userData,
      __reflectonBaked: true,
      __reflectonBakeMode: targetMode,
      __reflectonSourceMaterialName: primarySrcMat?.name ?? '',
    };

    return {
      material,
      texture,
      ownedTextures: [texture],
      previewDataUrl: '',
      resolution,
      generatedUv,
      repackedUv1,
    };
  }

  public dispose(): void {
    this.whiteDummyTex.dispose();
    this.dilateMat?.dispose();
    if (this.dilateQuad) this.dilateQuad.geometry.dispose();
  }
}
