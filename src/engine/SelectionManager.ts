import * as THREE from 'three';
import type { SceneNodeInfo, SceneNodeKind } from '@/types/lab';

function classifyNode(obj: THREE.Object3D): SceneNodeKind {
  if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return 'SkinnedMesh';
  if ((obj as THREE.Mesh).isMesh) return 'Mesh';
  if ((obj as THREE.Bone).isBone) return 'Bone';
  if ((obj as THREE.Light).isLight) return 'Light';
  if ((obj as THREE.Camera).isCamera) return 'Camera';
  if ((obj as THREE.Scene).isScene) return 'Scene';
  if ((obj as THREE.Group).isGroup) return 'Group';
  return 'Object3D';
}

export class SelectionManager {
  private readonly scene: THREE.Scene;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();

  private assetRoot: THREE.Object3D | null = null;
  private extraRoots: THREE.Object3D[] = [];
  private objectMap = new Map<string, THREE.Object3D>();
  private selectedObject: THREE.Object3D | null = null;

  // Dedicated overlay kept strictly outside assetRoot so GLB export stays pristine
  private readonly overlayGroup = new THREE.Group();
  private overlayMesh: THREE.Group | THREE.LineSegments | THREE.Box3Helper | null = null;
  private overlayVisible = true;
  private selectionOpacity = 0.12;

  // Depth-safe translucent tint (never uses scaled BackSide hulls that block the camera lens!)
  private readonly tintMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff8c1a'),
    transparent: true,
    opacity: 0.12,
    depthTest: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  private readonly edgeMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color('#ff9c2a'),
    transparent: true,
    opacity: 0.72,
    depthTest: true,
  });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.overlayGroup.name = '__PreviewLab_SelectionOverlay';
    this.overlayGroup.renderOrder = 999;
    this.scene.add(this.overlayGroup);
  }

  public setAssetRoot(root: THREE.Object3D | null): void {
    this.clearSelection();
    this.assetRoot = root;
    this.rebuildObjectMap();
  }

  public setExtraRoots(roots: THREE.Object3D[]): void {
    this.extraRoots = roots;
    this.rebuildObjectMap();
  }

  public rebuildObjectMap(): void {
    this.objectMap.clear();
    const indexRoot = (r: THREE.Object3D | null) => {
      if (!r) return;
      r.traverse((obj) => {
        this.objectMap.set(obj.uuid, obj);
      });
    };
    indexRoot(this.assetRoot);
    for (const extra of this.extraRoots) {
      indexRoot(extra);
    }
  }

  public buildSceneTree(modifiedMaterialUuids: Set<string>): SceneNodeInfo[] {
    this.rebuildObjectMap();
    const roots: SceneNodeInfo[] = [];

    const visit = (obj: THREE.Object3D): SceneNodeInfo => {
      const matUuids: string[] = [];
      let hasModifiedMaterial = false;
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          matUuids.push(m.uuid);
          if (modifiedMaterialUuids.has(m.uuid)) {
            hasModifiedMaterial = true;
          }
        }
      }

      const kind = classifyNode(obj);
      const fallbackName = `${kind}_${obj.id}`;

      return {
        uuid: obj.uuid,
        name: obj.name?.trim() || fallbackName,
        kind,
        visible: obj.visible,
        materialUuids: matUuids,
        hasModifiedMaterial,
        // Hide internal DirectionalLight/SpotLight target child objects from Outliner clutter
        children: (obj as THREE.Light).isLight ? [] : obj.children.map(visit),
      };
    };

    if (this.assetRoot) {
      roots.push(visit(this.assetRoot));
    }
    for (const extra of this.extraRoots) {
      if (extra.children.length > 0) {
        roots.push(visit(extra));
      }
    }

    return roots;
  }

  public getObjectByUuid(uuid: string | null): THREE.Object3D | null {
    if (!uuid) return null;
    return this.objectMap.get(uuid) ?? null;
  }

  public getSelectedObject(): THREE.Object3D | null {
    return this.selectedObject;
  }

  public selectByUuid(uuid: string | null): {
    objectUuid: string | null;
    firstMaterialUuid: string | null;
  } {
    this.disposeOverlayMesh();
    if (!uuid) {
      this.selectedObject = null;
      return { objectUuid: null, firstMaterialUuid: null };
    }

    const obj = this.objectMap.get(uuid) ?? null;
    this.selectedObject = obj;

    if (!obj) {
      return { objectUuid: null, firstMaterialUuid: null };
    }

    this.createOverlayForObject(obj);

    let firstMaterialUuid: string | null = null;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.material) {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      firstMaterialUuid = mat?.uuid ?? null;
    }

    return { objectUuid: obj.uuid, firstMaterialUuid };
  }

  public clearSelection(): void {
    this.selectedObject = null;
    this.disposeOverlayMesh();
  }

  public pickAtClientPoint(
    clientX: number,
    clientY: number,
    domElement: HTMLElement,
    camera: THREE.Camera,
    pickLightFn?: (raycaster: THREE.Raycaster) => { uuid: string; distance: number } | null,
  ): { objectUuid: string | null; firstMaterialUuid: string | null } {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { objectUuid: null, firstMaterialUuid: null };
    }

    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, camera);

    const lightHit = pickLightFn ? pickLightFn(this.raycaster) : null;

    const targets: THREE.Object3D[] = [];
    if (this.assetRoot) targets.push(this.assetRoot);
    for (const extra of this.extraRoots) {
      targets.push(extra);
    }

    let visibleHit: THREE.Intersection | undefined;
    if (targets.length > 0) {
      const hits = this.raycaster.intersectObjects(targets, true);
      visibleHit = hits.find((hit) => this.isEffectivelyVisible(hit.object));
    }

    // Depth-compare light helper hit vs mesh hit so lights behind geometry never steal clicks!
    if (lightHit && (!visibleHit || lightHit.distance <= visibleHit.distance + 0.08)) {
      return this.selectByUuid(lightHit.uuid);
    }

    if (!visibleHit) {
      this.clearSelection();
      return { objectUuid: null, firstMaterialUuid: null };
    }

    return this.selectByUuid(visibleHit.object.uuid);
  }

  public toggleVisibility(uuid: string): boolean {
    const obj = this.objectMap.get(uuid);
    if (!obj) return false;
    obj.visible = !obj.visible;
    if (this.selectedObject === obj && this.overlayMesh) {
      this.overlayMesh.visible = obj.visible;
    }
    return obj.visible;
  }

  public hideSelected(): boolean {
    if (!this.selectedObject || this.selectedObject === this.assetRoot) return false;
    this.selectedObject.visible = false;
    if (this.overlayMesh) this.overlayMesh.visible = false;
    return true;
  }

  public unhideAll(): number {
    let count = 0;
    this.objectMap.forEach((obj) => {
      if (!obj.visible) {
        obj.visible = true;
        count += 1;
      }
    });
    if (this.overlayMesh && this.selectedObject) {
      this.overlayMesh.visible = true;
    }
    return count;
  }

  public getSelectedBoundingBox(): THREE.Box3 | null {
    if (!this.selectedObject) return null;
    this.selectedObject.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.selectedObject);
    if (!box.isEmpty()) return box;
    // Synthesize a comfortable framing box around lights / empties
    const worldPos = new THREE.Vector3();
    this.selectedObject.getWorldPosition(worldPos);
    return new THREE.Box3().setFromCenterAndSize(worldPos, new THREE.Vector3(2.4, 2.4, 2.4));
  }

  public getOverlayGroup(): THREE.Group {
    return this.overlayGroup;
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
    this.tintMaterial.opacity = clamped;
    this.tintMaterial.visible = clamped > 0.002;
    this.edgeMaterial.opacity = Math.min(0.95, 0.35 + clamped * 1.1);
  }

  public getSelectionOpacity(): number {
    return this.selectionOpacity;
  }

  public updateOverlayTransform(): void {
    if (!this.selectedObject || !this.overlayMesh) return;

    const visible = this.overlayVisible && this.isEffectivelyVisible(this.selectedObject);
    this.overlayMesh.visible = visible;
    if (!visible) return;

    if (this.overlayMesh instanceof THREE.Box3Helper) {
      this.selectedObject.updateMatrixWorld(true);
      this.overlayMesh.box.setFromObject(this.selectedObject);
    } else {
      this.selectedObject.updateMatrixWorld(true);
      this.overlayMesh.matrixAutoUpdate = false;
      this.overlayMesh.matrix.copy(this.selectedObject.matrixWorld);
      this.overlayMesh.matrixWorldNeedsUpdate = true;
    }
  }

  private createOverlayForObject(obj: THREE.Object3D): void {
    // Lights use their dedicated LightHelper + TransformControls gizmo (no Box3Helper needed)
    if ((obj as THREE.Light).isLight) {
      return;
    }

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && !(obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const container = new THREE.Group();
      container.name = '__PreviewLab_SelectionContainer';

      // Subtle translucent surface tint (borrows geometry, does not scale into camera!)
      const tintMesh = new THREE.Mesh(mesh.geometry, this.tintMaterial);
      tintMesh.name = '__PreviewLab_SelectionTint';
      tintMesh.frustumCulled = false;
      tintMesh.userData.borrowsGeometry = true;
      container.add(tintMesh);

      // Crisp Blender orange crease edges (fallback to subtle silhouette wireframe if smooth sphere)
      const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, 18);
      if (edgesGeo.getAttribute('position').count > 0) {
        const edges = new THREE.LineSegments(edgesGeo, this.edgeMaterial);
        edges.name = '__PreviewLab_SelectionEdges';
        edges.frustumCulled = false;
        container.add(edges);
      } else {
        edgesGeo.dispose();
      }

      this.overlayMesh = container;
      this.overlayGroup.add(container);
      this.updateOverlayTransform();
      return;
    }

    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (!box.isEmpty()) {
      const helper = new THREE.Box3Helper(box, new THREE.Color('#ff9c2a'));
      helper.name = '__PreviewLab_SelectionBox';
      this.overlayMesh = helper;
      this.overlayGroup.add(helper);
    }
  }

  private isEffectivelyVisible(obj: THREE.Object3D): boolean {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      if (!curr.visible) return false;
      curr = curr.parent;
    }
    return true;
  }

  private disposeOverlayMesh(): void {
    if (!this.overlayMesh) return;
    this.overlayGroup.remove(this.overlayMesh);
    if (this.overlayMesh instanceof THREE.Box3Helper) {
      this.overlayMesh.dispose();
    } else if (this.overlayMesh instanceof THREE.LineSegments) {
      this.overlayMesh.geometry.dispose();
    } else if (this.overlayMesh instanceof THREE.Group) {
      this.overlayMesh.children.forEach((child) => {
        if (child instanceof THREE.LineSegments) {
          child.geometry.dispose();
        }
      });
    }
    this.overlayMesh = null;
  }

  public dispose(): void {
    this.disposeOverlayMesh();
    this.tintMaterial.dispose();
    this.edgeMaterial.dispose();
    this.scene.remove(this.overlayGroup);
  }
}
