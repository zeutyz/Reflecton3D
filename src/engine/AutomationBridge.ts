import { useLabStore } from '@/store/useLabStore';
import type { PreviewEngine } from './PreviewEngine';
import type {
  BakeResolution,
  BundleExportOptions,
  CameraProjection,
  CameraViewPreset,
  LightingPresetId,
  LightingState,
  MaterialEditableValues,
  RenderQualityState,
  RenderTier,
  SceneBakeMode,
  SceneLightInfo,
  SceneLightKind,
  ScenePrimitiveKind,
  ShadingMode,
  TransformSpace,
} from '@/types/lab';

export interface Reflecton3DAutomationBridge {
  readonly version: '1.0.0';
  isReady(): boolean;
  getCapabilities(): {
    planePrimitive: boolean;
    preserveGlassBake: boolean;
    toggleBakedMaterials: boolean;
    giBounces: boolean;
  };
  waitForFrames(count?: number): Promise<{ frames: number; telemetry: unknown }>;
  getViewportRect(): { x: number; y: number; width: number; height: number } | null;
  loadDemoRig(): Promise<unknown>;
  loadFromUrls(files: Array<{ name: string; url: string; mime?: string }>): Promise<unknown>;
  loadEnvironmentFromUrl(file: { name: string; url: string }): Promise<LightingState>;
  getSceneSummary(opts?: { includeTree?: boolean; includeUvDetails?: boolean }): unknown;
  inspectMaterials(opts?: {
    filter?: string;
    onlyGlass?: boolean;
    onlyModified?: boolean;
    compareOriginal?: boolean;
    edit?: {
      materialTarget: string;
      properties?: Partial<MaterialEditableValues>;
      presetId?: string;
      upgradeToPhysical?: boolean;
      reset?: boolean;
    };
  }): unknown;
  setCameraView(opts: {
    preset?: CameraViewPreset;
    frame?: string;
    position?: [number, number, number];
    target?: [number, number, number];
    projection?: CameraProjection;
    fov?: number;
    shading?: ShadingMode;
    renderTier?: RenderTier;
    showGrid?: boolean;
    showAxes?: boolean;
    showLightHelpers?: boolean;
    showSelectionOverlay?: boolean;
    instant?: boolean;
  }): unknown;
  addSceneObject(opts: {
    category: 'light' | 'primitive';
    kind: SceneLightKind | ScenePrimitiveKind;
    position?: [number, number, number];
    rotationDeg?: [number, number, number];
    scale?: [number, number, number];
  }): unknown;
  transformObject(opts: {
    target?: string | null;
    action?: 'select' | 'transform' | 'duplicate' | 'delete' | 'toggle_visibility' | 'reset_cursor';
    mode?: 'set' | 'delta';
    space?: TransformSpace;
    position?: [number, number, number];
    rotationDeg?: [number, number, number];
    scale?: [number, number, number];
    normal?: [number, number, number];
    cursorVisible?: boolean;
  }): unknown;
  configureWorld(opts: {
    preset?: LightingPresetId;
    clearCustomEnv?: boolean;
    renderQuality?: Partial<RenderQualityState>;
  } & Partial<LightingState>): unknown;
  configureLight(opts: { target: string } & Partial<SceneLightInfo>): unknown;
  configureGIProbes(opts: {
    action?: 'auto_fit' | 'configure' | 'bake' | 'clear';
    scope?: 'scene' | 'selected';
    density?: [number, number, number];
    margin?: number;
    bounces?: number;
    bounceIntensity?: number;
    visible?: boolean;
    calculate?: boolean;
  }): Promise<unknown>;
  bakeScene(opts: {
    action?: 'bake' | 'toggle' | 'restore';
    mode?: SceneBakeMode;
    resolution?: BakeResolution;
    preserveGlass?: boolean;
    showBaked?: boolean;
  }): Promise<unknown>;
  exportWebBundleToUploadUrl(uploadUrl: string, options: BundleExportOptions): Promise<unknown>;
}

declare global {
  interface Window {
    __reflecton3d?: Reflecton3DAutomationBridge;
  }
}

function resolveObjectUuid(target: string | null | undefined): string | null {
  const store = useLabStore.getState();
  if (target === null) return null;
  if (!target || target === 'selected') return store.selectedObjectUuid;

  // Match lights
  for (const l of store.sceneLights) {
    if (l.uuid === target || l.name === target) return l.uuid;
  }
  // Match primitives
  for (const p of store.scenePrimitives) {
    if (p.uuid === target || p.name === target) return p.uuid;
  }
  // Walk sceneTree for exact UUID or name match, then case-insensitive substring
  const flat: { uuid: string; name: string }[] = [];
  const walk = (nodes: typeof store.sceneTree) => {
    for (const n of nodes) {
      flat.push({ uuid: n.uuid, name: n.name });
      if (n.children?.length) walk(n.children);
    }
  };
  walk(store.sceneTree);

  const exact = flat.find((n) => n.uuid === target || n.name === target);
  if (exact) return exact.uuid;
  const lower = target.toLowerCase();
  const fuzzy = flat.find((n) => n.name.toLowerCase().includes(lower));
  return fuzzy?.uuid ?? null;
}

export function attachAutomationBridge(engine: PreviewEngine): () => void {
  const bridge: Reflecton3DAutomationBridge = {
    version: '1.0.0',
    isReady: () => true,
    getCapabilities: () => ({
      planePrimitive: true,
      preserveGlassBake: true,
      toggleBakedMaterials: true,
      giBounces: true,
    }),

    async waitForFrames(count = 4) {
      const n = Math.max(1, Math.min(60, Math.round(count)));
      for (let i = 0; i < n; i++) {
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
      }
      return { frames: n, telemetry: useLabStore.getState().diagnosticsRuntime };
    },

    getViewportRect() {
      const el = engine.getViewportDomElement();
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    },

    async loadDemoRig() {
      const start = performance.now();
      engine.loadDemoAsset();
      await bridge.waitForFrames(3);
      const summary = engine.getDetailedSceneSummary(false, false);
      return {
        ok: true,
        loadTimeMs: Math.round(performance.now() - start),
        ...summary.asset,
        ...summary.counts,
      };
    },

    async loadFromUrls(files) {
      const start = performance.now();
      const loadedFiles: File[] = [];
      for (const item of files) {
        const res = await fetch(item.url);
        if (!res.ok) throw new Error(`Failed to fetch ${item.name}: HTTP ${res.status}`);
        const blob = await res.blob();
        loadedFiles.push(new File([blob], item.name, { type: item.mime || blob.type || 'application/octet-stream' }));
      }
      const meta = await engine.loadFiles(loadedFiles);
      await bridge.waitForFrames(3);
      const summary = engine.getDetailedSceneSummary(false, false);
      return {
        ok: true,
        assetName: meta.assetName,
        sourceType: meta.sourceType,
        fileSizeBytes: meta.fileSizeBytes,
        loadTimeMs: Math.round(performance.now() - start),
        ...summary.counts,
        bounds: summary.asset.bounds,
      };
    },

    async loadEnvironmentFromUrl(file) {
      const res = await fetch(file.url);
      if (!res.ok) throw new Error(`Failed to fetch ${file.name}: HTTP ${res.status}`);
      const blob = await res.blob();
      await engine.loadCustomEnvironment(new File([blob], file.name));
      return useLabStore.getState().lighting;
    },

    getSceneSummary(opts) {
      return engine.getDetailedSceneSummary(opts?.includeTree ?? true, opts?.includeUvDetails ?? true);
    },

    inspectMaterials(opts = {}) {
      if (opts.compareOriginal !== undefined) {
        engine.setCompareOriginal(opts.compareOriginal);
      }
      if (opts.edit) {
        const store = useLabStore.getState();
        const targetLower = opts.edit.materialTarget.toLowerCase();
        const mat = store.materials.find(
          (m) => m.uuid === opts.edit!.materialTarget || m.name.toLowerCase() === targetLower,
        );
        if (!mat) throw new Error(`Material "${opts.edit.materialTarget}" not found.`);
        if (opts.edit.reset) engine.resetMaterial(mat.uuid);
        if (opts.edit.upgradeToPhysical) engine.upgradeMaterialToPhysical(mat.uuid);
        if (opts.edit.presetId) engine.applyMaterialPreset(mat.uuid, opts.edit.presetId);
        if (opts.edit.properties) {
          for (const [k, v] of Object.entries(opts.edit.properties)) {
            engine.updateMaterialProperty(
              mat.uuid,
              k as keyof MaterialEditableValues,
              v as never,
            );
          }
        }
      }

      const store = useLabStore.getState();
      let list = store.materials;
      if (opts.filter) {
        const q = opts.filter.toLowerCase();
        list = list.filter((m) => m.name.toLowerCase().includes(q) || m.uuid === opts.filter);
      }
      if (opts.onlyGlass) list = list.filter((m) => m.isGlass);
      if (opts.onlyModified) list = list.filter((m) => m.modifiedKeys.length > 0);

      return {
        ok: true,
        count: list.length,
        isComparingOriginal: store.isComparingOriginal,
        materials: list,
        diff: engine.getMaterialDiff(),
      };
    },

    setCameraView(opts) {
      const instant = opts.instant ?? true;
      if (opts.projection) engine.setProjection(opts.projection);
      if (opts.fov !== undefined) engine.setFov(opts.fov);
      if (opts.shading) engine.setShadingMode(opts.shading);
      if (opts.renderTier) engine.setRenderTier(opts.renderTier);
      if (opts.showGrid !== undefined) engine.setShowGrid(opts.showGrid);
      if (opts.showAxes !== undefined) engine.setShowAxes(opts.showAxes);
      if (opts.showLightHelpers !== undefined) engine.setShowLightHelpers(opts.showLightHelpers);
      if (opts.showSelectionOverlay !== undefined) engine.setShowSelectionOverlay(opts.showSelectionOverlay);

      if (opts.frame === 'all') {
        engine.frameAll(instant);
      } else if (opts.frame === 'selected') {
        engine.frameSelected(instant);
      } else if (opts.frame) {
        const uuid = resolveObjectUuid(opts.frame);
        if (uuid) engine.frameObjectByUuid(uuid, instant);
      }

      if (opts.preset) engine.setViewPreset(opts.preset, instant);
      if (opts.position || opts.target) {
        engine.setCameraPose({ position: opts.position, target: opts.target, instant });
      }

      return {
        ok: true,
        camera: engine.getCameraSnapshot(),
        shading: useLabStore.getState().viewport.shading,
        renderTier: useLabStore.getState().renderQuality.tier,
      };
    },

    addSceneObject(opts) {
      if (opts.category === 'light') {
        const info = engine.addSceneLight(opts.kind as SceneLightKind);
        if (opts.position || opts.rotationDeg) {
          engine.updateSelectedTransform({
            position: opts.position,
            rotationDeg: opts.rotationDeg,
          });
        }
        return {
          ok: true,
          uuid: info.uuid,
          name: info.name,
          category: 'light',
          kind: info.kind,
          transform: useLabStore.getState().selectedTransform,
        };
      }

      const name = engine.addScenePrimitive(opts.kind as ScenePrimitiveKind);
      if (opts.position || opts.rotationDeg || opts.scale) {
        engine.updateSelectedTransform({
          position: opts.position,
          rotationDeg: opts.rotationDeg,
          scale: opts.scale,
        });
      }
      const store = useLabStore.getState();
      return {
        ok: true,
        uuid: store.selectedObjectUuid,
        name,
        category: 'primitive',
        kind: opts.kind,
        transform: store.selectedTransform,
      };
    },

    transformObject(opts) {
      const action = opts.action ?? 'transform';
      if (opts.target === 'cursor3d' || action === 'reset_cursor') {
        if (action === 'reset_cursor') {
          const pos = engine.resetCursor3D();
          return { ok: true, targetName: 'cursor3d', cursor3D: pos };
        }
        if (opts.cursorVisible !== undefined) engine.setShowCursor(opts.cursorVisible);
        const pos = opts.position
          ? engine.setCursor3D(opts.position, opts.normal)
          : useLabStore.getState().viewport.cursorPosition;
        return { ok: true, targetName: 'cursor3d', cursor3D: pos };
      }

      if (opts.space) engine.setTransformSpace(opts.space);
      if (opts.target !== undefined) {
        const uuid = resolveObjectUuid(opts.target);
        engine.selectObject(uuid);
      }

      const store = useLabStore.getState();
      const activeUuid = store.selectedObjectUuid;

      if (action === 'select') {
        return { ok: true, targetUuid: activeUuid, transform: store.selectedTransform };
      }
      if (action === 'duplicate') {
        return engine.duplicateSelectedObject();
      }
      if (action === 'delete') {
        return engine.deleteSelectedObject();
      }
      if (action === 'toggle_visibility' && activeUuid) {
        engine.toggleObjectVisibility(activeUuid);
        return { ok: true, targetUuid: activeUuid };
      }

      if (!activeUuid) {
        throw new Error(`No object selected or matched target "${opts.target}".`);
      }

      const curr = useLabStore.getState().selectedTransform;
      const mode = opts.mode ?? 'set';
      if (mode === 'delta' && curr) {
        engine.updateSelectedTransform({
          position: opts.position
            ? [
                curr.position[0] + opts.position[0],
                curr.position[1] + opts.position[1],
                curr.position[2] + opts.position[2],
              ]
            : undefined,
          rotationDeg: opts.rotationDeg
            ? [
                curr.rotationDeg[0] + opts.rotationDeg[0],
                curr.rotationDeg[1] + opts.rotationDeg[1],
                curr.rotationDeg[2] + opts.rotationDeg[2],
              ]
            : undefined,
          scale: opts.scale
            ? [
                curr.scale[0] * opts.scale[0],
                curr.scale[1] * opts.scale[1],
                curr.scale[2] * opts.scale[2],
              ]
            : undefined,
        });
      } else {
        engine.updateSelectedTransform({
          position: opts.position,
          rotationDeg: opts.rotationDeg,
          scale: opts.scale,
        });
      }

      const after = useLabStore.getState();
      return {
        ok: true,
        targetUuid: activeUuid,
        space: after.viewport.transformSpace,
        transform: after.selectedTransform,
        cursor3D: after.viewport.cursorPosition,
      };
    },

    configureWorld(opts) {
      const { preset, clearCustomEnv, renderQuality, ...lightingPatch } = opts;
      if (clearCustomEnv) engine.clearCustomEnvironment();
      if (preset) engine.selectLightingPreset(preset);
      if (Object.keys(lightingPatch).length > 0) {
        engine.updateLighting(lightingPatch);
      }
      if (renderQuality) {
        engine.updateRenderQuality(renderQuality);
      }
      const s = useLabStore.getState();
      return { ok: true, lighting: s.lighting, renderQuality: s.renderQuality };
    },

    configureLight(opts) {
      const { target, ...patch } = opts;
      const store = useLabStore.getState();
      const uuid =
        target === 'selected'
          ? store.selectedObjectUuid
          : store.sceneLights.find(
              (l) => l.uuid === target || l.name.toLowerCase() === target.toLowerCase(),
            )?.uuid ?? null;
      if (!uuid) throw new Error(`Light "${target}" not found.`);
      engine.updateSceneLight(uuid, patch);
      const updated = useLabStore.getState().sceneLights.find((l) => l.uuid === uuid);
      return { ok: true, light: updated };
    },

    async configureGIProbes(opts) {
      const start = performance.now();
      const action = opts.action ?? 'configure';
      if (action === 'clear') {
        engine.clearGIProbeVolume();
        return { ok: true, giVolume: useLabStore.getState().giVolume };
      }
      if (action === 'auto_fit') {
        engine.autoGenerateGIProbes(opts.scope ?? 'scene');
      }
      if (
        opts.density ||
        opts.margin !== undefined ||
        opts.bounces !== undefined ||
        opts.bounceIntensity !== undefined ||
        opts.visible !== undefined
      ) {
        engine.updateGIProbeVolume({
          density: opts.density,
          margin: opts.margin,
          bounces: opts.bounces,
          bounceIntensity: opts.bounceIntensity,
          visible: opts.visible,
        });
      }
      if (action === 'bake' || opts.calculate) {
        await engine.bakeGIProbeVolume();
        return {
          ok: true,
          giVolume: useLabStore.getState().giVolume,
          bakeTimeMs: Math.round(performance.now() - start),
        };
      }
      return { ok: true, giVolume: useLabStore.getState().giVolume };
    },

    async bakeScene(opts) {
      const action = opts.action ?? 'bake';
      if (action === 'restore') {
        engine.restoreSceneFromBake();
        return { ok: true, action: 'restore', sceneBake: useLabStore.getState().sceneBake };
      }
      if (action === 'toggle') {
        const next = opts.showBaked ?? !useLabStore.getState().sceneBake.useBakedMaterials;
        engine.setUseBakedMaterials(next);
        return { ok: true, action: 'toggle', sceneBake: useLabStore.getState().sceneBake };
      }
      const report = await engine.bakeSceneLighting(
        opts.mode ?? 'hybrid-pbr',
        opts.resolution ?? 1024,
        { preserveGlass: opts.preserveGlass ?? true },
      );
      return {
        ...report,
        action: 'bake',
        sceneBake: useLabStore.getState().sceneBake,
      };
    },

    async exportWebBundleToUploadUrl(uploadUrl, options) {
      const start = performance.now();
      const { blob, result } = await engine.buildWebBundleBlob(options);
      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/zip' },
        body: blob,
      });
      if (!res.ok) throw new Error(`Bundle upload failed: HTTP ${res.status}`);
      return {
        ok: true,
        ...result,
        durationMs: Math.round(performance.now() - start),
      };
    },
  };

  window.__reflecton3d = bridge;
  return () => {
    if (window.__reflecton3d === bridge) {
      delete window.__reflecton3d;
    }
  };
}
