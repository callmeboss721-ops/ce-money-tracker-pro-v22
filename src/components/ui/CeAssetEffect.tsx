import React from "react";
import { motion, MotionConfig } from "framer-motion";

export type CeEffectPreset =
  | "gold-foil"
  | "cyan-telemetry"
  | "emerald-prism"
  | "neural-violet"
  | "amber-runway"
  | "coral-ripple";

const CE_OVERLAY_MAP: Record<CeEffectPreset, string> = {
  "gold-foil": "/assets/fx/fx-gold-crown-foil-burst.webp",
  "cyan-telemetry": "/assets/fx/fx-cyan-laser-prism.webp",
  "emerald-prism": "/assets/fx/fx-emerald-plasma-ring.webp",
  "neural-violet": "/assets/fx/fx-violet-prism-aura.webp",
  "amber-runway": "/assets/fx/fx-amber-ice-caustic.webp",
  "coral-ripple": "/assets/fx/fx-coral-alert-pulse.webp",
};

export interface CeAssetEffectProps {
  preset: CeEffectPreset;
  size?: number;
  focal?: boolean;
  active?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function CeAssetEffect({
  preset,
  size,
  focal = false,
  active = true,
  children,
  className = "",
}: CeAssetEffectProps) {
  const dimStyle = size ? { width: size, height: size } : undefined;
  return (
    <MotionConfig reducedMotion="user">
      <motion.span
        className={`ce-fx-stage ce-fx-${preset} ${focal ? "ce-fx-focal" : ""} ${className}`.trim()}
        style={dimStyle}
        whileHover={{ scale: 1.06, y: -1.5 }}
        whileTap={{ scale: 0.94 }}
        transition={{ type: "spring", stiffness: 460, damping: 26 }}
      >
        {active && (
          <img
            src={CE_OVERLAY_MAP[preset]}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="ce-fx-overlay"
          />
        )}
        <span className="ce-fx-content">{children}</span>
      </motion.span>
    </MotionConfig>
  );
}
