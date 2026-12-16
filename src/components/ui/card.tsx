import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const cardVariants = cva(
  'rounded-[var(--radius-card)] border p-4 text-card-foreground transition-colors',
  {
    variants: {
      variant: {
        obsidian: 'card-glass-obsidian border-border shadow-[0_12px_32px_rgba(0,0,0,0.38)]',
        gold: 'card-glass-obsidian border-primary/40 shadow-[0_12px_34px_rgba(212,175,55,0.14)]',
        surface: 'bg-card border-border shadow-sm',
      },
    },
    defaultVariants: {
      variant: 'obsidian',
    },
  }
);

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {
  ref?: React.Ref<HTMLDivElement>;
}

export function Card({ className, variant, ref, ...props }: CardProps) {
  return (
    <div
      ref={ref}
      data-layer={`card/${variant ?? 'obsidian'}`}
      className={cn(cardVariants({ variant, className }))}
      {...props}
    />
  );
}

export function CardHeader({
  className,
  ref,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }) {
  return <div ref={ref} className={cn('flex items-center justify-between gap-2 pb-3', className)} {...props} />;
}

export function CardTitle({
  className,
  ref,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement> & { ref?: React.Ref<HTMLHeadingElement> }) {
  return <h3 ref={ref} className={cn('text-base font-bold leading-snug tracking-tight', className)} {...props} />;
}

export function CardDescription({
  className,
  ref,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement> & { ref?: React.Ref<HTMLParagraphElement> }) {
  return <p ref={ref} className={cn('text-xs text-muted-foreground', className)} {...props} />;
}

export function CardContent({
  className,
  ref,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }) {
  return <div ref={ref} className={cn('space-y-3', className)} {...props} />;
}

export function CardFooter({
  className,
  ref,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }) {
  return <div ref={ref} className={cn('flex items-center justify-end gap-2 pt-3', className)} {...props} />;
}
