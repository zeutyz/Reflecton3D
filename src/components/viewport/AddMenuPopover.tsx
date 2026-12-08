import * as Popover from '@radix-ui/react-popover';
import {
  Box,
  Circle,
  Cylinder,
  Flashlight,
  Lamp,
  Layers,
  Plus,
  RectangleHorizontal,
  Square,
  Sun,
} from 'lucide-react';
import type { SceneLightKind, ScenePrimitiveKind } from '@/types/lab';

export interface AddMenuPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddLight: (kind: SceneLightKind) => void;
  onAddPrimitive: (kind: ScenePrimitiveKind) => void;
}

const LIGHT_ITEMS: {
  kind: SceneLightKind;
  label: string;
  sub: string;
  icon: typeof Sun;
}[] = [
  { kind: 'sun', label: 'Sun Light', sub: 'Directional · Casts Shadow', icon: Sun },
  { kind: 'area', label: 'Area Softbox', sub: 'RectAreaLight · Studio Reflections', icon: RectangleHorizontal },
  { kind: 'spot', label: 'Spot Light', sub: 'Focused Cone · Casts Shadow', icon: Flashlight },
  { kind: 'point', label: 'Point Light', sub: 'Omnidirectional · Casts Shadow', icon: Lamp },
];

const PRIMITIVE_ITEMS: {
  kind: ScenePrimitiveKind;
  label: string;
  sub: string;
  icon: typeof Box;
}[] = [
  { kind: 'plane', label: 'Plane', sub: '2m×2m horizontal mesh · Double-sided', icon: Square },
  { kind: 'studio-floor', label: 'Studio Floor', sub: '16m shadow-receiving ground plane', icon: Square },
  { kind: 'cyclorama', label: 'Cyclorama Backdrop', sub: 'Seamless curved photo studio sweep', icon: Layers },
  { kind: 'pedestal', label: 'Product Pedestal', sub: 'Display plinth for product staging', icon: Cylinder },
  { kind: 'bounce-card', label: 'Bounce Reflector', sub: 'White studio card for metal reflections & GI', icon: RectangleHorizontal },
  { kind: 'cube', label: 'Cube', sub: '1m reference block', icon: Box },
  { kind: 'sphere', label: 'Sphere', sub: 'Material / reflection test orb', icon: Circle },
  { kind: 'cylinder', label: 'Cylinder', sub: 'Simple cylindrical prop', icon: Cylinder },
];

export function AddMenuPopover({
  open,
  onOpenChange,
  onAddLight,
  onAddPrimitive,
}: AddMenuPopoverProps) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label="Add Light or Object (Shift+A)"
          title="Add Light or Staging Object (Shift+A)"
          className="flex h-[22px] shrink-0 items-center gap-1 rounded-[3px] border border-[#4a4a4a] bg-[#363636] px-2 text-[11px] font-medium text-[#e6e6e6] transition-colors hover:border-[#6a95db] hover:bg-[#4772b3] hover:text-white"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>Add</span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="z-50 w-[264px] rounded-[4px] border border-[#141414] bg-[#262626] p-2 shadow-2xl"
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-[#3a3a3a] pb-1">
            <span className="text-[11px] font-semibold text-[#f0f0f0]">Add to Scene</span>
            <kbd className="font-mono-tech rounded-[2px] border border-[#444444] bg-[#1e1e1e] px-1 text-[9.5px] text-[#a8a8a8]">
              Shift+A
            </kbd>
          </div>

          <div className="space-y-2">
            {/* Lights Section */}
            <div>
              <div className="mb-1 px-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#e0a64b]">
                Lights (Shadows On by Default)
              </div>
              <div className="space-y-0.5">
                {LIGHT_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => {
                        onAddLight(item.kind);
                        onOpenChange(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-[3px] px-1.5 py-1 text-left transition-colors hover:bg-[#4772b3] hover:text-white"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[#f2cb6b]" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-[#ececec]">{item.label}</div>
                        <div className="truncate text-[9.5px] text-[#9b9b9b]">{item.sub}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Staging & Primitives Section */}
            <div className="border-t border-[#363636] pt-1.5">
              <div className="mb-1 px-1 text-[9.5px] font-semibold uppercase tracking-wider text-[#62b886]">
                Staging & Simple Meshes
              </div>
              <div className="grid grid-cols-1 gap-0.5">
                {PRIMITIVE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => {
                        onAddPrimitive(item.kind);
                        onOpenChange(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-[3px] px-1.5 py-1 text-left transition-colors hover:bg-[#4772b3] hover:text-white"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[#6ec494]" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-[#ececec]">{item.label}</div>
                        <div className="truncate text-[9.5px] text-[#9b9b9b]">{item.sub}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
