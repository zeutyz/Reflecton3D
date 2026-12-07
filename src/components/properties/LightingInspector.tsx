import React, { useRef } from 'react';
import { Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import { LIGHTING_PRESETS } from '@/engine/LightingManager';
import type {
  BackgroundMode,
  LightingPresetId,
  RenderQualityState,
  RenderTier,
  ToneMappingMode,
} from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { ColorSwatchPicker } from '@/components/blender/ColorSwatchPicker';
import { cn } from '@/utils/cn';

export interface LightingInspectorProps {
  onSelectPreset: (preset: LightingPresetId) => void;
  onUpdateLighting: (patch: Partial<ReturnType<typeof useLabStore.getState>['lighting']>) => void;
  onSetRenderTier: (tier: RenderTier) => void;
  onUpdateRenderQuality: (patch: Partial<RenderQualityState>) => void;
  onUploadEnvironment: (file: File) => Promise<void>;
  onClearCustomEnvironment: () => void;
}

const PRESET_ORDER: LightingPresetId[] = [
  'studio-soft',
  'studio-high-contrast',
  'outdoor',
  'neutral',
  'dark-studio',
];

const TONE_MAPPING_OPTIONS: { value: ToneMappingMode; label: string }[] = [
  { value: 'ACESFilmic', label: 'ACES Filmic (Web Standard)' },
  { value: 'AgX', label: 'AgX (Blender 4.x Filmic)' },
  { value: 'Neutral', label: 'Khronos PBR Neutral' },
  { value: 'Reinhard', label: 'Reinhard' },
  { value: 'Cineon', label: 'Cineon' },
  { value: 'Linear', label: 'Linear (No Tone Mapping)' },
];

const BACKGROUND_MODES: { value: BackgroundMode; label: string }[] = [
  { value: 'environment', label: 'Environment' },
  { value: 'solid', label: 'Solid' },
  { value: 'transparent', label: 'Transparent' },
];

export function LightingInspector({
  onSelectPreset,
  onUpdateLighting,
  onSetRenderTier,
  onUpdateRenderQuality,
  onUploadEnvironment,
  onClearCustomEnvironment,
}: LightingInspectorProps) {
  const lighting = useLabStore((s) => s.lighting);
  const renderQuality = useLabStore((s) => s.renderQuality);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await onUploadEnvironment(file);
      toast.success(`Loaded custom environment: ${file.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load HDR/EXR environment');
    }
  };

  return (
    <div className="space-y-2 p-2">
      <CollapsibleSection title="Environment Presets" defaultOpen>
        <div className="grid grid-cols-1 gap-1.5">
          {PRESET_ORDER.map((id) => {
            const preset = LIGHTING_PRESETS[id];
            const isSelected = lighting.preset === id && !lighting.customEnvName;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectPreset(id)}
                className={cn(
                  'flex items-center gap-2 rounded-[3px] border p-1.5 text-left transition-colors',
                  isSelected
                    ? 'border-[#5685cc] bg-[#4772b3]/25 text-[#ffffff]'
                    : 'border-[#3a3a3a] bg-[#333333] text-[#d6d6d6] hover:border-[#525252] hover:bg-[#3b3b3b]',
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-6 w-8 shrink-0 rounded-[2px] border border-black/40"
                  style={{ background: preset.previewGradient }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-medium">{preset.label}</div>
                  <div className="truncate text-[10px] text-[#9b9b9b]">{preset.description}</div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Custom HDR / EXR Upload */}
        <div className="mt-2 border-t border-[#383838] pt-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".hdr,.exr"
            onChange={handleFileChange}
            className="hidden"
          />
          {lighting.customEnvName ? (
            <div className="flex items-center justify-between gap-1.5 rounded-[3px] border border-[#4772b3] bg-[#4772b3]/20 px-2 py-1 text-[11px]">
              <span className="truncate text-[#e5e5e5]" title={lighting.customEnvName}>
                IBL: {lighting.customEnvName}
              </span>
              <button
                type="button"
                onClick={onClearCustomEnvironment}
                aria-label="Clear custom environment"
                className="rounded-[2px] p-0.5 text-[#c8c8c8] hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-[24px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-dashed border-[#525252] bg-[#323232] text-[11px] text-[#cccccc] hover:border-[#6e9be0] hover:bg-[#3a3a3a] hover:text-white"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>Load Custom HDR / EXR</span>
            </button>
          )}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Lighting & Reflections" defaultOpen>
        <div className="space-y-1.5">
          <PropertyScrubber
            label="IBL Intensity"
            value={lighting.environmentIntensity}
            min={0}
            max={3}
            step={0.05}
            precision={2}
            defaultValue={1.0}
            isModified={Math.abs(lighting.environmentIntensity - 1.0) > 0.005}
            onChange={(environmentIntensity) => onUpdateLighting({ environmentIntensity })}
          />
          <PropertyScrubber
            label="Light Rig Intensity"
            value={lighting.lightIntensity}
            min={0}
            max={4}
            step={0.05}
            precision={2}
            defaultValue={1.2}
            isModified={Math.abs(lighting.lightIntensity - 1.2) > 0.005}
            onChange={(lightIntensity) => onUpdateLighting({ lightIntensity })}
          />
          <PropertyScrubber
            label="Env Rotation"
            value={lighting.envRotation}
            min={0}
            max={360}
            step={1}
            precision={0}
            unit="°"
            defaultValue={0}
            isModified={lighting.envRotation !== 0}
            onChange={(envRotation) => onUpdateLighting({ envRotation })}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Color Management" defaultOpen>
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="tone-mapping-select"
              className="w-[98px] shrink-0 text-right text-[11px] text-[#c8c8c8]"
            >
              Tone Mapping
            </label>
            <select
              id="tone-mapping-select"
              value={lighting.toneMapping}
              onChange={(e) =>
                onUpdateLighting({ toneMapping: e.target.value as ToneMappingMode })
              }
              className="h-[22px] flex-1 rounded-[3px] border border-[#4a4a4a] bg-[#3d3d3d] px-1.5 text-[11px] text-[#e5e5e5] outline-none hover:bg-[#464646]"
            >
              {TONE_MAPPING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-[#2b2b2b]">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <PropertyScrubber
            label="Exposure"
            value={lighting.exposure}
            min={0.1}
            max={3.0}
            step={0.02}
            precision={2}
            defaultValue={LIGHTING_PRESETS[lighting.preset].defaultExposure}
            isModified={
              Math.abs(lighting.exposure - LIGHTING_PRESETS[lighting.preset].defaultExposure) >
              0.005
            }
            onChange={(exposure) => onUpdateLighting({ exposure })}
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Background" defaultOpen>
        <div className="space-y-2">
          <div
            role="group"
            aria-label="Background Mode"
            className="grid grid-cols-3 overflow-hidden rounded-[3px] border border-[#1d1d1d] bg-[#242424] p-0.5"
          >
            {BACKGROUND_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={lighting.backgroundMode === m.value}
                onClick={() => onUpdateLighting({ backgroundMode: m.value })}
                className={cn(
                  'h-[22px] rounded-[2px] text-[11px] font-medium transition-colors',
                  lighting.backgroundMode === m.value
                    ? 'bg-[#4772b3] text-white'
                    : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          {lighting.backgroundMode === 'solid' && (
            <ColorSwatchPicker
              label="Solid Color"
              value={lighting.backgroundColor}
              onChange={(backgroundColor) => onUpdateLighting({ backgroundColor })}
            />
          )}
        </div>
      </CollapsibleSection>

      {/* Studio Ultra Render Quality, Bloom & Web Target Tier Simulator */}
      <CollapsibleSection title="Render Quality & Web Target" defaultOpen>
        <div className="space-y-2">
          <div
            role="group"
            aria-label="Website Render Tier"
            className="grid grid-cols-3 overflow-hidden rounded-[3px] border border-[#1d1d1d] bg-[#242424] p-0.5"
          >
            {(
              [
                ['studio-ultra', 'Studio Ultra'],
                ['standard-web', 'Standard Web'],
                ['basic-web', 'Basic / Baked'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={renderQuality.tier === id}
                onClick={() => onSetRenderTier(id)}
                className={cn(
                  'h-[22px] rounded-[2px] text-[10px] font-medium transition-colors',
                  renderQuality.tier === id
                    ? 'bg-[#4772b3] text-white'
                    : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3d3d3d] bg-[#333333] px-2 py-1 text-[11px] text-[#dcdcdc]">
            <span>Studio Ground Contact Shadow</span>
            <input
              type="checkbox"
              checked={renderQuality.contactShadow}
              disabled={renderQuality.tier === 'basic-web'}
              onChange={(e) => onUpdateRenderQuality({ contactShadow: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#4772b3]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3d3d3d] bg-[#333333] px-2 py-1 text-[11px] text-[#dcdcdc]">
            <span>Unreal Bloom (Glass & Emissive)</span>
            <input
              type="checkbox"
              checked={renderQuality.bloomEnabled}
              disabled={renderQuality.tier !== 'studio-ultra'}
              onChange={(e) => onUpdateRenderQuality({ bloomEnabled: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#4772b3]"
            />
          </label>

          {renderQuality.bloomEnabled && renderQuality.tier === 'studio-ultra' && (
            <div className="space-y-1.5">
              <PropertyScrubber
                label="Bloom Strength"
                value={renderQuality.bloomStrength}
                min={0}
                max={1.5}
                step={0.02}
                precision={2}
                defaultValue={0.28}
                onChange={(bloomStrength) => onUpdateRenderQuality({ bloomStrength })}
              />
              <PropertyScrubber
                label="Bloom Threshold"
                value={renderQuality.bloomThreshold}
                min={0.2}
                max={2.0}
                step={0.02}
                precision={2}
                defaultValue={0.92}
                onChange={(bloomThreshold) => onUpdateRenderQuality({ bloomThreshold })}
              />
              <PropertyScrubber
                label="Bloom Radius"
                value={renderQuality.bloomRadius}
                min={0}
                max={1.2}
                step={0.02}
                precision={2}
                defaultValue={0.45}
                onChange={(bloomRadius) => onUpdateRenderQuality({ bloomRadius })}
              />
            </div>
          )}

          <PropertyScrubber
            label="Transmission Res"
            value={renderQuality.transmissionResolutionScale}
            min={0.25}
            max={1.0}
            step={0.25}
            precision={2}
            unit="x"
            defaultValue={1.0}
            onChange={(transmissionResolutionScale) =>
              onUpdateRenderQuality({ transmissionResolutionScale })
            }
          />
        </div>
      </CollapsibleSection>
    </div>
  );
}
