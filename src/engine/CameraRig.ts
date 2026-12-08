import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  CameraProjection,
  CameraSnapshot,
  CameraViewPreset,
  NavigationMode,
} from '@/types/lab';

interface CameraTransition {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startTime: number;
  durationMs: number;
}

export class CameraRig {
  public readonly perspectiveCamera: THREE.PerspectiveCamera;
  public readonly orthographicCamera: THREE.OrthographicCamera;
  public activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  public readonly controls: OrbitControls;

  private projection: CameraProjection = 'perspective';
  private navigationMode: NavigationMode = 'blender';
  private aspect = 16 / 9;
  private domElement: HTMLElement;
  private transition: CameraTransition | null = null;
  private orthoFrustumHeight = 4;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onKeyChangeBound: (e: KeyboardEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;

  constructor(domElement: HTMLElement, width: number, height: number) {
    this.domElement = domElement;
    this.aspect = Math.max(width, 1) / Math.max(height, 1);

    this.perspectiveCamera = new THREE.PerspectiveCamera(45, this.aspect, 0.01, 2000);
    this.perspectiveCamera.position.set(3.2, 2.2, 3.8);

    const halfH = this.orthoFrustumHeight / 2;
    const halfW = halfH * this.aspect;
    this.orthographicCamera = new THREE.OrthographicCamera(
      -halfW,
      halfW,
      halfH,
      -halfH,
      -500,
      2000,
    );
    this.orthographicCamera.position.copy(this.perspectiveCamera.position);

    this.activeCamera = this.perspectiveCamera;

    this.controls = new OrbitControls(this.activeCamera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 500;
    this.controls.target.set(0, 0.9, 0);

    this.applyNavigationMode('blender', false, false);

    // Cancel smooth view transition if user manually grabs the viewport
    this.controls.addEventListener('start', () => {
      this.transition = null;
    });

    this.onPointerDownBound = (e: PointerEvent) => {
      if (this.navigationMode === 'blender') {
        this.applyNavigationMode('blender', e.shiftKey, e.ctrlKey, e.altKey);
      }
    };

    this.onKeyChangeBound = (e: KeyboardEvent) => {
      if (this.navigationMode === 'blender') {
        this.applyNavigationMode('blender', e.shiftKey, e.ctrlKey, e.altKey);
      }
    };

    this.onContextMenuBound = (e: MouseEvent) => {
      e.preventDefault();
    };

    // Capture phase ensures OrbitControls sees updated mouseButtons before processing pointerdown
    domElement.addEventListener('pointerdown', this.onPointerDownBound, true);
    domElement.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('keydown', this.onKeyChangeBound);
    window.addEventListener('keyup', this.onKeyChangeBound);
  }

  public setNavigationMode(mode: NavigationMode): void {
    this.navigationMode = mode;
    this.applyNavigationMode(mode, false, false, false);
  }

  private applyNavigationMode(
    mode: NavigationMode,
    shiftKey: boolean,
    ctrlKey: boolean,
    altKey = false,
  ): void {
    if (mode === 'orbit') {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
      return;
    }

    // Authentic Blender navigation with smart trackpad Alt+LMB fallback:
    // - MMB = Orbit, Shift+MMB = Pan, Ctrl+MMB = Zoom
    // - Alt+LMB = Orbit, Alt+Shift+LMB = Pan (trackpad ergonomic fallback)
    // - Plain LMB = disabled in OrbitControls so raycasting selection works cleanly
    const middleAction = shiftKey
      ? THREE.MOUSE.PAN
      : ctrlKey
        ? THREE.MOUSE.DOLLY
        : THREE.MOUSE.ROTATE;

    const leftAction = altKey
      ? shiftKey
        ? THREE.MOUSE.PAN
        : THREE.MOUSE.ROTATE
      : (null as unknown as THREE.MOUSE);

    this.controls.mouseButtons = {
      LEFT: leftAction,
      MIDDLE: middleAction,
      RIGHT: THREE.MOUSE.PAN,
    };
  }

  public setProjection(next: CameraProjection): void {
    if (this.projection === next) return;
    const prevCam = this.activeCamera;
    const target = this.controls.target;
    const distance = prevCam.position.distanceTo(target);

    if (next === 'orthographic') {
      this.orthographicCamera.position.copy(this.perspectiveCamera.position);
      this.orthographicCamera.quaternion.copy(this.perspectiveCamera.quaternion);

      const vFovRad = THREE.MathUtils.degToRad(this.perspectiveCamera.fov);
      this.orthoFrustumHeight = Math.max(0.1, 2 * distance * Math.tan(vFovRad / 2));
      this.updateOrthoFrustum();
      this.orthographicCamera.zoom = 1;
      this.orthographicCamera.updateProjectionMatrix();
      this.activeCamera = this.orthographicCamera;
    } else {
      this.perspectiveCamera.position.copy(this.orthographicCamera.position);
      this.perspectiveCamera.quaternion.copy(this.orthographicCamera.quaternion);

      // Adjust perspective distance to preserve current ortho zoom framing
      const currentHeight = this.orthoFrustumHeight / Math.max(this.orthographicCamera.zoom, 0.01);
      const vFovRad = THREE.MathUtils.degToRad(this.perspectiveCamera.fov);
      const desiredDistance = currentHeight / (2 * Math.tan(vFovRad / 2));
      const dir = new THREE.Vector3()
        .subVectors(this.perspectiveCamera.position, target)
        .normalize();
      if (dir.lengthSq() > 0) {
        this.perspectiveCamera.position.copy(target).addScaledVector(dir, desiredDistance);
      }
      this.perspectiveCamera.updateProjectionMatrix();
      this.activeCamera = this.perspectiveCamera;
    }

    this.projection = next;
    this.controls.object = this.activeCamera;
    this.controls.update();
    // Dynamically adapt perspective near plane to current zoom distance (prevents close-up clipping on wide catalogs)
    if (this.projection === 'perspective') {
      const dist = Math.max(0.05, this.perspectiveCamera.position.distanceTo(this.controls.target));
      const targetNear = THREE.MathUtils.clamp(dist / 500, 0.002, 0.5);
      if (Math.abs(this.perspectiveCamera.near - targetNear) > targetNear * 0.25) {
        this.perspectiveCamera.near = targetNear;
        this.perspectiveCamera.updateProjectionMatrix();
      }
    }
  }

  public setFov(fov: number): void {
    this.perspectiveCamera.fov = THREE.MathUtils.clamp(fov, 15, 110);
    this.perspectiveCamera.updateProjectionMatrix();
  }

  public getProjection(): CameraProjection {
    return this.projection;
  }

  public getFov(): number {
    return this.perspectiveCamera.fov;
  }

  public resize(width: number, height: number): void {
    this.aspect = Math.max(width, 1) / Math.max(height, 1);
    this.perspectiveCamera.aspect = this.aspect;
    this.perspectiveCamera.updateProjectionMatrix();
    this.updateOrthoFrustum();
  }

  private updateOrthoFrustum(): void {
    const halfH = this.orthoFrustumHeight / 2;
    const halfW = halfH * this.aspect;
    this.orthographicCamera.left = -halfW;
    this.orthographicCamera.right = halfW;
    this.orthographicCamera.top = halfH;
    this.orthographicCamera.bottom = -halfH;
    this.orthographicCamera.updateProjectionMatrix();
  }

  public frameBox(box: THREE.Box3, instant = false): void {
    if (box.isEmpty()) return;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    const maxDim = Math.max(size.x, size.y, size.z, 0.05);
    const fovRad = THREE.MathUtils.degToRad(this.perspectiveCamera.fov);
    const distance = (maxDim / (2 * Math.tan(fovRad / 2))) * 1.65;

    const currentDir = new THREE.Vector3()
      .subVectors(this.activeCamera.position, this.controls.target)
      .normalize();
    if (currentDir.lengthSq() < 0.0001) {
      currentDir.set(0.65, 0.45, 0.78).normalize();
    }

    const endPos = center.clone().addScaledVector(currentDir, distance);

    // Scale orbit limits & ortho clipping proportionally to scene bounds (supports tiny & large catalog GLBs!)
    this.controls.minDistance = Math.max(0.01, maxDim * 0.04);
    this.controls.maxDistance = Math.max(500, distance * 20);

    // Update ortho frustum size and depth range to comfortably fit the framed bounding box
    this.orthoFrustumHeight = maxDim * 1.65;
    this.orthographicCamera.near = -Math.max(500, distance * 12);
    this.orthographicCamera.far = Math.max(2000, distance * 30);
    this.orthographicCamera.zoom = 1;
    this.updateOrthoFrustum();

    this.perspectiveCamera.near = Math.max(0.002, distance / 600);
    this.perspectiveCamera.far = Math.max(500, distance * 80);
    this.perspectiveCamera.updateProjectionMatrix();

    if (instant) {
      this.transition = null;
      this.activeCamera.position.copy(endPos);
      this.controls.target.copy(center);
      this.controls.update();
    } else {
      this.startTransition(endPos, center, 260);
    }
  }

  public setViewPreset(preset: CameraViewPreset, instant = false): void {
    const target = this.controls.target.clone();
    const distance = Math.max(this.activeCamera.position.distanceTo(target), this.controls.minDistance * 2);

    const dirMap: Record<CameraViewPreset, THREE.Vector3> = {
      front: new THREE.Vector3(0, 0, 1),
      back: new THREE.Vector3(0, 0, -1),
      right: new THREE.Vector3(1, 0, 0),
      left: new THREE.Vector3(-1, 0, 0),
      top: new THREE.Vector3(0, 1, 0.0001),
      bottom: new THREE.Vector3(0, -1, 0.0001),
      iso: new THREE.Vector3(0.62, 0.44, 0.65),
    };

    const dir = dirMap[preset].clone().normalize();
    const endPos = target.clone().addScaledVector(dir, distance);
    if (instant) {
      this.transition = null;
      this.activeCamera.position.copy(endPos);
      this.controls.target.copy(target);
      this.controls.update();
    } else {
      this.startTransition(endPos, target, 240);
    }
  }

  public setPose(position?: [number, number, number], target?: [number, number, number], instant = true): void {
    const endPos = position
      ? new THREE.Vector3(position[0], position[1], position[2])
      : this.activeCamera.position.clone();
    const endTarget = target
      ? new THREE.Vector3(target[0], target[1], target[2])
      : this.controls.target.clone();
    if (instant) {
      this.transition = null;
      this.activeCamera.position.copy(endPos);
      this.controls.target.copy(endTarget);
      this.controls.update();
    } else {
      this.startTransition(endPos, endTarget, 240);
    }
  }

  private startTransition(endPos: THREE.Vector3, endTarget: THREE.Vector3, durationMs: number): void {
    this.transition = {
      startPos: this.activeCamera.position.clone(),
      endPos,
      startTarget: this.controls.target.clone(),
      endTarget,
      startTime: performance.now(),
      durationMs,
    };
  }

  public update(): void {
    if (this.transition) {
      const elapsed = performance.now() - this.transition.startTime;
      const t = Math.min(1, elapsed / this.transition.durationMs);
      // Smooth cubic ease-out
      const eased = 1 - (1 - t) ** 3;
      this.activeCamera.position.lerpVectors(
        this.transition.startPos,
        this.transition.endPos,
        eased,
      );
      this.controls.target.lerpVectors(
        this.transition.startTarget,
        this.transition.endTarget,
        eased,
      );
      if (t >= 1) {
        this.transition = null;
      }
    }
    this.controls.update();
    // Dynamically adapt perspective near plane to current zoom distance (prevents close-up clipping on wide catalogs)
    if (this.projection === 'perspective') {
      const dist = Math.max(0.05, this.perspectiveCamera.position.distanceTo(this.controls.target));
      const targetNear = THREE.MathUtils.clamp(dist / 500, 0.002, 0.5);
      if (Math.abs(this.perspectiveCamera.near - targetNear) > targetNear * 0.25) {
        this.perspectiveCamera.near = targetNear;
        this.perspectiveCamera.updateProjectionMatrix();
      }
    }
  }

  public getSnapshot(): CameraSnapshot {
    const pos = this.activeCamera.position;
    const tgt = this.controls.target;
    return {
      projection: this.projection,
      fov: Number(this.perspectiveCamera.fov.toFixed(1)),
      position: [Number(pos.x.toFixed(3)), Number(pos.y.toFixed(3)), Number(pos.z.toFixed(3))],
      target: [Number(tgt.x.toFixed(3)), Number(tgt.y.toFixed(3)), Number(tgt.z.toFixed(3))],
    };
  }

  public dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.onPointerDownBound, true);
    this.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('keydown', this.onKeyChangeBound);
    window.removeEventListener('keyup', this.onKeyChangeBound);
    this.controls.dispose();
  }
}
