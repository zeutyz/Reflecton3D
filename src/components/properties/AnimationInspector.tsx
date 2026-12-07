import { useMemo, useState } from 'react';
import {
  Clapperboard,
  CornerDownRight,
  Eye,
  EyeOff,
  Layers,
  Pause,
  Play,
  Scissors,
  Search,
  Square,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import type { LoopMode } from '@/types/lab';
import { CollapsibleSection } from '@/components/blender/CollapsibleSection';
import { cn } from '@/utils/cn';
import { formatTime } from '@/utils/formatters';

export interface AnimationInspectorProps {
  onSelectClip: (index: number | null, autoPlay?: boolean) => void;
  onToggleLayeredClip: (index: number) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onSetSpeed: (speed: number) => void;
  onSetLoopMode: (mode: LoopMode) => void;
  onSeek: (seconds: number) => void;
  onToggleMuteObject: (targetName: string) => void;
  onToggleSoloObject: (targetName: string) => void;
  onSplitActiveClip: (trimToActiveWindow: boolean) => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 2] as const;

export function AnimationInspector({
  onSelectClip,
  onToggleLayeredClip,
  onTogglePlay,
  onStop,
  onSetSpeed,
  onSetLoopMode,
  onSeek,
  onToggleMuteObject,
  onToggleSoloObject,
  onSplitActiveClip,
}: AnimationInspectorProps) {
  const animation = useLabStore((s) => s.animation);
  const [trackSearch, setTrackSearch] = useState('');
  const [trimSplit, setTrimSplit] = useState(true);

  const activeClip =
    animation.activeClipIndex !== null
      ? animation.clips[animation.activeClipIndex] ?? null
      : null;

  const filteredTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    if (!q) return animation.trackGroups;
    return animation.trackGroups.filter(
      (g) =>
        g.targetName.toLowerCase().includes(q) ||
        g.channels.some((c) => c.toLowerCase().includes(q)),
    );
  }, [animation.trackGroups, trackSearch]);

  if (animation.clips.length === 0) {
    return (
      <div className="space-y-2 p-3 text-center text-[11px] text-[#8c8c8c]">
        <Clapperboard className="mx-auto h-6 w-6 text-[#7896b8]" aria-hidden="true" />
        <div>No animations detected in the current scene.</div>
        <p className="text-[10px] leading-relaxed text-[#7c7c7c]">
          Load a .GLB/.GLTF with animations. In Blender glTF Export, choose{' '}
          <span className="font-mono-tech text-[#b8b8b8]">Actions / NLA Tracks</span> for separate
          clips, or use Preview Lab&apos;s 1-click{' '}
          <span className="text-[#c8d8f0]">Split by Object</span> tool for merged Scene animations.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-2">
      {/* Playback & Speed Controls */}
      <CollapsibleSection title="Playback Control" defaultOpen>
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className={cn(
                'flex h-[25px] items-center justify-center gap-1.5 rounded-[3px] border text-[11px] font-semibold transition-colors',
                animation.isPlaying
                  ? 'border-[#5a84c4] bg-[#4772b3] text-white'
                  : 'border-[#4a4a4a] bg-[#363636] text-[#e5e5e5] hover:bg-[#444444]',
              )}
            >
              {animation.isPlaying ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>Play (Space)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onStop}
              className="flex h-[25px] items-center justify-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#363636] text-[11px] font-medium text-[#dcdcdc] hover:bg-[#444444]"
            >
              <Square className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Stop & Reset</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-[#b8b8b8]">Speed</span>
            <div className="grid grid-cols-4 gap-0.5 rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-0.5">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  aria-pressed={animation.speed === spd}
                  onClick={() => onSetSpeed(spd)}
                  className={cn(
                    'font-mono-tech h-[20px] rounded-[2px] px-1.5 text-[10px]',
                    animation.speed === spd
                      ? 'bg-[#4772b3] text-white'
                      : 'text-[#bdbdbd] hover:bg-white/10 hover:text-white',
                  )}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] text-[#b8b8b8]">Loop</span>
            <div className="grid grid-cols-3 gap-0.5 rounded-[3px] border border-[#1d1d1d] bg-[#222222] p-0.5">
              {(['repeat', 'once', 'pingpong'] as LoopMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={animation.loopMode === mode}
                  onClick={() => onSetLoopMode(mode)}
                  className={cn(
                    'h-[20px] rounded-[2px] px-2 text-[10px] capitalize',
                    animation.loopMode === mode
                      ? 'bg-[#4772b3] text-white'
                      : 'text-[#bdbdbd] hover:bg-white/10 hover:text-white',
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Actions / Clips List + Multi-Clip Layering (Blender NLA style) */}
      <CollapsibleSection
        title="Actions & NLA Clips"
        defaultOpen
        badge={
          <span className="font-mono-tech rounded-[2px] bg-[#242424] px-1 text-[10px] text-[#9b9b9b]">
            {animation.clips.length}
          </span>
        }
      >
        <div className="bl-scroll max-h-[192px] space-y-1 overflow-y-auto pr-0.5">
          {/* Default Master Scene Timeline ("All Animations" like Blender) */}
          <div
            className={cn(
              'flex items-center justify-between gap-1.5 rounded-[3px] border px-1.5 py-1 transition-colors',
              animation.playbackScope === 'all'
                ? 'border-[#5685cc] bg-[#4772b3]/30 text-white'
                : 'border-[#3a3a3a] bg-[#262a33] text-[#d6e2f5] hover:bg-[#2f3645]',
            )}
          >
            <button
              type="button"
              onClick={() => onSelectClip(null)}
              className="min-w-0 flex-1 text-left"
            >
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[11px] font-semibold">All Animations (Master)</span>
                <span className="rounded-[2px] bg-[#4772b3]/45 px-1 text-[9px] text-[#dbeaff]">
                  Default
                </span>
              </div>
              <div className="font-mono-tech text-[9.5px] text-[#a5b9d6]">
                {formatTime(animation.duration)} · {animation.trackGroups.length} animated objects
              </div>
            </button>
            <button
              type="button"
              title={
                animation.playbackScope === 'all' && animation.isPlaying
                  ? 'Pause Master Timeline'
                  : 'Play All Animations together'
              }
              onClick={() => {
                if (animation.playbackScope === 'all') onTogglePlay();
                else onSelectClip(null, true);
              }}
              className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[2px] border border-[#4a4a4a] bg-[#363636] text-[#e0e0e0] hover:bg-[#4772b3] hover:text-white"
            >
              {animation.playbackScope === 'all' && animation.isPlaying ? (
                <Pause className="h-2.5 w-2.5" aria-hidden="true" />
              ) : (
                <Play className="h-2.5 w-2.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {animation.clips.map((clip) => {
            const isActive =
              animation.playbackScope === 'single' && clip.index === animation.activeClipIndex;
            const isLayered = animation.layeredClipIndices.includes(clip.index);

            return (
              <div
                key={`${clip.name}-${clip.index}`}
                className={cn(
                  'flex items-center justify-between gap-1.5 rounded-[3px] border px-1.5 py-1 transition-colors',
                  isActive
                    ? 'border-[#5685cc] bg-[#4772b3]/25 text-white'
                    : isLayered
                      ? 'border-[#e0a629]/60 bg-[#e0a629]/12 text-[#f2d07e]'
                      : 'border-[#363636] bg-[#242424] text-[#d4d4d4] hover:bg-[#2f2f2f]',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectClip(clip.index)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11px] font-medium">{clip.name}</span>
                    {clip.isSplitGenerated && (
                      <span className="rounded-[2px] bg-[#4fb36a]/20 px-1 text-[9px] text-[#6be08b]">
                        Split
                      </span>
                    )}
                  </div>
                  <div className="font-mono-tech text-[9.5px] text-[#989898]">
                    {formatTime(clip.duration)} · {clip.animatedObjectCount} obj · {clip.trackCount}{' '}
                    tracks{clip.estimatedFps ? ` · ${clip.estimatedFps}fps` : ''}
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  {!isActive && (
                    <button
                      type="button"
                      aria-pressed={isLayered}
                      title="Layer / Combine simultaneously with active clip (NLA mode)"
                      onClick={() => onToggleLayeredClip(clip.index)}
                      className={cn(
                        'flex h-[20px] items-center gap-0.5 rounded-[2px] border px-1 text-[9.5px]',
                        isLayered
                          ? 'border-[#e0a629] bg-[#e0a629]/25 text-[#ffd475]'
                          : 'border-[#444444] bg-[#333333] text-[#aaaaaa] hover:text-white',
                      )}
                    >
                      <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                      Mix
                    </button>
                  )}

                  <button
                    type="button"
                    title={isActive && animation.isPlaying ? 'Pause clip' : 'Select & Play clip'}
                    onClick={() => {
                      if (isActive) {
                        onTogglePlay();
                      } else {
                        onSelectClip(clip.index, true);
                      }
                    }}
                    className="flex h-[20px] w-[20px] items-center justify-center rounded-[2px] border border-[#4a4a4a] bg-[#363636] text-[#e0e0e0] hover:bg-[#4772b3] hover:text-white"
                  >
                    {isActive && animation.isPlaying ? (
                      <Pause className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : (
                      <Play className="h-2.5 w-2.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Blender Merged Scene Clip Splitter */}
        {((activeClip && activeClip.animatedObjectCount > 1) ||
          (animation.playbackScope === 'all' && animation.trackGroups.length > 1)) && (
          <div className="mt-2 space-y-1.5 rounded-[3px] border border-[#4772b3]/45 bg-[#202733] p-2">
            <div className="text-[10.5px] leading-snug text-[#c8daf5]">
              <strong className="text-white">
                {activeClip ? activeClip.animatedObjectCount : animation.trackGroups.length} animated
                objects
              </strong>{' '}
              detected. Split into standalone clips to test or export each moving part individually:
            </div>

            <label className="flex cursor-pointer items-center justify-between text-[10px] text-[#b4c7e6]">
              <span>Trim each split clip to its motion start (0.00s)</span>
              <input
                type="checkbox"
                checked={trimSplit}
                onChange={(e) => setTrimSplit(e.target.checked)}
                className="h-3 w-3 accent-[#4772b3]"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                const count = activeClip
                  ? activeClip.animatedObjectCount
                  : animation.trackGroups.length;
                onSplitActiveClip(trimSplit);
                toast.success(`Split into ${count} individual object clips`);
              }}
              className="flex h-[24px] w-full items-center justify-center gap-1.5 rounded-[3px] border border-[#5a84c4] bg-[#4772b3] text-[10.5px] font-semibold text-white hover:bg-[#527fc4]"
            >
              <Scissors className="h-3 w-3" aria-hidden="true" />
              <span>
                Split by Object (
                {activeClip ? activeClip.animatedObjectCount : animation.trackGroups.length} Clips)
              </span>
            </button>
          </div>
        )}
      </CollapsibleSection>

      {/* Dope Sheet / Animated Objects Breakdown (Solo / Mute / Jump to Motion Range) */}
      <CollapsibleSection
        title="Animated Objects (Dope Sheet)"
        defaultOpen
        badge={
          <span className="font-mono-tech rounded-[2px] bg-[#242424] px-1 text-[10px] text-[#9b9b9b]">
            {animation.trackGroups.length}
          </span>
        }
      >
        <div className="relative mb-1.5 flex items-center">
          <Search
            className="pointer-events-none absolute left-1.5 h-3 w-3 text-[#828282]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={trackSearch}
            onChange={(e) => setTrackSearch(e.target.value)}
            placeholder="Filter animated objects..."
            aria-label="Filter animated objects"
            className="h-[21px] w-full rounded-[3px] border border-[#444444] bg-[#232323] pl-5 pr-5 text-[10.5px] text-[#e5e5e5] placeholder:text-[#777777] focus:border-[#5685cc] focus:outline-none"
          />
          {trackSearch && (
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setTrackSearch('')}
              className="absolute right-1 text-[#828282] hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="bl-scroll max-h-[210px] space-y-1 overflow-y-auto pr-0.5">
          {filteredTracks.map((grp) => {
            const isSolo = animation.soloObjectName === grp.targetName;
            const dimmed =
              grp.muted || (animation.soloObjectName !== null && !isSolo);

            return (
              <div
                key={grp.targetName}
                className={cn(
                  'flex items-center justify-between gap-1.5 rounded-[3px] border px-1.5 py-1 text-[10.5px]',
                  isSolo
                    ? 'border-[#ff9c2a] bg-[#e87d0d]/20 text-white'
                    : 'border-[#343434] bg-[#232323] text-[#dcdcdc]',
                  dimmed && 'opacity-50',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="truncate font-medium" title={grp.targetName}>
                      {grp.targetName}
                    </span>
                    {grp.channels.map((ch) => (
                      <span
                        key={ch}
                        className="rounded-[2px] bg-[#323232] px-1 text-[9px] text-[#9ebef0]"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                  <div className="font-mono-tech text-[9.5px] text-[#8d8d8d]">
                    {formatTime(grp.startTime)} → {formatTime(grp.endTime)} ({grp.keyframeCount} keys)
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    title={`Jump timeline to ${formatTime(grp.startTime)}`}
                    onClick={() => onSeek(grp.startTime)}
                    className="flex h-[20px] w-[20px] items-center justify-center rounded-[2px] text-[#9a9a9a] hover:bg-white/10 hover:text-white"
                  >
                    <CornerDownRight className="h-3 w-3" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    aria-pressed={isSolo}
                    title={isSolo ? 'Exit Solo' : `Solo only "${grp.targetName}"`}
                    onClick={() => onToggleSoloObject(grp.targetName)}
                    className={cn(
                      'font-mono-tech flex h-[20px] w-[20px] items-center justify-center rounded-[2px] text-[10px] font-bold',
                      isSolo
                        ? 'bg-[#e87d0d] text-[#141414]'
                        : 'bg-[#323232] text-[#b0b0b0] hover:bg-[#444444] hover:text-white',
                    )}
                  >
                    S
                  </button>

                  <button
                    type="button"
                    aria-pressed={!grp.muted}
                    title={grp.muted ? 'Unmute track' : 'Mute track'}
                    onClick={() => onToggleMuteObject(grp.targetName)}
                    className="flex h-[20px] w-[20px] items-center justify-center rounded-[2px] text-[#9a9a9a] hover:bg-white/10 hover:text-white"
                  >
                    {grp.muted ? (
                      <EyeOff className="h-3 w-3 text-[#e05d5d]" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </CollapsibleSection>
    </div>
  );
}
