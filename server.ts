import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type {NextFunction, Request, Response} from 'express';
import multer from 'multer';
import {GoogleGenAI} from '@google/genai';
import {createRemoteJWKSet, jwtVerify} from 'jose';
import {createServer as createViteServer} from 'vite';
import {
  ACHIEVEMENT_CATALOG,
  ARENA_AI_OPPONENTS,
  ARENA_DAILY_COIN_CAP,
  ARENA_DAMAGE_TIERS,
  ARENA_FALLBACK_QUESTION_BANK,
  ARENA_MAX_RADIUS_METERS,
  ARENA_MODE_CONFIG,
  ARENA_WRONG_ANSWER_COOLDOWN_MS,
  ROYALE_FEATURED_REWARD,
  SHOP_CATALOG,
  SHOP_ITEM_BY_ID,
  buildHeroAbilitySlots,
  computeArenaProgress,
  getPredeterminedRoyaleItem,
} from './src/lib/phase3Catalog.ts';
import {attachArenaMultiplayer, buildPvpStatsPayload} from './server/arenaMultiplayer.ts';
import {
  ASSET_LIMITS,
  BUILTIN_HERO_MODEL_PATHS,
  atomicWriteFile,
  buildAssetManifestResponse,
  deleteCustomAsset,
  findCustomAssetById,
  getCustomAssetFilePath,
  getMimeTypeForFilename,
  isSafeAssetId,
  resolveStaticAssetFile,
  sanitizeRelativeSubpath,
  storeUploadedImage,
  storeUploadedModelBundle,
} from './server/assetPipeline.ts';
import {
  ArenaQuestionPreparationManager,
  buildQuestionHistoryEntry,
  hashNormalizedQuestion,
  hashRawQuestionPrompt,
  isQuestionDuplicateOrSimilar,
  normalizeQuestionPrompt,
  type ArenaQuestionHistoryItem,
  type GenerateQuestionContext,
  type GeneratedArenaQuestionBundle,
} from './server/arenaQuestionBuffer.ts';
import type {
  AchievementUnlockRecord,
  ArenaAbilityTier,
  ArenaBattleRecord,
  ArenaCombatEvent,
  ArenaGameMode,
  ArenaLeaderboardRow,
  ArenaQuestionDifficulty,
  ArenaTurnLog,
  CosmeticSlotKey,
  EquippedCosmetics,
  RoyaleClaimHistoryRecord,
} from './src/lib/types.ts';

import {redactSensitiveText} from './src/lib/errorTracker.ts';
import {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_KEYS,
  normalizeFeatureFlags,
  type FeatureFlagsMap,
} from './src/lib/featureFlags.ts';
import {
  ConcurrencyLimiter,
  SlidingWindowRateLimiter,
  computeWeakEtag,
  countQuarantinedFiles,
  quarantineBuffer,
  respondIfEtagMatches,
  sameOriginGuardMiddleware,
  scanUploadedBuffer,
  securityHeadersMiddleware,
  structuredRequestLogger,
} from './server/security.ts';

const PORT = Number(process.env.PORT || 3000);
const APP_ENV = String(process.env.APP_ENV || process.env.NODE_ENV || 'development').trim().toLowerCase();
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const DATA_BASE_DIR = process.env.BOT_BRAIN_DATA_DIR?.trim()
  ? path.resolve(process.env.BOT_BRAIN_DATA_DIR.trim())
  : path.resolve(process.cwd(), '.data');
const MATERIALS_BASE_DIR = path.join(DATA_BASE_DIR, 'materials');
const XP_BASE_DIR = path.join(DATA_BASE_DIR, 'xp');
const CONFIG_BASE_DIR = path.join(DATA_BASE_DIR, 'config');
const FEATURE_FLAGS_FILE = path.join(CONFIG_BASE_DIR, 'feature-flags.json');
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function parseEnvBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'false' || normalized === '0' || normalized === 'off' || normalized === 'no') {
    return false;
  }
  if (normalized === 'true' || normalized === '1' || normalized === 'on' || normalized === 'yes') {
    return true;
  }
  return fallback;
}

function getEnvDefaultFeatureFlags(): FeatureFlagsMap {
  return {
    arena: parseEnvBoolean(process.env.FLAG_ARENA_ENABLED, DEFAULT_FEATURE_FLAGS.arena),
    pvp: parseEnvBoolean(process.env.FLAG_PVP_ENABLED, DEFAULT_FEATURE_FLAGS.pvp),
    tutor: parseEnvBoolean(process.env.FLAG_TUTOR_ENABLED, DEFAULT_FEATURE_FLAGS.tutor),
    materials: parseEnvBoolean(process.env.FLAG_MATERIALS_ENABLED, DEFAULT_FEATURE_FLAGS.materials),
    shop: parseEnvBoolean(process.env.FLAG_SHOP_ENABLED, DEFAULT_FEATURE_FLAGS.shop),
    royale: parseEnvBoolean(process.env.FLAG_ROYALE_ENABLED, DEFAULT_FEATURE_FLAGS.royale),
    visualExplorer: parseEnvBoolean(
      process.env.FLAG_VISUAL_EXPLORER_ENABLED,
      DEFAULT_FEATURE_FLAGS.visualExplorer,
    ),
  };
}

function loadFeatureFlags(): FeatureFlagsMap {
  const base = getEnvDefaultFeatureFlags();
  try {
    if (!fs.existsSync(FEATURE_FLAGS_FILE)) return base;
    const raw = JSON.parse(fs.readFileSync(FEATURE_FLAGS_FILE, 'utf8')) as unknown;
    return normalizeFeatureFlags({...base, ...(raw && typeof raw === 'object' ? raw : {})});
  } catch {
    return base;
  }
}

function saveFeatureFlags(nextFlags: FeatureFlagsMap): void {
  fs.mkdirSync(CONFIG_BASE_DIR, {recursive: true});
  const tmpFile = `${FEATURE_FLAGS_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(nextFlags, null, 2), 'utf8');
  fs.renameSync(tmpFile, FEATURE_FLAGS_FILE);
}

const CLIENT_ERROR_RATE_WINDOW_MS = 60_000;
const CLIENT_ERROR_RATE_MAX_PER_IP = 20;
const clientErrorRateMap = new Map<string, {windowStart: number; count: number}>();

function allowClientErrorReport(clientKey: string, nowMs = Date.now()): boolean {
  const current = clientErrorRateMap.get(clientKey);
  if (!current || nowMs - current.windowStart > CLIENT_ERROR_RATE_WINDOW_MS) {
    clientErrorRateMap.set(clientKey, {windowStart: nowMs, count: 1});
    if (clientErrorRateMap.size > 500) {
      for (const [k, v] of clientErrorRateMap) {
        if (nowMs - v.windowStart > CLIENT_ERROR_RATE_WINDOW_MS) {
          clientErrorRateMap.delete(k);
        }
      }
    }
    return true;
  }
  if (current.count >= CLIENT_ERROR_RATE_MAX_PER_IP) return false;
  current.count += 1;
  return true;
}

function checkDataDirWritable(): boolean {
  try {
    fs.mkdirSync(DATA_BASE_DIR, {recursive: true});
    const probe = path.join(DATA_BASE_DIR, `.readiness-${process.pid}`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

// Server-authoritative XP configuration (never trust client-supplied XP values)
const XP_REWARDS = {
  tutor_question: 10,
  study_material_session: 15,
  topic_complete: 25,
  practice_quiz: 30,
  quiz_high_score_bonus: 20,
  daily_challenge: 40,
  weekly_goal: 100,
} as const;

type XpActionType = keyof typeof XP_REWARDS;

const XP_ACTION_LABELS: Record<XpActionType, string> = {
  tutor_question: 'AI Tutor Question',
  study_material_session: 'AI-Assisted Study Session',
  topic_complete: 'Completed Learning Topic',
  practice_quiz: 'Practice Quiz Completed',
  quiz_high_score_bonus: 'Quiz High-Score Bonus (80%+)',
  daily_challenge: 'Daily Learning Challenge',
  weekly_goal: 'Weekly Learning Goal',
};

const WEEKLY_GOAL_TARGET = 5;
const DAILY_TUTOR_XP_CAP = 20;
const DAILY_MATERIAL_XP_CAP = 10;

interface ServerXpTransaction {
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

interface ServerQuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface ServerQuizRecord {
  quizId: string;
  kind: 'practice_quiz' | 'daily_challenge';
  subject: string;
  topic: string;
  title: string;
  dateKey: string;
  createdAt: string;
  questions: ServerQuizQuestion[];
  submitted: boolean;
  selectedAnswers?: number[];
  scorePercent?: number;
  correctCount?: number;
  xpAwarded?: number;
  bonusXpAwarded?: number;
}

interface CompletedTopicRecord {
  key: string;
  subject: string;
  topic: string;
  completedAt: string;
}

const COIN_REWARDS: Record<XpActionType, number> = {
  tutor_question: 3,
  study_material_session: 5,
  topic_complete: 8,
  practice_quiz: 10,
  quiz_high_score_bonus: 10,
  daily_challenge: 15,
  weekly_goal: 35,
};

interface ServerCoinTransaction {
  id: string;
  eventKey: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}

interface ServerChallengeClaim {
  id: string;
  challengeId: string;
  periodKey: string;
  category: 'daily' | 'weekly' | 'subject';
  difficulty: 'Easy' | 'Medium' | 'Hard';
  subject: string;
  title: string;
  xpEarned: number;
  coinsEarned: number;
  claimedAt: string;
}

interface ServerEvolutionHistoryRecord {
  id: string;
  heroId: string;
  heroName: string;
  fromStage: 1 | 2;
  toStage: 2 | 3;
  coinsSpent: number;
  evolvedAt: string;
}

interface ServerArenaQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface ServerArenaPendingChallenge extends ServerArenaQuestion {
  challengeId: string;
  pendingAttackId?: string;
  slotId: string;
  tier: ArenaAbilityTier;
  abilityName: string;
  abilityHindiName: string;
  fromMaterialName: string | null;
}

interface ServerArenaMatch {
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
  difficulty: 'Foundation' | 'Intermediate' | 'Advanced' | 'Master';
  questionDifficulty: ArenaQuestionDifficulty;
  studentLevel: number;
  classLevel: string;
  materialId: string | null;
  materialName: string | null;
  durationSec: number;
  startedAtMs: number;
  pausedAtMs: number | null;
  pausedTotalMs: number;
  unlockedTiers: ArenaAbilityTier[];
  cooldownEndsAtMs: Record<string, number>;
  abilityUses: Record<string, number>;
  lastAiStrikeMs: number;
  usedQuestionHashes: string[];
  pendingChallenge: ServerArenaPendingChallenge | null;
  challengesAttempted: number;
  challengesSolved: number;
  combatLog: ArenaCombatEvent[];
  status: 'active' | 'victory' | 'defeat' | 'draw' | 'completed';
  finalized: boolean;
  totalArenaXpEarned: number;
  rankedPointsDelta: number;
  coinsEarned: number;
  startedAt: string;
  completedAt?: string;
  // Server-tracked spatial & guard state (anti-spoof validation)
  heroPos?: {x: number; z: number};
  opponentPos?: {x: number; z: number};
  lastPosSyncMs?: number;
  playerDefending?: boolean;
  playerDefendingAtMs?: number;
  // Legacy support for pre-existing saved records
  currentRound?: number;
  totalRounds?: number;
  questions?: ServerArenaQuestion[];
  turns?: ArenaTurnLog[];
}

interface XpLedger {
  uid: string;
  totalXp: number;
  coins: number;
  awardedKeys: string[];
  transactions: ServerXpTransaction[];
  coinTransactions: ServerCoinTransaction[];
  completedTopics: CompletedTopicRecord[];
  quizzes: Record<string, ServerQuizRecord>;
  dailyCounts: Record<string, {tutor?: number; material?: number}>;
  challengeClaims: ServerChallengeClaim[];
  studyTimeByDate: Record<string, number>;
  studySessionsCount: number;
  lastHeartbeatMs: number;
  selectedHeroId: string;
  unlockedHeroIds?: string[];
  heroEvolutions: Record<string, {stage: 1 | 2 | 3}>;
  evolutionHistory: ServerEvolutionHistoryRecord[];
  weeklyChallengeSubjects?: Record<string, [string, string]>;
  // Phase 3 (Functions 10-13)
  arenaXp: number;
  arenaRankedPoints: number;
  arenaWins: number;
  arenaLosses: number;
  arenaDraws: number;
  arenaBattlesCount: number;
  arenaCallsign?: string;
  arenaDailyCoins: Record<string, number>;
  arenaMatches: Record<string, ServerArenaMatch>;
  arenaHistory: ArenaBattleRecord[];
  arenaRecentQuestions?: ArenaQuestionHistoryItem[];
  royaleUsedTokens: number;
  royaleClaimedIds: string[];
  royaleHistory: RoyaleClaimHistoryRecord[];
  ownedShopItemIds: string[];
  equippedCosmetics: EquippedCosmetics;
  claimedAchievementIds: string[];
  achievementHistory: AchievementUnlockRecord[];
}

const APPROVED_CHALLENGE_SUBJECTS = [
  'Mathematics',
  'Science',
  'English',
  'History',
  'Geography',
  'Computer Science',
  'Physics',
  'Chemistry',
  'Biology',
  'General',
] as const;

const APPROVED_SUBJECT_MAP = new Map<string, string>(
  APPROVED_CHALLENGE_SUBJECTS.map((s) => [s.toLowerCase(), s]),
);

const SAFE_SUBJECT_PATTERN = /^[a-zA-Z0-9 .&()/'+-]{2,40}$/;

const SERVER_MAX_LEVEL = 20 as const;

const SERVER_LEVEL_TABLE: ReadonlyArray<{level: number; xpRequired: number; studySecondsRequired: number}> = [
  {level: 1, xpRequired: 0, studySecondsRequired: 0},
  {level: 2, xpRequired: 100, studySecondsRequired: 10 * 60},
  {level: 3, xpRequired: 250, studySecondsRequired: 25 * 60},
  {level: 4, xpRequired: 450, studySecondsRequired: 45 * 60},
  {level: 5, xpRequired: 700, studySecondsRequired: 75 * 60},
  {level: 6, xpRequired: 1050, studySecondsRequired: 120 * 60},
  {level: 7, xpRequired: 1500, studySecondsRequired: 180 * 60},
  {level: 8, xpRequired: 2050, studySecondsRequired: 255 * 60},
  {level: 9, xpRequired: 2750, studySecondsRequired: 345 * 60},
  {level: 10, xpRequired: 3600, studySecondsRequired: 450 * 60},
  {level: 11, xpRequired: 4650, studySecondsRequired: 570 * 60},
  {level: 12, xpRequired: 5900, studySecondsRequired: 720 * 60},
  {level: 13, xpRequired: 7400, studySecondsRequired: 900 * 60},
  {level: 14, xpRequired: 9200, studySecondsRequired: 1110 * 60},
  {level: 15, xpRequired: 11350, studySecondsRequired: 1350 * 60},
  {level: 16, xpRequired: 13900, studySecondsRequired: 1620 * 60},
  {level: 17, xpRequired: 16900, studySecondsRequired: 1920 * 60},
  {level: 18, xpRequired: 20400, studySecondsRequired: 2280 * 60},
  {level: 19, xpRequired: 24500, studySecondsRequired: 2700 * 60},
  {level: 20, xpRequired: 29300, studySecondsRequired: 3240 * 60},
];

const FUTURE_SLOT_ID_PATTERN = /^future-slot-(0[1-9]|10)$/;
const FUTURE_SLOTS_COUNT = 10 as const;

function getTotalStudySeconds(ledger: Pick<XpLedger, 'studyTimeByDate'>): number {
  let total = 0;
  for (const val of Object.values(ledger.studyTimeByDate ?? {})) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      total += Math.floor(val);
    }
  }
  return total;
}

function getServerXpForLevel(level: number): number {
  const clamped = Math.min(SERVER_MAX_LEVEL, Math.max(1, Math.floor(level)));
  return SERVER_LEVEL_TABLE[clamped - 1].xpRequired;
}

function computeServerLevelProgress(rawXp: number, rawStudySeconds: number = 0) {
  const totalXp = Math.max(0, Math.floor(Number.isFinite(rawXp) ? rawXp : 0));
  const totalStudySeconds = Math.max(
    0,
    Math.floor(Number.isFinite(rawStudySeconds) ? rawStudySeconds : 0),
  );

  let level = 1;
  while (
    level < SERVER_MAX_LEVEL &&
    totalXp >= SERVER_LEVEL_TABLE[level].xpRequired &&
    totalStudySeconds >= SERVER_LEVEL_TABLE[level].studySecondsRequired
  ) {
    level += 1;
  }

  const isMaxLevel = level >= SERVER_MAX_LEVEL;
  const currentEntry = SERVER_LEVEL_TABLE[level - 1];
  const nextEntry = isMaxLevel ? currentEntry : SERVER_LEVEL_TABLE[level];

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
    maxLevel: SERVER_MAX_LEVEL,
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

function getTodayDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getIsoWeekKey(date: Date = new Date()): string {
  const temp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getDateKeyWeekKey(dateKey: string): string {
  const parsed = new Date(`${dateKey}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return getIsoWeekKey();
  return getIsoWeekKey(parsed);
}

function shortHash(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function getXpLedgerPath(uid: string): string {
  if (!SAFE_ID_PATTERN.test(uid)) {
    throw new Error('Invalid user identifier.');
  }
  const resolved = path.resolve(XP_BASE_DIR, `${uid}.json`);
  if (!resolved.startsWith(XP_BASE_DIR + path.sep)) {
    throw new Error('Invalid ledger path.');
  }
  return resolved;
}

function sanitizeWeeklyChallengeSubjects(
  raw: unknown,
): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [weekKey, pair] of Object.entries(raw as Record<string, unknown>)) {
    if (
      /^\d{4}-W\d{2}$/.test(weekKey) &&
      Array.isArray(pair) &&
      pair.length === 2 &&
      typeof pair[0] === 'string' &&
      typeof pair[1] === 'string' &&
      SAFE_SUBJECT_PATTERN.test(pair[0].trim()) &&
      SAFE_SUBJECT_PATTERN.test(pair[1].trim())
    ) {
      out[weekKey] = [pair[0].trim(), pair[1].trim()];
    }
  }
  return out;
}

function emptyLedger(uid: string): XpLedger {
  return {
    uid,
    totalXp: 0,
    coins: 0,
    awardedKeys: [],
    transactions: [],
    coinTransactions: [],
    completedTopics: [],
    quizzes: {},
    dailyCounts: {},
    challengeClaims: [],
    studyTimeByDate: {},
    studySessionsCount: 0,
    lastHeartbeatMs: 0,
    selectedHeroId: 'bhima',
    unlockedHeroIds: ['bhima'],
    heroEvolutions: {},
    evolutionHistory: [],
    weeklyChallengeSubjects: {},
    arenaXp: 0,
    arenaRankedPoints: 1000,
    arenaWins: 0,
    arenaLosses: 0,
    arenaDraws: 0,
    arenaBattlesCount: 0,
    arenaCallsign: '',
    arenaDailyCoins: {},
    arenaMatches: {},
    arenaHistory: [],
    arenaRecentQuestions: [],
    royaleUsedTokens: 0,
    royaleClaimedIds: [],
    royaleHistory: [],
    ownedShopItemIds: [],
    equippedCosmetics: {},
    claimedAchievementIds: [],
    achievementHistory: [],
  };
}

function sanitizeEquippedCosmetics(raw: unknown, ownedSet: Set<string>): EquippedCosmetics {
  const out: EquippedCosmetics = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const validSlots: CosmeticSlotKey[] = [
    'heroAuraTheme',
    'profileFrame',
    'profileTitle',
    'arenaEffect',
    'dashboardTheme',
    'achievementFrame',
    'studyKeepsake',
  ];
  for (const slot of validSlots) {
    const val = (raw as Record<string, unknown>)[slot];
    if (typeof val === 'string' && ownedSet.has(val)) {
      const def = SHOP_ITEM_BY_ID[val];
      if (def && def.slot === slot) {
        out[slot] = val;
      }
    }
  }
  return out;
}

function loadXpLedger(uid: string): XpLedger {
  const filePath = getXpLedgerPath(uid);
  if (!fs.existsSync(filePath)) {
    return emptyLedger(uid);
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<XpLedger>;
    const rawHeroId = typeof raw.selectedHeroId === 'string' && raw.selectedHeroId ? raw.selectedHeroId : 'bhima';
    const rawEvolutions = raw.heroEvolutions && typeof raw.heroEvolutions === 'object' ? raw.heroEvolutions : {};
    const validHeroIds = new Set(SERVER_HERO_ROSTER.map((h) => h.id));
    const ownedSet = new Set<string>(['bhima']);
    if (Array.isArray(raw.unlockedHeroIds)) {
      for (const id of raw.unlockedHeroIds) {
        if (typeof id === 'string' && validHeroIds.has(id)) {
          ownedSet.add(id);
        }
      }
    }
    if (validHeroIds.has(rawHeroId)) {
      ownedSet.add(rawHeroId);
    }
    for (const evoHeroId of Object.keys(rawEvolutions)) {
      if (validHeroIds.has(evoHeroId)) {
        ownedSet.add(evoHeroId);
      }
    }
    const ownedShopList = Array.isArray(raw.ownedShopItemIds)
      ? Array.from(
          new Set(
            raw.ownedShopItemIds.filter(
              (id): id is string => typeof id === 'string' && Boolean(SHOP_ITEM_BY_ID[id]),
            ),
          ),
        )
      : [];
    const ownedShopSet = new Set(ownedShopList);

    return {
      uid,
      totalXp: typeof raw.totalXp === 'number' && raw.totalXp >= 0 ? Math.floor(raw.totalXp) : 0,
      coins: typeof raw.coins === 'number' && raw.coins >= 0 ? Math.floor(raw.coins) : 0,
      awardedKeys: Array.isArray(raw.awardedKeys) ? raw.awardedKeys : [],
      transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
      coinTransactions: Array.isArray(raw.coinTransactions) ? raw.coinTransactions : [],
      completedTopics: Array.isArray(raw.completedTopics) ? raw.completedTopics : [],
      quizzes: raw.quizzes && typeof raw.quizzes === 'object' ? raw.quizzes : {},
      dailyCounts: raw.dailyCounts && typeof raw.dailyCounts === 'object' ? raw.dailyCounts : {},
      challengeClaims: Array.isArray(raw.challengeClaims) ? raw.challengeClaims : [],
      studyTimeByDate: raw.studyTimeByDate && typeof raw.studyTimeByDate === 'object' ? raw.studyTimeByDate : {},
      studySessionsCount: typeof raw.studySessionsCount === 'number' && raw.studySessionsCount >= 0 ? Math.floor(raw.studySessionsCount) : 0,
      lastHeartbeatMs: typeof raw.lastHeartbeatMs === 'number' && raw.lastHeartbeatMs >= 0 ? raw.lastHeartbeatMs : 0,
      selectedHeroId: validHeroIds.has(rawHeroId) ? rawHeroId : 'bhima',
      unlockedHeroIds: Array.from(ownedSet),
      heroEvolutions: rawEvolutions,
      evolutionHistory: Array.isArray(raw.evolutionHistory) ? raw.evolutionHistory : [],
      weeklyChallengeSubjects: sanitizeWeeklyChallengeSubjects(raw.weeklyChallengeSubjects),
      arenaXp: typeof raw.arenaXp === 'number' && raw.arenaXp >= 0 ? Math.floor(raw.arenaXp) : 0,
      arenaRankedPoints:
        typeof raw.arenaRankedPoints === 'number' && raw.arenaRankedPoints >= 0
          ? Math.floor(raw.arenaRankedPoints)
          : 1000,
      arenaWins: typeof raw.arenaWins === 'number' && raw.arenaWins >= 0 ? Math.floor(raw.arenaWins) : 0,
      arenaLosses:
        typeof raw.arenaLosses === 'number' && raw.arenaLosses >= 0 ? Math.floor(raw.arenaLosses) : 0,
      arenaDraws:
        typeof raw.arenaDraws === 'number' && raw.arenaDraws >= 0 ? Math.floor(raw.arenaDraws) : 0,
      arenaBattlesCount: typeof raw.arenaBattlesCount === 'number' && raw.arenaBattlesCount >= 0 ? Math.floor(raw.arenaBattlesCount) : 0,
      arenaCallsign: typeof raw.arenaCallsign === 'string' ? raw.arenaCallsign.slice(0, 24) : '',
      arenaDailyCoins: raw.arenaDailyCoins && typeof raw.arenaDailyCoins === 'object' ? raw.arenaDailyCoins : {},
      arenaMatches: raw.arenaMatches && typeof raw.arenaMatches === 'object' ? raw.arenaMatches : {},
      arenaHistory: Array.isArray(raw.arenaHistory) ? raw.arenaHistory : [],
      arenaRecentQuestions: Array.isArray(raw.arenaRecentQuestions)
        ? raw.arenaRecentQuestions
            .filter(
              (item): item is ArenaQuestionHistoryItem =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof item.hash === 'string' &&
                typeof item.normalized === 'string' &&
                typeof item.snippet === 'string' &&
                typeof item.subject === 'string' &&
                typeof item.difficulty === 'string' &&
                typeof item.askedAtMs === 'number',
            )
            .slice(-60)
        : [],
      royaleUsedTokens: typeof raw.royaleUsedTokens === 'number' && raw.royaleUsedTokens >= 0 ? Math.floor(raw.royaleUsedTokens) : 0,
      royaleClaimedIds: Array.isArray(raw.royaleClaimedIds) ? raw.royaleClaimedIds.filter((s): s is string => typeof s === 'string') : [],
      royaleHistory: Array.isArray(raw.royaleHistory) ? raw.royaleHistory : [],
      ownedShopItemIds: ownedShopList,
      equippedCosmetics: sanitizeEquippedCosmetics(raw.equippedCosmetics, ownedShopSet),
      claimedAchievementIds: Array.isArray(raw.claimedAchievementIds) ? raw.claimedAchievementIds.filter((s): s is string => typeof s === 'string') : [],
      achievementHistory: Array.isArray(raw.achievementHistory) ? raw.achievementHistory : [],
    };
  } catch {
    return emptyLedger(uid);
  }
}

function saveXpLedger(ledger: XpLedger): void {
  const filePath = getXpLedgerPath(ledger.uid);
  fs.mkdirSync(XP_BASE_DIR, {recursive: true});
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(ledger, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function addCoinsInLedger(ledger: XpLedger, eventKey: string, delta: number, reason: string): number {
  const amount = Math.floor(delta);
  if (!Number.isFinite(amount) || amount === 0) return 0;
  const nextBalance = Math.max(0, ledger.coins + amount);
  ledger.coins = nextBalance;
  ledger.coinTransactions.push({
    id: `cn_${crypto.randomBytes(8).toString('hex')}`,
    eventKey,
    delta: amount,
    balanceAfter: nextBalance,
    reason: reason.slice(0, 140),
    createdAt: new Date().toISOString(),
  });
  if (ledger.coinTransactions.length > 200) {
    ledger.coinTransactions = ledger.coinTransactions.slice(-200);
  }
  return amount;
}

function buildWeeklyProgress(ledger: XpLedger) {
  const weekKey = getIsoWeekKey();
  const completedCount = ledger.transactions.filter(
    (tx) =>
      tx.type !== 'weekly_goal' &&
      tx.type !== 'quiz_high_score_bonus' &&
      getDateKeyWeekKey(tx.dateKey) === weekKey,
  ).length;
  const claimed = ledger.awardedKeys.includes(`wg:${weekKey}`);
  return {
    weekKey,
    completedCount,
    targetCount: WEEKLY_GOAL_TARGET,
    claimed,
    eligible: !claimed && completedCount >= WEEKLY_GOAL_TARGET,
  };
}

function buildXpSummary(ledger: XpLedger) {
  const today = getTodayDateKey();
  const dailyQuiz = Object.values(ledger.quizzes).find(
    (q) => q.kind === 'daily_challenge' && q.dateKey === today,
  );
  const totalStudySeconds = getTotalStudySeconds(ledger);
  return {
    totalXp: ledger.totalXp,
    totalStudySeconds,
    coins: ledger.coins,
    selectedHeroId: ledger.selectedHeroId,
    levelInfo: computeServerLevelProgress(ledger.totalXp, totalStudySeconds),
    transactions: [...ledger.transactions].reverse().slice(0, 100),
    completedTopics: [...ledger.completedTopics].reverse().slice(0, 50),
    weeklyProgress: buildWeeklyProgress(ledger),
    dailyChallengeStatus: {
      dateKey: today,
      completed: Boolean(dailyQuiz?.submitted),
      scorePercent: dailyQuiz?.submitted ? (dailyQuiz.scorePercent ?? null) : null,
    },
    xpRewards: XP_REWARDS,
  };
}

function awardXpInLedger(
  ledger: XpLedger,
  params: {
    eventKey: string;
    type: XpActionType;
    detail: string;
    subject: string;
    dateKey?: string;
    customXpAmount?: number;
    customLabel?: string;
    customCoinAmount?: number;
  },
) {
  const dateKey = params.dateKey || getTodayDateKey();
  const totalStudySeconds = getTotalStudySeconds(ledger);
  const previousLevelInfo = computeServerLevelProgress(ledger.totalXp, totalStudySeconds);

  if (ledger.awardedKeys.includes(params.eventKey)) {
    return {
      awarded: false,
      duplicate: true,
      xpAwarded: 0,
      coinsAwarded: 0,
      coins: ledger.coins,
      type: params.type,
      label: params.customLabel || XP_ACTION_LABELS[params.type],
      totalXp: ledger.totalXp,
      totalStudySeconds,
      levelInfo: previousLevelInfo,
      previousLevel: previousLevelInfo.level,
      leveledUp: false,
      transaction: null as ServerXpTransaction | null,
    };
  }

  const amount =
    typeof params.customXpAmount === 'number' && params.customXpAmount > 0
      ? Math.floor(params.customXpAmount)
      : XP_REWARDS[params.type];
  const coinAmount =
    typeof params.customCoinAmount === 'number' && params.customCoinAmount >= 0
      ? Math.floor(params.customCoinAmount)
      : (COIN_REWARDS[params.type] ?? 0);

  const nextTotalXp = ledger.totalXp + amount;
  const nextLevelInfo = computeServerLevelProgress(nextTotalXp, totalStudySeconds);
  const label = params.customLabel || XP_ACTION_LABELS[params.type];

  const tx: ServerXpTransaction = {
    id: `tx_${crypto.randomBytes(8).toString('hex')}`,
    eventKey: params.eventKey,
    type: params.type,
    label,
    detail: params.detail.slice(0, 140),
    subject: (params.subject || 'General').slice(0, 60),
    xpAwarded: amount,
    totalXpAfter: nextTotalXp,
    levelAfter: nextLevelInfo.level,
    dateKey,
    createdAt: new Date().toISOString(),
  };

  ledger.totalXp = nextTotalXp;
  ledger.awardedKeys.push(params.eventKey);
  ledger.transactions.push(tx);
  if (coinAmount > 0) {
    addCoinsInLedger(ledger, params.eventKey, coinAmount, label);
  }

  return {
    awarded: true,
    duplicate: false,
    xpAwarded: amount,
    coinsAwarded: coinAmount,
    coins: ledger.coins,
    type: params.type,
    label,
    totalXp: nextTotalXp,
    levelInfo: nextLevelInfo,
    previousLevel: previousLevelInfo.level,
    leveledUp: nextLevelInfo.level > previousLevelInfo.level,
    transaction: tx,
  };
}

// --- Authoritative Character Collection & Evolution Definitions (Functions 8 & 9) ---
interface ServerHeroConfig {
  id: string;
  name: string;
  rarity: 'Rare' | 'Epic' | 'Legendary';
  hp: 200;
  minLevel: number;
  minChallengesCompleted: number;
  minHighScoreQuizzes: number;
  minWeeklyGoalsClaimed: number;
}

const SERVER_EVOLUTION_CFG = {
  Rare: {stage2Coins: 40, stage3Coins: 90, stage2Level: 3, stage3Level: 7, stage3Challenges: 3},
  Epic: {stage2Coins: 60, stage3Coins: 120, stage2Level: 10, stage3Level: 15, stage3Challenges: 5},
  Legendary: {stage2Coins: 80, stage3Coins: 160, stage2Level: 17, stage3Level: 20, stage3Challenges: 8},
} as const;

const SERVER_HERO_ROSTER: ServerHeroConfig[] = [
  {id: 'shri-ram', name: 'Shri Ram Ji', rarity: 'Legendary', hp: 200, minLevel: 20, minChallengesCompleted: 15, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 2},
  {id: 'shri-krishna', name: 'Shri Krishna Ji', rarity: 'Legendary', hp: 200, minLevel: 18, minChallengesCompleted: 12, minHighScoreQuizzes: 5, minWeeklyGoalsClaimed: 0},
  {id: 'hanuman', name: 'Hanuman Ji', rarity: 'Epic', hp: 200, minLevel: 9, minChallengesCompleted: 5, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'lakshmana', name: 'Lakshmana', rarity: 'Epic', hp: 200, minLevel: 11, minChallengesCompleted: 6, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'arjuna', name: 'Arjuna', rarity: 'Epic', hp: 200, minLevel: 13, minChallengesCompleted: 7, minHighScoreQuizzes: 3, minWeeklyGoalsClaimed: 0},
  {id: 'bhima', name: 'Bhima', rarity: 'Rare', hp: 200, minLevel: 1, minChallengesCompleted: 0, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'karna', name: 'Karna', rarity: 'Rare', hp: 200, minLevel: 2, minChallengesCompleted: 1, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'bhishma', name: 'Bhishma Pitamah', rarity: 'Rare', hp: 200, minLevel: 4, minChallengesCompleted: 2, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'ghatotkacha', name: 'Ghatotkacha', rarity: 'Rare', hp: 200, minLevel: 6, minChallengesCompleted: 3, minHighScoreQuizzes: 1, minWeeklyGoalsClaimed: 0},
  {id: 'ravana', name: 'Ravana', rarity: 'Legendary', hp: 200, minLevel: 16, minChallengesCompleted: 10, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'duryodhana', name: 'Duryodhana', rarity: 'Epic', hp: 200, minLevel: 8, minChallengesCompleted: 4, minHighScoreQuizzes: 1, minWeeklyGoalsClaimed: 0},
  {id: 'yudhishthira', name: 'Yudhishthira', rarity: 'Epic', hp: 200, minLevel: 10, minChallengesCompleted: 5, minHighScoreQuizzes: 2, minWeeklyGoalsClaimed: 0},
  {id: 'indrajit', name: 'Indrajit', rarity: 'Legendary', hp: 200, minLevel: 15, minChallengesCompleted: 9, minHighScoreQuizzes: 3, minWeeklyGoalsClaimed: 0},
  {id: 'sugriva', name: 'Sugriva', rarity: 'Rare', hp: 200, minLevel: 5, minChallengesCompleted: 2, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'angada', name: 'Angada', rarity: 'Rare', hp: 200, minLevel: 7, minChallengesCompleted: 3, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'parashurama', name: 'Parashurama', rarity: 'Legendary', hp: 200, minLevel: 19, minChallengesCompleted: 14, minHighScoreQuizzes: 4, minWeeklyGoalsClaimed: 1},
  {id: 'dronacharya', name: 'Dronacharya', rarity: 'Epic', hp: 200, minLevel: 12, minChallengesCompleted: 6, minHighScoreQuizzes: 2, minWeeklyGoalsClaimed: 0},
  {id: 'kumbhakarna', name: 'Kumbhakarna', rarity: 'Epic', hp: 200, minLevel: 14, minChallengesCompleted: 8, minHighScoreQuizzes: 2, minWeeklyGoalsClaimed: 0},
  {id: 'jatayu', name: 'Jatayu', rarity: 'Rare', hp: 200, minLevel: 3, minChallengesCompleted: 1, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
  {id: 'vibhishana', name: 'Vibhishana', rarity: 'Rare', hp: 200, minLevel: 6, minChallengesCompleted: 3, minHighScoreQuizzes: 0, minWeeklyGoalsClaimed: 0},
];

function countCompletedChallenges(ledger: XpLedger): number {
  const completedChallengeKeys = new Set<string>();
  for (const claim of ledger.challengeClaims) {
    completedChallengeKeys.add(`ch:${claim.challengeId}:${claim.periodKey}`);
  }
  for (const tx of ledger.transactions) {
    if (tx.type === 'daily_challenge' && tx.eventKey) {
      completedChallengeKeys.add(tx.eventKey);
    }
  }
  return completedChallengeKeys.size;
}

function getHeroProgressMetrics(ledger: XpLedger) {
  const totalStudySeconds = getTotalStudySeconds(ledger);
  const level = computeServerLevelProgress(ledger.totalXp, totalStudySeconds).level;
  const challengesCompletedCount = countCompletedChallenges(ledger);
  const highScoreQuizzesCount = Object.values(ledger.quizzes).filter(
    (q) => q.submitted && (q.scorePercent ?? 0) >= 80,
  ).length;
  const weeklyGoalsClaimedCount = ledger.transactions.filter((t) => t.type === 'weekly_goal').length;
  return {level, totalStudySeconds, challengesCompletedCount, highScoreQuizzesCount, weeklyGoalsClaimedCount};
}

function buildCharactersPayload(ledger: XpLedger) {
  const metrics = getHeroProgressMetrics(ledger);
  const preservedOwned = new Set<string>(ledger.unlockedHeroIds ?? ['bhima']);
  if (ledger.selectedHeroId) preservedOwned.add(ledger.selectedHeroId);
  for (const evoHeroId of Object.keys(ledger.heroEvolutions ?? {})) {
    preservedOwned.add(evoHeroId);
  }

  const heroes = SERVER_HERO_ROSTER.map((cfg) => {
    const unlockChecks = [
      ...(cfg.minLevel > 1 ? [{label: 'Student Level', current: metrics.level, required: cfg.minLevel, met: metrics.level >= cfg.minLevel}] : []),
      ...(cfg.minChallengesCompleted > 0 ? [{label: 'Challenges Completed', current: metrics.challengesCompletedCount, required: cfg.minChallengesCompleted, met: metrics.challengesCompletedCount >= cfg.minChallengesCompleted}] : []),
      ...(cfg.minHighScoreQuizzes > 0 ? [{label: 'Quizzes Scored 80%+', current: metrics.highScoreQuizzesCount, required: cfg.minHighScoreQuizzes, met: metrics.highScoreQuizzesCount >= cfg.minHighScoreQuizzes}] : []),
      ...(cfg.minWeeklyGoalsClaimed > 0 ? [{label: 'Weekly Goals Claimed', current: metrics.weeklyGoalsClaimedCount, required: cfg.minWeeklyGoalsClaimed, met: metrics.weeklyGoalsClaimedCount >= cfg.minWeeklyGoalsClaimed}] : []),
    ];
    const meetsRequirements = cfg.id === 'bhima' || unlockChecks.every((check) => check.met);
    const unlocked = meetsRequirements || preservedOwned.has(cfg.id);
    if (unlocked) {
      preservedOwned.add(cfg.id);
    }
    const rawStage = ledger.heroEvolutions[cfg.id]?.stage ?? 1;
    const stage: 1 | 2 | 3 = rawStage === 3 ? 3 : rawStage === 2 ? 2 : 1;

    const evoCfg = SERVER_EVOLUTION_CFG[cfg.rarity];
    let nextEvolution = null;
    if (stage < 3) {
      const targetStage: 2 | 3 = stage === 1 ? 2 : 3;
      const coinCost = targetStage === 2 ? evoCfg.stage2Coins : evoCfg.stage3Coins;
      const minLevel = targetStage === 2 ? evoCfg.stage2Level : evoCfg.stage3Level;
      const minChallenges = targetStage === 2 ? 1 : evoCfg.stage3Challenges;
      const missingReasons: string[] = [];
      if (!unlocked) missingReasons.push('Unlock this hero first');
      if (metrics.level < minLevel) missingReasons.push(`Reach Level ${minLevel}`);
      if (metrics.challengesCompletedCount < minChallenges) missingReasons.push(`Complete ${minChallenges} challenge${minChallenges === 1 ? '' : 's'}`);
      if (ledger.coins < coinCost) missingReasons.push(`Earn ${coinCost - ledger.coins} more coins`);

      nextEvolution = {
        targetStage,
        label: targetStage === 2 ? 'Awakened Form' : 'Ascended Form',
        coinCost,
        minLevel,
        minChallengesCompleted: minChallenges,
        canEvolve: unlocked && missingReasons.length === 0,
        missingReasons,
      };
    }

    const evolutionHistory = ledger.evolutionHistory.filter((h) => h.heroId === cfg.id).slice().reverse();
    return {
      id: cfg.id,
      hp: 200 as const,
      unlocked,
      unlockChecks,
      stage,
      selected: false,
      nextEvolution,
      evolutionHistory,
    };
  });

  const prevOwnedArr = Array.isArray(ledger.unlockedHeroIds) ? ledger.unlockedHeroIds : [];
  const nextOwnedArr = Array.from(preservedOwned).filter((id) =>
    SERVER_HERO_ROSTER.some((h) => h.id === id),
  );
  const ownedChanged =
    nextOwnedArr.length !== prevOwnedArr.length ||
    nextOwnedArr.some((id) => !prevOwnedArr.includes(id));
  ledger.unlockedHeroIds = nextOwnedArr;
  if (ownedChanged) {
    try {
      saveXpLedger(ledger);
    } catch {
      // Non-fatal; ownership remains computed in-memory for this response
    }
  }

  const selectedHero = heroes.find((h) => h.id === ledger.selectedHeroId && h.unlocked) || heroes.find((h) => h.id === 'bhima') || heroes[0];
  heroes.forEach((h) => {
    h.selected = h.id === selectedHero.id;
  });

  return {
    selectedHeroId: selectedHero.id,
    coins: ledger.coins,
    totalXp: ledger.totalXp,
    totalStudySeconds: metrics.totalStudySeconds,
    level: metrics.level,
    maxLevel: SERVER_MAX_LEVEL,
    challengesCompletedCount: metrics.challengesCompletedCount,
    highScoreQuizzesCount: metrics.highScoreQuizzesCount,
    weeklyGoalsClaimedCount: metrics.weeklyGoalsClaimedCount,
    unlockedCount: heroes.filter((h) => h.unlocked).length,
    totalCount: heroes.length,
    futureSlotsCount: FUTURE_SLOTS_COUNT,
    totalCollectionSlots: heroes.length + FUTURE_SLOTS_COUNT,
    heroes,
    evolutionHistory: [...ledger.evolutionHistory].reverse().slice(0, 50),
    modelNote:
      'All 10 playable heroes render with the same shared procedural Three.js articulated 3D skeletal models across Collection, Evolution, Selection, Intro, Battle, and Victory/Defeat (constructed in Three.js rather than external .glb meshes).',
  };
}

// --- Authoritative Learning Challenges Builder (Function 6) ---
interface ChallengeDef {
  id: string;
  periodKey: string;
  category: 'daily' | 'weekly' | 'subject';
  difficulty: 'Easy' | 'Medium' | 'Hard';
  subject: string;
  title: string;
  description: string;
  objective: string;
  currentProgress: number;
  targetProgress: number;
  xpReward: number;
  coinReward: number;
  expiresAt: string;
}

function getEndOfUtcDayIso(dateKey: string): string {
  return `${dateKey}T23:59:59Z`;
}

function getEndOfUtcWeekIso(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + (7 - day));
  return `${getTodayDateKey(d)}T23:59:59Z`;
}

function getPriorDateKeys(count: number, excludeToday = true): string[] {
  const out: string[] = [];
  const start = excludeToday ? 1 : 0;
  for (let i = start; i < start + count; i += 1) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    out.push(getTodayDateKey(d));
  }
  return out;
}

function getVerifiedLedgerSubjects(ledger: XpLedger): {
  map: Map<string, string>;
  ordered: string[];
} {
  const counts = new Map<string, {canonical: string; count: number}>();
  const record = (raw: string | undefined) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!SAFE_SUBJECT_PATTERN.test(trimmed)) return;
    const lower = trimmed.toLowerCase();
    if (lower === 'general') return;
    const approved = APPROVED_SUBJECT_MAP.get(lower);
    const canonical = approved ?? trimmed;
    const existing = counts.get(lower);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(lower, {canonical, count: 1});
    }
  };
  for (const tx of ledger.transactions) record(tx.subject);
  for (const topic of ledger.completedTopics) record(topic.subject);
  for (const quiz of Object.values(ledger.quizzes)) record(quiz.subject);

  const map = new Map<string, string>();
  for (const [lower, entry] of counts.entries()) {
    map.set(lower, entry.canonical);
  }
  const ordered = Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .map((entry) => entry.canonical);
  return {map, ordered};
}

function resolveChallengeSubjects(
  ledger: XpLedger,
  requestedRaw: string[],
  weekKey: string,
): {subjects: [string, string]; invalid: string[]; locked: boolean} {
  const verified = getVerifiedLedgerSubjects(ledger);
  const validated: string[] = [];
  const invalid: string[] = [];

  for (const item of requestedRaw.slice(0, 6)) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    const approvedCanonical = APPROVED_SUBJECT_MAP.get(lower);
    const verifiedCanonical = verified.map.get(lower);
    if (approvedCanonical) {
      if (!validated.some((v) => v.toLowerCase() === lower)) {
        validated.push(approvedCanonical);
      }
    } else if (verifiedCanonical) {
      if (!validated.some((v) => v.toLowerCase() === lower)) {
        validated.push(verifiedCanonical);
      }
    } else {
      invalid.push(trimmed.slice(0, 40));
    }
  }

  const lockedPair = ledger.weeklyChallengeSubjects?.[weekKey];
  if (lockedPair && lockedPair.length === 2) {
    return {subjects: [lockedPair[0], lockedPair[1]], invalid, locked: true};
  }

  const candidates: string[] = [];
  for (const s of [...validated, ...verified.ordered]) {
    if (s.toLowerCase() === 'general') continue;
    if (!candidates.some((c) => c.toLowerCase() === s.toLowerCase())) {
      candidates.push(s);
    }
  }

  const primary = candidates[0] || 'Science';
  const secondary =
    candidates[1] || (primary.toLowerCase() === 'mathematics' ? 'Science' : 'Mathematics');

  return {subjects: [primary, secondary], invalid, locked: false};
}

function buildActiveChallenges(ledger: XpLedger, preferredSubjectsRaw: string[]): ChallengeDef[] {
  const today = getTodayDateKey();
  const weekKey = getIsoWeekKey();
  const endOfDay = getEndOfUtcDayIso(today);
  const endOfWeek = getEndOfUtcWeekIso();

  const todayTx = ledger.transactions.filter((t) => t.dateKey === today);
  const weekTx = ledger.transactions.filter((t) => getDateKeyWeekKey(t.dateKey) === weekKey);
  const todayQuizzes = Object.values(ledger.quizzes).filter((q) => q.dateKey === today && q.submitted);
  const weekQuizzes = Object.values(ledger.quizzes).filter((q) => getDateKeyWeekKey(q.dateKey) === weekKey && q.submitted);

  const tutorTodayCount = todayTx.filter((t) => t.type === 'tutor_question' || t.type === 'study_material_session').length;
  const practiceQuizTodayCount = todayQuizzes.filter((q) => q.kind === 'practice_quiz').length;
  const dailyHighScoreMet = todayQuizzes.some((q) => q.kind === 'daily_challenge' && (q.scorePercent ?? 0) >= 80) ? 1 : 0;
  const topicsThisWeek = weekTx.filter((t) => t.type === 'topic_complete').length;
  const distinctWeekDays = new Set(weekTx.filter((t) => t.type !== 'quiz_high_score_bonus').map((t) => t.dateKey)).size;
  const weekActivities = weekTx.filter((t) => t.type !== 'weekly_goal' && t.type !== 'quiz_high_score_bonus').length;

  const {
    subjects: [primarySubject, secondarySubject],
  } = resolveChallengeSubjects(ledger, preferredSubjectsRaw, weekKey);

  const sub1QuizOrTopic =
    weekQuizzes.filter((q) => q.subject.toLowerCase() === primarySubject.toLowerCase()).length +
    weekTx.filter((t) => t.type === 'topic_complete' && t.subject.toLowerCase() === primarySubject.toLowerCase()).length;

  const sub2QuestionsOrHigh =
    weekTx.filter((t) => (t.type === 'tutor_question' || t.type === 'study_material_session') && t.subject.toLowerCase() === secondarySubject.toLowerCase()).length +
    (weekQuizzes.some((q) => q.subject.toLowerCase() === secondarySubject.toLowerCase() && (q.scorePercent ?? 0) >= 80) ? 3 : 0);

  return [
    {
      id: 'daily_tutor_2',
      periodKey: today,
      category: 'daily',
      difficulty: 'Easy',
      subject: 'General',
      title: 'Curious Questioner',
      description: 'Spark your daily curiosity by learning directly with the AI Tutor.',
      objective: 'Ask 2 valid AI Tutor questions or study-material prompts today.',
      currentProgress: Math.min(2, tutorTodayCount),
      targetProgress: 2,
      xpReward: 20,
      coinReward: 15,
      expiresAt: endOfDay,
    },
    {
      id: 'daily_quiz_1',
      periodKey: today,
      category: 'daily',
      difficulty: 'Medium',
      subject: 'General',
      title: 'Sharp Recall Sprint',
      description: 'Check your understanding with a graded practice quiz.',
      objective: 'Complete 1 Practice Quiz today.',
      currentProgress: Math.min(1, practiceQuizTodayCount),
      targetProgress: 1,
      xpReward: 30,
      coinReward: 20,
      expiresAt: endOfDay,
    },
    {
      id: 'daily_mastery_80',
      periodKey: today,
      category: 'daily',
      difficulty: 'Hard',
      subject: 'General',
      title: 'Mastery Strike (80%+)',
      description: 'Aim for accuracy on today’s official Daily Learning Challenge.',
      objective: 'Score 80% or higher on today’s Daily Challenge quiz.',
      currentProgress: dailyHighScoreMet,
      targetProgress: 1,
      xpReward: 40,
      coinReward: 30,
      expiresAt: endOfDay,
    },
    {
      id: 'weekly_topics_3',
      periodKey: weekKey,
      category: 'weekly',
      difficulty: 'Medium',
      subject: 'General',
      title: 'Topic Explorer',
      description: 'Build momentum across concepts by marking real topics complete.',
      objective: 'Complete 3 learning topics this week.',
      currentProgress: Math.min(3, topicsThisWeek),
      targetProgress: 3,
      xpReward: 50,
      coinReward: 40,
      expiresAt: endOfWeek,
    },
    {
      id: 'weekly_consistency_5',
      periodKey: weekKey,
      category: 'weekly',
      difficulty: 'Hard',
      subject: 'General',
      title: 'Consistent Scholar',
      description: 'Reward steady habits instead of cramming all at once.',
      objective: 'Log 5 learning activities across at least 2 different days this week.',
      currentProgress: distinctWeekDays >= 2 ? Math.min(5, weekActivities) : Math.min(4, weekActivities),
      targetProgress: 5,
      xpReward: 100,
      coinReward: 60,
      expiresAt: endOfWeek,
    },
    {
      id: `subject_focus_${shortHash(primarySubject.toLowerCase()).slice(0, 6)}`,
      periodKey: weekKey,
      category: 'subject',
      difficulty: 'Medium',
      subject: primarySubject,
      title: `${primarySubject} Milestone`,
      description: `Deepen your mastery in ${primarySubject} this week.`,
      objective: `Complete 1 quiz or mark 1 topic finished in ${primarySubject}.`,
      currentProgress: Math.min(1, sub1QuizOrTopic),
      targetProgress: 1,
      xpReward: 35,
      coinReward: 25,
      expiresAt: endOfWeek,
    },
    {
      id: `subject_deep_${shortHash(secondarySubject.toLowerCase()).slice(0, 6)}`,
      periodKey: weekKey,
      category: 'subject',
      difficulty: 'Hard',
      subject: secondarySubject,
      title: `${secondarySubject} Deep Dive`,
      description: `Go further in ${secondarySubject} with focused questions or high quiz accuracy.`,
      objective: `Ask 3 ${secondarySubject} tutor questions OR score 80%+ in a ${secondarySubject} quiz.`,
      currentProgress: Math.min(3, sub2QuestionsOrHigh),
      targetProgress: 3,
      xpReward: 50,
      coinReward: 35,
      expiresAt: endOfWeek,
    },
  ];
}

function buildChallengesResponse(ledger: XpLedger, preferredSubjectsRaw: string[]) {
  const today = getTodayDateKey();
  const weekKey = getIsoWeekKey();
  const defs = buildActiveChallenges(ledger, preferredSubjectsRaw);

  const challenges = defs.map((def) => {
    const eventKey = `ch:${def.id}:${def.periodKey}`;
    const claimed = ledger.awardedKeys.includes(eventKey);
    const completed = def.currentProgress >= def.targetProgress;
    return {
      ...def,
      completed,
      claimed,
    };
  });

  const completedHistory = [...ledger.challengeClaims]
    .reverse()
    .slice(0, 40)
    .map((c) => ({
      id: `${c.challengeId}:${c.periodKey}`,
      periodKey: c.periodKey,
      category: c.category,
      difficulty: c.difficulty,
      subject: c.subject,
      title: c.title,
      status: 'completed' as const,
      xpEarned: c.xpEarned,
      coinsEarned: c.coinsEarned,
      recordedAt: c.claimedAt,
    }));

  // Compute expired daily challenges over the student's active past 7 days (never invent before first activity)
  const earliestTxDate = ledger.transactions.reduce<string | null>(
    (min, tx) => (!min || tx.dateKey < min ? tx.dateKey : min),
    null,
  );
  const expiredHistory: Array<{
    id: string;
    periodKey: string;
    category: 'daily';
    difficulty: 'Easy' | 'Medium' | 'Hard';
    subject: string;
    title: string;
    status: 'expired';
    xpEarned: number;
    coinsEarned: number;
    recordedAt: string;
  }> = [];

  if (earliestTxDate) {
    const dailyTemplates = [
      {id: 'daily_tutor_2', difficulty: 'Easy' as const, title: 'Curious Questioner', xp: 20, coins: 15},
      {id: 'daily_quiz_1', difficulty: 'Medium' as const, title: 'Sharp Recall Sprint', xp: 30, coins: 20},
      {id: 'daily_mastery_80', difficulty: 'Hard' as const, title: 'Mastery Strike (80%+)', xp: 40, coins: 30},
    ];
    for (const dayKey of getPriorDateKeys(7, true)) {
      if (dayKey < earliestTxDate) continue;
      for (const tpl of dailyTemplates) {
        const key = `ch:${tpl.id}:${dayKey}`;
        if (!ledger.awardedKeys.includes(key)) {
          expiredHistory.push({
            id: `${tpl.id}:${dayKey}`,
            periodKey: dayKey,
            category: 'daily',
            difficulty: tpl.difficulty,
            subject: 'General',
            title: tpl.title,
            status: 'expired',
            xpEarned: tpl.xp,
            coinsEarned: tpl.coins,
            recordedAt: getEndOfUtcDayIso(dayKey),
          });
        }
      }
    }
  }

  return {
    todayKey: today,
    weekKey,
    coins: ledger.coins,
    totalXp: ledger.totalXp,
    challenges,
    completedHistory,
    expiredHistory: expiredHistory.slice(0, 21),
    stats: {
      activeCount: challenges.length,
      claimableCount: challenges.filter((c) => c.completed && !c.claimed).length,
      completedCount: completedHistory.length,
    },
  };
}

// --- Authoritative Learning Analytics Builder (Function 7) ---
function computeStreaksFromDates(activeDateSet: Set<string>): {
  currentStreakDays: number;
  longestStreakDays: number;
  lastActiveDate: string | null;
} {
  if (activeDateSet.size === 0) {
    return {currentStreakDays: 0, longestStreakDays: 0, lastActiveDate: null};
  }
  const sorted = Array.from(activeDateSet).sort();
  const lastActiveDate = sorted[sorted.length - 1];

  let longest = 1;
  let running = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${sorted[i]}T00:00:00Z`).getTime();
    const diffDays = Math.round((curr - prev) / 86400000);
    if (diffDays === 1) {
      running += 1;
      if (running > longest) longest = running;
    } else if (diffDays > 1) {
      running = 1;
    }
  }

  // Current streak counts backward from today or yesterday
  const todayKey = getTodayDateKey();
  const y = new Date();
  y.setUTCDate(y.getUTCDate() - 1);
  const yesterdayKey = getTodayDateKey(y);

  let current = 0;
  let cursor: Date | null = null;
  if (activeDateSet.has(todayKey)) {
    cursor = new Date(`${todayKey}T00:00:00Z`);
  } else if (activeDateSet.has(yesterdayKey)) {
    cursor = new Date(`${yesterdayKey}T00:00:00Z`);
  }

  while (cursor) {
    const key = getTodayDateKey(cursor);
    if (activeDateSet.has(key)) {
      current += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else {
      break;
    }
  }

  return {currentStreakDays: current, longestStreakDays: longest, lastActiveDate};
}

function buildAnalyticsSummary(ledger: XpLedger) {
  const submittedQuizzes = Object.values(ledger.quizzes).filter((q) => q.submitted);
  const hasQuizData = submittedQuizzes.length > 0;
  const hasAnyActivity = ledger.transactions.length > 0 || hasQuizData || ledger.completedTopics.length > 0;

  let questionsAttempted = 0;
  let correctAnswers = 0;
  for (const quiz of submittedQuizzes) {
    questionsAttempted += quiz.questions.length;
    correctAnswers += quiz.correctCount ?? 0;
  }
  const incorrectAnswers = Math.max(0, questionsAttempted - correctAnswers);
  const quizAccuracyPercent =
    questionsAttempted > 0 ? Math.round((correctAnswers / questionsAttempted) * 100) : null;

  const totalLearningSeconds = Object.values(ledger.studyTimeByDate).reduce(
    (sum, sec) => sum + (Number.isFinite(sec) && sec > 0 ? sec : 0),
    0,
  );
  const hasReliableTimeData = totalLearningSeconds > 0;
  const totalLearningMinutes = hasReliableTimeData ? Math.round(totalLearningSeconds / 60) : null;

  // Subject aggregation (only from REAL recorded data)
  const subjectMap = new Map<
    string,
    {
      subject: string;
      questionsAttempted: number;
      correctAnswers: number;
      topicsCompleted: number;
      xpEarned: number;
      activitiesCount: number;
    }
  >();

  const ensureSubject = (name: string) => {
    const clean = (name || 'General').trim() || 'General';
    const key = clean.toLowerCase();
    let row = subjectMap.get(key);
    if (!row) {
      row = {
        subject: clean,
        questionsAttempted: 0,
        correctAnswers: 0,
        topicsCompleted: 0,
        xpEarned: 0,
        activitiesCount: 0,
      };
      subjectMap.set(key, row);
    }
    return row;
  };

  for (const tx of ledger.transactions) {
    const row = ensureSubject(tx.subject);
    row.xpEarned += tx.xpAwarded;
    if (tx.type !== 'quiz_high_score_bonus') row.activitiesCount += 1;
  }
  for (const topic of ledger.completedTopics) {
    const row = ensureSubject(topic.subject);
    row.topicsCompleted += 1;
  }
  for (const quiz of submittedQuizzes) {
    const row = ensureSubject(quiz.subject);
    row.questionsAttempted += quiz.questions.length;
    row.correctAnswers += quiz.correctCount ?? 0;
  }

  const subjectPerformance = Array.from(subjectMap.values())
    .map((row) => ({
      subject: row.subject,
      questionsAttempted: row.questionsAttempted,
      correctAnswers: row.correctAnswers,
      incorrectAnswers: Math.max(0, row.questionsAttempted - row.correctAnswers),
      accuracyPercent:
        row.questionsAttempted > 0
          ? Math.round((row.correctAnswers / row.questionsAttempted) * 100)
          : null,
      topicsCompleted: row.topicsCompleted,
      xpEarned: row.xpEarned,
      activitiesCount: row.activitiesCount,
    }))
    .sort((a, b) => b.xpEarned - a.xpEarned);

  // Topics needing practice (real quizzes scored < 75%)
  const topicsNeedingPractice = submittedQuizzes
    .filter((q) => (q.scorePercent ?? 100) < 75)
    .map((q) => ({
      subject: q.subject,
      topic: q.topic || q.title,
      accuracyPercent: q.scorePercent ?? 0,
      correctCount: q.correctCount ?? 0,
      totalCount: q.questions.length,
    }))
    .sort((a, b) => a.accuracyPercent - b.accuracyPercent)
    .slice(0, 8);

  // Daily activity maps
  const xpByDate = new Map<string, number>();
  const actByDate = new Map<string, number>();
  const activeDates = new Set<string>();
  for (const tx of ledger.transactions) {
    activeDates.add(tx.dateKey);
    xpByDate.set(tx.dateKey, (xpByDate.get(tx.dateKey) ?? 0) + tx.xpAwarded);
    if (tx.type !== 'quiz_high_score_bonus') {
      actByDate.set(tx.dateKey, (actByDate.get(tx.dateKey) ?? 0) + 1);
    }
  }

  const buildDaySeries = (daysCount: number) => {
    const out = [];
    for (let i = daysCount - 1; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const dateKey = getTodayDateKey(d);
      const label = d.toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
      const secs = ledger.studyTimeByDate[dateKey] ?? 0;
      out.push({
        dateKey,
        label,
        xpEarned: xpByDate.get(dateKey) ?? 0,
        activitiesCount: actByDate.get(dateKey) ?? 0,
        studyMinutes: secs > 0 ? Math.round(secs / 60) : null,
      });
    }
    return out;
  };

  const weeklyActivity = buildDaySeries(7);
  const monthlyActivity = buildDaySeries(30);

  // XP over time curve (only recorded active dates, sorted chronologically)
  const xpDatesSorted = Array.from(xpByDate.keys()).sort();
  let runningXp = 0;
  const xpOverTime = xpDatesSorted.map((dateKey) => {
    const dailyXp = xpByDate.get(dateKey) ?? 0;
    runningXp += dailyXp;
    const d = new Date(`${dateKey}T00:00:00Z`);
    const label = d.toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
    return {dateKey, label, cumulativeXp: runningXp, dailyXp};
  });

  // Streak & consistency
  const streaks = computeStreaksFromDates(activeDates);
  const activeDaysLast30 = monthlyActivity.filter((d) => d.activitiesCount > 0).length;

  let consistencyPercent: number | null = null;
  if (xpDatesSorted.length > 0) {
    const earliest = new Date(`${xpDatesSorted[0]}T00:00:00Z`).getTime();
    const todayMs = new Date(`${getTodayDateKey()}T00:00:00Z`).getTime();
    const spanDays = Math.min(14, Math.max(1, Math.floor((todayMs - earliest) / 86400000) + 1));
    const recent14 = buildDaySeries(spanDays);
    const activeInSpan = recent14.filter((d) => d.activitiesCount > 0).length;
    consistencyPercent = Math.round((activeInSpan / spanDays) * 100);
  }

  // Week-over-week comparison (this ISO week vs previous ISO week)
  const thisWeekKey = getIsoWeekKey();
  const prevWeekDate = new Date();
  prevWeekDate.setUTCDate(prevWeekDate.getUTCDate() - 7);
  const lastWeekKey = getIsoWeekKey(prevWeekDate);

  let thisWeekXp = 0;
  let lastWeekXp = 0;
  let thisWeekActivities = 0;
  let lastWeekActivities = 0;
  for (const tx of ledger.transactions) {
    const wk = getDateKeyWeekKey(tx.dateKey);
    if (wk === thisWeekKey) {
      thisWeekXp += tx.xpAwarded;
      if (tx.type !== 'quiz_high_score_bonus') thisWeekActivities += 1;
    } else if (wk === lastWeekKey) {
      lastWeekXp += tx.xpAwarded;
      if (tx.type !== 'quiz_high_score_bonus') lastWeekActivities += 1;
    }
  }

  let thisWeekSec = 0;
  let lastWeekSec = 0;
  for (const [dateKey, sec] of Object.entries(ledger.studyTimeByDate)) {
    const wk = getDateKeyWeekKey(dateKey);
    if (wk === thisWeekKey) thisWeekSec += sec;
    else if (wk === lastWeekKey) lastWeekSec += sec;
  }

  const hasPreviousPeriodData = lastWeekActivities > 0 || lastWeekXp > 0 || lastWeekSec > 0;

  return {
    hasAnyActivity,
    hasQuizData,
    hasReliableTimeData,
    totalLearningSeconds,
    totalLearningMinutes,
    studySessionsCount: ledger.studySessionsCount,
    questionsAttempted,
    correctAnswers,
    incorrectAnswers,
    quizAccuracyPercent,
    quizzesCompleted: submittedQuizzes.length,
    topicsCompletedCount: ledger.completedTopics.length,
    challengesCompletedCount: countCompletedChallenges(ledger),
    totalXp: ledger.totalXp,
    coins: ledger.coins,
    levelInfo: computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger)),
    streakInfo: {
      currentStreakDays: streaks.currentStreakDays,
      longestStreakDays: streaks.longestStreakDays,
      activeDaysLast30,
      lastActiveDate: streaks.lastActiveDate,
    },
    consistencyPercent,
    subjectPerformance,
    topicProgress: [...ledger.completedTopics].reverse().slice(0, 50),
    topicsNeedingPractice,
    weeklyActivity,
    monthlyActivity,
    xpOverTime,
    comparison: {
      hasPreviousPeriodData,
      thisWeekXp,
      lastWeekXp,
      xpDelta: thisWeekXp - lastWeekXp,
      thisWeekActivities,
      lastWeekActivities,
      activitiesDelta: thisWeekActivities - lastWeekActivities,
      thisWeekMinutes: thisWeekSec > 0 ? Math.round(thisWeekSec / 60) : null,
      lastWeekMinutes: lastWeekSec > 0 ? Math.round(lastWeekSec / 60) : null,
    },
  };
}

function toPublicQuiz(quiz: ServerQuizRecord) {
  return {
    quizId: quiz.quizId,
    kind: quiz.kind,
    subject: quiz.subject,
    topic: quiz.topic,
    title: quiz.title,
    dateKey: quiz.dateKey,
    submitted: quiz.submitted,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: q.options,
    })),
    ...(quiz.submitted
      ? {
          scorePercent: quiz.scorePercent,
          correctCount: quiz.correctCount,
          totalQuestions: quiz.questions.length,
          xpAwarded: quiz.xpAwarded ?? 0,
          bonusXpAwarded: quiz.bonusXpAwarded ?? 0,
          gradedQuestions: quiz.questions.map((q, idx) => ({
            id: q.id,
            prompt: q.prompt,
            options: q.options,
            selectedIndex: quiz.selectedAnswers?.[idx] ?? -1,
            correctIndex: q.correctIndex,
            isCorrect: (quiz.selectedAnswers?.[idx] ?? -1) === q.correctIndex,
            explanation: q.explanation,
          })),
        }
      : {}),
  };
}

interface FirebaseConfigFile {
  projectId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
try {
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseConfigFile;
  if (typeof parsed.projectId === 'string') {
    firebaseProjectId = parsed.projectId;
  }
} catch {
  console.warn('Could not read firebase-applet-config.json for token verification.');
}

const firebaseJWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

interface AuthedUser {
  uid: string;
  emailVerified: boolean;
  email?: string;
}

interface AuthedRequest extends Request {
  authedUser?: AuthedUser;
}

async function verifyFirebaseIdToken(token: string): Promise<AuthedUser | null> {
  if (!token || !firebaseProjectId) {
    return null;
  }
  try {
    const {payload} = await jwtVerify(token, firebaseJWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    const emailVerified = payload.email_verified === true;
    const email =
      emailVerified && typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : undefined;
    if (!uid || !SAFE_ID_PATTERN.test(uid)) {
      return null;
    }
    return {uid, emailVerified, email};
  } catch {
    return null;
  }
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({error: 'Sign in required. Please log in to continue.'});
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token || !firebaseProjectId) {
    res.status(401).json({error: 'Authentication service is not configured.'});
    return;
  }
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({error: 'Your session expired. Please sign in again.'});
    return;
  }
  req.authedUser = verified;
  next();
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

function getUserDir(uid: string): string {
  const resolved = path.resolve(MATERIALS_BASE_DIR, uid);
  if (!resolved.startsWith(MATERIALS_BASE_DIR + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

function getMaterialPaths(uid: string, materialId: string, ext?: string) {
  if (!SAFE_ID_PATTERN.test(uid) || !SAFE_ID_PATTERN.test(materialId)) {
    throw new Error('Invalid identifier.');
  }
  const userDir = getUserDir(uid);
  const metaPath = path.resolve(userDir, `${materialId}.meta.json`);
  if (!metaPath.startsWith(userDir + path.sep)) {
    throw new Error('Invalid metadata path.');
  }
  let dataPath = '';
  if (ext) {
    const safeExt = ext.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 8);
    dataPath = path.resolve(userDir, `${materialId}.${safeExt}`);
    if (!dataPath.startsWith(userDir + path.sep)) {
      throw new Error('Invalid file path.');
    }
  }
  return {userDir, metaPath, dataPath};
}

interface StoredMeta {
  ownerId: string;
  materialId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageExt: string;
  subject: string;
  status?: 'ready' | 'quarantined';
  scanSha256?: string;
}

function detectAllowedFile(buffer: Buffer, originalName: string, declaredMime: string): {
  mimeType: string;
  ext: string;
} | null {
  const lowerName = originalName.toLowerCase();

  // Magic-byte check for PDF
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF') {
    return {mimeType: 'application/pdf', ext: 'pdf'};
  }
  // Magic-byte check for PNG
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return {mimeType: 'image/png', ext: 'png'};
  }
  // Magic-byte check for JPEG
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return {mimeType: 'image/jpeg', ext: 'jpg'};
  }
  // Magic-byte check for WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return {mimeType: 'image/webp', ext: 'webp'};
  }
  // Plain text / markdown validation (reject binary null bytes)
  const isTextExt = lowerName.endsWith('.txt') || lowerName.endsWith('.md');
  const isTextMime =
    declaredMime === 'text/plain' ||
    declaredMime === 'text/markdown' ||
    declaredMime === 'application/octet-stream';
  if (isTextExt && isTextMime) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    if (!sample.includes(0)) {
      return {
        mimeType: lowerName.endsWith('.md') ? 'text/markdown' : 'text/plain',
        ext: lowerName.endsWith('.md') ? 'md' : 'txt',
      };
    }
  }
  return null;
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw).replace(/[^\w.\- ()]/g, '_').trim();
  return (base || 'study-material').slice(0, 180);
}

function extractGeminiError(err: unknown): {status: number; message: string} {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'AI usage limit reached for now. The free tier has temporary rate limits — please wait a minute and try again.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'The AI service key is unavailable or invalid. Please check your configuration in Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: 'The configured AI model could not be reached right now. Please try again shortly.',
    };
  }
  return {
    status: 502,
    message: 'Bot_ brain could not reach the AI service right now. Please try again in a moment.',
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {fileSize: MAX_UPLOAD_BYTES, files: 1},
});

const assetModelUpload = multer({
  storage: multer.memoryStorage(),
  limits: {fileSize: ASSET_LIMITS.maxModelBytes, files: ASSET_LIMITS.maxBundleFiles},
});

const assetImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {fileSize: ASSET_LIMITS.maxImageBytes, files: 1},
});

function streamFileWithRanges(
  req: Request,
  res: Response,
  filePath: string,
  mimeType: string,
  cacheControl = 'public, max-age=3600',
  downloadName?: string,
) {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size <= 0) {
      res.status(404).json({error: 'Asset file is empty or unavailable on server.'});
      return;
    }
  } catch {
    res.status(404).json({error: 'Asset file is not present on server.'});
    return;
  }

  const totalSize = stat.size;
  const etag = `W/"${totalSize.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  res.setHeader('Content-Type', mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', cacheControl);
  if (downloadName) {
    res.setHeader('Content-Disposition', `inline; filename="${downloadName.replace(/"/g, '')}"`);
  }
  if (!req.headers.range && respondIfEtagMatches(req, res, etag)) {
    return;
  }
  res.setHeader('ETag', etag);

  const rangeHeader = req.headers.range;
  if (rangeHeader && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
    const parts = rangeHeader.replace(/^bytes=/, '').split('-');
    const startRaw = parts[0] ? Number.parseInt(parts[0], 10) : 0;
    const endRaw = parts[1] ? Number.parseInt(parts[1], 10) : totalSize - 1;
    if (
      !Number.isSafeInteger(startRaw) ||
      !Number.isSafeInteger(endRaw) ||
      startRaw < 0 ||
      endRaw < startRaw ||
      startRaw >= totalSize
    ) {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.end();
      return;
    }
    const clampedEnd = Math.min(totalSize - 1, endRaw);
    const chunkLen = clampedEnd - startRaw + 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes ${startRaw}-${clampedEnd}/${totalSize}`);
    res.setHeader('Content-Length', String(chunkLen));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath, {start: startRaw, end: clampedEnd});
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).json({error: 'Failed reading asset range.'});
      else res.end();
    });
    stream.pipe(res);
    return;
  }

  res.status(200);
  res.setHeader('Content-Length', String(totalSize));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.status(500).json({error: 'Failed streaming asset file.'});
    else res.end();
  });
  stream.pipe(res);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const generalApiLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 240,
    keyPrefix: 'api',
  });
  const aiHeavyLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    keyPrefix: 'ai',
  });
  const uploadLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    keyPrefix: 'upload',
  });
  const aiConcurrencyLimiter = new ConcurrencyLimiter(8);

  app.use(securityHeadersMiddleware);
  app.use(structuredRequestLogger);
  app.use(sameOriginGuardMiddleware);
  app.use('/api', generalApiLimiter.middleware());
  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      environment: APP_ENV,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      maxUploadBytes: MAX_UPLOAD_BYTES,
    });
  });

  app.get('/api/health/live', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      status: 'live',
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/health/ready', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const storageReady = checkDataDirWritable();
    const aiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    const mem = process.memoryUsage();
    const ready = storageReady;
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'degraded',
      environment: APP_ENV,
      checks: {
        storageWritable: storageReady,
        aiConfigured,
        authConfigured: Boolean(firebaseProjectId),
        rateLimitActive: true,
        malwareScanActive: true,
      },
      operational: {
        inFlightAi: aiConcurrencyLimiter.inFlight,
        quarantinedFiles: countQuarantinedFiles(DATA_BASE_DIR),
      },
      uptimeSec: Math.round(process.uptime()),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/config/flags', (req: Request, res: Response) => {
    const body = JSON.stringify({
      environment: APP_ENV,
      flags: loadFeatureFlags(),
    });
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (respondIfEtagMatches(req, res, computeWeakEtag(body))) {
      return;
    }
    res.send(body);
  });

  app.post('/api/admin/flags', requireAuth, (req: AuthedRequest, res: Response) => {
    const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    if (!adminEmail || !req.authedUser?.emailVerified || req.authedUser.email !== adminEmail) {
      res.status(403).json({error: 'Administrator authorization required.'});
      return;
    }
    const body = req.body as {flags?: unknown};
    if (!body || typeof body !== 'object' || !body.flags || typeof body.flags !== 'object') {
      res.status(400).json({error: 'Expected a flags object in request body.'});
      return;
    }
    const current = loadFeatureFlags();
    const incoming = body.flags as Record<string, unknown>;
    const updated: FeatureFlagsMap = {...current};
    for (const key of FEATURE_FLAG_KEYS) {
      if (typeof incoming[key] === 'boolean') {
        updated[key] = incoming[key] as boolean;
      }
    }
    try {
      saveFeatureFlags(updated);
      res.json({environment: APP_ENV, flags: updated});
    } catch {
      res.status(500).json({error: 'Could not persist feature flag update.'});
    }
  });

  app.post('/api/client-error', (req: Request, res: Response) => {
    const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
      .split(',')[0]
      .trim()
      .slice(0, 64);
    if (!allowClientErrorReport(clientIp)) {
      res.status(429).json({error: 'Too many diagnostic reports.'});
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sanitized = {
      source: redactSensitiveText(body.source || 'client', 80),
      severity: body.severity === 'fatal' || body.severity === 'warning' ? body.severity : 'error',
      name: redactSensitiveText(body.name || 'Error', 80),
      message: redactSensitiveText(body.message || 'Unknown client error', 400),
      route: redactSensitiveText(body.route || '/', 120),
      timestamp: new Date().toISOString(),
    };
    if (/WebSocket closed without opened\.?/i.test(sanitized.message)) {
      res.status(204).end();
      return;
    }
    console.error('[client-error]', JSON.stringify(sanitized));
    res.status(204).end();
  });

  // Strictly allowlisted chunked GLB endpoint so large models (>32 MiB) stream safely
  // as binary model/gltf-binary slices without relying on proxy Range forwarding.
  const MAX_GLB_CHUNK_BYTES = 8 * 1024 * 1024;

  const handleGlbChunk = (req: Request, res: Response) => {
    const heroId = String(req.params.heroId || '').trim();
    const relPath = Object.prototype.hasOwnProperty.call(BUILTIN_HERO_MODEL_PATHS, heroId)
      ? BUILTIN_HERO_MODEL_PATHS[heroId]
      : null;
    if (!relPath) {
      res.status(404).json({error: `Unknown hero GLB asset "${heroId}".`});
      return;
    }

    const resolvedPath = resolveStaticAssetFile(relPath);
    if (!resolvedPath) {
      res.status(404).json({
        error: `Hero GLB file is not present on server.`,
        path: `/${relPath}`,
      });
      return;
    }

    let totalSize = 0;
    try {
      const stat = fs.statSync(resolvedPath);
      if (!stat.isFile() || stat.size < 12) {
        res.status(404).json({error: 'Hero GLB file is empty or invalid.', path: `/${relPath}`});
        return;
      }
      // Verify GLB binary magic header before streaming slices
      const fd = fs.openSync(resolvedPath, 'r');
      const header = Buffer.alloc(12);
      try {
        fs.readSync(fd, header, 0, 12, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (header.readUInt32LE(0) !== 0x46546c67 || header.readUInt32LE(4) !== 2) {
        res.status(500).json({error: 'Hero GLB file on disk failed binary header validation.', path: `/${relPath}`});
        return;
      }
      totalSize = stat.size;
    } catch {
      res.status(500).json({error: 'Could not read hero GLB metadata.', path: `/${relPath}`});
      return;
    }

    const startRaw = Number.parseInt(String(req.query.start ?? '0'), 10);
    if (!Number.isSafeInteger(startRaw) || startRaw < 0 || startRaw >= totalSize) {
      res.status(400).json({error: 'Invalid chunk start offset.'});
      return;
    }

    const defaultEnd = Math.min(totalSize - 1, startRaw + 4 * 1024 * 1024 - 1);
    const endRaw =
      req.query.end !== undefined ? Number.parseInt(String(req.query.end), 10) : defaultEnd;
    if (!Number.isSafeInteger(endRaw) || endRaw < startRaw) {
      res.status(400).json({error: 'Invalid chunk end offset.'});
      return;
    }

    const clampedEnd = Math.min(totalSize - 1, endRaw);
    const chunkLen = clampedEnd - startRaw + 1;
    if (chunkLen > MAX_GLB_CHUNK_BYTES) {
      res.status(400).json({error: `Chunk exceeds ${MAX_GLB_CHUNK_BYTES} bytes.`});
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Content-Length', String(chunkLen));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Total-Size', String(totalSize));
    res.setHeader('X-Chunk-Start', String(startRaw));
    res.setHeader('X-Chunk-End', String(clampedEnd));
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(resolvedPath, {start: startRaw, end: clampedEnd});
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({error: 'Failed reading hero GLB chunk.'});
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  };
  app.get('/api/assets/glb-chunk/:heroId', handleGlbChunk);
  app.head('/api/assets/glb-chunk/:heroId', handleGlbChunk);

  // Unified asset manifest (built-in real disk status + authenticated user's custom uploaded assets)
  app.get('/api/assets/manifest', async (req: Request, res: Response) => {
    let ownerId: string | undefined;
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      const token = header.slice('Bearer '.length).trim();
      if (token && firebaseProjectId) {
        const verified = await verifyFirebaseIdToken(token);
        if (verified) {
          ownerId = verified.uid;
        }
      }
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildAssetManifestResponse(ownerId));
  });

  // Upload a custom 3D model (.glb or .gltf + companion .bin / PNG / JPEG / WebP textures)
  app.post('/api/assets/models/upload', requireAuth, uploadLimiter.middleware(), (req: AuthedRequest, res: Response) => {
    assetModelUpload.array('files', ASSET_LIMITS.maxBundleFiles)(req, res, (multerErr: unknown) => {
      if (multerErr) {
        const msg = multerErr instanceof Error ? multerErr.message : String(multerErr);
        const isTooLarge = msg.toLowerCase().includes('large') || msg.toLowerCase().includes('file_size');
        res.status(isTooLarge ? 413 : 400).json({
          error: isTooLarge
            ? `Model file exceeds the ${Math.round(ASSET_LIMITS.maxModelBytes / (1024 * 1024))} MB limit.`
            : 'Model upload failed. Please check the selected files and try again.',
        });
        return;
      }

      const user = req.authedUser;
      if (!user) {
        res.status(401).json({error: 'Sign in required.'});
        return;
      }
      if (!user.emailVerified) {
        res.status(403).json({error: 'Please verify your email address before uploading 3D models.'});
        return;
      }

      const characterId = typeof req.body?.characterId === 'string' ? req.body.characterId.trim() : '';
      const uploadedFiles = Array.isArray(req.files) ? req.files : [];
      let relativePaths: string[] = [];
      if (typeof req.body?.relativePaths === 'string') {
        try {
          const parsed = JSON.parse(req.body.relativePaths);
          if (Array.isArray(parsed)) {
            relativePaths = parsed.map((v) => String(v || ''));
          }
        } catch {
          relativePaths = [];
        }
      }

      // Malware / suspicious payload scan before persisting any uploaded 3D model bundle
      for (const f of uploadedFiles) {
        const scan = scanUploadedBuffer(f.buffer, {mimeType: f.mimetype, originalName: f.originalname});
        if (!scan.clean) {
          const {quarantineId} = quarantineBuffer(DATA_BASE_DIR, user.uid, f.originalname, f.buffer, scan);
          console.warn(
            '[upload-quarantine]',
            JSON.stringify({quarantineId, threatCode: scan.threatCode, kind: 'model', timestamp: new Date().toISOString()}),
          );
          res.status(422).json({
            error: scan.reason || 'Uploaded model file failed safety screening and was quarantined.',
            quarantined: true,
            quarantineId,
          });
          return;
        }
      }

      const result = storeUploadedModelBundle({
        ownerId: user.uid,
        characterId,
        files: uploadedFiles.map((f) => ({
          originalname: f.originalname,
          mimetype: f.mimetype,
          buffer: f.buffer,
        })),
        relativePaths,
      });

      if (!result.ok) {
        res.status(result.status).json({
          error: result.error,
          validationReport: result.report,
        });
        return;
      }

      res.status(result.deduplicated ? 200 : 201).json({
        entry: result.entry,
        deduplicated: result.deduplicated,
      });
    });
  });

  // Upload a custom PNG / JPEG / WebP character portrait or texture image
  app.post('/api/assets/images/upload', requireAuth, uploadLimiter.middleware(), (req: AuthedRequest, res: Response) => {
    assetImageUpload.single('file')(req, res, (multerErr: unknown) => {
      if (multerErr) {
        const msg = multerErr instanceof Error ? multerErr.message : String(multerErr);
        const isTooLarge = msg.toLowerCase().includes('large') || msg.toLowerCase().includes('file_size');
        res.status(isTooLarge ? 413 : 400).json({
          error: isTooLarge
            ? `Image file exceeds the ${Math.round(ASSET_LIMITS.maxImageBytes / (1024 * 1024))} MB limit.`
            : 'Image upload failed. Please check the file and try again.',
        });
        return;
      }

      const user = req.authedUser;
      if (!user) {
        res.status(401).json({error: 'Sign in required.'});
        return;
      }
      if (!user.emailVerified) {
        res.status(403).json({error: 'Please verify your email address before uploading images.'});
        return;
      }

      const characterId = typeof req.body?.characterId === 'string' ? req.body.characterId.trim() : '';
      const file = req.file;
      if (!file) {
        res.status(400).json({error: 'No image file received. Choose a PNG, JPEG, or WebP file.'});
        return;
      }

      const imageScan = scanUploadedBuffer(file.buffer, {mimeType: file.mimetype, originalName: file.originalname});
      if (!imageScan.clean) {
        const {quarantineId} = quarantineBuffer(DATA_BASE_DIR, user.uid, file.originalname, file.buffer, imageScan);
        console.warn(
          '[upload-quarantine]',
          JSON.stringify({quarantineId, threatCode: imageScan.threatCode, kind: 'image', timestamp: new Date().toISOString()}),
        );
        res.status(422).json({
          error: imageScan.reason || 'Uploaded image failed safety screening and was quarantined.',
          quarantined: true,
          quarantineId,
        });
        return;
      }

      const result = storeUploadedImage({
        ownerId: user.uid,
        characterId,
        file: {
          originalname: file.originalname,
          mimetype: file.mimetype,
          buffer: file.buffer,
        },
      });

      if (!result.ok) {
        res.status(result.status).json({error: result.error});
        return;
      }

      res.status(result.deduplicated ? 200 : 201).json({
        entry: result.entry,
        deduplicated: result.deduplicated,
      });
    });
  });

  // Serve persisted custom uploaded model/companion/image files with proper MIME types & Range 206 support
  const handleCustomAssetFile = (req: Request, res: Response) => {
    const kindParam = String(req.params.kind || '').trim();
    const assetId = String(req.params.assetId || '').trim();
    const rawFilename = String((req.params as Record<string, string>)[0] || '').trim();

    if ((kindParam !== 'model' && kindParam !== 'image') || !isSafeAssetId(assetId)) {
      res.status(400).json({error: 'Invalid asset identifier.'});
      return;
    }

    const safeName = sanitizeRelativeSubpath(rawFilename);
    if (!safeName) {
      res.status(400).json({error: 'Invalid asset file path.'});
      return;
    }

    const found = getCustomAssetFilePath(kindParam, assetId, safeName);
    if (!found) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).json({
        error: 'Uploaded asset file is not present on server.',
        path: `/api/assets/files/${kindParam}/${assetId}/${safeName}`,
      });
      return;
    }

    const mimeType = getMimeTypeForFilename(safeName);
    streamFileWithRanges(req, res, found.filePath, mimeType, 'public, max-age=86400');
  };
  app.get('/api/assets/files/:kind/:assetId/*', handleCustomAssetFile);
  app.head('/api/assets/files/:kind/:assetId/*', handleCustomAssetFile);

  // Delete a custom uploaded asset owned by the authenticated user (never deletes built-in assets)
  app.delete('/api/assets/custom/:assetId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    const assetId = String(req.params.assetId || '').trim();
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    const existing = findCustomAssetById(assetId);
    if (!existing) {
      res.status(404).json({error: 'Custom asset not found.'});
      return;
    }
    const result = deleteCustomAsset(user.uid, assetId);
    if (!result.ok) {
      res.status(result.status).json({error: result.error});
      return;
    }
    res.json({deleted: true, assetId});
  });

  // Upload a private study document for the authenticated student
  app.post('/api/materials/upload', requireAuth, uploadLimiter.middleware(), (req: AuthedRequest, res: Response) => {
    upload.single('file')(req, res, (multerErr: unknown) => {
      if (multerErr) {
        const message =
          multerErr instanceof Error && multerErr.message.toLowerCase().includes('large')
            ? 'File is too large. Maximum allowed size is 5 MB.'
            : 'Upload failed. Please check the file and try again.';
        res.status(400).json({error: message});
        return;
      }

      const user = req.authedUser;
      if (!user) {
        res.status(401).json({error: 'Sign in required.'});
        return;
      }
      if (!user.emailVerified) {
        res.status(403).json({error: 'Please verify your email address before uploading materials.'});
        return;
      }

      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({error: 'No file received. Choose a PDF, image, TXT, or MD document.'});
        return;
      }

      const detected = detectAllowedFile(file.buffer, file.originalname, file.mimetype);
      if (!detected) {
        res.status(400).json({
          error:
            'Unsupported or invalid file format. Please upload a valid PDF, PNG, JPG, WEBP, TXT, or MD file (up to 5 MB).',
        });
        return;
      }

      const rawSubject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
      const subject = (rawSubject || 'General').slice(0, 60);
      const materialId = `mat_${crypto.randomBytes(12).toString('hex')}`;
      const safeName = sanitizeFileName(file.originalname);

      const scan = scanUploadedBuffer(file.buffer, {
        mimeType: detected.mimeType,
        ext: detected.ext,
        originalName: file.originalname,
      });
      if (!scan.clean) {
        const {quarantineId} = quarantineBuffer(DATA_BASE_DIR, user.uid, file.originalname, file.buffer, scan);
        console.warn(
          '[upload-quarantine]',
          JSON.stringify({
            quarantineId,
            threatCode: scan.threatCode,
            kind: 'material',
            ext: detected.ext,
            timestamp: new Date().toISOString(),
          }),
        );
        res.status(422).json({
          error: scan.reason || 'Uploaded document failed safety screening and was quarantined.',
          status: 'quarantined',
          quarantineId,
        });
        return;
      }

      try {
        const {userDir, metaPath, dataPath} = getMaterialPaths(user.uid, materialId, detected.ext);
        fs.mkdirSync(userDir, {recursive: true});

        const writtenBytes = atomicWriteFile(dataPath, file.buffer);
        const meta: StoredMeta = {
          ownerId: user.uid,
          materialId,
          fileName: safeName,
          mimeType: detected.mimeType,
          sizeBytes: writtenBytes,
          storageExt: detected.ext,
          subject,
          status: 'ready',
          scanSha256: scan.sha256,
        };
        atomicWriteFile(metaPath, JSON.stringify(meta, null, 2));

        let previewText = '';
        if (detected.mimeType === 'text/plain' || detected.mimeType === 'text/markdown') {
          previewText = file.buffer.toString('utf8').slice(0, 1200);
        }

        res.status(201).json({
          materialId,
          fileName: safeName,
          mimeType: detected.mimeType,
          sizeBytes: writtenBytes,
          storageExt: detected.ext,
          subject,
          previewText,
          status: 'ready',
        });
      } catch {
        res.status(500).json({error: 'Could not save the uploaded file on the server.'});
      }
    });
  });

  // Stream a private study document back to its authenticated owner
  app.get('/api/materials/:materialId/file', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    const materialId = typeof req.params.materialId === 'string' ? req.params.materialId : '';
    if (!user || !SAFE_ID_PATTERN.test(materialId)) {
      res.status(400).json({error: 'Invalid material ID.'});
      return;
    }
    try {
      const {metaPath} = getMaterialPaths(user.uid, materialId);
      if (!fs.existsSync(metaPath)) {
        res.status(404).json({
          error: 'This file is not currently available on the server. Please upload it again.',
        });
        return;
      }
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredMeta;
      if (meta.ownerId !== user.uid) {
        res.status(403).json({error: 'You do not have access to this material.'});
        return;
      }
      if (meta.status === 'quarantined') {
        res.status(403).json({error: 'This file is quarantined and cannot be opened.'});
        return;
      }
      const {dataPath} = getMaterialPaths(user.uid, materialId, meta.storageExt);
      if (!fs.existsSync(dataPath)) {
        res.status(404).json({
          error: 'This file is missing from server storage. Please upload it again.',
        });
        return;
      }
      streamFileWithRanges(req, res, dataPath, meta.mimeType, 'private, no-store', meta.fileName);
    } catch {
      res.status(500).json({error: 'Could not open this study material.'});
    }
  });

  // Delete a private study document owned by the authenticated student
  app.delete('/api/materials/:materialId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    const materialId = typeof req.params.materialId === 'string' ? req.params.materialId : '';
    if (!user || !SAFE_ID_PATTERN.test(materialId)) {
      res.status(400).json({error: 'Invalid material ID.'});
      return;
    }
    try {
      const {metaPath} = getMaterialPaths(user.uid, materialId);
      if (fs.existsSync(metaPath)) {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredMeta;
        if (meta.ownerId !== user.uid) {
          res.status(403).json({error: 'You do not have permission to delete this material.'});
          return;
        }
        const {dataPath} = getMaterialPaths(user.uid, materialId, meta.storageExt);
        if (fs.existsSync(dataPath)) {
          fs.unlinkSync(dataPath);
        }
        fs.unlinkSync(metaPath);
      }
      res.json({deleted: true});
    } catch {
      res.status(500).json({error: 'Could not remove the file from server storage.'});
    }
  });

  // Adaptive AI Tutor powered by Gemini server-side (supports optional owner-private study material)
  app.post(
    '/api/tutor/chat',
    requireAuth,
    aiHeavyLimiter.middleware(),
    aiConcurrencyLimiter.middleware(),
    async (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before using the AI Tutor.'});
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'The Gemini AI service is not configured yet. Please check Settings > Secrets to enable GEMINI_API_KEY.',
      });
      return;
    }

    const body = req.body ?? {};
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 4000) {
      res.status(400).json({error: 'Please enter a question between 1 and 4,000 characters.'});
      return;
    }

    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim().slice(0, 60)
        : 'General';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 100) : '';
    const materialId = typeof body.materialId === 'string' ? body.materialId.trim() : '';

    const student = body.student ?? {};
    const studentName =
      typeof student.displayName === 'string' ? student.displayName.trim().slice(0, 60) : 'Student';
    const studentAge =
      typeof student.age === 'number' && student.age >= 5 && student.age <= 25
        ? Math.floor(student.age)
        : null;
    const classLevel =
      typeof student.classLevel === 'string' ? student.classLevel.trim().slice(0, 40) : '';
    const learningStyle =
      typeof student.learningStyle === 'string' ? student.learningStyle.trim().slice(0, 30) : 'step_by_step';

    const styleGuidance: Record<string, string> = {
      simple: 'Use very simple everyday words, short sentences, and relatable analogies.',
      step_by_step: 'Break every explanation into clear numbered steps with a quick recap at the end.',
      visual: 'Describe mental pictures, diagrams, tables, or structured visual layouts clearly.',
      practice: 'Explain briefly, then offer 1–2 short practice questions with hints so the student learns actively.',
    };

    const systemInstruction = [
      'You are Bot_ brain, a warm, encouraging, patient AI student learning companion.',
      `Student name: ${studentName}.`,
      studentAge ? `Student age: ${studentAge}.` : '',
      classLevel ? `Current class/grade: ${classLevel}.` : '',
      `Active subject: ${subject}.`,
      topic ? `Focus topic: ${topic}.` : '',
      `Teaching style preference: ${styleGuidance[learningStyle] || styleGuidance.step_by_step}`,
      'Match your vocabulary, examples, and depth to the student age and class level.',
      'Explain clearly using plain readable markdown (short paragraphs, bullet points, or numbered steps when helpful).',
      'If a study material is attached, answer strictly based on what is actually inside it and say clearly if the document does not cover a detail.',
      'Never ask for personal data like full address, phone number, or full date of birth.',
      'Keep answers focused, accurate, and encouraging without excessive length.',
    ]
      .filter(Boolean)
      .join('\n');

    // Load optional private study material belonging strictly to the authenticated student
    let attachmentBlock: Record<string, unknown> | null = null;
    let attachedName = '';
    if (materialId) {
      if (!SAFE_ID_PATTERN.test(materialId)) {
        res.status(400).json({error: 'Invalid study material reference.'});
        return;
      }
      try {
        const {metaPath} = getMaterialPaths(user.uid, materialId);
        if (!fs.existsSync(metaPath)) {
          res.status(404).json({
            error:
              'The selected study material could not be found on the server. Please re-upload it in Study Materials before asking questions about it.',
          });
          return;
        }
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredMeta;
        if (meta.ownerId !== user.uid) {
          res.status(403).json({error: 'You do not have access to this study material.'});
          return;
        }
        const {dataPath} = getMaterialPaths(user.uid, materialId, meta.storageExt);
        if (!fs.existsSync(dataPath)) {
          res.status(404).json({
            error:
              'The selected file is no longer present on the server. Please re-upload it in Study Materials.',
          });
          return;
        }
        attachedName = meta.fileName;
        const bytes = fs.readFileSync(dataPath);
        if (meta.mimeType === 'application/pdf') {
          attachmentBlock = {
            type: 'document',
            mime_type: 'application/pdf',
            data: bytes.toString('base64'),
          };
        } else if (meta.mimeType.startsWith('image/')) {
          attachmentBlock = {
            type: 'image',
            mime_type: meta.mimeType,
            data: bytes.toString('base64'),
          };
        } else {
          const textContent = bytes.toString('utf8').slice(0, 20000);
          attachmentBlock = {
            type: 'text',
            text: `Study material "${meta.fileName}":\n---\n${textContent}\n---`,
          };
        }
      } catch {
        res.status(500).json({error: 'Failed to read the selected study material for tutoring.'});
        return;
      }
    }

    // Build bounded stateless conversation input for context continuity
    const rawHistory = Array.isArray(body.history) ? body.history.slice(-12) : [];
    const transcriptParts: string[] = [];
    for (const item of rawHistory) {
      if (
        item &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim()
      ) {
        const label = item.role === 'user' ? 'Student' : 'Bot_ brain';
        transcriptParts.push(`${label}: ${item.content.trim().slice(0, 2500)}`);
      }
    }

    const promptLines = [
      transcriptParts.length > 0
        ? `Previous conversation context:\n${transcriptParts.join('\n\n')}\n\nCurrent student question:`
        : 'Student question:',
      message,
    ].join('\n');

    const inputPayload = attachmentBlock
      ? [
          attachmentBlock,
          {
            type: 'text',
            text: `${promptLines}\n\n(Use the attached study material "${attachedName}" as primary context.)`,
          },
        ]
      : promptLines;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: inputPayload as unknown as string,
        system_instruction: systemInstruction,
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({
          error: 'The AI tutor returned an empty response. Please try rephrasing your question.',
        });
        return;
      }

      // Server-validated XP award:
      // - AI-assisted study-material session (+15 XP, once per material per day, capped)
      // - Valid AI Tutor question (+10 XP, unique normalized question per day, capped)
      let xpReward = null;
      const normalizedMsg = message.toLowerCase().replace(/\s+/g, ' ').trim();
      if (normalizedMsg.length >= 8) {
        try {
          const ledger = loadXpLedger(user.uid);
          const today = getTodayDateKey();
          const dayCount = ledger.dailyCounts[today] ?? {};

          if (attachedName && materialId) {
            const eventKey = `sm:${today}:${materialId}`;
            const alreadyAwarded = ledger.awardedKeys.includes(eventKey);
            if (!alreadyAwarded && (dayCount.material ?? 0) < DAILY_MATERIAL_XP_CAP) {
              xpReward = awardXpInLedger(ledger, {
                eventKey,
                type: 'study_material_session',
                detail: `Studied "${attachedName}" with AI Tutor`,
                subject,
                dateKey: today,
              });
              if (xpReward.awarded) {
                ledger.dailyCounts[today] = {...dayCount, material: (dayCount.material ?? 0) + 1};
                saveXpLedger(ledger);
              }
            } else if (!alreadyAwarded) {
              const info = computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger));
              xpReward = {
                awarded: false,
                duplicate: false,
                xpAwarded: 0,
                coinsAwarded: 0,
                coins: ledger.coins,
                type: 'study_material_session' as const,
                label: XP_ACTION_LABELS.study_material_session,
                totalXp: ledger.totalXp,
                levelInfo: info,
                previousLevel: info.level,
                leveledUp: false,
                transaction: null,
                reason: `Daily limit of ${DAILY_MATERIAL_XP_CAP} study-session XP rewards reached.`,
              };
            }
          } else {
            const eventKey = `tq:${today}:${shortHash(normalizedMsg)}`;
            const alreadyAwarded = ledger.awardedKeys.includes(eventKey);
            if (!alreadyAwarded && (dayCount.tutor ?? 0) < DAILY_TUTOR_XP_CAP) {
              xpReward = awardXpInLedger(ledger, {
                eventKey,
                type: 'tutor_question',
                detail: message.length > 70 ? `${message.slice(0, 67)}...` : message,
                subject,
                dateKey: today,
              });
              if (xpReward.awarded) {
                ledger.dailyCounts[today] = {...dayCount, tutor: (dayCount.tutor ?? 0) + 1};
                saveXpLedger(ledger);
              }
            } else if (!alreadyAwarded) {
              const info = computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger));
              xpReward = {
                awarded: false,
                duplicate: false,
                xpAwarded: 0,
                coinsAwarded: 0,
                coins: ledger.coins,
                type: 'tutor_question' as const,
                label: XP_ACTION_LABELS.tutor_question,
                totalXp: ledger.totalXp,
                levelInfo: info,
                previousLevel: info.level,
                leveledUp: false,
                transaction: null,
                reason: `Daily limit of ${DAILY_TUTOR_XP_CAP} AI Tutor question XP rewards reached.`,
              };
            }
          }
        } catch {
          // Non-fatal: still return the AI Tutor answer even if ledger persistence fails
        }
      }

      res.json({
        reply: answer,
        materialUsed: attachedName || null,
        xpReward,
      });
    } catch (err) {
      const {status, message: friendlyMsg} = extractGeminiError(err);
      res.status(status).json({error: friendlyMsg});
    }
  });

  // Authoritative XP summary endpoint
  app.get('/api/xp/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      res.json(buildXpSummary(ledger));
    } catch {
      res.status(500).json({error: 'Could not load your XP progression right now.'});
    }
  });

  // Mark a learning topic complete (+25 XP, deduplicated per subject + topic)
  app.post('/api/xp/complete-topic', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before earning XP.'});
      return;
    }

    const body = req.body ?? {};
    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim().slice(0, 60)
        : 'General';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 100) : '';
    if (!topic || topic.length < 2) {
      res.status(400).json({error: 'Enter a topic name (at least 2 characters) to mark complete.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const normKey = `${subject.toLowerCase()}::${topic.toLowerCase().replace(/\s+/g, ' ')}`;
      const eventKey = `tc:${shortHash(normKey)}`;
      const result = awardXpInLedger(ledger, {
        eventKey,
        type: 'topic_complete',
        detail: `Completed "${topic}"`,
        subject,
      });

      if (result.awarded) {
        ledger.completedTopics.push({
          key: eventKey,
          subject,
          topic,
          completedAt: new Date().toISOString(),
        });
        saveXpLedger(ledger);
      }

      res.json({
        xpReward: result,
        alreadyCompleted: result.duplicate,
        summary: buildXpSummary(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not record topic completion right now.'});
    }
  });

  // Claim weekly learning goal (+100 XP, validated server-side from real weekly activity count)
  app.post('/api/xp/claim-weekly-goal', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before claiming XP.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const weekly = buildWeeklyProgress(ledger);

      if (weekly.claimed) {
        res.json({
          xpReward: {
            awarded: false,
            duplicate: true,
            xpAwarded: 0,
            type: 'weekly_goal',
            label: XP_ACTION_LABELS.weekly_goal,
            totalXp: ledger.totalXp,
            levelInfo: computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger)),
            previousLevel: computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger)).level,
            leveledUp: false,
            transaction: null,
          },
          summary: buildXpSummary(ledger),
        });
        return;
      }

      if (weekly.completedCount < WEEKLY_GOAL_TARGET) {
        res.status(400).json({
          error: `Complete ${WEEKLY_GOAL_TARGET - weekly.completedCount} more learning activities this week to unlock the +100 XP weekly goal bonus.`,
        });
        return;
      }

      const result = awardXpInLedger(ledger, {
        eventKey: `wg:${weekly.weekKey}`,
        type: 'weekly_goal',
        detail: `Completed ${weekly.completedCount} learning activities (${weekly.weekKey})`,
        subject: 'General',
      });
      if (result.awarded) {
        saveXpLedger(ledger);
      }

      res.json({
        xpReward: result,
        summary: buildXpSummary(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not claim weekly bonus right now.'});
    }
  });

  // Generate a Practice Quiz or Daily Learning Challenge (answers stored strictly server-side!)
  app.post(
    '/api/quiz/generate',
    requireAuth,
    aiHeavyLimiter.middleware(),
    aiConcurrencyLimiter.middleware(),
    async (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before starting quizzes.'});
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'The Gemini AI service is not configured yet. Please check Settings > Secrets to enable GEMINI_API_KEY.',
      });
      return;
    }

    const body = req.body ?? {};
    const kind = body.kind === 'daily_challenge' ? 'daily_challenge' : 'practice_quiz';
    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim().slice(0, 60)
        : 'General';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 100) : '';
    const student = body.student ?? {};
    const studentAge =
      typeof student.age === 'number' && student.age >= 5 && student.age <= 25
        ? Math.floor(student.age)
        : null;
    const classLevel =
      typeof student.classLevel === 'string' ? student.classLevel.trim().slice(0, 40) : '';

    const today = getTodayDateKey();
    const ledger = loadXpLedger(user.uid);

    // Return existing daily challenge for today (prevents re-rolling/farming)
    if (kind === 'daily_challenge') {
      const existing = Object.values(ledger.quizzes).find(
        (q) => q.kind === 'daily_challenge' && q.dateKey === today,
      );
      if (existing) {
        res.json({quiz: toPublicQuiz(existing)});
        return;
      }
    }

    const questionCount = kind === 'daily_challenge' ? 3 : 4;
    const systemInstruction = [
      'You are Bot_ brain, a careful educational quiz writer for students.',
      studentAge ? `Student age: ${studentAge}.` : '',
      classLevel ? `School class: ${classLevel}.` : '',
      `Subject: ${subject}.`,
      topic ? `Topic: ${topic}.` : '',
      'Every question MUST have exactly 4 distinct options, exactly 1 objectively correct answer, and a brief encouraging explanation.',
      'correctIndex must be an integer 0, 1, 2, or 3.',
      'Return strictly valid JSON matching the schema.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input:
          kind === 'daily_challenge'
            ? `Create a ${questionCount}-question Daily Learning Challenge on "${subject}"${topic ? ` focusing on "${topic}"` : ''}. Include a catchy short title and ${questionCount} multiple-choice questions.`
            : `Create a ${questionCount}-question Practice Quiz on "${subject}"${topic ? ` focusing on "${topic}"` : ''}. Include a clear short title and ${questionCount} multiple-choice questions.`,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {type: 'string'},
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    prompt: {type: 'string'},
                    options: {type: 'array', items: {type: 'string'}},
                    correctIndex: {type: 'integer'},
                    explanation: {type: 'string'},
                  },
                  required: ['prompt', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['title', 'questions'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({error: 'Could not generate quiz questions right now. Please try again.'});
        return;
      }

      const parsed = JSON.parse(raw) as {
        title?: string;
        questions?: Array<{
          prompt?: string;
          options?: string[];
          correctIndex?: number;
          explanation?: string;
        }>;
      };

      const validQuestions: ServerQuizQuestion[] = (parsed.questions || [])
        .slice(0, questionCount)
        .filter(
          (q) =>
            typeof q.prompt === 'string' &&
            q.prompt.trim().length > 0 &&
            Array.isArray(q.options) &&
            q.options.length === 4 &&
            typeof q.correctIndex === 'number' &&
            q.correctIndex >= 0 &&
            q.correctIndex <= 3,
        )
        .map((q, idx) => ({
          id: `q_${idx + 1}`,
          prompt: q.prompt!.trim().slice(0, 400),
          options: q.options!.map((o) => String(o).trim().slice(0, 200)),
          correctIndex: Math.floor(q.correctIndex!),
          explanation: typeof q.explanation === 'string' ? q.explanation.trim().slice(0, 300) : '',
        }));

      if (validQuestions.length < 2) {
        res.status(502).json({error: 'Received incomplete quiz questions. Please try again.'});
        return;
      }

      const quizId = `qz_${crypto.randomBytes(8).toString('hex')}`;
      const record: ServerQuizRecord = {
        quizId,
        kind,
        subject,
        topic,
        title:
          typeof parsed.title === 'string' && parsed.title.trim()
            ? parsed.title.trim().slice(0, 120)
            : kind === 'daily_challenge'
              ? `Daily ${subject} Challenge`
              : `${subject} Practice Quiz`,
        dateKey: today,
        createdAt: new Date().toISOString(),
        questions: validQuestions,
        submitted: false,
      };

      ledger.quizzes[quizId] = record;
      // Keep stored quizzes bounded to last 60 to keep ledger lean
      const quizKeys = Object.keys(ledger.quizzes);
      if (quizKeys.length > 60) {
        for (const oldKey of quizKeys.slice(0, quizKeys.length - 60)) {
          delete ledger.quizzes[oldKey];
        }
      }
      saveXpLedger(ledger);

      res.json({quiz: toPublicQuiz(record)});
    } catch (err) {
      const {status, message: friendlyMsg} = extractGeminiError(err);
      res.status(status).json({error: friendlyMsg});
    }
  });

  // Grade a Practice Quiz or Daily Challenge server-side and award XP atomically (idempotent)
  app.post('/api/quiz/submit', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before submitting quizzes.'});
      return;
    }

    const body = req.body ?? {};
    const quizId = typeof body.quizId === 'string' ? body.quizId.trim() : '';
    const answers = Array.isArray(body.answers) ? body.answers : [];

    if (!quizId || !SAFE_ID_PATTERN.test(quizId)) {
      res.status(400).json({error: 'Invalid quiz reference.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const quiz = ledger.quizzes[quizId];
      if (!quiz) {
        res.status(404).json({error: 'Quiz session not found. Please start a fresh quiz.'});
        return;
      }

      // Idempotency: prevent duplicate rewards on repeated submissions or retries
      if (quiz.submitted) {
        const currentInfo = computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger));
        res.json({
          quiz: toPublicQuiz(quiz),
          xpReward: {
            awarded: false,
            duplicate: true,
            xpAwarded: 0,
            type: quiz.kind,
            label: XP_ACTION_LABELS[quiz.kind],
            totalXp: ledger.totalXp,
            levelInfo: currentInfo,
            previousLevel: currentInfo.level,
            leveledUp: false,
            transaction: null,
          },
          summary: buildXpSummary(ledger),
        });
        return;
      }

      if (answers.length !== quiz.questions.length) {
        res.status(400).json({error: 'Please answer every question before submitting.'});
        return;
      }

      const selectedAnswers = answers.map((a: unknown) =>
        typeof a === 'number' && Number.isInteger(a) && a >= 0 && a <= 3 ? a : -1,
      );
      if (selectedAnswers.some((a: number) => a === -1)) {
        res.status(400).json({error: 'Please select a valid option for every question.'});
        return;
      }

      let correctCount = 0;
      quiz.questions.forEach((q, idx) => {
        if (selectedAnswers[idx] === q.correctIndex) correctCount += 1;
      });
      const scorePercent = Math.round((correctCount / quiz.questions.length) * 100);
      const previousLevelBeforeQuiz = computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger)).level;

      let totalAwardedThisSubmit = 0;
      let bonusXpAwarded = 0;
      let mainResult;

      if (quiz.kind === 'daily_challenge') {
        mainResult = awardXpInLedger(ledger, {
          eventKey: `dc:${quiz.dateKey}`,
          type: 'daily_challenge',
          detail: `${quiz.title} (${scorePercent}%)`,
          subject: quiz.subject,
          dateKey: quiz.dateKey,
        });
        totalAwardedThisSubmit += mainResult.xpAwarded;
      } else {
        mainResult = awardXpInLedger(ledger, {
          eventKey: `pq:${quiz.quizId}`,
          type: 'practice_quiz',
          detail: `${quiz.title} (${scorePercent}%)`,
          subject: quiz.subject,
          dateKey: quiz.dateKey,
        });
        totalAwardedThisSubmit += mainResult.xpAwarded;

        if (scorePercent >= 80) {
          const bonusResult = awardXpInLedger(ledger, {
            eventKey: `pq_bonus:${quiz.quizId}`,
            type: 'quiz_high_score_bonus',
            detail: `Scored ${scorePercent}% on "${quiz.title}"`,
            subject: quiz.subject,
            dateKey: quiz.dateKey,
          });
          bonusXpAwarded = bonusResult.xpAwarded;
          totalAwardedThisSubmit += bonusResult.xpAwarded;
        }
      }

      const finalLevelInfo = computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger));
      quiz.submitted = true;
      quiz.selectedAnswers = selectedAnswers;
      quiz.scorePercent = scorePercent;
      quiz.correctCount = correctCount;
      quiz.xpAwarded = mainResult.xpAwarded;
      quiz.bonusXpAwarded = bonusXpAwarded;

      saveXpLedger(ledger);

      res.json({
        quiz: toPublicQuiz(quiz),
        xpReward: {
          awarded: totalAwardedThisSubmit > 0,
          duplicate: false,
          xpAwarded: totalAwardedThisSubmit,
          baseXpAwarded: mainResult.xpAwarded,
          bonusXpAwarded,
          type: quiz.kind,
          label:
            bonusXpAwarded > 0
              ? `${XP_ACTION_LABELS[quiz.kind]} + High-Score Bonus`
              : XP_ACTION_LABELS[quiz.kind],
          totalXp: ledger.totalXp,
          levelInfo: finalLevelInfo,
          previousLevel: previousLevelBeforeQuiz,
          leveledUp: finalLevelInfo.level > previousLevelBeforeQuiz,
          transaction: mainResult.transaction,
        },
        summary: buildXpSummary(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not grade your quiz right now. Please try again.'});
    }
  });

  // Visual Explorer: generates an interactive concept diagram + "How it works" + "Why it's interesting"
  // using free-tier gemini-helium (does NOT call paid Nano Banana image generation models).
  app.post(
    '/api/visuals/explore',
    requireAuth,
    aiHeavyLimiter.middleware(),
    aiConcurrencyLimiter.middleware(),
    async (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before using Visual Explorer.'});
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'The Gemini AI service is not configured yet. Please check Settings > Secrets to enable GEMINI_API_KEY.',
      });
      return;
    }

    const body = req.body ?? {};
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    if (!topic || topic.length > 300) {
      res.status(400).json({error: 'Please enter a topic or question between 1 and 300 characters.'});
      return;
    }
    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim().slice(0, 60)
        : 'General';

    const student = body.student ?? {};
    const studentAge =
      typeof student.age === 'number' && student.age >= 5 && student.age <= 25
        ? Math.floor(student.age)
        : null;
    const classLevel =
      typeof student.classLevel === 'string' ? student.classLevel.trim().slice(0, 40) : '';

    const systemInstruction = [
      'You are Bot_ brain, a playful, crystal-clear visual educator for students.',
      studentAge ? `Student age: ${studentAge}.` : '',
      classLevel ? `School class: ${classLevel}.` : '',
      `Subject focus: ${subject}.`,
      'Create a structured visual learning breakdown explaining the topic accurately and memorably.',
      'Return strictly valid JSON matching the requested schema.',
      'Keep every line short, student-friendly, and vivid so it renders beautifully inside a retro visual concept board.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Create a visual concept board explaining "${topic}" for subject "${subject}". Include a short title, a 1-sentence summary, sceneTheme (pick best match from ['space','nature','physics','biology','chemistry','earth','tech','math','history','general']), a punchy keyTakeaway (max 12 words), 4 numbered "how it works" steps, 3 surprising "why it is interesting" facts, 4 visual diagram flow cards (label + short detail + iconKey from ['sparkles','zap','globe','layers','compass','atom','leaf','lightbulb']), and 1 fun curiosity question with its answer hint.`,
        system_instruction: systemInstruction,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {type: 'string'},
              summary: {type: 'string'},
              sceneTheme: {type: 'string'},
              keyTakeaway: {type: 'string'},
              howItWorks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    step: {type: 'string'},
                    detail: {type: 'string'},
                  },
                  required: ['step', 'detail'],
                },
              },
              whyInteresting: {
                type: 'array',
                items: {type: 'string'},
              },
              diagramNodes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: {type: 'string'},
                    detail: {type: 'string'},
                    iconKey: {type: 'string'},
                  },
                  required: ['label', 'detail', 'iconKey'],
                },
              },
              curiosityQuestion: {type: 'string'},
              curiosityAnswer: {type: 'string'},
            },
            required: [
              'title',
              'summary',
              'sceneTheme',
              'keyTakeaway',
              'howItWorks',
              'whyInteresting',
              'diagramNodes',
              'curiosityQuestion',
              'curiosityAnswer',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({error: 'Could not generate the visual breakdown right now. Please try again.'});
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        res.status(502).json({error: 'Received an unexpected format from the AI service. Please try again.'});
        return;
      }

      res.json({
        card: parsed,
        subject,
        topic,
        imageMode: 'illustrated_poster',
      });
    } catch (err) {
      const {status, message: friendlyMsg} = extractGeminiError(err);
      res.status(status).json({error: friendlyMsg});
    }
  });

  // --- Function 6: Learning Challenges ---
  app.get('/api/challenges', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      const weekKey = getIsoWeekKey();
      const subjectsQuery = typeof req.query.subjects === 'string' ? req.query.subjects : '';
      const rawSubjects = subjectsQuery
        ? subjectsQuery
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 6)
        : [];
      const resolved = resolveChallengeSubjects(ledger, rawSubjects, weekKey);
      if (resolved.invalid.length > 0) {
        res.status(400).json({
          error: 'One or more requested subjects are not approved or verified in your learning history.',
        });
        return;
      }
      res.json(buildChallengesResponse(ledger, resolved.subjects));
    } catch {
      res.status(500).json({error: 'Could not load your learning challenges right now.'});
    }
  });

  app.post('/api/challenges/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before claiming challenge rewards.'});
      return;
    }

    const body = req.body ?? {};
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const rawSubjects = Array.isArray(body.subjects)
      ? body.subjects.filter((s: unknown): s is string => typeof s === 'string').slice(0, 6)
      : [];

    if (!challengeId || challengeId.length > 64) {
      res.status(400).json({error: 'Invalid challenge reference.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const weekKey = getIsoWeekKey();
      const resolved = resolveChallengeSubjects(ledger, rawSubjects, weekKey);
      if (resolved.invalid.length > 0) {
        res.status(400).json({
          error: 'One or more challenge subjects are invalid or not verified in your learning history.',
        });
        return;
      }

      const defs = buildActiveChallenges(ledger, resolved.subjects);
      const target = defs.find((d) => d.id === challengeId);
      if (!target) {
        res.status(404).json({error: 'This challenge is not active right now or has expired.'});
        return;
      }

      const eventKey = `ch:${target.id}:${target.periodKey}`;
      if (ledger.awardedKeys.includes(eventKey)) {
        const currentInfo = computeServerLevelProgress(ledger.totalXp, getTotalStudySeconds(ledger));
        res.json({
          xpReward: {
            awarded: false,
            duplicate: true,
            xpAwarded: 0,
            coinsAwarded: 0,
            coins: ledger.coins,
            type: target.category === 'weekly' ? 'weekly_goal' : 'daily_challenge',
            label: target.title,
            totalXp: ledger.totalXp,
            levelInfo: currentInfo,
            previousLevel: currentInfo.level,
            leveledUp: false,
            transaction: null,
          },
          challengesData: buildChallengesResponse(ledger, resolved.subjects),
          summary: buildXpSummary(ledger),
        });
        return;
      }

      if (target.currentProgress < target.targetProgress) {
        res.status(400).json({
          error: `Complete the objective first (${target.currentProgress}/${target.targetProgress}). Rewards are only unlocked after verified completion.`,
        });
        return;
      }

      const xpResult = awardXpInLedger(ledger, {
        eventKey,
        type: target.category === 'weekly' ? 'weekly_goal' : 'daily_challenge',
        detail: `${target.title} (${target.difficulty})`,
        subject: target.subject,
        dateKey: getTodayDateKey(),
        customXpAmount: target.xpReward,
        customCoinAmount: target.coinReward,
        customLabel: `Challenge: ${target.title}`,
      });

      if (xpResult.awarded) {
        if (target.category === 'subject' && !ledger.weeklyChallengeSubjects?.[weekKey]) {
          ledger.weeklyChallengeSubjects = {
            ...(ledger.weeklyChallengeSubjects ?? {}),
            [weekKey]: resolved.subjects,
          };
        }
        ledger.challengeClaims.push({
          id: `cl_${crypto.randomBytes(8).toString('hex')}`,
          challengeId: target.id,
          periodKey: target.periodKey,
          category: target.category,
          difficulty: target.difficulty,
          subject: target.subject,
          title: target.title,
          xpEarned: target.xpReward,
          coinsEarned: target.coinReward,
          claimedAt: new Date().toISOString(),
        });
        saveXpLedger(ledger);
      }

      res.json({
        xpReward: xpResult,
        challengesData: buildChallengesResponse(ledger, resolved.subjects),
        summary: buildXpSummary(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not claim this challenge reward right now.'});
    }
  });

  // --- Function 7: Learning Analytics ---
  app.post('/api/analytics/heartbeat', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }

    const body = req.body ?? {};
    const rawElapsed = typeof body.elapsedSeconds === 'number' ? body.elapsedSeconds : 0;
    const clampedSeconds = Math.floor(Math.min(90, Math.max(0, rawElapsed)));
    if (clampedSeconds < 10) {
      res.json({recorded: false, reason: 'Interval too short.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const nowMs = Date.now();
      const sinceLastMs = ledger.lastHeartbeatMs > 0 ? nowMs - ledger.lastHeartbeatMs : Infinity;

      // Reject spammy heartbeats faster than 20 seconds apart
      if (sinceLastMs < 20_000) {
        res.json({recorded: false, reason: 'Rate limited.'});
        return;
      }

      const today = getTodayDateKey();
      const prevTotalStudySeconds = getTotalStudySeconds(ledger);
      const prevLevelInfo = computeServerLevelProgress(ledger.totalXp, prevTotalStudySeconds);
      const prevSec = ledger.studyTimeByDate[today] ?? 0;
      // Daily safety ceiling: 12 hours max per UTC day
      const safeAdd = Math.min(clampedSeconds, Math.max(0, 12 * 3600 - prevSec));
      if (safeAdd > 0) {
        ledger.studyTimeByDate[today] = prevSec + safeAdd;
      }
      if (sinceLastMs > 10 * 60_000) {
        ledger.studySessionsCount += 1;
      }
      ledger.lastHeartbeatMs = nowMs;
      const newTotalStudySeconds = getTotalStudySeconds(ledger);
      const nextLevelInfo = computeServerLevelProgress(ledger.totalXp, newTotalStudySeconds);
      saveXpLedger(ledger);
      res.json({
        recorded: safeAdd > 0,
        secondsAdded: safeAdd,
        totalTodaySeconds: ledger.studyTimeByDate[today] ?? 0,
        totalStudySeconds: newTotalStudySeconds,
        levelInfo: nextLevelInfo,
        previousLevel: prevLevelInfo.level,
        newLevel: nextLevelInfo.level,
        leveledUp: nextLevelInfo.level > prevLevelInfo.level,
      });
    } catch {
      res.status(500).json({error: 'Could not record learning time right now.'});
    }
  });

  app.get('/api/analytics/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      res.json(buildAnalyticsSummary(ledger));
    } catch {
      res.status(500).json({error: 'Could not load your learning analytics right now.'});
    }
  });

  // --- Functions 8 & 9: Character Collection & Evolution ---
  app.get('/api/characters', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      res.json(buildCharactersPayload(ledger));
    } catch {
      res.status(500).json({error: 'Could not load your character collection right now.'});
    }
  });

  app.post('/api/characters/select', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    const body = req.body ?? {};
    const heroId = typeof body.heroId === 'string' ? body.heroId.trim() : '';
    if (FUTURE_SLOT_ID_PATTERN.test(heroId)) {
      res.status(403).json({error: 'This character slot is COMING SOON and cannot be selected, unlocked, or evolved yet.'});
      return;
    }
    const cfg = SERVER_HERO_ROSTER.find((h) => h.id === heroId);
    if (!cfg) {
      res.status(400).json({error: 'Unknown character selected.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const snapshot = buildCharactersPayload(ledger);
      const heroState = snapshot.heroes.find((h) => h.id === heroId);
      if (!heroState || !heroState.unlocked) {
        res.status(403).json({error: `${cfg.name} is locked. Complete the unlock requirements first.`});
        return;
      }

      ledger.selectedHeroId = heroId;
      saveXpLedger(ledger);
      res.json({
        selectedHeroId: heroId,
        charactersData: buildCharactersPayload(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not save your selected character right now.'});
    }
  });

  app.post('/api/characters/evolve', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before evolving characters.'});
      return;
    }

    const body = req.body ?? {};
    const heroId = typeof body.heroId === 'string' ? body.heroId.trim() : '';
    if (FUTURE_SLOT_ID_PATTERN.test(heroId)) {
      res.status(403).json({error: 'This character slot is COMING SOON and cannot be selected, unlocked, or evolved yet.'});
      return;
    }
    const cfg = SERVER_HERO_ROSTER.find((h) => h.id === heroId);
    if (!cfg) {
      res.status(400).json({error: 'Unknown character selected.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const snapshot = buildCharactersPayload(ledger);
      const heroState = snapshot.heroes.find((h) => h.id === heroId);
      if (!heroState || !heroState.unlocked) {
        res.status(403).json({error: `${cfg.name} must be unlocked before evolving.`});
        return;
      }

      if (!heroState.nextEvolution) {
        res.status(400).json({error: `${cfg.name} has already reached Ascended Form (Stage 3).`});
        return;
      }

      if (!heroState.nextEvolution.canEvolve) {
        res.status(400).json({
          error: `Evolution requirements not yet met: ${heroState.nextEvolution.missingReasons.join(', ')}.`,
        });
        return;
      }

      const fromStage = heroState.stage as 1 | 2;
      const toStage = heroState.nextEvolution.targetStage;
      const cost = heroState.nextEvolution.coinCost;
      const eventKey = `evo:${heroId}:${fromStage}->${toStage}`;

      if (ledger.coins < cost) {
        res.status(400).json({error: `Not enough virtual coins. Need ${cost} coins to evolve.`});
        return;
      }

      addCoinsInLedger(ledger, eventKey, -cost, `Evolved ${cfg.name} to Stage ${toStage}`);
      ledger.heroEvolutions[heroId] = {stage: toStage};
      const record: ServerEvolutionHistoryRecord = {
        id: `ev_${crypto.randomBytes(8).toString('hex')}`,
        heroId,
        heroName: cfg.name,
        fromStage,
        toStage,
        coinsSpent: cost,
        evolvedAt: new Date().toISOString(),
      };
      ledger.evolutionHistory.push(record);
      saveXpLedger(ledger);

      res.json({
        evolved: true,
        record,
        hp: 200,
        coins: ledger.coins,
        charactersData: buildCharactersPayload(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not evolve this character right now.'});
    }
  });

  // --- Function 10: Fight Arena Helpers & Endpoints ---

  function getDefaultArenaCallsign(uid: string): string {
    return `Scholar-${shortHash(uid).slice(0, 4).toUpperCase()}`;
  }

  function getMatchElapsedActiveMs(match: ServerArenaMatch, nowMs = Date.now()): number {
    const startedMs =
      typeof match.startedAtMs === 'number' && Number.isFinite(match.startedAtMs)
        ? match.startedAtMs
        : Date.parse(match.startedAt || '') || nowMs;
    const effectiveEnd = match.pausedAtMs !== null && match.pausedAtMs !== undefined ? match.pausedAtMs : nowMs;
    return Math.max(0, effectiveEnd - startedMs - (match.pausedTotalMs || 0));
  }

  function getMatchRemainingSec(match: ServerArenaMatch, nowMs = Date.now()): number {
    const duration = typeof match.durationSec === 'number' && match.durationSec > 0 ? match.durationSec : 120;
    if (match.status !== 'active') return 0;
    const elapsedSec = Math.floor(getMatchElapsedActiveMs(match, nowMs) / 1000);
    return Math.max(0, duration - elapsedSec);
  }

  function toPublicArenaMatch(match: ServerArenaMatch) {
    const nowMs = Date.now();
    const mode: ArenaGameMode = match.mode || 'practice';
    const unlockedTiers: ArenaAbilityTier[] = Array.isArray(match.unlockedTiers)
      ? match.unlockedTiers
      : ['basic', 'advanced'];
    const abilities = buildHeroAbilitySlots(
      match.heroId,
      unlockedTiers,
      match.abilityUses ?? {},
      match.cooldownEndsAtMs ?? {},
      nowMs,
      mode,
    );
    const pending = match.pendingChallenge
      ? {
          challengeId: match.pendingChallenge.challengeId,
          pendingAttackId: match.pendingChallenge.pendingAttackId,
          slotId: match.pendingChallenge.slotId,
          tier: match.pendingChallenge.tier,
          abilityName: match.pendingChallenge.abilityName,
          abilityHindiName: match.pendingChallenge.abilityHindiName,
          subject: match.subject,
          difficulty: match.questionDifficulty || 'Medium',
          fromMaterialName: match.pendingChallenge.fromMaterialName,
          prompt: match.pendingChallenge.prompt,
          options: match.pendingChallenge.options,
        }
      : null;

    return {
      matchId: match.matchId,
      mode,
      heroId: match.heroId,
      heroName: match.heroName,
      heroStage: match.heroStage,
      heroMaxHp: 200 as const,
      heroHp: match.heroHp,
      opponentId: match.opponentId,
      opponentName: match.opponentName,
      opponentTitle: match.opponentTitle,
      opponentMaxHp: 200 as const,
      opponentHp: match.opponentHp,
      subject: match.subject,
      difficulty: match.difficulty,
      questionDifficulty: match.questionDifficulty || 'Medium',
      materialId: match.materialId ?? null,
      materialName: match.materialName ?? null,
      durationSec: match.durationSec || 120,
      remainingSec: getMatchRemainingSec(match, nowMs),
      paused: Boolean(match.pausedAtMs),
      status: match.status,
      abilities,
      pendingChallenge: pending,
      challengesAttempted: match.challengesAttempted ?? 0,
      challengesSolved: match.challengesSolved ?? 0,
      combatLog: Array.isArray(match.combatLog) ? match.combatLog.slice(-14) : [],
      totalArenaXpEarned: match.totalArenaXpEarned ?? 0,
      rankedPointsDelta: match.rankedPointsDelta ?? 0,
      coinsEarned: match.coinsEarned ?? 0,
      startedAt: match.startedAt,
      completedAt: match.completedAt,
    };
  }

  function buildArenaLeaderboard(currentUid: string): ArenaLeaderboardRow[] {
    const entries: Array<{
      uid: string;
      callsign: string;
      selectedHeroId: string;
      arenaXp: number;
      rankedPoints: number;
      arenaLevel: number;
      arenaTitle: string;
      wins: number;
      losses: number;
      draws: number;
      battlesCount: number;
    }> = [];
    try {
      if (fs.existsSync(XP_BASE_DIR)) {
        const files = fs.readdirSync(XP_BASE_DIR).filter((f) => f.endsWith('.json'));
        for (const file of files.slice(0, 100)) {
          const uid = file.slice(0, -5);
          if (!SAFE_ID_PATTERN.test(uid)) continue;
          const peer = loadXpLedger(uid);
          const progress = computeArenaProgress(peer.arenaXp);
          entries.push({
            uid,
            callsign: peer.arenaCallsign?.trim() || getDefaultArenaCallsign(uid),
            selectedHeroId: peer.selectedHeroId || 'bhima',
            arenaXp: progress.arenaXp,
            rankedPoints: peer.arenaRankedPoints ?? 1000,
            arenaLevel: progress.arenaLevel,
            arenaTitle: progress.title,
            wins: peer.arenaWins,
            losses: peer.arenaLosses ?? 0,
            draws: peer.arenaDraws ?? 0,
            battlesCount: peer.arenaBattlesCount,
          });
        }
      }
    } catch {
      // Non-fatal fallback below
    }
    if (!entries.some((e) => e.uid === currentUid)) {
      const self = loadXpLedger(currentUid);
      const progress = computeArenaProgress(self.arenaXp);
      entries.push({
        uid: currentUid,
        callsign: self.arenaCallsign?.trim() || getDefaultArenaCallsign(currentUid),
        selectedHeroId: self.selectedHeroId || 'bhima',
        arenaXp: progress.arenaXp,
        rankedPoints: self.arenaRankedPoints ?? 1000,
        arenaLevel: progress.arenaLevel,
        arenaTitle: progress.title,
        wins: self.arenaWins,
        losses: self.arenaLosses ?? 0,
        draws: self.arenaDraws ?? 0,
        battlesCount: self.arenaBattlesCount,
      });
    }
    entries.sort((a, b) => {
      if (b.rankedPoints !== a.rankedPoints) return b.rankedPoints - a.rankedPoints;
      if (b.arenaXp !== a.arenaXp) return b.arenaXp - a.arenaXp;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return a.callsign.localeCompare(b.callsign);
    });
    return entries.slice(0, 25).map((e, idx) => ({
      rank: idx + 1,
      callsign: e.callsign,
      selectedHeroId: e.selectedHeroId,
      arenaLevel: e.arenaLevel,
      arenaTitle: e.arenaTitle,
      arenaXp: e.arenaXp,
      rankedPoints: e.rankedPoints,
      wins: e.wins,
      losses: e.losses,
      draws: e.draws,
      battlesCount: e.battlesCount,
      isYou: e.uid === currentUid,
    }));
  }

  function buildArenaStatePayload(ledger: XpLedger, currentUid: string) {
    const today = getTodayDateKey();
    const matches = Object.values(ledger.arenaMatches ?? {});
    const activeMatch = matches.find((m) => m.status === 'active') ?? null;

    return {
      selectedHeroId: ledger.selectedHeroId,
      arenaProgress: computeArenaProgress(ledger.arenaXp),
      coins: ledger.coins,
      coinsEarnedToday: ledger.arenaDailyCoins[today] ?? 0,
      dailyCoinCap: ARENA_DAILY_COIN_CAP,
      rankedPoints: ledger.arenaRankedPoints ?? 1000,
      winsCount: ledger.arenaWins,
      lossesCount: ledger.arenaLosses ?? 0,
      drawsCount: ledger.arenaDraws ?? 0,
      battlesCount: ledger.arenaBattlesCount,
      opponents: ARENA_AI_OPPONENTS,
      activeMatch: activeMatch ? toPublicArenaMatch(activeMatch) : null,
      history: [...ledger.arenaHistory].reverse().slice(0, 30),
      leaderboard: buildArenaLeaderboard(currentUid),
      equippedArenaEffect: ledger.equippedCosmetics?.arenaEffect ?? null,
      equippedHeroAura: ledger.equippedCosmetics?.heroAuraTheme ?? null,
    };
  }

  function loadOwnedMaterialForArena(
    uid: string,
    materialId: string,
  ):
    | {ok: true; meta: StoredMeta; bytes: Buffer}
    | {ok: false; status: number; error: string} {
    if (!SAFE_ID_PATTERN.test(materialId)) {
      return {ok: false, status: 400, error: 'Invalid study material reference.'};
    }
    try {
      const {metaPath} = getMaterialPaths(uid, materialId);
      if (!fs.existsSync(metaPath)) {
        return {
          ok: false,
          status: 404,
          error: 'Selected study note is not on the server. Please upload it again.',
        };
      }
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredMeta;
      if (meta.ownerId !== uid) {
        return {ok: false, status: 403, error: 'You do not have permission to access this study material.'};
      }
      const {dataPath} = getMaterialPaths(uid, materialId, meta.storageExt);
      if (!fs.existsSync(dataPath)) {
        return {
          ok: false,
          status: 404,
          error: 'Selected file could not be loaded from private storage. Please re-upload it.',
        };
      }
      const bytes = fs.readFileSync(dataPath);
      return {ok: true, meta, bytes};
    } catch {
      return {ok: false, status: 500, error: 'Unable to load the selected study note.'};
    }
  }

  const arenaQuestionPrep = new ArenaQuestionPreparationManager({
    targetBufferDepth: 2,
    liveTimeoutMs: 2300,
    prewarmTimeoutMs: 5500,
  });

  function loadOwnedMaterialAttachmentCached(
    uid: string,
    materialId: string,
  ):
    | {ok: true; fromMaterialName: string; attachmentBlock: Record<string, unknown>}
    | {ok: false; status: number; error: string} {
    if (!SAFE_ID_PATTERN.test(materialId)) {
      return {ok: false, status: 400, error: 'Invalid study material reference.'};
    }
    try {
      const {metaPath} = getMaterialPaths(uid, materialId);
      if (!fs.existsSync(metaPath)) {
        return {
          ok: false,
          status: 404,
          error: 'Selected study note is not on the server. Please upload it again.',
        };
      }
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredMeta;
      if (meta.ownerId !== uid) {
        return {ok: false, status: 403, error: 'You do not have permission to access this study material.'};
      }
      const {dataPath} = getMaterialPaths(uid, materialId, meta.storageExt);
      if (!fs.existsSync(dataPath)) {
        return {
          ok: false,
          status: 404,
          error: 'Selected file could not be loaded from private storage. Please re-upload it.',
        };
      }
      const stat = fs.statSync(dataPath);
      const cached = arenaQuestionPrep.getCachedMaterial(uid, materialId, stat.size, stat.mtimeMs);
      if (cached) {
        return {
          ok: true,
          fromMaterialName: cached.fromMaterialName,
          attachmentBlock: cached.attachmentBlock,
        };
      }

      const bytes = fs.readFileSync(dataPath);
      const fromMaterialName = meta.fileName;
      let attachmentBlock: Record<string, unknown>;
      if (meta.mimeType === 'application/pdf') {
        attachmentBlock = {
          type: 'document',
          mime_type: 'application/pdf',
          data: bytes.toString('base64'),
        };
      } else if (meta.mimeType.startsWith('image/')) {
        attachmentBlock = {
          type: 'image',
          mime_type: meta.mimeType,
          data: bytes.toString('base64'),
        };
      } else {
        attachmentBlock = {
          type: 'text',
          text: `Student private note "${meta.fileName}":\n---\n${bytes.toString('utf8').slice(0, 18000)}\n---`,
        };
      }
      arenaQuestionPrep.setCachedMaterial(uid, materialId, {
        fromMaterialName,
        attachmentBlock,
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs,
        cachedAtMs: Date.now(),
      });
      return {ok: true, fromMaterialName, attachmentBlock};
    } catch {
      return {ok: false, status: 500, error: 'Unable to load the selected study note.'};
    }
  }

  function buildFallbackQuestionBundle(
    ctx: Omit<GenerateQuestionContext, 'timeoutMs'>,
    fromMaterialName: string | null,
  ): GeneratedArenaQuestionBundle {
    const usedSet = new Set(ctx.usedQuestionHashes);
    const recentHistory = ctx.recentQuestions ?? [];
    const subjLower = ctx.subject.trim().toLowerCase();
    const subjectMatches = ARENA_FALLBACK_QUESTION_BANK.filter(
      (q) => q.subject.toLowerCase() === subjLower,
    );
    const sameDiff = subjectMatches.filter((q) => q.difficulty === ctx.questionDifficulty);
    // Prefer matching difficulty first, then other difficulties in the same subject
    const preferredPool = sameDiff.length > 0 ? sameDiff : subjectMatches;
    const secondaryPool = sameDiff.length > 0
      ? subjectMatches.filter((q) => q.difficulty !== ctx.questionDifficulty)
      : [];
    const allCandidates = [...preferredPool, ...secondaryPool];

    if (allCandidates.length === 0) {
      throw Object.assign(
        new Error(
          `Could not prepare a "${ctx.subject}" (${ctx.questionDifficulty}) question right now. Please retry.`,
        ),
        {statusCode: 503},
      );
    }

    const avoidSet = new Set(
      (ctx.avoidPrompts ?? []).map((p) => normalizeQuestionPrompt(p)).filter(Boolean),
    );
    const shuffleCopy = <T,>(items: T[]): T[] => {
      const arr = [...items];
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(0, i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const pickFresh = (candidates: typeof allCandidates) =>
      shuffleCopy(candidates).find((q) => {
        if (avoidSet.has(normalizeQuestionPrompt(q.prompt))) return false;
        return !isQuestionDuplicateOrSimilar(q.prompt, recentHistory, usedSet);
      });

    // Tier 1: Strictly unused + semantically distinct in same difficulty
    let picked = pickFresh(preferredPool);
    // Tier 2: Strictly unused + semantically distinct in same subject (adjacent difficulty)
    if (!picked && secondaryPool.length > 0) {
      picked = pickFresh(secondaryPool);
    }

    // Tier 3: Pool exhausted — pick the LEAST recently asked candidate, strictly excluding the last 3–5 prompts
    if (!picked) {
      const recentSameSubj = recentHistory.filter(
        (item) => item.subject.trim().toLowerCase() === subjLower,
      );
      const excludeCount = Math.min(Math.max(1, allCandidates.length - 1), 5);
      const forbiddenRecentNorms = new Set(
        recentSameSubj.slice(-excludeCount).map((item) => item.normalized),
      );
      const lastAskedByNorm = new Map<string, number>();
      for (const item of recentSameSubj) {
        const prev = lastAskedByNorm.get(item.normalized) ?? 0;
        if (item.askedAtMs >= prev) {
          lastAskedByNorm.set(item.normalized, item.askedAtMs);
        }
      }

      const eligible = allCandidates.filter(
        (q) =>
          !forbiddenRecentNorms.has(normalizeQuestionPrompt(q.prompt)) &&
          !avoidSet.has(normalizeQuestionPrompt(q.prompt)),
      );
      const rankPool = eligible.length > 0 ? eligible : allCandidates;
      const scored = shuffleCopy(rankPool).map((q) => ({
        q,
        lastAsked: lastAskedByNorm.get(normalizeQuestionPrompt(q.prompt)) ?? 0,
      }));
      scored.sort((a, b) => a.lastAsked - b.lastAsked);
      picked = scored[0].q;
    }

    return {
      source: 'fallback',
      fromMaterialName,
      question: {
        id: `spq_${crypto.randomBytes(6).toString('hex')}`,
        prompt: picked.prompt,
        options: [...picked.options],
        correctIndex: picked.correctIndex,
        explanation: picked.explanation,
      },
    };
  }

  const ARENA_TOPIC_ANGLES = [
    'core conceptual reasoning',
    'real-world application scenario',
    'cause-and-effect analysis',
    'comparing two related concepts',
    'common misconception check',
    'quantitative or structural deduction',
    'step-by-step problem solving',
    'historical/scientific principle in context',
  ] as const;

  async function tryGenerateAiQuestionBundle(
    ctx: GenerateQuestionContext,
    attachmentBlock: Record<string, unknown> | null,
    fromMaterialName: string | null,
  ): Promise<GeneratedArenaQuestionBundle | null> {
    const ai = getGeminiClient();
    if (!ai) return null;

    const usedSet = new Set(ctx.usedQuestionHashes);
    const subjLower = ctx.subject.trim().toLowerCase();
    const recentHistory = ctx.recentQuestions ?? [];
    const recentForSubject = recentHistory
      .filter((item) => item.subject.trim().toLowerCase() === subjLower)
      .slice(-12);
    const diffGuide: Record<ArenaQuestionDifficulty, string> = {
      Easy: 'Foundational concept recall or direct 1-step reasoning appropriate for a confident warm-up.',
      Medium: 'Applied multi-step understanding connecting principles to a real example.',
      Hard: 'Deep analytical reasoning, edge-case evaluation, or multi-concept synthesis (never trivial trivia).',
    };

    const deadlineMs = Date.now() + Math.max(400, ctx.timeoutMs);
    const rejectedThisCall: string[] = [...(ctx.avoidPrompts ?? [])];
    const maxAttempts = 2;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs < 700) break;

      const angle = ARENA_TOPIC_ANGLES[crypto.randomInt(0, ARENA_TOPIC_ANGLES.length)];
      const forbiddenSnippets = Array.from(
        new Set([
          ...recentForSubject.map((item) => item.snippet),
          ...rejectedThisCall.map((p) => p.trim().slice(0, 140)),
        ]),
      )
        .filter(Boolean)
        .slice(-12);

      try {
        const textPrompt = [
          `Generate 1 crisp educational multiple-choice question to unlock the "${ctx.abilityName}" (${ctx.tier.toUpperCase()}) superpower in Bot_ brain Fight Arena.`,
          `Subject: "${ctx.subject}".`,
          `Difficulty: "${ctx.questionDifficulty}" — ${diffGuide[ctx.questionDifficulty]}`,
          `Focus angle for variety: ${angle}.`,
          ctx.classLevel ? `Student class/grade: ${ctx.classLevel}.` : '',
          `Student mastery level: ${ctx.studentLevel}/20.`,
          fromMaterialName
            ? `Ground the question directly in key facts or concepts from the student's uploaded private study note "${fromMaterialName}".`
            : '',
          forbiddenSnippets.length > 0
            ? [
                'FORBIDDEN RECENT QUESTIONS & TOPICS — DO NOT repeat, paraphrase, or ask about the same fact, formula, or scenario as ANY of these:',
                ...forbiddenSnippets.map((s, idx) => `${idx + 1}. "${s}"`),
                'Pick a completely different subtopic inside the subject.',
              ].join('\n')
            : usedSet.size > 0
              ? `Produce a brand-new question distinctly different from previous prompts (${usedSet.size} already asked).`
              : '',
          'Provide 4 distinct options, integer correctIndex 0..3, and a concise 1–2 sentence educational explanation.',
        ]
          .filter(Boolean)
          .join('\n');

        const inputPayload = attachmentBlock
          ? [attachmentBlock, {type: 'text', text: textPrompt}]
          : textPrompt;

        const interactionPromise = ai.interactions.create({
          model: 'gemini-helium',
          input: inputPayload as unknown as string,
          system_instruction:
            'You are Bot_ brain Arena Question Master. Return strictly valid JSON matching the schema with an accurate, non-violent educational question. Never repeat or paraphrase forbidden recent prompts.',
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                prompt: {type: 'string'},
                options: {type: 'array', items: {type: 'string'}},
                correctIndex: {type: 'integer'},
                explanation: {type: 'string'},
              },
              required: ['prompt', 'options', 'correctIndex', 'explanation'],
            },
          },
        });

        const interaction = await Promise.race([
          interactionPromise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), remainingMs)),
        ]);
        if (!interaction) return null;

        const raw = interaction.output_text?.trim();
        if (!raw) continue;

        const parsed = JSON.parse(raw) as {
          prompt?: string;
          options?: string[];
          correctIndex?: number;
          explanation?: string;
        };
        if (
          typeof parsed.prompt === 'string' &&
          parsed.prompt.trim().length > 6 &&
          Array.isArray(parsed.options) &&
          parsed.options.length === 4 &&
          typeof parsed.correctIndex === 'number' &&
          parsed.correctIndex >= 0 &&
          parsed.correctIndex <= 3
        ) {
          const promptClean = parsed.prompt.trim().slice(0, 360);
          const avoidMatches = rejectedThisCall.some(
            (p) => normalizeQuestionPrompt(p) === normalizeQuestionPrompt(promptClean),
          );
          if (
            !avoidMatches &&
            !isQuestionDuplicateOrSimilar(promptClean, recentHistory, usedSet)
          ) {
            return {
              source: 'ai',
              fromMaterialName,
              question: {
                id: `spq_${crypto.randomBytes(6).toString('hex')}`,
                prompt: promptClean,
                options: parsed.options.map((o) => String(o).trim().slice(0, 180)),
                correctIndex: Math.floor(parsed.correctIndex),
                explanation:
                  typeof parsed.explanation === 'string' && parsed.explanation.trim()
                    ? parsed.explanation.trim().slice(0, 320)
                    : 'Great thinking! Reviewing core concepts strengthens every skill.',
              },
            };
          }
          // Duplicate/similar question produced — retry with explicit avoidance hint
          rejectedThisCall.push(promptClean);
        }
      } catch {
        // Bounded fallback will handle cleanly
      }
    }
    return null;
  }

  function mergeRecentQuestionHistory(
    ledgerRecent: ReadonlyArray<ArenaQuestionHistoryItem> | undefined,
    sessionRecent: ReadonlyArray<ArenaQuestionHistoryItem>,
  ): ArenaQuestionHistoryItem[] {
    const byNorm = new Map<string, ArenaQuestionHistoryItem>();
    for (const item of [...(ledgerRecent ?? []), ...sessionRecent]) {
      if (!item || !item.normalized) continue;
      const existing = byNorm.get(item.normalized);
      if (!existing || item.askedAtMs >= existing.askedAtMs) {
        byNorm.set(item.normalized, item);
      }
    }
    return Array.from(byNorm.values())
      .sort((a, b) => a.askedAtMs - b.askedAtMs)
      .slice(-80);
  }

  async function prepareArenaQuestionForMatch(params: {
    uid: string;
    matchId: string;
    subject: string;
    questionDifficulty: ArenaQuestionDifficulty;
    studentLevel: number;
    classLevel: string;
    abilityName: string;
    tier: ArenaAbilityTier;
    materialId: string | null;
    usedQuestionHashes: string[];
    recentQuestions?: ArenaQuestionHistoryItem[];
  }): Promise<{question: ServerArenaQuestion; fromMaterialName: string | null}> {
    let attachmentBlock: Record<string, unknown> | null = null;
    let fromMaterialName: string | null = null;

    if (params.materialId) {
      const loaded = loadOwnedMaterialAttachmentCached(params.uid, params.materialId);
      if (!loaded.ok) {
        throw Object.assign(new Error(loaded.error), {statusCode: loaded.status});
      }
      attachmentBlock = loaded.attachmentBlock;
      fromMaterialName = loaded.fromMaterialName;
    }

    const sessionRecent = arenaQuestionPrep.getSessionRecentQuestions({
      uid: params.uid,
      subject: params.subject,
      questionDifficulty: params.questionDifficulty,
      materialId: params.materialId,
    });
    const combinedRecent = mergeRecentQuestionHistory(params.recentQuestions, sessionRecent);

    const bundle = await arenaQuestionPrep.obtainQuestion({
      ctx: {
        uid: params.uid,
        matchId: params.matchId,
        subject: params.subject,
        questionDifficulty: params.questionDifficulty,
        studentLevel: params.studentLevel,
        classLevel: params.classLevel,
        abilityName: params.abilityName,
        tier: params.tier,
        materialId: params.materialId,
        usedQuestionHashes: params.usedQuestionHashes,
        recentQuestions: combinedRecent,
      },
      generateOne: (ctx) => tryGenerateAiQuestionBundle(ctx, attachmentBlock, fromMaterialName),
      fallback: (ctx) => buildFallbackQuestionBundle(ctx, fromMaterialName),
    });

    return {
      question: bundle.question,
      fromMaterialName: bundle.fromMaterialName,
    };
  }

  function prewarmArenaMatchQuestions(params: {
    uid: string;
    matchId: string;
    subject: string;
    questionDifficulty: ArenaQuestionDifficulty;
    studentLevel: number;
    classLevel: string;
    materialId: string | null;
    usedQuestionHashes: string[];
    recentQuestions?: ArenaQuestionHistoryItem[];
  }): void {
    const cleanSubject = params.subject.trim();
    if (!cleanSubject || cleanSubject.toLowerCase() === 'select subject') return;

    let attachmentBlock: Record<string, unknown> | null = null;
    let fromMaterialName: string | null = null;
    if (params.materialId) {
      const loaded = loadOwnedMaterialAttachmentCached(params.uid, params.materialId);
      if (!loaded.ok) return;
      attachmentBlock = loaded.attachmentBlock;
      fromMaterialName = loaded.fromMaterialName;
    }

    const sessionRecent = arenaQuestionPrep.getSessionRecentQuestions({
      uid: params.uid,
      subject: cleanSubject,
      questionDifficulty: params.questionDifficulty,
      materialId: params.materialId,
    });
    const combinedRecent = mergeRecentQuestionHistory(params.recentQuestions, sessionRecent);

    arenaQuestionPrep.prewarm({
      ctx: {
        uid: params.uid,
        matchId: params.matchId,
        subject: cleanSubject,
        questionDifficulty: params.questionDifficulty,
        studentLevel: params.studentLevel,
        classLevel: params.classLevel,
        abilityName: 'Arena Strike',
        tier: 'basic',
        materialId: params.materialId,
        usedQuestionHashes: params.usedQuestionHashes,
        recentQuestions: combinedRecent,
      },
      generateOne: (ctx) => tryGenerateAiQuestionBundle(ctx, attachmentBlock, fromMaterialName),
    });
  }

  function finalizeArenaMatch(
    ledger: XpLedger,
    match: ServerArenaMatch,
    outcome: 'victory' | 'defeat' | 'draw' | 'completed',
  ): void {
    if (match.finalized || match.status !== 'active') return;
    match.finalized = true;
    match.status = outcome;
    match.pausedAtMs = null;
    match.pendingChallenge = null;
    match.completedAt = new Date().toISOString();
    arenaQuestionPrep.clearMatch(match.matchId);

    const mode: ArenaGameMode = match.mode || 'practice';
    const opponent = ARENA_AI_OPPONENTS.find((o) => o.id === match.opponentId);

    // Training mode is strictly non-farmable: 0 XP, 0 Coins, 0 Ranked Points
    if (mode === 'training') {
      match.combatLog.push({
        id: `ev_${crypto.randomBytes(4).toString('hex')}`,
        atMs: Date.now(),
        actor: 'system',
        label: 'Training Session Ended',
        damage: 0,
        note: 'Sandbox completed (no farmable rewards).',
      });
      return;
    }

    let bonusArenaXp = 0;
    let targetCoins = 0;
    let rankedDelta = 0;

    if (outcome === 'victory') {
      bonusArenaXp = (opponent?.arenaXpWinBonus ?? 30) + (mode === 'ranked' ? 15 : 0);
      targetCoins = opponent?.coinWinBonus ?? 6;
      if (mode === 'ranked') rankedDelta = 24;
    } else if (outcome === 'draw') {
      bonusArenaXp = 12;
      targetCoins = 2;
      if (mode === 'ranked') rankedDelta = 4;
    } else if (outcome === 'defeat') {
      bonusArenaXp = match.challengesSolved > 0 ? 6 : 0;
      targetCoins = 0;
      if (mode === 'ranked') rankedDelta = -12;
    }

    if (bonusArenaXp > 0) {
      ledger.arenaXp += bonusArenaXp;
      match.totalArenaXpEarned += bonusArenaXp;
    }

    if (mode === 'ranked') {
      const prevRp = ledger.arenaRankedPoints ?? 1000;
      ledger.arenaRankedPoints = Math.max(100, prevRp + rankedDelta);
      match.rankedPointsDelta = rankedDelta;
    }

    const today = getTodayDateKey();
    const usedCoinsToday = ledger.arenaDailyCoins[today] ?? 0;
    const capRemaining = Math.max(0, ARENA_DAILY_COIN_CAP - usedCoinsToday);
    const coinsToAward = Math.min(capRemaining, targetCoins);
    if (coinsToAward > 0) {
      addCoinsInLedger(
        ledger,
        `arena:${match.matchId}`,
        coinsToAward,
        `Fight Arena (${match.opponentName})`,
      );
      ledger.arenaDailyCoins[today] = usedCoinsToday + coinsToAward;
      match.coinsEarned = coinsToAward;
    }

    ledger.arenaBattlesCount += 1;
    if (outcome === 'victory') ledger.arenaWins += 1;
    else if (outcome === 'defeat') ledger.arenaLosses = (ledger.arenaLosses ?? 0) + 1;
    else if (outcome === 'draw') ledger.arenaDraws = (ledger.arenaDraws ?? 0) + 1;

    ledger.arenaHistory.push({
      matchId: match.matchId,
      mode,
      heroId: match.heroId,
      heroName: match.heroName,
      heroStage: match.heroStage,
      opponentId: match.opponentId,
      opponentName: match.opponentName,
      subject: match.subject,
      questionDifficulty: match.questionDifficulty,
      outcome,
      correctCount: match.challengesSolved,
      totalRounds: Math.max(1, match.challengesAttempted),
      challengesSolved: match.challengesSolved,
      challengesAttempted: match.challengesAttempted,
      arenaXpEarned: match.totalArenaXpEarned,
      rankedPointsDelta: match.rankedPointsDelta,
      coinsEarned: match.coinsEarned,
      playedAt: match.completedAt,
    });
    if (ledger.arenaHistory.length > 60) {
      ledger.arenaHistory = ledger.arenaHistory.slice(-60);
    }
  }

  app.get('/api/arena/state', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      res.json(buildArenaStatePayload(ledger, user.uid));
    } catch {
      res.status(500).json({error: 'Could not load Fight Arena right now.'});
    }
  });

  app.post('/api/arena/callsign', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address first.'});
      return;
    }
    const raw = typeof req.body?.callsign === 'string' ? req.body.callsign.trim() : '';
    if (!/^[a-zA-Z0-9 _-]{2,20}$/.test(raw) || raw.includes('@')) {
      res.status(400).json({
        error: 'Arena callsign must be 2–20 letters, numbers, spaces, hyphens, or underscores.',
      });
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      ledger.arenaCallsign = raw;
      saveXpLedger(ledger);
      res.json({arenaState: buildArenaStatePayload(ledger, user.uid)});
    } catch {
      res.status(500).json({error: 'Could not update your Arena callsign right now.'});
    }
  });

  app.post('/api/arena/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before entering Fight Arena.'});
      return;
    }

    const body = req.body ?? {};
    const heroId = typeof body.heroId === 'string' ? body.heroId.trim() : '';
    const opponentId = typeof body.opponentId === 'string' ? body.opponentId.trim() : '';
    const rawMode = typeof body.mode === 'string' ? body.mode.trim() : 'practice';
    const mode: ArenaGameMode =
      rawMode === 'ranked' || rawMode === 'training' || rawMode === 'challenge'
        ? rawMode
        : 'practice';
    const rawSubject = typeof body.subject === 'string' ? body.subject.trim() : '';
    if (
      !rawSubject ||
      rawSubject.toLowerCase() === 'select subject' ||
      !SAFE_SUBJECT_PATTERN.test(rawSubject)
    ) {
      res.status(400).json({error: 'Please select a study subject before entering Fight Arena.'});
      return;
    }
    const subject = rawSubject;
    const rawQDiff = typeof body.questionDifficulty === 'string' ? body.questionDifficulty.trim() : 'Medium';
    const questionDifficulty: ArenaQuestionDifficulty =
      rawQDiff === 'Easy' || rawQDiff === 'Hard' ? rawQDiff : 'Medium';
    const classLevel = typeof body.classLevel === 'string' ? body.classLevel.trim().slice(0, 40) : '';
    const materialId = typeof body.materialId === 'string' && body.materialId.trim()
      ? body.materialId.trim()
      : null;

    if (FUTURE_SLOT_ID_PATTERN.test(heroId)) {
      res.status(403).json({
        error: 'COMING SOON characters cannot enter the Fight Arena until released.',
      });
      return;
    }
    const heroCfg = SERVER_HERO_ROSTER.find((h) => h.id === heroId);
    if (!heroCfg) {
      res.status(400).json({error: 'Unknown character selected.'});
      return;
    }
    const opponent = ARENA_AI_OPPONENTS.find((o) => o.id === opponentId);
    if (!opponent) {
      res.status(400).json({error: 'Unknown Arena opponent selected.'});
      return;
    }

    let verifiedMaterialName: string | null = null;
    if (materialId) {
      const matCheck = loadOwnedMaterialForArena(user.uid, materialId);
      if (!matCheck.ok) {
        res.status(matCheck.status).json({error: matCheck.error});
        return;
      }
      verifiedMaterialName = matCheck.meta.fileName;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const charPayload = buildCharactersPayload(ledger);
      const heroState = charPayload.heroes.find((h) => h.id === heroId);
      if (!heroState || !heroState.unlocked) {
        res.status(403).json({
          error: `${heroCfg.name} is locked. Unlock this character before entering Fight Arena.`,
        });
        return;
      }

      const studentLevel = charPayload.level;
      if (studentLevel < opponent.minStudentLevel) {
        res.status(403).json({
          error: `Reach Student Level ${opponent.minStudentLevel} to challenge ${opponent.name}.`,
        });
        return;
      }

      // Close any stale unfinished match cleanly without unearned rewards
      for (const m of Object.values(ledger.arenaMatches)) {
        if (m.status === 'active') {
          m.status = 'completed';
          m.finalized = true;
          m.completedAt = new Date().toISOString();
        }
      }

      const nowMs = Date.now();
      const modeCfg = ARENA_MODE_CONFIG[mode];
      const matchId = `arena_${crypto.randomBytes(8).toString('hex')}`;
      const match: ServerArenaMatch = {
        matchId,
        mode,
        heroId: heroCfg.id,
        heroName: heroCfg.name,
        heroStage: heroState.stage,
        heroMaxHp: 200,
        heroHp: 200,
        opponentId: opponent.id,
        opponentName: opponent.name,
        opponentTitle: opponent.title,
        opponentMaxHp: 200,
        opponentHp: 200,
        subject,
        difficulty: opponent.difficulty,
        questionDifficulty,
        studentLevel,
        classLevel,
        materialId,
        materialName: verifiedMaterialName,
        durationSec: modeCfg.durationSec,
        startedAtMs: nowMs,
        pausedAtMs: null,
        pausedTotalMs: 0,
        unlockedTiers: ['basic', 'advanced', 'rare', 'epic', 'ultimate'],
        cooldownEndsAtMs: {},
        abilityUses: {},
        lastAiStrikeMs: nowMs,
        heroPos: {x: -2.7, z: 0.65},
        opponentPos: {x: 2.7, z: -0.65},
        lastPosSyncMs: nowMs,
        playerDefending: false,
        playerDefendingAtMs: nowMs,
        usedQuestionHashes: [],
        pendingChallenge: null,
        challengesAttempted: 0,
        challengesSolved: 0,
        combatLog: [
          {
            id: `ev_${crypto.randomBytes(4).toString('hex')}`,
            atMs: nowMs,
            actor: 'system',
            label: `${modeCfg.label} Started`,
            damage: 0,
            note: verifiedMaterialName
              ? `Questions anchored to "${verifiedMaterialName}" (${questionDifficulty}).`
              : `${subject} · ${questionDifficulty} Superpower challenges ready.`,
          },
        ],
        status: 'active',
        finalized: false,
        totalArenaXpEarned: 0,
        rankedPointsDelta: 0,
        coinsEarned: 0,
        startedAt: new Date(nowMs).toISOString(),
      };

      ledger.arenaMatches[matchId] = match;
      const matchIds = Object.keys(ledger.arenaMatches);
      if (matchIds.length > 8) {
        const sortedIds = matchIds.sort((a, b) =>
          (ledger.arenaMatches[a].startedAt || '').localeCompare(
            ledger.arenaMatches[b].startedAt || '',
          ),
        );
        for (const oldId of sortedIds.slice(0, matchIds.length - 8)) {
          delete ledger.arenaMatches[oldId];
        }
      }

      saveXpLedger(ledger);
      prewarmArenaMatchQuestions({
        uid: user.uid,
        matchId: match.matchId,
        subject: match.subject,
        questionDifficulty: match.questionDifficulty || 'Medium',
        studentLevel: match.studentLevel || 1,
        classLevel: match.classLevel || '',
        materialId: match.materialId,
        usedQuestionHashes: match.usedQuestionHashes,
        recentQuestions: ledger.arenaRecentQuestions,
      });
      res.json({
        match: toPublicArenaMatch(match),
        arenaState: buildArenaStatePayload(ledger, user.uid),
      });
    } catch {
      res.status(500).json({error: 'Could not start Fight Arena battle right now.'});
    }
  });

  function clampArenaPos(rawX: unknown, rawZ: unknown, fallback: {x: number; z: number}): {x: number; z: number} {
    const x = typeof rawX === 'number' && Number.isFinite(rawX) ? rawX : fallback.x;
    const z = typeof rawZ === 'number' && Number.isFinite(rawZ) ? rawZ : fallback.z;
    const r = Math.hypot(x, z);
    if (r > ARENA_MAX_RADIUS_METERS && r > 0) {
      return {
        x: (x / r) * ARENA_MAX_RADIUS_METERS,
        z: (z / r) * ARENA_MAX_RADIUS_METERS,
      };
    }
    return {x, z};
  }

  function applyClampedMove(
    prev: {x: number; z: number},
    next: {x: number; z: number},
    elapsedMs: number,
    maxSpeedMps: number,
  ): {x: number; z: number} {
    const dtSec = Math.max(0.05, Math.min(2.5, elapsedMs / 1000));
    const maxStep = dtSec * maxSpeedMps + 1.25;
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxStep && dist > 0) {
      return clampArenaPos(prev.x + (dx / dist) * maxStep, prev.z + (dz / dist) * maxStep, prev);
    }
    return clampArenaPos(next.x, next.z, prev);
  }

  function getServerMatchDistance(match: ServerArenaMatch): number {
    const h = match.heroPos ?? {x: -2.7, z: 0.65};
    const o = match.opponentPos ?? {x: 2.7, z: -0.65};
    return Math.hypot(o.x - h.x, o.z - h.z);
  }

  // Server-tracked position & guard sync (prevents client distance/guard spoofing)
  app.post('/api/arena/sync', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    const body = req.body ?? {};
    const matchId = typeof body.matchId === 'string' ? body.matchId.trim() : '';
    if (!SAFE_ID_PATTERN.test(matchId)) {
      res.status(400).json({error: 'Invalid match ID.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      const match = ledger.arenaMatches[matchId];
      if (!match || match.status !== 'active' || match.pausedAtMs) {
        res.json({ok: false});
        return;
      }
      const nowMs = Date.now();
      const elapsedMs = Math.max(50, nowMs - (match.lastPosSyncMs ?? match.startedAtMs));
      const prevHero = match.heroPos ?? {x: -2.7, z: 0.65};
      const prevOpp = match.opponentPos ?? {x: 2.7, z: -0.65};
      match.heroPos = applyClampedMove(prevHero, clampArenaPos(body.hx, body.hz, prevHero), elapsedMs, 7.2);
      match.opponentPos = applyClampedMove(prevOpp, clampArenaPos(body.ox, body.oz, prevOpp), elapsedMs, 4.8);
      match.lastPosSyncMs = nowMs;
      match.playerDefending = Boolean(body.defending);
      match.playerDefendingAtMs = nowMs;
      saveXpLedger(ledger);
      res.json({ok: true, distanceMeters: Number(getServerMatchDistance(match).toFixed(2))});
    } catch {
      res.status(500).json({error: 'Position sync failed.'});
    }
  });

  // Direct cast is blocked: every 20/30/40 HP attack and 50 HP Superpower MUST pass a server-graded subject question first
  app.post('/api/arena/cast', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    res.status(409).json({
      error: 'Every attack and Superpower requires answering a subject question first. Tap the move to launch your challenge.',
    });
  });

  // Server-authoritative AI strike resolution (rate-limited + server distance + server guard state)
  app.post('/api/arena/ai-tick', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    const body = req.body ?? {};
    const matchId = typeof body.matchId === 'string' ? body.matchId.trim() : '';
    if (!SAFE_ID_PATTERN.test(matchId)) {
      res.status(400).json({error: 'Invalid match ID.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      const match = ledger.arenaMatches[matchId];
      if (!match || match.status !== 'active') {
        res.status(400).json({error: 'No active match.'});
        return;
      }
      if (match.pausedAtMs) {
        res.json({struck: false, match: toPublicArenaMatch(match)});
        return;
      }

      const nowMs = Date.now();
      if (getMatchRemainingSec(match, nowMs) <= 0) {
        const timeoutOutcome =
          match.heroHp > match.opponentHp
            ? 'victory'
            : match.heroHp < match.opponentHp
              ? 'defeat'
              : 'draw';
        finalizeArenaMatch(ledger, match, timeoutOutcome);
        saveXpLedger(ledger);
        res.json({
          struck: false,
          match: toPublicArenaMatch(match),
          arenaState: buildArenaStatePayload(ledger, user.uid),
        });
        return;
      }

      // Sync optional coordinates safely before checking range
      if (typeof body.hx === 'number' && typeof body.hz === 'number' && typeof body.ox === 'number' && typeof body.oz === 'number') {
        const elapsedMs = Math.max(50, nowMs - (match.lastPosSyncMs ?? match.startedAtMs));
        const prevHero = match.heroPos ?? {x: -2.7, z: 0.65};
        const prevOpp = match.opponentPos ?? {x: 2.7, z: -0.65};
        match.heroPos = applyClampedMove(prevHero, clampArenaPos(body.hx, body.hz, prevHero), elapsedMs, 7.2);
        match.opponentPos = applyClampedMove(prevOpp, clampArenaPos(body.ox, body.oz, prevOpp), elapsedMs, 4.8);
        match.lastPosSyncMs = nowMs;
      }

      const distMeters = getServerMatchDistance(match);
      if (distMeters > 5.4) {
        res.json({struck: false, match: toPublicArenaMatch(match)});
        return;
      }

      const minIntervalMap = {
        Foundation: 3200,
        Intermediate: 2700,
        Advanced: 2300,
        Master: 2000,
      } as const;
      const minGap = minIntervalMap[match.difficulty] ?? 2800;
      if (nowMs - (match.lastAiStrikeMs || 0) < minGap) {
        res.json({struck: false, match: toPublicArenaMatch(match)});
        return;
      }

      // Trust server-tracked guard state only if recently synced (within 2.5s)
      const guardFresh = nowMs - (match.playerDefendingAtMs ?? 0) <= 2500;
      const blocking = guardFresh ? Boolean(match.playerDefending) : false;

      match.lastAiStrikeMs = nowMs;
      const baseAiDmgMap = {
        Foundation: 10,
        Intermediate: 14,
        Advanced: 18,
        Master: 22,
      } as const;
      const rawAiDmg =
        (baseAiDmgMap[match.difficulty] ?? 12) +
        (match.mode === 'ranked' ? 2 : match.mode === 'training' ? -4 : 0);
      const mitigated = blocking ? Math.max(2, Math.round(rawAiDmg * 0.3)) : Math.max(4, rawAiDmg);
      const clampedDmg = Math.min(match.heroHp, mitigated);

      match.heroHp = Math.max(0, match.heroHp - clampedDmg);
      match.combatLog.push({
        id: `ev_${crypto.randomBytes(4).toString('hex')}`,
        atMs: nowMs,
        actor: 'opponent',
        label: blocking ? `${match.opponentName} (Blocked)` : `${match.opponentName} Strike`,
        damage: clampedDmg,
        note: blocking ? 'Guard absorbed 70% impact.' : undefined,
      });
      if (match.combatLog.length > 24) {
        match.combatLog = match.combatLog.slice(-24);
      }

      if (match.heroHp <= 0) {
        if (match.mode === 'training') {
          match.heroHp = 200;
        } else {
          finalizeArenaMatch(ledger, match, 'defeat');
        }
      }

      saveXpLedger(ledger);
      res.json({
        struck: true,
        blocked: blocking,
        damageToHero: clampedDmg,
        match: toPublicArenaMatch(match),
        arenaState: buildArenaStatePayload(ledger, user.uid),
      });
    } catch {
      res.status(500).json({error: 'Could not resolve AI combat tick.'});
    }
  });

  // Pause match & request an educational subject question for ANY normal attack (20/30/40 HP) or Superpower (50 HP)
  app.post('/api/arena/challenge/request', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address first.'});
      return;
    }

    const body = req.body ?? {};
    const matchId = typeof body.matchId === 'string' ? body.matchId.trim() : '';
    const slotId = typeof body.slotId === 'string' ? body.slotId.trim() : '';
    if (!SAFE_ID_PATTERN.test(matchId)) {
      res.status(400).json({error: 'Invalid match ID.'});
      return;
    }
    if (
      slotId !== 'basic' &&
      slotId !== 'advanced' &&
      slotId !== 'rare' &&
      slotId !== 'epic' &&
      slotId !== 'ultimate'
    ) {
      res.status(400).json({error: 'Invalid Arena attack or Superpower slot.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const match = ledger.arenaMatches[matchId];
      if (!match || match.status !== 'active') {
        res.status(404).json({error: 'No active match found.'});
        return;
      }

      // Idempotent guard: never open duplicate questions on repeated taps
      if (match.pendingChallenge) {
        res.json({match: toPublicArenaMatch(match)});
        return;
      }

      const nowMs = Date.now();
      if (getMatchRemainingSec(match, nowMs) <= 0) {
        const timeoutOutcome =
          match.heroHp > match.opponentHp
            ? 'victory'
            : match.heroHp < match.opponentHp
              ? 'defeat'
              : 'draw';
        finalizeArenaMatch(ledger, match, timeoutOutcome);
        saveXpLedger(ledger);
        res.json({match: toPublicArenaMatch(match), arenaState: buildArenaStatePayload(ledger, user.uid)});
        return;
      }

      // Optionally sync coordinates with speed clamp before verifying range
      if (
        typeof body.hx === 'number' &&
        typeof body.hz === 'number' &&
        typeof body.ox === 'number' &&
        typeof body.oz === 'number'
      ) {
        const elapsedMs = Math.max(50, nowMs - (match.lastPosSyncMs ?? match.startedAtMs));
        const prevHero = match.heroPos ?? {x: -2.7, z: 0.65};
        const prevOpp = match.opponentPos ?? {x: 2.7, z: -0.65};
        match.heroPos = applyClampedMove(prevHero, clampArenaPos(body.hx, body.hz, prevHero), elapsedMs, 7.2);
        match.opponentPos = applyClampedMove(prevOpp, clampArenaPos(body.ox, body.oz, prevOpp), elapsedMs, 4.8);
        match.lastPosSyncMs = nowMs;
      }

      const mode: ArenaGameMode = match.mode || 'practice';
      const slots = buildHeroAbilitySlots(
        match.heroId,
        match.unlockedTiers,
        match.abilityUses,
        match.cooldownEndsAtMs,
        nowMs,
        mode,
      );
      const targetSlot = slots.find((s) => s.slotId === slotId);
      if (!targetSlot) {
        res.status(400).json({error: 'Unknown ability tier.'});
        return;
      }
      if (targetSlot.maxUses !== null && targetSlot.usesUsed >= targetSlot.maxUses) {
        res.status(400).json({
          error: `${targetSlot.name} has reached its ${targetSlot.maxUses}-use limit for this match.`,
        });
        return;
      }
      if (targetSlot.cooldownRemainingMs > 120) {
        res.status(429).json({
          error: `${targetSlot.name} is still cooling down (${(targetSlot.cooldownRemainingMs / 1000).toFixed(1)}s left).`,
        });
        return;
      }

      const distMeters = getServerMatchDistance(match);
      if (distMeters > targetSlot.rangeMeters + 1.5) {
        res.status(400).json({
          error: `Move closer for ${targetSlot.name}! (${distMeters.toFixed(1)}m / ${targetSlot.rangeMeters.toFixed(1)}m max range)`,
        });
        return;
      }

      const requestedSubject = typeof body.subject === 'string' ? body.subject.trim() : '';
      const activeSubject =
        match.subject &&
        match.subject.toLowerCase() !== 'select subject' &&
        SAFE_SUBJECT_PATTERN.test(match.subject)
          ? match.subject
          : requestedSubject &&
              requestedSubject.toLowerCase() !== 'select subject' &&
              SAFE_SUBJECT_PATTERN.test(requestedSubject)
            ? requestedSubject
            : '';
      if (!activeSubject) {
        res.status(400).json({error: 'Please select a study subject before attacking.'});
        return;
      }
      if (match.subject !== activeSubject) {
        match.subject = activeSubject;
      }

      const snapQuestionDifficulty = match.questionDifficulty || 'Medium';
      const snapStudentLevel = match.studentLevel || 1;
      const snapClassLevel = match.classLevel || '';
      const snapMaterialId = match.materialId;
      const snapUsedHashes = [...match.usedQuestionHashes];
      const snapRecentQuestions = [...(ledger.arenaRecentQuestions ?? [])];
      const snapHeroPos = match.heroPos ? {...match.heroPos} : undefined;
      const snapOppPos = match.opponentPos ? {...match.opponentPos} : undefined;
      const snapPosSyncMs = match.lastPosSyncMs;

      const generated = await prepareArenaQuestionForMatch({
        uid: user.uid,
        matchId,
        subject: activeSubject,
        questionDifficulty: snapQuestionDifficulty,
        studentLevel: snapStudentLevel,
        classLevel: snapClassLevel,
        abilityName: targetSlot.name,
        tier: targetSlot.tier,
        materialId: snapMaterialId,
        usedQuestionHashes: snapUsedHashes,
        recentQuestions: snapRecentQuestions,
      });

      // Re-load ledger AFTER async generation so concurrent sync/ai-tick writes are never clobbered
      const freshLedger = loadXpLedger(user.uid);
      const freshMatch = freshLedger.arenaMatches[matchId];
      if (!freshMatch || freshMatch.status !== 'active') {
        res.status(409).json({error: 'Match is no longer active.'});
        return;
      }
      if (freshMatch.pendingChallenge) {
        res.json({match: toPublicArenaMatch(freshMatch)});
        return;
      }
      if (freshMatch.subject !== activeSubject) {
        freshMatch.subject = activeSubject;
      }
      if (snapHeroPos) freshMatch.heroPos = snapHeroPos;
      if (snapOppPos) freshMatch.opponentPos = snapOppPos;
      if (snapPosSyncMs) freshMatch.lastPosSyncMs = snapPosSyncMs;

      const rawAttackId =
        typeof body.pendingAttackId === 'string' ? body.pendingAttackId.trim() : '';
      const pendingAttackId =
        rawAttackId && SAFE_ID_PATTERN.test(rawAttackId)
          ? rawAttackId
          : `atk_${crypto.randomBytes(8).toString('hex')}`;

      const pausedAt = Date.now();
      freshMatch.pausedAtMs = pausedAt;
      const askedNormHash = hashNormalizedQuestion(generated.question.prompt);
      const askedRawHash = hashRawQuestionPrompt(generated.question.prompt);
      freshMatch.usedQuestionHashes.push(askedNormHash);
      if (askedRawHash !== askedNormHash) {
        freshMatch.usedQuestionHashes.push(askedRawHash);
      }
      const historyEntry = buildQuestionHistoryEntry(
        generated.question.prompt,
        activeSubject,
        snapQuestionDifficulty,
        pausedAt,
      );
      const prevRecent = (freshLedger.arenaRecentQuestions ?? []).filter(
        (item) => item.normalized !== historyEntry.normalized,
      );
      prevRecent.push(historyEntry);
      freshLedger.arenaRecentQuestions = prevRecent.slice(-60);
      arenaQuestionPrep.recordQuestionAsked({
        uid: user.uid,
        subject: activeSubject,
        questionDifficulty: snapQuestionDifficulty,
        materialId: snapMaterialId,
        prompt: generated.question.prompt,
      });
      freshMatch.pendingChallenge = {
        ...generated.question,
        challengeId: `chq_${crypto.randomBytes(8).toString('hex')}`,
        pendingAttackId,
        slotId: targetSlot.slotId,
        tier: targetSlot.tier,
        abilityName: targetSlot.name,
        abilityHindiName: targetSlot.hindiName,
        fromMaterialName: generated.fromMaterialName,
      };
      freshMatch.challengesAttempted += 1;

      saveXpLedger(freshLedger);
      res.json({match: toPublicArenaMatch(freshMatch)});
    } catch (err) {
      const status =
        typeof (err as {statusCode?: number})?.statusCode === 'number'
          ? (err as {statusCode: number}).statusCode
          : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Could not prepare your battle question right now.',
      });
    }
  });

  // Grade answer strictly server-side: correct applies exact 20/30/40/50 HP damage; wrong cancels attack (0 damage) + short recovery cooldown
  app.post('/api/arena/challenge/answer', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    const body = req.body ?? {};
    const matchId = typeof body.matchId === 'string' ? body.matchId.trim() : '';
    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const selectedIndex =
      typeof body.selectedIndex === 'number' && Number.isInteger(body.selectedIndex)
        ? body.selectedIndex
        : -1;

    if (!SAFE_ID_PATTERN.test(matchId) || !SAFE_ID_PATTERN.test(challengeId)) {
      res.status(400).json({error: 'Invalid challenge submission.'});
      return;
    }
    if (selectedIndex < 0 || selectedIndex > 3) {
      res.status(400).json({error: 'Select an answer option before submitting.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const match = ledger.arenaMatches[matchId];
      if (!match || match.status !== 'active') {
        res.status(404).json({error: 'No active match found.'});
        return;
      }
      if (!match.pendingChallenge || match.pendingChallenge.challengeId !== challengeId) {
        res.status(409).json({error: 'This question has already been answered or closed.'});
        return;
      }
      const submittedAttackId =
        typeof body.pendingAttackId === 'string' ? body.pendingAttackId.trim() : '';
      if (
        submittedAttackId &&
        match.pendingChallenge.pendingAttackId &&
        submittedAttackId !== match.pendingChallenge.pendingAttackId
      ) {
        res.status(409).json({error: 'Pending attack ID does not match active question.'});
        return;
      }

      const challenge = match.pendingChallenge;
      const nowMs = Date.now();
      if (match.pausedAtMs) {
        const pausedSpan = Math.max(0, nowMs - match.pausedAtMs);
        match.pausedTotalMs += pausedSpan;
        match.lastAiStrikeMs += pausedSpan;
        match.pausedAtMs = null;
      }

      // Single-use clear immediately prevents replay/double-damage
      match.pendingChallenge = null;

      const isCorrect = selectedIndex === challenge.correctIndex;
      const tierCfg = ARENA_DAMAGE_TIERS[challenge.tier];
      const mode: ArenaGameMode = match.mode || 'practice';
      const slotCooldownMs =
        mode === 'training' ? Math.round(tierCfg.cooldownMs * 0.65) : tierCfg.cooldownMs;

      let arenaXpEarned = 0;
      let damageDealt = 0;
      let hit = false;
      let recoveryCooldownMs = 0;

      if (isCorrect) {
        const distMeters = getServerMatchDistance(match);
        const inRange = distMeters <= tierCfg.rangeMeters + 1.5;
        if (inRange) {
          damageDealt = Math.min(match.opponentHp, tierCfg.damage);
          match.opponentHp = Math.max(0, match.opponentHp - damageDealt);
          hit = true;
          match.abilityUses[challenge.slotId] = (match.abilityUses[challenge.slotId] ?? 0) + 1;
        }
        match.cooldownEndsAtMs[challenge.slotId] = nowMs + slotCooldownMs;
        match.challengesSolved += 1;
        if (mode !== 'training') {
          arenaXpEarned = tierCfg.isSuperpower ? 14 : mode === 'challenge' ? 10 : 8;
          ledger.arenaXp += arenaXpEarned;
          match.totalArenaXpEarned += arenaXpEarned;
        }
        match.combatLog.push({
          id: `ev_${crypto.randomBytes(4).toString('hex')}`,
          atMs: nowMs,
          actor: 'hero',
          label: `${challenge.abilityName} (${tierCfg.damage} HP)`,
          damage: damageDealt,
          tier: challenge.tier,
          note: hit
            ? `Correct answer! Dealt ${damageDealt} damage (+${arenaXpEarned} Arena XP).`
            : 'Correct answer, but target moved out of range.',
        });

        if (match.opponentHp <= 0) {
          if (mode === 'training') {
            match.opponentHp = 200;
            match.combatLog.push({
              id: `ev_${crypto.randomBytes(4).toString('hex')}`,
              atMs: nowMs,
              actor: 'system',
              label: 'Construct Regenerated',
              damage: 0,
              note: 'Training construct reset to 200 HP for continued practice.',
            });
          } else {
            finalizeArenaMatch(ledger, match, 'victory');
          }
        }
      } else {
        // Confirmed rule: cancel attack completely (0 damage), apply short recovery cooldown, do NOT consume Superpower uses
        recoveryCooldownMs = ARENA_WRONG_ANSWER_COOLDOWN_MS;
        match.cooldownEndsAtMs[challenge.slotId] = nowMs + recoveryCooldownMs;
        match.combatLog.push({
          id: `ev_${crypto.randomBytes(4).toString('hex')}`,
          atMs: nowMs,
          actor: 'system',
          label: `${challenge.abilityName} Cancelled`,
          damage: 0,
          tier: challenge.tier,
          note: `Incorrect answer — 0 damage (${(recoveryCooldownMs / 1000).toFixed(1)}s recovery).`,
        });
      }

      if (match.combatLog.length > 24) {
        match.combatLog = match.combatLog.slice(-24);
      }

      saveXpLedger(ledger);
      if (match.status === 'active') {
        prewarmArenaMatchQuestions({
          uid: user.uid,
          matchId: match.matchId,
          subject: match.subject,
          questionDifficulty: match.questionDifficulty || 'Medium',
          studentLevel: match.studentLevel || 1,
          classLevel: match.classLevel || '',
          materialId: match.materialId,
          usedQuestionHashes: match.usedQuestionHashes,
          recentQuestions: ledger.arenaRecentQuestions,
        });
      }

      res.json({
        outcome: {
          challengeId: challenge.challengeId,
          pendingAttackId: challenge.pendingAttackId,
          slotId: challenge.slotId,
          abilityName: challenge.abilityName,
          isCorrect,
          unlocked: isCorrect,
          cancelled: !isCorrect,
          hit,
          damageDealt,
          recoveryCooldownMs,
          correctIndex: challenge.correctIndex,
          explanation: challenge.explanation,
          arenaXpEarned,
        },
        match: toPublicArenaMatch(match),
        arenaState: buildArenaStatePayload(ledger, user.uid),
      });
    } catch {
      res.status(500).json({error: 'Could not evaluate challenge answer.'});
    }
  });

  app.post('/api/arena/challenge/dismiss', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    const matchId = typeof req.body?.matchId === 'string' ? req.body.matchId.trim() : '';
    if (!SAFE_ID_PATTERN.test(matchId)) {
      res.status(400).json({error: 'Invalid match ID.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      const match = ledger.arenaMatches[matchId];
      if (!match) {
        res.status(404).json({error: 'Match not found.'});
        return;
      }
      const nowMs = Date.now();
      if (match.pausedAtMs) {
        const pausedSpan = Math.max(0, nowMs - match.pausedAtMs);
        match.pausedTotalMs += pausedSpan;
        match.lastAiStrikeMs += pausedSpan;
        match.pausedAtMs = null;
      }
      if (match.pendingChallenge) {
        match.cooldownEndsAtMs[match.pendingChallenge.slotId] = Math.max(
          match.cooldownEndsAtMs[match.pendingChallenge.slotId] ?? 0,
          nowMs + 1200,
        );
      }
      match.pendingChallenge = null;
      saveXpLedger(ledger);
      res.json({match: toPublicArenaMatch(match)});
    } catch {
      res.status(500).json({error: 'Could not resume match right now.'});
    }
  });

  app.post('/api/arena/finish', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    const body = req.body ?? {};
    const matchId = typeof body.matchId === 'string' ? body.matchId.trim() : '';
    const reason = body.reason === 'timeout' ? 'timeout' : 'forfeit';
    if (!SAFE_ID_PATTERN.test(matchId)) {
      res.status(400).json({error: 'Invalid match ID.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      const match = ledger.arenaMatches[matchId];
      if (!match) {
        res.status(404).json({error: 'Match not found.'});
        return;
      }
      if (match.status === 'active') {
        if (reason === 'timeout') {
          const outcome =
            match.heroHp > match.opponentHp
              ? 'victory'
              : match.heroHp < match.opponentHp
                ? 'defeat'
                : 'draw';
          finalizeArenaMatch(ledger, match, outcome);
        } else {
          // Forfeiting never grants victory rewards
          finalizeArenaMatch(ledger, match, match.mode === 'training' ? 'completed' : 'defeat');
        }
        saveXpLedger(ledger);
      }
      res.json({
        match: toPublicArenaMatch(match),
        arenaState: buildArenaStatePayload(ledger, user.uid),
      });
    } catch {
      res.status(500).json({error: 'Could not finish Arena match right now.'});
    }
  });

  // --- Function 11: Lucky Royale (Predetermined Milestone Rewards - Zero Gambling) ---
  function computeRoyaleTokenBreakdown(ledger: XpLedger) {
    const fromChallenges = countCompletedChallenges(ledger);
    const fromLearningActivities = Math.floor(
      ledger.transactions.filter((tx) => tx.type !== 'quiz_high_score_bonus').length / 2,
    );
    const fromArenaVictories = ledger.arenaWins;
    const totalEarnedTokens = fromChallenges + fromLearningActivities + fromArenaVictories;
    const usedTokens = ledger.royaleUsedTokens;
    const availableTokens = Math.max(0, totalEarnedTokens - usedTokens);
    return {
      totalEarnedTokens,
      usedTokens,
      availableTokens,
      milestoneBreakdown: {
        fromChallenges,
        fromLearningActivities,
        fromArenaVictories,
      },
    };
  }

  function buildRoyaleStatePayload(ledger: XpLedger) {
    const tokens = computeRoyaleTokenBreakdown(ledger);
    const cursor = tokens.usedTokens;
    const nextOnePreview = getPredeterminedRoyaleItem(cursor);
    const nextFivePreview = [0, 1, 2, 3, 4].map((offset) =>
      getPredeterminedRoyaleItem(cursor + offset),
    );
    const claimedSet = new Set(ledger.royaleClaimedIds);
    const upcomingTrack = [];
    const trackStart = Math.max(0, cursor - 2);
    for (let i = trackStart; i < trackStart + 8; i += 1) {
      const item = getPredeterminedRoyaleItem(i);
      upcomingTrack.push({
        ...item,
        claimed: claimedSet.has(item.id) || i < cursor,
      });
    }

    return {
      coins: ledger.coins,
      availableTokens: tokens.availableTokens,
      totalEarnedTokens: tokens.totalEarnedTokens,
      usedTokens: tokens.usedTokens,
      currentTierIndex: cursor,
      milestoneBreakdown: tokens.milestoneBreakdown,
      featuredReward: ROYALE_FEATURED_REWARD,
      nextOnePreview,
      nextFivePreview,
      upcomingTrack,
      history: [...ledger.royaleHistory].reverse().slice(0, 50),
    };
  }

  app.get('/api/royale/state', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      res.json(buildRoyaleStatePayload(ledger));
    } catch {
      res.status(500).json({error: 'Could not load Lucky Royale right now.'});
    }
  });

  app.post('/api/royale/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before claiming Vault rewards.'});
      return;
    }

    const rawCount = req.body?.count;
    const count = rawCount === 5 ? 5 : rawCount === 1 ? 1 : 0;
    if (count !== 1 && count !== 5) {
      res.status(400).json({error: 'Claim mode must be 1 or 5 guaranteed rewards.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const tokens = computeRoyaleTokenBreakdown(ledger);
      if (tokens.availableTokens < count) {
        res.status(400).json({
          error: `Need ${count} Milestone Token${count > 1 ? 's' : ''} (you have ${tokens.availableTokens}). Earn more through challenges, learning activities, and Arena victories.`,
        });
        return;
      }

      const claimedItems: RoyaleClaimHistoryRecord[] = [];
      const cursorStart = ledger.royaleUsedTokens;
      const claimedSet = new Set(ledger.royaleClaimedIds);
      const claimMode = count === 5 ? ('5-reward' as const) : ('1-reward' as const);

      for (let i = 0; i < count; i += 1) {
        const reward = getPredeterminedRoyaleItem(cursorStart + i);
        if (claimedSet.has(reward.id)) {
          res.status(409).json({error: `Milestone reward ${reward.name} was already claimed.`});
          return;
        }
        claimedSet.add(reward.id);
        ledger.royaleClaimedIds.push(reward.id);

        if (reward.coinBonus > 0) {
          addCoinsInLedger(
            ledger,
            `royale:${reward.id}`,
            reward.coinBonus,
            `Lucky Royale: ${reward.name}`,
          );
        }
        if (
          reward.cosmeticItemId &&
          SHOP_ITEM_BY_ID[reward.cosmeticItemId] &&
          !ledger.ownedShopItemIds.includes(reward.cosmeticItemId)
        ) {
          ledger.ownedShopItemIds.push(reward.cosmeticItemId);
        }

        const record: RoyaleClaimHistoryRecord = {
          id: `ry_${crypto.randomBytes(6).toString('hex')}`,
          rewardId: reward.id,
          tierNumber: reward.tierNumber,
          name: reward.name,
          categoryLabel: reward.categoryLabel,
          coinBonus: reward.coinBonus,
          cosmeticItemId: reward.cosmeticItemId,
          claimMode,
          claimedAt: new Date().toISOString(),
        };
        ledger.royaleHistory.push(record);
        claimedItems.push(record);
      }

      ledger.royaleUsedTokens = cursorStart + count;
      saveXpLedger(ledger);

      res.json({
        claimedItems,
        royaleState: buildRoyaleStatePayload(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not claim Lucky Royale rewards right now.'});
    }
  });

  // --- Function 12: Virtual Shop ---
  function buildShopStatePayload(ledger: XpLedger) {
    const ownedSet = new Set(ledger.ownedShopItemIds);
    const catalog = SHOP_CATALOG.map((item) => ({
      ...item,
      owned: ownedSet.has(item.id),
      equipped: ledger.equippedCosmetics?.[item.slot] === item.id,
    }));
    const shopTx = [...ledger.coinTransactions]
      .reverse()
      .filter((t) => t.delta < 0 || t.eventKey.startsWith('shop:') || t.eventKey.startsWith('royale:'))
      .slice(0, 40);

    return {
      coins: ledger.coins,
      catalog,
      ownedItemIds: ledger.ownedShopItemIds,
      equippedCosmetics: ledger.equippedCosmetics ?? {},
      transactions: shopTx,
    };
  }

  app.get('/api/shop/state', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      res.json(buildShopStatePayload(ledger));
    } catch {
      res.status(500).json({error: 'Could not load the Virtual Shop right now.'});
    }
  });

  app.post('/api/shop/purchase', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before purchasing items.'});
      return;
    }

    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
    const item = SHOP_ITEM_BY_ID[itemId];
    if (!item) {
      res.status(400).json({error: 'Unknown Virtual Shop item.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      if (ledger.ownedShopItemIds.includes(item.id)) {
        res.status(400).json({error: `You already own "${item.name}".`});
        return;
      }
      if (ledger.coins < item.price) {
        res.status(400).json({
          error: `Not enough virtual coins. Need ${item.price} coins (balance: ${ledger.coins}).`,
        });
        return;
      }

      addCoinsInLedger(ledger, `shop:buy:${item.id}`, -item.price, `Shop: ${item.name}`);
      ledger.ownedShopItemIds.push(item.id);
      if (!ledger.equippedCosmetics[item.slot]) {
        ledger.equippedCosmetics[item.slot] = item.id;
      }
      saveXpLedger(ledger);

      res.json({
        purchasedItem: item,
        shopState: buildShopStatePayload(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not complete your purchase right now.'});
    }
  });

  app.post('/api/shop/equip', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before updating cosmetics.'});
      return;
    }

    const body = req.body ?? {};
    const slot = typeof body.slot === 'string' ? (body.slot.trim() as CosmeticSlotKey) : null;
    const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : null;
    const validSlots: CosmeticSlotKey[] = [
      'heroAuraTheme',
      'profileFrame',
      'profileTitle',
      'arenaEffect',
      'dashboardTheme',
      'achievementFrame',
      'studyKeepsake',
    ];
    if (!slot || !validSlots.includes(slot)) {
      res.status(400).json({error: 'Invalid cosmetic slot.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      if (!itemId) {
        delete ledger.equippedCosmetics[slot];
        saveXpLedger(ledger);
        res.json({shopState: buildShopStatePayload(ledger)});
        return;
      }

      const item = SHOP_ITEM_BY_ID[itemId];
      if (!item || item.slot !== slot) {
        res.status(400).json({error: 'Invalid cosmetic item for this slot.'});
        return;
      }
      if (!ledger.ownedShopItemIds.includes(item.id)) {
        res.status(403).json({error: `Unlock or purchase "${item.name}" before equipping it.`});
        return;
      }

      ledger.equippedCosmetics[slot] = item.id;
      saveXpLedger(ledger);
      res.json({shopState: buildShopStatePayload(ledger)});
    } catch {
      res.status(500).json({error: 'Could not equip this cosmetic item right now.'});
    }
  });

  // --- Function 13: Achievements & Rewards ---
  function computeAchievementMetrics(ledger: XpLedger) {
    const totalStudySeconds = getTotalStudySeconds(ledger);
    const level = computeServerLevelProgress(ledger.totalXp, totalStudySeconds).level;
    const charSnapshot = buildCharactersPayload(ledger);
    const activeDates = new Set(ledger.transactions.map((t) => t.dateKey));
    const streaks = computeStreaksFromDates(activeDates);

    return {
      tutorAndMaterialCount: ledger.transactions.filter(
        (t) => t.type === 'tutor_question' || t.type === 'study_material_session',
      ).length,
      quizzesCompletedCount: Object.values(ledger.quizzes).filter((q) => q.submitted).length,
      topicsCompletedCount: ledger.completedTopics.length,
      studyMinutes: Math.floor(totalStudySeconds / 60),
      challengesCompletedCount: countCompletedChallenges(ledger),
      weeklyGoalsClaimedCount: ledger.transactions.filter((t) => t.type === 'weekly_goal').length,
      studentLevel: level,
      unlockedHeroesCount: charSnapshot.unlockedCount,
      evolutionsCount: ledger.evolutionHistory.length,
      ascendedHeroesCount: Object.values(ledger.heroEvolutions).filter((e) => e.stage === 3).length,
      arenaBattlesCount: ledger.arenaBattlesCount,
      arenaWinsCount: ledger.arenaWins,
      longestStreakDays: Math.max(streaks.currentStreakDays, streaks.longestStreakDays),
    };
  }

  function buildAchievementsStatePayload(ledger: XpLedger) {
    const metrics = computeAchievementMetrics(ledger);
    const claimedSet = new Set(ledger.claimedAchievementIds);
    const claimRecordById = new Map<string, AchievementUnlockRecord>();
    for (const rec of ledger.achievementHistory) {
      claimRecordById.set(rec.achievementId, rec);
    }

    const rows = ACHIEVEMENT_CATALOG.map((def) => {
      const rawCurrent = metrics[def.metricKey] ?? 0;
      const current = Math.min(def.target, Math.max(0, rawCurrent));
      const completed = rawCurrent >= def.target;
      const claimed = claimedSet.has(def.id);
      const status: 'locked' | 'in_progress' | 'completed' = completed
        ? 'completed'
        : current > 0
          ? 'in_progress'
          : 'locked';
      const progressPercent = Math.min(
        100,
        Math.max(0, Math.round((current / Math.max(1, def.target)) * 100)),
      );
      return {
        ...def,
        current,
        progressPercent,
        status,
        claimed,
        claimedAt: claimRecordById.get(def.id)?.claimedAt,
      };
    });

    const totalCoinsFromAchievements = ledger.achievementHistory.reduce(
      (sum, r) => sum + r.coinsAwarded,
      0,
    );

    return {
      coins: ledger.coins,
      achievements: rows,
      stats: {
        totalCount: rows.length,
        completedCount: rows.filter((r) => r.status === 'completed').length,
        claimedCount: rows.filter((r) => r.claimed).length,
        readyToClaimCount: rows.filter((r) => r.status === 'completed' && !r.claimed).length,
        totalCoinsFromAchievements,
      },
      history: [...ledger.achievementHistory].reverse().slice(0, 50),
      equippedAchievementFrame: ledger.equippedCosmetics?.achievementFrame ?? null,
    };
  }

  app.get('/api/achievements/state', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      res.json(buildAchievementsStatePayload(ledger));
    } catch {
      res.status(500).json({error: 'Could not load Achievements right now.'});
    }
  });

  app.post('/api/achievements/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({error: 'Please verify your email address before claiming achievement rewards.'});
      return;
    }

    const achievementId =
      typeof req.body?.achievementId === 'string' ? req.body.achievementId.trim() : '';
    const def = ACHIEVEMENT_CATALOG.find((a) => a.id === achievementId);
    if (!def) {
      res.status(400).json({error: 'Unknown achievement identifier.'});
      return;
    }

    try {
      const ledger = loadXpLedger(user.uid);
      const eventKey = `ach:${def.id}`;
      if (ledger.claimedAchievementIds.includes(def.id) || ledger.awardedKeys.includes(eventKey)) {
        res.status(400).json({error: `"${def.title}" has already been claimed.`});
        return;
      }

      const metrics = computeAchievementMetrics(ledger);
      const currentVal = metrics[def.metricKey] ?? 0;
      if (currentVal < def.target) {
        res.status(400).json({
          error: `Complete the requirement first (${currentVal}/${def.target}).`,
        });
        return;
      }

      ledger.awardedKeys.push(eventKey);
      ledger.claimedAchievementIds.push(def.id);
      if (def.coinReward > 0) {
        addCoinsInLedger(ledger, eventKey, def.coinReward, `Achievement: ${def.title}`);
      }
      const record: AchievementUnlockRecord = {
        id: `ac_${crypto.randomBytes(6).toString('hex')}`,
        achievementId: def.id,
        title: def.title,
        category: def.category,
        coinsAwarded: def.coinReward,
        badgeLabel: def.badgeLabel,
        claimedAt: new Date().toISOString(),
      };
      ledger.achievementHistory.push(record);
      saveXpLedger(ledger);

      res.json({
        claimedRecord: record,
        achievementsState: buildAchievementsStatePayload(ledger),
      });
    } catch {
      res.status(500).json({error: 'Could not claim this achievement reward right now.'});
    }
  });

  // Separate Online PvP stats & leaderboard endpoint (strictly isolated from learning XP and AI Arena ledger)
  app.get('/api/arena/pvp/stats', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authedUser;
    if (!user) {
      res.status(401).json({error: 'Sign in required.'});
      return;
    }
    try {
      const ledger = loadXpLedger(user.uid);
      const callsign = ledger.arenaCallsign?.trim() || getDefaultArenaCallsign(user.uid);
      const stats = buildPvpStatsPayload(user.uid, callsign, ledger.selectedHeroId || 'bhima');
      res.json(stats);
    } catch {
      res.status(500).json({error: 'Could not load PvP stats right now.'});
    }
  });

  // Never let missing static assets (.glb, .gltf, .bin, images, textures, json) fall through
  // to Vite/Express SPA index.html fallback (200 text/html).
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(req.path || '');
    } catch {
      res.status(400).json({error: 'Invalid asset path.'});
      return;
    }
    if (decodedPath.includes('\0')) {
      res.status(400).json({error: 'Invalid asset path.'});
      return;
    }
    if (decodedPath.startsWith('/api/assets/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).json({error: 'Asset API resource not found.', path: decodedPath});
      return;
    }
    if (!/^\/assets\/.+\.(glb|gltf|bin|png|jpe?g|webp|svg|hdr|exr|json|ico)$/i.test(decodedPath)) {
      next();
      return;
    }
    // Never mask Vite hashed bundle assets under dist/assets/ in production
    const relPath = decodedPath.slice(1); // strip leading "/"
    const baseDirs =
      process.env.NODE_ENV !== 'production'
        ? [path.resolve(process.cwd(), 'public'), path.resolve(process.cwd(), 'dist')]
        : [path.resolve(process.cwd(), 'dist'), path.resolve(process.cwd(), 'public')];
    const matchedPath = baseDirs
      .map((baseDir) => {
        const candidate = path.resolve(baseDir, relPath);
        if (!candidate.startsWith(baseDir + path.sep)) return null;
        try {
          return fs.statSync(candidate).isFile() ? candidate : null;
        } catch {
          return null;
        }
      })
      .find(Boolean);

    if (!matchedPath) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).json({
        error: `Asset file is not present on server: ${decodedPath}`,
        path: decodedPath,
      });
      return;
    }

    // Serve 3D binary/JSON assets directly with explicit MIME types and HTTP 206 byte-range support
    if (/\.(glb|gltf|bin)$/i.test(decodedPath)) {
      const mimeType = getMimeTypeForFilename(decodedPath);
      streamFileWithRanges(req, res, matchedPath, mimeType, 'public, max-age=86400');
      return;
    }

    next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true, hmr: false, ws: false},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicDir = path.resolve(process.cwd(), 'public');
    const setAssetStaticHeaders = (res: Response, filePath: string) => {
      const normalized = filePath.replace(/\\/g, '/');
      if (normalized.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (normalized.includes('/assets/') && /\.(js|css|woff2?)$/i.test(normalized)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (/\.glb$/i.test(normalized)) {
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Accept-Ranges', 'bytes');
      } else if (/\.gltf$/i.test(normalized)) {
        res.setHeader('Content-Type', 'model/gltf+json');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Accept-Ranges', 'bytes');
      } else if (/\.bin$/i.test(normalized)) {
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Accept-Ranges', 'bytes');
      } else if (/\.webp$/i.test(normalized)) {
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=604800');
      } else if (/\.(png|jpg|jpeg|svg|ico)$/i.test(normalized)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
    };
    app.use(
      express.static(distDir, {
        etag: true,
        acceptRanges: true,
        dotfiles: 'ignore',
        setHeaders: setAssetStaticHeaders,
      }),
    );
    // Safe fallback to public/assets (e.g., if a large binary like bhima.glb was not copied to dist/)
    if (fs.existsSync(path.join(publicDir, 'assets'))) {
      app.use(
        '/assets',
        express.static(path.join(publicDir, 'assets'), {
          etag: true,
          acceptRanges: true,
          dotfiles: 'ignore',
          index: false,
          setHeaders: setAssetStaticHeaders,
        }),
      );
    }
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Global Express error handler — returns sanitized JSON without exposing stack traces or secrets.
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const statusCandidate =
      err && typeof err === 'object' && 'status' in err
        ? Number((err as {status?: unknown}).status)
        : 500;
    const status =
      Number.isInteger(statusCandidate) && statusCandidate >= 400 && statusCandidate < 600
        ? statusCandidate
        : 500;
    console.error(
      '[server-error]',
      JSON.stringify({
        method: req.method,
        path: redactSensitiveText(req.path || '/', 120),
        status,
        message: redactSensitiveText(err, 300),
        timestamp: new Date().toISOString(),
      }),
    );
    res.status(status).json({
      error: status >= 500 ? 'An unexpected server error occurred. Please try again.' : 'Invalid request.',
    });
  });

  const httpServer = http.createServer(app);
  const pvpServer = attachArenaMultiplayer(httpServer, {
    verifyIdToken: verifyFirebaseIdToken,
    getPlayerProfile: (uid) => {
      const ledger = loadXpLedger(uid);
      const charPayload = buildCharactersPayload(ledger);
      const heroStages: Record<string, 1 | 2 | 3> = {};
      const heroNames: Record<string, string> = {};
      const unlockedHeroIds: string[] = [];
      for (const h of charPayload.heroes) {
        const cfg = SERVER_HERO_ROSTER.find((r) => r.id === h.id);
        heroStages[h.id] = h.stage;
        heroNames[h.id] = cfg?.name || h.id;
        if (h.unlocked) unlockedHeroIds.push(h.id);
      }
      return {
        uid,
        callsign: ledger.arenaCallsign?.trim() || getDefaultArenaCallsign(uid),
        selectedHeroId: ledger.selectedHeroId || 'bhima',
        unlockedHeroIds,
        heroStages,
        heroNames,
        studentLevel: charPayload.level,
        classLevel: '',
      };
    },
    generateQuestion: async (params) => {
      return prepareArenaQuestionForMatch({
        ...params,
        matchId: params.matchId || 'pvp',
      });
    },
    prewarmQuestions: (params) => {
      prewarmArenaMatchQuestions(params);
    },
    clearMatchQuestions: (matchId) => {
      arenaQuestionPrep.clearMatch(matchId);
    },
    validateMaterialOwner: (uid, materialId) => {
      const check = loadOwnedMaterialForArena(uid, materialId);
      return check.ok;
    },
    isFutureSlot: (heroId) => FUTURE_SLOT_ID_PATTERN.test(heroId),
  });

  const server = httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Bot_ brain server listening on http://localhost:${PORT} (WS PvP /ws/arena ready · online=${pvpServer.getOnlineCount()})`,
    );
  });

  let shuttingDown = false;
  const gracefulShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] Received ${signal}, draining active connections...`);
    const forceTimer = setTimeout(() => {
      console.error('[shutdown] Force exiting after grace timeout.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();
    server.close((err) => {
      clearTimeout(forceTimer);
      if (err) {
        console.error('[shutdown] Error closing HTTP server:', err.message);
        process.exit(1);
      }
      console.log('[shutdown] Clean shutdown complete.');
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Bot_ brain server:', err);
  process.exit(1);
});
