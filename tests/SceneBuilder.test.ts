import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SceneBuilderManager } from '@/engine/SceneBuilderManager';
import { LIGHTING_PRESETS } from '@/engine/LightingManager';
import { kelvinToHex } from '@/utils/kelvin';

describe('Kelvin Color Temperature & SceneBuilderManager', () => {
  it('converts physical Kelvin temperatures accurately across warm, neutral, and cool daylight', () => {
    const warm = new THREE.Color(kelvinToHex(2700));
    const neutral = new THREE.Color(kelvinToHex(6500));
    const cool = new THREE.Color(kelvinToHex(10000));

    // 2700K tungsten must be strongly warm (R > G > B)
    expect(warm.r).toBeGreaterThan(warm.g);
    expect(warm.g).toBeGreaterThan(warm.b);

    // 6500K D65 daylight must be nearly pure white
    expect(neutral.r).toBeGreaterThan(0.95);
    expect(neutral.g).toBeGreaterThan(0.95);
    expect(neutral.b).toBeGreaterThan(0.92);

    // 10000K overcast sky must shift cool blue (B > R)
    expect(cool.b).toBeGreaterThan(cool.r);
  });

  it('creates Sun, Area Softbox, Spot, and Point lights with game-engine Cast Shadow defaults and Kelvin updates', () => {
    const scene = new THREE.Scene();
    const builder = new SceneBuilderManager(scene);

    const sun = builder.addLight('sun');
    const area = builder.addLight('area');
    const spot = builder.addLight('spot');
    const point = builder.addLight('point');

    // Shadow-capable lights default to castShadow = true (game-engine style)
    expect(sun.castShadow).toBe(true);
    expect(spot.castShadow).toBe(true);
    expect(point.castShadow).toBe(true);
    // RectAreaLight does not cast native shadow maps in WebGL
    expect(area.castShadow).toBe(false);

    // Update Sun light Kelvin, intensity, shadow frustum, and toggle castShadow off
    const updatedSun = builder.updateLight(sun.uuid, {
      kelvin: 3200,
      intensity: 4.5,
      castShadow: false,
      shadowMapSize: 2048,
      shadowFrustum: 12,
    });
    expect(updatedSun).not.toBeNull();
    expect(updatedSun!.kelvin).toBe(3200);
    expect(updatedSun!.color).toBe(kelvinToHex(3200));
    expect(updatedSun!.intensity).toBe(4.5);
    expect(updatedSun!.castShadow).toBe(false);
    expect(updatedSun!.shadowMapSize).toBe(2048);
    expect(updatedSun!.shadowFrustum).toBe(12);

    // Update Area light size
    const updatedArea = builder.updateLight(area.uuid, { width: 5.5, height: 3.0 });
    expect(updatedArea!.width).toBe(5.5);
    expect(updatedArea!.height).toBe(3.0);

    // Duplicate & Delete
    const dup = builder.duplicateObject(spot.uuid);
    expect(dup).not.toBeNull();
    expect(dup!.kind).toBe('light');
    expect(builder.getLightInfos()).toHaveLength(5);

    expect(builder.removeObject(dup!.uuid)).toBe(true);
    expect(builder.getLightInfos()).toHaveLength(4);

    builder.dispose();
  });

  it('adds studio staging primitives and round-trips lights + primitives via importSceneElements', () => {
    const scene = new THREE.Scene();
    const builder = new SceneBuilderManager(scene);

    const { info: floor } = builder.addPrimitive('studio-floor');
    const { info: cyc, mesh: cycMesh } = builder.addPrimitive('cyclorama');
    const { info: ped } = builder.addPrimitive('pedestal');
    const { info: cube } = builder.addPrimitive('cube');

    // Verify Cyclorama normals face UP (+Y) on the floor and FORWARD (+Z) on the back wall
    const normAttr = cycMesh.geometry.getAttribute('normal');
    expect(normAttr.getY(0)).toBeGreaterThan(0.9);
    expect(normAttr.getZ(normAttr.count - 1)).toBeGreaterThan(0.9);

    expect(floor.receiveShadow).toBe(true);
    expect(floor.castShadow).toBe(false);
    expect(cyc.receiveShadow).toBe(true);
    expect(ped.castShadow).toBe(true);
    expect(cube.castShadow).toBe(true);

    const sun = builder.addLight('sun', { kelvin: 4500, intensity: 3.2 });
    const exportedLights = builder.getLightInfos();
    const exportedPrimitives = builder.getPrimitiveInfos();

    expect(exportedLights).toHaveLength(1);
    expect(exportedPrimitives).toHaveLength(4);

    // Import into a brand-new SceneBuilderManager and verify full round-trip parity
    const scene2 = new THREE.Scene();
    const builder2 = new SceneBuilderManager(scene2);
    builder2.importSceneElements(exportedLights, exportedPrimitives);

    expect(builder2.getLightInfos()).toHaveLength(1);
    expect(builder2.getLightInfos()[0].kelvin).toBe(4500);
    expect(builder2.getLightInfos()[0].intensity).toBe(3.2);
    expect(builder2.getLightInfos()[0].name).toBe(sun.name);
    expect(builder2.getPrimitiveInfos().map((p) => p.kind)).toEqual([
      'studio-floor',
      'cyclorama',
      'pedestal',
      'cube',
    ]);

    builder.dispose();
    builder2.dispose();
  });

  it('supports Studio Bounce Reflector card and None (Manual) lighting preset with zero hidden fill', () => {
    const nonePreset = LIGHTING_PRESETS['none'];
    expect(nonePreset.keyIntensity).toBe(0);
    expect(nonePreset.fillIntensity).toBe(0);
    expect(nonePreset.rimIntensity).toBe(0);
    expect(nonePreset.hemiIntensity).toBe(0);

    const scene = new THREE.Scene();
    const builder = new SceneBuilderManager(scene);
    const { info: bounce, mesh: bounceMesh } = builder.addPrimitive('bounce-card');

    expect(bounce.kind).toBe('bounce-card');
    expect(bounce.castShadow).toBe(false);
    expect((bounceMesh.material as THREE.MeshStandardMaterial).side).toBe(THREE.DoubleSide);
    expect((bounceMesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0);

    builder.dispose();
  });
});
