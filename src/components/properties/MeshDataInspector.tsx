import { RotateCcw, Sparkles, Triangle } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type { MeshNormalsMode } from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { cn } from '@/utils/cn';
import { formatCount } from '@/utils/formatters';

export interface MeshDataInspectorProps {
  onSetMeshNormals: (meshUuid: string, mode: MeshNormalsMode, angle?: number) => void;
  onResetMeshGeometry: (meshUuid: string) => void;
  extraSlot?: React.ReactNode;
}

const SHADING_OPTIONS: { id: MeshNormalsMode; label: string; hint: string }[] = [
  { id: 'flat', label: 'Shade Flat', hint: 'Crisp faceted face normals' },
  { id: 'smooth', label: 'Shade Smooth', hint: 'Area-weighted smooth normals' },
  { id: 'auto-smooth', label: 'Auto Smooth', hint: 'Smooth by crease angle (Blender)' },
];

export function MeshDataInspector({
  onSetMeshNormals,
  onResetMeshGeometry,
  extraSlot,
}: MeshDataInspectorProps) {
  const meshData = useLabStore((s) => s.selectedMeshData);

  if (!meshData) {
    return (
      <div className="space-y-2 p-3 text-center text-[11px] text-[#8c8c8c]">
        <Triangle className="mx-auto h-6 w-6 text-[#587e66]" aria-hidden="true" />
        <div>Select a Mesh object in the 3D Viewport or Outliner to edit Normals, Auto Smooth, and UV Pre-Bake settings.</div>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-2">
      {/* Mesh Data Header Summary */}
      <CollapsibleSection
        title="Object Data (Mesh)"
        defaultOpen
        badge={
          meshData.normalsMode !== 'original' ? (
            <span className="rounded-[2px] bg-[#e0a629]/20 px-1 text-[9.5px] text-[#e0a629]">
              Modified
            </span>
          ) : null
        }
        rightSlot={
          meshData.normalsMode !== 'original' || meshData.hasBakedTexture ? (
            <button
              type="button"
              onClick={() => {
                onResetMeshGeometry(meshData.uuid);
                toast.info(`Restored original geometry for ${meshData.name}`);
              }}
              title="Reset geometry, normals, and materials to original GLB"
              className="flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[10px] text-[#e0a629] hover:bg-white/10"
            >
              <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
              Reset
            </button>
          ) : null
        }
      >
        <div className="mb-2 flex items-center justify-between rounded-[3px] border border-[#363636] bg-[#222222] px-2 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Triangle className="h-3.5 w-3.5 shrink-0 text-[#62b886]" aria-hidden="true" />
            <span className="truncate text-[11px] font-semibold text-[#ececec]">
              {meshData.name}
            </span>
          </div>
          <span className="font-mono-tech shrink-0 text-[10px] text-[#9b9b9b]">
            {meshData.hasUv ? 'UVMap' : 'No UV'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1 text-center">
          <div className="rounded-[3px] border border-[#353535] bg-[#232323] py-1">
            <div className="text-[9px] uppercase text-[#888888]">Verts</div>
            <div className="font-mono-tech text-[11px] font-semibold text-[#e2e2e2]">
              {formatCount(meshData.vertices)}
            </div>
          </div>
          <div className="rounded-[3px] border border-[#353535] bg-[#232323] py-1">
            <div className="text-[9px] uppercase text-[#888888]">Tris</div>
            <div className="font-mono-tech text-[11px] font-semibold text-[#e2e2e2]">
              {formatCount(meshData.triangles)}
            </div>
          </div>
          <div className="rounded-[3px] border border-[#353535] bg-[#232323] py-1">
            <div className="text-[9px] uppercase text-[#888888]">Slots</div>
            <div className="font-mono-tech text-[11px] font-semibold text-[#e2e2e2]">
              {meshData.materialSlotCount}
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Blender Normals & Auto Smooth by Angle */}
      <CollapsibleSection title="Normals & Auto Smooth" defaultOpen>
        <div className="space-y-2">
          <div
            role="group"
            aria-label="Mesh Shading Mode"
            className="grid grid-cols-3 gap-1"
          >
            {SHADING_OPTIONS.map((opt) => {
              const active = meshData.normalsMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  title={opt.hint}
                  onClick={() => {
                    onSetMeshNormals(meshData.uuid, opt.id, meshData.autoSmoothAngle);
                  }}
                  className={cn(
                    'flex h-[25px] items-center justify-center rounded-[3px] border text-[10.5px] font-medium transition-colors',
                    active
                      ? 'border-[#5a84c4] bg-[#4772b3] text-white'
                      : 'border-[#444444] bg-[#353535] text-[#d6d6d6] hover:bg-[#424242]',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <PropertyScrubber
            label="Auto Smooth Angle"
            value={meshData.autoSmoothAngle}
            min={0}
            max={180}
            step={1}
            precision={1}
            unit="°"
            defaultValue={30}
            isModified={
              meshData.normalsMode === 'auto-smooth' && Math.abs(meshData.autoSmoothAngle - 30) > 0.1
            }
            onChange={(angle) => onSetMeshNormals(meshData.uuid, 'auto-smooth', angle)}
            onReset={() => onSetMeshNormals(meshData.uuid, 'auto-smooth', 30)}
          />

          <div className="flex items-center justify-between gap-1 text-[10px] text-[#949494]">
            <span>
              {meshData.normalsMode === 'original'
                ? 'Using untouched original GLB normals'
                : meshData.normalsMode === 'flat'
                  ? 'Faceted flat face normals active'
                  : meshData.normalsMode === 'smooth'
                    ? 'Full smooth averaged normals active'
                    : `Crease edges split above ${meshData.autoSmoothAngle.toFixed(1)}°`}
            </span>
            {meshData.normalsMode !== 'original' && (
              <button
                type="button"
                onClick={() => onSetMeshNormals(meshData.uuid, 'original')}
                className="shrink-0 text-[#9dbff2] hover:underline"
              >
                Original
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 rounded-[3px] border border-[#343434] bg-[#242424] px-2 py-1 text-[10px] text-[#9b9b9b]">
            <Sparkles className="h-3 w-3 shrink-0 text-[#62b886]" aria-hidden="true" />
            <span>Computed normals are preserved when you export a modified .GLB.</span>
          </div>
        </div>
      </CollapsibleSection>

      {/* Extra slot for UV Texture Pre-Baker (mounted in Commit 5) */}
      {extraSlot}
    </div>
  );
}
