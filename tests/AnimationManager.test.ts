import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AnimationManager } from '@/engine/AnimationManager';

function createMergedBlenderScene() {
  const root = new THREE.Group();
  const door = new THREE.Object3D();
  door.name = 'Porta_01';
  const drawer1 = new THREE.Object3D();
  drawer1.name = 'Gaveta_01';
  const drawer2 = new THREE.Object3D();
  drawer2.name = 'Gaveta_02';
  root.add(door, drawer1, drawer2);

  // Simulates Blender's default "Always Sample Animations" + "Scene" export:
  // All 3 objects sampled 0..3s, each moving in its own 1-second window!
  const times = [0, 0.5, 1, 1.5, 2, 2.5, 3];
  const doorTrack = new THREE.VectorKeyframeTrack(
    'Porta_01.position',
    times,
    [0, 0, 0, 0.5, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0],
  );
  const drawer1Track = new THREE.VectorKeyframeTrack(
    'Gaveta_01.position',
    times,
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
  );
  const drawer2Track = new THREE.VectorKeyframeTrack(
    'Gaveta_02.position',
    times,
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 1],
  );

  const mergedClip = new THREE.AnimationClip('Animation', 3.0, [
    doorTrack,
    drawer1Track,
    drawer2Track,
  ]);

  return { root, mergedClip };
}

describe('AnimationManager (Paused Default, Dope Sheet & Blender Clip Splitter)', () => {
  it('starts PAUSED by default and accurately detects active motion windows per animated object', () => {
    const { root, mergedClip } = createMergedBlenderScene();
    const mgr = new AnimationManager();

    const state = mgr.load(root, [mergedClip]);
    expect(state.isPlaying).toBe(false);
    expect(state.currentTime).toBe(0);
    expect(state.clips).toHaveLength(1);
    expect(state.clips[0].animatedObjectCount).toBe(3);

    expect(state.trackGroups).toHaveLength(3);
    const porta = state.trackGroups.find((g) => g.targetName === 'Porta_01')!;
    const gav1 = state.trackGroups.find((g) => g.targetName === 'Gaveta_01')!;
    const gav2 = state.trackGroups.find((g) => g.targetName === 'Gaveta_02')!;

    expect(porta.startTime).toBeCloseTo(0);
    expect(porta.endTime).toBeCloseTo(1);
    expect(gav1.startTime).toBeCloseTo(1);
    expect(gav1.endTime).toBeCloseTo(2);
    expect(gav2.startTime).toBeCloseTo(2);
    expect(gav2.endTime).toBeCloseTo(3);

    mgr.dispose();
  });

  it('splits a merged Blender Scene clip into standalone trimmed clips and supports Solo/Mute & NLA layering', () => {
    const { root, mergedClip } = createMergedBlenderScene();
    const mgr = new AnimationManager();
    mgr.load(root, [mergedClip]);

    // Test Solo & Mute state transitions
    let s = mgr.toggleSoloObject('Gaveta_01');
    expect(s.soloObjectName).toBe('Gaveta_01');
    s = mgr.toggleMuteObject('Porta_01');
    expect(s.trackGroups.find((g) => g.targetName === 'Porta_01')?.muted).toBe(true);

    // Split merged clip into 3 standalone object clips trimmed to 0s
    const { createdCount, state } = mgr.splitActiveClipByObject(true);
    expect(createdCount).toBe(3);
    expect(state.clips).toHaveLength(4); // 1 original + 3 split clips

    const splitGav1 = state.clips.find((c) => c.name === 'Gaveta_01')!;
    expect(splitGav1.isSplitGenerated).toBe(true);
    expect(splitGav1.duration).toBeCloseTo(1.0, 2);

    // Selecting a split clip while paused keeps playback paused
    const selected = mgr.selectClip(splitGav1.index);
    expect(selected.isPlaying).toBe(false);
    expect(selected.activeClipIndex).toBe(splitGav1.index);

    // Layer another clip simultaneously (NLA mix)
    const splitGav2 = state.clips.find((c) => c.name === 'Gaveta_02')!;
    const layered = mgr.toggleLayeredClip(splitGav2.index);
    expect(layered.layeredClipIndices).toContain(splitGav2.index);

    mgr.dispose();
  });
});
