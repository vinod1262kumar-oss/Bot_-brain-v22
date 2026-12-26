/**
 * Server-side Fight Arena question pre-warm buffer, in-flight deduplication,
 * semantic duplicate/paraphrase prevention, cross-match session memory,
 * and bounded timeout orchestration.
 *
 * Security & Educational Guarantees:
 * - Strictly server-memory only (never serialized to client public match payloads).
 * - Keyed per authenticated user + match + subject + difficulty + private materialId.
 * - Filters against exact hashes, normalized hashes, AND semantic similarity
 *   across both the active match and recent session/match history.
 * - Preserves real AI-generated & private-note-grounded questions while eliminating
 *   slow waits and consecutive/semantic repeats.
 */

import crypto from 'node:crypto';
import type {ArenaAbilityTier, ArenaQuestionDifficulty} from '../src/lib/types.ts';

export interface BufferedQuestionPayload {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface GeneratedArenaQuestionBundle {
  question: BufferedQuestionPayload;
  fromMaterialName: string | null;
  source: 'ai' | 'fallback';
}

export interface ArenaQuestionHistoryItem {
  hash: string;
  rawHash?: string;
  normalized: string;
  snippet: string;
  subject: string;
  difficulty: string;
  askedAtMs: number;
}

export interface QuestionScopeKeyParams {
  uid: string;
  matchId: string;
  subject: string;
  questionDifficulty: ArenaQuestionDifficulty;
  materialId: string | null;
}

export interface GenerateQuestionContext extends QuestionScopeKeyParams {
  studentLevel: number;
  classLevel: string;
  abilityName: string;
  tier: ArenaAbilityTier;
  usedQuestionHashes: string[];
  recentQuestions?: ArenaQuestionHistoryItem[];
  avoidPrompts?: string[];
  timeoutMs: number;
}

export interface CachedMaterialAttachment {
  fromMaterialName: string;
  attachmentBlock: Record<string, unknown>;
  sizeBytes: number;
  mtimeMs: number;
  cachedAtMs: number;
}

const QUESTION_STOP_WORDS = new Set([
  'the',
  'what',
  'which',
  'when',
  'where',
  'why',
  'how',
  'who',
  'whom',
  'whose',
  'does',
  'did',
  'are',
  'was',
  'were',
  'has',
  'have',
  'had',
  'can',
  'could',
  'would',
  'should',
  'will',
  'shall',
  'with',
  'from',
  'into',
  'onto',
  'upon',
  'about',
  'after',
  'before',
  'during',
  'between',
  'among',
  'through',
  'under',
  'over',
  'following',
  'according',
  'sentence',
  'statement',
  'option',
  'options',
  'called',
  'known',
  'usually',
  'primarily',
  'mainly',
  'correctly',
  'correct',
  'best',
  'most',
  'more',
  'less',
  'than',
  'that',
  'this',
  'these',
  'those',
  'their',
  'there',
  'your',
  'its',
  'and',
  'for',
  'not',
  'but',
  'you',
  'value',
  'find',
  'identify',
  'choose',
  'select',
  'true',
  'explain',
  'occurs',
  'our',
]);

export function normalizeQuestionPrompt(prompt: string): string {
  return prompt
    .toLowerCase()
    .replace(/[′’‘`]/g, "'")
    .replace(/[“”"]/g, '"')
    .replace(/[−–—]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/(\d)\s*x\s*(\d)/g, '$1 * $2')
    .replace(/[^\p{L}\p{N}\s+/*=^-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashRawQuestionPrompt(prompt: string): string {
  return crypto.createHash('sha256').update(prompt.trim().toLowerCase()).digest('hex').slice(0, 16);
}

export function hashNormalizedQuestion(prompt: string): string {
  return crypto
    .createHash('sha256')
    .update(normalizeQuestionPrompt(prompt))
    .digest('hex')
    .slice(0, 16);
}

function stemToken(token: string): string {
  if (token.length <= 4) return token;
  if (token.endsWith('ations') && token.length > 7) return token.slice(0, -5);
  if (token.endsWith('ation') && token.length > 6) return token.slice(0, -4);
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3);
  if (token.endsWith('ies') && token.length > 5) return token.slice(0, -3) + 'y';
  if (token.endsWith('es') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('ed') && token.length > 4) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 4) return token.slice(0, -1);
  return token;
}

export function extractConceptTokens(prompt: string): string[] {
  const norm = normalizeQuestionPrompt(prompt);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter(Boolean);
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (QUESTION_STOP_WORDS.has(tok)) continue;
    if (tok.length < 3 && !/\d/.test(tok)) continue;
    out.push(stemToken(tok));
  }
  return out;
}

export function computePromptSimilarity(a: string, b: string): number {
  const normA = normalizeQuestionPrompt(a);
  const normB = normalizeQuestionPrompt(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const tokensA = extractConceptTokens(a);
  const tokensB = extractConceptTokens(b);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let shared = 0;
  for (const t of setA) {
    if (setB.has(t)) shared += 1;
  }
  if (shared === 0) return 0;

  const unionSize = setA.size + setB.size - shared;
  const jaccard = unionSize > 0 ? shared / unionSize : 0;
  const minSize = Math.min(setA.size, setB.size);
  const overlapCoeff =
    minSize >= 4 ? shared / minSize : minSize >= 2 && shared === minSize ? 0.78 : jaccard;

  let bigramJaccard = 0;
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const bigramsA = new Set<string>();
    const bigramsB = new Set<string>();
    for (let i = 0; i < tokensA.length - 1; i += 1) {
      bigramsA.add(`${tokensA[i]}_${tokensA[i + 1]}`);
    }
    for (let i = 0; i < tokensB.length - 1; i += 1) {
      bigramsB.add(`${tokensB[i]}_${tokensB[i + 1]}`);
    }
    let bgShared = 0;
    for (const bg of bigramsA) {
      if (bigramsB.has(bg)) bgShared += 1;
    }
    const bgUnion = bigramsA.size + bigramsB.size - bgShared;
    bigramJaccard = bgUnion > 0 ? bgShared / bgUnion : 0;
  }

  return Math.max(jaccard, jaccard * 0.68 + overlapCoeff * 0.32, bigramJaccard);
}

export function buildQuestionHistoryEntry(
  prompt: string,
  subject: string,
  difficulty: string,
  askedAtMs: number = Date.now(),
): ArenaQuestionHistoryItem {
  return {
    hash: hashNormalizedQuestion(prompt),
    rawHash: hashRawQuestionPrompt(prompt),
    normalized: normalizeQuestionPrompt(prompt),
    snippet: prompt.trim().slice(0, 140),
    subject: subject.trim(),
    difficulty: difficulty.trim(),
    askedAtMs,
  };
}

export function isQuestionDuplicateOrSimilar(
  candidatePrompt: string,
  history: ReadonlyArray<ArenaQuestionHistoryItem>,
  usedHashes?: ReadonlySet<string>,
): boolean {
  const norm = normalizeQuestionPrompt(candidatePrompt);
  if (!norm) return true;
  const normHash = hashNormalizedQuestion(candidatePrompt);
  const rawHash = hashRawQuestionPrompt(candidatePrompt);
  const legacyShort12 = crypto
    .createHash('sha256')
    .update(candidatePrompt.trim().toLowerCase())
    .digest('hex')
    .slice(0, 12);

  if (
    usedHashes &&
    (usedHashes.has(rawHash) || usedHashes.has(normHash) || usedHashes.has(legacyShort12))
  ) {
    return true;
  }

  // Check newest entries first
  const total = history.length;
  for (let idx = total - 1; idx >= 0; idx -= 1) {
    const item = history[idx];
    if (
      item.hash === normHash ||
      item.rawHash === rawHash ||
      item.normalized === norm
    ) {
      return true;
    }
    const recencyRank = total - 1 - idx; // 0 = most recent
    const threshold = recencyRank < 20 ? 0.52 : 0.65;
    if (computePromptSimilarity(norm, item.normalized) >= threshold) {
      return true;
    }
  }
  return false;
}

export class ArenaQuestionPreparationManager {
  private readonly buffers = new Map<string, GeneratedArenaQuestionBundle[]>();
  private readonly inflight = new Map<string, Promise<GeneratedArenaQuestionBundle | null>>();
  private readonly recentlyDispatched = new Map<string, Set<string>>();
  private readonly sessionHistory = new Map<string, ArenaQuestionHistoryItem[]>();
  private readonly scopeLastActiveMs = new Map<string, number>();
  private readonly sessionLastActiveMs = new Map<string, number>();
  private readonly materialCache = new Map<string, CachedMaterialAttachment>();
  private readonly targetBufferDepth: number;
  private readonly liveTimeoutMs: number;
  private readonly prewarmTimeoutMs: number;

  constructor(options?: {
    targetBufferDepth?: number;
    liveTimeoutMs?: number;
    prewarmTimeoutMs?: number;
  }) {
    this.targetBufferDepth = options?.targetBufferDepth ?? 2;
    this.liveTimeoutMs = options?.liveTimeoutMs ?? 2400;
    this.prewarmTimeoutMs = options?.prewarmTimeoutMs ?? 5500;
  }

  public makeScopeKey(params: QuestionScopeKeyParams): string {
    return [
      params.uid,
      params.matchId,
      params.subject.trim().toLowerCase(),
      params.questionDifficulty,
      params.materialId ?? '',
    ].join('::');
  }

  public makeSessionKey(params: Omit<QuestionScopeKeyParams, 'matchId'>): string {
    return [
      params.uid,
      params.subject.trim().toLowerCase(),
      params.questionDifficulty,
      params.materialId ?? '',
    ].join('::');
  }

  public getCachedMaterial(
    uid: string,
    materialId: string,
    sizeBytes: number,
    mtimeMs: number,
  ): CachedMaterialAttachment | null {
    const key = `${uid}::${materialId}`;
    const entry = this.materialCache.get(key);
    if (!entry) return null;
    if (entry.sizeBytes !== sizeBytes || entry.mtimeMs !== mtimeMs) {
      this.materialCache.delete(key);
      return null;
    }
    if (Date.now() - entry.cachedAtMs > 5 * 60 * 1000) {
      this.materialCache.delete(key);
      return null;
    }
    return entry;
  }

  public setCachedMaterial(
    uid: string,
    materialId: string,
    entry: CachedMaterialAttachment,
  ): void {
    const key = `${uid}::${materialId}`;
    if (this.materialCache.size >= 32) {
      const oldestKey = this.materialCache.keys().next().value;
      if (oldestKey) this.materialCache.delete(oldestKey);
    }
    this.materialCache.set(key, entry);
  }

  public getBufferedCount(params: QuestionScopeKeyParams): number {
    const key = this.makeScopeKey(params);
    return this.buffers.get(key)?.length ?? 0;
  }

  public getSessionRecentQuestions(
    params: Omit<QuestionScopeKeyParams, 'matchId'>,
  ): ArenaQuestionHistoryItem[] {
    const sessionKey = this.makeSessionKey(params);
    return [...(this.sessionHistory.get(sessionKey) ?? [])];
  }

  public recordQuestionAsked(params: {
    uid: string;
    subject: string;
    questionDifficulty: ArenaQuestionDifficulty;
    materialId: string | null;
    prompt: string;
  }): ArenaQuestionHistoryItem {
    const sessionKey = this.makeSessionKey(params);
    const entry = buildQuestionHistoryEntry(
      params.prompt,
      params.subject,
      params.questionDifficulty,
    );
    const existing = this.sessionHistory.get(sessionKey) ?? [];
    const deduped = existing.filter(
      (item) => item.hash !== entry.hash && item.normalized !== entry.normalized,
    );
    deduped.push(entry);
    if (deduped.length > 80) {
      deduped.splice(0, deduped.length - 80);
    }
    this.sessionHistory.set(sessionKey, deduped);
    this.sessionLastActiveMs.set(sessionKey, Date.now());
    return entry;
  }

  public clearMatch(matchId: string): void {
    // Only clears per-match buffers — sessionHistory persists across rematches ("Battle Again")!
    const token = `::${matchId}::`;
    for (const key of Array.from(this.buffers.keys())) {
      if (key.includes(token)) {
        this.buffers.delete(key);
        this.scopeLastActiveMs.delete(key);
        this.recentlyDispatched.delete(key);
      }
    }
  }

  public pruneStale(maxIdleMs = 20 * 60 * 1000): void {
    const now = Date.now();
    const cutoff = now - maxIdleMs;
    for (const [key, lastMs] of this.scopeLastActiveMs.entries()) {
      if (lastMs < cutoff) {
        this.scopeLastActiveMs.delete(key);
        this.buffers.delete(key);
        this.recentlyDispatched.delete(key);
      }
    }
    const sessionCutoff = now - 6 * 60 * 60 * 1000;
    for (const [sKey, lastMs] of this.sessionLastActiveMs.entries()) {
      if (lastMs < sessionCutoff) {
        this.sessionLastActiveMs.delete(sKey);
        this.sessionHistory.delete(sKey);
      }
    }
  }

  private mergeRecentHistory(
    sessionKey: string,
    extraRecent?: ReadonlyArray<ArenaQuestionHistoryItem>,
  ): ArenaQuestionHistoryItem[] {
    const sessionItems = this.sessionHistory.get(sessionKey) ?? [];
    if (!extraRecent || extraRecent.length === 0) {
      return [...sessionItems];
    }
    const byNorm = new Map<string, ArenaQuestionHistoryItem>();
    for (const item of [...extraRecent, ...sessionItems]) {
      const existing = byNorm.get(item.normalized);
      if (!existing || item.askedAtMs >= existing.askedAtMs) {
        byNorm.set(item.normalized, item);
      }
    }
    return Array.from(byNorm.values())
      .sort((a, b) => a.askedAtMs - b.askedAtMs)
      .slice(-80);
  }

  private buildUsedSet(
    scopeKey: string,
    usedHashes: ReadonlyArray<string>,
    extraBuffered?: ReadonlyArray<GeneratedArenaQuestionBundle>,
  ): Set<string> {
    const set = new Set<string>(usedHashes);
    for (const h of this.recentlyDispatched.get(scopeKey) ?? []) {
      set.add(h);
    }
    for (const b of extraBuffered ?? []) {
      set.add(hashNormalizedQuestion(b.question.prompt));
      set.add(hashRawQuestionPrompt(b.question.prompt));
    }
    return set;
  }

  private markDispatched(
    scopeKey: string,
    params: Omit<QuestionScopeKeyParams, 'matchId'>,
    prompt: string,
  ): void {
    const normHash = hashNormalizedQuestion(prompt);
    const rawHash = hashRawQuestionPrompt(prompt);
    let set = this.recentlyDispatched.get(scopeKey);
    if (!set) {
      set = new Set();
      this.recentlyDispatched.set(scopeKey, set);
    }
    set.add(normHash);
    set.add(rawHash);
    if (set.size > 96) {
      const arr = Array.from(set);
      this.recentlyDispatched.set(scopeKey, new Set(arr.slice(-72)));
    }
    this.recordQuestionAsked({...params, prompt});
  }

  private popValidFromBuffer(
    scopeKey: string,
    params: Omit<QuestionScopeKeyParams, 'matchId'>,
    usedSet: Set<string>,
    history: ReadonlyArray<ArenaQuestionHistoryItem>,
  ): GeneratedArenaQuestionBundle | null {
    const list = this.buffers.get(scopeKey);
    if (!list || list.length === 0) return null;
    while (list.length > 0) {
      const item = list.shift()!;
      if (!isQuestionDuplicateOrSimilar(item.question.prompt, history, usedSet)) {
        this.markDispatched(scopeKey, params, item.question.prompt);
        if (list.length === 0) {
          this.buffers.delete(scopeKey);
        }
        return item;
      }
    }
    this.buffers.delete(scopeKey);
    return null;
  }

  private pushToBuffer(
    scopeKey: string,
    sessionKey: string,
    item: GeneratedArenaQuestionBundle,
    extraRecent?: ReadonlyArray<ArenaQuestionHistoryItem>,
  ): void {
    const existing = this.buffers.get(scopeKey) ?? [];
    const history = this.mergeRecentHistory(sessionKey, extraRecent);
    const usedSet = this.buildUsedSet(scopeKey, [], existing);
    if (isQuestionDuplicateOrSimilar(item.question.prompt, history, usedSet)) {
      return;
    }
    if (existing.length < this.targetBufferDepth) {
      existing.push(item);
      this.buffers.set(scopeKey, existing);
      this.scopeLastActiveMs.set(scopeKey, Date.now());
    }
  }

  private runDeduplicatedGeneration(
    scopeKey: string,
    worker: () => Promise<GeneratedArenaQuestionBundle | null>,
  ): Promise<GeneratedArenaQuestionBundle | null> {
    const existingPromise = this.inflight.get(scopeKey);
    if (existingPromise) {
      return existingPromise;
    }
    let promise!: Promise<GeneratedArenaQuestionBundle | null>;
    promise = (async () => {
      try {
        return await worker();
      } catch {
        return null;
      } finally {
        if (this.inflight.get(scopeKey) === promise) {
          this.inflight.delete(scopeKey);
        }
      }
    })();
    this.inflight.set(scopeKey, promise);
    return promise;
  }

  public prewarm(params: {
    ctx: Omit<GenerateQuestionContext, 'timeoutMs'>;
    generateOne: (ctx: GenerateQuestionContext) => Promise<GeneratedArenaQuestionBundle | null>;
  }): void {
    const scopeKey = this.makeScopeKey(params.ctx);
    const sessionKey = this.makeSessionKey(params.ctx);
    this.scopeLastActiveMs.set(scopeKey, Date.now());
    const currentDepth = this.buffers.get(scopeKey)?.length ?? 0;
    if (currentDepth >= this.targetBufferDepth || this.inflight.has(scopeKey)) {
      return;
    }
    void (async () => {
      try {
        const usedHashes = Array.from(this.buildUsedSet(scopeKey, params.ctx.usedQuestionHashes));
        const recentQuestions = this.mergeRecentHistory(sessionKey, params.ctx.recentQuestions);
        const needed = Math.max(0, this.targetBufferDepth - (this.buffers.get(scopeKey)?.length ?? 0));
        for (let i = 0; i < needed; i += 1) {
          const bufferedPrompts = (this.buffers.get(scopeKey) ?? []).map((b) => b.question.prompt);
          const item = await this.runDeduplicatedGeneration(scopeKey, () =>
            params.generateOne({
              ...params.ctx,
              usedQuestionHashes: [...usedHashes],
              recentQuestions: [...recentQuestions],
              avoidPrompts: bufferedPrompts,
              timeoutMs: this.prewarmTimeoutMs,
            }),
          );
          if (!item) break;
          this.pushToBuffer(scopeKey, sessionKey, item, recentQuestions);
          usedHashes.push(hashNormalizedQuestion(item.question.prompt));
          usedHashes.push(hashRawQuestionPrompt(item.question.prompt));
          recentQuestions.push(
            buildQuestionHistoryEntry(
              item.question.prompt,
              params.ctx.subject,
              params.ctx.questionDifficulty,
            ),
          );
        }
      } catch {
        // Non-fatal background prewarm
      }
    })();
  }

  /**
   * Obtains one valid, non-duplicate, semantically distinct question from buffer if available,
   * awaits an in-flight prewarm (bounded), or executes bounded live generation with
   * guaranteed calibrated fallback, then refills buffer asynchronously for the next strike.
   */
  public async obtainQuestion(params: {
    ctx: Omit<GenerateQuestionContext, 'timeoutMs'>;
    generateOne: (ctx: GenerateQuestionContext) => Promise<GeneratedArenaQuestionBundle | null>;
    fallback: (ctx: Omit<GenerateQuestionContext, 'timeoutMs'>) => GeneratedArenaQuestionBundle;
  }): Promise<GeneratedArenaQuestionBundle> {
    this.pruneStale();
    const scopeKey = this.makeScopeKey(params.ctx);
    const sessionKey = this.makeSessionKey(params.ctx);
    this.scopeLastActiveMs.set(scopeKey, Date.now());

    const mergedRecent = this.mergeRecentHistory(sessionKey, params.ctx.recentQuestions);
    const usedSet = this.buildUsedSet(scopeKey, params.ctx.usedQuestionHashes);
    const enrichedCtx: Omit<GenerateQuestionContext, 'timeoutMs'> = {
      ...params.ctx,
      usedQuestionHashes: Array.from(usedSet),
      recentQuestions: mergedRecent,
    };

    const buffered = this.popValidFromBuffer(scopeKey, params.ctx, usedSet, mergedRecent);
    if (buffered) {
      this.prewarm({
        ctx: {
          ...enrichedCtx,
          usedQuestionHashes: [
            ...enrichedCtx.usedQuestionHashes,
            hashNormalizedQuestion(buffered.question.prompt),
            hashRawQuestionPrompt(buffered.question.prompt),
          ],
          recentQuestions: this.mergeRecentHistory(sessionKey, mergedRecent),
        },
        generateOne: params.generateOne,
      });
      return buffered;
    }

    // If a prewarm request is already running for this scope, wait briefly (bounded) instead of duplicating AI calls
    const activeInflight = this.inflight.get(scopeKey);
    if (activeInflight) {
      const raced = await Promise.race<GeneratedArenaQuestionBundle | null>([
        activeInflight,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), this.liveTimeoutMs)),
      ]);
      if (raced && !isQuestionDuplicateOrSimilar(raced.question.prompt, mergedRecent, usedSet)) {
        this.markDispatched(scopeKey, params.ctx, raced.question.prompt);
        this.prewarm({
          ctx: {
            ...enrichedCtx,
            usedQuestionHashes: [
              ...enrichedCtx.usedQuestionHashes,
              hashNormalizedQuestion(raced.question.prompt),
              hashRawQuestionPrompt(raced.question.prompt),
            ],
            recentQuestions: this.mergeRecentHistory(sessionKey, mergedRecent),
          },
          generateOne: params.generateOne,
        });
        return raced;
      }
      const fb = params.fallback(enrichedCtx);
      this.markDispatched(scopeKey, params.ctx, fb.question.prompt);
      this.prewarm({
        ctx: {
          ...enrichedCtx,
          usedQuestionHashes: [
            ...enrichedCtx.usedQuestionHashes,
            hashNormalizedQuestion(fb.question.prompt),
            hashRawQuestionPrompt(fb.question.prompt),
          ],
          recentQuestions: this.mergeRecentHistory(sessionKey, mergedRecent),
        },
        generateOne: params.generateOne,
      });
      return fb;
    }

    // Fresh generation bounded tightly so UI never hangs indefinitely
    const liveResult = await this.runDeduplicatedGeneration(scopeKey, () =>
      Promise.race<GeneratedArenaQuestionBundle | null>([
        params.generateOne({
          ...enrichedCtx,
          timeoutMs: this.liveTimeoutMs,
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), this.liveTimeoutMs + 150)),
      ]),
    );

    const chosen =
      liveResult && !isQuestionDuplicateOrSimilar(liveResult.question.prompt, mergedRecent, usedSet)
        ? liveResult
        : params.fallback(enrichedCtx);
    this.markDispatched(scopeKey, params.ctx, chosen.question.prompt);

    this.prewarm({
      ctx: {
        ...enrichedCtx,
        usedQuestionHashes: [
          ...enrichedCtx.usedQuestionHashes,
          hashNormalizedQuestion(chosen.question.prompt),
          hashRawQuestionPrompt(chosen.question.prompt),
        ],
        recentQuestions: this.mergeRecentHistory(sessionKey, mergedRecent),
      },
      generateOne: params.generateOne,
    });

    return chosen;
  }
}
