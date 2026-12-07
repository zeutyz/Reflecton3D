import type { CameraViewPreset } from '@/types/lab';

export interface HotkeyHandlers {
  onFrameSelected: () => void;
  onFrameAll: () => void;
  onToggleProjection: () => void;
  onSetViewPreset: (preset: CameraViewPreset) => void;
  onTogglePlay: () => void;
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

    const key = e.key.toLowerCase();

    if (e.code === 'Space') {
      e.preventDefault();
      handlers.onTogglePlay();
      return;
    }

    if (key === '1' || e.code === 'Numpad1') {
      e.preventDefault();
      handlers.onSetViewPreset(e.ctrlKey || e.metaKey ? 'back' : 'front');
      return;
    }
    if (key === '3' || e.code === 'Numpad3') {
      e.preventDefault();
      handlers.onSetViewPreset(e.ctrlKey || e.metaKey ? 'left' : 'right');
      return;
    }
    if (key === '7' || e.code === 'Numpad7') {
      e.preventDefault();
      handlers.onSetViewPreset(e.ctrlKey || e.metaKey ? 'bottom' : 'top');
      return;
    }
    if (key === '5' || e.code === 'Numpad5') {
      e.preventDefault();
      handlers.onToggleProjection();
      return;
    }
    if (key === 'f' || e.code === 'NumpadDecimal' || key === '.') {
      e.preventDefault();
      handlers.onFrameSelected();
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      handlers.onFrameAll();
      return;
    }
    if (key === 'z' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      handlers.onCycleShading();
      return;
    }
    if (key === 'h') {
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
