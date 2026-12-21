import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "inline-flex cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-display text-sm tracking-[-0.005em] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/35 focus-visible:ring-[3px]",
  {
    variants: {
      variant: {
        default: 'hud-btn-primary font-semibold text-primary-foreground',
        destructive: 'hud-btn-destructive font-semibold text-destructive-foreground',
        outline: 'hud-btn-outline font-medium text-foreground',
        secondary: 'hud-btn-secondary font-medium text-secondary-foreground',
        ghost:
          'border border-transparent font-medium transition-[color,background-color,border-color,transform] duration-150 ease-out hover:border-border/75 hover:bg-accent/75 hover:text-accent-foreground active:scale-[0.97]',
        link: 'font-medium text-primary underline-offset-4 transition-colors duration-150 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-lg gap-1.5 px-3 text-xs',
        lg: 'h-11 rounded-xl px-6',
        icon: 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { buttonVariants };
