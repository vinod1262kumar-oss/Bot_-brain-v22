import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  CheckCircle2,
  Globe,
  Loader2,
  LogOut,
  Shield,
  Sparkles,
  Sword,
  Swords,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  Arena3DViewport,
  type Arena3DViewportHandle,
  type MiniMapNormalizedCoords,
} from '@/src/components/Arena3DViewport';
import {CHARACTER_BY_ID, CHARACTER_ROSTER, HERO_HP_INVARIANT} from '@/src/lib/characters';
import {
  deriveArenaCombatPhase,
  evaluateCombatActionGate,
  isCombatActionToken,
} from '@/src/lib/arenaCombatBoundary';
import {getIdToken} from '@/src/lib/firebase';
import type {
  ArenaAbilitySlot,
  ArenaCameraPreset,
  ArenaChallengeOutcome,
  ArenaPvpMatchPublic,
  ArenaPvpStatsPayload,
  ArenaQuestionDifficulty,
  CharactersResponse,
  StudyMaterialRecord,
} from '@/src/lib/types';
import {cn} from '@/src/lib/utils';

function GadaIcon({className}: {className?: string}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="15.5" cy="7.5" r="4.5" fill="currentColor" fillOpacity="0.28" />
      <path d="M12.5 5.2l3.8 3.8M14 3.5l4.5 4.5" />
      <path d="M12 11L4.5 19.5" strokeWidth={2.6} />
      <circle cx="4" cy="20" r="1.4" fill="currentColor" />
    </svg>
  );
}

interface ArenaOnlinePvpPanelProps {
  mode: 'lobby' | 'leaderboard';
  chosenHeroId: string;
  onSelectHero: (heroId: string) => void;
  chosenSubject: string;
  questionDifficulty: ArenaQuestionDifficulty;
  chosenMaterialId: string;
  materials: StudyMaterialRecord[];
  charsData: CharactersResponse | null;
  subjectChoices: string[];
  onChangeSubject: (subject: string) => void;
  onChangeDifficulty: (diff: ArenaQuestionDifficulty) => void;
  onRequestFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onBattleActiveChange?: (active: boolean) => void;
}

type WsStatus = 'connecting' | 'connected' | 'disconnected' | 'auth_error';
type QueueState = 'idle' | 'waiting' | 'matched';

export function ArenaOnlinePvpPanel({
  mode,
  chosenHeroId,
  onSelectHero,
  chosenSubject,
  questionDifficulty,
  chosenMaterialId,
  charsData,
  subjectChoices,
  onChangeSubject,
  onChangeDifficulty,
  onRequestFullscreen,
  onExitFullscreen,
  onBattleActiveChange,
}: ArenaOnlinePvpPanelProps) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const viewportRef = useRef<Arena3DViewportHandle | null>(null);
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);
  const joystickKnobRef = useRef<HTMLDivElement | null>(null);
  const joystickPointerIdRef = useRef<number | null>(null);

  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');
  const [wsError, setWsError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [queueCount, setQueueCount] = useState<number>(0);
  const [queueState, setQueueState] = useState<QueueState>('idle');
  const [waitSec, setWaitSec] = useState<number>(0);

  const [pvpMatch, setPvpMatch] = useState<ArenaPvpMatchPublic | null>(null);
  const [pvpStats, setPvpStats] = useState<ArenaPvpStatsPayload | null>(null);
  const [loadingStats, setLoadingStats] = useState<boolean>(false);

  const [cameraPreset, setCameraPreset] = useState<ArenaCameraPreset>('chase');
  const [distanceMeters, setDistanceMeters] = useState<number>(5.55);
  const [miniMapCoords, setMiniMapCoords] = useState<MiniMapNormalizedCoords>({
    hx: -0.32,
    hz: 0.08,
    ox: 0.32,
    oz: -0.08,
  });
  const [blockingUi, setBlockingUi] = useState(false);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [windupActive, setWindupActive] = useState(false);
  const [recoveryActive, setRecoveryActive] = useState(false);
  const [resultOverlayVisible, setResultOverlayVisible] = useState(false);
  const [resultCardCollapsed, setResultCardCollapsed] = useState(false);
  const [outcomeBanner, setOutcomeBanner] = useState<ArenaChallengeOutcome | null>(null);
  const [pendingPvpAttack, setPendingPvpAttack] = useState<{
    pendingAttackId: string;
    slotId: string;
    abilityName: string;
    damage: number;
    isSuperpower: boolean;
    subject: string;
    difficulty: string;
  } | null>(null);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const [syncedAtMs, setSyncedAtMs] = useState(() => Date.now());

  const attackLockRef = useRef(false);
  const answerLockRef = useRef(false);
  const pvpPendingAttackRef = useRef<{pendingAttackId: string; slotId: string} | null>(null);
  const pvpRequestTimeoutRef = useRef<number | null>(null);
  const pvpAnswerTimeoutRef = useRef<number | null>(null);
  const recoveryTimerRef = useRef<number | null>(null);
  const recoveryUntilMsRef = useRef<number>(0);

  const pvpMatchRef = useRef<ArenaPvpMatchPublic | null>(null);
  pvpMatchRef.current = pvpMatch;

  const scheduleRecovery = useCallback((durationMs: number) => {
    if (durationMs <= 0) return;
    if (recoveryTimerRef.current !== null) {
      window.clearTimeout(recoveryTimerRef.current);
    }
    recoveryUntilMsRef.current = Date.now() + durationMs;
    setRecoveryActive(true);
    recoveryTimerRef.current = window.setTimeout(() => {
      recoveryTimerRef.current = null;
      recoveryUntilMsRef.current = 0;
      setRecoveryActive(false);
    }, durationMs);
  }, []);

  const clearPvpCombatLocks = useCallback(() => {
    attackLockRef.current = false;
    answerLockRef.current = false;
    pvpPendingAttackRef.current = null;
    setPendingPvpAttack(null);
    setSubmittingAnswer(false);
    setWindupActive(false);
    if (pvpRequestTimeoutRef.current !== null) {
      window.clearTimeout(pvpRequestTimeoutRef.current);
      pvpRequestTimeoutRef.current = null;
    }
    if (pvpAnswerTimeoutRef.current !== null) {
      window.clearTimeout(pvpAnswerTimeoutRef.current);
      pvpAnswerTimeoutRef.current = null;
    }
    if (recoveryTimerRef.current !== null) {
      window.clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
    recoveryUntilMsRef.current = 0;
    setRecoveryActive(false);
  }, []);

  const pvpCombatPhase = deriveArenaCombatPhase({
    matchStatus: pvpMatch?.status,
    pendingQuestion: Boolean(pvpMatch?.pendingChallenge || pendingPvpAttack),
    windupActive,
    resolvingActive: submittingAnswer,
    recoveryActive,
  });

  useEffect(() => {
    onBattleActiveChange?.(Boolean(pvpMatch));
  }, [pvpMatch, onBattleActiveChange]);

  // Safety reset: release joystick & GUARD whenever paused, answering, outcome shown, or match ends
  useEffect(() => {
    const shouldRelease =
      !pvpMatch ||
      pvpMatch.status !== 'active' ||
      pvpMatch.pausedByQuestion ||
      Boolean(pvpMatch.pendingChallenge) ||
      Boolean(pendingPvpAttack) ||
      Boolean(outcomeBanner);
    if (!shouldRelease) return;
    joystickPointerIdRef.current = null;
    if (joystickKnobRef.current) {
      joystickKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    viewportRef.current?.setVirtualMove(0, 0);
    setBlockingUi(false);
    viewportRef.current?.setManualDefending(false);
    if (!pvpMatch || pvpMatch.status !== 'active') {
      clearPvpCombatLocks();
    }
  }, [pvpMatch, pendingPvpAttack, outcomeBanner, clearPvpCombatLocks]);

  useEffect(() => {
    if (!pvpMatch || pvpMatch.status !== 'finished') {
      setResultOverlayVisible(false);
      setResultCardCollapsed(false);
      return;
    }
    const lastStrike = [...(pvpMatch.combatLog ?? [])]
      .reverse()
      .find((entry) => entry.tier === 'epic' || entry.tier === 'ultimate' || entry.tier === 'rare');
    const endedOnSuperpower =
      lastStrike?.tier === 'epic' || lastStrike?.tier === 'ultimate' || lastStrike?.tier === 'rare';
    const timer = window.setTimeout(() => {
      setResultOverlayVisible(true);
    }, endedOnSuperpower ? 2150 : 1350);
    return () => window.clearTimeout(timer);
  }, [pvpMatch?.matchId, pvpMatch?.status, pvpMatch?.combatLog]);

  const loadPvpStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/arena/pvp/stats', {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (res.ok) {
        const data = (await res.json()) as ArenaPvpStatsPayload;
        if (mountedRef.current) setPvpStats(data);
      }
    } catch {
      // Non-fatal
    } finally {
      if (mountedRef.current) setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    void loadPvpStats();
  }, [loadPvpStats]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const connectSocket = useCallback(async () => {
    if (!mountedRef.current) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    setWsStatus('connecting');
    setWsError(null);
    let token = '';
    try {
      token = await getIdToken();
    } catch {
      if (mountedRef.current) {
        setWsStatus('auth_error');
        setWsError('Sign in required to connect to online multiplayer.');
      }
      return;
    }
    if (!mountedRef.current) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/arena`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({type: 'auth', token}));
      if (pingTimerRef.current !== null) window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({type: 'ping'}));
        }
      }, 15000);
    };

    ws.onmessage = (event) => {
      if (!mountedRef.current) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = msg.type;
      if (type === 'auth_ok') {
        setWsStatus('connected');
        setWsError(null);
        setOnlineCount(Number(msg.onlineCount ?? 0));
        setQueueCount(Number(msg.queueCount ?? 0));
      } else if (type === 'auth_error') {
        setWsStatus('auth_error');
        setWsError(typeof msg.message === 'string' ? msg.message : 'Authentication rejected.');
      } else if (type === 'presence') {
        setOnlineCount(Number(msg.onlineCount ?? 0));
        setQueueCount(Number(msg.queueCount ?? 0));
      } else if (type === 'queue_status') {
        const next = msg.state === 'waiting' ? 'waiting' : msg.state === 'matched' ? 'matched' : 'idle';
        setQueueState(next);
        if (next === 'waiting') setWaitSec(0);
      } else if (type === 'match_found' || type === 'match_state') {
        const m = msg.match as ArenaPvpMatchPublic | undefined;
        if (!m) return;
        const wasIdle = !pvpMatchRef.current;
        setPvpMatch(m);
        setSyncedAtMs(Date.now());
        setClockMs(Date.now());
        viewportRef.current?.setRemoteOpponentState({
          x: m.opponent.x,
          z: m.opponent.z,
          rotY: m.opponent.rotY,
          anim: m.opponent.anim,
          defending: m.opponent.defending,
        });
        if (wasIdle && m.status === 'active') {
          setCameraPreset('intro');
          onRequestFullscreen?.();
        }
        if (m.pendingChallenge || m.status !== 'active') {
          attackLockRef.current = false;
          pvpPendingAttackRef.current = null;
          setPendingPvpAttack(null);
          setWindupActive(false);
          if (pvpRequestTimeoutRef.current !== null) {
            window.clearTimeout(pvpRequestTimeoutRef.current);
            pvpRequestTimeoutRef.current = null;
          }
        }
        if (m.status === 'finished') {
          clearPvpCombatLocks();
          void loadPvpStats();
        }
      } else if (type === 'attack_outcome') {
        const out = msg.outcome as ArenaChallengeOutcome | undefined;
        attackLockRef.current = false;
        answerLockRef.current = false;
        pvpPendingAttackRef.current = null;
        setPendingPvpAttack(null);
        setSubmittingAnswer(false);
        setWindupActive(false);
        if (pvpAnswerTimeoutRef.current !== null) {
          window.clearTimeout(pvpAnswerTimeoutRef.current);
          pvpAnswerTimeoutRef.current = null;
        }
        if (!out) return;
        setSelectedOptionIdx(null);
        setWsError(null);
        if (out.isCorrect) {
          setOutcomeBanner(null);
          const curMatch = pvpMatchRef.current;
          const myHeroId = curMatch?.you.heroId || 'bhima';
          const outSlot = curMatch?.abilities.find((s) => s.slotId === out.slotId);
          const isRam = myHeroId === 'shri-ram';
          const tier = outSlot?.tier ?? 'basic';
          const strikeAnim = isRam
            ? tier === 'basic'
              ? 'attack_basic'
              : tier === 'advanced'
                ? 'attack_super'
                : tier === 'rare'
                  ? 'superpower_1'
                  : tier === 'epic'
                    ? 'superpower_2'
                    : 'superpower_3'
            : myHeroId === 'bhima'
              ? tier === 'basic'
                ? 'attack_basic'
                : tier === 'epic'
                  ? 'superpower_1'
                  : tier === 'ultimate'
                    ? 'superpower_2'
                    : 'attack_super'
              : outSlot?.isSuperpower || tier === 'rare'
                ? 'attack_super'
                : 'attack_basic';
          viewportRef.current?.triggerPlayerAnim(
            strikeAnim,
            outSlot?.vfxKind,
            isRam
              ? '#A855F7'
              : myHeroId === 'bhima' || outSlot?.isSuperpower
                ? '#D97706'
                : '#38BDF8',
            true,
          );
          if (out.hit && (out.damageDealt ?? 0) > 0) {
            const dmg = out.damageDealt!;
            window.setTimeout(() => {
              viewportRef.current?.triggerOpponentAnim('hit');
              viewportRef.current?.showDamagePopup(
                'opponent',
                `-${dmg} HP`,
                dmg >= 50 ? 'super' : 'damage',
              );
            }, 280);
          } else {
            viewportRef.current?.showDamagePopup('opponent', 'Out of Range', 'miss');
          }
        } else {
          viewportRef.current?.showDamagePopup('opponent', 'CANCELLED (0)', 'cancel');
          setOutcomeBanner(out);
          scheduleRecovery(out.recoveryCooldownMs ?? 2500);
        }
      } else if (type === 'opponent_attack_event') {
        const hit = Boolean(msg.hit);
        const dmg = Number(msg.damageDealt ?? 0);
        const cancelled = Boolean(msg.cancelled);
        const tier = String(msg.tier ?? 'basic');
        if (cancelled) {
          viewportRef.current?.showDamagePopup('opponent', 'CANCELLED', 'cancel');
        } else if (hit && dmg > 0) {
          const oppHeroId = pvpMatchRef.current?.opponent.heroId;
          const oppAnim =
            oppHeroId === 'shri-ram'
              ? tier === 'basic'
                ? 'attack_basic'
                : tier === 'advanced'
                  ? 'attack_super'
                  : tier === 'rare'
                    ? 'superpower_1'
                    : tier === 'epic'
                      ? 'superpower_2'
                      : 'superpower_3'
              : oppHeroId === 'bhima'
                ? tier === 'basic'
                  ? 'attack_basic'
                  : tier === 'epic'
                    ? 'superpower_1'
                    : tier === 'ultimate'
                      ? 'superpower_2'
                      : 'attack_super'
                : tier === 'basic'
                  ? 'attack_basic'
                  : tier === 'epic' || tier === 'ultimate'
                    ? 'superpower_1'
                    : 'attack_super';
          viewportRef.current?.triggerOpponentAnim(
            oppAnim,
            oppHeroId === 'shri-ram' ? 'arrow' : 'slash',
            oppHeroId === 'shri-ram'
              ? '#A855F7'
              : oppHeroId === 'bhima'
                ? '#D97706'
                : '#EF4444',
          );
          viewportRef.current?.triggerPlayerAnim('hit');
          viewportRef.current?.triggerScreenShake(dmg >= 50 ? 0.32 : 0.2);
          viewportRef.current?.showDamagePopup('hero', `-${dmg} HP`, dmg >= 50 ? 'super' : 'damage');
        }
      } else if (type === 'error' && typeof msg.message === 'string') {
        attackLockRef.current = false;
        answerLockRef.current = false;
        pvpPendingAttackRef.current = null;
        setPendingPvpAttack(null);
        setSubmittingAnswer(false);
        setWindupActive(false);
        if (pvpRequestTimeoutRef.current !== null) {
          window.clearTimeout(pvpRequestTimeoutRef.current);
          pvpRequestTimeoutRef.current = null;
        }
        if (pvpAnswerTimeoutRef.current !== null) {
          window.clearTimeout(pvpAnswerTimeoutRef.current);
          pvpAnswerTimeoutRef.current = null;
        }
        setWsError(msg.message);
      }
    };

    ws.onclose = (ev) => {
      if (pingTimerRef.current !== null) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      if (!mountedRef.current) return;
      if (ev.code === 4001 || ev.code === 4003) {
        setWsStatus('auth_error');
        return;
      }
      setWsStatus('disconnected');
      reconnectTimerRef.current = window.setTimeout(() => {
        void connectSocket();
      }, 2500);
    };

    ws.onerror = () => {
      if (mountedRef.current) {
        setWsError('Connection issue with multiplayer server. Retrying...');
      }
    };
  }, [clearPvpCombatLocks, loadPvpStats, onRequestFullscreen, scheduleRecovery]);

  useEffect(() => {
    mountedRef.current = true;
    void connectSocket();
    return () => {
      mountedRef.current = false;
      clearPvpCombatLocks();
      if (reconnectTimerRef.current !== null) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current !== null) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [clearPvpCombatLocks, connectSocket]);

  useEffect(() => {
    if (queueState !== 'waiting') return;
    const id = window.setInterval(() => setWaitSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [queueState]);

  useEffect(() => {
    if (!pvpMatch || pvpMatch.status !== 'active') return;
    const id = window.setInterval(() => setClockMs(Date.now()), 120);
    return () => window.clearInterval(id);
  }, [pvpMatch]);

  const heroStatesById = useMemo(() => {
    const map: Record<string, CharactersResponse['heroes'][number]> = {};
    (charsData?.heroes ?? []).forEach((h) => {
      map[h.id] = h;
    });
    return map;
  }, [charsData]);

  const selectedHeroUnlocked = Boolean(heroStatesById[chosenHeroId]?.unlocked);

  const handleFindMatch = () => {
    setWsError(null);
    if (!chosenSubject.trim()) {
      setWsError('Select a study subject before searching for an online opponent.');
      return;
    }
    if (!selectedHeroUnlocked) {
      setWsError('Select an unlocked champion before entering online PvP.');
      return;
    }
    sendWs({
      type: 'find_match',
      heroId: chosenHeroId,
      subject: chosenSubject.trim(),
      questionDifficulty,
      materialId: chosenMaterialId || null,
    });
  };

  const handleCancelMatch = () => {
    sendWs({type: 'cancel_match'});
    setQueueState('idle');
  };

  const handleForfeitAndExit = () => {
    if (pvpMatch && pvpMatch.status === 'active') {
      sendWs({type: 'forfeit'});
    } else {
      setPvpMatch(null);
      setQueueState('idle');
      setOutcomeBanner(null);
      onExitFullscreen?.();
      void loadPvpStats();
    }
  };

  const handleAbilityClick = (
    slot: ArenaAbilitySlot,
    event?: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event?.stopPropagation();
    if (attackLockRef.current || answerLockRef.current || pvpPendingAttackRef.current) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setWsError('Reconnecting to multiplayer server — please wait a second and try again.');
      return;
    }
    const dynCd = Math.max(0, slot.cooldownRemainingMs - Math.max(0, clockMs - syncedAtMs));
    const gate = evaluateCombatActionGate({
      phase: pvpCombatPhase,
      matchActive: Boolean(pvpMatch && pvpMatch.status === 'active'),
      paused: Boolean(pvpMatch?.pausedByQuestion),
      hasPendingQuestion: Boolean(pvpMatch?.pendingChallenge || pendingPvpAttack),
      hasOutcomeBanner: Boolean(outcomeBanner),
      slotId: slot.slotId,
      cooldownRemainingMs: dynCd,
      maxUses: slot.maxUses,
      usesUsed: slot.usesUsed,
      distanceMeters,
      rangeMeters: slot.rangeMeters,
      recoveryEndsAtMs: recoveryUntilMsRef.current,
    });
    if (!gate.allowed) {
      if (gate.reason === 'out_of_range') {
        viewportRef.current?.showDamagePopup('opponent', 'Out of Range!', 'miss');
        setWsError(`Move closer for ${slot.name} (${distanceMeters.toFixed(1)}m / ${slot.rangeMeters.toFixed(1)}m)`);
      } else if (gate.reason === 'exhausted') {
        setWsError(`${slot.name} has no uses left in this match.`);
      } else if (gate.reason === 'cooldown') {
        setWsError(`${slot.name} is cooling down (${(dynCd / 1000).toFixed(1)}s).`);
      }
      return;
    }
    if (!isCombatActionToken(gate.token)) return;
    const pendingAttackId = `pvpatk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    attackLockRef.current = true;
    pvpPendingAttackRef.current = {pendingAttackId, slotId: slot.slotId};
    setSelectedOptionIdx(null);
    setWsError(null);
    // Open Question interface IMMEDIATELY before any attack animation or server wait
    setPendingPvpAttack({
      pendingAttackId,
      slotId: slot.slotId,
      abilityName: slot.name,
      damage: slot.damage,
      isSuperpower: Boolean(slot.isSuperpower),
      subject: pvpMatch!.subject,
      difficulty: pvpMatch!.questionDifficulty,
    });
    sendWs({type: 'attack_request', slotId: gate.token.slotId, pendingAttackId});
    if (pvpRequestTimeoutRef.current !== null) {
      window.clearTimeout(pvpRequestTimeoutRef.current);
    }
    pvpRequestTimeoutRef.current = window.setTimeout(() => {
      pvpRequestTimeoutRef.current = null;
      if (attackLockRef.current && !pvpMatchRef.current?.pendingChallenge) {
        attackLockRef.current = false;
        pvpPendingAttackRef.current = null;
        setPendingPvpAttack(null);
        setWsError('Question preparation timed out — please tap your attack again.');
      }
    }, 6500);
  };

  const handleSubmitAnswer = (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation();
    if (!pvpMatch?.pendingChallenge || selectedOptionIdx === null || answerLockRef.current) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setWsError('Connection lost — wait a moment for reconnect and tap Submit & Strike again.');
      return;
    }
    answerLockRef.current = true;
    setSubmittingAnswer(true);
    setWsError(null);
    sendWs({
      type: 'answer_submit',
      challengeId: pvpMatch.pendingChallenge.challengeId,
      pendingAttackId: pvpMatch.pendingChallenge.pendingAttackId,
      selectedIndex: selectedOptionIdx,
    });
    if (pvpAnswerTimeoutRef.current !== null) {
      window.clearTimeout(pvpAnswerTimeoutRef.current);
    }
    pvpAnswerTimeoutRef.current = window.setTimeout(() => {
      pvpAnswerTimeoutRef.current = null;
      if (answerLockRef.current) {
        answerLockRef.current = false;
        setSubmittingAnswer(false);
        setWsError('Validation timed out — please tap Submit & Strike again.');
      }
    }, 6500);
  };

  const updateJoystickFromPointer = (clientX: number, clientY: number) => {
    const base = joystickBaseRef.current;
    const knob = joystickKnobRef.current;
    if (!base || !knob) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = (base.offsetWidth || rect.width) * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const shell = base.closest<HTMLElement>('.arena-landscape-shell');
    if (shell) {
      const tf = window.getComputedStyle(shell).transform;
      if (tf && tf !== 'none') {
        const m = tf.match(/^matrix\(([^)]+)\)$/);
        if (m) {
          const vals = m[1].split(',').map((v) => Number.parseFloat(v.trim()));
          if (vals.length >= 4 && Math.abs(vals[1] - 1) < 0.05 && Math.abs(vals[2] + 1) < 0.05) {
            const lx = dy;
            const ly = -dx;
            dx = lx;
            dy = ly;
          } else if (vals.length >= 4 && Math.abs(vals[1] + 1) < 0.05 && Math.abs(vals[2] - 1) < 0.05) {
            const lx = -dy;
            const ly = dx;
            dx = lx;
            dy = ly;
          }
        }
      }
    }
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    viewportRef.current?.setVirtualMove(dx / maxRadius, -dy / maxRadius);
  };

  const resetJoystick = () => {
    joystickPointerIdRef.current = null;
    if (joystickKnobRef.current) {
      joystickKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    viewportRef.current?.setVirtualMove(0, 0);
  };

  const handleLocalMoveSample = useCallback(
    (sample: {hx: number; hz: number; rotY: number; anim: string; defending: boolean}) => {
      if (!pvpMatchRef.current || pvpMatchRef.current.status !== 'active') return;
      sendWs({
        type: 'move',
        x: sample.hx,
        z: sample.hz,
        rotY: sample.rotY,
        anim: sample.anim,
        defending: sample.defending,
      });
    },
    [sendWs],
  );

  // Separate PvP Leaderboard View
  if (mode === 'leaderboard') {
    return (
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-sky-500/40 bg-[#0B152C] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-wider text-sky-300">
                Online PvP Standing
              </h2>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                  wsStatus === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300',
                )}
              >
                {wsStatus === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                <span>{onlineCount} Online</span>
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Real student-vs-student matches only. Separate from learning XP and AI Arena records.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#081023] p-3">
                <div className="text-slate-400">PvP Rating</div>
                <div className="mt-0.5 text-base font-black text-sky-300 tabular-nums">
                  {pvpStats?.pvpRating ?? 1000}
                </div>
              </div>
              <div className="rounded-xl bg-[#081023] p-3">
                <div className="text-slate-400">Matches</div>
                <div className="mt-0.5 text-base font-black text-amber-300 tabular-nums">
                  {pvpStats?.matchesPlayed ?? 0}
                </div>
              </div>
              <div className="col-span-2 rounded-xl bg-[#081023] p-3">
                <div className="text-slate-400">Record (W / L / D)</div>
                <div className="mt-0.5 text-base font-black text-slate-100 tabular-nums">
                  {pvpStats?.wins ?? 0} / {pvpStats?.losses ?? 0} / {pvpStats?.draws ?? 0}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-amber-300">
                <Trophy className="h-4 w-4" />
                <span>Real Student PvP Leaderboard</span>
              </h2>
              <button
                type="button"
                onClick={() => void loadPvpStats()}
                className="cursor-pointer rounded-lg border border-slate-600 bg-[#101D3D] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400"
              >
                {loadingStats ? 'Refreshing...' : 'Refresh'}
              </button>
            </div>
            {(pvpStats?.leaderboard ?? []).length === 0 ? (
              <p className="mt-4 text-xs text-slate-400">
                No completed real student PvP matches recorded yet.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-700 text-[11px] uppercase text-slate-400">
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Callsign</th>
                      <th className="py-2 pr-3">PvP Rating</th>
                      <th className="py-2 pr-3">W / L / D</th>
                      <th className="py-2">Matches</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pvpStats!.leaderboard.map((row) => (
                      <tr
                        key={`${row.rank}-${row.callsign}`}
                        className={cn(
                          'border-b border-slate-800/80',
                          row.isYou ? 'bg-sky-500/15 font-bold text-sky-200' : 'text-slate-200',
                        )}
                      >
                        <td className="py-2 pr-3 font-black">{row.rank}</td>
                        <td className="py-2 pr-3">
                          {row.callsign} {row.isYou ? '(You)' : ''}
                        </td>
                        <td className="py-2 pr-3 font-bold text-sky-300 tabular-nums">{row.pvpRating}</td>
                        <td className="py-2 pr-3 tabular-nums">
                          {row.wins}/{row.losses}/{row.draws}
                        </td>
                        <td className="py-2 tabular-nums">{row.matchesPlayed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {(pvpStats?.history ?? []).length > 0 ? (
            <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
                Your Recent PvP Matches
              </h3>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {pvpStats!.history.map((h) => (
                  <div
                    key={h.matchId}
                    className="flex items-center justify-between rounded-xl border border-slate-700/80 bg-[#081023] p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-100">
                        {h.heroName} vs {h.opponentCallsign}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {h.outcome.toUpperCase()} · {h.reason} · {h.subject}
                      </div>
                    </div>
                    <div
                      className={cn(
                        'font-black tabular-nums',
                        h.ratingDelta >= 0 ? 'text-emerald-300' : 'text-rose-300',
                      )}
                    >
                      {h.ratingDelta >= 0 ? `+${h.ratingDelta}` : h.ratingDelta}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  // Active Fullscreen Online PvP Battle
  if (pvpMatch) {
    const basicSlot = pvpMatch.abilities[0] ?? null;
    const secondarySlots = pvpMatch.abilities.slice(1);
    const yourHeroCfg = CHARACTER_BY_ID[pvpMatch.you.heroId] ?? CHARACTER_ROSTER[0];
    const oppHeroCfg = CHARACTER_BY_ID[pvpMatch.opponent.heroId] ?? CHARACTER_ROSTER[0];
    const isFinished = pvpMatch.status === 'finished';
    const youWon = pvpMatch.winnerSide === pvpMatch.yourSide;
    const isDraw = pvpMatch.winnerSide === 'draw';
    const mins = String(Math.floor(pvpMatch.remainingSec / 60)).padStart(2, '0');
    const secs = String(Math.floor(pvpMatch.remainingSec % 60)).padStart(2, '0');

    return (
      <section className="fixed inset-0 z-40 m-0 flex h-full w-full flex-col overflow-hidden bg-[#060D1E] p-0">
        <div className="relative h-full w-full flex-1 overflow-hidden">
          <Arena3DViewport
            ref={viewportRef}
            matchId={pvpMatch.matchId}
            heroId={pvpMatch.you.heroId}
            heroName={pvpMatch.you.callsign}
            heroStage={pvpMatch.you.heroStage}
            heroHp={pvpMatch.you.hp}
            maxHp={HERO_HP_INVARIANT}
            heroLevel={pvpMatch.you.studentLevel}
            opponentId={pvpMatch.opponent.heroId}
            opponentName={pvpMatch.opponent.callsign}
            opponentStage={pvpMatch.opponent.heroStage}
            opponentHp={pvpMatch.opponent.hp}
            matchStatus={
              !isFinished ? 'active' : isDraw ? 'draw' : youWon ? 'victory' : 'defeat'
            }
            paused={pvpMatch.pausedByQuestion}
            cameraPreset={cameraPreset}
            remoteOpponentMode={true}
            onDistanceUpdate={(dist, coords) => {
              setDistanceMeters(dist);
              if (coords) setMiniMapCoords(coords);
            }}
            onCameraPresetSync={setCameraPreset}
            onLocalMoveSample={handleLocalMoveSample}
          />

          {/* Top PvP HUD */}
          <div className="pointer-events-none absolute top-2 right-2 left-2 z-20 flex items-start justify-between gap-2">
            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-sky-400/60 bg-[#081124]/92 px-2 py-1 shadow-xl">
              <img
                src={yourHeroCfg.frontImage}
                alt={yourHeroCfg.name}
                className="h-8 w-8 rounded-full border-2 border-sky-400 object-cover object-top"
              />
              <div className="min-w-[92px] sm:min-w-[130px]">
                <div className="flex justify-between text-[10px] font-extrabold text-sky-200">
                  <span className="truncate">{pvpMatch.you.callsign}</span>
                  <span>{pvpMatch.you.hp}</span>
                </div>
                <div className="mt-0.5 h-3 w-full overflow-hidden rounded bg-slate-900">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-150"
                    style={{width: `${(pvpMatch.you.hp / HERO_HP_INVARIANT) * 100}%`}}
                  />
                </div>
              </div>
            </div>

            <div className="pointer-events-auto flex flex-col items-center">
              <div className="rounded-xl border border-amber-400/70 bg-[#081124]/95 px-3 py-1 text-xs font-black text-amber-300 tabular-nums shadow-xl">
                {mins}:{secs}
              </div>
              <span className="mt-0.5 rounded bg-sky-950/90 px-2 py-0.5 text-[9px] font-bold text-sky-200">
                LIVE PvP
              </span>
            </div>

            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-rose-400/60 bg-[#081124]/92 px-2 py-1 shadow-xl">
              <div className="min-w-[92px] sm:min-w-[130px]">
                <div className="flex justify-between text-[10px] font-extrabold text-rose-200">
                  <span className="truncate">{pvpMatch.opponent.callsign}</span>
                  <span>{pvpMatch.opponent.hp}</span>
                </div>
                <div className="mt-0.5 h-3 w-full overflow-hidden rounded bg-slate-900">
                  <div
                    className="h-full bg-rose-500 transition-all duration-150"
                    style={{width: `${(pvpMatch.opponent.hp / HERO_HP_INVARIANT) * 100}%`}}
                  />
                </div>
              </div>
              <img
                src={oppHeroCfg.frontImage}
                alt={oppHeroCfg.name}
                className="h-8 w-8 rounded-full border-2 border-rose-400 object-cover object-top"
              />
              <button
                type="button"
                onClick={handleForfeitAndExit}
                title="Leave PvP Match"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-rose-400/60 bg-rose-950/90 text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {pvpMatch.opponentDisconnectedSecLeft !== null && !isFinished ? (
            <div className="absolute top-16 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-amber-400 bg-[#1B1206]/95 px-3 py-1.5 text-xs font-bold text-amber-200 shadow-xl">
              Opponent disconnected — forfeits in {pvpMatch.opponentDisconnectedSecLeft}s if not reconnected
            </div>
          ) : pvpMatch.opponent.answeringQuestion && !pvpMatch.pendingChallenge && !isFinished ? (
            <div className="absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-xl border border-sky-400 bg-[#081124]/95 px-3 py-1.5 text-xs font-bold text-sky-200 shadow-xl">
              Opponent is answering a battle question...
            </div>
          ) : null}

          {wsError ? (
            <div className="fixed top-16 left-1/2 z-50 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-rose-400 bg-rose-950/95 px-3 py-1.5 text-xs font-bold text-rose-100 shadow-xl">
              <span>{wsError}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setWsError(null);
                }}
                className="cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-black text-rose-200 hover:bg-rose-900"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {/* Controls when active */}
          {!isFinished ? (
            <>
              {/* Bottom-left mini-map + joystick + guard */}
              <div
                className="absolute bottom-2 left-2 z-20 flex items-end gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative h-14 w-14 overflow-hidden rounded-xl border border-amber-400/60 bg-[#0A1328]/90 p-0.5">
                  <svg viewBox="-1.15 -1.15 2.3 2.3" className="h-full w-full">
                    <circle cx="0" cy="0" r="1" fill="#2C2115" stroke="#DDA93E" strokeWidth="0.06" />
                    <circle cx={miniMapCoords.hx} cy={miniMapCoords.hz} r="0.14" fill="#38BDF8" />
                    <circle cx={miniMapCoords.ox} cy={miniMapCoords.oz} r="0.14" fill="#F43F5E" />
                  </svg>
                </div>
                <div
                  ref={joystickBaseRef}
                  data-arena-control="joystick"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    joystickPointerIdRef.current = e.pointerId;
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    updateJoystickFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    e.stopPropagation();
                    if (joystickPointerIdRef.current !== e.pointerId) return;
                    updateJoystickFromPointer(e.clientX, e.clientY);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    if (joystickPointerIdRef.current === e.pointerId) resetJoystick();
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    resetJoystick();
                  }}
                  className="relative flex h-20 w-20 touch-none select-none items-center justify-center rounded-full border-2 border-sky-300/70 bg-[#081124]/88 shadow-2xl"
                >
                  <div
                    ref={joystickKnobRef}
                    className="pointer-events-none absolute h-8 w-8 rounded-full border-2 border-sky-200 bg-sky-500/85"
                  />
                </div>
                <button
                  type="button"
                  data-arena-control="guard"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setBlockingUi(true);
                    viewportRef.current?.setManualDefending(true);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    setBlockingUi(false);
                    viewportRef.current?.setManualDefending(false);
                  }}
                  onPointerLeave={(e) => {
                    e.stopPropagation();
                    setBlockingUi(false);
                    viewportRef.current?.setManualDefending(false);
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    setBlockingUi(false);
                    viewportRef.current?.setManualDefending(false);
                  }}
                  className={cn(
                    'flex h-12 w-12 touch-none select-none flex-col items-center justify-center rounded-full border-2 text-[9px] font-black',
                    blockingUi
                      ? 'border-sky-300 bg-sky-500 text-slate-950'
                      : 'border-sky-400/70 bg-[#081124]/92 text-sky-200',
                  )}
                >
                  <Shield className="h-4 w-4" />
                  <span>GUARD</span>
                </button>
              </div>

              {/* Bottom-right attacks */}
              <div
                className="absolute right-2 bottom-2 z-20 flex flex-col items-end gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex gap-1.5">
                  {secondarySlots.map((slot) => {
                    const dynCd = Math.max(0, slot.cooldownRemainingMs - Math.max(0, clockMs - syncedAtMs));
                    const onCd = dynCd > 80;
                    const exhausted = slot.maxUses !== null && slot.usesUsed >= slot.maxUses;
                    return (
                      <button
                        key={slot.slotId}
                        type="button"
                        data-arena-control={`attack-${slot.slotId}`}
                        disabled={onCd || exhausted || pvpMatch.pausedByQuestion || pvpCombatPhase !== 'IDLE'}
                        onClick={(e) => handleAbilityClick(slot, e)}
                        className={cn(
                          'relative flex h-11 w-11 touch-manipulation cursor-pointer flex-col items-center justify-center rounded-full border-2 text-center shadow-xl sm:h-13 sm:w-13',
                          onCd || exhausted
                            ? 'cursor-not-allowed border-slate-600 bg-[#0A1326]/92 text-slate-400'
                            : slot.isSuperpower
                              ? 'border-yellow-400 bg-[#3B1E08]/95 text-amber-100'
                              : 'border-sky-400 bg-[#0E224A]/95 text-sky-100',
                        )}
                      >
                        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                        <span className="text-[7px] font-black leading-none">
                          {onCd ? `${(dynCd / 1000).toFixed(1)}s` : `${slot.damage}HP`}
                        </span>
                        {slot.maxUses !== null ? (
                          <span className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-amber-300 bg-[#081124] text-[8px] font-black text-amber-200">
                            {Math.max(0, slot.maxUses - slot.usesUsed)}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    data-arena-control="jump"
                    disabled={pvpMatch.pausedByQuestion}
                    onClick={(e) => {
                      e.stopPropagation();
                      viewportRef.current?.triggerJump();
                    }}
                    className="flex h-10 w-10 touch-manipulation cursor-pointer flex-col items-center justify-center rounded-full border-2 border-slate-300/75 bg-[#0D1A37]/94 text-[9px] font-black text-white disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5 text-sky-300" />
                    <span>Jump</span>
                  </button>
                  {basicSlot ? (
                    <button
                      type="button"
                      data-arena-control={pvpMatch.you.heroId === 'bhima' ? 'attack-gada' : 'attack-basic'}
                      disabled={
                        pvpCombatPhase !== 'IDLE' ||
                        pvpMatch.pausedByQuestion ||
                        Math.max(0, basicSlot.cooldownRemainingMs - Math.max(0, clockMs - syncedAtMs)) > 80
                      }
                      onClick={(e) => handleAbilityClick(basicSlot, e)}
                      className={cn(
                        'flex h-14 touch-manipulation cursor-pointer flex-col items-center justify-center rounded-full border-3 text-white shadow-2xl disabled:cursor-not-allowed disabled:opacity-55 sm:h-16',
                        pvpMatch.you.heroId === 'bhima'
                          ? 'w-16 border-amber-300 bg-gradient-to-br from-amber-600 via-orange-700 to-amber-900 sm:w-20'
                          : 'w-14 border-sky-300 bg-gradient-to-br from-sky-600 to-blue-800 sm:w-16',
                      )}
                    >
                      {pvpMatch.you.heroId === 'bhima' ? (
                        <GadaIcon className="h-5 w-5 text-amber-200" />
                      ) : (
                        <Sword className="h-5 w-5" />
                      )}
                      <span className="mt-0.5 text-[7px] font-black uppercase leading-none">
                        {pvpMatch.you.heroId === 'bhima' ? 'GADA ATTACK' : basicSlot.name.split(' ')[0]}
                      </span>
                      <span className="text-[7px] font-bold text-amber-200">{basicSlot.damage} HP</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}

          {/* Question Modal */}
          {pvpMatch.pendingChallenge || pendingPvpAttack || outcomeBanner ? (
            <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#040915]/92 p-3">
              <div className="my-auto max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-amber-400 bg-[#0B152C] p-4 shadow-2xl">
                {wsError ? (
                  <div
                    role="alert"
                    className="mb-3 rounded-xl border border-rose-500/60 bg-rose-950/90 px-3 py-2 text-xs font-semibold text-rose-100"
                  >
                    {wsError}
                  </div>
                ) : null}
                {pendingPvpAttack && !pvpMatch.pendingChallenge ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-xs font-black text-amber-300">
                      <span>
                        {pendingPvpAttack.abilityName} (
                        {pendingPvpAttack.isSuperpower ? '50 HP SUPER' : `${pendingPvpAttack.damage} HP`})
                      </span>
                      <span className="text-sky-300">
                        {pendingPvpAttack.subject} · {pendingPvpAttack.difficulty}
                      </span>
                    </div>
                    <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-slate-700/80 bg-[#081023] px-4 py-7 text-center">
                      <div
                        className="h-7 w-7 animate-spin rounded-full border-3 border-amber-400 border-t-transparent"
                        aria-hidden="true"
                      />
                      <p className="mt-3 text-sm font-bold text-slate-100">
                        Loading your {pendingPvpAttack.subject} question...
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Answer correctly to unleash {pendingPvpAttack.abilityName}.
                      </p>
                    </div>
                    <div className="mt-4 flex justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearPvpCombatLocks();
                          sendWs({type: 'dismiss_question'});
                        }}
                        className="cursor-pointer rounded-xl border border-slate-600 bg-[#122146] px-3 py-2 text-xs font-bold text-slate-300"
                      >
                        Cancel Attack
                      </button>
                      <span className="self-center text-[11px] font-semibold text-amber-200/80">
                        Awaiting question…
                      </span>
                    </div>
                  </>
                ) : pvpMatch.pendingChallenge ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-xs font-black text-amber-300">
                      <span>{pvpMatch.pendingChallenge.abilityName}</span>
                      <span className="text-sky-300">
                        {pvpMatch.subject} · {pvpMatch.questionDifficulty}
                      </span>
                    </div>
                    <p className="mt-3 text-sm font-bold text-slate-100">
                      {pvpMatch.pendingChallenge.prompt}
                    </p>
                    <div className="mt-3 space-y-2">
                      {pvpMatch.pendingChallenge.options.map((opt, idx) => (
                        <button
                          key={`${idx}-${opt}`}
                          type="button"
                          disabled={submittingAnswer}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedOptionIdx(idx);
                          }}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold',
                            selectedOptionIdx === idx
                              ? 'border-amber-400 bg-[#1F3568] text-amber-100'
                              : 'border-slate-700 bg-[#081023] text-slate-200',
                          )}
                        >
                          <span className="font-black text-amber-300">{String.fromCharCode(65 + idx)}.</span>
                          <span>{opt}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 flex justify-between gap-2">
                      <button
                        type="button"
                        disabled={submittingAnswer}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOptionIdx(null);
                          clearPvpCombatLocks();
                          sendWs({type: 'dismiss_question'});
                        }}
                        className="cursor-pointer rounded-xl border border-slate-600 bg-[#122146] px-3 py-2 text-xs font-bold text-slate-300 disabled:opacity-50"
                      >
                        Cancel Attack
                      </button>
                      <button
                        type="button"
                        disabled={selectedOptionIdx === null || submittingAnswer}
                        onClick={handleSubmitAnswer}
                        className="cursor-pointer rounded-xl bg-amber-500 px-5 py-2 text-xs font-black uppercase text-slate-950 disabled:opacity-50"
                      >
                        {submittingAnswer ? 'Validating...' : 'Submit & Strike'}
                      </button>
                    </div>
                  </>
                ) : outcomeBanner ? (
                  <div className="text-center">
                    <div className="flex justify-center">
                      {outcomeBanner.isCorrect ? (
                        <CheckCircle2 className="h-9 w-9 text-emerald-400" />
                      ) : (
                        <XCircle className="h-9 w-9 text-rose-400" />
                      )}
                    </div>
                    <h3
                      className={cn(
                        'mt-2 text-lg font-black uppercase',
                        outcomeBanner.isCorrect ? 'text-emerald-300' : 'text-rose-300',
                      )}
                    >
                      {outcomeBanner.isCorrect
                        ? `${outcomeBanner.abilityName} Landed!`
                        : 'Attack Cancelled (0 Damage)'}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">{outcomeBanner.explanation}</p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOutcomeBanner(null);
                      }}
                      className="mt-4 w-full cursor-pointer rounded-xl bg-amber-500 py-2 text-xs font-black uppercase text-slate-950"
                    >
                      Resume Match
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Docked Result Card (Keeps 3D Arena, Fallen Fighter & Defeat VFX Unobstructed) */}
          {isFinished && resultOverlayVisible ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-2 z-40 flex justify-center px-3 sm:bottom-4">
              {resultCardCollapsed ? (
                <button
                  type="button"
                  onClick={() => setResultCardCollapsed(false)}
                  className="pointer-events-auto cursor-pointer rounded-full border-2 border-amber-400 bg-[#0D1A37]/95 px-4 py-2 text-xs font-black uppercase tracking-wider text-amber-300 shadow-2xl hover:bg-[#142752]"
                >
                  Show PvP Result ({isDraw ? 'Draw' : youWon ? 'Victory' : 'Defeat'})
                </button>
              ) : (
                <div className="pointer-events-auto w-full max-w-sm rounded-2xl border-2 border-amber-400 bg-[#0D1A37]/95 p-4 text-center shadow-2xl">
                  <div className="flex items-center justify-between gap-2 text-left">
                    <div className="flex items-center gap-2.5">
                      <Trophy className="h-7 w-7 shrink-0 text-amber-300" />
                      <div>
                        <h2 className="text-lg font-black uppercase text-amber-300">
                          {isDraw ? 'Honorable Draw!' : youWon ? 'PvP Victory!' : 'PvP Defeat'}
                        </h2>
                        <p className="text-[11px] text-slate-300">
                          vs {pvpMatch.opponent.callsign} ({pvpMatch.winReason?.toUpperCase()})
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setResultCardCollapsed(true)}
                      className="cursor-pointer rounded-lg border border-slate-600 bg-[#122146] px-2.5 py-1 text-[10px] font-bold uppercase text-slate-200 hover:border-amber-400"
                    >
                      View 3D
                    </button>
                  </div>
                  <div className="mt-3 rounded-xl border border-slate-700 bg-[#081124] p-2.5 text-sm font-black tabular-nums">
                    Rating Change:{' '}
                    <span className={pvpMatch.yourRatingDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {pvpMatch.yourRatingDelta >= 0 ? `+${pvpMatch.yourRatingDelta}` : pvpMatch.yourRatingDelta}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPvpMatch(null);
                      setQueueState('idle');
                      setOutcomeBanner(null);
                      onExitFullscreen?.();
                      void loadPvpStats();
                    }}
                    className="mt-3 w-full cursor-pointer rounded-xl bg-amber-500 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-400"
                  >
                    Return to Online Lobby
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  // Online PvP Lobby
  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-sky-500/45 bg-[#0B152C] p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-sky-300">
              <Globe className="h-4 w-4" />
              <span>Online Student vs Student Lobby</span>
            </h2>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold',
                wsStatus === 'connected'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : wsStatus === 'connecting'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-rose-500/20 text-rose-300',
              )}
            >
              {wsStatus === 'connected' ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              <span>
                {wsStatus === 'connected'
                  ? 'Connected'
                  : wsStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Offline'}
              </span>
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-slate-700 bg-[#081023] p-3">
              <div className="flex items-center gap-1 text-slate-400">
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                <span>Online Students</span>
              </div>
              <div className="mt-1 text-xl font-black text-emerald-300 tabular-nums">
                {onlineCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-700 bg-[#081023] p-3">
              <div className="flex items-center gap-1 text-slate-400">
                <Swords className="h-3.5 w-3.5 text-amber-400" />
                <span>Searching Queue</span>
              </div>
              <div className="mt-1 text-xl font-black text-amber-300 tabular-nums">
                {queueCount}
              </div>
            </div>
          </div>

          <div className="mt-3 space-y-2">
            <label className="block text-[11px] font-bold uppercase text-slate-300">
              Your Battle Subject
            </label>
            <select
              value={chosenSubject}
              onChange={(e) => onChangeSubject(e.target.value)}
              disabled={queueState === 'waiting'}
              className="w-full rounded-xl border border-slate-700 bg-[#081023] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-sky-400 focus:outline-none disabled:opacity-60"
            >
              <option value="">-- Select Study Subject --</option>
              {subjectChoices.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Easy', 'Medium', 'Hard'] as ArenaQuestionDifficulty[]).map((diff) => (
                <button
                  key={diff}
                  type="button"
                  disabled={queueState === 'waiting'}
                  onClick={() => onChangeDifficulty(diff)}
                  className={cn(
                    'cursor-pointer rounded-xl border py-1.5 text-xs font-bold disabled:opacity-60',
                    questionDifficulty === diff
                      ? 'border-sky-400 bg-sky-500 text-slate-950'
                      : 'border-slate-700 bg-[#081023] text-slate-300',
                  )}
                >
                  {diff}
                </button>
              ))}
            </div>
          </div>

          {wsError ? (
            <p className="mt-3 rounded-lg border border-rose-500/50 bg-rose-950/80 px-3 py-1.5 text-xs font-semibold text-rose-200">
              {wsError}
            </p>
          ) : null}

          <div className="mt-4">
            {queueState === 'waiting' ? (
              <div className="space-y-2 rounded-xl border border-amber-400/60 bg-[#1B1206] p-3 text-center">
                <div className="flex items-center justify-center gap-2 text-sm font-black text-amber-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Waiting for Real Opponent... ({waitSec}s)</span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Bot_ brain never substitutes AI bots into online multiplayer. You will be paired as soon as another verified student joins.
                </p>
                <button
                  type="button"
                  onClick={handleCancelMatch}
                  className="w-full cursor-pointer rounded-xl border border-rose-400/70 bg-rose-950 py-2 text-xs font-bold text-rose-200 hover:bg-rose-900"
                >
                  Cancel Matchmaking
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={wsStatus !== 'connected' || !chosenSubject.trim() || !selectedHeroUnlocked}
                onClick={handleFindMatch}
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-sky-300/60 bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-3 text-sm font-black uppercase tracking-wider text-white shadow-xl transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Swords className="h-4 w-4" />
                <span>Find Real Opponent</span>
              </button>
            )}
          </div>

          <ul className="mt-3 space-y-1 text-[11px] text-slate-400">
            <li>• Authenticated students only — zero bots, zero fake counts.</li>
            <li>• Safe public callsigns only — no emails, chat, voice, or fees.</li>
            <li>• 200 HP each · Normal 20/30/40 HP · Super 50 HP (question-gated).</li>
          </ul>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4 lg:col-span-7">
        <h3 className="text-sm font-black uppercase tracking-wider text-amber-300">
          Choose Your PvP Champion (200 HP)
        </h3>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
          {CHARACTER_ROSTER.map((hero) => {
            const unlocked = Boolean(heroStatesById[hero.id]?.unlocked);
            const selected = chosenHeroId === hero.id;
            return (
              <button
                key={hero.id}
                type="button"
                disabled={queueState === 'waiting'}
                onClick={() => onSelectHero(hero.id)}
                className={cn(
                  'cursor-pointer rounded-xl border p-2 text-left transition disabled:opacity-60',
                  selected
                    ? 'border-sky-400 bg-[#1B2D59]'
                    : unlocked
                      ? 'border-slate-700 bg-[#081023] hover:border-slate-500'
                      : 'border-slate-800 bg-[#070D1D] opacity-55',
                )}
              >
                <img
                  src={hero.frontImage}
                  alt={hero.name}
                  className="mx-auto h-10 w-10 rounded-full border border-amber-400/50 object-cover object-top"
                />
                <div className="mt-1 truncate text-center text-[11px] font-extrabold text-slate-100">
                  {hero.name}
                </div>
                <div className="text-center text-[9px] text-slate-400">
                  {unlocked ? `Stg ${heroStatesById[hero.id]?.stage ?? 1}` : 'Locked'}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
