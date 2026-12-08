import { useLabStore } from '@/store/useLabStore';
import { formatBytes, formatCount } from '@/utils/formatters';

export function StatusBar() {
  const navigationMode = useLabStore((s) => s.viewport.navigationMode);
  const editMode = useLabStore((s) => s.editMode);
  const diagnosticsStatic = useLabStore((s) => s.diagnosticsStatic);
  const runtime = useLabStore((s) => s.diagnosticsRuntime);
  const isComparingOriginal = useLabStore((s) => s.isComparingOriginal);

  const hints = editMode.active
    ? [
        ['Tab', 'Exit Edit Mode'],
        ['1/2', 'Vert / Face'],
        ['LMB / Shift+LMB', 'Pick'],
        ['B', 'Box Select'],
        ['L', 'Linked'],
        ['A', 'All'],
        ['Ctrl+I', 'Invert'],
      ]
    : navigationMode === 'blender'
      ? [
          ['Shift+A', 'Add'],
          ['Shift+RMB', '3D Cursor'],
          ['G/R/S', 'Move/Rot/Scale'],
          ['X/Y/Z', 'Axis Lock'],
          ['Tab', 'Edit'],
          ['MMB', 'Orbit'],
          ['F', 'Frame'],
          ['Space', 'Play'],
        ]
      : [
          ['Shift+A', 'Add'],
          ['Shift+RMB', '3D Cursor'],
          ['G/R/S', 'Move/Rot/Scale'],
          ['X/Y/Z', 'Axis Lock'],
          ['Tab', 'Edit'],
          ['LMB', 'Orbit / Select'],
          ['F', 'Frame'],
          ['Space', 'Play'],
        ];

  return (
    <div className="flex h-[22px] items-center justify-between border-t border-[#111111] bg-[#242424] px-2.5 text-[10.5px] text-[#a0a0a0]">
      <div className="flex min-w-0 items-center gap-3 overflow-hidden">
        {hints.map(([key, action]) => (
          <span key={key} className="flex shrink-0 items-center gap-1">
            <kbd className="font-mono-tech rounded-[2px] border border-[#3d3d3d] bg-[#303030] px-1 text-[9.5px] text-[#d6d6d6]">
              {key}
            </kbd>
            <span className="text-[#969696]">{action}</span>
          </span>
        ))}
        {isComparingOriginal && (
          <span className="rounded-[2px] bg-[#e0a629]/20 px-1.5 py-0.5 text-[10px] font-medium text-[#e0a629]">
            Comparing Original GLB
          </span>
        )}
      </div>

      <div className="font-mono-tech flex shrink-0 items-center gap-3 text-[10.5px] text-[#b4b4b4]">
        {diagnosticsStatic && (
          <>
            <span>Tris: {formatCount(diagnosticsStatic.triangles)}</span>
            <span>Draw: {runtime.drawCalls}</span>
            <span>VRAM: {formatBytes(diagnosticsStatic.estimatedTextureMemoryBytes)}</span>
            <span className={runtime.fps >= 50 ? 'text-[#4fb36a]' : 'text-[#e0a629]'}>
              {runtime.fps} FPS
            </span>
          </>
        )}
      </div>
    </div>
  );
}
