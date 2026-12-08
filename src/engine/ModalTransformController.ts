import * as THREE from 'three';
import type {
  ModalAxisConstraint,
  ModalTransformState,
  TransformSpace,
} from '@/types/lab';

export interface BasisAxes {
  x: THREE.Vector3;
  y: THREE.Vector3;
  z: THREE.Vector3;
}

/**
 * Computes orthonormal world-space basis axes (X, Y, Z) for Global, Local, or Normal orientation.
 */
export function computeOrientationBasis(
  orientation: TransformSpace,
  obj: THREE.Object3D,
  fallbackNormal?: THREE.Vector3,
): BasisAxes {
  if (orientation === 'global') {
    return {
      x: new THREE.Vector3(1, 0, 0),
      y: new THREE.Vector3(0, 1, 0),
      z: new THREE.Vector3(0, 0, 1),
    };
  }

  obj.updateMatrixWorld(true);
  const worldQuat = new THREE.Quaternion();
  obj.getWorldQuaternion(worldQuat);

  if (orientation === 'local') {
    return {
      x: new THREE.Vector3(1, 0, 0).applyQuaternion(worldQuat).normalize(),
      y: new THREE.Vector3(0, 1, 0).applyQuaternion(worldQuat).normalize(),
      z: new THREE.Vector3(0, 0, 1).applyQuaternion(worldQuat).normalize(),
    };
  }

  // 'normal' orientation: align +Z to the object's dominant surface normal (or last hit normal)
  const nz = new THREE.Vector3(0, 0, 0);
  if (obj instanceof THREE.Mesh && obj.geometry) {
    const normAttr = obj.geometry.getAttribute('normal');
    if (normAttr && normAttr.count > 0) {
      const normalMat = new THREE.Matrix3().getNormalMatrix(obj.matrixWorld);
      const step = Math.max(1, Math.floor(normAttr.count / 32));
      const tmp = new THREE.Vector3();
      for (let i = 0; i < normAttr.count; i += step) {
        tmp.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat);
        nz.add(tmp);
      }
    }
  }

  // Symmetric meshes (cubes, spheres) average to ~0 -> use surface hit normal or local +Z
  if (nz.lengthSq() < 0.01) {
    if (fallbackNormal && fallbackNormal.lengthSq() > 0.01) {
      nz.copy(fallbackNormal).normalize();
    } else {
      nz.set(0, 0, 1).applyQuaternion(worldQuat).normalize();
    }
  } else {
    nz.normalize();
  }

  const refUp = Math.abs(nz.y) > 0.96 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const nx = new THREE.Vector3().crossVectors(refUp, nz).normalize();
  const ny = new THREE.Vector3().crossVectors(nz, nx).normalize();

  return { x: nx, y: ny, z: nz };
}

/**
 * Blender-faithful Modal Transform Engine (G = Move, R = Rotate, S = Scale).
 * Supports:
 * - Immediate mouse-driven transform on key press (G / R / S)
 * - Axis lock (X / Y / Z) with Blender double-tap (XX / YY / ZZ) toggling Global <-> Local
 * - Axis exclusion / Plane lock (Shift+X -> YZ, Shift+Y -> XZ, Shift+Z -> XY)
 * - Global, Local, and Normal orientation spaces
 * - Live Blender-colored 3D axis guide lines (Red X, Green Y, Blue Z)
 * - Direct keyboard numeric typing (e.g., G -> Y -> 1.5 -> Enter, R -> Z -> 45 -> Enter)
 * - LMB / Enter to confirm, RMB / Escape to cancel and restore original transform
 */
export class ModalTransformController {
  private readonly scene: THREE.Scene;
  private readonly domElement: HTMLElement;
  private readonly raycaster = new THREE.Raycaster();

  private readonly guideGroup = new THREE.Group();
  private readonly guideX: THREE.Line;
  private readonly guideY: THREE.Line;
  private readonly guideZ: THREE.Line;

  private active = false;
  private mode: 'translate' | 'rotate' | 'scale' = 'translate';
  private axisLock: ModalAxisConstraint = 'none';
  private baseOrientation: TransformSpace = 'global';
  private effectiveOrientation: TransformSpace = 'global';
  private axisTapCount = 0;
  private lastTappedAxis: 'x' | 'y' | 'z' | null = null;
  private numericInput = '';

  private target: THREE.Object3D | null = null;
  private camera: THREE.Camera | null = null;
  private fallbackNormal = new THREE.Vector3(0, 1, 0);

  private initialLocalPos = new THREE.Vector3();
  private initialLocalQuat = new THREE.Quaternion();
  private initialWorldQuat = new THREE.Quaternion();
  private initialLocalScale = new THREE.Vector3();
  private initialWorldPos = new THREE.Vector3();

  private startPointer = { x: 0, y: 0 };
  private lastPointer = { x: 0, y: 0 };
  private hasInitialPointer = false;
  private pivotScreen = { x: 0, y: 0 };
  private accumulatedAngleRad = 0;
  private lastMouseAngle = 0;

  private onStateChange: ((state: ModalTransformState) => void) | null = null;
  private onTransformUpdate: ((obj: THREE.Object3D) => void) | null = null;
  private onEnd: ((confirmed: boolean, obj: THREE.Object3D) => void) | null = null;

  constructor(scene: THREE.Scene, domElement: HTMLElement) {
    this.scene = scene;
    this.domElement = domElement;
    this.guideGroup.name = '__Reflecton3D_ModalAxisGuides';
    this.guideGroup.visible = false;

    const makeGuide = (color: string): THREE.Line => {
      const pts: THREE.Vector3[] = [];
      const steps = 24;
      const halfLen = 18;
      for (let i = 0; i <= steps; i++) {
        pts.push(new THREE.Vector3(-halfLen + (i / steps) * halfLen * 2, 0, 0));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 995;
      line.frustumCulled = false;
      line.visible = false;
      return line;
    };

    this.guideX = makeGuide('#ff4d4d');
    this.guideY = makeGuide('#5ee05e');
    this.guideZ = makeGuide('#4d94ff');
    this.guideGroup.add(this.guideX, this.guideY, this.guideZ);
    this.scene.add(this.guideGroup);
  }

  public setCallbacks(cbs: {
    onStateChange: (state: ModalTransformState) => void;
    onTransformUpdate: (obj: THREE.Object3D) => void;
    onEnd: (confirmed: boolean, obj: THREE.Object3D) => void;
  }): void {
    this.onStateChange = cbs.onStateChange;
    this.onTransformUpdate = cbs.onTransformUpdate;
    this.onEnd = cbs.onEnd;
  }

  public isActive(): boolean {
    return this.active;
  }

  public trackPointer(clientX: number, clientY: number): void {
    this.lastPointer = { x: clientX, y: clientY };
    this.hasInitialPointer = true;
    if (this.active) {
      this.applyPointerDelta(clientX, clientY);
    }
  }

  public start(params: {
    mode: 'translate' | 'rotate' | 'scale';
    target: THREE.Object3D;
    camera: THREE.Camera;
    orientation: TransformSpace;
    fallbackNormal?: THREE.Vector3;
  }): boolean {
    // Disallow modal scale on lights (same safety as Blender/Three.js lights)
    if (params.mode === 'scale' && (params.target as THREE.Light).isLight) {
      return false;
    }

    // If already active, switch mode cleanly keeping initial snapshot!
    if (this.active && this.target === params.target) {
      this.restoreInitial();
      this.mode = params.mode;
      this.axisLock = 'none';
      this.effectiveOrientation = this.baseOrientation;
      this.axisTapCount = 0;
      this.lastTappedAxis = null;
      this.numericInput = '';
      this.accumulatedAngleRad = 0;
      this.captureStartPointer(params.camera);
      this.updateAxisGuides();
      this.onTransformUpdate?.(this.target);
      this.emitState('0.00');
      return true;
    }

    this.active = true;
    this.mode = params.mode;
    this.target = params.target;
    this.camera = params.camera;
    this.baseOrientation = params.orientation;
    this.effectiveOrientation = params.orientation;
    this.axisLock = 'none';
    this.axisTapCount = 0;
    this.lastTappedAxis = null;
    this.numericInput = '';
    this.accumulatedAngleRad = 0;
    if (params.fallbackNormal) {
      this.fallbackNormal.copy(params.fallbackNormal);
    }

    params.target.updateMatrixWorld(true);
    this.initialLocalPos.copy(params.target.position);
    this.initialLocalQuat.copy(params.target.quaternion);
    params.target.getWorldQuaternion(this.initialWorldQuat);
    this.initialLocalScale.copy(params.target.scale);
    params.target.getWorldPosition(this.initialWorldPos);

    this.captureStartPointer(params.camera);
    this.guideGroup.visible = true;
    this.updateAxisGuides();
    this.emitState(this.mode === 'scale' ? '×1.00' : this.mode === 'rotate' ? '0.0°' : '0.00 m');
    return true;
  }

  private captureStartPointer(camera: THREE.Camera): void {
    const rect = this.domElement.getBoundingClientRect();
    const projected = this.initialWorldPos.clone().project(camera);
    this.pivotScreen = {
      x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
    };

    if (!this.hasInitialPointer) {
      this.lastPointer = {
        x: this.pivotScreen.x + 60,
        y: this.pivotScreen.y,
      };
    }
    this.startPointer = { ...this.lastPointer };
    this.lastMouseAngle = Math.atan2(
      this.startPointer.y - this.pivotScreen.y,
      this.startPointer.x - this.pivotScreen.x,
    );
  }

  public handleKeyDown(e: KeyboardEvent): boolean {
    if (!this.active || !this.target || !this.camera) return false;

    const key = e.key.toLowerCase();

    if (e.key === 'Escape') {
      e.preventDefault();
      this.cancel();
      return true;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      this.confirm();
      return true;
    }

    // Switch modal mode on the fly (G -> R -> S just like Blender!)
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (key === 'g') {
        e.preventDefault();
        this.start({
          mode: 'translate',
          target: this.target,
          camera: this.camera,
          orientation: this.baseOrientation,
        });
        return true;
      }
      if (key === 'r') {
        e.preventDefault();
        this.start({
          mode: 'rotate',
          target: this.target,
          camera: this.camera,
          orientation: this.baseOrientation,
        });
        return true;
      }
      if (key === 's') {
        e.preventDefault();
        this.start({
          mode: 'scale',
          target: this.target,
          camera: this.camera,
          orientation: this.baseOrientation,
        });
        return true;
      }
    }

    // Axis lock (X/Y/Z) & Axis exclusion (Shift+X/Y/Z)
    if ((key === 'x' || key === 'y' || key === 'z') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.toggleAxisConstraint(key, e.shiftKey);
      return true;
    }

    // Direct numeric typing: digits, decimal point, sign flip '-', Backspace
    if (/^[0-9.]$/.test(e.key)) {
      e.preventDefault();
      if (e.key === '.' && this.numericInput.includes('.')) return true;
      this.numericInput += e.key;
      this.applyCurrentTransform();
      return true;
    }

    if (e.key === '-') {
      e.preventDefault();
      if (this.numericInput.startsWith('-')) {
        this.numericInput = this.numericInput.slice(1);
      } else {
        this.numericInput = '-' + this.numericInput;
      }
      this.applyCurrentTransform();
      return true;
    }

    if (e.key === 'Backspace') {
      e.preventDefault();
      this.numericInput = this.numericInput.slice(0, -1);
      this.applyCurrentTransform();
      return true;
    }

    return true; // Consume other keys cleanly while modal transform is active
  }

  public toggleAxisConstraint(axis: 'x' | 'y' | 'z', excludePlane: boolean): void {
    if (!this.active) return;

    if (excludePlane) {
      // Shift+X -> YZ plane, Shift+Y -> XZ plane, Shift+Z -> XY plane (no plane lock in rotate mode)
      if (this.mode === 'rotate') {
        this.axisLock = axis;
      } else {
        const planeMap: Record<'x' | 'y' | 'z', ModalAxisConstraint> = {
          x: 'yz',
          y: 'xz',
          z: 'xy',
        };
        const nextPlane = planeMap[axis];
        if (this.axisLock === nextPlane) {
          this.effectiveOrientation =
            this.effectiveOrientation === 'global' ? 'local' : 'global';
        } else {
          this.axisLock = nextPlane;
          this.effectiveOrientation = this.baseOrientation;
        }
      }
      this.axisTapCount = 1;
      this.lastTappedAxis = axis;
    } else {
      // Single-axis lock with Blender double-tap cycle:
      // 1st press: lock to baseOrientation (e.g. Global X)
      // 2nd press on same axis: flip Global <-> Local (or Normal -> Global)
      // 3rd press: release axis lock ('none')
      if (this.lastTappedAxis === axis && this.axisLock === axis) {
        if (this.axisTapCount === 1) {
          this.axisTapCount = 2;
          this.effectiveOrientation =
            this.effectiveOrientation === 'global' ? 'local' : 'global';
        } else {
          this.axisLock = 'none';
          this.axisTapCount = 0;
          this.lastTappedAxis = null;
          this.effectiveOrientation = this.baseOrientation;
        }
      } else {
        this.axisLock = axis;
        this.axisTapCount = 1;
        this.lastTappedAxis = axis;
        this.effectiveOrientation = this.baseOrientation;
      }
    }

    this.updateAxisGuides();
    this.applyCurrentTransform();
  }

  public confirm(): void {
    if (!this.active || !this.target) return;
    const obj = this.target;
    this.cleanupActiveState();
    this.onEnd?.(true, obj);
  }

  public cancel(): void {
    if (!this.active || !this.target) return;
    const obj = this.target;
    this.restoreInitial();
    this.onTransformUpdate?.(obj);
    this.cleanupActiveState();
    this.onEnd?.(false, obj);
  }

  private cleanupActiveState(): void {
    this.active = false;
    this.target = null;
    this.camera = null;
    this.axisLock = 'none';
    this.numericInput = '';
    this.guideGroup.visible = false;
    this.guideX.visible = false;
    this.guideY.visible = false;
    this.guideZ.visible = false;

    this.onStateChange?.({
      active: false,
      mode: 'translate',
      axisLock: 'none',
      orientation: this.baseOrientation,
      numericInput: '',
      readout: '',
    });
  }

  private restoreInitial(): void {
    if (!this.target) return;
    this.target.position.copy(this.initialLocalPos);
    this.target.quaternion.copy(this.initialLocalQuat);
    this.target.scale.copy(this.initialLocalScale);
    this.target.updateMatrixWorld(true);
  }

  private applyPointerDelta(clientX: number, clientY: number): void {
    if (this.mode === 'rotate') {
      const currAngle = Math.atan2(clientY - this.pivotScreen.y, clientX - this.pivotScreen.x);
      let dAngle = currAngle - this.lastMouseAngle;
      if (dAngle > Math.PI) dAngle -= Math.PI * 2;
      if (dAngle < -Math.PI) dAngle += Math.PI * 2;
      this.accumulatedAngleRad += dAngle;
      this.lastMouseAngle = currAngle;
    }
    this.applyCurrentTransform();
  }

  private getCurrentBasis(): BasisAxes {
    if (!this.target) {
      return {
        x: new THREE.Vector3(1, 0, 0),
        y: new THREE.Vector3(0, 1, 0),
        z: new THREE.Vector3(0, 0, 1),
      };
    }
    // Always compute basis from INITIAL orientation so locking local axis doesn't drift during rotation!
    const prevQuat = this.target.quaternion.clone();
    this.target.quaternion.copy(this.initialLocalQuat);
    const basis = computeOrientationBasis(
      this.effectiveOrientation,
      this.target,
      this.fallbackNormal,
    );
    this.target.quaternion.copy(prevQuat);
    return basis;
  }

  private updateAxisGuides(): void {
    this.guideX.visible = false;
    this.guideY.visible = false;
    this.guideZ.visible = false;

    if (!this.active || this.axisLock === 'none') return;

    const basis = this.getCurrentBasis();
    this.guideGroup.position.copy(this.initialWorldPos);
    const unitX = new THREE.Vector3(1, 0, 0);
    const setLineAxis = (line: THREE.Line, axis: THREE.Vector3) => {
      const dir = axis.clone().normalize();
      if (dir.x < -0.9999 && Math.abs(dir.y) < 1e-4 && Math.abs(dir.z) < 1e-4) {
        line.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
      } else {
        line.quaternion.setFromUnitVectors(unitX, dir);
      }
      line.visible = true;
    };

    if (this.axisLock === 'x' || this.axisLock === 'xy' || this.axisLock === 'xz') {
      setLineAxis(this.guideX, basis.x);
    }
    if (this.axisLock === 'y' || this.axisLock === 'xy' || this.axisLock === 'yz') {
      setLineAxis(this.guideY, basis.y);
    }
    if (this.axisLock === 'z' || this.axisLock === 'xz' || this.axisLock === 'yz') {
      setLineAxis(this.guideZ, basis.z);
    }
  }

  private raycastPlaneAt(clientX: number, clientY: number, plane: THREE.Plane): THREE.Vector3 | null {
    if (!this.camera) return null;
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, out) ? out : null;
  }

  private applyCurrentTransform(): void {
    if (!this.active || !this.target || !this.camera) return;

    const basis = this.getCurrentBasis();
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);

    const parsedNum =
      this.numericInput !== '' && this.numericInput !== '-' && this.numericInput !== '.'
        ? Number.parseFloat(this.numericInput)
        : Number.NaN;
    const hasNumeric = Number.isFinite(parsedNum);

    if (this.mode === 'translate') {
      let worldDelta = new THREE.Vector3();

      if (hasNumeric) {
        const axisVec =
          this.axisLock === 'x'
            ? basis.x
            : this.axisLock === 'y'
              ? basis.y
              : this.axisLock === 'z'
                ? basis.z
                : new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
        worldDelta.copy(axisVec).multiplyScalar(parsedNum);
      } else {
        let dragPlane: THREE.Plane;
        if (this.axisLock === 'yz') {
          dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(basis.x, this.initialWorldPos);
        } else if (this.axisLock === 'xz') {
          dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(basis.y, this.initialWorldPos);
        } else if (this.axisLock === 'xy') {
          dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(basis.z, this.initialWorldPos);
        } else if (this.axisLock === 'x' || this.axisLock === 'y' || this.axisLock === 'z') {
          const axisVec = basis[this.axisLock];
          const side = new THREE.Vector3().crossVectors(camDir, axisVec);
          const planeNormal =
            side.lengthSq() > 1e-4
              ? new THREE.Vector3().crossVectors(axisVec, side).normalize()
              : camDir.clone();
          dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
            planeNormal,
            this.initialWorldPos,
          );
        } else {
          dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, this.initialWorldPos);
        }

        const p0 = this.raycastPlaneAt(this.startPointer.x, this.startPointer.y, dragPlane);
        const p1 = this.raycastPlaneAt(this.lastPointer.x, this.lastPointer.y, dragPlane);
        if (p0 && p1) {
          worldDelta.subVectors(p1, p0);
          // Clamp extreme grazing-angle plane intersections to avoid horizon explosions
          const maxStudioDelta = 80;
          if (worldDelta.length() > maxStudioDelta) {
            worldDelta.setLength(maxStudioDelta);
          }
          if (this.axisLock === 'x' || this.axisLock === 'y' || this.axisLock === 'z') {
            const axisVec = basis[this.axisLock];
            const proj = worldDelta.dot(axisVec);
            worldDelta.copy(axisVec).multiplyScalar(proj);
          }
        }
      }

      const nextWorldPos = this.initialWorldPos.clone().add(worldDelta);
      if (this.target.parent) {
        this.target.parent.updateMatrixWorld(true);
        this.target.position.copy(this.target.parent.worldToLocal(nextWorldPos));
      } else {
        this.target.position.copy(nextWorldPos);
      }
      this.target.updateMatrixWorld(true);

      const signedMag =
        this.axisLock === 'x' || this.axisLock === 'y' || this.axisLock === 'z'
          ? worldDelta.dot(basis[this.axisLock])
          : worldDelta.length();
      const sign = signedMag >= 0 ? '+' : '';
      this.emitState(`${sign}${signedMag.toFixed(2)} m`);
    } else if (this.mode === 'rotate') {
      let worldAxis: THREE.Vector3;
      let angleRad: number;

      if (this.axisLock === 'x' || this.axisLock === 'y' || this.axisLock === 'z') {
        worldAxis = basis[this.axisLock].clone().normalize();
        if (hasNumeric) {
          angleRad = THREE.MathUtils.degToRad(parsedNum);
        } else {
          // Match screen rotation direction relative to camera viewing side
          const facingSign = worldAxis.dot(camDir) >= 0 ? 1 : -1;
          angleRad = this.accumulatedAngleRad * facingSign;
        }
      } else {
        worldAxis = camDir.clone().negate().normalize();
        angleRad = hasNumeric ? THREE.MathUtils.degToRad(parsedNum) : -this.accumulatedAngleRad;
      }

      const deltaWorldQuat = new THREE.Quaternion().setFromAxisAngle(worldAxis, angleRad);
      if (this.target.parent) {
        const parentWorldQuat = new THREE.Quaternion();
        this.target.parent.getWorldQuaternion(parentWorldQuat);
        const parentInv = parentWorldQuat.clone().invert();
        const nextLocalQuat = parentInv
          .multiply(deltaWorldQuat)
          .multiply(parentWorldQuat)
          .multiply(this.initialLocalQuat);
        this.target.quaternion.copy(nextLocalQuat);
      } else {
        this.target.quaternion.copy(deltaWorldQuat.multiply(this.initialLocalQuat));
      }
      this.target.updateMatrixWorld(true);

      const deg = THREE.MathUtils.radToDeg(angleRad);
      const sign = deg >= 0 ? '+' : '';
      this.emitState(`${sign}${deg.toFixed(1)}°`);
    } else {
      // Scale
      let factor = 1;
      if (hasNumeric) {
        factor = Math.abs(parsedNum) < 0.001 ? 0.001 : parsedNum;
      } else {
        const d0 = Math.max(
          16,
          Math.hypot(
            this.startPointer.x - this.pivotScreen.x,
            this.startPointer.y - this.pivotScreen.y,
          ),
        );
        const d1 = Math.hypot(
          this.lastPointer.x - this.pivotScreen.x,
          this.lastPointer.y - this.pivotScreen.y,
        );
        factor = Math.max(0.02, d1 / d0);
      }

      const sx =
        this.axisLock === 'none' ||
        this.axisLock === 'x' ||
        this.axisLock === 'xy' ||
        this.axisLock === 'xz'
          ? factor
          : 1;
      const sy =
        this.axisLock === 'none' ||
        this.axisLock === 'y' ||
        this.axisLock === 'xy' ||
        this.axisLock === 'yz'
          ? factor
          : 1;
      const sz =
        this.axisLock === 'none' ||
        this.axisLock === 'z' ||
        this.axisLock === 'xz' ||
        this.axisLock === 'yz'
          ? factor
          : 1;

      if (this.axisLock === 'none' || this.effectiveOrientation === 'local') {
        this.target.scale.set(
          Math.max(0.01, this.initialLocalScale.x * sx),
          Math.max(0.01, this.initialLocalScale.y * sy),
          Math.max(0.01, this.initialLocalScale.z * sz),
        );
      } else {
        // Project basis-space scale (Global or Normal) onto the object's initial world-rotated local axes!
        const localAxisX = new THREE.Vector3(1, 0, 0).applyQuaternion(this.initialWorldQuat).normalize();
        const localAxisY = new THREE.Vector3(0, 1, 0).applyQuaternion(this.initialWorldQuat).normalize();
        const localAxisZ = new THREE.Vector3(0, 0, 1).applyQuaternion(this.initialWorldQuat).normalize();

        const projectScale = (u: THREE.Vector3): number =>
          Math.hypot(
            sx * u.dot(basis.x),
            sy * u.dot(basis.y),
            sz * u.dot(basis.z),
          );

        const lx = projectScale(localAxisX);
        const ly = projectScale(localAxisY);
        const lz = projectScale(localAxisZ);

        this.target.scale.set(
          Math.max(0.01, this.initialLocalScale.x * lx),
          Math.max(0.01, this.initialLocalScale.y * ly),
          Math.max(0.01, this.initialLocalScale.z * lz),
        );
      }
      this.target.updateMatrixWorld(true);
      this.emitState(`×${factor.toFixed(2)}`);
    }

    this.onTransformUpdate?.(this.target);
  }

  private emitState(readout: string): void {
    this.onStateChange?.({
      active: this.active,
      mode: this.mode,
      axisLock: this.axisLock,
      orientation: this.effectiveOrientation,
      numericInput: this.numericInput,
      readout,
    });
  }

  public dispose(): void {
    this.cleanupActiveState();
    [this.guideX, this.guideY, this.guideZ].forEach((line) => {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    });
    this.scene.remove(this.guideGroup);
  }
}
