import React from 'react';
import { motion } from 'framer-motion';
import type { LifeAreaProgressProps } from './types';

export const LifeAreaProgress: React.FC<LifeAreaProgressProps> = ({ areas }) => {
  return (
    <motion.section
      id="manifest-life-areas"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.12 }}
      className="mf-editorial-card"
      aria-label="ความก้าวหน้าชีวิต 3 มิติหลัก"
    >
      <div className="mf-sec-head" style={{ marginBottom: 12 }}>
        <div>
          <div className="mf-eyebrow">Life Balance · 3 Core Dimensions</div>
          <h2 className="mf-sec-title">สมดุลพลังชีวิต 3 มิติหลัก</h2>
        </div>
      </div>

      <div className="mf-area-list">
        {areas.map((area, idx) => {
          const IconComp = area.icon;
          const pct = Math.max(0, Math.min(100, Math.round(area.score)));

          return (
            <div key={area.id} className="mf-area-row">
              <div className="mf-sec-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div className="mf-icon-badge" style={{ width: 34, height: 34, borderRadius: 10 }}>
                    <IconComp size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>
                      {area.title}
                    </div>
                    <div className="mf-sec-sub" style={{ fontSize: 11.5 }}>
                      {area.subtitle}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontFamily: 'var(--f-mono)', fontSize: 13.5, fontWeight: 800, color: 'var(--accent)' }}>
                    {pct}%
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--ok)', fontWeight: 600 }}>
                    {area.statusLabel}
                  </div>
                </div>
              </div>

              <div className="mf-area-bar-track">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ type: 'spring', stiffness: 90, damping: 18, delay: 0.1 + idx * 0.06 }}
                  className="mf-area-bar-fill"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-3)' }}>
                <span>{area.metricDetail}</span>
                <span style={{ color: 'var(--mf-gold-ink)', fontWeight: 600 }}>เป้าหมาย 95%+</span>
              </div>
            </div>
          );
        })}
      </div>
    </motion.section>
  );
};

export default LifeAreaProgress;
