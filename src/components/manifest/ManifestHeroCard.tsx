import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Crown, Flame, Link2, Lock, RefreshCw } from 'lucide-react';
import ManifestGlobe from './ManifestGlobe';
import type { ManifestHeroCardProps } from './types';

/**
 * Unified Life & Manifest Hero Card (v27)
 * - Respects the main app's Hero Skin (`hero-navy` | `hero-azure` | `hero-crypto` | `classic`)
 * - Combines interactive Cobe 3D Globe + Daily Affirmation + Confidence Score Ring
 *   WITH the original 3-Column LifeOS Momentum Strip (`งานค้าง/ด่วน` · `กิจวัตรวันนี้` · `บิลรอจ่าย`)
 */
export const ManifestHeroCard: React.FC<ManifestHeroCardProps> = ({
  heroStyle = 'navy',
  isDarkTheme = false,
  confidenceScore,
  affirmations,
  affirmationIndex,
  onCycleAffirmation,
  intentLocked,
  onToggleIntent,
  momentum,
}) => {
  const isThemedSkin = heroStyle !== 'classic';
  const skinClass = isThemedSkin
    ? `bento-hero hero-themed hero-${heroStyle} mf-unified-hero mf-unified-hero--themed`
    : 'mf-unified-hero mf-unified-hero--classic';

  const clampedScore = Math.max(0, Math.min(100, Math.round(confidenceScore)));
  const radius = 13;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedScore / 100) * circumference;

  const safeIdx = affirmations.length > 0 ? affirmationIndex % affirmations.length : 0;
  const activeQuote = affirmations[safeIdx] || '';

  return (
    <motion.section
      id="manifest-hero-card"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className={skinClass}
      aria-label="ศูนย์รวมความคืบหน้าและเจตจำนงประจำวัน"
    >
      <AnimatePresence>
        {intentLocked && (
          <motion.div
            key="intent-shockwave"
            initial={{ scale: 0.25, opacity: 0.75 }}
            animate={{ scale: 2.6, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.0, ease: 'easeOut' }}
            className="mf-shockwave"
          />
        )}
      </AnimatePresence>

      {/* Interactive Cobe Globe matching Hero Skin */}
      <div className="mf-hero-globe-wrap">
        <ManifestGlobe
          size={206}
          isLocked={intentLocked}
          lightSurface={!isThemedSkin && !isDarkTheme}
        />
      </div>

      {/* Top Bar: Manifest Pill + Confidence Ring + Cal/Notion Sync Pill */}
      <div className="mf-hero-top">
        <div className="mf-hero-pill">
          <Crown size={13} color={isThemedSkin ? '#F3E5AB' : 'currentColor'} />
          <span>วิสัยทัศน์วันนี้</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <div className="mf-confidence-pill" title="ดัชนีความมั่นใจและวินัยวันนี้">
            <svg width="28" height="28" viewBox="0 0 32 32" style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
              <circle
                cx="16"
                cy="16"
                r={radius}
                fill="none"
                stroke={isThemedSkin ? 'rgba(255,255,255,0.2)' : 'rgba(15,23,42,0.12)'}
                strokeWidth="3"
              />
              <motion.circle
                cx="16"
                cy="16"
                r={radius}
                fill="none"
                stroke={isThemedSkin ? '#F3E5AB' : 'var(--accent)'}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ type: 'spring', stiffness: 95, damping: 20 }}
              />
            </svg>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.05 }}>
              <span style={{ fontSize: 8.5, opacity: 0.78, fontWeight: 600 }}>CONFIDENCE</span>
              <span style={{ fontFamily: 'var(--f-mono)', fontSize: 12, fontWeight: 800 }}>
                {clampedScore}%
              </span>
            </div>
          </div>

          {momentum.onOpenSync && (
            <button
              type="button"
              onClick={momentum.onOpenSync}
              className="mf-hero-subbtn"
              style={{ minHeight: 32, padding: '0 9px', borderRadius: 999, fontSize: 11, whiteSpace: 'nowrap' }}
              title="ตั้งค่าซิงก์ปฏิทิน Notion และ Telegram"
            >
              <Link2 size={12} />
              <span>Cal · Notion</span>
            </button>
          )}
        </div>
      </div>

      {/* Center: Daily Affirmation + Quick Intent Controls */}
      <div className="mf-hero-body">
        <span style={{ fontSize: 11, opacity: 0.82, fontWeight: 600 }}>
          คำประกาศประจำวัน · {String(safeIdx + 1).padStart(2, '0')}/{String(affirmations.length).padStart(2, '0')}
        </span>

        <div style={{ minHeight: 50, display: 'flex', alignItems: 'center' }}>
          <AnimatePresence mode="wait">
            <motion.p
              key={safeIdx}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24 }}
              className="mf-affirmation-quote"
            >
              “{activeQuote}”
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="mf-hero-actions" style={{ marginTop: 4 }}>
          <motion.button
            id="btn-manifest-lock-intent"
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={onToggleIntent}
            className={`mf-hero-cta ${intentLocked ? 'mf-hero-cta--locked' : ''}`}
          >
            {intentLocked ? (
              <>
                <Check size={14} strokeWidth={2.5} />
                <span>ตั้งเจตจำนงแล้ว (+5%)</span>
              </>
            ) : (
              <>
                <Lock size={13} strokeWidth={2.3} />
                <span>ตั้งเจตจำนงวันนี้</span>
              </>
            )}
          </motion.button>

          <motion.button
            id="btn-manifest-next-affirmation"
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={onCycleAffirmation}
            className="mf-hero-subbtn"
          >
            <RefreshCw size={12} />
            <span>บทถัดไป</span>
          </motion.button>
        </div>
      </div>

      {/* Bottom: Original 3-Column LifeOS Momentum Strip Integrated Seamlessly */}
      <div className="mf-hero-momentum-strip">
        <div className="col" style={{ gap: 1 }}>
          <span className="mf-momentum-lbl">งานค้าง / ด่วน</span>
          <span className="mf-momentum-val">
            {momentum.todoCount} งาน{momentum.urgentCount > 0 ? ` · ด่วน ${momentum.urgentCount}` : ''}
          </span>
        </div>
        <div className="col" style={{ gap: 1 }}>
          <span className="mf-momentum-lbl">กิจวัตรวันนี้</span>
          <span
            className="mf-momentum-val"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              color: isThemedSkin ? '#A7F3D0' : 'var(--ok)',
            }}
          >
            <span>
              {momentum.habitsDoneToday}/{momentum.habitsTotal}
            </span>
            {momentum.bestStreak > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                <Flame size={13} />
                {momentum.bestStreak}
              </span>
            )}
          </span>
        </div>
        <div className="col" style={{ gap: 1 }}>
          <span className="mf-momentum-lbl">บิลรอจ่ายในงาน</span>
          <span
            className="mf-momentum-val"
            style={{ color: isThemedSkin ? '#FDE68A' : 'var(--accent)' }}
          >
            {momentum.pendingBillsFormatted}
          </span>
        </div>
      </div>
    </motion.section>
  );
};

export default ManifestHeroCard;
