'use client';

import type * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';

import { cn } from '@/lib/utils';

export interface MuseumTooltipProviderProps {
  readonly children: React.ReactNode;
}

export function MuseumTooltipProvider({ children }: MuseumTooltipProviderProps) {
  return (
    <TooltipPrimitive.Provider delayDuration={160} skipDelayDuration={240}>
      {children}
    </TooltipPrimitive.Provider>
  );
}

export interface MuseumTooltipProps {
  readonly label: string;
  readonly side?: 'top' | 'bottom' | 'left' | 'right';
  readonly align?: 'start' | 'center' | 'end';
  readonly variant?: 'cinematic' | 'archival';
  readonly children: React.ReactElement;
}

/**
 * Accessible hover/focus tooltip built on `@radix-ui/react-tooltip` with explicit
 * cinematic obsidian-glass or archival museum styling (safe when portaled outside `.museum-root`).
 */
export function MuseumTooltip({
  label,
  side = 'bottom',
  align = 'center',
  variant = 'cinematic',
  children,
}: MuseumTooltipProps) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className={cn(
            'z-[70] max-w-[240px] rounded-lg px-2.5 py-1.5 text-xs font-medium tracking-tight shadow-lg backdrop-blur-md',
            'animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 motion-reduce:animate-none',
            variant === 'cinematic'
              ? 'border border-[#f4f1ea]/16 bg-[#0a0e14]/92 text-[#f4f1ea]'
              : 'border border-[#1c1f1d]/16 bg-[#f4f0e8]/95 text-[#1c1f1d] dark:border-[#edeae2]/18 dark:bg-[#141916]/95 dark:text-[#edeae2]',
          )}
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
