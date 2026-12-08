import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  isOpticalOrTransparentMaterial,
  meshIsAllOpticalOrTransparent,
} from '@/engine/MaterialClassifier';
import {
  bakeSmartAmbientOcclusion,
  cloneHierarchyForExport,
  disposeExportClone,
} from '@/engine/AmbientOcclusionBaker';
import {
  generateNonOverlappingAtlasUv,
  inspectUv0,
} from '@/engine/GeometryOps';
import { MeshGeometryManager } from '@/engine/MeshGeometryManager';
import { MaterialManager } from '@/engine/MaterialManager';

describe('Phase 3 Bake Pipeline (Glass Preservation, Tiling UV1 Atlas, Non-Destructive Toggle & Safe Disposal)', () => {
  it('classifies glass/transmissive/transparent materials accurately without flagging opaque metals', () => {
    const vidro = new THREE.MeshPhysicalMaterial({
      name: 'vidro',
      transmission: 1.0,
      ior: 1.2,
      transparent: true,
      opacity: 0.327,
      side: THREE.DoubleSide,
    });
    const metal = new THREE.MeshStandardMaterial({
      name: 'metal',
      metalness: 1.0,
      roughness: 0.259,
      side: THREE.DoubleSide,
    });
    const alphaCutout = new THREE.MeshStandardMaterial({
      name: 'grate',
      alphaTest: 0.5,
    });

    expect(isOpticalOrTransparentMaterial(vidro)).toBe(true);
    expect(isOpticalOrTransparentMaterial(alphaCutout)).toBe(true);
    expect(isOpticalOrTransparentMaterial(metal)).toBe(false);
  });

  it('excludes glass meshes from Smart AO (never writes COLOR_0 onto glass)', () => {
    const root = new THREE.Group();
    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.0, 0.8),
      new THREE.MeshStandardMaterial({ name: 'metal', metalness: 1.0 }),
    );
    cabinet.name = 'AT4M_Gabinete_Corpo';
    const glassDoor = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.8, 0.02),
      new THREE.MeshPhysicalMaterial({
        name: 'vidro',
        transmission: 1.0,
        ior: 1.2,
        transparent: true,
        opacity: 0.33,
      }),
    );
    glassDoor.name = 'AT4M_Porta_Vidro_01';
    glassDoor.position.set(0, 0, 0.42);
    root.add(cabinet, glassDoor);

    expect(meshIsAllOpticalOrTransparent(glassDoor)).toBe(true);
    expect(meshIsAllOpticalOrTransparent(cabinet)).toBe(false);

    const res = bakeSmartAmbientOcclusion(root, { preserveGlass: true });
    expect(res.processedMeshes).toBe(1);
    expect(res.skippedGlassMeshes).toBe(1);
    expect(cabinet.geometry.getAttribute('color')).toBeDefined();
    // Critical glTF 2.0 spec compliance: glass must NOT receive COLOR_0!
    expect(glassDoor.geometry.getAttribute('color')).toBeUndefined();
    expect((glassDoor.material as THREE.MeshPhysicalMaterial).vertexColors).toBe(false);
  });

  it('detects out-of-[0,1] tiling UV0 and packs a clean [0,1] 6-direction uv1 atlas without modifying uv0', () => {
    const geo = new THREE.BoxGeometry(2, 1, 1);
    const uv0 = geo.getAttribute('uv');
    // Simulate Blender tiling UV0 outside [0,1] like AT4M_Trilhos_Aluminio
    for (let i = 0; i < uv0.count; i++) {
      uv0.setXY(i, uv0.getX(i) * 3.1 - 1.2, uv0.getY(i) * 2.2 - 0.5);
    }
    uv0.needsUpdate = true;

    const report = inspectUv0(geo);
    expect(report.hasUv).toBe(true);
    expect(report.outOfUnitRange).toBe(true);
    expect(report.outOfRangeTriangleRatio).toBeGreaterThan(0.5);

    const packed = generateNonOverlappingAtlasUv(geo, 'uv1');
    expect(packed).toBe(true);

    const uv1 = geo.getAttribute('uv1');
    expect(uv1).toBeDefined();
    for (let i = 0; i < uv1.count; i++) {
      expect(uv1.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv1.getX(i)).toBeLessThanOrEqual(1);
      expect(uv1.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv1.getY(i)).toBeLessThanOrEqual(1);
    }
    // UV0 must remain untouched for tiling PBR textures
    expect(inspectUv0(geo).outOfUnitRange).toBe(true);
  });

  it('toggles baked materials non-destructively and prunes discarded baked slots with zero zombie leaks', () => {
    const root = new THREE.Group();
    const liveMat = new THREE.MeshStandardMaterial({ name: 'metal', metalness: 1.0 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), liveMat);
    mesh.name = 'Cabinet';
    root.add(mesh);

    const geoMgr = new MeshGeometryManager();
    const matMgr = new MaterialManager();
    geoMgr.indexAsset(root);
    matMgr.indexAsset(root);

    const bakedTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    const bakedMat = liveMat.clone();
    bakedMat.name = 'Cabinet_Baked_Hybrid';
    bakedMat.lightMap = bakedTex;
    bakedMat.userData = { __reflectonBaked: true };

    geoMgr.applyBakedMaterial(mesh.uuid, bakedMat, '', [bakedTex], true);
    let infos = matMgr.syncMeshReferences(root);
    expect(mesh.material).toBe(bakedMat);
    expect(infos.some((m) => m.isBaked)).toBe(true);

    // Non-destructive toggle OFF -> liveMat without disposing bakedMat!
    geoMgr.setAllUseBakedMaterials(false);
    expect(mesh.material).toBe(liveMat);

    // Non-destructive toggle ON -> bakedMat instantly restored!
    geoMgr.setAllUseBakedMaterials(true);
    expect(mesh.material).toBe(bakedMat);

    // Explicit discard disposes bakedMat & prunes it completely from MaterialManager (0 zombies!)
    const disposedUuids = geoMgr.discardAllBakedMaterials();
    expect(disposedUuids).toEqual([bakedMat.uuid]);
    matMgr.pruneMaterials(disposedUuids);
    infos = matMgr.syncMeshReferences(root);
    expect(mesh.material).toBe(liveMat);
    expect(infos.length).toBe(1);
    expect(infos[0].uuid).toBe(liveMat.uuid);

    geoMgr.dispose();
  });

  it('disposeExportClone never disposes shared live viewport GPU textures', () => {
    const liveTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const liveTexDisposeSpy = vi.spyOn(liveTex, 'dispose');
    const ownedTex = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
    const ownedTexDisposeSpy = vi.spyOn(ownedTex, 'dispose');

    const root = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ map: liveTex }),
    );
    root.add(mesh);

    const clone = cloneHierarchyForExport(root);
    disposeExportClone(clone, [ownedTex]);

    expect(liveTexDisposeSpy).not.toHaveBeenCalled();
    expect(ownedTexDisposeSpy).toHaveBeenCalledTimes(1);
    liveTex.dispose();
  });
});
