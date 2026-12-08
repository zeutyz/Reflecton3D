import {
  Activity,
  Axis3D,
  Box,
  CheckSquare,
  ChevronDown,
  Crosshair,
  Dot,
  Globe,
  Grid3X3,
  Layers2,
  Lightbulb,
  Link2,
  Maximize2,
  Minimize2,
  MousePointerSquareDashed,
  Move,
  Pencil,
  RotateCw,
  Scale3D,
  Scan,
  Square,
  SquareDashed,
  Video,
} from 'lucide-react';
import * as Popover from '@radix-ui/react-popover';
import { useLabStore } from '@/store/useLabStore';
import type {
  EditSelectionMode,
  SceneLightKind,
  ScenePrimitiveKind,
  ShadingMode,
  TransformMode,
  TransformSpace,
} from '@/types/lab';
import { ToolbarButton } from '@/components/blender/ToolbarButton';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { AddMenuPopover } from './AddMenuPopover';
import { cn } from '@/utils/cn';

export interface ViewportToolbarProps {
  addMenuOpen: boolean;
  onAddMenuOpenChange: (open: boolean) => void;
  onAddLight: (kind: SceneLightKind) => void;
  onAddPrimitive: (kind: ScenePrimitiveKind) => void;
  onSetTransformMode: (mode: TransformMode) => void;
  onSetTransformSpace: (space: TransformSpace) => void;
  onResetCursor3D: () => void;
  onToggleLightHelpers: () => void;
  onToggleEditMode: () => void;
  onSetEditSelectionMode: (mode: EditSelectionMode) => void;
  onToggleBoxSelect: () => void;
  onEditSelectLinked: () => void;
  onEditSelectAll: () => void;
  onEditInvertSelection: () => void;
  onSetShading: (mode: ShadingMode) => void;
  onToggleGrid: () => void;
  onToggleAxes: () => void;
  onToggleStats: () => void;
  onToggleSelectionOverlay: () => void;
  onSetSelectionOpacity: (opacity: number) => void;
  onToggleProjection: () => void;
  onFrameSelected: () => void;
  onFrameAll: () => void;
  onToggleFullscreen: () => void;
  extraRightSlot?: React.ReactNode;
}

export function ViewportToolbar({
  addMenuOpen,
  onAddMenuOpenChange,
  onAddLight,
  onAddPrimitive,
  onSetTransformMode,
  onSetTransformSpace,
  onResetCursor3D,
  onToggleLightHelpers,
  onToggleEditMode,
  onSetEditSelectionMode,
  onToggleBoxSelect,
  onEditSelectLinked,
  onEditSelectAll,
  onEditInvertSelection,
  onSetShading,
  onToggleGrid,
  onToggleAxes,
  onToggleStats,
  onToggleSelectionOverlay,
  onSetSelectionOpacity,
  onToggleProjection,
  onFrameSelected,
  onFrameAll,
  onToggleFullscreen,
  extraRightSlot,
}: ViewportToolbarProps) {
  const viewport = useLabStore((s) => s.viewport);
  const editMode = useLabStore((s) => s.editMode);
  const assetName = useLabStore((s) => s.diagnosticsStatic?.metadata.assetName ?? null);

  return (
    <div
      role="toolbar"
      aria-label="3D Viewport Header"
      className="pointer-events-auto absolute top-0 right-0 left-0 z-10 flex h-[30px] items-center justify-between gap-2 border-b border-[#191919]/90 bg-[#2a2a2a]/88 px-2 backdrop-blur-[4px]"
    >
      {/* Left: Blender Mode Switcher (Object / Edit Mode) + Edit Selection Tools */}
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleEditMode}
          aria-pressed={editMode.active}
          title="Toggle Object Mode / Edit Mode (Tab)"
          className={cn(
            'flex h-[22px] shrink-0 items-center gap-1.5 rounded-[3px] border px-2 text-[11px] font-semibold transition-colors',
            editMode.active
              ? 'border-[#ff9c2a] bg-[#e87d0d]/25 text-[#ffbe6b]'
              : 'border-[#4a4a4a] bg-[#363636] text-[#e5e5e5] hover:bg-[#444444]',
          )}
        >
          {editMode.active ? (
            <Pencil className="h-3 w-3 text-[#ff9c2a]" aria-hidden="true" />
          ) : (
            <Box className="h-3 w-3 text-[#9cbef0]" aria-hidden="true" />
          )}
          <span>{editMode.active ? 'Edit Mode' : 'Object Mode'}</span>
        </button>

        {editMode.active ? (
          <div
            role="group"
            aria-label="Edit Mode Selection Tools"
            className="flex items-center gap-0.5"
          >
            <ToolbarButton
              label="Vertex Select Mode"
              shortcut="1"
              isToggle
              active={editMode.selectionMode === 'vertex'}
              onClick={() => onSetEditSelectionMode('vertex')}
            >
              <Dot className="h-4 w-4 stroke-[3.5]" aria-hidden="true" />
              <span className="hidden lg:inline">Vert</span>
            </ToolbarButton>

            <ToolbarButton
              label="Face Select Mode"
              shortcut="2"
              isToggle
              active={editMode.selectionMode === 'face'}
              onClick={() => onSetEditSelectionMode('face')}
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              <span className="hidden lg:inline">Face</span>
            </ToolbarButton>

            <span role="separator" aria-orientation="vertical" className="mx-0.5 h-3.5 w-[1px] bg-[#464646]" />

            <ToolbarButton
              label="Box Select Marquee"
              shortcut="B"
              isToggle
              active={editMode.boxSelectActive}
              onClick={onToggleBoxSelect}
            >
              <MousePointerSquareDashed className="h-3.5 w-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton label="Select Linked Island" shortcut="L" onClick={onEditSelectLinked}>
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            </ToolbarButton>

            <ToolbarButton label="Select All / None" shortcut="A" onClick={onEditSelectAll}>
              <CheckSquare className="h-3 w-3" aria-hidden="true" />
            </ToolbarButton>

            <button
              type="button"
              onClick={onEditInvertSelection}
              title="Invert Selection (Ctrl+I)"
              className="hidden h-[22px] rounded-[3px] border border-[#444444] bg-[#363636] px-1.5 text-[10px] text-[#d6d6d6] hover:bg-[#444444] xl:inline-flex xl:items-center"
            >
              Invert
            </button>

            <span className="font-mono-tech ml-1 hidden rounded-[2px] border border-[#ff9c2a]/40 bg-[#1e1e1e] px-1.5 py-0.5 text-[10px] text-[#ffbd6b] md:inline-block">
              {editMode.selectionMode === 'vertex'
                ? `${editMode.selectedVertexCount}/${editMode.totalVertices} verts`
                : `${editMode.selectedFaceCount}/${editMode.totalFaces} faces`}
              {editMode.assignableFaceCount > 0 ? ` · ${editMode.assignableFaceCount} assignable` : ''}
            </span>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-1.5">
            <AddMenuPopover
              open={addMenuOpen}
              onOpenChange={onAddMenuOpenChange}
              onAddLight={onAddLight}
              onAddPrimitive={onAddPrimitive}
            />

            {/* Blender Transform Gizmo Modes (Move G / Rotate R / Scale S) */}
            <div
              role="group"
              aria-label="Transform Gizmo Mode"
              className="flex items-center gap-0.5 rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-0.5"
            >
              <ToolbarButton
                label="Move Gizmo"
                shortcut="G"
                isToggle
                active={viewport.transformMode === 'translate'}
                onClick={() =>
                  onSetTransformMode(
                    viewport.transformMode === 'translate' ? 'off' : 'translate',
                  )
                }
                className="min-h-[20px] min-w-[22px] px-1"
              >
                <Move className="h-3 w-3" aria-hidden="true" />
              </ToolbarButton>
              <ToolbarButton
                label="Rotate Gizmo"
                shortcut="R"
                isToggle
                active={viewport.transformMode === 'rotate'}
                onClick={() =>
                  onSetTransformMode(viewport.transformMode === 'rotate' ? 'off' : 'rotate')
                }
                className="min-h-[20px] min-w-[22px] px-1"
              >
                <RotateCw className="h-3 w-3" aria-hidden="true" />
              </ToolbarButton>
              <ToolbarButton
                label="Scale Gizmo"
                shortcut="S"
                isToggle
                active={viewport.transformMode === 'scale'}
                onClick={() =>
                  onSetTransformMode(viewport.transformMode === 'scale' ? 'off' : 'scale')
                }
                className="min-h-[20px] min-w-[22px] px-1"
              >
                <Scale3D className="h-3 w-3" aria-hidden="true" />
              </ToolbarButton>
            </div>

            {/* Blender Transform Orientation (Global / Local / Normal) */}
            <select
              aria-label="Transform Orientation (Global / Local / Normal)"
              title="Transform Orientation: Global, Local, or Normal"
              value={viewport.transformSpace}
              onChange={(e) => onSetTransformSpace(e.target.value as TransformSpace)}
              className="h-[22px] rounded-[3px] border border-[#464646] bg-[#303030] px-1.5 text-[10.5px] font-medium text-[#e0e0e0] outline-none hover:border-[#6a95db] hover:bg-[#3a3a3a]"
            >
              <option value="global" className="bg-[#282828]">
                Global
              </option>
              <option value="local" className="bg-[#282828]">
                Local
              </option>
              <option value="normal" className="bg-[#282828]">
                Normal
              </option>
            </select>

            {/* 3D Cursor Reset Button (Shift+RMB to place, Shift+C to reset) */}
            <ToolbarButton
              label={`3D Cursor (${viewport.cursorPosition[0].toFixed(1)}, ${viewport.cursorPosition[1].toFixed(1)}, ${viewport.cursorPosition[2].toFixed(1)}) — Shift+RMB to Place · Click or Shift+C to Reset`}
              onClick={onResetCursor3D}
              className="min-h-[22px] px-1.5 text-[10px]"
            >
              <Crosshair className="h-3 w-3 text-[#ff6666]" aria-hidden="true" />
              <span className="hidden lg:inline">Cursor</span>
            </ToolbarButton>

            {assetName && (
              <span
                className="hidden max-w-[170px] truncate text-[11px] font-medium text-[#cccccc] xl:inline"
                title={assetName}
              >
                {assetName}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right: Render Tier, Overlays, Camera & Blender Viewport Shading pills */}
      <div className="flex shrink-0 items-center gap-1.5">
        {extraRightSlot}
        <div role="group" aria-label="Viewport Overlays" className="flex items-center gap-0.5">
          {/* Blender Show Overlays / Selection Markings Toggle + Opacity Popover */}
          <div className="flex items-center overflow-hidden rounded-[3px] border border-[#1d1d1d] bg-[#222222]">
            <ToolbarButton
              label="Toggle Selection Overlays (Hide/Show Markings)"
              shortcut="Shift+Alt+Z"
              isToggle
              active={viewport.showSelectionOverlay}
              onClick={onToggleSelectionOverlay}
              className="rounded-none border-0"
            >
              <Layers2 className="h-3.5 w-3.5" aria-hidden="true" />
            </ToolbarButton>

            <Popover.Root>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label="Selection Overlay Settings"
                  title="Selection Overlay Opacity & Viewport Overlays"
                  className="flex h-[24px] w-[16px] items-center justify-center border-l border-[#1d1d1d] bg-[#333333] text-[#c8c8c8] hover:bg-[#444444] hover:text-white"
                >
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 w-[235px] space-y-2 rounded-[4px] border border-[#141414] bg-[#282828] p-2.5 shadow-2xl"
                >
                  <div className="border-b border-[#3a3a3a] pb-1 text-[11px] font-semibold text-[#f0f0f0]">
                    Viewport Overlays
                  </div>

                  <label className="flex cursor-pointer items-center justify-between text-[11px] text-[#dcdcdc]">
                    <span>Show Selection Markings</span>
                    <input
                      type="checkbox"
                      checked={viewport.showSelectionOverlay}
                      onChange={onToggleSelectionOverlay}
                      className="h-3.5 w-3.5 accent-[#4772b3]"
                    />
                  </label>

                  <PropertyScrubber
                    label="Selection Opacity"
                    value={viewport.selectionOpacity}
                    min={0}
                    max={0.6}
                    step={0.01}
                    precision={2}
                    defaultValue={0.12}
                    isModified={Math.abs(viewport.selectionOpacity - 0.12) > 0.005}
                    disabled={!viewport.showSelectionOverlay}
                    onChange={onSetSelectionOpacity}
                    onReset={() => onSetSelectionOpacity(0.12)}
                  />

                  <div className="space-y-1 border-t border-[#383838] pt-1.5 text-[11px]">
                    <label className="flex cursor-pointer items-center justify-between text-[#cccccc]">
                      <span>Floor Grid</span>
                      <input
                        type="checkbox"
                        checked={viewport.showGrid}
                        onChange={onToggleGrid}
                        className="h-3.5 w-3.5 accent-[#4772b3]"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between text-[#cccccc]">
                      <span>World Axes</span>
                      <input
                        type="checkbox"
                        checked={viewport.showAxes}
                        onChange={onToggleAxes}
                        className="h-3.5 w-3.5 accent-[#4772b3]"
                      />
                    </label>
                    <label className="flex cursor-pointer items-center justify-between text-[#cccccc]">
                      <span>Statistics HUD</span>
                      <input
                        type="checkbox"
                        checked={viewport.showStatsOverlay}
                        onChange={onToggleStats}
                        className="h-3.5 w-3.5 accent-[#4772b3]"
                      />
                    </label>
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          </div>

          <ToolbarButton
            label="Toggle Light Gizmo Helpers"
            isToggle
            active={viewport.showLightHelpers}
            onClick={onToggleLightHelpers}
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Toggle Floor Grid"
            isToggle
            active={viewport.showGrid}
            onClick={onToggleGrid}
          >
            <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Toggle World Axes"
            isToggle
            active={viewport.showAxes}
            onClick={onToggleAxes}
          >
            <Axis3D className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Toggle Statistics Overlay"
            isToggle
            active={viewport.showStatsOverlay}
            onClick={onToggleStats}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
        </div>

        <span role="separator" aria-orientation="vertical" className="h-4 w-[1px] bg-[#464646]" />

        <div role="group" aria-label="Camera Framing" className="flex items-center gap-0.5">
          <ToolbarButton
            label="Frame Selected"
            shortcut="F"
            onClick={onFrameSelected}
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Frame All"
            shortcut="Home"
            onClick={onFrameAll}
          >
            <Scan className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label={
              viewport.projection === 'perspective'
                ? 'Switch to Orthographic'
                : 'Switch to Perspective'
            }
            shortcut="5"
            isToggle
            active={viewport.projection === 'orthographic'}
            onClick={onToggleProjection}
          >
            <Video className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden text-[10px] md:inline">
              {viewport.projection === 'perspective' ? 'Persp' : 'Ortho'}
            </span>
          </ToolbarButton>
        </div>

        <span role="separator" aria-orientation="vertical" className="h-4 w-[1px] bg-[#464646]" />

        {/* Blender Viewport Shading Segmented Spheres */}
        <div
          role="group"
          aria-label="Viewport Shading Mode"
          className="flex items-center gap-0.5 rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-0.5"
        >
          <ToolbarButton
            label="Wireframe Shading"
            shortcut="Z"
            isToggle
            active={viewport.shading === 'wireframe'}
            onClick={() => onSetShading('wireframe')}
            className="min-h-[20px] min-w-[22px] px-1"
          >
            <SquareDashed className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Solid Clay Shading"
            shortcut="Z"
            isToggle
            active={viewport.shading === 'solid'}
            onClick={() => onSetShading('solid')}
            className="min-h-[20px] min-w-[22px] px-1"
          >
            <Box className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton
            label="Rendered PBR Shading"
            shortcut="Z"
            isToggle
            active={viewport.shading === 'rendered'}
            onClick={() => onSetShading('rendered')}
            className="min-h-[20px] min-w-[22px] px-1"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
        </div>

        <ToolbarButton
          label={viewport.isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Viewport'}
          isToggle
          active={viewport.isFullscreen}
          onClick={onToggleFullscreen}
        >
          {viewport.isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </ToolbarButton>
      </div>
    </div>
  );
}
