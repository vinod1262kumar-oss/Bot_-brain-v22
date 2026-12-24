import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {doc, serverTimestamp, setDoc} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronRight,
  Coins,
  Compass,
  Crown,
  Eye,
  FileText,
  Flame,
  History,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Sword,
  Swords,
  Trophy,
  Upload,
  Video,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  Arena3DViewport,
  type Arena3DViewportHandle,
  type MiniMapNormalizedCoords,
  type MotionCamStatus,
} from '@/src/components/Arena3DViewport';
import {HeroStage3D} from '@/src/components/HeroStage3D';
import {
  CHARACTER_BY_ID,
  CHARACTER_ROSTER,
  FUTURE_CHARACTER_SLOTS,
  HERO_HP_INVARIANT,
  RARITY_STYLE,
} from '@/src/lib/characters';
import {db, getFriendlyFirestoreMessage, getIdToken} from '@/src/lib/firebase';
import {ARENA_MODE_CONFIG, ARENA_RANK_TABLE, SHOP_ITEM_BY_ID} from '@/src/lib/phase3Catalog';
import type {
  ArenaAbilitySlot,
  ArenaCameraPreset,
  ArenaChallengeOutcome,
  ArenaGameMode,
  ArenaMatchPublic,
  ArenaQuestionDifficulty,
  ArenaStateResponse,
  CharactersResponse,
  StudyMaterialRecord,
  UserProfile,
} from '@/src/lib/types';
import {cn, mergeSubjectOptions, VALIDATION_LIMITS} from '@/src/lib/utils';

interface ArenaPageProps {
  profile: UserProfile;
  materials: StudyMaterialRecord[];
  preferredSubjects: string[];
  onBack: () => void;
  onOpenCollection: () => void;
  onOpenEvolution: () => void;
  onOpenRoyale: () => void;
  onOpenShop: () => void;
  onCoinsUpdated: (coins: number) => void;
  onRefreshData: () => Promise<void>;
}

type ArenaTab = 'battle' | 'leaderboard' | 'history';

const CAMERA_PRESET_BUTTONS: Array<{id: ArenaCameraPreset; label: string}> = [
  {id: 'chase', label: '3rd Person'},
  {id: 'firstPerson', label: '1st Person'},
  {id: 'front', label: 'Front'},
  {id: 'top', label: 'Top'},
  {id: 'side', label: 'Side'},
  {id: 'entrance', label: 'Entrance'},
  {id: 'ground', label: 'Ground'},
];

const ARENA_MODE_LIST: ArenaGameMode[] = ['practice', 'ranked', 'training', 'challenge'];
const QUESTION_DIFFICULTIES: ArenaQuestionDifficulty[] = ['Easy', 'Medium', 'Hard'];

function playArenaTone(kind: 'hit' | 'miss' | 'victory' | 'super' | 'jump', muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === 'hit') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(590, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else if (kind === 'jump') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(460, now + 0.12);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === 'super') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.24);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (kind === 'miss') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.18);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.21);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.11);
      osc.frequency.setValueAtTime(783.99, now + 0.22);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.start(now);
      osc.stop(now + 0.44);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Web Audio feedback is optional
  }
}

export function ArenaPage({
  profile,
  materials,
  preferredSubjects,
  onBack,
  onOpenCollection,
  onOpenEvolution,
  onOpenRoyale,
  onOpenShop,
  onCoinsUpdated,
  onRefreshData,
}: ArenaPageProps) {
  const viewportRef = useRef<Arena3DViewportHandle | null>(null);
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);
  const joystickKnobRef = useRef<HTMLDivElement | null>(null);
  const joystickPointerIdRef = useRef<number | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [arenaState, setArenaState] = useState<ArenaStateResponse | null>(null);
  const [charsData, setCharsData] = useState<CharactersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tab, setTab] = useState<ArenaTab>('battle');
  const [chosenMode, setChosenMode] = useState<ArenaGameMode>('practice');
  const [chosenHeroId, setChosenHeroId] = useState<string>('bhima');
  const [chosenOpponentId, setChosenOpponentId] = useState<string>('ai-vedic-automaton');
  const [chosenSubject, setChosenSubject] = useState<string>(preferredSubjects[0] || '');
  const [questionDifficulty, setQuestionDifficulty] = useState<ArenaQuestionDifficulty>('Medium');
  const [chosenMaterialId, setChosenMaterialId] = useState<string>('');

  const [uploadingNote, setUploadingNote] = useState(false);
  const [uploadNoteError, setUploadNoteError] = useState<string | null>(null);
  const [uploadNoteSuccess, setUploadNoteSuccess] = useState<string | null>(null);

  const [startingBattle, setStartingBattle] = useState(false);
  const [castingSlotId, setCastingSlotId] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<ArenaMatchPublic | null>(null);
  const [cameraPreset, setCameraPreset] = useState<ArenaCameraPreset>('front');
  const [motionStatus, setMotionStatus] = useState<MotionCamStatus>('disabled');
  const [distanceMeters, setDistanceMeters] = useState<number>(5.6);
  const [miniMapCoords, setMiniMapCoords] = useState<MiniMapNormalizedCoords>({
    hx: -0.32,
    hz: 0.08,
    ox: 0.32,
    oz: -0.08,
  });
  const [localTimeLeftSec, setLocalTimeLeftSec] = useState<number>(120);
  const [clockMs, setClockMs] = useState<number>(() => Date.now());
  const [matchSyncedAtMs, setMatchSyncedAtMs] = useState<number>(() => Date.now());
  const [blockingUi, setBlockingUi] = useState(false);
  const [localPaused, setLocalPaused] = useState(false);
  const [cameraDrawerOpen, setCameraDrawerOpen] = useState(false);
  const [logDrawerOpen, setLogDrawerOpen] = useState(false);
  const [show3DShowcaseInLobby, setShow3DShowcaseInLobby] = useState(false);
  const [immersiveBattle, setImmersiveBattle] = useState(false);
  const [rotateHintDismissed, setRotateHintDismissed] = useState(false);

  const [requestingChallenge, setRequestingChallenge] = useState(false);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [challengeOutcome, setChallengeOutcome] = useState<ArenaChallengeOutcome | null>(null);
  const [pendingSubjectPromptSlot, setPendingSubjectPromptSlot] = useState<string | null>(null);
  const [inMatchSubjectPick, setInMatchSubjectPick] = useState<string>(preferredSubjects[0] || '');
  const [superToast, setSuperToast] = useState<{title: string; detail: string} | null>(null);

  const [callsignInput, setCallsignInput] = useState('');
  const [savingCallsign, setSavingCallsign] = useState(false);
  const [callsignNotice, setCallsignNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const aiBusyRef = useRef(false);
  const timeoutSubmittedRef = useRef<string | null>(null);
  const battleStartLockRef = useRef(false);
  const castingLockRef = useRef(false);
  const challengeReqLockRef = useRef(false);
  const answerSubmitLockRef = useRef(false);
  const superToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (superToastTimerRef.current !== null) {
        window.clearTimeout(superToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'active') {
      setImmersiveBattle(false);
    }
  }, [activeMatch]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setImmersiveBattle(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const isOverlayOpen = Boolean(
      (activeMatch && activeMatch.status === 'active' && immersiveBattle) ||
        pendingSubjectPromptSlot ||
        activeMatch?.pendingChallenge ||
        challengeOutcome,
    );
    if (!isOverlayOpen) return;
    const shell = document.querySelector<HTMLElement>('.arena-landscape-shell');
    if (shell && shell.scrollTop !== 0) {
      shell.scrollTop = 0;
    }
  }, [activeMatch, immersiveBattle, pendingSubjectPromptSlot, challengeOutcome]);

  const toggleFullscreenBattle = useCallback(() => {
    setImmersiveBattle((prev) => !prev);
  }, []);

  const showSuperToast = useCallback((title: string, detail: string) => {
    if (superToastTimerRef.current !== null) {
      window.clearTimeout(superToastTimerRef.current);
    }
    setSuperToast({title, detail});
    superToastTimerRef.current = window.setTimeout(() => {
      setSuperToast(null);
      superToastTimerRef.current = null;
    }, 4200);
  }, []);

  const subjectChoices = useMemo(
    () =>
      Array.from(
        new Set([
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
          ...mergeSubjectOptions(preferredSubjects),
        ]),
      ),
    [preferredSubjects],
  );

  const effectivePaused = Boolean(activeMatch?.paused) || localPaused;

  const loadArena = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const [arenaRes, charsRes] = await Promise.all([
        fetch('/api/arena/state', {headers: {Authorization: `Bearer ${token}`}}),
        fetch('/api/characters', {headers: {Authorization: `Bearer ${token}`}}),
      ]);
      const arenaJson = (await arenaRes.json().catch(() => ({}))) as ArenaStateResponse & {
        error?: string;
      };
      const charsJson = (await charsRes.json().catch(() => ({}))) as CharactersResponse & {
        error?: string;
      };
      if (!arenaRes.ok) {
        setError(arenaJson.error || 'Could not load Fight Arena.');
        return;
      }
      setArenaState(arenaJson);
      onCoinsUpdated(arenaJson.coins);
      if (charsRes.ok && charsJson.heroes) {
        setCharsData(charsJson);
      }
      setChosenHeroId((prev) =>
        CHARACTER_BY_ID[prev] ? prev : arenaJson.selectedHeroId || 'bhima',
      );
      if (arenaJson.activeMatch && arenaJson.activeMatch.status === 'active') {
        setActiveMatch(arenaJson.activeMatch);
        setMatchSyncedAtMs(Date.now());
        setLocalTimeLeftSec(arenaJson.activeMatch.remainingSec);
        setCameraPreset('chase');
      }
      const selfRow = arenaJson.leaderboard.find((r) => r.isYou);
      if (selfRow) {
        setCallsignInput(selfRow.callsign);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Fight Arena.');
    } finally {
      setLoading(false);
    }
  }, [onCoinsUpdated]);

  useEffect(() => {
    void loadArena();
  }, [loadArena]);

  // Countdown + Cooldown Ticker (halts cleanly while paused or answering challenge)
  useEffect(() => {
    if (!activeMatch || activeMatch.status !== 'active') return;
    setMatchSyncedAtMs(Date.now());
    setLocalTimeLeftSec(activeMatch.remainingSec);
    const interval = window.setInterval(() => {
      setClockMs(Date.now());
      if (!effectivePaused) {
        setLocalTimeLeftSec((prev) => Math.max(0, prev - 0.1));
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [activeMatch, effectivePaused]);

  // Auto-finalize match when countdown timer reaches 0
  useEffect(() => {
    if (
      !activeMatch ||
      activeMatch.status !== 'active' ||
      effectivePaused ||
      localTimeLeftSec > 0.05 ||
      timeoutSubmittedRef.current === activeMatch.matchId
    ) {
      return;
    }
    timeoutSubmittedRef.current = activeMatch.matchId;
    void (async () => {
      try {
        const token = await getIdToken();
        const res = await fetch('/api/arena/finish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({matchId: activeMatch.matchId, reason: 'timeout'}),
        });
        const data = (await res.json().catch(() => ({}))) as {
          match?: ArenaMatchPublic;
          arenaState?: ArenaStateResponse;
        };
        if (res.ok && data.match) {
          setActiveMatch(data.match);
          if (data.arenaState) {
            setArenaState(data.arenaState);
            onCoinsUpdated(data.arenaState.coins);
          }
          if (data.match.status === 'victory') playArenaTone('victory', muted);
        }
      } catch {
        // Ignore transient finish race
      }
    })();
  }, [activeMatch, effectivePaused, localTimeLeftSec, muted, onCoinsUpdated]);

  const handleDistanceAndMap = useCallback((dist: number, coords?: MiniMapNormalizedCoords) => {
    setDistanceMeters(dist);
    if (coords) {
      setMiniMapCoords(coords);
    }
  }, []);

  const handleUploadPrivateNote = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadNoteError(null);
    setUploadNoteSuccess(null);

    if (file.size === 0) {
      setUploadNoteError('The selected file is empty.');
      return;
    }
    if (file.size > VALIDATION_LIMITS.maxUploadBytes) {
      setUploadNoteError('File must be under 5 MB.');
      return;
    }
    const lower = file.name.toLowerCase();
    const okExt =
      lower.endsWith('.pdf') ||
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp') ||
      lower.endsWith('.txt') ||
      lower.endsWith('.md');
    if (!okExt) {
      setUploadNoteError('Upload PDF, PNG, JPG, WEBP, TXT, or MD notes.');
      return;
    }

    setUploadingNote(true);
    try {
      const token = await getIdToken();
      const formData = new FormData();
      formData.append('file', file);
      formData.append('subject', chosenSubject || 'General');

      const uploadRes = await fetch('/api/materials/upload', {
        method: 'POST',
        headers: {Authorization: `Bearer ${token}`},
        body: formData,
      });
      const uploaded = (await uploadRes.json().catch(() => ({}))) as {
        materialId?: string;
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
        subject?: string;
        storageExt?: string;
        previewText?: string;
        error?: string;
      };
      if (!uploadRes.ok || !uploaded.materialId) {
        setUploadNoteError(uploaded.error || 'Could not upload private note.');
        return;
      }

      try {
        await setDoc(doc(db, 'users', profile.uid, 'materials', uploaded.materialId), {
          ownerId: profile.uid,
          fileName: (uploaded.fileName || file.name).slice(0, 200),
          mimeType: (uploaded.mimeType || file.type || 'application/octet-stream').slice(0, 100),
          sizeBytes: uploaded.sizeBytes || file.size,
          subject: (uploaded.subject || chosenSubject || 'General').slice(0, 60),
          storageExt: (uploaded.storageExt || '').slice(0, 12),
          previewText: (uploaded.previewText || '').slice(0, 4000),
          status: 'ready',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (fsErr) {
        setUploadNoteError(getFriendlyFirestoreMessage(fsErr));
        return;
      }

      setChosenMaterialId(uploaded.materialId);
      setUploadNoteSuccess(`Private note "${uploaded.fileName || file.name}" attached!`);
      await onRefreshData();
    } catch (err) {
      setUploadNoteError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingNote(false);
    }
  };

  const handleStartBattle = async () => {
    if (battleStartLockRef.current || startingBattle) return;
    const cleanedSubject = chosenSubject.trim();
    if (!cleanedSubject) {
      setError('Please select a study subject before entering Fight Arena.');
      return;
    }

    battleStartLockRef.current = true;
    setError(null);
    setChallengeOutcome(null);
    setPendingSubjectPromptSlot(null);
    setSelectedOptionIdx(null);
    setLocalPaused(false);
    setCameraDrawerOpen(false);
    setLogDrawerOpen(false);
    setShow3DShowcaseInLobby(false);
    setSuperToast(null);
    timeoutSubmittedRef.current = null;
    setStartingBattle(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/arena/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          heroId: chosenHeroId,
          opponentId: chosenOpponentId,
          mode: chosenMode,
          subject: cleanedSubject,
          questionDifficulty,
          classLevel: profile.classLevel || '',
          materialId: chosenMaterialId || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        match?: ArenaMatchPublic;
        arenaState?: ArenaStateResponse;
        error?: string;
      };
      if (!res.ok || !data.match) {
        setError(data.error || 'Could not start Arena battle.');
        return;
      }
      setActiveMatch(data.match);
      setMatchSyncedAtMs(Date.now());
      setLocalTimeLeftSec(data.match.remainingSec);
      setCameraPreset('intro');
      if (data.arenaState) {
        setArenaState(data.arenaState);
        onCoinsUpdated(data.arenaState.coins);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error starting Arena.');
    } finally {
      battleStartLockRef.current = false;
      setStartingBattle(false);
    }
  };

  const executeAbilityCast = async (
    matchSnapshot: ArenaMatchPublic,
    slotId: string,
  ): Promise<{ok: boolean; hit?: boolean; damageDealt?: number}> => {
    if (castingLockRef.current) return {ok: false};
    if (matchSnapshot.status !== 'active' || matchSnapshot.paused || localPaused) {
      return {ok: false};
    }
    const slot = matchSnapshot.abilities.find((s) => s.slotId === slotId);
    if (!slot || !slot.unlocked) return {ok: false};

    const currentDist = viewportRef.current?.getDistance() ?? distanceMeters;
    castingLockRef.current = true;
    setCastingSlotId(slot.slotId);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/arena/cast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          matchId: matchSnapshot.matchId,
          slotId: slot.slotId,
          distanceMeters: currentDist,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        hit?: boolean;
        damageDealt?: number;
        match?: ArenaMatchPublic;
        arenaState?: ArenaStateResponse;
        error?: string;
      };
      if (!res.ok || !data.match) {
        setError(data.error || 'Could not unleash ability.');
        return {ok: false};
      }

      const isSuper = slot.tier !== 'basic' && slot.tier !== 'advanced';
      const playerAnim =
        matchSnapshot.heroId === 'bhima'
          ? slot.tier === 'basic'
            ? 'attack_basic'
            : slot.tier === 'advanced'
              ? 'attack_super'
              : slot.tier === 'rare'
                ? 'superpower_1'
                : 'superpower_2'
          : isSuper
            ? 'attack_super'
            : 'attack_basic';
      viewportRef.current?.triggerPlayerAnim(
        playerAnim,
        slot.vfxKind,
        isSuper ? '#D97706' : '#38BDF8',
      );
      if (data.hit) {
        viewportRef.current?.triggerOpponentAnim('hit');
        playArenaTone(isSuper ? 'super' : 'hit', muted);
      } else {
        playArenaTone('miss', muted);
      }

      setActiveMatch(data.match);
      setClockMs(Date.now());
      if (data.arenaState) {
        setArenaState(data.arenaState);
        onCoinsUpdated(data.arenaState.coins);
      }
      if (data.match.status === 'victory') {
        playArenaTone('victory', muted);
      }
      return {ok: true, hit: Boolean(data.hit), damageDealt: data.damageDealt ?? 0};
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ability strike failed.');
      return {ok: false};
    } finally {
      castingLockRef.current = false;
      setCastingSlotId(null);
    }
  };

  const handleCastAbility = async (slot: ArenaAbilitySlot) => {
    if (
      !activeMatch ||
      activeMatch.status !== 'active' ||
      effectivePaused ||
      castingLockRef.current ||
      challengeReqLockRef.current
    ) {
      return;
    }

    if (!slot.unlocked) {
      await handleRequestChallenge(slot.slotId);
      return;
    }

    await executeAbilityCast(activeMatch, slot.slotId);
  };

  const handleAiAttackWindow = useCallback(
    async (_dist: number, playerDefending: boolean) => {
      if (!activeMatch || activeMatch.status !== 'active' || effectivePaused || aiBusyRef.current) {
        return;
      }
      aiBusyRef.current = true;
      try {
        const token = await getIdToken();
        const res = await fetch('/api/arena/ai-tick', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            matchId: activeMatch.matchId,
            blocking: playerDefending,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          struck?: boolean;
          match?: ArenaMatchPublic;
          arenaState?: ArenaStateResponse;
        };
        if (res.ok && data.match) {
          if (data.struck) {
            viewportRef.current?.triggerOpponentAnim('attack_basic', 'flame', '#F97316');
            if (!playerDefending) {
              viewportRef.current?.triggerPlayerAnim('hit');
              viewportRef.current?.triggerScreenShake(0.2);
            }
          }
          setActiveMatch(data.match);
          if (data.arenaState) {
            setArenaState(data.arenaState);
            onCoinsUpdated(data.arenaState.coins);
          }
        }
      } catch {
        // Ignore transient AI tick hiccup
      } finally {
        aiBusyRef.current = false;
      }
    },
    [activeMatch, effectivePaused, onCoinsUpdated],
  );

  const handleRequestChallenge = async (
    slotId: 'rare' | 'epic' | 'ultimate' | string,
    overrideSubject?: string,
  ) => {
    if (
      !activeMatch ||
      activeMatch.status !== 'active' ||
      challengeReqLockRef.current ||
      requestingChallenge ||
      castingLockRef.current
    ) {
      return;
    }

    const effectiveSubj = (overrideSubject || activeMatch.subject || '').trim();
    if (!effectiveSubj || effectiveSubj.toLowerCase() === 'select subject') {
      setPendingSubjectPromptSlot(slotId);
      return;
    }

    challengeReqLockRef.current = true;
    setError(null);
    setChallengeOutcome(null);
    setPendingSubjectPromptSlot(null);
    setSelectedOptionIdx(null);
    setRequestingChallenge(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/arena/challenge/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          matchId: activeMatch.matchId,
          slotId,
          subject: effectiveSubj,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        match?: ArenaMatchPublic;
        error?: string;
      };
      if (!res.ok || !data.match) {
        setError(data.error || 'Could not load Superpower challenge question.');
        return;
      }
      setActiveMatch(data.match);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch challenge.');
    } finally {
      challengeReqLockRef.current = false;
      setRequestingChallenge(false);
    }
  };

  const handleSubmitChallengeAnswer = async () => {
    if (
      !activeMatch ||
      !activeMatch.pendingChallenge ||
      selectedOptionIdx === null ||
      answerSubmitLockRef.current ||
      submittingAnswer
    ) {
      return;
    }
    answerSubmitLockRef.current = true;
    setSubmittingAnswer(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/arena/challenge/answer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          matchId: activeMatch.matchId,
          challengeId: activeMatch.pendingChallenge.challengeId,
          selectedIndex: selectedOptionIdx,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        outcome?: ArenaChallengeOutcome;
        match?: ArenaMatchPublic;
        arenaState?: ArenaStateResponse;
        error?: string;
      };
      if (!res.ok || !data.match || !data.outcome) {
        setError(data.error || 'Could not grade your answer.');
        return;
      }

      setActiveMatch(data.match);
      setClockMs(Date.now());
      if (data.arenaState) {
        setArenaState(data.arenaState);
        onCoinsUpdated(data.arenaState.coins);
      }

      if (data.outcome.isCorrect) {
        // Correct answer: immediately dismiss modal, auto-unleash if within strike range (without wasting limited uses out of range), and show explanation banner
        setChallengeOutcome(null);
        setSelectedOptionIdx(null);
        const unlockedSlot = data.match.abilities.find(
          (s) => s.slotId === data.outcome!.slotId,
        );
        const currentDist = viewportRef.current?.getDistance() ?? distanceMeters;
        const canAutoCast =
          unlockedSlot && currentDist <= unlockedSlot.rangeMeters + 1.5;

        if (canAutoCast) {
          const castRes = await executeAbilityCast(data.match, data.outcome.slotId);
          if (castRes.ok && castRes.hit) {
            showSuperToast(
              `${data.outcome.abilityName} Unleashed! (-${castRes.damageDealt ?? 0} HP · +${data.outcome.arenaXpEarned} XP)`,
              data.outcome.explanation,
            );
          } else {
            showSuperToast(
              `${data.outcome.abilityName} Unlocked! (+${data.outcome.arenaXpEarned} XP)`,
              data.outcome.explanation,
            );
          }
        } else {
          playArenaTone('super', muted);
          showSuperToast(
            `${data.outcome.abilityName} Unlocked! (+${data.outcome.arenaXpEarned} XP)`,
            `${data.outcome.explanation} Move within ${unlockedSlot?.rangeMeters ?? 10.5}m and tap ${data.outcome.abilityName} to strike!`,
          );
        }
      } else {
        // Incorrect answer: keep Super Power locked and show feedback/explanation without activating power
        setChallengeOutcome(data.outcome);
        playArenaTone('miss', muted);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not evaluate challenge.');
    } finally {
      answerSubmitLockRef.current = false;
      setSubmittingAnswer(false);
    }
  };

  const handleDismissChallenge = async () => {
    if (!activeMatch) return;
    setChallengeOutcome(null);
    if (activeMatch.pendingChallenge) {
      try {
        const token = await getIdToken();
        const res = await fetch('/api/arena/challenge/dismiss', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({matchId: activeMatch.matchId}),
        });
        const data = (await res.json().catch(() => ({}))) as {match?: ArenaMatchPublic};
        if (res.ok && data.match) {
          setActiveMatch(data.match);
        }
      } catch {
        // Ignore dismiss race
      }
    }
  };

  const handleForfeitMatch = async () => {
    setLocalPaused(false);
    if (!activeMatch || activeMatch.status !== 'active') {
      setActiveMatch(null);
      return;
    }
    try {
      const token = await getIdToken();
      const res = await fetch('/api/arena/finish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({matchId: activeMatch.matchId, reason: 'forfeit'}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        match?: ArenaMatchPublic;
        arenaState?: ArenaStateResponse;
      };
      if (res.ok && data.match) {
        setActiveMatch(data.match);
        if (data.arenaState) {
          setArenaState(data.arenaState);
          onCoinsUpdated(data.arenaState.coins);
        }
      } else {
        setActiveMatch(null);
      }
    } catch {
      setActiveMatch(null);
    }
  };

  const handleSaveCallsign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCallsign) return;
    setSavingCallsign(true);
    setCallsignNotice(null);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/arena/callsign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({callsign: callsignInput}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        arenaState?: ArenaStateResponse;
        error?: string;
      };
      if (!res.ok || !data.arenaState) {
        setError(data.error || 'Could not update callsign.');
        return;
      }
      setArenaState(data.arenaState);
      setCallsignNotice('Arena callsign updated!');
    } catch {
      setError('Could not update callsign.');
    } finally {
      setSavingCallsign(false);
    }
  };

  // Multi-touch Mobile Virtual Joystick Pointer Handlers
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
          // 90deg clockwise rotation: matrix(0, 1, -1, 0, ...) -> localX = screenY, localY = -screenX
          if (vals.length >= 4 && Math.abs(vals[1] - 1) < 0.05 && Math.abs(vals[2] + 1) < 0.05) {
            const localX = dy;
            const localY = -dx;
            dx = localX;
            dy = localY;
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

  const heroStatesById = useMemo(() => {
    const map: Record<string, CharactersResponse['heroes'][number]> = {};
    (charsData?.heroes ?? []).forEach((h) => {
      map[h.id] = h;
    });
    return map;
  }, [charsData]);

  const activeHeroId = activeMatch ? activeMatch.heroId : chosenHeroId;
  const activeHeroCfg = CHARACTER_BY_ID[activeHeroId] ?? CHARACTER_ROSTER[0];
  const activeHeroState = heroStatesById[activeHeroId];
  const equippedAuraItem = arenaState?.equippedHeroAura
    ? SHOP_ITEM_BY_ID[arenaState.equippedHeroAura]
    : null;
  const activeOpponentId = activeMatch ? activeMatch.opponentId : chosenOpponentId;
  const activeOpponentCfg = useMemo(
    () => arenaState?.opponents.find((o) => o.id === activeOpponentId) ?? arenaState?.opponents[0],
    [arenaState, activeOpponentId],
  );

  const arenaRankTitle = arenaState?.arenaProgress?.title ?? 'Initiate';
  const studentLevel = charsData?.level ?? 1;
  const rankIndex = ARENA_RANK_TABLE.findIndex((r) => r.title === arenaRankTitle);
  const nextRank =
    rankIndex >= 0 && rankIndex + 1 < ARENA_RANK_TABLE.length
      ? ARENA_RANK_TABLE[rankIndex + 1]
      : null;

  const viewportMatchStatus: 'idle' | 'active' | 'victory' | 'defeat' | 'draw' = !activeMatch
    ? 'idle'
    : activeMatch.status === 'active'
      ? 'active'
      : activeMatch.status === 'victory'
        ? 'victory'
        : activeMatch.status === 'defeat'
          ? 'defeat'
          : 'draw';

  const aiIntervalByDifficulty =
    activeOpponentCfg?.difficulty === 'Master'
      ? 2100
      : activeOpponentCfg?.difficulty === 'Advanced'
        ? 2400
        : activeOpponentCfg?.difficulty === 'Intermediate'
          ? 2750
          : 3200;

  // Derived Scoreboard Values for MOBA Top Bar
  const playerScore = activeMatch
    ? activeMatch.combatLog.filter((ev) => ev.actor === 'hero' && ev.damage > 0).length +
      activeMatch.challengesSolved
    : 0;
  const opponentScore = activeMatch
    ? activeMatch.combatLog.filter((ev) => ev.actor === 'opponent' && ev.damage > 0).length
    : 0;

  const nextLockedSuperpower = useMemo(
    () => activeMatch?.abilities.find((s) => !s.unlocked) ?? null,
    [activeMatch],
  );

  const timerDisplay = activeMatch
    ? `${String(Math.floor(localTimeLeftSec / 60)).padStart(2, '0')}:${String(
        Math.floor(localTimeLeftSec % 60),
      ).padStart(2, '0')}`
    : `${String(Math.floor(ARENA_MODE_CONFIG[chosenMode].durationSec / 60)).padStart(2, '0')}:00`;

  const renderAbilityStatus = (slot: ArenaAbilitySlot) => {
    const dynamicCdMs = Math.max(
      0,
      slot.cooldownRemainingMs - Math.max(0, clockMs - matchSyncedAtMs),
    );
    const onCooldown = dynamicCdMs > 80;
    const exhausted = slot.maxUses !== null && slot.usesUsed >= slot.maxUses;
    const locked = !slot.unlocked;
    const inRange = distanceMeters <= slot.rangeMeters + 1.5;
    return {dynamicCdMs, onCooldown, exhausted, locked, inRange};
  };

  const basicSlot = activeMatch?.abilities[0] ?? null;
  const secondarySlots = activeMatch ? activeMatch.abilities.slice(1) : [];

  return (
    <div className="min-h-screen bg-[#060D1E] text-slate-100">
      {/* Sticky Top Game Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-amber-500/30 bg-[#0A142D]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-600/70 bg-[#122146] px-3 py-1.5 text-xs font-bold text-slate-100 transition hover:border-amber-400/70 hover:text-amber-300"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Dashboard</span>
            </button>
            <div>
              <div className="flex items-center gap-1.5">
                <Swords className="h-4 w-4 text-amber-400" />
                <h1 className="text-sm font-black uppercase tracking-wider text-amber-300 sm:text-base">
                  Bot_ brain Fight Arena
                </h1>
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Ancient Coliseum · MOBA 3D Combat & Study-Powered Superpowers
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-[#122146] px-2.5 py-1 text-xs font-bold text-amber-300">
              <Crown className="h-3.5 w-3.5" />
              <span>{arenaRankTitle}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-xl border border-yellow-400/40 bg-[#122146] px-2.5 py-1 text-xs font-bold text-yellow-300 tabular-nums">
              <Coins className="h-3.5 w-3.5" />
              <span>{arenaState?.coins ?? 0}</span>
            </span>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute Arena Audio' : 'Mute Arena Audio'}
              className="min-h-[36px] min-w-[36px] cursor-pointer rounded-xl border border-slate-600/70 bg-[#122146] p-1.5 text-slate-200 hover:border-amber-400/70"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <div className="hidden items-center gap-1.5 md:flex">
              <button
                type="button"
                onClick={onOpenCollection}
                className="cursor-pointer rounded-xl border border-slate-600/60 bg-[#101D3D] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-sky-400"
              >
                Heroes
              </button>
              <button
                type="button"
                onClick={onOpenEvolution}
                className="cursor-pointer rounded-xl border border-slate-600/60 bg-[#101D3D] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-purple-400"
              >
                Evolve
              </button>
              <button
                type="button"
                onClick={onOpenShop}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-600/60 bg-[#101D3D] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-amber-400"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Shop</span>
              </button>
              <button
                type="button"
                onClick={onOpenRoyale}
                className="cursor-pointer rounded-xl border border-slate-600/60 bg-[#101D3D] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-emerald-400"
              >
                Royal Vault
              </button>
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="mx-auto flex max-w-7xl items-center gap-2 border-t border-slate-800 px-3 py-2 sm:px-5">
          {(
            [
              {id: 'battle', label: '3D Coliseum Battle', icon: Swords},
              {id: 'leaderboard', label: 'Arena Leaderboard', icon: Trophy},
              {id: 'history', label: 'Battle History', icon: History},
            ] as const
          ).map(({id, label, icon: Icon}) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition',
                tab === id
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-[#101D3D] text-slate-300 hover:bg-[#172954]',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-2.5 py-3 sm:px-5 sm:py-4">
        {error ? (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-rose-500/60 bg-rose-950/90 px-4 py-2.5 text-xs font-semibold text-rose-100">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="cursor-pointer rounded px-2 py-0.5 text-rose-200 hover:bg-rose-900"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {loading && !arenaState ? (
          <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-slate-700/70 bg-[#0B152C]">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-amber-400 border-t-transparent" />
            <p className="mt-3 text-sm font-bold text-amber-200">Loading Fight Arena...</p>
          </div>
        ) : tab === 'battle' ? (
          <div className="space-y-4">
            {/* LIVE 3D COLISEUM ARENA STAGE */}
            <section
              data-arena-immersive={
                activeMatch && activeMatch.status === 'active' && immersiveBattle
                  ? 'true'
                  : 'false'
              }
              className={cn(
                'overflow-hidden bg-[#091229]',
                activeMatch && activeMatch.status === 'active' && immersiveBattle
                  ? 'fixed inset-0 z-50 flex h-full w-full flex-col rounded-none border-0'
                  : 'relative rounded-2xl border border-amber-500/45',
              )}
            >
              {/* Camera Strip only when in Lobby / Idle Preview */}
              {!activeMatch ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0D1A37] px-3 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
                      <Camera className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Coliseum Angle:</span>
                    </span>
                    {CAMERA_PRESET_BUTTONS.map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => {
                          setCameraPreset(cam.id);
                          viewportRef.current?.setCameraPreset(cam.id);
                        }}
                        className={cn(
                          'cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold transition',
                          cameraPreset === cam.id
                            ? 'border-amber-400 bg-amber-500 text-slate-950'
                            : 'border-slate-700 bg-[#101D3D] text-slate-200 hover:border-amber-400/60',
                        )}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                  <span className="rounded-lg border border-slate-700 bg-[#101D3D] px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                    Drag 360° camera · {activeHeroCfg.name} vs {activeOpponentCfg?.name ?? 'Guardian'}
                  </span>
                </div>
              ) : null}

              {/* 3D Canvas Viewport + Authentic MOBA Gameplay HUD */}
              <div
                className={cn(
                  'relative w-full',
                  activeMatch && activeMatch.status === 'active' && immersiveBattle
                    ? 'h-[100dvh] flex-1'
                    : activeMatch
                      ? 'h-[calc(100dvh-132px)] min-h-[380px] sm:h-[580px] lg:h-[640px]'
                      : 'h-[360px] sm:h-[440px] lg:h-[480px]',
                )}
              >
                {!activeMatch && show3DShowcaseInLobby ? (
                  <div className="flex h-full w-full flex-col items-center justify-center rounded-2xl border-2 border-[#C89B3C]/65 bg-[#081124] px-6 text-center">
                    <p className="text-sm font-black uppercase tracking-wider text-amber-300">
                      3D Coliseum Paused During Pedestal Inspection
                    </p>
                    <p className="mt-1.5 max-w-md text-xs text-slate-300">
                      Inspecting {activeHeroCfg.name} in the 360° Champion Pedestal below. Only one
                      WebGL renderer runs at a time to protect mobile memory.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShow3DShowcaseInLobby(false)}
                      className="mt-4 cursor-pointer rounded-xl border border-amber-400/70 bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                    >
                      Resume Coliseum Preview
                    </button>
                  </div>
                ) : (
                  <Arena3DViewport
                    ref={viewportRef}
                    matchId={activeMatch?.matchId ?? null}
                    heroId={activeHeroId}
                    heroName={activeHeroCfg.name}
                    heroStage={(activeHeroState?.stage ?? 1) as 1 | 2 | 3}
                    heroAuraHex={equippedAuraItem?.accentHex ?? null}
                    heroHp={activeMatch?.heroHp ?? HERO_HP_INVARIANT}
                    maxHp={HERO_HP_INVARIANT}
                    heroLevel={studentLevel}
                    opponentId={activeOpponentId}
                    opponentName={activeOpponentCfg?.name ?? 'AI Guardian'}
                    opponentHp={activeMatch?.opponentHp ?? HERO_HP_INVARIANT}
                    matchStatus={viewportMatchStatus}
                    paused={effectivePaused}
                    cameraPreset={cameraPreset}
                    aiAttackIntervalMs={aiIntervalByDifficulty}
                    onDistanceUpdate={handleDistanceAndMap}
                    onCameraPresetSync={setCameraPreset}
                    onAiAttackWindow={handleAiAttackWindow}
                    onMotionStatusChange={setMotionStatus}
                  />
                )}

                {/* ===================================================================== */}
                {/* MOBA GAMEPLAY HUD OVERLAY (Strict Reference Layout, Zero backdrop-blur) */}
                {/* ===================================================================== */}
                {activeMatch && activeMatch.status === 'active' ? (
                  <>
                    {/* Subtle First-Person Aim Reticle & Guard Screen Feedback */}
                    {cameraPreset === 'firstPerson' ? (
                      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                        <div className="relative h-6 w-6">
                          <span className="absolute top-1/2 left-0 h-0.5 w-2 -translate-y-1/2 rounded-full bg-amber-300/85" />
                          <span className="absolute top-1/2 right-0 h-0.5 w-2 -translate-y-1/2 rounded-full bg-amber-300/85" />
                          <span className="absolute top-0 left-1/2 h-2 w-0.5 -translate-x-1/2 rounded-full bg-amber-300/85" />
                          <span className="absolute bottom-0 left-1/2 h-2 w-0.5 -translate-x-1/2 rounded-full bg-amber-300/85" />
                          <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-sky-400/90" />
                        </div>
                      </div>
                    ) : null}
                    {cameraPreset === 'firstPerson' && blockingUi ? (
                      <div className="pointer-events-none absolute inset-0 z-10 border-4 border-sky-400/75" />
                    ) : null}

                    {/* Portrait Mobile Rotate Hint (non-blocking, dismissible) */}
                    {!rotateHintDismissed ? (
                      <div className="pointer-events-auto absolute top-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-amber-400/50 bg-[#081124]/92 px-2.5 py-1 text-[10px] font-bold text-amber-200 shadow-lg landscape:hidden sm:hidden">
                        <Smartphone className="h-3 w-3 rotate-90 text-amber-300" />
                        <span>Rotate for full landscape arena</span>
                        <button
                          type="button"
                          onClick={() => setRotateHintDismissed(true)}
                          className="ml-1 cursor-pointer text-slate-400 hover:text-white"
                          aria-label="Dismiss rotate hint"
                        >
                          ×
                        </button>
                      </div>
                    ) : null}

                    {/* 1. TOP MOBA HUD BAR: Left Player Plate | Center Score+Timer | Right Opponent + Pause */}
                    <div className="pointer-events-none absolute top-2 right-2 left-2 z-20 flex flex-wrap items-start justify-between gap-2 sm:top-3 sm:right-3 sm:left-3">
                      {/* TOP-LEFT: Bot_ brain Logo Crest + Player Circular Portrait + Lv + Green 200/200 HP */}
                      <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-amber-400/50 bg-[#081124]/92 px-2 py-1.5 shadow-xl">
                        <div className="hidden flex-col items-center border-r border-amber-400/25 pr-2 sm:flex">
                          <span className="text-[10px] font-black tracking-wide text-amber-300">
                            Bot_ brain
                          </span>
                          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[8px] font-black tracking-wider text-[#081124]">
                            FIGHT ARENA
                          </span>
                        </div>
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-sky-400 bg-[#0D1A37] sm:h-11 sm:w-11">
                          <img
                            src={activeHeroCfg.frontImage}
                            alt={activeHeroCfg.name}
                            className="h-full w-full object-cover object-top"
                          />
                        </div>
                        <div className="min-w-[105px] sm:min-w-[140px]">
                          <div className="flex items-center justify-between text-[10px] font-extrabold text-white">
                            <span className="truncate">{activeHeroCfg.name}</span>
                            <span className="ml-1 text-sky-300 tabular-nums">Lv.{studentLevel}</span>
                          </div>
                          <div className="relative mt-1 h-4 w-full overflow-hidden rounded-md border border-emerald-300/40 bg-slate-900">
                            <div
                              className="h-full bg-gradient-to-r from-emerald-500 to-lime-400 transition-all duration-200"
                              style={{
                                width: `${Math.max(
                                  0,
                                  Math.min(100, (activeMatch.heroHp / HERO_HP_INVARIANT) * 100),
                                )}%`,
                              }}
                            />
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-white drop-shadow tabular-nums">
                              {activeMatch.heroHp} / {HERO_HP_INVARIANT}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* TOP-CENTER: Score | Countdown Timer | Score */}
                      <div className="pointer-events-auto flex items-center overflow-hidden rounded-xl border border-amber-400/60 bg-[#081124]/94 shadow-xl tabular-nums">
                        <span className="bg-sky-700/80 px-2.5 py-1.5 text-xs font-black text-white sm:px-3 sm:text-sm">
                          {playerScore}
                        </span>
                        <span className="px-3 py-1.5 text-xs font-black text-amber-300 sm:px-4 sm:text-sm">
                          {timerDisplay}
                        </span>
                        <span className="bg-rose-700/80 px-2.5 py-1.5 text-xs font-black text-white sm:px-3 sm:text-sm">
                          {opponentScore}
                        </span>
                      </div>

                      {/* TOP-RIGHT: Opponent Red 200/200 HP + Coins + Pause Button */}
                      <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-rose-400/50 bg-[#081124]/92 px-2 py-1.5 shadow-xl">
                        <div className="min-w-[105px] sm:min-w-[140px]">
                          <div className="flex items-center justify-between text-[10px] font-extrabold text-white">
                            <span className="text-rose-300">AI</span>
                            <span className="truncate pl-1">{activeMatch.opponentName}</span>
                          </div>
                          <div className="relative mt-1 h-4 w-full overflow-hidden rounded-md border border-rose-400/40 bg-slate-900">
                            <div
                              className="h-full bg-gradient-to-r from-rose-600 to-orange-500 transition-all duration-200"
                              style={{
                                width: `${Math.max(
                                  0,
                                  Math.min(100, (activeMatch.opponentHp / HERO_HP_INVARIANT) * 100),
                                )}%`,
                              }}
                            />
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-white drop-shadow tabular-nums">
                              {activeMatch.opponentHp} / {HERO_HP_INVARIANT}
                            </span>
                          </div>
                        </div>
                        <span className="hidden items-center gap-1 rounded-lg border border-amber-400/40 bg-[#122146] px-2 py-1 text-[11px] font-extrabold text-amber-300 tabular-nums sm:inline-flex">
                          <Coins className="h-3.5 w-3.5" />
                          {arenaState?.coins ?? 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => setLocalPaused((p) => !p)}
                          aria-label={effectivePaused ? 'Resume Battle' : 'Pause Battle'}
                          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-amber-400/75 bg-[#122146] text-amber-200 hover:bg-[#1B2F61]"
                        >
                          {effectivePaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {/* 2. UPPER-LEFT CLUSTER: Live SVG Tactical Mini-Map + Camera Gear + Mode/Objective Box */}
                    <div className="pointer-events-none absolute top-18 left-2 z-20 flex flex-col gap-2 sm:top-20 sm:left-3">
                      <div className="flex items-start gap-2">
                        {/* Live Circular Arena Tactical Mini-Map */}
                        <div
                          className="pointer-events-auto relative h-20 w-20 overflow-hidden rounded-xl border-2 border-amber-400/60 bg-[#0A1328]/92 p-1 shadow-xl sm:h-24 sm:w-24"
                          aria-label="Live Arena Mini-Map"
                        >
                          <svg viewBox="-1.15 -1.15 2.3 2.3" className="h-full w-full">
                            {/* Sandstone platform ring */}
                            <circle
                              cx="0"
                              cy="0"
                              r="1.0"
                              fill="#2C2115"
                              stroke="#DDA93E"
                              strokeWidth="0.06"
                            />
                            <circle
                              cx="0"
                              cy="0"
                              r="0.52"
                              fill="none"
                              stroke="#A67C37"
                              strokeWidth="0.03"
                              strokeDasharray="0.1 0.08"
                            />
                            {/* Center Crest */}
                            <polygon points="0,-0.16 0.14,0.1 0,0.04 -0.14,0.1" fill="#F5C451" opacity="0.6" />
                            {/* Player Blue Dot */}
                            <circle
                              cx={miniMapCoords.hx}
                              cy={miniMapCoords.hz}
                              r="0.13"
                              fill="#38BDF8"
                              stroke="#FFFFFF"
                              strokeWidth="0.04"
                            />
                            {/* Opponent Crimson Dot */}
                            <circle
                              cx={miniMapCoords.ox}
                              cy={miniMapCoords.oz}
                              r="0.13"
                              fill="#F43F5E"
                              stroke="#FFFFFF"
                              strokeWidth="0.04"
                            />
                          </svg>
                          <span className="pointer-events-none absolute right-1 bottom-0.5 text-[8px] font-bold text-amber-200 tabular-nums">
                            {distanceMeters.toFixed(1)}m
                          </span>
                        </div>

                        {/* Settings Gear + Perspective Switch (3rd / 1st) + Phone Motion + Fullscreen */}
                        <div className="pointer-events-auto flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                viewportRef.current?.toggleBattlePerspective();
                              }}
                              aria-label="Switch Camera Perspective"
                              title={
                                cameraPreset === 'firstPerson'
                                  ? 'Switch to Third-Person Camera'
                                  : 'Switch to First-Person Camera'
                              }
                              className={cn(
                                'flex h-10 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[10px] font-extrabold shadow-lg transition',
                                cameraPreset === 'firstPerson'
                                  ? 'border-sky-300 bg-sky-500/92 text-slate-950'
                                  : 'border-amber-400/75 bg-[#081124]/92 text-amber-200 hover:bg-[#14234A]',
                              )}
                            >
                              {cameraPreset === 'firstPerson' ? (
                                <Eye className="h-3.5 w-3.5" />
                              ) : (
                                <Video className="h-3.5 w-3.5" />
                              )}
                              <span>{cameraPreset === 'firstPerson' ? '1st View' : '3rd View'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={toggleFullscreenBattle}
                              aria-label={immersiveBattle ? 'Exit Fullscreen Arena' : 'Enter Fullscreen Arena'}
                              title={immersiveBattle ? 'Exit Fullscreen' : 'Fullscreen Landscape'}
                              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-slate-500/80 bg-[#081124]/92 text-slate-100 shadow-lg hover:border-amber-400"
                            >
                              {immersiveBattle ? (
                                <Minimize2 className="h-4 w-4" />
                              ) : (
                                <Maximize2 className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setCameraDrawerOpen((o) => !o)}
                              aria-label="Camera View Options"
                              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-amber-400/60 bg-[#081124]/92 text-amber-300 shadow-lg hover:bg-[#14234A]"
                            >
                              <Settings className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (motionStatus === 'active' || motionStatus === 'probing') {
                                  viewportRef.current?.disableMotionCamera();
                                } else {
                                  void viewportRef.current?.enableMotionCamera();
                                }
                              }}
                              aria-label="Toggle Phone Motion Camera"
                              title={
                                motionStatus === 'active'
                                  ? 'Motion Cam Active (Tap to Disable)'
                                  : motionStatus === 'probing'
                                    ? 'Checking phone gyroscope sensor...'
                                    : motionStatus === 'unavailable'
                                      ? 'Gyroscope unavailable — drag screen to orbit'
                                      : 'Enable Phone Motion Camera'
                              }
                              className={cn(
                                'flex h-10 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[10px] font-extrabold shadow-lg transition',
                                motionStatus === 'active'
                                  ? 'border-emerald-400 bg-emerald-500/90 text-slate-950'
                                  : motionStatus === 'probing'
                                    ? 'border-amber-400/70 bg-[#14234A]/95 text-amber-200'
                                    : 'border-slate-600/80 bg-[#081124]/92 text-slate-200 hover:border-amber-400/70',
                              )}
                            >
                              <Compass className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">
                                {motionStatus === 'active'
                                  ? 'Motion ON'
                                  : motionStatus === 'probing'
                                    ? 'Calibrating...'
                                    : motionStatus === 'needs-permission'
                                      ? 'Enable Motion'
                                      : motionStatus === 'unavailable' || motionStatus === 'denied'
                                        ? 'Touch Orbit'
                                        : 'Motion OFF'}
                              </span>
                            </button>
                            {motionStatus === 'active' ? (
                              <button
                                type="button"
                                onClick={() => viewportRef.current?.recalibrateMotionCamera()}
                                aria-label="Recalibrate Neutral Phone Angle"
                                title="Recalibrate Neutral Phone Angle"
                                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-sky-400/70 bg-[#081124]/92 text-sky-200 shadow-lg hover:bg-[#14234A]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
                          {cameraDrawerOpen ? (
                            <div className="flex flex-col gap-1 rounded-xl border border-amber-400/50 bg-[#081124]/96 p-2 shadow-xl">
                              {CAMERA_PRESET_BUTTONS.map((cam) => (
                                <button
                                  key={cam.id}
                                  type="button"
                                  onClick={() => {
                                    setCameraPreset(cam.id);
                                    viewportRef.current?.setCameraPreset(cam.id);
                                    setCameraDrawerOpen(false);
                                  }}
                                  className={cn(
                                    'cursor-pointer rounded-md px-2 py-1 text-left text-[10px] font-bold',
                                    cameraPreset === cam.id
                                      ? 'bg-amber-400 text-[#081124]'
                                      : 'text-slate-200 hover:bg-[#14234A]',
                                  )}
                                >
                                  {cam.label}
                                </button>
                              ))}
                              <div className="mt-1 border-t border-slate-700 pt-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    viewportRef.current?.resetChaseCamera();
                                    setCameraPreset('chase');
                                    setCameraDrawerOpen(false);
                                  }}
                                  className="w-full cursor-pointer rounded-md bg-[#122146] px-2 py-1 text-left text-[10px] font-bold text-sky-200 hover:bg-[#1B2F61]"
                                >
                                  Re-Center Behind Hero
                                </button>
                                <p className="mt-1 px-1 text-[9px] text-slate-400">
                                  {motionStatus === 'active'
                                    ? 'Tilt/turn phone or drag arena to orbit.'
                                    : 'Drag 3D arena to orbit camera.'}
                                </p>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Battle Mode & Objective Card */}
                      <div className="hidden max-w-[215px] rounded-xl border border-amber-400/40 bg-[#081124]/90 px-2.5 py-2 text-[10px] shadow-lg sm:block">
                        <div className="flex items-center gap-1.5 font-extrabold text-amber-200">
                          <Swords className="h-3.5 w-3.5 text-amber-400" />
                          <span>Mode: {ARENA_MODE_CONFIG[activeMatch.mode].label}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-200">
                          <Trophy className="h-3.5 w-3.5 text-yellow-400" />
                          <span>Defeat {activeMatch.opponentName} to win!</span>
                        </div>
                      </div>
                    </div>

                    {/* 3. UPPER-RIGHT ALERT BANNER: "! Answer the question to unlock Superpower!" */}
                    {nextLockedSuperpower ? (
                      <button
                        type="button"
                        onClick={() => void handleRequestChallenge(nextLockedSuperpower.slotId)}
                        disabled={requestingChallenge}
                        className="absolute top-20 right-2 z-20 flex max-w-[210px] cursor-pointer items-center gap-2 rounded-xl border-2 border-amber-400 bg-[#1B1308]/95 px-2.5 py-2 text-left shadow-xl transition hover:border-yellow-300 sm:top-22 sm:right-3 sm:max-w-[260px]"
                      >
                        <AlertCircle className="h-5 w-5 shrink-0 text-amber-400" />
                        <div className="text-[10px] leading-tight font-bold text-amber-100 sm:text-[11px]">
                          Answer the question to unlock{' '}
                          <span className="text-amber-300">{nextLockedSuperpower.name}</span>!
                        </div>
                      </button>
                    ) : null}

                    {/* 4. BOTTOM-LEFT: Virtual Directional Movement Joystick + Log/Guard */}
                    <div className="absolute bottom-3 left-2.5 z-20 flex items-end gap-2 sm:left-3 sm:gap-3">
                      <button
                        type="button"
                        onClick={() => setLogDrawerOpen((o) => !o)}
                        aria-label="Toggle Combat Log"
                        className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-slate-500/70 bg-[#081124]/92 text-slate-200 shadow-lg hover:border-amber-400"
                      >
                        <MessageSquare className="h-4 w-4" />
                      </button>

                      <div
                        ref={joystickBaseRef}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          joystickPointerIdRef.current = e.pointerId;
                          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                          updateJoystickFromPointer(e.clientX, e.clientY);
                        }}
                        onPointerMove={(e) => {
                          if (joystickPointerIdRef.current !== e.pointerId) return;
                          updateJoystickFromPointer(e.clientX, e.clientY);
                        }}
                        onPointerUp={(e) => {
                          if (joystickPointerIdRef.current === e.pointerId) {
                            resetJoystick();
                          }
                        }}
                        onPointerCancel={resetJoystick}
                        className="relative flex h-24 w-24 touch-none select-none items-center justify-center rounded-full border-2 border-sky-300/70 bg-[#081124]/88 shadow-2xl sm:h-28 sm:w-28"
                        aria-label="Movement Joystick"
                      >
                        {/* N/E/S/W Reference Direction Ticks */}
                        <span className="pointer-events-none absolute top-1 text-[9px] font-black text-sky-200/70">▲</span>
                        <span className="pointer-events-none absolute bottom-1 text-[9px] font-black text-sky-200/70">▼</span>
                        <span className="pointer-events-none absolute left-1.5 text-[9px] font-black text-sky-200/70">◀</span>
                        <span className="pointer-events-none absolute right-1.5 text-[9px] font-black text-sky-200/70">▶</span>
                        <div className="pointer-events-none h-10 w-10 rounded-full border border-sky-400/40" />
                        <div
                          ref={joystickKnobRef}
                          className="pointer-events-none absolute h-10 w-10 rounded-full border-2 border-sky-200 bg-sky-500/85 shadow-lg"
                        />
                      </div>

                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          setBlockingUi(true);
                          viewportRef.current?.setManualDefending(true);
                        }}
                        onPointerUp={() => {
                          setBlockingUi(false);
                          viewportRef.current?.setManualDefending(false);
                        }}
                        onPointerLeave={() => {
                          setBlockingUi(false);
                          viewportRef.current?.setManualDefending(false);
                        }}
                        onPointerCancel={() => {
                          setBlockingUi(false);
                          viewportRef.current?.setManualDefending(false);
                        }}
                        className={cn(
                          'flex h-12 min-w-[48px] touch-none select-none flex-col items-center justify-center rounded-full border-2 px-2 text-[9px] font-black shadow-lg transition',
                          blockingUi
                            ? 'border-sky-300 bg-sky-500 text-slate-950'
                            : 'border-sky-400/70 bg-[#081124]/92 text-sky-200 hover:border-sky-300',
                        )}
                      >
                        <Shield className="h-4 w-4" />
                        <span>GUARD</span>
                      </button>
                    </div>

                    {/* Non-blocking Superpower Activation & Explanation Banner */}
                    {superToast ? (
                      <div className="pointer-events-none absolute right-3 bottom-24 left-3 z-20 flex justify-center sm:bottom-20">
                        <div className="pointer-events-auto max-w-md rounded-xl border-2 border-amber-400 bg-[#081124]/96 px-3.5 py-2 text-center shadow-2xl">
                          <div className="text-xs font-black text-amber-300">{superToast.title}</div>
                          <div className="mt-0.5 text-[11px] leading-snug text-slate-200">
                            {superToast.detail}
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {/* 5. BOTTOM-CENTER: "Unlock Superpower" Button */}
                    <div className="pointer-events-none absolute right-0 bottom-3 left-0 z-10 hidden justify-center md:flex">
                      <button
                        type="button"
                        onClick={() => {
                          if (nextLockedSuperpower) {
                            void handleRequestChallenge(nextLockedSuperpower.slotId);
                          } else {
                            setLocalPaused(true);
                          }
                        }}
                        className="pointer-events-auto inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border-2 border-amber-400/75 bg-[#121629]/95 px-4 py-2 text-xs font-extrabold text-amber-100 shadow-2xl hover:border-amber-300"
                      >
                        <BookOpen className="h-4 w-4 text-amber-300" />
                        <span>
                          {nextLockedSuperpower
                            ? `Unlock Superpower (${activeMatch.subject} · ${activeMatch.questionDifficulty})`
                            : `${activeMatch.subject} Superpowers Unlocked`}
                        </span>
                        <ChevronRight className="h-4 w-4 text-amber-300" />
                      </button>
                    </div>

                    {/* 6. BOTTOM-RIGHT MOBA ACTION ARC: Superpower Unlock Orb + 4 Abilities + Primary Sword Attack + Jump */}
                    <div className="absolute right-2.5 bottom-3 z-20 flex flex-col items-end gap-2 sm:right-3">
                      {/* Superpower Lock / Ultimate Quick Trigger above arc */}
                      {nextLockedSuperpower ? (
                        <button
                          type="button"
                          onClick={() => void handleRequestChallenge(nextLockedSuperpower.slotId)}
                          disabled={requestingChallenge}
                          className="flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border-2 border-purple-400 bg-[#1B1038]/96 px-3 py-1.5 text-[11px] font-extrabold text-purple-100 shadow-xl hover:border-amber-300"
                        >
                          <Lock className="h-4 w-4 text-amber-300" />
                          <span>Unlock Superpower</span>
                        </button>
                      ) : null}

                      {/* 4 Radial Ability Buttons */}
                      <div className="flex flex-wrap items-end justify-end gap-1.5 sm:gap-2">
                        {secondarySlots.map((slot, idx) => {
                          const {dynamicCdMs, onCooldown, exhausted, locked, inRange} =
                            renderAbilityStatus(slot);
                          const isUlt = slot.tier === 'ultimate';
                          const usesLeft =
                            slot.maxUses !== null ? Math.max(0, slot.maxUses - slot.usesUsed) : null;
                          return (
                            <button
                              key={slot.slotId}
                              type="button"
                              disabled={
                                Boolean(castingSlotId) ||
                                requestingChallenge ||
                                effectivePaused ||
                                (!locked && (onCooldown || exhausted))
                              }
                              onClick={() => void handleCastAbility(slot)}
                              title={`${slot.name} (${slot.damage} HP${usesLeft !== null ? ` · ${usesLeft} left` : ''}${!inRange && !locked ? ' · Out of range' : ''})`}
                              className={cn(
                                'relative flex h-13 w-13 cursor-pointer flex-col items-center justify-center rounded-full border-2 text-center shadow-xl transition sm:h-15 sm:w-15',
                                locked
                                  ? 'border-amber-400 bg-[#22163B]/95 text-amber-200 hover:border-yellow-300'
                                  : exhausted || onCooldown
                                    ? 'cursor-not-allowed border-slate-600 bg-[#0A1326]/92 text-slate-400'
                                    : !inRange
                                      ? 'border-orange-400/80 bg-[#1B182E]/95 text-orange-100'
                                      : isUlt
                                        ? 'border-yellow-400 bg-[#3B1E08]/95 text-amber-100 hover:brightness-110'
                                        : 'border-sky-400 bg-[#0E224A]/95 text-sky-100 hover:border-sky-300',
                              )}
                            >
                              {locked ? (
                                <Lock className="h-4 w-4 text-amber-300" />
                              ) : (
                                <Sparkles className="h-4 w-4 text-amber-300" />
                              )}
                              <span className="mt-0.5 max-w-[48px] truncate text-[8px] font-black leading-none">
                                {onCooldown
                                  ? `${(dynamicCdMs / 1000).toFixed(0)}s`
                                  : exhausted
                                    ? '0 Left'
                                    : isUlt
                                      ? 'SUPER'
                                      : `Ab.${idx + 1}`}
                              </span>
                              <span className="text-[8px] font-bold text-amber-300 leading-none tabular-nums">
                                {slot.damage}HP
                              </span>
                              {!locked && usesLeft !== null && !exhausted ? (
                                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-amber-300 bg-[#081124] px-1 text-[8px] font-black text-amber-200 tabular-nums">
                                  {usesLeft}
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      {/* Primary Attack Button + Jump Button */}
                      <div className="flex items-end gap-2">
                        <button
                          type="button"
                          disabled={effectivePaused}
                          onClick={() => {
                            viewportRef.current?.triggerJump();
                            playArenaTone('jump', muted);
                          }}
                          aria-label="Jump"
                          className="flex h-12 w-12 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-slate-300/75 bg-[#0D1A37]/94 text-[10px] font-black text-white shadow-xl hover:border-amber-300 disabled:opacity-50"
                        >
                          <Zap className="h-4 w-4 text-sky-300" />
                          <span>Jump</span>
                        </button>

                        {basicSlot ? (
                          <button
                            type="button"
                            disabled={
                              Boolean(castingSlotId) ||
                              effectivePaused ||
                              renderAbilityStatus(basicSlot).onCooldown
                            }
                            onClick={() => void handleCastAbility(basicSlot)}
                            aria-label={`${basicSlot.name} (${basicSlot.damage} HP)`}
                            className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center rounded-full border-3 border-sky-300 bg-gradient-to-br from-sky-600 to-blue-800 text-white shadow-2xl transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55 sm:h-18 sm:w-18"
                          >
                            <Sword className="h-6 w-6" />
                            <span className="text-[9px] font-black uppercase">
                              {renderAbilityStatus(basicSlot).onCooldown
                                ? `${(renderAbilityStatus(basicSlot).dynamicCdMs / 1000).toFixed(1)}s`
                                : `${basicSlot.damage} HP`}
                            </span>
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Combat Feed Slide-up Drawer when Message icon clicked */}
                    {logDrawerOpen ? (
                      <div className="absolute bottom-32 left-3 z-20 w-64 rounded-xl border border-amber-400/50 bg-[#081124]/96 p-3 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-700 pb-1.5 text-[11px] font-extrabold text-amber-300">
                          <span>Combat Feed</span>
                          <button
                            type="button"
                            onClick={() => setLogDrawerOpen(false)}
                            className="cursor-pointer text-slate-400 hover:text-white"
                          >
                            Close
                          </button>
                        </div>
                        <div className="mt-2 max-h-36 space-y-1 overflow-y-auto text-[10px]">
                          {activeMatch.combatLog.slice(-6).map((ev) => (
                            <div
                              key={ev.id}
                              className={cn(
                                'rounded px-2 py-1 font-semibold',
                                ev.actor === 'hero'
                                  ? 'bg-sky-950/70 text-sky-200'
                                  : ev.actor === 'opponent'
                                    ? 'bg-rose-950/70 text-rose-200'
                                    : 'bg-amber-950/70 text-amber-200',
                              )}
                            >
                              {ev.label}
                              {ev.damage > 0 ? ` (-${ev.damage} HP)` : ''}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}

                {/* PAUSE MENU OVERLAY */}
                {activeMatch && activeMatch.status === 'active' && localPaused && !activeMatch.pendingChallenge && !challengeOutcome ? (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060D1E]/90 p-4">
                    <div className="w-full max-w-sm rounded-2xl border-2 border-amber-400 bg-[#0D1A37] p-5 text-center shadow-2xl">
                      <h2 className="font-display text-xl font-black uppercase tracking-wider text-amber-300">
                        Coliseum Paused
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        {activeMatch.heroName} vs {activeMatch.opponentName} · {activeMatch.subject}
                      </p>

                      <div className="mt-4">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Camera & Phone Motion
                        </p>
                        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                          {CAMERA_PRESET_BUTTONS.map((cam) => (
                            <button
                              key={cam.id}
                              type="button"
                              onClick={() => {
                                setCameraPreset(cam.id);
                                viewportRef.current?.setCameraPreset(cam.id);
                              }}
                              className={cn(
                                'cursor-pointer rounded-lg border py-1.5 text-[11px] font-bold',
                                cameraPreset === cam.id
                                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                                  : 'border-slate-700 bg-[#081023] text-slate-200',
                              )}
                            >
                              {cam.label}
                            </button>
                          ))}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (motionStatus === 'active' || motionStatus === 'probing') {
                                viewportRef.current?.disableMotionCamera();
                              } else {
                                void viewportRef.current?.enableMotionCamera();
                              }
                            }}
                            className={cn(
                              'flex-1 cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-bold',
                              motionStatus === 'active'
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                : motionStatus === 'probing'
                                  ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                                  : 'border-slate-700 bg-[#081023] text-slate-200',
                            )}
                          >
                            {motionStatus === 'active'
                              ? 'Motion Cam: ON'
                              : motionStatus === 'probing'
                                ? 'Checking Sensor...'
                                : motionStatus === 'needs-permission'
                                  ? 'Enable Motion Cam'
                                  : motionStatus === 'unavailable' || motionStatus === 'denied'
                                    ? 'Gyro Unavailable (Touch Drag)'
                                    : 'Motion Cam: OFF'}
                          </button>
                          {motionStatus === 'active' ? (
                            <button
                              type="button"
                              onClick={() => viewportRef.current?.recalibrateMotionCamera()}
                              className="cursor-pointer rounded-lg border border-sky-400/60 bg-[#122146] px-2.5 py-1.5 text-[11px] font-bold text-sky-200"
                            >
                              Recalibrate
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-5 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => setLocalPaused(false)}
                          className="w-full cursor-pointer rounded-xl bg-amber-500 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-400"
                        >
                          Resume Battle
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleForfeitMatch()}
                          className="w-full cursor-pointer rounded-xl border border-rose-500/60 bg-rose-950/90 py-2 text-xs font-bold text-rose-200 hover:bg-rose-900"
                        >
                          Forfeit & Return to Lobby
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* END-OF-MATCH VICTORY / DEFEAT OVERLAY (Same 3D Characters Posing in Background!) */}
                {activeMatch && activeMatch.status !== 'active' ? (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#060D1E]/85 p-4">
                    <div className="w-full max-w-md rounded-2xl border-2 border-amber-400 bg-[#0D1A37] p-6 text-center shadow-2xl">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-amber-400 bg-amber-500/20">
                        {activeMatch.status === 'victory' ? (
                          <Trophy className="h-8 w-8 text-amber-300" />
                        ) : (
                          <Swords className="h-8 w-8 text-sky-300" />
                        )}
                      </div>
                      <h2 className="mt-3 text-2xl font-black uppercase tracking-wider text-amber-300">
                        {activeMatch.status === 'victory'
                          ? 'Arena Victory!'
                          : activeMatch.status === 'draw'
                            ? 'Honorable Draw!'
                            : 'Valiant Defeat'}
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        {activeMatch.heroName} vs {activeMatch.opponentName} ·{' '}
                        {activeMatch.subject} ({activeMatch.questionDifficulty})
                      </p>

                      <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-700 bg-[#081124] p-3 text-xs">
                        <div>
                          <div className="text-slate-400">Solved</div>
                          <div className="mt-0.5 text-base font-black text-emerald-300 tabular-nums">
                            {activeMatch.challengesSolved}/{activeMatch.challengesAttempted}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Arena XP</div>
                          <div className="mt-0.5 text-base font-black text-sky-300 tabular-nums">
                            +{activeMatch.totalArenaXpEarned}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">
                            {activeMatch.mode === 'ranked' ? 'Rank Pts' : 'Coins'}
                          </div>
                          <div className="mt-0.5 text-base font-black text-amber-300 tabular-nums">
                            {activeMatch.mode === 'ranked'
                              ? `${activeMatch.rankedPointsDelta >= 0 ? '+' : ''}${activeMatch.rankedPointsDelta}`
                              : `+${activeMatch.coinsEarned}`}
                          </div>
                        </div>
                      </div>

                      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleStartBattle()}
                          className="cursor-pointer rounded-xl bg-amber-500 px-4 py-2 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-400"
                        >
                          Battle Again
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveMatch(null)}
                          className="cursor-pointer rounded-xl border border-slate-600 bg-[#122146] px-4 py-2 text-xs font-bold text-slate-100 hover:border-amber-400"
                        >
                          Change Setup
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Mobile quick subject strip under Canvas during Active Battle */}
              {activeMatch && activeMatch.status === 'active' && !immersiveBattle ? (
                <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-[#070F23] px-3 py-2 text-[11px] md:hidden">
                  <span className="truncate font-semibold text-slate-300">
                    {activeMatch.subject} · {activeMatch.questionDifficulty}
                  </span>
                  {nextLockedSuperpower ? (
                    <button
                      type="button"
                      onClick={() => void handleRequestChallenge(nextLockedSuperpower.slotId)}
                      className="shrink-0 cursor-pointer rounded-lg border border-amber-400 bg-amber-500/20 px-2.5 py-1 font-bold text-amber-200"
                    >
                      Unlock {nextLockedSuperpower.name}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </section>

            {/* PRE-BATTLE LOBBY & STUDY CONFIGURATION */}
            {!activeMatch ? (
              <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Left Column: 4 Game Modes + Study Subject/Difficulty + Private Notes Upload */}
                <div className="space-y-4 lg:col-span-5">
                  {/* Game Mode Selector */}
                  <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4">
                    <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-amber-300">
                      <Zap className="h-4 w-4" />
                      <span>1. Select Arena Mode</span>
                    </h2>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {ARENA_MODE_LIST.map((m) => {
                        const cfg = ARENA_MODE_CONFIG[m];
                        const selected = chosenMode === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setChosenMode(m)}
                            className={cn(
                              'cursor-pointer rounded-xl border p-2.5 text-left transition',
                              selected
                                ? 'border-amber-400 bg-[#1B2C58] shadow-md'
                                : 'border-slate-700/80 bg-[#081023] hover:border-slate-500',
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold text-slate-100">
                                {cfg.label}
                              </span>
                              <span className="text-[10px] font-bold text-amber-300 tabular-nums">
                                {Math.round(cfg.durationSec / 60)}m
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-snug text-slate-400">
                              {cfg.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    {chosenMode === 'ranked' ? (
                      <p className="mt-2.5 rounded-lg border border-sky-500/40 bg-sky-950/60 px-3 py-1.5 text-[11px] text-sky-200">
                        Ranked Arena evaluates performance & awards Ranked Points ({arenaState?.rankedPoints ?? 1000} RP) against AI Guardians. Live public PvP matchmaking remains disabled.
                      </p>
                    ) : null}
                  </div>

                  {/* Subject, Difficulty & Private Study Notes Selector */}
                  <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4">
                    <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-amber-300">
                      <BookOpen className="h-4 w-4" />
                      <span>2. Study Subject & Private Notes</span>
                    </h2>

                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-300">
                          Subject <span className="text-amber-300">*</span>
                        </label>
                        <select
                          value={chosenSubject}
                          onChange={(e) => setChosenSubject(e.target.value)}
                          className={cn(
                            'mt-1 w-full rounded-xl border bg-[#081023] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-amber-400 focus:outline-none',
                            !chosenSubject ? 'border-amber-400/80' : 'border-slate-700',
                          )}
                        >
                          <option value="">-- Select Study Subject (Required) --</option>
                          {subjectChoices.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        {!chosenSubject ? (
                          <p className="mt-1 text-[10px] font-semibold text-amber-300">
                            Pick a subject for your Superpower questions.
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-300">
                          Question Difficulty
                        </label>
                        <div className="mt-1 grid grid-cols-3 gap-1.5">
                          {QUESTION_DIFFICULTIES.map((diff) => (
                            <button
                              key={diff}
                              type="button"
                              onClick={() => setQuestionDifficulty(diff)}
                              className={cn(
                                'cursor-pointer rounded-xl border py-2 text-xs font-bold transition',
                                questionDifficulty === diff
                                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                                  : 'border-slate-700 bg-[#081023] text-slate-300 hover:border-slate-500',
                              )}
                            >
                              {diff}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Private Study Notes Integration */}
                    <div className="mt-3 rounded-xl border border-slate-700/80 bg-[#081023] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                          <FileText className="h-3.5 w-3.5 text-amber-300" />
                          <span>Private Study Notes (Optional)</span>
                        </span>
                        <input
                          ref={uploadInputRef}
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
                          onChange={handleUploadPrivateNote}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingNote}
                          onClick={() => uploadInputRef.current?.click()}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400/60 bg-[#15254A] px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-[#1E3363] disabled:opacity-50"
                        >
                          <Upload className="h-3 w-3" />
                          <span>{uploadingNote ? 'Uploading...' : 'Upload Private Note'}</span>
                        </button>
                      </div>

                      <select
                        value={chosenMaterialId}
                        onChange={(e) => setChosenMaterialId(e.target.value)}
                        className="mt-2 w-full rounded-xl border border-slate-700 bg-[#0D1A37] px-3 py-2 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                      >
                        <option value="">
                          Generate from {chosenSubject || 'selected subject'} curriculum ({questionDifficulty})
                        </option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            Note: {m.fileName} ({m.subject})
                          </option>
                        ))}
                      </select>

                      {uploadNoteError ? (
                        <p className="mt-1.5 text-[11px] font-semibold text-rose-300">
                          {uploadNoteError}
                        </p>
                      ) : null}
                      {uploadNoteSuccess ? (
                        <p className="mt-1.5 text-[11px] font-semibold text-emerald-300">
                          {uploadNoteSuccess}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Start Battle CTA */}
                  <button
                    type="button"
                    disabled={startingBattle || !activeHeroState?.unlocked}
                    onClick={() => void handleStartBattle()}
                    className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-xl transition hover:from-amber-400 hover:to-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Flame className="h-5 w-5" />
                    <span>
                      {startingBattle
                        ? 'Summoning Coliseum...'
                        : !activeHeroState?.unlocked
                          ? `Unlock ${activeHeroCfg.name} First`
                          : !chosenSubject
                            ? 'Select Subject to Enter Battle'
                            : `Enter Battle as ${activeHeroCfg.name}`}
                    </span>
                  </button>
                </div>

                {/* Right Column: Hero Roster (10 Champions + 10 Coming Soon) + Optional 360 Inspect + AI Guardians */}
                <div className="space-y-4 lg:col-span-7">
                  <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
                        3. Choose Champion (200 HP)
                      </h2>
                      <button
                        type="button"
                        onClick={() => setShow3DShowcaseInLobby((s) => !s)}
                        className="cursor-pointer rounded-lg border border-sky-400/50 bg-[#101D3D] px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:border-amber-400"
                      >
                        {show3DShowcaseInLobby ? 'Hide 360° Pedestal' : 'Inspect 360° 3D Model'}
                      </button>
                    </div>

                    {show3DShowcaseInLobby ? (
                      <div className="mt-3">
                        <HeroStage3D
                          hero={activeHeroCfg}
                          stage={(activeHeroState?.stage ?? 1) as 1 | 2 | 3}
                          heightClass="h-[260px]"
                        />
                      </div>
                    ) : null}

                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
                      {CHARACTER_ROSTER.map((hero) => {
                        const st = heroStatesById[hero.id];
                        const unlocked = Boolean(st?.unlocked);
                        const selected = chosenHeroId === hero.id;
                        return (
                          <button
                            key={hero.id}
                            type="button"
                            onClick={() => setChosenHeroId(hero.id)}
                            className={cn(
                              'relative cursor-pointer rounded-xl border p-2 text-left transition',
                              selected
                                ? 'border-amber-400 bg-[#1B2D59] shadow-md'
                                : unlocked
                                  ? 'border-slate-700 bg-[#081023] hover:border-slate-500'
                                  : 'border-slate-800 bg-[#070D1D] opacity-70',
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <img
                                src={hero.frontImage}
                                alt={hero.name}
                                className="h-9 w-9 shrink-0 rounded-full border border-amber-400/50 object-cover object-top"
                              />
                              <div className="min-w-0 flex-1">
                                <span
                                  className={cn(
                                    'inline-block rounded border px-1 py-0.5 text-[8px] font-black uppercase',
                                    RARITY_STYLE[hero.rarity].badge,
                                  )}
                                >
                                  {hero.rarity}
                                </span>
                                {unlocked ? (
                                  <div className="text-[9px] font-bold text-emerald-300">
                                    Stg {st?.stage ?? 1}
                                  </div>
                                ) : (
                                  <Lock className="mt-0.5 h-3 w-3 text-slate-400" />
                                )}
                              </div>
                            </div>
                            <div className="mt-1.5 truncate text-xs font-extrabold text-slate-100">
                              {hero.name}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">{hero.title}</div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Future 10 Locked Silhouette Slots */}
                    <div className="mt-3 border-t border-slate-800 pt-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Future Roster ({FUTURE_CHARACTER_SLOTS.length} Coming Soon)
                      </div>
                      <div className="mt-1.5 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                        {FUTURE_CHARACTER_SLOTS.map((slot) => (
                          <div
                            key={slot.id}
                            title={`Slot ${slot.slotNumber} — Coming Soon`}
                            className="flex flex-col items-center justify-center rounded-lg border border-slate-800 bg-[#060B18] py-1.5 text-center opacity-60"
                          >
                            <Lock className="h-3 w-3 text-slate-500" />
                            <span className="mt-0.5 text-[8px] font-bold text-slate-500">
                              SOON
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* AI Guardian Opponent Selector */}
                  <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4">
                    <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
                      4. Choose Coliseum Opponent
                    </h2>
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(arenaState?.opponents ?? []).map((opp) => {
                        const oppUnlocked = studentLevel >= opp.minStudentLevel;
                        const selected = chosenOpponentId === opp.id;
                        return (
                          <button
                            key={opp.id}
                            type="button"
                            disabled={!oppUnlocked}
                            onClick={() => setChosenOpponentId(opp.id)}
                            className={cn(
                              'cursor-pointer rounded-xl border p-3 text-left transition',
                              selected
                                ? 'border-amber-400 bg-[#1B2D59]'
                                : oppUnlocked
                                  ? 'border-slate-700 bg-[#081023] hover:border-slate-500'
                                  : 'cursor-not-allowed border-slate-800 bg-[#070D1D] opacity-55',
                            )}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold text-slate-100">
                                {opp.name}
                              </span>
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                {opp.difficulty}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-400">{opp.title}</p>
                            <div className="mt-1.5 text-[10px] font-semibold text-sky-300 tabular-nums">
                              {oppUnlocked
                                ? `200 HP · +${opp.arenaXpWinBonus} XP · +${opp.coinWinBonus} Coins`
                                : `Requires Student Lv.${opp.minStudentLevel}`}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        ) : tab === 'leaderboard' ? (
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Callsign & Rank Summary */}
            <div className="space-y-4 lg:col-span-4">
              <div className="rounded-2xl border border-amber-500/40 bg-[#0B152C] p-4">
                <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
                  Your Arena Standing
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-[#081023] p-3">
                    <div className="text-slate-400">Rank</div>
                    <div className="mt-0.5 text-base font-black text-amber-300">
                      {arenaRankTitle}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#081023] p-3">
                    <div className="text-slate-400">Ranked Pts</div>
                    <div className="mt-0.5 text-base font-black text-sky-300 tabular-nums">
                      {arenaState?.rankedPoints ?? 1000} RP
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#081023] p-3">
                    <div className="text-slate-400">Arena XP</div>
                    <div className="mt-0.5 text-base font-black text-emerald-300 tabular-nums">
                      {arenaState?.arenaProgress?.arenaXp ?? 0}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#081023] p-3">
                    <div className="text-slate-400">W / L / D</div>
                    <div className="mt-0.5 text-base font-black text-slate-100 tabular-nums">
                      {arenaState?.winsCount ?? 0}/{arenaState?.lossesCount ?? 0}/
                      {arenaState?.drawsCount ?? 0}
                    </div>
                  </div>
                </div>
                {nextRank ? (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Next rank: <strong className="text-amber-300">{nextRank.title}</strong> at{' '}
                    {nextRank.arenaXpRequired} Arena XP.
                  </p>
                ) : null}

                <form onSubmit={handleSaveCallsign} className="mt-4 space-y-2">
                  <label className="block text-[11px] font-bold uppercase text-slate-300">
                    Public Leaderboard Callsign
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={callsignInput}
                      maxLength={20}
                      onChange={(e) => setCallsignInput(e.target.value)}
                      placeholder="Scholar-Hero"
                      className="flex-1 rounded-xl border border-slate-700 bg-[#081023] px-3 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingCallsign}
                      className="cursor-pointer rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                  {callsignNotice ? (
                    <p className="text-[11px] font-semibold text-emerald-300">{callsignNotice}</p>
                  ) : null}
                </form>
              </div>
            </div>

            {/* Leaderboard Table */}
            <div className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4 lg:col-span-8">
              <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
                Arena Champions Leaderboard
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-700 text-[11px] uppercase text-slate-400">
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Callsign</th>
                      <th className="py-2 pr-3">Rank</th>
                      <th className="py-2 pr-3">RP</th>
                      <th className="py-2 pr-3">Arena XP</th>
                      <th className="py-2">Wins</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(arenaState?.leaderboard ?? []).map((row) => (
                      <tr
                        key={`${row.rank}-${row.callsign}`}
                        className={cn(
                          'border-b border-slate-800/80',
                          row.isYou ? 'bg-amber-500/15 font-bold text-amber-200' : 'text-slate-200',
                        )}
                      >
                        <td className="py-2 pr-3 font-black">{row.rank}</td>
                        <td className="py-2 pr-3">
                          {row.callsign} {row.isYou ? '(You)' : ''}
                        </td>
                        <td className="py-2 pr-3">{row.arenaTitle}</td>
                        <td className="py-2 pr-3 font-bold text-sky-300 tabular-nums">{row.rankedPoints}</td>
                        <td className="py-2 pr-3 font-bold text-emerald-300 tabular-nums">{row.arenaXp}</td>
                        <td className="py-2 tabular-nums">{row.wins}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : (
          /* Battle History Tab */
          <section className="rounded-2xl border border-slate-700/80 bg-[#0B152C] p-4">
            <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
              Recent Coliseum Matches
            </h2>
            {(arenaState?.history ?? []).length === 0 ? (
              <p className="mt-4 text-xs text-slate-400">
                No Arena matches recorded yet. Enter the 3D Coliseum to begin your legend!
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {arenaState!.history.map((item) => (
                  <div
                    key={item.matchId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-[#081023] p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-extrabold text-slate-100">
                        <span>
                          {item.heroName} vs {item.opponentName}
                        </span>
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] uppercase',
                            item.outcome === 'victory'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : item.outcome === 'draw'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-rose-500/20 text-rose-300',
                          )}
                        >
                          {item.outcome}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {(item.mode || 'practice').toUpperCase()} · {item.subject} (
                        {item.questionDifficulty || 'Medium'}) · {item.challengesSolved ?? 0}/
                        {item.challengesAttempted ?? 0} challenges solved
                      </p>
                    </div>
                    <div className="text-right font-bold tabular-nums">
                      <div className="text-sky-300">+{item.arenaXpEarned} XP</div>
                      {item.coinsEarned > 0 ? (
                        <div className="text-amber-300">+{item.coinsEarned} Coins</div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* IN-MATCH SUBJECT SELECTION PROMPT (if a battle ever has no subject set) */}
      {pendingSubjectPromptSlot && activeMatch && !activeMatch.pendingChallenge ? (
        <div
          data-arena-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#040915]/92 p-3 sm:p-4"
        >
          <div className="my-auto max-h-full w-full max-w-sm overflow-y-auto rounded-2xl border-2 border-amber-400 bg-[#0B152C] p-4 shadow-2xl sm:p-5">
            <h3 className="text-base font-black uppercase tracking-wider text-amber-300">
              Select Battle Subject
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Choose the study subject for your Superpower unlock challenge.
            </p>
            <select
              value={inMatchSubjectPick}
              onChange={(e) => setInMatchSubjectPick(e.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-700 bg-[#081023] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-amber-400 focus:outline-none"
            >
              <option value="">-- Select Study Subject --</option>
              {subjectChoices.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingSubjectPromptSlot(null)}
                className="cursor-pointer rounded-xl border border-slate-600 bg-[#122146] px-3.5 py-2 text-xs font-bold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!inMatchSubjectPick.trim()}
                onClick={() => {
                  const slotId = pendingSubjectPromptSlot;
                  void handleRequestChallenge(slotId, inMatchSubjectPick);
                }}
                className="cursor-pointer rounded-xl bg-amber-500 px-4 py-2 text-xs font-black uppercase text-slate-950 disabled:opacity-50"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ON-DEMAND SUPERPOWER CHALLENGE & EXPLANATION MODAL (Solid dark UI, never auto-interrupts) */}
      {activeMatch?.pendingChallenge || challengeOutcome ? (
        <div
          data-arena-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#040915]/92 p-3 sm:p-4"
        >
          <div className="my-auto max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border-2 border-amber-400 bg-[#0B152C] p-4 shadow-2xl sm:p-5">
            {activeMatch?.pendingChallenge ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      Unlock {activeMatch.pendingChallenge.abilityName} (
                      {activeMatch.pendingChallenge.tier.toUpperCase()})
                    </span>
                  </span>
                  <span className="rounded-lg border border-slate-700 bg-[#081023] px-2 py-1 text-[11px] font-bold text-sky-300">
                    {activeMatch.subject} · {activeMatch.questionDifficulty}
                  </span>
                </div>

                {activeMatch.pendingChallenge.fromMaterialName ? (
                  <p className="mt-2 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                    Grounded in your private study note: {activeMatch.pendingChallenge.fromMaterialName}
                  </p>
                ) : null}

                <p className="mt-3 text-sm font-bold leading-relaxed text-slate-100 sm:text-base">
                  {activeMatch.pendingChallenge.prompt}
                </p>

                <div className="mt-4 space-y-2">
                  {activeMatch.pendingChallenge.options.map((opt, idx) => (
                    <button
                      key={`${idx}-${opt}`}
                      type="button"
                      onClick={() => setSelectedOptionIdx(idx)}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition sm:text-sm',
                        selectedOptionIdx === idx
                          ? 'border-amber-400 bg-[#1F3568] text-amber-100'
                          : 'border-slate-700 bg-[#081023] text-slate-200 hover:border-slate-500',
                      )}
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-600 bg-[#0E1C3D] text-[11px] font-black text-amber-300">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <span>{opt}</span>
                    </button>
                  ))}
                </div>

                <div className="mt-5 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDismissChallenge()}
                    className="cursor-pointer rounded-xl border border-slate-600 bg-[#122146] px-3.5 py-2 text-xs font-bold text-slate-300 hover:border-slate-400"
                  >
                    Cancel & Resume
                  </button>
                  <button
                    type="button"
                    disabled={selectedOptionIdx === null || submittingAnswer}
                    onClick={() => void handleSubmitChallengeAnswer()}
                    className="cursor-pointer rounded-xl bg-amber-500 px-5 py-2 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {submittingAnswer ? 'Checking...' : 'Submit Answer'}
                  </button>
                </div>
              </>
            ) : challengeOutcome ? (
              <>
                <div className="flex items-center gap-3">
                  {challengeOutcome.isCorrect ? (
                    <CheckCircle2 className="h-9 w-9 shrink-0 text-emerald-400" />
                  ) : (
                    <XCircle className="h-9 w-9 shrink-0 text-rose-400" />
                  )}
                  <div>
                    <h3
                      className={cn(
                        'text-lg font-black uppercase',
                        challengeOutcome.isCorrect ? 'text-emerald-300' : 'text-rose-300',
                      )}
                    >
                      {challengeOutcome.isCorrect
                        ? `${challengeOutcome.abilityName} Unlocked!`
                        : 'Superpower Stays Locked'}
                    </h3>
                    <p className="text-xs text-slate-300">
                      {challengeOutcome.isCorrect
                        ? `Correct! Your superpower is ready to unleash (+${challengeOutcome.arenaXpEarned} Arena XP).`
                        : 'Incorrect answer — superpower stayed locked. Review the explanation and try again.'}
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-slate-700 bg-[#081023] p-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Quick Explanation
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200 sm:text-sm">
                    {challengeOutcome.explanation}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleDismissChallenge()}
                  className="mt-5 w-full cursor-pointer rounded-xl bg-amber-500 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-400"
                >
                  Resume Coliseum Battle
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
