import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  Image as ImageIcon,
  Layers,
  Package,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type { BundleExportOptions, BundleExportProgress } from '@/types/lab';
import { cn } from '@/utils/cn';

export interface ExportStudioModalProps {
  open: boolean;
  onClose: () => void;
  getWebsiteSnippet: () => string;
  onExportBundle: (
    options: BundleExportOptions,
    onProgress: (p: BundleExportProgress) => void,
  ) => Promise<{ filename: string; fileCount: number; totalBytes: number }>;
  onExportSingleGlb: () => Promise<void>;
  onDownloadWebsiteConfig: () => void;
  onImportWebsiteConfig: (file: File) => Promise<void>;
  onDownloadContactShadow: () => Promise<void>;
}

const DEFAULT_BUNDLE_OPTIONS: BundleExportOptions = {
  includeHigh: true,
  includeMid: true,
  includeLow: true,
  bakeAoOnMid: true,
  bakeLightingOnLow: true,
  includeContactShadow: true,
  includeReadme: true,
};

function formatKbMb(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExportStudioModal({
  open,
  onClose,
  getWebsiteSnippet,
  onExportBundle,
  onExportSingleGlb,
  onDownloadWebsiteConfig,
  onImportWebsiteConfig,
  onDownloadContactShadow,
}: ExportStudioModalProps) {
  const assetName = useLabStore((s) => s.diagnosticsStatic?.metadata.assetName ?? null);
  const sceneLightsCount = useLabStore((s) => s.sceneLights.length);
  const lightingPreset = useLabStore((s) => s.lighting.preset);

  const [options, setOptions] = useState<BundleExportOptions>(DEFAULT_BUNDLE_OPTIONS);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<BundleExportProgress | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const configInputRef = useRef<HTMLInputElement>(null);

  const snippet = useMemo(() => {
    if (!open) return '';
    try {
      return getWebsiteSnippet();
    } catch {
      return '';
    }
  }, [open, getWebsiteSnippet, assetName, sceneLightsCount, lightingPreset]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isExporting, onClose]);

  if (!open) return null;

  const hasAsset = Boolean(assetName);
  const anyTierSelected = options.includeHigh || options.includeMid || options.includeLow;

  const handleRunBundleExport = async () => {
    if (!hasAsset) {
      toast.warning('Load a .GLB / .GLTF asset (or Demo Rig) first to export the multi-tier bundle.');
      return;
    }
    if (!anyTierSelected) {
      toast.warning('Select at least one quality tier (High, Mid, or Low).');
      return;
    }

    setIsExporting(true);
    setProgress({ step: 'Preparing multi-tier export…', percent: 5 });
    try {
      const result = await onExportBundle(options, (p) => setProgress(p));
      toast.success(
        `Exported ${result.filename} (${result.fileCount} files · ${formatKbMb(result.totalBytes)})`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to export web bundle.');
    } finally {
      setIsExporting(false);
      setTimeout(() => setProgress(null), 1200);
    }
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedCode(true);
      toast.success('Copied Three.js v3.0 production setup code!');
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      toast.error('Clipboard access denied.');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await onImportWebsiteConfig(file);
      toast.success(`Loaded scene config: ${file.name}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to parse scene-config.json');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Studio"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isExporting) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-[840px] flex-col overflow-hidden rounded-[6px] border border-[#121212] bg-[#262626] text-[#e5e5e5] shadow-2xl">
        {/* Modal Header */}
        <div className="flex h-[40px] shrink-0 items-center justify-between border-b border-[#141414] bg-[#303030] px-3.5">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-[#7cb2ff]" aria-hidden="true" />
            <h2 className="text-[12.5px] font-bold tracking-wide text-[#f2f2f2]">
              Export Studio
            </h2>
            <span className="font-mono-tech rounded-[3px] border border-[#454545] bg-[#222222] px-1.5 py-0.5 text-[10px] text-[#b4b4b4]">
              {assetName ?? 'Scene Config Only'}
            </span>
          </div>

          <button
            type="button"
            aria-label="Close Export Studio"
            disabled={isExporting}
            onClick={onClose}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] text-[#b8b8b8] hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body — 2-Column Clean Layout */}
        <div className="bl-scroll grid flex-1 grid-cols-1 gap-3.5 overflow-y-auto p-3.5 md:grid-cols-12">
          {/* LEFT COLUMN: 1-Click Multi-Tier Bundle & Individual Actions */}
          <div className="space-y-3 md:col-span-6">
            {/* Hero Bundle Card */}
            <div className="rounded-[5px] border border-[#4772b3]/50 bg-[#2b2e35] p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#7cb2ff]" aria-hidden="true" />
                  <span className="text-[12px] font-semibold text-white">
                    Multi-Quality Web Bundle (.ZIP)
                  </span>
                </div>
                <span className="font-mono-tech rounded-[2px] bg-[#4772b3]/30 px-1.5 py-0.5 text-[9.5px] text-[#b8d4ff]">
                  High + Mid + Low
                </span>
              </div>

              <p className="mb-2.5 text-[10.5px] leading-relaxed text-[#b8bec9]">
                Export all 3 optimized quality tiers at once with Smart Bake, real silhouette{' '}
                <code className="text-[#dce8ff]">contact-shadow.png</code>,{' '}
                <code className="text-[#dce8ff]">scene-config.json</code>, Three.js auto-loader, and{' '}
                <code className="text-[#dce8ff]">README.md</code>.
              </p>

              {/* Tier Checkboxes */}
              <div className="mb-2.5 grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['includeHigh', 'High', 'Full PBR'],
                    ['includeMid', 'Mid', '1024 + AO'],
                    ['includeLow', 'Low', '512 Baked'],
                  ] as const
                ).map(([key, label, sub]) => (
                  <label
                    key={key}
                    className={cn(
                      'flex cursor-pointer flex-col rounded-[3px] border px-2 py-1.5 transition-colors',
                      options[key]
                        ? 'border-[#5c89cf] bg-[#4772b3]/25 text-white'
                        : 'border-[#3d3d3d] bg-[#23252a] text-[#9b9b9b]',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold">{label}</span>
                      <input
                        type="checkbox"
                        checked={options[key]}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, [key]: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 accent-[#4772b3]"
                      />
                    </div>
                    <span className="text-[9.5px] opacity-80">{sub}</span>
                  </label>
                ))}
              </div>

              {/* Smart Bake Switches */}
              <div className="mb-3 space-y-1 text-[10.5px]">
                <label className="flex cursor-pointer items-center justify-between rounded-[3px] bg-[#222429] px-2 py-1 text-[#d4d8e0]">
                  <span>Smart Bake Ambient Occlusion (Mid)</span>
                  <input
                    type="checkbox"
                    checked={options.bakeAoOnMid}
                    disabled={!options.includeMid}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, bakeAoOnMid: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-[#4772b3]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-[3px] bg-[#222429] px-2 py-1 text-[#d4d8e0]">
                  <span>Full Pre-Bake Lighting + Bounce (Low)</span>
                  <input
                    type="checkbox"
                    checked={options.bakeLightingOnLow}
                    disabled={!options.includeLow}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, bakeLightingOnLow: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-[#4772b3]"
                  />
                </label>
                <div className="grid grid-cols-2 gap-1">
                  <label className="flex cursor-pointer items-center justify-between rounded-[3px] bg-[#222429] px-2 py-1 text-[#d4d8e0]">
                    <span>Contact Shadow PNG</span>
                    <input
                      type="checkbox"
                      checked={options.includeContactShadow}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, includeContactShadow: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 accent-[#4772b3]"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between rounded-[3px] bg-[#222429] px-2 py-1 text-[#d4d8e0]">
                    <span>README.md Guide</span>
                    <input
                      type="checkbox"
                      checked={options.includeReadme}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, includeReadme: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 accent-[#4772b3]"
                    />
                  </label>
                </div>
              </div>

              {/* Progress Bar */}
              {progress && (
                <div className="mb-2.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-[#bdd6ff]">
                    <span>{progress.step}</span>
                    <span className="font-mono-tech">{progress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1b1d22]">
                    <div
                      className="h-full bg-[#5c8fe0] transition-all duration-150"
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={isExporting || !hasAsset || !anyTierSelected}
                onClick={handleRunBundleExport}
                className="flex h-[32px] w-full items-center justify-center gap-2 rounded-[4px] border border-[#6a95db] bg-[#4772b3] text-[11.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#5483c7] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Package className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isExporting
                    ? 'Building Multi-Tier Bundle…'
                    : hasAsset
                      ? 'Export Complete Web Bundle (.ZIP)'
                      : 'Load a .GLB Asset to Export Bundle'}
                </span>
              </button>
            </div>

            {/* Individual Exports & Scene Config Import */}
            <div className="rounded-[5px] border border-[#3a3a3a] bg-[#2c2c2c] p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#e6e6e6]">
                  Individual Exports & Config
                </span>
                <span className="font-mono-tech text-[9.5px] text-[#9b9b9b]">
                  {sceneLightsCount} custom light{sceneLightsCount === 1 ? '' : 's'}
                </span>
              </div>

              <input
                ref={configInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportJson}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!hasAsset || isExporting}
                  onClick={onExportSingleGlb}
                  className="flex h-[27px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] text-[#e5e5e5] hover:bg-[#444444] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 text-[#5ec47a]" aria-hidden="true" />
                  <span>Single .GLB</span>
                </button>

                <button
                  type="button"
                  disabled={!hasAsset || isExporting}
                  onClick={onDownloadContactShadow}
                  className="flex h-[27px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] text-[#e5e5e5] hover:bg-[#444444] disabled:opacity-40"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-[#e0a64b]" aria-hidden="true" />
                  <span>Contact Shadow PNG</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={onDownloadWebsiteConfig}
                  className="flex h-[27px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] text-[#e5e5e5] hover:bg-[#444444]"
                >
                  <FileJson className="h-3.5 w-3.5 text-[#7cb2ff]" aria-hidden="true" />
                  <span>Save Config JSON</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={() => configInputRef.current?.click()}
                  className="flex h-[27px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] text-[#e5e5e5] hover:bg-[#444444]"
                >
                  <Upload className="h-3.5 w-3.5 text-[#b794f6]" aria-hidden="true" />
                  <span>Load Config JSON</span>
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Tier Breakdown + Live Three.js Production Code */}
          <div className="flex flex-col space-y-3 md:col-span-6">
            {/* Clean Tier Comparison */}
            <div className="rounded-[5px] border border-[#3a3a3a] bg-[#2c2c2c] p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#e6e6e6]">
                <Layers className="h-3.5 w-3.5 text-[#7cb2ff]" aria-hidden="true" />
                <span>Smart Bake Tier Pipeline</span>
              </div>
              <div className="space-y-1 text-[10px]">
                <div className="flex items-center justify-between rounded-[3px] bg-[#232323] px-2 py-1">
                  <span className="font-semibold text-[#8ed8a4]">HIGH</span>
                  <span className="text-[#c8c8c8]">Full PBR / Physical KHR + Contact Shadow PNG</span>
                </div>
                <div className="flex items-center justify-between rounded-[3px] bg-[#232323] px-2 py-1">
                  <span className="font-semibold text-[#7cb2ff]">MID</span>
                  <span className="text-[#c8c8c8]">Textures ≤1024px + Baked AO (0% GTAO GPU cost)</span>
                </div>
                <div className="flex items-center justify-between rounded-[3px] bg-[#232323] px-2 py-1">
                  <span className="font-semibold text-[#e8b464]">LOW</span>
                  <span className="text-[#c8c8c8]">Textures ≤512px + Full Pre-Baked Light & Bounce</span>
                </div>
              </div>
            </div>

            {/* Live Three.js Code Preview */}
            <div className="flex min-h-[210px] flex-1 flex-col overflow-hidden rounded-[5px] border border-[#3a3a3a] bg-[#1e1f22]">
              <div className="flex h-[28px] shrink-0 items-center justify-between border-b border-[#333333] bg-[#2b2b2b] px-2.5">
                <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-[#dcdcdc]">
                  <Code2 className="h-3.5 w-3.5 text-[#b794f6]" aria-hidden="true" />
                  <span>setup-threejs.js (v3.0 Auto-Tier Ready)</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopySnippet}
                  className="inline-flex h-[20px] items-center gap-1 rounded-[3px] border border-[#4c4c4c] bg-[#383838] px-2 text-[10px] font-medium text-[#ececec] hover:border-[#6a95db] hover:bg-[#4772b3] hover:text-white"
                >
                  {copiedCode ? (
                    <>
                      <Check className="h-3 w-3 text-[#8de0a3]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="bl-scroll font-mono-tech flex-1 overflow-auto p-2.5 text-[10px] leading-relaxed text-[#cfd6e3]">
                {snippet}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
