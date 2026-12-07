import * as THREE from 'three';
import type {
  DiagnosticsRuntimeTelemetry,
  DiagnosticsStaticReport,
  GltfMetadata,
  TextureDiagnosticInfo,
} from '@/types/lab';

export function estimateTextureBytes(texture: THREE.Texture): {
  width: number;
  height: number;
  bytes: number;
  isCompressed: boolean;
} {
  const isCompressed = Boolean((texture as THREE.CompressedTexture).isCompressedTexture);

  if (isCompressed) {
    const comp = texture as THREE.CompressedTexture;
    const mipmaps = comp.mipmaps ?? [];
    let total = 0;
    let width = 0;
    let height = 0;
    for (let i = 0; i < mipmaps.length; i++) {
      const m = mipmaps[i];
      if (i === 0) {
        width = m.width ?? 0;
        height = m.height ?? 0;
      }
      total += m.data ? m.data.byteLength : 0;
    }
    if (total === 0 && width > 0 && height > 0) {
      // Conservative compressed GPU footprint (~1 byte/px including mipmaps)
      total = Math.round(width * height * 1.333);
    }
    return { width, height, bytes: total, isCompressed: true };
  }

  const image = texture.image as
    | { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
    | undefined;

  const width = image?.width || image?.naturalWidth || 0;
  const height = image?.height || image?.naturalHeight || 0;
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0, bytes: 0, isCompressed: false };
  }

  const bytesPerPixel = texture.format === THREE.RedFormat ? 1 : 4;
  const mipMultiplier = texture.generateMipmaps ? 4 / 3 : 1;
  const bytes = Math.round(width * height * bytesPerPixel * mipMultiplier);

  return { width, height, bytes, isCompressed: false };
}

export function collectStaticDiagnostics(
  root: THREE.Object3D | null,
  animations: THREE.AnimationClip[],
  metadata: GltfMetadata,
): DiagnosticsStaticReport {
  if (!root) {
    return {
      triangles: 0,
      vertices: 0,
      objects: 0,
      meshes: 0,
      materials: 0,
      textures: 0,
      animations: 0,
      fileSizeBytes: metadata.fileSizeBytes,
      estimatedTextureMemoryBytes: 0,
      textureList: [],
      metadata,
    };
  }

  let triangles = 0;
  let vertices = 0;
  let objects = 0;
  let meshes = 0;

  const uniqueMaterials = new Set<THREE.Material>();
  const uniqueTextures = new Map<string, THREE.Texture>();

  root.traverse((obj) => {
    objects += 1;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes += 1;

    const geo = mesh.geometry;
    if (geo) {
      const posAttr = geo.getAttribute('position');
      if (posAttr) {
        vertices += posAttr.count;
        if (geo.index) {
          triangles += Math.floor(geo.index.count / 3);
        } else {
          triangles += Math.floor(posAttr.count / 3);
        }
      }
    }

    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      uniqueMaterials.add(mat);
      for (const [propName, val] of Object.entries(mat)) {
        if (val && (val as THREE.Texture).isTexture) {
          const tex = val as THREE.Texture;
          if (!uniqueTextures.has(tex.uuid)) {
            if (!tex.name) {
              tex.name = `${mat.name || 'Mat'}_${propName}`;
            }
            uniqueTextures.set(tex.uuid, tex);
          }
        }
      }
    }
  });

  let estimatedTextureMemoryBytes = 0;
  const textureList: TextureDiagnosticInfo[] = [];

  uniqueTextures.forEach((tex) => {
    const info = estimateTextureBytes(tex);
    estimatedTextureMemoryBytes += info.bytes;
    textureList.push({
      name: tex.name || `Texture_${tex.id}`,
      width: info.width,
      height: info.height,
      estimatedBytes: info.bytes,
      isCompressed: info.isCompressed,
    });
  });

  textureList.sort((a, b) => b.estimatedBytes - a.estimatedBytes);

  return {
    triangles,
    vertices,
    objects,
    meshes,
    materials: uniqueMaterials.size,
    textures: uniqueTextures.size,
    animations: animations.length,
    fileSizeBytes: metadata.fileSizeBytes,
    estimatedTextureMemoryBytes,
    textureList,
    metadata,
  };
}

export class RuntimeTelemetryTracker {
  private frames = 0;
  private lastSampleTime = performance.now();
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;

  public tick(renderer: THREE.WebGLRenderer): DiagnosticsRuntimeTelemetry | null {
    this.frames += 1;
    const now = performance.now();
    const elapsed = now - this.lastSampleTime;

    if (elapsed < 250) return null;

    const instantFps = (this.frames * 1000) / elapsed;
    const instantMs = elapsed / Math.max(this.frames, 1);

    this.smoothedFps = this.smoothedFps * 0.4 + instantFps * 0.6;
    this.smoothedFrameMs = this.smoothedFrameMs * 0.4 + instantMs * 0.6;

    this.frames = 0;
    this.lastSampleTime = now;

    return {
      fps: Math.round(this.smoothedFps),
      frameTimeMs: Number(this.smoothedFrameMs.toFixed(1)),
      drawCalls: renderer.info.render.calls,
      renderedTriangles: renderer.info.render.triangles,
      geometriesInMemory: renderer.info.memory.geometries,
      texturesInMemory: renderer.info.memory.textures,
    };
  }
}
