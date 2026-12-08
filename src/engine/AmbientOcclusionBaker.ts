import * as THREE from 'three';
import {
  isOpticalOrTransparentMaterial,
  meshIsAllOpticalOrTransparent,
} from './MaterialClassifier';

export interface SmartAoOptions {
  /** Overall darkening strength (0..1), default 0.55 */
  strength?: number;
  /** Ground contact proximity darkening factor (0..1), default 0.45 */
  groundContactStrength?: number;
  /** Cavity / interior recess darkening factor (0..1), default 0.45 */
  cavityStrength?: number;
  /** Skip glass / transmissive / transparent meshes so they never darken or cast opaque occlusion */
  preserveGlass?: boolean;
}

/**
 * Deep-clones an Object3D hierarchy with independent BufferGeometries and Materials
 * so export-time Smart Baking & texture downscaling NEVER mutate the live viewport scene.
 */
export function cloneHierarchyForExport(source: THREE.Object3D): THREE.Group {
  const root = new THREE.Group();
  root.name = source.name || 'ExportRoot';

  const cloned = source.clone(true);
  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry = obj.geometry.clone();
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => m.clone());
      } else if (obj.material) {
        obj.material = obj.material.clone();
      }
    }
  });

  root.add(cloned);
  root.updateMatrixWorld(true);
  return root;
}

/**
 * Fast, deterministic Smart Ambient Occlusion Baker for web export tiers (Mid & Low).
 * Bakes:
 *  1. Ground-proximity contact darkening (base trim, cabinet feet, undersides near floorY)
 *  2. Sky hemisphere accessibility (upward-facing surfaces stay open & bright, undersides darken)
 *  3. Interior recess & sibling-mesh proximity occlusion (drawer gaps, shelves, inner cavities)
 *
 * Writes directly into glTF-native `COLOR_0` vertex colors and enables `vertexColors = true`
 * on cloned materials — delivering rich GTAO-like depth on any website with 0 extra draw calls
 * and 0 extra texture VRAM!
 */
export function bakeSmartAmbientOcclusion(
  root: THREE.Object3D,
  options: SmartAoOptions = {},
): { processedMeshes: number; processedVertices: number; skippedGlassMeshes: number } {
  const strength = options.strength ?? 0.58;
  const groundContactStrength = options.groundContactStrength ?? 0.48;
  const cavityStrength = options.cavityStrength ?? 0.42;
  const preserveGlass = options.preserveGlass ?? true;

  root.updateMatrixWorld(true);
  const fullBox = new THREE.Box3().setFromObject(root);
  if (fullBox.isEmpty()) {
    return { processedMeshes: 0, processedVertices: 0, skippedGlassMeshes: 0 };
  }

  const fullSize = new THREE.Vector3();
  const fullCenter = new THREE.Vector3();
  fullBox.getSize(fullSize);
  fullBox.getCenter(fullCenter);
  const diag = Math.max(fullSize.length(), 0.25);
  const minY = fullBox.min.y;
  const heightSpan = Math.max(fullSize.y, 0.25);

  // Gather OPAQUE mesh world bounding boxes for sibling proximity cavity checks
  // Glass / transparent doors are EXCLUDED so they neither darken via glTF COLOR_0 nor cast brick shadows!
  const meshes: { mesh: THREE.Mesh; box: THREE.Box3 }[] = [];
  let skippedGlassMeshes = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.visible && obj.geometry) {
      if (preserveGlass && meshIsAllOpticalOrTransparent(obj)) {
        skippedGlassMeshes += 1;
        return;
      }
      const box = new THREE.Box3().setFromObject(obj);
      if (!box.isEmpty()) {
        meshes.push({ mesh: obj, box });
      }
    }
  });

  const worldPos = new THREE.Vector3();
  const worldNormal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const probePoint = new THREE.Vector3();

  let processedVertices = 0;

  for (const entry of meshes) {
    const { mesh } = entry;
    const geo = mesh.geometry;
    const posAttr = geo.getAttribute('position');
    if (!posAttr) continue;

    if (!geo.getAttribute('normal')) {
      geo.computeVertexNormals();
    }
    const normAttr = geo.getAttribute('normal');
    const existingColor = geo.getAttribute('color');

    normalMatrix.getNormalMatrix(mesh.matrixWorld);

    const colors = new Float32Array(posAttr.count * 3);
    const probeOffset = diag * 0.045;

    for (let i = 0; i < posAttr.count; i++) {
      worldPos.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      worldNormal.fromBufferAttribute(normAttr, i).applyMatrix3(normalMatrix).normalize();

      // 1. Hemisphere sky visibility (upward faces open, downward undersides occluded)
      const skyVisibility = THREE.MathUtils.clamp(worldNormal.y * 0.42 + 0.65, 0.25, 1.0);

      // 2. Ground contact proximity darkening near minY
      const distToFloor = Math.max(0, worldPos.y - minY);
      const floorFactor = 1.0 - Math.exp(-distToFloor / Math.max(0.14, heightSpan * 0.14));
      const downwardBias = worldNormal.y < 0.15 ? 1.0 : 0.45;
      const groundAo = 1.0 - (1.0 - floorFactor) * groundContactStrength * downwardBias;

      // 3. Interior recess & sibling proximity occlusion (shelves, drawer gaps, inward faces)
      // Check if stepping slightly along the vertex normal enters another sibling mesh's AABB
      probePoint.copy(worldPos).addScaledVector(worldNormal, probeOffset);
      let siblingOcclusion = 0;
      for (let m = 0; m < meshes.length; m++) {
        const other = meshes[m];
        if (other.mesh === mesh) continue;
        if (other.box.containsPoint(probePoint)) {
          siblingOcclusion += 0.45;
          if (siblingOcclusion >= 0.85) break;
        }
      }

      // Interior recess check: vertices deep inside the global bounding box facing inward
      const relX = Math.abs(worldPos.x - fullCenter.x) / Math.max(fullSize.x * 0.5, 0.05);
      const relZ = Math.abs(worldPos.z - fullCenter.z) / Math.max(fullSize.z * 0.5, 0.05);
      const radialDepth = 1.0 - Math.min(1.0, Math.max(relX, relZ));
      const recessAo = 1.0 - Math.min(1.0, radialDepth * 0.55 + siblingOcclusion) * cavityStrength;

      // Combine AO terms smoothly
      const rawAo = skyVisibility * groundAo * recessAo;
      const finalAo = THREE.MathUtils.clamp(THREE.MathUtils.lerp(1.0, rawAo, strength), 0.28, 1.0);

      if (existingColor) {
        colors[i * 3] = existingColor.getX(i) * finalAo;
        colors[i * 3 + 1] = existingColor.getY(i) * finalAo;
        colors[i * 3 + 2] = existingColor.getZ(i) * finalAo;
      } else {
        colors[i * 3] = finalAo;
        colors[i * 3 + 1] = finalAo;
        colors[i * 3 + 2] = finalAo;
      }
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    processedVertices += posAttr.count;

    // Enable vertexColors on cloned standard/physical/basic opaque materials (NEVER darken glass/transparent slots!)
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (
        mat instanceof THREE.MeshStandardMaterial ||
        mat instanceof THREE.MeshBasicMaterial
      ) {
        if (!preserveGlass || !isOpticalOrTransparentMaterial(mat)) {
          mat.vertexColors = true;
          mat.needsUpdate = true;
        }
      }
    }
  }

  return { processedMeshes: meshes.length, processedVertices, skippedGlassMeshes };
}

const TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'transmissionMap',
  'thicknessMap',
  'specularColorMap',
  'sheenColorMap',
  'iridescenceMap',
  'anisotropyMap',
] as const;

/**
 * Safely disposes an export clone's cloned geometries, cloned materials, and ONLY
 * the textures explicitly created for the export — NEVER disposing shared live viewport textures!
 */
export function disposeExportClone(
  clone: THREE.Object3D,
  ownedTextures: THREE.Texture[] = [],
): void {
  const ownedSet = new Set(ownedTextures);
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        mat?.dispose();
      }
    }
  });
  ownedSet.forEach((tex) => tex.dispose());
}

/**
 * Downscales any image/canvas textures on a cloned hierarchy that exceed `maxResolution`
 * (e.g. 1024px for Mid tier, 512px for Low tier), returning newly created disposable textures.
 */
export function resizeTexturesOnClone(
  root: THREE.Object3D,
  maxResolution: number,
): { resizedCount: number; createdTextures: THREE.Texture[] } {
  const createdTextures: THREE.Texture[] = [];
  const cache = new Map<THREE.Texture, THREE.Texture>();
  let resizedCount = 0;

  const downscaleTexture = (src: THREE.Texture): THREE.Texture => {
    const cached = cache.get(src);
    if (cached) return cached;

    const img = src.image as { width?: number; height?: number } | undefined;
    if (!img || !img.width || !img.height) return src;
    const maxDim = Math.max(img.width, img.height);
    if (maxDim <= maxResolution) return src;

    const scale = maxResolution / maxDim;
    const targetW = Math.max(4, Math.round(img.width * scale));
    const targetH = Math.max(4, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return src;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    try {
      ctx.drawImage(img as CanvasImageSource, 0, 0, targetW, targetH);
    } catch {
      return src;
    }

    const next = new THREE.CanvasTexture(canvas);
    next.name = src.name;
    next.colorSpace = src.colorSpace;
    next.wrapS = src.wrapS;
    next.wrapT = src.wrapT;
    next.repeat.copy(src.repeat);
    next.offset.copy(src.offset);
    next.rotation = src.rotation;
    next.flipY = src.flipY;
    next.needsUpdate = true;

    cache.set(src, next);
    createdTextures.push(next);
    resizedCount += 1;
    return next;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      const record = mat as unknown as Record<string, unknown>;
      let touched = false;
      for (const slot of TEXTURE_SLOTS) {
        const val = record[slot];
        if (val instanceof THREE.Texture) {
          const next = downscaleTexture(val);
          if (next !== val) {
            record[slot] = next;
            touched = true;
          }
        }
      }
      if (touched) {
        mat.needsUpdate = true;
      }
    }
  });

  return { resizedCount, createdTextures };
}
