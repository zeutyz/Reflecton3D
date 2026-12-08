import * as THREE from 'three';
import type {
  MaterialDiffEntry,
  MaterialEditableValues,
  MaterialInfo,
} from '@/types/lab';
import { isOpticalOrTransparentMaterial } from './MaterialClassifier';
import { getMaterialPresetById } from './MaterialPresets';

interface TrackedMaterial {
  material: THREE.Material;
  originalMaterial: THREE.Material;
  meshes: Set<THREE.Mesh>;
  originalValues: MaterialEditableValues;
  currentValues: MaterialEditableValues;
  originalTransparent: boolean;
  originalDepthWrite: boolean;
  wasUpgradedToPhysical: boolean;
}

function colorToHex(color: THREE.Color | undefined, fallback = '#ffffff'): string {
  if (!color) return fallback;
  return `#${color.getHexString()}`;
}

function extractEditableValues(mat: THREE.Material): MaterialEditableValues {
  const std = mat as THREE.MeshStandardMaterial;
  const phys = mat as THREE.MeshPhysicalMaterial;
  const isPhys = Boolean((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial);

  const rawAttDist =
    isPhys && typeof phys.attenuationDistance === 'number' && Number.isFinite(phys.attenuationDistance)
      ? Math.min(10, Math.max(0.05, phys.attenuationDistance))
      : 10;

  return {
    baseColor: colorToHex(std.color, '#ffffff'),
    metalness: typeof std.metalness === 'number' ? std.metalness : 0,
    roughness: typeof std.roughness === 'number' ? std.roughness : 0.5,
    normalScale: std.normalScale ? std.normalScale.x : 1,
    emissive: colorToHex(std.emissive, '#000000'),
    emissiveIntensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : 1,
    opacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
    envMapIntensity: typeof std.envMapIntensity === 'number' ? std.envMapIntensity : 1,
    doubleSided: mat.side === THREE.DoubleSide,
    transmission: isPhys && typeof phys.transmission === 'number' ? phys.transmission : 0,
    ior: isPhys && typeof phys.ior === 'number' ? phys.ior : 1.5,
    thickness: isPhys && typeof phys.thickness === 'number' ? phys.thickness : 0,
    attenuationColor: isPhys ? colorToHex(phys.attenuationColor, '#ffffff') : '#ffffff',
    attenuationDistance: rawAttDist,
    dispersion: isPhys && typeof phys.dispersion === 'number' ? phys.dispersion : 0,
    specularIntensity:
      isPhys && typeof phys.specularIntensity === 'number' ? phys.specularIntensity : 1,
    specularColor: isPhys ? colorToHex(phys.specularColor, '#ffffff') : '#ffffff',
    reflectivity: isPhys && typeof phys.reflectivity === 'number' ? phys.reflectivity : 0.5,
    clearcoat: isPhys && typeof phys.clearcoat === 'number' ? phys.clearcoat : 0,
    clearcoatRoughness:
      isPhys && typeof phys.clearcoatRoughness === 'number' ? phys.clearcoatRoughness : 0,
    sheen: isPhys && typeof phys.sheen === 'number' ? phys.sheen : 0,
    sheenRoughness: isPhys && typeof phys.sheenRoughness === 'number' ? phys.sheenRoughness : 1,
    sheenColor: isPhys ? colorToHex(phys.sheenColor, '#ffffff') : '#ffffff',
    iridescence: isPhys && typeof phys.iridescence === 'number' ? phys.iridescence : 0,
    iridescenceIOR: isPhys && typeof phys.iridescenceIOR === 'number' ? phys.iridescenceIOR : 1.3,
    iridescenceThickness:
      isPhys && Array.isArray(phys.iridescenceThicknessRange)
        ? phys.iridescenceThicknessRange[1]
        : 400,
    anisotropy: isPhys && typeof phys.anisotropy === 'number' ? phys.anisotropy : 0,
    anisotropyRotation:
      isPhys && typeof phys.anisotropyRotation === 'number' ? phys.anisotropyRotation : 0,
  };
}

function valuesDiffer(
  a: string | number | boolean,
  b: string | number | boolean,
): boolean {
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    return a !== b;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) > 0.001;
  }
  return String(a).toLowerCase() !== String(b).toLowerCase();
}

export class MaterialManager {
  private tracked = new Map<string, TrackedMaterial>();
  private comparingOriginal = false;

  public indexAsset(root: THREE.Object3D | null): MaterialInfo[] {
    this.tracked.clear();
    this.comparingOriginal = false;

    if (!root) return [];

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

      for (const mat of mats) {
        const existing = this.tracked.get(mat.uuid);
        if (existing) {
          existing.meshes.add(mesh);
          continue;
        }
        const snapshot = extractEditableValues(mat);
        this.tracked.set(mat.uuid, {
          material: mat,
          originalMaterial: mat,
          meshes: new Set([mesh]),
          originalValues: { ...snapshot },
          currentValues: { ...snapshot },
          originalTransparent: mat.transparent,
          originalDepthWrite: mat.depthWrite,
          wasUpgradedToPhysical: false,
        });
      }
    });

    return this.getMaterialInfos();
  }

  public getThreeMaterial(materialUuid: string): THREE.Material | null {
    return this.tracked.get(materialUuid)?.material ?? null;
  }

  public createNewMaterial(name?: string): {
    materials: MaterialInfo[];
    newMaterialUuid: string;
  } {
    const index = this.tracked.size + 1;
    const mat = new THREE.MeshPhysicalMaterial({
      name: name?.trim() || `Material_${String(index).padStart(2, '0')}`,
      color: new THREE.Color('#c8d0dc'),
      metalness: 0.1,
      roughness: 0.35,
      ior: 1.5,
      transmission: 0,
      thickness: 0.5,
      clearcoat: 0,
      clearcoatRoughness: 0.1,
    });

    const snapshot = extractEditableValues(mat);
    this.tracked.set(mat.uuid, {
      material: mat,
      originalMaterial: mat,
      meshes: new Set(),
      originalValues: { ...snapshot },
      currentValues: { ...snapshot },
      originalTransparent: mat.transparent,
      originalDepthWrite: mat.depthWrite,
      wasUpgradedToPhysical: false,
    });

    return { materials: this.getMaterialInfos(), newMaterialUuid: mat.uuid };
  }

  public createMaterialFromPreset(presetId: string): {
    materials: MaterialInfo[];
    newMaterialUuid: string;
  } {
    const preset = getMaterialPresetById(presetId);
    const created = this.createNewMaterial(preset?.name);
    if (!preset) return created;
    const applied = this.applyPreset(created.newMaterialUuid, presetId);
    return { materials: applied.materials, newMaterialUuid: applied.activeMaterialUuid };
  }

  public applyPreset(
    materialUuid: string,
    presetId: string,
  ): { materials: MaterialInfo[]; activeMaterialUuid: string } {
    const preset = getMaterialPresetById(presetId);
    if (!preset) {
      return { materials: this.getMaterialInfos(), activeMaterialUuid: materialUuid };
    }

    let targetUuid = materialUuid;
    const entry = this.tracked.get(targetUuid);
    if (!entry) {
      return { materials: this.getMaterialInfos(), activeMaterialUuid: targetUuid };
    }

    if (
      preset.requiresPhysical &&
      !(entry.material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial
    ) {
      const upgraded = this.upgradeToPhysical(targetUuid);
      targetUuid = upgraded.newMaterialUuid;
    }

    const activeEntry = this.tracked.get(targetUuid);
    if (!activeEntry) {
      return { materials: this.getMaterialInfos(), activeMaterialUuid: targetUuid };
    }

    activeEntry.currentValues = {
      ...activeEntry.currentValues,
      ...preset.values,
    };

    if (this.comparingOriginal) {
      this.setCompareOriginal(false);
    } else {
      this.applyValuesToMaterial(activeEntry, activeEntry.currentValues);
    }

    return { materials: this.getMaterialInfos(), activeMaterialUuid: targetUuid };
  }

  public assignMaterialToMesh(mesh: THREE.Mesh, materialUuid: string): MaterialInfo[] {
    const entry = this.tracked.get(materialUuid);
    if (!entry) return this.getMaterialInfos();

    // Remove mesh from previous material entries
    this.tracked.forEach((other) => {
      other.meshes.delete(mesh);
    });

    // Clear multi-material groups when assigning a single material to the whole object in Object Mode
    if (mesh.geometry && mesh.geometry.groups.length > 0) {
      mesh.geometry.clearGroups();
    }

    mesh.material = entry.material;
    entry.meshes.add(mesh);
    return this.getMaterialInfos();
  }

  public syncMeshReferences(root: THREE.Object3D | null): MaterialInfo[] {
    this.tracked.forEach((entry) => entry.meshes.clear());
    if (root) {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const existing = this.tracked.get(mat.uuid);
          if (existing) {
            existing.meshes.add(mesh);
          } else {
            const snapshot = extractEditableValues(mat);
            this.tracked.set(mat.uuid, {
              material: mat,
              originalMaterial: mat,
              meshes: new Set([mesh]),
              originalValues: { ...snapshot },
              currentValues: { ...snapshot },
              originalTransparent: mat.transparent,
              originalDepthWrite: mat.depthWrite,
              wasUpgradedToPhysical: false,
            });
          }
        }
      });
    }
    return this.getMaterialInfos();
  }

  public pruneMaterials(uuids: Iterable<string>): MaterialInfo[] {
    for (const uuid of uuids) {
      this.tracked.delete(uuid);
    }
    return this.getMaterialInfos();
  }

  public pruneOrphanedBakedMaterials(): MaterialInfo[] {
    for (const [uuid, entry] of Array.from(this.tracked.entries())) {
      if (entry.material.userData?.__reflectonBaked && entry.meshes.size === 0) {
        this.tracked.delete(uuid);
      }
    }
    return this.getMaterialInfos();
  }

  public getMaterialInfos(): MaterialInfo[] {
    const result: MaterialInfo[] = [];

    this.tracked.forEach((entry, uuid) => {
      const mat = entry.material;
      const std = mat as THREE.MeshStandardMaterial;
      const isPhysical = Boolean((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial);
      const isBaked = Boolean(mat.userData?.__reflectonBaked);
      const isGlass = isOpticalOrTransparentMaterial(mat);

      const modifiedKeys = (
        Object.keys(entry.currentValues) as (keyof MaterialEditableValues)[]
      ).filter((key) => valuesDiffer(entry.currentValues[key], entry.originalValues[key]));

      result.push({
        uuid,
        name: mat.name?.trim() || `${mat.type}_${mat.id}`,
        type: mat.type,
        isPhysical,
        isBaked,
        isGlass,
        wasUpgradedToPhysical: entry.wasUpgradedToPhysical,
        hasNormalMap: Boolean(std.normalMap),
        hasColorMap: Boolean(std.map),
        hasRoughnessMap: Boolean(std.roughnessMap),
        hasMetalnessMap: Boolean(std.metalnessMap),
        hasEmissiveMap: Boolean(std.emissiveMap),
        meshUuids: Array.from(entry.meshes).map((m) => m.uuid),
        values: { ...entry.currentValues },
        originalValues: { ...entry.originalValues },
        modifiedKeys,
      });
    });

    return result;
  }

  public getModifiedMaterialUuids(): Set<string> {
    const set = new Set<string>();
    this.tracked.forEach((entry, uuid) => {
      const hasDiff = (
        Object.keys(entry.currentValues) as (keyof MaterialEditableValues)[]
      ).some((k) => valuesDiffer(entry.currentValues[k], entry.originalValues[k]));
      if (hasDiff || entry.wasUpgradedToPhysical) {
        set.add(uuid);
      }
    });
    return set;
  }

  public updateProperty<K extends keyof MaterialEditableValues>(
    materialUuid: string,
    key: K,
    value: MaterialEditableValues[K],
  ): MaterialInfo[] {
    const entry = this.tracked.get(materialUuid);
    if (!entry) return this.getMaterialInfos();

    entry.currentValues[key] = value;

    // Auto-exit Compare Original mode when the user actively edits a material
    if (this.comparingOriginal) {
      this.setCompareOriginal(false);
    } else {
      this.applyValuesToMaterial(entry, entry.currentValues);
    }

    return this.getMaterialInfos();
  }

  public upgradeToPhysical(materialUuid: string): {
    materials: MaterialInfo[];
    newMaterialUuid: string;
  } {
    const entry = this.tracked.get(materialUuid);
    if (!entry) {
      return { materials: this.getMaterialInfos(), newMaterialUuid: materialUuid };
    }
    if ((entry.material as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      return { materials: this.getMaterialInfos(), newMaterialUuid: materialUuid };
    }

    const std = entry.material as THREE.MeshStandardMaterial;
    const physical = new THREE.MeshPhysicalMaterial({
      name: std.name,
      color: std.color ? std.color.clone() : new THREE.Color('#ffffff'),
      map: std.map ?? null,
      metalness: typeof std.metalness === 'number' ? std.metalness : 0,
      metalnessMap: std.metalnessMap ?? null,
      roughness: typeof std.roughness === 'number' ? std.roughness : 0.5,
      roughnessMap: std.roughnessMap ?? null,
      normalMap: std.normalMap ?? null,
      normalScale: std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1, 1),
      aoMap: std.aoMap ?? null,
      aoMapIntensity: std.aoMapIntensity ?? 1,
      emissive: std.emissive ? std.emissive.clone() : new THREE.Color('#000000'),
      emissiveMap: std.emissiveMap ?? null,
      emissiveIntensity: std.emissiveIntensity ?? 1,
      alphaMap: std.alphaMap ?? null,
      opacity: std.opacity,
      transparent: std.transparent,
      side: std.side,
      depthWrite: std.depthWrite,
      transmission: 0,
      ior: 1.5,
      thickness: 0.5,
      clearcoat: 0,
      clearcoatRoughness: 0.1,
    });

    // Replace references on all meshes that used this material
    entry.meshes.forEach((mesh) => {
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => (m === entry.material ? physical : m));
      } else if (mesh.material === entry.material) {
        mesh.material = physical;
      }
    });

    // Keep tracking under the new UUID so SelectionManager & Outliner stay synced
    this.tracked.delete(materialUuid);
    entry.material = physical;
    entry.wasUpgradedToPhysical = true;
    entry.currentValues.thickness = 0.5;
    entry.currentValues.clearcoatRoughness = 0.1;
    this.tracked.set(physical.uuid, entry);

    if (!this.comparingOriginal) {
      this.applyValuesToMaterial(entry, entry.currentValues);
    }

    return { materials: this.getMaterialInfos(), newMaterialUuid: physical.uuid };
  }

  public resetProperty(materialUuid: string, key: keyof MaterialEditableValues): MaterialInfo[] {
    const entry = this.tracked.get(materialUuid);
    if (!entry) return this.getMaterialInfos();

    entry.currentValues = {
      ...entry.currentValues,
      [key]: entry.originalValues[key],
    };

    if (!this.comparingOriginal) {
      this.applyValuesToMaterial(entry, entry.currentValues);
    }

    return this.getMaterialInfos();
  }

  public resetMaterial(materialUuid: string): {
    materials: MaterialInfo[];
    activeMaterialUuid: string;
  } {
    const entry = this.tracked.get(materialUuid);
    if (!entry) {
      return { materials: this.getMaterialInfos(), activeMaterialUuid: materialUuid };
    }

    let nextUuid = materialUuid;
    if (entry.wasUpgradedToPhysical && entry.material !== entry.originalMaterial) {
      const upgraded = entry.material;
      entry.meshes.forEach((mesh) => {
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => (m === upgraded ? entry.originalMaterial : m));
        } else if (mesh.material === upgraded) {
          mesh.material = entry.originalMaterial;
        }
      });
      upgraded.dispose();
      this.tracked.delete(materialUuid);
      entry.material = entry.originalMaterial;
      entry.wasUpgradedToPhysical = false;
      nextUuid = entry.originalMaterial.uuid;
      this.tracked.set(nextUuid, entry);
    }

    entry.currentValues = { ...entry.originalValues };
    this.applyValuesToMaterial(entry, entry.originalValues, true);

    return { materials: this.getMaterialInfos(), activeMaterialUuid: nextUuid };
  }

  public resetAllMaterials(): MaterialInfo[] {
    const uuids = Array.from(this.tracked.keys());
    for (const uuid of uuids) {
      this.resetMaterial(uuid);
    }
    this.comparingOriginal = false;
    return this.getMaterialInfos();
  }

  public setCompareOriginal(compare: boolean): boolean {
    if (this.comparingOriginal === compare) return this.comparingOriginal;
    this.comparingOriginal = compare;

    this.tracked.forEach((entry) => {
      if (compare) {
        this.applyValuesToMaterial(entry, entry.originalValues, true);
      } else {
        this.applyValuesToMaterial(entry, entry.currentValues, false);
      }
    });

    return this.comparingOriginal;
  }

  public isComparingOriginal(): boolean {
    return this.comparingOriginal;
  }

  public getMaterialDiff(): MaterialDiffEntry[] {
    const diffs: MaterialDiffEntry[] = [];

    this.tracked.forEach((entry) => {
      const changes: Record<
        string,
        { original: string | number | boolean; current: string | number | boolean }
      > = {};
      for (const key of Object.keys(entry.currentValues) as (keyof MaterialEditableValues)[]) {
        const orig = entry.originalValues[key];
        const curr = entry.currentValues[key];
        if (valuesDiffer(curr, orig)) {
          changes[key] = { original: orig, current: curr };
        }
      }

      if (Object.keys(changes).length > 0 || entry.wasUpgradedToPhysical) {
        diffs.push({
          materialName: entry.material.name || entry.material.uuid,
          materialType: entry.material.type,
          upgradedToPhysical: entry.wasUpgradedToPhysical,
          changes,
        });
      }
    });

    return diffs;
  }

  private applyValuesToMaterial(
    entry: TrackedMaterial,
    values: MaterialEditableValues,
    restoringOriginalFlags = false,
  ): void {
    const mat = entry.material;
    const std = mat as THREE.MeshStandardMaterial;
    const phys = mat as THREE.MeshPhysicalMaterial;

    if (std.color) std.color.set(values.baseColor);
    if (typeof std.metalness === 'number') std.metalness = values.metalness;
    if (typeof std.roughness === 'number') std.roughness = values.roughness;
    if (std.normalScale) std.normalScale.set(values.normalScale, values.normalScale);
    if (std.emissive) std.emissive.set(values.emissive);
    if (typeof std.emissiveIntensity === 'number') std.emissiveIntensity = values.emissiveIntensity;
    if (typeof std.envMapIntensity === 'number') std.envMapIntensity = values.envMapIntensity;

    mat.side = values.doubleSided ? THREE.DoubleSide : THREE.FrontSide;

    mat.opacity = values.opacity;
    if (restoringOriginalFlags && Math.abs(values.opacity - entry.originalValues.opacity) < 0.001) {
      mat.transparent = entry.originalTransparent;
      mat.depthWrite = entry.originalDepthWrite;
    } else if (values.opacity < 0.999) {
      mat.transparent = true;
      mat.depthWrite = false;
    } else {
      mat.transparent = entry.originalTransparent;
      mat.depthWrite = entry.originalDepthWrite;
    }

    if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      phys.transmission = values.transmission;
      phys.ior = values.ior;
      phys.thickness = values.thickness;
      phys.attenuationColor.set(values.attenuationColor);
      phys.attenuationDistance = values.attenuationDistance >= 9.95 ? Infinity : values.attenuationDistance;
      phys.dispersion = values.dispersion;
      phys.specularIntensity = values.specularIntensity;
      phys.specularColor.set(values.specularColor);
      phys.reflectivity = values.reflectivity;
      phys.clearcoat = values.clearcoat;
      phys.clearcoatRoughness = values.clearcoatRoughness;
      phys.sheen = values.sheen;
      phys.sheenRoughness = values.sheenRoughness;
      phys.sheenColor.set(values.sheenColor);
      phys.iridescence = values.iridescence;
      phys.iridescenceIOR = values.iridescenceIOR;
      phys.iridescenceThicknessRange = [100, values.iridescenceThickness];
      phys.anisotropy = values.anisotropy;
      phys.anisotropyRotation = values.anisotropyRotation;
    }

    mat.needsUpdate = true;
  }
}
