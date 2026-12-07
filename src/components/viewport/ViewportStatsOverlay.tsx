import { useLabStore } from '@/store/useLabStore';
import { formatBytes, formatCount } from '@/utils/formatters';

export function ViewportStatsOverlay() {
  const show = useLabStore((s) => s.viewport.showStatsOverlay);
  const projection = useLabStore((s) => s.viewport.projection);
  const shading = useLabStore((s) => s.viewport.shading);
  const diagnosticsStatic = useLabStore((s) => s.diagnosticsStatic);
  const runtime = useLabStore((s) => s.diagnosticsRuntime);

  if (!show || !diagnosticsStatic) return null;

  return (
    <div
      aria-label="Viewport Statistics"
      className="pointer-events-none absolute top-9 left-2.5 z-10 rounded-[3px] border border-white/10 bg-[#181818]/72 px-2.5 py-2 text-[10.5px] leading-relaxed text-[#d4d4d4] backdrop-blur-[3px]"
    >
      <div className="mb-1 flex items-center gap-1.5 border-b border-white/10 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#f0f0f0]">
        <span>{projection === 'perspective' ? 'User Perspective' : 'User Orthographic'}</span>
        <span className="text-[#787878]">·</span>
        <span className="text-[#9cbff2]">{shading}</span>
      </div>

      <dl className="font-mono-tech grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[10.5px]">
        <dt className="text-[#9a9a9a]">Objects</dt>
        <dd className="text-right text-[#e6e6e6]">{formatCount(diagnosticsStatic.objects)}</dd>

        <dt className="text-[#9a9a9a]">Vertices</dt>
        <dd className="text-right text-[#e6e6e6]">{formatCount(diagnosticsStatic.vertices)}</dd>

        <dt className="text-[#9a9a9a]">Triangles</dt>
        <dd className="text-right text-[#e6e6e6]">{formatCount(diagnosticsStatic.triangles)}</dd>

        <dt className="text-[#9a9a9a]">Materials</dt>
        <dd className="text-right text-[#e6e6e6]">{diagnosticsStatic.materials}</dd>

        <dt className="text-[#9a9a9a]">Draw Calls</dt>
        <dd className="text-right text-[#e6e6e6]">{runtime.drawCalls}</dd>

        <dt className="text-[#9a9a9a]">Tex VRAM</dt>
        <dd className="text-right text-[#e6e6e6]">
          {formatBytes(diagnosticsStatic.estimatedTextureMemoryBytes)}
        </dd>

        <dt className="text-[#9a9a9a]">FPS</dt>
        <dd
          className={
            runtime.fps >= 50
              ? 'text-right font-semibold text-[#55c774]'
              : runtime.fps >= 30
                ? 'text-right font-semibold text-[#e0a629]'
                : 'text-right font-semibold text-[#e05d5d]'
          }
        >
          {runtime.fps} ({runtime.frameTimeMs} ms)
        </dd>
      </dl>
    </div>
  );
}
