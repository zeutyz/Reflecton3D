import React, { useCallback, useRef, useState } from 'react';
import { FolderOpen, Loader2, Sparkles, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useLabStore } from '@/store/useLabStore';
import { cn } from '@/utils/cn';

export interface ViewportCanvasProps {
  mountRef: React.RefObject<HTMLDivElement | null>;
  viewportContainerRef: React.RefObject<HTMLDivElement | null>;
  onDropAssetFiles: (files: File[]) => Promise<void>;
  onDropEnvironmentFile: (file: File) => Promise<void>;
  onLoadDemo?: () => void;
  children?: React.ReactNode;
}

export function ViewportCanvas({
  mountRef,
  viewportContainerRef,
  onDropAssetFiles,
  onDropEnvironmentFile,
  onLoadDemo,
  children,
}: ViewportCanvasProps) {
  const backgroundMode = useLabStore((s) => s.lighting.backgroundMode);
  const isLoading = useLabStore((s) => s.isLoading);
  const hasAsset = useLabStore((s) => s.sceneTree.length > 0);
  const [isDragOver, setIsDragOver] = useState(false);
  const emptyFileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragOver) setIsDragOver(true);
  }, [isDragOver]);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragOver(false);

      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;

      const envFile = files.find((f) => /\.(hdr|exr)$/i.test(f.name));
      const modelFile = files.find((f) => /\.(glb|gltf)$/i.test(f.name));

      try {
        if (modelFile) {
          await onDropAssetFiles(files);
        } else if (envFile) {
          await onDropEnvironmentFile(envFile);
          toast.success(`Loaded environment: ${envFile.name}`);
        } else {
          toast.error('Drop a .glb / .gltf asset (plus companion textures) or .hdr / .exr environment.');
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to load dropped file');
      }
    },
    [onDropAssetFiles, onDropEnvironmentFile],
  );

  return (
    <div
      ref={viewportContainerRef}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'relative h-full w-full overflow-hidden',
        backgroundMode === 'transparent' ? 'viewport-checkerboard' : 'bg-[#1d1d1d]',
      )}
    >
      {/* Imperative Three.js Canvas Mount */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Viewport overlays (Toolbar, Stats HUD, Navigation Gizmo) */}
      {children}

      {/* Clean Empty-State Dropzone Prompt when no asset is loaded */}
      {!hasAsset && !isLoading && !isDragOver && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div className="pointer-events-auto flex max-w-[340px] flex-col items-center gap-2.5 rounded-[5px] border border-[#3a3a3a] bg-[#222222]/88 px-6 py-5 text-center shadow-2xl backdrop-blur-[4px]">
            <Upload className="h-6 w-6 text-[#8eb4f0]" aria-hidden="true" />
            <div className="text-[12.5px] font-semibold text-[#ededed]">
              Drop .GLB / .GLTF to Inspect
            </div>
            <p className="text-[11px] leading-relaxed text-[#9e9e9e]">
              100% local Three.js viewport with Draco, KTX2 & Meshopt decoders. Drop a model or
              custom .HDR/.EXR environment anywhere.
            </p>
            <input
              ref={emptyFileInputRef}
              type="file"
              multiple
              accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.webp,.ktx2"
              onChange={async (e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                if (files.length > 0) await onDropAssetFiles(files);
              }}
              className="hidden"
            />
            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => emptyFileInputRef.current?.click()}
                className="flex h-[26px] items-center gap-1.5 rounded-[3px] border border-[#5a84c4] bg-[#4772b3] px-3 text-[11px] font-medium text-white hover:bg-[#527fc4]"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Open GLB / GLTF
              </button>
              {onLoadDemo && (
                <button
                  type="button"
                  onClick={onLoadDemo}
                  className="flex h-[26px] items-center gap-1.5 rounded-[3px] border border-[#4a4a4a] bg-[#333333] px-2.5 text-[11px] text-[#d6d6d6] hover:bg-[#404040] hover:text-white"
                >
                  <Sparkles className="h-3 w-3 text-[#7aa8f0]" aria-hidden="true" />
                  Demo Rig
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Drag & Drop Visual Feedback */}
      {isDragOver && (
        <div className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-2 rounded-[6px] border-2 border-dashed border-[#5685cc] bg-[#161a22]/85 backdrop-blur-[2px]">
          <Upload className="h-8 w-8 text-[#74a3eb]" aria-hidden="true" />
          <div className="text-[13px] font-semibold text-white">
            Drop .GLB / .GLTF Asset or .HDR / .EXR Environment
          </div>
          <div className="text-[11px] text-[#a8b6cc]">
            Processed 100% locally in your browser · Draco, KTX2 & Meshopt supported
          </div>
        </div>
      )}

      {/* Loading Indicator */}
      {isLoading && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 backdrop-blur-[2px]">
          <div className="flex items-center gap-2.5 rounded-[4px] border border-[#444444] bg-[#282828] px-4 py-2.5 text-[12px] text-[#e5e5e5] shadow-xl">
            <Loader2 className="h-4 w-4 animate-spin text-[#5685cc]" aria-hidden="true" />
            <span>Parsing 3D asset...</span>
          </div>
        </div>
      )}
    </div>
  );
}
