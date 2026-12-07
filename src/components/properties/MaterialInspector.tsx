import { Check, Copy, Download, Eye, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type { MaterialEditableValues } from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { ColorSwatchPicker } from '@/components/blender/ColorSwatchPicker';
import { cn } from '@/utils/cn';

export interface MaterialInspectorProps {
  onSelectMaterial: (uuid: string) => void;
  onCreateMaterial: () => void;
  onAssignMaterial: (uuid: string) => void;
  onUpdateProperty: <K extends keyof MaterialEditableValues>(
    uuid: string,
    key: K,
    value: MaterialEditableValues[K],
  ) => void;
  onResetProperty: (uuid: string, key: keyof MaterialEditableValues) => void;
  onResetMaterial: (uuid: string) => void;
  onResetAllMaterials: () => void;
  onUpgradeToPhysical: (uuid: string) => void;
  onToggleCompareOriginal: (comparing: boolean) => void;
  onExportGlb: () => Promise<void>;
  onCopyMaterialDiff: () => Promise<void>;
}

export function MaterialInspector({
  onSelectMaterial,
  onCreateMaterial,
  onAssignMaterial,
  onUpdateProperty,
  onResetProperty,
  onResetMaterial,
  onResetAllMaterials,
  onUpgradeToPhysical,
  onToggleCompareOriginal,
  onExportGlb,
  onCopyMaterialDiff,
}: MaterialInspectorProps) {
  const materials = useLabStore((s) => s.materials);
  const selectedMaterialUuid = useLabStore((s) => s.selectedMaterialUuid);
  const selectedObjectUuid = useLabStore((s) => s.selectedObjectUuid);
  const selectedMeshData = useLabStore((s) => s.selectedMeshData);
  const editMode = useLabStore((s) => s.editMode);
  const isComparingOriginal = useLabStore((s) => s.isComparingOriginal);

  const activeMat =
    materials.find((m) => m.uuid === selectedMaterialUuid) ?? materials[0] ?? null;

  const totalModifiedMaterials = materials.filter(
    (m) => m.modifiedKeys.length > 0 || m.wasUpgradedToPhysical,
  ).length;

  if (!activeMat) {
    return (
      <div className="p-3 text-center text-[11px] text-[#8c8c8c]">
        Select a mesh or load a GLB/GLTF asset to inspect materials.
      </div>
    );
  }

  const isMod = (key: keyof MaterialEditableValues) => activeMat.modifiedKeys.includes(key);
  const hasEmissiveActive =
    activeMat.values.emissive.toLowerCase() !== '#000000' || activeMat.hasEmissiveMap;

  const mapBadges = [
    activeMat.hasColorMap && 'Albedo',
    activeMat.hasNormalMap && 'Normal',
    activeMat.hasRoughnessMap && 'Rough',
    activeMat.hasMetalnessMap && 'Metal',
    activeMat.hasEmissiveMap && 'Emissive',
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-2 p-2">
      {/* Material Slot List (Blender Material Slots style) */}
      <CollapsibleSection
        title="Material Slots"
        defaultOpen
        badge={
          <span className="font-mono-tech rounded-[2px] bg-[#242424] px-1 text-[10px] text-[#9b9b9b]">
            {materials.length}
          </span>
        }
        rightSlot={
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onCreateMaterial}
              title="Create a new Physical Material slot"
              className="flex items-center gap-0.5 rounded-[2px] border border-[#4a4a4a] bg-[#3a3a3a] px-1.5 py-0.5 text-[10px] font-medium text-[#e5e5e5] hover:border-[#6a95db] hover:bg-[#4772b3] hover:text-white"
            >
              <Plus className="h-2.5 w-2.5" aria-hidden="true" />
              New
            </button>
            {totalModifiedMaterials > 0 && (
              <button
                type="button"
                onClick={() => {
                  onResetAllMaterials();
                  toast.info('All materials restored to original GLB values');
                }}
                title="Reset all modified materials"
                className="flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[10px] text-[#e0a629] hover:bg-white/10"
              >
                <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                Reset ({totalModifiedMaterials})
              </button>
            )}
          </div>
        }
      >
        <div className="bl-scroll max-h-[112px] space-y-0.5 overflow-y-auto rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-1">
          {materials.map((mat) => {
            const selected = mat.uuid === activeMat.uuid;
            const modified = mat.modifiedKeys.length > 0 || mat.wasUpgradedToPhysical;
            return (
              <button
                key={mat.uuid}
                type="button"
                onClick={() => onSelectMaterial(mat.uuid)}
                className={cn(
                  'flex h-[22px] w-full items-center justify-between gap-2 rounded-[2px] px-1.5 text-left text-[11px] transition-colors',
                  selected
                    ? 'bg-[#4772b3] text-white'
                    : 'text-[#d0d0d0] hover:bg-white/[0.06]',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-full border border-black/40"
                    style={{ backgroundColor: mat.values.baseColor }}
                  />
                  <span className="truncate">{mat.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {modified && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#e0a629]"
                      title="Modified from original"
                    />
                  )}
                  <span
                    className={cn(
                      'font-mono-tech rounded-[2px] px-1 text-[9.5px]',
                      selected ? 'bg-black/25 text-white/90' : 'bg-[#303030] text-[#9b9b9b]',
                    )}
                  >
                    {mat.isPhysical ? 'PHYS' : 'PBR'}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Blender Assign Button (Object Mode whole mesh OR Edit Mode selected vertices/faces) */}
        <div className="mt-1.5">
          <button
            type="button"
            disabled={
              editMode.active
                ? editMode.assignableFaceCount === 0
                : !selectedObjectUuid || !selectedMeshData
            }
            onClick={() => onAssignMaterial(activeMat.uuid)}
            className={cn(
              'flex h-[24px] w-full items-center justify-center gap-1.5 rounded-[3px] border text-[11px] font-semibold transition-colors',
              (editMode.active
                ? editMode.assignableFaceCount === 0
                : !selectedObjectUuid || !selectedMeshData)
                ? 'cursor-not-allowed border-[#343434] bg-[#2a2a2a] text-[#666666]'
                : editMode.active
                  ? 'border-[#ff9c2a] bg-[#e87d0d]/25 text-[#ffd091] hover:bg-[#e87d0d]/40'
                  : 'border-[#5a84c4] bg-[#4772b3]/85 text-white hover:bg-[#527fc4]',
            )}
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            <span>
              {editMode.active
                ? editMode.assignableFaceCount > 0
                  ? `Assign to ${editMode.assignableFaceCount} Selected Face${editMode.assignableFaceCount === 1 ? '' : 's'}`
                  : 'Select Vertices / Faces to Assign'
                : selectedMeshData
                  ? `Assign to "${selectedMeshData.name}"`
                  : 'Select a Mesh to Assign Material'}
            </span>
          </button>
        </div>

        {/* Active Material Summary + Compare Original Bar */}
        <div className="mt-2 flex items-center justify-between gap-1.5">
          <button
            type="button"
            aria-pressed={isComparingOriginal}
            disabled={totalModifiedMaterials === 0}
            onClick={() => onToggleCompareOriginal(!isComparingOriginal)}
            className={cn(
              'flex h-[23px] flex-1 items-center justify-center gap-1.5 rounded-[3px] border text-[11px] font-medium transition-colors',
              totalModifiedMaterials === 0
                ? 'cursor-not-allowed border-[#343434] bg-[#2c2c2c] text-[#666666]'
                : isComparingOriginal
                  ? 'border-[#e0a629] bg-[#e0a629]/20 text-[#f5c75d]'
                  : 'border-[#484848] bg-[#363636] text-[#dcdcdc] hover:bg-[#444444]',
            )}
          >
            <Eye className="h-3 w-3" aria-hidden="true" />
            <span>{isComparingOriginal ? 'Viewing Original GLB' : 'Compare Original'}</span>
          </button>

          {(activeMat.modifiedKeys.length > 0 || activeMat.wasUpgradedToPhysical) && (
            <button
              type="button"
              onClick={() => {
                onResetMaterial(activeMat.uuid);
                toast.info(`Reset ${activeMat.name}`);
              }}
              title="Reset selected material to original"
              className="flex h-[23px] items-center gap-1 rounded-[3px] border border-[#4a4a4a] bg-[#363636] px-2 text-[11px] text-[#e0a629] hover:bg-[#444444]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>

        {mapBadges.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-[#888888]">Maps:</span>
            {mapBadges.map((badge) => (
              <span
                key={badge}
                className="rounded-[2px] border border-[#3d3d3d] bg-[#242424] px-1.5 py-0.2 text-[9.5px] text-[#b4b4b4]"
              >
                {badge}
              </span>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* Core PBR Surface Properties */}
      <CollapsibleSection title="Surface (Principled PBR)" defaultOpen>
        <div className="space-y-1.5">
          <ColorSwatchPicker
            label="Base Color"
            value={activeMat.values.baseColor}
            isModified={isMod('baseColor')}
            onChange={(v) => onUpdateProperty(activeMat.uuid, 'baseColor', v)}
            onReset={() => onResetProperty(activeMat.uuid, 'baseColor')}
          />
          <PropertyScrubber
            label="Metalness"
            value={activeMat.values.metalness}
            min={0}
            max={1}
            step={0.01}
            precision={2}
            defaultValue={activeMat.originalValues.metalness}
            isModified={isMod('metalness')}
            onChange={(v) => onUpdateProperty(activeMat.uuid, 'metalness', v)}
            onReset={() => onResetProperty(activeMat.uuid, 'metalness')}
          />
          <PropertyScrubber
            label="Roughness"
            value={activeMat.values.roughness}
            min={0}
            max={1}
            step={0.01}
            precision={2}
            defaultValue={activeMat.originalValues.roughness}
            isModified={isMod('roughness')}
            onChange={(v) => onUpdateProperty(activeMat.uuid, 'roughness', v)}
            onReset={() => onResetProperty(activeMat.uuid, 'roughness')}
          />

          {/* Conditional: Normal Scale only when a normal map is present */}
          {activeMat.hasNormalMap && (
            <PropertyScrubber
              label="Normal Scale"
              value={activeMat.values.normalScale}
              min={0}
              max={3}
              step={0.02}
              precision={2}
              defaultValue={activeMat.originalValues.normalScale}
              isModified={isMod('normalScale')}
              onChange={(v) => onUpdateProperty(activeMat.uuid, 'normalScale', v)}
              onReset={() => onResetProperty(activeMat.uuid, 'normalScale')}
            />
          )}

          <PropertyScrubber
            label="Opacity"
            value={activeMat.values.opacity}
            min={0}
            max={1}
            step={0.01}
            precision={2}
            defaultValue={activeMat.originalValues.opacity}
            isModified={isMod('opacity')}
            onChange={(v) => onUpdateProperty(activeMat.uuid, 'opacity', v)}
            onReset={() => onResetProperty(activeMat.uuid, 'opacity')}
          />
        </div>
      </CollapsibleSection>

      {/* Emission Section */}
      <CollapsibleSection title="Emission" defaultOpen={hasEmissiveActive}>
        <div className="space-y-1.5">
          <ColorSwatchPicker
            label="Emissive"
            value={activeMat.values.emissive}
            isModified={isMod('emissive')}
            onChange={(v) => onUpdateProperty(activeMat.uuid, 'emissive', v)}
            onReset={() => onResetProperty(activeMat.uuid, 'emissive')}
          />
          {hasEmissiveActive && (
            <PropertyScrubber
              label="Emissive Strength"
              value={activeMat.values.emissiveIntensity}
              min={0}
              max={5}
              step={0.05}
              precision={2}
              defaultValue={activeMat.originalValues.emissiveIntensity}
              isModified={isMod('emissiveIntensity')}
              onChange={(v) => onUpdateProperty(activeMat.uuid, 'emissiveIntensity', v)}
              onReset={() => onResetProperty(activeMat.uuid, 'emissiveIntensity')}
            />
          )}
        </div>
      </CollapsibleSection>

      {/* Advanced Physical Controls — shown ONLY when applicable (MeshPhysicalMaterial) */}
      {activeMat.isPhysical ? (
        <CollapsibleSection
          title="Physical (Transmission & Coat)"
          defaultOpen
          badge={
            activeMat.wasUpgradedToPhysical ? (
              <span className="rounded-[2px] bg-[#4772b3]/30 px-1 text-[9.5px] text-[#8db6f5]">
                Upgraded
              </span>
            ) : null
          }
        >
          <div className="space-y-1.5">
            <PropertyScrubber
              label="Transmission"
              value={activeMat.values.transmission}
              min={0}
              max={1}
              step={0.01}
              precision={2}
              defaultValue={activeMat.originalValues.transmission}
              isModified={isMod('transmission')}
              onChange={(v) => onUpdateProperty(activeMat.uuid, 'transmission', v)}
              onReset={() => onResetProperty(activeMat.uuid, 'transmission')}
            />
            <PropertyScrubber
              label="IOR"
              value={activeMat.values.ior}
              min={1.0}
              max={2.333}
              step={0.01}
              precision={3}
              defaultValue={activeMat.originalValues.ior}
              isModified={isMod('ior')}
              onChange={(v) => onUpdateProperty(activeMat.uuid, 'ior', v)}
              onReset={() => onResetProperty(activeMat.uuid, 'ior')}
            />
            <PropertyScrubber
              label="Thickness"
              value={activeMat.values.thickness}
              min={0}
              max={5}
              step={0.05}
              precision={2}
              defaultValue={activeMat.originalValues.thickness}
              isModified={isMod('thickness')}
              onChange={(v) => onUpdateProperty(activeMat.uuid, 'thickness', v)}
              onReset={() => onResetProperty(activeMat.uuid, 'thickness')}
            />
            <PropertyScrubber
              label="Clearcoat"
              value={activeMat.values.clearcoat}
              min={0}
              max={1}
              step={0.01}
              precision={2}
              defaultValue={activeMat.originalValues.clearcoat}
              isModified={isMod('clearcoat')}
              onChange={(v) => onUpdateProperty(activeMat.uuid, 'clearcoat', v)}
              onReset={() => onResetProperty(activeMat.uuid, 'clearcoat')}
            />
            {activeMat.values.clearcoat > 0.001 && (
              <PropertyScrubber
                label="Coat Roughness"
                value={activeMat.values.clearcoatRoughness}
                min={0}
                max={1}
                step={0.01}
                precision={2}
                defaultValue={activeMat.originalValues.clearcoatRoughness}
                isModified={isMod('clearcoatRoughness')}
                onChange={(v) => onUpdateProperty(activeMat.uuid, 'clearcoatRoughness', v)}
                onReset={() => onResetProperty(activeMat.uuid, 'clearcoatRoughness')}
              />
            )}
          </div>
        </CollapsibleSection>
      ) : (
        <div className="rounded-[4px] border border-[#363636] bg-[#2a2a2a] p-2">
          <div className="mb-1.5 text-[10.5px] text-[#9b9b9b]">
            Advanced optical controls (Transmission, IOR, Thickness, Clearcoat) apply to{' '}
            <span className="font-mono-tech text-[#cccccc]">MeshPhysicalMaterial</span>.
          </div>
          <button
            type="button"
            onClick={() => {
              onUpgradeToPhysical(activeMat.uuid);
              toast.success(`Promoted "${activeMat.name}" to MeshPhysicalMaterial`);
            }}
            className="flex h-[24px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#4c4c4c] bg-[#363636] text-[11px] font-medium text-[#e2e2e2] hover:border-[#5685cc] hover:bg-[#424242]"
          >
            <Sparkles className="h-3 w-3 text-[#7aa8f0]" aria-hidden="true" />
            <span>Convert to Physical Material (Temporary)</span>
          </button>
        </div>
      )}

      {/* Non-Destructive Export Footer */}
      <div className="rounded-[4px] border border-[#222222] bg-[#242424] p-2">
        <div className="mb-2 text-[10px] text-[#909090]">
          Adjustments are non-destructive and do not alter your source file on disk.
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onExportGlb}
            className="flex h-[25px] items-center justify-center gap-1.5 rounded-[3px] border border-[#5a84c4] bg-[#4772b3] text-[11px] font-medium text-white hover:bg-[#527fc4]"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>Export GLB</span>
          </button>
          <button
            type="button"
            onClick={onCopyMaterialDiff}
            className="flex h-[25px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] font-medium text-[#dcdcdc] hover:bg-[#444444]"
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>Copy Diff JSON</span>
          </button>
        </div>
      </div>
    </div>
  );
}
