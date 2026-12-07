import {
  Activity,
  Axis3D,
  Box,
  CheckSquare,
  Crosshair,
  Dot,
  Globe,
  Grid3X3,
  Link2,
  Maximize2,
  Minimize2,
  MousePointerSquareDashed,
  Pencil,
  Scan,
  Square,
  SquareDashed,
  Video,
} from 'lucide-react';
import { useLabStore } from '@/store/useLabStore';
import { LIGHTING_PRESETS } from '@/engine/LightingManager';
import type { EditSelectionMode, ShadingMode } from '@/types/lab';
import { ToolbarButton } from '@/components/blender/ToolbarButton';
import { cn } from '@/utils/cn';

export interface ViewportToolbarProps {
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
  onToggleProjection: () => void;
  onFrameSelected: () => void;
  onFrameAll: () => void;
  onToggleFullscreen: () => void;
  extraRightSlot?: React.ReactNode;
}

export function ViewportToolbar({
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
  onToggleProjection,
  onFrameSelected,
  onFrameAll,
  onToggleFullscreen,
  extraRightSlot,
}: ViewportToolbarProps) {
  const viewport = useLabStore((s) => s.viewport);
  const lighting = useLabStore((s) => s.lighting);
  const editMode = useLabStore((s) => s.editMode);
  const assetName = useLabStore((s) => s.diagnosticsStatic?.metadata.assetName ?? 'No Asset');

  const presetLabel = lighting.customEnvName
    ? `IBL: ${lighting.customEnvName}`
    : LIGHTING_PRESETS[lighting.preset].label;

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
            <span className="truncate text-[11px] font-semibold text-[#e6e6e6]" title={assetName}>
              {assetName}
            </span>
            <span className="hidden rounded-[2px] border border-[#444444] bg-[#222222] px-1.5 py-0.5 text-[10px] text-[#9cbef0] sm:inline-block">
              {presetLabel}
            </span>
          </div>
        )}
      </div>

      {/* Right: Render Tier, Overlays, Camera & Blender Viewport Shading pills */}
      <div className="flex shrink-0 items-center gap-1.5">
        {extraRightSlot}
        <div role="group" aria-label="Viewport Overlays" className="flex items-center gap-0.5">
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
