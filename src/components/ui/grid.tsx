import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const gridVariants = cva('grid', {
  variants: {
    cols: {
      1: 'grid-cols-1',
      2: 'grid-cols-2',
      3: 'grid-cols-3',
      4: 'grid-cols-4',
      responsive: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
    },
    gap: {
      sm: 'gap-2',   /* 8px */
      md: 'gap-4',   /* 16px locked section gap */
      lg: 'gap-6',   /* 24px */
    },
  },
  defaultVariants: {
    cols: 2,
    gap: 'md',
  },
});

export function Grid({
  className,
  cols,
  gap,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof gridVariants>) {
  return <div className={cn(gridVariants({ cols, gap, className }))} {...props} />;
}

export function MobileFlagshipContainer({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-layer="frame/mobile-shell"
      className={cn('mx-auto min-h-dvh w-full max-w-[var(--container-md)] px-4 pb-28 pt-4', className)}
      {...props}
    />
  );
}
