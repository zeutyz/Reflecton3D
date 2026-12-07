import React from 'react';
import { Activity, Camera, Clapperboard, Globe, Palette, Triangle } from 'lucide-react';
import { useLabStore } from '@/store/useLabStore';
import type { PropertiesTabId } from '@/types/lab';
import { cn } from '@/utils/cn';

export interface PropertiesPanelProps {
  materialContent: React.ReactNode;
  meshContent: React.ReactNode;
  animationContent: React.ReactNode;
  worldContent: React.ReactNode;
  cameraContent: React.ReactNode;
  diagnosticsContent: React.ReactNode;
}

const TABS: {
  id: PropertiesTabId;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}[] = [
  {
    id: 'world',
    label: 'Scene',
    title: 'Scene, Lights & World',
    icon: Globe,
    accentClass: 'text-[#e0a64b]',
  },
  {
    id: 'material',
    label: 'Material',
    title: 'Material Properties',
    icon: Palette,
    accentClass: 'text-[#e87d6b]',
  },
  {
    id: 'mesh',
    label: 'Mesh',
    title: 'Mesh / Object Data & Pre-Bake',
    icon: Triangle,
    accentClass: 'text-[#62b886]',
  },
  {
    id: 'animation',
    label: 'Animation',
    title: 'Animation & Action Editor',
    icon: Clapperboard,
    accentClass: 'text-[#86b3f5]',
  },
  {
    id: 'camera',
    label: 'Camera',
    title: 'Camera & Website Config',
    icon: Camera,
    accentClass: 'text-[#6ec47f]',
  },
  {
    id: 'diagnostics',
    label: 'Diagnostics',
    title: 'Scene Diagnostics & glTF Metadata',
    icon: Activity,
    accentClass: 'text-[#6ba2eb]',
  },
];

export function PropertiesPanel({
  materialContent,
  meshContent,
  animationContent,
  worldContent,
  cameraContent,
  diagnosticsContent,
}: PropertiesPanelProps) {
  const activeTab = useLabStore((s) => s.activePropertiesTab);
  const setActiveTab = useLabStore((s) => s.setActivePropertiesTab);

  const currentTabMeta = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <section aria-label="Properties Editor" className="flex h-full flex-col bg-[#282828]">
      {/* Blender Properties Header */}
      <div className="flex h-[28px] shrink-0 items-center justify-between border-b border-[#191919] bg-[#303030] px-2.5">
        <span className="text-[11px] font-semibold tracking-wide text-[#e0e0e0]">
          {currentTabMeta.title}
        </span>
        <span className="font-mono-tech text-[10px] uppercase text-[#828282]">Properties</span>
      </div>

      {/* Main Split: Left Vertical Icon Rail (Authentic Blender) + Scrollable Panel Body */}
      <div className="flex min-h-0 flex-1">
        <nav
          role="tablist"
          aria-orientation="vertical"
          aria-label="Properties sections"
          className="flex w-[32px] shrink-0 flex-col items-center gap-1 border-r border-[#1a1a1a] bg-[#212121] py-1.5"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={tab.title}
                title={tab.title}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'relative flex h-[28px] w-[26px] items-center justify-center rounded-[3px] transition-colors',
                  active
                    ? 'bg-[#2b2b2b] text-white shadow-inner'
                    : 'text-[#8c8c8c] hover:bg-white/[0.06] hover:text-[#d6d6d6]',
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-1 left-0 w-[2px] rounded-r bg-[#4772b3]"
                  />
                )}
                <Icon className={cn('h-3.5 w-3.5', active ? tab.accentClass : undefined)} />
              </button>
            );
          })}
        </nav>

        <div role="tabpanel" className="bl-scroll min-h-0 flex-1 overflow-y-auto bg-[#282828]">
          {activeTab === 'material' && materialContent}
          {activeTab === 'mesh' && meshContent}
          {activeTab === 'animation' && animationContent}
          {activeTab === 'world' && worldContent}
          {activeTab === 'camera' && cameraContent}
          {activeTab === 'diagnostics' && diagnosticsContent}
        </div>
      </div>
    </section>
  );
}
