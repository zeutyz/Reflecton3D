import * as THREE from 'three';
import { buildZipBlob, type ZipEntry } from '@/utils/zipBuilder';
import {
  bakeSmartAmbientOcclusion,
  cloneHierarchyForExport,
  disposeExportClone,
  resizeTexturesOnClone,
} from './AmbientOcclusionBaker';
import { ExportManager, slugifyAssetName, triggerDownload } from './ExportManager';
import { meshIsAllOpticalOrTransparent } from './MaterialClassifier';
import { TextureBaker } from './TextureBaker';
import type { DirectionalBounceSummary } from './GIProbeVolumeManager';
import type {
  BundleExportOptions,
  BundleExportProgress,
  LightingState,
  RenderQualityState,
  WebsiteExportConfig,
} from '@/types/lab';

export interface BundleExportParams {
  renderer: THREE.WebGLRenderer;
  camera: THREE.Camera;
  assetRoot: THREE.Group;
  animations: THREE.AnimationClip[];
  lighting: LightingState;
  renderQuality: RenderQualityState;
  config: WebsiteExportConfig;
  contactShadowPng: Uint8Array | null;
  giBounce?: DirectionalBounceSummary | null;
  options: BundleExportOptions;
  onProgress?: (progress: BundleExportProgress) => void;
}

export interface BundleExportResult {
  filename: string;
  fileCount: number;
  totalBytes: number;
  includedFiles: string[];
}

export function generateBundleReadme(
  config: WebsiteExportConfig,
  options: BundleExportOptions,
  includedFiles: string[],
): string {
  const slug = slugifyAssetName(config.asset);
  const enabledLights = config.sceneLights.filter((l) => l.enabled);

  return `# ${config.asset} — Three.js Preview Lab Web Bundle (v3.0)

Exported from **Three.js Preview Lab** on \`${config.exportedAt}\`.

This package contains everything needed to render your 3D product on the web with matching studio lighting, shadows, and automatic multi-device performance tiers (**High**, **Mid**, and **Low**).

---

## Package Structure

\`\`\`text
${slug}_web_bundle/
${includedFiles.map((f) => `├── ${f}`).join('\n')}
\`\`\`

---

## Quality Tiers Explained

| Tier | File | Best For | Smart Bake Included |
| :--- | :--- | :--- | :--- |
| **High** | \`${config.tiers.high}\` | Desktop / Hero Product Viewers | Full-resolution PBR/Physical KHR materials + real \`contact-shadow.png\` |
| **Mid** | \`${config.tiers.mid}\` | Standard Laptops & Tablets | Textures clamped \`≤1024px\` + **Smart Baked Ambient Occlusion** (crevices/drawers darkened with 0 post-processing cost!) |
| **Low** | \`${config.tiers.low}\` | Mobile & Basic Web Renderers | Textures clamped \`≤512px\` + **Pre-Baked Lighting, Reflections & AO** (runs at 60 FPS even without dynamic shadows!) |

---

## How to Use in Your Website (Three.js)

### 1. Copy the files into your website's \`public/3d/${slug}/\` folder

Keep the relative paths intact (\`high/\`, \`mid/\`, \`low/\`, \`contact-shadow.png\`, \`scene-config.json\`, \`setup-threejs.js\`).

### 2. Load the recommended tier automatically

\`\`\`js
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { detectRecommendedTier, getTierModelPath } from './setup-threejs.js';

const tier = detectRecommendedTier(); // returns 'high' | 'mid' | 'low'
const modelUrl = getTierModelPath(tier);

const loader = new GLTFLoader();
loader.load(modelUrl, (gltf) => {
  scene.add(gltf.scene);
});
\`\`\`

### 3. Apply Studio Lighting, Shadows & Contact Shadow

Open \`setup-threejs.js\` to copy/adapt the exact renderer, tone mapping (\`${config.renderer.toneMapping}\`, exposure \`${config.renderer.toneMappingExposure}\`), camera framing, ${enabledLights.length} authored studio light(s), and the **0%-GPU-cost \`contact-shadow.png\`** ground plane.

---

## Scene Summary

- **Environment IBL**: \`${config.lighting.preset}\`${config.lighting.preset === 'none' ? ' (Manual studio lights only — `scene.environment = null`)' : ''}
- **Tone Mapping**: \`${config.renderer.toneMapping}\` (Exposure: \`${config.renderer.toneMappingExposure}\`)
- **Shadows Enabled**: \`${config.renderer.shadowsEnabled}\`
- **Authored Lights**: ${enabledLights.length > 0 ? enabledLights.map((l) => `\`${l.name}\` (${l.kind}, ${l.useKelvin ? `${l.kelvin}K` : l.color}, intensity ${l.intensity}, shadow=${l.castShadow})`).join(', ') : 'None (IBL / Preset Rig)'}
- **Contact Shadow**: ${options.includeContactShadow && config.studioShading.contactShadowFile ? `Included (\`${config.studioShading.contactShadowFile}\`)` : 'Disabled'}
- **Smart AO Baked on Mid**: \`${options.bakeAoOnMid}\`
- **Full Light Pre-Bake on Low**: \`${options.bakeLightingOnLow}\`

> **Tip**: You can re-import \`scene-config.json\` back into **Three.js Preview Lab** at any time via **Export Studio → Load scene-config.json** to iterate on your lights and camera!
`;
}

export class BundleExporter {
  private readonly exportManager = new ExportManager();
  private readonly textureBaker = new TextureBaker();

  public async buildWebBundleBlob(
    params: BundleExportParams,
  ): Promise<{ blob: Blob; result: BundleExportResult }> {
    const {
      renderer,
      camera,
      assetRoot,
      animations,
      lighting,
      renderQuality,
      config,
      contactShadowPng,
      giBounce = null,
      options,
      onProgress,
    } = params;

    const slug = slugifyAssetName(config.asset);
    const entries: ZipEntry[] = [];

    const report = (step: string, percent: number) => {
      onProgress?.({ step, percent });
    };

    // 1. High Quality GLB (full resolution PBR / Physical KHR)
    if (options.includeHigh) {
      report('Exporting High Quality GLB…', 15);
      const highBuf = await this.exportManager.exportGlbBuffer(assetRoot, animations);
      entries.push({ path: config.tiers.high, data: new Uint8Array(highBuf) });
    }

    // 2. Mid Quality GLB (<=1024px textures + Smart Baked Ambient Occlusion preserving glass!)
    if (options.includeMid) {
      report('Baking Smart AO & Mid Quality GLB (1024px)…', 42);
      const midClone = cloneHierarchyForExport(assetRoot);
      const midOwnedTextures: THREE.Texture[] = [];
      try {
        const resized = resizeTexturesOnClone(midClone, 1024);
        midOwnedTextures.push(...resized.createdTextures);

        if (options.bakeAoOnMid) {
          bakeSmartAmbientOcclusion(midClone, {
            strength: 0.56,
            groundContactStrength: 0.48,
            cavityStrength: 0.44,
            preserveGlass: true,
          });
        }

        const midBuf = await this.exportManager.exportGlbBuffer(midClone, animations);
        entries.push({ path: config.tiers.mid, data: new Uint8Array(midBuf) });
      } finally {
        // Dispose ONLY export-owned textures — NEVER live viewport shared GPU textures!
        disposeExportClone(midClone, midOwnedTextures);
      }
    }

    // 3. Low Quality GLB (<=512px textures + Smart Baked AO + Optional Light Pre-Bake preserving glass!)
    if (options.includeLow) {
      report('Baking Ultra-Light Mobile Low Quality GLB (512px)…', 70);
      const lowClone = cloneHierarchyForExport(assetRoot);
      const lowOwnedTextures: THREE.Texture[] = [];
      try {
        const resized = resizeTexturesOnClone(lowClone, 512);
        lowOwnedTextures.push(...resized.createdTextures);

        bakeSmartAmbientOcclusion(lowClone, {
          strength: 0.65,
          groundContactStrength: 0.55,
          cavityStrength: 0.5,
          preserveGlass: true,
        });

        if (options.bakeLightingOnLow) {
          const lowMeshes: THREE.Mesh[] = [];
          lowClone.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.visible) {
              lowMeshes.push(obj);
            }
          });

          for (let i = 0; i < lowMeshes.length; i++) {
            const obj = lowMeshes[i];
            if (meshIsAllOpticalOrTransparent(obj)) {
              continue;
            }
            const pct = 70 + Math.round(((i + 1) / Math.max(1, lowMeshes.length)) * 13);
            report(`Baking Low tier (${i + 1}/${lowMeshes.length}): ${obj.name || 'Mesh'}…`, pct);
            await new Promise((r) => setTimeout(r, 0));
            try {
              const res = this.textureBaker.bakeMesh({
                renderer,
                mesh: obj,
                camera,
                lighting,
                resolution: 512,
                targetMode: 'unlit-basic',
                sceneLights: config.sceneLights,
                giBounce,
              });
              const prevMats = Array.isArray(obj.material) ? obj.material : [obj.material];
              prevMats.forEach((m) => m?.dispose());
              obj.material = res.material;
              lowOwnedTextures.push(...res.ownedTextures);
            } catch (err) {
              console.warn(`[BundleExporter] Skipped UV bake on "${obj.name}":`, err);
            }
          }
        }

        const lowBuf = await this.exportManager.exportGlbBuffer(lowClone, animations);
        entries.push({ path: config.tiers.low, data: new Uint8Array(lowBuf) });
      } finally {
        disposeExportClone(lowClone, lowOwnedTextures);
      }
    }

    // 4. Real Contact Shadow PNG
    if (options.includeContactShadow && contactShadowPng) {
      report('Adding Real Silhouette Contact Shadow PNG…', 85);
      entries.push({ path: 'contact-shadow.png', data: contactShadowPng });
    }

    // 5. scene-config.json (v3.0) + setup-threejs.js
    report('Generating scene-config.json & setup-threejs.js…', 90);
    entries.push({
      path: 'scene-config.json',
      data: JSON.stringify(config, null, 2),
    });
    entries.push({
      path: 'setup-threejs.js',
      data: this.exportManager.generateThreeJsSnippet(config, renderQuality),
    });

    // 6. README.md usage guide
    const includedFiles = entries.map((e) => e.path);
    if (options.includeReadme) {
      includedFiles.push('README.md');
      entries.push({
        path: 'README.md',
        data: generateBundleReadme(config, options, includedFiles),
      });
    }

    report('Packaging ZIP archive…', 96);
    const blob = buildZipBlob(entries);
    const filename = `${slug}_web_bundle.zip`;
    report('Bundle ready!', 100);

    return {
      blob,
      result: {
        filename,
        fileCount: entries.length,
        totalBytes: blob.size,
        includedFiles,
      },
    };
  }

  public async exportWebBundle(params: BundleExportParams): Promise<BundleExportResult> {
    const { blob, result } = await this.buildWebBundleBlob(params);
    triggerDownload(blob, result.filename);
    return result;
  }

  public dispose(): void {
    this.textureBaker.dispose();
  }
}
