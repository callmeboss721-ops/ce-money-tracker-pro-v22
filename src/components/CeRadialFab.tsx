import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { CeIcon3D, type CeLiteralIconName } from '@/components/ui/icon-3d';

export type RadialActionItem = {
  icon: CeLiteralIconName;
  label: string;
  accentClass?: string;
  run: () => void;
};

/**
 * Center 24K-Gold + FAB with Portal-isolated Radial Fan.
 * Renders ONLY a single <button id="nav-plus"> inside the parent Dock flex/grid
 * so opening/closing AnimatePresence never shifts sibling dock tabs.
 */
export default function CeRadialFab({
  items,
  className = '',
}: {
  items: RadialActionItem[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const angles = [-152, -115, -65, -28];
  const radius = 104;
  const ringBorders = [
    'border-[#44d895]/65',
    'border-[#f06e86]/65',
    'border-[#3fe0ff]/65',
    'border-[#d4af37]/65',
  ];

  const overlay = (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.button
            key="ce-radial-backdrop"
            type="button"
            data-layer="overlay/radial-backdrop"
            aria-label="ปิดเมนูทางลัด"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[55] cursor-default bg-[#030812]/72 backdrop-blur-[5px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
        )}
      </AnimatePresence>

      <div
        data-layer="nav/radial-fan-portal"
        className="pointer-events-none fixed left-1/2 z-[60] size-0"
        style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 56px)' }}
      >
        <AnimatePresence>
          {open &&
            items.map((it, i) => {
              const rad = ((angles[i] ?? -90) * Math.PI) / 180;
              return (
                <motion.button
                  key={it.label}
                  type="button"
                  data-layer={`btn/radial/item-${i + 1}`}
                  aria-label={it.label}
                  onClick={() => {
                    setOpen(false);
                    it.run();
                  }}
                  className={`pointer-events-auto absolute -ml-8 -mt-8 flex size-16 flex-col items-center justify-center gap-1 rounded-2xl border bg-[#0d1c31]/95 shadow-[0_12px_28px_rgba(0,0,0,0.65)] ${
                    it.accentClass ?? ringBorders[i % ringBorders.length]
                  }`}
                  initial={{ x: 0, y: 0, scale: 0.35, opacity: 0 }}
                  animate={{
                    x: Math.cos(rad) * radius,
                    y: Math.sin(rad) * radius,
                    scale: 1,
                    opacity: 1,
                  }}
                  exit={{ x: 0, y: 0, scale: 0.35, opacity: 0 }}
                  transition={{
                    type: 'spring',
                    stiffness: 430,
                    damping: 25,
                    delay: i * 0.028,
                  }}
                >
                  <CeIcon3D name={it.icon} slot="dock" />
                  <span className="text-[10.5px] font-bold leading-[1.3] text-[#f4f7fa]">
                    {it.label}
                  </span>
                </motion.button>
              );
            })}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );

  const trigger = (
    <button
      id="nav-plus"
      type="button"
      data-layer="btn/primary/radial-trigger"
      className={className}
      aria-expanded={open}
      aria-label="เพิ่มรายการด่วน"
      title="บันทึกรายการใหม่"
      onClick={() => setOpen((o) => !o)}
      style={{
        position: 'fixed',
        left: 'auto',
        right: 'max(16px, calc(50vw - 244px))',
        bottom: 'calc(86px + env(safe-area-inset-bottom, 0px))',
        zIndex: 62,
        transform: open ? 'rotate(45deg) scale(1.05)' : 'none',
        transition: 'transform 0.24s cubic-bezier(0.22, 1.28, 0.36, 1)',
      }}
    >
      <CeIcon3D name="act-add-plus" slot="dock" />
    </button>
  );

  return mounted ? createPortal(<>{overlay}{trigger}</>, document.body) : null;
}
