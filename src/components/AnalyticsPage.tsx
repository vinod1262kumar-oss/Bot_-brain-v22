import React, {useCallback, useEffect, useState} from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  RefreshCw,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {ErrorBanner, LoadingSpinner, RetroButton, RetroCard} from '@/src/components/ui/Primitives';
import {getIdToken} from '@/src/lib/firebase';
import type {AnalyticsSummaryResponse, AppRoute} from '@/src/lib/types';
import {cn} from '@/src/lib/utils';

interface AnalyticsPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function AnalyticsPage({onNavigate}: AnalyticsPageProps) {
  const [data, setData] = useState<AnalyticsSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activityWindow, setActivityWindow] = useState<'week' | 'month'>('week');

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/analytics/summary', {
        headers: {Authorization: `Bearer ${token}`},
      });
      const json = (await response.json().catch(() => ({}))) as AnalyticsSummaryResponse & {
        error?: string;
      };
      if (!response.ok) {
        setError(json.error || 'Could not load your private analytics right now.');
        return;
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load learning analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  if (loading) {
    return (
      <RetroCard tone="white" className="py-16">
        <LoadingSpinner label="Analyzing your real learning records..." />
      </RetroCard>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <ErrorBanner message={error || 'Analytics data is unavailable right now.'} />
        <RetroButton onClick={() => void fetchAnalytics()}>Try Again</RetroButton>
      </div>
    );
  }

  const answerBreakdown = data.hasQuizData
    ? [
        {name: 'Correct', value: data.correctAnswers, color: '#16A34A'},
        {name: 'Incorrect', value: data.incorrectAnswers, color: '#EF4444'},
      ]
    : [];

  const activeSeries = activityWindow === 'week' ? data.weeklyActivity : data.monthlyActivity;

  return (
    <div className="space-y-6">
      {/* Privacy & Refresh Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#DCEEFB] px-3 py-1.5 text-xs font-extrabold text-[#1E3A8A]">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Private to your student account · Real records only
        </div>
        <RetroButton variant="secondary" size="sm" onClick={() => void fetchAnalytics()}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Refresh Stats
        </RetroButton>
      </div>

      {/* Top KPI Cards — strictly distinguishing missing data from zero */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <RetroCard tone="amber" className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#78350F]">Learning Time</span>
            <Clock className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
          </div>
          {data.hasReliableTimeData ? (
            <>
              <p className="mt-2 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
                {data.totalLearningMinutes! >= 60
                  ? `${Math.floor(data.totalLearningMinutes! / 60)}h ${data.totalLearningMinutes! % 60}m`
                  : `${data.totalLearningMinutes} min`}
              </p>
              <p className="mt-0.5 text-[11px] font-bold text-[#5C5851]">
                {data.studySessionsCount} active session{data.studySessionsCount === 1 ? '' : 's'} tracked
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-display text-lg font-bold text-[#45413B]">Not yet recorded</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#5C5851]">
                Timer starts while studying on Bot_ brain
              </p>
            </>
          )}
        </RetroCard>

        <RetroCard tone="sky" className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#1E3A8A]">Quiz Accuracy</span>
            <Target className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
          </div>
          {data.hasQuizData && data.quizAccuracyPercent !== null ? (
            <>
              <p className="mt-2 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
                {data.quizAccuracyPercent}%
              </p>
              <p className="mt-0.5 text-[11px] font-bold text-[#5C5851] tabular-nums">
                {data.correctAnswers} correct · {data.incorrectAnswers} incorrect ({data.questionsAttempted} total)
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-display text-lg font-bold text-[#45413B]">No quiz data yet</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#5C5851]">
                Complete a graded quiz to measure accuracy
              </p>
            </>
          )}
        </RetroCard>

        <RetroCard tone="mint" className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#14532D]">Streak & Consistency</span>
            <Flame className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
          </div>
          {data.hasAnyActivity ? (
            <>
              <p className="mt-2 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
                {data.streakInfo.currentStreakDays} day{data.streakInfo.currentStreakDays === 1 ? '' : 's'}
              </p>
              <p className="mt-0.5 text-[11px] font-bold text-[#5C5851] tabular-nums">
                Best: {data.streakInfo.longestStreakDays}d · Consistency:{' '}
                {data.consistencyPercent !== null ? `${data.consistencyPercent}%` : '—'}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-display text-lg font-bold text-[#45413B]">Not started yet</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#5C5851]">
                Finish 1 activity to start your streak
              </p>
            </>
          )}
        </RetroCard>

        <RetroCard tone="peach" className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#7C2D12]">Level & Total XP</span>
            <TrendingUp className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
            Level {data.levelInfo.level}
          </p>
          <p className="mt-0.5 text-[11px] font-bold text-[#5C5851] tabular-nums">
            {data.totalXp.toLocaleString()} XP · {data.levelInfo.xpRemaining.toLocaleString()} XP to Level{' '}
            {data.levelInfo.level + 1}
          </p>
        </RetroCard>
      </div>

      {/* Empty State Banner when brand new student */}
      {!data.hasAnyActivity ? (
        <RetroCard tone="white" className="p-8 text-center">
          <BarChart3 className="mx-auto h-10 w-10 text-[#9C9588]" aria-hidden="true" />
          <h3 className="mt-3 font-display text-xl font-bold text-[#1E1D1B]">
            Your analytics board is ready for real data
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#5C5851]">
            Bot_ brain never invents placeholder statistics. Ask the AI Tutor a question, complete a topic, or take a server-graded quiz to populate your charts here.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <RetroButton onClick={() => onNavigate('tutor')}>Ask AI Tutor</RetroButton>
            <RetroButton variant="secondary" onClick={() => onNavigate('challenges')}>
              Open Learning Challenges
            </RetroButton>
          </div>
        </RetroCard>
      ) : null}

      {/* Week-over-Week Personal Comparison */}
      <RetroCard tone="white" className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold text-[#1E1D1B]">
            Personal Progress Comparison
          </h3>
          <span className="text-[11px] font-bold text-[#5C5851]">This week vs. your previous week</span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-3.5">
            <p className="text-[11px] font-extrabold text-[#5C5851]">Weekly XP Earned</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {data.comparison.thisWeekXp} XP
            </p>
            <p className="mt-0.5 text-[11px] font-bold text-[#5C5851]">
              {data.comparison.hasPreviousPeriodData
                ? `${data.comparison.xpDelta >= 0 ? '+' : ''}${data.comparison.xpDelta} XP vs last week (${data.comparison.lastWeekXp} XP)`
                : 'No previous week data yet'}
            </p>
          </div>
          <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-3.5">
            <p className="text-[11px] font-extrabold text-[#5C5851]">Activities Logged</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {data.comparison.thisWeekActivities}
            </p>
            <p className="mt-0.5 text-[11px] font-bold text-[#5C5851]">
              {data.comparison.hasPreviousPeriodData
                ? `${data.comparison.activitiesDelta >= 0 ? '+' : ''}${data.comparison.activitiesDelta} vs last week (${data.comparison.lastWeekActivities})`
                : 'No previous week data yet'}
            </p>
          </div>
          <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-3.5">
            <p className="text-[11px] font-extrabold text-[#5C5851]">Study Time This Week</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {data.comparison.thisWeekMinutes !== null
                ? `${data.comparison.thisWeekMinutes} min`
                : 'Not recorded'}
            </p>
            <p className="mt-0.5 text-[11px] font-bold text-[#5C5851]">
              {data.comparison.lastWeekMinutes !== null
                ? `Last week: ${data.comparison.lastWeekMinutes} min`
                : 'No previous week timer data'}
            </p>
          </div>
        </div>
      </RetroCard>

      {/* Activity Charts & Correct/Incorrect Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <RetroCard tone="white" className="p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#1E1D1B]">
                <Calendar className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                {activityWindow === 'week' ? 'Weekly Activity (Last 7 Days)' : 'Monthly Activity (Last 30 Days)'}
              </h3>
              <p className="text-[11px] font-semibold text-[#5C5851]">
                XP earned per day from real verified activities
              </p>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setActivityWindow('week')}
                className={cn(
                  'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-extrabold',
                  activityWindow === 'week'
                    ? 'border-[#1E1D1B] bg-[#FFE194] text-[#1E1D1B]'
                    : 'border-[#C8C2B7] bg-white text-[#45413B]',
                )}
              >
                7 Days
              </button>
              <button
                type="button"
                onClick={() => setActivityWindow('month')}
                className={cn(
                  'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-extrabold',
                  activityWindow === 'month'
                    ? 'border-[#1E1D1B] bg-[#FFE194] text-[#1E1D1B]'
                    : 'border-[#C8C2B7] bg-white text-[#45413B]',
                )}
              >
                30 Days
              </button>
            </div>
          </div>

          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeSeries} margin={{top: 8, right: 8, left: -16, bottom: 0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D6" />
                <XAxis
                  dataKey="label"
                  tick={{fontSize: 10, fill: '#5C5851', fontWeight: 700}}
                  interval={activityWindow === 'month' ? 4 : 0}
                />
                <YAxis tick={{fontSize: 10, fill: '#5C5851', fontWeight: 700}} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1.5px solid #1E1D1B',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                />
                <Bar dataKey="xpEarned" name="XP Earned" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </RetroCard>

        <RetroCard tone="white" className="flex flex-col p-5 lg:col-span-4">
          <h3 className="font-display text-lg font-bold text-[#1E1D1B]">Answer Accuracy</h3>
          <p className="text-[11px] font-semibold text-[#5C5851]">
            From {data.quizzesCompleted} server-graded quiz{data.quizzesCompleted === 1 ? '' : 'zes'}
          </p>

          {data.hasQuizData ? (
            <>
              <div className="mt-2 h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={answerBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={66}
                      paddingAngle={3}
                    >
                      {answerBreakdown.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="#1E1D1B" strokeWidth={1.5} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1.5px solid #1E1D1B',
                        fontSize: '12px',
                        fontWeight: 700,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-auto grid grid-cols-2 gap-2 text-center text-xs font-extrabold tabular-nums">
                <div className="rounded-xl border border-[#166534] bg-[#DCF4E3] py-2 text-[#14532D]">
                  {data.correctAnswers} Correct
                </div>
                <div className="rounded-xl border border-[#991B1B] bg-[#FCD5CE] py-2 text-[#7F1D1D]">
                  {data.incorrectAnswers} Incorrect
                </div>
              </div>
            </>
          ) : (
            <div className="my-auto py-8 text-center">
              <p className="text-sm font-extrabold text-[#45413B]">No quiz attempts recorded</p>
              <p className="mt-1 text-xs text-[#5C5851]">
                Take a quiz in Learning Challenges to see correct vs incorrect breakdown.
              </p>
              <RetroButton
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => onNavigate('challenges')}
              >
                Start a Quiz
              </RetroButton>
            </div>
          )}
        </RetroCard>
      </div>

      {/* Cumulative XP Over Time */}
      <RetroCard tone="white" className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-[#1E1D1B]">XP Earned Over Time</h3>
            <p className="text-[11px] font-semibold text-[#5C5851]">
              Cumulative growth curve across your active study days
            </p>
          </div>
          <span className="rounded-lg border border-[#1E1D1B] bg-[#FCECC2] px-2.5 py-1 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
            Level {data.levelInfo.level} · {data.totalXp.toLocaleString()} XP
          </span>
        </div>

        {data.xpOverTime.length > 0 ? (
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.xpOverTime} margin={{top: 8, right: 12, left: -12, bottom: 0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D6" />
                <XAxis dataKey="label" tick={{fontSize: 10, fill: '#5C5851', fontWeight: 700}} />
                <YAxis tick={{fontSize: 10, fill: '#5C5851', fontWeight: 700}} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1.5px solid #1E1D1B',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeXp"
                  name="Total XP"
                  stroke="#1D4ED8"
                  strokeWidth={2.5}
                  fill="#BFDBFE"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-8 text-center text-xs font-semibold text-[#5C5851]">
            No XP transactions recorded yet.
          </p>
        )}
      </RetroCard>

      {/* Subject-Wise Performance & Topics Needing Practice */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <RetroCard tone="white" className="p-5 lg:col-span-7">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#1E1D1B]">
            <BookOpen className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            Subject-Wise Performance
          </h3>
          {data.subjectPerformance.length === 0 ? (
            <p className="py-8 text-center text-xs font-semibold text-[#5C5851]">
              No subject activity recorded yet.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {data.subjectPerformance.map((row) => (
                <div
                  key={row.subject}
                  className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-display text-base font-bold text-[#1E1D1B]">{row.subject}</p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold tabular-nums">
                      <span className="rounded-md border border-[#1E1D1B] bg-white px-2 py-0.5 text-[#B45309]">
                        {row.xpEarned} XP
                      </span>
                      <span className="rounded-md border border-[#1E1D1B] bg-white px-2 py-0.5 text-[#45413B]">
                        {row.topicsCompleted} topic{row.topicsCompleted === 1 ? '' : 's'}
                      </span>
                      <span className="rounded-md border border-[#1E1D1B] bg-white px-2 py-0.5 text-[#1D4ED8]">
                        {row.accuracyPercent !== null ? `${row.accuracyPercent}% accuracy` : 'No quiz yet'}
                      </span>
                    </div>
                  </div>
                  {row.accuracyPercent !== null ? (
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full border border-[#1E1D1B] bg-white">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          row.accuracyPercent >= 80
                            ? 'bg-[#16A34A]'
                            : row.accuracyPercent >= 60
                              ? 'bg-[#F59E0B]'
                              : 'bg-[#EF4444]',
                        )}
                        style={{width: `${row.accuracyPercent}%`}}
                      />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </RetroCard>

        <div className="space-y-6 lg:col-span-5">
          <RetroCard tone="peach" className="p-5">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#1E1D1B]">
              <AlertTriangle className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
              Topics Needing Extra Practice
            </h3>
            {data.topicsNeedingPractice.length === 0 ? (
              <p className="mt-3 text-xs font-semibold text-[#5C5851]">
                {data.hasQuizData
                  ? 'Great work! All graded quizzes so far scored 75% or higher.'
                  : 'No quiz results below 75% yet — take a quiz to detect weak spots.'}
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {data.topicsNeedingPractice.map((item, idx) => (
                  <li
                    key={`${item.subject}-${item.topic}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#1E1D1B] bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-[#1E1D1B]">{item.topic}</p>
                      <p className="text-[11px] font-semibold text-[#5C5851]">{item.subject}</p>
                    </div>
                    <span className="shrink-0 rounded-md border border-[#991B1B] bg-[#FCD5CE] px-2 py-0.5 font-extrabold text-[#7F1D1D] tabular-nums">
                      {item.accuracyPercent}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </RetroCard>

          <RetroCard tone="mint" className="p-5">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#1E1D1B]">
              <CheckCircle2 className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
              Topic Progress ({data.topicsCompletedCount})
            </h3>
            {data.topicProgress.length === 0 ? (
              <p className="mt-3 text-xs font-semibold text-[#5C5851]">
                Mark topics complete in Visual Explorer or Learning Challenges to track mastery here.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {data.topicProgress.slice(0, 14).map((t, idx) => (
                  <span
                    key={`${t.subject}-${t.topic}-${idx}`}
                    className="rounded-lg border border-[#1E1D1B] bg-white px-2.5 py-1 text-[11px] font-bold text-[#1E1D1B]"
                  >
                    ✓ {t.subject}: {t.topic}
                  </span>
                ))}
              </div>
            )}
          </RetroCard>
        </div>
      </div>
    </div>
  );
}
