import { Copy, RotateCcw, Sparkles, Trash2, Triangle } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type {
  MeshNormalsMode,
  TransformSnapshot,
  TransformSpace,
} from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { cn } from '@/utils/cn';
import { formatCount } from '@/utils/formatters';

export interface MeshDataInspectorProps {
  onUpdateTransform: (patch: Partial<TransformSnapshot>) => void;
  onSetTransformSpace: (space: TransformSpace) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSetMeshNormals: (meshUuid: string, mode: MeshNormalsMode, angle?: number) => void;
  onResetMeshGeometry: (meshUuid: string) => void;
  onOpenGIBakeTab: () => void;
}

const SHADING_OPTIONS: { id: MeshNormalsMode; label: string; hint: string }[] = [
  { id: 'flat', label: 'Shade Flat', hint: 'Crisp faceted face normals' },
  { id: 'smooth', label: 'Shade Smooth', hint: 'Angle-weighted smooth normals' },
  { id: 'auto-smooth', label: 'Auto Smooth', hint: 'Smooth by crease angle (Blender)' },
];

/**
 * Clean Object & Mesh Data Inspector:
 * Hosts numeric Transform (Location/Rotation/Scale + Global/Local/Normal) and Normals/Auto Smooth.
 */
export function MeshDataInspector({
  onUpdateTransform,
  onSetTransformSpace,
  onDuplicateSelected,
  onDeleteSelected,
  onSetMeshNormals,
  onResetMeshGeometry,
  onOpenGIBakeTab,
}: MeshDataInspectorProps) {
  const meshData = useLabStore((s) => s.selectedMeshData);
  const selectedTransform = useLabStore((s) => s.selectedTransform);
  const selectedObjectUuid = useLabStore((s) => s.selectedObjectUuid);
  const sceneLights = useLabStore((s) => s.sceneLights);
  const scenePrimitives = useLabStore((s) => s.scenePrimitives);
  const transformSpace = useLabStore((s) => s.viewport.transformSpace);

  const isManagedObject =
    sceneLights.some((l) => l.uuid === selectedObjectUuid) ||
    scenePrimitives.some((p) => p.uuid === selectedObjectUuid);
  const isSelectedLight = sceneLights.some((l) => l.uuid === selectedObjectUuid);

  if (!selectedTransform && !meshData) {
    return (
      <div className="space-y-2 p-3 text-center text-[11px] text-[#8c8c8c]">
        <Triangle className="mx-auto h-6 w-6 text-[#587e66]" aria-hidden="true" />
        <div>
          Select any object or light in the 3D Viewport or Outliner to edit its Transform and Mesh
          Normals.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-2">
      {/* 1. Selected Object Transform (Moved cleanly out of Lights!) */}
      {selectedTransform && (
        <CollapsibleSection
          title="Transform"
          defaultOpen
          rightSlot={
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const next: TransformSpace =
                    transformSpace === 'global'
                      ? 'local'
                      : transformSpace === 'local'
                        ? 'normal'
                        : 'global';
                  onSetTransformSpace(next);
                }}
                title="Cycle Transform Orientation (Global / Local / Normal)"
                className="rounded-[2px] border border-[#454545] bg-[#363636] px-1.5 py-0.5 text-[9.5px] uppercase text-[#c8c8c8] hover:bg-[#444444]"
              >
                {transformSpace}
              </button>
              {isManagedObject && (
                <>
                  <button
                    type="button"
                    title="Duplicate Object (Shift+D)"
                    onClick={onDuplicateSelected}
                    className="rounded-[2px] p-1 text-[#c8c8c8] hover:bg-white/10 hover:text-white"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    title="Delete Object (X)"
                    onClick={onDeleteSelected}
                    className="rounded-[2px] p-1 text-[#e07070] hover:bg-white/10 hover:text-[#ff8585]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          }
        >
          <div className="space-y-2">
            <div>
              <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-[#9a9a9a]">
                <span>Location (m)</span>
                <span className="font-mono-tech text-[9px] uppercase text-[#6f97d4]">
                  {transformSpace === 'global' ? 'World' : 'Local'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <PropertyScrubber
                    key={`pos-${axis}`}
                    label={axis}
                    value={selectedTransform.position[idx]}
                    min={-30}
                    max={30}
                    step={0.1}
                    precision={2}
                    showFill={false}
                    onChange={(v) => {
                      const next: [number, number, number] = [...selectedTransform.position];
                      next[idx] = v;
                      onUpdateTransform({ position: next });
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1 text-[10px] font-medium text-[#9a9a9a]">Rotation (°)</div>
              <div className="grid grid-cols-3 gap-1">
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <PropertyScrubber
                    key={`rot-${axis}`}
                    label={axis}
                    value={selectedTransform.rotationDeg[idx]}
                    min={-180}
                    max={180}
                    step={1}
                    precision={1}
                    showFill={false}
                    onChange={(v) => {
                      const next: [number, number, number] = [...selectedTransform.rotationDeg];
                      next[idx] = v;
                      onUpdateTransform({ rotationDeg: next });
                    }}
                  />
                ))}
              </div>
            </div>

            {!isSelectedLight && (
              <div>
                <div className="mb-1 text-[10px] font-medium text-[#9a9a9a]">Scale</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <PropertyScrubber
                      key={`scl-${axis}`}
                      label={axis}
                      value={selectedTransform.scale[idx]}
                      min={0.05}
                      max={20}
                      step={0.05}
                      precision={2}
                      showFill={false}
                      onChange={(v) => {
                        const next: [number, number, number] = [...selectedTransform.scale];
                        next[idx] = v;
                        onUpdateTransform({ scale: next });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {/* 2. Mesh Geometry & Normals / Auto Smooth */}
      {meshData && (
        <>
          <CollapsibleSection
            title="Mesh Normals & Auto Smooth"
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
                  title="Reset geometry and normals to original GLB"
                  className="flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[10px] text-[#e0a629] hover:bg-white/10"
                >
                  <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                  Reset
                </button>
              ) : null
            }
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-[3px] border border-[#363636] bg-[#222222] px-2 py-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Triangle className="h-3 w-3 shrink-0 text-[#62b886]" aria-hidden="true" />
                  <span className="truncate text-[11px] font-medium text-[#ececec]">
                    {meshData.name}
                  </span>
                </div>
                <span className="font-mono-tech shrink-0 text-[9.5px] text-[#9b9b9b]">
                  {formatCount(meshData.triangles)} tris · {meshData.hasUv ? 'UV' : 'No UV'}
                </span>
              </div>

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
                      onClick={() =>
                        onSetMeshNormals(meshData.uuid, opt.id, meshData.autoSmoothAngle)
                      }
                      className={cn(
                        'flex h-[24px] items-center justify-center rounded-[3px] border text-[10px] font-medium transition-colors',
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
                label="Auto Smooth"
                value={meshData.autoSmoothAngle}
                min={0}
                max={180}
                step={1}
                precision={1}
                unit="°"
                defaultValue={30}
                isModified={
                  meshData.normalsMode === 'auto-smooth' &&
                  Math.abs(meshData.autoSmoothAngle - 30) > 0.1
                }
                onChange={(angle) => onSetMeshNormals(meshData.uuid, 'auto-smooth', angle)}
                onReset={() => onSetMeshNormals(meshData.uuid, 'auto-smooth', 30)}
              />
            </div>
          </CollapsibleSection>

          <button
            type="button"
            onClick={onOpenGIBakeTab}
            className="flex h-[25px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#4a5c78] bg-[#2a3342] text-[10.5px] font-medium text-[#b8d4ff] hover:bg-[#36455c] hover:text-white"
          >
            <Sparkles className="h-3 w-3 text-[#f2cb6b]" aria-hidden="true" />
            <span>Pre-Bake Lighting &amp; AO in GI &amp; Bake Tab</span>
          </button>
        </>
      )}
    </div>
  );
}
