import React, { useCallback, useEffect, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import { ArrowUpRight, Pause, Play, Shuffle } from 'lucide-react';
import type { VisionCardItem, VisionShuffleDeckProps } from './types';

/**
 * Step 2: 21st.dev `abushaidislam7` Card Shuffle Deck -> Vision / Affirmation Deck
 * - 3D stacked deck depth with bullion rim light
 * - Interactive drag-to-flick (`drag="x"`, velocity + offset threshold)
 * - AutoPlay timer with Pause/Play control & animated champagne progress bar
 */
export const VisionShuffleDeck: React.FC<VisionShuffleDeckProps> = ({
  cards,
  defaultAutoPlay = false,
  autoPlayIntervalMs = 5200,
  onCardFocus,
}) => {
  const [deckOrder, setDeckOrder] = useState<string[]>(() => cards.map((c) => c.id));
  const [autoPlay, setAutoPlay] = useState<boolean>(defaultAutoPlay);
  const [flickDir, setFlickDir] = useState<1 | -1>(1);
  const [cycleTick, setCycleTick] = useState<number>(0);

  const dragX = useMotionValue(0);
  const rotateZ = useTransform(dragX, [-170, 0, 170], [-10, 0, 10]);
  const cardOpacity = useTransform(dragX, [-210, -110, 0, 110, 210], [0.55, 0.92, 1, 0.92, 0.55]);

  // Keep deck synchronized if cards prop changes
  useEffect(() => {
    setDeckOrder((prev) => {
      const valid = prev.filter((id) => cards.some((c) => c.id === id));
      const missing = cards.filter((c) => !valid.includes(c.id)).map((c) => c.id);
      return [...valid, ...missing];
    });
  }, [cards]);

  const orderedCards = deckOrder
    .map((id) => cards.find((c) => c.id === id))
    .filter((c): c is VisionCardItem => Boolean(c));

  const advanceDeck = useCallback(
    (dir: 1 | -1 = 1) => {
      setFlickDir(dir);
      dragX.set(0);
      setDeckOrder((prev) => {
        if (prev.length <= 1) return prev;
        const [first, ...rest] = prev;
        const next = [...rest, first];
        const nextTop = cards.find((c) => c.id === next[0]);
        if (nextTop && onCardFocus) onCardFocus(nextTop);
        return next;
      });
      setCycleTick((t) => t + 1);
    },
    [cards, dragX, onCardFocus],
  );

  const shuffleDeck = useCallback(() => {
    setFlickDir(1);
    dragX.set(0);
    setDeckOrder((prev) => {
      if (prev.length <= 2) return [...prev].reverse();
      const [top, ...rest] = prev;
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      const next = [...rest, top];
      const nextTop = cards.find((c) => c.id === next[0]);
      if (nextTop && onCardFocus) onCardFocus(nextTop);
      return next;
    });
    setCycleTick((t) => t + 1);
  }, [cards, dragX, onCardFocus]);

  const jumpToCard = (cardId: string) => {
    const idx = deckOrder.indexOf(cardId);
    if (idx <= 0) return;
    dragX.set(0);
    setDeckOrder((prev) => [...prev.slice(idx), ...prev.slice(0, idx)]);
    const target = cards.find((c) => c.id === cardId);
    if (target && onCardFocus) onCardFocus(target);
    setCycleTick((t) => t + 1);
  };

  useEffect(() => {
    if (!autoPlay || orderedCards.length <= 1) return undefined;
    const timer = window.setInterval(() => {
      advanceDeck(1);
    }, autoPlayIntervalMs);
    return () => window.clearInterval(timer);
  }, [autoPlay, autoPlayIntervalMs, orderedCards.length, advanceDeck, cycleTick]);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const offset = info.offset.x;
    const velocity = info.velocity.x;
    if (Math.abs(offset) > 68 || Math.abs(velocity) > 390) {
      advanceDeck(offset >= 0 ? 1 : -1);
    }
  };

  const visibleStack = orderedCards.slice(0, 3);
  const topCardId = orderedCards[0]?.id;

  return (
    <motion.section
      id="manifest-vision-deck"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
      className="mf-rim-frame mf-rim-frame--subtle"
      aria-label="สำรับไพ่วิสัยทัศน์และตัวตนระดับผู้บริหาร"
    >
      <div className="mf-surface" style={{ padding: '16px 16px 15px' }}>
        <div className="mf-sec-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="mf-eyebrow">Vision &amp; Identity Deck</div>
            <h2 className="mf-sec-title">สำรับวิสัยทัศน์ผู้บริหาร</h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <motion.button
              id="btn-vision-autoplay"
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setAutoPlay((v) => !v)}
              className="mf-ghost-btn"
              style={
                autoPlay
                  ? { borderColor: 'rgba(212, 175, 55, 0.55)', color: '#F3E5AB' }
                  : undefined
              }
              title={autoPlay ? 'หยุดเล่นอัตโนมัติ' : 'เล่นการ์ดอัตโนมัติ'}
            >
              {autoPlay ? <Pause size={13} /> : <Play size={13} />}
              <span>{autoPlay ? 'อัตโนมัติ' : 'เล่น'}</span>
            </motion.button>

            <motion.button
              id="btn-vision-shuffle"
              type="button"
              whileTap={{ scale: 0.92, rotate: 8 }}
              onClick={shuffleDeck}
              className="mf-ghost-btn"
              title="สับไพ่วิสัยทัศน์"
            >
              <Shuffle size={13} />
              <span>สับไพ่</span>
            </motion.button>
          </div>
        </div>

        {/* 3D Stacked Card Shuffle Stage */}
        <div className="mf-deck-stage">
          <AnimatePresence initial={false} mode="popLayout">
            {visibleStack.map((card, stackIdx) => {
              const isTop = stackIdx === 0;
              const IconComp = card.icon;
              const fanScale = 1 - stackIdx * 0.048;
              const fanY = stackIdx * 11;
              const fanRot = stackIdx === 1 ? 1.6 : stackIdx === 2 ? -1.8 : 0;

              return (
                <motion.article
                  key={card.id}
                  layout
                  style={
                    isTop
                      ? {
                          zIndex: 30,
                          x: dragX,
                          rotate: rotateZ,
                          opacity: cardOpacity,
                        }
                      : {
                          zIndex: 30 - stackIdx * 5,
                          pointerEvents: 'none',
                        }
                  }
                  initial={{ scale: 0.9, y: 24, opacity: 0 }}
                  animate={{
                    scale: fanScale,
                    y: fanY,
                    rotate: isTop ? 0 : fanRot,
                    opacity: 1 - stackIdx * 0.22,
                  }}
                  exit={{
                    x: flickDir * 240,
                    rotate: flickDir * 14,
                    scale: 0.92,
                    opacity: 0,
                    transition: { duration: 0.26, ease: 'easeInOut' },
                  }}
                  transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                  drag={isTop ? 'x' : false}
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={0.82}
                  onDragEnd={isTop ? handleDragEnd : undefined}
                  onClick={isTop ? () => advanceDeck(1) : undefined}
                  className="mf-vision-card-outer"
                >
                  <div
                    className="mf-vision-card-inner"
                    style={{ backgroundImage: card.surfaceGradient }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        height: '100%',
                        opacity: isTop ? 1 : 0,
                        transition: 'opacity 0.2s ease',
                      }}
                    >
                      <div className="mf-sec-head" style={{ alignItems: 'flex-start' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <div
                            className="mf-vision-icon-orb"
                            style={{ boxShadow: `0 8px 20px -4px ${card.glowColor}` }}
                          >
                            <IconComp size={19} strokeWidth={2.1} />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div className="mf-eyebrow" style={{ fontSize: 10 }}>
                              {card.tag}
                            </div>
                            <h3 className="mf-vision-title">{card.title}</h3>
                          </div>
                        </div>
                        <span className="mf-vision-badge">{card.badge}</span>
                      </div>

                      <p className="mf-vision-quote">“{card.quote}”</p>

                      <div className="mf-vision-foot">
                        <span className="mf-vision-metric">{card.metric}</span>
                        <span className="mf-vision-hint" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          ปัดหรือแตะเปิดใบถัดไป
                          <ArrowUpRight size={13} />
                        </span>
                      </div>
                    </div>

                    {isTop && autoPlay && (
                      <motion.div
                        key={`bar-${card.id}-${cycleTick}`}
                        initial={{ width: '0%' }}
                        animate={{ width: '100%' }}
                        transition={{ duration: autoPlayIntervalMs / 1000, ease: 'linear' }}
                        className="mf-autoplay-bar"
                      />
                    )}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>

        {/* Interactive Deck Dots */}
        <div className="mf-deck-dots" role="tablist" aria-label="เลือกการ์ดวิสัยทัศน์">
          {cards.map((c) => {
            const active = c.id === topCardId;
            return (
              <button
                key={c.id}
                type="button"
                aria-label={c.title}
                aria-selected={active}
                onClick={() => jumpToCard(c.id)}
                className={`mf-deck-dot ${active ? 'mf-deck-dot--active' : ''}`}
              />
            );
          })}
        </div>
      </div>
    </motion.section>
  );
};

export default VisionShuffleDeck;
