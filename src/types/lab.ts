export type LightingPresetId =
  | 'none'
  | 'studio-soft'
  | 'studio-high-contrast'
  | 'outdoor'
  | 'neutral'
  | 'dark-studio';

export type ToneMappingMode =
  | 'ACESFilmic'
  | 'AgX'
  | 'Neutral'
  | 'Reinhard'
  | 'Cineon'
  | 'Linear';

export type BackgroundMode = 'environment' | 'solid' | 'transparent';

export type RenderTier = 'studio-ultra' | 'standard-web' | 'basic-web';

export interface RenderQualityState {
  tier: RenderTier;
  bloomEnabled: boolean;
  bloomStrength: number; // 0..1.5
  bloomThreshold: number; // 0.2..2.0
  bloomRadius: number; // 0..1.2
  contactShadow: boolean;
  contactShadowOpacity: number; // 0..1
  contactShadowBlur: number; // 0.5..5
  contactShadowDepth: number; // 0.3..4
  gtaoEnabled: boolean;
  gtaoIntensity: number; // 0..2
  gtaoRadius: number; // 0.08..1.2
  bounceProbeEnabled: boolean;
  bounceIntensity: number; // 0..2.5
  transmissionResolutionScale: number; // 0.25..1.0
}

export type ShadingMode = 'rendered' | 'solid' | 'wireframe';

export type NavigationMode = 'blender' | 'orbit';

export type CameraProjection = 'perspective' | 'orthographic';

export type CameraViewPreset = 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom' | 'iso';

export type LoopMode = 'repeat' | 'once' | 'pingpong';

export type PropertiesTabId =
  | 'lights'
  | 'world'
  | 'gi'
  | 'material'
  | 'object'
  | 'mesh'
  | 'animation'
  | 'camera'
  | 'diagnostics';

export interface GIProbeVolumeState {
  active: boolean;
  visible: boolean;
  density: [number, number, number];
  margin: number;
  bounces: number;
  bounceIntensity: number;
  probeCount: number;
  isBaked: boolean;
  boundsCenter: [number, number, number];
  boundsSize: [number, number, number];
}

export type SceneBakeMode = 'ao-only' | 'hybrid-pbr' | 'full-unlit';

export interface BakeLogEntry {
  id: string;
  time: string;
  level: 'info' | 'warn' | 'error' | 'success';
  meshName?: string;
  message: string;
}

export interface SceneBakeState {
  isBaked: boolean;
  useBakedMaterials: boolean;
  isBaking: boolean;
  progressPercent: number;
  currentStep: string;
  mode: SceneBakeMode;
  resolution: BakeResolution;
  preserveGlass: boolean;
  bakedMeshCount: number;
  skippedGlassCount: number;
  repackedUvCount: number;
  failedMeshCount: number;
  lastDurationMs: number | null;
  lastError: string | null;
  logs: BakeLogEntry[];
}

export type SceneLightKind = 'sun' | 'area' | 'spot' | 'point';

export type ScenePrimitiveKind =
  | 'plane'
  | 'studio-floor'
  | 'cyclorama'
  | 'pedestal'
  | 'bounce-card'
  | 'cube'
  | 'sphere'
  | 'cylinder';

export type TransformMode = 'off' | 'translate' | 'rotate' | 'scale';

export type TransformSpace = 'global' | 'local' | 'normal';

export type LightBeamLength = 'off' | 'short' | 'medium' | 'long';

export type ModalAxisConstraint = 'none' | 'x' | 'y' | 'z' | 'yz' | 'xz' | 'xy';

export interface ModalTransformState {
  active: boolean;
  mode: 'translate' | 'rotate' | 'scale';
  axisLock: ModalAxisConstraint;
  orientation: TransformSpace;
  numericInput: string;
  readout: string;
}

export interface TransformSnapshot {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
}

export interface SceneLightInfo {
  uuid: string;
  name: string;
  kind: SceneLightKind;
  enabled: boolean;
  color: string; // #rrggbb
  kelvin: number; // 1800..12000
  useKelvin: boolean;
  intensity: number;
  castShadow: boolean;
  supportsShadow: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  shadowBias: number;
  shadowRadius: number;
  shadowFrustum: number; // Sun ortho shadow half-size
  width: number; // Area light width
  height: number; // Area light height
  angleDeg: number; // Spot cone angle in degrees
  penumbra: number; // Spot penumbra 0..1
  distance: number; // Point/Spot attenuation distance
  decay: number; // Point/Spot physical decay
  position: [number, number, number];
  rotationDeg: [number, number, number];
}

export interface ScenePrimitiveInfo {
  uuid: string;
  name: string;
  kind: ScenePrimitiveKind;
  visible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  color: string;
  roughness: number;
  metalness: number;
}

export type InteractionMode = 'object' | 'edit';

export type EditSelectionMode = 'vertex' | 'face';

export interface EditModeState {
  active: boolean;
  meshUuid: string | null;
  meshName: string | null;
  selectionMode: EditSelectionMode;
  boxSelectActive: boolean;
  totalVertices: number;
  totalFaces: number;
  selectedVertexCount: number;
  selectedFaceCount: number;
  assignableFaceCount: number;
}

export type MeshNormalsMode = 'original' | 'flat' | 'smooth' | 'auto-smooth';

export type BakeResolution = 512 | 1024 | 2048;

export type BakeTargetMode = 'unlit-basic' | 'lit-hybrid';

export interface MeshDataInfo {
  uuid: string;
  name: string;
  vertices: number;
  triangles: number;
  materialSlotCount: number;
  hasUv: boolean;
  normalsMode: MeshNormalsMode;
  autoSmoothAngle: number;
  hasBakedTexture: boolean;
  bakedPreviewDataUrl: string | null;
}

export type SceneNodeKind =
  | 'Scene'
  | 'Group'
  | 'Mesh'
  | 'SkinnedMesh'
  | 'Bone'
  | 'Light'
  | 'Camera'
  | 'Object3D';

export interface SceneNodeInfo {
  uuid: string;
  name: string;
  kind: SceneNodeKind;
  visible: boolean;
  materialUuids: string[];
  hasModifiedMaterial: boolean;
  children: SceneNodeInfo[];
}

export interface MaterialEditableValues {
  baseColor: string; // #rrggbb sRGB
  metalness: number; // 0..1
  roughness: number; // 0..1
  normalScale: number; // 0..3
  emissive: string; // #rrggbb sRGB
  emissiveIntensity: number; // 0..5
  opacity: number; // 0..1
  envMapIntensity: number; // 0..4
  doubleSided: boolean; // DoubleSide vs FrontSide (crucial for thin glass)
  // Physical Glass & Optical Volume
  transmission: number; // 0..1
  ior: number; // 1.0..2.333
  thickness: number; // 0..5
  attenuationColor: string; // #rrggbb
  attenuationDistance: number; // 0.05..10
  dispersion: number; // 0..5 (chromatic aberration)
  // Specular & Reflections
  specularIntensity: number; // 0..2
  specularColor: string; // #rrggbb
  reflectivity: number; // 0..1
  // Glossy Clearcoat
  clearcoat: number; // 0..1
  clearcoatRoughness: number; // 0..1
  // Translucent / Fabric Sheen
  sheen: number; // 0..1
  sheenRoughness: number; // 0..1
  sheenColor: string; // #rrggbb
  // Iridescence & Brushed Anisotropy
  iridescence: number; // 0..1
  iridescenceIOR: number; // 1.0..2.333
  iridescenceThickness: number; // 100..800 nm
  anisotropy: number; // 0..1
  anisotropyRotation: number; // 0..6.283 rad
}

export interface MaterialInfo {
  uuid: string;
  name: string;
  type: string;
  isPhysical: boolean;
  isBaked?: boolean;
  isGlass?: boolean;
  wasUpgradedToPhysical: boolean;
  hasNormalMap: boolean;
  hasColorMap: boolean;
  hasRoughnessMap: boolean;
  hasMetalnessMap: boolean;
  hasEmissiveMap: boolean;
  meshUuids: string[];
  values: MaterialEditableValues;
  originalValues: MaterialEditableValues;
  modifiedKeys: (keyof MaterialEditableValues)[];
}

export interface MaterialDiffEntry {
  materialName: string;
  materialType: string;
  upgradedToPhysical: boolean;
  changes: Record<
    string,
    { original: string | number | boolean; current: string | number | boolean }
  >;
}

export interface LightingState {
  preset: LightingPresetId;
  customEnvName: string | null;
  presetRigEnabled: boolean;
  shadowsEnabled: boolean;
  environmentIntensity: number; // 0..3
  lightIntensity: number; // 0..4
  exposure: number; // 0.1..3
  toneMapping: ToneMappingMode;
  envRotation: number; // 0..360 degrees
  envSaturation: number; // 0..2 (1 = original, 0 = grayscale neutral)
  envContrast: number; // 0.5..1.8 (1 = original)
  envTint: string; // #rrggbb color filter
  backgroundMode: BackgroundMode;
  backgroundColor: string; // #rrggbb
}

export interface ViewportSettings {
  shading: ShadingMode;
  showGrid: boolean;
  showAxes: boolean;
  showStatsOverlay: boolean;
  showSelectionOverlay: boolean;
  showLightHelpers: boolean;
  showCursor: boolean;
  cursorPosition: [number, number, number];
  lightBeamLength: LightBeamLength;
  selectionOpacity: number; // 0..0.6 (default 0.12 - near transparent)
  transformMode: TransformMode;
  transformSpace: TransformSpace;
  navigationMode: NavigationMode;
  projection: CameraProjection;
  fov: number;
  isFullscreen: boolean;
}

export interface AnimationClipInfo {
  index: number;
  name: string;
  duration: number;
  trackCount: number;
  animatedObjectCount: number;
  estimatedFps: number | null;
  isSplitGenerated?: boolean;
}

export interface AnimationTrackGroupInfo {
  targetName: string;
  channels: string[];
  trackCount: number;
  keyframeCount: number;
  startTime: number;
  endTime: number;
  muted: boolean;
}

export type AnimationPlaybackScope = 'all' | 'single';

export interface AnimationState {
  playbackScope: AnimationPlaybackScope;
  clips: AnimationClipInfo[];
  activeClipIndex: number | null;
  layeredClipIndices: number[];
  trackGroups: AnimationTrackGroupInfo[];
  soloObjectName: string | null;
  isPlaying: boolean;
  speed: number; // 0.25 | 0.5 | 1 | 2
  loopMode: LoopMode;
  currentTime: number;
  duration: number;
}

export interface TextureDiagnosticInfo {
  name: string;
  width: number;
  height: number;
  estimatedBytes: number;
  isCompressed: boolean;
}

export interface GltfMetadata {
  assetName: string;
  sourceType: 'demo' | 'glb' | 'gltf';
  fileSizeBytes: number;
  generator: string | null;
  version: string | null;
  copyright: string | null;
  extensionsUsed: string[];
  extensionsRequired: string[];
}

export interface DiagnosticsStaticReport {
  triangles: number;
  vertices: number;
  objects: number;
  meshes: number;
  materials: number;
  textures: number;
  animations: number;
  fileSizeBytes: number;
  estimatedTextureMemoryBytes: number;
  textureList: TextureDiagnosticInfo[];
  metadata: GltfMetadata;
}

export interface DiagnosticsRuntimeTelemetry {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  renderedTriangles: number;
  geometriesInMemory: number;
  texturesInMemory: number;
}

export interface CameraSnapshot {
  projection: CameraProjection;
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
}

export interface ContactShadowFootprint {
  width: number;
  depth: number;
  y: number;
}

export interface BundleExportOptions {
  includeHigh: boolean;
  includeMid: boolean;
  includeLow: boolean;
  bakeAoOnMid: boolean;
  bakeLightingOnLow: boolean;
  includeContactShadow: boolean;
  includeReadme: boolean;
}

export interface BundleExportProgress {
  step: string;
  percent: number; // 0..100
}

export interface WebsiteExportConfig {
  schemaVersion: '3.0';
  exportedAt: string;
  asset: string;
  renderer: {
    toneMapping: ToneMappingMode;
    toneMappingExposure: number;
    outputColorSpace: 'srgb';
    shadowsEnabled: boolean;
    transmissionResolutionScale: number;
  };
  studioShading: {
    contactShadow: boolean;
    contactShadowOpacity: number;
    contactShadowFile: string | null;
    contactShadowFootprint: ContactShadowFootprint | null;
    gtaoEnabled: boolean;
    gtaoIntensity: number;
    gtaoRadius: number;
    bounceProbeEnabled: boolean;
    bounceIntensity: number;
  };
  tiers: {
    high: string;
    mid: string;
    low: string;
  };
  lighting: LightingState;
  sceneLights: SceneLightInfo[];
  scenePrimitives: ScenePrimitiveInfo[];
  camera: CameraSnapshot;
  materialOverrides: MaterialDiffEntry[];
}
