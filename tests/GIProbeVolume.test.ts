import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyLinearGradeToColor } from '@/engine/LightingManager';
import { GIProbeVolumeManager } from '@/engine/GIProbeVolumeManager';
import { INITIAL_LIGHTING } from '@/store/useLabStore';
import type { SceneLightInfo } from '@/types/lab';

function makeSunLight(overrides: Partial<SceneLightInfo> = {}): SceneLightInfo {
  return {
    uuid: 'sun-test',
    name: 'Sun_Key',
    kind: 'sun',
    enabled: true,
    color: '#ffddb0',
    kelvin: 4500,
    useKelvin: true,
    intensity: 3.5,
    position: [6, 8, 4],
    rotationDeg: [-45, 35, 0],
    castShadow: true,
    supportsShadow: true,
    shadowMapSize: 1024,
    shadowBias: -0.0004,
    shadowRadius: 3,
    shadowFrustum: 8,
    width: 3,
    height: 2,
    angleDeg: 35,
    penumbra: 0.35,
    distance: 20,
    decay: 2,
    ...overrides,
  };
}

describe('HDR / Environment Color Grading (applyLinearGradeToColor)', () => {
  it('desaturates fully to neutral linear luminance when saturation = 0', () => {
    const graded = applyLinearGradeToColor('#ff4422', 2.0, {
      saturation: 0,
      contrast: 1.0,
      tint: '#ffffff',
    });

    expect(graded.r).toBeGreaterThan(0);
    expect(graded.r).toBeCloseTo(graded.g, 4);
    expect(graded.g).toBeCloseTo(graded.b, 4);
  });

  it('applies warm color tint cleanly while preserving HDR highlights > 1.0', () => {
    const graded = applyLinearGradeToColor('#ffffff', 4.0, {
      saturation: 1.0,
      contrast: 1.0,
      tint: '#ff8040',
    });

    expect(graded.r).toBeGreaterThan(3.5);
    expect(graded.r).toBeGreaterThan(graded.g);
    expect(graded.g).toBeGreaterThan(graded.b);
  });

  it('increases highlight-to-shadow ratio when contrast > 1.0', () => {
    const brightBase = applyLinearGradeToColor('#ffffff', 2.0, {
      saturation: 1.0,
      contrast: 1.0,
      tint: '#ffffff',
    });
    const darkBase = applyLinearGradeToColor('#404040', 0.2, {
      saturation: 1.0,
      contrast: 1.0,
      tint: '#ffffff',
    });

    const brightHigh = applyLinearGradeToColor('#ffffff', 2.0, {
      saturation: 1.0,
      contrast: 1.5,
      tint: '#ffffff',
    });
    const darkHigh = applyLinearGradeToColor('#404040', 0.2, {
      saturation: 1.0,
      contrast: 1.5,
      tint: '#ffffff',
    });

    const ratioBase = brightBase.r / Math.max(darkBase.r, 1e-6);
    const ratioHigh = brightHigh.r / Math.max(darkHigh.r, 1e-6);
    expect(ratioHigh).toBeGreaterThan(ratioBase);
  });
});

describe('GIProbeVolumeManager', () => {
  it('auto-fits bounding box to target meshes and rebuilds probe lattice on density & margin changes', () => {
    const scene = new THREE.Scene();
    const mgr = new GIProbeVolumeManager(scene, null);

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 4, 2),
      new THREE.MeshStandardMaterial(),
    );
    mesh.position.set(1, 2, -1); // Bounds: X [0..2], Y [0..4], Z [-2..0]
    scene.add(mesh);

    const state = mgr.autoFitToTargets([mesh], 0.5);
    expect(state.active).toBe(true);
    expect(state.visible).toBe(true);
    expect(state.density).toEqual([3, 3, 3]);
    expect(state.probeCount).toBe(27);
    expect(state.isBaked).toBe(false);
    // X span = 2 + 2*0.5 = 3, Z span = 2 + 2*0.5 = 3, Y span = 4 + 0.5 - 0.06 floor lift = 4.44
    expect(state.boundsSize[0]).toBeCloseTo(3.0, 1);
    expect(state.boundsSize[1]).toBeCloseTo(4.44, 1);
    expect(state.boundsSize[2]).toBeCloseTo(3.0, 1);
    expect(state.boundsCenter[0]).toBeCloseTo(1.0, 1);
    expect(state.boundsCenter[2]).toBeCloseTo(-1.0, 1);

    const lowDensity = mgr.setDensity([2, 2, 2]);
    expect(lowDensity.probeCount).toBe(8);

    const highDensity = mgr.setDensity([6, 4, 5]);
    expect(highDensity.probeCount).toBe(120);

    // Safety cap keeps huge densities bounded <= 512 probes
    const capped = mgr.setDensity([12, 12, 12]);
    expect(capped.probeCount).toBeLessThanOrEqual(512);

    const hidden = mgr.setVisible(false);
    expect(hidden.visible).toBe(false);
    expect(mgr.visualGroup.visible).toBe(false);

    mgr.dispose();
  });

  it('increases multi-bounce indirect irradiance when Bounce Passes > 1', async () => {
    const scene = new THREE.Scene();
    const mgr = new GIProbeVolumeManager(scene, null);
    mgr.autoFitToTargets([], 0.35);
    mgr.setDensity([3, 3, 3]);
    const sun = makeSunLight({ intensity: 4.0 });

    mgr.setBounces(1);
    await mgr.bakeVolume({ lighting: { ...INITIAL_LIGHTING, preset: 'none' }, lights: [sun] });
    const singleBounce = mgr.sampleIrradiance(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0));

    mgr.setBounces(3);
    await mgr.bakeVolume({ lighting: { ...INITIAL_LIGHTING, preset: 'none' }, lights: [sun] });
    const multiBounce = mgr.sampleIrradiance(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0));

    expect(multiBounce.r + multiBounce.g + multiBounce.b).toBeGreaterThan(
      singleBounce.r + singleBounce.g + singleBounce.b,
    );
    mgr.dispose();
  });

  it('bakes spatially varying indirect GI from authored lights and exposes trilinear & 6-axis bounce sampling', async () => {
    const scene = new THREE.Scene();
    const mgr = new GIProbeVolumeManager(scene, null);

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 2.0, 0.8),
      new THREE.MeshStandardMaterial(),
    );
    cabinet.position.set(0, 1.0, 0);
    scene.add(cabinet);

    mgr.autoFitToTargets([cabinet], 0.35);

    const warmRightSun = makeSunLight({
      color: '#ffaa55',
      intensity: 4.5,
      position: [6, 5, 2],
    });
    const coolLeftArea = makeSunLight({
      uuid: 'area-left',
      name: 'Area_Cool',
      kind: 'area',
      color: '#66aaff',
      intensity: 6.0,
      position: [-4, 2, 0],
      width: 3,
      height: 2,
    });

    const { state } = await mgr.bakeVolume({
      lighting: { ...INITIAL_LIGHTING, preset: 'none' },
      lights: [warmRightSun, coolLeftArea],
    });

    expect(state.isBaked).toBe(true);
    expect(mgr.hasBakedProbes()).toBe(true);

    // Sample facing +X (toward warm sun) vs -X (toward cool area softbox)
    const samplePosX = mgr.sampleIrradiance(
      new THREE.Vector3(0.8, 1.2, 0),
      new THREE.Vector3(1, 0, 0),
    );
    const sampleNegX = mgr.sampleIrradiance(
      new THREE.Vector3(-0.8, 1.2, 0),
      new THREE.Vector3(-1, 0, 0),
    );

    expect(samplePosX.r + samplePosX.g + samplePosX.b).toBeGreaterThan(0.05);
    expect(sampleNegX.r + sampleNegX.g + sampleNegX.b).toBeGreaterThan(0.05);
    // Right side should be warmer (r > b), left side should be cooler (b > r)
    expect(samplePosX.r).toBeGreaterThan(samplePosX.b);
    expect(sampleNegX.b).toBeGreaterThan(sampleNegX.r);

    const summary = mgr.getDirectionalBounceSummary();
    expect(summary).not.toBeNull();
    expect(summary!.posX.r).toBeGreaterThan(summary!.posX.b);
    expect(summary!.negX.b).toBeGreaterThan(summary!.negX.r);

    const cleared = mgr.clear();
    expect(cleared.active).toBe(false);
    expect(cleared.probeCount).toBe(0);
    expect(cleared.isBaked).toBe(false);
    expect(mgr.getDirectionalBounceSummary()).toBeNull();

    mgr.dispose();
  });
});
