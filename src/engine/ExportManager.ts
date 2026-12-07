import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type {
  CameraSnapshot,
  LightingState,
  MaterialDiffEntry,
  RenderQualityState,
  WebsiteExportConfig,
} from '@/types/lab';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class ExportManager {
  private readonly exporter = new GLTFExporter();

  public async exportGlb(
    assetRoot: THREE.Object3D,
    animations: THREE.AnimationClip[],
    baseFilename: string,
  ): Promise<string> {
    const cleanBase = baseFilename
      .replace(/\.(glb|gltf)$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    const filename = `${cleanBase || 'asset'}_edited.glb`;

    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      this.exporter.parse(
        assetRoot,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            reject(new Error('Expected binary GLB ArrayBuffer from GLTFExporter.'));
          }
        },
        (error) => reject(error instanceof Error ? error : new Error(String(error))),
        {
          binary: true,
          animations,
          onlyVisible: false,
        },
      );
    });

    const blob = new Blob([buffer], { type: 'model/gltf-binary' });
    triggerDownload(blob, filename);
    return filename;
  }

  public buildWebsiteConfig(params: {
    assetName: string;
    lighting: LightingState;
    camera: CameraSnapshot;
    materialOverrides: MaterialDiffEntry[];
  }): WebsiteExportConfig {
    return {
      schemaVersion: '1.0',
      exportedAt: new Date().toISOString(),
      asset: params.assetName,
      renderer: {
        toneMapping: params.lighting.toneMapping,
        toneMappingExposure: Number(params.lighting.exposure.toFixed(3)),
        outputColorSpace: 'srgb',
      },
      lighting: { ...params.lighting },
      camera: { ...params.camera },
      materialOverrides: params.materialOverrides,
    };
  }

  public generateThreeJsSnippet(
    config: WebsiteExportConfig,
    renderQuality?: RenderQualityState,
  ): string {
    const tmMap: Record<string, string> = {
      ACESFilmic: 'THREE.ACESFilmicToneMapping',
      AgX: 'THREE.AgXToneMapping',
      Neutral: 'THREE.NeutralToneMapping',
      Reinhard: 'THREE.ReinhardToneMapping',
      Cineon: 'THREE.CineonToneMapping',
      Linear: 'THREE.LinearToneMapping',
    };

    const [cx, cy, cz] = config.camera.position;
    const [tx, ty, tz] = config.camera.target;
    const radExpr = `THREE.MathUtils.degToRad(${config.lighting.envRotation})`;

    const bloomSection =
      renderQuality && renderQuality.tier === 'studio-ultra' && renderQuality.bloomEnabled
        ? `\n// Studio Ultra Post-Processing (EffectComposer + UnrealBloomPass + OutputPass)\nrenderer.transmissionResolutionScale = ${renderQuality.transmissionResolutionScale};\nconst bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), ${renderQuality.bloomStrength}, ${renderQuality.bloomRadius}, ${renderQuality.bloomThreshold});\ncomposer.addPass(new RenderPass(scene, camera));\ncomposer.addPass(bloomPass);\ncomposer.addPass(new OutputPass());\n`
        : `\nrenderer.transmissionResolutionScale = ${renderQuality?.transmissionResolutionScale ?? 1.0};\n`;

    return `// Three.js Preview Lab — Website Parity Configuration
// Asset: ${config.asset}
// Preset: ${config.lighting.preset}${config.lighting.customEnvName ? ` (Custom IBL: ${config.lighting.customEnvName})` : ''}
// Target Tier: ${renderQuality?.tier ?? 'studio-ultra'}

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = ${tmMap[config.renderer.toneMapping] ?? 'THREE.ACESFilmicToneMapping'};
renderer.toneMappingExposure = ${config.renderer.toneMappingExposure};
${bloomSection}
scene.environmentIntensity = ${config.lighting.environmentIntensity};
scene.environmentRotation.set(0, ${radExpr}, 0);
${
  config.lighting.backgroundMode === 'transparent'
    ? 'scene.background = null;\nrenderer.setClearColor(0x000000, 0);'
    : config.lighting.backgroundMode === 'solid'
      ? `scene.background = new THREE.Color('${config.lighting.backgroundColor}');`
      : `scene.background = envMap;\nscene.backgroundBlurriness = 0.08;\nscene.backgroundRotation.set(0, ${radExpr}, 0);`
}

camera.fov = ${config.camera.fov};
camera.position.set(${cx}, ${cy}, ${cz});
camera.updateProjectionMatrix();
controls.target.set(${tx}, ${ty}, ${tz});
controls.update();
`;
  }

  public downloadWebsiteConfigJson(config: WebsiteExportConfig): string {
    const cleanBase = config.asset
      .replace(/\.(glb|gltf)$/i, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    const filename = `${cleanBase || 'scene'}_preview_lab_config.json`;
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    triggerDownload(blob, filename);
    return filename;
  }
}
