import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { TransformMode, TransformSpace } from '@/types/lab';

export class TransformController {
  private readonly scene: THREE.Scene;
  private readonly orbitControls: OrbitControls;
  private readonly controls: TransformControls;
  private readonly helperRoot: THREE.Object3D;

  private mode: TransformMode = 'translate';
  private space: TransformSpace = 'global';
  private attachedObject: THREE.Object3D | null = null;
  private dragging = false;
  private lastDragEndTime = 0;

  private onChangeCallback: ((obj: THREE.Object3D) => void) | null = null;
  private onDragEndCallback: ((obj: THREE.Object3D) => void) | null = null;

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    domElement: HTMLElement,
    orbitControls: OrbitControls,
  ) {
    this.scene = scene;
    this.orbitControls = orbitControls;

    this.controls = new TransformControls(camera, domElement);
    this.controls.setMode('translate');
    this.controls.setSpace('world');
    this.controls.setSize(0.75);

    this.helperRoot = this.controls.getHelper();
    this.helperRoot.name = '__PreviewLab_TransformControls';
    this.helperRoot.visible = false;
    this.scene.add(this.helperRoot);

    this.controls.addEventListener('dragging-changed', (event) => {
      const isDragging = Boolean(event.value);
      this.dragging = isDragging;
      this.orbitControls.enabled = !isDragging;
      if (!isDragging) {
        this.lastDragEndTime = performance.now();
        if (this.attachedObject) {
          this.onDragEndCallback?.(this.attachedObject);
        }
      }
    });

    this.controls.addEventListener('objectChange', () => {
      if (this.attachedObject) {
        this.onChangeCallback?.(this.attachedObject);
      }
    });
  }

  public getHelperRoot(): THREE.Object3D {
    return this.helperRoot;
  }

  public setOnChange(cb: (obj: THREE.Object3D) => void): void {
    this.onChangeCallback = cb;
  }

  public setOnDragEnd(cb: (obj: THREE.Object3D) => void): void {
    this.onDragEndCallback = cb;
  }

  public setCamera(camera: THREE.Camera): void {
    this.controls.camera = camera;
  }

  public isDraggingOrJustEnded(): boolean {
    return this.dragging || performance.now() - this.lastDragEndTime < 140;
  }

  public setMode(mode: TransformMode): void {
    this.mode = mode;
    if (mode === 'off') {
      this.controls.detach();
      this.helperRoot.visible = false;
      return;
    }

    // Lights do not use scale gizmo cleanly (use translate or rotate)
    const effectiveMode =
      mode === 'scale' && this.attachedObject && (this.attachedObject as THREE.Light).isLight
        ? 'translate'
        : mode;

    this.controls.setMode(effectiveMode);
    if (this.attachedObject) {
      this.controls.attach(this.attachedObject);
      this.helperRoot.visible = true;
    }
  }

  public setSpace(space: TransformSpace): void {
    this.space = space;
    this.controls.setSpace(space === 'global' ? 'world' : 'local');
  }

  public getMode(): TransformMode {
    return this.mode;
  }

  public getSpace(): TransformSpace {
    return this.space;
  }

  public attach(obj: THREE.Object3D | null): void {
    this.attachedObject = obj;
    if (!obj || this.mode === 'off') {
      this.controls.detach();
      this.helperRoot.visible = false;
      return;
    }

    const effectiveMode =
      this.mode === 'scale' && (obj as THREE.Light).isLight ? 'translate' : this.mode;
    this.controls.setMode(effectiveMode);
    this.controls.attach(obj);
    this.helperRoot.visible = true;
  }

  public detach(): void {
    this.attachedObject = null;
    this.controls.detach();
    this.helperRoot.visible = false;
  }

  public dispose(): void {
    this.detach();
    this.scene.remove(this.helperRoot);
    this.controls.dispose();
  }
}
