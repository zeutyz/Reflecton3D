import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { collectStaticDiagnostics, estimateTextureBytes } from '@/engine/DiagnosticsCollector';
import { estimateClipFps } from '@/engine/AnimationManager';
import type { GltfMetadata } from '@/types/lab';

describe('DiagnosticsCollector & Animation FPS estimator', () => {
  it('computes accurate triangles, vertices, objects, materials, and texture VRAM', () => {
    const root = new THREE.Group();
    const tex = new THREE.Texture({ width: 512, height: 512 } as unknown as HTMLImageElement);
    tex.name = 'Albedo_512';
    tex.generateMipmaps = true;

    const mat = new THREE.MeshStandardMaterial({ name: 'TestMat', map: tex });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    root.add(box);

    const metadata: GltfMetadata = {
      assetName: 'test_cube.glb',
      sourceType: 'glb',
      fileSizeBytes: 120_000,
      generator: 'Blender 4.2 glTF 2.0',
      version: '2.0',
      copyright: null,
      extensionsUsed: ['KHR_draco_mesh_compression'],
      extensionsRequired: [],
    };

    const report = collectStaticDiagnostics(root, [], metadata);

    // Three.js BoxGeometry has 12 triangles and 24 vertices
    expect(report.triangles).toBe(12);
    expect(report.vertices).toBe(24);
    expect(report.meshes).toBe(1);
    expect(report.objects).toBe(2); // Group + Mesh
    expect(report.materials).toBe(1);
    expect(report.textures).toBe(1);
    expect(report.fileSizeBytes).toBe(120_000);

    // 512 * 512 * 4 bytes * (4/3 mipmaps) = 1,398,101 bytes
    const expectedVram = Math.round(512 * 512 * 4 * (4 / 3));
    expect(report.estimatedTextureMemoryBytes).toBe(expectedVram);
  });

  it('estimates compressed texture bytes from mipmap buffers', () => {
    const mipmaps = [
      { width: 512, height: 512, data: new Uint8Array(262_144) },
      { width: 256, height: 256, data: new Uint8Array(65_536) },
    ];
    const comp = new THREE.CompressedTexture(mipmaps, 512, 512);
    const info = estimateTextureBytes(comp);

    expect(info.isCompressed).toBe(true);
    expect(info.width).toBe(512);
    expect(info.height).toBe(512);
    expect(info.bytes).toBe(262_144 + 65_536);
  });

  it('estimates standard 30 FPS from sampled animation keyframe timestamps', () => {
    const times = Array.from({ length: 31 }, (_, i) => i / 30);
    const values = times.flatMap((t) => [0, t, 0]);
    const track = new THREE.VectorKeyframeTrack('Node.position', times, values);
    const clip = new THREE.AnimationClip('Walk', 1.0, [track]);

    expect(estimateClipFps(clip)).toBe(30);
  });
});
