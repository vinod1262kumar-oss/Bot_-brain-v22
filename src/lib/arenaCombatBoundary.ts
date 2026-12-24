/**
 * Strict Combat-Action Event Boundary & Explicit State Machine for Bot_ brain Fight Arena.
 *
 * Enforces:
 *  - ONLY the 5 explicit combat action slots (basic/Gada Attack, advanced, rare, epic, ultimate)
 *    may transition the battle into ATTACK_WINDUP and open a subject question.
 *  - Non-combat UI controls (navigation, camera, joystick, guard, jump, fullscreen, settings,
 *    tabs, matchmaking, cancel queue, exit/back, hero/subject pickers, question options,
 *    answer/cancel buttons, overlays) NEVER trigger attacks, damage, or questions.
 *  - Explicit phases prevent duplicate attacks, duplicate questions, and stale post-match actions.
 */

export type ArenaCombatPhase =
  | 'IDLE'
  | 'ATTACK_WINDUP'
  | 'QUESTION_PENDING'
  | 'ATTACK_RESOLVING'
  | 'RECOVERY'
  | 'MATCH_FINISHED';

export const ALLOWED_COMBAT_SLOT_IDS = [
  'basic',
  'advanced',
  'rare',
  'epic',
  'ultimate',
] as const;

export type CombatSlotId = (typeof ALLOWED_COMBAT_SLOT_IDS)[number];

const ALLOWED_COMBAT_SLOT_SET = new Set<string>(ALLOWED_COMBAT_SLOT_IDS);

export function isValidCombatSlotId(value: unknown): value is CombatSlotId {
  return typeof value === 'string' && ALLOWED_COMBAT_SLOT_SET.has(value);
}

/**
 * Explicit token passed from a real combat-action button click into the question request pipeline.
 * Prevents generic handlers, bubbling events, or stale non-combat banners from opening questions.
 */
export interface ExplicitCombatActionToken {
  readonly kind: 'explicit_combat_action';
  readonly slotId: CombatSlotId;
  readonly triggeredAtMs: number;
}

export function createCombatActionToken(
  slotId: unknown,
  triggeredAtMs = Date.now(),
): ExplicitCombatActionToken | null {
  if (!isValidCombatSlotId(slotId)) return null;
  return {
    kind: 'explicit_combat_action',
    slotId,
    triggeredAtMs,
  };
}

export function isCombatActionToken(value: unknown): value is ExplicitCombatActionToken {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ExplicitCombatActionToken>;
  return candidate.kind === 'explicit_combat_action' && isValidCombatSlotId(candidate.slotId);
}

export type ArenaControlKind = 'combat_attack' | 'movement_defensive' | 'non_combat_ui';

/**
 * Explicit allowlist classification for every Arena interactive control.
 * Only 'combat_attack' may ever request a subject question or deal damage.
 */
const COMBAT_CONTROL_IDS = new Set<string>([
  'attack-basic',
  'attack-gada',
  'attack-advanced',
  'attack-rare',
  'attack-epic',
  'attack-ultimate',
]);

const MOVEMENT_DEFENSIVE_CONTROL_IDS = new Set<string>([
  'joystick',
  'guard',
  'jump',
]);

export function classifyArenaControl(controlId: string): ArenaControlKind {
  if (COMBAT_CONTROL_IDS.has(controlId)) return 'combat_attack';
  if (MOVEMENT_DEFENSIVE_CONTROL_IDS.has(controlId)) return 'movement_defensive';
  return 'non_combat_ui';
}

export interface CombatActionGateInput {
  phase: ArenaCombatPhase;
  matchActive: boolean;
  paused: boolean;
  hasPendingQuestion: boolean;
  hasOutcomeBanner: boolean;
  slotId: unknown;
  cooldownRemainingMs: number;
  maxUses: number | null;
  usesUsed: number;
  distanceMeters: number;
  rangeMeters: number;
  recoveryEndsAtMs?: number;
  nowMs?: number;
}

export type CombatActionGateResult =
  | {allowed: true; slotId: CombatSlotId; token: ExplicitCombatActionToken}
  | {
      allowed: false;
      reason:
        | 'invalid_slot'
        | 'match_inactive'
        | 'phase_blocked'
        | 'paused'
        | 'question_open'
        | 'outcome_open'
        | 'recovery_active'
        | 'exhausted'
        | 'cooldown'
        | 'out_of_range';
    };

export function evaluateCombatActionGate(input: CombatActionGateInput): CombatActionGateResult {
  if (!isValidCombatSlotId(input.slotId)) {
    return {allowed: false, reason: 'invalid_slot'};
  }
  if (!input.matchActive) {
    return {allowed: false, reason: 'match_inactive'};
  }
  if (input.phase !== 'IDLE') {
    return {allowed: false, reason: 'phase_blocked'};
  }
  if (input.paused) {
    return {allowed: false, reason: 'paused'};
  }
  if (input.hasPendingQuestion) {
    return {allowed: false, reason: 'question_open'};
  }
  if (input.hasOutcomeBanner) {
    return {allowed: false, reason: 'outcome_open'};
  }
  const nowMs = input.nowMs ?? Date.now();
  if (input.recoveryEndsAtMs && nowMs < input.recoveryEndsAtMs) {
    return {allowed: false, reason: 'recovery_active'};
  }
  if (input.maxUses !== null && input.usesUsed >= input.maxUses) {
    return {allowed: false, reason: 'exhausted'};
  }
  if (input.cooldownRemainingMs > 80) {
    return {allowed: false, reason: 'cooldown'};
  }
  if (input.distanceMeters > input.rangeMeters + 1.5) {
    return {allowed: false, reason: 'out_of_range'};
  }
  const token = createCombatActionToken(input.slotId, nowMs);
  if (!token) {
    return {allowed: false, reason: 'invalid_slot'};
  }
  return {allowed: true, slotId: input.slotId, token};
}

export function deriveArenaCombatPhase(params: {
  matchStatus: string | null | undefined;
  pendingQuestion: boolean;
  windupActive: boolean;
  resolvingActive: boolean;
  recoveryActive: boolean;
}): ArenaCombatPhase {
  if (!params.matchStatus || params.matchStatus !== 'active') {
    return 'MATCH_FINISHED';
  }
  if (params.resolvingActive) return 'ATTACK_RESOLVING';
  if (params.pendingQuestion) return 'QUESTION_PENDING';
  if (params.windupActive) return 'ATTACK_WINDUP';
  if (params.recoveryActive) return 'RECOVERY';
  return 'IDLE';
}

/**
 * Pure dispatcher guard: simulates invoking an Arena control and proves non-combat controls
 * can NEVER trigger an attack or question request.
 */
export function dispatchArenaControlAction(
  controlId: string,
  slotId: string | null,
  onValidAttack: (token: ExplicitCombatActionToken) => void,
): {triggeredAttack: boolean; triggeredQuestion: boolean; kind: ArenaControlKind} {
  const kind = classifyArenaControl(controlId);
  if (kind !== 'combat_attack' || !slotId) {
    return {triggeredAttack: false, triggeredQuestion: false, kind};
  }
  const token = createCombatActionToken(slotId);
  if (!token) {
    return {triggeredAttack: false, triggeredQuestion: false, kind};
  }
  onValidAttack(token);
  return {triggeredAttack: true, triggeredQuestion: true, kind};
}

export interface PendingAttackSession {
  readonly pendingAttackId: string;
  readonly slotId: CombatSlotId;
  readonly abilityName: string;
  readonly tier: string;
  readonly damage: number;
  readonly isSuperpower: boolean;
  readonly subject: string;
  readonly difficulty: string;
  readonly createdAtMs: number;
}

export function createPendingAttackId(nowMs = Date.now()): string {
  let rand = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  if (!rand) {
    rand = `${Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0')}${Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0')}`;
  }
  return `atk_${nowMs.toString(36)}_${rand}`;
}

export interface BeginAttackQuestionInput {
  gate: CombatActionGateInput;
  abilityName: string;
  tier: string;
  damage: number;
  isSuperpower: boolean;
  subject: string;
  difficulty: string;
  locked: boolean;
  onLock: (session: PendingAttackSession) => void;
  onPauseCombat: () => void;
  onOpenQuestionImmediately: (session: PendingAttackSession) => void;
}

export type BeginAttackQuestionResult =
  | {
      started: true;
      session: PendingAttackSession;
      token: ExplicitCombatActionToken;
    }
  | {
      started: false;
      reason: CombatActionGateResult extends infer R
        ? R extends {allowed: false; reason: infer K}
          ? K | 'duplicate_tap_locked'
          : never
        : never;
    };

/**
 * Synchronous attack-to-question state transition.
 * Strictly guarantees:
 *   1. Validates ability, cooldown, uses, range, match state, and recovery.
 *   2. Prevents duplicate attack taps via `locked`.
 *   3. Creates one unique `pendingAttackId`.
 *   4. Locks duplicate taps, pauses combat, and opens the question interface IMMEDIATELY —
 *      before any server response, attack animation, weapon swing, impact callback, or timer.
 */
export function beginAttackQuestionFlow(
  input: BeginAttackQuestionInput,
): BeginAttackQuestionResult {
  if (input.locked) {
    return {started: false, reason: 'duplicate_tap_locked'};
  }
  const gateRes = evaluateCombatActionGate(input.gate);
  if (!gateRes.allowed) {
    return {started: false, reason: gateRes.reason};
  }
  const createdAtMs = input.gate.nowMs ?? Date.now();
  const session: PendingAttackSession = {
    pendingAttackId: createPendingAttackId(createdAtMs),
    slotId: gateRes.slotId,
    abilityName: input.abilityName,
    tier: input.tier,
    damage: input.damage,
    isSuperpower: input.isSuperpower,
    subject: input.subject,
    difficulty: input.difficulty,
    createdAtMs,
  };
  input.onLock(session);
  input.onPauseCombat();
  input.onOpenQuestionImmediately(session);
  return {
    started: true,
    session,
    token: gateRes.token,
  };
}

