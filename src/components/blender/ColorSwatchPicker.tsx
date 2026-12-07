import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/utils/cn';
import { PropertyScrubber } from './PropertyScrubber';

export interface ColorSwatchPickerProps {
  label: string;
  value: string; // #rrggbb
  isModified?: boolean;
  disabled?: boolean;
  onChange: (hex: string) => void;
  onReset?: () => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return [1, 1, 1];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function ColorSwatchPicker({
  label,
  value,
  isModified = false,
  disabled = false,
  onChange,
  onReset,
}: ColorSwatchPickerProps) {
  const [hexDraft, setHexDraft] = useState(value);
  const [open, setOpen] = useState(false);

  const [r, g, b] = hexToRgb(value);

  const handleHexCommit = (raw: string) => {
    const cleaned = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`;
    if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) {
      onChange(cleaned.toLowerCase());
    } else {
      setHexDraft(value);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex w-[98px] shrink-0 items-center justify-end gap-1 text-[11px] text-[#c8c8c8]">
        {isModified && (
          <span
            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#e0a629]"
            title="Modified from original GLB"
          />
        )}
        <span className="truncate">{label}</span>
      </div>

      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setHexDraft(value);
        }}
      >
        <Popover.Trigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={`Select ${label} color (${value})`}
            onContextMenu={(e) => {
              if (isModified && onReset) {
                e.preventDefault();
                onReset();
              }
            }}
            className={cn(
              'group relative flex h-[22px] flex-1 items-center justify-between overflow-hidden rounded-[3px] border border-[#4a4a4a] px-2 text-[11px] transition-colors',
              disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-[#6a6a6a]',
            )}
            style={{ backgroundColor: value }}
          >
            <span className="font-mono-tech rounded-[2px] bg-black/55 px-1 py-0.5 text-[10px] uppercase text-[#f5f5f5]">
              {value}
            </span>
          </button>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Content
            side="left"
            align="start"
            sideOffset={8}
            className="z-50 w-[230px] rounded-[4px] border border-[#141414] bg-[#282828] p-2.5 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between border-b border-[#3a3a3a] pb-1.5">
              <span className="text-[11px] font-medium text-[#e5e5e5]">{label}</span>
              <span className="font-mono-tech text-[10px] uppercase text-[#9a9a9a]">sRGB</span>
            </div>

            <div className="mb-2 flex items-center gap-2">
              <input
                type="color"
                aria-label={`${label} native picker`}
                value={value}
                onChange={(e) => {
                  onChange(e.target.value);
                  setHexDraft(e.target.value);
                }}
                className="h-7 w-10 cursor-pointer rounded-[3px] border border-[#4a4a4a] bg-transparent p-0"
              />
              <input
                type="text"
                aria-label={`${label} hex code`}
                value={hexDraft}
                onChange={(e) => setHexDraft(e.target.value)}
                onBlur={() => handleHexCommit(hexDraft)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleHexCommit(hexDraft);
                }}
                className="font-mono-tech h-7 flex-1 rounded-[3px] border border-[#4a4a4a] bg-[#1e1e1e] px-2 text-[11px] uppercase text-[#e5e5e5]"
              />
            </div>

            <div className="space-y-1">
              <PropertyScrubber
                label="R"
                value={r}
                min={0}
                max={1}
                step={0.01}
                precision={3}
                onChange={(nextR) => {
                  const hex = rgbToHex(nextR, g, b);
                  onChange(hex);
                  setHexDraft(hex);
                }}
              />
              <PropertyScrubber
                label="G"
                value={g}
                min={0}
                max={1}
                step={0.01}
                precision={3}
                onChange={(nextG) => {
                  const hex = rgbToHex(r, nextG, b);
                  onChange(hex);
                  setHexDraft(hex);
                }}
              />
              <PropertyScrubber
                label="B"
                value={b}
                min={0}
                max={1}
                step={0.01}
                precision={3}
                onChange={(nextB) => {
                  const hex = rgbToHex(r, g, nextB);
                  onChange(hex);
                  setHexDraft(hex);
                }}
              />
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>

      {isModified && onReset && !disabled && (
        <button
          type="button"
          onClick={onReset}
          aria-label={`Reset ${label} to original`}
          title={`Reset ${label} to original`}
          className="flex h-[22px] w-[20px] shrink-0 items-center justify-center rounded-[3px] border border-[#444444] bg-[#333333] text-[#c8c8c8] hover:border-[#e0a629] hover:text-[#e0a629]"
        >
          <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
