import * as THREE from 'three';
import { CameraRig } from './CameraRig';
import { LightingManager } from './LightingManager';
import { AssetLoader, disposeObject3D } from './AssetLoader';
import { createDemoAsset } from './DemoAssetFactory';
import { SelectionManager } from './SelectionManager';
import { MaterialManager } from './MaterialManager';
import { MeshGeometryManager } from './MeshGeometryManager';
import { EditModeManager, type ScreenBoxRect } from './EditModeManager';
import { AnimationManager } from './AnimationManager';
import { RenderPipeline } from './RenderPipeline';
import { SceneBounceProbe } from './SceneBounceProbe';
import { GIProbeVolumeManager } from './GIProbeVolumeManager';
import { bakeSmartAmbientOcclusion } from './AmbientOcclusionBaker';
import {
  describeOpticalMaterial,
  isOpticalOrTransparentMaterial,
  meshIsAllOpticalOrTransparent,
} from './MaterialClassifier';
import { inspectUv0 } from './GeometryOps';
import { TextureBaker } from './TextureBaker';
import {
  SceneBuilderManager,
  applyTransformSnapshot,
  extractTransformSnapshot,
} from './SceneBuilderManager';
import { TransformController } from './TransformController';
import { Cursor3DManager } from './Cursor3DManager';
import { ModalTransformController } from './ModalTransformController';
import { collectStaticDiagnostics, RuntimeTelemetryTracker } from './DiagnosticsCollector';
import { ExportManager, slugifyAssetName, triggerDownload } from './ExportManager';
import { BundleExporter, type BundleExportResult } from './BundleExporter';
import {
  useLabStore,
  INITIAL_GI_VOLUME,
  INITIAL_LIGHTING,
  INITIAL_RENDER_QUALITY,
  INITIAL_SCENE_BAKE,
} from '@/store/useLabStore';
import type {
  BakeLogEntry,
  BakeResolution,
  BakeTargetMode,
  BundleExportOptions,
  BundleExportProgress,
  CameraProjection,
  CameraViewPreset,
  EditSelectionMode,
  GltfMetadata,
  LightBeamLength,
  LightingPresetId,
  LightingState,
  LoopMode,
  MaterialEditableValues,
  MeshNormalsMode,
  NavigationMode,
  RenderQualityState,
  RenderTier,
  SceneBakeMode,
  SceneLightInfo,
  SceneLightKind,
  ScenePrimitiveKind,
  ShadingMode,
  TransformMode,
  TransformSnapshot,
  TransformSpace,
  WebsiteExportConfig,
} from '@/types/lab';

type GizmoListener = (quaternion: THREE.Quaternion) => void;

export class PreviewEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraRig: CameraRig;
  private readonly lightingManager: LightingManager;
  private readonly assetLoader: AssetLoader;
  private readonly selectionManager: SelectionManager;
  private readonly materialManager: MaterialManager;
  private readonly meshGeometryManager: MeshGeometryManager;
  private readonly editModeManager: EditModeManager;
  private readonly animationManager: AnimationManager;
  private readonly renderPipeline: RenderPipeline;
  private readonly bounceProbe: SceneBounceProbe;
  private readonly giVolume: GIProbeVolumeManager;
  private readonly sceneBuilder: SceneBuilderManager;
  private readonly transformController: TransformController;
  private readonly cursor3D: Cursor3DManager;
  private readonly modalTransform: ModalTransformController;
  private readonly textureBaker = new TextureBaker();
  private readonly telemetryTracker = new RuntimeTelemetryTracker();
  private readonly exportManager = new ExportManager();
  private readonly bundleExporter = new BundleExporter();

  // Viewport Helpers (kept strictly outside assetRoot)
  private readonly helpersGroup = new THREE.Group();
  private readonly gridHelper: THREE.GridHelper;
  private readonly axesHelper: THREE.AxesHelper;

  // Shading override materials (Blender Solid clay & Wireframe modes)
  private readonly solidClayMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9ea4b0'),
    metalness: 0.08,
    roughness: 0.58,
  });
  private readonly wireframeOverrideMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#d8dee9'),
    wireframe: true,
  });

  private assetRoot: THREE.Group | null = null;
  private currentMetadata: GltfMetadata | null = null;
  private shadingMode: ShadingMode = 'rendered';
  private sceneBakeSavedColors = new Map<string, THREE.BufferAttribute | null>();
  private sceneBakeAppliedAoColors = new Map<string, THREE.BufferAttribute>();
  private sceneBakeSavedVertexColorFlags = new Map<THREE.Material, boolean>();
  private bakeAbortController: AbortController | null = null;

  private rafId: number | null = null;
  private lastFrameTime = performance.now();
  private lastAnimSyncTime = 0;
  private resizeObserver: ResizeObserver;
  private gizmoListeners = new Set<GizmoListener>();
  private pointerDownPos: { x: number; y: number } | null = null;
  private disposed = false;

  private readonly onCanvasPointerDownBound: (e: PointerEvent) => void;
  private readonly onCanvasPointerUpBound: (e: PointerEvent) => void;
  private readonly onWindowPointerMoveBound: (e: PointerEvent) => void;
  private readonly onCanvasContextMenuBound: (e: MouseEvent) => void;
  private suppressNextContextMenu = false;

  constructor(container: HTMLElement) {
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    // PCFShadowMap respects per-light shadow.radius (softness) unlike PCFSoftShadowMap
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.cameraRig = new CameraRig(this.renderer.domElement, width, height);
    this.lightingManager = new LightingManager(this.renderer, this.scene, INITIAL_LIGHTING);
    this.assetLoader = new AssetLoader(this.renderer);
    this.selectionManager = new SelectionManager(this.scene);
    this.materialManager = new MaterialManager();
    this.meshGeometryManager = new MeshGeometryManager();
    this.editModeManager = new EditModeManager(this.scene);
    this.animationManager = new AnimationManager();
    this.renderPipeline = new RenderPipeline(
      this.renderer,
      this.scene,
      this.cameraRig.activeCamera,
      width,
      height,
      INITIAL_RENDER_QUALITY,
    );
    this.bounceProbe = new SceneBounceProbe(this.renderer, this.scene, 256);
    this.giVolume = new GIProbeVolumeManager(this.scene, this.renderer);
    this.sceneBuilder = new SceneBuilderManager(this.scene);
    this.selectionManager.setExtraRoots([
      this.sceneBuilder.userLightsGroup,
      this.sceneBuilder.userPrimitivesGroup,
    ]);

    this.transformController = new TransformController(
      this.scene,
      this.cameraRig.activeCamera,
      this.renderer.domElement,
      this.cameraRig.controls,
    );
    this.transformController.setOnChange((obj) => {
      this.sceneBuilder.syncHelpers();
      const store = useLabStore.getState();
      store.setSelectedTransform(extractTransformSnapshot(obj, store.viewport.transformSpace));
      if ((obj as THREE.Light).isLight || this.sceneBuilder.isUserManaged(obj.uuid)) {
        store.setSceneElements(
          this.sceneBuilder.getLightInfos(),
          this.sceneBuilder.getPrimitiveInfos(),
        );
      }
    });
    this.transformController.setOnDragEnd((obj) => {
      if (this.assetRoot && (obj === this.assetRoot || this.assetRoot.getObjectByProperty('uuid', obj.uuid))) {
        this.renderPipeline.rebakeContactShadow();
      }
    });

    // Blender 3D Cursor & Blender-faithful Modal Transform (G / R / S)
    this.cursor3D = new Cursor3DManager(this.scene);
    this.modalTransform = new ModalTransformController(this.scene, this.renderer.domElement);
    this.modalTransform.setCallbacks({
      onStateChange: (state) => {
        useLabStore.getState().setModalTransform(state);
      },
      onTransformUpdate: (obj) => {
        this.sceneBuilder.syncHelpers();
        const store = useLabStore.getState();
        store.setSelectedTransform(extractTransformSnapshot(obj, store.viewport.transformSpace));
        if ((obj as THREE.Light).isLight || this.sceneBuilder.isUserManaged(obj.uuid)) {
          store.setSceneElements(
            this.sceneBuilder.getLightInfos(),
            this.sceneBuilder.getPrimitiveInfos(),
          );
        }
      },
      onEnd: (confirmed, obj) => {
        this.cameraRig.controls.enabled = true;
        // Restore gizmo cleanly on the selected object
        if (this.transformController.getMode() !== 'off') {
          this.transformController.attach(obj);
        }
        if (confirmed && this.assetRoot && (obj === this.assetRoot || this.assetRoot.getObjectByProperty('uuid', obj.uuid))) {
          this.renderPipeline.rebakeContactShadow();
        }
      },
    });

    this.animationManager.setOnFinished(() => {
      useLabStore.getState().setAnimation(this.animationManager.getState());
    });

    // Studio Grid + Origin Axes (Blender-calibrated dark neutral palette)
    this.helpersGroup.name = '__PreviewLab_Helpers';
    this.gridHelper = new THREE.GridHelper(16, 32, '#5a5a5a', '#323232');
    this.gridHelper.position.y = -0.001;
    const gridMats = Array.isArray(this.gridHelper.material)
      ? this.gridHelper.material
      : [this.gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.55;
      m.depthWrite = false;
    });

    this.axesHelper = new THREE.AxesHelper(2.2);
    this.axesHelper.position.y = 0.002;
    this.helpersGroup.add(this.gridHelper, this.axesHelper);
    this.scene.add(this.helpersGroup);

    // Track mouse position continuously for Blender-style immediate G/R/S modal transforms
    this.onWindowPointerMoveBound = (e: PointerEvent) => {
      this.modalTransform.trackPointer(e.clientX, e.clientY);
    };
    window.addEventListener('pointermove', this.onWindowPointerMoveBound);

    this.onCanvasContextMenuBound = (e: MouseEvent) => {
      if (this.suppressNextContextMenu || e.shiftKey || this.modalTransform.isActive()) {
        e.preventDefault();
        this.suppressNextContextMenu = false;
      }
    };
    this.renderer.domElement.addEventListener('contextmenu', this.onCanvasContextMenuBound);

    // LMB Click-to-Select Picking + Shift+RMB 3D Cursor Placement + Modal LMB Confirm / RMB Cancel
    this.onCanvasPointerDownBound = (e: PointerEvent) => {
      // Active Blender modal transform: LMB confirms, RMB cancels!
      if (this.modalTransform.isActive()) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.button === 0) {
          this.modalTransform.confirm();
        } else if (e.button === 2) {
          this.suppressNextContextMenu = true;
          this.modalTransform.cancel();
        }
        this.pointerDownPos = null;
        return;
      }

      // Blender Shift + Right-Click -> Place 3D Cursor at surface or floor plane (capture phase blocks OrbitControls pan!)
      if (e.button === 2 && e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        this.suppressNextContextMenu = true;
        const pos = this.cursor3D.placeAtClientPoint(
          e.clientX,
          e.clientY,
          this.renderer.domElement,
          this.cameraRig.activeCamera,
          [this.assetRoot, this.sceneBuilder.userPrimitivesGroup],
        );
        useLabStore.getState().setViewport({ cursorPosition: pos });
        this.pointerDownPos = null;
        return;
      }

      if (e.button === 0 && !e.altKey) {
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
      } else {
        this.pointerDownPos = null;
      }
    };

    this.onCanvasPointerUpBound = (e: PointerEvent) => {
      if (!this.pointerDownPos || e.button !== 0 || e.altKey) return;
      const dist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y,
      );
      this.pointerDownPos = null;
      if (this.transformController.isDraggingOrJustEnded()) return;
      if (dist <= 4) {
        if (this.editModeManager.isActive()) {
          const editState = this.editModeManager.pickAtClientPoint(
            e.clientX,
            e.clientY,
            this.renderer.domElement,
            this.cameraRig.activeCamera,
            e.shiftKey,
          );
          useLabStore.getState().setEditMode(editState);
          return;
        }

        const picked = this.selectionManager.pickAtClientPoint(
          e.clientX,
          e.clientY,
          this.renderer.domElement,
          this.cameraRig.activeCamera,
          (ray) => this.sceneBuilder.pickLightAtRay(ray),
        );
        this.syncSelectionSideEffects(picked.objectUuid, picked.firstMaterialUuid);
      }
    };

    this.renderer.domElement.addEventListener('pointerdown', this.onCanvasPointerDownBound, true);
    this.renderer.domElement.addEventListener('pointerup', this.onCanvasPointerUpBound);

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 1);
      const h = Math.max(Math.floor(entry.contentRect.height), 1);
      this.renderer.setSize(w, h, false);
      this.cameraRig.resize(w, h);
      this.renderPipeline.resize(w, h);
    });
    this.resizeObserver.observe(container);

    // Start clean and empty (no demo asset loaded by default)
    this.startLoop();
  }

  public subscribeGizmo(listener: GizmoListener): () => void {
    this.gizmoListeners.add(listener);
    listener(this.cameraRig.activeCamera.quaternion);
    return () => {
      this.gizmoListeners.delete(listener);
    };
  }

  public loadDemoAsset(): void {
    const demo = createDemoAsset();
    this.mountAsset(demo.root, demo.animations, demo.metadata);
  }

  public async loadFiles(files: File[]): Promise<GltfMetadata> {
    const store = useLabStore.getState();
    store.setLoading(true, null);

    try {
      const loaded = await this.assetLoader.loadFiles(files);
      this.mountAsset(loaded.root, loaded.animations, loaded.metadata);
      return loaded.metadata;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load 3D asset';
      store.setLoading(false, message);
      throw err;
    }
  }

  private mountAsset(
    root: THREE.Group,
    animations: THREE.AnimationClip[],
    metadata: GltfMetadata,
  ): void {
    if (this.modalTransform.isActive()) {
      this.modalTransform.cancel();
    }
    if (this.editModeManager.isActive()) {
      this.editModeManager.exit();
    }
    if (this.bakeAbortController) {
      this.bakeAbortController.abort();
      this.bakeAbortController = null;
    }

    // Reset prior bake & GI probe state so previous asset refs never leak into new model
    this.sceneBakeSavedColors.clear();
    this.sceneBakeAppliedAoColors.clear();
    this.sceneBakeSavedVertexColorFlags.clear();
    this.giVolume.clear();
    this.lightingManager.setExternalEnvironmentOverride(null);

    if (this.assetRoot) {
      this.scene.remove(this.assetRoot);
      disposeObject3D(this.assetRoot);
      this.assetRoot = null;
    }

    this.assetRoot = root;
    this.currentMetadata = metadata;
    this.scene.add(root);

    const materials = this.materialManager.indexAsset(root);
    this.meshGeometryManager.indexAsset(root);
    // Keep user-added staging primitives indexed in MeshGeometryManager & MaterialManager
    this.sceneBuilder.userPrimitivesGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        this.meshGeometryManager.registerMesh(obj as THREE.Mesh);
      }
    });
    const allMaterials = this.materialManager.syncMeshReferences(
      this.buildCombinedMaterialRoot(),
    );
    this.transformController.detach();
    this.selectionManager.setAssetRoot(root);
    const animState = this.animationManager.load(root, animations);
    const sceneTree = this.selectionManager.buildSceneTree(
      this.materialManager.getModifiedMaterialUuids(),
    );
    const diagnosticsStatic = collectStaticDiagnostics(root, animations, metadata);

    // Frame the full asset cleanly, center Sun shadow frustum & scale studio contact shadow
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const boxCenter = new THREE.Vector3(0, 0.7, 0);
    if (!box.isEmpty()) {
      box.getCenter(boxCenter);
    }
    this.sceneBuilder.setShadowAnchorCenter(boxCenter);
    this.cameraRig.frameBox(box, true);
    this.renderPipeline.setHasAsset(true);
    this.renderPipeline.fitShadowToAsset(box, root);

    const store = useLabStore.getState();
    store.setGIVolume(INITIAL_GI_VOLUME);
    store.setSceneBake(INITIAL_SCENE_BAKE);
    store.setSceneSnapshot({
      sceneTree,
      materials: allMaterials.length > 0 ? allMaterials : materials,
      diagnosticsStatic,
      animation: animState,
      selectedObjectUuid: null,
      selectedMaterialUuid: (allMaterials[0] ?? materials[0])?.uuid ?? null,
    });
    store.setSelectedTransform(null);
  }

  private buildCombinedMaterialRoot(): THREE.Object3D {
    // Lightweight helper: sync both assetRoot and userPrimitivesGroup into MaterialManager
    const temp = {
      traverse: (cb: (obj: THREE.Object3D) => void) => {
        if (this.assetRoot) this.assetRoot.traverse(cb);
        this.sceneBuilder.userPrimitivesGroup.traverse(cb);
      },
    } as unknown as THREE.Object3D;
    return temp;
  }

  private syncSelectionSideEffects(
    objectUuid: string | null,
    firstMaterialUuid: string | null,
  ): void {
    const obj = this.selectionManager.getObjectByUuid(objectUuid);
    const store = useLabStore.getState();

    store.setSelection(
      objectUuid,
      firstMaterialUuid ?? undefined,
      this.meshGeometryManager.getMeshDataInfo(objectUuid),
    );
    store.setSelectedTransform(
      obj ? extractTransformSnapshot(obj, store.viewport.transformSpace) : null,
    );

    if (obj && !this.editModeManager.isActive()) {
      this.transformController.attach(obj);
      if ((obj as THREE.Light).isLight) {
        store.setActivePropertiesTab('lights');
      }
    } else {
      this.transformController.detach();
    }
  }

  // --- Camera & Viewport Actions ---
  public setNavigationMode(mode: NavigationMode): void {
    this.cameraRig.setNavigationMode(mode);
    useLabStore.getState().setViewport({ navigationMode: mode });
  }

  public setProjection(projection: CameraProjection): void {
    this.cameraRig.setProjection(projection);
    this.transformController.setCamera(this.cameraRig.activeCamera);
    useLabStore.getState().setViewport({ projection });
  }

  public toggleProjection(): void {
    const next: CameraProjection =
      this.cameraRig.getProjection() === 'perspective' ? 'orthographic' : 'perspective';
    this.setProjection(next);
  }

  public setFov(fov: number): void {
    this.cameraRig.setFov(fov);
    useLabStore.getState().setViewport({ fov });
  }

  public setViewPreset(preset: CameraViewPreset, instant = false): void {
    this.cameraRig.setViewPreset(preset, instant);
  }

  public frameAll(instant = false): void {
    const box = new THREE.Box3();
    if (this.assetRoot) {
      this.assetRoot.updateMatrixWorld(true);
      box.union(new THREE.Box3().setFromObject(this.assetRoot));
    }
    if (this.sceneBuilder.userPrimitivesGroup.children.length > 0) {
      this.sceneBuilder.userPrimitivesGroup.updateMatrixWorld(true);
      box.union(new THREE.Box3().setFromObject(this.sceneBuilder.userPrimitivesGroup));
    }
    if (box.isEmpty() && this.sceneBuilder.userLightsGroup.children.length > 0) {
      for (const child of this.sceneBuilder.userLightsGroup.children) {
        const p = new THREE.Vector3();
        child.getWorldPosition(p);
        box.expandByPoint(p);
      }
      box.expandByScalar(1.5);
    }
    if (!box.isEmpty()) {
      this.cameraRig.frameBox(box, instant);
    }
  }

  public frameSelected(instant = false): void {
    const selectedBox = this.selectionManager.getSelectedBoundingBox();
    if (selectedBox) {
      this.cameraRig.frameBox(selectedBox, instant);
    } else {
      this.frameAll(instant);
    }
  }

  public frameObjectByUuid(uuid: string, instant = false): void {
    const obj = this.selectionManager.getObjectByUuid(uuid);
    if (!obj) return;
    obj.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) {
      const worldPos = new THREE.Vector3();
      obj.getWorldPosition(worldPos);
      box = new THREE.Box3().setFromCenterAndSize(worldPos, new THREE.Vector3(2.4, 2.4, 2.4));
    }
    this.cameraRig.frameBox(box, instant);
  }

  public setShadingMode(mode: ShadingMode): void {
    this.shadingMode = mode;
    // Shading override is applied cleanly per-mesh in the render loop so gizmos, grid, cursor & contactShadow never turn into clay slabs!
    this.scene.overrideMaterial = null;
    useLabStore.getState().setViewport({ shading: mode });
  }

  public cycleShadingMode(): void {
    const order: ShadingMode[] = ['rendered', 'solid', 'wireframe'];
    const next = order[(order.indexOf(this.shadingMode) + 1) % order.length];
    this.setShadingMode(next);
  }

  public setShowGrid(show: boolean): void {
    this.gridHelper.visible = show;
    useLabStore.getState().setViewport({ showGrid: show });
  }

  public setShowAxes(show: boolean): void {
    this.axesHelper.visible = show;
    useLabStore.getState().setViewport({ showAxes: show });
  }

  public setShowStatsOverlay(show: boolean): void {
    useLabStore.getState().setViewport({ showStatsOverlay: show });
  }

  public setShowSelectionOverlay(show: boolean): void {
    this.selectionManager.setOverlayVisible(show);
    this.editModeManager.setOverlayVisible(show);
    useLabStore.getState().setViewport({ showSelectionOverlay: show });
  }

  public setSelectionOpacity(opacity: number): void {
    const clamped = Math.min(0.6, Math.max(0, opacity));
    this.selectionManager.setSelectionOpacity(clamped);
    this.editModeManager.setSelectionOpacity(clamped);
    useLabStore.getState().setViewport({ selectionOpacity: clamped });
  }

  // --- Lighting & World Actions ---
  public selectLightingPreset(preset: LightingPresetId): void {
    const next = this.lightingManager.applyPreset(preset, true);
    this.renderPipeline.contactShadows.setShadowCatcherAllowed(
      next.shadowsEnabled && this.renderPipeline.getState().tier !== 'basic-web',
    );
    useLabStore.getState().setLighting(next);
  }

  public updateLighting(patch: Partial<LightingState>): void {
    const next = this.lightingManager.updateSettings(patch);
    this.renderPipeline.contactShadows.setShadowCatcherAllowed(
      next.shadowsEnabled && this.renderPipeline.getState().tier !== 'basic-web',
    );
    useLabStore.getState().setLighting(next);
  }

  public async loadCustomEnvironment(file: File): Promise<void> {
    const next = await this.lightingManager.loadCustomEnvironment(file);
    useLabStore.getState().setLighting(next);
  }

  public clearCustomEnvironment(): void {
    const next = this.lightingManager.clearCustomEnvironment();
    useLabStore.getState().setLighting(next);
  }

  public aimLightAtCenter(uuid: string): void {
    const center = new THREE.Vector3(0, 0.7, 0);
    if (this.assetRoot) {
      const box = new THREE.Box3().setFromObject(this.assetRoot);
      if (!box.isEmpty()) box.getCenter(center);
    }
    const updated = this.sceneBuilder.aimLightAt(uuid, center);
    if (!updated) return;
    const store = useLabStore.getState();
    store.setSceneElements(
      this.sceneBuilder.getLightInfos(),
      this.sceneBuilder.getPrimitiveInfos(),
    );
    const obj = this.sceneBuilder.getLightObject(uuid);
    if (obj && store.selectedObjectUuid === uuid) {
      store.setSelectedTransform(extractTransformSnapshot(obj, store.viewport.transformSpace));
    }
  }

  // --- Studio Ultra Render Pipeline & Web Target Tier Simulator ---
  public setRenderTier(tier: RenderTier): void {
    const next = this.renderPipeline.setTier(tier);
    const isBasic = tier === 'basic-web';
    // Synchronize shadowMap.enabled & reduced basic-web IBL cleanly via LightingManager
    this.lightingManager.setTierLightingOverrides(isBasic, isBasic ? 0.4 : 1.0);
    this.renderPipeline.contactShadows.setShadowCatcherAllowed(
      this.lightingManager.getState().shadowsEnabled && !isBasic,
    );
    useLabStore.getState().setRenderQuality(next);
  }

  public updateRenderQuality(patch: Partial<RenderQualityState>): void {
    const prev = this.renderPipeline.getState();
    const next = this.renderPipeline.updateSettings(patch);
    useLabStore.getState().setRenderQuality(next);

    if (patch.bounceProbeEnabled !== undefined && patch.bounceProbeEnabled !== prev.bounceProbeEnabled) {
      if (patch.bounceProbeEnabled) {
        void this.refreshBounceProbe();
      } else {
        this.bounceProbe.disable();
        this.lightingManager.setExternalEnvironmentOverride(null);
      }
    } else if (patch.bounceIntensity !== undefined && next.bounceProbeEnabled) {
      this.bounceProbe.setIntensity(patch.bounceIntensity);
    }
  }

  public rebakeContactShadow(): void {
    this.renderPipeline.rebakeContactShadow();
  }

  public async refreshBounceProbe(): Promise<void> {
    const rq = this.renderPipeline.getState();
    if (!rq.bounceProbeEnabled) return;

    const center = new THREE.Vector3(0, 0.9, 0);
    if (this.assetRoot) {
      const box = new THREE.Box3().setFromObject(this.assetRoot);
      if (!box.isEmpty()) {
        box.getCenter(center);
      }
    }

    const envTex = await this.bounceProbe.capture({
      center,
      excludeObjects: [
        this.assetRoot,
        this.helpersGroup,
        this.sceneBuilder.getHelpersGroup(),
        this.transformController.getHelperRoot(),
        this.cursor3D.root,
        this.giVolume.visualGroup,
        this.renderPipeline.contactShadows.group,
      ],
      lights: this.sceneBuilder.getLightInfos(),
      intensity: rq.bounceIntensity,
    });
    this.lightingManager.setExternalEnvironmentOverride(envTex);
  }

  // --- Auto 3D GI Probe Volume (Blender Eevee / Unreal Lightmass Style) ---
  public autoGenerateGIProbes(scope: 'scene' | 'selected' = 'scene'): void {
    const targets: (THREE.Object3D | null | undefined)[] = [];
    if (scope === 'selected') {
      const uuid = useLabStore.getState().selectedObjectUuid;
      const selected = this.selectionManager.getObjectByUuid(uuid);
      if (selected && !(selected as THREE.Light).isLight) {
        targets.push(selected);
      }
    }
    if (targets.length === 0) {
      if (this.assetRoot) targets.push(this.assetRoot);
      for (const child of this.sceneBuilder.userPrimitivesGroup.children) {
        const kind = child.userData?.primitiveKind as string | undefined;
        if (kind !== 'studio-floor' && kind !== 'cyclorama') {
          targets.push(child);
        }
      }
      if (targets.length === 0 && this.sceneBuilder.userPrimitivesGroup.children.length > 0) {
        targets.push(this.sceneBuilder.userPrimitivesGroup);
      }
    }

    const next = this.giVolume.autoFitToTargets(targets);
    this.lightingManager.setExternalEnvironmentOverride(null);
    useLabStore.getState().setGIVolume(next);
  }

  public updateGIProbeVolume(patch: {
    density?: [number, number, number];
    margin?: number;
    bounces?: number;
    visible?: boolean;
    bounceIntensity?: number;
  }): void {
    const wasBaked = this.giVolume.getState().isBaked;
    if (patch.density) this.giVolume.setDensity(patch.density);
    if (patch.margin !== undefined) this.giVolume.setMargin(patch.margin);
    if (patch.bounces !== undefined) this.giVolume.setBounces(patch.bounces);
    if (patch.visible !== undefined) this.giVolume.setVisible(patch.visible);
    if (patch.bounceIntensity !== undefined) {
      this.giVolume.setBounceIntensity(patch.bounceIntensity);
    }
    const next = this.giVolume.getState();
    if (wasBaked && !next.isBaked) {
      this.lightingManager.setExternalEnvironmentOverride(null);
    }
    useLabStore.getState().setGIVolume(next);
  }

  public async bakeGIProbeVolume(): Promise<{ probeCount: number }> {
    if (!this.giVolume.getState().active) {
      this.autoGenerateGIProbes('scene');
    }

    // Restore base World environment before cubemap capture so recalculation never self-feeds!
    this.lightingManager.setExternalEnvironmentOverride(null);

    const { state, envTexture } = await this.giVolume.bakeVolume({
      lighting: this.lightingManager.getState(),
      lights: this.sceneBuilder.getLightInfos(),
      baseEnvTexture: this.lightingManager.getBaseEnvironmentTexture(),
      excludeObjects: [
        this.assetRoot,
        this.helpersGroup,
        this.sceneBuilder.getHelpersGroup(),
        this.sceneBuilder.getPickProxiesGroup(),
        this.selectionManager.getOverlayGroup(),
        this.transformController.getHelperRoot(),
        this.cursor3D.root,
        this.renderPipeline.contactShadows.group,
      ],
    });

    if (envTexture) {
      this.lightingManager.setExternalEnvironmentOverride(envTexture);
    }
    useLabStore.getState().setGIVolume(state);
    return { probeCount: state.probeCount };
  }

  public clearGIProbeVolume(): void {
    const next = this.giVolume.clear();
    if (!this.renderPipeline.getState().bounceProbeEnabled) {
      this.lightingManager.setExternalEnvironmentOverride(null);
    }
    useLabStore.getState().setGIVolume(next);
  }

  public cancelSceneBake(): void {
    if (this.bakeAbortController) {
      this.bakeAbortController.abort();
    }
  }

  /**
   * Async 1-Click Whole-Scene Pre-Bake (works in EVERY render tier — Studio Ultra, Standard, & Basic!).
   * Features:
   * - Real-time chunked progress bar (yields per mesh so UI never freezes!)
   * - Automatic Glass / Transmissive / Transparent preservation (ON by default!)
   * - Automatic UV1 atlas repacking for tiling out-of-[0,1] UVs
   * - Per-mesh try/catch error handling & live timestamped Bake Console Log
   * - Non-destructive cache allowing instant [x] Use Baked Materials toggling!
   */
  public async bakeSceneLighting(
    mode: SceneBakeMode,
    resolution: BakeResolution = 1024,
    options?: { preserveGlass?: boolean },
  ): Promise<{
    ok: boolean;
    message: string;
    bakedCount: number;
    skippedGlassCount: number;
    repackedUvCount: number;
    failedCount: number;
    durationMs: number;
    logs: BakeLogEntry[];
  }> {
    const store = useLabStore.getState();
    const preserveGlass = options?.preserveGlass ?? store.sceneBake.preserveGlass ?? true;
    const startTime = performance.now();

    const makeLog = (
      level: BakeLogEntry['level'],
      message: string,
      meshName?: string,
    ): BakeLogEntry => {
      const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);
      return {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        time: `${elapsed}s`,
        level,
        meshName,
        message,
      };
    };

    const logs: BakeLogEntry[] = [];
    const pushLog = (
      level: BakeLogEntry['level'],
      message: string,
      meshName?: string,
    ) => {
      logs.push(makeLog(level, message, meshName));
      if (logs.length > 120) logs.shift();
    };

    const meshes: THREE.Mesh[] = [];
    const collectFrom = (root: THREE.Object3D | null) => {
      if (!root) return;
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.visible && obj.geometry) {
          meshes.push(obj);
        }
      });
    };
    collectFrom(this.assetRoot);
    if (meshes.length === 0) {
      collectFrom(this.sceneBuilder.userPrimitivesGroup);
    }

    if (meshes.length === 0) {
      const msg = 'Load a .GLB asset or add a mesh object first to bake.';
      pushLog('warn', msg);
      store.setSceneBake({
        isBaking: false,
        progressPercent: 0,
        currentStep: '',
        lastError: msg,
        logs: [...logs],
      });
      return {
        ok: false,
        message: msg,
        bakedCount: 0,
        skippedGlassCount: 0,
        repackedUvCount: 0,
        failedCount: 0,
        durationMs: 0,
        logs,
      };
    }

    if (this.editModeManager.isActive()) {
      store.setEditMode(this.editModeManager.exit());
    }

    // Discard any prior bake cleanly so we always bake from pristine live PBR materials!
    if (store.sceneBake.isBaked) {
      this.restoreSceneFromBake();
    }

    const abortController = new AbortController();
    this.bakeAbortController = abortController;
    const yieldFrame = () =>
      new Promise<void>((resolve) => {
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => resolve());
        } else {
          setTimeout(resolve, 0);
        }
      });

    pushLog(
      'info',
      `Starting ${mode} bake (${mode === 'ao-only' ? 'Vertex AO' : `${resolution}px`}, preserveGlass=${preserveGlass ? 'ON' : 'OFF'}) across ${meshes.length} mesh(es)…`,
    );
    store.setSceneBake({
      isBaking: true,
      progressPercent: 4,
      currentStep: `Preparing ${meshes.length} mesh(es)…`,
      mode,
      resolution,
      preserveGlass,
      lastError: null,
      logs: [...logs],
    });
    await yieldFrame();

    try {
      if (mode === 'ao-only') {
        this.sceneBakeSavedColors.clear();
        this.sceneBakeAppliedAoColors.clear();
        this.sceneBakeSavedVertexColorFlags.clear();
        for (const m of meshes) {
          if (preserveGlass && meshIsAllOpticalOrTransparent(m)) {
            const firstMat = Array.isArray(m.material) ? m.material[0] : m.material;
            pushLog(
              'info',
              `Preserved glass (${describeOpticalMaterial(firstMat)}) — skipped AO`,
              m.name,
            );
            continue;
          }
          const existingColor = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
          this.sceneBakeSavedColors.set(m.uuid, existingColor ? existingColor.clone() : null);
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (!this.sceneBakeSavedVertexColorFlags.has(mat)) {
              this.sceneBakeSavedVertexColorFlags.set(
                mat,
                Boolean((mat as THREE.MeshStandardMaterial).vertexColors),
              );
            }
          });
        }

        store.setSceneBake({
          progressPercent: 45,
          currentStep: 'Computing ground contact & crevice AO…',
          logs: [...logs],
        });
        await yieldFrame();

        const targetRoot = this.assetRoot ?? this.sceneBuilder.userPrimitivesGroup;
        const res = bakeSmartAmbientOcclusion(targetRoot, {
          strength: 0.62,
          groundContactStrength: 0.52,
          cavityStrength: 0.48,
          preserveGlass,
        });

        for (const m of meshes) {
          if (this.sceneBakeSavedColors.has(m.uuid)) {
            const bakedAttr = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
            if (bakedAttr) this.sceneBakeAppliedAoColors.set(m.uuid, bakedAttr.clone());
          }
        }

        const durationMs = Math.round(performance.now() - startTime);
        pushLog(
          'success',
          `Smart AO complete in ${(durationMs / 1000).toFixed(2)}s — ${res.processedMeshes} baked, ${res.skippedGlassMeshes} glass preserved.`,
        );
        store.setSceneBake({
          isBaked: res.processedMeshes > 0,
          useBakedMaterials: true,
          isBaking: false,
          progressPercent: 100,
          currentStep: 'Done',
          mode,
          resolution,
          preserveGlass,
          bakedMeshCount: res.processedMeshes,
          skippedGlassCount: res.skippedGlassMeshes,
          repackedUvCount: 0,
          failedMeshCount: 0,
          lastDurationMs: durationMs,
          lastError: null,
          logs: [...logs],
        });
        return {
          ok: res.processedMeshes > 0,
          message: `Baked Smart AO on ${res.processedMeshes} mesh(es) (${res.skippedGlassMeshes} glass preserved)`,
          bakedCount: res.processedMeshes,
          skippedGlassCount: res.skippedGlassMeshes,
          repackedUvCount: 0,
          failedCount: 0,
          durationMs,
          logs,
        };
      }

      const targetMode: BakeTargetMode = mode === 'full-unlit' ? 'unlit-basic' : 'lit-hybrid';
      const lighting = this.lightingManager.getState();
      const sceneLights = this.sceneBuilder.getLightInfos();
      const giBounce = this.giVolume.getDirectionalBounceSummary();

      let bakedCount = 0;
      let skippedGlassCount = 0;
      let repackedUvCount = 0;
      let failedCount = 0;
      const replacedMaterialUuids: string[] = [];

      for (let i = 0; i < meshes.length; i++) {
        if (abortController.signal.aborted) {
          pushLog('warn', 'Bake cancelled by user.');
          break;
        }

        const mesh = meshes[i];
        const meshLabel = mesh.name || `Mesh_${i + 1}`;
        const pct = Math.round(((i + 0.3) / meshes.length) * 92) + 4;

        if (preserveGlass && meshIsAllOpticalOrTransparent(mesh)) {
          skippedGlassCount += 1;
          const firstMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          pushLog(
            'info',
            `Preserved live glass (${describeOpticalMaterial(firstMat)})`,
            meshLabel,
          );
          store.setSceneBake({
            progressPercent: pct,
            currentStep: `Skipping glass (${i + 1}/${meshes.length}): ${meshLabel}`,
            skippedGlassCount,
            logs: [...logs],
          });
          continue;
        }

        store.setSceneBake({
          progressPercent: pct,
          currentStep: `Baking (${i + 1}/${meshes.length}): ${meshLabel}…`,
          logs: [...logs],
        });
        await yieldFrame();

        try {
          const res = this.textureBaker.bakeMesh({
            renderer: this.renderer,
            mesh,
            camera: this.cameraRig.activeCamera,
            lighting,
            resolution,
            targetMode,
            sceneLights,
            giBounce,
          });
          const applied = this.meshGeometryManager.applyBakedMaterial(
            mesh.uuid,
            res.material,
            res.previewDataUrl,
            res.ownedTextures,
            true,
          );
          if (applied.replacedMaterialUuid) {
            replacedMaterialUuids.push(applied.replacedMaterialUuid);
          }
          bakedCount += 1;
          if (res.repackedUv1) {
            repackedUvCount += 1;
            pushLog(
              'warn',
              `Auto-packed UV1 lightmap atlas (tiling UV0 outside [0,1] detected)`,
              meshLabel,
            );
          } else {
            pushLog('info', `Baked ${resolution}px ${mode}`, meshLabel);
          }
        } catch (err) {
          failedCount += 1;
          const errMsg = err instanceof Error ? err.message : String(err);
          console.error(`[Reflecton3D Bake] Failed on "${meshLabel}":`, err);
          pushLog('error', `Failed: ${errMsg}`, meshLabel);
        }
      }

      if (replacedMaterialUuids.length > 0) {
        this.materialManager.pruneMaterials(replacedMaterialUuids);
      }
      const materials = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
      const durationMs = Math.round(performance.now() - startTime);
      const summaryMsg =
        bakedCount > 0
          ? `Pre-baked ${resolution}px ${mode === 'full-unlit' ? 'Full Mobile' : 'Hybrid PBR + GI'} on ${bakedCount} mesh(es)${skippedGlassCount > 0 ? ` · ${skippedGlassCount} glass preserved` : ''}${failedCount > 0 ? ` · ${failedCount} error(s)` : ''}`
          : 'No opaque meshes were baked.';

      pushLog(failedCount > 0 ? 'warn' : 'success', `${summaryMsg} (${(durationMs / 1000).toFixed(2)}s)`);

      store.setMaterials(materials);
      store.setSceneBake({
        isBaked: bakedCount > 0,
        useBakedMaterials: bakedCount > 0,
        isBaking: false,
        progressPercent: 100,
        currentStep: abortController.signal.aborted ? 'Cancelled' : 'Done',
        mode,
        resolution,
        preserveGlass,
        bakedMeshCount: bakedCount,
        skippedGlassCount,
        repackedUvCount,
        failedMeshCount: failedCount,
        lastDurationMs: durationMs,
        lastError: failedCount > 0 ? `${failedCount} mesh(es) failed — see Bake Log` : null,
        logs: [...logs],
      });
      if (store.selectedObjectUuid) {
        store.setSelectedMeshData(this.meshGeometryManager.getMeshDataInfo(store.selectedObjectUuid));
      }
      this.refreshSceneTree();

      return {
        ok: bakedCount > 0 && failedCount === 0,
        message: summaryMsg,
        bakedCount,
        skippedGlassCount,
        repackedUvCount,
        failedCount,
        durationMs,
        logs,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unexpected bake failure';
      console.error('[Reflecton3D Bake] Fatal error:', err);
      pushLog('error', `Fatal error: ${errMsg}`);
      store.setSceneBake({
        isBaking: false,
        progressPercent: 0,
        currentStep: 'Error',
        lastError: errMsg,
        logs: [...logs],
      });
      return {
        ok: false,
        message: errMsg,
        bakedCount: 0,
        skippedGlassCount: 0,
        repackedUvCount: 0,
        failedCount: 1,
        durationMs: Math.round(performance.now() - startTime),
        logs,
      };
    } finally {
      if (this.bakeAbortController === abortController) {
        this.bakeAbortController = null;
      }
    }
  }

  /**
   * Non-destructive 0ms toggle between live PBR/Physical materials and cached baked materials!
   */
  public setUseBakedMaterials(enabled: boolean): void {
    const store = useLabStore.getState();
    if (!store.sceneBake.isBaked) return;

    if (store.sceneBake.mode === 'ao-only') {
      const targetRoot = this.assetRoot ?? this.sceneBuilder.userPrimitivesGroup;
      targetRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (!this.sceneBakeSavedColors.has(obj.uuid)) return;
        if (enabled) {
          const aoAttr = this.sceneBakeAppliedAoColors.get(obj.uuid);
          if (aoAttr) obj.geometry.setAttribute('color', aoAttr.clone());
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((mat) => {
            if (this.sceneBakeSavedVertexColorFlags.has(mat)) {
              (mat as THREE.MeshStandardMaterial).vertexColors = true;
              mat.needsUpdate = true;
            }
          });
        } else {
          const prevColor = this.sceneBakeSavedColors.get(obj.uuid);
          if (prevColor) obj.geometry.setAttribute('color', prevColor.clone());
          else obj.geometry.deleteAttribute('color');
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((mat) => {
            if (this.sceneBakeSavedVertexColorFlags.has(mat)) {
              (mat as THREE.MeshStandardMaterial).vertexColors =
                this.sceneBakeSavedVertexColorFlags.get(mat) ?? false;
              mat.needsUpdate = true;
            }
          });
        }
      });
    } else {
      this.meshGeometryManager.setAllUseBakedMaterials(enabled);
    }

    const materials = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
    store.setMaterials(materials);
    store.setSceneBake({ useBakedMaterials: enabled });
    this.refreshSceneTree();
  }

  public setBakePreserveGlass(preserveGlass: boolean): void {
    useLabStore.getState().setSceneBake({ preserveGlass });
  }

  public restoreSceneFromBake(): void {
    const targetRoot = this.assetRoot ?? this.sceneBuilder.userPrimitivesGroup;
    targetRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;

      if (this.sceneBakeSavedColors.has(obj.uuid)) {
        const prevColor = this.sceneBakeSavedColors.get(obj.uuid);
        if (prevColor) {
          obj.geometry.setAttribute('color', prevColor);
        } else {
          obj.geometry.deleteAttribute('color');
        }
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((mat) => {
        if (this.sceneBakeSavedVertexColorFlags.has(mat)) {
          (mat as THREE.MeshStandardMaterial).vertexColors =
            this.sceneBakeSavedVertexColorFlags.get(mat) ?? false;
          mat.needsUpdate = true;
        }
      });
    });

    const disposedUuids = this.meshGeometryManager.discardAllBakedMaterials();
    this.sceneBakeSavedColors.clear();
    this.sceneBakeAppliedAoColors.clear();
    this.sceneBakeSavedVertexColorFlags.clear();

    // Prune all disposed baked material slots from MaterialManager (0 Zombie Materials!)
    this.materialManager.pruneMaterials(disposedUuids);
    this.materialManager.pruneOrphanedBakedMaterials();
    const materials = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSceneBake({
      ...INITIAL_SCENE_BAKE,
      preserveGlass: store.sceneBake.preserveGlass,
      mode: store.sceneBake.mode,
      resolution: store.sceneBake.resolution,
    });
    if (store.selectedObjectUuid) {
      store.setSelectedMeshData(this.meshGeometryManager.getMeshDataInfo(store.selectedObjectUuid));
    }
    this.refreshSceneTree();
  }

  // --- Selection & Outliner Actions ---
  public selectObject(uuid: string | null): void {
    if (this.editModeManager.isActive() && this.editModeManager.getActiveMesh()?.uuid !== uuid) {
      const exited = this.editModeManager.exit();
      useLabStore.getState().setEditMode(exited);
    }

    const result = this.selectionManager.selectByUuid(uuid);
    this.syncSelectionSideEffects(result.objectUuid, result.firstMaterialUuid);
  }

  // --- Blender Scene Builder (Shift+A Lights & Primitives) + TransformControls ---
  public addSceneLight(kind: SceneLightKind): SceneLightInfo {
    const info = this.sceneBuilder.addLight(kind, undefined, this.cursor3D.getSnapshot());
    this.syncSceneBuilderState();
    this.selectObject(info.uuid);
    useLabStore.getState().setActivePropertiesTab('lights');
    return info;
  }

  public updateSceneLight(uuid: string, patch: Partial<SceneLightInfo>): void {
    this.sceneBuilder.updateLight(uuid, patch);
    const obj = this.sceneBuilder.getLightObject(uuid);
    const store = useLabStore.getState();
    store.setSceneElements(
      this.sceneBuilder.getLightInfos(),
      this.sceneBuilder.getPrimitiveInfos(),
    );
    if (obj && store.selectedObjectUuid === uuid) {
      store.setSelectedTransform(extractTransformSnapshot(obj));
    }
    this.refreshSceneTree();
  }

  public addScenePrimitive(kind: ScenePrimitiveKind): string {
    const { info, mesh } = this.sceneBuilder.addPrimitive(
      kind,
      undefined,
      this.cursor3D.getSnapshot(),
    );
    this.meshGeometryManager.registerMesh(mesh);
    const mats = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
    useLabStore.getState().setMaterials(mats);
    this.syncSceneBuilderState();
    this.selectObject(info.uuid);
    return info.name;
  }

  public updateSelectedTransform(patch: Partial<TransformSnapshot>): void {
    const store = useLabStore.getState();
    const uuid = store.selectedObjectUuid;
    const obj = this.selectionManager.getObjectByUuid(uuid);
    if (!obj) return;
    const space = store.viewport.transformSpace;
    applyTransformSnapshot(obj, patch, space);
    this.sceneBuilder.syncHelpers();
    store.setSelectedTransform(extractTransformSnapshot(obj, space));
    if ((obj as THREE.Light).isLight || this.sceneBuilder.isUserManaged(uuid)) {
      store.setSceneElements(
        this.sceneBuilder.getLightInfos(),
        this.sceneBuilder.getPrimitiveInfos(),
      );
    }
    if (this.assetRoot && (obj === this.assetRoot || this.assetRoot.getObjectByProperty('uuid', obj.uuid))) {
      this.renderPipeline.rebakeContactShadow();
    }
  }

  public duplicateSelectedObject(): { ok: boolean; message: string } {
    const uuid = useLabStore.getState().selectedObjectUuid;
    if (!uuid || !this.sceneBuilder.isUserManaged(uuid)) {
      return { ok: false, message: 'Select a Studio Light or Staging Object to duplicate.' };
    }
    const created = this.sceneBuilder.duplicateObject(uuid);
    if (!created) return { ok: false, message: 'Could not duplicate selection.' };

    if (created.kind === 'primitive') {
      const mesh = this.sceneBuilder.getPrimitiveMesh(created.uuid);
      if (mesh) this.meshGeometryManager.registerMesh(mesh);
      const mats = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
      useLabStore.getState().setMaterials(mats);
    }
    this.syncSceneBuilderState();
    this.selectObject(created.uuid);
    return { ok: true, message: 'Duplicated selected scene item' };
  }

  public deleteSelectedObject(): { ok: boolean; message: string } {
    const uuid = useLabStore.getState().selectedObjectUuid;
    if (!uuid) return { ok: false, message: 'Nothing selected.' };
    if (!this.sceneBuilder.isUserManaged(uuid)) {
      return {
        ok: false,
        message: 'Only added Studio Lights and Staging Objects can be deleted (press H to hide GLB parts).',
      };
    }
    if (this.editModeManager.isActive() && this.editModeManager.getActiveMesh()?.uuid === uuid) {
      useLabStore.getState().setEditMode(this.editModeManager.exit());
    }
    this.transformController.detach();
    this.selectionManager.clearSelection();
    this.meshGeometryManager.unregisterMesh(uuid);
    this.sceneBuilder.removeObject(uuid);

    const mats = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
    const store = useLabStore.getState();
    store.setMaterials(mats);
    store.setSelection(null, undefined, null);
    store.setSelectedTransform(null);
    this.syncSceneBuilderState();
    return { ok: true, message: 'Deleted selected item from scene' };
  }

  public setTransformMode(mode: TransformMode): void {
    this.transformController.setMode(mode);
    useLabStore.getState().setViewport({ transformMode: mode });
  }

  public startModalTransform(mode: 'translate' | 'rotate' | 'scale'): boolean {
    const store = useLabStore.getState();
    const uuid = store.selectedObjectUuid;
    let target = this.selectionManager.getObjectByUuid(uuid);
    // If nothing explicitly selected, fall back cleanly to the loaded assetRoot if present
    if (!target && this.assetRoot) {
      target = this.assetRoot;
    }
    if (!target) return false;

    const started = this.modalTransform.start({
      mode,
      target,
      camera: this.cameraRig.activeCamera,
      orientation: store.viewport.transformSpace,
      fallbackNormal: this.cursor3D.getSurfaceNormal(),
    });
    if (started) {
      this.cameraRig.controls.enabled = false;
      this.transformController.detach();
      this.transformController.setMode(mode);
      store.setViewport({ transformMode: mode });
    }
    return started;
  }

  public isModalTransformActive(): boolean {
    return this.modalTransform.isActive();
  }

  public handleModalKeyDown(e: KeyboardEvent): boolean {
    return this.modalTransform.handleKeyDown(e);
  }

  public resetCursor3D(): [number, number, number] {
    const pos = this.cursor3D.reset();
    useLabStore.getState().setViewport({ cursorPosition: pos });
    return pos;
  }

  public setCursor3D(
    pos: [number, number, number],
    normal?: [number, number, number],
  ): [number, number, number] {
    const nVec = normal ? new THREE.Vector3(normal[0], normal[1], normal[2]).normalize() : undefined;
    const next = this.cursor3D.setPosition(pos[0], pos[1], pos[2], nVec);
    useLabStore.getState().setViewport({ cursorPosition: next });
    return next;
  }

  public setCameraPose(opts: {
    position?: [number, number, number];
    target?: [number, number, number];
    instant?: boolean;
  }): void {
    this.cameraRig.setPose(opts.position, opts.target, opts.instant ?? true);
  }

  public getViewportDomElement(): HTMLElement {
    return this.renderer.domElement;
  }

  public getCameraSnapshot() {
    return this.cameraRig.getSnapshot();
  }

  public getDetailedSceneSummary(includeTree = true, includeUvDetails = true) {
    const store = useLabStore.getState();
    const bounds = new THREE.Box3();
    if (this.assetRoot) {
      this.assetRoot.updateMatrixWorld(true);
      bounds.union(new THREE.Box3().setFromObject(this.assetRoot));
    }
    const min = bounds.isEmpty() ? [0, 0, 0] : [bounds.min.x, bounds.min.y, bounds.min.z];
    const max = bounds.isEmpty() ? [0, 0, 0] : [bounds.max.x, bounds.max.y, bounds.max.z];
    const sizeVec = new THREE.Vector3();
    const centerVec = new THREE.Vector3();
    if (!bounds.isEmpty()) {
      bounds.getSize(sizeVec);
      bounds.getCenter(centerVec);
    }

    const meshes: Array<Record<string, unknown>> = [];
    const glassMap = new Map<
      string,
      {
        materialUuid: string;
        name: string;
        transmission: number;
        opacity: number;
        ior: number;
        transparent: boolean;
        meshNames: string[];
      }
    >();

    let totalTris = 0;
    let totalVerts = 0;
    const collect = (root: THREE.Object3D | null) => {
      if (!root) return;
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
        const geo = obj.geometry;
        const verts = geo.getAttribute('position')?.count ?? 0;
        const tris = geo.index ? Math.floor(geo.index.count / 3) : Math.floor(verts / 3);
        totalVerts += verts;
        totalTris += tris;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        let meshIsGlass = false;
        for (const m of mats) {
          if (!m) continue;
          if (isOpticalOrTransparentMaterial(m)) {
            meshIsGlass = true;
            const phys = m as THREE.MeshPhysicalMaterial;
            let entry = glassMap.get(m.uuid);
            if (!entry) {
              entry = {
                materialUuid: m.uuid,
                name: m.name || m.type,
                transmission: phys.isMeshPhysicalMaterial ? phys.transmission : 0,
                opacity: m.opacity,
                ior: phys.isMeshPhysicalMaterial ? phys.ior : 1.5,
                transparent: m.transparent,
                meshNames: [],
              };
              glassMap.set(m.uuid, entry);
            }
            entry.meshNames.push(obj.name || obj.uuid);
          }
        }
        const uv = includeUvDetails ? inspectUv0(geo) : null;
        const meshInfo = this.meshGeometryManager.getMeshDataInfo(obj.uuid);
        meshes.push({
          uuid: obj.uuid,
          name: obj.name || `Mesh_${obj.id}`,
          visible: obj.visible,
          vertices: verts,
          triangles: tris,
          hasUv: Boolean(geo.getAttribute('uv')),
          hasUv1: Boolean(geo.getAttribute('uv1')),
          uvBounds: uv
            ? {
                minU: Number(uv.minU.toFixed(3)),
                maxU: Number(uv.maxU.toFixed(3)),
                minV: Number(uv.minV.toFixed(3)),
                maxV: Number(uv.maxV.toFixed(3)),
                outOfUnitRange: uv.outOfUnitRange,
                outOfRangeTriangleRatio: Number(uv.outOfRangeTriangleRatio.toFixed(3)),
              }
            : undefined,
          materialNames: mats.filter(Boolean).map((m) => m.name || m.type),
          isGlass: meshIsGlass,
          hasBakedTexture: Boolean(meshInfo?.hasBakedTexture),
        });
      });
    };
    collect(this.assetRoot);
    collect(this.sceneBuilder.userPrimitivesGroup);

    const glassSummary = Array.from(glassMap.values());
    return {
      asset: {
        name: this.currentMetadata?.assetName ?? null,
        sourceType: this.currentMetadata?.sourceType ?? null,
        bounds: {
          min: min.map((n) => Number(n.toFixed(3))),
          max: max.map((n) => Number(n.toFixed(3))),
          size: [sizeVec.x, sizeVec.y, sizeVec.z].map((n) => Number(n.toFixed(3))),
          center: [centerVec.x, centerVec.y, centerVec.z].map((n) => Number(n.toFixed(3))),
        },
      },
      counts: {
        meshes: meshes.length,
        triangles: totalTris,
        vertices: totalVerts,
        materials: store.materials.length,
        glassMaterials: glassSummary.length,
        animations: store.animation.clips.length,
        lights: store.sceneLights.length,
        primitives: store.scenePrimitives.length,
      },
      meshes,
      glassSummary,
      sceneTree: includeTree ? store.sceneTree : undefined,
      animations: store.animation.clips.map((c) => ({
        index: c.index,
        name: c.name,
        duration: c.duration,
        trackCount: c.trackCount,
      })),
      lights: store.sceneLights,
      primitives: store.scenePrimitives,
      lighting: store.lighting,
      giVolume: store.giVolume,
      sceneBake: store.sceneBake,
      camera: this.cameraRig.getSnapshot(),
      cursor3D: this.cursor3D.getSnapshot(),
      runtime: store.diagnosticsRuntime,
    };
  }

  public getMaterialDiff() {
    return this.materialManager.getMaterialDiff();
  }

  public setShowCursor(visible: boolean): void {
    this.cursor3D.setVisible(visible);
    useLabStore.getState().setViewport({ showCursor: visible });
  }

  public setLightBeamLength(length: LightBeamLength): void {
    this.sceneBuilder.setLightBeamLength(length);
    useLabStore.getState().setViewport({ lightBeamLength: length });
  }

  public setTransformSpace(space: TransformSpace): void {
    this.transformController.setSpace(space);
    const store = useLabStore.getState();
    store.setViewport({ transformSpace: space });
    const obj = this.selectionManager.getSelectedObject();
    if (obj) {
      store.setSelectedTransform(extractTransformSnapshot(obj, space));
    }
  }

  public setShowLightHelpers(show: boolean): void {
    this.sceneBuilder.setShowLightHelpers(show);
    useLabStore.getState().setViewport({ showLightHelpers: show });
  }

  private syncSceneBuilderState(): void {
    const lights = this.sceneBuilder.getLightInfos();
    const prims = this.sceneBuilder.getPrimitiveInfos();
    // Suppress ContactShadowManager's invisible shadowCatcher whenever a real Studio Floor / Cyclorama exists
    this.renderPipeline.contactShadows.setShadowCatcherSuppressed(
      this.sceneBuilder.hasVisibleFloorPrimitive(),
    );
    useLabStore.getState().setSceneElements(lights, prims);
    this.refreshSceneTree();
  }

  // --- Blender Edit Mode (Tab) & Multi-Material Assign ---
  public toggleEditMode(): { ok: boolean; active: boolean; message?: string } {
    if (this.editModeManager.isActive()) {
      const prevMeshUuid = this.editModeManager.getActiveMesh()?.uuid ?? null;
      const state = this.editModeManager.exit();
      useLabStore.getState().setEditMode(state);
      if (prevMeshUuid) {
        const res = this.selectionManager.selectByUuid(prevMeshUuid);
        this.syncSelectionSideEffects(res.objectUuid, res.firstMaterialUuid);
      }
      return { ok: true, active: false };
    }

    const selected = this.selectionManager.getSelectedObject();
    let targetMesh: THREE.Mesh | null =
      selected && (selected as THREE.Mesh).isMesh ? (selected as THREE.Mesh) : null;

    // Convenience: if a Group is selected, enter Edit Mode on its first child Mesh
    if (!targetMesh && selected) {
      selected.traverse((child) => {
        if (!targetMesh && (child as THREE.Mesh).isMesh) {
          targetMesh = child as THREE.Mesh;
        }
      });
    }

    // Convenience: if nothing selected yet, pick the first mesh in the asset
    if (!targetMesh && this.assetRoot) {
      this.assetRoot.traverse((child) => {
        if (!targetMesh && (child as THREE.Mesh).isMesh) {
          targetMesh = child as THREE.Mesh;
        }
      });
    }

    if (!targetMesh) {
      return { ok: false, active: false, message: 'Select a mesh object to enter Edit Mode.' };
    }

    if ((targetMesh as THREE.SkinnedMesh).isSkinnedMesh) {
      return {
        ok: false,
        active: false,
        message: 'Edit Mode vertex/face assign is not supported on rigged SkinnedMesh yet.',
      };
    }

    // Select that mesh in store, detach TransformControls & hide Object Mode rim during Edit Mode
    this.transformController.detach();
    const sel = this.selectionManager.selectByUuid(targetMesh.uuid);
    this.selectionManager.clearSelection();
    const editState = this.editModeManager.enter(targetMesh);

    const store = useLabStore.getState();
    store.setSelection(
      targetMesh.uuid,
      sel.firstMaterialUuid ?? undefined,
      this.meshGeometryManager.getMeshDataInfo(targetMesh.uuid),
    );
    store.setEditMode(editState);
    return { ok: true, active: true };
  }

  public setEditSelectionMode(mode: EditSelectionMode): void {
    const state = this.editModeManager.setSelectionMode(mode);
    useLabStore.getState().setEditMode(state);
  }

  public setBoxSelectActive(active: boolean): void {
    const state = this.editModeManager.setBoxSelectActive(active);
    useLabStore.getState().setEditMode(state);
  }

  public performBoxSelect(rect: ScreenBoxRect, additive: boolean): void {
    const state = this.editModeManager.boxSelect(
      rect,
      this.renderer.domElement,
      this.cameraRig.activeCamera,
      additive,
    );
    useLabStore.getState().setEditMode(state);
  }

  public editSelectAllToggle(): void {
    const state = this.editModeManager.selectAllToggle();
    useLabStore.getState().setEditMode(state);
  }

  public editDeselectAll(): void {
    const state = this.editModeManager.deselectAll();
    useLabStore.getState().setEditMode(state);
  }

  public editInvertSelection(): void {
    const state = this.editModeManager.invertSelection();
    useLabStore.getState().setEditMode(state);
  }

  public editSelectLinked(): void {
    const state = this.editModeManager.selectLinked();
    useLabStore.getState().setEditMode(state);
  }

  public createNewMaterial(name?: string): string {
    const { materials, newMaterialUuid } = this.materialManager.createNewMaterial(name);
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMaterialUuid(newMaterialUuid);
    return newMaterialUuid;
  }

  public createMaterialFromPreset(presetId: string): string {
    const { materials, newMaterialUuid } = this.materialManager.createMaterialFromPreset(presetId);
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMaterialUuid(newMaterialUuid);
    return newMaterialUuid;
  }

  public applyMaterialPreset(materialUuid: string, presetId: string): void {
    const { materials, activeMaterialUuid } = this.materialManager.applyPreset(
      materialUuid,
      presetId,
    );
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMaterialUuid(activeMaterialUuid);
    store.setComparingOriginal(this.materialManager.isComparingOriginal());
    this.refreshSceneTree();
  }

  public assignMaterialToActiveTarget(materialUuid: string): {
    ok: boolean;
    message: string;
  } {
    const mat = this.materialManager.getThreeMaterial(materialUuid);
    if (!mat) return { ok: false, message: 'Material not found.' };

    // 1. Edit Mode: assign material to selected faces/vertices!
    if (this.editModeManager.isActive()) {
      const mesh = this.editModeManager.getActiveMesh();
      const { assignedFaces, state } = this.editModeManager.assignMaterialToSelection(mat);
      if (assignedFaces === 0) {
        return {
          ok: false,
          message: 'Select one or more vertices or faces in Edit Mode before clicking Assign.',
        };
      }
      const materials = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
      const store = useLabStore.getState();
      store.setMaterials(materials);
      store.setEditMode(state);
      if (mesh) {
        store.setSelectedMeshData(this.meshGeometryManager.getMeshDataInfo(mesh.uuid));
      }
      this.refreshSceneTree();
      return {
        ok: true,
        message: `Assigned "${mat.name}" to ${assignedFaces} selected face${assignedFaces === 1 ? '' : 's'}`,
      };
    }

    // 2. Object Mode: assign material to the selected mesh object!
    const selectedUuid = useLabStore.getState().selectedObjectUuid;
    const obj = this.selectionManager.getObjectByUuid(selectedUuid);
    const mesh = obj && (obj as THREE.Mesh).isMesh ? (obj as THREE.Mesh) : null;
    if (!mesh) {
      return { ok: false, message: 'Select a mesh object in the Viewport or Outliner first.' };
    }

    const materials = this.materialManager.assignMaterialToMesh(mesh, materialUuid);
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMeshData(this.meshGeometryManager.getMeshDataInfo(mesh.uuid));
    this.refreshSceneTree();
    return {
      ok: true,
      message: `Assigned "${mat.name}" to object "${mesh.name || 'Mesh'}"`,
    };
  }

  // --- Mesh Geometry & Normals Smoothing (Flat / Smooth / Auto Smooth) ---
  public setMeshNormalsShading(meshUuid: string, mode: MeshNormalsMode, angle?: number): void {
    const wasEditingThis =
      this.editModeManager.isActive() && this.editModeManager.getActiveMesh()?.uuid === meshUuid;
    if (wasEditingThis) {
      this.editModeManager.exit();
    }

    const info = this.meshGeometryManager.setNormalsShading(meshUuid, mode, angle);

    if (wasEditingThis) {
      const mesh = this.meshGeometryManager.getMesh(meshUuid);
      if (mesh) {
        const editState = this.editModeManager.enter(mesh);
        useLabStore.getState().setEditMode(editState);
      }
    } else if (useLabStore.getState().selectedObjectUuid === meshUuid) {
      this.selectionManager.selectByUuid(meshUuid);
    }
    useLabStore.getState().setSelectedMeshData(info);
  }

  public resetMeshGeometry(meshUuid: string): void {
    if (this.editModeManager.isActive()) {
      useLabStore.getState().setEditMode(this.editModeManager.exit());
    }
    const info = this.meshGeometryManager.resetMeshGeometry(meshUuid);

    const materials = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
    useLabStore.getState().setMaterials(materials);
    if (useLabStore.getState().selectedObjectUuid === meshUuid) {
      this.selectionManager.selectByUuid(meshUuid);
    }
    useLabStore.getState().setSelectedMeshData(info);
    this.refreshSceneTree();
  }

  // --- GPU UV-Space Texture Pre-Baker (Web Guarantee) ---
  public bakeMeshTexture(
    meshUuid: string,
    resolution: BakeResolution,
    targetMode: BakeTargetMode,
  ): { ok: boolean; message: string } {
    const mesh = this.meshGeometryManager.getMesh(meshUuid);
    if (!mesh) return { ok: false, message: 'Select a mesh to pre-bake.' };

    if (this.editModeManager.isActive()) {
      useLabStore.getState().setEditMode(this.editModeManager.exit());
    }

    const result = this.textureBaker.bakeMesh({
      renderer: this.renderer,
      mesh,
      camera: this.cameraRig.activeCamera,
      lighting: this.lightingManager.getState(),
      resolution,
      targetMode,
      sceneLights: this.sceneBuilder.getLightInfos(),
      giBounce: this.giVolume.getDirectionalBounceSummary(),
    });

    const applied = this.meshGeometryManager.applyBakedMaterial(
      meshUuid,
      result.material,
      result.previewDataUrl,
      result.ownedTextures,
      true,
    );
    if (applied.replacedMaterialUuid) {
      this.materialManager.pruneMaterials([applied.replacedMaterialUuid]);
    }

    const materials = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMeshData(applied.info);
    this.refreshSceneTree();

    return {
      ok: true,
      message: `Pre-baked ${resolution}×${resolution} texture for "${mesh.name}"${result.repackedUv1 ? ' (auto-packed UV1)' : result.generatedUv ? ' (auto-generated UVs)' : ''}`,
    };
  }

  public restoreMeshFromBake(meshUuid: string): void {
    const { info, disposedMaterialUuid } = this.meshGeometryManager.restoreLiveMaterialFromBake(meshUuid);
    if (disposedMaterialUuid) {
      this.materialManager.pruneMaterials([disposedMaterialUuid]);
    }
    const materials = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMeshData(info);
    this.refreshSceneTree();
  }

  public downloadBakedTexturePng(meshUuid: string): boolean {
    const dataUrl = this.meshGeometryManager.getBakedPreviewDataUrl(meshUuid);
    const mesh = this.meshGeometryManager.getMesh(meshUuid);
    if (!dataUrl || !mesh) return false;
    const link = document.createElement('a');
    link.href = dataUrl;
    const clean = (mesh.name || 'mesh').replace(/[^a-zA-Z0-9_-]+/g, '_');
    link.download = `${clean}_prebaked.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  }

  private syncVisibilitySideEffects(): void {
    this.sceneBuilder.syncHelpers();
    this.renderPipeline.contactShadows.setShadowCatcherSuppressed(
      this.sceneBuilder.hasVisibleFloorPrimitive(),
    );
    const selected = this.selectionManager.getSelectedObject();
    if (selected && !selected.visible) {
      this.transformController.detach();
    } else if (selected && !this.editModeManager.isActive()) {
      this.transformController.attach(selected);
    }
    useLabStore
      .getState()
      .setSceneElements(
        this.sceneBuilder.getLightInfos(),
        this.sceneBuilder.getPrimitiveInfos(),
      );
    this.refreshSceneTree();
  }

  public toggleObjectVisibility(uuid: string): void {
    this.selectionManager.toggleVisibility(uuid);
    this.syncVisibilitySideEffects();
  }

  public hideSelectedObject(): void {
    if (this.selectionManager.hideSelected()) {
      this.syncVisibilitySideEffects();
    }
  }

  public unhideAllObjects(): void {
    if (this.selectionManager.unhideAll() > 0) {
      this.syncVisibilitySideEffects();
    }
  }

  private refreshSceneTree(): void {
    const tree = this.selectionManager.buildSceneTree(
      this.materialManager.getModifiedMaterialUuids(),
    );
    useLabStore.getState().setSceneTree(tree);
  }

  // --- Material Actions ---
  public selectMaterial(uuid: string): void {
    useLabStore.getState().setSelectedMaterialUuid(uuid);
  }

  public updateMaterialProperty<K extends keyof MaterialEditableValues>(
    uuid: string,
    key: K,
    value: MaterialEditableValues[K],
  ): void {
    const materials = this.materialManager.updateProperty(uuid, key, value);
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setComparingOriginal(this.materialManager.isComparingOriginal());
    this.refreshSceneTree();
  }

  public resetMaterialProperty(uuid: string, key: keyof MaterialEditableValues): void {
    const materials = this.materialManager.resetProperty(uuid, key);
    useLabStore.getState().setMaterials(materials);
    this.refreshSceneTree();
  }

  public resetMaterial(uuid: string): void {
    const { materials, activeMaterialUuid } = this.materialManager.resetMaterial(uuid);
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMaterialUuid(activeMaterialUuid);
    this.refreshSceneTree();
  }

  public resetAllMaterials(): void {
    const materials = this.materialManager.resetAllMaterials();
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setComparingOriginal(false);
    if (materials.length > 0 && !materials.some((m) => m.uuid === store.selectedMaterialUuid)) {
      store.setSelectedMaterialUuid(materials[0].uuid);
    }
    this.refreshSceneTree();
  }

  public upgradeMaterialToPhysical(uuid: string): void {
    const { materials, newMaterialUuid } = this.materialManager.upgradeToPhysical(uuid);
    const store = useLabStore.getState();
    store.setMaterials(materials);
    store.setSelectedMaterialUuid(newMaterialUuid);
    this.refreshSceneTree();
  }

  public setCompareOriginal(compare: boolean): void {
    const active = this.materialManager.setCompareOriginal(compare);
    useLabStore.getState().setComparingOriginal(active);
  }

  // --- Animation Actions ---
  public selectAnimationClip(index: number | null, autoPlay?: boolean): void {
    const state = this.animationManager.selectClip(index, autoPlay);
    useLabStore.getState().setAnimation(state);
  }

  public toggleLayeredAnimationClip(index: number): void {
    const state = this.animationManager.toggleLayeredClip(index);
    useLabStore.getState().setAnimation(state);
  }

  public toggleMuteAnimationObject(targetName: string): void {
    const state = this.animationManager.toggleMuteObject(targetName);
    useLabStore.getState().setAnimation(state);
  }

  public toggleSoloAnimationObject(targetName: string): void {
    const state = this.animationManager.toggleSoloObject(targetName);
    useLabStore.getState().setAnimation(state);
  }

  public splitActiveAnimationByObject(trimToActiveWindow = true): number {
    const { createdCount, state } =
      this.animationManager.splitActiveClipByObject(trimToActiveWindow);
    useLabStore.getState().setAnimation(state);
    if (this.assetRoot && this.currentMetadata) {
      const staticDiag = collectStaticDiagnostics(
        this.assetRoot,
        this.animationManager.getClips(),
        this.currentMetadata,
      );
      useLabStore.setState({ diagnosticsStatic: staticDiag });
    }
    return createdCount;
  }

  public toggleAnimationPlay(): void {
    const state = this.animationManager.togglePlay();
    useLabStore.getState().setAnimation(state);
  }

  public stopAnimation(): void {
    const state = this.animationManager.stop();
    useLabStore.getState().setAnimation(state);
  }

  public setAnimationSpeed(speed: number): void {
    const state = this.animationManager.setSpeed(speed);
    useLabStore.getState().setAnimation(state);
  }

  public setAnimationLoopMode(mode: LoopMode): void {
    const state = this.animationManager.setLoopMode(mode);
    useLabStore.getState().setAnimation(state);
  }

  public seekAnimation(seconds: number): void {
    const state = this.animationManager.seek(seconds);
    useLabStore.getState().setAnimation(state);
  }

  // --- Export Actions ---
  public async exportModifiedGlb(): Promise<string> {
    if (!this.assetRoot || !this.currentMetadata) {
      throw new Error('No 3D asset is currently loaded.');
    }

    // Ensure edited materials are active (not Compare Original) during export
    const wasComparing = this.materialManager.isComparingOriginal();
    if (wasComparing) {
      this.materialManager.setCompareOriginal(false);
    }

    try {
      return await this.exportManager.exportGlb(
        this.assetRoot,
        this.animationManager.getClips(),
        this.currentMetadata.assetName,
      );
    } finally {
      if (wasComparing) {
        this.materialManager.setCompareOriginal(true);
      }
    }
  }

  public getWebsiteExportConfig(): WebsiteExportConfig {
    return this.exportManager.buildWebsiteConfig({
      assetName: this.currentMetadata?.assetName ?? 'untitled.glb',
      lighting: this.lightingManager.getState(),
      renderQuality: this.renderPipeline.getState(),
      contactShadowFootprint: this.renderPipeline.contactShadows.hasBakedShadow()
        ? this.renderPipeline.contactShadows.getFootprint()
        : null,
      sceneLights: this.sceneBuilder.getLightInfos(),
      scenePrimitives: this.sceneBuilder.getPrimitiveInfos(),
      camera: this.cameraRig.getSnapshot(),
      materialOverrides: this.materialManager.getMaterialDiff(),
    });
  }

  public async downloadContactShadowPng(): Promise<string> {
    if (this.assetRoot && !this.renderPipeline.contactShadows.hasBakedShadow()) {
      this.renderPipeline.rebakeContactShadow();
    }
    const pngBytes = await this.renderPipeline.contactShadows.exportPngBytes();
    if (!pngBytes) {
      throw new Error('Load a 3D asset first to capture its real contact shadow.');
    }
    const slug = slugifyAssetName(this.currentMetadata?.assetName ?? 'asset');
    const filename = `${slug}_contact_shadow.png`;
    triggerDownload(new Blob([pngBytes.buffer as ArrayBuffer], { type: 'image/png' }), filename);
    return filename;
  }

  public async buildWebBundleBlob(
    options: BundleExportOptions,
    onProgress?: (progress: BundleExportProgress) => void,
  ): Promise<{ blob: Blob; result: BundleExportResult }> {
    if (!this.assetRoot || !this.currentMetadata) {
      throw new Error('Load a 3D asset (or Demo Rig) before exporting a multi-tier Web Bundle.');
    }

    const wasComparing = this.materialManager.isComparingOriginal();
    if (wasComparing) {
      this.materialManager.setCompareOriginal(false);
    }

    // Temporarily switch off active viewport bake so High tier exports pristine PBR and Low tier isn't double-baked!
    const bakeState = useLabStore.getState().sceneBake;
    const wasUsingBake = bakeState.isBaked && bakeState.useBakedMaterials;
    if (wasUsingBake) {
      this.setUseBakedMaterials(false);
    }

    try {
      if (options.includeContactShadow && !this.renderPipeline.contactShadows.hasBakedShadow()) {
        this.renderPipeline.rebakeContactShadow();
      }
      const contactShadowPng = options.includeContactShadow
        ? await this.renderPipeline.contactShadows.exportPngBytes()
        : null;

      return await this.bundleExporter.buildWebBundleBlob({
        renderer: this.renderer,
        camera: this.cameraRig.activeCamera,
        assetRoot: this.assetRoot,
        animations: this.animationManager.getClips(),
        lighting: this.lightingManager.getState(),
        renderQuality: this.renderPipeline.getState(),
        config: this.getWebsiteExportConfig(),
        contactShadowPng,
        giBounce: this.giVolume.getDirectionalBounceSummary(),
        options,
        onProgress,
      });
    } finally {
      if (wasUsingBake) {
        this.setUseBakedMaterials(true);
      }
      if (wasComparing) {
        this.materialManager.setCompareOriginal(true);
      }
    }
  }

  public async exportWebBundle(
    options: BundleExportOptions,
    onProgress?: (progress: BundleExportProgress) => void,
  ): Promise<BundleExportResult> {
    const { blob, result } = await this.buildWebBundleBlob(options, onProgress);
    triggerDownload(blob, result.filename);
    return result;
  }

  public async importWebsiteConfigFile(file: File): Promise<void> {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<WebsiteExportConfig>;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid Preview Lab scene config JSON.');
    }

    if (parsed.lighting) {
      if (parsed.lighting.preset) {
        this.lightingManager.applyPreset(parsed.lighting.preset, false);
      }
      // Never inject phantom customEnvName without the actual HDR/EXR file loaded
      const sanitizedLighting = { ...parsed.lighting, customEnvName: null };
      const nextLighting = this.lightingManager.updateSettings(sanitizedLighting);
      useLabStore.getState().setLighting(nextLighting);
    }

    if (Array.isArray(parsed.sceneLights) || Array.isArray(parsed.scenePrimitives)) {
      this.transformController.detach();
      this.sceneBuilder.importSceneElements(parsed.sceneLights, parsed.scenePrimitives);
      this.sceneBuilder.userPrimitivesGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          this.meshGeometryManager.registerMesh(obj as THREE.Mesh);
        }
      });
      const mats = this.materialManager.syncMeshReferences(this.buildCombinedMaterialRoot());
      useLabStore.getState().setMaterials(mats);
      this.syncSceneBuilderState();
    }

    if (parsed.studioShading) {
      this.updateRenderQuality({
        contactShadow: parsed.studioShading.contactShadow,
        contactShadowOpacity: parsed.studioShading.contactShadowOpacity,
        gtaoEnabled: parsed.studioShading.gtaoEnabled,
        gtaoIntensity: parsed.studioShading.gtaoIntensity,
        gtaoRadius: parsed.studioShading.gtaoRadius,
        bounceProbeEnabled: parsed.studioShading.bounceProbeEnabled,
        bounceIntensity: parsed.studioShading.bounceIntensity,
      });
    }

    if (parsed.camera) {
      this.cameraRig.setProjection(parsed.camera.projection ?? 'perspective');
      this.cameraRig.setFov(parsed.camera.fov ?? 45);
      if (Array.isArray(parsed.camera.position) && parsed.camera.position.length === 3) {
        this.cameraRig.activeCamera.position.set(...parsed.camera.position);
      }
      if (Array.isArray(parsed.camera.target) && parsed.camera.target.length === 3) {
        this.cameraRig.controls.target.set(...parsed.camera.target);
      }
      this.cameraRig.controls.update();
      useLabStore.getState().setViewport({
        projection: this.cameraRig.getProjection(),
        fov: this.cameraRig.getFov(),
      });
    }
  }

  public getWebsiteThreeJsSnippet(): string {
    return this.exportManager.generateThreeJsSnippet(
      this.getWebsiteExportConfig(),
      this.renderPipeline.getState(),
    );
  }

  public downloadWebsiteConfigJson(): string {
    return this.exportManager.downloadWebsiteConfigJson(this.getWebsiteExportConfig());
  }

  public getMaterialDiffJson(): string {
    return JSON.stringify(this.materialManager.getMaterialDiff(), null, 2);
  }

  // --- Main Render Loop ---
  private startLoop(): void {
    const frame = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(frame);

      const now = performance.now();
      const dt = Math.min((now - this.lastFrameTime) / 1000, 0.1);
      this.lastFrameTime = now;

      this.cameraRig.update();

      const animTime = this.animationManager.update(dt);
      if (useLabStore.getState().animation.isPlaying && now - this.lastAnimSyncTime >= 33) {
        this.lastAnimSyncTime = now;
        useLabStore.getState().setAnimation({ currentTime: animTime });
      }

      this.selectionManager.updateOverlayTransform();
      this.editModeManager.syncTransform();
      this.cursor3D.updateForCamera(this.cameraRig.activeCamera);

      // Accumulate exact draw calls across passes (including EffectComposer) once per frame
      this.renderer.info.autoReset = false;
      this.renderer.info.reset();

      // Never render raycast-only light pick proxies (prevents GTAO & reflection contamination while keeping picking active!)
      const pickProxies = this.sceneBuilder.getPickProxiesGroup();
      const prevPickVis = pickProxies.visible;
      pickProxies.visible = false;

      // Render using Solid/Wireframe clean per-mesh override OR Studio Ultra/Standard/Basic pipeline
      try {
        if (this.shadingMode !== 'rendered') {
          const overrideMat =
            this.shadingMode === 'solid' ? this.solidClayMaterial : this.wireframeOverrideMaterial;
          const savedMaterials: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
          const applyOverride = (root: THREE.Object3D | null) => {
            if (!root) return;
            root.traverse((obj) => {
              if (obj instanceof THREE.Mesh) {
                savedMaterials.push({ mesh: obj, mat: obj.material });
                obj.material = overrideMat;
              }
            });
          };
          const prevContactVis = this.renderPipeline.contactShadows.group.visible;
          this.renderPipeline.contactShadows.group.visible = false;
          applyOverride(this.assetRoot);
          applyOverride(this.sceneBuilder.userPrimitivesGroup);
          try {
            this.renderer.render(this.scene, this.cameraRig.activeCamera);
          } finally {
            for (const item of savedMaterials) {
              item.mesh.material = item.mat;
            }
            this.renderPipeline.contactShadows.group.visible = prevContactVis;
          }
        } else {
          const allowPost = this.lightingManager.getState().backgroundMode !== 'transparent';
          this.renderPipeline.render(this.cameraRig.activeCamera, allowPost);
        }
      } finally {
        pickProxies.visible = prevPickVis;
      }

      // Sync 3D Navigation Gizmo directly without React state churn
      const camQ = this.cameraRig.activeCamera.quaternion;
      this.gizmoListeners.forEach((cb) => cb(camQ));

      const telemetry = this.telemetryTracker.tick(this.renderer);
      if (telemetry) {
        useLabStore.getState().setDiagnosticsRuntime(telemetry);
      }
    };

    this.rafId = requestAnimationFrame(frame);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    window.removeEventListener('pointermove', this.onWindowPointerMoveBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onCanvasContextMenuBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onCanvasPointerDownBound, true);
    this.renderer.domElement.removeEventListener('pointerup', this.onCanvasPointerUpBound);

    if (this.editModeManager.isActive()) {
      this.editModeManager.exit();
    }
    this.animationManager.dispose();
    this.modalTransform.dispose();
    this.cursor3D.dispose();
    this.transformController.dispose();
    this.sceneBuilder.dispose();
    this.giVolume.dispose();
    this.bounceProbe.dispose();
    this.renderPipeline.dispose();
    this.editModeManager.dispose();
    this.textureBaker.dispose();
    this.bundleExporter.dispose();
    this.meshGeometryManager.dispose();
    this.selectionManager.dispose();
    this.lightingManager.dispose();
    this.assetLoader.dispose();
    this.cameraRig.dispose();

    if (this.editModeManager.isActive()) {
      this.editModeManager.exit();
    }

    if (this.assetRoot) {
      this.scene.remove(this.assetRoot);
      disposeObject3D(this.assetRoot);
      this.assetRoot = null;
    }

    this.solidClayMaterial.dispose();
    this.wireframeOverrideMaterial.dispose();
    this.gridHelper.dispose();
    this.axesHelper.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
