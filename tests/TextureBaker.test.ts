import { describe, expect, it } from 'vitest';
import { dilateBakedPixels } from '@/engine/TextureBaker';

describe('TextureBaker UV seam dilation', () => {
  it('bleeds baked island pixels outward into empty alpha=0 border pixels', () => {
    const w = 5;
    const h = 5;
    const rgba = new Uint8ClampedArray(w * h * 4);

    // Put a single bright orange baked pixel at center (2, 2)
    const center = (2 * w + 2) * 4;
    rgba[center] = 240;
    rgba[center + 1] = 120;
    rgba[center + 2] = 20;
    rgba[center + 3] = 255;

    const out = dilateBakedPixels(rgba, w, h, 2);

    // Immediate neighbor (2, 1) must inherit the baked island color with alpha=255
    const neighbor = (1 * w + 2) * 4;
    expect(out[neighbor]).toBe(240);
    expect(out[neighbor + 1]).toBe(120);
    expect(out[neighbor + 2]).toBe(20);
    expect(out[neighbor + 3]).toBe(255);

    // Every pixel must have opaque alpha=255 after dilation
    for (let i = 3; i < out.length; i += 4) {
      expect(out[i]).toBe(255);
    }
  });
});
