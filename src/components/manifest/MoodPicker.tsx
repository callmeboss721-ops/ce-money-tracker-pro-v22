import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import type { MoodPickerProps } from './types';

/**
 * Executive MoodPicker
 * - Framer Motion shared-layout `layoutId` metallic bullion selector pill
 * - Applies live Confidence Score boost & reveals tailored executive strategy note
 */
export const MoodPicker: React.FC<MoodPickerProps> = ({
  options,
  selectedMoodId,
  onSelectMood,
}) => {
  const activeMood = options.find((m) => m.id === selectedMoodId) || options[0];

  return (
    <motion.section
      id="manifest-mood-picker"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
      className="mf-rim-frame mf-rim-frame--subtle"
      aria-label="เลือกคลื่นพลังและสภาวะจิตผู้บริหารวันนี้"
    >
      <div className="mf-surface" style={{ padding: '16px' }}>
        <div className="mf-sec-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="mf-eyebrow">Executive State Calibration</div>
            <h2 className="mf-sec-title">คลื่นพลังงานของคุณวันนี้</h2>
          </div>
          {activeMood && (
            <span className="mf-vision-badge">
              +{activeMood.boost}% Confidence
            </span>
          )}
        </div>

        <div className="mf-mood-track" role="radiogroup" aria-label="สภาวะอารมณ์ผู้บริหาร">
          {options.map((mood) => {
            const isSelected = mood.id === activeMood?.id;
            const IconComp = mood.icon;
            return (
              <motion.button
                key={mood.id}
                id={`btn-mood-${mood.id}`}
                type="button"
                role="radio"
                aria-checked={isSelected}
                whileTap={{ scale: 0.95 }}
                onClick={() => onSelectMood(mood)}
                className={`mf-mood-btn ${isSelected ? 'mf-mood-btn--active' : ''}`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="mf-mood-active-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="mf-mood-pill-bg"
                  />
                )}
                <span className="mf-mood-content">
                  <IconComp size={16} strokeWidth={2.2} />
                  <span className="mf-mood-lbl">{mood.label}</span>
                  <span className="mf-mood-boost">+{mood.boost}%</span>
                </span>
              </motion.button>
            );
          })}
        </div>

        {activeMood && (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeMood.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24 }}
              className="mf-mood-insight"
            >
              <Sparkles size={15} color="#D4AF37" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{activeMood.insight}</span>
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </motion.section>
  );
};

export default MoodPicker;
