import type { LucideIcon } from 'lucide-react';

export type ManifestIconKey =
  | 'crown'
  | 'shield'
  | 'zap'
  | 'compass'
  | 'target'
  | 'trending-up'
  | 'award'
  | 'sparkles'
  | 'flame';

export interface FinancialHubMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
  primary?: boolean;
}

export interface VisionCardItem {
  id: string;
  tag: string;
  title: string;
  quote: string;
  metric: string;
  badge: string;
  surfaceGradient: string;
  glowColor: string;
  icon: LucideIcon;
}

export interface MoodOption {
  id: string;
  label: string;
  en: string;
  boost: number;
  insight: string;
  icon: LucideIcon;
}

export interface DisciplineTaskItem {
  id: string;
  category: 'PRESENCE' | 'CAPITAL' | 'AUTHORITY' | 'VITALITY';
  title: string;
  subtitle: string;
  streakLabel: string;
  pointsLabel: string;
  confidenceBoost: number;
  dueText: string;
  icon: LucideIcon;
}

export interface LifeAreaDimension {
  id: 'presence' | 'capital' | 'vitality';
  code: string;
  title: string;
  subtitle: string;
  score: number;
  statusLabel: string;
  metricDetail: string;
  icon: LucideIcon;
}

export interface ManifestPersistedState {
  moodId?: string;
  affirmationIndex?: number;
  intentLockedDate?: string;
  completedDisciplineDate?: string;
  completedDisciplineIds?: string[];
  deferredDisciplineIds?: string[];
}

export interface ManifestGlobeProps {
  /** Square CSS pixel dimension of the globe canvas */
  size?: number;
  /** Accelerates orbital rotation & arc luminosity when Daily Intent is locked */
  isLocked?: boolean;
  /** Financial city beacons displayed on the globe */
  hubs?: FinancialHubMarker[];
  className?: string;
}

export interface ManifestHeroCardProps {
  confidenceScore: number;
  affirmations: string[];
  affirmationIndex: number;
  onCycleAffirmation: () => void;
  intentLocked: boolean;
  onToggleIntent: () => void;
  streakDays?: number;
}

export interface VisionShuffleDeckProps {
  cards: VisionCardItem[];
  defaultAutoPlay?: boolean;
  autoPlayIntervalMs?: number;
  onCardFocus?: (card: VisionCardItem) => void;
}

export interface MoodPickerProps {
  options: MoodOption[];
  selectedMoodId: string;
  onSelectMood: (mood: MoodOption) => void;
}

export interface DisciplineNotificationStackProps {
  tasks: DisciplineTaskItem[];
  completedIds: string[];
  deferredIds: string[];
  onCompleteTask: (task: DisciplineTaskItem) => void;
  onRemindLater: (task: DisciplineTaskItem) => void;
  onResetCycle: () => void;
}

export interface LifeAreaProgressProps {
  areas: LifeAreaDimension[];
}

export interface ManifestRealDataSummary {
  todoCount: number;
  doneTodayCount: number;
  habitsDoneToday: number;
  habitsTotal: number;
  bestStreak: number;
  goalsCount: number;
}

export interface ManifestLifeViewProps {
  persistedState?: ManifestPersistedState;
  onPersistState?: (next: ManifestPersistedState) => void;
  realSummary: ManifestRealDataSummary;
  onSwitchSubTab?: (tab: 'tasks' | 'habits' | 'goals') => void;
}
