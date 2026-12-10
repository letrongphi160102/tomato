import * as React from 'react';

import { cn } from '@/lib/utils';

export function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'hud-input flex h-11 w-full min-w-0 rounded-xl border border-input/95 bg-background/95 px-3.5 py-2 text-base transition-[color,background-color,border-color,box-shadow] duration-150 outline-none placeholder:text-muted-foreground/80 selection:bg-primary selection:text-primary-foreground hover:border-foreground/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:border-primary/70 focus-visible:bg-background focus-visible:ring-primary/25 focus-visible:ring-[3px] aria-invalid:border-destructive aria-invalid:ring-destructive/20 sm:h-10 sm:text-sm',
        className,
      )}
      {...props}
    />
  );
}
