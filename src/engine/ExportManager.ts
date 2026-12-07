import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type {
  CameraSnapshot,
  ContactShadowFootprint,
  LightingState,
  MaterialDiffEntry,
  RenderQualityState,
  SceneLightInfo,
  ScenePrimitiveInfo,
  WebsiteExportConfig,
} from '@/types/lab';

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugifyAssetName(baseFilename: string): string {
  const cleanBase = baseFilename
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleanBase || 'asset';
}

export class ExportManager {
  private readonly exporter = new GLTFExporter();

  public async exportGlbBuffer(
    assetRoot: THREE.Object3D,
    animations: THREE.AnimationClip[],
  ): Promise<ArrayBuffer> {
    return new Promise<ArrayBuffer>((resolve, reject) => {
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
  }

  public async exportGlb(
    assetRoot: THREE.Object3D,
    animations: THREE.AnimationClip[],
    baseFilename: string,
  ): Promise<string> {
    const filename = `${slugifyAssetName(baseFilename)}_edited.glb`;
    const buffer = await this.exportGlbBuffer(assetRoot, animations);
    const blob = new Blob([buffer], { type: 'model/gltf-binary' });
    triggerDownload(blob, filename);
    return filename;
  }

  public buildWebsiteConfig(params: {
    assetName: string;
    lighting: LightingState;
    renderQuality?: RenderQualityState;
    contactShadowFootprint?: ContactShadowFootprint | null;
    sceneLights?: SceneLightInfo[];
    scenePrimitives?: ScenePrimitiveInfo[];
    camera: CameraSnapshot;
    materialOverrides: MaterialDiffEntry[];
  }): WebsiteExportConfig {
    const slug = slugifyAssetName(params.assetName);
    const rq = params.renderQuality;
    const hasContactShadow = Boolean(rq?.contactShadow ?? true);

    return {
      schemaVersion: '3.0',
      exportedAt: new Date().toISOString(),
      asset: params.assetName,
      renderer: {
        toneMapping: params.lighting.toneMapping,
        toneMappingExposure: Number(params.lighting.exposure.toFixed(3)),
        outputColorSpace: 'srgb',
        shadowsEnabled: params.lighting.shadowsEnabled,
        transmissionResolutionScale: rq?.transmissionResolutionScale ?? 1.0,
      },
      studioShading: {
        contactShadow: hasContactShadow,
        contactShadowOpacity: rq?.contactShadowOpacity ?? 0.62,
        contactShadowFile: hasContactShadow ? 'contact-shadow.png' : null,
        contactShadowFootprint: params.contactShadowFootprint ?? null,
        gtaoEnabled: rq?.gtaoEnabled ?? false,
        gtaoIntensity: rq?.gtaoIntensity ?? 1.0,
        gtaoRadius: rq?.gtaoRadius ?? 0.35,
        bounceProbeEnabled: rq?.bounceProbeEnabled ?? false,
        bounceIntensity: rq?.bounceIntensity ?? 1.0,
      },
      tiers: {
        high: `high/${slug}_high.glb`,
        mid: `mid/${slug}_mid.glb`,
        low: `low/${slug}_low.glb`,
      },
      lighting: { ...params.lighting },
      sceneLights: params.sceneLights ?? [],
      scenePrimitives: params.scenePrimitives ?? [],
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

    const hasAreaLights = config.sceneLights.some((l) => l.kind === 'area' && l.enabled);

    const lightsLines: string[] = [];
    if (hasAreaLights) {
      lightsLines.push('// Required once for RectAreaLight reflections:');
      lightsLines.push(
        "import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';",
      );
      lightsLines.push('RectAreaLightUniformsLib.init();\n');
    }

    config.sceneLights.forEach((l, idx) => {
      if (!l.enabled) return;
      const varName = `light${idx + 1}`;
      const [px, py, pz] = l.position;
      const [rx, ry, rz] = l.rotationDeg;
      const kelvinNote = l.useKelvin ? ` (${l.kelvin}K)` : '';

      if (l.kind === 'sun') {
        lightsLines.push(`// ${l.name} — Sun${kelvinNote}`);
        lightsLines.push(`const ${varName} = new THREE.DirectionalLight('${l.color}', ${l.intensity});`);
        lightsLines.push(`${varName}.position.set(${px}, ${py}, ${pz});`);
        lightsLines.push(
          `${varName}.rotation.set(THREE.MathUtils.degToRad(${rx}), THREE.MathUtils.degToRad(${ry}), THREE.MathUtils.degToRad(${rz}));`,
        );
        lightsLines.push(`${varName}.add(${varName}.target); ${varName}.target.position.set(0, 0, -4);`);
        lightsLines.push(`${varName}.castShadow = ${l.castShadow};`);
        if (l.castShadow) {
          lightsLines.push(`${varName}.shadow.mapSize.set(${l.shadowMapSize}, ${l.shadowMapSize});`);
          lightsLines.push(
            `${varName}.shadow.camera.left = -${l.shadowFrustum}; ${varName}.shadow.camera.right = ${l.shadowFrustum};`,
          );
          lightsLines.push(
            `${varName}.shadow.camera.top = ${l.shadowFrustum}; ${varName}.shadow.camera.bottom = -${l.shadowFrustum};`,
          );
          lightsLines.push(`${varName}.shadow.bias = ${l.shadowBias}; ${varName}.shadow.radius = ${l.shadowRadius};`);
        }
        lightsLines.push(`scene.add(${varName});\n`);
      } else if (l.kind === 'area') {
        lightsLines.push(`// ${l.name} — Area Softbox${kelvinNote}`);
        lightsLines.push(
          `const ${varName} = new THREE.RectAreaLight('${l.color}', ${l.intensity}, ${l.width}, ${l.height});`,
        );
        lightsLines.push(`${varName}.position.set(${px}, ${py}, ${pz});`);
        lightsLines.push(
          `${varName}.rotation.set(THREE.MathUtils.degToRad(${rx}), THREE.MathUtils.degToRad(${ry}), THREE.MathUtils.degToRad(${rz}));`,
        );
        lightsLines.push(`scene.add(${varName});\n`);
      } else if (l.kind === 'spot') {
        lightsLines.push(`// ${l.name} — Spot${kelvinNote}`);
        lightsLines.push(
          `const ${varName} = new THREE.SpotLight('${l.color}', ${l.intensity}, ${l.distance}, THREE.MathUtils.degToRad(${l.angleDeg}), ${l.penumbra}, ${l.decay});`,
        );
        lightsLines.push(`${varName}.position.set(${px}, ${py}, ${pz});`);
        lightsLines.push(
          `${varName}.rotation.set(THREE.MathUtils.degToRad(${rx}), THREE.MathUtils.degToRad(${ry}), THREE.MathUtils.degToRad(${rz}));`,
        );
        lightsLines.push(`${varName}.add(${varName}.target); ${varName}.target.position.set(0, 0, -4);`);
        lightsLines.push(`${varName}.castShadow = ${l.castShadow};`);
        if (l.castShadow) {
          lightsLines.push(
            `${varName}.shadow.mapSize.set(${l.shadowMapSize}, ${l.shadowMapSize}); ${varName}.shadow.bias = ${l.shadowBias};`,
          );
        }
        lightsLines.push(`scene.add(${varName});\n`);
      } else {
        lightsLines.push(`// ${l.name} — Point${kelvinNote}`);
        lightsLines.push(
          `const ${varName} = new THREE.PointLight('${l.color}', ${l.intensity}, ${l.distance}, ${l.decay});`,
        );
        lightsLines.push(`${varName}.position.set(${px}, ${py}, ${pz});`);
        lightsLines.push(`${varName}.castShadow = ${l.castShadow};`);
        if (l.castShadow) {
          lightsLines.push(
            `${varName}.shadow.mapSize.set(${l.shadowMapSize}, ${l.shadowMapSize}); ${varName}.shadow.bias = ${l.shadowBias};`,
          );
        }
        lightsLines.push(`scene.add(${varName});\n`);
      }
    });

    const envLines =
      config.lighting.preset === 'none'
        ? `// Environment IBL disabled (Manual Studio Lighting only)\nscene.environment = null;`
        : `scene.environmentIntensity = ${config.lighting.environmentIntensity};\nscene.environmentRotation.set(0, ${radExpr}, 0);`;

    const bgLines =
      config.lighting.backgroundMode === 'transparent'
        ? 'scene.background = null;\nrenderer.setClearColor(0x000000, 0);'
        : config.lighting.backgroundMode === 'solid' || config.lighting.preset === 'none'
          ? `scene.background = new THREE.Color('${config.lighting.backgroundColor}');`
          : `scene.background = envMap;\nscene.backgroundBlurriness = 0.08;\nscene.backgroundRotation.set(0, ${radExpr}, 0);`;

    const fp = config.studioShading.contactShadowFootprint;
    const contactShadowLines =
      config.studioShading.contactShadow && config.studioShading.contactShadowFile
        ? `// --- Baked Real Silhouette Contact Shadow (0% per-frame GPU blur cost) ---
const contactTex = new THREE.TextureLoader().load('./${config.studioShading.contactShadowFile}');
const contactPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(${fp?.width ?? 3.2}, ${fp?.depth ?? 3.2}),
  new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false })
);
contactPlane.rotation.x = -Math.PI / 2;
contactPlane.position.y = ${(fp?.y ?? 0) + 0.001};
scene.add(contactPlane);
`
        : '';

    const bloomSection =
      renderQuality && renderQuality.tier === 'studio-ultra' && renderQuality.bloomEnabled
        ? `// Optional Studio Bloom (EffectComposer + UnrealBloomPass + OutputPass)\nconst bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), ${renderQuality.bloomStrength}, ${renderQuality.bloomRadius}, ${renderQuality.bloomThreshold});\n`
        : '';

    return `// Three.js Preview Lab v3.0 — Production Website Scene Configuration
// Asset: ${config.asset}
// Environment: ${config.lighting.preset}${config.lighting.customEnvName ? ` (Custom IBL: ${config.lighting.customEnvName})` : ''}
// Tiers: High (${config.tiers.high}) | Mid (${config.tiers.mid}) | Low (${config.tiers.low})

export function detectRecommendedTier() {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const cores = navigator.hardwareConcurrency || 4;
  if (isMobile || cores <= 4) return 'low';
  if (cores <= 8) return 'mid';
  return 'high';
}

export function getTierModelPath(tier = detectRecommendedTier()) {
  const map = {
    high: './${config.tiers.high}',
    mid: './${config.tiers.mid}',
    low: './${config.tiers.low}',
  };
  return map[tier] || map.mid;
}

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = ${tmMap[config.renderer.toneMapping] ?? 'THREE.ACESFilmicToneMapping'};
renderer.toneMappingExposure = ${config.renderer.toneMappingExposure};
renderer.shadowMap.enabled = ${config.renderer.shadowsEnabled};
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.transmissionResolutionScale = ${config.renderer.transmissionResolutionScale};
${bloomSection}
${envLines}
${bgLines}

${lightsLines.length > 0 ? `// --- Authored Scene Lights (${config.sceneLights.filter((l) => l.enabled).length}) ---\n${lightsLines.join('\n')}` : '// Using World Environment / Manual Setup'}
${contactShadowLines}
// --- Camera Framing ---
camera.fov = ${config.camera.fov};
camera.position.set(${cx}, ${cy}, ${cz});
camera.updateProjectionMatrix();
controls.target.set(${tx}, ${ty}, ${tz});
controls.update();
`;
  }

  public downloadWebsiteConfigJson(config: WebsiteExportConfig): string {
    const filename = `${slugifyAssetName(config.asset)}_scene_config.json`;
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    triggerDownload(blob, filename);
    return filename;
  }
}
