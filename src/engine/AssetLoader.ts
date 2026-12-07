import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { GltfMetadata } from '@/types/lab';

export interface LoadedAssetResult {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
  metadata: GltfMetadata;
}

export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    const matList = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of matList) {
      materials.add(mat);
      for (const value of Object.values(mat)) {
        if (value && (value as THREE.Texture).isTexture) {
          textures.add(value as THREE.Texture);
        }
      }
    }
  });

  textures.forEach((tex) => tex.dispose());
  materials.forEach((mat) => mat.dispose());
  geometries.forEach((geo) => geo.dispose());
}

export class AssetLoader {
  private readonly dracoLoader: DRACOLoader;
  private readonly ktx2Loader: KTX2Loader;

  constructor(renderer: THREE.WebGLRenderer) {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/decoders/draco/');
    this.dracoLoader.preload();

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath('/decoders/basis/');
    this.ktx2Loader.detectSupport(renderer);
  }

  public async loadFiles(files: File[]): Promise<LoadedAssetResult> {
    if (files.length === 0) {
      throw new Error('No files provided.');
    }

    const primaryFile = files.find((f) => /\.(glb|gltf)$/i.test(f.name));
    if (!primaryFile) {
      throw new Error('Please provide a .glb or .gltf file.');
    }

    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    const isGlb = primaryFile.name.toLowerCase().endsWith('.glb');

    const objectUrlMap = new Map<string, string>();
    const createdUrls: string[] = [];

    for (const file of files) {
      const url = URL.createObjectURL(file);
      createdUrls.push(url);
      objectUrlMap.set(file.name, url);
      objectUrlMap.set(decodeURIComponent(file.name), url);
      const webkitPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
      if (webkitPath) {
        objectUrlMap.set(webkitPath, url);
      }
    }

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((requestedUrl) => {
      if (requestedUrl.startsWith('blob:') || requestedUrl.startsWith('data:')) {
        return requestedUrl;
      }
      const normalized = requestedUrl.replace(/^\.?\//, '');
      if (objectUrlMap.has(normalized)) {
        return objectUrlMap.get(normalized)!;
      }
      const basename = normalized.split('/').pop() ?? normalized;
      if (objectUrlMap.has(basename)) {
        return objectUrlMap.get(basename)!;
      }
      const decoded = decodeURIComponent(basename);
      if (objectUrlMap.has(decoded)) {
        return objectUrlMap.get(decoded)!;
      }
      return requestedUrl;
    });

    const loader = new GLTFLoader(manager);
    loader.setDRACOLoader(this.dracoLoader);
    loader.setKTX2Loader(this.ktx2Loader);
    loader.setMeshoptDecoder(MeshoptDecoder);

    try {
      const primaryUrl = objectUrlMap.get(primaryFile.name)!;
      const gltf: GLTF = await loader.loadAsync(primaryUrl);

      const wrapper = new THREE.Group();
      wrapper.name = primaryFile.name.replace(/\.(glb|gltf)$/i, '');

      // Normalize placement: center X/Z and rest bottom on Y = 0
      gltf.scene.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(gltf.scene);
      if (!rawBox.isEmpty()) {
        const center = new THREE.Vector3();
        rawBox.getCenter(center);
        gltf.scene.position.x -= center.x;
        gltf.scene.position.z -= center.z;
        gltf.scene.position.y -= rawBox.min.y;
      }

      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      wrapper.add(gltf.scene);

      const json = (gltf.parser?.json ?? {}) as {
        asset?: { generator?: string; version?: string; copyright?: string };
        extensionsUsed?: string[];
        extensionsRequired?: string[];
      };

      const metadata: GltfMetadata = {
        assetName: primaryFile.name,
        sourceType: isGlb ? 'glb' : 'gltf',
        fileSizeBytes: totalBytes,
        generator: json.asset?.generator ?? null,
        version: json.asset?.version ?? null,
        copyright: json.asset?.copyright ?? null,
        extensionsUsed: Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [],
        extensionsRequired: Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [],
      };

      return {
        root: wrapper,
        animations: gltf.animations ?? [],
        metadata,
      };
    } finally {
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    }
  }

  public dispose(): void {
    this.dracoLoader.dispose();
    this.ktx2Loader.dispose();
  }
}
