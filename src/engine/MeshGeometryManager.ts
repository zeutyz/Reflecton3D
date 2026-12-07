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
  bakedPreviewDataUrl: string | null;
  bakedMaterial: THREE.Material | null;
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
      bakedPreviewDataUrl: null,
      bakedMaterial: null,
      preBakeMaterial: null,
    });
  }

  public unregisterMesh(meshUuid: string): void {
    const rec = this.records.get(meshUuid);
    if (!rec) return;
    rec.originalGeometry.dispose();
    if (rec.bakedMaterial) this.disposeMaterial(rec.bakedMaterial);
    this.records.delete(meshUuid);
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
  ): MeshDataInfo | null {
    const rec = this.records.get(meshUuid);
    if (!rec) return null;

    if (!rec.hasBakedTexture) {
      rec.preBakeMaterial = Array.isArray(rec.mesh.material)
        ? [...rec.mesh.material]
        : rec.mesh.material;
    } else if (rec.bakedMaterial) {
      this.disposeMaterial(rec.bakedMaterial);
    }

    rec.bakedMaterial = bakedMaterial;
    rec.hasBakedTexture = true;
    rec.bakedPreviewDataUrl = previewDataUrl;
    rec.mesh.material = bakedMaterial;

    return this.getMeshDataInfo(meshUuid);
  }

  public restoreLiveMaterialFromBake(meshUuid: string): MeshDataInfo | null {
    const rec = this.records.get(meshUuid);
    if (!rec || !rec.hasBakedTexture) return this.getMeshDataInfo(meshUuid);

    if (rec.preBakeMaterial) {
      rec.mesh.material = rec.preBakeMaterial;
    }
    if (rec.bakedMaterial) {
      this.disposeMaterial(rec.bakedMaterial);
      rec.bakedMaterial = null;
    }
    rec.preBakeMaterial = null;
    rec.hasBakedTexture = false;
    rec.bakedPreviewDataUrl = null;

    return this.getMeshDataInfo(meshUuid);
  }

  public getBakedPreviewDataUrl(meshUuid: string): string | null {
    return this.records.get(meshUuid)?.bakedPreviewDataUrl ?? null;
  }

  public getMesh(meshUuid: string): THREE.Mesh | null {
    return this.records.get(meshUuid)?.mesh ?? null;
  }

  private disposeMaterial(mat: THREE.Material): void {
    for (const val of Object.values(mat)) {
      if (val && (val as THREE.Texture).isTexture) {
        (val as THREE.Texture).dispose();
      }
    }
    mat.dispose();
  }

  public dispose(): void {
    this.records.forEach((rec) => {
      rec.originalGeometry.dispose();
      if (rec.bakedMaterial) {
        this.disposeMaterial(rec.bakedMaterial);
      }
    });
    this.records.clear();
  }
}
