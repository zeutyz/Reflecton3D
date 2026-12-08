import React, { useRef } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  Flashlight,
  Lamp,
  RectangleHorizontal,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import { LIGHTING_PRESETS } from '@/engine/LightingManager';
import { KELVIN_PRESETS } from '@/utils/kelvin';
import type {
  BackgroundMode,
  LightBeamLength,
  LightingPresetId,
  RenderQualityState,
  RenderTier,
  SceneLightInfo,
  SceneLightKind,
  ToneMappingMode,
  TransformSnapshot,
  TransformSpace,
} from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { ColorSwatchPicker } from '@/components/blender/ColorSwatchPicker';
import { cn } from '@/utils/cn';

export interface LightingInspectorProps {
  onAddLight: (kind: SceneLightKind) => void;
  onSelectObject: (uuid: string) => void;
  onUpdateLight: (uuid: string, patch: Partial<SceneLightInfo>) => void;
  onUpdateTransform: (patch: Partial<TransformSnapshot>) => void;
  onSetTransformSpace: (space: TransformSpace) => void;
  onSetLightBeamLength: (length: LightBeamLength) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSelectPreset: (preset: LightingPresetId) => void;
  onUpdateLighting: (patch: Partial<ReturnType<typeof useLabStore.getState>['lighting']>) => void;
  onSetRenderTier: (tier: RenderTier) => void;
  onUpdateRenderQuality: (patch: Partial<RenderQualityState>) => void;
  onRebakeContactShadow: () => void;
  onRefreshBounceProbe: () => Promise<void>;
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
  { value: 'AgX', label: 'AgX (Blender 4.x Filmic)' },
  { value: 'Neutral', label: 'Khronos PBR Neutral' },
  { value: 'Reinhard', label: 'Reinhard' },
  { value: 'Cineon', label: 'Cineon' },
  { value: 'Linear', label: 'Linear' },
];

const BACKGROUND_MODES: { value: BackgroundMode; label: string }[] = [
  { value: 'environment', label: 'Environment' },
  { value: 'solid', label: 'Solid' },
  { value: 'transparent', label: 'Transparent' },
];

function LightKindIcon({ kind }: { kind: SceneLightKind }) {
  const cls = 'h-3 w-3 shrink-0 text-[#f2cb6b]';
  if (kind === 'sun') return <Sun className={cls} aria-hidden="true" />;
  if (kind === 'area') return <RectangleHorizontal className={cls} aria-hidden="true" />;
  if (kind === 'spot') return <Flashlight className={cls} aria-hidden="true" />;
  return <Lamp className={cls} aria-hidden="true" />;
}

export function LightingInspector({
  onAddLight,
  onSelectObject,
  onUpdateLight,
  onUpdateTransform,
  onSetTransformSpace,
  onSetLightBeamLength,
  onDuplicateSelected,
  onDeleteSelected,
  onSelectPreset,
  onUpdateLighting,
  onSetRenderTier,
  onUpdateRenderQuality,
  onRebakeContactShadow,
  onRefreshBounceProbe,
  onUploadEnvironment,
  onClearCustomEnvironment,
}: LightingInspectorProps) {
  const lighting = useLabStore((s) => s.lighting);
  const renderQuality = useLabStore((s) => s.renderQuality);
  const sceneLights = useLabStore((s) => s.sceneLights);
  const scenePrimitives = useLabStore((s) => s.scenePrimitives);
  const selectedObjectUuid = useLabStore((s) => s.selectedObjectUuid);
  const selectedTransform = useLabStore((s) => s.selectedTransform);
  const transformSpace = useLabStore((s) => s.viewport.transformSpace);
  const lightBeamLength = useLabStore((s) => s.viewport.lightBeamLength);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeLight = sceneLights.find((l) => l.uuid === selectedObjectUuid) ?? null;
  const activePrimitive = scenePrimitives.find((p) => p.uuid === selectedObjectUuid) ?? null;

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
      {/* 1. Interactive Studio Lights Manager */}
      <CollapsibleSection
        title="Scene Lights"
        defaultOpen
        badge={
          <span className="font-mono-tech rounded-[2px] bg-[#242424] px-1 text-[10px] text-[#9b9b9b]">
            {sceneLights.length}
          </span>
        }
      >
        <div className="space-y-2">
          {/* Quick 1-click Add Light Strip */}
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['sun', 'Sun'],
                ['area', 'Area'],
                ['spot', 'Spot'],
                ['point', 'Point'],
              ] as [SceneLightKind, string][]
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                onClick={() => onAddLight(kind)}
                title={`Add ${label} Light (Shift+A)`}
                className="flex h-[24px] items-center justify-center gap-1 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[10.5px] font-medium text-[#e6e6e6] hover:border-[#6a95db] hover:bg-[#4772b3] hover:text-white"
              >
                <LightKindIcon kind={kind} />
                <span>+{label}</span>
              </button>
            ))}
          </div>

          {/* Global Scene Shadow & Preset Rig Toggles */}
          <div className="grid grid-cols-2 gap-1">
            <label className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3a3a3a] bg-[#242424] px-2 py-1 text-[10.5px] text-[#dcdcdc]">
              <span>Shadows</span>
              <input
                type="checkbox"
                checked={lighting.shadowsEnabled}
                onChange={(e) => onUpdateLighting({ shadowsEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
            <label
              title="Enable or mute the automatic preset fill lights while keeping IBL reflections"
              className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3a3a3a] bg-[#242424] px-2 py-1 text-[10.5px] text-[#dcdcdc]"
            >
              <span>Preset Rig</span>
              <input
                type="checkbox"
                checked={lighting.presetRigEnabled}
                onChange={(e) => onUpdateLighting({ presetRigEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
          </div>

          {/* Configurable Blender-style Dashed Light Direction Line */}
          <div className="flex items-center justify-between gap-2 rounded-[3px] border border-[#3a3a3a] bg-[#242424] px-2 py-1">
            <span className="text-[10px] text-[#c8c8c8]">Direction Ray</span>
            <div
              role="group"
              aria-label="Light Direction Dashed Ray Length"
              className="grid grid-cols-4 gap-0.5 rounded-[2px] bg-[#1a1a1a] p-0.5"
            >
              {(
                [
                  ['off', 'Off'],
                  ['short', 'Short'],
                  ['medium', 'Med'],
                  ['long', 'Long'],
                ] as const
              ).map(([len, label]) => (
                <button
                  key={len}
                  type="button"
                  aria-pressed={lightBeamLength === len}
                  onClick={() => onSetLightBeamLength(len)}
                  className={cn(
                    'h-[17px] rounded-[2px] px-1.5 text-[9.5px] font-medium transition-colors',
                    lightBeamLength === len
                      ? 'bg-[#4772b3] text-white'
                      : 'text-[#9e9e9e] hover:text-white',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Added Lights List */}
          {sceneLights.length === 0 ? (
            <div className="rounded-[3px] border border-dashed border-[#3d3d3d] bg-[#232323] px-2.5 py-2 text-center text-[10.5px] text-[#8d8d8d]">
              No custom lights yet. Click <strong>+Sun / +Area / +Spot / +Point</strong> or press{' '}
              <kbd className="font-mono-tech rounded-[2px] bg-[#303030] px-1 text-[#d6d6d6]">
                Shift+A
              </kbd>
              .
            </div>
          ) : (
            <div className="bl-scroll max-h-[132px] space-y-1 overflow-y-auto rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-1">
              {sceneLights.map((l) => {
                const selected = l.uuid === selectedObjectUuid;
                return (
                  <div
                    key={l.uuid}
                    className={cn(
                      'flex h-[24px] items-center justify-between gap-1 rounded-[2px] px-1.5 text-[11px] transition-colors',
                      selected
                        ? 'bg-[#4772b3] text-white'
                        : 'text-[#d4d4d4] hover:bg-white/[0.06]',
                      !l.enabled && 'opacity-50',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectObject(l.uuid)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/40"
                        style={{ backgroundColor: l.color }}
                      />
                      <LightKindIcon kind={l.kind} />
                      <span className="truncate">{l.name}</span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <span className="font-mono-tech text-[9.5px] opacity-80">
                        {l.useKelvin ? `${l.kelvin}K` : l.kind.toUpperCase()}
                      </span>
                      {l.supportsShadow && l.castShadow && (
                        <span
                          title="Casts Shadow"
                          className="rounded-[2px] bg-black/30 px-1 text-[9px] text-[#8de0a3]"
                        >
                          SHD
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={l.enabled ? `Mute ${l.name}` : `Enable ${l.name}`}
                        onClick={() => onUpdateLight(l.uuid, { enabled: !l.enabled })}
                        className="p-0.5 hover:text-white"
                      >
                        {l.enabled ? (
                          <Eye className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3 w-3 text-[#e05d5d]" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* 2. Active Light Controls (Kelvin, Intensity, Cast Shadow, Type Optics & Transform) */}
      {activeLight && (
        <CollapsibleSection
          title={`Light: ${activeLight.name}`}
          defaultOpen
          rightSlot={
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="Duplicate Light (Shift+D)"
                onClick={onDuplicateSelected}
                className="rounded-[2px] p-1 text-[#c8c8c8] hover:bg-white/10 hover:text-white"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                title="Delete Light (X)"
                onClick={onDeleteSelected}
                className="rounded-[2px] p-1 text-[#e07070] hover:bg-white/10 hover:text-[#ff8585]"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          }
        >
          <div className="space-y-2">
            {/* Kelvin Temperature Scrubber + Quick Chips */}
            <PropertyScrubber
              label="Temperature (Kelvin)"
              value={activeLight.kelvin}
              min={1800}
              max={12000}
              step={100}
              precision={0}
              unit="K"
              defaultValue={5600}
              isModified={activeLight.useKelvin && activeLight.kelvin !== 5600}
              onChange={(kelvin) => onUpdateLight(activeLight.uuid, { kelvin, useKelvin: true })}
              onReset={() => onUpdateLight(activeLight.uuid, { kelvin: 5600, useKelvin: true })}
            />

            <div className="grid grid-cols-3 gap-1">
              {KELVIN_PRESETS.map((kp) => (
                <button
                  key={kp.kelvin}
                  type="button"
                  onClick={() =>
                    onUpdateLight(activeLight.uuid, { kelvin: kp.kelvin, useKelvin: true })
                  }
                  className={cn(
                    'flex h-[20px] items-center gap-1 rounded-[2px] border px-1 text-[9.5px]',
                    activeLight.useKelvin && Math.abs(activeLight.kelvin - kp.kelvin) < 60
                      ? 'border-[#5a84c4] bg-[#4772b3]/30 text-white'
                      : 'border-[#3a3a3a] bg-[#242424] text-[#b8b8b8] hover:bg-[#333333]',
                  )}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full border border-black/40"
                    style={{ backgroundColor: kp.hex }}
                  />
                  <span className="truncate">{kp.label}</span>
                </button>
              ))}
            </div>

            <ColorSwatchPicker
              label="Light Color"
              value={activeLight.color}
              onChange={(color) => onUpdateLight(activeLight.uuid, { color, useKelvin: false })}
            />

            <PropertyScrubber
              label="Intensity"
              value={activeLight.intensity}
              min={0}
              max={activeLight.kind === 'sun' ? 12 : 60}
              step={0.1}
              precision={2}
              onChange={(intensity) => onUpdateLight(activeLight.uuid, { intensity })}
            />

            {/* Type-specific light geometry controls */}
            {activeLight.kind === 'area' && (
              <div className="grid grid-cols-2 gap-1.5">
                <PropertyScrubber
                  label="Width"
                  value={activeLight.width}
                  min={0.2}
                  max={12}
                  step={0.1}
                  precision={2}
                  unit="m"
                  onChange={(width) => onUpdateLight(activeLight.uuid, { width })}
                />
                <PropertyScrubber
                  label="Height"
                  value={activeLight.height}
                  min={0.2}
                  max={12}
                  step={0.1}
                  precision={2}
                  unit="m"
                  onChange={(height) => onUpdateLight(activeLight.uuid, { height })}
                />
              </div>
            )}

            {activeLight.kind === 'spot' && (
              <div className="space-y-1.5">
                <PropertyScrubber
                  label="Cone Angle"
                  value={activeLight.angleDeg}
                  min={5}
                  max={85}
                  step={1}
                  precision={0}
                  unit="°"
                  onChange={(angleDeg) => onUpdateLight(activeLight.uuid, { angleDeg })}
                />
                <PropertyScrubber
                  label="Penumbra (Soft Edge)"
                  value={activeLight.penumbra}
                  min={0}
                  max={1}
                  step={0.02}
                  precision={2}
                  onChange={(penumbra) => onUpdateLight(activeLight.uuid, { penumbra })}
                />
              </div>
            )}

            {(activeLight.kind === 'spot' || activeLight.kind === 'point') && (
              <div className="grid grid-cols-2 gap-1.5">
                <PropertyScrubber
                  label="Distance"
                  value={activeLight.distance}
                  min={0}
                  max={50}
                  step={0.5}
                  precision={1}
                  unit="m"
                  onChange={(distance) => onUpdateLight(activeLight.uuid, { distance })}
                />
                <PropertyScrubber
                  label="Decay"
                  value={activeLight.decay}
                  min={0}
                  max={3}
                  step={0.1}
                  precision={2}
                  onChange={(decay) => onUpdateLight(activeLight.uuid, { decay })}
                />
              </div>
            )}

            {/* Game-Engine Style Per-Light Cast Shadow Controls */}
            <div className="space-y-1.5 border-t border-[#383838] pt-2">
              {activeLight.supportsShadow ? (
                <>
                  <label className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3e3e3e] bg-[#303030] px-2 py-1 text-[11px] font-medium text-[#ececec]">
                    <span>Cast Shadow</span>
                    <input
                      type="checkbox"
                      checked={activeLight.castShadow}
                      onChange={(e) =>
                        onUpdateLight(activeLight.uuid, { castShadow: e.target.checked })
                      }
                      className="h-3.5 w-3.5 accent-[#4772b3]"
                    />
                  </label>

                  {activeLight.castShadow && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] text-[#b8b8b8]">Shadow Map</span>
                        <div className="grid grid-cols-3 gap-0.5 rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-0.5">
                          {([512, 1024, 2048] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              aria-pressed={activeLight.shadowMapSize === sz}
                              onClick={() =>
                                onUpdateLight(activeLight.uuid, { shadowMapSize: sz })
                              }
                              className={cn(
                                'font-mono-tech h-[19px] rounded-[2px] px-1.5 text-[9.5px]',
                                activeLight.shadowMapSize === sz
                                  ? 'bg-[#4772b3] text-white'
                                  : 'text-[#bdbdbd] hover:bg-white/10 hover:text-white',
                              )}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>

                      {activeLight.kind === 'sun' && (
                        <PropertyScrubber
                          label="Shadow Area"
                          value={activeLight.shadowFrustum}
                          min={2}
                          max={20}
                          step={0.5}
                          precision={1}
                          unit="m"
                          defaultValue={6}
                          onChange={(shadowFrustum) =>
                            onUpdateLight(activeLight.uuid, { shadowFrustum })
                          }
                        />
                      )}

                      <PropertyScrubber
                        label="Shadow Softness"
                        value={activeLight.shadowRadius}
                        min={0}
                        max={8}
                        step={0.2}
                        precision={1}
                        defaultValue={3}
                        onChange={(shadowRadius) =>
                          onUpdateLight(activeLight.uuid, { shadowRadius })
                        }
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-[3px] border border-[#3a3a3a] bg-[#242424] px-2 py-1.5 text-[10px] leading-snug text-[#9c9c9c]">
                  <strong>RectAreaLight</strong> delivers ultra-fast studio softbox reflections in
                  Three.js without shadow-map overhead. Pair with a <strong>Sun</strong> or{' '}
                  <strong>Spot</strong> light for crisp shadows.
                </div>
              )}
            </div>
          </div>
        </CollapsibleSection>
      )}

      {/* 3. Selected Object / Light Transform (Position / Rotation / Scale) */}
      {selectedTransform && (
        <CollapsibleSection
          title={activeLight ? 'Light Transform' : activePrimitive ? `Transform: ${activePrimitive.name}` : 'Selected Transform'}
          defaultOpen={Boolean(activeLight || activePrimitive)}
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
              {activePrimitive && (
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
              <div className="mb-1 text-[10px] font-medium text-[#9a9a9a]">Location (m)</div>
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

            {!activeLight && (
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

      {/* 4. World IBL & Studio Presets */}
      <CollapsibleSection title="World Environment (IBL)" defaultOpen={!activeLight}>
        <div className="space-y-1.5">
          <div className="grid grid-cols-1 gap-1">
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
                    className="h-5 w-7 shrink-0 rounded-[2px] border border-black/40"
                    style={{ background: preset.previewGradient }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-medium">{preset.label}</div>
                    <div className="truncate text-[9.5px] text-[#9b9b9b]">{preset.description}</div>
                  </div>
                </button>
              );
            })}
          </div>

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

          <div className="space-y-1.5 pt-1">
            <PropertyScrubber
              label="IBL Reflections"
              value={lighting.environmentIntensity}
              min={0}
              max={3}
              step={0.05}
              precision={2}
              defaultValue={1.0}
              isModified={Math.abs(lighting.environmentIntensity - 1.0) > 0.005}
              onChange={(environmentIntensity) => onUpdateLighting({ environmentIntensity })}
            />
            {lighting.presetRigEnabled && (
              <PropertyScrubber
                label="Preset Rig Strength"
                value={lighting.lightIntensity}
                min={0}
                max={4}
                step={0.05}
                precision={2}
                defaultValue={1.2}
                isModified={Math.abs(lighting.lightIntensity - 1.2) > 0.005}
                onChange={(lightIntensity) => onUpdateLighting({ lightIntensity })}
              />
            )}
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
        </div>
      </CollapsibleSection>

      {/* 5. Color Management, Background & Render Tier */}
      <CollapsibleSection title="Color, Background & Render" defaultOpen={false}>
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="tone-mapping-select"
              className="w-[88px] shrink-0 text-right text-[11px] text-[#c8c8c8]"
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
                  'h-[22px] rounded-[2px] text-[10.5px] font-medium transition-colors',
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

      {/* 5. Studio Shading & GI (Contact Shadows, GTAO, GI Bounce Probe & Render Tier) */}
      <CollapsibleSection title="Studio Shading & GI" defaultOpen>
        <div className="space-y-2">
          {/* 5a. Real Silhouette Contact Shadow */}
          <div className="space-y-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#252525] p-2">
            <label className="flex cursor-pointer items-center justify-between text-[11px] font-medium text-[#e4e4e4]">
              <span>Real Contact Shadow</span>
              <input
                type="checkbox"
                checked={renderQuality.contactShadow}
                disabled={renderQuality.tier === 'basic-web'}
                onChange={(e) => onUpdateRenderQuality({ contactShadow: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
            {renderQuality.contactShadow && renderQuality.tier !== 'basic-web' && (
              <div className="space-y-1 pt-1">
                <PropertyScrubber
                  label="Opacity"
                  value={renderQuality.contactShadowOpacity}
                  min={0.05}
                  max={1.0}
                  step={0.02}
                  precision={2}
                  defaultValue={0.62}
                  onChange={(contactShadowOpacity) =>
                    onUpdateRenderQuality({ contactShadowOpacity })
                  }
                />
                <PropertyScrubber
                  label="Softness"
                  value={renderQuality.contactShadowBlur}
                  min={0.5}
                  max={5.0}
                  step={0.1}
                  precision={1}
                  defaultValue={2.2}
                  onChange={(contactShadowBlur) => onUpdateRenderQuality({ contactShadowBlur })}
                />
                <PropertyScrubber
                  label="Reach Height"
                  value={renderQuality.contactShadowDepth}
                  min={0.3}
                  max={4.0}
                  step={0.1}
                  precision={1}
                  unit="m"
                  defaultValue={1.6}
                  onChange={(contactShadowDepth) => onUpdateRenderQuality({ contactShadowDepth })}
                />
                <button
                  type="button"
                  onClick={() => {
                    onRebakeContactShadow();
                    toast.success('Re-captured real silhouette contact shadow');
                  }}
                  className="flex h-[21px] w-full items-center justify-center gap-1 rounded-[2px] border border-[#454545] bg-[#333333] text-[10px] text-[#dcdcdc] hover:bg-[#404040]"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Re-Capture Shadow Silhouette</span>
                </button>
              </div>
            )}
          </div>

          {/* 5b. Native GTAO (Crevice & Corner Ambient Occlusion) */}
          <div className="space-y-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#252525] p-2">
            <label className="flex cursor-pointer items-center justify-between text-[11px] font-medium text-[#e4e4e4]">
              <span>Ambient Occlusion (GTAO)</span>
              <input
                type="checkbox"
                checked={renderQuality.gtaoEnabled}
                disabled={renderQuality.tier !== 'studio-ultra'}
                onChange={(e) => onUpdateRenderQuality({ gtaoEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
            {renderQuality.gtaoEnabled && renderQuality.tier === 'studio-ultra' && (
              <div className="space-y-1 pt-1">
                <PropertyScrubber
                  label="AO Strength"
                  value={renderQuality.gtaoIntensity}
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  precision={2}
                  defaultValue={1.0}
                  onChange={(gtaoIntensity) => onUpdateRenderQuality({ gtaoIntensity })}
                />
                <PropertyScrubber
                  label="AO Radius"
                  value={renderQuality.gtaoRadius}
                  min={0.08}
                  max={1.2}
                  step={0.02}
                  precision={2}
                  unit="m"
                  defaultValue={0.35}
                  onChange={(gtaoRadius) => onUpdateRenderQuality({ gtaoRadius })}
                />
              </div>
            )}
          </div>

          {/* 5c. On-Demand GI Bounce Probe (Metal Reflections + Diffuse Bounce) */}
          <div className="space-y-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#252525] p-2">
            <label className="flex cursor-pointer items-center justify-between text-[11px] font-medium text-[#e4e4e4]">
              <span>GI Bounce Probe (Metals)</span>
              <input
                type="checkbox"
                checked={renderQuality.bounceProbeEnabled}
                onChange={(e) => onUpdateRenderQuality({ bounceProbeEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
            {renderQuality.bounceProbeEnabled && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[9.5px] leading-snug text-[#9ea6b3]">
                  Captures your custom lights, Cyclorama, and Bounce Reflectors into a studio
                  reflection &amp; diffuse GI probe (works even with Environment = None).
                </p>
                <PropertyScrubber
                  label="Bounce Light"
                  value={renderQuality.bounceIntensity}
                  min={0}
                  max={2.5}
                  step={0.05}
                  precision={2}
                  defaultValue={1.0}
                  onChange={(bounceIntensity) => onUpdateRenderQuality({ bounceIntensity })}
                />
                <button
                  type="button"
                  onClick={async () => {
                    await onRefreshBounceProbe();
                    toast.success('Updated GI Bounce Probe from current scene lights & studio');
                  }}
                  className="flex h-[22px] w-full items-center justify-center gap-1 rounded-[2px] border border-[#5a84c4] bg-[#4772b3]/85 text-[10px] font-medium text-white hover:bg-[#5483c7]"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Update GI Bounce Now</span>
                </button>
              </div>
            )}
          </div>

          {/* 5d. Web Target Tier Simulator + Optional Bloom */}
          <div className="space-y-1.5 border-t border-[#383838] pt-2">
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
                    'h-[21px] rounded-[2px] text-[10px] font-medium transition-colors',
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
              <span>Optional Bloom (Post-FX)</span>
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
                  defaultValue={0.25}
                  onChange={(bloomStrength) => onUpdateRenderQuality({ bloomStrength })}
                />
                <PropertyScrubber
                  label="Bloom Threshold"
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
        </div>
      </CollapsibleSection>
    </div>
  );
}
