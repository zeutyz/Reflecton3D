import * as THREE from 'three';
import type { AnimationClipInfo, AnimationState, LoopMode } from '@/types/lab';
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

  // Snap close to standard animation frame rates
  const standards = [12, 15, 24, 25, 30, 48, 50, 60, 120];
  for (const std of standards) {
    if (Math.abs(rawFps - std) / std < 0.06) {
      return std;
    }
  }
  return Math.round(rawFps);
}

function toThreeLoop(mode: LoopMode): THREE.AnimationActionLoopStyles {
  if (mode === 'once') return THREE.LoopOnce;
  if (mode === 'pingpong') return THREE.LoopPingPong;
  return THREE.LoopRepeat;
}

export class AnimationManager {
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private clipInfos: AnimationClipInfo[] = [];
  private activeIndex: number | null = null;
  private activeAction: THREE.AnimationAction | null = null;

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
    this.mixer.addEventListener('finished', () => {
      if (this.loopMode === 'once') {
        this.isPlaying = false;
        this.onFinishedCallback?.();
      }
    });

    this.clips = clips;
    this.clipInfos = clips.map((clip, index) => ({
      index,
      name: clip.name?.trim() || `Clip_${index + 1}`,
      duration: Math.max(0, clip.duration),
      trackCount: clip.tracks.length,
      estimatedFps: estimateClipFps(clip),
    }));

    // Auto-select first clip (paused initially or ready to play — let's auto-play for immediate visual feedback!)
    this.selectClip(0, true);
    return this.getState();
  }

  public selectClip(index: number | null, autoPlay = true): AnimationState {
    if (!this.mixer) return this.getState();

    if (this.activeAction) {
      this.activeAction.stop();
      this.activeAction = null;
    }

    if (index === null || index < 0 || index >= this.clips.length) {
      this.activeIndex = null;
      this.isPlaying = false;
      return this.getState();
    }

    const clip = this.clips[index];
    const action = this.mixer.clipAction(clip);
    action.reset();
    action.setLoop(toThreeLoop(this.loopMode), Infinity);
    action.clampWhenFinished = true;
    action.timeScale = this.speed;
    action.play();
    action.paused = !autoPlay;

    this.activeIndex = index;
    this.activeAction = action;
    this.isPlaying = autoPlay;

    // Evaluate pose at frame 0 immediately
    this.mixer.update(0);
    return this.getState();
  }

  public play(): AnimationState {
    if (!this.mixer || !this.activeAction) {
      if (this.clips.length > 0) {
        return this.selectClip(0, true);
      }
      return this.getState();
    }

    // If finished in 'once' mode, restart from beginning
    const duration = this.getDuration();
    if (this.loopMode === 'once' && duration > 0 && this.activeAction.time >= duration - 0.001) {
      this.activeAction.reset();
      this.activeAction.setLoop(toThreeLoop(this.loopMode), Infinity);
      this.activeAction.clampWhenFinished = true;
    }

    this.activeAction.timeScale = this.speed;
    this.activeAction.paused = false;
    this.activeAction.play();
    this.isPlaying = true;
    return this.getState();
  }

  public pause(): AnimationState {
    if (this.activeAction) {
      this.activeAction.paused = true;
    }
    this.isPlaying = false;
    return this.getState();
  }

  public togglePlay(): AnimationState {
    return this.isPlaying ? this.pause() : this.play();
  }

  public stop(): AnimationState {
    if (this.activeAction && this.mixer) {
      this.activeAction.paused = true;
      this.activeAction.time = 0;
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
    return this.getState();
  }

  public setLoopMode(mode: LoopMode): AnimationState {
    this.loopMode = mode;
    if (this.activeAction) {
      this.activeAction.setLoop(toThreeLoop(mode), Infinity);
      this.activeAction.clampWhenFinished = true;
    }
    return this.getState();
  }

  public seek(seconds: number): AnimationState {
    if (!this.mixer || !this.activeAction) return this.getState();
    const duration = this.getDuration();
    const target = clamp(seconds, 0, Math.max(duration, 0));

    const wasPaused = this.activeAction.paused;
    this.activeAction.paused = false;
    this.activeAction.time = target;
    this.mixer.update(0);
    this.activeAction.paused = wasPaused;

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
    return {
      clips: this.clipInfos,
      activeClipIndex: this.activeIndex,
      isPlaying: this.isPlaying,
      speed: this.speed,
      loopMode: this.loopMode,
      currentTime: this.getCurrentTime(),
      duration: this.getDuration(),
    };
  }

  public dispose(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.mixer.getRoot());
      this.mixer = null;
    }
    this.clips = [];
    this.clipInfos = [];
    this.activeIndex = null;
    this.activeAction = null;
    this.isPlaying = false;
  }
}
