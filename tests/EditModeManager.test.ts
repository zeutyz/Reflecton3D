import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EditModeManager } from '@/engine/EditModeManager';

describe('EditModeManager (Blender Edit Mode & Multi-Material Assign)', () => {
  it('builds welded topology (8 unique verts, 12 faces for a cube) and assigns multi-materials cleanly', () => {
    const scene = new THREE.Scene();
    const matA = new THREE.MeshStandardMaterial({ name: 'Mat_Base' });
    const matB = new THREE.MeshPhysicalMaterial({ name: 'Mat_Accent', transmission: 0.9 });
    const mesh: THREE.Mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matA);
    mesh.name = 'TestCube';
    scene.add(mesh);

    const editMgr = new EditModeManager(scene);
    const enterState = editMgr.enter(mesh);

    expect(enterState.active).toBe(true);
    expect(enterState.totalVertices).toBe(8);
    expect(enterState.totalFaces).toBe(12);
    expect(enterState.selectedVertexCount).toBe(0);

    // Select all -> 8 verts, 12 assignable faces; Invert -> 0
    const allState = editMgr.selectAllToggle();
    expect(allState.selectedVertexCount).toBe(8);
    expect(allState.assignableFaceCount).toBe(12);

    const invState = editMgr.invertSelection();
    expect(invState.selectedVertexCount).toBe(0);

    // Switch to face mode and select linked (entire connected cube island = 12 faces)
    editMgr.setSelectionMode('face');
    const linked = editMgr.selectLinked();
    expect(linked.selectedFaceCount).toBe(12);

    // Assign matB to all 12 faces -> compacts back to single material matB
    const assignAll = editMgr.assignMaterialToSelection(matB);
    expect(assignAll.assignedFaces).toBe(12);
    expect(mesh.material).toBe(matB);

    // Now test partial selection via boxSelect on a perspective camera -> split into 2 material groups!
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 4);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);

    const fakeDom = {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    } as HTMLElement;

    // Select only the top half of the screen (0..200px Y) -> subset of faces!
    const boxed = editMgr.boxSelect({ minX: 0, minY: 0, maxX: 400, maxY: 200 }, fakeDom, camera, false);
    expect(boxed.selectedFaceCount).toBeGreaterThan(0);
    expect(boxed.selectedFaceCount).toBeLessThan(12);

    const splitAssign = editMgr.assignMaterialToSelection(matA);
    expect(splitAssign.assignedFaces).toBe(boxed.selectedFaceCount);
    expect(Array.isArray(mesh.material)).toBe(true);
    expect((mesh.material as THREE.Material[]).length).toBe(2);
    expect(mesh.geometry.groups.length).toBe(2);

    const groupedVerts = mesh.geometry.groups.reduce((sum, g) => sum + g.count, 0);
    expect(groupedVerts).toBe(36);

    editMgr.dispose();
  });
});
