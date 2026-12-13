import React, { useCallback, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronRight, Crown, Flame, TrendingUp } from 'lucide-react';
import './manifest.css';
import {
  DEFAULT_AFFIRMATIONS,
  DEFAULT_DISCIPLINE_TASKS,
  DEFAULT_MOOD_OPTIONS,
  DEFAULT_VISION_CARDS,
} from './manifestData';
import ManifestHeroCard from './ManifestHeroCard';
import VisionShuffleDeck from './VisionShuffleDeck';
import MoodPicker from './MoodPicker';
import DisciplineNotificationStack from './DisciplineNotificationStack';
import LifeAreaProgress from './LifeAreaProgress';
import type {
  DisciplineTaskItem,
  LifeAreaDimension,
  ManifestLifeViewProps,
  ManifestPersistedState,
  MoodOption,
} from './types';

function localTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Step 4 & 5: Complete Manifest-First Life View
 * Orchestrates ManifestHeroCard (+ Globe), VisionShuffleDeck, MoodPicker,
 * DisciplineNotificationStack, and 3-Dimension LifeAreaProgress with full Framer Motion choreography.
 */
export const ManifestLifeView: React.FC<ManifestLifeViewProps> = ({
  persistedState,
  onPersistState,
  realSummary,
  onSwitchSubTab,
}) => {
  const todayKey = useMemo(() => localTodayKey(), []);

  const [moodId, setMoodId] = useState<string>(() => persistedState?.moodId || 'confident');
  const [affirmationIndex, setAffirmationIndex] = useState<number>(
    () => persistedState?.affirmationIndex ?? 0,
  );
  const [intentLocked, setIntentLocked] = useState<boolean>(
    () => persistedState?.intentLockedDate === todayKey,
  );
  const [completedIds, setCompletedIds] = useState<string[]>(() =>
    persistedState?.completedDisciplineDate === todayKey
      ? persistedState?.completedDisciplineIds || []
      : [],
  );
  const [deferredIds, setDeferredIds] = useState<string[]>(() =>
    persistedState?.completedDisciplineDate === todayKey
      ? persistedState?.deferredDisciplineIds || []
      : [],
  );

  const syncPersist = useCallback(
    (patch: Partial<ManifestPersistedState>) => {
      if (!onPersistState) return;
      onPersistState({
        moodId,
        affirmationIndex,
        intentLockedDate: intentLocked ? todayKey : '',
        completedDisciplineDate: todayKey,
        completedDisciplineIds: completedIds,
        deferredDisciplineIds: deferredIds,
        ...patch,
      });
    },
    [onPersistState, moodId, affirmationIndex, intentLocked, todayKey, completedIds, deferredIds],
  );

  const selectedMood = useMemo(
    () => DEFAULT_MOOD_OPTIONS.find((m) => m.id === moodId) || DEFAULT_MOOD_OPTIONS[0],
    [moodId],
  );

  // Dynamic Executive Confidence Score (0-100)
  const confidenceScore = useMemo(() => {
    const base = 76;
    const moodBoost = selectedMood?.boost ?? 4;
    const intentBoost = intentLocked ? 5 : 0;
    const disciplineBoost = DEFAULT_DISCIPLINE_TASKS.filter((t) =>
      completedIds.includes(t.id),
    ).reduce((acc, t) => acc + t.confidenceBoost, 0);
    const realMomentumBoost = Math.min(4, realSummary.doneTodayCount + realSummary.habitsDoneToday);
    return Math.min(100, base + moodBoost + intentBoost + disciplineBoost + realMomentumBoost);
  }, [selectedMood, intentLocked, completedIds, realSummary]);

  // 3 Primary Executive Life Dimensions
  const lifeAreas: LifeAreaDimension[] = useMemo(() => {
    const presenceDone =
      (completedIds.includes('disc-presence') ? 7 : 0) +
      (completedIds.includes('disc-authority') ? 8 : 0) +
      (intentLocked ? 4 : 0);
    const capitalDone =
      (completedIds.includes('disc-capital') ? 9 : 0) +
      Math.min(8, realSummary.doneTodayCount * 3);
    const vitalityDone =
      (completedIds.includes('disc-vitality') ? 9 : 0) +
      (realSummary.habitsTotal > 0
        ? Math.round((realSummary.habitsDoneToday / realSummary.habitsTotal) * 10)
        : 4);

    return [
      {
        id: 'presence',
        code: 'PRESENCE',
        title: 'ภาพลักษณ์ & อำนาจนำ',
        subtitle: 'บุคลิกภาพ น้ำเสียง และความน่าเชื่อถือระดับผู้บริหาร',
        score: Math.min(100, 81 + presenceDone),
        statusLabel: presenceDone >= 10 ? 'Dominant' : 'Elevated',
        metricDetail: `วินัยภาพลักษณ์สำเร็จ ${
          (completedIds.includes('disc-presence') ? 1 : 0) +
          (completedIds.includes('disc-authority') ? 1 : 0)
        }/2 รายการวันนี้`,
        icon: Crown,
      },
      {
        id: 'capital',
        code: 'CAPITAL',
        title: 'ความมั่งคั่ง & กระแสทุน',
        subtitle: 'การควบคุมพอร์ต สภาพคล่อง และการตัดสินใจทางการเงิน',
        score: Math.min(100, 83 + capitalDone),
        statusLabel: 'Compounding',
        metricDetail: `งานสำเร็จวันนี้ ${realSummary.doneTodayCount} · เป้าหมายสะสม ${realSummary.goalsCount} เป้า`,
        icon: TrendingUp,
      },
      {
        id: 'vitality',
        code: 'VITALITY',
        title: 'พลังงาน & วินัยระดับสูง',
        subtitle: 'ความฟิตของร่างกาย สมาธิโฟกัส และความสม่ำเสมอรายวัน',
        score: Math.min(100, 79 + vitalityDone),
        statusLabel: realSummary.bestStreak >= 7 ? `Streak ${realSummary.bestStreak}d` : 'Active',
        metricDetail: `กิจวัตรวันนี้ ${realSummary.habitsDoneToday}/${realSummary.habitsTotal} · สถิติต่อเนื่องสูงสุด ${Math.max(14, realSummary.bestStreak)} วัน`,
        icon: Flame,
      },
    ];
  }, [completedIds, intentLocked, realSummary]);

  const handleToggleIntent = () => {
    const next = !intentLocked;
    setIntentLocked(next);
    syncPersist({ intentLockedDate: next ? todayKey : '' });
  };

  const handleCycleAffirmation = () => {
    const nextIdx = (affirmationIndex + 1) % DEFAULT_AFFIRMATIONS.length;
    setAffirmationIndex(nextIdx);
    syncPersist({ affirmationIndex: nextIdx });
  };

  const handleSelectMood = (mood: MoodOption) => {
    setMoodId(mood.id);
    syncPersist({ moodId: mood.id });
  };

  const handleCompleteDiscipline = (task: DisciplineTaskItem) => {
    if (completedIds.includes(task.id)) return;
    const nextCompleted = [...completedIds, task.id];
    const nextDeferred = deferredIds.filter((id) => id !== task.id);
    setCompletedIds(nextCompleted);
    setDeferredIds(nextDeferred);
    syncPersist({
      completedDisciplineDate: todayKey,
      completedDisciplineIds: nextCompleted,
      deferredDisciplineIds: nextDeferred,
    });
  };

  const handleRemindLater = (task: DisciplineTaskItem) => {
    const nextDeferred = [...deferredIds.filter((id) => id !== task.id), task.id];
    setDeferredIds(nextDeferred);
    syncPersist({
      completedDisciplineDate: todayKey,
      deferredDisciplineIds: nextDeferred,
    });
  };

  const handleResetDiscipline = () => {
    setCompletedIds([]);
    setDeferredIds([]);
    syncPersist({
      completedDisciplineDate: todayKey,
      completedDisciplineIds: [],
      deferredDisciplineIds: [],
    });
  };

  return (
    <div className="mf-stage" id="manifest-life-stage">
      {/* 1. ManifestHeroCard + Interactive Cobe Globe */}
      <ManifestHeroCard
        confidenceScore={confidenceScore}
        affirmations={DEFAULT_AFFIRMATIONS}
        affirmationIndex={affirmationIndex}
        onCycleAffirmation={handleCycleAffirmation}
        intentLocked={intentLocked}
        onToggleIntent={handleToggleIntent}
        streakDays={Math.max(14, realSummary.bestStreak)}
      />

      {/* 2. Vision / Affirmation Card Shuffle Deck */}
      <VisionShuffleDeck cards={DEFAULT_VISION_CARDS} />

      {/* 3. Executive MoodPicker */}
      <MoodPicker
        options={DEFAULT_MOOD_OPTIONS}
        selectedMoodId={moodId}
        onSelectMood={handleSelectMood}
      />

      {/* 4. Daily Discipline Notification Stack */}
      <DisciplineNotificationStack
        tasks={DEFAULT_DISCIPLINE_TASKS}
        completedIds={completedIds}
        deferredIds={deferredIds}
        onCompleteTask={handleCompleteDiscipline}
        onRemindLater={handleRemindLater}
        onResetCycle={handleResetDiscipline}
      />

      {/* 5. Life Area Progress (3 Core Dimensions) */}
      <LifeAreaProgress areas={lifeAreas} />

      {/* Quick Bridge to Detailed Tasks / Habits / Goals */}
      {onSwitchSubTab && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 8,
          }}
        >
          <button
            id="btn-bridge-tasks"
            type="button"
            onClick={() => onSwitchSubTab('tasks')}
            className="mf-ghost-btn"
            style={{ width: '100%', justifyContent: 'space-between', padding: '0 11px' }}
          >
            <span>งาน ({realSummary.todoCount})</span>
            <ChevronRight size={13} />
          </button>
          <button
            id="btn-bridge-habits"
            type="button"
            onClick={() => onSwitchSubTab('habits')}
            className="mf-ghost-btn"
            style={{ width: '100%', justifyContent: 'space-between', padding: '0 11px' }}
          >
            <span>กิจวัตร ({realSummary.habitsTotal})</span>
            <ChevronRight size={13} />
          </button>
          <button
            id="btn-bridge-goals"
            type="button"
            onClick={() => onSwitchSubTab('goals')}
            className="mf-ghost-btn"
            style={{ width: '100%', justifyContent: 'space-between', padding: '0 11px' }}
          >
            <span>เป้าหมาย ({realSummary.goalsCount})</span>
            <ChevronRight size={13} />
          </button>
        </motion.div>
      )}
    </div>
  );
};

export default ManifestLifeView;
