import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useLabStore } from '@/store/useLabStore';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { formatBytes, formatCount } from '@/utils/formatters';
import { cn } from '@/utils/cn';

interface ReadinessCheck {
  label: string;
  detail: string;
  status: 'ok' | 'warn' | 'info';
}

export function DiagnosticsPanel() {
  const staticReport = useLabStore((s) => s.diagnosticsStatic);
  const runtime = useLabStore((s) => s.diagnosticsRuntime);

  if (!staticReport) {
    return (
      <div className="p-3 text-center text-[11px] text-[#8c8c8c]">
        Load a 3D model to view geometry, VRAM, and glTF metadata diagnostics.
      </div>
    );
  }

  const checks: ReadinessCheck[] = [
    {
      label: 'Triangle Budget',
      detail: `${formatCount(staticReport.triangles)} tris (target ≤ 100k for interactive web)`,
      status: staticReport.triangles <= 100_000 ? 'ok' : 'warn',
    },
    {
      label: 'Draw Calls',
      detail: `${runtime.drawCalls} calls (target ≤ 50 for smooth mobile/web)`,
      status: runtime.drawCalls <= 50 ? 'ok' : 'warn',
    },
    {
      label: 'Estimated Texture VRAM',
      detail: `${formatBytes(staticReport.estimatedTextureMemoryBytes)} (target ≤ 64 MB)`,
      status: staticReport.estimatedTextureMemoryBytes <= 64 * 1024 * 1024 ? 'ok' : 'warn',
    },
    {
      label: 'Compression Extensions',
      detail:
        staticReport.metadata.extensionsUsed.some((e) =>
          /draco|meshopt|basisu/i.test(e),
        )
          ? staticReport.metadata.extensionsUsed
              .filter((e) => /draco|meshopt|basisu/i.test(e))
              .join(', ')
          : 'None detected (consider Draco / Meshopt / KTX2 for production)',
      status: staticReport.metadata.extensionsUsed.some((e) =>
        /draco|meshopt|basisu/i.test(e),
      )
        ? 'ok'
        : 'info',
    },
  ];

  const metricCards: [string, string][] = [
    ['Triangles', formatCount(staticReport.triangles)],
    ['Vertices', formatCount(staticReport.vertices)],
    ['Objects', formatCount(staticReport.objects)],
    ['Meshes', formatCount(staticReport.meshes)],
    ['Materials', String(staticReport.materials)],
    ['Textures', String(staticReport.textures)],
    ['Animations', String(staticReport.animations)],
    ['File Size', staticReport.fileSizeBytes > 0 ? formatBytes(staticReport.fileSizeBytes) : 'Procedural'],
    ['FPS', `${runtime.fps} (${runtime.frameTimeMs} ms)`],
    ['Draw Calls', String(runtime.drawCalls)],
    ['Tex VRAM (Est.)', formatBytes(staticReport.estimatedTextureMemoryBytes)],
    ['GPU Geometries', String(runtime.geometriesInMemory)],
  ];

  return (
    <div className="space-y-2 p-2">
      <CollapsibleSection title="Quick Diagnostics" defaultOpen>
        <div className="grid grid-cols-2 gap-1">
          {metricCards.map(([label, value]) => (
            <div
              key={label}
              className="rounded-[3px] border border-[#353535] bg-[#232323] px-2 py-1.5"
            >
              <div className="text-[9.5px] uppercase tracking-wide text-[#8c8c8c]">{label}</div>
              <div className="font-mono-tech mt-0.5 truncate text-[11.5px] font-semibold text-[#ececec]">
                {value}
              </div>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Web Readiness Audit" defaultOpen>
        <div className="space-y-1.5">
          {checks.map((c) => (
            <div
              key={c.label}
              className="flex items-start gap-2 rounded-[3px] border border-[#353535] bg-[#242424] px-2 py-1.5"
            >
              {c.status === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4fb36a]" aria-hidden="true" />
              ) : c.status === 'warn' ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e0a629]" aria-hidden="true" />
              ) : (
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6ea0eb]" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-[#e2e2e2]">{c.label}</div>
                <div className="text-[10px] leading-snug text-[#999999]">{c.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="glTF Metadata" defaultOpen>
        <dl className="space-y-1 text-[11px]">
          <div className="flex justify-between gap-2">
            <dt className="text-[#8e8e8e]">Asset</dt>
            <dd className="truncate font-medium text-[#e5e5e5]">{staticReport.metadata.assetName}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#8e8e8e]">glTF Version</dt>
            <dd className="font-mono-tech text-[#d8d8d8]">{staticReport.metadata.version ?? '—'}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#8e8e8e]">Generator</dt>
            <dd className="truncate text-[#d8d8d8]" title={staticReport.metadata.generator ?? ''}>
              {staticReport.metadata.generator ?? 'Unknown'}
            </dd>
          </div>
          {staticReport.metadata.copyright && (
            <div className="flex justify-between gap-2">
              <dt className="text-[#8e8e8e]">Copyright</dt>
              <dd className="truncate text-[#d8d8d8]">{staticReport.metadata.copyright}</dd>
            </div>
          )}
        </dl>

        {staticReport.metadata.extensionsUsed.length > 0 && (
          <div className="mt-2 border-t border-[#363636] pt-1.5">
            <div className="mb-1 text-[10px] text-[#8e8e8e]">Extensions Used</div>
            <div className="flex flex-wrap gap-1">
              {staticReport.metadata.extensionsUsed.map((ext) => (
                <span
                  key={ext}
                  className="font-mono-tech rounded-[2px] border border-[#3f3f3f] bg-[#222222] px-1.5 py-0.5 text-[9.5px] text-[#a7c3eb]"
                >
                  {ext}
                </span>
              ))}
            </div>
          </div>
        )}
      </CollapsibleSection>

      {staticReport.textureList.length > 0 && (
        <CollapsibleSection
          title="Texture Memory Breakdown"
          defaultOpen={false}
          badge={
            <span className="font-mono-tech rounded-[2px] bg-[#242424] px-1 text-[10px] text-[#9b9b9b]">
              {staticReport.textureList.length}
            </span>
          }
        >
          <div className="space-y-1">
            {staticReport.textureList.map((tex, idx) => (
              <div
                key={`${tex.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-[3px] border border-[#343434] bg-[#232323] px-2 py-1 text-[10.5px]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[#dedede]">{tex.name}</div>
                  <div className="font-mono-tech text-[9.5px] text-[#8d8d8d]">
                    {tex.width}×{tex.height}
                    {tex.isCompressed ? ' · Compressed' : ' · Uncompressed'}
                  </div>
                </div>
                <span
                  className={cn(
                    'font-mono-tech shrink-0 text-[10px] font-medium',
                    tex.estimatedBytes > 16 * 1024 * 1024 ? 'text-[#e0a629]' : 'text-[#b8b8b8]',
                  )}
                >
                  {formatBytes(tex.estimatedBytes)}
                </span>
              </div>
            ))}
          </div>
        </CollapsibleSection>
      )}
    </div>
  );
}
