import { create } from 'zustand';
import type {
  AnimationState,
  DiagnosticsRuntimeTelemetry,
  DiagnosticsStaticReport,
  EditModeState,
  GIProbeVolumeState,
  LightingState,
  MaterialInfo,
  MeshDataInfo,
  ModalTransformState,
  PropertiesTabId,
  RenderQualityState,
  SceneBakeState,
  SceneLightInfo,
  SceneNodeInfo,
  ScenePrimitiveInfo,
  TransformSnapshot,
  ViewportSettings,
} from '@/types/lab';

export interface LabStoreState {
  // Asset & scene tree
  isLoading: boolean;
  loadError: string | null;
  sceneTree: SceneNodeInfo[];
  selectedObjectUuid: string | null;
  selectedMaterialUuid: string | null;
  selectedMeshData: MeshDataInfo | null;
  selectedTransform: TransformSnapshot | null;
  modalTransform: ModalTransformState;
  sceneLights: SceneLightInfo[];
  scenePrimitives: ScenePrimitiveInfo[];
  editMode: EditModeState;
  materials: MaterialInfo[];
  isComparingOriginal: boolean;

  // Lighting & environment
  lighting: LightingState;
  renderQuality: RenderQualityState;
  giVolume: GIProbeVolumeState;
  sceneBake: SceneBakeState;

  // Viewport
  viewport: ViewportSettings;
  activePropertiesTab: PropertiesTabId;
  showRightDock: boolean;
  showTimelineDock: boolean;

  // Animation
  animation: AnimationState;

  // Diagnostics
  diagnosticsStatic: DiagnosticsStaticReport | null;
  diagnosticsRuntime: DiagnosticsRuntimeTelemetry;

  // Mutators called by engine / UI
  setLoading: (loading: boolean, error?: string | null) => void;
  setSceneSnapshot: (payload: {
    sceneTree: SceneNodeInfo[];
    materials: MaterialInfo[];
    diagnosticsStatic: DiagnosticsStaticReport;
    animation: AnimationState;
    selectedObjectUuid?: string | null;
    selectedMaterialUuid?: string | null;
  }) => void;
  setSceneTree: (tree: SceneNodeInfo[]) => void;
  setMaterials: (materials: MaterialInfo[]) => void;
  setSelection: (
    objectUuid: string | null,
    materialUuid?: string | null,
    meshData?: MeshDataInfo | null,
  ) => void;
  setSelectedMeshData: (meshData: MeshDataInfo | null) => void;
  setSelectedTransform: (transform: TransformSnapshot | null) => void;
  setModalTransform: (modal: ModalTransformState) => void;
  setSceneElements: (lights: SceneLightInfo[], primitives: ScenePrimitiveInfo[]) => void;
  setEditMode: (patch: Partial<EditModeState>) => void;
  setSelectedMaterialUuid: (materialUuid: string | null) => void;
  setComparingOriginal: (comparing: boolean) => void;
  setLighting: (patch: Partial<LightingState>) => void;
  setRenderQuality: (patch: Partial<RenderQualityState>) => void;
  setGIVolume: (patch: Partial<GIProbeVolumeState>) => void;
  setSceneBake: (patch: Partial<SceneBakeState>) => void;
  setViewport: (patch: Partial<ViewportSettings>) => void;
  setActivePropertiesTab: (tab: PropertiesTabId) => void;
  setShowRightDock: (show: boolean) => void;
  setShowTimelineDock: (show: boolean) => void;
  setAnimation: (patch: Partial<AnimationState>) => void;
  setDiagnosticsRuntime: (telemetry: DiagnosticsRuntimeTelemetry) => void;
}

export const INITIAL_LIGHTING: LightingState = {
  preset: 'studio-soft',
  customEnvName: null,
  presetRigEnabled: true,
  shadowsEnabled: true,
  environmentIntensity: 1.0,
  lightIntensity: 1.2,
  exposure: 1.0,
  toneMapping: 'ACESFilmic',
  envRotation: 0,
  envSaturation: 1.0,
  envContrast: 1.0,
  envTint: '#ffffff',
  backgroundMode: 'environment',
  backgroundColor: '#1d1d1d',
};

export const INITIAL_GI_VOLUME: GIProbeVolumeState = {
  active: false,
  visible: true,
  density: [3, 3, 3],
  margin: 0.35,
  bounces: 2,
  bounceIntensity: 1.0,
  probeCount: 0,
  isBaked: false,
  boundsCenter: [0, 0.8, 0],
  boundsSize: [2, 2, 2],
};

export const INITIAL_SCENE_BAKE: SceneBakeState = {
  isBaked: false,
  useBakedMaterials: true,
  isBaking: false,
  progressPercent: 0,
  currentStep: '',
  mode: 'hybrid-pbr',
  resolution: 1024,
  preserveGlass: true,
  bakedMeshCount: 0,
  skippedGlassCount: 0,
  repackedUvCount: 0,
  failedMeshCount: 0,
  lastDurationMs: null,
  lastError: null,
  logs: [],
};

export const INITIAL_RENDER_QUALITY: RenderQualityState = {
  tier: 'studio-ultra',
  bloomEnabled: false,
  bloomStrength: 0.25,
  bloomThreshold: 0.95,
  bloomRadius: 0.4,
  contactShadow: true,
  contactShadowOpacity: 0.62,
  contactShadowBlur: 2.2,
  contactShadowDepth: 1.6,
  gtaoEnabled: false,
  gtaoIntensity: 1.0,
  gtaoRadius: 0.35,
  bounceProbeEnabled: false,
  bounceIntensity: 1.0,
  transmissionResolutionScale: 1.0,
};

export const INITIAL_VIEWPORT: ViewportSettings = {
  shading: 'rendered',
  showGrid: true,
  showAxes: true,
  showStatsOverlay: true,
  showSelectionOverlay: true,
  showLightHelpers: true,
  showCursor: true,
  cursorPosition: [0, 0, 0],
  lightBeamLength: 'medium',
  selectionOpacity: 0.12,
  transformMode: 'translate',
  transformSpace: 'global',
  navigationMode: 'blender',
  projection: 'perspective',
  fov: 45,
  isFullscreen: false,
};

export const INITIAL_MODAL_TRANSFORM: ModalTransformState = {
  active: false,
  mode: 'translate',
  axisLock: 'none',
  orientation: 'global',
  numericInput: '',
  readout: '',
};

export const INITIAL_ANIMATION: AnimationState = {
  playbackScope: 'all',
  clips: [],
  activeClipIndex: null,
  layeredClipIndices: [],
  trackGroups: [],
  soloObjectName: null,
  isPlaying: false,
  speed: 1,
  loopMode: 'repeat',
  currentTime: 0,
  duration: 0,
};

export const INITIAL_EDIT_MODE: EditModeState = {
  active: false,
  meshUuid: null,
  meshName: null,
  selectionMode: 'vertex',
  boxSelectActive: false,
  totalVertices: 0,
  totalFaces: 0,
  selectedVertexCount: 0,
  selectedFaceCount: 0,
  assignableFaceCount: 0,
};

export const INITIAL_RUNTIME: DiagnosticsRuntimeTelemetry = {
  fps: 60,
  frameTimeMs: 16.6,
  drawCalls: 0,
  renderedTriangles: 0,
  geometriesInMemory: 0,
  texturesInMemory: 0,
};

export const useLabStore = create<LabStoreState>((set) => ({
  isLoading: false,
  loadError: null,
  sceneTree: [],
  selectedObjectUuid: null,
  selectedMaterialUuid: null,
  selectedMeshData: null,
  selectedTransform: null,
  modalTransform: INITIAL_MODAL_TRANSFORM,
  sceneLights: [],
  scenePrimitives: [],
  editMode: INITIAL_EDIT_MODE,
  materials: [],
  isComparingOriginal: false,

  lighting: INITIAL_LIGHTING,
  renderQuality: INITIAL_RENDER_QUALITY,
  giVolume: INITIAL_GI_VOLUME,
  sceneBake: INITIAL_SCENE_BAKE,
  viewport: INITIAL_VIEWPORT,
  activePropertiesTab: 'lights',
  showRightDock: true,
  showTimelineDock: true,
  animation: INITIAL_ANIMATION,
  diagnosticsStatic: null,
  diagnosticsRuntime: INITIAL_RUNTIME,

  setLoading: (isLoading, loadError = null) => set({ isLoading, loadError }),

  setSceneSnapshot: ({
    sceneTree,
    materials,
    diagnosticsStatic,
    animation,
    selectedObjectUuid = null,
    selectedMaterialUuid = null,
  }) =>
    set({
      sceneTree,
      materials,
      diagnosticsStatic,
      animation,
      selectedObjectUuid,
      selectedMaterialUuid: selectedMaterialUuid ?? materials[0]?.uuid ?? null,
      selectedMeshData: null,
      editMode: INITIAL_EDIT_MODE,
      isComparingOriginal: false,
      isLoading: false,
      loadError: null,
    }),

  setSceneTree: (sceneTree) => set({ sceneTree }),
  setMaterials: (materials) => set({ materials }),
  setSelection: (selectedObjectUuid, selectedMaterialUuid, selectedMeshData) =>
    set((state) => ({
      selectedObjectUuid,
      selectedMaterialUuid:
        selectedMaterialUuid !== undefined ? selectedMaterialUuid : state.selectedMaterialUuid,
      selectedMeshData:
        selectedMeshData !== undefined ? selectedMeshData : state.selectedMeshData,
    })),
  setSelectedMeshData: (selectedMeshData) => set({ selectedMeshData }),
  setSelectedTransform: (selectedTransform) => set({ selectedTransform }),
  setModalTransform: (modalTransform) => set({ modalTransform }),
  setSceneElements: (sceneLights, scenePrimitives) => set({ sceneLights, scenePrimitives }),
  setEditMode: (patch) => set((state) => ({ editMode: { ...state.editMode, ...patch } })),
  setSelectedMaterialUuid: (selectedMaterialUuid) => set({ selectedMaterialUuid }),
  setComparingOriginal: (isComparingOriginal) => set({ isComparingOriginal }),
  setLighting: (patch) => set((state) => ({ lighting: { ...state.lighting, ...patch } })),
  setRenderQuality: (patch) =>
    set((state) => ({ renderQuality: { ...state.renderQuality, ...patch } })),
  setGIVolume: (patch) => set((state) => ({ giVolume: { ...state.giVolume, ...patch } })),
  setSceneBake: (patch) => set((state) => ({ sceneBake: { ...state.sceneBake, ...patch } })),
  setViewport: (patch) => set((state) => ({ viewport: { ...state.viewport, ...patch } })),
  setActivePropertiesTab: (activePropertiesTab) => set({ activePropertiesTab }),
  setShowRightDock: (showRightDock) => set({ showRightDock }),
  setShowTimelineDock: (showTimelineDock) => set({ showTimelineDock }),
  setAnimation: (patch) => set((state) => ({ animation: { ...state.animation, ...patch } })),
  setDiagnosticsRuntime: (diagnosticsRuntime) => set({ diagnosticsRuntime }),
}));
