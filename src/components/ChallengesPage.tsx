import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Coins,
  Flame,
  HelpCircle,
  History,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  CustomSubjectAdder,
  ErrorBanner,
  INPUT_CLASS,
  LoadingSpinner,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import {LevelProgressCard} from '@/src/components/XpHistoryCard';
import {getIdToken} from '@/src/lib/firebase';
import type {
  ChallengeCategory,
  ChallengeDifficulty,
  ChallengeItem,
  ChallengesResponse,
  UserProfile,
} from '@/src/lib/types';
import {cn, mergeSubjectOptions} from '@/src/lib/utils';
import {
  LEVEL_TABLE_PREVIEW,
  XP_REWARDS,
  type ActiveQuizPublic,
  type LevelUpPayload,
  type XpSummaryResponse,
} from '@/src/lib/xp';

interface ChallengesPageProps {
  profile: UserProfile;
  xpSummary: XpSummaryResponse;
  serverCoins: number;
  onAddCustomSubject: (subject: string) => Promise<{ok: boolean; error?: string}>;
  onXpUpdated: (
    summary: XpSummaryResponse,
    reward?: {
      xpAwarded: number;
      coinsAwarded?: number;
      coins?: number;
      label: string;
      leveledUp?: boolean;
      previousLevel?: number;
      totalXp?: number;
      bonusXpAwarded?: number;
    },
    activity?: {
      type: 'practice_quiz' | 'daily_challenge' | 'topic_complete' | 'weekly_goal';
      title: string;
      subject: string;
      topic: string;
      xpEarned: number;
    },
  ) => Promise<void>;
  onLevelUp?: (payload: LevelUpPayload) => void;
}

type ChallengesTab = 'missions' | 'quizzes' | 'history';

const DIFFICULTY_STYLES: Record<ChallengeDifficulty, string> = {
  Easy: 'bg-[#DCF4E3] text-[#14532D] border-[#166534]',
  Medium: 'bg-[#FCECC2] text-[#78350F] border-[#B45309]',
  Hard: 'bg-[#FCD5CE] text-[#7F1D1D] border-[#991B1B]',
};

const CATEGORY_LABELS: Record<ChallengeCategory, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  subject: 'Subject',
};

function formatShortExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Current period';
  const diffMs = date.getTime() - Date.now();
  if (diffMs <= 0) return 'Expiring soon';
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours >= 48) {
    return `${Math.ceil(hours / 24)} days left`;
  }
  if (hours >= 1) {
    return `${hours}h left`;
  }
  return `${Math.max(1, Math.ceil(diffMs / 60_000))}m left`;
}

export function ChallengesPage({
  profile,
  xpSummary,
  serverCoins,
  onAddCustomSubject,
  onXpUpdated,
}: ChallengesPageProps) {
  const [activeTab, setActiveTab] = useState<ChallengesTab>('missions');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ChallengeCategory>('all');
  const [historyFilter, setHistoryFilter] = useState<'completed' | 'expired'>('completed');

  const [challengesData, setChallengesData] = useState<ChallengesResponse | null>(null);
  const [loadingChallenges, setLoadingChallenges] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [challengeNotice, setChallengeNotice] = useState<string | null>(null);

  const [subject, setSubject] = useState<string>(profile.preferredSubjects[0] || 'Science');
  const [topicInput, setTopicInput] = useState('');
  const [showSubjectAdder, setShowSubjectAdder] = useState(false);

  const [completeTopicSubject, setCompleteTopicSubject] = useState<string>(
    profile.preferredSubjects[0] || 'Science',
  );
  const [completeTopicName, setCompleteTopicName] = useState('');
  const [completingTopic, setCompletingTopic] = useState(false);
  const [topicNotice, setTopicNotice] = useState<string | null>(null);

  const [claimingWeekly, setClaimingWeekly] = useState(false);

  const [activeQuiz, setActiveQuiz] = useState<ActiveQuizPublic | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<number[]>([]);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subjectOptions = mergeSubjectOptions([
    ...profile.preferredSubjects,
    ...(subject ? [subject] : []),
  ]);

  const loadChallenges = useCallback(async () => {
    setLoadingChallenges(true);
    try {
      const token = await getIdToken();
      const query = profile.preferredSubjects.length
        ? `?subjects=${encodeURIComponent(profile.preferredSubjects.slice(0, 4).join(','))}`
        : '';
      const response = await fetch(`/api/challenges${query}`, {
        headers: {Authorization: `Bearer ${token}`},
      });
      const data = (await response.json().catch(() => ({}))) as ChallengesResponse & {error?: string};
      if (!response.ok) {
        setError(data.error || 'Could not load learning challenges right now.');
        return;
      }
      setChallengesData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load learning challenges.');
    } finally {
      setLoadingChallenges(false);
    }
  }, [profile.preferredSubjects]);

  useEffect(() => {
    void loadChallenges();
  }, [loadChallenges]);

  const handleClaimChallenge = async (challenge: ChallengeItem) => {
    if (!challenge.completed || challenge.claimed || claimingId) return;
    setError(null);
    setChallengeNotice(null);
    setClaimingId(challenge.id);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/challenges/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          challengeId: challenge.id,
          subjects: profile.preferredSubjects.slice(0, 4),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        xpReward?: {
          awarded: boolean;
          duplicate: boolean;
          xpAwarded: number;
          coinsAwarded?: number;
          coins?: number;
          label: string;
          totalXp: number;
          previousLevel: number;
          leveledUp: boolean;
        };
        challengesData?: ChallengesResponse;
        summary?: XpSummaryResponse;
        error?: string;
      };
      if (!response.ok || !data.challengesData || !data.summary) {
        setError(data.error || 'Could not claim this challenge reward right now.');
        return;
      }
      setChallengesData(data.challengesData);
      if (data.xpReward?.duplicate) {
        setChallengeNotice(`"${challenge.title}" was already claimed — duplicate rewards are blocked.`);
      } else if (data.xpReward?.awarded) {
        setChallengeNotice(
          `Claimed "${challenge.title}"! +${data.xpReward.xpAwarded} XP and +${data.xpReward.coinsAwarded ?? challenge.coinReward} coins added.`,
        );
        await onXpUpdated(data.summary, data.xpReward, {
          type: challenge.category === 'weekly' ? 'weekly_goal' : 'daily_challenge',
          title: `Challenge: ${challenge.title}`,
          subject: challenge.subject,
          topic: challenge.difficulty,
          xpEarned: data.xpReward.xpAwarded,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim challenge reward.');
    } finally {
      setClaimingId(null);
    }
  };

  const startQuiz = async (kind: 'practice_quiz' | 'daily_challenge') => {
    if (generatingQuiz || submittingQuiz) return;
    setError(null);
    setActiveTab('quizzes');
    setGeneratingQuiz(true);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          kind,
          subject,
          topic: kind === 'practice_quiz' ? topicInput.trim() : '',
          student: {
            age: profile.age,
            classLevel: profile.classLevel,
          },
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        quiz?: ActiveQuizPublic;
        error?: string;
      };
      if (!response.ok || !data.quiz) {
        setError(data.error || 'Could not start quiz right now.');
        return;
      }
      setActiveQuiz(data.quiz);
      setSelectedAnswers(new Array(data.quiz.questions.length).fill(-1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start quiz right now.');
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const submitQuiz = async () => {
    if (!activeQuiz || submittingQuiz) return;
    if (selectedAnswers.some((a) => a < 0)) {
      setError('Please pick an answer for every question before submitting.');
      return;
    }
    setError(null);
    setSubmittingQuiz(true);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/quiz/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          quizId: activeQuiz.quizId,
          answers: selectedAnswers,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        quiz?: ActiveQuizPublic;
        xpReward?: {
          awarded: boolean;
          duplicate: boolean;
          xpAwarded: number;
          coinsAwarded?: number;
          coins?: number;
          bonusXpAwarded?: number;
          label: string;
          totalXp: number;
          previousLevel: number;
          leveledUp: boolean;
        };
        summary?: XpSummaryResponse;
        error?: string;
      };
      if (!response.ok || !data.quiz || !data.summary) {
        setError(data.error || 'Could not submit your quiz right now.');
        return;
      }
      setActiveQuiz(data.quiz);
      await onXpUpdated(
        data.summary,
        data.xpReward?.awarded ? data.xpReward : undefined,
        data.xpReward?.awarded
          ? {
              type: activeQuiz.kind,
              title: `${activeQuiz.title} (${data.quiz.scorePercent ?? 0}%)`,
              subject: activeQuiz.subject,
              topic: activeQuiz.topic,
              xpEarned: data.xpReward.xpAwarded,
            }
          : undefined,
      );
      void loadChallenges();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit quiz right now.');
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleCompleteTopic = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanTopic = completeTopicName.trim();
    if (!cleanTopic || completingTopic) return;
    setError(null);
    setTopicNotice(null);
    setCompletingTopic(true);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/xp/complete-topic', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({subject: completeTopicSubject, topic: cleanTopic}),
      });
      const data = (await response.json().catch(() => ({}))) as {
        alreadyCompleted?: boolean;
        xpReward?: {
          awarded: boolean;
          xpAwarded: number;
          coinsAwarded?: number;
          coins?: number;
          label: string;
          totalXp: number;
          previousLevel: number;
          leveledUp: boolean;
        };
        summary?: XpSummaryResponse;
        error?: string;
      };
      if (!response.ok || !data.summary) {
        setError(data.error || 'Could not record topic completion.');
        return;
      }
      if (data.alreadyCompleted) {
        setTopicNotice(`"${cleanTopic}" (${completeTopicSubject}) is already marked complete — no duplicate XP awarded.`);
      } else {
        setCompleteTopicName('');
        setTopicNotice(
          `Marked "${cleanTopic}" complete! +${data.xpReward?.xpAwarded ?? 25} XP and +${data.xpReward?.coinsAwarded ?? 8} coins added.`,
        );
        await onXpUpdated(
          data.summary,
          data.xpReward,
          data.xpReward?.awarded
            ? {
                type: 'topic_complete',
                title: `Completed topic: ${cleanTopic}`,
                subject: completeTopicSubject,
                topic: cleanTopic,
                xpEarned: data.xpReward.xpAwarded,
              }
            : undefined,
        );
        void loadChallenges();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save topic completion.');
    } finally {
      setCompletingTopic(false);
    }
  };

  const handleClaimWeekly = async () => {
    if (claimingWeekly) return;
    setError(null);
    setClaimingWeekly(true);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/xp/claim-weekly-goal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = (await response.json().catch(() => ({}))) as {
        xpReward?: {
          awarded: boolean;
          xpAwarded: number;
          coinsAwarded?: number;
          coins?: number;
          label: string;
          totalXp: number;
          previousLevel: number;
          leveledUp: boolean;
        };
        summary?: XpSummaryResponse;
        error?: string;
      };
      if (!response.ok || !data.summary) {
        setError(data.error || 'Could not claim weekly bonus right now.');
        return;
      }
      await onXpUpdated(
        data.summary,
        data.xpReward?.awarded ? data.xpReward : undefined,
        data.xpReward?.awarded
          ? {
              type: 'weekly_goal',
              title: `Weekly Learning Goal (${data.summary.weeklyProgress.weekKey})`,
              subject: 'General',
              topic: '',
              xpEarned: data.xpReward.xpAwarded,
            }
          : undefined,
      );
      void loadChallenges();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim weekly bonus.');
    } finally {
      setClaimingWeekly(false);
    }
  };

  const filteredChallenges = useMemo(() => {
    const list = challengesData?.challenges ?? [];
    if (categoryFilter === 'all') return list;
    return list.filter((c) => c.category === categoryFilter);
  }, [challengesData, categoryFilter]);

  const weeklyPct = Math.min(
    100,
    Math.round((xpSummary.weeklyProgress.completedCount / xpSummary.weeklyProgress.targetCount) * 100),
  );

  return (
    <div className="space-y-6">
      {/* Summary Header Bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <LevelProgressCard levelInfo={xpSummary.levelInfo} compact />
        </div>
        <RetroCard tone="amber" className="flex flex-col justify-between p-4 lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wide text-[#78350F]">
              Challenge Rewards
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#1E1D1B] bg-white px-2 py-0.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
              <Coins className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
              {challengesData?.coins ?? serverCoins} coins
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-[#1E1D1B] bg-white px-2 py-1.5">
              <p className="font-display text-lg font-bold text-[#1E1D1B] tabular-nums">
                {challengesData?.stats.activeCount ?? 0}
              </p>
              <p className="text-[10px] font-bold text-[#5C5851]">Active</p>
            </div>
            <div className="rounded-xl border border-[#1E1D1B] bg-[#DCF4E3] px-2 py-1.5">
              <p className="font-display text-lg font-bold text-[#14532D] tabular-nums">
                {challengesData?.stats.claimableCount ?? 0}
              </p>
              <p className="text-[10px] font-bold text-[#166534]">Ready</p>
            </div>
            <div className="rounded-xl border border-[#1E1D1B] bg-white px-2 py-1.5">
              <p className="font-display text-lg font-bold text-[#1E1D1B] tabular-nums">
                {challengesData?.stats.completedCount ?? 0}
              </p>
              <p className="text-[10px] font-bold text-[#5C5851]">Claimed</p>
            </div>
          </div>
        </RetroCard>
      </div>

      {/* Main Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {([
            ['missions', 'Active Challenges', Trophy],
            ['quizzes', 'Quizzes & Topics', HelpCircle],
            ['history', 'History', History],
          ] as const).map(([key, label, Icon]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-[1.5px] border-[#1E1D1B] px-3.5 py-2 text-xs font-extrabold transition-colors',
                  active ? 'bg-[#FFE194] text-[#1E1D1B] shadow-[2px_2px_0_#1E1D1B]' : 'bg-white text-[#45413B] hover:bg-[#FAF8F4]',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void loadChallenges()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white px-3 py-1.5 text-xs font-extrabold text-[#45413B] hover:bg-[#FAF8F4]"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', loadingChallenges && 'animate-spin')} aria-hidden="true" />
          Refresh Progress
        </button>
      </div>

      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
      {challengeNotice ? (
        <div className="rounded-xl border-[1.5px] border-[#166534] bg-[#DCF4E3] px-4 py-2.5 text-xs font-extrabold text-[#14532D]">
          {challengeNotice}
        </div>
      ) : null}

      {/* TAB 1: Active Daily / Weekly / Subject Challenges */}
      {activeTab === 'missions' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', 'All Challenges'],
                ['daily', 'Daily'],
                ['weekly', 'Weekly'],
                ['subject', 'Subject-Specific'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategoryFilter(key)}
                  className={cn(
                    'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition-colors',
                    categoryFilter === key
                      ? 'border-[#1E1D1B] bg-[#1E1D1B] text-white'
                      : 'border-[#C8C2B7] bg-white text-[#45413B] hover:bg-[#FAF8F4]',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[11px] font-semibold text-[#5C5851]">
              Rewards require verified completion — never awarded just for opening.
            </p>
          </div>

          {loadingChallenges ? (
            <RetroCard tone="white" className="py-12">
              <LoadingSpinner label="Checking your live challenge progress..." />
            </RetroCard>
          ) : filteredChallenges.length === 0 ? (
            <RetroCard tone="white" className="py-12 text-center">
              <Trophy className="mx-auto h-8 w-8 text-[#9C9588]" aria-hidden="true" />
              <h3 className="mt-3 font-display text-lg font-bold text-[#1E1D1B]">
                No challenges in this category right now
              </h3>
              <p className="mt-1 text-xs text-[#5C5851]">
                Switch filters or complete a Practice Quiz to unlock new milestones.
              </p>
            </RetroCard>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredChallenges.map((challenge) => {
                const pct = Math.min(
                  100,
                  Math.round((challenge.currentProgress / challenge.targetProgress) * 100),
                );
                const ready = challenge.completed && !challenge.claimed;
                return (
                  <RetroCard
                    key={challenge.id}
                    tone={challenge.claimed ? 'mint' : ready ? 'amber' : 'white'}
                    className="flex flex-col justify-between p-5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-[#1E1D1B] bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#1E1D1B]">
                            {CATEGORY_LABELS[challenge.category]}
                          </span>
                          <span
                            className={cn(
                              'rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase',
                              DIFFICULTY_STYLES[challenge.difficulty],
                            )}
                          >
                            {challenge.difficulty}
                          </span>
                          {challenge.subject !== 'General' ? (
                            <span className="rounded-md border border-[#93C5FD] bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-extrabold text-[#1E40AF]">
                              {challenge.subject}
                            </span>
                          ) : null}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5C5851]">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatShortExpiry(challenge.expiresAt)}
                        </span>
                      </div>

                      <h3 className="mt-3 font-display text-lg font-bold text-[#1E1D1B]">
                        {challenge.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#45413B]">
                        {challenge.description}
                      </p>
                      <p className="mt-2 rounded-lg border border-dashed border-[#C8C2B7] bg-[#FAF8F4] px-2.5 py-1.5 text-[11px] font-bold text-[#1E1D1B]">
                        Objective: {challenge.objective}
                      </p>

                      <div className="mt-3">
                        <div className="mb-1 flex items-center justify-between text-[11px] font-extrabold text-[#1E1D1B] tabular-nums">
                          <span>Progress</span>
                          <span>
                            {challenge.currentProgress} / {challenge.targetProgress} ({pct}%)
                          </span>
                        </div>
                        <div className="h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[#1E1D1B] bg-white">
                          <div
                            className={cn(
                              'h-full rounded-full transition-all duration-300',
                              challenge.claimed
                                ? 'bg-[#16A34A]'
                                : ready
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#3B82F6]',
                            )}
                            style={{width: `${pct}%`}}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#D4CFC6] pt-3">
                      <div className="flex items-center gap-2 text-xs font-extrabold tabular-nums">
                        <span className="rounded-lg border border-[#1E1D1B] bg-white px-2 py-1 text-[#B45309]">
                          +{challenge.xpReward} XP
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg border border-[#1E1D1B] bg-white px-2 py-1 text-[#1E1D1B]">
                          <Coins className="h-3 w-3 text-[#D97706]" aria-hidden="true" />
                          +{challenge.coinReward}
                        </span>
                      </div>

                      {challenge.claimed ? (
                        <span className="inline-flex items-center gap-1 rounded-xl border-[1.5px] border-[#166534] bg-[#DCF4E3] px-3 py-1.5 text-xs font-extrabold text-[#14532D]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Claimed
                        </span>
                      ) : ready ? (
                        <RetroButton
                          size="sm"
                          disabled={claimingId === challenge.id}
                          onClick={() => void handleClaimChallenge(challenge)}
                        >
                          {claimingId === challenge.id ? 'Claiming...' : 'Claim Reward'}
                        </RetroButton>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveTab('quizzes')}
                          className="cursor-pointer rounded-xl border-[1.5px] border-[#C8C2B7] bg-white px-3 py-1.5 text-xs font-extrabold text-[#5C5851] hover:border-[#1E1D1B] hover:text-[#1E1D1B]"
                        >
                          Go Practice →
                        </button>
                      )}
                    </div>
                  </RetroCard>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: Quizzes, Daily Quiz, Complete Topic, Weekly Goal */}
      {activeTab === 'quizzes' ? (
        generatingQuiz ? (
          <RetroCard tone="white" className="py-14">
            <LoadingSpinner label="Preparing your server-graded questions..." />
          </RetroCard>
        ) : activeQuiz ? (
          <RetroCard tone="white" className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-[#C8C2B7] pb-4">
              <div>
                <p className="text-xs font-extrabold tracking-wide text-[#B45309]">
                  {activeQuiz.kind === 'daily_challenge' ? 'DAILY LEARNING CHALLENGE' : 'PRACTICE QUIZ'} ·{' '}
                  {activeQuiz.subject.toUpperCase()}
                </p>
                <h2 className="mt-0.5 font-display text-2xl font-bold text-[#1E1D1B]">
                  {activeQuiz.title}
                </h2>
              </div>
              <RetroButton
                variant="secondary"
                size="sm"
                onClick={() => {
                  setActiveQuiz(null);
                  setError(null);
                }}
              >
                Back to Quizzes
              </RetroButton>
            </div>

            {activeQuiz.submitted ? (
              <div className="mt-5 space-y-5">
                <div
                  className={cn(
                    'rounded-2xl border-[1.5px] border-[#1E1D1B] p-4 sm:flex sm:items-center sm:justify-between',
                    (activeQuiz.scorePercent ?? 0) >= 80 ? 'bg-[#DCF4E3]' : 'bg-[#FCECC2]',
                  )}
                >
                  <div>
                    <p className="font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
                      Score: {activeQuiz.scorePercent}% ({activeQuiz.correctCount}/{activeQuiz.totalQuestions})
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-[#45413B]">
                      {(activeQuiz.scorePercent ?? 0) >= 80 && activeQuiz.kind === 'practice_quiz'
                        ? 'Great accuracy! You unlocked the +20 bonus XP reward.'
                        : 'Graded and verified on the server. Duplicate submissions award no extra XP.'}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 sm:mt-0">
                    <span className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-white px-3 py-1.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                      +{activeQuiz.xpAwarded ?? 0} XP
                    </span>
                    {(activeQuiz.bonusXpAwarded ?? 0) > 0 ? (
                      <span className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FFE194] px-3 py-1.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                        +{activeQuiz.bonusXpAwarded} Bonus XP
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-3">
                  {(activeQuiz.gradedQuestions || []).map((q, idx) => (
                    <div
                      key={q.id}
                      className={cn(
                        'rounded-2xl border-[1.5px] border-[#1E1D1B] p-4',
                        q.isCorrect ? 'bg-[#F3FCF6]' : 'bg-[#FFF5F5]',
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        {q.isCorrect ? (
                          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#15803D]" />
                        ) : (
                          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-extrabold text-[#1E1D1B]">
                            {idx + 1}. {q.prompt}
                          </p>
                          <p className="mt-1.5 text-xs font-bold text-[#45413B]">
                            Your answer: <span className="text-[#1E1D1B]">{q.options[q.selectedIndex] ?? '—'}</span>
                            {!q.isCorrect ? (
                              <>
                                {' '}
                                · Correct: <span className="text-[#15803D]">{q.options[q.correctIndex]}</span>
                              </>
                            ) : null}
                          </p>
                          {q.explanation ? (
                            <p className="mt-1 text-xs leading-relaxed text-[#5C5851]">{q.explanation}</p>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                {activeQuiz.questions.map((q, qIdx) => (
                  <div key={q.id} className="rounded-2xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-4">
                    <p className="text-sm font-extrabold text-[#1E1D1B]">
                      {qIdx + 1}. {q.prompt}
                    </p>
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {q.options.map((opt, oIdx) => {
                        const chosen = selectedAnswers[qIdx] === oIdx;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() =>
                              setSelectedAnswers((prev) =>
                                prev.map((val, idx) => (idx === qIdx ? oIdx : val)),
                              )
                            }
                            className={cn(
                              'cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] px-3.5 py-2.5 text-left text-xs font-bold transition-colors',
                              chosen ? 'bg-[#FFE194] text-[#1E1D1B]' : 'bg-white text-[#45413B] hover:bg-[#FFF4D6]',
                            )}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <p className="text-xs font-semibold text-[#5C5851]">
                    Answers are graded on the server to keep XP & coins fair.
                  </p>
                  <RetroButton onClick={() => void submitQuiz()} disabled={submittingQuiz}>
                    {submittingQuiz ? 'Grading...' : 'Submit & Claim XP'}
                  </RetroButton>
                </div>
              </div>
            )}
          </RetroCard>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <RetroCard tone="white" className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="challenge-subject" className="text-xs font-extrabold text-[#1E1D1B]">
                    Choose subject for quizzes & challenges
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowSubjectAdder((prev) => !prev)}
                    className="cursor-pointer text-[11px] font-extrabold text-[#B45309] hover:underline"
                  >
                    {showSubjectAdder ? 'Close' : '+ New subject'}
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <select
                    id="challenge-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {subjectOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    placeholder="Optional topic for Practice Quiz"
                    maxLength={100}
                    className={INPUT_CLASS}
                  />
                </div>
                {showSubjectAdder ? (
                  <div className="mt-3 rounded-xl border-[1.5px] border-dashed border-[#C8C2B7] bg-[#FAF8F4] p-3">
                    <CustomSubjectAdder
                      compact
                      existingSubjects={profile.preferredSubjects}
                      onAdd={async (newSubject) => {
                        const res = await onAddCustomSubject(newSubject);
                        if (res.ok) {
                          setSubject(newSubject);
                          setCompleteTopicSubject(newSubject);
                          setShowSubjectAdder(false);
                        }
                        return res;
                      }}
                    />
                  </div>
                ) : null}
              </RetroCard>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <RetroCard tone="amber" className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-white">
                        <Flame className="h-5 w-5 text-[#B45309]" aria-hidden="true" />
                      </div>
                      <span className="rounded-lg border border-[#1E1D1B] bg-white px-2 py-0.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                        +{XP_REWARDS.daily_challenge} XP · +15 coins
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-lg font-bold text-[#1E1D1B]">
                      Daily Challenge Quiz
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#45413B]">
                      3 quick questions tailored to {profile.classLevel}. Once per day.
                    </p>
                  </div>
                  <div className="mt-4">
                    {xpSummary.dailyChallengeStatus.completed ? (
                      <div className="rounded-xl border-[1.5px] border-[#166534] bg-[#DCF4E3] px-3 py-2 text-center text-xs font-extrabold text-[#14532D] tabular-nums">
                        Completed today · {xpSummary.dailyChallengeStatus.scorePercent ?? 0}%
                      </div>
                    ) : (
                      <RetroButton onClick={() => void startQuiz('daily_challenge')} className="w-full">
                        Start Daily Challenge
                      </RetroButton>
                    )}
                  </div>
                </RetroCard>

                <RetroCard tone="sky" className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-white">
                        <HelpCircle className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
                      </div>
                      <span className="rounded-lg border border-[#1E1D1B] bg-white px-2 py-0.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                        +{XP_REWARDS.practice_quiz} XP · +10 coins
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-lg font-bold text-[#1E1D1B]">
                      Practice Quiz
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#45413B]">
                      4 questions on {subject}. Score 80%+ for +{XP_REWARDS.quiz_high_score_bonus} bonus XP & +10 coins!
                    </p>
                  </div>
                  <div className="mt-4">
                    <RetroButton onClick={() => void startQuiz('practice_quiz')} className="w-full">
                      Generate Practice Quiz
                    </RetroButton>
                  </div>
                </RetroCard>
              </div>

              <RetroCard tone="mint" className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#1E1D1B]">
                    <Target className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
                    Complete a Learning Topic
                  </h3>
                  <span className="rounded-lg border border-[#1E1D1B] bg-white px-2 py-0.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                    +{XP_REWARDS.topic_complete} XP · +8 coins
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#45413B]">
                  Each unique subject + topic pair can be completed once for +{XP_REWARDS.topic_complete} XP.
                </p>

                <form onSubmit={(e) => void handleCompleteTopic(e)} className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <select
                    aria-label="Topic subject"
                    value={completeTopicSubject}
                    onChange={(e) => setCompleteTopicSubject(e.target.value)}
                    className={cn(INPUT_CLASS, 'sm:col-span-4')}
                  >
                    {subjectOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={completeTopicName}
                    onChange={(e) => setCompleteTopicName(e.target.value)}
                    placeholder="Topic you mastered (e.g., Fractions)"
                    maxLength={100}
                    className={cn(INPUT_CLASS, 'sm:col-span-5')}
                  />
                  <RetroButton
                    type="submit"
                    disabled={completingTopic || completeTopicName.trim().length < 2}
                    className="sm:col-span-3"
                  >
                    {completingTopic ? 'Saving...' : 'Complete'}
                  </RetroButton>
                </form>

                {topicNotice ? (
                  <p className="mt-2.5 rounded-xl border border-[#1E1D1B] bg-white px-3 py-2 text-xs font-bold text-[#1E1D1B]">
                    {topicNotice}
                  </p>
                ) : null}

                {xpSummary.completedTopics.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {xpSummary.completedTopics.slice(0, 6).map((item) => (
                      <span
                        key={item.key}
                        className="rounded-lg border border-[#1E1D1B] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E1D1B]"
                      >
                        ✓ {item.subject}: {item.topic}
                      </span>
                    ))}
                  </div>
                ) : null}
              </RetroCard>
            </div>

            <div className="space-y-6 lg:col-span-5">
              <RetroCard tone="peach" className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#1E1D1B]">
                    <Trophy className="h-5 w-5 text-[#B45309]" aria-hidden="true" />
                    Weekly Learning Goal
                  </h3>
                  <span className="rounded-lg border border-[#1E1D1B] bg-white px-2 py-0.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                    +{XP_REWARDS.weekly_goal} XP · +35 coins
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#45413B]">
                  Complete {xpSummary.weeklyProgress.targetCount} verified learning activities this week ({xpSummary.weeklyProgress.weekKey}).
                </p>

                <div className="mt-3 h-3.5 w-full overflow-hidden rounded-full border-[1.5px] border-[#1E1D1B] bg-white">
                  <div
                    className="h-full rounded-full bg-[#D97706] transition-all duration-300"
                    style={{width: `${weeklyPct}%`}}
                  />
                </div>
                <p className="mt-1.5 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                  {Math.min(xpSummary.weeklyProgress.completedCount, xpSummary.weeklyProgress.targetCount)} /{' '}
                  {xpSummary.weeklyProgress.targetCount} completed this week
                </p>

                <div className="mt-4">
                  {xpSummary.weeklyProgress.claimed ? (
                    <div className="rounded-xl border-[1.5px] border-[#166534] bg-[#DCF4E3] px-3 py-2 text-center text-xs font-extrabold text-[#14532D]">
                      Weekly Goal Claimed (+{XP_REWARDS.weekly_goal} XP)
                    </div>
                  ) : (
                    <RetroButton
                      onClick={() => void handleClaimWeekly()}
                      disabled={!xpSummary.weeklyProgress.eligible || claimingWeekly}
                      className="w-full"
                    >
                      {claimingWeekly
                        ? 'Claiming...'
                        : xpSummary.weeklyProgress.eligible
                          ? `Claim +${XP_REWARDS.weekly_goal} XP Bonus`
                          : `${xpSummary.weeklyProgress.targetCount - Math.min(xpSummary.weeklyProgress.completedCount, xpSummary.weeklyProgress.targetCount)} more activities to unlock`}
                    </RetroButton>
                  )}
                </div>
              </RetroCard>

              <RetroCard tone="white" className="p-5">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#1E1D1B]">
                  <Sparkles className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                  How You Earn XP & Coins (Free)
                </h3>
                <ul className="mt-3 space-y-2 text-xs">
                  {[
                    ['Valid AI Tutor question', `+${XP_REWARDS.tutor_question} XP · +3`],
                    ['AI study-material session', `+${XP_REWARDS.study_material_session} XP · +5`],
                    ['Complete a learning topic', `+${XP_REWARDS.topic_complete} XP · +8`],
                    ['Complete a practice quiz', `+${XP_REWARDS.practice_quiz} XP · +10`],
                    ['Score 80%+ in a practice quiz', `+${XP_REWARDS.quiz_high_score_bonus} XP · +10`],
                    ['Daily learning challenge quiz', `+${XP_REWARDS.daily_challenge} XP · +15`],
                    ['Weekly learning goal', `+${XP_REWARDS.weekly_goal} XP · +35`],
                  ].map(([label, reward]) => (
                    <li key={label} className="flex items-center justify-between gap-2 border-b border-dashed border-[#E5E0D6] pb-1.5 last:border-b-0 last:pb-0">
                      <span className="font-semibold text-[#45413B]">{label}</span>
                      <span className="font-extrabold text-[#B45309] tabular-nums">{reward}</span>
                    </li>
                  ))}
                </ul>
              </RetroCard>

              <RetroCard tone="soft" className="p-5">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#1E1D1B]">
                  <Award className="h-4 w-4 text-[#1E1D1B]" aria-hidden="true" />
                  Level Thresholds (1–20)
                </h3>
                <p className="mt-0.5 text-[11px] font-semibold text-[#5C5851]">
                  Both XP and verified study time are required for each level. Max Level 20.
                </p>
                <div className="mt-3 grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 text-xs sm:grid-cols-2">
                  {LEVEL_TABLE_PREVIEW.map((row) => {
                    const reached = xpSummary.levelInfo.level >= row.level;
                    return (
                      <div
                        key={row.level}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-bold tabular-nums',
                          reached
                            ? 'border-[#1E1D1B] bg-[#FCECC2] text-[#1E1D1B]'
                            : 'border-[#D4CFC6] bg-white text-[#5C5851]',
                        )}
                      >
                        <span>L{row.level}</span>
                        <span className="text-right text-[11px]">
                          {row.xpRequired.toLocaleString()} XP · {row.studyLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </RetroCard>
            </div>
          </div>
        )
      ) : null}

      {/* TAB 3: Completed & Expired Challenge History */}
      {activeTab === 'history' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setHistoryFilter('completed')}
              className={cn(
                'cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-extrabold',
                historyFilter === 'completed'
                  ? 'border-[#166534] bg-[#DCF4E3] text-[#14532D]'
                  : 'border-[#C8C2B7] bg-white text-[#45413B]',
              )}
            >
              Completed ({challengesData?.completedHistory.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setHistoryFilter('expired')}
              className={cn(
                'cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-extrabold',
                historyFilter === 'expired'
                  ? 'border-[#991B1B] bg-[#FCD5CE] text-[#7F1D1D]'
                  : 'border-[#C8C2B7] bg-white text-[#45413B]',
              )}
            >
              Expired ({challengesData?.expiredHistory.length ?? 0})
            </button>
          </div>

          {historyFilter === 'completed' ? (
            !challengesData || challengesData.completedHistory.length === 0 ? (
              <RetroCard tone="white" className="py-12 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-[#9C9588]" aria-hidden="true" />
                <h3 className="mt-3 font-display text-lg font-bold text-[#1E1D1B]">
                  No completed challenges claimed yet
                </h3>
                <p className="mt-1 text-xs text-[#5C5851]">
                  Finish any Active Challenge objective and claim its reward to record it here.
                </p>
              </RetroCard>
            ) : (
              <div className="space-y-2.5">
                {challengesData.completedHistory.map((item) => (
                  <RetroCard key={item.id} tone="white" className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-[#1E1D1B] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#1E1D1B]">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <span className={cn('rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold uppercase', DIFFICULTY_STYLES[item.difficulty])}>
                          {item.difficulty}
                        </span>
                        <span className="text-[11px] font-semibold text-[#5C5851]">{item.periodKey}</span>
                      </div>
                      <p className="mt-1 font-display text-base font-bold text-[#1E1D1B]">{item.title}</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-extrabold tabular-nums">
                      <span className="rounded-lg border border-[#166534] bg-[#DCF4E3] px-2 py-1 text-[#14532D]">
                        +{item.xpEarned} XP
                      </span>
                      <span className="rounded-lg border border-[#B45309] bg-[#FCECC2] px-2 py-1 text-[#78350F]">
                        +{item.coinsEarned} coins
                      </span>
                    </div>
                  </RetroCard>
                ))}
              </div>
            )
          ) : !challengesData || challengesData.expiredHistory.length === 0 ? (
            <RetroCard tone="white" className="py-12 text-center">
              <Clock className="mx-auto h-8 w-8 text-[#9C9588]" aria-hidden="true" />
              <h3 className="mt-3 font-display text-lg font-bold text-[#1E1D1B]">
                No expired challenges recorded
              </h3>
              <p className="mt-1 text-xs text-[#5C5851]">
                Missed daily challenges from past active days will appear here automatically.
              </p>
            </RetroCard>
          ) : (
            <div className="space-y-2.5">
              {challengesData.expiredHistory.map((item) => (
                <RetroCard key={item.id} tone="soft" className="flex flex-wrap items-center justify-between gap-3 p-4 opacity-90">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md border border-[#991B1B] bg-[#FCD5CE] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#7F1D1D]">
                        Expired
                      </span>
                      <span className={cn('rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold uppercase', DIFFICULTY_STYLES[item.difficulty])}>
                        {item.difficulty}
                      </span>
                      <span className="text-[11px] font-semibold text-[#5C5851]">{item.periodKey}</span>
                    </div>
                    <p className="mt-1 font-display text-base font-bold text-[#45413B]">{item.title}</p>
                  </div>
                  <span className="text-xs font-bold text-[#5C5851] tabular-nums">
                    Missed ({item.xpEarned} XP / {item.coinsEarned} coins)
                  </span>
                </RetroCard>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
