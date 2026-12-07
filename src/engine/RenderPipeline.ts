import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { RenderQualityState, RenderTier } from '@/types/lab';

function createSoftContactTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    const grad = ctx.createRadialGradient(c, c, size * 0.05, c, c, c);
    grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.52)');
    grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.24)');
    grad.addColorStop(0.78, 'rgba(0, 0, 0, 0.06)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.name = '__PreviewLab_ContactShadowMap';
  return tex;
}

export class RenderPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;

  // Ground shadow receiver + soft studio radial contact shadow
  private readonly shadowGroup = new THREE.Group();
  private readonly shadowCatcher: THREE.Mesh;
  private readonly contactDisc: THREE.Mesh;
  private readonly contactTex: THREE.CanvasTexture;

  private state: RenderQualityState;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    initialCamera: THREE.Camera,
    width: number,
    height: number,
    initialState: RenderQualityState,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.state = { ...initialState };

    const safeW = Math.max(width, 1);
    const safeH = Math.max(height, 1);

    // Use samples: 0 to avoid WebGL2 MSAA blit + transmissionRenderTarget driver flicker on Linux/Chromium
    this.renderTarget = new THREE.WebGLRenderTarget(safeW, safeH, {
      type: THREE.HalfFloatType,
      samples: 0,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(safeW, safeH);

    this.renderPass = new RenderPass(scene, initialCamera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(safeW, safeH),
      this.state.bloomStrength,
      this.state.bloomRadius,
      this.state.bloomThreshold,
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    // Studio Contact Shadow + Shadow Catcher Plane (FrontSide + polygonOffset prevents Z-fighting/flicker)
    this.shadowGroup.name = '__PreviewLab_ContactShadows';
    const catcherGeo = new THREE.PlaneGeometry(32, 32);
    const catcherMat = new THREE.ShadowMaterial({
      opacity: 0.3,
      depthWrite: false,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    this.shadowCatcher = new THREE.Mesh(catcherGeo, catcherMat);
    this.shadowCatcher.rotation.x = -Math.PI / 2;
    this.shadowCatcher.position.y = 0.001;
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.renderOrder = 1;

    this.contactTex = createSoftContactTexture(256);
    const discGeo = new THREE.PlaneGeometry(3.4, 3.4);
    const discMat = new THREE.MeshBasicMaterial({
      map: this.contactTex,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
    });
    this.contactDisc = new THREE.Mesh(discGeo, discMat);
    this.contactDisc.rotation.x = -Math.PI / 2;
    this.contactDisc.position.y = 0.0005;
    this.contactDisc.renderOrder = 0;

    this.shadowGroup.add(this.shadowCatcher, this.contactDisc);
    this.shadowGroup.visible = false; // Hidden until an asset is mounted
    this.scene.add(this.shadowGroup);

    this.applyState();
  }

  public getState(): RenderQualityState {
    return { ...this.state };
  }

  public setTier(tier: RenderTier): RenderQualityState {
    if (tier === 'studio-ultra') {
      this.state = {
        ...this.state,
        tier,
        // Keep Bloom opt-in to prevent GPU specular stutter/flashes on complex GLBs
        contactShadow: true,
        transmissionResolutionScale: 1.0,
      };
    } else if (tier === 'standard-web') {
      this.state = {
        ...this.state,
        tier,
        bloomEnabled: false,
        contactShadow: true,
        transmissionResolutionScale: 0.5,
      };
    } else {
      // basic-web: constrained mobile/basic renderer simulation
      this.state = {
        ...this.state,
        tier,
        bloomEnabled: false,
        contactShadow: false,
        transmissionResolutionScale: 0.25,
      };
    }

    this.applyState();
    return this.getState();
  }

  private hasAsset = false;

  public setHasAsset(hasAsset: boolean): void {
    this.hasAsset = hasAsset;
    this.applyState();
  }

  public updateSettings(patch: Partial<RenderQualityState>): RenderQualityState {
    this.state = { ...this.state, ...patch };
    this.applyState();
    return this.getState();
  }

  public fitShadowToAsset(box: THREE.Box3): void {
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const footprint = Math.max(size.x, size.z, 0.8) * 1.45;
    this.contactDisc.scale.set(footprint / 3.4, footprint / 3.4, 1);
    this.contactDisc.position.x = center.x;
    this.contactDisc.position.z = center.z;
    this.contactDisc.position.y = Math.max(0.0002, box.min.y + 0.0002);
    this.shadowCatcher.position.y = Math.max(0.0005, box.min.y + 0.0005);
  }

  public resize(width: number, height: number): void {
    const safeW = Math.max(width, 1);
    const safeH = Math.max(height, 1);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(safeW, safeH);
    this.bloomPass.resolution.set(safeW, safeH);
  }

  public render(camera: THREE.Camera, allowPostProcessing: boolean): void {
    const useComposer =
      allowPostProcessing &&
      this.state.tier === 'studio-ultra' &&
      this.state.bloomEnabled;

    if (useComposer) {
      this.renderPass.camera = camera;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, camera);
    }
  }

  private applyState(): void {
    this.renderer.transmissionResolutionScale = this.state.transmissionResolutionScale;
    this.renderer.shadowMap.enabled = this.state.tier !== 'basic-web';

    this.bloomPass.enabled = this.state.bloomEnabled && this.state.tier === 'studio-ultra';
    this.bloomPass.strength = this.state.bloomStrength;
    this.bloomPass.threshold = this.state.bloomThreshold;
    this.bloomPass.radius = this.state.bloomRadius;

    this.shadowGroup.visible =
      this.hasAsset && this.state.contactShadow && this.state.tier !== 'basic-web';
  }

  public dispose(): void {
    this.composer.dispose();
    this.renderTarget.dispose();
    this.shadowCatcher.geometry.dispose();
    (this.shadowCatcher.material as THREE.Material).dispose();
    this.contactDisc.geometry.dispose();
    (this.contactDisc.material as THREE.Material).dispose();
    this.contactTex.dispose();
    this.scene.remove(this.shadowGroup);
  }
}
