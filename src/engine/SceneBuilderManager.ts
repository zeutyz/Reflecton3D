import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { RectAreaLightHelper } from 'three/examples/jsm/helpers/RectAreaLightHelper.js';
import { kelvinToHex } from '@/utils/kelvin';
import type {
  LightBeamLength,
  SceneLightInfo,
  SceneLightKind,
  ScenePrimitiveInfo,
  ScenePrimitiveKind,
  TransformSnapshot,
  TransformSpace,
} from '@/types/lab';

const BEAM_LENGTH_METERS: Record<LightBeamLength, number> = {
  off: 0,
  short: 1.8,
  medium: 4.2,
  long: 8.5,
};

let rectAreaLibInitialized = false;

interface ManagedLightRecord {
  kind: SceneLightKind;
  light: THREE.Light;
  helper: THREE.Object3D;
  beamGroup: THREE.Group | null;
  beamLine: THREE.Line | null;
  beamDot: THREE.Mesh | null;
  pickProxy: THREE.Mesh;
  kelvin: number;
  useKelvin: boolean;
  shadowMapSize: 512 | 1024 | 2048;
  shadowFrustum: number;
}

interface ManagedPrimitiveRecord {
  kind: ScenePrimitiveKind;
  mesh: THREE.Mesh;
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function round1(n: number): number {
  return Number(n.toFixed(1));
}

export function extractTransformSnapshot(
  obj: THREE.Object3D,
  space: TransformSpace = 'global',
): TransformSnapshot {
  if (space === 'global') {
    obj.updateMatrixWorld(true);
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    const worldEuler = new THREE.Euler(0, 0, 0, 'XYZ');
    obj.getWorldPosition(worldPos);
    obj.getWorldQuaternion(worldQuat);
    worldEuler.setFromQuaternion(worldQuat, 'XYZ');
    return {
      position: [round3(worldPos.x), round3(worldPos.y), round3(worldPos.z)],
      rotationDeg: [
        round1(THREE.MathUtils.radToDeg(worldEuler.x)),
        round1(THREE.MathUtils.radToDeg(worldEuler.y)),
        round1(THREE.MathUtils.radToDeg(worldEuler.z)),
      ],
      scale: [round3(obj.scale.x), round3(obj.scale.y), round3(obj.scale.z)],
    };
  }

  return {
    position: [round3(obj.position.x), round3(obj.position.y), round3(obj.position.z)],
    rotationDeg: [
      round1(THREE.MathUtils.radToDeg(obj.rotation.x)),
      round1(THREE.MathUtils.radToDeg(obj.rotation.y)),
      round1(THREE.MathUtils.radToDeg(obj.rotation.z)),
    ],
    scale: [round3(obj.scale.x), round3(obj.scale.y), round3(obj.scale.z)],
  };
}

export function applyTransformSnapshot(
  obj: THREE.Object3D,
  patch: Partial<TransformSnapshot>,
  space: TransformSpace = 'global',
): void {
  if (patch.position) {
    if (space === 'global' && obj.parent) {
      obj.parent.updateMatrixWorld(true);
      const localPos = obj.parent.worldToLocal(
        new THREE.Vector3(patch.position[0], patch.position[1], patch.position[2]),
      );
      obj.position.copy(localPos);
    } else {
      obj.position.set(patch.position[0], patch.position[1], patch.position[2]);
    }
  }
  if (patch.rotationDeg) {
    const targetEuler = new THREE.Euler(
      THREE.MathUtils.degToRad(patch.rotationDeg[0]),
      THREE.MathUtils.degToRad(patch.rotationDeg[1]),
      THREE.MathUtils.degToRad(patch.rotationDeg[2]),
      'XYZ',
    );
    if (space === 'global' && obj.parent) {
      obj.parent.updateMatrixWorld(true);
      const parentWorldQuat = new THREE.Quaternion();
      obj.parent.getWorldQuaternion(parentWorldQuat);
      const targetWorldQuat = new THREE.Quaternion().setFromEuler(targetEuler);
      obj.quaternion.copy(parentWorldQuat.invert().multiply(targetWorldQuat));
    } else {
      obj.rotation.copy(targetEuler);
    }
  }
  if (patch.scale) {
    obj.scale.set(
      Math.max(0.01, patch.scale[0]),
      Math.max(0.01, patch.scale[1]),
      Math.max(0.01, patch.scale[2]),
    );
  }
  obj.updateMatrixWorld(true);
}

/**
 * Generates a smooth photographic infinite cyclorama sweep (L-curve studio backdrop).
 */
function createCycloramaGeometry(
  width = 10,
  depth = 7,
  height = 5.5,
  radius = 2.0,
  curveSegments = 16,
): THREE.BufferGeometry {
  const profile: [number, number][] = [];
  // Front floor edge -> start of curve
  const flatDepth = Math.max(0.5, depth - radius);
  profile.push([flatDepth * 0.5, 0]);
  profile.push([-(flatDepth * 0.5), 0]);

  // Smooth quarter-circle sweep from floor (y=0) up to vertical back wall
  const cx = -(flatDepth * 0.5);
  const cy = radius;
  for (let i = 1; i <= curveSegments; i++) {
    const theta = -Math.PI / 2 - (i / curveSegments) * (Math.PI / 2);
    const z = cx + Math.cos(theta) * radius;
    const y = cy + Math.sin(theta) * radius;
    profile.push([z, y]);
  }

  // Top of vertical wall
  profile.push([cx - radius, height]);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const halfW = width / 2;
  const totalProfile = profile.length;

  for (let i = 0; i < totalProfile; i++) {
    const [z, y] = profile[i];
    const v = i / (totalProfile - 1);
    positions.push(-halfW, y, z);
    uvs.push(0, v);
    positions.push(halfW, y, z);
    uvs.push(1, v);

    if (i < totalProfile - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Front-facing winding: +Y on floor, +Z on vertical back wall (facing camera)
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class SceneBuilderManager {
  private readonly scene: THREE.Scene;

  public readonly userSceneRoot = new THREE.Group();
  public readonly userLightsGroup = new THREE.Group();
  public readonly userPrimitivesGroup = new THREE.Group();
  private readonly helpersGroup = new THREE.Group();
  private readonly pickProxiesGroup = new THREE.Group();

  private lights = new Map<string, ManagedLightRecord>();
  private primitives = new Map<string, ManagedPrimitiveRecord>();
  private showLightHelpers = true;
  private lightBeamLength: LightBeamLength = 'medium';
  private counters: Record<string, number> = {};

  private readonly beamDotGeo = new THREE.SphereGeometry(0.045, 10, 8);
  private readonly beamDotMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#f7d87c'),
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });

  private readonly proxyMaterial = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffbe55'),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    if (!rectAreaLibInitialized) {
      try {
        RectAreaLightUniformsLib.init();
      } catch {
        // Safe fallback in headless unit test environments without WebGL shaders
      }
      rectAreaLibInitialized = true;
    }

    this.userSceneRoot.name = 'Scene_Studio_Elements';
    this.userLightsGroup.name = 'Studio_Lights';
    this.userPrimitivesGroup.name = 'Studio_Objects';
    this.userSceneRoot.add(this.userLightsGroup, this.userPrimitivesGroup);

    this.helpersGroup.name = '__PreviewLab_LightHelpers';
    this.pickProxiesGroup.name = '__PreviewLab_LightPickProxies';

    this.scene.add(this.userSceneRoot, this.helpersGroup, this.pickProxiesGroup);
  }

  private nextName(prefix: string): string {
    const n = (this.counters[prefix] ?? 0) + 1;
    this.counters[prefix] = n;
    return `${prefix}_${String(n).padStart(2, '0')}`;
  }

  private createLightBeam(colorHex: string): {
    beamGroup: THREE.Group;
    beamLine: THREE.Line;
    beamDot: THREE.Mesh;
  } {
    const len = BEAM_LENGTH_METERS[this.lightBeamLength] || 4.2;
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -len),
    ]);
    const mat = new THREE.LineDashedMaterial({
      color: new THREE.Color(colorHex).lerp(new THREE.Color('#ffe082'), 0.45),
      dashSize: 0.14,
      gapSize: 0.1,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();

    const dot = new THREE.Mesh(this.beamDotGeo, this.beamDotMat);
    dot.position.set(0, 0, -len);

    const beamGroup = new THREE.Group();
    beamGroup.name = '__LightDirectionBeam';
    beamGroup.add(line, dot);
    return { beamGroup, beamLine: line, beamDot: dot };
  }

  public addLight(
    kind: SceneLightKind,
    config?: Partial<SceneLightInfo>,
    spawnOrigin?: [number, number, number],
  ): SceneLightInfo {
    const defaultKelvin = config?.kelvin ?? 5600;
    const useKelvin = config?.useKelvin ?? true;
    const hex = useKelvin ? kelvinToHex(defaultKelvin) : (config?.color ?? '#ffffff');
    const shadowMapSize = config?.shadowMapSize ?? 1024;
    const shadowFrustum = config?.shadowFrustum ?? 6;

    // Blender 3D Cursor spawn: if cursor was moved off origin, spawn light directly at cursor!
    const cursorMoved =
      spawnOrigin !== undefined &&
      Math.hypot(spawnOrigin[0], spawnOrigin[1], spawnOrigin[2]) > 0.001;
    const resolvePos = (fallback: [number, number, number]): [number, number, number] =>
      config?.position ?? (cursorMoved && spawnOrigin ? spawnOrigin : fallback);

    let light: THREE.Light;
    let helper: THREE.Object3D;
    let proxyGeo: THREE.BufferGeometry;

    if (kind === 'sun') {
      const sun = new THREE.DirectionalLight(hex, config?.intensity ?? 2.4);
      sun.name = config?.name || this.nextName('Sun_Light');
      sun.position.set(...resolvePos([4.5, 7.0, 4.0]));
      // Attach target as child along local -Z so rotating the light aims it just like Blender!
      sun.add(sun.target);
      sun.target.position.set(0, 0, -4);
      if (config?.rotationDeg) {
        applyTransformSnapshot(sun, { rotationDeg: config.rotationDeg });
      } else {
        sun.lookAt(0, 0.7, 0);
      }
      sun.castShadow = config?.castShadow ?? true;
      sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      sun.shadow.camera.near = 0.2;
      sun.shadow.camera.far = 45;
      sun.shadow.camera.left = -shadowFrustum;
      sun.shadow.camera.right = shadowFrustum;
      sun.shadow.camera.top = shadowFrustum;
      sun.shadow.camera.bottom = -shadowFrustum;
      sun.shadow.bias = config?.shadowBias ?? -0.0004;
      sun.shadow.normalBias = 0.02;
      sun.shadow.radius = config?.shadowRadius ?? 3;

      light = sun;
      helper = new THREE.DirectionalLightHelper(sun, 0.65);
      proxyGeo = new THREE.SphereGeometry(0.28, 12, 12);
    } else if (kind === 'area') {
      const width = config?.width ?? 3.0;
      const height = config?.height ?? 2.0;
      const area = new THREE.RectAreaLight(hex, config?.intensity ?? 5.0, width, height);
      area.name = config?.name || this.nextName('Area_Softbox');
      area.position.set(...resolvePos([-3.4, 2.8, 3.0]));
      if (config?.rotationDeg) {
        applyTransformSnapshot(area, { rotationDeg: config.rotationDeg });
      } else {
        area.lookAt(0, 0.9, 0);
      }

      light = area;
      helper = new RectAreaLightHelper(area);
      // Compact central pick handle offset slightly behind helper to prevent Z-fighting or stealing model clicks
      proxyGeo = new THREE.PlaneGeometry(Math.min(width * 0.45, 0.9), Math.min(height * 0.45, 0.65));
      proxyGeo.translate(0, 0, -0.02);
    } else if (kind === 'spot') {
      const spot = new THREE.SpotLight(
        hex,
        config?.intensity ?? 18,
        config?.distance ?? 22,
        THREE.MathUtils.degToRad(config?.angleDeg ?? 35),
        config?.penumbra ?? 0.35,
        config?.decay ?? 2,
      );
      spot.name = config?.name || this.nextName('Spot_Light');
      spot.position.set(...resolvePos([3.4, 5.2, 2.6]));
      spot.add(spot.target);
      spot.target.position.set(0, 0, -4);
      if (config?.rotationDeg) {
        applyTransformSnapshot(spot, { rotationDeg: config.rotationDeg });
      } else {
        spot.lookAt(0, 0.7, 0);
      }
      spot.castShadow = config?.castShadow ?? true;
      spot.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      spot.shadow.bias = config?.shadowBias ?? -0.0003;
      spot.shadow.normalBias = 0.02;
      spot.shadow.radius = config?.shadowRadius ?? 3;

      light = spot;
      helper = new THREE.SpotLightHelper(spot);
      // Align cone tip along local -Z emission direction (default ConeGeometry points +Y)
      proxyGeo = new THREE.ConeGeometry(0.26, 0.45, 12);
      proxyGeo.rotateX(Math.PI / 2);
    } else {
      const point = new THREE.PointLight(
        hex,
        config?.intensity ?? 12,
        config?.distance ?? 16,
        config?.decay ?? 2,
      );
      point.name = config?.name || this.nextName('Point_Light');
      point.position.set(...resolvePos([2.5, 2.8, 2.2]));
      point.castShadow = config?.castShadow ?? true;
      point.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      point.shadow.bias = config?.shadowBias ?? -0.0005;
      point.shadow.normalBias = 0.02;
      point.shadow.radius = config?.shadowRadius ?? 3;

      light = point;
      helper = new THREE.PointLightHelper(point, 0.24);
      proxyGeo = new THREE.SphereGeometry(0.24, 12, 12);
    }

    light.visible = config?.enabled ?? true;
    light.userData.sceneBuilderLight = true;
    light.userData.lightKind = kind;

    const pickProxy = new THREE.Mesh(proxyGeo, this.proxyMaterial);
    pickProxy.name = `__PickProxy_${light.name}`;
    pickProxy.userData.proxyTargetUuid = light.uuid;
    pickProxy.visible = this.showLightHelpers && light.visible;

    // Blender-style thin dashed light direction ray (Sun, Area Softbox, Spot)
    let beamGroup: THREE.Group | null = null;
    let beamLine: THREE.Line | null = null;
    let beamDot: THREE.Mesh | null = null;
    if (kind === 'sun' || kind === 'area' || kind === 'spot') {
      const createdBeam = this.createLightBeam(hex);
      beamGroup = createdBeam.beamGroup;
      beamLine = createdBeam.beamLine;
      beamDot = createdBeam.beamDot;
      this.helpersGroup.add(beamGroup);
    }

    this.userLightsGroup.add(light);
    this.helpersGroup.add(helper);
    this.pickProxiesGroup.add(pickProxy);

    this.lights.set(light.uuid, {
      kind,
      light,
      helper,
      beamGroup,
      beamLine,
      beamDot,
      pickProxy,
      kelvin: defaultKelvin,
      useKelvin,
      shadowMapSize,
      shadowFrustum,
    });

    this.syncHelpers();
    return this.toLightInfo(this.lights.get(light.uuid)!);
  }

  public updateLight(uuid: string, patch: Partial<SceneLightInfo>): SceneLightInfo | null {
    const rec = this.lights.get(uuid);
    if (!rec) return null;

    const { light, kind } = rec;

    if (patch.name !== undefined) light.name = patch.name;
    if (patch.enabled !== undefined) light.visible = patch.enabled;
    if (patch.intensity !== undefined) light.intensity = Math.max(0, patch.intensity);

    if (patch.useKelvin !== undefined) rec.useKelvin = patch.useKelvin;
    if (patch.kelvin !== undefined) {
      rec.kelvin = Math.min(12000, Math.max(1800, patch.kelvin));
      rec.useKelvin = true;
      light.color.set(kelvinToHex(rec.kelvin));
    } else if (patch.color !== undefined) {
      rec.useKelvin = false;
      light.color.set(patch.color);
    }

    if (patch.position || patch.rotationDeg) {
      applyTransformSnapshot(light, {
        position: patch.position,
        rotationDeg: patch.rotationDeg,
      });
    }

    // Shadow properties (game-engine style per-light Cast Shadow control)
    if (kind !== 'area') {
      if (patch.castShadow !== undefined) {
        light.castShadow = patch.castShadow;
      }
      if (light.shadow) {
        if (patch.shadowBias !== undefined) light.shadow.bias = patch.shadowBias;
        if (patch.shadowRadius !== undefined) light.shadow.radius = patch.shadowRadius;
        if (patch.shadowMapSize !== undefined && patch.shadowMapSize !== rec.shadowMapSize) {
          rec.shadowMapSize = patch.shadowMapSize;
          light.shadow.mapSize.set(patch.shadowMapSize, patch.shadowMapSize);
          if (light.shadow.map) {
            light.shadow.map.dispose();
            light.shadow.map = null;
          }
        }
      }
    }

    // Type-specific parameters
    if (kind === 'sun' && light instanceof THREE.DirectionalLight) {
      if (patch.shadowFrustum !== undefined) {
        rec.shadowFrustum = Math.max(1, patch.shadowFrustum);
        light.shadow.camera.left = -rec.shadowFrustum;
        light.shadow.camera.right = rec.shadowFrustum;
        light.shadow.camera.top = rec.shadowFrustum;
        light.shadow.camera.bottom = -rec.shadowFrustum;
        light.shadow.camera.updateProjectionMatrix();
      }
    } else if (kind === 'area' && light instanceof THREE.RectAreaLight) {
      let sizeChanged = false;
      if (patch.width !== undefined) {
        light.width = Math.max(0.1, patch.width);
        sizeChanged = true;
      }
      if (patch.height !== undefined) {
        light.height = Math.max(0.1, patch.height);
        sizeChanged = true;
      }
      if (sizeChanged) {
        rec.pickProxy.geometry.dispose();
        rec.pickProxy.geometry = new THREE.PlaneGeometry(light.width, light.height);
      }
    } else if (kind === 'spot' && light instanceof THREE.SpotLight) {
      if (patch.angleDeg !== undefined) {
        light.angle = THREE.MathUtils.degToRad(Math.min(89, Math.max(5, patch.angleDeg)));
      }
      if (patch.penumbra !== undefined) light.penumbra = Math.min(1, Math.max(0, patch.penumbra));
      if (patch.distance !== undefined) light.distance = Math.max(0, patch.distance);
      if (patch.decay !== undefined) light.decay = Math.max(0, patch.decay);
    } else if (kind === 'point' && light instanceof THREE.PointLight) {
      if (patch.distance !== undefined) light.distance = Math.max(0, patch.distance);
      if (patch.decay !== undefined) light.decay = Math.max(0, patch.decay);
    }

    this.syncHelpers();
    return this.toLightInfo(rec);
  }

  public addPrimitive(
    kind: ScenePrimitiveKind,
    config?: Partial<ScenePrimitiveInfo>,
    spawnOrigin?: [number, number, number],
  ): { info: ScenePrimitiveInfo; mesh: THREE.Mesh } {
    let geo: THREE.BufferGeometry;
    let defaultName: string;
    let defaultPos: [number, number, number] = [0, 0.5, 0];
    let defaultRotDeg: [number, number, number] = [0, 0, 0];
    let defaultColor = '#565c66';
    let defaultRough = 0.65;
    let defaultMetal = 0.05;
    let defaultCastShadow = true;
    let defaultReceiveShadow = true;

    if (kind === 'plane') {
      // Standard Blender-style horizontal 2x2m Plane with baked -90° X so local X/Y/Z === Global X/Y/Z at spawn!
      geo = new THREE.PlaneGeometry(2, 2);
      geo.rotateX(-Math.PI / 2);
      defaultName = this.nextName('Plane');
      defaultPos = [0, 0, 0];
      defaultRotDeg = [0, 0, 0];
      defaultColor = '#666e7a';
      defaultRough = 0.68;
      defaultMetal = 0.05;
      defaultCastShadow = true;
      defaultReceiveShadow = true;
    } else if (kind === 'studio-floor') {
      // Bake horizontal orientation into geometry so Rotation = (0,0,0) and Global/Local axes match!
      geo = new THREE.PlaneGeometry(16, 16);
      geo.rotateX(-Math.PI / 2);
      defaultName = this.nextName('Studio_Floor');
      defaultPos = [0, 0, 0];
      defaultRotDeg = [0, 0, 0];
      defaultColor = '#2d3036';
      defaultRough = 0.82;
      defaultCastShadow = false;
      defaultReceiveShadow = true;
    } else if (kind === 'cyclorama') {
      geo = createCycloramaGeometry(12, 8, 6, 2.2, 18);
      defaultName = this.nextName('Studio_Cyclorama');
      defaultPos = [0, 0, -1.2];
      defaultColor = '#343840';
      defaultRough = 0.88;
      defaultCastShadow = false;
      defaultReceiveShadow = true;
    } else if (kind === 'pedestal') {
      geo = new THREE.CylinderGeometry(1.1, 1.2, 0.55, 48);
      defaultName = this.nextName('Studio_Pedestal');
      defaultPos = [0, 0.275, 0];
      defaultColor = '#3c4048';
      defaultRough = 0.45;
      defaultMetal = 0.1;
    } else if (kind === 'bounce-card') {
      // Photographic white studio bounce card / reflector panel (essential for metallic reflections & GI bounce)
      geo = new THREE.PlaneGeometry(2.6, 3.0);
      defaultName = this.nextName('Bounce_Reflector');
      defaultPos = [-2.8, 1.5, -1.6];
      defaultRotDeg = [0, 38, 0];
      defaultColor = '#f4f6fa';
      defaultRough = 0.92;
      defaultMetal = 0.0;
      defaultCastShadow = false;
      defaultReceiveShadow = false;
    } else if (kind === 'sphere') {
      geo = new THREE.SphereGeometry(0.6, 36, 36);
      defaultName = this.nextName('Sphere');
      defaultPos = [1.8, 0.6, 0];
      defaultColor = '#7d8796';
      defaultRough = 0.25;
      defaultMetal = 0.2;
    } else if (kind === 'cylinder') {
      geo = new THREE.CylinderGeometry(0.5, 0.5, 1.2, 36);
      defaultName = this.nextName('Cylinder');
      defaultPos = [-1.8, 0.6, 0];
      defaultColor = '#707987';
      defaultRough = 0.35;
    } else {
      geo = new THREE.BoxGeometry(1, 1, 1);
      defaultName = this.nextName('Cube');
      defaultPos = [1.8, 0.5, 0];
      defaultColor = '#727b8a';
      defaultRough = 0.45;
    }

    const isOpenSurface =
      kind === 'plane' || kind === 'studio-floor' || kind === 'bounce-card' || kind === 'cyclorama';
    const mat = new THREE.MeshStandardMaterial({
      name: `Mat_${config?.name || defaultName}`,
      color: new THREE.Color(config?.color ?? defaultColor),
      roughness: config?.roughness ?? defaultRough,
      metalness: config?.metalness ?? defaultMetal,
      side: isOpenSurface ? THREE.DoubleSide : THREE.FrontSide,
      polygonOffset: kind === 'studio-floor' || kind === 'plane',
      polygonOffsetFactor: kind === 'studio-floor' || kind === 'plane' ? 1 : 0,
      polygonOffsetUnits: kind === 'studio-floor' || kind === 'plane' ? 1 : 0,
      emissive: kind === 'bounce-card' ? new THREE.Color('#eef2f8') : new THREE.Color('#000000'),
      emissiveIntensity: kind === 'bounce-card' ? 0.55 : 0,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = config?.name || defaultName;
    mesh.castShadow = config?.castShadow ?? defaultCastShadow;
    mesh.receiveShadow = config?.receiveShadow ?? defaultReceiveShadow;
    mesh.visible = config?.visible ?? true;
    mesh.userData.sceneBuilderPrimitive = true;
    mesh.userData.primitiveKind = kind;

    // Blender 3D Cursor spawn: if cursor was moved off origin, spawn directly at cursor!
    const cursorMoved =
      spawnOrigin !== undefined &&
      Math.hypot(spawnOrigin[0], spawnOrigin[1], spawnOrigin[2]) > 0.001;
    const spawnPos: [number, number, number] =
      config?.position ?? (cursorMoved && spawnOrigin ? spawnOrigin : defaultPos);

    applyTransformSnapshot(mesh, {
      position: spawnPos,
      rotationDeg: config?.rotationDeg ?? defaultRotDeg,
      scale: config?.scale ?? [1, 1, 1],
    });

    this.userPrimitivesGroup.add(mesh);
    this.primitives.set(mesh.uuid, { kind, mesh });

    return { info: this.toPrimitiveInfo(this.primitives.get(mesh.uuid)!), mesh };
  }

  public duplicateObject(uuid: string): { uuid: string; kind: 'light' | 'primitive' } | null {
    const lightRec = this.lights.get(uuid);
    if (lightRec) {
      const info = this.toLightInfo(lightRec);
      const created = this.addLight(info.kind, {
        ...info,
        name: undefined,
        position: [info.position[0] + 0.8, info.position[1], info.position[2] + 0.4],
      });
      return { uuid: created.uuid, kind: 'light' };
    }

    const primRec = this.primitives.get(uuid);
    if (primRec) {
      const info = this.toPrimitiveInfo(primRec);
      const { info: created } = this.addPrimitive(info.kind, {
        ...info,
        name: undefined,
        position: [info.position[0] + 0.8, info.position[1], info.position[2]],
      });
      return { uuid: created.uuid, kind: 'primitive' };
    }

    return null;
  }

  public removeObject(uuid: string): boolean {
    const lightRec = this.lights.get(uuid);
    if (lightRec) {
      this.userLightsGroup.remove(lightRec.light);
      this.helpersGroup.remove(lightRec.helper);
      if (lightRec.beamGroup) {
        this.helpersGroup.remove(lightRec.beamGroup);
      }
      if (lightRec.beamLine) {
        lightRec.beamLine.geometry.dispose();
        (lightRec.beamLine.material as THREE.Material).dispose();
      }
      this.pickProxiesGroup.remove(lightRec.pickProxy);
      if ('dispose' in lightRec.helper && typeof (lightRec.helper as { dispose?: () => void }).dispose === 'function') {
        (lightRec.helper as { dispose: () => void }).dispose();
      }
      lightRec.pickProxy.geometry.dispose();
      if (lightRec.light.shadow?.map) {
        lightRec.light.shadow.map.dispose();
      }
      lightRec.light.dispose();
      this.lights.delete(uuid);
      return true;
    }

    const primRec = this.primitives.get(uuid);
    if (primRec) {
      this.userPrimitivesGroup.remove(primRec.mesh);
      primRec.mesh.geometry.dispose();
      const mats = Array.isArray(primRec.mesh.material)
        ? primRec.mesh.material
        : [primRec.mesh.material];
      mats.forEach((m) => m.dispose());
      this.primitives.delete(uuid);
      return true;
    }

    return false;
  }

  public clearAll(): void {
    for (const uuid of Array.from(this.lights.keys())) {
      this.removeObject(uuid);
    }
    for (const uuid of Array.from(this.primitives.keys())) {
      this.removeObject(uuid);
    }
  }

  public getLightObject(uuid: string | null): THREE.Light | null {
    if (!uuid) return null;
    return this.lights.get(uuid)?.light ?? null;
  }

  public getPrimitiveMesh(uuid: string | null): THREE.Mesh | null {
    if (!uuid) return null;
    return this.primitives.get(uuid)?.mesh ?? null;
  }

  public getUserObjectByUuid(uuid: string | null): THREE.Object3D | null {
    if (!uuid) return null;
    return this.lights.get(uuid)?.light ?? this.primitives.get(uuid)?.mesh ?? null;
  }

  public isUserManaged(uuid: string | null): boolean {
    if (!uuid) return false;
    return this.lights.has(uuid) || this.primitives.has(uuid);
  }

  private shadowAnchorCenter = new THREE.Vector3(0, 0.7, 0);

  public setShadowAnchorCenter(center: THREE.Vector3): void {
    this.shadowAnchorCenter.copy(center);
    this.syncHelpers();
  }

  public aimLightAt(uuid: string, target: THREE.Vector3): SceneLightInfo | null {
    const rec = this.lights.get(uuid);
    if (!rec || rec.kind === 'point') return null;
    rec.light.lookAt(target);
    rec.light.updateMatrixWorld(true);
    this.syncHelpers();
    return this.toLightInfo(rec);
  }

  public hasVisibleFloorPrimitive(): boolean {
    for (const rec of this.primitives.values()) {
      if (
        (rec.kind === 'studio-floor' || rec.kind === 'cyclorama') &&
        rec.mesh.visible &&
        this.userPrimitivesGroup.visible
      ) {
        return true;
      }
    }
    return false;
  }

  public pickLightAtRay(raycaster: THREE.Raycaster): { uuid: string; distance: number } | null {
    if (!this.showLightHelpers || this.lights.size === 0) return null;
    const hits = raycaster.intersectObjects(this.pickProxiesGroup.children, false);
    const hit = hits.find((h) => h.object.visible);
    const uuid = hit?.object.userData.proxyTargetUuid as string | undefined;
    return hit && uuid ? { uuid, distance: hit.distance } : null;
  }

  public setShowLightHelpers(visible: boolean): void {
    this.showLightHelpers = visible;
    this.helpersGroup.visible = visible;
    this.pickProxiesGroup.visible = visible;
    this.syncHelpers();
  }

  public setLightBeamLength(length: LightBeamLength): void {
    this.lightBeamLength = length;
    const meters = BEAM_LENGTH_METERS[length];

    this.lights.forEach((rec) => {
      if (!rec.beamGroup || !rec.beamLine || !rec.beamDot) return;
      if (meters <= 0) {
        rec.beamGroup.visible = false;
        return;
      }

      const posAttr = rec.beamLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(1, 0, 0, -meters);
      posAttr.needsUpdate = true;
      rec.beamLine.computeLineDistances();
      rec.beamDot.position.set(0, 0, -meters);
    });

    this.syncHelpers();
  }

  public getLightBeamLength(): LightBeamLength {
    return this.lightBeamLength;
  }

  public syncHelpers(): void {
    const showBeams = this.lightBeamLength !== 'off';
    const worldPos = new THREE.Vector3();
    const worldQuat = new THREE.Quaternion();
    const isEffectivelyVisible = (obj: THREE.Object3D): boolean => {
      let curr: THREE.Object3D | null = obj;
      while (curr) {
        if (!curr.visible) return false;
        curr = curr.parent;
      }
      return true;
    };

    this.lights.forEach((rec) => {
      rec.light.updateMatrixWorld(true);
      const groupVisible = isEffectivelyVisible(this.userLightsGroup);
      const lightActive = isEffectivelyVisible(rec.light);
      rec.light.getWorldPosition(worldPos);
      rec.light.getWorldQuaternion(worldQuat);

      // Keep muted lights subtly visible/selectable if group is visible, hide if group or helpers off
      rec.helper.visible = this.showLightHelpers && groupVisible && lightActive;
      rec.pickProxy.visible = this.showLightHelpers && groupVisible && lightActive;

      rec.pickProxy.position.copy(worldPos);
      rec.pickProxy.quaternion.copy(worldQuat);

      if (rec.beamGroup && rec.beamLine) {
        rec.beamGroup.visible = this.showLightHelpers && groupVisible && lightActive && showBeams;
        rec.beamGroup.position.copy(worldPos);
        rec.beamGroup.quaternion.copy(worldQuat);
        const beamMat = rec.beamLine.material as THREE.LineDashedMaterial;
        beamMat.color.copy(rec.light.color).lerp(new THREE.Color('#ffe082'), 0.45);
      }

      // Keep Sun shadow frustum anchored on the scene center in light-view space so rotating a Sun never loses shadows!
      if (rec.light instanceof THREE.DirectionalLight) {
        const cam = rec.light.shadow.camera;
        const targetWorld = new THREE.Vector3();
        rec.light.target.getWorldPosition(targetWorld);
        const viewMat = new THREE.Matrix4().lookAt(worldPos, targetWorld, new THREE.Vector3(0, 1, 0));
        // Handle vertical top/bottom sun degeneracy
        const beamDir = targetWorld.clone().sub(worldPos).normalize();
        if (Math.abs(beamDir.y) > 0.98) {
          viewMat.lookAt(worldPos, targetWorld, new THREE.Vector3(0, 0, 1));
        }
        viewMat.setPosition(worldPos);
        const invView = viewMat.clone().invert();
        const localAnchor = this.shadowAnchorCenter.clone().applyMatrix4(invView);
        const f = rec.shadowFrustum;
        const anchorDist = -localAnchor.z;
        cam.left = localAnchor.x - f;
        cam.right = localAnchor.x + f;
        cam.bottom = localAnchor.y - f;
        cam.top = localAnchor.y + f;
        cam.near = anchorDist - f * 2.5;
        cam.far = anchorDist + f * 2.5;
        cam.updateProjectionMatrix();
      }

      if (
        rec.helper instanceof THREE.DirectionalLightHelper ||
        rec.helper instanceof THREE.SpotLightHelper ||
        rec.helper instanceof THREE.PointLightHelper
      ) {
        rec.helper.update();
      } else if (rec.helper instanceof RectAreaLightHelper) {
        rec.helper.position.copy(worldPos);
        rec.helper.quaternion.copy(worldQuat);
      }
    });
  }

  public getHelpersGroup(): THREE.Group {
    return this.helpersGroup;
  }

  public getPickProxiesGroup(): THREE.Group {
    return this.pickProxiesGroup;
  }

  public getLightInfos(): SceneLightInfo[] {
    return Array.from(this.lights.values()).map((rec) => this.toLightInfo(rec));
  }

  public getPrimitiveInfos(): ScenePrimitiveInfo[] {
    return Array.from(this.primitives.values()).map((rec) => this.toPrimitiveInfo(rec));
  }

  public importSceneElements(
    lightsData?: SceneLightInfo[],
    primitivesData?: ScenePrimitiveInfo[],
  ): void {
    this.clearAll();
    if (Array.isArray(lightsData)) {
      for (const l of lightsData) {
        this.addLight(l.kind, l);
      }
    }
    if (Array.isArray(primitivesData)) {
      for (const p of primitivesData) {
        this.addPrimitive(p.kind, p);
      }
    }
  }

  private toLightInfo(rec: ManagedLightRecord): SceneLightInfo {
    const { light, kind } = rec;
    const tf = extractTransformSnapshot(light);

    const isArea = light instanceof THREE.RectAreaLight;
    const isSpot = light instanceof THREE.SpotLight;
    const isPoint = light instanceof THREE.PointLight;

    return {
      uuid: light.uuid,
      name: light.name,
      kind,
      enabled: light.visible,
      color: `#${light.color.getHexString()}`,
      kelvin: rec.kelvin,
      useKelvin: rec.useKelvin,
      intensity: Number(light.intensity.toFixed(2)),
      castShadow: kind !== 'area' ? light.castShadow : false,
      supportsShadow: kind !== 'area',
      shadowMapSize: rec.shadowMapSize,
      shadowBias: light.shadow ? light.shadow.bias : -0.0004,
      shadowRadius: light.shadow ? light.shadow.radius : 3,
      shadowFrustum: rec.shadowFrustum,
      width: isArea ? Number(light.width.toFixed(2)) : 3,
      height: isArea ? Number(light.height.toFixed(2)) : 2,
      angleDeg: isSpot ? round1(THREE.MathUtils.radToDeg(light.angle)) : 35,
      penumbra: isSpot ? Number(light.penumbra.toFixed(2)) : 0.35,
      distance: isSpot || isPoint ? Number(light.distance.toFixed(1)) : 20,
      decay: isSpot || isPoint ? Number(light.decay.toFixed(2)) : 2,
      position: tf.position,
      rotationDeg: tf.rotationDeg,
    };
  }

  private toPrimitiveInfo(rec: ManagedPrimitiveRecord): ScenePrimitiveInfo {
    const { mesh, kind } = rec;
    const tf = extractTransformSnapshot(mesh);
    const std = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;

    return {
      uuid: mesh.uuid,
      name: mesh.name,
      kind,
      visible: mesh.visible,
      castShadow: mesh.castShadow,
      receiveShadow: mesh.receiveShadow,
      position: tf.position,
      rotationDeg: tf.rotationDeg,
      scale: tf.scale,
      color: std?.color ? `#${std.color.getHexString()}` : '#666666',
      roughness: typeof std?.roughness === 'number' ? Number(std.roughness.toFixed(2)) : 0.5,
      metalness: typeof std?.metalness === 'number' ? Number(std.metalness.toFixed(2)) : 0.0,
    };
  }

  public dispose(): void {
    this.clearAll();
    this.proxyMaterial.dispose();
    this.beamDotGeo.dispose();
    this.beamDotMat.dispose();
    this.scene.remove(this.userSceneRoot, this.helpersGroup, this.pickProxiesGroup);
  }
}
