import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { CE_CANONICAL_ASSETS, resolveCeAsset, type CeAssetKey } from '@/lib/asset-map';
import { CeAssetEffect, type CeEffectPreset } from '@/components/ui/CeAssetEffect';

const iconSizeVariants = cva('icon-3d-frameless select-none', {
  variants: {
    slot: {
      chip: 'size-5',       /* 20px sample/filter chip */
      dock: 'size-7',       /* 28px bottom dock */
      quick: 'size-9',      /* 36px quick action */
      row: 'size-10',       /* 40px transaction/wallet row */
      hero: 'size-14',      /* 56px hero highlight */
      empty: 'size-34',     /* 136px empty-state 3D diorama */
    },
  },
  defaultVariants: {
    slot: 'row',
  },
});

export interface CeIcon3DProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'>,
    VariantProps<typeof iconSizeVariants> {
  name: CeAssetKey | string;
  fxPreset?: CeEffectPreset;
  fxFocal?: boolean;
}

export function CeIcon3D({ name, slot, fxPreset, fxFocal = false, alt = '', className, ...props }: CeIcon3DProps) {
  const src = name in CE_CANONICAL_ASSETS
    ? CE_CANONICAL_ASSETS[name as CeAssetKey]
    : resolveCeAsset(name);
  const img = (
    <img
      src={src}
      alt={alt}
      data-layer={`icon/${name}`}
      className={cn(iconSizeVariants({ slot, className }))}
      loading="lazy"
      decoding="async"
      {...props}
    />
  );
  if (!fxPreset) return img;
  return (
    <CeAssetEffect preset={fxPreset} focal={fxFocal}>
      {img}
    </CeAssetEffect>
  );
}
