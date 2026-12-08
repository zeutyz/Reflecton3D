import { useLabStore } from '@/store/useLabStore';
import type { ModalAxisConstraint } from '@/types/lab';
import { cn } from '@/utils/cn';

const AXIS_BADGE: Record<ModalAxisConstraint, { label: string; colorClass: string } | null> = {
  none: null,
  x: { label: 'X', colorClass: 'border-[#ff4d4d]/60 bg-[#ff4d4d]/20 text-[#ff8585]' },
  y: { label: 'Y', colorClass: 'border-[#5ee05e]/60 bg-[#5ee05e]/20 text-[#8ff08f]' },
  z: { label: 'Z', colorClass: 'border-[#4d94ff]/60 bg-[#4d94ff]/20 text-[#8fbaff]' },
  yz: { label: 'Plane YZ (No X)', colorClass: 'border-[#ff4d4d]/50 bg-[#ff4d4d]/15 text-[#ffb3b3]' },
  xz: { label: 'Plane XZ (No Y)', colorClass: 'border-[#5ee05e]/50 bg-[#5ee05e]/15 text-[#b5f5b5]' },
  xy: { label: 'Plane XY (No Z)', colorClass: 'border-[#4d94ff]/50 bg-[#4d94ff]/15 text-[#b5d4ff]' },
};

/**
 * Blender-style live modal transform HUD displayed while G / R / S is active.
 */
export function ModalTransformHud() {
  const modal = useLabStore((s) => s.modalTransform);
  if (!modal.active) return null;

  const modeLabel =
    modal.mode === 'translate' ? 'Move (G)' : modal.mode === 'rotate' ? 'Rotate (R)' : 'Scale (S)';
  const axisBadge = AXIS_BADGE[modal.axisLock];

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none absolute top-9 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-[4px] border border-[#5a84c4]/80 bg-[#1e2128]/95 px-2.5 py-1 text-[11px] text-[#f0f0f0] shadow-xl backdrop-blur-[4px]"
    >
      <span className="font-semibold text-[#89b8ff]">{modeLabel}</span>

      <span className="rounded-[2px] border border-[#444852] bg-[#2a2e38] px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-[#cfd6e3]">
        {modal.orientation}
      </span>

      {axisBadge && (
        <span
          className={cn(
            'font-mono-tech rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold',
            axisBadge.colorClass,
          )}
        >
          {axisBadge.label}
        </span>
      )}

      <span className="font-mono-tech font-semibold text-white">
        {modal.numericInput ? `[${modal.numericInput}] ` : ''}
        {modal.readout}
      </span>

      <span className="hidden border-l border-[#3e434f] pl-2 text-[9.5px] text-[#9ea6b5] lg:inline">
        X/Y/Z Lock · Shift+Axis Exclude · LMB/Enter Confirm · RMB/Esc Cancel
      </span>
    </div>
  );
}
