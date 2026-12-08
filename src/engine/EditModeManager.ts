import * as THREE from 'three';
import type { EditModeState, EditSelectionMode } from '@/types/lab';
import { toExpandedTriangles } from './GeometryOps';

interface UniqueVertex {
  id: number;
  localPos: THREE.Vector3;
  faceIndices: number[];
}

interface TopologyFace {
  index: number;
  uniqueVertIds: [number, number, number];
  centroid: THREE.Vector3;
  materialIndex: number;
}

export interface ScreenBoxRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function vertexHash(x: number, y: number, z: number): string {
  return `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
}

export class EditModeManager {
  private readonly scene: THREE.Scene;
  private readonly overlayGroup = new THREE.Group();

  private activeMesh: THREE.Mesh | null = null;
  private selectionMode: EditSelectionMode = 'vertex';
  private boxSelectActive = false;

  private uniqueVerts: UniqueVertex[] = [];
  private faces: TopologyFace[] = [];
  private faceAdjacency: Set<number>[] = [];

  private selectedVertices = new Set<number>();
  private selectedFaces = new Set<number>();

  private wireframeOverlay: THREE.LineSegments | null = null;
  private pointsOverlay: THREE.Points | null = null;
  private faceHighlightOverlay: THREE.Mesh | null = null;
  private selectedEdgesOverlay: THREE.LineSegments | null = null;
  private overlayVisible = true;
  private selectionOpacity = 0.12;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  private readonly wireMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#14171f'),
    transparent: true,
    opacity: 0.42,
    depthTest: true,
  });

  private readonly pointsMat = new THREE.PointsMaterial({
    size: 6,
    sizeAttenuation: false,
    vertexColors: true,
    depthTest: true,
    transparent: true,
    opacity: 0.9,
  });

  // Near-transparent Blender face tint so underlying PBR material remains clearly visible
  private readonly faceHighlightMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff8c1a'),
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  private readonly selectedEdgeMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#ff9c2a'),
    transparent: true,
    opacity: 0.72,
    depthTest: true,
  });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.overlayGroup.name = '__PreviewLab_EditModeOverlay';
    this.overlayGroup.renderOrder = 1000;
    this.scene.add(this.overlayGroup);
  }

  public isActive(): boolean {
    return this.activeMesh !== null;
  }

  public getActiveMesh(): THREE.Mesh | null {
    return this.activeMesh;
  }

  public enter(mesh: THREE.Mesh): EditModeState {
    if (this.activeMesh === mesh) {
      return this.getState();
    }
    this.exit();

    // Ensure non-indexed triangle layout so faceIndex maps 1:1 to geometry triangles and groups
    if (mesh.geometry.index) {
      const oldGeo = mesh.geometry;
      const expanded = toExpandedTriangles(oldGeo);
      // Only dispose oldGeo if no other sibling mesh in the scene shares it!
      let sharedCount = 0;
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj !== mesh && obj.geometry === oldGeo) {
          sharedCount += 1;
        }
      });
      mesh.geometry = expanded;
      if (sharedCount === 0) {
        oldGeo.dispose();
      }
    }

    this.activeMesh = mesh;
    this.selectedVertices.clear();
    this.selectedFaces.clear();
    this.boxSelectActive = false;

    this.rebuildTopologyAndOverlays();
    return this.getState();
  }

  public exit(): EditModeState {
    this.clearOverlays();
    this.activeMesh = null;
    this.uniqueVerts = [];
    this.faces = [];
    this.faceAdjacency = [];
    this.selectedVertices.clear();
    this.selectedFaces.clear();
    this.boxSelectActive = false;
    return this.getState();
  }

  public setSelectionMode(mode: EditSelectionMode): EditModeState {
    this.selectionMode = mode;
    if (this.pointsOverlay) {
      this.pointsOverlay.visible = mode === 'vertex';
    }
    this.refreshVisualHighlights();
    return this.getState();
  }

  public setBoxSelectActive(active: boolean): EditModeState {
    this.boxSelectActive = this.activeMesh ? active : false;
    return this.getState();
  }

  public getAssignableFaceIndices(): Set<number> {
    if (!this.activeMesh) return new Set();

    if (this.selectionMode === 'face') {
      return new Set(this.selectedFaces);
    }

    if (this.selectedVertices.size === 0) return new Set();

    // First prefer faces whose 3 vertices are all selected (standard Blender face rule)
    const completeFaces = new Set<number>();
    for (const face of this.faces) {
      const [u0, u1, u2] = face.uniqueVertIds;
      if (
        this.selectedVertices.has(u0) &&
        this.selectedVertices.has(u1) &&
        this.selectedVertices.has(u2)
      ) {
        completeFaces.add(face.index);
      }
    }

    if (completeFaces.size > 0) {
      return completeFaces;
    }

    // Ergonomic fallback: when artist picks 1-2 vertices specifically, include incident faces
    const touching = new Set<number>();
    this.selectedVertices.forEach((vId) => {
      const u = this.uniqueVerts[vId];
      if (!u) return;
      for (const fi of u.faceIndices) {
        touching.add(fi);
      }
    });
    return touching;
  }

  public pickAtClientPoint(
    clientX: number,
    clientY: number,
    domElement: HTMLElement,
    camera: THREE.Camera,
    additive: boolean,
  ): EditModeState {
    if (!this.activeMesh) return this.getState();

    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return this.getState();

    this.activeMesh.updateMatrixWorld(true);

    if (this.selectionMode === 'face') {
      this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.ndc, camera);
      const hits = this.raycaster.intersectObject(this.activeMesh, false);
      const hit = hits[0];

      if (!hit || hit.faceIndex === undefined || hit.faceIndex === null) {
        if (!additive) this.selectedFaces.clear();
      } else {
        const fi = hit.faceIndex;
        if (!additive) {
          this.selectedFaces.clear();
          this.selectedFaces.add(fi);
        } else if (this.selectedFaces.has(fi)) {
          this.selectedFaces.delete(fi);
        } else {
          this.selectedFaces.add(fi);
        }
      }

      this.refreshVisualHighlights();
      return this.getState();
    }

    // Vertex mode: find closest projected vertex within 16px (preferring closest to camera)
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const worldPos = new THREE.Vector3();
    const projected = new THREE.Vector3();

    let bestId = -1;
    let bestScore = Infinity;

    for (let i = 0; i < this.uniqueVerts.length; i++) {
      worldPos.copy(this.uniqueVerts[i].localPos).applyMatrix4(this.activeMesh.matrixWorld);
      projected.copy(worldPos).project(camera);
      if (projected.z < -1 || projected.z > 1) continue;

      const sx = (projected.x * 0.5 + 0.5) * rect.width;
      const sy = (-projected.y * 0.5 + 0.5) * rect.height;
      const distPx = Math.hypot(sx - localX, sy - localY);

      if (distPx <= 16) {
        // Combine screen proximity with NDC depth so front-facing vertices win over back-facing ones
        const score = distPx + (projected.z + 1) * 4;
        if (score < bestScore) {
          bestScore = score;
          bestId = i;
        }
      }
    }

    if (bestId === -1) {
      if (!additive) this.selectedVertices.clear();
    } else if (!additive) {
      this.selectedVertices.clear();
      this.selectedVertices.add(bestId);
    } else if (this.selectedVertices.has(bestId)) {
      this.selectedVertices.delete(bestId);
    } else {
      this.selectedVertices.add(bestId);
    }

    this.refreshVisualHighlights();
    return this.getState();
  }

  public boxSelect(
    screenRect: ScreenBoxRect,
    domElement: HTMLElement,
    camera: THREE.Camera,
    additive: boolean,
  ): EditModeState {
    if (!this.activeMesh) return this.getState();

    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return this.getState();

    this.activeMesh.updateMatrixWorld(true);
    const worldPos = new THREE.Vector3();
    const projected = new THREE.Vector3();

    if (this.selectionMode === 'vertex') {
      if (!additive) this.selectedVertices.clear();
      for (let i = 0; i < this.uniqueVerts.length; i++) {
        worldPos.copy(this.uniqueVerts[i].localPos).applyMatrix4(this.activeMesh.matrixWorld);
        projected.copy(worldPos).project(camera);
        if (projected.z < -1 || projected.z > 1) continue;

        const sx = (projected.x * 0.5 + 0.5) * rect.width;
        const sy = (-projected.y * 0.5 + 0.5) * rect.height;
        if (
          sx >= screenRect.minX &&
          sx <= screenRect.maxX &&
          sy >= screenRect.minY &&
          sy <= screenRect.maxY
        ) {
          this.selectedVertices.add(i);
        }
      }
    } else {
      if (!additive) this.selectedFaces.clear();
      for (let i = 0; i < this.faces.length; i++) {
        worldPos.copy(this.faces[i].centroid).applyMatrix4(this.activeMesh.matrixWorld);
        projected.copy(worldPos).project(camera);
        if (projected.z < -1 || projected.z > 1) continue;

        const sx = (projected.x * 0.5 + 0.5) * rect.width;
        const sy = (-projected.y * 0.5 + 0.5) * rect.height;
        if (
          sx >= screenRect.minX &&
          sx <= screenRect.maxX &&
          sy >= screenRect.minY &&
          sy <= screenRect.maxY
        ) {
          this.selectedFaces.add(i);
        }
      }
    }

    this.boxSelectActive = false;
    this.refreshVisualHighlights();
    return this.getState();
  }

  public selectAllToggle(): EditModeState {
    if (!this.activeMesh) return this.getState();

    if (this.selectionMode === 'vertex') {
      if (this.selectedVertices.size === this.uniqueVerts.length) {
        this.selectedVertices.clear();
      } else {
        for (let i = 0; i < this.uniqueVerts.length; i++) this.selectedVertices.add(i);
      }
    } else {
      if (this.selectedFaces.size === this.faces.length) {
        this.selectedFaces.clear();
      } else {
        for (let i = 0; i < this.faces.length; i++) this.selectedFaces.add(i);
      }
    }

    this.refreshVisualHighlights();
    return this.getState();
  }

  public deselectAll(): EditModeState {
    this.selectedVertices.clear();
    this.selectedFaces.clear();
    this.boxSelectActive = false;
    this.refreshVisualHighlights();
    return this.getState();
  }

  public invertSelection(): EditModeState {
    if (!this.activeMesh) return this.getState();

    if (this.selectionMode === 'vertex') {
      const next = new Set<number>();
      for (let i = 0; i < this.uniqueVerts.length; i++) {
        if (!this.selectedVertices.has(i)) next.add(i);
      }
      this.selectedVertices = next;
    } else {
      const next = new Set<number>();
      for (let i = 0; i < this.faces.length; i++) {
        if (!this.selectedFaces.has(i)) next.add(i);
      }
      this.selectedFaces = next;
    }

    this.refreshVisualHighlights();
    return this.getState();
  }

  public selectLinked(): EditModeState {
    if (!this.activeMesh || this.faces.length === 0) return this.getState();

    const seedFaces = new Set<number>();
    if (this.selectionMode === 'face') {
      this.selectedFaces.forEach((f) => seedFaces.add(f));
    } else {
      this.selectedVertices.forEach((vId) => {
        const u = this.uniqueVerts[vId];
        if (u) u.faceIndices.forEach((f) => seedFaces.add(f));
      });
    }

    if (seedFaces.size === 0) {
      seedFaces.add(0);
    }

    const visited = new Set<number>(seedFaces);
    const queue = Array.from(seedFaces);
    let head = 0;

    while (head < queue.length) {
      const curr = queue[head++];
      const neighbors = this.faceAdjacency[curr];
      if (!neighbors) continue;
      neighbors.forEach((n) => {
        if (!visited.has(n)) {
          visited.add(n);
          queue.push(n);
        }
      });
    }

    if (this.selectionMode === 'face') {
      this.selectedFaces = visited;
    } else {
      visited.forEach((fi) => {
        const face = this.faces[fi];
        if (!face) return;
        face.uniqueVertIds.forEach((vId) => this.selectedVertices.add(vId));
      });
    }

    this.refreshVisualHighlights();
    return this.getState();
  }

  /**
   * Assigns `material` to the currently selected faces/vertices of the active mesh,
   * reorganizing triangles into clean contiguous BufferGeometry.groups compatible
   * with both Three.js rendering and GLTFExporter multi-primitive output.
   */
  public assignMaterialToSelection(material: THREE.Material): {
    assignedFaces: number;
    state: EditModeState;
  } {
    if (!this.activeMesh) {
      return { assignedFaces: 0, state: this.getState() };
    }

    const targetFaces = this.getAssignableFaceIndices();
    if (targetFaces.size === 0) {
      return { assignedFaces: 0, state: this.getState() };
    }

    const mesh = this.activeMesh;
    const currentMats: THREE.Material[] = Array.isArray(mesh.material)
      ? [...mesh.material]
      : mesh.material
        ? [mesh.material]
        : [];

    let matIdx = currentMats.indexOf(material);
    if (matIdx === -1) {
      matIdx = currentMats.length;
      currentMats.push(material);
    }

    // Update materialIndex per face
    targetFaces.forEach((fi) => {
      if (this.faces[fi]) {
        this.faces[fi].materialIndex = matIdx;
      }
    });

    // Bucket faces by materialIndex while preserving relative order
    const buckets = new Map<number, number[]>();
    for (let fi = 0; fi < this.faces.length; fi++) {
      const mIdx = this.faces[fi].materialIndex;
      let list = buckets.get(mIdx);
      if (!list) {
        list = [];
        buckets.set(mIdx, list);
      }
      list.push(fi);
    }

    // Compact used materials so there are no empty/orphan material slots
    const compactedMaterials: THREE.Material[] = [];
    const orderedFaceIndices: number[] = [];
    const newGroups: { start: number; count: number; materialIndex: number }[] = [];

    let cursorVertex = 0;
    buckets.forEach((faceList, oldMatIdx) => {
      if (faceList.length === 0) return;
      const mat = currentMats[oldMatIdx];
      if (!mat) return;
      const newMatIdx = compactedMaterials.length;
      compactedMaterials.push(mat);

      const start = cursorVertex;
      const count = faceList.length * 3;
      newGroups.push({ start, count, materialIndex: newMatIdx });

      for (const fi of faceList) {
        orderedFaceIndices.push(fi);
      }
      cursorVertex += count;
    });

    // Reorder every vertex attribute in the non-indexed BufferGeometry
    const oldGeo = mesh.geometry;
    const newGeo = new THREE.BufferGeometry();
    const totalVerts = orderedFaceIndices.length * 3;

    for (const [attrName, attr] of Object.entries(oldGeo.attributes)) {
      const itemSize = attr.itemSize;
      const SrcArrayCtor = attr.array.constructor as new (len: number) => THREE.TypedArray;
      const nextArray = new SrcArrayCtor(totalVerts * itemSize);

      for (let newFi = 0; newFi < orderedFaceIndices.length; newFi++) {
        const oldFi = orderedFaceIndices[newFi];
        const srcOffset = oldFi * 3 * itemSize;
        const dstOffset = newFi * 3 * itemSize;
        for (let k = 0; k < 3 * itemSize; k++) {
          nextArray[dstOffset + k] = attr.array[srcOffset + k];
        }
      }

      newGeo.setAttribute(attrName, new THREE.BufferAttribute(nextArray, itemSize, attr.normalized));
    }

    newGeo.clearGroups();
    if (compactedMaterials.length > 1) {
      for (const g of newGroups) {
        newGeo.addGroup(g.start, g.count, g.materialIndex);
      }
      mesh.material = compactedMaterials;
    } else if (compactedMaterials.length === 1) {
      mesh.material = compactedMaterials[0];
    }

    newGeo.computeBoundingBox();
    newGeo.computeBoundingSphere();

    mesh.geometry = newGeo;
    oldGeo.dispose();

    // Map previously selected face indices to their new positions so selection stays intact!
    const oldToNewFace = new Map<number, number>();
    orderedFaceIndices.forEach((oldFi, newFi) => oldToNewFace.set(oldFi, newFi));

    const remappedFaces = new Set<number>();
    this.selectedFaces.forEach((oldFi) => {
      const nf = oldToNewFace.get(oldFi);
      if (nf !== undefined) remappedFaces.add(nf);
    });
    this.selectedFaces = remappedFaces;

    // Preserve selected vertex positions across rebuild
    const selectedVertKeys = new Set<string>();
    this.selectedVertices.forEach((vId) => {
      const u = this.uniqueVerts[vId];
      if (u) selectedVertKeys.add(vertexHash(u.localPos.x, u.localPos.y, u.localPos.z));
    });

    this.rebuildTopologyAndOverlays();

    if (selectedVertKeys.size > 0) {
      this.selectedVertices.clear();
      this.uniqueVerts.forEach((u) => {
        if (selectedVertKeys.has(vertexHash(u.localPos.x, u.localPos.y, u.localPos.z))) {
          this.selectedVertices.add(u.id);
        }
      });
      this.refreshVisualHighlights();
    }

    return {
      assignedFaces: targetFaces.size,
      state: this.getState(),
    };
  }

  public setOverlayVisible(visible: boolean): void {
    this.overlayVisible = visible;
    this.overlayGroup.visible = visible;
  }

  public isOverlayVisible(): boolean {
    return this.overlayVisible;
  }

  public setSelectionOpacity(opacity: number): void {
    const clamped = Math.min(0.6, Math.max(0, opacity));
    this.selectionOpacity = clamped;
    this.faceHighlightMat.opacity = clamped;
    this.faceHighlightMat.visible = clamped > 0.002;
    this.selectedEdgeMat.opacity = Math.min(0.95, 0.35 + clamped * 1.1);
  }

  public getSelectionOpacity(): number {
    return this.selectionOpacity;
  }

  public syncTransform(): void {
    if (!this.activeMesh) return;
    this.activeMesh.updateMatrixWorld(true);
    this.overlayGroup.matrixAutoUpdate = false;
    this.overlayGroup.matrix.copy(this.activeMesh.matrixWorld);
    this.overlayGroup.matrixWorldNeedsUpdate = true;
  }

  public getState(): EditModeState {
    return {
      active: this.activeMesh !== null,
      meshUuid: this.activeMesh?.uuid ?? null,
      meshName: this.activeMesh?.name ?? null,
      selectionMode: this.selectionMode,
      boxSelectActive: this.boxSelectActive,
      totalVertices: this.uniqueVerts.length,
      totalFaces: this.faces.length,
      selectedVertexCount: this.selectedVertices.size,
      selectedFaceCount: this.selectedFaces.size,
      assignableFaceCount: this.getAssignableFaceIndices().size,
    };
  }

  private rebuildTopologyAndOverlays(): void {
    this.clearOverlays();
    this.uniqueVerts = [];
    this.faces = [];
    this.faceAdjacency = [];

    const mesh = this.activeMesh;
    if (!mesh) return;

    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;

    const triCount = Math.floor(pos.count / 3);
    const vertMap = new Map<string, number>();

    // Determine initial materialIndex per triangle from geometry.groups
    const triMatIndices = new Int32Array(triCount);
    if (geo.groups && geo.groups.length > 0) {
      for (const g of geo.groups) {
        const startTri = Math.floor(g.start / 3);
        const endTri = Math.min(triCount, Math.floor((g.start + g.count) / 3));
        const mIdx = g.materialIndex ?? 0;
        for (let t = startTri; t < endTri; t++) {
          triMatIndices[t] = mIdx;
        }
      }
    }

    for (let t = 0; t < triCount; t++) {
      const i0 = t * 3;
      const ids: [number, number, number] = [0, 0, 0];
      const centroid = new THREE.Vector3();

      for (let k = 0; k < 3; k++) {
        const x = pos.getX(i0 + k);
        const y = pos.getY(i0 + k);
        const z = pos.getZ(i0 + k);
        centroid.x += x;
        centroid.y += y;
        centroid.z += z;

        const key = vertexHash(x, y, z);
        let uId = vertMap.get(key);
        if (uId === undefined) {
          uId = this.uniqueVerts.length;
          vertMap.set(key, uId);
          this.uniqueVerts.push({
            id: uId,
            localPos: new THREE.Vector3(x, y, z),
            faceIndices: [],
          });
        }
        this.uniqueVerts[uId].faceIndices.push(t);
        ids[k] = uId;
      }

      centroid.multiplyScalar(1 / 3);
      this.faces.push({
        index: t,
        uniqueVertIds: ids,
        centroid,
        materialIndex: triMatIndices[t],
      });
      this.faceAdjacency.push(new Set<number>());
    }

    // Build topological face adjacency via shared unique vertices
    for (const u of this.uniqueVerts) {
      const incident = u.faceIndices;
      // Guard against ultra-high-valence pole vertices causing quadratic blowup
      if (incident.length > 64) {
        for (let i = 0; i < incident.length; i++) {
          const next = incident[(i + 1) % incident.length];
          this.faceAdjacency[incident[i]].add(next);
          this.faceAdjacency[next].add(incident[i]);
        }
        continue;
      }
      for (let i = 0; i < incident.length; i++) {
        for (let j = i + 1; j < incident.length; j++) {
          this.faceAdjacency[incident[i]].add(incident[j]);
          this.faceAdjacency[incident[j]].add(incident[i]);
        }
      }
    }

    // 1. Wireframe Cage Overlay
    const wireGeo = new THREE.WireframeGeometry(geo);
    this.wireframeOverlay = new THREE.LineSegments(wireGeo, this.wireMat);
    this.wireframeOverlay.frustumCulled = false;
    this.overlayGroup.add(this.wireframeOverlay);

    // 2. Unique Vertex Point Cloud Overlay
    const ptsGeo = new THREE.BufferGeometry();
    const ptPositions = new Float32Array(this.uniqueVerts.length * 3);
    const ptColors = new Float32Array(this.uniqueVerts.length * 3);
    for (let i = 0; i < this.uniqueVerts.length; i++) {
      const p = this.uniqueVerts[i].localPos;
      ptPositions[i * 3] = p.x;
      ptPositions[i * 3 + 1] = p.y;
      ptPositions[i * 3 + 2] = p.z;
    }
    ptsGeo.setAttribute('position', new THREE.BufferAttribute(ptPositions, 3));
    ptsGeo.setAttribute('color', new THREE.BufferAttribute(ptColors, 3));
    this.pointsOverlay = new THREE.Points(ptsGeo, this.pointsMat);
    this.pointsOverlay.frustumCulled = false;
    this.pointsOverlay.visible = this.selectionMode === 'vertex';
    this.overlayGroup.add(this.pointsOverlay);

    // 3. Selected Faces Highlight Overlay + Crisp Orange Edge Border
    const faceGeo = new THREE.BufferGeometry();
    this.faceHighlightOverlay = new THREE.Mesh(faceGeo, this.faceHighlightMat);
    this.faceHighlightOverlay.frustumCulled = false;
    this.overlayGroup.add(this.faceHighlightOverlay);

    const selEdgeGeo = new THREE.BufferGeometry();
    this.selectedEdgesOverlay = new THREE.LineSegments(selEdgeGeo, this.selectedEdgeMat);
    this.selectedEdgesOverlay.frustumCulled = false;
    this.overlayGroup.add(this.selectedEdgesOverlay);

    this.overlayGroup.visible = this.overlayVisible;
    this.syncTransform();
    this.refreshVisualHighlights();
  }

  private refreshVisualHighlights(): void {
    // Update vertex dot colors (Blender unselected dark vs selected bright orange)
    if (this.pointsOverlay) {
      const colorAttr = this.pointsOverlay.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < this.uniqueVerts.length; i++) {
        if (this.selectedVertices.has(i)) {
          colorAttr.setXYZ(i, 1.0, 0.61, 0.16); // #ff9c2a
        } else {
          colorAttr.setXYZ(i, 0.16, 0.19, 0.24);
        }
      }
      colorAttr.needsUpdate = true;
    }

    // Update near-transparent orange highlighted faces + crisp edge border overlay
    if (this.faceHighlightOverlay && this.activeMesh) {
      const pos = this.activeMesh.geometry.getAttribute('position');
      const highlightFaces = this.getAssignableFaceIndices();
      const positions = new Float32Array(highlightFaces.size * 9);
      let cursor = 0;

      highlightFaces.forEach((fi) => {
        const base = fi * 3;
        for (let k = 0; k < 3; k++) {
          positions[cursor++] = pos.getX(base + k);
          positions[cursor++] = pos.getY(base + k);
          positions[cursor++] = pos.getZ(base + k);
        }
      });

      this.faceHighlightOverlay.geometry.dispose();
      const nextGeo = new THREE.BufferGeometry();
      if (positions.length > 0) {
        nextGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      }
      this.faceHighlightOverlay.geometry = nextGeo;
      this.faceHighlightOverlay.visible = highlightFaces.size > 0 && this.selectionOpacity > 0.002;

      if (this.selectedEdgesOverlay) {
        this.selectedEdgesOverlay.geometry.dispose();
        const edgeGeo =
          positions.length > 0 ? new THREE.EdgesGeometry(nextGeo, 1) : new THREE.BufferGeometry();
        this.selectedEdgesOverlay.geometry = edgeGeo;
        this.selectedEdgesOverlay.visible = highlightFaces.size > 0;
      }
    }
  }

  private clearOverlays(): void {
    if (this.wireframeOverlay) {
      this.overlayGroup.remove(this.wireframeOverlay);
      this.wireframeOverlay.geometry.dispose();
      this.wireframeOverlay = null;
    }
    if (this.pointsOverlay) {
      this.overlayGroup.remove(this.pointsOverlay);
      this.pointsOverlay.geometry.dispose();
      this.pointsOverlay = null;
    }
    if (this.faceHighlightOverlay) {
      this.overlayGroup.remove(this.faceHighlightOverlay);
      this.faceHighlightOverlay.geometry.dispose();
      this.faceHighlightOverlay = null;
    }
    if (this.selectedEdgesOverlay) {
      this.overlayGroup.remove(this.selectedEdgesOverlay);
      this.selectedEdgesOverlay.geometry.dispose();
      this.selectedEdgesOverlay = null;
    }
  }

  public dispose(): void {
    this.exit();
    this.wireMat.dispose();
    this.pointsMat.dispose();
    this.faceHighlightMat.dispose();
    this.selectedEdgeMat.dispose();
    this.scene.remove(this.overlayGroup);
  }
}
