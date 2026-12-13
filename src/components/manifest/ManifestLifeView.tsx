import React, { useCallback, useMemo, useState } from 'react';
import { Crown, Flame, TrendingUp } from 'lucide-react';
import './manifest.css';
import {
  DEFAULT_AFFIRMATIONS,
  DEFAULT_DISCIPLINE_TASKS,
  DEFAULT_MOOD_OPTIONS,
  DEFAULT_VISION_CARDS,
} from './manifestData';
import VisionShuffleDeck from './VisionShuffleDeck';
import MoodPicker from './MoodPicker';
import DisciplineNotificationStack from './DisciplineNotificationStack';
import LifeAreaProgress from './LifeAreaProgress';
import type {
  DisciplineTaskItem,
  LifeAreaDimension,
  ManifestMomentumSummary,
  ManifestPersistedState,
  MoodOption,
} from './types';

function localTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface UseManifestControllerArgs {
  persistedState?: ManifestPersistedState;
  onPersistState?: (next: ManifestPersistedState) => void;
  realSummary: ManifestMomentumSummary;
}

export function useManifestController({
  persistedState,
  onPersistState,
  realSummary,
}: UseManifestControllerArgs) {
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
        statusLabel: presenceDone >= 10 ? 'โดดเด่น' : 'พร้อมลุย',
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
        statusLabel: 'เติบโตต่อเนื่อง',
        metricDetail: `งานสำเร็จวันนี้ ${realSummary.doneTodayCount} · เป้าหมายสะสม ${realSummary.goalsCount} เป้า`,
        icon: TrendingUp,
      },
      {
        id: 'vitality',
        code: 'VITALITY',
        title: 'พลังงาน & วินัยระดับสูง',
        subtitle: 'ความฟิตของร่างกาย สมาธิโฟกัส และความสม่ำเสมอรายวัน',
        score: Math.min(100, 79 + vitalityDone),
        statusLabel: realSummary.bestStreak >= 7 ? `ต่อเนื่อง ${realSummary.bestStreak} วัน` : 'สม่ำเสมอ',
        metricDetail: `กิจวัตรวันนี้ ${realSummary.habitsDoneToday}/${realSummary.habitsTotal} · สถิติสูงสุด ${Math.max(14, realSummary.bestStreak)} วัน`,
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

  const nextDisciplineTask = useMemo(
    () => DEFAULT_DISCIPLINE_TASKS.find((t) => !completedIds.includes(t.id)) || null,
    [completedIds],
  );

  return {
    moodId,
    selectedMood,
    affirmations: DEFAULT_AFFIRMATIONS,
    affirmationIndex,
    intentLocked,
    completedIds,
    deferredIds,
    confidenceScore,
    lifeAreas,
    nextDisciplineTask,
    totalDisciplineCount: DEFAULT_DISCIPLINE_TASKS.length,
    handleToggleIntent,
    handleCycleAffirmation,
    handleSelectMood,
    handleCompleteDiscipline,
    handleRemindLater,
    handleResetDiscipline,
  };
}

export interface ManifestDeckAndStackProps {
  controller: ReturnType<typeof useManifestController>;
}

export const ManifestLifeView: React.FC<ManifestDeckAndStackProps> = ({ controller }) => {
  return (
    <div className="mf-stage" id="manifest-life-stage">
      <VisionShuffleDeck cards={DEFAULT_VISION_CARDS} />

      <MoodPicker
        options={DEFAULT_MOOD_OPTIONS}
        selectedMoodId={controller.moodId}
        onSelectMood={controller.handleSelectMood}
      />

      <DisciplineNotificationStack
        tasks={DEFAULT_DISCIPLINE_TASKS}
        completedIds={controller.completedIds}
        deferredIds={controller.deferredIds}
        onCompleteTask={controller.handleCompleteDiscipline}
        onRemindLater={controller.handleRemindLater}
        onResetCycle={controller.handleResetDiscipline}
      />

      <LifeAreaProgress areas={controller.lifeAreas} />
    </div>
  );
};

export default ManifestLifeView;
