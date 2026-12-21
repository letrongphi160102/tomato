import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const alertVariants = cva(
  'hud-card relative flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'border-border/90 bg-card/95 text-foreground',
        destructive:
          'border-destructive/35 bg-destructive/[0.06] text-destructive [&>svg]:text-destructive',
        success:
          'border-emerald-600/25 bg-emerald-500/[0.08] text-emerald-900 [&>svg]:text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/[0.1] dark:text-emerald-200 dark:[&>svg]:text-emerald-400',
        warning:
          'border-amber-600/25 bg-amber-500/[0.08] text-amber-900 [&>svg]:text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/[0.1] dark:text-amber-200 dark:[&>svg]:text-amber-400',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn('font-display font-semibold leading-tight tracking-tight', className)}
      {...props}
    />
  );
}

export function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('mt-1 text-sm leading-relaxed [&_p]:leading-relaxed', className)}
      {...props}
    />
  );
}
