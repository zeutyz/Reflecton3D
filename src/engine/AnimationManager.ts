import * as THREE from 'three';
import type {
  AnimationClipInfo,
  AnimationPlaybackScope,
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

  const cleanNode = rawNode.split('/').pop() ?? rawNode;

  let channel = rawProp;
  if (rawProp === 'position') channel = 'Loc';
  else if (rawProp === 'quaternion' || rawProp === 'rotation') channel = 'Rot';
  else if (rawProp === 'scale') channel = 'Scale';
  else if (rawProp.startsWith('morphTarget')) channel = 'Morph';

  return { targetName: cleanNode, channel };
}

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

export function analyzeTracksList(
  tracks: THREE.KeyframeTrack[],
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

  for (const track of tracks) {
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

export function analyzeClipTrackGroups(
  clip: THREE.AnimationClip,
  mutedObjects: Set<string> = new Set(),
): AnimationTrackGroupInfo[] {
  return analyzeTracksList(clip.tracks, mutedObjects);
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

  private playbackScope: AnimationPlaybackScope = 'all';
  private activeIndex: number | null = null;

  // Currently mounted primary action(s) — in 'all' mode holds all source clips; in 'single' holds 1
  private primaryActions: THREE.AnimationAction[] = [];
  private runtimeTempClips: THREE.AnimationClip[] = [];

  // Multi-clip NLA layering (additional clips mixed in 'single' mode)
  private layeredIndices = new Set<number>();
  private layeredActions = new Map<number, THREE.AnimationAction>();

  // Per-object track filtering
  private mutedObjects = new Set<string>();
  private soloObjectName: string | null = null;

  // Unified master playhead clock (authoritative in both Master & Single modes)
  private playheadTime = 0;
  private pingPongDir = 1;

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
    this.clips = [...clips];
    this.rebuildClipInfos();

    // Default to Master Scene Timeline ("All Animations" like Blender), PAUSED at 0.00s!
    this.selectAllMaster(false);
    return this.getState();
  }

  /**
   * Blender-style Master Scene Timeline: all non-split source clips play synchronized
   * on a single unified timeline spanning max(clip.duration).
   */
  public selectAllMaster(autoPlay?: boolean): AnimationState {
    if (!this.mixer || this.clips.length === 0) return this.getState();

    const shouldPlay = autoPlay !== undefined ? autoPlay : this.isPlaying;
    this.clearAllMountedActions();
    this.mutedObjects.clear();
    this.soloObjectName = null;

    this.playbackScope = 'all';
    this.activeIndex = null;
    this.playheadTime = 0;
    this.pingPongDir = 1;

    this.mountCurrentScopeActions(0, shouldPlay);
    return this.getState();
  }

  public selectClip(index: number | null, autoPlay?: boolean): AnimationState {
    if (!this.mixer) return this.getState();

    if (index === null) {
      return this.selectAllMaster(autoPlay);
    }

    if (index < 0 || index >= this.clips.length) {
      return this.getState();
    }

    const shouldPlay = autoPlay !== undefined ? autoPlay : this.isPlaying;
    this.clearPrimaryActionsOnly();
    this.mutedObjects.clear();
    this.soloObjectName = null;

    this.playbackScope = 'single';
    this.activeIndex = index;
    this.playheadTime = 0;
    this.pingPongDir = 1;

    if (this.layeredIndices.has(index)) {
      this.removeLayeredAction(index);
    }

    this.mountCurrentScopeActions(0, shouldPlay);
    return this.getState();
  }

  public toggleLayeredClip(index: number): AnimationState {
    if (!this.mixer || index < 0 || index >= this.clips.length) {
      return this.getState();
    }

    // If currently in Master 'all' mode, switch to single mode on clip 0 (or selected) so layering makes sense
    if (this.playbackScope === 'all') {
      const baseIdx = index === 0 && this.clips.length > 1 ? 1 : 0;
      this.selectClip(baseIdx, this.isPlaying);
    }

    if (index === this.activeIndex) return this.getState();

    if (this.layeredIndices.has(index)) {
      this.removeLayeredAction(index);
    } else {
      const clip = this.clips[index];
      const action = this.mixer.clipAction(clip);
      action.reset();
      action.setLoop(toThreeLoop(this.loopMode), Infinity);
      action.clampWhenFinished = true;
      action.timeScale = this.speed;
      action.time = clip.duration > 0 ? this.playheadTime % clip.duration : 0;
      action.play();
      action.paused = !this.isPlaying;
      this.layeredIndices.add(index);
      this.layeredActions.set(index, action);
      this.mixer.update(0);
    }

    return this.getState();
  }

  public toggleMuteObject(targetName: string): AnimationState {
    if (this.clips.length === 0) return this.getState();
    if (this.soloObjectName === targetName) {
      this.soloObjectName = null;
    }
    if (this.mutedObjects.has(targetName)) {
      this.mutedObjects.delete(targetName);
    } else {
      this.mutedObjects.add(targetName);
    }
    this.remountFilteredScope();
    return this.getState();
  }

  public toggleSoloObject(targetName: string): AnimationState {
    if (this.clips.length === 0) return this.getState();
    if (this.soloObjectName === targetName) {
      this.soloObjectName = null;
    } else {
      this.soloObjectName = targetName;
      this.mutedObjects.delete(targetName);
    }
    this.remountFilteredScope();
    return this.getState();
  }

  /**
   * Splits a merged Blender Scene clip (or all source tracks in Master mode) into
   * standalone per-object AnimationClips.
   */
  public splitActiveClipByObject(trimToActiveWindow = true): {
    createdCount: number;
    state: AnimationState;
  } {
    if (!this.mixer || this.clips.length === 0) {
      return { createdCount: 0, state: this.getState() };
    }

    const sourceClips = this.getScopeSourceClips();
    const allTracks = sourceClips.flatMap((c) => c.tracks);
    const groups = analyzeTracksList(allTracks);
    if (groups.length <= 1) {
      return { createdCount: 0, state: this.getState() };
    }

    const tracksByObject = new Map<string, THREE.KeyframeTrack[]>();
    for (const track of allTracks) {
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
    if (!this.mixer || this.clips.length === 0) return this.getState();

    if (this.primaryActions.length === 0) {
      return this.selectAllMaster(true);
    }

    const duration = this.getDuration();
    if (this.loopMode === 'once' && duration > 0 && this.playheadTime >= duration - 0.001) {
      this.playheadTime = 0;
    }

    this.isPlaying = true;
    this.syncActionsToTime(this.playheadTime);
    return this.getState();
  }

  public pause(): AnimationState {
    this.isPlaying = false;
    this.setAllActionsPaused(true);
    return this.getState();
  }

  public togglePlay(): AnimationState {
    return this.isPlaying ? this.pause() : this.play();
  }

  public stop(): AnimationState {
    this.isPlaying = false;
    this.playheadTime = 0;
    this.pingPongDir = 1;
    this.syncActionsToTime(0);
    this.setAllActionsPaused(true);
    return this.getState();
  }

  public setSpeed(speed: number): AnimationState {
    this.speed = speed;
    return this.getState();
  }

  public setLoopMode(mode: LoopMode): AnimationState {
    this.loopMode = mode;
    this.pingPongDir = 1;
    return this.getState();
  }

  public seek(seconds: number): AnimationState {
    if (!this.mixer || this.primaryActions.length === 0) return this.getState();
    const duration = this.getDuration();
    this.playheadTime = clamp(seconds, 0, Math.max(duration, 0));
    this.syncActionsToTime(this.playheadTime);
    return this.getState();
  }

  public update(deltaSeconds: number): number {
    if (!this.mixer || this.primaryActions.length === 0) return 0;
    if (!this.isPlaying) return this.playheadTime;

    const duration = this.getDuration();
    if (duration <= 0) return 0;

    const dt = Math.min(deltaSeconds, 0.1) * this.speed;

    if (this.loopMode === 'repeat') {
      this.playheadTime = (this.playheadTime + dt) % duration;
    } else if (this.loopMode === 'pingpong') {
      this.playheadTime += dt * this.pingPongDir;
      if (this.playheadTime >= duration) {
        this.playheadTime = duration;
        this.pingPongDir = -1;
      } else if (this.playheadTime <= 0) {
        this.playheadTime = 0;
        this.pingPongDir = 1;
      }
    } else {
      // once
      this.playheadTime += dt;
      if (this.playheadTime >= duration) {
        this.playheadTime = duration;
        this.isPlaying = false;
        this.syncActionsToTime(this.playheadTime);
        this.setAllActionsPaused(true);
        this.onFinishedCallback?.();
        return this.playheadTime;
      }
    }

    this.syncActionsToTime(this.playheadTime);
    return this.playheadTime;
  }

  public getClips(): THREE.AnimationClip[] {
    return this.clips;
  }

  public getDuration(): number {
    if (this.clips.length === 0) return 0;
    if (this.playbackScope === 'all') {
      const sources = this.getScopeSourceClips();
      return sources.reduce((max, c) => Math.max(max, Math.max(0, c.duration)), 0);
    }
    if (this.activeIndex === null) return 0;
    return this.clipInfos[this.activeIndex]?.duration ?? 0;
  }

  public getCurrentTime(): number {
    return this.playheadTime;
  }

  public getState(): AnimationState {
    const scopeClips = this.getScopeSourceClips();
    const trackGroups =
      scopeClips.length > 0
        ? analyzeTracksList(
            scopeClips.flatMap((c) => c.tracks),
            this.mutedObjects,
          )
        : [];

    return {
      playbackScope: this.playbackScope,
      clips: this.clipInfos,
      activeClipIndex: this.activeIndex,
      layeredClipIndices: Array.from(this.layeredIndices).sort((a, b) => a - b),
      trackGroups,
      soloObjectName: this.soloObjectName,
      isPlaying: this.isPlaying,
      speed: this.speed,
      loopMode: this.loopMode,
      currentTime: this.playheadTime,
      duration: this.getDuration(),
    };
  }

  private getScopeSourceClips(): THREE.AnimationClip[] {
    if (this.clips.length === 0) return [];
    if (this.playbackScope === 'all') {
      // Run all original (non-split) clips together on the Master Timeline
      const originals = this.clips.filter((_, idx) => !this.splitClipFlags.has(idx));
      return originals.length > 0 ? originals : this.clips;
    }
    if (this.activeIndex !== null && this.clips[this.activeIndex]) {
      return [this.clips[this.activeIndex]];
    }
    return [];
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

  private remountFilteredScope(): void {
    if (!this.mixer) return;
    const currTime = this.playheadTime;
    const wasPlaying = this.isPlaying;
    this.clearPrimaryActionsOnly();
    this.mountCurrentScopeActions(currTime, wasPlaying);
  }

  private mountCurrentScopeActions(startTime: number, shouldPlay: boolean): void {
    if (!this.mixer) return;
    const sources = this.getScopeSourceClips();
    if (sources.length === 0) return;

    const filterActive = this.soloObjectName !== null || this.mutedObjects.size > 0;

    for (const baseClip of sources) {
      let clipToRun = baseClip;
      if (filterActive) {
        const filteredTracks = baseClip.tracks.filter((track) => {
          const { targetName } = parseTrackTarget(track.name);
          if (this.soloObjectName !== null) {
            return targetName === this.soloObjectName;
          }
          return !this.mutedObjects.has(targetName);
        });
        clipToRun = new THREE.AnimationClip(
          `${baseClip.name}__filtered_${this.runtimeTempClips.length}`,
          baseClip.duration,
          filteredTracks,
        );
        this.runtimeTempClips.push(clipToRun);
      }

      const action = this.mixer.clipAction(clipToRun);
      action.reset();
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      this.primaryActions.push(action);
    }

    this.isPlaying = shouldPlay;
    this.playheadTime = clamp(startTime, 0, Math.max(this.getDuration(), 0));
    this.syncActionsToTime(this.playheadTime);
    if (!shouldPlay) {
      this.setAllActionsPaused(true);
    }
  }

  private syncActionsToTime(t: number): void {
    if (!this.mixer) return;

    const applyTime = (act: THREE.AnimationAction) => {
      const clipDur = act.getClip().duration;
      act.paused = false;
      if (clipDur <= 0) {
        act.time = 0;
      } else if (this.playbackScope === 'all') {
        // In Master Timeline, shorter clips hold cleanly at their end (like Blender strips)
        act.time = Math.min(t, clipDur);
      } else {
        act.time = Math.min(t, clipDur);
      }
    };

    for (const act of this.primaryActions) applyTime(act);
    this.layeredActions.forEach((act) => {
      const clipDur = act.getClip().duration;
      act.paused = false;
      act.time = clipDur > 0 ? Math.min(t, clipDur) : 0;
    });

    this.mixer.update(0);
    this.setAllActionsPaused(true);
  }

  private setAllActionsPaused(paused: boolean): void {
    for (const act of this.primaryActions) act.paused = paused;
    this.layeredActions.forEach((act) => {
      act.paused = paused;
    });
  }

  private clearPrimaryActionsOnly(): void {
    for (const act of this.primaryActions) {
      act.stop();
    }
    this.primaryActions = [];
    if (this.mixer) {
      for (const tempClip of this.runtimeTempClips) {
        this.mixer.uncacheClip(tempClip);
      }
    }
    this.runtimeTempClips = [];
  }

  private clearAllMountedActions(): void {
    this.clearPrimaryActionsOnly();
    this.layeredActions.forEach((act) => act.stop());
    this.layeredActions.clear();
    this.layeredIndices.clear();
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
    this.playbackScope = 'all';
    this.activeIndex = null;
    this.primaryActions = [];
    this.runtimeTempClips = [];
    this.layeredIndices.clear();
    this.layeredActions.clear();
    this.mutedObjects.clear();
    this.soloObjectName = null;
    this.playheadTime = 0;
    this.pingPongDir = 1;
    this.isPlaying = false;
  }
}
