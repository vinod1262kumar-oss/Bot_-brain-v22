export type LearningStyle = 'simple' | 'step_by_step' | 'visual' | 'practice';

export type AppRoute =
  | 'dashboard'
  | 'tutor'
  | 'visual'
  | 'challenges'
  | 'analytics'
  | 'achievements'
  | 'materials'
  | 'history'
  | 'characters'
  | 'evolution'
  | 'arena'
  | 'royale'
  | 'shop'
  | 'profile';

export type ActivityType =
  | 'tutor_question'
  | 'material_upload'
  | 'onboarding_complete'
  | 'profile_update'
  | 'visual_explore'
  | 'practice_quiz'
  | 'daily_challenge'
  | 'topic_complete'
  | 'weekly_goal';

export interface CookieConsentState {
  essential: true;
  analytics: boolean;
  preferences: boolean;
  updatedAt: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  age: number;
  classLevel: string;
  learningStyle: LearningStyle;
  preferredSubjects: string[];
  onboardingComplete: boolean;
  privacyAccepted: boolean;
  cookieConsent: CookieConsentState;
  totalXp: number;
  coins: number;
  streakDays: number;
  longestStreak: number;
  lastActiveDate: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ConversationRecord {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  topic: string;
  materialId: string;
  materialName: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface TutorMessageRecord {
  id: string;
  ownerId: string;
  role: 'user' | 'assistant';
  content: string;
  subject: string;
  materialName: string;
  createdAt: unknown;
}

export interface StudyMaterialRecord {
  id: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  subject: string;
  storageExt: string;
  previewText: string;
  status: 'ready' | 'error';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ActivityEventRecord {
  id: string;
  ownerId: string;
  type: ActivityType;
  title: string;
  subject: string;
  topic: string;
  dateKey: string;
  xpEarned: number;
  coinsEarned: number;
  referenceId: string;
  createdAt: unknown;
}

export interface VisualHowStep {
  step: string;
  detail: string;
}

export interface VisualDiagramNode {
  label: string;
  detail: string;
  iconKey: string;
}

export type VisualSceneTheme =
  | 'space'
  | 'nature'
  | 'physics'
  | 'biology'
  | 'chemistry'
  | 'earth'
  | 'tech'
  | 'math'
  | 'history'
  | 'general';

export interface VisualExplorationCard {
  title: string;
  summary: string;
  sceneTheme?: VisualSceneTheme;
  keyTakeaway?: string;
  howItWorks: VisualHowStep[];
  whyInteresting: string[];
  diagramNodes: VisualDiagramNode[];
  curiosityQuestion: string;
  curiosityAnswer: string;
}

// --- Function 6: Learning Challenges ---
export type ChallengeCategory = 'daily' | 'weekly' | 'subject';
export type ChallengeDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface ChallengeItem {
  id: string;
  periodKey: string;
  category: ChallengeCategory;
  difficulty: ChallengeDifficulty;
  subject: string;
  title: string;
  description: string;
  objective: string;
  currentProgress: number;
  targetProgress: number;
  completed: boolean;
  claimed: boolean;
  xpReward: number;
  coinReward: number;
  expiresAt: string;
}

export interface ChallengeHistoryRecord {
  id: string;
  periodKey: string;
  category: ChallengeCategory;
  difficulty: ChallengeDifficulty;
  subject: string;
  title: string;
  status: 'completed' | 'expired';
  xpEarned: number;
  coinsEarned: number;
  recordedAt: string;
}

export interface ChallengesResponse {
  todayKey: string;
  weekKey: string;
  coins: number;
  totalXp: number;
  challenges: ChallengeItem[];
  completedHistory: ChallengeHistoryRecord[];
  expiredHistory: ChallengeHistoryRecord[];
  stats: {
    activeCount: number;
    claimableCount: number;
    completedCount: number;
  };
}

// --- Function 7: Learning Analytics ---
export interface SubjectAnalyticsRow {
  subject: string;
  questionsAttempted: number;
  correctAnswers: number;
  incorrectAnswers: number;
  accuracyPercent: number | null;
  topicsCompleted: number;
  xpEarned: number;
  activitiesCount: number;
}

export interface AnalyticsDayPoint {
  dateKey: string;
  label: string;
  xpEarned: number;
  activitiesCount: number;
  studyMinutes: number | null;
}

export interface TopicProgressRow {
  subject: string;
  topic: string;
  completedAt: string;
}

export interface TopicNeedPracticeRow {
  subject: string;
  topic: string;
  accuracyPercent: number;
  correctCount: number;
  totalCount: number;
}

export interface AnalyticsSummaryResponse {
  hasAnyActivity: boolean;
  hasQuizData: boolean;
  hasReliableTimeData: boolean;
  totalLearningSeconds: number;
  totalLearningMinutes: number | null;
  studySessionsCount: number;
  questionsAttempted: number;
  correctAnswers: number;
  incorrectAnswers: number;
  quizAccuracyPercent: number | null;
  quizzesCompleted: number;
  topicsCompletedCount: number;
  challengesCompletedCount: number;
  totalXp: number;
  coins: number;
  levelInfo: {
    level: number;
    totalXp: number;
    currentLevelThreshold: number;
    nextLevelThreshold: number;
    xpIntoLevel: number;
    xpNeededForNextLevel: number;
    xpRemaining: number;
    progressPercent: number;
  };
  streakInfo: {
    currentStreakDays: number;
    longestStreakDays: number;
    activeDaysLast30: number;
    lastActiveDate: string | null;
  };
  consistencyPercent: number | null;
  subjectPerformance: SubjectAnalyticsRow[];
  topicProgress: TopicProgressRow[];
  topicsNeedingPractice: TopicNeedPracticeRow[];
  weeklyActivity: AnalyticsDayPoint[];
  monthlyActivity: AnalyticsDayPoint[];
  xpOverTime: Array<{dateKey: string; label: string; cumulativeXp: number; dailyXp: number}>;
  comparison: {
    hasPreviousPeriodData: boolean;
    thisWeekXp: number;
    lastWeekXp: number;
    xpDelta: number;
    thisWeekActivities: number;
    lastWeekActivities: number;
    activitiesDelta: number;
    thisWeekMinutes: number | null;
    lastWeekMinutes: number | null;
  };
}

// --- Functions 8 & 9: Character Collection & Evolution ---
export interface EvolutionHistoryRecord {
  id: string;
  heroId: string;
  heroName: string;
  fromStage: 1 | 2;
  toStage: 2 | 3;
  coinsSpent: number;
  evolvedAt: string;
}

export interface HeroRequirementCheck {
  label: string;
  current: number;
  required: number;
  met: boolean;
}

export interface HeroServerState {
  id: string;
  hp: 200;
  unlocked: boolean;
  unlockChecks: HeroRequirementCheck[];
  stage: 1 | 2 | 3;
  selected: boolean;
  nextEvolution: {
    targetStage: 2 | 3;
    label: string;
    coinCost: number;
    minLevel: number;
    minChallengesCompleted: number;
    canEvolve: boolean;
    missingReasons: string[];
  } | null;
  evolutionHistory: EvolutionHistoryRecord[];
}

export interface CharactersResponse {
  selectedHeroId: string;
  coins: number;
  totalXp: number;
  totalStudySeconds?: number;
  level: number;
  maxLevel?: number;
  challengesCompletedCount: number;
  highScoreQuizzesCount: number;
  weeklyGoalsClaimedCount: number;
  unlockedCount: number;
  totalCount: number;
  futureSlotsCount?: number;
  totalCollectionSlots?: number;
  heroes: HeroServerState[];
  evolutionHistory: EvolutionHistoryRecord[];
  modelNote: string;
}


// --- Function 10: Fight Arena (3D Coliseum + Learning Superpower Combat) ---
export type ArenaGameMode = 'practice' | 'ranked' | 'training' | 'challenge';
export type ArenaQuestionDifficulty = 'Easy' | 'Medium' | 'Hard';
export type ArenaAbilityTier = 'basic' | 'advanced' | 'rare' | 'epic' | 'ultimate';
export type ArenaCameraPreset =
  | 'chase'
  | 'firstPerson'
  | 'front'
  | 'top'
  | 'side'
  | 'entrance'
  | 'ground'
  | 'intro';

export interface ArenaAbilitySlot {
  slotId: string;
  tier: ArenaAbilityTier;
  tierLabel: 'Basic' | 'Advanced' | 'Rare' | 'Epic' | 'Ultimate';
  name: string;
  hindiName: string;
  summary: string;
  damage: 10 | 20 | 30 | 40 | 50;
  cooldownMs: number;
  rangeMeters: number;
  maxUses: number | null;
  requiresUnlock: boolean;
  unlocked: boolean;
  usesUsed: number;
  cooldownRemainingMs: number;
  vfxKind: 'slash' | 'arrow' | 'flame' | 'water' | 'chakra' | 'gale' | 'lotus' | 'lightning';
  requiresQuestion?: boolean;
  isSuperpower?: boolean;
}

export interface ArenaAiOpponent {
  id: string;
  name: string;
  title: string;
  difficulty: 'Foundation' | 'Intermediate' | 'Advanced' | 'Master';
  minStudentLevel: number;
  hp: 200;
  accentHex: string;
  arenaXpWinBonus: number;
  coinWinBonus: number;
  description: string;
}

export interface ArenaLevelProgress {
  arenaLevel: number;
  title: string;
  arenaXp: number;
  currentThreshold: number;
  nextThreshold: number;
  xpRemaining: number;
  progressPercent: number;
  isMaxLevel: boolean;
}

export interface ArenaCombatEvent {
  id: string;
  atMs: number;
  actor: 'hero' | 'opponent' | 'system';
  label: string;
  damage: number;
  tier?: ArenaAbilityTier;
  note?: string;
}

export interface ArenaSuperpowerChallengePublic {
  challengeId: string;
  pendingAttackId?: string;
  slotId: string;
  tier: ArenaAbilityTier;
  abilityName: string;
  abilityHindiName: string;
  subject: string;
  difficulty: ArenaQuestionDifficulty;
  fromMaterialName: string | null;
  prompt: string;
  options: string[];
}

export interface ArenaChallengeOutcome {
  challengeId: string;
  pendingAttackId?: string;
  slotId: string;
  abilityName: string;
  isCorrect: boolean;
  unlocked: boolean;
  cancelled?: boolean;
  damageDealt?: number;
  hit?: boolean;
  recoveryCooldownMs?: number;
  correctIndex: number;
  explanation: string;
  arenaXpEarned: number;
}

export interface ArenaTurnLog {
  round: number;
  abilityName: string;
  abilityHindiName: string;
  questionPrompt: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  damageToOpponent: number;
  damageToHero: number;
  heroHpAfter: number;
  opponentHpAfter: number;
  arenaXpEarned: number;
}

export interface ArenaMatchPublic {
  matchId: string;
  mode: ArenaGameMode;
  heroId: string;
  heroName: string;
  heroStage: 1 | 2 | 3;
  heroMaxHp: 200;
  heroHp: number;
  opponentId: string;
  opponentName: string;
  opponentTitle: string;
  opponentMaxHp: 200;
  opponentHp: number;
  subject: string;
  difficulty: ArenaAiOpponent['difficulty'];
  questionDifficulty: ArenaQuestionDifficulty;
  materialId: string | null;
  materialName: string | null;
  durationSec: number;
  remainingSec: number;
  paused: boolean;
  status: 'active' | 'victory' | 'defeat' | 'draw' | 'completed';
  abilities: ArenaAbilitySlot[];
  pendingChallenge: ArenaSuperpowerChallengePublic | null;
  challengesAttempted: number;
  challengesSolved: number;
  combatLog: ArenaCombatEvent[];
  totalArenaXpEarned: number;
  rankedPointsDelta: number;
  coinsEarned: number;
  startedAt: string;
  completedAt?: string;
}

export interface ArenaBattleRecord {
  matchId: string;
  mode?: ArenaGameMode;
  heroId: string;
  heroName: string;
  heroStage: 1 | 2 | 3;
  opponentId: string;
  opponentName: string;
  subject: string;
  questionDifficulty?: ArenaQuestionDifficulty;
  outcome: 'victory' | 'defeat' | 'draw' | 'completed';
  correctCount: number;
  totalRounds: number;
  challengesSolved?: number;
  challengesAttempted?: number;
  arenaXpEarned: number;
  rankedPointsDelta?: number;
  coinsEarned: number;
  playedAt: string;
}

export interface ArenaLeaderboardRow {
  rank: number;
  callsign: string;
  selectedHeroId: string;
  arenaLevel: number;
  arenaTitle: string;
  arenaXp: number;
  rankedPoints: number;
  wins: number;
  losses: number;
  draws: number;
  battlesCount: number;
  isYou: boolean;
}

export interface ArenaStateResponse {
  selectedHeroId: string;
  arenaProgress: ArenaLevelProgress;
  coins: number;
  coinsEarnedToday: number;
  dailyCoinCap: number;
  rankedPoints: number;
  winsCount: number;
  lossesCount: number;
  drawsCount: number;
  battlesCount: number;
  opponents: ArenaAiOpponent[];
  activeMatch: ArenaMatchPublic | null;
  history: ArenaBattleRecord[];
  leaderboard: ArenaLeaderboardRow[];
  equippedArenaEffect: string | null;
  equippedHeroAura: string | null;
}

// --- Phase 5: Real Student-vs-Student Online PvP Multiplayer (strictly separated from AI Arena & Learning XP) ---
export interface ArenaPvpPlayerPublic {
  side: 'a' | 'b';
  callsign: string;
  heroId: string;
  heroName: string;
  heroStage: 1 | 2 | 3;
  studentLevel: number;
  hp: number;
  maxHp: 200;
  x: number;
  z: number;
  rotY: number;
  anim: 'idle' | 'walk' | 'run' | 'defend' | 'jump' | 'landing' | 'bow_aim' | 'intro' | 'attack_basic' | 'attack_super' | 'superpower_1' | 'superpower_2' | 'superpower_3' | 'hit' | 'victory' | 'defeat';
  defending: boolean;
  connected: boolean;
  answeringQuestion: boolean;
  pvpRating: number;
  pvpWins: number;
  pvpLosses: number;
  pvpDraws: number;
  challengesSolved: number;
  challengesAttempted: number;
}

export interface ArenaPvpMatchPublic {
  matchId: string;
  subject: string;
  questionDifficulty: ArenaQuestionDifficulty;
  durationSec: number;
  remainingSec: number;
  status: 'active' | 'finished';
  winnerSide: 'a' | 'b' | 'draw' | null;
  winReason: 'ko' | 'timeout' | 'forfeit' | 'disconnect' | null;
  yourSide: 'a' | 'b';
  you: ArenaPvpPlayerPublic;
  opponent: ArenaPvpPlayerPublic;
  abilities: ArenaAbilitySlot[];
  pendingChallenge: ArenaSuperpowerChallengePublic | null;
  pausedByQuestion: boolean;
  combatLog: ArenaCombatEvent[];
  yourRatingDelta: number;
  opponentDisconnectedSecLeft: number | null;
}

export interface ArenaPvpLeaderboardRow {
  rank: number;
  callsign: string;
  selectedHeroId: string;
  pvpRating: number;
  wins: number;
  losses: number;
  draws: number;
  matchesPlayed: number;
  isYou: boolean;
}

export interface ArenaPvpHistoryRecord {
  matchId: string;
  heroId: string;
  heroName: string;
  opponentCallsign: string;
  opponentHeroName: string;
  subject: string;
  outcome: 'victory' | 'defeat' | 'draw';
  reason: 'ko' | 'timeout' | 'forfeit' | 'disconnect';
  ratingDelta: number;
  challengesSolved: number;
  challengesAttempted: number;
  playedAt: string;
}

export interface ArenaPvpStatsPayload {
  pvpRating: number;
  wins: number;
  losses: number;
  draws: number;
  matchesPlayed: number;
  leaderboard: ArenaPvpLeaderboardRow[];
  history: ArenaPvpHistoryRecord[];
}

// --- Function 11: Lucky Royale (Predetermined Milestone Rewards) ---
export interface RoyaleRewardItem {
  id: string;
  tierNumber: number;
  name: string;
  categoryLabel: string;
  description: string;
  coinBonus: number;
  cosmeticItemId?: string;
  rarity: 'Rare' | 'Epic' | 'Legendary';
  accentHex: string;
  featured?: boolean;
}

export interface RoyaleClaimHistoryRecord {
  id: string;
  rewardId: string;
  tierNumber: number;
  name: string;
  categoryLabel: string;
  coinBonus: number;
  cosmeticItemId?: string;
  claimMode: '1-reward' | '5-reward';
  claimedAt: string;
}

export interface RoyaleStateResponse {
  coins: number;
  availableTokens: number;
  totalEarnedTokens: number;
  usedTokens: number;
  currentTierIndex: number;
  milestoneBreakdown: {
    fromChallenges: number;
    fromLearningActivities: number;
    fromArenaVictories: number;
  };
  featuredReward: typeof import('./phase3Catalog').ROYALE_FEATURED_REWARD;
  nextOnePreview: RoyaleRewardItem;
  nextFivePreview: RoyaleRewardItem[];
  upcomingTrack: Array<RoyaleRewardItem & {claimed: boolean}>;
  history: RoyaleClaimHistoryRecord[];
}

// --- Function 12: Virtual Shop ---
export type ShopCategory =
  | 'character_cosmetics'
  | 'profile_customisation'
  | 'arena_effects'
  | 'backgrounds_themes'
  | 'achievement_decorations'
  | 'learning_rewards';

export type CosmeticSlotKey =
  | 'heroAuraTheme'
  | 'profileFrame'
  | 'profileTitle'
  | 'arenaEffect'
  | 'dashboardTheme'
  | 'achievementFrame'
  | 'studyKeepsake';

export type EquippedCosmetics = Partial<Record<CosmeticSlotKey, string>>;

export interface ShopItemDefinition {
  id: string;
  name: string;
  category: ShopCategory;
  slot: CosmeticSlotKey;
  price: number;
  rarity: 'Rare' | 'Epic' | 'Legendary';
  accentHex: string;
  description: string;
  previewTag: string;
}

export interface ShopCoinTransactionRecord {
  id: string;
  eventKey: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}

export interface ShopStateResponse {
  coins: number;
  catalog: Array<ShopItemDefinition & {owned: boolean; equipped: boolean}>;
  ownedItemIds: string[];
  equippedCosmetics: EquippedCosmetics;
  transactions: ShopCoinTransactionRecord[];
}

// --- Function 13: Achievements & Rewards ---
export type AchievementCategory =
  | 'learning'
  | 'study_time'
  | 'challenges'
  | 'xp_levels'
  | 'character_collection'
  | 'character_evolution'
  | 'fight_arena'
  | 'consistency_streak';

export type AchievementMetricKey =
  | 'tutorAndMaterialCount'
  | 'quizzesCompletedCount'
  | 'topicsCompletedCount'
  | 'studyMinutes'
  | 'challengesCompletedCount'
  | 'weeklyGoalsClaimedCount'
  | 'studentLevel'
  | 'unlockedHeroesCount'
  | 'evolutionsCount'
  | 'ascendedHeroesCount'
  | 'arenaBattlesCount'
  | 'arenaWinsCount'
  | 'longestStreakDays';

export interface AchievementDefinition {
  id: string;
  category: AchievementCategory;
  title: string;
  description: string;
  requirementText: string;
  target: number;
  metricKey: AchievementMetricKey;
  coinReward: number;
  badgeLabel: string;
  iconKey: 'sparkles' | 'check' | 'book' | 'clock' | 'flame' | 'target' | 'trophy' | 'award' | 'star' | 'shield' | 'crown' | 'swords';
}

export interface AchievementStateRow extends AchievementDefinition {
  current: number;
  progressPercent: number;
  status: 'locked' | 'in_progress' | 'completed';
  claimed: boolean;
  claimedAt?: string;
}

export interface AchievementUnlockRecord {
  id: string;
  achievementId: string;
  title: string;
  category: AchievementCategory;
  coinsAwarded: number;
  badgeLabel: string;
  claimedAt: string;
}

export interface AchievementsStateResponse {
  coins: number;
  achievements: AchievementStateRow[];
  stats: {
    totalCount: number;
    completedCount: number;
    claimedCount: number;
    readyToClaimCount: number;
    totalCoinsFromAchievements: number;
  };
  history: AchievementUnlockRecord[];
  equippedAchievementFrame: string | null;
}


