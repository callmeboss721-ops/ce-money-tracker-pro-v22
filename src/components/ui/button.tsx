import React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn, focusRing, disabled } from '@/lib/utils';

export const buttonVariants = cva(
  cn(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-btn)] text-sm font-bold transition-all active:scale-[0.97]',
    focusRing,
    disabled
  ),
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-br from-[#f3dc8a] via-primary to-[#b88c1e] text-[#061020] shadow-[0_8px_22px_rgba(212,175,55,0.34)] hover:brightness-105',
        cyan:
          'border border-accent/45 bg-accent-15 text-accent hover:bg-accent-30',
        secondary:
          'border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
        outline:
          'border border-border bg-background/60 text-foreground hover:bg-accent-15 hover:border-accent/40',
        ghost:
          'text-muted-foreground hover:bg-secondary hover:text-foreground',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        quick:
          'flex-col gap-1.5 border border-border bg-secondary/85 text-xs font-bold text-foreground hover:border-primary/45',
      },
      size: {
        default: 'h-12 px-5 py-2.5',     /* 48px locked mobile touch target */
        sm: 'h-10 rounded-xl px-3.5 text-xs',
        lg: 'h-14 rounded-2xl px-7 text-base',
        icon: 'size-12',                 /* v4 size-* utility */
        fab: 'size-15 rounded-full border-2 border-[#fff4c8]/75 shadow-[0_12px_28px_rgba(212,175,55,0.5)]',
        quickTile: 'min-h-18 px-2 py-2.5',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ref,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      ref={ref}
      data-layer={`btn/${variant ?? 'default'}`}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
