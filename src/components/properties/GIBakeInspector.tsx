import { useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Package,
  RefreshCw,
  Sparkles,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type {
  BakeResolution,
  RenderQualityState,
  SceneBakeMode,
} from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';
import { cn } from '@/utils/cn';

export interface GIBakeInspectorProps {
  onAutoGenerateProbes: (scope: 'scene' | 'selected') => void;
  onUpdateGIProbeVolume: (patch: {
    density?: [number, number, number];
    margin?: number;
    bounces?: number;
    visible?: boolean;
    bounceIntensity?: number;
  }) => void;
  onBakeGIProbes: () => Promise<{ probeCount: number } | undefined>;
  onClearGIProbes: () => void;
  onUpdateRenderQuality: (patch: Partial<RenderQualityState>) => void;
  onRebakeContactShadow: () => void;
  onBakeScene: (
    mode: SceneBakeMode,
    resolution: BakeResolution,
    preserveGlass: boolean,
  ) => Promise<void>;
  onCancelBake: () => void;
  onSetUseBakedMaterials: (enabled: boolean) => void;
  onSetPreserveGlass: (preserve: boolean) => void;
  onRestoreSceneBake: () => void;
  onOpenExportStudio: () => void;
}

const BAKE_MODES: { id: SceneBakeMode; title: string; desc: string }[] = [
  {
    id: 'hybrid-pbr',
    title: 'PBR + GI & AO (Recommended)',
    desc: 'Bakes direct lights, GI bounce & AO while keeping metallic reflections live',
  },
  {
    id: 'ao-only',
    title: 'Smart AO Only (Zero VRAM)',
    desc: 'Bakes contact crevices & undersides directly into glTF vertex AO',
  },
  {
    id: 'full-unlit',
    title: 'Full Baked Mobile (60 FPS)',
    desc: 'Self-lit texture bake — looks rich even on basic web renderers without lights',
  },
];

const DENSITY_PRESETS: { label: string; density: [number, number, number] }[] = [
  { label: '2³', density: [2, 2, 2] },
  { label: '3³', density: [3, 3, 3] },
  { label: '4³', density: [4, 4, 4] },
  { label: '6×4×6', density: [6, 4, 6] },
];

/**
 * Simple 3-Step Guided Workflow for Global Illumination Probes, Grounding AO & Scene Pre-Bake.
 * Unlocked across ALL render tiers (Studio Ultra, Standard Web, Basic/Baked).
 */
export function GIBakeInspector({
  onAutoGenerateProbes,
  onUpdateGIProbeVolume,
  onBakeGIProbes,
  onClearGIProbes,
  onUpdateRenderQuality,
  onRebakeContactShadow,
  onBakeScene,
  onCancelBake,
  onSetUseBakedMaterials,
  onSetPreserveGlass,
  onRestoreSceneBake,
  onOpenExportStudio,
}: GIBakeInspectorProps) {
  const giVolume = useLabStore((s) => s.giVolume);
  const sceneBake = useLabStore((s) => s.sceneBake);
  const renderQuality = useLabStore((s) => s.renderQuality);
  const selectedObjectUuid = useLabStore((s) => s.selectedObjectUuid);

  const [bakeMode, setBakeMode] = useState<SceneBakeMode>('hybrid-pbr');
  const [bakeRes, setBakeRes] = useState<BakeResolution>(1024);
  const [isBakingProbes, setIsBakingProbes] = useState(false);
  const [showBakeLogs, setShowBakeLogs] = useState(false);
  const isBasicTier = renderQuality.tier === 'basic-web';

  const handleCalculateProbes = async () => {
    setIsBakingProbes(true);
    try {
      const res = await onBakeGIProbes();
      const count = res?.probeCount ?? useLabStore.getState().giVolume.probeCount;
      toast.success(`Calculated Global Illumination across ${count} 3D probes (${giVolume.bounces} bounce passes)!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to calculate GI probes');
    } finally {
      setIsBakingProbes(false);
    }
  };

  return (
    <div className="space-y-2 p-2">
      {/* STEP 1: Automatic 3D GI Probe Volume */}
      <CollapsibleSection
        title="1 · GI Probe Volume"
        defaultOpen
        badge={
          giVolume.active ? (
            <span className="font-mono-tech shrink-0 whitespace-nowrap rounded-[2px] bg-[#4772b3]/30 px-1.5 py-0.5 text-[9.5px] leading-none text-[#9ec4ff]">
              {giVolume.probeCount} probes
            </span>
          ) : null
        }
        rightSlot={
          giVolume.active ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title={giVolume.visible ? 'Hide Probe Grid' : 'Show Probe Grid'}
                onClick={() => onUpdateGIProbeVolume({ visible: !giVolume.visible })}
                className="rounded-[2px] p-1 text-[#c8c8c8] hover:bg-white/10 hover:text-white"
              >
                {giVolume.visible ? (
                  <Eye className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3 w-3 text-[#8c8c8c]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                title="Remove GI Probe Volume"
                onClick={() => {
                  onClearGIProbes();
                  toast.info('Removed GI Probe Volume');
                }}
                className="rounded-[2px] p-1 text-[#e07070] hover:bg-white/10"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ) : null
        }
      >
        <div className="space-y-2">
          <p className="text-[10px] leading-snug text-[#9ea6b3]">
            Auto-fits a 3D cube of light probes around your scene to calculate direct + indirect
            light bounce on metals and crevices.
          </p>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onAutoGenerateProbes('scene');
                toast.success('Generated 3D GI Probe Volume fitted to scene bounds');
              }}
              className="flex h-[25px] items-center justify-center gap-1 rounded-[3px] border border-[#5a84c4] bg-[#4772b3]/25 text-[10.5px] font-medium text-[#e4f0ff] hover:bg-[#4772b3] hover:text-white"
            >
              <Box className="h-3 w-3" aria-hidden="true" />
              <span>Auto-Fit Scene</span>
            </button>
            <button
              type="button"
              disabled={!selectedObjectUuid}
              onClick={() => {
                onAutoGenerateProbes('selected');
                toast.success('Fitted GI Probe Volume to selected object');
              }}
              className="flex h-[25px] items-center justify-center gap-1 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[10.5px] font-medium text-[#dcdcdc] hover:bg-[#444444] disabled:opacity-40"
            >
              <Sparkles className="h-3 w-3 text-[#f2cb6b]" aria-hidden="true" />
              <span>Fit Selected</span>
            </button>
          </div>

          {giVolume.active && (
            <div className="space-y-2 rounded-[3px] border border-[#3a3a3a] bg-[#242424] p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#b8b8b8]">Probe Density (X · Y · Z)</span>
                <div
                  role="group"
                  aria-label="GI Probe Grid Quick Density"
                  className="grid grid-cols-4 gap-0.5 rounded-[2px] bg-[#1a1a1a] p-0.5"
                >
                  {DENSITY_PRESETS.map((p) => {
                    const active =
                      giVolume.density[0] === p.density[0] &&
                      giVolume.density[1] === p.density[1] &&
                      giVolume.density[2] === p.density[2];
                    return (
                      <button
                        key={p.label}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateGIProbeVolume({ density: p.density })}
                        className={cn(
                          'font-mono-tech rounded-[2px] px-1 py-0.5 text-[9px]',
                          active ? 'bg-[#4772b3] text-white' : 'text-[#9e9e9e] hover:text-white',
                        )}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                  <PropertyScrubber
                    key={`gi-density-${axis}`}
                    label={axis}
                    value={giVolume.density[idx]}
                    min={1}
                    max={12}
                    step={1}
                    precision={0}
                    defaultValue={3}
                    showFill={false}
                    onChange={(v) => {
                      const next: [number, number, number] = [...giVolume.density];
                      next[idx] = Math.round(v);
                      onUpdateGIProbeVolume({ density: next });
                    }}
                  />
                ))}
              </div>

              <PropertyScrubber
                label="Bounce Passes"
                value={giVolume.bounces}
                min={1}
                max={4}
                step={1}
                precision={0}
                defaultValue={2}
                onChange={(bounces) => onUpdateGIProbeVolume({ bounces: Math.round(bounces) })}
              />

              <PropertyScrubber
                label="Volume Margin"
                value={giVolume.margin}
                min={0.05}
                max={2.0}
                step={0.05}
                precision={2}
                unit="m"
                defaultValue={0.35}
                onChange={(margin) => onUpdateGIProbeVolume({ margin })}
              />

              <PropertyScrubber
                label="GI Bounce"
                value={giVolume.bounceIntensity}
                min={0}
                max={2.5}
                step={0.05}
                precision={2}
                defaultValue={1.0}
                onChange={(bounceIntensity) => onUpdateGIProbeVolume({ bounceIntensity })}
              />

              <button
                type="button"
                disabled={isBakingProbes}
                onClick={handleCalculateProbes}
                className="flex h-[26px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#6a95db] bg-[#4772b3] text-[11px] font-semibold text-white hover:bg-[#5483c7] disabled:opacity-50"
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', isBakingProbes && 'animate-spin')}
                  aria-hidden="true"
                />
                <span>
                  {isBakingProbes
                    ? 'Calculating Indirect GI…'
                    : giVolume.isBaked
                      ? 'Recalculate GI Probes'
                      : 'Calculate GI Probes'}
                </span>
              </button>

              {giVolume.isBaked && (
                <div className="flex items-center gap-1.5 text-[10px] text-[#7be098]">
                  <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    {giVolume.probeCount} probes baked ({giVolume.boundsSize[0]}×
                    {giVolume.boundsSize[1]}×{giVolume.boundsSize[2]}m)
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* STEP 2: Grounding & Real-Time AO (Unlocked on Ultra & Standard!) */}
      <CollapsibleSection title="2 · Contact Shadow & AO" defaultOpen>
        <div className="space-y-1.5">
          {isBasicTier && (
            <div className="rounded-[3px] border border-[#4a3e28] bg-[#2c261c] px-2 py-1 text-[9.5px] text-[#e8c67d]">
              Real-time Contact Shadow &amp; GTAO are simulated OFF in Basic Web tier — use Step 3
              Pre-Bake below!
            </div>
          )}
          <div
            className={cn(
              'space-y-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#252525] p-2',
              isBasicTier && 'opacity-55',
            )}
          >
            <label className="flex cursor-pointer items-center justify-between text-[11px] font-medium text-[#e4e4e4]">
              <span>Real Contact Shadow</span>
              <input
                type="checkbox"
                disabled={isBasicTier}
                checked={renderQuality.contactShadow}
                onChange={(e) => onUpdateRenderQuality({ contactShadow: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
            {renderQuality.contactShadow && !isBasicTier && (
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
                <button
                  type="button"
                  onClick={() => {
                    onRebakeContactShadow();
                    toast.success('Updated real silhouette contact shadow');
                  }}
                  className="flex h-[20px] w-full items-center justify-center gap-1 rounded-[2px] border border-[#454545] bg-[#333333] text-[10px] text-[#dcdcdc] hover:bg-[#404040]"
                >
                  <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
                  <span>Re-Capture Shadow</span>
                </button>
              </div>
            )}
          </div>

          <div
            className={cn(
              'space-y-1.5 rounded-[3px] border border-[#3a3a3a] bg-[#252525] p-2',
              isBasicTier && 'opacity-55',
            )}
          >
            <label className="flex cursor-pointer items-center justify-between text-[11px] font-medium text-[#e4e4e4]">
              <span>Ambient Occlusion (GTAO)</span>
              <input
                type="checkbox"
                disabled={isBasicTier}
                checked={renderQuality.gtaoEnabled}
                onChange={(e) => onUpdateRenderQuality({ gtaoEnabled: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#4772b3]"
              />
            </label>
            {renderQuality.gtaoEnabled && !isBasicTier && (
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
        </div>
      </CollapsibleSection>

      {/* STEP 3: 1-Click Scene Pre-Bake (Works in EVERY Render Tier!) */}
      <CollapsibleSection
        title="3 · Easy Pre-Bake to Textures"
        defaultOpen
        badge={
          sceneBake.isBaking ? (
            <span className="font-mono-tech shrink-0 whitespace-nowrap rounded-[2px] bg-[#c97e24]/35 px-1.5 py-0.5 text-[9.5px] leading-none text-[#ffd08a]">
              {sceneBake.progressPercent}%
            </span>
          ) : sceneBake.isBaked ? (
            <span className="shrink-0 whitespace-nowrap rounded-[2px] bg-[#3a9c5a]/30 px-1.5 py-0.5 text-[9.5px] leading-none text-[#7be098]">
              {sceneBake.useBakedMaterials ? 'Baked ON' : 'Baked OFF'}
            </span>
          ) : null
        }
      >
        <div className="space-y-2">
          <div className="space-y-1">
            {BAKE_MODES.map((m) => {
              const active = bakeMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={sceneBake.isBaking}
                  aria-pressed={active}
                  onClick={() => setBakeMode(m.id)}
                  className={cn(
                    'flex w-full flex-col rounded-[3px] border px-2 py-1.5 text-left transition-colors disabled:opacity-50',
                    active
                      ? 'border-[#5a84c4] bg-[#4772b3]/25 text-white'
                      : 'border-[#3a3a3a] bg-[#242424] text-[#d4d4d4] hover:bg-[#303030]',
                  )}
                >
                  <span className="text-[10.5px] font-semibold">{m.title}</span>
                  <span className="text-[9.5px] text-[#9c9c9c]">{m.desc}</span>
                </button>
              );
            })}
          </div>

          {bakeMode !== 'ao-only' && (
            <div className="flex items-center justify-between gap-2 rounded-[3px] border border-[#3a3a3a] bg-[#242424] px-2 py-1">
              <span className="text-[10px] text-[#c8c8c8]">Texture Size</span>
              <div className="grid grid-cols-3 gap-0.5 rounded-[2px] bg-[#1a1a1a] p-0.5">
                {([512, 1024, 2048] as BakeResolution[]).map((res) => (
                  <button
                    key={res}
                    type="button"
                    disabled={sceneBake.isBaking}
                    onClick={() => setBakeRes(res)}
                    className={cn(
                      'font-mono-tech rounded-[2px] px-1.5 py-0.5 text-[9.5px]',
                      bakeRes === res ? 'bg-[#4772b3] text-white' : 'text-[#9e9e9e] hover:text-white',
                    )}
                  >
                    {res}px
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Glass / Transmission Preservation Checkbox (ON by default!) */}
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[3px] border border-[#364758] bg-[#202933] px-2 py-1.5 text-[10.5px] text-[#d8ecff]">
            <span className="leading-tight">
              Preserve Glass &amp; Transparent Materials
              <span className="block text-[9px] text-[#8eb3d6]">
                Keeps transmission / IOR / alpha glass live instead of solid
              </span>
            </span>
            <input
              type="checkbox"
              disabled={sceneBake.isBaking}
              checked={sceneBake.preserveGlass}
              onChange={(e) => onSetPreserveGlass(e.target.checked)}
              className="h-3.5 w-3.5 shrink-0 accent-[#4772b3]"
            />
          </label>

          {/* Live Real-Time Progress Bar & Cancel Button */}
          {sceneBake.isBaking ? (
            <div className="space-y-1.5 rounded-[3px] border border-[#c97e24]/60 bg-[#2a2319] p-2">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="truncate font-medium text-[#ffd08a]">
                  {sceneBake.currentStep || 'Baking scene…'}
                </span>
                <span className="font-mono-tech shrink-0 text-[#ffd08a]">
                  {sceneBake.progressPercent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={sceneBake.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 w-full overflow-hidden rounded-full bg-[#1a1610]"
              >
                <div
                  className="h-full bg-[#e09b3d] transition-all duration-150"
                  style={{ width: `${sceneBake.progressPercent}%` }}
                />
              </div>
              <button
                type="button"
                onClick={onCancelBake}
                className="flex h-[22px] w-full items-center justify-center gap-1 rounded-[2px] border border-[#6e3a3a] bg-[#3b2222] text-[10px] font-medium text-[#ffb3b3] hover:bg-[#4e2a2a]"
              >
                <Square className="h-2.5 w-2.5" aria-hidden="true" />
                <span>Cancel Bake</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void onBakeScene(bakeMode, bakeRes, sceneBake.preserveGlass)}
              className="flex h-[28px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#e0a64b]/80 bg-[#c97e24] text-[11px] font-semibold text-white hover:bg-[#d98c2e]"
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{sceneBake.isBaked ? 'Re-Bake Scene Lighting & AO' : 'Bake Scene Lighting & AO'}</span>
            </button>
          )}

          {/* Non-Destructive Use Baked Materials Toggle + Summary + Discard */}
          {sceneBake.isBaked && !sceneBake.isBaking && (
            <div className="space-y-1.5 rounded-[3px] border border-[#3a4d3f] bg-[#202923] p-2">
              <label className="flex cursor-pointer items-center justify-between text-[11px] font-semibold text-[#e4f7ea]">
                <span>Use Baked Materials</span>
                <input
                  type="checkbox"
                  checked={sceneBake.useBakedMaterials}
                  onChange={(e) => onSetUseBakedMaterials(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#3a9c5a]"
                />
              </label>

              <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                <span className="rounded-[2px] bg-[#2c4433] px-1.5 py-0.5 text-[#8ce8a8]">
                  {sceneBake.bakedMeshCount} baked
                </span>
                {sceneBake.skippedGlassCount > 0 && (
                  <span className="rounded-[2px] bg-[#24394a] px-1.5 py-0.5 text-[#8ad0ff]">
                    {sceneBake.skippedGlassCount} glass kept
                  </span>
                )}
                {sceneBake.repackedUvCount > 0 && (
                  <span className="rounded-[2px] bg-[#3f3723] px-1.5 py-0.5 text-[#f0ce7a]">
                    {sceneBake.repackedUvCount} UV1 packed
                  </span>
                )}
                {sceneBake.failedMeshCount > 0 && (
                  <span className="rounded-[2px] bg-[#4a2323] px-1.5 py-0.5 text-[#ff9494]">
                    {sceneBake.failedMeshCount} errors
                  </span>
                )}
                {sceneBake.lastDurationMs !== null && (
                  <span className="font-mono-tech ml-auto text-[#8ea896]">
                    {(sceneBake.lastDurationMs / 1000).toFixed(2)}s
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  onRestoreSceneBake();
                  toast.info('Discarded baked cache & restored original materials');
                }}
                className="flex h-[22px] w-full items-center justify-center gap-1.5 rounded-[2px] border border-[#4a4a4a] bg-[#2f2f2f] text-[10px] text-[#dcdcdc] hover:bg-[#3d3d3d]"
              >
                <Trash2 className="h-3 w-3 text-[#e07070]" aria-hidden="true" />
                <span>Discard Bake Cache</span>
              </button>
            </div>
          )}

          {sceneBake.lastError && (
            <div className="flex items-start gap-1.5 rounded-[3px] border border-[#733535] bg-[#331d1d] p-2 text-[10px] text-[#ffaaaa]">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{sceneBake.lastError}</span>
            </div>
          )}

          {/* Expandable Live Bake Console Log */}
          {sceneBake.logs.length > 0 && (
            <div className="rounded-[3px] border border-[#343434] bg-[#1e1e1e]">
              <button
                type="button"
                onClick={() => setShowBakeLogs((v) => !v)}
                className="flex h-[22px] w-full items-center justify-between px-2 text-[10px] font-medium text-[#bdbdbd] hover:text-white"
              >
                <span className="flex items-center gap-1.5">
                  <Terminal className="h-3 w-3 text-[#8ab4f8]" aria-hidden="true" />
                  <span>Bake Log ({sceneBake.logs.length})</span>
                </span>
                <span className="text-[9.5px] text-[#888888]">
                  {showBakeLogs || sceneBake.failedMeshCount > 0 ? 'Hide' : 'Show'}
                </span>
              </button>
              {(showBakeLogs || sceneBake.failedMeshCount > 0) && (
                <div
                  role="log"
                  aria-label="Bake Console Log"
                  className="bl-scroll max-h-[140px] space-y-0.5 overflow-y-auto border-t border-[#2d2d2d] p-1.5 font-mono-tech text-[9.5px]"
                >
                  {sceneBake.logs.map((entry) => (
                    <div
                      key={entry.id}
                      className={cn(
                        'leading-snug',
                        entry.level === 'error'
                          ? 'text-[#ff8a8a]'
                          : entry.level === 'warn'
                            ? 'text-[#f0c76b]'
                            : entry.level === 'success'
                              ? 'text-[#7be098]'
                              : 'text-[#b6bcc6]',
                      )}
                    >
                      <span className="text-[#6f747d]">[{entry.time}]</span>{' '}
                      {entry.meshName && (
                        <span className="text-[#9ec4ff]">{entry.meshName}: </span>
                      )}
                      {entry.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenExportStudio}
            className="flex h-[24px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#4a5c78] bg-[#2a3342] text-[10.5px] font-medium text-[#b8d4ff] hover:bg-[#36455c] hover:text-white"
          >
            <Package className="h-3 w-3" aria-hidden="true" />
            <span>Ready? Open Export Studio (.ZIP)</span>
          </button>
        </div>
      </CollapsibleSection>
    </div>
  );
}
