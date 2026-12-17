import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export type CeLiteralIconName =
  | 'nav-overview-chart'
  | 'nav-goals-trophy'
  | 'nav-ai-robot'
  | 'nav-portfolio-emerald'
  | 'act-add-plus'
  | 'act-income-in'
  | 'act-expense-out'
  | 'act-scan-slip'
  | 'act-voice-mic'
  | 'act-cloud-sync'
  | 'act-biometric-lock'
  | 'cat-coffee-cup'
  | 'cat-food-meal'
  | 'cat-fuel-pump'
  | 'cat-bills-utility'
  | 'cat-misc-box'
  | 'wallet-mobile-app'
  | 'wallet-promptpay-qr'
  | 'cat-subscription-repeat'
  | 'act-bolt-fast';

const iconSizeVariants = cva('icon-3d-frameless select-none', {
  variants: {
    slot: {
      chip: 'size-5',       /* 20px chip */
      dock: 'size-7',       /* 28px bottom dock */
      quick: 'size-9',      /* 36px quick action */
      row: 'size-10',       /* 40px transaction row */
      hero: 'size-14',      /* 56px hero highlight */
      empty: 'size-34',     /* 136px empty state */
    },
  },
  defaultVariants: {
    slot: 'row',
  },
});

export interface CeIcon3DProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'>,
    VariantProps<typeof iconSizeVariants> {
  name: CeLiteralIconName;
}

export function CeIcon3D({ name, slot, alt = '', className, ...props }: CeIcon3DProps) {
  return (
    <img
      src={`/assets/ui/png/v14-literal/${name}.png`}
      alt={alt}
      data-layer={`icon/${name}`}
      className={cn(iconSizeVariants({ slot, className }))}
      loading="lazy"
      decoding="async"
      {...props}
    />
  );
}
