import { useState } from 'react';
import { Download, Flame, RotateCcw, Sparkles, Triangle, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type { BakeResolution, BakeTargetMode, MeshNormalsMode } from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { cn } from '@/utils/cn';
import { formatCount } from '@/utils/formatters';

export interface MeshDataInspectorProps {
  onSetMeshNormals: (meshUuid: string, mode: MeshNormalsMode, angle?: number) => void;
  onResetMeshGeometry: (meshUuid: string) => void;
  onBakeMeshTexture: (
    meshUuid: string,
    resolution: BakeResolution,
    targetMode: BakeTargetMode,
  ) => void;
  onRestoreMeshFromBake: (meshUuid: string) => void;
  onDownloadBakedPng: (meshUuid: string) => void;
}

const SHADING_OPTIONS: { id: MeshNormalsMode; label: string; hint: string }[] = [
  { id: 'flat', label: 'Shade Flat', hint: 'Crisp faceted face normals' },
  { id: 'smooth', label: 'Shade Smooth', hint: 'Area-weighted smooth normals' },
  { id: 'auto-smooth', label: 'Auto Smooth', hint: 'Smooth by crease angle (Blender)' },
];

export function MeshDataInspector({
  onSetMeshNormals,
  onResetMeshGeometry,
  onBakeMeshTexture,
  onRestoreMeshFromBake,
  onDownloadBakedPng,
}: MeshDataInspectorProps) {
  const meshData = useLabStore((s) => s.selectedMeshData);
  const [bakeRes, setBakeRes] = useState<BakeResolution>(1024);
  const [bakeTarget, setBakeTarget] = useState<BakeTargetMode>('unlit-basic');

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

      {/* GPU UV-Space Texture Pre-Baker (Web Quality Guarantee) */}
      <CollapsibleSection
        title="UV Texture Pre-Baker (Web Guarantee)"
        defaultOpen
        badge={
          meshData.hasBakedTexture ? (
            <span className="rounded-[2px] bg-[#4fb36a]/25 px-1 text-[9.5px] text-[#6be08b]">
              Baked
            </span>
          ) : null
        }
      >
        <div className="space-y-2">
          <p className="text-[10.5px] leading-snug text-[#9b9b9b]">
            Pre-bake current studio lighting, IBL reflections & material look into a UV texture
            projected directly on this mesh so even basic web renderers preserve visual fidelity.
          </p>

          {/* Resolution Picker */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-[#c8c8c8]">Resolution</span>
            <div
              role="group"
              aria-label="Bake Texture Resolution"
              className="grid grid-cols-3 gap-0.5 rounded-[3px] border border-[#1d1d1d] bg-[#242424] p-0.5"
            >
              {([512, 1024, 2048] as BakeResolution[]).map((res) => (
                <button
                  key={res}
                  type="button"
                  aria-pressed={bakeRes === res}
                  onClick={() => setBakeRes(res)}
                  className={cn(
                    'font-mono-tech h-[20px] rounded-[2px] px-2 text-[10px] transition-colors',
                    bakeRes === res
                      ? 'bg-[#4772b3] text-white'
                      : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  {res}px
                </button>
              ))}
            </div>
          </div>

          {/* Target Material Mode */}
          <div
            role="group"
            aria-label="Bake Output Material Mode"
            className="grid grid-cols-2 overflow-hidden rounded-[3px] border border-[#1d1d1d] bg-[#242424] p-0.5"
          >
            <button
              type="button"
              aria-pressed={bakeTarget === 'unlit-basic'}
              onClick={() => setBakeTarget('unlit-basic')}
              className={cn(
                'h-[22px] rounded-[2px] text-[10px] font-medium transition-colors',
                bakeTarget === 'unlit-basic'
                  ? 'bg-[#4772b3] text-white'
                  : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
              )}
            >
              Unlit Baked (Basic Web)
            </button>
            <button
              type="button"
              aria-pressed={bakeTarget === 'lit-hybrid'}
              onClick={() => setBakeTarget('lit-hybrid')}
              className={cn(
                'h-[22px] rounded-[2px] text-[10px] font-medium transition-colors',
                bakeTarget === 'lit-hybrid'
                  ? 'bg-[#4772b3] text-white'
                  : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
              )}
            >
              Lit Hybrid PBR
            </button>
          </div>

          <button
            type="button"
            onClick={() => onBakeMeshTexture(meshData.uuid, bakeRes, bakeTarget)}
            className="flex h-[26px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#ff9c2a]/70 bg-[#e87d0d]/25 text-[11px] font-semibold text-[#ffd091] hover:bg-[#e87d0d]/40"
          >
            <Flame className="h-3.5 w-3.5 text-[#ff9c2a]" aria-hidden="true" />
            <span>Pre-Bake Studio Look to UV ({bakeRes}px)</span>
          </button>

          {meshData.hasBakedTexture && meshData.bakedPreviewDataUrl && (
            <div className="space-y-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#222222] p-1.5">
              <div className="flex items-center justify-between text-[10px] text-[#a6a6a6]">
                <span>Baked UV Atlas Preview</span>
                <span className="text-[#6be08b]">Projected on Mesh · Ready for Export GLB</span>
              </div>
              <img
                src={meshData.bakedPreviewDataUrl}
                alt={`Pre-baked UV map for ${meshData.name}`}
                className="h-[116px] w-full rounded-[2px] border border-[#383838] object-contain bg-[#181818]"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onDownloadBakedPng(meshData.uuid)}
                  className="flex h-[23px] items-center justify-center gap-1 rounded-[3px] border border-[#5a84c4] bg-[#4772b3] text-[10.5px] font-medium text-white hover:bg-[#527fc4]"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Download PNG
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRestoreMeshFromBake(meshData.uuid);
                    toast.info(`Restored live PBR material on ${meshData.name}`);
                  }}
                  className="flex h-[23px] items-center justify-center gap-1 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[10.5px] font-medium text-[#e0e0e0] hover:bg-[#444444]"
                >
                  <Undo2 className="h-3 w-3" aria-hidden="true" />
                  Restore Live PBR
                </button>
              </div>
            </div>
          )}
        </div>
      </CollapsibleSection>
    </div>
  );
}
