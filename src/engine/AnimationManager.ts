import * as THREE from 'three';
import type {
  AnimationClipInfo,
  AnimationState,
  AnimationTrackGroupInfo,
  LoopMode,
} from '@/types/lab';
import { clamp } from '@/utils/formatters';

export function estimateClipFps(clip: THREE.AnimationClip): number | null {
  const deltas: number[] = [];

  for (const track of clip.tracks) {
    const times = track.times;
    if (!times || times.length < 4) continue;
    for (let i = 1; i < Math.min(times.length, 120); i++) {
      const dt = times[i] - times[i - 1];
      if (dt > 0.001 && dt < 0.25) {
        deltas.push(dt);
      }
    }
  }

  if (deltas.length < 3) return null;
  deltas.sort((a, b) => a - b);
  const medianDt = deltas[Math.floor(deltas.length / 2)];
  const rawFps = 1 / medianDt;

  const standards = [12, 15, 24, 25, 30, 48, 50, 60, 120];
  for (const std of standards) {
    if (Math.abs(rawFps - std) / std < 0.06) {
      return std;
    }
  }
  return Math.round(rawFps);
}

export function parseTrackTarget(trackName: string): { targetName: string; channel: string } {
  const lastDot = trackName.lastIndexOf('.');
  const rawNode = lastDot > 0 ? trackName.slice(0, lastDot) : trackName;
  const rawProp = lastDot > 0 ? trackName.slice(lastDot + 1) : 'value';

  // Extract clean object name if path contains '/' or '['
  const cleanNode = rawNode.split('/').pop() ?? rawNode;

  let channel = rawProp;
  if (rawProp === 'position') channel = 'Loc';
  else if (rawProp === 'quaternion' || rawProp === 'rotation') channel = 'Rot';
  else if (rawProp === 'scale') channel = 'Scale';
  else if (rawProp.startsWith('morphTarget')) channel = 'Morph';

  return { targetName: cleanNode, channel };
}

/**
 * Finds the active motion window [startTime, endTime] of a keyframe track.
 * Even when Blender exports baked keyframes from 0..T with constant padding,
 * this detects where the object actually begins and finishes moving.
 */
function detectTrackActiveWindow(track: THREE.KeyframeTrack): { start: number; end: number } {
  const times = track.times;
  const values = track.values;
  if (!times || times.length === 0) return { start: 0, end: 0 };
  if (times.length === 1) return { start: times[0], end: times[0] };

  const stride = track.getValueSize();
  const eps = 1e-4;

  let firstMovingIdx = -1;
  let lastMovingIdx = -1;

  for (let i = 1; i < times.length; i++) {
    let changed = false;
    for (let s = 0; s < stride; s++) {
      if (Math.abs(values[i * stride + s] - values[(i - 1) * stride + s]) > eps) {
        changed = true;
        break;
      }
    }
    if (changed) {
      if (firstMovingIdx === -1) firstMovingIdx = i - 1;
      lastMovingIdx = i;
    }
  }

  if (firstMovingIdx === -1) {
    return { start: times[0], end: times[times.length - 1] };
  }

  return { start: times[firstMovingIdx], end: times[lastMovingIdx] };
}

export function analyzeClipTrackGroups(
  clip: THREE.AnimationClip,
  mutedObjects: Set<string> = new Set(),
): AnimationTrackGroupInfo[] {
  const map = new Map<
    string,
    {
      channels: Set<string>;
      trackCount: number;
      keyframeCount: number;
      startTime: number;
      endTime: number;
    }
  >();

  for (const track of clip.tracks) {
    const { targetName, channel } = parseTrackTarget(track.name);
    const win = detectTrackActiveWindow(track);
    const existing = map.get(targetName);
    if (!existing) {
      map.set(targetName, {
        channels: new Set([channel]),
        trackCount: 1,
        keyframeCount: track.times.length,
        startTime: win.start,
        endTime: win.end,
      });
    } else {
      existing.channels.add(channel);
      existing.trackCount += 1;
      existing.keyframeCount = Math.max(existing.keyframeCount, track.times.length);
      existing.startTime = Math.min(existing.startTime, win.start);
      existing.endTime = Math.max(existing.endTime, win.end);
    }
  }

  return Array.from(map.entries()).map(([targetName, data]) => ({
    targetName,
    channels: Array.from(data.channels),
    trackCount: data.trackCount,
    keyframeCount: data.keyframeCount,
    startTime: Number(data.startTime.toFixed(2)),
    endTime: Number(data.endTime.toFixed(2)),
    muted: mutedObjects.has(targetName),
  }));
}

function sliceTrackToWindow(
  track: THREE.KeyframeTrack,
  startTime: number,
  endTime: number,
): THREE.KeyframeTrack {
  const times = track.times;
  const values = track.values;
  const stride = track.getValueSize();
  const eps = 1e-4;

  const outTimes: number[] = [];
  const outValues: number[] = [];

  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (t >= startTime - eps && t <= endTime + eps) {
      outTimes.push(Math.max(0, t - startTime));
      for (let s = 0; s < stride; s++) {
        outValues.push(values[i * stride + s]);
      }
    }
  }

  if (outTimes.length < 2) {
    return track.clone();
  }

  const TrackCtor = track.constructor as new (
    name: string,
    times: ArrayLike<number>,
    values: ArrayLike<number>,
  ) => THREE.KeyframeTrack;

  return new TrackCtor(track.name, new Float32Array(outTimes), new Float32Array(outValues));
}

function toThreeLoop(mode: LoopMode): THREE.AnimationActionLoopStyles {
  if (mode === 'once') return THREE.LoopOnce;
  if (mode === 'pingpong') return THREE.LoopPingPong;
  return THREE.LoopRepeat;
}

export class AnimationManager {
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private splitClipFlags = new Set<number>();
  private clipInfos: AnimationClipInfo[] = [];

  private activeIndex: number | null = null;
  private activeAction: THREE.AnimationAction | null = null;
  private activeRuntimeClip: THREE.AnimationClip | null = null;

  // Multi-clip NLA layering (additional clips playing alongside active clip)
  private layeredIndices = new Set<number>();
  private layeredActions = new Map<number, THREE.AnimationAction>();

  // Per-object track filtering on active clip
  private mutedObjects = new Set<string>();
  private soloObjectName: string | null = null;

  private isPlaying = false;
  private speed = 1;
  private loopMode: LoopMode = 'repeat';

  private onFinishedCallback: (() => void) | null = null;

  public setOnFinished(cb: () => void): void {
    this.onFinishedCallback = cb;
  }

  public load(root: THREE.Object3D | null, clips: THREE.AnimationClip[]): AnimationState {
    this.dispose();

    if (!root || clips.length === 0) {
      return this.getState();
    }

    this.mixer = new THREE.AnimationMixer(root);
    this.mixer.addEventListener('finished', (ev) => {
      if (this.loopMode === 'once' && ev.action === this.activeAction) {
        this.isPlaying = false;
        this.onFinishedCallback?.();
      }
    });

    this.clips = [...clips];
    this.rebuildClipInfos();

    // Always start PAUSED at t = 0 by default (animations OFF until user presses Play!)
    this.selectClip(0, false);
    return this.getState();
  }

  public selectClip(index: number | null, autoPlay?: boolean): AnimationState {
    if (!this.mixer) return this.getState();

    const shouldPlay = autoPlay !== undefined ? autoPlay : this.isPlaying;

    this.stopActiveActionOnly();
    this.mutedObjects.clear();
    this.soloObjectName = null;

    if (index === null || index < 0 || index >= this.clips.length) {
      this.activeIndex = null;
      this.isPlaying = false;
      return this.getState();
    }

    this.activeIndex = index;
    // Remove from layered set if it became the primary active clip
    if (this.layeredIndices.has(index)) {
      this.removeLayeredAction(index);
    }

    this.mountActiveClipAction(0, shouldPlay);
    return this.getState();
  }

  public toggleLayeredClip(index: number): AnimationState {
    if (!this.mixer || index < 0 || index >= this.clips.length || index === this.activeIndex) {
      return this.getState();
    }

    if (this.layeredIndices.has(index)) {
      this.removeLayeredAction(index);
    } else {
      const clip = this.clips[index];
      const action = this.mixer.clipAction(clip);
      action.reset();
      action.setLoop(toThreeLoop(this.loopMode), Infinity);
      action.clampWhenFinished = true;
      action.timeScale = this.speed;
      action.time = Math.min(this.getCurrentTime(), Math.max(clip.duration, 0));
      action.play();
      action.paused = !this.isPlaying;
      this.layeredIndices.add(index);
      this.layeredActions.set(index, action);
      this.mixer.update(0);
    }

    return this.getState();
  }

  public toggleMuteObject(targetName: string): AnimationState {
    if (this.activeIndex === null) return this.getState();
    if (this.soloObjectName === targetName) {
      this.soloObjectName = null;
    }
    if (this.mutedObjects.has(targetName)) {
      this.mutedObjects.delete(targetName);
    } else {
      this.mutedObjects.add(targetName);
    }
    this.remountFilteredActiveClip();
    return this.getState();
  }

  public toggleSoloObject(targetName: string): AnimationState {
    if (this.activeIndex === null) return this.getState();
    if (this.soloObjectName === targetName) {
      this.soloObjectName = null;
    } else {
      this.soloObjectName = targetName;
      this.mutedObjects.delete(targetName);
    }
    this.remountFilteredActiveClip();
    return this.getState();
  }

  /**
   * Splits a merged Blender Scene clip containing multiple animated objects into
   * standalone per-object AnimationClips (optionally trimmed to each object's active motion window).
   */
  public splitActiveClipByObject(trimToActiveWindow = true): {
    createdCount: number;
    state: AnimationState;
  } {
    if (!this.mixer || this.activeIndex === null) {
      return { createdCount: 0, state: this.getState() };
    }

    const sourceClip = this.clips[this.activeIndex];
    const groups = analyzeClipTrackGroups(sourceClip);
    if (groups.length <= 1) {
      return { createdCount: 0, state: this.getState() };
    }

    const tracksByObject = new Map<string, THREE.KeyframeTrack[]>();
    for (const track of sourceClip.tracks) {
      const { targetName } = parseTrackTarget(track.name);
      let list = tracksByObject.get(targetName);
      if (!list) {
        list = [];
        tracksByObject.set(targetName, list);
      }
      list.push(track);
    }

    const existingNames = new Set(this.clips.map((c) => c.name));
    let createdCount = 0;

    for (const grp of groups) {
      const objTracks = tracksByObject.get(grp.targetName) ?? [];
      if (objTracks.length === 0) continue;

      const finalTracks = trimToActiveWindow
        ? objTracks.map((tr) => sliceTrackToWindow(tr, grp.startTime, grp.endTime))
        : objTracks.map((tr) => tr.clone());

      let name = grp.targetName;
      if (existingNames.has(name)) {
        name = `${grp.targetName}_Anim`;
      }
      existingNames.add(name);

      const newClip = new THREE.AnimationClip(name, -1, finalTracks);
      const nextIdx = this.clips.length;
      this.clips.push(newClip);
      this.splitClipFlags.add(nextIdx);
      createdCount += 1;
    }

    this.rebuildClipInfos();
    return { createdCount, state: this.getState() };
  }

  public play(): AnimationState {
    if (!this.mixer || !this.activeAction) {
      if (this.clips.length > 0) {
        return this.selectClip(0, true);
      }
      return this.getState();
    }

    const duration = this.getDuration();
    if (this.loopMode === 'once' && duration > 0 && this.activeAction.time >= duration - 0.001) {
      this.activeAction.reset();
      this.activeAction.setLoop(toThreeLoop(this.loopMode), Infinity);
      this.activeAction.clampWhenFinished = true;
    }

    this.activeAction.timeScale = this.speed;
    this.activeAction.paused = false;
    this.activeAction.play();

    this.layeredActions.forEach((act) => {
      act.timeScale = this.speed;
      act.paused = false;
      act.play();
    });

    this.isPlaying = true;
    return this.getState();
  }

  public pause(): AnimationState {
    if (this.activeAction) {
      this.activeAction.paused = true;
    }
    this.layeredActions.forEach((act) => {
      act.paused = true;
    });
    this.isPlaying = false;
    return this.getState();
  }

  public togglePlay(): AnimationState {
    return this.isPlaying ? this.pause() : this.play();
  }

  public stop(): AnimationState {
    if (this.mixer) {
      if (this.activeAction) {
        this.activeAction.paused = true;
        this.activeAction.time = 0;
      }
      this.layeredActions.forEach((act) => {
        act.paused = true;
        act.time = 0;
      });
      this.mixer.update(0);
    }
    this.isPlaying = false;
    return this.getState();
  }

  public setSpeed(speed: number): AnimationState {
    this.speed = speed;
    if (this.activeAction) {
      this.activeAction.timeScale = speed;
    }
    this.layeredActions.forEach((act) => {
      act.timeScale = speed;
    });
    return this.getState();
  }

  public setLoopMode(mode: LoopMode): AnimationState {
    this.loopMode = mode;
    if (this.activeAction) {
      this.activeAction.setLoop(toThreeLoop(mode), Infinity);
      this.activeAction.clampWhenFinished = true;
    }
    this.layeredActions.forEach((act) => {
      act.setLoop(toThreeLoop(mode), Infinity);
      act.clampWhenFinished = true;
    });
    return this.getState();
  }

  public seek(seconds: number): AnimationState {
    if (!this.mixer || !this.activeAction) return this.getState();
    const duration = this.getDuration();
    const target = clamp(seconds, 0, Math.max(duration, 0));

    const wasPaused = this.activeAction.paused;
    this.activeAction.paused = false;
    this.activeAction.time = target;

    this.layeredActions.forEach((act) => {
      const clipDur = act.getClip().duration;
      act.paused = false;
      act.time = clipDur > 0 ? target % clipDur : 0;
    });

    this.mixer.update(0);

    this.activeAction.paused = wasPaused;
    this.layeredActions.forEach((act) => {
      act.paused = wasPaused;
    });

    return this.getState();
  }

  public update(deltaSeconds: number): number {
    if (!this.mixer || !this.activeAction) return 0;
    if (this.isPlaying && !this.activeAction.paused) {
      this.mixer.update(Math.min(deltaSeconds, 0.1));
    }
    return this.activeAction.time;
  }

  public getClips(): THREE.AnimationClip[] {
    return this.clips;
  }

  public getDuration(): number {
    if (this.activeIndex === null) return 0;
    return this.clipInfos[this.activeIndex]?.duration ?? 0;
  }

  public getCurrentTime(): number {
    return this.activeAction ? this.activeAction.time : 0;
  }

  public getState(): AnimationState {
    const activeClip =
      this.activeIndex !== null ? this.clips[this.activeIndex] ?? null : null;
    const trackGroups = activeClip
      ? analyzeClipTrackGroups(activeClip, this.mutedObjects)
      : [];

    return {
      clips: this.clipInfos,
      activeClipIndex: this.activeIndex,
      layeredClipIndices: Array.from(this.layeredIndices).sort((a, b) => a - b),
      trackGroups,
      soloObjectName: this.soloObjectName,
      isPlaying: this.isPlaying,
      speed: this.speed,
      loopMode: this.loopMode,
      currentTime: this.getCurrentTime(),
      duration: this.getDuration(),
    };
  }

  private rebuildClipInfos(): void {
    this.clipInfos = this.clips.map((clip, index) => ({
      index,
      name: clip.name?.trim() || `Clip_${index + 1}`,
      duration: Math.max(0, clip.duration),
      trackCount: clip.tracks.length,
      animatedObjectCount: analyzeClipTrackGroups(clip).length,
      estimatedFps: estimateClipFps(clip),
      isSplitGenerated: this.splitClipFlags.has(index),
    }));
  }

  private remountFilteredActiveClip(): void {
    if (!this.mixer || this.activeIndex === null) return;
    const currTime = this.getCurrentTime();
    const wasPlaying = this.isPlaying;
    this.stopActiveActionOnly();
    this.mountActiveClipAction(currTime, wasPlaying);
  }

  private mountActiveClipAction(startTime: number, shouldPlay: boolean): void {
    if (!this.mixer || this.activeIndex === null) return;
    const baseClip = this.clips[this.activeIndex];
    if (!baseClip) return;

    let clipToRun = baseClip;
    if (this.soloObjectName !== null || this.mutedObjects.size > 0) {
      const filteredTracks = baseClip.tracks.filter((track) => {
        const { targetName } = parseTrackTarget(track.name);
        if (this.soloObjectName !== null) {
          return targetName === this.soloObjectName;
        }
        return !this.mutedObjects.has(targetName);
      });
      clipToRun = new THREE.AnimationClip(
        `${baseClip.name}__filtered`,
        baseClip.duration,
        filteredTracks,
      );
      this.activeRuntimeClip = clipToRun;
    } else {
      this.activeRuntimeClip = null;
    }

    const action = this.mixer.clipAction(clipToRun);
    action.reset();
    action.setLoop(toThreeLoop(this.loopMode), Infinity);
    action.clampWhenFinished = true;
    action.timeScale = this.speed;
    action.time = clamp(startTime, 0, Math.max(baseClip.duration, 0));
    action.play();
    action.paused = !shouldPlay;

    this.activeAction = action;
    this.isPlaying = shouldPlay;
    this.mixer.update(0);
  }

  private stopActiveActionOnly(): void {
    if (this.activeAction) {
      this.activeAction.stop();
      if (this.mixer && this.activeRuntimeClip) {
        this.mixer.uncacheClip(this.activeRuntimeClip);
      }
      this.activeAction = null;
      this.activeRuntimeClip = null;
    }
  }

  private removeLayeredAction(index: number): void {
    const act = this.layeredActions.get(index);
    if (act) {
      act.stop();
      this.layeredActions.delete(index);
    }
    this.layeredIndices.delete(index);
  }

  public dispose(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
      this.mixer = null;
    }
    this.clips = [];
    this.splitClipFlags.clear();
    this.clipInfos = [];
    this.activeIndex = null;
    this.activeAction = null;
    this.activeRuntimeClip = null;
    this.layeredIndices.clear();
    this.layeredActions.clear();
    this.mutedObjects.clear();
    this.soloObjectName = null;
    this.isPlaying = false;
  }
}
