import React from 'react';
import { motion } from 'framer-motion';
import type { LifeAreaProgressProps } from './types';

/**
 * Step 4a: LifeAreaProgress (3 Core Executive Dimensions)
 * 1. Executive Presence (ภาพลักษณ์ & อำนาจนำ)
 * 2. Sovereign Capital (ความมั่งคั่ง & กระแสทุน)
 * 3. Peak Vitality (พลังงาน & วินัยระดับสูง)
 */
export const LifeAreaProgress: React.FC<LifeAreaProgressProps> = ({ areas }) => {
  return (
    <motion.section
      id="manifest-life-areas"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="mf-rim-frame mf-rim-frame--subtle"
      aria-label="ความก้าวหน้าชีวิต 3 มิติหลัก"
    >
      <div className="mf-surface" style={{ padding: '16px' }}>
        <div className="mf-sec-head" style={{ marginBottom: 14 }}>
          <div>
            <div className="mf-eyebrow">Sovereign Pillars · 3 Core Dimensions</div>
            <h2 className="mf-sec-title">ดัชนีสมดุลอำนาจชีวิต 3 มิติ</h2>
          </div>
        </div>

        <div className="mf-area-list">
          {areas.map((area, idx) => {
            const IconComp = area.icon;
            const pct = Math.max(0, Math.min(100, Math.round(area.score)));

            return (
              <motion.div
                key={area.id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.35, delay: 0.28 + idx * 0.06 }}
                className="mf-area-row"
              >
                <div className="mf-sec-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <div className="mf-vision-icon-orb" style={{ width: 34, height: 34, borderRadius: 11 }}>
                      <IconComp size={16} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: '#F8FAFC' }}>
                          {area.title}
                        </span>
                        <span className="mf-eyebrow" style={{ fontSize: 9.5, opacity: 0.85 }}>
                          {area.code}
                        </span>
                      </div>
                      <div className="mf-sec-sub" style={{ fontSize: 11.5 }}>
                        {area.subtitle}
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: 14,
                        fontWeight: 800,
                        color: '#F3E5AB',
                      }}
                    >
                      {pct}%
                    </div>
                    <div style={{ fontSize: 10.5, color: '#34D399', fontWeight: 600 }}>
                      {area.statusLabel}
                    </div>
                  </div>
                </div>

                <div className="mf-area-bar-track">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ type: 'spring', stiffness: 85, damping: 18, delay: 0.15 + idx * 0.07 }}
                    className="mf-area-bar-fill"
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#8E9BAE' }}>
                  <span>{area.metricDetail}</span>
                  <span style={{ color: '#D4AF37', fontWeight: 600 }}>Target 95%+</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
};

export default LifeAreaProgress;
