import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyAutoSmooth,
  applyShadeFlat,
  applyShadeSmooth,
  ensureUvAttribute,
} from '@/engine/GeometryOps';

describe('GeometryOps (Blender Flat / Smooth / Auto Smooth)', () => {
  it('keeps 90° box edges sharp at Auto Smooth 30° and smooths them above 90°', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);

    // At 30° threshold, 90° box faces must remain strictly axis-aligned (sharp)
    const sharp = applyAutoSmooth(box, 30);
    const sharpNorm = sharp.getAttribute('normal');
    for (let i = 0; i < sharpNorm.count; i++) {
      const maxAxis = Math.max(
        Math.abs(sharpNorm.getX(i)),
        Math.abs(sharpNorm.getY(i)),
        Math.abs(sharpNorm.getZ(i)),
      );
      expect(maxAxis).toBeCloseTo(1.0, 3);
    }

    // At 100° threshold (or Shade Smooth), 90° box corners average across 3 orthogonal faces (~0.577 each)
    const smooth = applyAutoSmooth(box, 100);
    const smoothNorm = smooth.getAttribute('normal');
    for (let i = 0; i < smoothNorm.count; i++) {
      expect(Math.abs(smoothNorm.getX(i))).toBeCloseTo(1 / Math.sqrt(3), 2);
      expect(Math.abs(smoothNorm.getY(i))).toBeCloseTo(1 / Math.sqrt(3), 2);
      expect(Math.abs(smoothNorm.getZ(i))).toBeCloseTo(1 / Math.sqrt(3), 2);
    }

    sharp.dispose();
    smooth.dispose();
    box.dispose();
  });

  it('produces uniform faceted normals in Shade Flat and smooth welded normals in Shade Smooth', () => {
    const sphere = new THREE.SphereGeometry(1, 8, 6);
    const flat = applyShadeFlat(sphere);
    const flatNorm = flat.getAttribute('normal');

    // Every triangle's 3 vertices must share the exact same flat face normal
    for (let t = 0; t < flatNorm.count; t += 3) {
      expect(flatNorm.getX(t)).toBeCloseTo(flatNorm.getX(t + 1), 5);
      expect(flatNorm.getY(t)).toBeCloseTo(flatNorm.getY(t + 2), 5);
    }

    const smoothed = applyShadeSmooth(flat);
    const sPos = smoothed.getAttribute('position');
    const sNorm = smoothed.getAttribute('normal');
    // For a unit sphere centered at origin, smooth vertex normals align closely with radial position
    for (let i = 0; i < sPos.count; i++) {
      const dot =
        sPos.getX(i) * sNorm.getX(i) +
        sPos.getY(i) * sNorm.getY(i) +
        sPos.getZ(i) * sNorm.getZ(i);
      expect(dot).toBeGreaterThan(0.9);
    }

    sphere.dispose();
    flat.dispose();
    smoothed.dispose();
  });

  it('auto-generates valid [0..1] UVs when a mesh lacks a uv attribute', () => {
    const geo = new THREE.BoxGeometry(2, 1, 3);
    geo.deleteAttribute('uv');
    expect(geo.getAttribute('uv')).toBeUndefined();

    const created = ensureUvAttribute(geo);
    expect(created).toBe(true);

    const uv = geo.getAttribute('uv');
    expect(uv).toBeDefined();
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
    geo.dispose();
  });
});
