import {
  Activity,
  Axis3D,
  Box,
  Crosshair,
  Globe,
  Grid3X3,
  Maximize2,
  Minimize2,
  Scan,
  SquareDashed,
  Video,
} from 'lucide-react';
import { useLabStore } from '@/store/useLabStore';
import { LIGHTING_PRESETS } from '@/engine/LightingManager';
import type { ShadingMode } from '@/types/lab';
import { ToolbarButton } from '@/components/blender/ToolbarButton';

export interface ViewportToolbarProps {
  onSetShading: (mode: ShadingMode) => void;
  onToggleGrid: () => void;
  onToggleAxes: () => void;
  onToggleStats: () => void;
  onToggleProjection: () => void;
  onFrameSelected: () => void;
  onFrameAll: () => void;
  onToggleFullscreen: () => void;
}

export function ViewportToolbar({
  onSetShading,
  onToggleGrid,
  onToggleAxes,
  onToggleStats,
  onToggleProjection,
  onFrameSelected,
  onFrameAll,
  onToggleFullscreen,
}: ViewportToolbarProps) {
  const viewport = useLabStore((s) => s.viewport);
  const lighting = useLabStore((s) => s.lighting);
  const assetName = useLabStore((s) => s.diagnosticsStatic?.metadata.assetName ?? 'No Asset');

  const presetLabel = lighting.customEnvName
    ? `IBL: ${lighting.customEnvName}`
    : LIGHTING_PRESETS[lighting.preset].label;

  return (
    <div
      role="toolbar"
      aria-label="3D Viewport Header"
      className="pointer-events-auto absolute top-0 right-0 left-0 z-10 flex h-[30px] items-center justify-between border-b border-[#191919]/90 bg-[#2a2a2a]/88 px-2 backdrop-blur-[4px]"
    >
      {/* Left: Asset badge + active lighting pill */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[11px] font-semibold text-[#e6e6e6]" title={assetName}>
          {assetName}
        </span>
        <span className="hidden rounded-[2px] border border-[#444444] bg-[#222222] px-1.5 py-0.5 text-[10px] text-[#9cbef0] sm:inline-block">
          {presetLabel}
        </span>
      </div>

      {/* Right: Overlays, Camera & Blender Viewport Shading pills */}
      <div className="flex items-center gap-1.5">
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
