import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PropertyScrubber } from '@/components/blender/PropertyScrubber';

describe('PropertyScrubber (Blender Number Field)', () => {
  it('enters inline numeric editing on click and commits clamped values on Enter', () => {
    const onChange = vi.fn();
    render(
      <PropertyScrubber
        label="Roughness"
        value={0.5}
        min={0}
        max={1}
        step={0.01}
        precision={2}
        onChange={onChange}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Roughness' });
    fireEvent.keyDown(slider, { key: 'Enter' });

    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: '0.82' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith(0.82);
  });

  it('supports keyboard nudging and Backspace reset to original value', () => {
    const onChange = vi.fn();
    const onReset = vi.fn();

    render(
      <PropertyScrubber
        label="Metalness"
        value={0.4}
        min={0}
        max={1}
        step={0.05}
        precision={2}
        defaultValue={0.2}
        isModified
        onChange={onChange}
        onReset={onReset}
      />,
    );

    const slider = screen.getByRole('slider', { name: 'Metalness' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith(0.45);

    fireEvent.keyDown(slider, { key: 'Backspace' });
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
