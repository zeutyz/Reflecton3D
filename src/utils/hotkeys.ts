import type { CameraViewPreset, EditSelectionMode } from '@/types/lab';

export interface HotkeyHandlers {
  isEditModeActive: () => boolean;
  isModalTransformActive: () => boolean;
  handleModalKeyDown: (e: KeyboardEvent) => boolean;
  onToggleEditMode: () => void;
  onOpenAddMenu: () => void;
  onStartModalTransform: (mode: 'translate' | 'rotate' | 'scale') => void;
  onResetCursor3D: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSetEditSelectionMode: (mode: EditSelectionMode) => void;
  onToggleBoxSelect: () => void;
  onEditSelectAll: () => void;
  onEditDeselectAll: () => void;
  onEditInvertSelection: () => void;
  onEditSelectLinked: () => void;
  onFrameSelected: () => void;
  onFrameAll: () => void;
  onToggleProjection: () => void;
  onSetViewPreset: (preset: CameraViewPreset) => void;
  onTogglePlay: () => void;
  onToggleSelectionOverlay: () => void;
  onCycleShading: () => void;
  onHideSelected: () => void;
  onUnhideAll: () => void;
  onClearSelection: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export function attachBlenderHotkeys(handlers: HotkeyHandlers): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (isEditableTarget(e.target)) return;
    // Do not hijack keyboard shortcuts while a modal dialog (e.g., Export Studio) is open!
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;

    // Active Blender modal transform (G / R / S) has top priority for X/Y/Z, Shift+Axis, digits, Enter, Esc!
    if (handlers.isModalTransformActive()) {
      if (handlers.handleModalKeyDown(e)) return;
    }

    const key = e.key.toLowerCase();
    const editing = handlers.isEditModeActive();

    if (e.key === 'Tab') {
      e.preventDefault();
      handlers.onToggleEditMode();
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      handlers.onTogglePlay();
      return;
    }

    // Object Mode Blender shortcuts (Shift+A Add, Shift+C Reset 3D Cursor, G/R/S Modal Transform, Shift+D Duplicate, X/Del Delete)
    if (!editing) {
      if (key === 'a' && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onOpenAddMenu();
        return;
      }
      if (key === 'c' && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onResetCursor3D();
        return;
      }
      if (key === 'd' && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onDuplicateSelected();
        return;
      }
      if (key === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handlers.onStartModalTransform('translate');
        return;
      }
      if (key === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handlers.onStartModalTransform('rotate');
        return;
      }
      if (key === 's' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handlers.onStartModalTransform('scale');
        return;
      }
      if ((key === 'x' || e.key === 'Delete') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onDeleteSelected();
        return;
      }
    }

    // Edit Mode specific Blender shortcuts
    if (editing) {
      if (key === '1' && e.code !== 'Numpad1') {
        e.preventDefault();
        handlers.onSetEditSelectionMode('vertex');
        return;
      }
      if (key === '2' && e.code !== 'Numpad2') {
        e.preventDefault();
        handlers.onSetEditSelectionMode('face');
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        handlers.onToggleBoxSelect();
        return;
      }
      if (key === 'a' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (e.altKey) {
          handlers.onEditDeselectAll();
        } else {
          handlers.onEditSelectAll();
        }
        return;
      }
      if (key === 'l' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handlers.onEditSelectLinked();
        return;
      }
      if (key === 'i' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handlers.onEditInvertSelection();
        return;
      }
      if (e.key === 'Escape') {
        handlers.onEditDeselectAll();
        return;
      }
    }

    if (e.code === 'Numpad1' || (!editing && key === '1')) {
      e.preventDefault();
      handlers.onSetViewPreset(e.ctrlKey || e.metaKey ? 'back' : 'front');
      return;
    }
    if (e.code === 'Numpad3' || (!editing && key === '3')) {
      e.preventDefault();
      handlers.onSetViewPreset(e.ctrlKey || e.metaKey ? 'left' : 'right');
      return;
    }
    if (e.code === 'Numpad7' || (!editing && key === '7')) {
      e.preventDefault();
      handlers.onSetViewPreset(e.ctrlKey || e.metaKey ? 'bottom' : 'top');
      return;
    }
    if (!editing && (key === '5' || e.code === 'Numpad5')) {
      e.preventDefault();
      handlers.onToggleProjection();
      return;
    }
    if ((key === 'f' || e.code === 'NumpadDecimal' || key === '.') && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      handlers.onFrameSelected();
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      handlers.onFrameAll();
      return;
    }
    if (key === 'z' && e.shiftKey && e.altKey) {
      e.preventDefault();
      handlers.onToggleSelectionOverlay();
      return;
    }
    if (key === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      handlers.onCycleShading();
      return;
    }
    if (key === 'h' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (e.altKey) {
        handlers.onUnhideAll();
      } else {
        handlers.onHideSelected();
      }
      return;
    }
    if (e.key === 'Escape') {
      handlers.onClearSelection();
    }
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
