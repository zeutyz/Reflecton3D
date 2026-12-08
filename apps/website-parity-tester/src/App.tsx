import React, { useEffect, useRef, useState } from 'react';
import {
  FileArchive,
  FileCode2,
  Image,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { extractZipArchive } from './zipReader';
import {
  ParityViewerEngine,
  type ExportedSceneConfig,
  type ParityTelemetry,
} from './parityRenderer';

type TierKey = 'high' | 'mid' | 'low';

interface LoadedBundleState {
  config: ExportedSceneConfig | null;
  tiers: Partial<Record<TierKey, { name: string; bytes: Uint8Array }>>;
  contactShadowPng: Uint8Array | null;
  activeTier: TierKey | 'single';
}

declare global {
  interface Window {
    __parityViewer?: {
      loadZipFromUrl: (url: string, tier?: TierKey) => Promise<ParityTelemetry>;
      switchTier: (tier: TierKey) => Promise<ParityTelemetry | null>;
      getTelemetry: () => ParityTelemetry | null;
    };
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ParityViewerEngine | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  const [bundle, setBundle] = useState<LoadedBundleState>({
    config: null,
    tiers: {},
    contactShadowPng: null,
    activeTier: 'single',
  });
  const bundleRef = useRef(bundle);
  bundleRef.current = bundle;

  const [telemetry, setTelemetry] = useState<ParityTelemetry | null>(null);
  const [status, setStatus] = useState<string>('Drop a Reflecton3D .ZIP Bundle or .GLB + scene-config.json');
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [bgMode, setBgMode] = useState<'config' | 'solid' | 'transparent'>('config');
  const [playing, setPlaying] = useState(false);
  const [animIdx, setAnimIdx] = useState<number>(-1);

  const loadZipBuffer = async (
    buffer: ArrayBuffer,
    preferredTier: TierKey = 'high',
  ): Promise<ParityTelemetry> => {
    const engine = engineRef.current;
    if (!engine) throw new Error('Viewer not initialized');

    const files = await extractZipArchive(buffer);
    let config: ExportedSceneConfig | null = null;
    const configBytes = files.get('scene-config.json');
    if (configBytes) {
      config = JSON.parse(new TextDecoder().decode(configBytes)) as ExportedSceneConfig;
      engine.applySceneConfig(config);
    }

    const tiers: LoadedBundleState['tiers'] = {};
    for (const [entryPath, data] of files.entries()) {
      const lower = entryPath.toLowerCase();
      if (lower.endsWith('.glb')) {
        if (lower.startsWith('high/') || lower.includes('_high.glb')) {
          tiers.high = { name: entryPath, bytes: data };
        } else if (lower.startsWith('mid/') || lower.includes('_mid.glb')) {
          tiers.mid = { name: entryPath, bytes: data };
        } else if (lower.startsWith('low/') || lower.includes('_low.glb')) {
          tiers.low = { name: entryPath, bytes: data };
        } else if (!tiers.high) {
          tiers.high = { name: entryPath, bytes: data };
        }
      }
    }

    const contactShadowPng = files.get('contact-shadow.png') ?? null;
    if (contactShadowPng) {
      await engine.loadContactShadowPng(contactShadowPng);
    }

    const chosenTier: TierKey = tiers[preferredTier]
      ? preferredTier
      : tiers.high
        ? 'high'
        : tiers.mid
          ? 'mid'
          : 'low';
    const chosenGlb = tiers[chosenTier];
    if (!chosenGlb) {
      throw new Error('No .glb model found inside ZIP bundle.');
    }

    const nextTelemetry = await engine.loadGlbBytes(
      chosenGlb.bytes,
      config?.asset ?? chosenGlb.name,
      chosenTier.toUpperCase(),
    );

    const nextBundle: LoadedBundleState = {
      config,
      tiers,
      contactShadowPng,
      activeTier: chosenTier,
    };
    setBundle(nextBundle);
    bundleRef.current = nextBundle;
    setError(null);
    setStatus(`Loaded Reflecton3D Bundle (${Object.keys(tiers).join(' / ').toUpperCase()})`);
    return nextTelemetry;
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const engine = engineRef.current;
    if (!engine) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setError(null);
    try {
      const zipFile = files.find((f) => f.name.toLowerCase().endsWith('.zip'));
      if (zipFile) {
        setStatus(`Extracting ${zipFile.name}…`);
        await loadZipBuffer(await zipFile.arrayBuffer(), 'high');
        return;
      }

      // Apply JSON config first so camera, tone mapping & lights match when GLB mounts
      const jsonFile = files.find((f) => f.name.toLowerCase().endsWith('.json'));
      if (jsonFile) {
        const parsed = JSON.parse(await jsonFile.text()) as ExportedSceneConfig;
        engine.applySceneConfig(parsed);
        setBundle((prev) => ({ ...prev, config: parsed }));
      }

      const hdrFile = files.find((f) => {
        const l = f.name.toLowerCase();
        return l.endsWith('.hdr') || l.endsWith('.exr');
      });
      if (hdrFile) {
        await engine.loadCustomHdr(hdrFile);
      }

      const pngFile = files.find((f) => f.name.toLowerCase().endsWith('.png'));
      if (pngFile) {
        const bytes = new Uint8Array(await pngFile.arrayBuffer());
        await engine.loadContactShadowPng(bytes);
        setBundle((prev) => ({ ...prev, contactShadowPng: bytes }));
      }

      const glbFile = files.find((f) => f.name.toLowerCase().endsWith('.glb'));
      if (glbFile) {
        const bytes = new Uint8Array(await glbFile.arrayBuffer());
        await engine.loadGlbBytes(bytes, glbFile.name, 'SINGLE GLB');
        setBundle((prev) => ({ ...prev, activeTier: 'single' }));
      }

      setStatus(`Loaded ${files.map((f) => f.name).join(' + ')}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load exported files');
    }
  };

  const switchTier = async (tier: TierKey): Promise<ParityTelemetry | null> => {
    const engine = engineRef.current;
    const entry = bundleRef.current.tiers[tier];
    if (!engine || !entry) return null;
    const t = await engine.loadGlbBytes(
      entry.bytes,
      bundleRef.current.config?.asset ?? entry.name,
      tier.toUpperCase(),
    );
    setBundle((prev) => ({ ...prev, activeTier: tier }));
    setStatus(`Switched to ${tier.toUpperCase()} tier (${entry.name})`);
    return t;
  };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const engine = new ParityViewerEngine(mount, (t) => setTelemetry(t));
    engineRef.current = engine;

    window.__parityViewer = {
      loadZipFromUrl: async (url: string, tier: TierKey = 'high') => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
        return loadZipBuffer(await res.arrayBuffer(), tier);
      },
      switchTier,
      getTelemetry: () => engine.getTelemetry(),
    };

    // Optional URL query auto-load (?bundle=<url>&tier=high) for automated MCP parity verification!
    const params = new URLSearchParams(window.location.search);
    const autoBundle = params.get('bundle');
    const autoTier = (params.get('tier') as TierKey | null) ?? 'high';
    if (autoBundle) {
      void window.__parityViewer.loadZipFromUrl(autoBundle, autoTier).catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      });
    }

    return () => {
      delete window.__parityViewer;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const availableTiers = (['high', 'mid', 'low'] as TierKey[]).filter(
    (k) => Boolean(bundle.tiers[k]),
  );

  return (
    <div
      className="flex h-full w-full flex-col bg-[#121418]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          void handleFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Top Upload & Parity Controls Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#252a33] bg-[#181b21] px-3 py-2">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded bg-[#222834] px-2 py-1 text-xs font-semibold tracking-wide text-[#9ec4ff]">
            <Sparkles className="h-3.5 w-3.5 text-[#f2cb6b]" />
            <span>WEBSITE PARITY TESTER</span>
          </div>
          <span className="hidden text-[11px] text-[#9aa3b2] md:inline">
            Standalone Three.js Production Consumer · Zero Studio Engine Code
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={zipInputRef}
            type="file"
            accept=".zip"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => zipInputRef.current?.click()}
            className="flex h-7 items-center gap-1.5 rounded border border-[#5a84c4] bg-[#4772b3] px-2.5 text-[11px] font-semibold text-white hover:bg-[#5584ca]"
          >
            <FileArchive className="h-3.5 w-3.5" />
            <span>Upload Export .ZIP</span>
          </button>

          <input
            ref={filesInputRef}
            type="file"
            multiple
            accept=".glb,.json,.png,.hdr,.exr"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void handleFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => filesInputRef.current?.click()}
            className="flex h-7 items-center gap-1.5 rounded border border-[#3a404c] bg-[#252a33] px-2.5 text-[11px] font-medium text-[#dde3ec] hover:bg-[#313845]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload .GLB + Config</span>
          </button>

          {availableTiers.length > 0 && (
            <div
              role="group"
              aria-label="Bundle Quality Tier"
              className="flex items-center gap-0.5 rounded border border-[#2d3340] bg-[#12151a] p-0.5"
            >
              {availableTiers.map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => void switchTier(tier)}
                  className={`rounded px-2 py-0.5 text-[10.5px] font-semibold uppercase transition-colors ${
                    bundle.activeTier === tier
                      ? 'bg-[#3a9c5a] text-white'
                      : 'text-[#9aa3b2] hover:text-white'
                  }`}
                >
                  {tier}
                </button>
              ))}
            </div>
          )}

          {telemetry && telemetry.animations.length > 0 && (
            <div className="flex items-center gap-1 rounded border border-[#2d3340] bg-[#12151a] px-1.5 py-0.5">
              <button
                type="button"
                onClick={() => setPlaying(engineRef.current?.togglePlay() ?? false)}
                className="flex h-5 w-5 items-center justify-center rounded bg-[#2b313d] text-white hover:bg-[#4772b3]"
                title={playing ? 'Pause Animation' : 'Play Animation'}
              >
                {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              </button>
              <select
                value={animIdx}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setAnimIdx(next);
                  engineRef.current?.selectAnimation(next);
                }}
                className="h-5 rounded bg-transparent text-[10.5px] text-[#dce2eb] outline-none"
              >
                <option value={-1} className="bg-[#181b21]">
                  All Animations ({telemetry.animations.length})
                </option>
                {telemetry.animations.map((name, i) => (
                  <option key={`${name}-${i}`} value={i} className="bg-[#181b21]">
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <select
            aria-label="Background Override"
            value={bgMode}
            onChange={(e) => {
              const v = e.target.value as 'config' | 'solid' | 'transparent';
              setBgMode(v);
              engineRef.current?.setBackgroundOverride(v);
            }}
            className="h-7 rounded border border-[#3a404c] bg-[#252a33] px-2 text-[11px] text-[#dde3ec] outline-none"
          >
            <option value="config">BG: Export Config</option>
            <option value="solid">BG: Solid</option>
            <option value="transparent">BG: Checker / Alpha</option>
          </select>

          <button
            type="button"
            onClick={() => engineRef.current?.frameModel()}
            title="Reset / Frame Camera"
            className="flex h-7 items-center gap-1 rounded border border-[#3a404c] bg-[#252a33] px-2 text-[11px] text-[#dde3ec] hover:bg-[#313845]"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </header>

      {/* Main Website 3D Viewport Area */}
      <main
        className="relative min-h-0 flex-1"
        style={
          bgMode === 'transparent'
            ? {
                backgroundImage:
                  'linear-gradient(45deg, #242730 25%, transparent 25%), linear-gradient(-45deg, #242730 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #242730 75%), linear-gradient(-45deg, transparent 75%, #242730 75%)',
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
              }
            : undefined
        }
      >
        <div ref={mountRef} className="h-full w-full" />

        {/* Empty-state hint when no model is loaded */}
        {(!telemetry || telemetry.meshes === 0) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-md rounded-lg border border-dashed border-[#3b4454] bg-[#181b21]/90 p-6 text-center shadow-2xl backdrop-blur">
              <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#4772b3]/20 text-[#8ab4f8]">
                <FileArchive className="h-5 w-5" />
              </div>
              <h1 className="text-sm font-semibold text-white">
                Test Your Reflecton3D Production Export
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9ca5b4]">
                Drag &amp; drop a complete <strong>Reflecton3D Web Bundle (.ZIP)</strong> here, or
                upload <code>.glb</code> + <code>scene-config.json</code> +{' '}
                <code>contact-shadow.png</code> to verify exact visual parity in a clean Three.js
                website renderer.
              </p>
              <div className="mt-3 flex justify-center gap-3 text-[10.5px] text-[#7f8a9c]">
                <span className="flex items-center gap-1">
                  <FileCode2 className="h-3 w-3" /> scene-config.json v3.0
                </span>
                <span className="flex items-center gap-1">
                  <Image className="h-3 w-3" /> contact-shadow.png
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Drag Overlay */}
        {isDragging && (
          <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-lg border-2 border-dashed border-[#6a95db] bg-[#1d2738]/75 backdrop-blur-sm">
            <span className="text-sm font-semibold text-white">
              Drop .ZIP Bundle or .GLB + scene-config.json
            </span>
          </div>
        )}

        {/* Error Toast Banner */}
        {error && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 rounded border border-[#803939] bg-[#361b1b]/95 px-3 py-1.5 text-xs text-[#ffb0b0] shadow-lg">
            {error}
          </div>
        )}

        {/* Parity Telemetry HUD */}
        <aside
          aria-label="Parity Telemetry"
          className="pointer-events-none absolute bottom-3 left-3 w-[256px] rounded border border-[#2a303c] bg-[#14171d]/88 p-2.5 font-mono text-[10.5px] text-[#cfd6e2] shadow-xl backdrop-blur"
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-[#282e3a] pb-1">
            <span className="truncate font-semibold text-white">
              {telemetry?.assetName ?? 'Waiting for asset…'}
            </span>
            <span className="rounded bg-[#2a3b52] px-1.5 py-0.5 text-[9.5px] font-bold text-[#9ec4ff]">
              {telemetry?.tierLabel ?? '—'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]">
            <span className="text-[#8590a2]">Meshes / Tris</span>
            <span className="text-right">
              {telemetry?.meshes ?? 0} / {(telemetry?.triangles ?? 0).toLocaleString()}
            </span>
            <span className="text-[#8590a2]">Materials / Glass</span>
            <span className="text-right">
              {telemetry?.materials ?? 0} /{' '}
              <span className={(telemetry?.glassMaterials ?? 0) > 0 ? 'text-[#8ad8ff]' : ''}>
                {telemetry?.glassMaterials ?? 0}
              </span>
            </span>
            <span className="text-[#8590a2]">Lights / Shadow</span>
            <span className="text-right">
              {telemetry?.reconstructedLights ?? 0} /{' '}
              {telemetry?.hasContactShadow ? 'PNG ON' : 'OFF'}
            </span>
            <span className="text-[#8590a2]">Tone / Exp</span>
            <span className="text-right">
              {telemetry?.toneMapping ?? 'ACES'} · {(telemetry?.exposure ?? 1).toFixed(2)}
            </span>
            <span className="text-[#8590a2]">IBL / Draw Calls</span>
            <span className="text-right">
              {telemetry?.envPreset ?? '—'} · {telemetry?.drawCalls ?? 0}
            </span>
            <span className="text-[#8590a2]">FPS / Load</span>
            <span className="text-right">
              {telemetry?.fps ?? 0} fps · {telemetry?.loadTimeMs ?? 0}ms
            </span>
          </div>
          <div className="mt-1.5 truncate border-t border-[#282e3a] pt-1 text-[9.5px] text-[#8590a2]">
            {status}
          </div>
        </aside>
      </main>
    </div>
  );
}
