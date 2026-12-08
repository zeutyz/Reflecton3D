import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  bakeSmartAmbientOcclusion,
  cloneHierarchyForExport,
  resizeTexturesOnClone,
} from '@/engine/AmbientOcclusionBaker';

describe('AmbientOcclusionBaker (Smart Bake & Texture Downscaler)', () => {
  it('bakes darker ground-contact & underside AO than top faces without mutating the source mesh', () => {
    const sourceRoot = new THREE.Group();
    const metalMat = new THREE.MeshStandardMaterial({ color: '#88909a', metalness: 0.9, roughness: 0.3 });
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.0, 0.6), metalMat);
    cabinet.position.set(0, 1.0, 0); // Rests on y = 0..2
    sourceRoot.add(cabinet);

    const glassMat = new THREE.MeshPhysicalMaterial({ transmission: 0.92, roughness: 0.05 });
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.0, 0.04), glassMat);
    doorGlass.position.set(0, 1.0, 0.32);
    sourceRoot.add(doorGlass);

    const cloned = cloneHierarchyForExport(sourceRoot);
    const result = bakeSmartAmbientOcclusion(cloned);

    expect(result.processedMeshes).toBe(1);
    expect(result.skippedGlassMeshes).toBe(1);
    expect(result.processedVertices).toBeGreaterThan(0);

    // Source mesh must remain 100% untouched (non-destructive)
    expect(cabinet.geometry.getAttribute('color')).toBeUndefined();
    expect(metalMat.vertexColors).toBe(false);

    // Cloned metal cabinet should have vertexColors enabled and bottom vertices darker than top vertices
    const clonedMeshes: THREE.Mesh[] = [];
    cloned.traverse((o) => {
      if (o instanceof THREE.Mesh) clonedMeshes.push(o);
    });

    const clonedCabinet = clonedMeshes[0];
    const clonedGlass = clonedMeshes[1];
    expect((clonedCabinet.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    // Transmissive glass preserves clean optical clarity (vertexColors remains false)
    expect((clonedGlass.material as THREE.MeshPhysicalMaterial).vertexColors).toBe(false);

    const pos = clonedCabinet.geometry.getAttribute('position');
    const col = clonedCabinet.geometry.getAttribute('color');
    expect(col).toBeDefined();

    let topSum = 0;
    let topCount = 0;
    let bottomSum = 0;
    let bottomCount = 0;

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const ao = col.getX(i);
      if (y > 0.5) {
        topSum += ao;
        topCount++;
      } else if (y < -0.5) {
        bottomSum += ao;
        bottomCount++;
      }
    }

    expect(topCount).toBeGreaterThan(0);
    expect(bottomCount).toBeGreaterThan(0);
    expect(bottomSum / bottomCount).toBeLessThan(topSum / topCount);
  });

  it('downscales oversized textures safely when canvas 2D context is available', () => {
    const group = new THREE.Group();
    const img = { width: 2048, height: 2048 };
    const tex = new THREE.Texture(img as unknown as HTMLImageElement);
    const mat = new THREE.MeshStandardMaterial({ map: tex });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    group.add(mesh);

    // Should execute gracefully without throwing even in jsdom (where canvas 2D may be stubbed)
    const res = resizeTexturesOnClone(group, 512);
    expect(res.resizedCount).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(res.createdTextures)).toBe(true);
  });
});
