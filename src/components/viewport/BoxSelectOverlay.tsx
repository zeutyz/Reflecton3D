import React, { useRef, useState } from 'react';
import type { ScreenBoxRect } from '@/engine/EditModeManager';

export interface BoxSelectOverlayProps {
  active: boolean;
  onComplete: (rect: ScreenBoxRect, additive: boolean) => void;
  onCancel: () => void;
}

export function BoxSelectOverlay({ active, onComplete, onCancel }: BoxSelectOverlayProps) {
  const [box, setBox] = useState<ScreenBoxRect | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  if (!active) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      e.preventDefault();
      onCancel();
      return;
    }
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    startRef.current = { x, y };
    setBox({ minX: x, minY: y, maxX: x, maxY: y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setBox({
      minX: Math.min(startRef.current.x, x),
      minY: Math.min(startRef.current.y, y),
      maxX: Math.max(startRef.current.x, x),
      maxY: Math.max(startRef.current.y, y),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalBox = box;
    startRef.current = null;
    setBox(null);
    if (finalBox && (finalBox.maxX - finalBox.minX > 3 || finalBox.maxY - finalBox.minY > 3)) {
      onComplete(finalBox, e.shiftKey);
    } else {
      onCancel();
    }
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onContextMenu={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="absolute inset-0 z-20 cursor-crosshair select-none"
      aria-label="Box Select Drag Area"
    >
      <div className="pointer-events-none absolute top-10 left-1/2 -translate-x-1/2 rounded-[3px] border border-[#ff9c2a]/70 bg-[#1a1a1a]/90 px-2.5 py-1 text-[11px] font-medium text-[#ffbd6b] shadow-lg">
        Box Select Active — Drag LMB to select (Shift to add · Esc/RMB cancel)
      </div>

      {box && (
        <div
          className="pointer-events-none absolute border border-dashed border-[#ffffff] bg-[#4772b3]/20"
          style={{
            left: `${box.minX}px`,
            top: `${box.minY}px`,
            width: `${Math.max(1, box.maxX - box.minX)}px`,
            height: `${Math.max(1, box.maxY - box.minY)}px`,
          }}
        />
      )}
    </div>
  );
}
