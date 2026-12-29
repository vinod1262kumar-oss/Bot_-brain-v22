/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {Suspense, lazy, useCallback, useEffect, useRef, useState, type ComponentType} from 'react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Cookie,
  Crown,
  FileText,
  History,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Sun,
  Swords,
  Target,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import {NotificationInbox} from '@/src/components/NotificationInbox';
import {
  appendNotification,
  loadNotifications,
  saveNotifications,
  type InboxNotification,
} from '@/src/lib/notifications';
import {applyTheme, getSavedTheme, type ThemeMode} from '@/src/lib/theme';
import {LoginScreen, OnboardingFlow, type OnboardingPayload} from '@/src/components/AuthOnboarding';
import {CookieConsent} from '@/src/components/CookieConsentBanner';
import {ErrorBoundary} from '@/src/components/ErrorBoundary';
import {LevelUpModal, XpToast, type XpToastData} from '@/src/components/LevelUpModal';
import {
  BotBrainLogo,
  ErrorBanner,
  LoadingSpinner,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import {ToastProvider, useToast} from '@/src/components/ui/ToastProvider';
import {
  DEFAULT_FEATURE_FLAGS,
  fetchFeatureFlags,
  isRouteEnabledByFlags,
  type FeatureFlagsMap,
} from '@/src/lib/featureFlags';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends ComponentType<any>>(loader: () => Promise<{default: T}>) {
  return lazy(async () => {
    try {
      return await loader();
    } catch {
      await new Promise((resolve) => window.setTimeout(resolve, 400));
      return loader();
    }
  });
}

const DashboardPage = lazyWithRetry(() =>
  import('@/src/components/DashboardPage').then((m) => ({default: m.DashboardPage})),
);
const AchievementsPage = lazyWithRetry(() =>
  import('@/src/components/AchievementsPage').then((m) => ({default: m.AchievementsPage})),
);
const AnalyticsPage = lazyWithRetry(() =>
  import('@/src/components/AnalyticsPage').then((m) => ({default: m.AnalyticsPage})),
);
const ArenaPage = lazyWithRetry(() =>
  import('@/src/components/ArenaPage').then((m) => ({default: m.ArenaPage})),
);
const ChallengesPage = lazyWithRetry(() =>
  import('@/src/components/ChallengesPage').then((m) => ({default: m.ChallengesPage})),
);
const CharactersPage = lazyWithRetry(() =>
  import('@/src/components/CharactersPage').then((m) => ({default: m.CharactersPage})),
);
const EvolutionPage = lazyWithRetry(() =>
  import('@/src/components/EvolutionPage').then((m) => ({default: m.EvolutionPage})),
);
const HistoryPage = lazyWithRetry(() =>
  import('@/src/components/HistoryPage').then((m) => ({default: m.HistoryPage})),
);
const LuckyRoyalePage = lazyWithRetry(() =>
  import('@/src/components/LuckyRoyalePage').then((m) => ({default: m.LuckyRoyalePage})),
);
const MaterialsPage = lazyWithRetry(() =>
  import('@/src/components/MaterialsPage').then((m) => ({default: m.MaterialsPage})),
);
const ProfileSettingsPage = lazyWithRetry(() =>
  import('@/src/components/ProfileSettingsPage').then((m) => ({default: m.ProfileSettingsPage})),
);
const ShopPage = lazyWithRetry(() =>
  import('@/src/components/ShopPage').then((m) => ({default: m.ShopPage})),
);
const TutorPage = lazyWithRetry(() =>
  import('@/src/components/TutorPage').then((m) => ({default: m.TutorPage})),
);
const VisualExplorerPage = lazyWithRetry(() =>
  import('@/src/components/VisualExplorerPage').then((m) => ({default: m.VisualExplorerPage})),
);
import {
  loadLocalCookieConsent,
  saveLocalCookieConsent,
} from '@/src/lib/cookieConsent';
import {
  OperationType,
  auth,
  db,
  ensureAuthToken,
  getFriendlyFirestoreMessage,
  getIdToken,
  handleFirestoreError,
  isNetworkOrOfflineError,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from '@/src/lib/firebase';
import type {
  ActivityEventRecord,
  AppRoute,
  ConversationRecord,
  StudyMaterialRecord,
  UserProfile,
} from '@/src/lib/types';
import {
  VALIDATION_LIMITS,
  cn,
  computeNextStreak,
  getDateKey,
  getInitials,
  makeSafeId,
  validateCustomSubject,
} from '@/src/lib/utils';
import {
  XP_REWARDS,
  computeLevelProgress,
  type LevelUpPayload,
  type XpSummaryResponse,
} from '@/src/lib/xp';

function createInitialXpSummary(): XpSummaryResponse {
  return {
    totalXp: 0,
    levelInfo: computeLevelProgress(0),
    transactions: [],
    completedTopics: [],
    weeklyProgress: {
      weekKey: '',
      completedCount: 0,
      targetCount: 5,
      claimed: false,
      eligible: false,
    },
    dailyChallengeStatus: {
      dateKey: getDateKey(),
      completed: false,
      scorePercent: null,
    },
    xpRewards: XP_REWARDS,
  };
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard',
  tutor: 'AI Tutor',
  visual: 'Visual Explorer',
  challenges: 'Learning Challenges',
  analytics: 'Learning Analytics',
  achievements: 'Achievements & Rewards',
  materials: 'Study Materials',
  history: 'Learning History',
  characters: 'Character Collection',
  evolution: 'Character Evolution',
  arena: 'Fight Arena',
  royale: 'Lucky Royale',
  shop: 'Virtual Shop',
  profile: 'Profile / Settings',
};

type FullscreenDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape') => Promise<void>;
  unlock?: () => void;
};

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  const el = doc.documentElement as FullscreenElement | null;
  const enabled = Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
  const canRequest = Boolean(
    el && (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function'),
  );
  return enabled && canRequest;
}

function requestDocFullscreen(): Promise<void> | null {
  if (typeof document === 'undefined') return null;
  const el = document.documentElement as FullscreenElement | null;
  if (!el) return null;
  try {
    if (typeof el.requestFullscreen === 'function') {
      return Promise.resolve(el.requestFullscreen());
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      return Promise.resolve(el.webkitRequestFullscreen());
    }
  } catch {
    return null;
  }
  return null;
}

function exitDocFullscreen(): void {
  if (typeof document === 'undefined') return;
  const doc = document as FullscreenDocument;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      void doc.exitFullscreen().catch(() => {});
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
    }
  } catch {
    // Ignore unsupported/rejected fullscreen exit
  }
}

function getLockableOrientation(): LockableScreenOrientation | null {
  if (typeof screen === 'undefined' || !screen.orientation) return null;
  return screen.orientation as LockableScreenOrientation;
}

function BotBrainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [materials, setMaterials] = useState<StudyMaterialRecord[]>([]);
  const [activities, setActivities] = useState<ActivityEventRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeRoute, setActiveRoute] = useState<AppRoute>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeConversation, setActiveConversation] = useState<ConversationRecord | null>(null);
  const [preselectedMaterialId, setPreselectedMaterialId] = useState<string | null>(null);
  const [preselectedSubject, setPreselectedSubject] = useState<string | null>(null);
  const [preselectedTopic, setPreselectedTopic] = useState<string | null>(null);

  // Privacy & cookie consent state
  const [localConsent, setLocalConsent] = useState(() => loadLocalCookieConsent());
  const [cookieModalOpen, setCookieModalOpen] = useState(false);

  // Authoritative server XP, Level, Coins & Hero Evolution state
  const [xpSummary, setXpSummary] = useState<XpSummaryResponse>(() => createInitialXpSummary());
  const [serverCoins, setServerCoins] = useState<number>(0);
  const [evolutionHeroId, setEvolutionHeroId] = useState<string>('bhima');
  const [levelUpPayload, setLevelUpPayload] = useState<LevelUpPayload | null>(null);
  const [xpToast, setXpToast] = useState<XpToastData | null>(null);

  // Fight Arena automatic fullscreen + landscape orientation tracking
  const [arenaOrientationLocked, setArenaOrientationLocked] = useState(false);
  const [featureFlags, setFeatureFlags] = useState<FeatureFlagsMap>(DEFAULT_FEATURE_FLAGS);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getSavedTheme());
  const [notifications, setNotifications] = useState<InboxNotification[]>(() => loadNotifications());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const {showToast} = useToast();
  const activeRouteRef = useRef<AppRoute>('dashboard');
  const arenaOwnedFullscreenRef = useRef(false);

  useEffect(() => {
    applyTheme(themeMode);
  }, [themeMode]);

  const pushNotification = useCallback(
    (input: Omit<InboxNotification, 'id' | 'read' | 'createdAt'>) => {
      setNotifications((prev) => appendNotification(prev, input));
    },
    [],
  );

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      showToast({
        key: 'theme-mode',
        variant: 'info',
        title: next === 'dark' ? 'Dark mode enabled' : 'Light mode enabled',
        durationMs: 2200,
      });
      return next;
    });
  }, [showToast]);

  const handleMarkAllRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((item) => ({...item, read: true}));
      saveNotifications(next);
      return next;
    });
  }, []);

  const handleDismissNotification = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveNotifications(next);
      return next;
    });
  }, []);

  const handleClearAllNotifications = useCallback(() => {
    setNotifications((prev) => {
      if (prev.length === 0) return prev;
      const snapshot = prev;
      saveNotifications([]);
      showToast({
        key: 'clear-notifications',
        variant: 'info',
        title: 'Notifications cleared',
        actionLabel: 'Undo',
        onAction: () => {
          setNotifications(snapshot);
          saveNotifications(snapshot);
        },
      });
      return [];
    });
  }, [showToast]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchFeatureFlags()
      .then((flags) => {
        if (!controller.signal.aborted) setFeatureFlags(flags);
      });
    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      showToast({
        key: 'network-offline',
        variant: 'warning',
        title: 'You are offline',
        description: 'Changes will sync once your connection returns.',
      });
      pushNotification({
        title: 'Offline mode active',
        body: 'Showing your cached learning workspace until connectivity returns.',
        category: 'system',
      });
    };
    const handleOnline = () => {
      setIsOnline(true);
      showToast({
        key: 'network-online',
        variant: 'success',
        title: 'Back online',
        description: 'Your connection has been restored.',
      });
      pushNotification({
        title: 'Connection restored',
        body: 'Your workspace is back online and ready to sync.',
        category: 'system',
      });
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [showToast, pushNotification]);
  const arenaLockedOrientationRef = useRef(false);
  const arenaFullscreenAttemptRef = useRef(0);

  activeRouteRef.current = activeRoute;

  const unlockArenaOrientation = useCallback(() => {
    if (!arenaLockedOrientationRef.current) return;
    arenaLockedOrientationRef.current = false;
    setArenaOrientationLocked(false);
    const orientation = getLockableOrientation();
    if (orientation && typeof orientation.unlock === 'function') {
      try {
        orientation.unlock();
      } catch {
        // Ignore unsupported orientation unlock
      }
    }
  }, []);

  const exitArenaFullscreenAndLandscape = useCallback(() => {
    arenaFullscreenAttemptRef.current += 1;
    unlockArenaOrientation();
    if (arenaOwnedFullscreenRef.current) {
      arenaOwnedFullscreenRef.current = false;
      if (getFullscreenElement() !== null) {
        exitDocFullscreen();
      }
    }
  }, [unlockArenaOrientation]);

  const lockArenaOrientation = useCallback((attemptId: number) => {
    const orientation = getLockableOrientation();
    if (!orientation || typeof orientation.lock !== 'function') {
      return;
    }
    try {
      Promise.resolve(orientation.lock('landscape'))
        .then(() => {
          if (activeRouteRef.current !== 'arena' || arenaFullscreenAttemptRef.current !== attemptId) {
            try {
              orientation.unlock?.();
            } catch {
              // Ignore
            }
            return;
          }
          arenaLockedOrientationRef.current = true;
          setArenaOrientationLocked(true);
        })
        .catch(() => {
          // Orientation lock rejected/unsupported — scoped CSS fallback handles portrait screens
        });
    } catch {
      // Orientation lock unsupported — scoped CSS fallback handles portrait screens
    }
  }, []);

  const enterArenaFullscreenAndLandscape = useCallback(() => {
    const attemptId = ++arenaFullscreenAttemptRef.current;

    // Preserve any pre-existing fullscreen state; only lock orientation
    if (getFullscreenElement() !== null) {
      lockArenaOrientation(attemptId);
      return;
    }

    if (!isFullscreenSupported()) {
      return;
    }

    // Trigger fullscreen synchronously inside the user's Arena-entry tap gesture
    const fsPromise = requestDocFullscreen();
    if (!fsPromise) return;

    fsPromise
      .then(() => {
        if (activeRouteRef.current !== 'arena' || arenaFullscreenAttemptRef.current !== attemptId) {
          if (getFullscreenElement() !== null) {
            exitDocFullscreen();
          }
          return;
        }
        arenaOwnedFullscreenRef.current = true;
        lockArenaOrientation(attemptId);
      })
      .catch(() => {
        // Fullscreen rejected/unsupported — scoped CSS fallback handles portrait screens
      });
  }, [lockArenaOrientation]);

  // Keep ownership state synced if user manually exits fullscreen via system gesture/Esc
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (getFullscreenElement() === null) {
        arenaOwnedFullscreenRef.current = false;
        arenaLockedOrientationRef.current = false;
        setArenaOrientationLocked(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Ensure every non-Arena route transition cleans up Arena-owned fullscreen/orientation
  useEffect(() => {
    if (activeRoute !== 'arena') {
      exitArenaFullscreenAndLandscape();
    }
  }, [activeRoute, exitArenaFullscreenAndLandscape]);

  // Handle browser Back / hardware Back safely while in Fight Arena
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (activeRouteRef.current !== 'arena') return;
      const state = event.state as {botBrainRoute?: AppRoute} | null;
      const nextRoute = state?.botBrainRoute && state.botBrainRoute !== 'arena'
        ? state.botBrainRoute
        : 'dashboard';
      activeRouteRef.current = nextRoute;
      exitArenaFullscreenAndLandscape();
      setActiveRoute(nextRoute);
      setMobileMenuOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [exitArenaFullscreenAndLandscape]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      exitArenaFullscreenAndLandscape();
    };
  }, [exitArenaFullscreenAndLandscape]);

  const showXpNotification = useCallback(
    (reward: {
      xpAwarded: number;
      label: string;
      totalXp?: number;
      totalStudySeconds?: number;
      previousLevel?: number;
      leveledUp?: boolean;
    }) => {
      if (reward.xpAwarded > 0) {
        const id = makeSafeId('toast');
        setXpToast({id, amount: reward.xpAwarded, label: reward.label});
        window.setTimeout(() => {
          setXpToast((curr) => (curr?.id === id ? null : curr));
        }, 4200);
      }
      if (reward.leveledUp && typeof reward.totalXp === 'number') {
        const studySecs =
          typeof reward.totalStudySeconds === 'number'
            ? reward.totalStudySeconds
            : xpSummary.levelInfo.totalStudySeconds ?? 0;
        const nextInfo = computeLevelProgress(reward.totalXp, studySecs);
        setLevelUpPayload({
          previousLevel: reward.previousLevel ?? Math.max(1, nextInfo.level - 1),
          newLevel: nextInfo.level,
          totalXp: reward.totalXp,
          totalStudySeconds: studySecs,
          xpAwarded: reward.xpAwarded,
          reason: reward.label,
        });
      }
    },
    [xpSummary.levelInfo.totalStudySeconds],
  );

  const handleCoinsUpdated = useCallback((coins: number) => {
    setServerCoins(coins);
  }, []);

  const fetchXpSummary = useCallback(async (activeUser?: User) => {
    try {
      const token = activeUser ? await activeUser.getIdToken() : await getIdToken();
      const res = await fetch('/api/xp/summary', {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (!res.ok) return;
      const data = (await res.json()) as XpSummaryResponse;
      if (data && typeof data.totalXp === 'number' && data.levelInfo) {
        setXpSummary(data);
        if (typeof data.coins === 'number') {
          setServerCoins(data.coins);
        }
        if (typeof data.selectedHeroId === 'string' && data.selectedHeroId) {
          setEvolutionHeroId(data.selectedHeroId);
        }
      }
    } catch {
      // Keep last known summary if offline
    }
  }, []);

  useEffect(() => {
    let connChecked = false;
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!connChecked) {
        connChecked = true;
        void testConnection();
      }
      if (!nextUser) {
        setProfile(null);
        setProfileLoadError(null);
        setDataError(null);
        setConversations([]);
        setMaterials([]);
        setActivities([]);
        setActiveConversation(null);
        setXpSummary(createInitialXpSummary());
        setServerCoins(0);
        setLevelUpPayload(null);
        setXpToast(null);
        exitArenaFullscreenAndLandscape();
        setActiveRoute('dashboard');
      }
    });
    return unsubscribe;
  }, [exitArenaFullscreenAndLandscape]);

  // Reliable visible-tab active study-time heartbeat (every 60s) for Function 7 Analytics
  useEffect(() => {
    if (!user || !profile?.onboardingComplete) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void (async () => {
        try {
          const token = await user.getIdToken();
          const res = await fetch('/api/analytics/heartbeat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({elapsedSeconds: 60}),
          });
          if (res.ok) {
            const hb = (await res.json().catch(() => null)) as {
              recorded?: boolean;
              totalStudySeconds?: number;
              levelInfo?: XpSummaryResponse['levelInfo'];
              previousLevel?: number;
              newLevel?: number;
              leveledUp?: boolean;
            } | null;
            if (hb?.levelInfo) {
              setXpSummary((curr) => ({
                ...curr,
                totalStudySeconds: hb.totalStudySeconds ?? curr.totalStudySeconds,
                levelInfo: hb.levelInfo!,
              }));
              if (hb.leveledUp) {
                setLevelUpPayload({
                  previousLevel: hb.previousLevel ?? Math.max(1, (hb.newLevel ?? hb.levelInfo.level) - 1),
                  newLevel: hb.newLevel ?? hb.levelInfo.level,
                  totalXp: hb.levelInfo.totalXp,
                  totalStudySeconds: hb.totalStudySeconds ?? hb.levelInfo.totalStudySeconds,
                  xpAwarded: 0,
                  reason: 'Verified Active Study Time',
                });
              }
            }
          }
        } catch {
          // Non-fatal background heartbeat
        }
      })();
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [user, profile?.onboardingComplete]);

  const loadStudentData = useCallback(
    async (activeUser: User) => {
      const uid = activeUser.uid;
      setDataLoading(true);
      setDataError(null);
      setProfileLoadError(null);

      const sortDesc = <T extends {updatedAt?: unknown; createdAt?: unknown}>(
        items: T[],
        field: 'updatedAt' | 'createdAt',
      ) =>
        items.sort((a, b) => {
          const getMs = (v: unknown) => {
            if (v && typeof v === 'object' && 'toMillis' in v) {
              return (v as {toMillis: () => number}).toMillis();
            }
            return v instanceof Date ? v.getTime() : 0;
          };
          return getMs(b[field]) - getMs(a[field]);
        });

      const loadCollectionsFromCache = async () => {
        try {
          const convSnap = await getDocsFromCache(
            query(
              collection(db, 'users', uid, 'conversations'),
              where('ownerId', '==', uid),
              limit(50),
            ),
          );
          setConversations(
            sortDesc(
              convSnap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<ConversationRecord, 'id'>)})),
              'updatedAt',
            ),
          );
        } catch {
          // No cached conversations yet
        }
        try {
          const matSnap = await getDocsFromCache(
            query(
              collection(db, 'users', uid, 'materials'),
              where('ownerId', '==', uid),
              limit(50),
            ),
          );
          setMaterials(
            sortDesc(
              matSnap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<StudyMaterialRecord, 'id'>)})),
              'createdAt',
            ),
          );
        } catch {
          // No cached materials yet
        }
        try {
          const actSnap = await getDocsFromCache(
            query(
              collection(db, 'users', uid, 'activities'),
              where('ownerId', '==', uid),
              limit(120),
            ),
          );
          setActivities(
            sortDesc(
              actSnap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<ActivityEventRecord, 'id'>)})),
              'createdAt',
            ),
          );
        } catch {
          // No cached activities yet
        }
      };

      const hasToken = await ensureAuthToken(activeUser);
      if (!hasToken) {
        try {
          const cachedProfile = await getDocFromCache(doc(db, 'users', uid));
          if (cachedProfile.exists()) {
            setProfile(cachedProfile.data() as UserProfile);
            await loadCollectionsFromCache();
            setDataError('You appear to be offline. Showing your last synced data.');
            setDataLoading(false);
            return;
          }
        } catch {
          // Cache miss
        }
        setProfileLoadError(
          'Unable to connect to the server right now. Check your internet connection and retry.',
        );
        setDataLoading(false);
        return;
      }

      // Fetch authoritative server-side XP & Level summary in parallel
      void fetchXpSummary(activeUser);

      let profileSnap;
      try {
        profileSnap = await getDoc(doc(db, 'users', uid));
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as {code?: unknown}).code)
            : '';
        if (code === 'permission-denied') {
          try {
            await activeUser.getIdToken(true);
            profileSnap = await getDoc(doc(db, 'users', uid));
          } catch (retryErr) {
            setDataLoading(false);
            if (isNetworkOrOfflineError(retryErr)) {
              setProfileLoadError(getFriendlyFirestoreMessage(retryErr));
              return;
            }
            try {
              handleFirestoreError(retryErr, OperationType.GET, `users/${uid}`);
            } catch {
              setProfileLoadError(getFriendlyFirestoreMessage(retryErr));
            }
            return;
          }
        } else if (isNetworkOrOfflineError(err)) {
          try {
            const cachedProfile = await getDocFromCache(doc(db, 'users', uid));
            if (cachedProfile.exists()) {
              setProfile(cachedProfile.data() as UserProfile);
              await loadCollectionsFromCache();
              setDataError(getFriendlyFirestoreMessage(err));
              setDataLoading(false);
              return;
            }
          } catch {
            // Cache miss
          }
          setProfileLoadError(getFriendlyFirestoreMessage(err));
          setDataLoading(false);
          return;
        } else {
          setDataLoading(false);
          try {
            handleFirestoreError(err, OperationType.GET, `users/${uid}`);
          } catch {
            setProfileLoadError(getFriendlyFirestoreMessage(err));
          }
          return;
        }
      }

      if (profileSnap.exists()) {
        setProfile(profileSnap.data() as UserProfile);
      } else {
        setProfile(null);
        setDataLoading(false);
        return;
      }

      const convQuery = query(
        collection(db, 'users', uid, 'conversations'),
        where('ownerId', '==', uid),
        limit(50),
      );
      try {
        const convSnap = await getDocs(convQuery);
        setConversations(
          sortDesc(
            convSnap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<ConversationRecord, 'id'>)})),
            'updatedAt',
          ),
        );
      } catch (err) {
        if (isNetworkOrOfflineError(err)) {
          try {
            const cached = await getDocsFromCache(convQuery);
            setConversations(
              sortDesc(
                cached.docs.map((d) => ({id: d.id, ...(d.data() as Omit<ConversationRecord, 'id'>)})),
                'updatedAt',
              ),
            );
          } catch {
            // Ignore cache miss
          }
          setDataError(getFriendlyFirestoreMessage(err));
        } else {
          try {
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/conversations`);
          } catch {
            setDataError(getFriendlyFirestoreMessage(err));
          }
        }
      }

      const matQuery = query(
        collection(db, 'users', uid, 'materials'),
        where('ownerId', '==', uid),
        limit(50),
      );
      try {
        const matSnap = await getDocs(matQuery);
        setMaterials(
          sortDesc(
            matSnap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<StudyMaterialRecord, 'id'>)})),
            'createdAt',
          ),
        );
      } catch (err) {
        if (isNetworkOrOfflineError(err)) {
          try {
            const cached = await getDocsFromCache(matQuery);
            setMaterials(
              sortDesc(
                cached.docs.map((d) => ({id: d.id, ...(d.data() as Omit<StudyMaterialRecord, 'id'>)})),
                'createdAt',
              ),
            );
          } catch {
            // Ignore cache miss
          }
          setDataError(getFriendlyFirestoreMessage(err));
        } else {
          try {
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/materials`);
          } catch {
            setDataError(getFriendlyFirestoreMessage(err));
          }
        }
      }

      const actQuery = query(
        collection(db, 'users', uid, 'activities'),
        where('ownerId', '==', uid),
        limit(120),
      );
      try {
        const actSnap = await getDocs(actQuery);
        setActivities(
          sortDesc(
            actSnap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<ActivityEventRecord, 'id'>)})),
            'createdAt',
          ),
        );
      } catch (err) {
        if (isNetworkOrOfflineError(err)) {
          try {
            const cached = await getDocsFromCache(actQuery);
            setActivities(
              sortDesc(
                cached.docs.map((d) => ({id: d.id, ...(d.data() as Omit<ActivityEventRecord, 'id'>)})),
                'createdAt',
              ),
            );
          } catch {
            // Ignore cache miss
          }
          setDataError(getFriendlyFirestoreMessage(err));
        } else {
          try {
            handleFirestoreError(err, OperationType.LIST, `users/${uid}/activities`);
          } catch {
            setDataError(getFriendlyFirestoreMessage(err));
          }
        }
      } finally {
        setDataLoading(false);
      }
    },
    [fetchXpSummary],
  );

  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setProfileLoading(true);
    loadStudentData(user).finally(() => {
      if (!cancelled) setProfileLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, loadStudentData]);

  useEffect(() => {
    if (!user) return;
    const handleOnline = () => {
      if (profileLoadError || dataError) {
        void testConnection();
        void loadStudentData(user);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [user, profileLoadError, dataError, loadStudentData]);

  const handleRefreshData = useCallback(async () => {
    if (!user) return;
    await loadStudentData(user);
  }, [user, loadStudentData]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in popup was closed before completing.');
      } else {
        setAuthError('Could not complete Google Sign-In. Please try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch {
      setDataError('Could not sign out right now. Please try again.');
    }
  };

  const handleSaveCookies = async (analytics: boolean, preferences: boolean) => {
    const saved = saveLocalCookieConsent(analytics, preferences);
    setLocalConsent(saved);
    setCookieModalOpen(false);
    if (user && profile) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          cookieConsent: {
            essential: true,
            analytics,
            preferences,
            updatedAt: serverTimestamp(),
          },
          updatedAt: serverTimestamp(),
        });
        await loadStudentData(user);
      } catch {
        // Local consent is already respected; Firestore sync error won't break UX.
      }
    }
  };

  const handleCompleteOnboarding = async (payload: OnboardingPayload) => {
    if (!user) return;
    setOnboardingBusy(true);
    setOnboardingError(null);
    const savedConsent = saveLocalCookieConsent(
      payload.analyticsConsent,
      payload.preferencesConsent,
    );
    setLocalConsent(savedConsent);

    const path = `users/${user.uid}`;
    try {
      await setDoc(doc(db, path), {
        uid: user.uid,
        displayName: payload.displayName,
        age: payload.age,
        classLevel: payload.classLevel,
        learningStyle: payload.learningStyle,
        preferredSubjects: payload.preferredSubjects,
        onboardingComplete: true,
        privacyAccepted: payload.privacyAccepted,
        cookieConsent: {
          essential: true,
          analytics: payload.analyticsConsent,
          preferences: payload.preferencesConsent,
          updatedAt: serverTimestamp(),
        },
        totalXp: 0,
        coins: 0,
        streakDays: 0,
        longestStreak: 0,
        lastActiveDate: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'users', user.uid, 'activities'), {
        ownerId: user.uid,
        type: 'onboarding_complete',
        title: 'Joined Bot_ brain & completed onboarding',
        subject: payload.preferredSubjects[0] || 'General',
        topic: '',
        dateKey: getDateKey(),
        xpEarned: 0,
        coinsEarned: 0,
        referenceId: user.uid,
        createdAt: serverTimestamp(),
      });

      await loadStudentData(user);
    } catch (err) {
      if (isNetworkOrOfflineError(err)) {
        setOnboardingError(getFriendlyFirestoreMessage(err));
      } else {
        try {
          handleFirestoreError(err, OperationType.CREATE, path);
        } catch {
          setOnboardingError(getFriendlyFirestoreMessage(err));
        }
      }
    } finally {
      setOnboardingBusy(false);
    }
  };

  const navigate = (route: AppRoute) => {
    if (route === 'arena' && activeRouteRef.current !== 'arena') {
      const previousRoute = activeRouteRef.current;
      try {
        window.history.replaceState({botBrainRoute: previousRoute}, '');
        window.history.pushState({botBrainRoute: 'arena'}, '');
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
      activeRouteRef.current = 'arena';
      enterArenaFullscreenAndLandscape();
    } else if (route !== 'arena' && activeRouteRef.current === 'arena') {
      try {
        window.history.replaceState({botBrainRoute: route}, '');
      } catch {
        // Ignore history restrictions in sandboxed environments
      }
      activeRouteRef.current = route;
      exitArenaFullscreenAndLandscape();
    }
    setActiveRoute(route);
    setMobileMenuOpen(false);
  };

  const handleAskAboutMaterial = (materialId: string) => {
    setActiveConversation(null);
    setPreselectedMaterialId(materialId);
    setActiveRoute('tutor');
    setMobileMenuOpen(false);
  };

  const handleAskTutorAboutTopic = (subject: string, topic: string) => {
    setActiveConversation(null);
    setPreselectedMaterialId(null);
    setPreselectedSubject(subject);
    setPreselectedTopic(topic);
    setActiveRoute('tutor');
    setMobileMenuOpen(false);
  };

  const handleAddCustomSubject = useCallback(
    async (rawSubject: string): Promise<{ok: boolean; error?: string}> => {
      if (!user || !profile) {
        return {ok: false, error: 'Please sign in first.'};
      }
      const check = validateCustomSubject(rawSubject, profile.preferredSubjects);
      if (check.error || !check.value) {
        return {ok: false, error: check.error || 'Enter a valid subject name.'};
      }
      const nextSubjects = [...profile.preferredSubjects, check.value];
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          preferredSubjects: nextSubjects,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? {...prev, preferredSubjects: nextSubjects} : prev));
        return {ok: true};
      } catch (err) {
        return {ok: false, error: getFriendlyFirestoreMessage(err)};
      }
    },
    [user, profile],
  );

  const handleXpUpdated = useCallback(
    async (
      summary: XpSummaryResponse,
      reward?: {
        xpAwarded: number;
        coinsAwarded?: number;
        coins?: number;
        label: string;
        leveledUp?: boolean;
        previousLevel?: number;
        totalXp?: number;
      },
      activity?: {
        type: 'practice_quiz' | 'daily_challenge' | 'topic_complete' | 'weekly_goal';
        title: string;
        subject: string;
        topic: string;
        xpEarned: number;
      },
    ) => {
      setXpSummary(summary);
      if (typeof summary.coins === 'number') {
        setServerCoins(summary.coins);
      }
      if (reward && reward.xpAwarded > 0) {
        showXpNotification({...reward, totalXp: summary.totalXp});
      }
      if (user && profile) {
        try {
          const today = getDateKey();
          if (activity) {
            await addDoc(collection(db, 'users', user.uid, 'activities'), {
              ownerId: user.uid,
              type: activity.type,
              title: activity.title.slice(0, VALIDATION_LIMITS.activityTitleMax),
              subject: activity.subject.slice(0, VALIDATION_LIMITS.subjectMax),
              topic: activity.topic.slice(0, VALIDATION_LIMITS.topicMax),
              dateKey: today,
              xpEarned: activity.xpEarned,
              coinsEarned: typeof reward?.coinsAwarded === 'number' ? reward.coinsAwarded : 0,
              referenceId: makeSafeId('xp'),
              createdAt: serverTimestamp(),
            });
          }
          const nextStreak = computeNextStreak(profile.lastActiveDate, profile.streakDays);
          const nextLongest = Math.max(profile.longestStreak, nextStreak);
          await updateDoc(doc(db, 'users', user.uid), {
            totalXp: profile.totalXp,
            coins: profile.coins,
            streakDays: nextStreak,
            longestStreak: nextLongest,
            lastActiveDate: today,
            updatedAt: serverTimestamp(),
          });
          await loadStudentData(user);
        } catch {
          // Authoritative server XP ledger is already saved safely
        }
      }
    },
    [user, profile, showXpNotification, loadStudentData],
  );

  const handleServerXpReward = useCallback(
    async (reward: {
      xpAwarded: number;
      coinsAwarded?: number;
      coins?: number;
      label: string;
      totalXp: number;
      previousLevel: number;
      leveledUp: boolean;
    }) => {
      if (typeof reward.coins === 'number') {
        setServerCoins(reward.coins);
      }
      showXpNotification(reward);
      await fetchXpSummary(user ?? undefined);
    },
    [showXpNotification, fetchXpSummary, user],
  );

  const handleCompleteTopic = useCallback(
    async (
      subject: string,
      topic: string,
    ): Promise<{ok: boolean; alreadyCompleted?: boolean; xpAwarded?: number; error?: string}> => {
      if (!user) return {ok: false, error: 'Please sign in first.'};
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/xp/complete-topic', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({subject, topic}),
        });
        const data = (await res.json().catch(() => ({}))) as {
          alreadyCompleted?: boolean;
          xpReward?: {
            awarded: boolean;
            xpAwarded: number;
            label: string;
            totalXp: number;
            previousLevel: number;
            leveledUp: boolean;
          };
          summary?: XpSummaryResponse;
          error?: string;
        };
        if (!res.ok || !data.summary) {
          return {ok: false, error: data.error || 'Could not complete this topic right now.'};
        }
        await handleXpUpdated(
          data.summary,
          data.xpReward?.awarded ? data.xpReward : undefined,
          data.xpReward?.awarded
            ? {
                type: 'topic_complete',
                title: `Completed topic: ${topic}`,
                subject,
                topic,
                xpEarned: data.xpReward.xpAwarded,
              }
            : undefined,
        );
        return {
          ok: true,
          alreadyCompleted: data.alreadyCompleted,
          xpAwarded: data.xpReward?.xpAwarded ?? 0,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to mark topic complete.',
        };
      }
    },
    [user, handleXpUpdated],
  );

  const handleReopenConversation = (conv: ConversationRecord) => {
    setActiveConversation(conv);
    setActiveRoute('tutor');
    setMobileMenuOpen(false);
  };

  const learningNav = [
    {id: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard},
    {id: 'tutor' as const, label: 'AI Tutor', icon: MessageSquare},
    {id: 'challenges' as const, label: 'Challenges', icon: Target},
    {id: 'analytics' as const, label: 'Analytics', icon: BarChart3},
    {id: 'achievements' as const, label: 'Achievements', icon: Trophy},
    {id: 'visual' as const, label: 'Visual Explorer', icon: Lightbulb},
    {id: 'materials' as const, label: 'Study Materials', icon: FileText},
    {id: 'history' as const, label: 'Learning History', icon: History},
  ].filter((item) => isRouteEnabledByFlags(item.id, featureFlags));

  const heroesNav = [
    {id: 'characters' as const, label: 'Character Collection', icon: Shield},
    {id: 'evolution' as const, label: 'Character Evolution', icon: Sparkles},
    {id: 'arena' as const, label: 'Fight Arena', icon: Swords},
    {id: 'royale' as const, label: 'Lucky Royale', icon: Crown},
    {id: 'shop' as const, label: 'Virtual Shop', icon: ShoppingBag},
  ].filter((item) => isRouteEnabledByFlags(item.id, featureFlags));

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between p-5">
      <div>
        <div className="flex items-center justify-center pb-5">
          <BotBrainLogo className="h-12 max-w-[184px]" />
        </div>

        {profile ? (
          <div className="mb-6 flex flex-col items-center text-center">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="h-16 w-16 rounded-full border-[1.5px] border-[#1E1D1B] object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FCECC2] font-display text-lg font-bold text-[#1E1D1B]">
                {getInitials(profile.displayName)}
              </div>
            )}
            <p className="mt-2.5 font-display text-base font-bold text-[#1E1D1B]">
              {profile.displayName}
            </p>
            <p className="text-xs font-semibold text-[#5C5851] tabular-nums">
              Level {xpSummary.levelInfo.level} · {profile.classLevel}
            </p>
          </div>
        ) : null}

        <nav aria-label="Learning modules" className="space-y-1">
          <p className="px-3 pb-1.5 text-[11px] font-extrabold tracking-wide text-[#8E887E]">
            LEARNING
          </p>
          {learningNav.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={cn(
                  'flex min-h-[42px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold whitespace-nowrap transition-colors',
                  active
                    ? 'border-[1.5px] border-[#1E1D1B] bg-[#FFF1C9] text-[#1E1D1B]'
                    : 'text-[#5C5851] hover:bg-[#FAF8F4] hover:text-[#1E1D1B]',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <nav aria-label="Heroes realm" className="mt-5 space-y-1 border-t border-dashed border-[#C8C2B7] pt-4">
          <p className="px-3 pb-1.5 text-[11px] font-extrabold tracking-wide text-[#8E887E]">
            HEROES & ARENA
          </p>
          {heroesNav.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={cn(
                  'flex min-h-[42px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold whitespace-nowrap transition-colors',
                  active
                    ? 'border-[1.5px] border-[#1E1D1B] bg-[#0F1D3A] text-[#F5C451]'
                    : 'text-[#5C5851] hover:bg-[#0F1D3A] hover:text-[#F5C451]',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-6 border-t border-dashed border-[#C8C2B7] pt-5">
          <p className="px-3 pb-1.5 text-[11px] font-extrabold tracking-wide text-[#8E887E]">
            ACCOUNT
          </p>
          <button
            type="button"
            onClick={() => navigate('profile')}
            className={cn(
              'flex min-h-[42px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold whitespace-nowrap transition-colors',
              activeRoute === 'profile'
                ? 'border-[1.5px] border-[#1E1D1B] bg-[#FFF1C9] text-[#1E1D1B]'
                : 'text-[#5C5851] hover:bg-[#FAF8F4] hover:text-[#1E1D1B]',
            )}
          >
            <Settings className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Profile / Settings</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setCookieModalOpen(true);
            }}
            className="flex min-h-[42px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold whitespace-nowrap text-[#5C5851] transition-colors hover:bg-[#FAF8F4] hover:text-[#1E1D1B]"
          >
            <Cookie className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Cookie Preferences</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void handleSignOut()}
        className="mt-6 flex min-h-[42px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold text-[#5C5851] transition-colors hover:bg-[#FEE2E2] hover:text-[#991B1B]"
      >
        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Sign out</span>
      </button>
    </div>
  );

  // Loading gate
  if (!authReady || (user && profileLoading)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#ECEAE5] p-6">
        <BotBrainLogo />
        <LoadingSpinner label="Loading Bot_ brain..." />
      </div>
    );
  }

  // Logged out — Module 1 Sign In
  if (!user) {
    return (
      <>
        <LoginScreen
          busy={authBusy}
          error={authError}
          onSignIn={() => void handleGoogleSignIn()}
          onClearError={() => setAuthError(null)}
          onOpenCookiePrefs={() => setCookieModalOpen(true)}
        />
        <CookieConsent
          visibleBanner={!localConsent}
          modalOpen={cookieModalOpen}
          initialAnalytics={localConsent?.analytics ?? false}
          initialPreferences={localConsent?.preferences ?? false}
          onSave={(a, p) => void handleSaveCookies(a, p)}
          onOpenModal={() => setCookieModalOpen(true)}
          onCloseModal={() => setCookieModalOpen(false)}
        />
      </>
    );
  }

  // Signed in, but profile fetch failed due to offline/network issue — allow retry without forcing onboarding
  if (!profile && profileLoadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#ECEAE5] p-6">
        <RetroCard className="w-full max-w-md p-7 text-center">
          <div className="mb-4 flex justify-center">
            <BotBrainLogo />
          </div>
          <h1 className="font-display text-xl font-bold text-[#1E1D1B]">
            Connection interrupted
          </h1>
          <p className="mt-2 text-sm text-[#5C5851]">{profileLoadError}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <RetroButton onClick={() => void handleRefreshData()} disabled={dataLoading}>
              {dataLoading ? 'Reconnecting...' : 'Retry Connection'}
            </RetroButton>
            <RetroButton variant="secondary" onClick={() => void handleSignOut()}>
              Sign out
            </RetroButton>
          </div>
        </RetroCard>
      </div>
    );
  }

  // Signed in but onboarding incomplete — Module 1 Onboarding
  if (!profile || !profile.onboardingComplete) {
    return (
      <>
        <OnboardingFlow
          defaultName={user.displayName || ''}
          initialAnalytics={localConsent?.analytics ?? false}
          initialPreferences={localConsent?.preferences ?? false}
          busy={onboardingBusy}
          error={onboardingError || dataError}
          onComplete={(payload) => void handleCompleteOnboarding(payload)}
          onSignOut={() => void handleSignOut()}
        />
        <CookieConsent
          visibleBanner={false}
          modalOpen={cookieModalOpen}
          initialAnalytics={localConsent?.analytics ?? false}
          initialPreferences={localConsent?.preferences ?? false}
          onSave={(a, p) => void handleSaveCookies(a, p)}
          onOpenModal={() => setCookieModalOpen(true)}
          onCloseModal={() => setCookieModalOpen(false)}
        />
      </>
    );
  }

  const cinematicFallback = (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#081124] p-6 text-amber-200">
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-amber-400 border-t-transparent" />
      <p className="text-sm font-bold tracking-wide">Loading Arena Experience...</p>
    </div>
  );

  // Non-destructive guard if an optional module is temporarily disabled via feature flags
  if (!isRouteEnabledByFlags(activeRoute, featureFlags)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#ECEAE5] p-6">
        <RetroCard className="w-full max-w-md p-7 text-center">
          <div className="mb-4 flex justify-center">
            <BotBrainLogo />
          </div>
          <h1 className="font-display text-xl font-bold text-[#1E1D1B]">
            Module temporarily paused
          </h1>
          <p className="mt-2 text-sm text-[#5C5851]">
            {ROUTE_TITLES[activeRoute]} is currently turned off for maintenance. All of your saved progress and study data remain safely stored.
          </p>
          <div className="mt-6 flex justify-center">
            <RetroButton onClick={() => navigate('dashboard')}>Back to Dashboard</RetroButton>
          </div>
        </RetroCard>
      </div>
    );
  }

  // Separate cinematic dark navy & gold presentation for Functions 8-12
  if (activeRoute === 'characters') {
    return (
      <ErrorBoundary
        variant="cinematic"
        resetKey={activeRoute}
        title="Could not load Character Collection"
        description="A module failed to load or hit a temporary issue. Retry or return to Dashboard."
        onBack={() => navigate('dashboard')}
      >
        <Suspense fallback={cinematicFallback}>
          <CharactersPage
            onBack={() => navigate('dashboard')}
            onOpenEvolution={(heroId) => {
              setEvolutionHeroId(heroId);
              navigate('evolution');
            }}
            onCharacterSelected={(heroId, coins) => {
              setEvolutionHeroId(heroId);
              setServerCoins(coins);
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeRoute === 'evolution') {
    return (
      <ErrorBoundary
        variant="cinematic"
        resetKey={activeRoute}
        title="Could not load Character Evolution"
        description="A module failed to load or hit a temporary issue. Retry or return to Dashboard."
        onBack={() => navigate('dashboard')}
      >
        <Suspense fallback={cinematicFallback}>
          <EvolutionPage
            initialHeroId={evolutionHeroId}
            onBack={() => navigate('dashboard')}
            onOpenCollection={() => navigate('characters')}
            onCoinsUpdated={(coins) => setServerCoins(coins)}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeRoute === 'arena') {
    return (
      <div
        className="arena-landscape-shell"
        data-orientation-locked={arenaOrientationLocked ? 'true' : 'false'}
      >
        <ErrorBoundary
          variant="cinematic"
          resetKey={activeRoute}
          title="Could not load 3D Fight Arena"
          description="A module failed to load or hit a temporary issue. Retry or return to Dashboard."
          onBack={() => navigate('dashboard')}
        >
          <Suspense fallback={cinematicFallback}>
            <ArenaPage
              profile={profile}
              materials={materials}
              preferredSubjects={profile.preferredSubjects}
              onBack={() => navigate('dashboard')}
              onOpenCollection={() => navigate('characters')}
              onOpenEvolution={() => navigate('evolution')}
              onOpenRoyale={() => navigate('royale')}
              onOpenShop={() => navigate('shop')}
              onCoinsUpdated={handleCoinsUpdated}
              onRefreshData={handleRefreshData}
              onRequestArenaFullscreen={enterArenaFullscreenAndLandscape}
              onExitArenaFullscreen={exitArenaFullscreenAndLandscape}
            />
          </Suspense>
        </ErrorBoundary>
      </div>
    );
  }

  if (activeRoute === 'royale') {
    return (
      <ErrorBoundary
        variant="cinematic"
        resetKey={activeRoute}
        title="Could not load Lucky Royale"
        description="A module failed to load or hit a temporary issue. Retry or return to Dashboard."
        onBack={() => navigate('dashboard')}
      >
        <Suspense fallback={cinematicFallback}>
          <LuckyRoyalePage
            onBack={() => navigate('dashboard')}
            onOpenArena={() => navigate('arena')}
            onOpenShop={() => navigate('shop')}
            onOpenCollection={() => navigate('characters')}
            onCoinsUpdated={handleCoinsUpdated}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (activeRoute === 'shop') {
    return (
      <ErrorBoundary
        variant="cinematic"
        resetKey={activeRoute}
        title="Could not load Virtual Shop"
        description="A module failed to load or hit a temporary issue. Retry or return to Dashboard."
        onBack={() => navigate('dashboard')}
      >
        <Suspense fallback={cinematicFallback}>
          <ShopPage
            onBack={() => navigate('dashboard')}
            onOpenArena={() => navigate('arena')}
            onOpenRoyale={() => navigate('royale')}
            onOpenCollection={() => navigate('characters')}
            onCoinsUpdated={handleCoinsUpdated}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <div className="min-h-screen bg-[#ECEAE5] p-0 transition-colors dark:bg-[#161412] sm:p-4 lg:p-6">
      <div className="mx-auto flex min-h-screen max-w-[1440px] overflow-hidden bg-white transition-colors dark:bg-[#211E1A] sm:min-h-[calc(100vh-2rem)] sm:rounded-[24px] sm:border-[1.5px] sm:border-[#1E1D1B] sm:shadow-[0_6px_0_rgba(30,29,27,0.08)] dark:sm:border-[#4A433A] lg:min-h-[calc(100vh-3rem)]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 bg-white dark:bg-[#211E1A] lg:block dashed-divider-r">
          {renderSidebarContent()}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <div
            className="fixed inset-0 z-40 flex bg-[#1E1D1B]/45 lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="relative h-full w-72 max-w-[85vw] overflow-y-auto border-r-[1.5px] border-[#1E1D1B] bg-white dark:border-[#4A433A] dark:bg-[#211E1A]"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="absolute top-3 right-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#5C5851] hover:bg-[#FAF8F4] dark:text-[#C2B8AA] dark:hover:bg-[#2F2A24]"
              >
                <X className="h-5 w-5" />
              </button>
              {renderSidebarContent()}
            </div>
          </div>
        ) : null}

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Header */}
          <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b-[1.5px] border-dashed border-[#C8C2B7] bg-white px-4 dark:border-[#3F3830] dark:bg-[#211E1A] sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] text-[#1E1D1B] dark:border-[#4A433A] dark:bg-[#2A2622] dark:text-[#F5EFE6] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="lg:hidden">
                <BotBrainLogo compact className="h-8 max-w-[120px]" />
              </div>
              <h1 className="hidden font-display text-xl font-bold text-[#1E1D1B] dark:text-[#F5EFE6] sm:block">
                {ROUTE_TITLES[activeRoute]}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={themeMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] text-[#1E1D1B] transition-colors hover:bg-[#FCECC2] dark:border-[#4A433A] dark:bg-[#2A2622] dark:text-[#FBBF24] dark:hover:bg-[#3A332B]"
              >
                {themeMode === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <NotificationInbox
                items={notifications}
                onMarkAllRead={handleMarkAllRead}
                onDismiss={handleDismissNotification}
                onClearAll={handleClearAllNotifications}
              />
              <button
                type="button"
                onClick={() => navigate('profile')}
                className="flex cursor-pointer items-center gap-2 rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FCECC2] px-3 py-1.5 text-xs font-extrabold text-[#1E1D1B] transition-colors hover:bg-[#FFE194] whitespace-nowrap dark:border-[#B45309] dark:bg-[#3B2C13] dark:text-[#FDE68A] dark:hover:bg-[#4A3616]"
              >
                <span className="tabular-nums">
                  Lv.{xpSummary.levelInfo.level}/{xpSummary.levelInfo.maxLevel ?? 20}
                </span>
                <span aria-hidden="true" className="text-[#8E887E] dark:text-[#C8B289]">·</span>
                <span className="tabular-nums">{xpSummary.totalXp.toLocaleString()} XP</span>
                <span aria-hidden="true" className="hidden text-[#8E887E] sm:inline dark:text-[#C8B289]">·</span>
                <span className="hidden max-w-[120px] truncate sm:inline">{profile.displayName}</span>
              </button>
            </div>
          </header>

          {!isOnline ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-2 border-b-[1.5px] border-[#92400E] bg-[#FCECC2] px-4 py-1.5 text-xs font-extrabold text-[#78350F] dark:border-[#B45309] dark:bg-[#3A280E] dark:text-[#FDE68A]"
            >
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Offline mode — viewing cached study data until your connection returns.</span>
            </div>
          ) : null}

          {/* Active Page Body */}
          <main className="flex-1 overflow-y-auto p-4 sm:p-6">
            {dataError ? (
              <ErrorBanner
                message={dataError}
                onDismiss={() => setDataError(null)}
                className="mb-4"
              />
            ) : null}

            <h1 className="mb-4 font-display text-2xl font-bold text-[#1E1D1B] sm:hidden">
              {ROUTE_TITLES[activeRoute]}
            </h1>

            <ErrorBoundary
              variant="inline"
              resetKey={activeRoute}
              title={`Could not load ${ROUTE_TITLES[activeRoute]}`}
              description="Check your connection and retry, or switch to another learning tab."
            >
              <Suspense
                fallback={
                  <div className="flex min-h-[280px] items-center justify-center">
                    <LoadingSpinner label={`Loading ${ROUTE_TITLES[activeRoute]}...`} />
                  </div>
                }
              >
                {activeRoute === 'dashboard' ? (
                  <DashboardPage
                    profile={profile}
                    xpSummary={xpSummary}
                    serverCoins={serverCoins}
                    conversations={conversations}
                    materials={materials}
                    activities={activities}
                    onNavigate={navigate}
                  />
                ) : null}

                {activeRoute === 'tutor' ? (
                  <TutorPage
                    profile={profile}
                    materials={materials}
                    activeConversation={activeConversation}
                    preselectedMaterialId={preselectedMaterialId}
                    preselectedSubject={preselectedSubject}
                    preselectedTopic={preselectedTopic}
                    onClearPreselectedMaterial={() => setPreselectedMaterialId(null)}
                    onClearPreselectedTopic={() => {
                      setPreselectedSubject(null);
                      setPreselectedTopic(null);
                    }}
                    onSelectConversation={setActiveConversation}
                    onAddCustomSubject={handleAddCustomSubject}
                    onServerXpReward={handleServerXpReward}
                    onRefreshData={handleRefreshData}
                  />
                ) : null}

                {activeRoute === 'challenges' ? (
                  <ChallengesPage
                    profile={profile}
                    xpSummary={xpSummary}
                    serverCoins={serverCoins}
                    onAddCustomSubject={handleAddCustomSubject}
                    onXpUpdated={handleXpUpdated}
                  />
                ) : null}

                {activeRoute === 'analytics' ? (
                  <AnalyticsPage onNavigate={navigate} />
                ) : null}

                {activeRoute === 'achievements' ? (
                  <AchievementsPage onCoinsUpdated={handleCoinsUpdated} />
                ) : null}

                {activeRoute === 'visual' ? (
                  <VisualExplorerPage
                    profile={profile}
                    onAddCustomSubject={handleAddCustomSubject}
                    onAskTutorAboutTopic={handleAskTutorAboutTopic}
                    onCompleteTopic={handleCompleteTopic}
                    onRefreshData={handleRefreshData}
                  />
                ) : null}

                {activeRoute === 'materials' ? (
                  <MaterialsPage
                    profile={profile}
                    materials={materials}
                    loading={dataLoading}
                    onAskAboutMaterial={handleAskAboutMaterial}
                    onAddCustomSubject={handleAddCustomSubject}
                    onRefreshData={handleRefreshData}
                  />
                ) : null}

                {activeRoute === 'history' ? (
                  <HistoryPage
                    customSubjects={profile.preferredSubjects}
                    xpTransactions={xpSummary.transactions}
                    conversations={conversations}
                    materials={materials}
                    activities={activities}
                    onReopenConversation={handleReopenConversation}
                    onOpenMaterials={() => navigate('materials')}
                    onAskAboutMaterial={handleAskAboutMaterial}
                  />
                ) : null}

                {activeRoute === 'profile' ? (
                  <ProfileSettingsPage
                    profile={profile}
                    xpSummary={xpSummary}
                    onOpenCookieModal={() => setCookieModalOpen(true)}
                    onRefreshData={handleRefreshData}
                  />
                ) : null}
              </Suspense>
            </ErrorBoundary>
          </main>
        </div>
      </div>

      <LevelUpModal payload={levelUpPayload} onClose={() => setLevelUpPayload(null)} />
      <XpToast toast={xpToast} onDismiss={() => setXpToast(null)} />

      <CookieConsent
        visibleBanner={!localConsent}
        modalOpen={cookieModalOpen}
        initialAnalytics={profile.cookieConsent?.analytics ?? localConsent?.analytics ?? false}
        initialPreferences={profile.cookieConsent?.preferences ?? localConsent?.preferences ?? false}
        onSave={(a, p) => void handleSaveCookies(a, p)}
        onOpenModal={() => setCookieModalOpen(true)}
        onCloseModal={() => setCookieModalOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <BotBrainApp />
      </ToastProvider>
    </ErrorBoundary>
  );
}
