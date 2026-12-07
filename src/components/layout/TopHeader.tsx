import React, { useRef } from 'react';
import {
  Box,
  Code2,
  Download,
  Film,
  FolderOpen,
  Keyboard,
  MousePointer2,
  PanelRight,
  Sparkles,
  Sun,
} from 'lucide-react';
import * as Popover from '@radix-ui/react-popover';
import { useLabStore } from '@/store/useLabStore';
import { LIGHTING_PRESETS } from '@/engine/LightingManager';
import type { LightingPresetId, NavigationMode } from '@/types/lab';
import { ToolbarButton } from '@/components/blender/ToolbarButton';

export interface TopHeaderProps {
  onOpenAssetFiles: (files: File[]) => Promise<void>;
  onLoadDemo: () => void;
  onExportGlb: () => Promise<void>;
  onCopyWebsiteSnippet: () => Promise<void>;
  onSelectLightingPreset: (preset: LightingPresetId) => void;
  onSetNavigationMode: (mode: NavigationMode) => void;
}

const PRESET_IDS: LightingPresetId[] = [
  'none',
  'studio-soft',
  'studio-high-contrast',
  'outdoor',
  'neutral',
  'dark-studio',
];

const SHORTCUTS: [string, string][] = [
  ['Shift + A', 'Add Light or Staging Object'],
  ['G / R / S', 'Move / Rotate / Scale Gizmo'],
  ['Shift + D / X', 'Duplicate / Delete Light or Object'],
  ['Tab', 'Toggle Object Mode / Edit Mode'],
  ['1 / 2 (Edit)', 'Vertex Select / Face Select'],
  ['B / L / A (Edit)', 'Box Select / Linked Island / All'],
  ['Ctrl + I (Edit)', 'Invert Vertex/Face Selection'],
  ['LMB Click', 'Select Object, Vertex, or Face'],
  ['MMB / Alt+LMB', 'Orbit Viewport'],
  ['Shift + MMB', 'Pan Viewport'],
  ['Scroll / Ctrl+MMB', 'Zoom'],
  ['F / Numpad .', 'Frame Selected'],
  ['Home', 'Frame All'],
  ['1 / 3 / 7 (+Ctrl)', 'Front / Right / Top (Object Mode)'],
  ['5', 'Toggle Perspective / Orthographic'],
  ['Z', 'Cycle Shading (Rendered / Solid / Wire)'],
  ['Shift + Alt + Z', 'Toggle Selection Overlays'],
  ['H / Alt+H', 'Hide Selected / Unhide All'],
  ['Space', 'Play / Pause Animation'],
  ['Shift + Drag Field', '10× Fine Scrubber Precision'],
  ['Backspace on Field', 'Reset Value to Original'],
];

export function TopHeader({
  onOpenAssetFiles,
  onLoadDemo,
  onExportGlb,
  onCopyWebsiteSnippet,
  onSelectLightingPreset,
  onSetNavigationMode,
}: TopHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lighting = useLabStore((s) => s.lighting);
  const navigationMode = useLabStore((s) => s.viewport.navigationMode);
  const showRightDock = useLabStore((s) => s.showRightDock);
  const showTimelineDock = useLabStore((s) => s.showTimelineDock);
  const setShowRightDock = useLabStore((s) => s.setShowRightDock);
  const setShowTimelineDock = useLabStore((s) => s.setShowTimelineDock);

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length > 0) {
      await onOpenAssetFiles(files);
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Preview Lab Main Toolbar"
      className="flex h-[32px] items-center justify-between gap-2 border-b border-[#111111] bg-[#2a2a2a] px-2.5"
    >
      {/* Left: Brand & File Operations */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 pr-1">
          <span className="flex h-5 w-5 items-center justify-center rounded-[3px] bg-[#e87d0d] text-[#141414]">
            <Box className="h-3.5 w-3.5 stroke-[2.4]" aria-hidden="true" />
          </span>
          <span className="text-[11.5px] font-bold tracking-wide text-[#f0f0f0]">
            PREVIEW LAB
          </span>
          <span className="font-mono-tech hidden rounded-[2px] border border-[#444444] bg-[#202020] px-1 text-[9.5px] text-[#9a9a9a] sm:inline">
            Three.js
          </span>
        </div>

        <span role="separator" aria-orientation="vertical" className="h-4 w-[1px] bg-[#424242]" />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.webp,.ktx2"
          onChange={handleFileInput}
          className="hidden"
        />

        <div role="group" aria-label="Asset File Actions" className="flex items-center gap-1">
          <ToolbarButton
            label="Open .GLB or .GLTF files"
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#e8a94c]" aria-hidden="true" />
            <span>Open GLB</span>
          </ToolbarButton>

          <ToolbarButton label="Load Built-in Demo Showcase Rig" onClick={onLoadDemo}>
            <Sparkles className="h-3.5 w-3.5 text-[#7aa8f0]" aria-hidden="true" />
            <span className="hidden md:inline">Demo Rig</span>
          </ToolbarButton>

          <ToolbarButton label="Export Modified GLB" onClick={onExportGlb}>
            <Download className="h-3.5 w-3.5 text-[#5ec47a]" aria-hidden="true" />
            <span>Export GLB</span>
          </ToolbarButton>

          <ToolbarButton
            label="Copy Three.js Website Parity Config"
            onClick={onCopyWebsiteSnippet}
          >
            <Code2 className="h-3.5 w-3.5 text-[#b794f6]" aria-hidden="true" />
            <span className="hidden lg:inline">Website Code</span>
          </ToolbarButton>
        </div>
      </div>

      {/* Right: Lighting Quick Switcher, Input Scheme, Workspace Toggles, Shortcuts */}
      <div className="flex items-center gap-1.5">
        <div className="hidden items-center gap-1 sm:flex">
          <Sun className="h-3.5 w-3.5 text-[#e0a64b]" aria-hidden="true" />
          <select
            aria-label="Quick Lighting Preset"
            value={lighting.preset}
            onChange={(e) => onSelectLightingPreset(e.target.value as LightingPresetId)}
            className="h-[23px] rounded-[3px] border border-[#464646] bg-[#363636] px-1.5 text-[11px] text-[#e5e5e5] outline-none hover:bg-[#424242]"
          >
            {PRESET_IDS.map((id) => (
              <option key={id} value={id} className="bg-[#282828]">
                {LIGHTING_PRESETS[id].label}
              </option>
            ))}
          </select>
        </div>

        <ToolbarButton
          label={
            navigationMode === 'blender'
              ? 'Blender Navigation (MMB Orbit) — Click for Trackpad/Orbit (LMB)'
              : 'Orbit Navigation (LMB Orbit) — Click for Blender (MMB)'
          }
          isToggle
          active={navigationMode === 'blender'}
          onClick={() =>
            onSetNavigationMode(navigationMode === 'blender' ? 'orbit' : 'blender')
          }
        >
          <MousePointer2 className="h-3 w-3" aria-hidden="true" />
          <span className="hidden sm:inline">
            {navigationMode === 'blender' ? 'Blender Nav' : 'Orbit Nav'}
          </span>
        </ToolbarButton>

        <span role="separator" aria-orientation="vertical" className="h-4 w-[1px] bg-[#424242]" />

        <div role="group" aria-label="Workspace Panels" className="flex items-center gap-0.5">
          <ToolbarButton
            label="Toggle Animation Timeline"
            isToggle
            active={showTimelineDock}
            onClick={() => setShowTimelineDock(!showTimelineDock)}
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarButton
            label="Toggle Outliner & Properties Dock"
            isToggle
            active={showRightDock}
            onClick={() => setShowRightDock(!showRightDock)}
          >
            <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          </ToolbarButton>
        </div>

        {/* Keyboard Shortcuts Popover */}
        <Popover.Root>
          <Popover.Trigger asChild>
            <button
              type="button"
              aria-label="Blender Keyboard Shortcuts"
              title="Keyboard Shortcuts"
              className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded-[3px] border border-transparent bg-[#363636] px-1.5 text-[#d6d6d6] hover:border-[#525252] hover:bg-[#444444] hover:text-white"
            >
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="end"
              sideOffset={6}
              className="z-50 w-[300px] rounded-[4px] border border-[#141414] bg-[#282828] p-2.5 shadow-2xl"
            >
              <div className="mb-2 border-b border-[#3a3a3a] pb-1.5 text-[11px] font-semibold text-[#f0f0f0]">
                Blender-Style Shortcuts
              </div>
              <dl className="space-y-1 text-[11px]">
                {SHORTCUTS.map(([keys, desc]) => (
                  <div key={keys} className="flex items-center justify-between gap-2">
                    <dt className="text-[#b6b6b6]">{desc}</dt>
                    <dd className="font-mono-tech shrink-0 rounded-[2px] border border-[#444444] bg-[#1f1f1f] px-1.5 py-0.5 text-[10px] text-[#e5e5e5]">
                      {keys}
                    </dd>
                  </div>
                ))}
              </dl>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </div>
  );
}
