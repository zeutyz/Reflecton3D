import { describe, expect, it } from 'vitest';
import { ExportManager } from '@/engine/ExportManager';
import { generateBundleReadme } from '@/engine/BundleExporter';
import { INITIAL_LIGHTING, INITIAL_RENDER_QUALITY } from '@/store/useLabStore';
import { clamp, formatBytes, formatCount, formatTime } from '@/utils/formatters';

describe('ExportManager & Formatters', () => {
  it('generates website parity config and ready-to-paste Three.js snippet', () => {
    const exporter = new ExportManager();
    const config = exporter.buildWebsiteConfig({
      assetName: 'product_bottle.glb',
      lighting: {
        ...INITIAL_LIGHTING,
        preset: 'studio-high-contrast',
        exposure: 1.15,
        envRotation: 45,
        envSaturation: 0.65,
        envContrast: 1.25,
        envTint: '#ffe8cc',
      },
      camera: {
        projection: 'perspective',
        fov: 40,
        position: [2.5, 1.8, 3.2],
        target: [0, 0.8, 0],
      },
      materialOverrides: [],
    });

    expect(config.schemaVersion).toBe('3.0');
    expect(config.renderer.toneMapping).toBe('ACESFilmic');
    expect(config.renderer.toneMappingExposure).toBe(1.15);
    expect(config.lighting.envSaturation).toBe(0.65);
    expect(config.lighting.envContrast).toBe(1.25);
    expect(config.lighting.envTint).toBe('#ffe8cc');

    const snippet = exporter.generateThreeJsSnippet(config);
    expect(snippet).toContain('THREE.ACESFilmicToneMapping');
    expect(snippet).toContain('renderer.toneMappingExposure = 1.15;');
    expect(snippet).toContain('THREE.MathUtils.degToRad(45)');
    expect(snippet).toContain('camera.fov = 40;');
  });

  it('exports v2.0 custom Sun & Area Softbox lights with RectAreaLightUniformsLib and shadow config in Three.js snippet', () => {
    const exporter = new ExportManager();
    const config = exporter.buildWebsiteConfig({
      assetName: 'watch_hero.glb',
      lighting: { ...INITIAL_LIGHTING, shadowsEnabled: true, presetRigEnabled: false },
      sceneLights: [
        {
          uuid: 'sun-1',
          name: 'Sun_Key',
          kind: 'sun',
          enabled: true,
          color: '#fff4e6',
          kelvin: 5600,
          useKelvin: true,
          intensity: 3.4,
          position: [5, 8, 4],
          rotationDeg: [-45, 30, 0],
          castShadow: true,
          supportsShadow: true,
          shadowMapSize: 2048,
          shadowBias: -0.0004,
          shadowRadius: 3,
          shadowFrustum: 8,
          width: 3,
          height: 2,
          angleDeg: 35,
          penumbra: 0.35,
          distance: 20,
          decay: 2,
        },
        {
          uuid: 'area-1',
          name: 'Softbox_Fill',
          kind: 'area',
          enabled: true,
          color: '#e8f1ff',
          kelvin: 7000,
          useKelvin: true,
          intensity: 5.0,
          position: [-3, 2.5, 2],
          rotationDeg: [0, -45, 0],
          castShadow: false,
          supportsShadow: false,
          shadowMapSize: 1024,
          shadowBias: -0.0004,
          shadowRadius: 3,
          shadowFrustum: 7,
          width: 4,
          height: 2.5,
          angleDeg: 35,
          penumbra: 0.35,
          distance: 20,
          decay: 2,
        },
      ],
      scenePrimitives: [],
      camera: {
        projection: 'perspective',
        fov: 45,
        position: [3, 2, 4],
        target: [0, 0.8, 0],
      },
      materialOverrides: [],
    });

    expect(config.schemaVersion).toBe('3.0');
    expect(config.renderer.shadowsEnabled).toBe(true);
    expect(config.sceneLights).toHaveLength(2);

    const snippet = exporter.generateThreeJsSnippet(config);
    expect(snippet).toContain('RectAreaLightUniformsLib.init()');
    expect(snippet).toContain('THREE.DirectionalLight');
    expect(snippet).toContain('THREE.RectAreaLight');
    expect(snippet).toContain('renderer.shadowMap.enabled = true;');
    expect(snippet).toContain('castShadow = true;');
    expect(snippet).toContain('shadow.mapSize.set(2048, 2048)');
  });

  it('supports Environment preset="none" (scene.environment = null), real contact-shadow.png snippet, and Bundle README.md', () => {
    const exporter = new ExportManager();
    const config = exporter.buildWebsiteConfig({
      assetName: 'Metal_Cabinet.glb',
      lighting: {
        ...INITIAL_LIGHTING,
        preset: 'none',
        backgroundMode: 'solid',
        backgroundColor: '#141518',
      },
      renderQuality: {
        ...INITIAL_RENDER_QUALITY,
        contactShadow: true,
        gtaoEnabled: true,
        bounceProbeEnabled: true,
      },
      contactShadowFootprint: { width: 2.4, depth: 1.8, y: 0 },
      sceneLights: [],
      scenePrimitives: [],
      camera: {
        projection: 'perspective',
        fov: 42,
        position: [2.2, 1.6, 3.0],
        target: [0, 0.9, 0],
      },
      materialOverrides: [],
    });

    expect(config.schemaVersion).toBe('3.0');
    expect(config.studioShading.contactShadowFile).toBe('contact-shadow.png');
    expect(config.tiers.high).toBe('high/Metal_Cabinet_high.glb');
    expect(config.tiers.mid).toBe('mid/Metal_Cabinet_mid.glb');
    expect(config.tiers.low).toBe('low/Metal_Cabinet_low.glb');

    const snippet = exporter.generateThreeJsSnippet(config);
    expect(snippet).toContain('scene.environment = null;');
    expect(snippet).toContain("new THREE.Color('#141518')");
    expect(snippet).toContain('contact-shadow.png');
    expect(snippet).toContain('detectRecommendedTier');

    const readme = generateBundleReadme(
      config,
      {
        includeHigh: true,
        includeMid: true,
        includeLow: true,
        bakeAoOnMid: true,
        bakeLightingOnLow: true,
        includeContactShadow: true,
        includeReadme: true,
      },
      [
        'high/Metal_Cabinet_high.glb',
        'mid/Metal_Cabinet_mid.glb',
        'low/Metal_Cabinet_low.glb',
        'contact-shadow.png',
        'scene-config.json',
        'setup-threejs.js',
        'README.md',
      ],
    );
    expect(readme).toContain('# Metal_Cabinet.glb');
    expect(readme).toContain('high/Metal_Cabinet_high.glb');
    expect(readme).toContain('mid/Metal_Cabinet_mid.glb');
    expect(readme).toContain('low/Metal_Cabinet_low.glb');
    expect(readme).toContain('contact-shadow.png');
    expect(readme).toContain('detectRecommendedTier');
  });

  it('formats bytes, counts, durations, and clamps ranges accurately', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(1024 * 1024 * 2.5)).toBe('2.50 MB');
    expect(formatCount(12450)).toBe('12,450');
    expect(formatTime(3.456)).toBe('3.46s');
    expect(clamp(1.5, 0, 1)).toBe(1);
    expect(clamp(-2, 0, 1)).toBe(0);
  });
});
