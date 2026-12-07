import React, { useState } from 'react';
import * as Collapsible from '@radix-ui/react-collapsible';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface CollapsibleSectionProps {
  title: string;
  defaultOpen?: boolean;
  badge?: React.ReactNode;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function CollapsibleSection({
  title,
  defaultOpen = true,
  badge,
  rightSlot,
  children,
  className,
}: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible.Root
      open={open}
      onOpenChange={setOpen}
      className={cn(
        'overflow-hidden rounded-[4px] border border-[#1d1d1d] bg-[#2e2e2e]',
        className,
      )}
    >
      <div className="flex items-center justify-between bg-[#333333] pr-1.5">
        <Collapsible.Trigger asChild>
          <button
            type="button"
            className="flex h-[26px] flex-1 items-center gap-1.5 px-2 text-left text-[11px] font-medium text-[#e0e0e0] hover:bg-white/[0.04]"
          >
            {open ? (
              <ChevronDown className="h-3 w-3 shrink-0 text-[#9c9c9c]" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0 text-[#9c9c9c]" aria-hidden="true" />
            )}
            <span className="truncate">{title}</span>
            {badge}
          </button>
        </Collapsible.Trigger>
        {rightSlot && <div className="flex items-center gap-1">{rightSlot}</div>}
      </div>

      <Collapsible.Content className="border-t border-[#242424] bg-[#2b2b2b] p-2">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
