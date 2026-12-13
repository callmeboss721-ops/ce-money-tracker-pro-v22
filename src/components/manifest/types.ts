import type { LucideIcon } from 'lucide-react';

export type HeroSkinStyle = 'navy' | 'azure' | 'crypto' | 'classic';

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

export interface ManifestMomentumSummary {
  todoCount: number;
  doneTodayCount: number;
  urgentCount: number;
  habitsDoneToday: number;
  habitsTotal: number;
  bestStreak: number;
  goalsCount: number;
  pendingBillsFormatted: string;
  onOpenSync?: () => void;
}

export interface ManifestGlobeProps {
  size?: number;
  isLocked?: boolean;
  lightSurface?: boolean;
  hubs?: FinancialHubMarker[];
  className?: string;
}

export interface ManifestHeroCardProps {
  heroStyle?: HeroSkinStyle;
  isDarkTheme?: boolean;
  confidenceScore: number;
  affirmations: string[];
  affirmationIndex: number;
  onCycleAffirmation: () => void;
  intentLocked: boolean;
  onToggleIntent: () => void;
  momentum: ManifestMomentumSummary;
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

export interface ManifestLifeViewProps {
  persistedState?: ManifestPersistedState;
  onPersistState?: (next: ManifestPersistedState) => void;
  realSummary: ManifestMomentumSummary;
  onSwitchSubTab?: (tab: 'tasks' | 'habits' | 'goals') => void;
}
