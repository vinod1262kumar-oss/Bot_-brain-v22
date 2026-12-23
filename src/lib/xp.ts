/**
 * Shared Bot_ brain 20-Level XP & Verified Study-Time Progression definitions.
 * Both cumulative XP AND cumulative server-verified study time must be met
 * to advance to the next level. Level 20 is the maximum level for this release;
 * XP and study time continue recording permanently without resetting.
 */

export const MAX_LEVEL = 20 as const;

export const XP_REWARDS = {
  tutor_question: 10,
  study_material_session: 15,
  topic_complete: 25,
  practice_quiz: 30,
  quiz_high_score_bonus: 20,
  daily_challenge: 40,
  weekly_goal: 100,
} as const;

export const WEEKLY_GOAL_TARGET = 5;

export type XpActionType = keyof typeof XP_REWARDS;

export const XP_ACTION_LABELS: Record<XpActionType, string> = {
  tutor_question: 'AI Tutor Question',
  study_material_session: 'AI-Assisted Study Session',
  topic_complete: 'Completed Learning Topic',
  practice_quiz: 'Practice Quiz Completed',
  quiz_high_score_bonus: 'Quiz High-Score Bonus (80%+)',
  daily_challenge: 'Daily Learning Challenge',
  weekly_goal: 'Weekly Learning Goal',
};

export interface LevelThresholdEntry {
  level: number;
  xpRequired: number;
  stepXp: number;
  studyMinutesRequired: number;
  studySecondsRequired: number;
  studyLabel: string;
}

const RAW_LEVEL_THRESHOLDS: Array<{level: number; xpRequired: number; studyMinutesRequired: number}> = [
  {level: 1, xpRequired: 0, studyMinutesRequired: 0},
  {level: 2, xpRequired: 100, studyMinutesRequired: 10},
  {level: 3, xpRequired: 250, studyMinutesRequired: 25},
  {level: 4, xpRequired: 450, studyMinutesRequired: 45},
  {level: 5, xpRequired: 700, studyMinutesRequired: 75},
  {level: 6, xpRequired: 1050, studyMinutesRequired: 120},
  {level: 7, xpRequired: 1500, studyMinutesRequired: 180},
  {level: 8, xpRequired: 2050, studyMinutesRequired: 255},
  {level: 9, xpRequired: 2750, studyMinutesRequired: 345},
  {level: 10, xpRequired: 3600, studyMinutesRequired: 450},
  {level: 11, xpRequired: 4650, studyMinutesRequired: 570},
  {level: 12, xpRequired: 5900, studyMinutesRequired: 720},
  {level: 13, xpRequired: 7400, studyMinutesRequired: 900},
  {level: 14, xpRequired: 9200, studyMinutesRequired: 1110},
  {level: 15, xpRequired: 11350, studyMinutesRequired: 1350},
  {level: 16, xpRequired: 13900, studyMinutesRequired: 1620},
  {level: 17, xpRequired: 16900, studyMinutesRequired: 1920},
  {level: 18, xpRequired: 20400, studyMinutesRequired: 2280},
  {level: 19, xpRequired: 24500, studyMinutesRequired: 2700},
  {level: 20, xpRequired: 29300, studyMinutesRequired: 3240},
];

export function formatStudyDuration(rawSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(rawSeconds) ? rawSeconds : 0));
  if (safeSeconds === 0) return '0m';
  const totalMinutes = Math.floor(safeSeconds / 60);
  if (totalMinutes === 0) return `${safeSeconds}s`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export const LEVEL_PROGRESSION_TABLE: LevelThresholdEntry[] = RAW_LEVEL_THRESHOLDS.map(
  (row, idx) => {
    const prevXp = idx > 0 ? RAW_LEVEL_THRESHOLDS[idx - 1].xpRequired : 0;
    const studySecondsRequired = row.studyMinutesRequired * 60;
    return {
      level: row.level,
      xpRequired: row.xpRequired,
      stepXp: row.xpRequired - prevXp,
      studyMinutesRequired: row.studyMinutesRequired,
      studySecondsRequired,
      studyLabel: formatStudyDuration(studySecondsRequired),
    };
  },
);

export interface LevelProgress {
  level: number;
  maxLevel: number;
  isMaxLevel: boolean;
  nextLevel: number | null;
  totalXp: number;
  currentLevelThreshold: number;
  nextLevelThreshold: number;
  xpIntoLevel: number;
  xpNeededForNextLevel: number;
  xpRemaining: number;
  xpProgressPercent: number;
  totalStudySeconds: number;
  currentLevelStudySeconds: number;
  nextLevelStudySeconds: number;
  studySecondsIntoLevel: number;
  studySecondsNeededForNextLevel: number;
  studySecondsRemaining: number;
  studyProgressPercent: number;
  progressPercent: number;
}

export function getXpForLevel(level: number): number {
  const clamped = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)));
  return LEVEL_PROGRESSION_TABLE[clamped - 1].xpRequired;
}

export function getStudySecondsForLevel(level: number): number {
  const clamped = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)));
  return LEVEL_PROGRESSION_TABLE[clamped - 1].studySecondsRequired;
}

export function getLevelStepCost(level: number): number {
  const clamped = Math.min(MAX_LEVEL - 1, Math.max(1, Math.floor(level)));
  return LEVEL_PROGRESSION_TABLE[clamped].stepXp;
}

export function computeLevelProgress(rawXp: number, rawStudySeconds: number = 0): LevelProgress {
  const totalXp = Math.max(0, Math.floor(Number.isFinite(rawXp) ? rawXp : 0));
  const totalStudySeconds = Math.max(
    0,
    Math.floor(Number.isFinite(rawStudySeconds) ? rawStudySeconds : 0),
  );

  let level = 1;
  while (
    level < MAX_LEVEL &&
    totalXp >= LEVEL_PROGRESSION_TABLE[level].xpRequired &&
    totalStudySeconds >= LEVEL_PROGRESSION_TABLE[level].studySecondsRequired
  ) {
    level += 1;
  }

  const isMaxLevel = level >= MAX_LEVEL;
  const currentEntry = LEVEL_PROGRESSION_TABLE[level - 1];
  const nextEntry = isMaxLevel ? currentEntry : LEVEL_PROGRESSION_TABLE[level];

  const currentLevelThreshold = currentEntry.xpRequired;
  const nextLevelThreshold = nextEntry.xpRequired;
  const xpNeededForNextLevel = isMaxLevel
    ? 0
    : Math.max(1, nextLevelThreshold - currentLevelThreshold);
  const xpIntoLevel = isMaxLevel ? 0 : Math.max(0, totalXp - currentLevelThreshold);
  const xpRemaining = isMaxLevel ? 0 : Math.max(0, nextLevelThreshold - totalXp);
  const xpProgressPercent = isMaxLevel
    ? 100
    : Math.min(100, Math.max(0, Math.round((xpIntoLevel / xpNeededForNextLevel) * 100)));

  const currentLevelStudySeconds = currentEntry.studySecondsRequired;
  const nextLevelStudySeconds = nextEntry.studySecondsRequired;
  const studySecondsNeededForNextLevel = isMaxLevel
    ? 0
    : Math.max(1, nextLevelStudySeconds - currentLevelStudySeconds);
  const studySecondsIntoLevel = isMaxLevel
    ? 0
    : Math.max(0, totalStudySeconds - currentLevelStudySeconds);
  const studySecondsRemaining = isMaxLevel
    ? 0
    : Math.max(0, nextLevelStudySeconds - totalStudySeconds);
  const studyProgressPercent = isMaxLevel
    ? 100
    : Math.min(
        100,
        Math.max(0, Math.round((studySecondsIntoLevel / studySecondsNeededForNextLevel) * 100)),
      );

  const rawCombined = Math.round((xpProgressPercent + studyProgressPercent) / 2);
  const progressPercent = isMaxLevel
    ? 100
    : xpRemaining > 0 || studySecondsRemaining > 0
      ? Math.min(99, rawCombined)
      : 100;

  return {
    level,
    maxLevel: MAX_LEVEL,
    isMaxLevel,
    nextLevel: isMaxLevel ? null : level + 1,
    totalXp,
    currentLevelThreshold,
    nextLevelThreshold,
    xpIntoLevel,
    xpNeededForNextLevel,
    xpRemaining,
    xpProgressPercent,
    totalStudySeconds,
    currentLevelStudySeconds,
    nextLevelStudySeconds,
    studySecondsIntoLevel,
    studySecondsNeededForNextLevel,
    studySecondsRemaining,
    studyProgressPercent,
    progressPercent,
  };
}

export const LEVEL_TABLE_PREVIEW = LEVEL_PROGRESSION_TABLE.map((row) => ({
  level: row.level,
  xpRequired: row.xpRequired,
  stepXp: row.stepXp,
  studySecondsRequired: row.studySecondsRequired,
  studyMinutesRequired: row.studyMinutesRequired,
  studyLabel: row.studyLabel,
}));

export interface XpTransaction {
  id: string;
  eventKey: string;
  type: XpActionType;
  label: string;
  detail: string;
  subject: string;
  xpAwarded: number;
  totalXpAfter: number;
  levelAfter: number;
  dateKey: string;
  createdAt: string;
}

export interface QuizQuestionPublic {
  id: string;
  prompt: string;
  options: string[];
}

export interface GradedQuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface ActiveQuizPublic {
  quizId: string;
  kind: 'practice_quiz' | 'daily_challenge';
  subject: string;
  topic: string;
  title: string;
  dateKey: string;
  questions: QuizQuestionPublic[];
  submitted: boolean;
  scorePercent?: number;
  correctCount?: number;
  totalQuestions?: number;
  gradedQuestions?: GradedQuizQuestion[];
  xpAwarded?: number;
  bonusXpAwarded?: number;
}

export interface XpSummaryResponse {
  totalXp: number;
  totalStudySeconds?: number;
  coins?: number;
  selectedHeroId?: string;
  levelInfo: LevelProgress;
  transactions: XpTransaction[];
  completedTopics: Array<{key: string; subject: string; topic: string; completedAt: string}>;
  weeklyProgress: {
    weekKey: string;
    completedCount: number;
    targetCount: number;
    claimed: boolean;
    eligible: boolean;
  };
  dailyChallengeStatus: {
    dateKey: string;
    completed: boolean;
    scorePercent: number | null;
  };
  xpRewards: typeof XP_REWARDS;
}

export interface LevelUpPayload {
  previousLevel: number;
  newLevel: number;
  totalXp: number;
  totalStudySeconds?: number;
  xpAwarded: number;
  reason: string;
}
