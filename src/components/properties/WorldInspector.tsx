import React, { useRef } from 'react';
import { RotateCcw, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import { LIGHTING_PRESETS } from '@/engine/LightingManager';
import type {
  BackgroundMode,
  LightingPresetId,
  RenderQualityState,
  ToneMappingMode,
} from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { ColorSwatchPicker } from '@/components/blender/ColorSwatchPicker';
import { cn } from '@/utils/cn';

export interface WorldInspectorProps {
  onSelectPreset: (preset: LightingPresetId) => void;
  onUpdateLighting: (patch: Partial<ReturnType<typeof useLabStore.getState>['lighting']>) => void;
  onUpdateRenderQuality: (patch: Partial<RenderQualityState>) => void;
  onUploadEnvironment: (file: File) => Promise<void>;
  onClearCustomEnvironment: () => void;
}

const PRESET_ORDER: LightingPresetId[] = [
  'none',
  'studio-soft',
  'studio-high-contrast',
  'outdoor',
  'neutral',
  'dark-studio',
];

const TONE_MAPPING_OPTIONS: { value: ToneMappingMode; label: string }[] = [
  { value: 'ACESFilmic', label: 'ACES Filmic (Web Standard)' },
  { value: 'AgX', label: 'AgX (Blender 4.x)' },
  { value: 'Neutral', label: 'Khronos PBR Neutral' },
  { value: 'Reinhard', label: 'Reinhard' },
  { value: 'Cineon', label: 'Cineon' },
  { value: 'Linear', label: 'Linear (No Tone Map)' },
];

const BACKGROUND_MODES: { value: BackgroundMode; label: string }[] = [
  { value: 'environment', label: 'Env' },
  { value: 'solid', label: 'Solid' },
  { value: 'transparent', label: 'Alpha' },
];

/**
 * Dedicated World Environment & HDR/EXR Color Grading Inspector.
 * Includes real-time GPU Saturation, Contrast, and Color Tint filtering for .HDR / .EXR maps
 * and studio presets without clamping HDR reflections.
 */
export function WorldInspector({
  onSelectPreset,
  onUpdateLighting,
  onUpdateRenderQuality,
  onUploadEnvironment,
  onClearCustomEnvironment,
}: WorldInspectorProps) {
  const lighting = useLabStore((s) => s.lighting);
  const renderQuality = useLabStore((s) => s.renderQuality);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isGradeModified =
    Math.abs(lighting.envSaturation - 1.0) > 0.01 ||
    Math.abs(lighting.envContrast - 1.0) > 0.01 ||
    lighting.envTint.toLowerCase() !== '#ffffff';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await onUploadEnvironment(file);
      toast.success(`Loaded HDRI environment: ${file.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load HDRI file');
    }
  };

  return (
    <div className="space-y-2 p-2">
      {/* 1. Environment Preset & HDR/EXR Upload */}
      <CollapsibleSection title="Environment (IBL)" defaultOpen>
        <div className="space-y-1.5">
          {PRESET_ORDER.map((id) => {
            const preset = LIGHTING_PRESETS[id];
            const isActive = !lighting.customEnvName && lighting.preset === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectPreset(id)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-[3px] border px-2 py-1 text-left transition-colors',
                  isActive
                    ? 'border-[#5a84c4] bg-[#4772b3]/25 text-white'
                    : 'border-[#3a3a3a] bg-[#242424] text-[#d4d4d4] hover:border-[#555555] hover:bg-[#313131]',
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 rounded-[2px] border border-black/50"
                  style={{ background: preset.previewGradient }}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-medium">{preset.label}</div>
                  <div className="truncate text-[9.5px] text-[#9b9b9b]">{preset.description}</div>
                </div>
              </button>
            );
          })}

          <div className="pt-1">
            <input
              ref={fileInputRef}
              type="file"
              accept=".hdr,.exr"
              onChange={handleFileChange}
              className="hidden"
            />
            {lighting.customEnvName ? (
              <div className="flex items-center justify-between gap-1.5 rounded-[3px] border border-[#5a84c4] bg-[#4772b3]/20 px-2 py-1 text-[10.5px] text-[#e5efff]">
                <span className="truncate">HDRI: {lighting.customEnvName}</span>
                <button
                  type="button"
                  onClick={onClearCustomEnvironment}
                  aria-label="Remove custom HDRI"
                  className="rounded p-0.5 hover:bg-white/10"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-[24px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[10.5px] font-medium text-[#dcdcdc] hover:bg-[#444444]"
              >
                <Upload className="h-3 w-3" aria-hidden="true" />
                <span>Load Custom .HDR / .EXR</span>
              </button>
            )}
          </div>
        </div>
      </CollapsibleSection>

      {/* 2. Real-Time HDR / EXR Color & Saturation Filter */}
      {(lighting.preset !== 'none' || lighting.customEnvName) && (
        <CollapsibleSection
          title="HDR / Environment Filter"
          defaultOpen
          rightSlot={
            isGradeModified ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateLighting({
                    envSaturation: 1.0,
                    envContrast: 1.0,
                    envTint: '#ffffff',
                  })
                }
                title="Reset HDR Color Filter"
                className="flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[10px] text-[#e0a629] hover:bg-white/10"
              >
                <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                Reset
              </button>
            ) : null
          }
        >
          <div className="space-y-1.5">
            <PropertyScrubber
              label="Saturation"
              value={lighting.envSaturation}
              min={0}
              max={2.0}
              step={0.02}
              precision={2}
              defaultValue={1.0}
              isModified={Math.abs(lighting.envSaturation - 1.0) > 0.01}
              onChange={(envSaturation) => onUpdateLighting({ envSaturation })}
              onReset={() => onUpdateLighting({ envSaturation: 1.0 })}
            />
            <PropertyScrubber
              label="Contrast"
              value={lighting.envContrast}
              min={0.5}
              max={1.8}
              step={0.02}
              precision={2}
              defaultValue={1.0}
              isModified={Math.abs(lighting.envContrast - 1.0) > 0.01}
              onChange={(envContrast) => onUpdateLighting({ envContrast })}
              onReset={() => onUpdateLighting({ envContrast: 1.0 })}
            />
            <ColorSwatchPicker
              label="Color Tint"
              value={lighting.envTint}
              onChange={(envTint) => onUpdateLighting({ envTint })}
            />

            <div className="space-y-1.5 border-t border-[#363636] pt-1.5">
              <PropertyScrubber
                label="Strength"
                value={lighting.environmentIntensity}
                min={0}
                max={3.0}
                step={0.05}
                precision={2}
                defaultValue={1.0}
                onChange={(environmentIntensity) => onUpdateLighting({ environmentIntensity })}
              />
              <PropertyScrubber
                label="Rotation"
                value={lighting.envRotation}
                min={0}
                max={360}
                step={1}
                precision={0}
                unit="°"
                defaultValue={0}
                onChange={(envRotation) => onUpdateLighting({ envRotation })}
              />
              {lighting.preset !== 'none' && !lighting.customEnvName && (
                <div className="space-y-1 border-t border-[#363636] pt-1.5">
                  <label className="flex cursor-pointer items-center justify-between text-[10.5px] text-[#d4d4d4]">
                    <span>Preset Fill Rig</span>
                    <input
                      type="checkbox"
                      checked={lighting.presetRigEnabled}
                      onChange={(e) => onUpdateLighting({ presetRigEnabled: e.target.checked })}
                      className="h-3.5 w-3.5 accent-[#4772b3]"
                    />
                  </label>
                  {lighting.presetRigEnabled && (
                    <PropertyScrubber
                      label="Rig Power"
                      value={lighting.lightIntensity}
                      min={0}
                      max={3.0}
                      step={0.05}
                      precision={2}
                      defaultValue={1.2}
                      onChange={(lightIntensity) => onUpdateLighting({ lightIntensity })}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </CollapsibleSection>
      )}

      {/* 3. Background Backdrop */}
      <CollapsibleSection title="Background" defaultOpen>
        <div className="space-y-2">
          <div
            role="group"
            aria-label="Background Mode"
            className="grid grid-cols-3 overflow-hidden rounded-[3px] border border-[#1d1d1d] bg-[#242424] p-0.5"
          >
            {BACKGROUND_MODES.map((m) => {
              const envUnavailable =
                m.value === 'environment' && lighting.preset === 'none' && !lighting.customEnvName;
              return (
                <button
                  key={m.value}
                  type="button"
                  disabled={envUnavailable}
                  aria-pressed={lighting.backgroundMode === m.value}
                  onClick={() => onUpdateLighting({ backgroundMode: m.value })}
                  className={cn(
                    'h-[22px] rounded-[2px] text-[10.5px] font-medium transition-colors disabled:opacity-40',
                    lighting.backgroundMode === m.value
                      ? 'bg-[#4772b3] text-white'
                      : 'text-[#bdbdbd] hover:bg-white/[0.06] hover:text-white',
                  )}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {(lighting.backgroundMode === 'solid' ||
            (lighting.preset === 'none' && !lighting.customEnvName && lighting.backgroundMode !== 'transparent')) && (
            <ColorSwatchPicker
              label="Solid Color"
              value={lighting.backgroundColor}
              onChange={(backgroundColor) => onUpdateLighting({ backgroundColor })}
            />
          )}
        </div>
      </CollapsibleSection>

      {/* 4. Color Management & Optional Post-FX (Collapsed by Default!) */}
      <CollapsibleSection title="Color Management & Bloom" defaultOpen={false}>
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="tone-mapping-select"
              className="w-[74px] shrink-0 text-right text-[11px] text-[#c8c8c8]"
            >
              Tone Map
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
            onChange={(exposure) => onUpdateLighting({ exposure })}
          />

          <label className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3d3d3d] bg-[#242424] px-2 py-1 text-[11px] text-[#dcdcdc]">
            <span>Optional Bloom</span>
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
                label="Strength"
                value={renderQuality.bloomStrength}
                min={0}
                max={1.5}
                step={0.02}
                precision={2}
                defaultValue={0.25}
                onChange={(bloomStrength) => onUpdateRenderQuality({ bloomStrength })}
              />
              <PropertyScrubber
                label="Threshold"
                value={renderQuality.bloomThreshold}
                min={0.2}
                max={2.0}
                step={0.02}
                precision={2}
                defaultValue={0.95}
                onChange={(bloomThreshold) => onUpdateRenderQuality({ bloomThreshold })}
              />
            </div>
          )}
        </div>
      </CollapsibleSection>
    </div>
  );
}
