import React, { useCallback, useMemo, useRef } from 'react';
import {
  Clock,
  Film,
  Pause,
  Play,
  Repeat,
  Repeat1,
  ArrowLeftRight,
  SkipBack,
  Square,
} from 'lucide-react';
import { useLabStore } from '@/store/useLabStore';
import type { LoopMode } from '@/types/lab';
import { ToolbarButton } from '@/components/blender/ToolbarButton';
import { cn } from '@/utils/cn';
import { clamp, formatTime } from '@/utils/formatters';

export interface AnimationTimelineProps {
  onSelectClip: (index: number | null) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onSetSpeed: (speed: number) => void;
  onSetLoopMode: (mode: LoopMode) => void;
  onSeek: (time: number) => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 2] as const;

export function AnimationTimeline({
  onSelectClip,
  onTogglePlay,
  onStop,
  onSetSpeed,
  onSetLoopMode,
  onSeek,
}: AnimationTimelineProps) {
  const animation = useLabStore((s) => s.animation);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const activeClip =
    animation.playbackScope === 'single' && animation.activeClipIndex !== null
      ? animation.clips[animation.activeClipIndex] ?? null
      : null;

  const isMasterMode = animation.playbackScope === 'all';
  const hasClips = animation.clips.length > 0;
  const duration = Math.max(animation.duration, 0);
  const progress = duration > 0 ? clamp(animation.currentTime / duration, 0, 1) : 0;

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el || duration <= 0) return;
      const rect = el.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
      onSeek(ratio * duration);
    },
    [duration, onSeek],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasClips || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    scrubFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    scrubFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    draggingRef.current = false;
  };

  const cycleLoopMode = () => {
    const order: LoopMode[] = ['repeat', 'once', 'pingpong'];
    const next = order[(order.indexOf(animation.loopMode) + 1) % order.length];
    onSetLoopMode(next);
  };

  const tickMarks = useMemo(() => {
    if (duration <= 0) return [];
    const majorCount = 10;
    const marks: { pct: number; label: string }[] = [];
    for (let i = 0; i <= majorCount; i++) {
      const pct = (i / majorCount) * 100;
      const time = (i / majorCount) * duration;
      marks.push({ pct, label: `${time.toFixed(1)}s` });
    }
    return marks;
  }, [duration]);

  const currentFrame =
    activeClip?.estimatedFps !== null && activeClip?.estimatedFps !== undefined
      ? Math.round(animation.currentTime * activeClip.estimatedFps)
      : null;

  const totalFrames =
    activeClip?.estimatedFps !== null && activeClip?.estimatedFps !== undefined
      ? Math.round(duration * activeClip.estimatedFps)
      : null;

  return (
    <section aria-label="Animation Timeline" className="flex h-full flex-col bg-[#262626]">
      {/* Blender Timeline Header */}
      <div
        role="toolbar"
        aria-label="Animation playback controls"
        className="flex h-[30px] shrink-0 items-center justify-between gap-2 border-b border-[#181818] bg-[#303030] px-2"
      >
        {/* Left: Editor label + Clip Selector */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#e0e0e0]">
            <Film className="h-3.5 w-3.5 text-[#a8a8a8]" aria-hidden="true" />
            <span>Timeline</span>
          </div>

          {hasClips ? (
            <select
              aria-label="Select Animation Clip"
              value={isMasterMode ? 'all' : String(animation.activeClipIndex ?? 0)}
              onChange={(e) => {
                const val = e.target.value;
                onSelectClip(val === 'all' ? null : Number(val));
              }}
              className="h-[22px] max-w-[235px] rounded-[3px] border border-[#4a4a4a] bg-[#3d3d3d] px-1.5 text-[11px] text-[#e5e5e5] outline-none hover:bg-[#464646]"
            >
              <option value="all" className="bg-[#282828] font-semibold">
                All Animations — Master ({duration.toFixed(2)}s)
              </option>
              {animation.clips.map((clip) => (
                <option key={clip.index} value={String(clip.index)} className="bg-[#282828]">
                  {clip.name} ({clip.duration.toFixed(2)}s)
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-[3px] border border-[#3d3d3d] bg-[#262626] px-2 py-0.5 text-[10.5px] text-[#888888]">
              No Animation Clips
            </span>
          )}
        </div>

        {/* Center: Blender Transport Controls */}
        <div role="group" aria-label="Transport" className="flex items-center gap-1">
          <ToolbarButton
            label="Jump to Start"
            disabled={!hasClips}
            onClick={() => onSeek(0)}
          >
            <SkipBack className="h-3 w-3" aria-hidden="true" />
          </ToolbarButton>

          <ToolbarButton
            label={animation.isPlaying ? 'Pause' : 'Play'}
            shortcut="Space"
            isToggle
            active={animation.isPlaying}
            disabled={!hasClips}
            onClick={onTogglePlay}
          >
            {animation.isPlaying ? (
              <Pause className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Play className="h-3 w-3" aria-hidden="true" />
            )}
          </ToolbarButton>

          <ToolbarButton label="Stop & Reset" disabled={!hasClips} onClick={onStop}>
            <Square className="h-2.5 w-2.5" aria-hidden="true" />
          </ToolbarButton>

          <span role="separator" aria-orientation="vertical" className="mx-1 h-4 w-[1px] bg-[#444444]" />

          <ToolbarButton
            label={`Loop Mode: ${animation.loopMode}`}
            isToggle
            active={animation.loopMode !== 'once'}
            disabled={!hasClips}
            onClick={cycleLoopMode}
          >
            {animation.loopMode === 'repeat' ? (
              <Repeat className="h-3 w-3" aria-hidden="true" />
            ) : animation.loopMode === 'pingpong' ? (
              <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Repeat1 className="h-3 w-3" aria-hidden="true" />
            )}
            <span className="capitalize">{animation.loopMode}</span>
          </ToolbarButton>

          <span role="separator" aria-orientation="vertical" className="mx-1 h-4 w-[1px] bg-[#444444]" />

          {/* Speed pills: 0.25x, 0.5x, 1x, 2x */}
          <div
            role="group"
            aria-label="Playback speed"
            className="flex items-center overflow-hidden rounded-[3px] border border-[#222222] bg-[#242424] p-0.5"
          >
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                disabled={!hasClips}
                aria-pressed={animation.speed === spd}
                onClick={() => onSetSpeed(spd)}
                className={cn(
                  'font-mono-tech h-[19px] rounded-[2px] px-1.5 text-[10px] transition-colors',
                  !hasClips
                    ? 'cursor-not-allowed text-[#5a5a5a]'
                    : animation.speed === spd
                      ? 'bg-[#4772b3] text-white'
                      : 'text-[#b8b8b8] hover:bg-white/10 hover:text-white',
                )}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        {/* Right: Timecode, Duration & FPS Readout */}
        <div className="font-mono-tech flex shrink-0 items-center gap-2 text-[10.5px] text-[#c8c8c8]">
          <span className="flex items-center gap-1 rounded-[3px] border border-[#3a3a3a] bg-[#222222] px-1.5 py-0.5">
            <Clock className="h-3 w-3 text-[#828282]" aria-hidden="true" />
            <span className="text-[#ffffff]">{formatTime(animation.currentTime)}</span>
            <span className="text-[#787878]">/</span>
            <span className="text-[#9f9f9f]">{formatTime(duration)}</span>
          </span>

          {currentFrame !== null && totalFrames !== null && (
            <span
              className="rounded-[3px] border border-[#3a3a3a] bg-[#222222] px-1.5 py-0.5 text-[#9ebef0]"
              title="Estimated keyframe rate from glTF tracks"
            >
              F {currentFrame}/{totalFrames} · {activeClip?.estimatedFps} FPS
            </span>
          )}
        </div>
      </div>

      {/* Interactive Blender Scrubbing Ruler & Track Area */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {!hasClips ? (
          <div className="flex flex-1 items-center justify-center text-[11px] text-[#7c7c7c]">
            This asset contains no embedded animation clips. Drop an animated .glb/.gltf or load the Demo Rig.
          </div>
        ) : (
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Animation timeline scrubber"
            aria-valuemin={0}
            aria-valuemax={Number(duration.toFixed(2))}
            aria-valuenow={Number(animation.currentTime.toFixed(2))}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                onSeek(animation.currentTime + (e.shiftKey ? 0.02 : 0.1));
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                onSeek(animation.currentTime - (e.shiftKey ? 0.02 : 0.1));
              }
            }}
            className="relative flex-1 cursor-ew-resize select-none overflow-hidden bg-[#222222]"
          >
            {/* Top Ruler Strip */}
            <div className="relative h-[22px] border-b border-[#343434] bg-[#2a2a2a]">
              {tickMarks.map((tick, idx) => (
                <div
                  key={idx}
                  className="pointer-events-none absolute top-0 bottom-0 flex flex-col justify-between"
                  style={{ left: `${tick.pct}%` }}
                >
                  <span className="font-mono-tech -translate-x-1/2 pl-0.5 pt-0.5 text-[9.5px] text-[#8d8d8d]">
                    {idx === 0 ? '' : idx === tickMarks.length - 1 ? '' : tick.label}
                  </span>
                  <span className="h-1.5 w-[1px] bg-[#4c4c4c]" />
                </div>
              ))}
            </div>

            {/* Vertical Grid Lines */}
            <div className="pointer-events-none absolute inset-x-0 top-[22px] bottom-0">
              {tickMarks.map((tick, idx) => (
                <div
                  key={idx}
                  className="absolute top-0 bottom-0 w-[1px] bg-white/[0.04]"
                  style={{ left: `${tick.pct}%` }}
                />
              ))}

              {/* Active Clip / Master Timeline Bar Indicator */}
              <div className="mx-2 mt-3 flex h-[24px] items-center justify-between rounded-[3px] border border-[#4772b3]/50 bg-[#4772b3]/15 px-2.5 text-[10.5px]">
                <span className="truncate font-medium text-[#d2e2fa]">
                  {isMasterMode
                    ? `Master Scene Timeline (${animation.clips.filter((c) => !c.isSplitGenerated).length} clips combined)`
                    : activeClip?.name ?? 'Animation'}
                </span>
                <span className="font-mono-tech text-[#9dbce8]">
                  {isMasterMode
                    ? `${animation.trackGroups.length} animated objects · ${duration.toFixed(2)}s`
                    : `${activeClip?.trackCount ?? 0} tracks · ${duration.toFixed(2)}s`}
                </span>
              </div>
            </div>

            {/* Blender Blue Playhead Line & Cap */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] -translate-x-1/2 bg-[#4772b3]"
              style={{ left: `${progress * 100}%` }}
            >
              <div className="font-mono-tech absolute top-0.5 left-1/2 -translate-x-1/2 rounded-[2px] bg-[#4772b3] px-1.5 py-0.2 text-[9.5px] font-semibold text-white shadow">
                {animation.currentTime.toFixed(2)}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
