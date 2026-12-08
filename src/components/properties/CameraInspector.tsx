import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Package,
  Scan,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type { CameraProjection, CameraViewPreset, NavigationMode } from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { formatBytes, formatCount } from '@/utils/formatters';
import { cn } from '@/utils/cn';

export interface CameraInspectorProps {
  onSetProjection: (proj: CameraProjection) => void;
  onSetFov: (fov: number) => void;
  onSetViewPreset: (preset: CameraViewPreset) => void;
  onSetNavigationMode: (mode: NavigationMode) => void;
  onFrameSelected: () => void;
  onFrameAll: () => void;
  onOpenExportStudio: () => void;
}

const VIEW_BUTTONS: { id: CameraViewPreset; label: string; keyHint?: string }[] = [
  { id: 'front', label: 'Front', keyHint: '1' },
  { id: 'back', label: 'Back', keyHint: '^1' },
  { id: 'right', label: 'Right', keyHint: '3' },
  { id: 'left', label: 'Left', keyHint: '^3' },
  { id: 'top', label: 'Top', keyHint: '7' },
  { id: 'bottom', label: 'Bottom', keyHint: '^7' },
  { id: 'iso', label: '3/4 Hero' },
];

/**
 * Unified Camera & Asset Health Inspector.
 * Combines Camera Lens/Framing with concise Web Readiness stats & collapsed glTF Metadata.
 */
export function CameraInspector({
  onSetProjection,
  onSetFov,
  onSetViewPreset,
  onSetNavigationMode,
  onFrameSelected,
  onFrameAll,
  onOpenExportStudio,
}: CameraInspectorProps) {
  const viewport = useLabStore((s) => s.viewport);
  const staticReport = useLabStore((s) => s.diagnosticsStatic);
  const runtime = useLabStore((s) => s.diagnosticsRuntime);

  const trisOk = !staticReport || staticReport.triangles <= 100_000;
  const callsOk = runtime.drawCalls <= 50;

  return (
    <div className="space-y-2 p-2">
      {/* 1. Camera Lens & Framing */}
      <CollapsibleSection title="Camera & Viewpoint" defaultOpen>
        <div className="space-y-2">
          <div
            role="group"
            aria-label="Camera Projection"
            className="grid grid-cols-2 overflow-hidden rounded-[3px] border border-[#1d1d1d] bg-[#242424] p-0.5"
          >
            {(['perspective', 'orthographic'] as CameraProjection[]).map((proj) => (
              <button
                key={proj}
                type="button"
                aria-pressed={viewport.projection === proj}
                onClick={() => onSetProjection(proj)}
                className={cn(
                  'h-[22px] rounded-[2px] text-[11px] font-medium capitalize transition-colors',
                  viewport.projection === proj
                    ? 'bg-[#4772b3] text-white'
                    : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
                )}
              >
                {proj}
              </button>
            ))}
          </div>

          <PropertyScrubber
            label="Field of View"
            value={viewport.fov}
            min={15}
            max={100}
            step={1}
            precision={0}
            unit="°"
            defaultValue={45}
            isModified={Math.abs(viewport.fov - 45) > 0.5}
            disabled={viewport.projection === 'orthographic'}
            onChange={onSetFov}
          />

          <div className="grid grid-cols-2 gap-1 pt-0.5">
            {VIEW_BUTTONS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onSetViewPreset(v.id)}
                className={cn(
                  'flex h-[22px] items-center justify-between rounded-[3px] border border-[#444444] bg-[#363636] px-2 text-[10.5px] text-[#dedede] hover:border-[#5a84c4] hover:bg-[#444444]',
                  v.id === 'iso' && 'col-span-2',
                )}
              >
                <span>{v.label}</span>
                {v.keyHint && (
                  <kbd className="font-mono-tech rounded-[2px] bg-[#262626] px-1 text-[9px] text-[#9b9b9b]">
                    {v.keyHint}
                  </kbd>
                )}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={onFrameSelected}
              className="flex h-[23px] items-center justify-center gap-1 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[10.5px] text-[#e0e0e0] hover:bg-[#444444]"
            >
              <Crosshair className="h-3 w-3" aria-hidden="true" />
              <span>Frame (F)</span>
            </button>
            <button
              type="button"
              onClick={onFrameAll}
              className="flex h-[23px] items-center justify-center gap-1 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[10.5px] text-[#e0e0e0] hover:bg-[#444444]"
            >
              <Scan className="h-3 w-3" aria-hidden="true" />
              <span>Frame All</span>
            </button>
          </div>
        </div>
      </CollapsibleSection>

      {/* 2. Compact Asset Health & Performance */}
      <CollapsibleSection title="Asset Health & Performance" defaultOpen>
        {!staticReport ? (
          <div className="rounded-[3px] border border-dashed border-[#3c3c3c] bg-[#232323] p-2.5 text-center text-[10.5px] text-[#8c8c8c]">
            Load a .GLB / .GLTF model to inspect triangle budget, VRAM, and draw calls.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  ['Triangles', formatCount(staticReport.triangles)],
                  ['Draw Calls', String(runtime.drawCalls)],
                  ['FPS', `${runtime.fps} (${runtime.frameTimeMs}ms)`],
                  ['Tex VRAM', formatBytes(staticReport.estimatedTextureMemoryBytes)],
                ] as const
              ).map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-[3px] border border-[#353535] bg-[#232323] px-2 py-1"
                >
                  <div className="text-[9px] uppercase text-[#888888]">{label}</div>
                  <div className="font-mono-tech text-[11px] font-semibold text-[#ececec]">
                    {val}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-[10px]">
              <div className="flex items-center gap-1.5 rounded-[3px] bg-[#242424] px-2 py-1">
                {trisOk ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-[#4fb36a]" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-3 w-3 shrink-0 text-[#e0a629]" aria-hidden="true" />
                )}
                <span className="text-[#c8c8c8]">
                  {trisOk ? 'Web triangle budget OK (≤100k)' : 'High polygon count (>100k tris)'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-[3px] bg-[#242424] px-2 py-1">
                {callsOk ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-[#4fb36a]" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-3 w-3 shrink-0 text-[#e0a629]" aria-hidden="true" />
                )}
                <span className="text-[#c8c8c8]">
                  {callsOk ? 'Draw calls lightweight (≤50)' : 'Consider Mid/Low baked export'}
                </span>
              </div>
            </div>
          </div>
        )}
      </CollapsibleSection>

      {/* 3. Navigation & glTF Metadata (Collapsed by Default!) */}
      <CollapsibleSection title="Navigation & glTF Metadata" defaultOpen={false}>
        <div className="space-y-2">
          <div
            role="group"
            aria-label="Viewport Navigation Scheme"
            className="grid grid-cols-2 overflow-hidden rounded-[3px] border border-[#1d1d1d] bg-[#242424] p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewport.navigationMode === 'blender'}
              onClick={() => {
                onSetNavigationMode('blender');
                toast.info('Blender navigation: MMB Orbit · Shift+MMB Pan · Alt+LMB fallback');
              }}
              className={cn(
                'h-[21px] rounded-[2px] text-[10.5px] font-medium transition-colors',
                viewport.navigationMode === 'blender'
                  ? 'bg-[#4772b3] text-white'
                  : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
              )}
            >
              Blender (MMB)
            </button>
            <button
              type="button"
              aria-pressed={viewport.navigationMode === 'orbit'}
              onClick={() => {
                onSetNavigationMode('orbit');
                toast.info('Trackpad/Orbit navigation: LMB Orbit · RMB Pan');
              }}
              className={cn(
                'h-[21px] rounded-[2px] text-[10.5px] font-medium transition-colors',
                viewport.navigationMode === 'orbit'
                  ? 'bg-[#4772b3] text-white'
                  : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
              )}
            >
              Orbit (LMB)
            </button>
          </div>

          {staticReport && (
            <dl className="space-y-1 border-t border-[#363636] pt-2 text-[10.5px]">
              <div className="flex justify-between gap-2">
                <dt className="text-[#8e8e8e]">Asset</dt>
                <dd className="truncate font-medium text-[#e5e5e5]">
                  {staticReport.metadata.assetName}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#8e8e8e]">File Size</dt>
                <dd className="font-mono-tech text-[#dcdcdc]">
                  {staticReport.fileSizeBytes > 0
                    ? formatBytes(staticReport.fileSizeBytes)
                    : 'Procedural'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#8e8e8e]">Objects / Mats</dt>
                <dd className="font-mono-tech text-[#dcdcdc]">
                  {staticReport.objects} / {staticReport.materials}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#8e8e8e]">Generator</dt>
                <dd className="truncate text-[#dcdcdc]">
                  {staticReport.metadata.generator ?? 'Unknown'}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </CollapsibleSection>

      <button
        type="button"
        onClick={onOpenExportStudio}
        className="flex h-[26px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#5a84c4] bg-[#4772b3] text-[11px] font-semibold text-white hover:bg-[#527fc4]"
      >
        <Package className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Open Export Studio</span>
      </button>
    </div>
  );
}
