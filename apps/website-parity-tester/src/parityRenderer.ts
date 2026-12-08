import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

export interface ExportedSceneConfig {
  schemaVersion?: string;
  asset?: string;
  renderer?: {
    toneMapping?: string;
    toneMappingExposure?: number;
    shadowsEnabled?: boolean;
  };
  lighting?: {
    preset?: string;
    presetRigEnabled?: boolean;
    environmentIntensity?: number;
    lightIntensity?: number;
    envRotation?: number;
    envSaturation?: number;
    envContrast?: number;
    envTint?: string;
    backgroundMode?: 'environment' | 'solid' | 'transparent';
    backgroundColor?: string;
  };
  studioShading?: {
    contactShadow?: boolean;
    contactShadowOpacity?: number;
    contactShadowFile?: string | null;
    contactShadowFootprint?: { width: number; depth: number; y: number } | null;
  };
  sceneLights?: Array<{
    name?: string;
    kind: 'sun' | 'area' | 'spot' | 'point';
    enabled?: boolean;
    color?: string;
    intensity?: number;
    position?: [number, number, number];
    rotationDeg?: [number, number, number];
    castShadow?: boolean;
    shadowMapSize?: number;
    shadowBias?: number;
    shadowRadius?: number;
    shadowFrustum?: number;
    width?: number;
    height?: number;
    angleDeg?: number;
    penumbra?: number;
    distance?: number;
    decay?: number;
  }>;
  camera?: {
    projection?: 'perspective' | 'orthographic';
    fov?: number;
    position?: [number, number, number];
    target?: [number, number, number];
  };
  tiers?: {
    high?: string;
    mid?: string;
    low?: string;
  };
}

export interface ParityTelemetry {
  assetName: string;
  tierLabel: string;
  meshes: number;
  triangles: number;
  drawCalls: number;
  materials: number;
  glassMaterials: number;
  reconstructedLights: number;
  hasContactShadow: boolean;
  toneMapping: string;
  exposure: number;
  envPreset: string;
  fps: number;
  loadTimeMs: number;
  animations: string[];
}

const TONE_MAP: Record<string, THREE.ToneMapping> = {
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Cineon: THREE.CineonToneMapping,
  Linear: THREE.LinearToneMapping,
};

function applyLinearGrade(baseHex: string, intensity: number, sat = 1, contrast = 1, tintHex = '#ffffff'): THREE.Color {
  const c = new THREE.Color(baseHex).multiplyScalar(intensity);
  const tint = new THREE.Color(tintHex);
  const luma = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  let r = Math.max(0, THREE.MathUtils.lerp(luma, c.r, sat));
  let g = Math.max(0, THREE.MathUtils.lerp(luma, c.g, sat));
  let b = Math.max(0, THREE.MathUtils.lerp(luma, c.b, sat));
  if (Math.abs(contrast - 1) > 0.005) {
    r = Math.pow(Math.max(r / 0.18, 0), contrast) * 0.18;
    g = Math.pow(Math.max(g / 0.18, 0), contrast) * 0.18;
    b = Math.pow(Math.max(b / 0.18, 0), contrast) * 0.18;
  }
  return c.setRGB(r * tint.r, g * tint.g, b * tint.b);
}

function buildProceduralStudioEnv(
  pmrem: THREE.PMREMGenerator,
  preset: string,
  sat = 1,
  contrast = 1,
  tint = '#ffffff',
): THREE.WebGLRenderTarget | null {
  if (preset === 'none') return null;

  const envScene = new THREE.Scene();
  const addPanel = (
    color: string,
    intensity: number,
    pos: [number, number, number],
    scale: [number, number],
  ) => {
    const geo = new THREE.PlaneGeometry(scale[0], scale[1]);
    const mat = new THREE.MeshBasicMaterial({
      color: applyLinearGrade(color, intensity, sat, contrast, tint),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  const bgMap: Record<string, string> = {
    'studio-soft': '#24272d',
    'studio-high-contrast': '#0c0d10',
    outdoor: '#6ea8e8',
    neutral: '#585858',
    'dark-studio': '#0a0b0e',
  };
  envScene.background = applyLinearGrade(bgMap[preset] ?? '#24272d', 1.0, sat, contrast, tint);

  if (preset === 'outdoor') {
    addPanel('#fff5df', 6.5, [10, 12, 8], [5, 5]);
    addPanel('#9fd0ff', 2.4, [-10, 8, -4], [14, 8]);
    addPanel('#786a58', 0.9, [0, -8, 0], [22, 22]);
  } else if (preset === 'studio-high-contrast') {
    addPanel('#ffffff', 8.0, [8, 9, 4], [4, 9]);
    addPanel('#d6e6ff', 5.5, [-7, 6, -6], [3, 8]);
    addPanel('#ffffff', 3.2, [0, 10, 0], [6, 2.5]);
  } else if (preset === 'dark-studio') {
    addPanel('#ffe0bc', 4.8, [8, 6, 4], [3.5, 6]);
    addPanel('#6098db', 3.4, [-8, 5, -3], [4, 7]);
    addPanel('#ffaa55', 5.2, [4, 5, -8], [3, 6]);
  } else {
    // Broad photographic studio light-tent wrap for realistic metallic sheen & shelf separation
    addPanel('#ffffff', 4.6, [7, 8, 6], [10, 7]);
    addPanel('#e4eeff', 3.2, [-8, 5, 5], [11, 7]);
    addPanel('#ffffff', 3.8, [0, 10, 0], [14, 10]);
    addPanel('#dce3ee', 2.4, [0, 4, 11], [14, 7]);
    addPanel('#c8d2e0', 1.8, [0, 4, -11], [14, 7]);
    addPanel('#525864', 1.1, [0, -7, 0], [20, 20]);
  }

  const rt = pmrem.fromScene(envScene, 0.035);
  envScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return rt;
}

export class ParityViewerEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly loader: GLTFLoader;
  private readonly dracoLoader: DRACOLoader;
  private readonly ktx2Loader: KTX2Loader;
  private readonly lightsGroup = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;

  private modelRoot: THREE.Group | null = null;
  private contactShadowMesh: THREE.Mesh | null = null;
  private contactShadowTex: THREE.Texture | null = null;
  private envRt: THREE.WebGLRenderTarget | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private activeAction: THREE.AnimationAction | null = null;
  private isPlaying = false;

  private lastConfig: ExportedSceneConfig | null = null;
  private rafId: number | null = null;
  private lastTime = performance.now();
  private frameCounter = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private onTelemetry: ((t: ParityTelemetry) => void) | null = null;

  private telemetryState: ParityTelemetry = {
    assetName: 'No model loaded',
    tierLabel: '—',
    meshes: 0,
    triangles: 0,
    drawCalls: 0,
    materials: 0,
    glassMaterials: 0,
    reconstructedLights: 0,
    hasContactShadow: false,
    toneMapping: 'ACESFilmic',
    exposure: 1.0,
    envPreset: 'studio-soft',
    fps: 60,
    loadTimeMs: 0,
    animations: [],
  };

  constructor(container: HTMLElement, onTelemetry?: (t: ParityTelemetry) => void) {
    this.onTelemetry = onTelemetry ?? null;
    try {
      RectAreaLightUniformsLib.init();
    } catch {
      // ignore in headless fallback
    }

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.01, 500);
    this.camera.position.set(2.8, 2.0, 3.6);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();

    this.loader = new GLTFLoader();
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/decoders/draco/');
    this.loader.setDRACOLoader(this.dracoLoader);

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath('/decoders/basis/');
    this.ktx2Loader.detectSupport(this.renderer);
    this.loader.setKTX2Loader(this.ktx2Loader);
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    this.scene.add(this.lightsGroup);
    this.applySceneConfig(null);

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const rw = Math.max(Math.floor(entry.contentRect.width), 1);
      const rh = Math.max(Math.floor(entry.contentRect.height), 1);
      this.camera.aspect = rw / rh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(rw, rh, false);
    });
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  public applySceneConfig(config: ExportedSceneConfig | null): void {
    this.lastConfig = config;
    const toneName = config?.renderer?.toneMapping ?? 'ACESFilmic';
    this.renderer.toneMapping = TONE_MAP[toneName] ?? THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = config?.renderer?.toneMappingExposure ?? 1.0;
    this.renderer.shadowMap.enabled = config?.renderer?.shadowsEnabled ?? true;

    const lighting = config?.lighting;
    const preset = lighting?.preset ?? 'studio-soft';

    if (this.envRt) {
      this.envRt.dispose();
      this.envRt = null;
    }
    this.envRt = buildProceduralStudioEnv(
      this.pmrem,
      preset,
      lighting?.envSaturation ?? 1.0,
      lighting?.envContrast ?? 1.0,
      lighting?.envTint ?? '#ffffff',
    );
    this.scene.environment = this.envRt ? this.envRt.texture : null;
    this.scene.environmentIntensity =
      preset === 'none' ? 0 : (lighting?.environmentIntensity ?? 1.0);
    const rotRad = THREE.MathUtils.degToRad(lighting?.envRotation ?? 0);
    this.scene.environmentRotation.set(0, rotRad, 0);
    this.scene.backgroundRotation.set(0, rotRad, 0);

    const bgMode = lighting?.backgroundMode ?? (preset === 'none' ? 'solid' : 'environment');
    const bgColor = lighting?.backgroundColor ?? '#1b1d22';
    if (bgMode === 'transparent') {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else if (bgMode === 'solid' || !this.envRt) {
      this.scene.background = new THREE.Color(bgColor);
      this.renderer.setClearColor(bgColor, 1);
    } else {
      this.scene.background = this.envRt.texture;
      this.scene.backgroundBlurriness = 0.08;
      this.scene.backgroundIntensity = Math.max(0, (lighting?.environmentIntensity ?? 1.0) * 0.85);
    }

    // Reconstruct authored lights + optional preset fill rig
    this.lightsGroup.clear();
    let lightCount = 0;

    if (preset !== 'none' && lighting?.presetRigEnabled !== false) {
      const rigScale = lighting?.lightIntensity ?? 1.0;
      const key = new THREE.DirectionalLight('#fff8ef', 1.4 * rigScale);
      key.position.set(5, 7, 5);
      key.castShadow = this.renderer.shadowMap.enabled;
      key.shadow.mapSize.set(1024, 1024);
      const hemi = new THREE.HemisphereLight('#eef3ff', '#3a3d42', 0.45 * rigScale);
      this.lightsGroup.add(key, hemi);
    }

    for (const l of config?.sceneLights ?? []) {
      if (l.enabled === false) continue;
      const col = new THREE.Color(l.color ?? '#ffffff');
      const pos = l.position ?? [4, 6, 4];
      const rot = l.rotationDeg ?? [0, 0, 0];

      if (l.kind === 'sun') {
        const sun = new THREE.DirectionalLight(col, l.intensity ?? 2.4);
        sun.position.set(...pos);
        sun.add(sun.target);
        sun.target.position.set(0, 0, -4);
        sun.rotation.set(
          THREE.MathUtils.degToRad(rot[0]),
          THREE.MathUtils.degToRad(rot[1]),
          THREE.MathUtils.degToRad(rot[2]),
        );
        sun.castShadow = Boolean(l.castShadow);
        const sz = l.shadowMapSize ?? 1024;
        sun.shadow.mapSize.set(sz, sz);
        const f = l.shadowFrustum ?? 6;
        sun.shadow.camera.left = -f;
        sun.shadow.camera.right = f;
        sun.shadow.camera.top = f;
        sun.shadow.camera.bottom = -f;
        sun.shadow.bias = l.shadowBias ?? -0.0004;
        sun.shadow.radius = l.shadowRadius ?? 3;
        this.lightsGroup.add(sun);
        lightCount++;
      } else if (l.kind === 'area') {
        const area = new THREE.RectAreaLight(col, l.intensity ?? 5, l.width ?? 3, l.height ?? 2);
        area.position.set(...pos);
        area.rotation.set(
          THREE.MathUtils.degToRad(rot[0]),
          THREE.MathUtils.degToRad(rot[1]),
          THREE.MathUtils.degToRad(rot[2]),
        );
        this.lightsGroup.add(area);
        lightCount++;
      } else if (l.kind === 'spot') {
        const spot = new THREE.SpotLight(
          col,
          l.intensity ?? 18,
          l.distance ?? 22,
          THREE.MathUtils.degToRad(l.angleDeg ?? 35),
          l.penumbra ?? 0.35,
          l.decay ?? 2,
        );
        spot.position.set(...pos);
        spot.add(spot.target);
        spot.target.position.set(0, 0, -4);
        spot.rotation.set(
          THREE.MathUtils.degToRad(rot[0]),
          THREE.MathUtils.degToRad(rot[1]),
          THREE.MathUtils.degToRad(rot[2]),
        );
        spot.castShadow = Boolean(l.castShadow);
        this.lightsGroup.add(spot);
        lightCount++;
      } else if (l.kind === 'point') {
        const pt = new THREE.PointLight(col, l.intensity ?? 12, l.distance ?? 16, l.decay ?? 2);
        pt.position.set(...pos);
        pt.castShadow = Boolean(l.castShadow);
        this.lightsGroup.add(pt);
        lightCount++;
      }
    }

    if (config?.camera) {
      if (config.camera.fov) {
        this.camera.fov = config.camera.fov;
        this.camera.updateProjectionMatrix();
      }
      if (config.camera.position) {
        this.camera.position.set(...config.camera.position);
      }
      if (config.camera.target) {
        this.controls.target.set(...config.camera.target);
      }
      this.controls.update();
    }

    this.telemetryState = {
      ...this.telemetryState,
      reconstructedLights: lightCount,
      toneMapping: toneName,
      exposure: this.renderer.toneMappingExposure,
      envPreset: preset,
    };
    this.emitTelemetry();
  }

  public async loadCustomHdr(file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    try {
      const lower = file.name.toLowerCase();
      const tex = lower.endsWith('.exr')
        ? await new EXRLoader().loadAsync(url)
        : await new RGBELoader().loadAsync(url);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      if (this.envRt) this.envRt.dispose();
      this.envRt = this.pmrem.fromEquirectangular(tex);
      tex.dispose();
      this.scene.environment = this.envRt.texture;
      this.scene.environmentIntensity = this.lastConfig?.lighting?.environmentIntensity ?? 1.0;
      if (this.lastConfig?.lighting?.backgroundMode !== 'solid') {
        this.scene.background = this.envRt.texture;
      }
      this.telemetryState.envPreset = file.name;
      this.emitTelemetry();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public async loadContactShadowPng(bytes: Uint8Array): Promise<void> {
    if (this.contactShadowMesh) {
      this.scene.remove(this.contactShadowMesh);
      this.contactShadowMesh.geometry.dispose();
      (this.contactShadowMesh.material as THREE.Material).dispose();
      this.contactShadowMesh = null;
    }
    if (this.contactShadowTex) {
      this.contactShadowTex.dispose();
      this.contactShadowTex = null;
    }

    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    try {
      const tex = await new THREE.TextureLoader().loadAsync(url);
      this.contactShadowTex = tex;
      const fp = this.lastConfig?.studioShading?.contactShadowFootprint ?? {
        width: 3,
        depth: 3,
        y: 0,
      };
      const geo = new THREE.PlaneGeometry(fp.width, fp.depth);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: this.lastConfig?.studioShading?.contactShadowOpacity ?? 0.62,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, fp.y + 0.001, 0);
      this.contactShadowMesh = mesh;
      this.scene.add(mesh);
      this.telemetryState.hasContactShadow = true;
      this.emitTelemetry();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public async loadGlbBytes(
    bytes: Uint8Array,
    assetName: string,
    tierLabel: string,
  ): Promise<ParityTelemetry> {
    const start = performance.now();
    if (this.modelRoot) {
      this.scene.remove(this.modelRoot);
      this.modelRoot.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      this.modelRoot = null;
    }
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.clips = [];
    this.activeAction = null;
    this.isPlaying = false;

    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const gltf = await this.loader.parseAsync(buffer, '');
    const root = gltf.scene;
    this.modelRoot = root;
    this.scene.add(root);

    let meshes = 0;
    let triangles = 0;
    const matSet = new Set<THREE.Material>();
    const glassSet = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshes++;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const geo = obj.geometry;
        if (geo) {
          triangles += geo.index
            ? Math.floor(geo.index.count / 3)
            : Math.floor((geo.getAttribute('position')?.count ?? 0) / 3);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          matSet.add(m);
          const phys = m as THREE.MeshPhysicalMaterial;
          if (
            (phys.isMeshPhysicalMaterial && phys.transmission > 0.01) ||
            m.transparent ||
            m.opacity < 0.99
          ) {
            glassSet.add(m);
          }
        }
      }
    });

    if (gltf.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(root);
      this.clips = gltf.animations;
    }

    // Center contact shadow beneath model if present & no explicit camera
    const box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) {
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      if (this.contactShadowMesh) {
        this.contactShadowMesh.position.set(center.x, box.min.y + 0.001, center.z);
      }
      if (!this.lastConfig?.camera?.position) {
        this.frameModel();
      }
    }

    this.telemetryState = {
      ...this.telemetryState,
      assetName,
      tierLabel,
      meshes,
      triangles,
      materials: matSet.size,
      glassMaterials: glassSet.size,
      loadTimeMs: Math.round(performance.now() - start),
      animations: this.clips.map((c, idx) => c.name || `Clip_${idx + 1}`),
    };
    this.emitTelemetry();
    return { ...this.telemetryState };
  }

  public frameModel(): void {
    if (!this.modelRoot) return;
    const box = new THREE.Box3().setFromObject(this.modelRoot);
    if (box.isEmpty()) return;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.2);
    const dist = (maxDim / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))) * 1.65;
    this.camera.position.set(center.x + dist * 0.62, center.y + dist * 0.42, center.z + dist * 0.68);
    this.controls.target.copy(center);
    this.controls.update();
  }

  public setBackgroundOverride(mode: 'config' | 'solid' | 'transparent'): void {
    if (mode === 'config') {
      this.applySceneConfig(this.lastConfig);
    } else if (mode === 'transparent') {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
    } else {
      const col = this.lastConfig?.lighting?.backgroundColor ?? '#1b1d22';
      this.scene.background = new THREE.Color(col);
      this.renderer.setClearColor(col, 1);
    }
  }

  public selectAnimation(index: number): void {
    if (!this.mixer) return;
    this.mixer.stopAllAction();
    this.activeAction = null;
    if (index < 0) {
      // All clips simultaneously (Master)
      for (const clip of this.clips) {
        const act = this.mixer.clipAction(clip);
        act.play();
        act.paused = !this.isPlaying;
      }
      return;
    }
    const clip = this.clips[index];
    if (clip) {
      this.activeAction = this.mixer.clipAction(clip);
      this.activeAction.play();
      this.activeAction.paused = !this.isPlaying;
    }
  }

  public togglePlay(): boolean {
    this.isPlaying = !this.isPlaying;
    if (this.mixer && this.clips.length > 0 && !this.activeAction) {
      this.selectAnimation(-1);
    }
    if (this.mixer) {
      this.mixer.timeScale = this.isPlaying ? 1 : 0;
      for (const clip of this.clips) {
        const act = this.mixer.existingAction(clip);
        if (act) act.paused = !this.isPlaying;
      }
    }
    return this.isPlaying;
  }

  public getTelemetry(): ParityTelemetry {
    return { ...this.telemetryState };
  }

  private emitTelemetry(): void {
    this.onTelemetry?.({ ...this.telemetryState });
  }

  private startLoop(): void {
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min((now - this.lastTime) / 1000, 0.1);
      this.lastTime = now;

      this.controls.update();
      if (this.mixer && this.isPlaying) {
        this.mixer.update(dt);
      }

      this.renderer.render(this.scene, this.camera);

      this.frameCounter++;
      this.fpsAccum += dt;
      if (this.fpsAccum >= 0.45) {
        this.currentFps = Math.round(this.frameCounter / this.fpsAccum);
        this.frameCounter = 0;
        this.fpsAccum = 0;
        this.telemetryState.fps = this.currentFps;
        this.telemetryState.drawCalls = this.renderer.info.render.calls;
        this.emitTelemetry();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.envRt?.dispose();
    this.contactShadowTex?.dispose();
    this.pmrem.dispose();
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
