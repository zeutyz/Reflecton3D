import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { cn } from '@/utils/cn';
import { clamp } from '@/utils/formatters';

export interface PropertyScrubberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  precision?: number;
  unit?: string;
  defaultValue?: number;
  isModified?: boolean;
  disabled?: boolean;
  showFill?: boolean;
  onChange: (value: number) => void;
  onReset?: () => void;
  className?: string;
}

export function PropertyScrubber({
  label,
  value,
  min,
  max,
  step = 0.01,
  precision = 2,
  unit = '',
  defaultValue,
  isModified = false,
  disabled = false,
  showFill = true,
  onChange,
  onReset,
  className,
}: PropertyScrubberProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    accumulatedValue: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const roundValue = useCallback(
    (raw: number) => {
      const clamped = clamp(raw, min, max);
      const factor = 10 ** Math.max(precision, 3);
      return Math.round(clamped * factor) / factor;
    },
    [min, max, precision],
  );

  const commitDraft = useCallback(() => {
    const normalized = draft.replace(',', '.').trim();
    const parsed = Number.parseFloat(normalized);
    if (Number.isFinite(parsed)) {
      onChange(roundValue(parsed));
    }
    setIsEditing(false);
  }, [draft, onChange, roundValue]);

  const handleReset = useCallback(() => {
    if (disabled) return;
    if (onReset) {
      onReset();
    } else if (defaultValue !== undefined) {
      onChange(roundValue(defaultValue));
    }
  }, [disabled, onReset, defaultValue, onChange, roundValue]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || isEditing || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      accumulatedValue: value,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const totalDx = Math.abs(e.clientX - state.startX);
    if (!state.moved && totalDx < 3) return;

    if (!state.moved) {
      state.moved = true;
      setIsDragging(true);
    }

    const dx = e.clientX - state.lastX;
    state.lastX = e.clientX;

    const range = max - min;
    const speedFactor = e.shiftKey ? 0.1 : 1.0;
    const delta = (dx / 180) * range * speedFactor;
    state.accumulatedValue = clamp(state.accumulatedValue + delta, min, max);

    onChange(roundValue(state.accumulatedValue));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const wasClick = !state.moved;
    dragStateRef.current = null;
    setIsDragging(false);

    if (wasClick && !disabled) {
      setDraft(value.toFixed(precision));
      setIsEditing(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || isEditing) return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      handleReset();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const mult = e.shiftKey ? 0.1 : 1;
      onChange(roundValue(value + step * mult));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const mult = e.shiftKey ? 0.1 : 1;
      onChange(roundValue(value - step * mult));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setDraft(value.toFixed(precision));
      setIsEditing(true);
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isModified && (onReset || defaultValue !== undefined)) {
      e.preventDefault();
      handleReset();
    }
  };

  const ratio = max > min ? clamp((value - min) / (max - min), 0, 1) : 0;

  return (
    <div className={cn('group/scrubber flex items-center gap-1', className)}>
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(precision))}
        aria-disabled={disabled}
        title={`${label}: drag to scrub · Shift+drag for fine precision · click to type${
          isModified ? ' · right-click or Backspace to reset' : ''
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        onContextMenu={handleContextMenu}
        className={cn(
          'relative flex h-[22px] flex-1 items-center overflow-hidden rounded-[3px] border text-[11px] transition-colors',
          disabled
            ? 'cursor-not-allowed border-[#343434] bg-[#2f2f2f] text-[#6d6d6d]'
            : isEditing
              ? 'cursor-text border-[#5685cc] bg-[#222222] text-[#f0f0f0]'
              : isDragging
                ? 'cursor-ew-resize border-[#5685cc] bg-[#363636] text-[#ffffff]'
                : 'cursor-ew-resize border-[#4a4a4a] bg-[#3d3d3d] text-[#e5e5e5] hover:border-[#5a5a5a] hover:bg-[#454545]',
        )}
      >
        {/* Blender proportional blue slider fill */}
        {showFill && !isEditing && !disabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 bg-[#4772b3]/55"
            style={{ width: `${ratio * 100}%` }}
          />
        )}

        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                commitDraft();
              } else if (e.key === 'Escape') {
                setIsEditing(false);
              }
            }}
            className="font-mono-tech relative z-10 h-full w-full bg-transparent px-2 text-center text-[11px] text-[#f0f0f0] outline-none"
          />
        ) : (
          <>
            {/* Subtle Blender left/right micro steppers on hover */}
            {!disabled && (
              <button
                type="button"
                tabIndex={-1}
                aria-label={`Decrease ${label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(roundValue(value - step));
                }}
                className="relative z-10 flex h-full w-[14px] shrink-0 items-center justify-center opacity-0 transition-opacity hover:bg-white/10 group-hover/scrubber:opacity-80"
              >
                <ChevronLeft className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            )}

            <div className="relative z-10 flex min-w-0 flex-1 items-center justify-between gap-1 px-1">
              <span className="flex min-w-0 items-center gap-1 truncate text-[#dcdcdc]">
                {isModified && (
                  <span
                    className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#e0a629]"
                    title="Modified from original GLB"
                  />
                )}
                <span className="truncate">{label}</span>
              </span>
              <span className="font-mono-tech shrink-0 text-[#f2f2f2]">
                {value.toFixed(precision)}
                {unit}
              </span>
            </div>

            {!disabled && (
              <button
                type="button"
                tabIndex={-1}
                aria-label={`Increase ${label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(roundValue(value + step));
                }}
                className="relative z-10 flex h-full w-[14px] shrink-0 items-center justify-center opacity-0 transition-opacity hover:bg-white/10 group-hover/scrubber:opacity-80"
              >
                <ChevronRight className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            )}
          </>
        )}
      </div>

      {isModified && (onReset || defaultValue !== undefined) && !disabled && (
        <button
          type="button"
          onClick={handleReset}
          aria-label={`Reset ${label} to original`}
          title={`Reset ${label} to original`}
          className="flex h-[22px] w-[20px] shrink-0 items-center justify-center rounded-[3px] border border-[#444444] bg-[#333333] text-[#c8c8c8] hover:border-[#e0a629] hover:text-[#e0a629]"
        >
          <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
