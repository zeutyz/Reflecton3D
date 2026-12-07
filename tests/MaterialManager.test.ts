import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MaterialManager } from '@/engine/MaterialManager';

function createSampleScene() {
  const root = new THREE.Group();

  const stdMat = new THREE.MeshStandardMaterial({
    name: 'Anodized_Metal',
    color: new THREE.Color('#808080'),
    metalness: 0.8,
    roughness: 0.25,
    emissive: new THREE.Color('#000000'),
    opacity: 1,
  });

  const physMat = new THREE.MeshPhysicalMaterial({
    name: 'Optical_Glass',
    color: new THREE.Color('#ffffff'),
    metalness: 0,
    roughness: 0.05,
    transmission: 0.9,
    ior: 1.52,
    thickness: 1.2,
    clearcoat: 0.8,
    clearcoatRoughness: 0.05,
  });

  const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), stdMat);
  meshA.name = 'Chassis';
  const meshB = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16), physMat);
  meshB.name = 'GlassOrb';

  root.add(meshA, meshB);
  return { root, meshA, meshB, stdMat, physMat };
}

describe('MaterialManager', () => {
  it('indexes standard and physical materials with immutable original snapshots', () => {
    const { root, stdMat, physMat } = createSampleScene();
    const manager = new MaterialManager();
    const infos = manager.indexAsset(root);

    expect(infos).toHaveLength(2);
    const stdInfo = infos.find((m) => m.uuid === stdMat.uuid)!;
    const physInfo = infos.find((m) => m.uuid === physMat.uuid)!;

    expect(stdInfo.isPhysical).toBe(false);
    expect(stdInfo.values.metalness).toBeCloseTo(0.8);
    expect(stdInfo.modifiedKeys).toEqual([]);

    expect(physInfo.isPhysical).toBe(true);
    expect(physInfo.values.transmission).toBeCloseTo(0.9);
    expect(physInfo.values.ior).toBeCloseTo(1.52);
  });

  it('applies non-destructive edits, syncs opacity transparency, and toggles Compare Original', () => {
    const { root, stdMat } = createSampleScene();
    const manager = new MaterialManager();
    manager.indexAsset(root);

    manager.updateProperty(stdMat.uuid, 'roughness', 0.65);
    manager.updateProperty(stdMat.uuid, 'opacity', 0.4);
    manager.updateProperty(stdMat.uuid, 'baseColor', '#ff0000');

    expect(stdMat.roughness).toBeCloseTo(0.65);
    expect(stdMat.opacity).toBeCloseTo(0.4);
    expect(stdMat.transparent).toBe(true);
    expect(`#${stdMat.color.getHexString()}`).toBe('#ff0000');

    const diff = manager.getMaterialDiff();
    expect(diff).toHaveLength(1);
    expect(diff[0].changes).toHaveProperty('roughness');
    expect(diff[0].changes).toHaveProperty('opacity');
    expect(diff[0].changes).toHaveProperty('baseColor');

    // Toggle Compare Original ON -> live material temporarily reverts to original GLB values
    manager.setCompareOriginal(true);
    expect(stdMat.roughness).toBeCloseTo(0.25);
    expect(stdMat.opacity).toBeCloseTo(1);
    expect(stdMat.transparent).toBe(false);
    expect(`#${stdMat.color.getHexString()}`).toBe('#808080');

    // Toggle Compare Original OFF -> user edits immediately restored
    manager.setCompareOriginal(false);
    expect(stdMat.roughness).toBeCloseTo(0.65);
    expect(stdMat.opacity).toBeCloseTo(0.4);
    expect(`#${stdMat.color.getHexString()}`).toBe('#ff0000');
  });

  it('upgrades MeshStandardMaterial to MeshPhysicalMaterial and cleanly reverts on resetMaterial', () => {
    const { root, meshA, stdMat } = createSampleScene();
    const manager = new MaterialManager();
    manager.indexAsset(root);

    const { materials, newMaterialUuid } = manager.upgradeToPhysical(stdMat.uuid);
    const upgraded = materials.find((m) => m.uuid === newMaterialUuid)!;

    expect(upgraded.isPhysical).toBe(true);
    expect(upgraded.wasUpgradedToPhysical).toBe(true);
    expect((meshA.material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial).toBe(true);

    manager.updateProperty(newMaterialUuid, 'transmission', 0.75);
    expect((meshA.material as THREE.MeshPhysicalMaterial).transmission).toBeCloseTo(0.75);

    // Resetting the material restores the original MeshStandardMaterial instance
    const reset = manager.resetMaterial(newMaterialUuid);
    expect(reset.activeMaterialUuid).toBe(stdMat.uuid);
    expect(meshA.material).toBe(stdMat);
    expect(manager.getMaterialDiff()).toHaveLength(0);
  });

  it('creates new materials, assigns in Object Mode, and applies Diamond Dispersion optical preset', () => {
    const { root, meshA } = createSampleScene();
    const manager = new MaterialManager();
    manager.indexAsset(root);

    const created = manager.createMaterialFromPreset('diamond-prism');
    const diamondInfo = created.materials.find((m) => m.uuid === created.newMaterialUuid)!;
    expect(diamondInfo.isPhysical).toBe(true);
    expect(diamondInfo.values.dispersion).toBeGreaterThan(2.5);
    expect(diamondInfo.values.ior).toBeCloseTo(2.333, 2);
    expect(diamondInfo.values.transmission).toBeCloseTo(1.0);

    // Assign newly created preset material to meshA in Object Mode
    manager.assignMaterialToMesh(meshA, created.newMaterialUuid);
    const assigned = meshA.material as THREE.MeshPhysicalMaterial;
    expect(assigned.isMeshPhysicalMaterial).toBe(true);
    expect(assigned.dispersion).toBeGreaterThan(2.5);

    // Update sheen, iridescence, anisotropy, and doubleSided thin glass
    manager.updateProperty(created.newMaterialUuid, 'sheen', 0.6);
    manager.updateProperty(created.newMaterialUuid, 'iridescence', 0.85);
    manager.updateProperty(created.newMaterialUuid, 'anisotropy', 0.7);
    manager.updateProperty(created.newMaterialUuid, 'doubleSided', true);

    expect(assigned.sheen).toBeCloseTo(0.6);
    expect(assigned.iridescence).toBeCloseTo(0.85);
    expect(assigned.anisotropy).toBeCloseTo(0.7);
    expect(assigned.side).toBe(THREE.DoubleSide);
  });
});
