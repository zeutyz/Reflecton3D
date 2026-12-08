import * as THREE from 'three';

/**
 * Blender-faithful 3D Cursor for Reflecton3D.
 * - Shift + Right-Click places the 3D Cursor on any surface (raycast hit) or ground plane (y = 0).
 * - Shift + C resets the 3D Cursor to the world origin (0, 0, 0).
 * - Serves as the spawn origin for newly added objects and lights.
 * - Billboarded red/white dashed ring + crisp 3D crosshair maintain constant readable screen size.
 */
export class Cursor3DManager {
  private readonly scene: THREE.Scene;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  public readonly root = new THREE.Group();
  private readonly billboardRing = new THREE.Group();
  private readonly crosshair: THREE.LineSegments;

  private positionVec = new THREE.Vector3(0, 0, 0);
  private surfaceNormal = new THREE.Vector3(0, 1, 0);
  private visible = true;

  private readonly disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root.name = '__Reflecton3D_Cursor3D';
    this.root.renderOrder = 999;

    // 1. Alternating Red & White segmented circle (Blender's signature 3D Cursor ring)
    const segments = 24;
    const radius = 0.14;
    const redPositions: number[] = [];
    const whitePositions: number[] = [];

    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const target = i % 2 === 0 ? redPositions : whitePositions;
      target.push(
        Math.cos(a0) * radius,
        Math.sin(a0) * radius,
        0,
        Math.cos(a1) * radius,
        Math.sin(a1) * radius,
        0,
      );
    }

    const redGeo = new THREE.BufferGeometry();
    redGeo.setAttribute('position', new THREE.Float32BufferAttribute(redPositions, 3));
    const redMat = new THREE.LineBasicMaterial({
      color: '#ff4242',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    });
    const redRing = new THREE.LineSegments(redGeo, redMat);
    redRing.renderOrder = 1000;

    const whiteGeo = new THREE.BufferGeometry();
    whiteGeo.setAttribute('position', new THREE.Float32BufferAttribute(whitePositions, 3));
    const whiteMat = new THREE.LineBasicMaterial({
      color: '#ffffff',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    });
    const whiteRing = new THREE.LineSegments(whiteGeo, whiteMat);
    whiteRing.renderOrder = 1000;

    // Outer subtle dark halo ring for crisp legibility on bright bounce cards/cycloramas
    const haloPts: number[] = [];
    const haloR = radius * 1.08;
    for (let i = 0; i < 32; i++) {
      const a0 = (i / 32) * Math.PI * 2;
      const a1 = ((i + 1) / 32) * Math.PI * 2;
      haloPts.push(
        Math.cos(a0) * haloR,
        Math.sin(a0) * haloR,
        0,
        Math.cos(a1) * haloR,
        Math.sin(a1) * haloR,
        0,
      );
    }
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloPts, 3));
    const haloMat = new THREE.LineBasicMaterial({
      color: '#111111',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.55,
    });
    const haloRing = new THREE.LineSegments(haloGeo, haloMat);
    haloRing.renderOrder = 998;

    this.billboardRing.add(haloRing, redRing, whiteRing);

    // 2. Thin 3-axis crosshair centered at cursor origin (extends slightly past ring)
    const arm = 0.24;
    const gap = 0.045;
    const crossPts = [
      // X
      -arm, 0, 0, -gap, 0, 0,
      gap, 0, 0, arm, 0, 0,
      // Y
      0, -arm, 0, 0, -gap, 0,
      0, gap, 0, 0, arm, 0,
      // Z
      0, 0, -arm, 0, 0, -gap,
      0, 0, gap, 0, 0, arm,
    ];
    const crossGeo = new THREE.BufferGeometry();
    crossGeo.setAttribute('position', new THREE.Float32BufferAttribute(crossPts, 3));
    const crossMat = new THREE.LineBasicMaterial({
      color: '#1f1f1f',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.85,
    });
    this.crosshair = new THREE.LineSegments(crossGeo, crossMat);
    this.crosshair.renderOrder = 999;

    // Bright inner crosshair overlay
    const innerPts = [
      -arm * 0.92, 0, 0, -gap, 0, 0,
      gap, 0, 0, arm * 0.92, 0, 0,
      0, -arm * 0.92, 0, 0, -gap, 0,
      0, gap, 0, 0, arm * 0.92, 0,
    ];
    const innerGeo = new THREE.BufferGeometry();
    innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPts, 3));
    const innerMat = new THREE.LineBasicMaterial({
      color: '#ececec',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.9,
    });
    const innerCross = new THREE.LineSegments(innerGeo, innerMat);
    innerCross.renderOrder = 1001;
    this.billboardRing.add(innerCross);

    this.disposables.push(
      redGeo,
      redMat,
      whiteGeo,
      whiteMat,
      haloGeo,
      haloMat,
      crossGeo,
      crossMat,
      innerGeo,
      innerMat,
    );

    this.root.add(this.billboardRing, this.crosshair);
    this.scene.add(this.root);
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.visible = visible;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setPosition(x: number, y: number, z: number, normal?: THREE.Vector3): [number, number, number] {
    this.positionVec.set(x, y, z);
    this.root.position.copy(this.positionVec);
    if (normal && normal.lengthSq() > 0.0001) {
      this.surfaceNormal.copy(normal).normalize();
    }
    return this.getSnapshot();
  }

  public reset(): [number, number, number] {
    this.surfaceNormal.set(0, 1, 0);
    return this.setPosition(0, 0, 0);
  }

  public getPosition(): THREE.Vector3 {
    return this.positionVec.clone();
  }

  public getSurfaceNormal(): THREE.Vector3 {
    return this.surfaceNormal.clone();
  }

  public getSnapshot(): [number, number, number] {
    return [
      Number(this.positionVec.x.toFixed(3)),
      Number(this.positionVec.y.toFixed(3)),
      Number(this.positionVec.z.toFixed(3)),
    ];
  }

  public isAtOrigin(): boolean {
    return this.positionVec.lengthSq() < 1e-6;
  }

  /**
   * Blender Shift+RMB placement: snaps to the exact surface point under the mouse cursor
   * (recording surface normal), or intersects the y=0 ground plane if clicking empty space.
   */
  public placeAtClientPoint(
    clientX: number,
    clientY: number,
    domElement: HTMLElement,
    camera: THREE.Camera,
    pickableRoots: (THREE.Object3D | null | undefined)[],
  ): [number, number, number] {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return this.getSnapshot();

    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, camera);

    const isEffectivelyVisible = (obj: THREE.Object3D): boolean => {
      let curr: THREE.Object3D | null = obj;
      while (curr) {
        if (!curr.visible) return false;
        curr = curr.parent;
      }
      return true;
    };

    const targets = pickableRoots.filter((r): r is THREE.Object3D => Boolean(r && r.visible));
    if (targets.length > 0) {
      const hits = this.raycaster.intersectObjects(targets, true);
      const validHit = hits.find((h) => h.object instanceof THREE.Mesh && isEffectivelyVisible(h.object));
      if (validHit) {
        const normal = new THREE.Vector3(0, 1, 0);
        if (validHit.face) {
          normal
            .copy(validHit.face.normal)
            .transformDirection(validHit.object.matrixWorld)
            .normalize();
        }
        return this.setPosition(validHit.point.x, validHit.point.y, validHit.point.z, normal);
      }
    }

    // Empty viewport space -> project onto horizontal ground plane (y = 0)
    const groundHit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, groundHit)) {
      // Clamp extreme horizon intersections to a sane studio radius
      if (groundHit.length() <= 60) {
        return this.setPosition(groundHit.x, 0, groundHit.z, new THREE.Vector3(0, 1, 0));
      }
    }

    // Fallback: view-facing plane passing through current cursor position
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const viewPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, this.positionVec);
    const fallbackHit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(viewPlane, fallbackHit)) {
      return this.setPosition(fallbackHit.x, fallbackHit.y, fallbackHit.z);
    }

    return this.getSnapshot();
  }

  /**
   * Keeps the 3D Cursor billboarded to the camera with a crisp, constant screen-space size.
   */
  public updateForCamera(camera: THREE.Camera): void {
    if (!this.visible) return;
    this.billboardRing.quaternion.copy(camera.quaternion);

    let scaleFactor = 1;
    if (camera instanceof THREE.PerspectiveCamera) {
      const dist = camera.position.distanceTo(this.positionVec);
      scaleFactor = Math.max(0.25, dist * 0.16);
    } else if (camera instanceof THREE.OrthographicCamera) {
      const span = (camera.top - camera.bottom) / Math.max(camera.zoom, 0.01);
      scaleFactor = Math.max(0.25, span * 0.14);
    }
    this.root.scale.setScalar(scaleFactor);
  }

  public dispose(): void {
    this.scene.remove(this.root);
    this.disposables.forEach((d) => d.dispose());
  }
}
