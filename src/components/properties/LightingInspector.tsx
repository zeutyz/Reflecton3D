import {
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Flashlight,
  Lamp,
  RectangleHorizontal,
  Sun,
  Trash2,
} from 'lucide-react';
import { useLabStore } from '@/store/useLabStore';
import { KELVIN_PRESETS } from '@/utils/kelvin';
import type {
  LightBeamLength,
  SceneLightInfo,
  SceneLightKind,
} from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { ColorSwatchPicker } from '@/components/blender/ColorSwatchPicker';
import { cn } from '@/utils/cn';

export interface LightingInspectorProps {
  onAddLight: (kind: SceneLightKind) => void;
  onSelectObject: (uuid: string) => void;
  onUpdateLight: (uuid: string, patch: Partial<SceneLightInfo>) => void;
  onUpdateLighting: (patch: Partial<ReturnType<typeof useLabStore.getState>['lighting']>) => void;
  onAimLightAtCenter: (uuid: string) => void;
  onSetLightBeamLength: (length: LightBeamLength) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
}

function LightKindIcon({ kind }: { kind: SceneLightKind }) {
  const cls = 'h-3 w-3 shrink-0 text-[#f2cb6b]';
  if (kind === 'sun') return <Sun className={cls} aria-hidden="true" />;
  if (kind === 'area') return <RectangleHorizontal className={cls} aria-hidden="true" />;
  if (kind === 'spot') return <Flashlight className={cls} aria-hidden="true" />;
  return <Lamp className={cls} aria-hidden="true" />;
}

/**
 * Clean, focused Studio Lights Inspector.
 * Primary controls (Add light, Light list, Kelvin/Intensity/Cast Shadow) stay front-and-center;
 * secondary shadow-map & viewport ray options tuck neatly into a collapsed drawer.
 */
export function LightingInspector({
  onAddLight,
  onSelectObject,
  onUpdateLight,
  onUpdateLighting,
  onAimLightAtCenter,
  onSetLightBeamLength,
  onDuplicateSelected,
  onDeleteSelected,
}: LightingInspectorProps) {
  const lighting = useLabStore((s) => s.lighting);
  const sceneLights = useLabStore((s) => s.sceneLights);
  const selectedObjectUuid = useLabStore((s) => s.selectedObjectUuid);
  const lightBeamLength = useLabStore((s) => s.viewport.lightBeamLength);

  const activeLight = sceneLights.find((l) => l.uuid === selectedObjectUuid) ?? null;

  return (
    <div className="space-y-2 p-2">
      {/* 1. Add Lights & Active Light List */}
      <CollapsibleSection
        title="Scene Lights"
        defaultOpen
        badge={
          <span className="font-mono-tech rounded-[2px] bg-[#222222] px-1 text-[9.5px] text-[#b4b4b4]">
            {sceneLights.length}
          </span>
        }
      >
        <div className="space-y-2">
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['sun', '+Sun', Sun],
                ['area', '+Area', RectangleHorizontal],
                ['spot', '+Spot', Flashlight],
                ['point', '+Point', Lamp],
              ] as const
            ).map(([kind, label, Icon]) => (
              <button
                key={kind}
                type="button"
                onClick={() => onAddLight(kind)}
                title={`Add ${label.slice(1)} Light (Shift+A)`}
                className="flex h-[25px] items-center justify-center gap-1 rounded-[3px] border border-[#464646] bg-[#343434] text-[10px] font-medium text-[#e4e4e4] transition-colors hover:border-[#6a95db] hover:bg-[#4772b3] hover:text-white"
              >
                <Icon className="h-3 w-3 text-[#f2cb6b]" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Visible status banner when automatic Preset Rig lights are active */}
          {lighting.preset !== 'none' && lighting.presetRigEnabled && (
            <div className="flex items-center justify-between gap-2 rounded-[3px] border border-[#3e4b5c] bg-[#242a33] px-2 py-1 text-[10px] text-[#b9cde8]">
              <span className="truncate">World Preset Fill Rig: ON</span>
              <button
                type="button"
                onClick={() => onUpdateLighting({ presetRigEnabled: false })}
                className="shrink-0 rounded-[2px] border border-[#52657d] bg-[#2f3b4a] px-1.5 py-0.5 text-[9.5px] font-medium text-white hover:bg-[#4772b3]"
              >
                Mute Rig
              </button>
            </div>
          )}

          {sceneLights.length === 0 ? (
            <div className="rounded-[3px] border border-dashed border-[#3d3d3d] bg-[#232323] px-2.5 py-2.5 text-center text-[10.5px] text-[#8d8d8d]">
              Add a studio light above or press{' '}
              <kbd className="font-mono-tech rounded-[2px] bg-[#303030] px-1 text-[#d6d6d6]">
                Shift+A
              </kbd>
              . Move with <kbd className="font-mono-tech rounded-[2px] bg-[#303030] px-1">G</kbd>,
              aim with <kbd className="font-mono-tech rounded-[2px] bg-[#303030] px-1">R</kbd>.
            </div>
          ) : (
            <div className="bl-scroll max-h-[144px] space-y-1 overflow-y-auto rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-1">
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

      {/* 2. Selected Light Essential Controls */}
      {activeLight && (
        <CollapsibleSection
          title={`Selected: ${activeLight.name}`}
          defaultOpen
          rightSlot={
            <div className="flex items-center gap-0.5">
              {activeLight.kind !== 'point' && (
                <button
                  type="button"
                  title="Aim Light at Scene Center"
                  onClick={() => onAimLightAtCenter(activeLight.uuid)}
                  className="rounded-[2px] p-1 text-[#9ec4ff] hover:bg-white/10 hover:text-white"
                >
                  <Crosshair className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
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
            <div className="grid grid-cols-2 gap-0.5 rounded-[3px] border border-[#1d1d1d] bg-[#202020] p-0.5">
              <button
                type="button"
                aria-pressed={activeLight.useKelvin}
                onClick={() => onUpdateLight(activeLight.uuid, { useKelvin: true })}
                className={cn(
                  'h-[20px] rounded-[2px] text-[10px] font-medium transition-colors',
                  activeLight.useKelvin
                    ? 'bg-[#4772b3] text-white'
                    : 'text-[#a8a8a8] hover:text-white',
                )}
              >
                Kelvin (Physical)
              </button>
              <button
                type="button"
                aria-pressed={!activeLight.useKelvin}
                onClick={() => onUpdateLight(activeLight.uuid, { useKelvin: false })}
                className={cn(
                  'h-[20px] rounded-[2px] text-[10px] font-medium transition-colors',
                  !activeLight.useKelvin
                    ? 'bg-[#4772b3] text-white'
                    : 'text-[#a8a8a8] hover:text-white',
                )}
              >
                Custom Color
              </button>
            </div>

            {activeLight.useKelvin ? (
              <>
                <PropertyScrubber
                  label="Temperature"
                  value={activeLight.kelvin}
                  min={1800}
                  max={12000}
                  step={100}
                  precision={0}
                  unit="K"
                  defaultValue={5600}
                  isModified={activeLight.kelvin !== 5600}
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
                        Math.abs(activeLight.kelvin - kp.kelvin) < 60
                          ? 'border-[#5a84c4] bg-[#4772b3]/30 text-white'
                          : 'border-[#3a3a3a] bg-[#242424] text-[#b8b8b8] hover:bg-[#333333]',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: kp.hex }}
                      />
                      <span className="truncate">{kp.label}</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <ColorSwatchPicker
                label="Color Tint"
                value={activeLight.color}
                onChange={(color) => onUpdateLight(activeLight.uuid, { color, useKelvin: false })}
              />
            )}

            <PropertyScrubber
              label="Intensity"
              value={activeLight.intensity}
              min={0}
              max={activeLight.kind === 'spot' || activeLight.kind === 'point' ? 250 : 30}
              step={activeLight.kind === 'spot' || activeLight.kind === 'point' ? 0.5 : 0.1}
              precision={2}
              defaultValue={
                activeLight.kind === 'sun'
                  ? 2.4
                  : activeLight.kind === 'area'
                    ? 5
                    : activeLight.kind === 'spot'
                      ? 18
                      : 12
              }
              onChange={(intensity) => onUpdateLight(activeLight.uuid, { intensity })}
            />

            {/* Type-Specific Shape Controls */}
            {activeLight.kind === 'area' && (
              <div className="grid grid-cols-2 gap-1.5">
                <PropertyScrubber
                  label="Width"
                  value={activeLight.width}
                  min={0.2}
                  max={14}
                  step={0.1}
                  precision={2}
                  unit="m"
                  defaultValue={3}
                  onChange={(width) => onUpdateLight(activeLight.uuid, { width })}
                />
                <PropertyScrubber
                  label="Height"
                  value={activeLight.height}
                  min={0.2}
                  max={14}
                  step={0.1}
                  precision={2}
                  unit="m"
                  defaultValue={2}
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
                  defaultValue={35}
                  onChange={(angleDeg) => onUpdateLight(activeLight.uuid, { angleDeg })}
                />
                <PropertyScrubber
                  label="Soft Edge"
                  value={activeLight.penumbra}
                  min={0}
                  max={1}
                  step={0.02}
                  precision={2}
                  defaultValue={0.35}
                  onChange={(penumbra) => onUpdateLight(activeLight.uuid, { penumbra })}
                />
              </div>
            )}

            {(activeLight.kind === 'spot' || activeLight.kind === 'point') && (
              <div className="grid grid-cols-2 gap-1.5">
                <PropertyScrubber
                  label="Range"
                  value={activeLight.distance}
                  min={0}
                  max={80}
                  step={0.5}
                  precision={1}
                  unit="m"
                  defaultValue={activeLight.kind === 'spot' ? 22 : 16}
                  onChange={(distance) => onUpdateLight(activeLight.uuid, { distance })}
                />
                <PropertyScrubber
                  label="Decay"
                  value={activeLight.decay}
                  min={0}
                  max={2}
                  step={0.1}
                  precision={1}
                  defaultValue={2}
                  onChange={(decay) => onUpdateLight(activeLight.uuid, { decay })}
                />
              </div>
            )}

            {/* Simple Per-Light Cast Shadow Toggle */}
            {activeLight.supportsShadow ? (
              <label className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3d3d3d] bg-[#242424] px-2 py-1.5 text-[11px] font-medium text-[#e4e4e4]">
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
            ) : (
              <p className="rounded-[3px] border border-[#383838] bg-[#242424] px-2 py-1.5 text-[10px] leading-snug text-[#9c9c9c]">
                <strong>Area Softbox</strong> creates realistic specular reflections. Pair with a{' '}
                <strong>Sun</strong> or <strong>Spot</strong> light for crisp shadows.
              </p>
            )}
          </div>
        </CollapsibleSection>
      )}

      {/* 3. Progressive Disclosure: Secondary Viewport & Shadow Options (Collapsed by Default!) */}
      <CollapsibleSection title="Display & Shadow Options" defaultOpen={false}>
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex cursor-pointer items-center justify-between rounded-[3px] border border-[#3a3a3a] bg-[#242424] px-2 py-1 text-[10.5px] text-[#dcdcdc]">
              <span>All Shadows</span>
              <input
                type="checkbox"
                checked={lighting.shadowsEnabled}
                onChange={(e) => onUpdateLighting({ shadowsEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
            <label
              title="Enable or mute the automatic preset fill rig lights"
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

          {activeLight && activeLight.supportsShadow && activeLight.castShadow && (
            <div className="space-y-1.5 border-t border-[#363636] pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#b4b4b4]">Shadow Map</span>
                <div className="grid grid-cols-3 gap-0.5 rounded-[2px] bg-[#1e1e1e] p-0.5">
                  {([512, 1024, 2048] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onUpdateLight(activeLight.uuid, { shadowMapSize: sz })}
                      className={cn(
                        'font-mono-tech rounded-[2px] px-1.5 py-0.5 text-[9.5px]',
                        activeLight.shadowMapSize === sz
                          ? 'bg-[#4772b3] text-white'
                          : 'text-[#a8a8a8] hover:text-white',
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
                  max={24}
                  step={0.5}
                  precision={1}
                  unit="m"
                  defaultValue={6}
                  onChange={(shadowFrustum) => onUpdateLight(activeLight.uuid, { shadowFrustum })}
                />
              )}

              <PropertyScrubber
                label="Softness"
                value={activeLight.shadowRadius}
                min={0}
                max={8}
                step={0.2}
                precision={1}
                defaultValue={3}
                onChange={(shadowRadius) => onUpdateLight(activeLight.uuid, { shadowRadius })}
              />
              <PropertyScrubber
                label="Bias"
                value={activeLight.shadowBias}
                min={-0.005}
                max={0.005}
                step={0.0001}
                precision={4}
                defaultValue={-0.0004}
                onChange={(shadowBias) => onUpdateLight(activeLight.uuid, { shadowBias })}
              />
            </div>
          )}
        </div>
      </CollapsibleSection>
    </div>
  );
}
