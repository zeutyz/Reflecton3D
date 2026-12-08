import * as THREE from 'three';
import type { MeshDataInfo, MeshNormalsMode } from '@/types/lab';
import { applyAutoSmooth, applyShadeFlat, applyShadeSmooth } from './GeometryOps';

interface TrackedMeshRecord {
  mesh: THREE.Mesh;
  originalGeometry: THREE.BufferGeometry;
  originalMaterial: THREE.Material | THREE.Material[];
  normalsMode: MeshNormalsMode;
  autoSmoothAngle: number;
  hasBakedTexture: boolean;
  usingBakedMaterial: boolean;
  bakedPreviewDataUrl: string | null;
  bakedMaterial: THREE.Material | null;
  bakedOwnedTextures: THREE.Texture[];
  preBakeMaterial: THREE.Material | THREE.Material[] | null;
}

export class MeshGeometryManager {
  private records = new Map<string, TrackedMeshRecord>();

  public indexAsset(root: THREE.Object3D | null): void {
    this.dispose();
    if (!root) return;

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      this.registerMesh(mesh);
    });
  }

  public registerMesh(mesh: THREE.Mesh): void {
    if (!mesh.geometry || this.records.has(mesh.uuid)) return;
    this.records.set(mesh.uuid, {
      mesh,
      originalGeometry: mesh.geometry.clone(),
      originalMaterial: Array.isArray(mesh.material) ? [...mesh.material] : mesh.material,
      normalsMode: 'original',
      autoSmoothAngle: 30,
      hasBakedTexture: false,
      usingBakedMaterial: false,
      bakedPreviewDataUrl: null,
      bakedMaterial: null,
      bakedOwnedTextures: [],
      preBakeMaterial: null,
    });
  }

  public unregisterMesh(meshUuid: string): string[] {
    const rec = this.records.get(meshUuid);
    if (!rec) return [];
    const disposedUuids: string[] = [];
    rec.originalGeometry.dispose();
    if (rec.bakedMaterial) {
      disposedUuids.push(rec.bakedMaterial.uuid);
      this.disposeBakedRecord(rec);
    }
    this.records.delete(meshUuid);
    return disposedUuids;
  }

  public getMeshDataInfo(meshUuid: string | null): MeshDataInfo | null {
    if (!meshUuid) return null;
    const rec = this.records.get(meshUuid);
    if (!rec) return null;

    const geo = rec.mesh.geometry;
    const pos = geo.getAttribute('position');
    const vertices = pos ? pos.count : 0;
    const triangles = geo.index
      ? Math.floor(geo.index.count / 3)
      : Math.floor(vertices / 3);

    const materialSlotCount = Array.isArray(rec.mesh.material)
      ? rec.mesh.material.length
      : rec.mesh.material
        ? 1
        : 0;

    return {
      uuid: rec.mesh.uuid,
      name: rec.mesh.name || `Mesh_${rec.mesh.id}`,
      vertices,
      triangles,
      materialSlotCount,
      hasUv: Boolean(geo.getAttribute('uv')),
      normalsMode: rec.normalsMode,
      autoSmoothAngle: rec.autoSmoothAngle,
      hasBakedTexture: rec.hasBakedTexture,
      bakedPreviewDataUrl: rec.bakedPreviewDataUrl,
    };
  }

  public setNormalsShading(
    meshUuid: string,
    mode: MeshNormalsMode,
    autoSmoothAngle?: number,
  ): MeshDataInfo | null {
    const rec = this.records.get(meshUuid);
    if (!rec) return null;

    const angle = autoSmoothAngle ?? rec.autoSmoothAngle;
    rec.autoSmoothAngle = angle;
    rec.normalsMode = mode;

    // Preserve current geometry groups (e.g., if user already assigned multi-materials in Edit Mode!)
    const baseSource = rec.mesh.geometry;

    let nextGeo: THREE.BufferGeometry;
    if (mode === 'original') {
      nextGeo = rec.originalGeometry.clone();
    } else if (mode === 'flat') {
      nextGeo = applyShadeFlat(baseSource);
    } else if (mode === 'smooth') {
      nextGeo = applyShadeSmooth(baseSource);
    } else {
      nextGeo = applyAutoSmooth(baseSource, angle);
    }

    const prevGeo = rec.mesh.geometry;
    rec.mesh.geometry = nextGeo;
    if (prevGeo !== rec.originalGeometry) {
      prevGeo.dispose();
    }

    return this.getMeshDataInfo(meshUuid);
  }

  public resetMeshGeometry(meshUuid: string): MeshDataInfo | null {
    const rec = this.records.get(meshUuid);
    if (!rec) return null;

    this.restoreLiveMaterialFromBake(meshUuid);

    const prevGeo = rec.mesh.geometry;
    rec.mesh.geometry = rec.originalGeometry.clone();
    if (prevGeo !== rec.originalGeometry) {
      prevGeo.dispose();
    }
    rec.mesh.material = Array.isArray(rec.originalMaterial)
      ? [...rec.originalMaterial]
      : rec.originalMaterial;
    rec.normalsMode = 'original';
    rec.autoSmoothAngle = 30;

    return this.getMeshDataInfo(meshUuid);
  }

  public applyBakedMaterial(
    meshUuid: string,
    bakedMaterial: THREE.Material,
    previewDataUrl: string,
    ownedTextures: THREE.Texture[] = [],
    activate = true,
  ): { info: MeshDataInfo | null; replacedMaterialUuid: string | null } {
    const rec = this.records.get(meshUuid);
    if (!rec) return { info: null, replacedMaterialUuid: null };

    let replacedMaterialUuid: string | null = null;
    if (!rec.hasBakedTexture) {
      rec.preBakeMaterial = Array.isArray(rec.mesh.material)
        ? [...rec.mesh.material]
        : rec.mesh.material;
    } else if (rec.bakedMaterial) {
      replacedMaterialUuid = rec.bakedMaterial.uuid;
      this.disposeBakedRecord(rec);
    }

    rec.bakedMaterial = bakedMaterial;
    rec.bakedOwnedTextures = ownedTextures;
    rec.hasBakedTexture = true;
    rec.usingBakedMaterial = activate;
    rec.bakedPreviewDataUrl = previewDataUrl;
    if (activate) {
      rec.mesh.material = bakedMaterial;
    }

    return { info: this.getMeshDataInfo(meshUuid), replacedMaterialUuid };
  }

  /**
   * Non-destructively toggles between live original PBR and cached baked material (0ms swap, no disposal!).
   */
  public setUseBakedMaterial(meshUuid: string, useBaked: boolean): boolean {
    const rec = this.records.get(meshUuid);
    if (!rec || !rec.hasBakedTexture || !rec.bakedMaterial || !rec.preBakeMaterial) {
      return false;
    }
    rec.usingBakedMaterial = useBaked;
    rec.mesh.material = useBaked ? rec.bakedMaterial : rec.preBakeMaterial;
    return true;
  }

  public setAllUseBakedMaterials(useBaked: boolean): number {
    let swapped = 0;
    this.records.forEach((rec) => {
      if (rec.hasBakedTexture && rec.bakedMaterial && rec.preBakeMaterial) {
        rec.usingBakedMaterial = useBaked;
        rec.mesh.material = useBaked ? rec.bakedMaterial : rec.preBakeMaterial;
        swapped += 1;
      }
    });
    return swapped;
  }

  public restoreLiveMaterialFromBake(meshUuid: string): {
    info: MeshDataInfo | null;
    disposedMaterialUuid: string | null;
  } {
    const rec = this.records.get(meshUuid);
    if (!rec || !rec.hasBakedTexture) {
      return { info: this.getMeshDataInfo(meshUuid), disposedMaterialUuid: null };
    }

    const disposedMaterialUuid = rec.bakedMaterial?.uuid ?? null;
    if (rec.preBakeMaterial) {
      rec.mesh.material = rec.preBakeMaterial;
    }
    this.disposeBakedRecord(rec);
    rec.preBakeMaterial = null;
    rec.hasBakedTexture = false;
    rec.usingBakedMaterial = false;
    rec.bakedPreviewDataUrl = null;

    return { info: this.getMeshDataInfo(meshUuid), disposedMaterialUuid };
  }

  public discardAllBakedMaterials(): string[] {
    const disposedUuids: string[] = [];
    this.records.forEach((rec, uuid) => {
      if (rec.hasBakedTexture) {
        const res = this.restoreLiveMaterialFromBake(uuid);
        if (res.disposedMaterialUuid) disposedUuids.push(res.disposedMaterialUuid);
      }
    });
    return disposedUuids;
  }

  public getBakedPreviewDataUrl(meshUuid: string): string | null {
    return this.records.get(meshUuid)?.bakedPreviewDataUrl ?? null;
  }

  public getMesh(meshUuid: string): THREE.Mesh | null {
    return this.records.get(meshUuid)?.mesh ?? null;
  }

  /**
   * Disposes ONLY the baked material and its own newly created textures — NEVER disposing shared live PBR maps!
   */
  private disposeBakedRecord(rec: TrackedMeshRecord): void {
    for (const tex of rec.bakedOwnedTextures) {
      tex.dispose();
    }
    rec.bakedOwnedTextures = [];
    if (rec.bakedMaterial) {
      rec.bakedMaterial.dispose();
      rec.bakedMaterial = null;
    }
  }

  public dispose(): void {
    this.records.forEach((rec) => {
      rec.originalGeometry.dispose();
      this.disposeBakedRecord(rec);
    });
    this.records.clear();
  }
}
