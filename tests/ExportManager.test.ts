import { describe, expect, it } from 'vitest';
import { ExportManager } from '@/engine/ExportManager';
import { INITIAL_LIGHTING } from '@/store/useLabStore';
import { clamp, formatBytes, formatCount, formatTime } from '@/utils/formatters';

describe('ExportManager & Formatters', () => {
  it('generates website parity config and ready-to-paste Three.js snippet', () => {
    const exporter = new ExportManager();
    const config = exporter.buildWebsiteConfig({
      assetName: 'product_bottle.glb',
      lighting: { ...INITIAL_LIGHTING, preset: 'studio-high-contrast', exposure: 1.15, envRotation: 45 },
      camera: {
        projection: 'perspective',
        fov: 40,
        position: [2.5, 1.8, 3.2],
        target: [0, 0.8, 0],
      },
      materialOverrides: [],
    });

    expect(config.schemaVersion).toBe('2.0');
    expect(config.renderer.toneMapping).toBe('ACESFilmic');
    expect(config.renderer.toneMappingExposure).toBe(1.15);

    const snippet = exporter.generateThreeJsSnippet(config);
    expect(snippet).toContain('THREE.ACESFilmicToneMapping');
    expect(snippet).toContain('renderer.toneMappingExposure = 1.15;');
    expect(snippet).toContain('THREE.MathUtils.degToRad(45)');
    expect(snippet).toContain('camera.fov = 40;');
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
