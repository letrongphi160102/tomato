import * as React from 'react';

import { cn } from '@/lib/utils';

export function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3.5 py-2 text-base shadow-2xs transition-[color,background-color,border-color,box-shadow] duration-150 outline-none placeholder:text-muted-foreground/85 selection:bg-primary selection:text-primary-foreground hover:border-foreground/25 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:border-ring focus-visible:ring-ring/35 focus-visible:ring-[3px] aria-invalid:border-destructive aria-invalid:ring-destructive/20 sm:h-10 sm:text-sm',
        className,
      )}
      {...props}
    />
  );
}
