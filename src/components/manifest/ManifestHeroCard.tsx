import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Crown, Flame, Lock, RefreshCw, Sparkles } from 'lucide-react';
import ManifestGlobe from './ManifestGlobe';
import type { ManifestHeroCardProps } from './types';

/**
 * Step 1: ManifestHeroCard
 * - Cinematic Rembrandt Top-Left Spotlight + 1px Champagne Bullion Rim Light
 * - Embedded interactive Navy-Gold Cobe Globe
 * - Animated Daily Affirmation + Live Confidence Score Circular Gauge + Lock Daily Intent Shockwave
 */
export const ManifestHeroCard: React.FC<ManifestHeroCardProps> = ({
  confidenceScore,
  affirmations,
  affirmationIndex,
  onCycleAffirmation,
  intentLocked,
  onToggleIntent,
  streakDays = 14,
}) => {
  const clampedScore = Math.max(0, Math.min(100, Math.round(confidenceScore)));
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clampedScore / 100) * circumference;

  const safeIdx = affirmations.length > 0 ? affirmationIndex % affirmations.length : 0;
  const activeQuote = affirmations[safeIdx] || '';

  return (
    <motion.section
      id="manifest-hero-card"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      className="mf-rim-frame"
      aria-label="ศูนย์รวมเจตจำนงและความมั่นใจประจำวัน"
    >
      <div className="mf-hero-surface">
        {/* Expanding Champagne Shockwave when Daily Intent is Locked */}
        <AnimatePresence>
          {intentLocked && (
            <motion.div
              key="intent-shockwave"
              initial={{ scale: 0.25, opacity: 0.85 }}
              animate={{ scale: 2.8, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.1, ease: 'easeOut' }}
              className="mf-shockwave"
            />
          )}
        </AnimatePresence>

        {/* Interactive Cobe Navy-Gold Globe anchored off-axis on right */}
        <div className="mf-hero-globe-wrap">
          <ManifestGlobe size={232} isLocked={intentLocked} />
          <div className="mf-hero-globe-vignette" />
        </div>

        {/* Top Bar: Executive Status Badge + Live Confidence Circular Gauge */}
        <div className="mf-hero-top">
          <div className="mf-status-tag">
            <Crown size={13} color="#D4AF37" />
            <span>Sovereign Manifest</span>
            {streakDays > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#F3E5AB', marginLeft: 2 }}>
                <Flame size={12} color="#D4AF37" />
                {streakDays}d
              </span>
            )}
          </div>

          <div className="mf-confidence-pill" title="คะแนนความมั่นใจและวินัยผู้บริหารวันนี้">
            <svg width="34" height="34" viewBox="0 0 36 36" style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
              <circle
                cx="18"
                cy="18"
                r={radius}
                fill="none"
                stroke="rgba(142, 155, 174, 0.2)"
                strokeWidth="3.2"
              />
              <motion.circle
                cx="18"
                cy="18"
                r={radius}
                fill="none"
                stroke="#F3E5AB"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: dashOffset }}
                transition={{ type: 'spring', stiffness: 90, damping: 20 }}
              />
            </svg>
            <div className="mf-confidence-meta">
              <span className="mf-confidence-lbl">Confidence</span>
              <motion.span
                key={clampedScore}
                initial={{ opacity: 0.6, y: -3 }}
                animate={{ opacity: 1, y: 0 }}
                className="mf-confidence-val"
              >
                {clampedScore}%
              </motion.span>
            </div>
          </div>
        </div>

        {/* Center Body: Daily Affirmation with Framer Motion Transition */}
        <div className="mf-hero-body">
          <span className="mf-affirmation-kicker">
            <Sparkles size={13} />
            <span>
              คำประกาศประจำวัน · {String(safeIdx + 1).padStart(2, '0')}/{String(affirmations.length).padStart(2, '0')}
            </span>
          </span>

          <div style={{ minHeight: 74, display: 'flex', alignItems: 'center' }}>
            <AnimatePresence mode="wait">
              <motion.blockquote
                key={safeIdx}
                initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -10, filter: 'blur(4px)' }}
                transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                className="mf-affirmation-quote"
              >
                “{activeQuote}”
              </motion.blockquote>
            </AnimatePresence>
          </div>
        </div>

        {/* Bottom Controls: Lock Daily Intent CTA + Cycle Affirmation */}
        <div className="mf-hero-footer">
          <motion.button
            id="btn-manifest-lock-intent"
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={onToggleIntent}
            className={`mf-intent-btn ${intentLocked ? 'mf-intent-btn--locked' : ''}`}
          >
            {intentLocked ? (
              <>
                <Check size={15} strokeWidth={2.6} />
                <span>ล็อกเจตจำนงวันนี้แล้ว (+5%)</span>
              </>
            ) : (
              <>
                <Lock size={14} strokeWidth={2.4} />
                <span>ล็อกเจตจำนงวันนี้</span>
              </>
            )}
          </motion.button>

          <motion.button
            id="btn-manifest-next-affirmation"
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.94 }}
            onClick={onCycleAffirmation}
            className="mf-ghost-btn"
            aria-label="เปลี่ยนคำประกาศประจำวัน"
          >
            <RefreshCw size={13} />
            <span>บทถัดไป</span>
          </motion.button>
        </div>
      </div>
    </motion.section>
  );
};

export default ManifestHeroCard;
