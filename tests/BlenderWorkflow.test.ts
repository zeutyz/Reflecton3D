import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Cursor3DManager } from '@/engine/Cursor3DManager';
import {
  ModalTransformController,
  computeOrientationBasis,
} from '@/engine/ModalTransformController';
import { SceneBuilderManager } from '@/engine/SceneBuilderManager';

describe('Blender Viewport Precision (3D Cursor, Light Direction Rays & Modal G/R/S)', () => {
  it('places & resets the 3D Cursor and spawns new objects & lights at the 3D Cursor origin', () => {
    const scene = new THREE.Scene();
    const cursor = new Cursor3DManager(scene);
    const builder = new SceneBuilderManager(scene);

    expect(cursor.isAtOrigin()).toBe(true);
    const placed = cursor.setPosition(2.4, 1.2, -1.5);
    expect(placed).toEqual([2.4, 1.2, -1.5]);
    expect(cursor.isAtOrigin()).toBe(false);

    // Spawning a primitive & a light should place them at the 3D Cursor
    const { info: cube } = builder.addPrimitive('cube', undefined, cursor.getSnapshot());
    expect(cube.position).toEqual([2.4, 1.2, -1.5]);

    const sun = builder.addLight('sun', undefined, cursor.getSnapshot());
    expect(sun.position).toEqual([2.4, 1.2, -1.5]);

    // Light direction dashed ray length switches cleanly between off / short / medium / long
    builder.setLightBeamLength('short');
    expect(builder.getLightBeamLength()).toBe('short');
    builder.setLightBeamLength('long');
    expect(builder.getLightBeamLength()).toBe('long');
    builder.setLightBeamLength('off');
    expect(builder.getLightBeamLength()).toBe('off');

    // Shift+C reset snaps back to (0, 0, 0)
    expect(cursor.reset()).toEqual([0, 0, 0]);
    expect(cursor.isAtOrigin()).toBe(true);

    builder.dispose();
    cursor.dispose();
  });

  it('executes Blender modal G/R/S transforms with X/Y/Z axis lock, Shift+Axis plane lock, numeric input, Confirm, and Cancel', () => {
    const scene = new THREE.Scene();
    const dom = document.createElement('div');
    const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 100);
    camera.position.set(0, 3, 6);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    mesh.position.set(0, 0, 0);
    scene.add(mesh);

    const modal = new ModalTransformController(scene, dom);
    let lastAxis = 'none';
    let lastOrientation = 'global';
    modal.setCallbacks({
      onStateChange: (s) => {
        lastAxis = s.axisLock;
        lastOrientation = s.orientation;
      },
      onTransformUpdate: () => {},
      onEnd: () => {},
    });

    // 1. G -> Y -> 2.5 -> Enter moves strictly +2.5m along Y
    expect(
      modal.start({ mode: 'translate', target: mesh, camera, orientation: 'global' }),
    ).toBe(true);
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'y' }));
    expect(lastAxis).toBe('y');
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: '2' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: '.' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: '5' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(modal.isActive()).toBe(false);
    expect(mesh.position.x).toBeCloseTo(0, 3);
    expect(mesh.position.y).toBeCloseTo(2.5, 3);
    expect(mesh.position.z).toBeCloseTo(0, 3);

    // 2. R -> Z -> 90 -> Enter rotates 90 degrees around Z
    modal.start({ mode: 'rotate', target: mesh, camera, orientation: 'global' });
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'z' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: '9' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: '0' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(THREE.MathUtils.radToDeg(mesh.rotation.z)).toBeCloseTo(90, 1);

    // 3. Double-tap X toggles Global <-> Local, Shift+Y locks XZ plane, Escape cancels and restores scale!
    modal.start({ mode: 'scale', target: mesh, camera, orientation: 'global' });
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'x' }));
    expect(lastAxis).toBe('x');
    expect(lastOrientation).toBe('global');

    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'x' }));
    expect(lastAxis).toBe('x');
    expect(lastOrientation).toBe('local');

    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'y', shiftKey: true }));
    expect(lastAxis).toBe('xz');

    modal.handleKeyDown(new KeyboardEvent('keydown', { key: '3' }));
    // Because mesh was rotated +90° around Z (Local X -> Global +Y, Local Y -> Global -X),
    // scaling ×3 in Global XZ (Shift+Y) scales Local Y & Local Z by 3 while keeping Local X (Global Y) at 1!
    expect(mesh.scale.x).toBeCloseTo(1, 2);
    expect(mesh.scale.y).toBeCloseTo(3, 2);
    expect(mesh.scale.z).toBeCloseTo(3, 2);

    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(modal.isActive()).toBe(false);
    expect(mesh.scale.x).toBeCloseTo(1, 3);
    expect(mesh.scale.y).toBeCloseTo(1, 3);
    expect(mesh.scale.z).toBeCloseTo(1, 3);

    modal.dispose();
  });

  it('computes Normal orientation basis aligned to a tilted surface normal', () => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshStandardMaterial());
    // Default PlaneGeometry normal is +Z; rotating -90 deg around X points normal straight UP (+Y)
    plane.rotation.x = -Math.PI / 2;
    plane.updateMatrixWorld(true);

    const basis = computeOrientationBasis('normal', plane);
    expect(basis.z.y).toBeCloseTo(1, 3);
    expect(Math.abs(basis.x.dot(basis.z))).toBeLessThan(1e-5);
    expect(Math.abs(basis.y.dot(basis.z))).toBeLessThan(1e-5);
  });

  it('spawns horizontal Plane & Studio Floor with zero rotation and scales rotated objects along true Global axes', () => {
    const scene = new THREE.Scene();
    const dom = document.createElement('div');
    const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 100);
    camera.position.set(0, 4, 6);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);

    const builder = new SceneBuilderManager(scene);
    const { info: planeInfo, mesh: planeMesh } = builder.addPrimitive('plane');
    expect(planeInfo.rotationDeg).toEqual([0, 0, 0]);
    expect((planeMesh.material as THREE.MeshStandardMaterial).side).toBe(THREE.DoubleSide);

    const { info: floorInfo } = builder.addPrimitive('studio-floor');
    expect(floorInfo.rotationDeg).toEqual([0, 0, 0]);

    // Rotate plane +90° around Y: Local X now points along Global -Z, Local Z points along Global +X!
    planeMesh.rotation.y = Math.PI / 2;
    planeMesh.updateMatrixWorld(true);

    const modal = new ModalTransformController(scene, dom);
    modal.start({ mode: 'scale', target: planeMesh, camera, orientation: 'global' });
    // S -> Z -> 3 in GLOBAL mode must stretch along Global Z (which is the rotated mesh's Local X!)
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'z' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: '3' }));
    modal.handleKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(planeMesh.scale.x).toBeCloseTo(3, 2);
    expect(planeMesh.scale.y).toBeCloseTo(1, 2);
    expect(planeMesh.scale.z).toBeCloseTo(1, 2);

    modal.dispose();
    builder.dispose();
  });
});
