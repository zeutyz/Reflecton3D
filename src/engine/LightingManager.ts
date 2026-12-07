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

function addLightPanel(
  envScene: THREE.Scene,
  color: string,
  intensity: number,
  size: [number, number],
  position: [number, number, number],
  lookAt: [number, number, number] = [0, 0, 0],
): void {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(intensity),
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), mat);
  mesh.position.set(...position);
  mesh.lookAt(...lookAt);
  envScene.add(mesh);
}

function buildProceduralEnvScene(preset: LightingPresetId): THREE.Scene {
  const envScene = new THREE.Scene();

  // Base enclosing studio sphere
  const sphereGeo = new THREE.SphereGeometry(28, 32, 20);
  let domeMat: THREE.Material;

  if (preset === 'outdoor') {
    // Gradient sky + horizon + ground canvas
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, '#1e5cb3');
      grad.addColorStop(0.38, '#7ab4f0');
      grad.addColorStop(0.5, '#e8f1fb');
      grad.addColorStop(0.54, '#7d7367');
      grad.addColorStop(1.0, '#3a342c');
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
      color: new THREE.Color(domeColors[key]),
      side: THREE.BackSide,
    });
  }

  envScene.add(new THREE.Mesh(sphereGeo, domeMat));

  if (preset === 'studio-soft') {
    addLightPanel(envScene, '#ffffff', 3.4, [16, 12], [0, 14, 0]);
    addLightPanel(envScene, '#fff5e6', 2.8, [12, 9], [12, 6, 8]);
    addLightPanel(envScene, '#d8e8ff', 2.0, [12, 9], [-12, 5, 6]);
    addLightPanel(envScene, '#ffffff', 2.4, [14, 6], [0, 7, -13]);
    addLightPanel(envScene, '#686d78', 0.85, [22, 22], [0, -10, 0]);
  } else if (preset === 'studio-high-contrast') {
    // High-intensity slim softbox strips ideal for glass caustics & metallic edge highlights
    addLightPanel(envScene, '#ffffff', 9.0, [2.8, 16], [11, 7, 5]);
    addLightPanel(envScene, '#e3efff', 7.5, [2.2, 14], [-10, 8, -7]);
    addLightPanel(envScene, '#ffffff', 6.0, [16, 2.2], [0, 14, 2]);
    addLightPanel(envScene, '#c2d8ff', 2.6, [6, 3], [-12, 2, 10]);
  } else if (preset === 'outdoor') {
    // Sun disc + broad bright cloud panels
    const sunMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff4d6').multiplyScalar(14.0),
    });
    const sun = new THREE.Mesh(new THREE.SphereGeometry(2.1, 20, 20), sunMat);
    sun.position.set(14, 16, 10);
    envScene.add(sun);
    addLightPanel(envScene, '#d9ecff', 1.8, [18, 10], [-12, 10, -8]);
  } else if (preset === 'neutral') {
    addLightPanel(envScene, '#ffffff', 2.2, [16, 16], [0, 14, 0]);
    addLightPanel(envScene, '#ffffff', 1.8, [14, 10], [14, 4, 8]);
    addLightPanel(envScene, '#ffffff', 1.6, [14, 10], [-14, 4, 8]);
    addLightPanel(envScene, '#ffffff', 1.6, [14, 10], [0, 5, -14]);
    addLightPanel(envScene, '#969696', 0.9, [20, 20], [0, -10, 0]);
  } else if (preset === 'dark-studio') {
    addLightPanel(envScene, '#ffbe7d', 6.5, [2.5, 13], [11, 5, -8]);
    addLightPanel(envScene, '#6baeff', 5.8, [2.5, 13], [-12, 6, -4]);
    addLightPanel(envScene, '#ffffff', 3.6, [12, 2.0], [0, 14, 4]);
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
  private customEnvRenderTarget: THREE.WebGLRenderTarget | null = null;
  private activeEnvTexture: THREE.Texture | null = null;
  private externalEnvOverride: THREE.Texture | null = null;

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
    if (resetExposure) {
      this.state.exposure = meta.defaultExposure;
      this.state.backgroundColor = meta.defaultBgColor;
    }

    // Release custom HDR/EXR if switching back to procedural preset or None
    if (this.customEnvRenderTarget) {
      this.customEnvRenderTarget.dispose();
      this.customEnvRenderTarget = null;
    }

    if (presetId === 'none') {
      // Completely disable World IBL so user can light 100% manually on a solid/transparent backdrop
      this.activeEnvTexture = null;
      if (this.state.backgroundMode === 'environment') {
        this.state.backgroundMode = 'solid';
      }
      this.scene.environment = this.externalEnvOverride;
    } else {
      // Build & cache PMREM environment texture for instant switching
      let rt = this.presetCache.get(presetId);
      if (!rt) {
        const envScene = buildProceduralEnvScene(presetId);
        rt = this.pmremGenerator.fromScene(envScene, 0.035);
        disposeEnvScene(envScene);
        this.presetCache.set(presetId, rt);
      }

      this.activeEnvTexture = rt.texture;
      this.scene.environment = this.externalEnvOverride ?? this.activeEnvTexture;
    }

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
      const nextRt = this.pmremGenerator.fromEquirectangular(equirectTexture);
      equirectTexture.dispose();

      if (this.customEnvRenderTarget) {
        this.customEnvRenderTarget.dispose();
      }
      this.customEnvRenderTarget = nextRt;
      this.activeEnvTexture = nextRt.texture;
      this.scene.environment = this.externalEnvOverride ?? this.activeEnvTexture;
      this.state.customEnvName = file.name;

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

  public updateSettings(patch: Partial<LightingState>): LightingState {
    this.state = { ...this.state, ...patch };
    this.applyLightIntensities();
    this.applyEnvRotation();
    this.applyRendererAndBackground();
    return this.getState();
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
  }

  public getBaseEnvironmentTexture(): THREE.Texture | null {
    return this.activeEnvTexture;
  }

  private applyLightIntensities(): void {
    const meta = LIGHTING_PRESETS[this.state.preset];
    const hasPresetLights = this.state.preset !== 'none' && this.state.presetRigEnabled;
    const scale = hasPresetLights ? this.state.lightIntensity : 0;
    this.lightRigGroup.visible = hasPresetLights;
    this.keyLight.intensity = meta.keyIntensity * scale;
    this.keyLight.castShadow = hasPresetLights && this.state.shadowsEnabled;
    this.fillLight.intensity = meta.fillIntensity * scale;
    this.rimLight.intensity = meta.rimIntensity * scale;
    this.hemiLight.intensity = meta.hemiIntensity * scale;
    this.scene.environmentIntensity =
      this.state.preset === 'none' && !this.externalEnvOverride ? 0 : this.state.environmentIntensity;
  }

  private applyEnvRotation(): void {
    const rad = THREE.MathUtils.degToRad(this.state.envRotation);
    this.scene.environmentRotation.set(0, rad, 0);
    this.scene.backgroundRotation.set(0, rad, 0);
    this.lightRigGroup.rotation.y = rad;
  }

  private applyRendererAndBackground(): void {
    this.renderer.shadowMap.enabled = this.state.shadowsEnabled;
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
      this.scene.backgroundIntensity = Math.max(0.25, this.state.environmentIntensity * 0.85);
      this.renderer.setClearColor(0x1d1d1d, 1);
    }
  }

  public dispose(): void {
    this.presetCache.forEach((rt) => rt.dispose());
    this.presetCache.clear();
    if (this.customEnvRenderTarget) {
      this.customEnvRenderTarget.dispose();
      this.customEnvRenderTarget = null;
    }
    this.pmremGenerator.dispose();
    this.scene.remove(this.lightRigGroup);
  }
}
