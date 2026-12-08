import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { PreviewEngine } from '@/engine/PreviewEngine';
import { attachAutomationBridge } from '@/engine/AutomationBridge';
import { useLabStore } from '@/store/useLabStore';
import { WorkspaceShell } from '@/components/layout/WorkspaceShell';
import { TopHeader } from '@/components/layout/TopHeader';
import { StatusBar } from '@/components/layout/StatusBar';
import { ViewportCanvas } from '@/components/viewport/ViewportCanvas';
import { ViewportToolbar } from '@/components/viewport/ViewportToolbar';
import { ViewportStatsOverlay } from '@/components/viewport/ViewportStatsOverlay';
import { NavigationGizmo } from '@/components/viewport/NavigationGizmo';
import { BoxSelectOverlay } from '@/components/viewport/BoxSelectOverlay';
import { ModalTransformHud } from '@/components/viewport/ModalTransformHud';
import { OutlinerPanel } from '@/components/outliner/OutlinerPanel';
import { PropertiesPanel } from '@/components/properties/PropertiesPanel';
import { MaterialInspector } from '@/components/properties/MaterialInspector';
import { MeshDataInspector } from '@/components/properties/MeshDataInspector';
import { AnimationInspector } from '@/components/properties/AnimationInspector';
import { LightingInspector } from '@/components/properties/LightingInspector';
import { WorldInspector } from '@/components/properties/WorldInspector';
import { GIBakeInspector } from '@/components/properties/GIBakeInspector';
import { CameraInspector } from '@/components/properties/CameraInspector';
import { AnimationTimeline } from '@/components/timeline/AnimationTimeline';
import { ExportStudioModal } from '@/components/export/ExportStudioModal';
import { attachBlenderHotkeys } from '@/utils/hotkeys';

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const viewportContainerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<PreviewEngine | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [exportStudioOpen, setExportStudioOpen] = useState(false);

  const showRightDock = useLabStore((s) => s.showRightDock);
  const showTimelineDock = useLabStore((s) => s.showTimelineDock);
  const boxSelectActive = useLabStore((s) => s.editMode.boxSelectActive);
  const renderTier = useLabStore((s) => s.renderQuality.tier);

  const handleToggleEditMode = useCallback(() => {
    const res = engineRef.current?.toggleEditMode();
    if (!res) return;
    if (!res.ok && res.message) {
      toast.warning(res.message);
    } else if (res.active) {
      toast.info('Edit Mode: Click/Shift+Click verts or faces, press B for Box Select, then Assign material');
    }
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new PreviewEngine(mount);
    engineRef.current = engine;
    const detachBridge = attachAutomationBridge(engine);
    setEngineReady(true);

    const detachHotkeys = attachBlenderHotkeys({
      isEditModeActive: () => useLabStore.getState().editMode.active,
      isModalTransformActive: () => engine.isModalTransformActive(),
      handleModalKeyDown: (e) => engine.handleModalKeyDown(e),
      onToggleEditMode: () => {
        const res = engine.toggleEditMode();
        if (!res.ok && res.message) toast.warning(res.message);
      },
      onOpenAddMenu: () => setAddMenuOpen(true),
      onStartModalTransform: (mode) => {
        const ok = engine.startModalTransform(mode);
        if (!ok) {
          toast.info('Select an object or light first to Move (G), Rotate (R), or Scale (S)');
        }
      },
      onResetCursor3D: () => {
        engine.resetCursor3D();
        toast.info('3D Cursor reset to World Origin (0, 0, 0)');
      },
      onDuplicateSelected: () => {
        const res = engine.duplicateSelectedObject();
        if (res.ok) toast.success(res.message);
      },
      onDeleteSelected: () => {
        const res = engine.deleteSelectedObject();
        if (res.ok) toast.info(res.message);
      },
      onSetEditSelectionMode: (mode) => engine.setEditSelectionMode(mode),
      onToggleBoxSelect: () =>
        engine.setBoxSelectActive(!useLabStore.getState().editMode.boxSelectActive),
      onEditSelectAll: () => engine.editSelectAllToggle(),
      onEditDeselectAll: () => engine.editDeselectAll(),
      onEditInvertSelection: () => engine.editInvertSelection(),
      onEditSelectLinked: () => engine.editSelectLinked(),
      onFrameSelected: () => engine.frameSelected(),
      onFrameAll: () => engine.frameAll(),
      onToggleProjection: () => engine.toggleProjection(),
      onSetViewPreset: (preset) => engine.setViewPreset(preset),
      onTogglePlay: () => engine.toggleAnimationPlay(),
      onToggleSelectionOverlay: () =>
        engine.setShowSelectionOverlay(!useLabStore.getState().viewport.showSelectionOverlay),
      onCycleShading: () => engine.cycleShadingMode(),
      onHideSelected: () => engine.hideSelectedObject(),
      onUnhideAll: () => engine.unhideAllObjects(),
      onClearSelection: () => engine.selectObject(null),
    });

    const onFullscreenChange = () => {
      useLabStore.getState().setViewport({
        isFullscreen: Boolean(document.fullscreenElement),
      });
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);

    // Desktop launcher lifecycle heartbeat & CLI "Open With" asset auto-loader
    const params = new URLSearchParams(window.location.search);
    let heartbeatSource: EventSource | null = null;
    if (params.get('app') === '1' && typeof EventSource !== 'undefined') {
      heartbeatSource = new EventSource('/__heartbeat');
    }

    if (params.get('cliAsset') === '1') {
      (async () => {
        try {
          const metaRes = await fetch('/__cli-asset/meta');
          if (!metaRes.ok) return;
          const meta = (await metaRes.json()) as { primary: string; files: string[] };
          const loadedFiles = await Promise.all(
            meta.files.map(async (name) => {
              const res = await fetch(`/__cli-asset/file/${encodeURIComponent(name)}`);
              const blob = await res.blob();
              return new File([blob], name, { type: blob.type });
            }),
          );
          if (loadedFiles.length > 0 && engineRef.current === engine) {
            const loadedMeta = await engine.loadFiles(loadedFiles);
            toast.success(`Opened ${loadedMeta.assetName}`);
          }
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Failed to open asset from CLI');
        }
      })();
    }

    return () => {
      heartbeatSource?.close();
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      detachHotkeys();
      detachBridge();
      engine.dispose();
      engineRef.current = null;
      setEngineReady(false);
    };
  }, []);

  const handleOpenAssetFiles = useCallback(async (files: File[]) => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const meta = await engine.loadFiles(files);
      toast.success(`Loaded ${meta.assetName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to parse 3D asset');
    }
  }, []);

  const handleLoadEnvironment = useCallback(async (file: File) => {
    const engine = engineRef.current;
    if (!engine) return;
    await engine.loadCustomEnvironment(file);
  }, []);

  const handleExportGlb = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const filename = await engine.exportModifiedGlb();
      toast.success(`Exported ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'GLB export failed');
    }
  }, []);

  const getWebsiteSnippet = useCallback(() => {
    return engineRef.current?.getWebsiteThreeJsSnippet() ?? '';
  }, []);

  const handleDownloadContactShadow = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const filename = await engine.downloadContactShadowPng();
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Contact shadow export failed');
    }
  }, []);

  const handleDownloadWebsiteConfig = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const filename = engine.downloadWebsiteConfigJson();
    toast.success(`Downloaded ${filename}`);
  }, []);

  const handleCopyMaterialDiff = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const diff = engine.getMaterialDiffJson();
      await navigator.clipboard.writeText(diff);
      toast.success('Copied Material Diff JSON to clipboard');
    } catch {
      toast.error('Clipboard access denied');
    }
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const target = viewportContainerRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await target.requestFullscreen();
      }
    } catch {
      toast.error('Fullscreen mode is unavailable in this browser context');
    }
  }, []);

  const subscribeGizmo = engineReady && engineRef.current
    ? engineRef.current.subscribeGizmo.bind(engineRef.current)
    : null;

  return (
    <>
      <WorkspaceShell
        showRightDock={showRightDock}
        showTimelineDock={showTimelineDock}
        header={
          <TopHeader
            onOpenAssetFiles={handleOpenAssetFiles}
            onLoadDemo={() => {
              engineRef.current?.loadDemoAsset();
              toast.info('Loaded built-in Demo Showcase Rig');
            }}
            onOpenExportStudio={() => setExportStudioOpen(true)}
            onSelectLightingPreset={(preset) => engineRef.current?.selectLightingPreset(preset)}
            onSetNavigationMode={(mode) => engineRef.current?.setNavigationMode(mode)}
          />
        }
      viewport={
        <ViewportCanvas
          mountRef={mountRef}
          viewportContainerRef={viewportContainerRef}
          onDropAssetFiles={handleOpenAssetFiles}
          onDropEnvironmentFile={handleLoadEnvironment}
          onLoadDemo={() => {
            engineRef.current?.loadDemoAsset();
            toast.info('Loaded Demo Showcase Rig');
          }}
        >
          <ViewportToolbar
            addMenuOpen={addMenuOpen}
            onAddMenuOpenChange={setAddMenuOpen}
            onAddLight={(kind) => {
              const created = engineRef.current?.addSceneLight(kind);
              if (created) toast.success(`Added ${created.name}`);
            }}
            onAddPrimitive={(kind) => {
              const name = engineRef.current?.addScenePrimitive(kind);
              if (name) toast.success(`Added ${name}`);
            }}
            onSetTransformMode={(mode) => engineRef.current?.setTransformMode(mode)}
            onSetTransformSpace={(space) => engineRef.current?.setTransformSpace(space)}
            onResetCursor3D={() => {
              engineRef.current?.resetCursor3D();
              toast.info('3D Cursor reset to World Origin (0, 0, 0)');
            }}
            onToggleLightHelpers={() =>
              engineRef.current?.setShowLightHelpers(
                !useLabStore.getState().viewport.showLightHelpers,
              )
            }
            onToggleEditMode={handleToggleEditMode}
            onSetEditSelectionMode={(mode) => engineRef.current?.setEditSelectionMode(mode)}
            onToggleBoxSelect={() =>
              engineRef.current?.setBoxSelectActive(
                !useLabStore.getState().editMode.boxSelectActive,
              )
            }
            onEditSelectLinked={() => engineRef.current?.editSelectLinked()}
            onEditSelectAll={() => engineRef.current?.editSelectAllToggle()}
            onEditInvertSelection={() => engineRef.current?.editInvertSelection()}
            onSetShading={(mode) => engineRef.current?.setShadingMode(mode)}
            onToggleGrid={() =>
              engineRef.current?.setShowGrid(!useLabStore.getState().viewport.showGrid)
            }
            onToggleAxes={() =>
              engineRef.current?.setShowAxes(!useLabStore.getState().viewport.showAxes)
            }
            onToggleStats={() =>
              engineRef.current?.setShowStatsOverlay(
                !useLabStore.getState().viewport.showStatsOverlay,
              )
            }
            onToggleSelectionOverlay={() =>
              engineRef.current?.setShowSelectionOverlay(
                !useLabStore.getState().viewport.showSelectionOverlay,
              )
            }
            onSetSelectionOpacity={(val) => engineRef.current?.setSelectionOpacity(val)}
            onToggleProjection={() => engineRef.current?.toggleProjection()}
            onFrameSelected={() => engineRef.current?.frameSelected()}
            onFrameAll={() => engineRef.current?.frameAll()}
            onToggleFullscreen={handleToggleFullscreen}
            extraRightSlot={
              <select
                aria-label="Website Render Target Tier"
                title="Simulate production render quality tier"
                value={renderTier}
                onChange={(e) => {
                  const tier = e.target.value as 'studio-ultra' | 'standard-web' | 'basic-web';
                  engineRef.current?.setRenderTier(tier);
                  toast.info(
                    tier === 'studio-ultra'
                      ? 'Studio Ultra: High-Res Transmission + Bloom + Contact Shadow'
                      : tier === 'standard-web'
                        ? 'Standard Web: Direct PBR Renderer (No Bloom)'
                        : 'Basic / Baked Tier: Minimal WebGL budget (Verify Pre-Baked textures)',
                  );
                }}
                className="hidden h-[22px] rounded-[3px] border border-[#464646] bg-[#242424] px-1.5 text-[10px] font-medium text-[#b8d0f5] outline-none hover:border-[#6a95db] md:inline-block"
              >
                <option value="studio-ultra" className="bg-[#282828]">
                  Tier: Studio Ultra
                </option>
                <option value="standard-web" className="bg-[#282828]">
                  Tier: Standard Web
                </option>
                <option value="basic-web" className="bg-[#282828]">
                  Tier: Basic / Baked
                </option>
              </select>
            }
          />

          <ViewportStatsOverlay />
          <ModalTransformHud />

          <BoxSelectOverlay
            active={boxSelectActive}
            onComplete={(rect, additive) => engineRef.current?.performBoxSelect(rect, additive)}
            onCancel={() => engineRef.current?.setBoxSelectActive(false)}
          />

          {/* Interactive Blender 3D Axis Navigation Gizmo */}
          <div className="pointer-events-none absolute top-10 right-3 z-10">
            <NavigationGizmo
              subscribe={subscribeGizmo}
              onSelectView={(preset) => engineRef.current?.setViewPreset(preset)}
            />
          </div>
        </ViewportCanvas>
      }
      outliner={
        <OutlinerPanel
          onSelectObject={(uuid) => engineRef.current?.selectObject(uuid)}
          onToggleVisibility={(uuid) => engineRef.current?.toggleObjectVisibility(uuid)}
          onUnhideAll={() => engineRef.current?.unhideAllObjects()}
          onFrameObject={(uuid) => engineRef.current?.frameObjectByUuid(uuid)}
        />
      }
      properties={
        <PropertiesPanel
          lightsContent={
            <LightingInspector
              onAddLight={(kind) => {
                const created = engineRef.current?.addSceneLight(kind);
                if (created) toast.success(`Added ${created.name}`);
              }}
              onSelectObject={(uuid) => engineRef.current?.selectObject(uuid)}
              onUpdateLight={(uuid, patch) => engineRef.current?.updateSceneLight(uuid, patch)}
              onUpdateLighting={(patch) => engineRef.current?.updateLighting(patch)}
              onAimLightAtCenter={(uuid) => engineRef.current?.aimLightAtCenter(uuid)}
              onSetLightBeamLength={(len) => engineRef.current?.setLightBeamLength(len)}
              onDuplicateSelected={() => {
                const res = engineRef.current?.duplicateSelectedObject();
                if (res?.ok) toast.success(res.message);
              }}
              onDeleteSelected={() => {
                const res = engineRef.current?.deleteSelectedObject();
                if (res?.ok) toast.info(res.message);
              }}
            />
          }
          worldContent={
            <WorldInspector
              onSelectPreset={(preset) => engineRef.current?.selectLightingPreset(preset)}
              onUpdateLighting={(patch) => engineRef.current?.updateLighting(patch)}
              onUpdateRenderQuality={(patch) => engineRef.current?.updateRenderQuality(patch)}
              onUploadEnvironment={handleLoadEnvironment}
              onClearCustomEnvironment={() => engineRef.current?.clearCustomEnvironment()}
            />
          }
          giBakeContent={
            <GIBakeInspector
              onAutoGenerateProbes={(scope) => engineRef.current?.autoGenerateGIProbes(scope)}
              onUpdateGIProbeVolume={(patch) => engineRef.current?.updateGIProbeVolume(patch)}
              onBakeGIProbes={async () => engineRef.current?.bakeGIProbeVolume()}
              onClearGIProbes={() => engineRef.current?.clearGIProbeVolume()}
              onUpdateRenderQuality={(patch) => engineRef.current?.updateRenderQuality(patch)}
              onRebakeContactShadow={() => engineRef.current?.rebakeContactShadow()}
              onBakeScene={async (mode, res, preserveGlass) => {
                try {
                  const outcome = await engineRef.current?.bakeSceneLighting(mode, res, {
                    preserveGlass,
                  });
                  if (!outcome) return;
                  if (outcome.ok) toast.success(outcome.message);
                  else toast.warning(outcome.message);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Scene bake failed');
                }
              }}
              onCancelBake={() => engineRef.current?.cancelSceneBake()}
              onSetUseBakedMaterials={(enabled) => engineRef.current?.setUseBakedMaterials(enabled)}
              onSetPreserveGlass={(preserve) => engineRef.current?.setBakePreserveGlass(preserve)}
              onRestoreSceneBake={() => engineRef.current?.restoreSceneFromBake()}
              onOpenExportStudio={() => setExportStudioOpen(true)}
            />
          }
          materialContent={
            <MaterialInspector
              onSelectMaterial={(uuid) => engineRef.current?.selectMaterial(uuid)}
              onSetUseBakedMaterials={(enabled) => engineRef.current?.setUseBakedMaterials(enabled)}
              onCreateMaterial={() => {
                engineRef.current?.createNewMaterial();
                toast.success('Created new Physical Material slot');
              }}
              onCreateMaterialFromPreset={(presetId) => {
                engineRef.current?.createMaterialFromPreset(presetId);
              }}
              onApplyPreset={(uuid, presetId) => {
                engineRef.current?.applyMaterialPreset(uuid, presetId);
              }}
              onAssignMaterial={(uuid) => {
                const res = engineRef.current?.assignMaterialToActiveTarget(uuid);
                if (!res) return;
                if (res.ok) toast.success(res.message);
                else toast.warning(res.message);
              }}
              onUpdateProperty={(uuid, key, val) =>
                engineRef.current?.updateMaterialProperty(uuid, key, val)
              }
              onResetProperty={(uuid, key) =>
                engineRef.current?.resetMaterialProperty(uuid, key)
              }
              onResetMaterial={(uuid) => engineRef.current?.resetMaterial(uuid)}
              onResetAllMaterials={() => engineRef.current?.resetAllMaterials()}
              onUpgradeToPhysical={(uuid) =>
                engineRef.current?.upgradeMaterialToPhysical(uuid)
              }
              onToggleCompareOriginal={(comparing) =>
                engineRef.current?.setCompareOriginal(comparing)
              }
              onExportGlb={handleExportGlb}
              onCopyMaterialDiff={handleCopyMaterialDiff}
            />
          }
          objectContent={
            <MeshDataInspector
              onUpdateTransform={(patch) => engineRef.current?.updateSelectedTransform(patch)}
              onSetTransformSpace={(space) => engineRef.current?.setTransformSpace(space)}
              onDuplicateSelected={() => {
                const res = engineRef.current?.duplicateSelectedObject();
                if (res?.ok) toast.success(res.message);
              }}
              onDeleteSelected={() => {
                const res = engineRef.current?.deleteSelectedObject();
                if (res?.ok) toast.info(res.message);
              }}
              onSetMeshNormals={(uuid, mode, angle) =>
                engineRef.current?.setMeshNormalsShading(uuid, mode, angle)
              }
              onResetMeshGeometry={(uuid) => engineRef.current?.resetMeshGeometry(uuid)}
              onOpenGIBakeTab={() => useLabStore.getState().setActivePropertiesTab('gi')}
            />
          }
          animationContent={
            <AnimationInspector
              onSelectClip={(index, autoPlay) =>
                engineRef.current?.selectAnimationClip(index, autoPlay)
              }
              onToggleLayeredClip={(index) =>
                engineRef.current?.toggleLayeredAnimationClip(index)
              }
              onTogglePlay={() => engineRef.current?.toggleAnimationPlay()}
              onStop={() => engineRef.current?.stopAnimation()}
              onSetSpeed={(speed) => engineRef.current?.setAnimationSpeed(speed)}
              onSetLoopMode={(mode) => engineRef.current?.setAnimationLoopMode(mode)}
              onSeek={(time) => engineRef.current?.seekAnimation(time)}
              onToggleMuteObject={(target) =>
                engineRef.current?.toggleMuteAnimationObject(target)
              }
              onToggleSoloObject={(target) =>
                engineRef.current?.toggleSoloAnimationObject(target)
              }
              onSplitActiveClip={(trim) => {
                engineRef.current?.splitActiveAnimationByObject(trim);
              }}
            />
          }
          cameraContent={
            <CameraInspector
              onSetProjection={(proj) => engineRef.current?.setProjection(proj)}
              onSetFov={(fov) => engineRef.current?.setFov(fov)}
              onSetViewPreset={(preset) => engineRef.current?.setViewPreset(preset)}
              onSetNavigationMode={(mode) => engineRef.current?.setNavigationMode(mode)}
              onFrameSelected={() => engineRef.current?.frameSelected()}
              onFrameAll={() => engineRef.current?.frameAll()}
              onOpenExportStudio={() => setExportStudioOpen(true)}
            />
          }
        />
      }
      timeline={
        <AnimationTimeline
          onSelectClip={(index) => engineRef.current?.selectAnimationClip(index)}
          onTogglePlay={() => engineRef.current?.toggleAnimationPlay()}
          onStop={() => engineRef.current?.stopAnimation()}
          onSetSpeed={(speed) => engineRef.current?.setAnimationSpeed(speed)}
          onSetLoopMode={(mode) => engineRef.current?.setAnimationLoopMode(mode)}
          onSeek={(time) => engineRef.current?.seekAnimation(time)}
        />
      }
      statusBar={<StatusBar />}
    />

      <ExportStudioModal
        open={exportStudioOpen}
        onClose={() => setExportStudioOpen(false)}
        getWebsiteSnippet={getWebsiteSnippet}
        onExportBundle={async (opts, onProgress) => {
          const engine = engineRef.current;
          if (!engine) throw new Error('Engine not initialized');
          return engine.exportWebBundle(opts, onProgress);
        }}
        onExportSingleGlb={handleExportGlb}
        onDownloadWebsiteConfig={handleDownloadWebsiteConfig}
        onImportWebsiteConfig={async (file) => {
          await engineRef.current?.importWebsiteConfigFile(file);
        }}
        onDownloadContactShadow={handleDownloadContactShadow}
      />
    </>
  );
}
