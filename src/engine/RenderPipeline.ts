import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ContactShadowManager } from './ContactShadowManager';
import type { RenderQualityState, RenderTier } from '@/types/lab';

export class RenderPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly outputPass: OutputPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;

  public readonly contactShadows: ContactShadowManager;

  private state: RenderQualityState;
  private hasAsset = false;
  private lastAssetRoot: THREE.Object3D | null = null;
  private lastAssetBox: THREE.Box3 | null = null;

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

    // Real Orthographic Bottom-Up Silhouette Contact Shadow Renderer (replaces circular disc!)
    this.contactShadows = new ContactShadowManager(renderer, 512);
    this.scene.add(this.contactShadows.group);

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
        contactShadow: true,
        transmissionResolutionScale: 1.0,
      };
    } else if (tier === 'standard-web') {
      this.state = {
        ...this.state,
        tier,
        bloomEnabled: false,
        gtaoEnabled: false,
        contactShadow: true,
        transmissionResolutionScale: 0.5,
      };
    } else {
      // basic-web: constrained mobile/basic renderer simulation
      this.state = {
        ...this.state,
        tier,
        bloomEnabled: false,
        gtaoEnabled: false,
        contactShadow: false,
        transmissionResolutionScale: 0.25,
      };
    }

    this.applyState();
    return this.getState();
  }

  public setHasAsset(hasAsset: boolean): void {
    this.hasAsset = hasAsset;
    if (!hasAsset) {
      this.lastAssetRoot = null;
      this.lastAssetBox = null;
    }
    this.applyState();
  }

  public updateSettings(patch: Partial<RenderQualityState>): RenderQualityState {
    const needsContactRebake =
      (patch.contactShadowBlur !== undefined &&
        patch.contactShadowBlur !== this.state.contactShadowBlur) ||
      (patch.contactShadowDepth !== undefined &&
        patch.contactShadowDepth !== this.state.contactShadowDepth) ||
      (patch.contactShadow === true && !this.contactShadows.hasBakedShadow());

    this.state = { ...this.state, ...patch };
    this.applyState();

    if (needsContactRebake && this.lastAssetRoot && this.lastAssetBox) {
      this.contactShadows.bake(this.lastAssetRoot, this.lastAssetBox);
    }

    return this.getState();
  }

  public fitShadowToAsset(box: THREE.Box3, targetRoot?: THREE.Object3D | null): void {
    if (box.isEmpty()) return;
    this.lastAssetBox = box.clone();
    if (targetRoot !== undefined) {
      this.lastAssetRoot = targetRoot;
    }

    this.contactShadows.updateOptions({
      enabled: this.state.contactShadow,
      opacity: this.state.contactShadowOpacity,
      blur: this.state.contactShadowBlur,
      depth: this.state.contactShadowDepth,
    });

    if (this.lastAssetRoot && this.state.contactShadow && this.state.tier !== 'basic-web') {
      this.contactShadows.bake(this.lastAssetRoot, this.lastAssetBox);
    }
  }

  public rebakeContactShadow(): void {
    if (!this.lastAssetRoot) return;
    const freshBox = new THREE.Box3().setFromObject(this.lastAssetRoot);
    if (!freshBox.isEmpty()) {
      this.lastAssetBox = freshBox;
      this.contactShadows.bake(this.lastAssetRoot, freshBox);
    }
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
    if (this.state.tier === 'basic-web') {
      this.renderer.shadowMap.enabled = false;
    }

    this.bloomPass.enabled = this.state.bloomEnabled && this.state.tier === 'studio-ultra';
    this.bloomPass.strength = this.state.bloomStrength;
    this.bloomPass.threshold = this.state.bloomThreshold;
    this.bloomPass.radius = this.state.bloomRadius;

    this.contactShadows.updateOptions({
      enabled: this.state.contactShadow,
      opacity: this.state.contactShadowOpacity,
      blur: this.state.contactShadowBlur,
      depth: this.state.contactShadowDepth,
    });
    this.contactShadows.setVisible(
      this.hasAsset && this.state.contactShadow && this.state.tier !== 'basic-web',
    );
  }

  public dispose(): void {
    this.composer.dispose();
    this.renderTarget.dispose();
    this.contactShadows.dispose();
    this.scene.remove(this.contactShadows.group);
  }
}
