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

export const DisciplineNotificationStack: React.FC<DisciplineNotificationStackProps> = ({
  tasks,
  completedIds,
  deferredIds,
  onCompleteTask,
  onRemindLater,
  onResetCycle,
}) => {
  const [expanded, setExpanded] = useState<boolean>(false);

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
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.08 }}
      className="mf-editorial-card"
      aria-label="การ์ดวินัยประจำวัน"
    >
      <div className="mf-sec-head" style={{ marginBottom: 12 }}>
        <div>
          <div className="mf-eyebrow">Daily Discipline Stack</div>
          <h2 className="mf-sec-title">
            วินัยประจำวัน ({doneCount}/{tasks.length})
          </h2>
        </div>

        {pendingQueue.length > 1 && (
          <button
            id="btn-discipline-toggle-fan"
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="btn-ghost"
            style={{ width: 'auto', minHeight: 34, padding: '0 10px', borderRadius: 10, fontSize: 12 }}
          >
            {expanded ? <Layers size={13} /> : <Maximize2 size={13} />}
            <span>{expanded ? 'ซ้อนการ์ด' : `กางทั้งหมด (${pendingQueue.length})`}</span>
          </button>
        )}
      </div>

      {pendingQueue.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          style={{
            padding: '18px 14px',
            borderRadius: 16,
            background: 'var(--bg-2)',
            border: '1px solid var(--line)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <div className="mf-icon-badge" style={{ width: 44, height: 44, borderRadius: 14 }}>
            <Crown size={22} />
          </div>
          <div>
            <h3 className="mf-notif-title">เก็บวินัยครบทุกข้อของวันนี้แล้ว</h3>
            <p className="mf-notif-sub">รักษามาตรฐานต่อเนื่องทุกวันเพื่อผลลัพธ์ระยะยาว</p>
          </div>
          <button
            id="btn-discipline-reset"
            type="button"
            onClick={onResetCycle}
            className="btn-ghost"
            style={{ width: 'auto', minHeight: 34, padding: '0 12px', borderRadius: 10, fontSize: 12 }}
          >
            <RotateCcw size={13} />
            <span>เริ่มรอบใหม่</span>
          </button>
        </motion.div>
      ) : (
        <div
          className="mf-stack-viewport"
          style={{
            minHeight: expanded ? undefined : 168 + Math.min(pendingQueue.length - 1, 2) * 11,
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
                  initial={{ opacity: 0, y: -12, scale: 0.95 }}
                  animate={
                    expanded
                      ? { opacity: 1, y: 0, scale: 1 }
                      : { opacity: 1 - idx * 0.25, y: idx * 11, scale: 1 - idx * 0.04 }
                  }
                  exit={{ opacity: 0, x: 80, scale: 0.92, transition: { duration: 0.22 } }}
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
                  className={`mf-notif-card ${isTop ? 'mf-notif-card--top' : ''}`}
                >
                  <div style={{ opacity: isInteractive ? 1 : 0 }}>
                    <div className="mf-sec-head" style={{ alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                        <div className="mf-icon-badge">
                          <IconComp size={17} />
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 3 }}>
                            <span className="mf-notif-cat">{task.category}</span>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                fontSize: 11,
                                color: 'var(--mf-gold-ink)',
                                fontWeight: 600,
                              }}
                            >
                              <Flame size={12} />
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
                      <div className="mf-notif-actions" style={{ marginTop: 10 }}>
                        <span style={{ fontSize: 11.5, color: 'var(--text-3)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Clock size={12} />
                          {isDeferred ? 'เลื่อนมาท้ายคิว' : task.dueText}
                        </span>

                        <div className="row" style={{ gap: 6 }}>
                          {pendingQueue.length > 1 && (
                            <button
                              id={`btn-discipline-later-${task.id}`}
                              type="button"
                              onClick={() => onRemindLater(task)}
                              className="btn-ghost"
                              style={{ width: 'auto', minHeight: 34, padding: '0 11px', borderRadius: 10, fontSize: 12 }}
                            >
                              <Clock size={13} />
                              <span>เตือนภายหลัง</span>
                            </button>
                          )}

                          <button
                            id={`btn-discipline-done-${task.id}`}
                            type="button"
                            onClick={() => onCompleteTask(task)}
                            className="btn-gold"
                            style={{ width: 'auto', minHeight: 34, padding: '0 13px', borderRadius: 10, fontSize: 12.5 }}
                          >
                            <Check size={14} strokeWidth={2.5} />
                            <span>ทำสำเร็จ</span>
                          </button>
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
    </motion.section>
  );
};

export default DisciplineNotificationStack;
