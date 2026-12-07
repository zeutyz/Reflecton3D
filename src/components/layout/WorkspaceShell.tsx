import React, { useCallback, useRef, useState } from 'react';
import { clamp } from '@/utils/formatters';

export interface WorkspaceShellProps {
  header: React.ReactNode;
  viewport: React.ReactNode;
  outliner: React.ReactNode;
  properties: React.ReactNode;
  timeline: React.ReactNode;
  statusBar: React.ReactNode;
  showRightDock: boolean;
  showTimelineDock: boolean;
}

export function WorkspaceShell({
  header,
  viewport,
  outliner,
  properties,
  timeline,
  statusBar,
  showRightDock,
  showTimelineDock,
}: WorkspaceShellProps) {
  const [rightWidth, setRightWidth] = useState(332);
  const [outlinerRatio, setOutlinerRatio] = useState(0.32);
  const [timelineHeight, setTimelineHeight] = useState(148);

  const rightDockRef = useRef<HTMLDivElement>(null);

  const startResizeRight = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = rightWidth;

      const onMove = (moveEvent: PointerEvent) => {
        const dx = startX - moveEvent.clientX;
        setRightWidth(clamp(startWidth + dx, 260, 520));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [rightWidth],
  );

  const startResizeOutliner = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const dock = rightDockRef.current;
      if (!dock) return;
      const dockRect = dock.getBoundingClientRect();

      const onMove = (moveEvent: PointerEvent) => {
        const relY = moveEvent.clientY - dockRect.top;
        setOutlinerRatio(clamp(relY / Math.max(dockRect.height, 200), 0.16, 0.62));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [],
  );

  const startResizeTimeline = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startY = e.clientY;
      const startHeight = timelineHeight;

      const onMove = (moveEvent: PointerEvent) => {
        const dy = startY - moveEvent.clientY;
        setTimelineHeight(clamp(startHeight + dy, 96, 300));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [timelineHeight],
  );

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#161616] text-[#e5e5e5]">
      {/* Top Blender Header Bar */}
      <header className="shrink-0">{header}</header>

      {/* Main Workspace Area */}
      <div className="flex min-h-0 flex-1 gap-0 p-[3px]">
        {/* Left/Center Column: Viewport + Bottom Timeline */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="bl-area relative min-h-0 flex-1">{viewport}</div>

          {showTimelineDock && (
            <>
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize Timeline"
                onPointerDown={startResizeTimeline}
                className="bl-splitter-h"
              />
              <div
                className="bl-area bl-panel-contain shrink-0"
                style={{ height: `${timelineHeight}px` }}
              >
                {timeline}
              </div>
            </>
          )}
        </div>

        {/* Right Dock: Outliner + Properties Editor */}
        {showRightDock && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize Inspector Dock"
              onPointerDown={startResizeRight}
              className="bl-splitter-v"
            />
            <aside
              ref={rightDockRef}
              className="flex min-h-0 shrink-0 flex-col"
              style={{ width: `${rightWidth}px` }}
            >
              <div
                className="bl-area bl-panel-contain min-h-[110px]"
                style={{ flexBasis: `${outlinerRatio * 100}%`, flexGrow: 0, flexShrink: 0 }}
              >
                {outliner}
              </div>

              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize Outliner and Properties"
                onPointerDown={startResizeOutliner}
                className="bl-splitter-h"
              />

              <div className="bl-area bl-panel-contain min-h-0 flex-1">{properties}</div>
            </aside>
          </>
        )}
      </div>

      {/* Bottom Blender Status Bar */}
      <footer className="shrink-0">{statusBar}</footer>
    </div>
  );
}
