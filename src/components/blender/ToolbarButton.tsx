import React from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { cn } from '@/utils/cn';

export interface ToolbarButtonProps {
  label: string;
  shortcut?: string;
  active?: boolean;
  isToggle?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  size?: 'sm' | 'md';
}

export function ToolbarButton({
  label,
  shortcut,
  active = false,
  isToggle = false,
  disabled = false,
  onClick,
  children,
  className,
  size = 'sm',
}: ToolbarButtonProps) {
  const button = (
    <button
      type="button"
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={isToggle ? active : undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={cn(
        'inline-flex items-center justify-center gap-1 rounded-[3px] border text-[11px] font-medium transition-colors',
        size === 'sm' ? 'min-h-[24px] min-w-[24px] px-1.5' : 'min-h-[26px] min-w-[26px] px-2',
        disabled
          ? 'cursor-not-allowed border-transparent bg-transparent text-[#636363]'
          : active
            ? 'border-[#5a84c4] bg-[#4772b3] text-[#ffffff]'
            : 'border-transparent bg-[#363636] text-[#d6d6d6] hover:border-[#525252] hover:bg-[#444444] hover:text-[#ffffff]',
        className,
      )}
    >
      {children}
    </button>
  );

  return (
    <Tooltip.Root delayDuration={350}>
      <Tooltip.Trigger asChild>{button}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="bottom"
          sideOffset={6}
          className="z-50 flex items-center gap-2 rounded-[3px] border border-[#111111] bg-[#1e1e1e] px-2 py-1 text-[11px] text-[#e5e5e5] shadow-lg"
        >
          <span>{label}</span>
          {shortcut && (
            <kbd className="font-mono-tech rounded-[2px] border border-[#444444] bg-[#2e2e2e] px-1 py-0.2 text-[10px] text-[#b8b8b8]">
              {shortcut}
            </kbd>
          )}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
