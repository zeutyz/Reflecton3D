import * as THREE from 'three';
import { LightProbeGenerator } from 'three/examples/jsm/lights/LightProbeGenerator.js';
import { LIGHTING_PRESETS } from './LightingManager';
import type { GIProbeVolumeState, LightingState, SceneLightInfo } from '@/types/lab';

export interface ProbeIrradianceCell {
  position: THREE.Vector3;
  posX: THREE.Color;
  negX: THREE.Color;
  posY: THREE.Color;
  negY: THREE.Color;
  posZ: THREE.Color;
  negZ: THREE.Color;
  average: THREE.Color;
}

export interface DirectionalBounceSummary {
  posX: THREE.Color;
  negX: THREE.Color;
  posY: THREE.Color;
  negY: THREE.Color;
  posZ: THREE.Color;
  negZ: THREE.Color;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Automatic 3D GI Probe Volume (Blender Eevee / Unreal Lightmass style).
 * - Measures the bounding box of the whole scene or selected object automatically.
 * - Spawns a visual wireframe cube + 3D lattice of Irradiance Probes with adjustable density.
 * - Bakes direct + indirect multi-probe bounce irradiance (plus center PMREM + THREE.LightProbe
 *   for real-time metallic reflections & diffuse bounce) and exposes trilinear irradiance sampling
 *   for the unified Scene Pre-Baker.
 */
export class GIProbeVolumeManager {
  private readonly renderer: THREE.WebGLRenderer | null;
  private readonly scene: THREE.Scene;

  public readonly visualGroup = new THREE.Group();
  private wireframeBox: THREE.LineSegments | null = null;
  private probeInstanced: THREE.InstancedMesh | null = null;
  private readonly probeSphereGeo = new THREE.SphereGeometry(0.055, 12, 10);
  private readonly probeSphereMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    toneMapped: false,
  });
  private readonly volumeLineMat = new THREE.LineBasicMaterial({
    color: '#f2b84b',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  // Live scene indirect GI probe + PMREM reflection capture (lazy-created when renderer exists)
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private cubeTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private pmremTarget: THREE.WebGLRenderTarget | null = null;
  private readonly sceneLightProbe = new THREE.LightProbe();

  private active = false;
  private visible = true;
  private density: [number, number, number] = [3, 3, 3];
  private margin = 0.35;
  private bounces = 2;
  private bounceIntensity = 1.0;
  private isBaked = false;

  private rawBounds = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  private volumeBounds = new THREE.Box3(new THREE.Vector3(-1.35, 0, -1.35), new THREE.Vector3(1.35, 2.35, 1.35));
  private cells: ProbeIrradianceCell[] = [];

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer | null = null) {
    this.scene = scene;
    this.renderer = renderer;

    this.visualGroup.name = '__Reflecton3D_GIProbeVolume';
    this.visualGroup.visible = false;
    this.scene.add(this.visualGroup);

    this.sceneLightProbe.name = '__Reflecton3D_GIVolumeLightProbe';
    this.sceneLightProbe.visible = false;
    this.sceneLightProbe.intensity = 0;
    this.scene.add(this.sceneLightProbe);
  }

  public getState(): GIProbeVolumeState {
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    this.volumeBounds.getCenter(center);
    this.volumeBounds.getSize(size);

    return {
      active: this.active,
      visible: this.visible,
      density: [...this.density] as [number, number, number],
      margin: this.margin,
      bounces: this.bounces,
      bounceIntensity: this.bounceIntensity,
      probeCount: this.cells.length,
      isBaked: this.isBaked,
      boundsCenter: [round2(center.x), round2(center.y), round2(center.z)],
      boundsSize: [round2(size.x), round2(size.y), round2(size.z)],
    };
  }

  public hasBakedProbes(): boolean {
    return this.active && this.isBaked && this.cells.length > 0;
  }

  public getEnvironmentTexture(): THREE.Texture | null {
    return this.active && this.isBaked && this.pmremTarget ? this.pmremTarget.texture : null;
  }

  /**
   * Automatically evaluates the bounding box of the provided objects (whole scene or selected object)
   * and builds the 3D GI Probe Volume lattice tightly around them.
   */
  public autoFitToTargets(
    targets: (THREE.Object3D | null | undefined)[],
    margin = this.margin,
  ): GIProbeVolumeState {
    const combined = new THREE.Box3();
    for (const target of targets) {
      if (!target || !target.visible) continue;
      target.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(target);
      if (!box.isEmpty()) {
        combined.union(box);
      }
    }

    if (combined.isEmpty()) {
      combined.set(new THREE.Vector3(-1.2, 0, -1.2), new THREE.Vector3(1.2, 2.0, 1.2));
    }

    this.rawBounds.copy(combined);
    this.margin = Math.max(0.05, Math.min(3.0, margin));
    this.active = true;
    this.visible = true;
    this.isBaked = false;

    this.rebuildLattice();
    return this.getState();
  }

  public setDensity(density: [number, number, number]): GIProbeVolumeState {
    // Allow free custom per-axis density (1..12) with a performance safety cap of 512 total probes
    let nx = Math.max(1, Math.min(12, Math.round(density[0])));
    let ny = Math.max(1, Math.min(12, Math.round(density[1])));
    let nz = Math.max(1, Math.min(12, Math.round(density[2])));
    while (nx * ny * nz > 512) {
      if (nx >= ny && nx >= nz && nx > 1) nx--;
      else if (ny >= nx && ny >= nz && ny > 1) ny--;
      else if (nz > 1) nz--;
      else break;
    }
    this.density = [nx, ny, nz];
    if (this.active) {
      this.isBaked = false;
      this.sceneLightProbe.visible = false;
      this.sceneLightProbe.intensity = 0;
      this.rebuildLattice();
    }
    return this.getState();
  }

  public setBounces(bounces: number): GIProbeVolumeState {
    this.bounces = Math.max(1, Math.min(4, Math.round(bounces)));
    if (this.active) {
      this.isBaked = false;
      this.sceneLightProbe.visible = false;
      this.sceneLightProbe.intensity = 0;
    }
    return this.getState();
  }

  public setMargin(margin: number): GIProbeVolumeState {
    this.margin = Math.max(0.05, Math.min(3.0, margin));
    if (this.active) {
      this.isBaked = false;
      this.sceneLightProbe.visible = false;
      this.sceneLightProbe.intensity = 0;
      this.rebuildLattice();
    }
    return this.getState();
  }

  public setVisible(visible: boolean): GIProbeVolumeState {
    this.visible = visible;
    this.visualGroup.visible = this.active && this.visible;
    return this.getState();
  }

  public setBounceIntensity(intensity: number): GIProbeVolumeState {
    this.bounceIntensity = Math.max(0, Math.min(2.5, intensity));
    if (this.active && this.isBaked) {
      this.sceneLightProbe.intensity = this.bounceIntensity * 0.85;
    }
    return this.getState();
  }

  public clear(): GIProbeVolumeState {
    this.active = false;
    this.isBaked = false;
    this.cells = [];
    this.clearVisualMeshes();
    this.visualGroup.visible = false;
    this.sceneLightProbe.visible = false;
    this.sceneLightProbe.intensity = 0;
    return this.getState();
  }

  private clearVisualMeshes(): void {
    if (this.wireframeBox) {
      this.visualGroup.remove(this.wireframeBox);
      this.wireframeBox.geometry.dispose();
      this.wireframeBox = null;
    }
    if (this.probeInstanced) {
      this.visualGroup.remove(this.probeInstanced);
      this.probeInstanced.dispose();
      this.probeInstanced = null;
    }
  }

  private rebuildLattice(): void {
    this.clearVisualMeshes();

    // Expand X/Z symmetrically by margin, and lift bottom probes slightly above floor so they never clip inside it
    const min = this.rawBounds.min.clone();
    const max = this.rawBounds.max.clone();
    this.volumeBounds.min.set(
      min.x - this.margin,
      min.y + Math.min(0.06, this.margin * 0.15),
      min.z - this.margin,
    );
    this.volumeBounds.max.set(max.x + this.margin, max.y + this.margin, max.z + this.margin);

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    this.volumeBounds.getSize(size);
    this.volumeBounds.getCenter(center);

    // 1. Sleek bounding volume wireframe
    const boxGeo = new THREE.BoxGeometry(
      Math.max(size.x, 0.2),
      Math.max(size.y, 0.2),
      Math.max(size.z, 0.2),
    );
    const edges = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();
    this.wireframeBox = new THREE.LineSegments(edges, this.volumeLineMat);
    this.wireframeBox.position.copy(center);
    this.visualGroup.add(this.wireframeBox);

    // 2. 3D Lattice of Irradiance Probes with dynamic sphere radius proportional to lattice spacing
    const [nx, ny, nz] = this.density;
    const total = nx * ny * nz;
    this.cells = [];

    const spacingX = nx > 1 ? size.x / (nx - 1) : size.x;
    const spacingY = ny > 1 ? size.y / (ny - 1) : size.y;
    const spacingZ = nz > 1 ? size.z / (nz - 1) : size.z;
    const minSpacing = Math.min(spacingX, spacingY, spacingZ);
    const probeScale = THREE.MathUtils.clamp((minSpacing * 0.14) / 0.055, 0.45, 2.8);

    const instanced = new THREE.InstancedMesh(this.probeSphereGeo, this.probeSphereMat, total);
    instanced.name = '__GIProbeSpheres';
    const dummy = new THREE.Object3D();
    dummy.scale.setScalar(probeScale);
    const unbakedColor = new THREE.Color('#6ca2f0');

    let idx = 0;
    for (let ix = 0; ix < nx; ix++) {
      const fx = nx > 1 ? ix / (nx - 1) : 0.5;
      const x = THREE.MathUtils.lerp(this.volumeBounds.min.x, this.volumeBounds.max.x, fx);
      for (let iy = 0; iy < ny; iy++) {
        const fy = ny > 1 ? iy / (ny - 1) : 0.5;
        const y = THREE.MathUtils.lerp(this.volumeBounds.min.y, this.volumeBounds.max.y, fy);
        for (let iz = 0; iz < nz; iz++) {
          const fz = nz > 1 ? iz / (nz - 1) : 0.5;
          const z = THREE.MathUtils.lerp(this.volumeBounds.min.z, this.volumeBounds.max.z, fz);

          const pos = new THREE.Vector3(x, y, z);
          this.cells.push({
            position: pos,
            posX: unbakedColor.clone(),
            negX: unbakedColor.clone(),
            posY: unbakedColor.clone(),
            negY: unbakedColor.clone(),
            posZ: unbakedColor.clone(),
            negZ: unbakedColor.clone(),
            average: unbakedColor.clone(),
          });

          dummy.position.copy(pos);
          dummy.updateMatrix();
          instanced.setMatrixAt(idx, dummy.matrix);
          instanced.setColorAt(idx, unbakedColor);
          idx++;
        }
      }
    }

    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    this.probeInstanced = instanced;
    this.visualGroup.add(instanced);
    this.visualGroup.visible = this.active && this.visible;
  }

  /**
   * Computes spatially varying multi-probe indirect GI across the 3D lattice AND captures
   * a studio PMREM + Spherical Harmonics LightProbe at the volume center for live metallic reflections.
   */
  public async bakeVolume(params: {
    lighting: LightingState;
    lights: SceneLightInfo[];
    baseEnvTexture?: THREE.Texture | null;
    excludeObjects?: (THREE.Object3D | null | undefined)[];
  }): Promise<{ state: GIProbeVolumeState; envTexture: THREE.Texture | null }> {
    if (!this.active || this.cells.length === 0) {
      this.autoFitToTargets([]);
    }

    const { lighting, lights } = params;
    const presetMeta = LIGHTING_PRESETS[lighting.preset];
    const hasWorldEnv = lighting.preset !== 'none' || Boolean(lighting.customEnvName);
    const envScale = hasWorldEnv ? lighting.environmentIntensity * 0.45 : 0.04;
    const skyBase = new THREE.Color(hasWorldEnv ? presetMeta.hemiSky : '#222630').multiplyScalar(envScale);
    const groundBase = new THREE.Color(hasWorldEnv ? presetMeta.hemiGround : '#181a1f').multiplyScalar(envScale);

    // 1. Capture live studio cubemap + SH LightProbe at volume center (if WebGL renderer present)
    let capturedAmbientBoost = new THREE.Color(0, 0, 0);
    if (this.renderer) {
      if (!this.pmremGenerator) {
        this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        this.pmremGenerator.compileCubemapShader();
        this.cubeTarget = new THREE.WebGLCubeRenderTarget(192, {
          type: THREE.HalfFloatType,
          generateMipmaps: true,
          minFilter: THREE.LinearMipmapLinearFilter,
          colorSpace: THREE.LinearSRGBColorSpace,
        });
        this.cubeCamera = new THREE.CubeCamera(0.15, 65, this.cubeTarget);
      }

      const center = new THREE.Vector3();
      this.volumeBounds.getCenter(center);

      const savedVis: { obj: THREE.Object3D; visible: boolean }[] = [];
      const toHide = [this.visualGroup, ...(params.excludeObjects ?? [])];
      for (const obj of toHide) {
        if (obj) {
          savedVis.push({ obj, visible: obj.visible });
          obj.visible = false;
        }
      }

      // Temporary emissive proxy cards for authored lights so cubemap reflections capture softboxes!
      const proxyGroup = new THREE.Group();
      const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
      for (const l of lights) {
        if (!l.enabled || l.intensity <= 0.01) continue;
        const boost = Math.min(12, Math.max(1.2, l.intensity * 0.9));
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(l.color).multiplyScalar(boost),
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        const geo =
          l.kind === 'area'
            ? new THREE.PlaneGeometry(Math.max(0.4, l.width), Math.max(0.4, l.height))
            : l.kind === 'sun'
              ? new THREE.CircleGeometry(1.7, 20)
              : new THREE.SphereGeometry(0.45, 14, 10);
        disposables.push(geo, mat);
        const m = new THREE.Mesh(geo, mat);
        m.position.set(l.position[0], l.position[1], l.position[2]);
        if (l.kind === 'area') {
          m.rotation.set(
            THREE.MathUtils.degToRad(l.rotationDeg[0]),
            THREE.MathUtils.degToRad(l.rotationDeg[1]),
            THREE.MathUtils.degToRad(l.rotationDeg[2]),
          );
        } else {
          m.lookAt(center);
        }
        proxyGroup.add(m);
      }

      this.sceneLightProbe.visible = false;
      this.scene.add(proxyGroup);

      const prevTarget = this.renderer.getRenderTarget();
      const prevBackground = this.scene.background;
      const prevBgIntensity = this.scene.backgroundIntensity;
      // Preserve World HDRI / Studio dome inside the captured cubemap even when viewport background is solid!
      if (params.baseEnvTexture && hasWorldEnv) {
        this.scene.background = params.baseEnvTexture;
        this.scene.backgroundIntensity = Math.max(0.5, lighting.environmentIntensity);
      }
      try {
        this.cubeCamera!.position.copy(center);
        this.cubeCamera!.update(this.renderer, this.scene);
      } finally {
        // Restore immediately after synchronous cubemap capture (zero flicker!)
        this.scene.background = prevBackground;
        this.scene.backgroundIntensity = prevBgIntensity;
        this.scene.remove(proxyGroup);
        disposables.forEach((d) => d.dispose());
        for (const item of savedVis) {
          item.obj.visible = item.visible;
        }
        this.renderer.setRenderTarget(prevTarget);
      }

      const nextPmrem = this.pmremGenerator.fromCubemap(this.cubeTarget!.texture);
      if (this.pmremTarget) this.pmremTarget.dispose();
      this.pmremTarget = nextPmrem;

      try {
        const computed = await LightProbeGenerator.fromCubeRenderTarget(
          this.renderer,
          this.cubeTarget!,
        );
        this.sceneLightProbe.sh.copy(computed.sh);
        // Extract DC ambient term from SH[0]
        const dc = computed.sh.coefficients[0];
        if (dc) {
          capturedAmbientBoost.setRGB(
            Math.max(0, dc.x * 0.28),
            Math.max(0, dc.y * 0.28),
            Math.max(0, dc.z * 0.28),
          );
        }
      } catch {
        this.sceneLightProbe.sh.zero();
      }

      this.sceneLightProbe.visible = true;
      this.sceneLightProbe.intensity = this.bounceIntensity * 0.85;
    }

    // 2. Compute spatially varying 6-axis indirect irradiance for every probe in the 3D grid!
    const dirVec = new THREE.Vector3();
    const minY = this.volumeBounds.min.y;
    const heightSpan = Math.max(0.4, this.volumeBounds.max.y - minY);

    const axes: [keyof Omit<ProbeIrradianceCell, 'position' | 'average'>, THREE.Vector3][] = [
      ['posX', new THREE.Vector3(1, 0, 0)],
      ['negX', new THREE.Vector3(-1, 0, 0)],
      ['posY', new THREE.Vector3(0, 1, 0)],
      ['negY', new THREE.Vector3(0, -1, 0)],
      ['posZ', new THREE.Vector3(0, 0, 1)],
      ['negZ', new THREE.Vector3(0, 0, -1)],
    ];

    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i];
      const heightRatio = THREE.MathUtils.clamp((cell.position.y - minY) / heightSpan, 0, 1);

      for (const [axisKey, axisDir] of axes) {
        const accum = new THREE.Color(0, 0, 0);

        // Hemisphere sky/floor indirect bounce gradient
        const upWeight = axisDir.y * 0.5 + 0.5;
        accum.add(skyBase.clone().multiplyScalar(upWeight * (0.65 + heightRatio * 0.35)));
        accum.add(groundBase.clone().multiplyScalar((1 - upWeight) * (1.15 - heightRatio * 0.35)));
        accum.add(capturedAmbientBoost.clone().multiplyScalar(0.35));

        // Direct + single-bounce indirect contribution from every authored studio light
        for (const l of lights) {
          if (!l.enabled || l.intensity <= 0.01) continue;
          const lightPos = new THREE.Vector3(l.position[0], l.position[1], l.position[2]);
          dirVec.subVectors(lightPos, cell.position);
          const dist = Math.max(0.35, dirVec.length());
          dirVec.divideScalar(dist);

          const lightCol = new THREE.Color(l.color);
          const atten =
            l.kind === 'sun'
              ? 0.42
              : l.kind === 'area'
                ? (l.width * l.height) / (4 + dist * dist * 0.45)
                : 1 / (1 + dist * dist * 0.25);

          // Direct lobe + soft opposite-wall bounce (rebatimento!)
          const directCos = Math.max(0, dirVec.dot(axisDir));
          const bounceCos = Math.max(0, -dirVec.dot(axisDir)) * 0.28;
          const contrib = (directCos + bounceCos) * l.intensity * atten * 0.32 * this.bounceIntensity;
          accum.add(lightCol.multiplyScalar(contrib));
        }

        // Subtle floor bounce upward onto underside (-Y probes / low probes)
        if (axisKey === 'negY') {
          accum.multiplyScalar(1.0 + (1 - heightRatio) * 0.25);
        }

        cell[axisKey].copy(accum);
      }

      // Average irradiance color for visual probe indicator sphere (no washed-out +0.16 gray floor!)
      const avg = new THREE.Color(0, 0, 0)
        .add(cell.posX)
        .add(cell.negX)
        .add(cell.posY)
        .add(cell.negY)
        .add(cell.posZ)
        .add(cell.negZ)
        .multiplyScalar(1 / 6);
      cell.average.copy(avg);
    }

    // 3. Multi-Bounce Iterative Indirect Propagation across the 3D Probe Lattice (bounces = 2..4)!
    const [nx, ny, nz] = this.density;
    const cellIdx = (ix: number, iy: number, iz: number) => (ix * ny + iy) * nz + iz;
    const bounceAlbedo = 0.46;

    for (let pass = 1; pass < this.bounces; pass++) {
      const nextCells = this.cells.map((c) => ({
        posX: c.posX.clone(),
        negX: c.negX.clone(),
        posY: c.posY.clone(),
        negY: c.negY.clone(),
        posZ: c.posZ.clone(),
        negZ: c.negZ.clone(),
      }));

      const passWeight = bounceAlbedo / Math.pow(1.45, pass - 1);
      for (let ix = 0; ix < nx; ix++) {
        for (let iy = 0; iy < ny; iy++) {
          for (let iz = 0; iz < nz; iz++) {
            const idx = cellIdx(ix, iy, iz);
            const dst = nextCells[idx];
            // Gather indirect bounce from 6-connected neighbor probes
            if (ix + 1 < nx) dst.posX.add(this.cells[cellIdx(ix + 1, iy, iz)].negX.clone().multiplyScalar(passWeight));
            if (ix - 1 >= 0) dst.negX.add(this.cells[cellIdx(ix - 1, iy, iz)].posX.clone().multiplyScalar(passWeight));
            if (iy + 1 < ny) dst.posY.add(this.cells[cellIdx(ix, iy + 1, iz)].negY.clone().multiplyScalar(passWeight));
            if (iy - 1 >= 0) dst.negY.add(this.cells[cellIdx(ix, iy - 1, iz)].posY.clone().multiplyScalar(passWeight));
            if (iz + 1 < nz) dst.posZ.add(this.cells[cellIdx(ix, iy, iz + 1)].negZ.clone().multiplyScalar(passWeight));
            if (iz - 1 >= 0) dst.negZ.add(this.cells[cellIdx(ix, iy, iz - 1)].posZ.clone().multiplyScalar(passWeight));
          }
        }
      }

      for (let i = 0; i < this.cells.length; i++) {
        const c = this.cells[i];
        const src = nextCells[i];
        c.posX.copy(src.posX);
        c.negX.copy(src.negX);
        c.posY.copy(src.posY);
        c.negY.copy(src.negY);
        c.posZ.copy(src.posZ);
        c.negZ.copy(src.negZ);
        c.average
          .setRGB(0, 0, 0)
          .add(c.posX)
          .add(c.negX)
          .add(c.posY)
          .add(c.negY)
          .add(c.posZ)
          .add(c.negZ)
          .multiplyScalar(1 / 6);
      }
    }

    // Update probe sphere visual colors (Reinhard tone-map preserving vivid warm/cool bounce hues!)
    if (this.probeInstanced) {
      for (let i = 0; i < this.cells.length; i++) {
        const avg = this.cells[i].average;
        const visColor = new THREE.Color(
          Math.min(1, Math.max(0.03, avg.r / (0.65 + avg.r))),
          Math.min(1, Math.max(0.03, avg.g / (0.65 + avg.g))),
          Math.min(1, Math.max(0.03, avg.b / (0.65 + avg.b))),
        );
        this.probeInstanced.setColorAt(i, visColor);
      }
      if (this.probeInstanced.instanceColor) {
        this.probeInstanced.instanceColor.needsUpdate = true;
      }
    }

    this.isBaked = true;
    return {
      state: this.getState(),
      envTexture: this.getEnvironmentTexture(),
    };
  }

  /**
   * Trilinearly interpolates the 6-axis indirect GI irradiance at any world position & normal.
   */
  public sampleIrradiance(worldPos: THREE.Vector3, worldNormal: THREE.Vector3): THREE.Color {
    if (!this.hasBakedProbes()) {
      return new THREE.Color(0, 0, 0);
    }

    const [nx, ny, nz] = this.density;
    const size = new THREE.Vector3();
    this.volumeBounds.getSize(size);

    const fx = THREE.MathUtils.clamp(
      (worldPos.x - this.volumeBounds.min.x) / Math.max(size.x, 1e-4),
      0,
      1,
    );
    const fy = THREE.MathUtils.clamp(
      (worldPos.y - this.volumeBounds.min.y) / Math.max(size.y, 1e-4),
      0,
      1,
    );
    const fz = THREE.MathUtils.clamp(
      (worldPos.z - this.volumeBounds.min.z) / Math.max(size.z, 1e-4),
      0,
      1,
    );

    const gx = fx * (nx - 1);
    const gy = fy * (ny - 1);
    const gz = fz * (nz - 1);

    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const z0 = Math.floor(gz);
    const x1 = Math.min(nx - 1, x0 + 1);
    const y1 = Math.min(ny - 1, y0 + 1);
    const z1 = Math.min(nz - 1, z0 + 1);

    const tx = gx - x0;
    const ty = gy - y0;
    const tz = gz - z0;

    const evalCell = (ix: number, iy: number, iz: number): THREE.Color => {
      const c = this.cells[(ix * ny + iy) * nz + iz];
      const n = worldNormal;
      const wx = n.x * n.x;
      const wy = n.y * n.y;
      const wz = n.z * n.z;
      const cx = n.x >= 0 ? c.posX : c.negX;
      const cy = n.y >= 0 ? c.posY : c.negY;
      const cz = n.z >= 0 ? c.posZ : c.negZ;
      return new THREE.Color(
        cx.r * wx + cy.r * wy + cz.r * wz,
        cx.g * wx + cy.g * wy + cz.g * wz,
        cx.b * wx + cy.b * wy + cz.b * wz,
      );
    };

    const lerpColor = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);

    const c00 = lerpColor(evalCell(x0, y0, z0), evalCell(x1, y0, z0), tx);
    const c10 = lerpColor(evalCell(x0, y1, z0), evalCell(x1, y1, z0), tx);
    const c01 = lerpColor(evalCell(x0, y0, z1), evalCell(x1, y0, z1), tx);
    const c11 = lerpColor(evalCell(x0, y1, z1), evalCell(x1, y1, z1), tx);

    const c0 = lerpColor(c00, c10, ty);
    const c1 = lerpColor(c01, c11, ty);
    return lerpColor(c0, c1, tz);
  }

  /**
   * Returns volume-averaged 6-direction indirect GI bounce colors for fast GPU UV Texture Baking.
   */
  public getDirectionalBounceSummary(): DirectionalBounceSummary | null {
    if (!this.hasBakedProbes()) return null;

    const inv = 1 / this.cells.length;
    const sum: DirectionalBounceSummary = {
      posX: new THREE.Color(0, 0, 0),
      negX: new THREE.Color(0, 0, 0),
      posY: new THREE.Color(0, 0, 0),
      negY: new THREE.Color(0, 0, 0),
      posZ: new THREE.Color(0, 0, 0),
      negZ: new THREE.Color(0, 0, 0),
    };

    for (const c of this.cells) {
      sum.posX.add(c.posX);
      sum.negX.add(c.negX);
      sum.posY.add(c.posY);
      sum.negY.add(c.negY);
      sum.posZ.add(c.posZ);
      sum.negZ.add(c.negZ);
    }

    sum.posX.multiplyScalar(inv);
    sum.negX.multiplyScalar(inv);
    sum.posY.multiplyScalar(inv);
    sum.negY.multiplyScalar(inv);
    sum.posZ.multiplyScalar(inv);
    sum.negZ.multiplyScalar(inv);
    return sum;
  }

  public dispose(): void {
    this.clear();
    this.probeSphereGeo.dispose();
    this.probeSphereMat.dispose();
    this.volumeLineMat.dispose();
    if (this.pmremTarget) this.pmremTarget.dispose();
    if (this.cubeTarget) this.cubeTarget.dispose();
    if (this.pmremGenerator) this.pmremGenerator.dispose();
    this.scene.remove(this.visualGroup, this.sceneLightProbe);
  }
}
