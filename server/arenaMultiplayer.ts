/**
 * Server-authoritative real-time WebSocket multiplayer engine for Bot_ brain Fight Arena.
 *
 * Guarantees:
 *  - Real authenticated Firebase students ONLY (zero AI bots, zero fake online counts/results)
 *  - Dedicated isolated PvP persistence under `.data/arena-pvp/` (never mixes with learning XP or AI Arena ledger)
 *  - Server-computed distance, cooldowns, Superpower limits, single-use idempotent question grading
 *  - Private safety: never exposes emails, raw UIDs, or private uploaded material names/text to opponents
 *  - Zero public/voice chat, zero paid entry, zero gambling
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import type {Server as HttpServer} from 'node:http';
import path from 'node:path';
import {WebSocket, WebSocketServer} from 'ws';
import {
  ARENA_DAMAGE_TIERS,
  ARENA_MAX_RADIUS_METERS,
  ARENA_WRONG_ANSWER_COOLDOWN_MS,
  buildHeroAbilitySlots,
} from '../src/lib/phase3Catalog.ts';
import type {
  ArenaAbilityTier,
  ArenaCombatEvent,
  ArenaPvpHistoryRecord,
  ArenaPvpLeaderboardRow,
  ArenaPvpMatchPublic,
  ArenaPvpPlayerPublic,
  ArenaPvpStatsPayload,
  ArenaQuestionDifficulty,
} from '../src/lib/types.ts';

const PVP_BASE_DIR = path.resolve(process.cwd(), '.data', 'arena-pvp');
const PVP_PLAYERS_DIR = path.join(PVP_BASE_DIR, 'players');
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_SUBJECT_PATTERN = /^[a-zA-Z0-9 .&()/'+-]{2,40}$/;
const PVP_MATCH_DURATION_SEC = 120;
const DISCONNECT_GRACE_MS = 15000;
const AUTH_TIMEOUT_MS = 8000;
const MAX_MOVE_SPEED_MPS = 7.2;
const MOVE_RATE_LIMIT_MS = 40;
const HEARTBEAT_INTERVAL_MS = 15000;
const BROADCAST_INTERVAL_MS = 85; // ~11.7 Hz

export interface PvpVerifiedUser {
  uid: string;
  emailVerified: boolean;
}

export interface PvpPlayerProfile {
  uid: string;
  callsign: string;
  selectedHeroId: string;
  unlockedHeroIds: string[];
  heroStages: Record<string, 1 | 2 | 3>;
  heroNames: Record<string, string>;
  studentLevel: number;
  classLevel: string;
}

export interface PvpQuestionResult {
  question: {
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
  fromMaterialName: string | null;
}

export interface ArenaMultiplayerDeps {
  verifyIdToken: (token: string) => Promise<PvpVerifiedUser | null>;
  getPlayerProfile: (uid: string) => PvpPlayerProfile;
  generateQuestion: (params: {
    uid: string;
    matchId?: string;
    subject: string;
    questionDifficulty: ArenaQuestionDifficulty;
    studentLevel: number;
    classLevel: string;
    abilityName: string;
    tier: ArenaAbilityTier;
    materialId: string | null;
    usedQuestionHashes: string[];
  }) => Promise<PvpQuestionResult>;
  prewarmQuestions?: (params: {
    uid: string;
    matchId: string;
    subject: string;
    questionDifficulty: ArenaQuestionDifficulty;
    studentLevel: number;
    classLevel: string;
    materialId: string | null;
    usedQuestionHashes: string[];
  }) => void;
  clearMatchQuestions?: (matchId: string) => void;
  validateMaterialOwner: (uid: string, materialId: string) => boolean;
  isFutureSlot: (heroId: string) => boolean;
}

interface StoredPvpLedger {
  uid: string;
  callsign: string;
  selectedHeroId: string;
  pvpRating: number;
  wins: number;
  losses: number;
  draws: number;
  matchesPlayed: number;
  history: ArenaPvpHistoryRecord[];
  updatedAt: string;
}

interface PendingPvpChallenge {
  challengeId: string;
  pendingAttackId?: string;
  slotId: string;
  tier: ArenaAbilityTier;
  abilityName: string;
  abilityHindiName: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  fromMaterialName: string | null;
  createdAtMs: number;
}

interface RoomPlayerState {
  side: 'a' | 'b';
  uid: string;
  callsign: string;
  heroId: string;
  heroName: string;
  heroStage: 1 | 2 | 3;
  studentLevel: number;
  classLevel: string;
  subject: string;
  questionDifficulty: ArenaQuestionDifficulty;
  materialId: string | null;
  hp: number;
  x: number;
  z: number;
  rotY: number;
  anim: ArenaPvpPlayerPublic['anim'];
  defending: boolean;
  lastMoveAtMs: number;
  cooldownEndsAtMs: Record<string, number>;
  abilityUses: Record<string, number>;
  usedQuestionHashes: string[];
  pendingChallenge: PendingPvpChallenge | null;
  requestingQuestion: boolean;
  challengesSolved: number;
  challengesAttempted: number;
  disconnectedAtMs: number | null;
  pvpRatingBefore: number;
  ratingDelta: number;
  pvpWins: number;
  pvpLosses: number;
  pvpDraws: number;
}

interface PvpRoom {
  matchId: string;
  startedAtMs: number;
  endsAtMs: number;
  status: 'active' | 'finished';
  winnerSide: 'a' | 'b' | 'draw' | null;
  winReason: 'ko' | 'timeout' | 'forfeit' | 'disconnect' | null;
  a: RoomPlayerState;
  b: RoomPlayerState;
  combatLog: ArenaCombatEvent[];
  finishedAtMs: number | null;
}

interface QueueEntry {
  uid: string;
  callsign: string;
  heroId: string;
  heroName: string;
  heroStage: 1 | 2 | 3;
  studentLevel: number;
  classLevel: string;
  subject: string;
  questionDifficulty: ArenaQuestionDifficulty;
  materialId: string | null;
  queuedAtMs: number;
}

interface AuthedSocket extends WebSocket {
  isAlive?: boolean;
  authedUid?: string;
  emailVerified?: boolean;
  lastMsgAtMs?: number;
  msgWindowCount?: number;
  msgWindowStartMs?: number;
  authTimer?: NodeJS.Timeout;
}

function ensurePvpDirs() {
  if (!fs.existsSync(PVP_PLAYERS_DIR)) {
    fs.mkdirSync(PVP_PLAYERS_DIR, {recursive: true});
  }
}

function getPvpLedgerPath(uid: string): string {
  const safeUid = uid.trim();
  if (!SAFE_ID_PATTERN.test(safeUid)) {
    throw new Error('Invalid player identifier.');
  }
  const resolved = path.resolve(PVP_PLAYERS_DIR, `${safeUid}.json`);
  if (!resolved.startsWith(PVP_PLAYERS_DIR + path.sep)) {
    throw new Error('Path confinement violation.');
  }
  return resolved;
}

function loadPvpLedger(uid: string, fallbackCallsign = 'Scholar', fallbackHeroId = 'bhima'): StoredPvpLedger {
  ensurePvpDirs();
  const filePath = getPvpLedgerPath(uid);
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<StoredPvpLedger>;
      return {
        uid,
        callsign: typeof parsed.callsign === 'string' && parsed.callsign.trim() ? parsed.callsign.trim().slice(0, 24) : fallbackCallsign,
        selectedHeroId: typeof parsed.selectedHeroId === 'string' && parsed.selectedHeroId ? parsed.selectedHeroId : fallbackHeroId,
        pvpRating: typeof parsed.pvpRating === 'number' && Number.isFinite(parsed.pvpRating) ? Math.max(100, Math.round(parsed.pvpRating)) : 1000,
        wins: typeof parsed.wins === 'number' && parsed.wins >= 0 ? Math.floor(parsed.wins) : 0,
        losses: typeof parsed.losses === 'number' && parsed.losses >= 0 ? Math.floor(parsed.losses) : 0,
        draws: typeof parsed.draws === 'number' && parsed.draws >= 0 ? Math.floor(parsed.draws) : 0,
        matchesPlayed: typeof parsed.matchesPlayed === 'number' && parsed.matchesPlayed >= 0 ? Math.floor(parsed.matchesPlayed) : 0,
        history: Array.isArray(parsed.history) ? parsed.history.slice(-40) : [],
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    } catch {
      // Recover safely below
    }
  }
  return {
    uid,
    callsign: fallbackCallsign,
    selectedHeroId: fallbackHeroId,
    pvpRating: 1000,
    wins: 0,
    losses: 0,
    draws: 0,
    matchesPlayed: 0,
    history: [],
    updatedAt: new Date().toISOString(),
  };
}

function savePvpLedger(ledger: StoredPvpLedger) {
  ensurePvpDirs();
  ledger.updatedAt = new Date().toISOString();
  const filePath = getPvpLedgerPath(ledger.uid);
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(ledger, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function clampArenaPos(rawX: unknown, rawZ: unknown, fallback: {x: number; z: number}): {x: number; z: number} {
  const x = typeof rawX === 'number' && Number.isFinite(rawX) ? rawX : fallback.x;
  const z = typeof rawZ === 'number' && Number.isFinite(rawZ) ? rawZ : fallback.z;
  const r = Math.hypot(x, z);
  if (r > ARENA_MAX_RADIUS_METERS && r > 0) {
    return {x: (x / r) * ARENA_MAX_RADIUS_METERS, z: (z / r) * ARENA_MAX_RADIUS_METERS};
  }
  return {x, z};
}

function shortHash(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

function computeEloDelta(ratingA: number, ratingB: number, scoreA: 0 | 0.5 | 1): number {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  return Math.round(24 * (scoreA - expectedA));
}

const VALID_ANIMS = new Set<ArenaPvpPlayerPublic['anim']>([
  'idle',
  'walk',
  'run',
  'defend',
  'jump',
  'landing',
  'bow_aim',
  'intro',
  'attack_basic',
  'attack_super',
  'superpower_1',
  'superpower_2',
  'superpower_3',
  'hit',
  'victory',
  'defeat',
]);

export function buildPvpStatsPayload(currentUid: string, fallbackCallsign = 'Scholar', fallbackHeroId = 'bhima'): ArenaPvpStatsPayload {
  ensurePvpDirs();
  const self = loadPvpLedger(currentUid, fallbackCallsign, fallbackHeroId);
  const rows: StoredPvpLedger[] = [];
  try {
    const files = fs.readdirSync(PVP_PLAYERS_DIR).filter((f) => f.endsWith('.json'));
    for (const file of files.slice(0, 200)) {
      const uid = file.slice(0, -5);
      if (!SAFE_ID_PATTERN.test(uid)) continue;
      rows.push(loadPvpLedger(uid));
    }
  } catch {
    // Non-fatal
  }
  if (!rows.some((r) => r.uid === currentUid)) {
    rows.push(self);
  }
  rows.sort((a, b) => {
    if (b.pvpRating !== a.pvpRating) return b.pvpRating - a.pvpRating;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.callsign.localeCompare(b.callsign);
  });
  const leaderboard: ArenaPvpLeaderboardRow[] = rows.slice(0, 30).map((r, idx) => ({
    rank: idx + 1,
    callsign: r.callsign,
    selectedHeroId: r.selectedHeroId,
    pvpRating: r.pvpRating,
    wins: r.wins,
    losses: r.losses,
    draws: r.draws,
    matchesPlayed: r.matchesPlayed,
    isYou: r.uid === currentUid,
  }));
  return {
    pvpRating: self.pvpRating,
    wins: self.wins,
    losses: self.losses,
    draws: self.draws,
    matchesPlayed: self.matchesPlayed,
    leaderboard,
    history: [...self.history].reverse().slice(0, 25),
  };
}

export interface ArenaMultiplayerHandle {
  getOnlineCount: () => number;
  getQueueCount: () => number;
  getActiveRoomCount: () => number;
  close: () => void;
}

export function attachArenaMultiplayer(server: HttpServer, deps: ArenaMultiplayerDeps): ArenaMultiplayerHandle {
  const wss = new WebSocketServer({server, path: '/ws/arena', maxPayload: 16 * 1024});

  const onlineSockets = new Map<string, Set<AuthedSocket>>();
  const queue = new Map<string, QueueEntry>();
  const rooms = new Map<string, PvpRoom>();
  const userToRoom = new Map<string, string>();

  const sendJson = (ws: WebSocket, payload: unknown) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const sendToUser = (uid: string, payload: unknown) => {
    const set = onlineSockets.get(uid);
    if (!set) return;
    const raw = JSON.stringify(payload);
    for (const sock of set) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(raw);
      }
    }
  };

  const broadcastPresence = () => {
    const payload = JSON.stringify({
      type: 'presence',
      onlineCount: onlineSockets.size,
      queueCount: queue.size,
      activeMatches: rooms.size,
    });
    for (const set of onlineSockets.values()) {
      for (const sock of set) {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(payload);
        }
      }
    }
  };

  const toPublicPlayer = (p: RoomPlayerState): ArenaPvpPlayerPublic => ({
    side: p.side,
    callsign: p.callsign,
    heroId: p.heroId,
    heroName: p.heroName,
    heroStage: p.heroStage,
    studentLevel: p.studentLevel,
    hp: p.hp,
    maxHp: 200,
    x: Number(p.x.toFixed(2)),
    z: Number(p.z.toFixed(2)),
    rotY: Number(p.rotY.toFixed(3)),
    anim: p.anim,
    defending: p.defending,
    connected: p.disconnectedAtMs === null,
    answeringQuestion: Boolean(p.pendingChallenge || p.requestingQuestion),
    pvpRating: p.pvpRatingBefore + p.ratingDelta,
    pvpWins: p.pvpWins,
    pvpLosses: p.pvpLosses,
    pvpDraws: p.pvpDraws,
    challengesSolved: p.challengesSolved,
    challengesAttempted: p.challengesAttempted,
  });

  const toPublicMatchFor = (room: PvpRoom, uid: string, nowMs = Date.now()): ArenaPvpMatchPublic | null => {
    const you = room.a.uid === uid ? room.a : room.b.uid === uid ? room.b : null;
    if (!you) return null;
    const opp = you.side === 'a' ? room.b : room.a;
    const abilities = buildHeroAbilitySlots(
      you.heroId,
      ['basic', 'advanced', 'rare', 'epic', 'ultimate'],
      you.abilityUses,
      you.cooldownEndsAtMs,
      nowMs,
      'ranked',
    );
    const pendingChallenge = you.pendingChallenge
      ? {
          challengeId: you.pendingChallenge.challengeId,
          pendingAttackId: you.pendingChallenge.pendingAttackId,
          slotId: you.pendingChallenge.slotId,
          tier: you.pendingChallenge.tier,
          abilityName: you.pendingChallenge.abilityName,
          abilityHindiName: you.pendingChallenge.abilityHindiName,
          subject: you.subject,
          difficulty: you.questionDifficulty,
          // Keep uploaded note names strictly private to the owner
          fromMaterialName: you.pendingChallenge.fromMaterialName,
          prompt: you.pendingChallenge.prompt,
          options: you.pendingChallenge.options,
        }
      : null;
    const oppDisconnectLeft =
      opp.disconnectedAtMs !== null
        ? Math.max(0, Math.ceil((DISCONNECT_GRACE_MS - (nowMs - opp.disconnectedAtMs)) / 1000))
        : null;

    return {
      matchId: room.matchId,
      subject: you.subject,
      questionDifficulty: you.questionDifficulty,
      durationSec: PVP_MATCH_DURATION_SEC,
      remainingSec: room.status === 'active' ? Math.max(0, Math.ceil((room.endsAtMs - nowMs) / 1000)) : 0,
      status: room.status,
      winnerSide: room.winnerSide,
      winReason: room.winReason,
      yourSide: you.side,
      you: toPublicPlayer(you),
      opponent: toPublicPlayer(opp),
      abilities,
      pendingChallenge,
      pausedByQuestion: Boolean(you.pendingChallenge || opp.pendingChallenge),
      combatLog: room.combatLog.slice(-14),
      yourRatingDelta: you.ratingDelta,
      opponentDisconnectedSecLeft: oppDisconnectLeft,
    };
  };

  const broadcastRoom = (room: PvpRoom, nowMs = Date.now()) => {
    const forA = toPublicMatchFor(room, room.a.uid, nowMs);
    const forB = toPublicMatchFor(room, room.b.uid, nowMs);
    if (forA) sendToUser(room.a.uid, {type: 'match_state', match: forA});
    if (forB) sendToUser(room.b.uid, {type: 'match_state', match: forB});
  };

  const finishRoom = (
    room: PvpRoom,
    winnerSide: 'a' | 'b' | 'draw',
    reason: 'ko' | 'timeout' | 'forfeit' | 'disconnect',
  ) => {
    if (room.status === 'finished') return;
    const nowMs = Date.now();
    room.status = 'finished';
    room.winnerSide = winnerSide;
    room.winReason = reason;
    room.finishedAtMs = nowMs;

    const scoreA: 0 | 0.5 | 1 = winnerSide === 'a' ? 1 : winnerSide === 'b' ? 0 : 0.5;
    const deltaA = computeEloDelta(room.a.pvpRatingBefore, room.b.pvpRatingBefore, scoreA);
    const deltaB = -deltaA;
    room.a.ratingDelta = deltaA;
    room.b.ratingDelta = deltaB;
    room.a.pendingChallenge = null;
    room.b.pendingChallenge = null;
    deps.clearMatchQuestions?.(room.matchId);

    if (winnerSide === 'a') {
      room.a.anim = 'victory';
      room.b.anim = 'defeat';
    } else if (winnerSide === 'b') {
      room.b.anim = 'victory';
      room.a.anim = 'defeat';
    }

    const playedAt = new Date(nowMs).toISOString();
    const persistSide = (me: RoomPlayerState, opp: RoomPlayerState, outcome: 'victory' | 'defeat' | 'draw', delta: number) => {
      const ledger = loadPvpLedger(me.uid, me.callsign, me.heroId);
      ledger.callsign = me.callsign;
      ledger.selectedHeroId = me.heroId;
      ledger.pvpRating = Math.max(100, ledger.pvpRating + delta);
      ledger.matchesPlayed += 1;
      if (outcome === 'victory') ledger.wins += 1;
      else if (outcome === 'defeat') ledger.losses += 1;
      else ledger.draws += 1;
      me.pvpWins = ledger.wins;
      me.pvpLosses = ledger.losses;
      me.pvpDraws = ledger.draws;
      ledger.history.push({
        matchId: room.matchId,
        heroId: me.heroId,
        heroName: me.heroName,
        opponentCallsign: opp.callsign,
        opponentHeroName: opp.heroName,
        subject: me.subject,
        outcome,
        reason,
        ratingDelta: delta,
        challengesSolved: me.challengesSolved,
        challengesAttempted: me.challengesAttempted,
        playedAt,
      });
      if (ledger.history.length > 40) ledger.history = ledger.history.slice(-40);
      savePvpLedger(ledger);
    };

    persistSide(
      room.a,
      room.b,
      winnerSide === 'a' ? 'victory' : winnerSide === 'b' ? 'defeat' : 'draw',
      deltaA,
    );
    persistSide(
      room.b,
      room.a,
      winnerSide === 'b' ? 'victory' : winnerSide === 'a' ? 'defeat' : 'draw',
      deltaB,
    );

    room.combatLog.push({
      id: `ev_${crypto.randomBytes(4).toString('hex')}`,
      atMs: nowMs,
      actor: 'system',
      label:
        winnerSide === 'draw'
          ? 'Match Ended in a Draw'
          : `${winnerSide === 'a' ? room.a.callsign : room.b.callsign} Wins!`,
      damage: 0,
      note:
        reason === 'ko'
          ? 'Knockout (0 HP)'
          : reason === 'timeout'
            ? 'Time expired'
            : reason === 'disconnect'
              ? 'Opponent disconnected'
              : 'Forfeit',
    });

    broadcastRoom(room, nowMs);
    userToRoom.delete(room.a.uid);
    userToRoom.delete(room.b.uid);
    setTimeout(() => {
      rooms.delete(room.matchId);
      broadcastPresence();
    }, 5000);
  };

  const tryPairQueue = () => {
    const entries = [...queue.values()].sort((x, y) => x.queuedAtMs - y.queuedAtMs);
    if (entries.length < 2) return;

    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      if (!queue.has(a.uid) || userToRoom.has(a.uid)) continue;
      // Prefer same-subject opponent first, then any real waiting student
      let partnerIdx = entries.findIndex(
        (cand, j) =>
          j > i &&
          cand.uid !== a.uid &&
          queue.has(cand.uid) &&
          !userToRoom.has(cand.uid) &&
          cand.subject.toLowerCase() === a.subject.toLowerCase(),
      );
      if (partnerIdx === -1) {
        partnerIdx = entries.findIndex(
          (cand, j) =>
            j > i &&
            cand.uid !== a.uid &&
            queue.has(cand.uid) &&
            !userToRoom.has(cand.uid),
        );
      }
      if (partnerIdx === -1) continue;
      const b = entries[partnerIdx];

      // Remove both from queue atomically
      queue.delete(a.uid);
      queue.delete(b.uid);

      const ledA = loadPvpLedger(a.uid, a.callsign, a.heroId);
      const ledB = loadPvpLedger(b.uid, b.callsign, b.heroId);
      ledA.callsign = a.callsign;
      ledA.selectedHeroId = a.heroId;
      ledB.callsign = b.callsign;
      ledB.selectedHeroId = b.heroId;
      savePvpLedger(ledA);
      savePvpLedger(ledB);

      const nowMs = Date.now();
      const matchId = `pvp_${crypto.randomBytes(8).toString('hex')}`;
      const room: PvpRoom = {
        matchId,
        startedAtMs: nowMs,
        endsAtMs: nowMs + PVP_MATCH_DURATION_SEC * 1000,
        status: 'active',
        winnerSide: null,
        winReason: null,
        a: {
          side: 'a',
          uid: a.uid,
          callsign: a.callsign,
          heroId: a.heroId,
          heroName: a.heroName,
          heroStage: a.heroStage,
          studentLevel: a.studentLevel,
          classLevel: a.classLevel,
          subject: a.subject,
          questionDifficulty: a.questionDifficulty,
          materialId: a.materialId,
          hp: 200,
          x: -2.7,
          z: 0.65,
          rotY: Math.PI * 0.5,
          anim: 'idle',
          defending: false,
          lastMoveAtMs: nowMs,
          cooldownEndsAtMs: {},
          abilityUses: {},
          usedQuestionHashes: [],
          pendingChallenge: null,
          requestingQuestion: false,
          challengesSolved: 0,
          challengesAttempted: 0,
          disconnectedAtMs: onlineSockets.has(a.uid) ? null : nowMs,
          pvpRatingBefore: ledA.pvpRating,
          ratingDelta: 0,
          pvpWins: ledA.wins,
          pvpLosses: ledA.losses,
          pvpDraws: ledA.draws,
        },
        b: {
          side: 'b',
          uid: b.uid,
          callsign: b.callsign,
          heroId: b.heroId,
          heroName: b.heroName,
          heroStage: b.heroStage,
          studentLevel: b.studentLevel,
          classLevel: b.classLevel,
          subject: b.subject,
          questionDifficulty: b.questionDifficulty,
          materialId: b.materialId,
          hp: 200,
          x: 2.7,
          z: -0.65,
          rotY: -Math.PI * 0.5,
          anim: 'idle',
          defending: false,
          lastMoveAtMs: nowMs,
          cooldownEndsAtMs: {},
          abilityUses: {},
          usedQuestionHashes: [],
          pendingChallenge: null,
          requestingQuestion: false,
          challengesSolved: 0,
          challengesAttempted: 0,
          disconnectedAtMs: onlineSockets.has(b.uid) ? null : nowMs,
          pvpRatingBefore: ledB.pvpRating,
          ratingDelta: 0,
          pvpWins: ledB.wins,
          pvpLosses: ledB.losses,
          pvpDraws: ledB.draws,
        },
        combatLog: [
          {
            id: `ev_${crypto.randomBytes(4).toString('hex')}`,
            atMs: nowMs,
            actor: 'system',
            label: 'Online PvP Match Started',
            damage: 0,
            note: `${a.callsign} vs ${b.callsign} (200 HP each · Answer questions to strike!)`,
          },
        ],
        finishedAtMs: null,
      };
      rooms.set(matchId, room);
      userToRoom.set(a.uid, matchId);
      userToRoom.set(b.uid, matchId);

      sendToUser(a.uid, {type: 'queue_status', state: 'matched'});
      sendToUser(b.uid, {type: 'queue_status', state: 'matched'});
      sendToUser(a.uid, {type: 'match_found', match: toPublicMatchFor(room, a.uid, nowMs)});
      sendToUser(b.uid, {type: 'match_found', match: toPublicMatchFor(room, b.uid, nowMs)});
      deps.prewarmQuestions?.({
        uid: a.uid,
        matchId,
        subject: a.subject,
        questionDifficulty: a.questionDifficulty,
        studentLevel: a.studentLevel,
        classLevel: a.classLevel,
        materialId: a.materialId,
        usedQuestionHashes: [],
      });
      deps.prewarmQuestions?.({
        uid: b.uid,
        matchId,
        subject: b.subject,
        questionDifficulty: b.questionDifficulty,
        studentLevel: b.studentLevel,
        classLevel: b.classLevel,
        materialId: b.materialId,
        usedQuestionHashes: [],
      });
      broadcastPresence();
    }
  };

  const getPlayerInRoom = (uid: string): {room: PvpRoom; me: RoomPlayerState; opp: RoomPlayerState} | null => {
    const matchId = userToRoom.get(uid);
    if (!matchId) return null;
    const room = rooms.get(matchId);
    if (!room || room.status !== 'active') return null;
    const me = room.a.uid === uid ? room.a : room.b.uid === uid ? room.b : null;
    if (!me) return null;
    const opp = me.side === 'a' ? room.b : room.a;
    return {room, me, opp};
  };

  const handleMessage = async (ws: AuthedSocket, raw: string) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      sendJson(ws, {type: 'error', message: 'Invalid message format.'});
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';
    const nowMs = Date.now();

    // Per-socket rate limit (45 msgs/sec max)
    if (!ws.msgWindowStartMs || nowMs - ws.msgWindowStartMs > 1000) {
      ws.msgWindowStartMs = nowMs;
      ws.msgWindowCount = 1;
    } else {
      ws.msgWindowCount = (ws.msgWindowCount ?? 0) + 1;
      if (ws.msgWindowCount > 45) {
        return;
      }
    }

    if (type === 'auth') {
      const token = typeof msg.token === 'string' ? msg.token.trim() : '';
      const verified = await deps.verifyIdToken(token);
      if (!verified) {
        sendJson(ws, {type: 'auth_error', message: 'Authentication failed. Please sign in again.'});
        ws.close(4001, 'Unauthorized');
        return;
      }
      if (!verified.emailVerified) {
        sendJson(ws, {type: 'auth_error', message: 'Please verify your email address before entering online multiplayer.'});
        ws.close(4003, 'Email not verified');
        return;
      }
      if (ws.authTimer) {
        clearTimeout(ws.authTimer);
        ws.authTimer = undefined;
      }
      ws.authedUid = verified.uid;
      ws.emailVerified = true;
      let set = onlineSockets.get(verified.uid);
      if (!set) {
        set = new Set();
        onlineSockets.set(verified.uid, set);
      }
      set.add(ws);

      const profile = deps.getPlayerProfile(verified.uid);
      const ledger = loadPvpLedger(verified.uid, profile.callsign, profile.selectedHeroId);
      sendJson(ws, {
        type: 'auth_ok',
        onlineCount: onlineSockets.size,
        queueCount: queue.size,
        callsign: profile.callsign,
        pvpRating: ledger.pvpRating,
      });

      // Reconnection resync if player already has an active room
      const active = getPlayerInRoom(verified.uid);
      if (active) {
        active.me.disconnectedAtMs = null;
        sendJson(ws, {
          type: 'match_state',
          match: toPublicMatchFor(active.room, verified.uid, nowMs),
        });
      } else if (queue.has(verified.uid)) {
        sendJson(ws, {type: 'queue_status', state: 'waiting'});
      }

      broadcastPresence();
      return;
    }

    const uid = ws.authedUid;
    if (!uid || !ws.emailVerified) {
      sendJson(ws, {type: 'error', message: 'Authenticate first.'});
      return;
    }

    if (type === 'ping') {
      sendJson(ws, {type: 'pong', ts: nowMs});
      return;
    }

    if (type === 'find_match') {
      if (userToRoom.has(uid)) {
        const active = getPlayerInRoom(uid);
        if (active) {
          sendJson(ws, {type: 'match_state', match: toPublicMatchFor(active.room, uid, nowMs)});
        }
        return;
      }
      const heroId = typeof msg.heroId === 'string' ? msg.heroId.trim() : '';
      const subject = typeof msg.subject === 'string' ? msg.subject.trim() : '';
      const rawDiff = typeof msg.questionDifficulty === 'string' ? msg.questionDifficulty.trim() : 'Medium';
      const questionDifficulty: ArenaQuestionDifficulty =
        rawDiff === 'Easy' || rawDiff === 'Hard' ? rawDiff : 'Medium';
      const materialId = typeof msg.materialId === 'string' && msg.materialId.trim() ? msg.materialId.trim() : null;

      if (!subject || !SAFE_SUBJECT_PATTERN.test(subject)) {
        sendJson(ws, {type: 'error', message: 'Select a valid study subject before finding a match.'});
        return;
      }
      if (!heroId || deps.isFutureSlot(heroId)) {
        sendJson(ws, {type: 'error', message: 'Select an unlocked playable champion.'});
        return;
      }
      const profile = deps.getPlayerProfile(uid);
      if (!profile.unlockedHeroIds.includes(heroId)) {
        sendJson(ws, {type: 'error', message: 'You must unlock this hero before entering online PvP.'});
        return;
      }
      if (materialId && !deps.validateMaterialOwner(uid, materialId)) {
        sendJson(ws, {type: 'error', message: 'Selected study material is not accessible.'});
        return;
      }

      queue.set(uid, {
        uid,
        callsign: profile.callsign,
        heroId,
        heroName: profile.heroNames[heroId] || heroId,
        heroStage: profile.heroStages[heroId] || 1,
        studentLevel: profile.studentLevel,
        classLevel: profile.classLevel,
        subject,
        questionDifficulty,
        materialId,
        queuedAtMs: nowMs,
      });

      sendJson(ws, {type: 'queue_status', state: 'waiting', queueCount: queue.size});
      broadcastPresence();
      tryPairQueue();
      return;
    }

    if (type === 'cancel_match') {
      queue.delete(uid);
      sendJson(ws, {type: 'queue_status', state: 'idle'});
      broadcastPresence();
      return;
    }

    if (type === 'move') {
      const ctx = getPlayerInRoom(uid);
      if (!ctx) return;
      const {me, room} = ctx;
      if (room.a.pendingChallenge || room.b.pendingChallenge) return;
      if (nowMs - me.lastMoveAtMs < MOVE_RATE_LIMIT_MS) return;
      const elapsedSec = Math.max(0.04, Math.min(1.0, (nowMs - me.lastMoveAtMs) / 1000));
      const clampedTarget = clampArenaPos(msg.x, msg.z, {x: me.x, z: me.z});
      const dx = clampedTarget.x - me.x;
      const dz = clampedTarget.z - me.z;
      const dist = Math.hypot(dx, dz);
      const maxStep = elapsedSec * MAX_MOVE_SPEED_MPS + 1.1;
      if (dist > maxStep && dist > 0) {
        me.x += (dx / dist) * maxStep;
        me.z += (dz / dist) * maxStep;
      } else {
        me.x = clampedTarget.x;
        me.z = clampedTarget.z;
      }
      if (typeof msg.rotY === 'number' && Number.isFinite(msg.rotY)) {
        me.rotY = msg.rotY;
      }
      if (typeof msg.anim === 'string' && VALID_ANIMS.has(msg.anim as ArenaPvpPlayerPublic['anim'])) {
        me.anim = msg.anim as ArenaPvpPlayerPublic['anim'];
      }
      me.defending = Boolean(msg.defending);
      me.lastMoveAtMs = nowMs;
      return;
    }

    if (type === 'attack_request') {
      const ctx = getPlayerInRoom(uid);
      if (!ctx) return;
      const {room, me, opp} = ctx;
      if (me.pendingChallenge || me.requestingQuestion) {
        // Idempotent: resend existing question if already open
        if (me.pendingChallenge) {
          sendJson(ws, {type: 'match_state', match: toPublicMatchFor(room, uid, nowMs)});
        }
        return;
      }
      if (opp.pendingChallenge) {
        sendJson(ws, {type: 'error', message: 'Opponent is answering a question — wait a moment.'});
        return;
      }
      const slotId = typeof msg.slotId === 'string' ? msg.slotId.trim() : '';
      if (
        slotId !== 'basic' &&
        slotId !== 'advanced' &&
        slotId !== 'rare' &&
        slotId !== 'epic' &&
        slotId !== 'ultimate'
      ) {
        sendJson(ws, {type: 'error', message: 'Invalid attack slot.'});
        return;
      }
      const slots = buildHeroAbilitySlots(
        me.heroId,
        ['basic', 'advanced', 'rare', 'epic', 'ultimate'],
        me.abilityUses,
        me.cooldownEndsAtMs,
        nowMs,
        'ranked',
      );
      const slot = slots.find((s) => s.slotId === slotId);
      if (!slot) return;
      if (slot.maxUses !== null && slot.usesUsed >= slot.maxUses) {
        sendJson(ws, {type: 'error', message: `${slot.name} has reached its ${slot.maxUses}-use limit.`});
        return;
      }
      if (slot.cooldownRemainingMs > 120) {
        sendJson(ws, {type: 'error', message: `${slot.name} is cooling down.`});
        return;
      }
      const distMeters = Math.hypot(opp.x - me.x, opp.z - me.z);
      if (distMeters > slot.rangeMeters + 1.5) {
        sendJson(ws, {
          type: 'error',
          message: `Move closer for ${slot.name}! (${distMeters.toFixed(1)}m / ${slot.rangeMeters.toFixed(1)}m)`,
        });
        return;
      }

      const rawAttackId =
        typeof msg.pendingAttackId === 'string' ? msg.pendingAttackId.trim() : '';
      const pendingAttackId =
        rawAttackId && SAFE_ID_PATTERN.test(rawAttackId)
          ? rawAttackId
          : `pvpatk_${crypto.randomBytes(6).toString('hex')}`;

      me.requestingQuestion = true;
      me.challengesAttempted += 1;
      try {
        const generated = await deps.generateQuestion({
          uid,
          matchId: room.matchId,
          subject: me.subject,
          questionDifficulty: me.questionDifficulty,
          studentLevel: me.studentLevel,
          classLevel: me.classLevel,
          abilityName: slot.name,
          tier: slot.tier,
          materialId: me.materialId,
          usedQuestionHashes: me.usedQuestionHashes,
        });
        if (room.status !== 'active') return;
        me.usedQuestionHashes.push(shortHash(generated.question.prompt.toLowerCase()));
        me.pendingChallenge = {
          challengeId: `pvpq_${crypto.randomBytes(8).toString('hex')}`,
          pendingAttackId,
          slotId: slot.slotId,
          tier: slot.tier,
          abilityName: slot.name,
          abilityHindiName: slot.hindiName,
          prompt: generated.question.prompt,
          options: generated.question.options,
          correctIndex: generated.question.correctIndex,
          explanation: generated.question.explanation,
          fromMaterialName: generated.fromMaterialName,
          createdAtMs: Date.now(),
        };
        broadcastRoom(room);
      } catch {
        me.challengesAttempted = Math.max(0, me.challengesAttempted - 1);
        sendJson(ws, {type: 'error', message: 'Could not prepare question right now.'});
      } finally {
        me.requestingQuestion = false;
      }
      return;
    }

    if (type === 'answer_submit') {
      const ctx = getPlayerInRoom(uid);
      if (!ctx) return;
      const {room, me, opp} = ctx;
      const challengeId = typeof msg.challengeId === 'string' ? msg.challengeId.trim() : '';
      const selectedIndex =
        typeof msg.selectedIndex === 'number' && Number.isInteger(msg.selectedIndex)
          ? msg.selectedIndex
          : -1;

      if (!me.pendingChallenge || me.pendingChallenge.challengeId !== challengeId) {
        sendJson(ws, {type: 'error', message: 'This question was already answered or closed.'});
        return;
      }
      if (selectedIndex < 0 || selectedIndex > 3) {
        sendJson(ws, {type: 'error', message: 'Choose an answer option.'});
        return;
      }

      const ch = me.pendingChallenge;
      me.pendingChallenge = null; // Single-use clear immediately
      const isCorrect = selectedIndex === ch.correctIndex;
      const tierCfg = ARENA_DAMAGE_TIERS[ch.tier];

      let damageDealt = 0;
      let hit = false;
      let recoveryCooldownMs = 0;

      if (isCorrect) {
        me.challengesSolved += 1;
        const distMeters = Math.hypot(opp.x - me.x, opp.z - me.z);
        if (distMeters <= tierCfg.rangeMeters + 1.5) {
          damageDealt = Math.min(opp.hp, tierCfg.damage);
          opp.hp = Math.max(0, opp.hp - damageDealt);
          hit = true;
          me.abilityUses[ch.slotId] = (me.abilityUses[ch.slotId] ?? 0) + 1;
        }
        me.cooldownEndsAtMs[ch.slotId] = nowMs + tierCfg.cooldownMs;
        me.anim =
          me.heroId === 'shri-ram'
            ? ch.tier === 'basic'
              ? 'attack_basic'
              : ch.tier === 'advanced'
                ? 'attack_super'
                : ch.tier === 'rare'
                  ? 'superpower_1'
                  : ch.tier === 'epic'
                    ? 'superpower_2'
                    : 'superpower_3'
            : me.heroId === 'bhima'
              ? ch.tier === 'basic'
                ? 'attack_basic'
                : ch.tier === 'epic'
                  ? 'superpower_1'
                  : ch.tier === 'ultimate'
                    ? 'superpower_2'
                    : 'attack_super'
              : ch.tier === 'basic'
                ? 'attack_basic'
                : tierCfg.isSuperpower
                  ? 'superpower_1'
                  : 'attack_super';
        if (hit) opp.anim = 'hit';
        room.combatLog.push({
          id: `ev_${crypto.randomBytes(4).toString('hex')}`,
          atMs: nowMs,
          actor: me.side === 'a' ? 'hero' : 'opponent',
          label: `${me.callsign}: ${ch.abilityName}`,
          damage: damageDealt,
          tier: ch.tier,
          note: hit ? `Correct answer! -${damageDealt} HP` : 'Out of range.',
        });
      } else {
        recoveryCooldownMs = ARENA_WRONG_ANSWER_COOLDOWN_MS;
        me.cooldownEndsAtMs[ch.slotId] = nowMs + recoveryCooldownMs;
        room.combatLog.push({
          id: `ev_${crypto.randomBytes(4).toString('hex')}`,
          atMs: nowMs,
          actor: 'system',
          label: `${me.callsign}: ${ch.abilityName} Cancelled`,
          damage: 0,
          tier: ch.tier,
          note: 'Incorrect answer — 0 damage (2.5s recovery).',
        });
      }
      if (room.combatLog.length > 24) room.combatLog = room.combatLog.slice(-24);

      sendToUser(me.uid, {
        type: 'attack_outcome',
        outcome: {
          challengeId: ch.challengeId,
          pendingAttackId: ch.pendingAttackId,
          slotId: ch.slotId,
          abilityName: ch.abilityName,
          isCorrect,
          unlocked: isCorrect,
          cancelled: !isCorrect,
          hit,
          damageDealt,
          recoveryCooldownMs,
          correctIndex: ch.correctIndex,
          explanation: ch.explanation,
          arenaXpEarned: 0,
        },
      });
      sendToUser(opp.uid, {
        type: 'opponent_attack_event',
        slotId: ch.slotId,
        tier: ch.tier,
        hit,
        damageDealt,
        cancelled: !isCorrect,
      });

      if (opp.hp <= 0) {
        finishRoom(room, me.side, 'ko');
      } else {
        deps.prewarmQuestions?.({
          uid: me.uid,
          matchId: room.matchId,
          subject: me.subject,
          questionDifficulty: me.questionDifficulty,
          studentLevel: me.studentLevel,
          classLevel: me.classLevel,
          materialId: me.materialId,
          usedQuestionHashes: me.usedQuestionHashes,
        });
        broadcastRoom(room, nowMs);
      }
      return;
    }

    if (type === 'dismiss_question') {
      const ctx = getPlayerInRoom(uid);
      if (!ctx) return;
      const {room, me} = ctx;
      if (me.pendingChallenge) {
        me.cooldownEndsAtMs[me.pendingChallenge.slotId] = Math.max(
          me.cooldownEndsAtMs[me.pendingChallenge.slotId] ?? 0,
          nowMs + 1200,
        );
        me.pendingChallenge = null;
        broadcastRoom(room, nowMs);
      }
      return;
    }

    if (type === 'forfeit') {
      const ctx = getPlayerInRoom(uid);
      if (!ctx) return;
      const {room, opp} = ctx;
      finishRoom(room, opp.side, 'forfeit');
      return;
    }
  };

  wss.on('connection', (socket) => {
    const ws = socket as AuthedSocket;
    ws.isAlive = true;
    ws.authTimer = setTimeout(() => {
      if (!ws.authedUid) {
        ws.close(4001, 'Auth timeout');
      }
    }, AUTH_TIMEOUT_MS);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data) => {
      const raw = typeof data === 'string' ? data : data.toString('utf8');
      void handleMessage(ws, raw);
    });

    ws.on('close', () => {
      if (ws.authTimer) {
        clearTimeout(ws.authTimer);
        ws.authTimer = undefined;
      }
      const uid = ws.authedUid;
      if (!uid) return;
      const set = onlineSockets.get(uid);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          onlineSockets.delete(uid);
          queue.delete(uid);
          const ctx = getPlayerInRoom(uid);
          if (ctx) {
            ctx.me.disconnectedAtMs = Date.now();
            broadcastRoom(ctx.room);
          }
        }
      }
      broadcastPresence();
    });
  });

  const heartbeatTimer = setInterval(() => {
    for (const sock of wss.clients) {
      const ws = sock as AuthedSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);

  const tickTimer = setInterval(() => {
    const nowMs = Date.now();
    for (const room of rooms.values()) {
      if (room.status !== 'active') continue;

      // Disconnect grace window check
      if (room.a.disconnectedAtMs !== null && nowMs - room.a.disconnectedAtMs >= DISCONNECT_GRACE_MS) {
        finishRoom(room, 'b', 'disconnect');
        continue;
      }
      if (room.b.disconnectedAtMs !== null && nowMs - room.b.disconnectedAtMs >= DISCONNECT_GRACE_MS) {
        finishRoom(room, 'a', 'disconnect');
        continue;
      }

      // Pause match clock while either student is answering a battle question
      if (room.a.pendingChallenge || room.b.pendingChallenge) {
        room.endsAtMs += BROADCAST_INTERVAL_MS;
      }

      // Timeout check
      if (nowMs >= room.endsAtMs) {
        const winner: 'a' | 'b' | 'draw' =
          room.a.hp > room.b.hp ? 'a' : room.b.hp > room.a.hp ? 'b' : 'draw';
        finishRoom(room, winner, 'timeout');
        continue;
      }

      broadcastRoom(room, nowMs);
    }
  }, BROADCAST_INTERVAL_MS);

  return {
    getOnlineCount: () => onlineSockets.size,
    getQueueCount: () => queue.size,
    getActiveRoomCount: () => rooms.size,
    close: () => {
      clearInterval(heartbeatTimer);
      clearInterval(tickTimer);
      wss.close();
    },
  };
}
