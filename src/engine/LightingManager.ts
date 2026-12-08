import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import type {
  BackgroundMode,
  LightingPresetId,
  LightingState,
  ToneMappingMode,
} from '@/types/lab';

export interface LightingPresetMeta {
  id: LightingPresetId;
  label: string;
  description: string;
  previewGradient: string;
  defaultExposure: number;
  defaultBgColor: string;
  keyColor: string;
  keyIntensity: number;
  keyPosition: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  fillPosition: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  rimPosition: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
}

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPresetMeta> = {
  none: {
    id: 'none',
    label: 'None (Manual)',
    description: 'No environment IBL or hidden fill — light 100% manually with custom scene lights',
    previewGradient: 'linear-gradient(135deg, #1a1b1e 0%, #111214 55%, #08080a 100%)',
    defaultExposure: 1.0,
    defaultBgColor: '#18191c',
    keyColor: '#ffffff',
    keyIntensity: 0,
    keyPosition: [5, 7, 5],
    fillColor: '#ffffff',
    fillIntensity: 0,
    fillPosition: [-6, 4, 3],
    rimColor: '#ffffff',
    rimIntensity: 0,
    rimPosition: [0, 5, -6],
    hemiSky: '#000000',
    hemiGround: '#000000',
    hemiIntensity: 0,
  },
  'studio-soft': {
    id: 'studio-soft',
    label: 'Studio Soft',
    description: 'Broad diffused softboxes for balanced product evaluation',
    previewGradient: 'linear-gradient(135deg, #d9dfe8 0%, #7d8594 55%, #2c3038 100%)',
    defaultExposure: 1.0,
    defaultBgColor: '#222428',
    keyColor: '#fff9f2',
    keyIntensity: 1.6,
    keyPosition: [5, 7, 5],
    fillColor: '#dce8ff',
    fillIntensity: 0.75,
    fillPosition: [-6, 4, 3],
    rimColor: '#ffffff',
    rimIntensity: 0.85,
    rimPosition: [0, 5, -6],
    hemiSky: '#eef3ff',
    hemiGround: '#3b3d42',
    hemiIntensity: 0.45,
  },
  'studio-high-contrast': {
    id: 'studio-high-contrast',
    label: 'Studio High Contrast',
    description: 'Sharp specular strips & negative fill for glass and metals',
    previewGradient: 'linear-gradient(135deg, #ffffff 0%, #5e6673 32%, #0e1014 100%)',
    defaultExposure: 1.08,
    defaultBgColor: '#121316',
    keyColor: '#ffffff',
    keyIntensity: 2.6,
    keyPosition: [6, 8, 2.5],
    fillColor: '#9eb8e8',
    fillIntensity: 0.3,
    fillPosition: [-5, 2, 4],
    rimColor: '#e8f1ff',
    rimIntensity: 2.1,
    rimPosition: [-4, 6, -6],
    hemiSky: '#c7d2e6',
    hemiGround: '#111216',
    hemiIntensity: 0.18,
  },
  outdoor: {
    id: 'outdoor',
    label: 'Outdoor',
    description: 'Daylight sky dome with warm direct sun and ground bounce',
    previewGradient: 'linear-gradient(180deg, #4b8fe2 0%, #b8d8f8 58%, #8f7e69 100%)',
    defaultExposure: 0.98,
    defaultBgColor: '#567da8',
    keyColor: '#fff1d6',
    keyIntensity: 2.8,
    keyPosition: [8, 11, 6],
    fillColor: '#8ec0ff',
    fillIntensity: 0.7,
    fillPosition: [-7, 5, -4],
    rimColor: '#ffe3b3',
    rimIntensity: 0.6,
    rimPosition: [2, 4, -8],
    hemiSky: '#98cbff',
    hemiGround: '#695c4d',
    hemiIntensity: 0.72,
  },
  neutral: {
    id: 'neutral',
    label: 'Neutral',
    description: 'Color-accurate calibration environment for PBR authoring',
    previewGradient: 'linear-gradient(135deg, #b8b8b8 0%, #7a7a7a 55%, #474747 100%)',
    defaultExposure: 1.0,
    defaultBgColor: '#2a2a2a',
    keyColor: '#ffffff',
    keyIntensity: 1.3,
    keyPosition: [5, 6, 5],
    fillColor: '#ffffff',
    fillIntensity: 0.9,
    fillPosition: [-5, 5, 4],
    rimColor: '#ffffff',
    rimIntensity: 0.7,
    rimPosition: [0, 5, -6],
    hemiSky: '#f0f0f0',
    hemiGround: '#5a5a5a',
    hemiIntensity: 0.55,
  },
  'dark-studio': {
    id: 'dark-studio',
    label: 'Dark Studio',
    description: 'Low-key obsidian studio with dramatic warm & cool edge rims',
    previewGradient: 'linear-gradient(135deg, #3b638f 0%, #1a1d24 48%, #0a0a0c 100%)',
    defaultExposure: 1.12,
    defaultBgColor: '#0e0f12',
    keyColor: '#ffe7cc',
    keyIntensity: 1.45,
    keyPosition: [5, 5, 3],
    fillColor: '#5b93d6',
    fillIntensity: 0.55,
    fillPosition: [-6, 3, -2],
    rimColor: '#ffaa55',
    rimIntensity: 1.9,
    rimPosition: [3, 4, -6],
    hemiSky: '#3b4a63',
    hemiGround: '#0a0a0d',
    hemiIntensity: 0.15,
  },
};

const TONE_MAPPING_MAP: Record<ToneMappingMode, THREE.ToneMapping> = {
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Cineon: THREE.CineonToneMapping,
  Linear: THREE.LinearToneMapping,
};

export interface EnvColorGrade {
  saturation: number;
  contrast: number;
  tint: string;
}

const HDR_GRADE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const HDR_GRADE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D uEnvMap;
  uniform float uSaturation;
  uniform float uContrast;
  uniform vec3 uTint;
  varying vec2 vUv;

  void main() {
    vec4 texel = texture2D(uEnvMap, vUv);
    vec3 col = max(texel.rgb, vec3(0.0));
    // Preserve linear HDR highlights (>1.0) while pivoting contrast smoothly around 0.18 mid-gray
    // Clamp before FP16 write to prevent +Inf/NaN corruption during PMREM mipmap convolution
    float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = max(mix(vec3(luma), col, uSaturation), vec3(0.0));
    col = max(pow(max(col / 0.18, vec3(0.0)), vec3(uContrast)) * 0.18, vec3(0.0));
    col *= uTint;
    col = min(col, vec3(1000.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function applyLinearGradeToColor(
  baseHex: string,
  intensity: number,
  grade: EnvColorGrade,
): THREE.Color {
  const c = new THREE.Color(baseHex).multiplyScalar(intensity);
  const tint = new THREE.Color(grade.tint);
  const luma = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  let r = Math.max(0, THREE.MathUtils.lerp(luma, c.r, grade.saturation));
  let g = Math.max(0, THREE.MathUtils.lerp(luma, c.g, grade.saturation));
  let b = Math.max(0, THREE.MathUtils.lerp(luma, c.b, grade.saturation));

  if (Math.abs(grade.contrast - 1.0) > 0.005) {
    r = Math.pow(Math.max(r / 0.18, 0), grade.contrast) * 0.18;
    g = Math.pow(Math.max(g / 0.18, 0), grade.contrast) * 0.18;
    b = Math.pow(Math.max(b / 0.18, 0), grade.contrast) * 0.18;
  }

  c.setRGB(r * tint.r, g * tint.g, b * tint.b);
  return c;
}

function isNeutralGrade(grade: EnvColorGrade): boolean {
  return (
    Math.abs(grade.saturation - 1.0) < 0.005 &&
    Math.abs(grade.contrast - 1.0) < 0.005 &&
    grade.tint.toLowerCase() === '#ffffff'
  );
}

function addLightPanel(
  envScene: THREE.Scene,
  color: string,
  intensity: number,
  size: [number, number],
  position: [number, number, number],
  grade: EnvColorGrade,
  lookAt: [number, number, number] = [0, 0, 0],
): void {
  const mat = new THREE.MeshBasicMaterial({
    color: applyLinearGradeToColor(color, intensity, grade),
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), mat);
  mesh.position.set(...position);
  mesh.lookAt(...lookAt);
  envScene.add(mesh);
}

function buildProceduralEnvScene(preset: LightingPresetId, grade: EnvColorGrade): THREE.Scene {
  const envScene = new THREE.Scene();

  // Base enclosing studio sphere
  const sphereGeo = new THREE.SphereGeometry(28, 32, 20);
  let domeMat: THREE.Material;

  if (preset === 'outdoor') {
    const gradeHex = (hex: string) => `#${applyLinearGradeToColor(hex, 1, grade).getHexString()}`;
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, gradeHex('#1e5cb3'));
      grad.addColorStop(0.38, gradeHex('#7ab4f0'));
      grad.addColorStop(0.5, gradeHex('#e8f1fb'));
      grad.addColorStop(0.54, gradeHex('#7d7367'));
      grad.addColorStop(1.0, gradeHex('#3a342c'));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 16, 256);
    }
    const skyTex = new THREE.CanvasTexture(canvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    domeMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
  } else {
    const domeColors: Record<Exclude<LightingPresetId, 'outdoor' | 'none'>, string> = {
      'studio-soft': '#2b2e35',
      'studio-high-contrast': '#0d0e11',
      neutral: '#585858',
      'dark-studio': '#090a0d',
    };
    const key = preset === 'none' ? 'dark-studio' : preset;
    domeMat = new THREE.MeshBasicMaterial({
      color: applyLinearGradeToColor(domeColors[key], 1.0, grade),
      side: THREE.BackSide,
    });
  }

  envScene.add(new THREE.Mesh(sphereGeo, domeMat));

  if (preset === 'studio-soft') {
    addLightPanel(envScene, '#ffffff', 3.6, [16, 12], [0, 14, 0], grade);
    addLightPanel(envScene, '#fff5e6', 3.0, [12, 9], [12, 6, 8], grade);
    addLightPanel(envScene, '#d8e8ff', 2.4, [12, 9], [-12, 5, 6], grade);
    addLightPanel(envScene, '#e8eef8', 2.4, [14, 8], [0, 5, 13], grade);
    addLightPanel(envScene, '#ffffff', 2.4, [14, 6], [0, 7, -13], grade);
    addLightPanel(envScene, '#686d78', 0.95, [22, 22], [0, -10, 0], grade);
  } else if (preset === 'studio-high-contrast') {
    addLightPanel(envScene, '#ffffff', 9.0, [2.8, 16], [11, 7, 5], grade);
    addLightPanel(envScene, '#e3efff', 7.5, [2.2, 14], [-10, 8, -7], grade);
    addLightPanel(envScene, '#ffffff', 6.0, [16, 2.2], [0, 14, 2], grade);
    addLightPanel(envScene, '#c2d8ff', 2.6, [6, 3], [-12, 2, 10], grade);
  } else if (preset === 'outdoor') {
    const sunMat = new THREE.MeshBasicMaterial({
      color: applyLinearGradeToColor('#fff4d6', 14.0, grade),
    });
    const sun = new THREE.Mesh(new THREE.SphereGeometry(2.1, 20, 20), sunMat);
    sun.position.set(14, 16, 10);
    envScene.add(sun);
    addLightPanel(envScene, '#d9ecff', 1.8, [18, 10], [-12, 10, -8], grade);
  } else if (preset === 'neutral') {
    addLightPanel(envScene, '#ffffff', 2.2, [16, 16], [0, 14, 0], grade);
    addLightPanel(envScene, '#ffffff', 1.8, [14, 10], [14, 4, 8], grade);
    addLightPanel(envScene, '#ffffff', 1.6, [14, 10], [-14, 4, 8], grade);
    addLightPanel(envScene, '#ffffff', 1.6, [14, 10], [0, 5, -14], grade);
    addLightPanel(envScene, '#969696', 0.9, [20, 20], [0, -10, 0], grade);
  } else if (preset === 'dark-studio') {
    addLightPanel(envScene, '#ffbe7d', 6.5, [2.5, 13], [11, 5, -8], grade);
    addLightPanel(envScene, '#6baeff', 5.8, [2.5, 13], [-12, 6, -4], grade);
    addLightPanel(envScene, '#ffffff', 3.6, [12, 2.0], [0, 14, 4], grade);
  }

  return envScene;
}

function disposeEnvScene(envScene: THREE.Scene): void {
  envScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.MeshBasicMaterial | undefined;
    if (mat) {
      if (mat.map) mat.map.dispose();
      mat.dispose();
    }
  });
}

export class LightingManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly pmremGenerator: THREE.PMREMGenerator;

  private readonly lightRigGroup = new THREE.Group();
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;

  private readonly presetCache = new Map<LightingPresetId, THREE.WebGLRenderTarget>();
  private gradedPresetRenderTarget: THREE.WebGLRenderTarget | null = null;
  private rawCustomEquirect: THREE.DataTexture | null = null;
  private customEnvRenderTarget: THREE.WebGLRenderTarget | null = null;
  private activeEnvTexture: THREE.Texture | null = null;
  private externalEnvOverride: THREE.Texture | null = null;

  // Lazy GPU HDR/EXR grading pass resources (preserves HalfFloat >1.0 highlights!)
  private gradeScene: THREE.Scene | null = null;
  private gradeCamera: THREE.OrthographicCamera | null = null;
  private gradeMaterial: THREE.ShaderMaterial | null = null;
  private gradeQuad: THREE.Mesh | null = null;
  private gradeTarget: THREE.WebGLRenderTarget | null = null;

  private state: LightingState;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, initialState: LightingState) {
    this.renderer = renderer;
    this.scene = scene;
    this.state = { ...initialState };

    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileEquirectangularShader();

    this.lightRigGroup.name = '__PreviewLab_LightRig';

    this.keyLight = new THREE.DirectionalLight('#ffffff', 1.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 40;
    this.keyLight.shadow.camera.left = -6;
    this.keyLight.shadow.camera.right = 6;
    this.keyLight.shadow.camera.top = 6;
    this.keyLight.shadow.camera.bottom = -6;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.02;

    this.fillLight = new THREE.DirectionalLight('#dce8ff', 0.7);
    this.rimLight = new THREE.DirectionalLight('#ffffff', 0.8);
    this.hemiLight = new THREE.HemisphereLight('#ffffff', '#333333', 0.4);

    this.lightRigGroup.add(this.keyLight, this.fillLight, this.rimLight, this.hemiLight);
    this.scene.add(this.lightRigGroup);

    this.applyPreset(this.state.preset, false);
    this.applyRendererAndBackground();
  }

  public getState(): LightingState {
    return { ...this.state };
  }

  public applyPreset(presetId: LightingPresetId, resetExposure = true): LightingState {
    const meta = LIGHTING_PRESETS[presetId];
    this.state.preset = presetId;
    this.state.customEnvName = null;
    // Clear stale GI Probe cubemap override when switching World presets!
    this.externalEnvOverride = null;
    if (resetExposure) {
      this.state.exposure = meta.defaultExposure;
      this.state.backgroundColor = meta.defaultBgColor;
    }

    // Release custom HDR/EXR if switching back to procedural preset or None
    if (this.customEnvRenderTarget) {
      this.customEnvRenderTarget.dispose();
      this.customEnvRenderTarget = null;
    }
    if (this.rawCustomEquirect) {
      this.rawCustomEquirect.dispose();
      this.rawCustomEquirect = null;
    }

    this.rebuildEnvironmentPmrem();

    this.keyLight.color.set(meta.keyColor);
    this.keyLight.position.set(...meta.keyPosition);
    this.fillLight.color.set(meta.fillColor);
    this.fillLight.position.set(...meta.fillPosition);
    this.rimLight.color.set(meta.rimColor);
    this.rimLight.position.set(...meta.rimPosition);
    this.hemiLight.color.set(meta.hemiSky);
    this.hemiLight.groundColor.set(meta.hemiGround);

    this.applyLightIntensities();
    this.applyEnvRotation();
    this.applyRendererAndBackground();

    return this.getState();
  }

  public async loadCustomEnvironment(file: File): Promise<LightingState> {
    const lower = file.name.toLowerCase();
    const url = URL.createObjectURL(file);

    try {
      let equirectTexture: THREE.DataTexture;
      if (lower.endsWith('.hdr')) {
        const loader = new RGBELoader();
        equirectTexture = await loader.loadAsync(url);
      } else if (lower.endsWith('.exr')) {
        const loader = new EXRLoader();
        equirectTexture = await loader.loadAsync(url);
      } else {
        throw new Error('Unsupported environment format. Please use .hdr or .exr');
      }

      equirectTexture.mapping = THREE.EquirectangularReflectionMapping;

      if (this.rawCustomEquirect) {
        this.rawCustomEquirect.dispose();
      }
      this.rawCustomEquirect = equirectTexture;
      this.state.customEnvName = file.name;
      // Clear stale GI override and mute hidden preset rig so custom HDRI lights the scene cleanly
      this.externalEnvOverride = null;
      this.state.presetRigEnabled = false;

      this.rebuildEnvironmentPmrem();
      this.applyLightIntensities();
      this.applyEnvRotation();
      this.applyRendererAndBackground();

      return this.getState();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public clearCustomEnvironment(): LightingState {
    return this.applyPreset(this.state.preset, false);
  }

  private shadowsForceDisabledByTier = false;
  private envIntensityMultiplierByTier = 1.0;

  public setTierLightingOverrides(shadowsDisabled: boolean, envMultiplier = 1.0): void {
    this.shadowsForceDisabledByTier = shadowsDisabled;
    this.envIntensityMultiplierByTier = envMultiplier;
    this.applyLightIntensities();
    this.applyRendererAndBackground();
  }

  public updateSettings(patch: Partial<LightingState>): LightingState {
    const gradeChanged =
      (patch.envSaturation !== undefined &&
        Math.abs(patch.envSaturation - this.state.envSaturation) > 0.001) ||
      (patch.envContrast !== undefined &&
        Math.abs(patch.envContrast - this.state.envContrast) > 0.001) ||
      (patch.envTint !== undefined && patch.envTint !== this.state.envTint);

    this.state = { ...this.state, ...patch };
    if (gradeChanged) {
      // Grading changes immediately show the freshly graded World IBL rather than stale GI cubemap
      this.externalEnvOverride = null;
      this.rebuildEnvironmentPmrem();
    }
    this.applyLightIntensities();
    this.applyEnvRotation();
    this.applyRendererAndBackground();
    return this.getState();
  }

  private getCurrentGrade(): EnvColorGrade {
    return {
      saturation: this.state.envSaturation ?? 1.0,
      contrast: this.state.envContrast ?? 1.0,
      tint: this.state.envTint ?? '#ffffff',
    };
  }

  private runHdrGradePass(sourceTex: THREE.Texture, grade: EnvColorGrade): THREE.Texture {
    const w = 1024;
    const h = 512;
    if (!this.gradeTarget) {
      this.gradeTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
      });
      this.gradeTarget.texture.mapping = THREE.EquirectangularReflectionMapping;
      this.gradeScene = new THREE.Scene();
      this.gradeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.gradeMaterial = new THREE.ShaderMaterial({
        vertexShader: HDR_GRADE_VERTEX,
        fragmentShader: HDR_GRADE_FRAGMENT,
        uniforms: {
          uEnvMap: { value: null },
          uSaturation: { value: 1.0 },
          uContrast: { value: 1.0 },
          uTint: { value: new THREE.Color('#ffffff') },
        },
        depthTest: false,
        depthWrite: false,
      });
      this.gradeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.gradeMaterial);
      this.gradeScene.add(this.gradeQuad);
    }

    this.gradeMaterial!.uniforms.uEnvMap.value = sourceTex;
    this.gradeMaterial!.uniforms.uSaturation.value = grade.saturation;
    this.gradeMaterial!.uniforms.uContrast.value = grade.contrast;
    (this.gradeMaterial!.uniforms.uTint.value as THREE.Color).set(grade.tint);

    const prevTarget = this.renderer.getRenderTarget();
    try {
      this.renderer.setRenderTarget(this.gradeTarget);
      this.renderer.clear(true, false, false);
      this.renderer.render(this.gradeScene!, this.gradeCamera!);
    } finally {
      this.renderer.setRenderTarget(prevTarget);
    }

    return this.gradeTarget.texture;
  }

  private rebuildEnvironmentPmrem(): void {
    const grade = this.getCurrentGrade();

    // Case 1: Custom uploaded .HDR / .EXR environment
    if (this.rawCustomEquirect) {
      const gradedSource = isNeutralGrade(grade)
        ? this.rawCustomEquirect
        : this.runHdrGradePass(this.rawCustomEquirect, grade);

      const nextRt = this.pmremGenerator.fromEquirectangular(gradedSource);
      if (this.customEnvRenderTarget) {
        this.customEnvRenderTarget.dispose();
      }
      this.customEnvRenderTarget = nextRt;
      this.activeEnvTexture = nextRt.texture;
      this.scene.environment = this.externalEnvOverride ?? this.activeEnvTexture;
      return;
    }

    // Case 2: None (Manual Lighting Only)
    if (this.state.preset === 'none') {
      this.activeEnvTexture = null;
      if (this.state.backgroundMode === 'environment') {
        this.state.backgroundMode = 'solid';
      }
      this.scene.environment = this.externalEnvOverride;
      return;
    }

    // Case 3: Built-in Procedural Studio Preset (cached if neutral, graded live if filtered!)
    if (isNeutralGrade(grade)) {
      let rt = this.presetCache.get(this.state.preset);
      if (!rt) {
        const envScene = buildProceduralEnvScene(this.state.preset, grade);
        rt = this.pmremGenerator.fromScene(envScene, 0.035);
        disposeEnvScene(envScene);
        this.presetCache.set(this.state.preset, rt);
      }
      this.activeEnvTexture = rt.texture;
    } else {
      const envScene = buildProceduralEnvScene(this.state.preset, grade);
      const nextGraded = this.pmremGenerator.fromScene(envScene, 0.035);
      disposeEnvScene(envScene);
      if (this.gradedPresetRenderTarget) {
        this.gradedPresetRenderTarget.dispose();
      }
      this.gradedPresetRenderTarget = nextGraded;
      this.activeEnvTexture = nextGraded.texture;
    }

    this.scene.environment = this.externalEnvOverride ?? this.activeEnvTexture;
  }

  public setBackgroundMode(mode: BackgroundMode): LightingState {
    return this.updateSettings({ backgroundMode: mode });
  }

  /**
   * Allows SceneBounceProbe to inject a dynamically captured studio PMREM cubemap
   * (e.g. reflecting custom lights, cyclorama, and bounce cards onto metal products).
   * Pass null to restore the standard World IBL preset (or null when preset === 'none').
   */
  public setExternalEnvironmentOverride(envTexture: THREE.Texture | null): void {
    this.externalEnvOverride = envTexture;
    this.scene.environment = this.externalEnvOverride ?? this.activeEnvTexture;
    this.applyLightIntensities();
    this.applyEnvRotation();
  }

  public getBaseEnvironmentTexture(): THREE.Texture | null {
    return this.activeEnvTexture;
  }

  public hasWorldEnvironment(): boolean {
    return this.state.preset !== 'none' || Boolean(this.rawCustomEquirect);
  }

  private applyLightIntensities(): void {
    const meta = LIGHTING_PRESETS[this.state.preset];
    const hasPresetLights = this.state.preset !== 'none' && this.state.presetRigEnabled;
    const scale = hasPresetLights ? this.state.lightIntensity : 0;
    const shadowsAllowed = this.state.shadowsEnabled && !this.shadowsForceDisabledByTier;
    this.lightRigGroup.visible = hasPresetLights;
    this.keyLight.intensity = meta.keyIntensity * scale;
    this.keyLight.castShadow = hasPresetLights && shadowsAllowed;
    this.fillLight.intensity = meta.fillIntensity * scale;
    this.rimLight.intensity = meta.rimIntensity * scale;
    this.hemiLight.intensity = meta.hemiIntensity * scale;
    const hasEnv = this.hasWorldEnvironment() || Boolean(this.externalEnvOverride);
    this.scene.environmentIntensity = hasEnv
      ? this.state.environmentIntensity * this.envIntensityMultiplierByTier
      : 0;
  }

  private applyEnvRotation(): void {
    const rad = THREE.MathUtils.degToRad(this.state.envRotation);
    // Avoid double-rotating world-space captured GI Probe cubemaps!
    this.scene.environmentRotation.set(0, this.externalEnvOverride ? 0 : rad, 0);
    this.scene.backgroundRotation.set(0, rad, 0);
    this.lightRigGroup.rotation.y = rad;
  }

  private applyRendererAndBackground(): void {
    this.renderer.shadowMap.enabled =
      this.state.shadowsEnabled && !this.shadowsForceDisabledByTier;
    this.renderer.toneMapping = TONE_MAPPING_MAP[this.state.toneMapping];
    this.renderer.toneMappingExposure = this.state.exposure;

    if (this.state.backgroundMode === 'transparent') {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else if (this.state.backgroundMode === 'solid' || !this.activeEnvTexture) {
      this.scene.background = new THREE.Color(this.state.backgroundColor);
      this.renderer.setClearColor(this.state.backgroundColor, 1);
    } else {
      this.scene.background = this.activeEnvTexture;
      this.scene.backgroundBlurriness = this.state.customEnvName ? 0.04 : 0.08;
      this.scene.backgroundIntensity = Math.max(0, this.state.environmentIntensity * 0.85);
      this.renderer.setClearColor(0x1d1d1d, 1);
    }
  }

  public dispose(): void {
    this.presetCache.forEach((rt) => rt.dispose());
    this.presetCache.clear();
    if (this.gradedPresetRenderTarget) {
      this.gradedPresetRenderTarget.dispose();
      this.gradedPresetRenderTarget = null;
    }
    if (this.customEnvRenderTarget) {
      this.customEnvRenderTarget.dispose();
      this.customEnvRenderTarget = null;
    }
    if (this.rawCustomEquirect) {
      this.rawCustomEquirect.dispose();
      this.rawCustomEquirect = null;
    }
    if (this.gradeTarget) {
      this.gradeTarget.dispose();
      this.gradeTarget = null;
    }
    if (this.gradeMaterial) {
      this.gradeMaterial.dispose();
      this.gradeMaterial = null;
    }
    if (this.gradeQuad) {
      this.gradeQuad.geometry.dispose();
      this.gradeQuad = null;
    }
    this.pmremGenerator.dispose();
    this.scene.remove(this.lightRigGroup);
  }
}
