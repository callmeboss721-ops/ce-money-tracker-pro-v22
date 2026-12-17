import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { resolveCeIconPath } from '@/lib/asset-map';

export type CeLiteralIconName =
  | 'nav-overview-chart'
  | 'nav-portfolio-emerald'
  | 'nav-goals-trophy'
  | 'nav-ai-robot'
  | 'act-add-plus'
  | 'act-income-in'
  | 'act-expense-out'
  | 'act-scan-slip'
  | 'act-voice-mic'
  | 'act-cloud-sync'
  | 'act-biometric-lock'
  | 'act-bolt-fast'
  | 'act-transfer'
  | 'cat-coffee-cup'
  | 'cat-food-meal'
  | 'cat-fuel-pump'
  | 'cat-bills-utility'
  | 'cat-misc-box'
  | 'cat-subscription-repeat'
  | 'cat-transport-cyan'
  | 'cat-shopping-magenta'
  | 'cat-housing-cobalt'
  | 'cat-salary-emerald'
  | 'wallet-mobile-app'
  | 'wallet-promptpay-qr'
  | 'wallet-bank-cobalt'
  | 'wallet-credit-obsidian'
  | 'wallet-cash-emerald';

const iconSizeVariants = cva('icon-3d-frameless select-none object-contain shrink-0', {
  variants: {
    slot: {
      chip: 'size-5',       /* 20px chip */
      dock: 'size-7',       /* 28px bottom dock & FAB icon */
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

export function CeIcon3D({ name, slot, alt = '', className, onError, ...props }: CeIcon3DProps) {
  const primarySrc = resolveCeIconPath(name);
  const fallbackSrc = `/assets/ui/png/v14-literal/${name}.png`;

  return (
    <img
      src={primarySrc}
      alt={alt}
      data-layer={`icon/${name}`}
      className={cn(iconSizeVariants({ slot, className }))}
      loading="lazy"
      decoding="async"
      onError={(e) => {
        const img = e.currentTarget;
        if (!img.dataset.fallbackTried && img.src !== window.location.origin + fallbackSrc) {
          img.dataset.fallbackTried = '1';
          img.src = fallbackSrc;
        }
        onError?.(e);
      }}
      {...props}
    />
  );
}
