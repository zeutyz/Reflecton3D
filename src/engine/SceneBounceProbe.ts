import * as THREE from 'three';
import { LightProbeGenerator } from 'three/examples/jsm/lights/LightProbeGenerator.js';
import type { SceneLightInfo } from '@/types/lab';

/**
 * Lightweight on-demand Studio GI & Metal Reflection Bounce Probe.
 * Uses official Three.js CubeCamera + PMREMGenerator + LightProbeGenerator:
 *  - Captures surrounding studio surfaces (Cyclorama, Studio Floor, Bounce Reflectors)
 *    plus emissive proxy cards matching the user's custom Kelvin lights.
 *  - Produces a prefiltered PMREM reflection cubemap (crucial for realistic metal cabinets)
 *    and a 3rd-order Spherical Harmonics THREE.LightProbe for soft diffuse light bounce.
 *  - Runs ONLY on-demand (0ms per-frame overhead during viewport orbit).
 */
export class SceneBounceProbe {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly cubeTarget: THREE.WebGLCubeRenderTarget;
  private readonly cubeCamera: THREE.CubeCamera;
  private readonly lightProbe: THREE.LightProbe;

  private pmremTarget: THREE.WebGLRenderTarget | null = null;
  private enabled = false;
  private intensity = 1.0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, resolution = 256) {
    this.renderer = renderer;
    this.scene = scene;

    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator.compileCubemapShader();

    this.cubeTarget = new THREE.WebGLCubeRenderTarget(resolution, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.cubeCamera = new THREE.CubeCamera(0.15, 65, this.cubeTarget);

    this.lightProbe = new THREE.LightProbe();
    this.lightProbe.name = '__PreviewLab_GIBounceProbe';
    this.lightProbe.visible = false;
    this.lightProbe.intensity = 0;
    this.scene.add(this.lightProbe);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getEnvironmentTexture(): THREE.Texture | null {
    return this.enabled && this.pmremTarget ? this.pmremTarget.texture : null;
  }

  public setIntensity(intensity: number): void {
    this.intensity = Math.max(0, Math.min(2.5, intensity));
    if (this.enabled) {
      this.lightProbe.intensity = this.intensity * 0.75;
    }
  }

  public disable(): void {
    this.enabled = false;
    this.lightProbe.visible = false;
    this.lightProbe.intensity = 0;
  }

  /**
   * Captures the surrounding scene environment + custom light proxies from `center`
   * while hiding the hero product and viewport UI helpers.
   */
  public async capture(params: {
    center: THREE.Vector3;
    excludeObjects: (THREE.Object3D | null | undefined)[];
    lights: SceneLightInfo[];
    intensity: number;
  }): Promise<THREE.Texture | null> {
    this.enabled = true;
    this.intensity = Math.max(0, Math.min(2.5, params.intensity));

    // Save visibility of excluded objects (hero model, grid, axes, helpers, gizmo, contact shadow)
    const savedVisibility: { obj: THREE.Object3D; visible: boolean }[] = [];
    for (const obj of params.excludeObjects) {
      if (obj) {
        savedVisibility.push({ obj, visible: obj.visible });
        obj.visible = false;
      }
    }

    // Spawn temporary emissive light cards matching user lights so metallic surfaces
    // reflect crisp softboxes, warm sun highlights, and spotlights even when World IBL = None!
    const proxyGroup = new THREE.Group();
    proxyGroup.name = '__PreviewLab_BounceLightProxies';
    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];

    for (const light of params.lights) {
      if (!light.enabled || light.intensity <= 0.01) continue;
      const baseColor = new THREE.Color(light.color);
      const boost = Math.min(14, Math.max(1.2, light.intensity * 0.95));
      const emissiveColor = baseColor.clone().multiplyScalar(boost);
      const mat = new THREE.MeshBasicMaterial({
        color: emissiveColor,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      disposableMats.push(mat);

      let geo: THREE.BufferGeometry;
      if (light.kind === 'area') {
        geo = new THREE.PlaneGeometry(Math.max(0.4, light.width), Math.max(0.4, light.height));
      } else if (light.kind === 'sun') {
        geo = new THREE.CircleGeometry(1.8, 24);
      } else if (light.kind === 'spot') {
        geo = new THREE.CircleGeometry(0.9, 20);
      } else {
        geo = new THREE.SphereGeometry(0.42, 16, 12);
      }
      disposableGeos.push(geo);

      const proxy = new THREE.Mesh(geo, mat);
      proxy.position.set(light.position[0], light.position[1], light.position[2]);
      if (light.kind === 'area') {
        proxy.rotation.set(
          THREE.MathUtils.degToRad(light.rotationDeg[0]),
          THREE.MathUtils.degToRad(light.rotationDeg[1]),
          THREE.MathUtils.degToRad(light.rotationDeg[2]),
        );
      } else if (light.kind === 'sun' || light.kind === 'spot') {
        proxy.lookAt(params.center);
      }
      proxyGroup.add(proxy);
    }

    const prevProbeVisible = this.lightProbe.visible;
    this.lightProbe.visible = false;
    this.scene.add(proxyGroup);

    const prevTarget = this.renderer.getRenderTarget();
    try {
      this.cubeCamera.position.copy(params.center);
      this.cubeCamera.update(this.renderer, this.scene);
    } finally {
      // Restore scene objects IMMEDIATELY after synchronous cubemap render
      // so the hero product is NEVER hidden during async LightProbe readback!
      this.scene.remove(proxyGroup);
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      for (const item of savedVisibility) {
        item.obj.visible = item.visible;
      }
      this.renderer.setRenderTarget(prevTarget);
    }

    // Build prefiltered PMREM specular reflection map from the captured studio cubemap
    const nextPmrem = this.pmremGenerator.fromCubemap(this.cubeTarget.texture);
    if (this.pmremTarget) {
      this.pmremTarget.dispose();
    }
    this.pmremTarget = nextPmrem;

    // Compute 3rd-order Spherical Harmonics diffuse bounce light via official LightProbeGenerator
    try {
      const computed = await LightProbeGenerator.fromCubeRenderTarget(
        this.renderer,
        this.cubeTarget,
      );
      this.lightProbe.sh.copy(computed.sh);
    } catch {
      // Fallback if headless WebGL software driver rejects async float cubemap readback
      this.lightProbe.sh.zero();
    }

    this.lightProbe.visible = this.enabled;
    this.lightProbe.intensity = this.enabled ? this.intensity * 0.75 : 0;
    if (!this.enabled) {
      this.lightProbe.visible = prevProbeVisible;
    }

    return this.getEnvironmentTexture();
  }

  public dispose(): void {
    this.disable();
    if (this.pmremTarget) {
      this.pmremTarget.dispose();
      this.pmremTarget = null;
    }
    this.cubeTarget.dispose();
    this.pmremGenerator.dispose();
    this.scene.remove(this.lightProbe);
  }
}
