import Image from 'next/image';

import { cn } from '@/lib/utils';

const LOGO_WIDTH = 736;
const LOGO_HEIGHT = 258;

export interface TomatoLogoProps {
  /** Display height: `sm` (TopBar), `md` (Auth header), `lg` (Landing Hero). */
  readonly size?: 'sm' | 'md' | 'lg';
  readonly priority?: boolean;
  readonly className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TomatoLogoProps['size']>, string> = {
  sm: 'h-8 w-auto',
  md: 'h-12 w-auto',
  lg: 'h-20 w-auto sm:h-24',
};

export function TomatoLogo({ size = 'sm', priority = false, className }: TomatoLogoProps) {
  return (
    <Image
      src="/images/brand/tomato-logo.png"
      alt="Tomato"
      width={LOGO_WIDTH}
      height={LOGO_HEIGHT}
      priority={priority}
      unoptimized
      draggable={false}
      className={cn(
        'select-none object-contain dark:brightness-115 dark:drop-shadow-[0_0_8px_rgba(255,255,255,0.12)]',
        SIZE_CLASSES[size],
        className,
      )}
    />
  );
}
