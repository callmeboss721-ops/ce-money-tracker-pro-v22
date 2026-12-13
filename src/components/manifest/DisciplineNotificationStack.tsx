import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Clock,
  Crown,
  Flame,
  Layers,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import type { DisciplineNotificationStackProps, DisciplineTaskItem } from './types';

/**
 * Step 3: 21st.dev `abushaidislam7` Task Notification Stack -> Daily Discipline Stack
 * - Layered 3D stacked notification cards with spring physics
 * - Expand/Collapse stack fan (`กางทั้งหมด` / `ซ้อนการ์ด`)
 * - `Mark as Done` (celebratory spring completion + Confidence boost)
 * - `Remind Later` (smoothly cycles task to back of stack)
 */
export const DisciplineNotificationStack: React.FC<DisciplineNotificationStackProps> = ({
  tasks,
  completedIds,
  deferredIds,
  onCompleteTask,
  onRemindLater,
  onResetCycle,
}) => {
  const [expanded, setExpanded] = useState<boolean>(false);

  // Order pending tasks so deferred ("Remind Later") items move to the back of the queue
  const pendingQueue = useMemo(() => {
    const remaining = tasks.filter((t) => !completedIds.includes(t.id));
    if (deferredIds.length === 0) return remaining;

    const normal = remaining.filter((t) => !deferredIds.includes(t.id));
    const deferred = deferredIds
      .map((id) => remaining.find((t) => t.id === id))
      .filter((t): t is DisciplineTaskItem => Boolean(t));
    return [...normal, ...deferred];
  }, [tasks, completedIds, deferredIds]);

  const doneCount = tasks.length - pendingQueue.length;
  const visibleCards = expanded ? pendingQueue : pendingQueue.slice(0, 3);

  return (
    <motion.section
      id="manifest-discipline-stack"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className="mf-rim-frame mf-rim-frame--subtle"
      aria-label="ชุดการ์ดวินัยผู้บริหารประจำวัน"
    >
      <div className="mf-surface" style={{ padding: '16px' }}>
        <div className="mf-sec-head" style={{ marginBottom: 14 }}>
          <div>
            <div className="mf-eyebrow">Daily Discipline Stack</div>
            <h2 className="mf-sec-title">
              วินัยสร้างอำนาจวันนี้ ({doneCount}/{tasks.length})
            </h2>
          </div>

          {pendingQueue.length > 1 && (
            <motion.button
              id="btn-discipline-toggle-fan"
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setExpanded((v) => !v)}
              className="mf-ghost-btn"
            >
              {expanded ? <Layers size={13} /> : <Maximize2 size={13} />}
              <span>{expanded ? 'ซ้อนการ์ด' : `กางทั้งหมด (${pendingQueue.length})`}</span>
            </motion.button>
          )}
        </div>

        {pendingQueue.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 280, damping: 24 }}
            style={{
              padding: '22px 16px',
              borderRadius: 18,
              background:
                'radial-gradient(120% 100% at 50% 0%, rgba(212, 175, 55, 0.22) 0%, rgba(11, 19, 35, 0.95) 100%)',
              border: '1px solid rgba(243, 229, 171, 0.36)',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div className="mf-vision-icon-orb" style={{ width: 48, height: 48, borderRadius: 16 }}>
              <Crown size={24} color="#F3E5AB" />
            </div>
            <div>
              <h3 className="mf-notif-title" style={{ fontSize: 16 }}>
                พิชิตวินัยผู้บริหารครบทุกมิติแล้ว
              </h3>
              <p className="mf-notif-sub" style={{ marginTop: 4 }}>
                มาตรฐานวันนี้สมบูรณ์แบบ — พลังความมั่นใจพุ่งสู่ระดับสูงสุด
              </p>
            </div>
            <motion.button
              id="btn-discipline-reset"
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onResetCycle}
              className="mf-ghost-btn"
              style={{ marginTop: 4 }}
            >
              <RotateCcw size={13} />
              <span>เริ่มรอบวินัยใหม่</span>
            </motion.button>
          </motion.div>
        ) : (
          <div
            className="mf-stack-viewport"
            style={{
              minHeight: expanded ? undefined : 176 + Math.min(pendingQueue.length - 1, 2) * 13,
              display: expanded ? 'flex' : 'block',
              flexDirection: 'column',
              gap: expanded ? 10 : 0,
            }}
          >
            <AnimatePresence initial={false} mode="popLayout">
              {visibleCards.map((task, idx) => {
                const isTop = idx === 0;
                const isInteractive = expanded || isTop;
                const IconComp = task.icon;
                const isDeferred = deferredIds.includes(task.id);

                return (
                  <motion.article
                    key={task.id}
                    layout
                    initial={{ opacity: 0, y: -14, scale: 0.94 }}
                    animate={
                      expanded
                        ? { opacity: 1, y: 0, scale: 1 }
                        : {
                            opacity: 1 - idx * 0.24,
                            y: idx * 13,
                            scale: 1 - idx * 0.045,
                          }
                    }
                    exit={{
                      opacity: 0,
                      x: 90,
                      scale: 0.9,
                      transition: { duration: 0.24 },
                    }}
                    transition={{ type: 'spring', stiffness: 340, damping: 28 }}
                    style={
                      expanded
                        ? { position: 'relative', zIndex: 20 - idx }
                        : {
                            position: isTop ? 'relative' : 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            zIndex: 30 - idx * 5,
                            pointerEvents: isInteractive ? 'auto' : 'none',
                          }
                    }
                    className={`mf-notif-card-outer ${isTop ? 'mf-notif-card-outer--top' : ''}`}
                  >
                    <div className="mf-notif-card-inner">
                      <div className="mf-notif-top">
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11 }}>
                          <div className="mf-vision-icon-orb" style={{ width: 38, height: 38 }}>
                            <IconComp size={18} />
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                              <span className="mf-notif-cat">{task.category}</span>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  fontSize: 11,
                                  color: '#F3E5AB',
                                  fontWeight: 600,
                                }}
                              >
                                <Flame size={12} color="#D4AF37" />
                                {task.streakLabel}
                              </span>
                            </div>
                            <h3 className="mf-notif-title">{task.title}</h3>
                            <p className="mf-notif-sub">{task.subtitle}</p>
                          </div>
                        </div>

                        <span className="mf-notif-points">{task.pointsLabel}</span>
                      </div>

                      {isInteractive && (
                        <div className="mf-notif-actions">
                          <span style={{ fontSize: 11.5, color: '#8E9BAE', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Clock size={12} color="#D4AF37" />
                            {isDeferred ? 'เลื่อนมาท้ายคิว · รอลงมือ' : task.dueText}
                          </span>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                            {pendingQueue.length > 1 && (
                              <motion.button
                                id={`btn-discipline-later-${task.id}`}
                                type="button"
                                whileTap={{ scale: 0.94 }}
                                onClick={() => onRemindLater(task)}
                                className="mf-later-btn"
                              >
                                <Clock size={13} />
                                <span>เตือนภายหลัง</span>
                              </motion.button>
                            )}

                            <motion.button
                              id={`btn-discipline-done-${task.id}`}
                              type="button"
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => onCompleteTask(task)}
                              className="mf-done-btn"
                            >
                              <Check size={14} strokeWidth={2.6} />
                              <span>ทำสำเร็จ</span>
                            </motion.button>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.section>
  );
};

export default DisciplineNotificationStack;
