import { Crosshair, Package, Scan } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type { CameraProjection, CameraViewPreset, NavigationMode } from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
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
  const sceneLightsCount = useLabStore((s) => s.sceneLights.length);

  return (
    <div className="space-y-2 p-2">
      <CollapsibleSection title="Lens & Projection" defaultOpen>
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
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Viewpoint & Framing" defaultOpen>
        <div className="grid grid-cols-2 gap-1">
          {VIEW_BUTTONS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => onSetViewPreset(v.id)}
              className={cn(
                'flex h-[23px] items-center justify-between rounded-[3px] border border-[#444444] bg-[#363636] px-2 text-[11px] text-[#dedede] hover:border-[#5a84c4] hover:bg-[#444444]',
                v.id === 'iso' && 'col-span-2',
              )}
            >
              <span>{v.label}</span>
              {v.keyHint && (
                <kbd className="font-mono-tech rounded-[2px] bg-[#262626] px-1 text-[9.5px] text-[#9b9b9b]">
                  {v.keyHint}
                </kbd>
              )}
            </button>
          ))}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-[#363636] pt-2">
          <button
            type="button"
            onClick={onFrameSelected}
            className="flex h-[24px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] text-[#e0e0e0] hover:bg-[#444444]"
          >
            <Crosshair className="h-3 w-3" aria-hidden="true" />
            <span>Frame Sel (F)</span>
          </button>
          <button
            type="button"
            onClick={onFrameAll}
            className="flex h-[24px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] text-[#e0e0e0] hover:bg-[#444444]"
          >
            <Scan className="h-3 w-3" aria-hidden="true" />
            <span>Frame All</span>
          </button>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Navigation Input" defaultOpen>
        <div className="space-y-1.5">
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
                'h-[22px] rounded-[2px] text-[11px] font-medium transition-colors',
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
                toast.info('Trackpad/Orbit navigation: LMB Orbit · RMB Pan · Click to Select');
              }}
              className={cn(
                'h-[22px] rounded-[2px] text-[11px] font-medium transition-colors',
                viewport.navigationMode === 'orbit'
                  ? 'bg-[#4772b3] text-white'
                  : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
              )}
            >
              Orbit (LMB)
            </button>
          </div>
          <p className="text-[10px] leading-snug text-[#8f8f8f]">
            {viewport.navigationMode === 'blender'
              ? 'MMB Orbit · Shift+MMB Pan · Scroll/Ctrl+MMB Zoom · LMB Select · Alt+LMB Orbit (Trackpad)'
              : 'LMB Drag Orbit · LMB Click Select · RMB Pan · Scroll Zoom'}
          </p>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Website Export" defaultOpen>
        <p className="mb-2 text-[10.5px] leading-snug text-[#9c9c9c]">
          Export <strong>High / Mid / Low</strong> GLB tiers, real Contact Shadow PNG,{' '}
          <code>scene-config.json</code> ({sceneLightsCount} lights), and ready-to-paste Three.js
          code in one place.
        </p>
        <button
          type="button"
          onClick={onOpenExportStudio}
          className="flex h-[26px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#5a84c4] bg-[#4772b3] text-[11px] font-semibold text-white hover:bg-[#527fc4]"
        >
          <Package className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Open Export Studio</span>
        </button>
      </CollapsibleSection>
    </div>
  );
}
