import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SelectionManager } from '@/engine/SelectionManager';
import { EditModeManager } from '@/engine/EditModeManager';

describe('SelectionManager & EditModeManager overlay transparency and toggle', () => {
  it('defaults to near-transparent selection opacity (0.12) and toggles visibility cleanly', () => {
    const scene = new THREE.Scene();
    const sel = new SelectionManager(scene);
    const edit = new EditModeManager(scene);

    expect(sel.getSelectionOpacity()).toBeCloseTo(0.12);
    expect(edit.getSelectionOpacity()).toBeCloseTo(0.12);
    expect(sel.isOverlayVisible()).toBe(true);
    expect(edit.isOverlayVisible()).toBe(true);

    sel.setSelectionOpacity(0.05);
    edit.setSelectionOpacity(0.05);
    expect(sel.getSelectionOpacity()).toBeCloseTo(0.05);
    expect(edit.getSelectionOpacity()).toBeCloseTo(0.05);

    sel.setOverlayVisible(false);
    edit.setOverlayVisible(false);
    expect(sel.isOverlayVisible()).toBe(false);
    expect(edit.isOverlayVisible()).toBe(false);

    sel.dispose();
    edit.dispose();
  });
});
