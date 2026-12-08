import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/examples/jsm/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/examples/jsm/shaders/VerticalBlurShader.js';

export interface ContactShadowOptions {
  enabled: boolean;
  opacity: number;
  blur: number;
  depth: number;
}

const CONTACT_DEPTH_VERTEX = /* glsl */ `
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CONTACT_DEPTH_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uDarkness;

  void main() {
    // In orthographic projection, gl_FragCoord.z is linear [0..1] from floor (near=0) to height (far=depth)
    float proximity = clamp(1.0 - gl_FragCoord.z, 0.0, 1.0);
    float alpha = pow(proximity, uDarkness);
    gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
  }
`;

/**
 * Official Three.js orthographic bottom-up depth-blur Contact Shadow renderer.
 * Captures the exact silhouette footprint of the 3D asset (rectangular cabinet base, legs, curves)
 * on-demand (0ms per frame while orbiting) and exports cleanly as contact-shadow.png.
 */
export class ContactShadowManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly resolution: number;

  public readonly group = new THREE.Group();
  private readonly shadowCatcher: THREE.Mesh;
  private readonly contactPlane: THREE.Mesh;
  private readonly contactMat: THREE.MeshBasicMaterial;

  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly blurTarget: THREE.WebGLRenderTarget;
  private readonly shadowCamera: THREE.OrthographicCamera;
  private readonly depthMaterial: THREE.ShaderMaterial;

  private readonly blurScene = new THREE.Scene();
  private readonly blurCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly blurQuad: THREE.Mesh;
  private readonly hBlurMat: THREE.ShaderMaterial;
  private readonly vBlurMat: THREE.ShaderMaterial;

  private planeWidth = 3.2;
  private planeDepth = 3.2;
  private floorY = 0;
  private hasBaked = false;

  private options: ContactShadowOptions = {
    enabled: true,
    opacity: 0.62,
    blur: 2.2,
    depth: 1.6,
  };

  constructor(renderer: THREE.WebGLRenderer, resolution = 512) {
    this.renderer = renderer;
    this.resolution = resolution;

    this.group.name = '__PreviewLab_ContactShadows';

    this.renderTarget = new THREE.WebGLRenderTarget(resolution, resolution, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      generateMipmaps: false,
    });
    this.blurTarget = new THREE.WebGLRenderTarget(resolution, resolution, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      generateMipmaps: false,
    });

    // Orthographic camera looking straight UP (+Y) from the floor plane
    this.shadowCamera = new THREE.OrthographicCamera(-1.6, 1.6, 1.6, -1.6, 0, 1.6);
    this.shadowCamera.rotation.x = Math.PI / 2;

    this.depthMaterial = new THREE.ShaderMaterial({
      vertexShader: CONTACT_DEPTH_VERTEX,
      fragmentShader: CONTACT_DEPTH_FRAGMENT,
      uniforms: {
        uDarkness: { value: 1.65 },
      },
      side: THREE.DoubleSide,
      transparent: false,
      depthTest: true,
      depthWrite: true,
    });

    this.hBlurMat = new THREE.ShaderMaterial({
      ...HorizontalBlurShader,
      uniforms: THREE.UniformsUtils.clone(HorizontalBlurShader.uniforms),
      depthTest: false,
      depthWrite: false,
    });
    this.vBlurMat = new THREE.ShaderMaterial({
      ...VerticalBlurShader,
      uniforms: THREE.UniformsUtils.clone(VerticalBlurShader.uniforms),
      depthTest: false,
      depthWrite: false,
    });
    this.blurQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.hBlurMat);
    this.blurScene.add(this.blurQuad);

    // Real-time directional/spot shadow catcher plane (subtle, FrontSide + polygonOffset = zero flicker)
    const catcherGeo = new THREE.PlaneGeometry(32, 32);
    const catcherMat = new THREE.ShadowMaterial({
      opacity: 0.28,
      depthWrite: false,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    this.shadowCatcher = new THREE.Mesh(catcherGeo, catcherMat);
    this.shadowCatcher.rotation.x = -Math.PI / 2;
    this.shadowCatcher.position.y = 0.0012;
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.renderOrder = 1;

    // Real silhouette Contact Shadow plane with flipped V-axis UVs to match rotX=+90° ortho camera
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const uvAttr = planeGeo.getAttribute('uv');
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setY(i, 1 - uvAttr.getY(i));
    }
    uvAttr.needsUpdate = true;

    this.contactMat = new THREE.MeshBasicMaterial({
      map: this.renderTarget.texture,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      opacity: this.options.opacity,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
    });
    this.contactPlane = new THREE.Mesh(planeGeo, this.contactMat);
    this.contactPlane.rotation.x = -Math.PI / 2;
    this.contactPlane.position.y = 0.0008;
    this.contactPlane.renderOrder = 0;
    this.contactPlane.visible = false;

    this.group.add(this.shadowCatcher, this.contactPlane);
    this.group.visible = false;
  }

  private shadowCatcherSuppressed = false;
  private shadowCatcherAllowed = true;

  public updateOptions(patch: Partial<ContactShadowOptions>): void {
    this.options = { ...this.options, ...patch };
    this.contactMat.opacity = this.options.opacity;
    this.syncVisibility();
  }

  public setShadowCatcherAllowed(allowed: boolean): void {
    this.shadowCatcherAllowed = allowed;
    this.syncVisibility();
  }

  public setShadowCatcherSuppressed(suppressed: boolean): void {
    this.shadowCatcherSuppressed = suppressed;
    this.syncVisibility();
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    this.syncVisibility();
  }

  private syncVisibility(): void {
    this.contactPlane.visible = this.group.visible && this.options.enabled && this.hasBaked;
    // Keep real-time directional shadow catcher independent of Contact Shadow toggle,
    // and suppress it whenever a visible Studio Floor / Cyclorama already receives shadows!
    this.shadowCatcher.visible =
      this.group.visible && this.shadowCatcherAllowed && !this.shadowCatcherSuppressed;
  }

  public getFootprint(): { width: number; depth: number; y: number } {
    return {
      width: Number(this.planeWidth.toFixed(3)),
      depth: Number(this.planeDepth.toFixed(3)),
      y: Number(this.floorY.toFixed(4)),
    };
  }

  public hasBakedShadow(): boolean {
    return this.hasBaked;
  }

  /**
   * Captures the exact ground contact silhouette of `targetRoot` onto the 512x512 render target
   * and applies a 2-pass separable Gaussian blur. Runs once on demand (0ms per frame during orbit).
   */
  public bake(targetRoot: THREE.Object3D | null, boundingBox: THREE.Box3): void {
    if (!targetRoot || boundingBox.isEmpty()) {
      this.hasBaked = false;
      this.contactPlane.visible = false;
      return;
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    boundingBox.getSize(size);
    boundingBox.getCenter(center);

    // Pad footprint generously so soft blur never clips at the plane border
    const margin = Math.max(size.x, size.z, 0.6) * 0.42 + 0.35;
    this.planeWidth = Math.max(size.x + margin * 2, 0.8);
    this.planeDepth = Math.max(size.z + margin * 2, 0.8);
    this.floorY = boundingBox.min.y;

    this.shadowCatcher.position.set(center.x, this.floorY + 0.0012, center.z);
    this.contactPlane.position.set(center.x, this.floorY + 0.0008, center.z);
    this.contactPlane.scale.set(this.planeWidth, this.planeDepth, 1);

    // Position orthographic camera looking straight UP from floorY
    const depthSpan = Math.max(0.25, this.options.depth);
    this.shadowCamera.left = -this.planeWidth / 2;
    this.shadowCamera.right = this.planeWidth / 2;
    this.shadowCamera.top = this.planeDepth / 2;
    this.shadowCamera.bottom = -this.planeDepth / 2;
    this.shadowCamera.near = 0;
    this.shadowCamera.far = depthSpan;
    this.shadowCamera.position.set(center.x, this.floorY - 0.002, center.z);
    this.shadowCamera.updateProjectionMatrix();
    this.shadowCamera.updateMatrixWorld(true);

    // Render isolated product silhouette into a temporary scene wrapper without reparenting
    const prevTarget = this.renderer.getRenderTarget();
    const prevClearColor = new THREE.Color();
    this.renderer.getClearColor(prevClearColor);
    const prevClearAlpha = this.renderer.getClearAlpha();
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;

    // Temporarily swap materials to our clean linear orthographic depth shader on visible meshes
    const savedMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const tempScene = new THREE.Scene();
    const originalParent = targetRoot.parent;
    const originalMatrixAuto = targetRoot.matrixAutoUpdate;

    targetRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.visible) {
        savedMaterials.set(obj, obj.material);
        obj.material = this.depthMaterial;
      }
    });

    // Render into a detached lightweight scene using world matrix preservation
    try {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.setRenderTarget(this.renderTarget);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear(true, true, false);

      // Attach temporarily without altering world transform
      if (originalParent) {
        originalParent.remove(targetRoot);
      }
      tempScene.add(targetRoot);
      targetRoot.updateMatrixWorld(true);

      this.renderer.render(tempScene, this.shadowCamera);

      // Restore asset immediately to its real parent
      tempScene.remove(targetRoot);
      if (originalParent) {
        originalParent.add(targetRoot);
      }
      targetRoot.matrixAutoUpdate = originalMatrixAuto;
      targetRoot.updateMatrixWorld(true);

      // Two-pass separable Gaussian blur for realistic soft studio floor penumbra
      const blurAmount = Math.max(0.25, this.options.blur);
      this.runBlurPass(blurAmount);
      this.runBlurPass(blurAmount * 0.45);

      this.hasBaked = true;
      this.contactMat.opacity = this.options.opacity;
      this.contactPlane.visible = this.options.enabled && this.group.visible;
    } finally {
      savedMaterials.forEach((mat, mesh) => {
        mesh.material = mat;
      });
      this.renderer.setRenderTarget(prevTarget);
      this.renderer.setClearColor(prevClearColor, prevClearAlpha);
      this.renderer.shadowMap.autoUpdate = prevShadowAuto;
    }
  }

  private runBlurPass(amount: number): void {
    // Horizontal blur: renderTarget -> blurTarget
    this.hBlurMat.uniforms.tDiffuse.value = this.renderTarget.texture;
    this.hBlurMat.uniforms.h.value = (amount * 1.0) / this.resolution;
    this.blurQuad.material = this.hBlurMat;
    this.renderer.setRenderTarget(this.blurTarget);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.blurScene, this.blurCamera);

    // Vertical blur: blurTarget -> renderTarget
    this.vBlurMat.uniforms.tDiffuse.value = this.blurTarget.texture;
    this.vBlurMat.uniforms.v.value = (amount * 1.0) / this.resolution;
    this.blurQuad.material = this.vBlurMat;
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.blurScene, this.blurCamera);
  }

  /**
   * Reads the baked GPU contact shadow texture into a clean RGBA PNG buffer for Website Bundle export.
   */
  public async exportPngBytes(): Promise<Uint8Array | null> {
    if (!this.hasBaked) return null;

    const w = this.resolution;
    const h = this.resolution;
    const pixels = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(this.renderTarget, 0, 0, w, h, pixels);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const imgData = ctx.createImageData(w, h);
    const opacityScale = this.options.opacity;
    // Flip Y from WebGL bottom-up coordinates to standard PNG top-down coordinates
    for (let y = 0; y < h; y++) {
      const srcRow = (h - 1 - y) * w * 4;
      const dstRow = y * w * 4;
      for (let x = 0; x < w * 4; x += 4) {
        imgData.data[dstRow + x] = 0;
        imgData.data[dstRow + x + 1] = 0;
        imgData.data[dstRow + x + 2] = 0;
        imgData.data[dstRow + x + 3] = Math.round(pixels[srcRow + x + 3] * opacityScale);
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!blob) return null;
    const buf = await blob.arrayBuffer();
    return new Uint8Array(buf);
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.blurTarget.dispose();
    this.depthMaterial.dispose();
    this.hBlurMat.dispose();
    this.vBlurMat.dispose();
    this.blurQuad.geometry.dispose();
    this.shadowCatcher.geometry.dispose();
    (this.shadowCatcher.material as THREE.Material).dispose();
    this.contactPlane.geometry.dispose();
    this.contactMat.dispose();
  }
}
