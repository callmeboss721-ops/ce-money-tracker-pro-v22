import { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { CeIcon3D, type CeLiteralIconName } from '@/components/ui/icon-3d';

type Item = { icon: CeLiteralIconName; label: string; run: () => void };

/** Center 24K-gold + FAB that fans out 4 thumb-zone actions with spring physics. */
export default function CeRadialFab({ items, className = '' }: { items: Item[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const angles = [-155, -118, -62, -25]; // degrees, arc above the FAB
  const R = 92;
  return (
    <MotionConfig reducedMotion="user">
      <div data-layer="nav/radial-fan" className="contents">
        <AnimatePresence>
          {open && (
            <motion.button type="button" aria-label="ปิดเมนู" onClick={() => setOpen(false)}
              className="fixed inset-0 z-[55] cursor-default bg-background/60 backdrop-blur-[2px]"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          )}
        </AnimatePresence>
        <div className="fixed left-1/2 z-[60] size-0" style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 52px)' }}>
          <AnimatePresence>
            {open && items.map((it, i) => {
              const a = (angles[i] * Math.PI) / 180;
              return (
                <motion.button key={it.label} type="button" aria-label={it.label}
                  onClick={() => { setOpen(false); it.run(); }}
                  className="absolute -ml-7 -mt-7 flex size-14 flex-col items-center justify-center rounded-full border border-border bg-card"
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 0 }}
                  animate={{ x: Math.cos(a) * R, y: Math.sin(a) * R, scale: 1, opacity: 1 }}
                  exit={{ x: 0, y: 0, scale: 0.3, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24, delay: i * 0.03 }}>
                  <CeIcon3D name={it.icon} slot="chip" />
                  <span className="mt-0.5 text-[9px] font-semibold leading-[1.45] text-foreground">{it.label}</span>
                </motion.button>
              );
            })}
          </AnimatePresence>
        </div>
        <button id="nav-plus" type="button" className={className} aria-expanded={open} aria-label="เพิ่มรายการ" title="บันทึกรายการใหม่"
          onClick={() => setOpen((o) => !o)}
          style={{ zIndex: 61, transform: open ? 'rotate(45deg)' : undefined, transition: 'transform .2s' }}>
          <CeIcon3D name="act-add-plus" slot="hero" />
        </button>
      </div>
    </MotionConfig>
  );
}
