import {Suspense, lazy} from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar as CalendarIcon,
  Coins,
  FileText,
  Flame,
  History,
  Lightbulb,
  MessageSquare,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import {EmptyState, RetroButton, RetroCard} from '@/src/components/ui/Primitives';

const DashboardSubjectChart = lazy(() =>
  import('@/src/components/DashboardSubjectChart').then((m) => ({default: m.DashboardSubjectChart})),
);
import {LevelProgressCard, XpHistoryCard} from '@/src/components/XpHistoryCard';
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
  formatShortDate,
  getDateKey,
  toDateOrNull,
} from '@/src/lib/utils';
import type {XpSummaryResponse} from '@/src/lib/xp';

interface DashboardPageProps {
  profile: UserProfile;
  xpSummary: XpSummaryResponse;
  serverCoins: number;
  conversations: ConversationRecord[];
  materials: StudyMaterialRecord[];
  activities: ActivityEventRecord[];
  onNavigate: (route: AppRoute) => void;
}

export function DashboardPage({
  profile,
  xpSummary,
  serverCoins,
  conversations,
  materials,
  activities,
  onNavigate,
}: DashboardPageProps) {
  const firstName = profile.displayName.split(/\s+/)[0] || profile.displayName;
  const todayKey = getDateKey();

  // Compute real stats strictly from actual student records
  const tutorQuestionsCount = activities.filter((a) => a.type === 'tutor_question').length;
  const todayActionsCount = activities.filter(
    (a) =>
      a.dateKey === todayKey &&
      (a.type === 'tutor_question' ||
        a.type === 'material_upload' ||
        a.type === 'visual_explore'),
  ).length;
  const dailyPercent = Math.min(
    100,
    Math.round((todayActionsCount / VALIDATION_LIMITS.dailyGoalActions) * 100),
  );

  // Subject-wise breakdown from real tutor questions, visual explorations & materials
  const subjectCountsMap = new Map<string, number>();
  for (const act of activities) {
    if (
      act.type === 'tutor_question' ||
      act.type === 'material_upload' ||
      act.type === 'visual_explore'
    ) {
      const subj = act.subject || 'General';
      subjectCountsMap.set(subj, (subjectCountsMap.get(subj) ?? 0) + 1);
    }
  }
  const subjectData = Array.from(subjectCountsMap.entries())
    .map(([subject, count]) => ({subject, count}))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const maxSubjectCount = subjectData.length > 0 ? subjectData[0].count : 1;

  // Build real monthly calendar matrix
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const monthName = now.toLocaleDateString(undefined, {month: 'long'});
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startDayMondayIdx = (new Date(year, month, 1).getDay() + 6) % 7;

  const activeDaySet = new Set<number>();
  for (const act of activities) {
    if (act.dateKey.startsWith(`${year}-${String(month + 1).padStart(2, '0')}-`)) {
      const dayNum = Number(act.dateKey.slice(8, 10));
      if (Number.isInteger(dayNum)) activeDaySet.add(dayNum);
    }
  }

  const calendarCells: Array<number | null> = [
    ...Array.from({length: startDayMondayIdx}, () => null),
    ...Array.from({length: daysInMonth}, (_, idx) => idx + 1),
  ];

  // Real achievements strictly derived from real progress (never fabricated!)
  const realAchievements = [
    {
      id: 'profile_ready',
      title: 'Profile Ready',
      detail: 'Completed Bot_ brain onboarding',
      unlocked: profile.onboardingComplete,
    },
    {
      id: 'first_question',
      title: 'First Question',
      detail: 'Ask your first AI Tutor question',
      unlocked: tutorQuestionsCount >= 1,
    },
    {
      id: 'first_material',
      title: 'Organized Scholar',
      detail: 'Upload your first study material',
      unlocked: materials.length >= 1,
    },
    {
      id: 'three_day_streak',
      title: '3-Day Streak',
      detail: 'Learn 3 days in a row',
      unlocked: profile.longestStreak >= 3,
    },
  ];
  const unlockedCount = realAchievements.filter((a) => a.unlocked).length;

  // Geometry constants for crisp 2-slice daily efficiency donut ring
  const donutCircumference = 2 * Math.PI * 46;
  const donutEndAngleRad = (dailyPercent / 100) * Math.PI * 2 - Math.PI / 2;
  const donutEndX1 = 64 + Math.cos(donutEndAngleRad) * 38;
  const donutEndY1 = 64 + Math.sin(donutEndAngleRad) * 38;
  const donutEndX2 = 64 + Math.cos(donutEndAngleRad) * 54;
  const donutEndY2 = 64 + Math.sin(donutEndAngleRad) * 54;

  const recentActivities = activities.slice(0, 4);

  const greetingBanner =
    profile.streakDays > 0
      ? `Great work! Keep your ${profile.streakDays}-day learning streak going.`
      : 'Welcome aboard! Ask your first AI Tutor question or upload notes to begin.';

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Main Center Area (matches approved retro screenshot) */}
      <div className="space-y-6 xl:col-span-8">
        {/* Greeting + Friendly Speech Bubble */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#1E1D1B]">
              Hello {firstName}!
            </h2>
          </div>
          <div className="rounded-2xl border-[1.5px] border-[#1E1D1B] bg-[#FFF4D6] px-4 py-2.5 text-sm font-bold text-[#1E1D1B]">
            {greetingBanner}
          </div>
        </div>

        {/* Level & XP Progression Card (server-validated) */}
        <LevelProgressCard levelInfo={xpSummary.levelInfo} compact />

        {/* 4 Pastel KPI Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <RetroCard tone="butter" className="relative overflow-hidden p-4">
            <p className="font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {xpSummary.totalXp.toLocaleString()} XP
            </p>
            <p className="mt-0.5 text-xs font-bold text-[#5C5851]">
              Total XP · Level {xpSummary.levelInfo.level}
            </p>
            <div className="mt-4 flex justify-end">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-[#1E1D1B] bg-[#F5B726]">
                <Sparkles className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />
              </div>
            </div>
          </RetroCard>

          <RetroCard tone="sky" className="relative overflow-hidden p-4">
            <p className="font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {serverCoins.toLocaleString()}
            </p>
            <p className="mt-0.5 text-xs font-bold text-[#5C5851]">Earned Coins</p>
            <div className="mt-4 flex justify-end">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-[#1E1D1B] bg-[#93C5FD]">
                <Coins className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />
              </div>
            </div>
          </RetroCard>

          <RetroCard tone="amber" className="relative overflow-hidden p-4">
            <p className="font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {profile.streakDays} {profile.streakDays === 1 ? 'Day' : 'Days'}
            </p>
            <p className="mt-0.5 text-xs font-bold text-[#5C5851]">Current Streak</p>
            <div className="mt-4 flex justify-end">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FB923C]">
                <Flame className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />
              </div>
            </div>
          </RetroCard>

          <RetroCard tone="coral" className="relative overflow-hidden p-4">
            <p className="font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {tutorQuestionsCount}
            </p>
            <p className="mt-0.5 text-xs font-bold text-[#5C5851]">Questions Asked</p>
            <div className="mt-4 flex justify-end">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FCA5A5]">
                <MessageSquare className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />
              </div>
            </div>
          </RetroCard>
        </div>

        {/* Learning Progress Overview & Subject-wise Progress */}
        <RetroCard tone="white" className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#1E1D1B]">
                Learning Progress Overview
              </h3>
              <p className="text-xs font-semibold text-[#5C5851]">
                Based strictly on your recorded tutoring sessions and study uploads · {profile.classLevel}
              </p>
            </div>
            <RetroButton variant="secondary" size="sm" onClick={() => onNavigate('history')}>
              View history
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </RetroButton>
          </div>

          {subjectData.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                icon={<BookOpen className="h-6 w-6" />}
                title="No subject activity recorded yet"
                description="Once you ask the AI Tutor a question or upload a study material, your real subject-wise progress and chart will appear here."
                action={
                  <RetroButton size="sm" onClick={() => onNavigate('tutor')}>
                    Ask AI Tutor
                  </RetroButton>
                }
              />
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
              <div className="h-48 md:col-span-6">
                <Suspense fallback={<div className="h-full w-full animate-pulse rounded-xl bg-[#FAF8F4]" />}>
                  <DashboardSubjectChart data={subjectData} />
                </Suspense>
              </div>

              <div className="space-y-3 md:col-span-6">
                {subjectData.map((item) => {
                  const pct = Math.round((item.count / maxSubjectCount) * 100);
                  return (
                    <div key={item.subject} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-bold text-[#1E1D1B]">
                        <span>{item.subject}</span>
                        <span className="tabular-nums text-[#5C5851]">
                          {item.count} {item.count === 1 ? 'activity' : 'activities'}
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FFEBD6]">
                        <div
                          className="h-full rounded-full bg-[#D97706] transition-all duration-300"
                          style={{width: `${pct}%`}}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-dashed border-[#C8C2B7] pt-4 text-center">
            <div>
              <p className="font-display text-lg font-bold text-[#1E1D1B] tabular-nums">
                {conversations.length}
              </p>
              <p className="text-xs font-semibold text-[#5C5851]">Tutor Chats</p>
            </div>
            <div>
              <p className="font-display text-lg font-bold text-[#1E1D1B] tabular-nums">
                {materials.length}
              </p>
              <p className="text-xs font-semibold text-[#5C5851]">Study Files</p>
            </div>
            <div>
              <p className="font-display text-lg font-bold text-[#1E1D1B] tabular-nums">
                {profile.longestStreak} {profile.longestStreak === 1 ? 'day' : 'days'}
              </p>
              <p className="text-xs font-semibold text-[#5C5851]">Best Streak</p>
            </div>
          </div>
        </RetroCard>

        {/* Bottom 2-Column Row: Shortcuts + Daily Learning Progress Ring */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <RetroCard tone="white" className="p-5">
            <h3 className="font-display text-lg font-semibold text-[#1E1D1B]">
              Quick Shortcuts
            </h3>
            <p className="mt-0.5 text-xs text-[#5C5851]">
              Jump right into your core learning spaces.
            </p>
            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={() => onNavigate('tutor')}
                className="retro-btn flex w-full cursor-pointer items-center justify-between bg-[#FFEBD6] px-4 py-3 text-left text-sm font-extrabold text-[#1E1D1B] hover:bg-[#FCECC2]"
              >
                <span className="flex items-center gap-2.5">
                  <MessageSquare className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                  Open AI Tutor
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('challenges')}
                className="retro-btn flex w-full cursor-pointer items-center justify-between bg-[#FCECC2] px-4 py-3 text-left text-sm font-extrabold text-[#1E1D1B] hover:bg-[#FFE194]"
              >
                <span className="flex items-center gap-2.5">
                  <Target className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                  Quizzes & Challenges
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('visual')}
                className="retro-btn flex w-full cursor-pointer items-center justify-between bg-[#DCF4E3] px-4 py-3 text-left text-sm font-extrabold text-[#1E1D1B] hover:bg-[#C9ECD4]"
              >
                <span className="flex items-center gap-2.5">
                  <Lightbulb className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                  Visual Explorer
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('materials')}
                className="retro-btn flex w-full cursor-pointer items-center justify-between bg-[#DCEEFF] px-4 py-3 text-left text-sm font-extrabold text-[#1E1D1B] hover:bg-[#CFE6FF]"
              >
                <span className="flex items-center gap-2.5">
                  <FileText className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  Study Materials
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="retro-btn flex w-full cursor-pointer items-center justify-between bg-[#FAF8F4] px-4 py-3 text-left text-sm font-extrabold text-[#1E1D1B] hover:bg-[#F3EFE6]"
              >
                <span className="flex items-center gap-2.5">
                  <History className="h-4 w-4 text-[#5C5851]" aria-hidden="true" />
                  Learning History
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </RetroCard>

          <RetroCard tone="white" className="flex flex-col justify-between p-5">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#1E1D1B]">
                Daily Learning Progress
              </h3>
              <p className="mt-0.5 text-xs text-[#5C5851]">
                Daily goal: {VALIDATION_LIMITS.dailyGoalActions} real study actions (questions, visuals, or uploads)
              </p>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <div className="relative h-32 w-32 shrink-0">
                <svg
                  viewBox="0 0 128 128"
                  className="h-full w-full"
                  role="img"
                  aria-label={`Daily learning progress ${dailyPercent}%`}
                >
                  <circle cx="64" cy="64" r="46" fill="none" stroke="#FFEBD6" strokeWidth="16" />
                  {dailyPercent > 0 ? (
                    <circle
                      cx="64"
                      cy="64"
                      r="46"
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="16"
                      strokeDasharray={donutCircumference}
                      strokeDashoffset={donutCircumference * (1 - dailyPercent / 100)}
                      transform="rotate(-90 64 64)"
                    />
                  ) : null}
                  <circle cx="64" cy="64" r="54" fill="none" stroke="#1E1D1B" strokeWidth="1.5" />
                  <circle cx="64" cy="64" r="38" fill="none" stroke="#1E1D1B" strokeWidth="1.5" />
                  {dailyPercent > 0 && dailyPercent < 100 ? (
                    <>
                      <line x1="64" y1="10" x2="64" y2="26" stroke="#1E1D1B" strokeWidth="1.5" />
                      <line
                        x1={donutEndX1}
                        y1={donutEndY1}
                        x2={donutEndX2}
                        y2={donutEndY2}
                        stroke="#1E1D1B"
                        strokeWidth="1.5"
                      />
                    </>
                  ) : null}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-xl font-bold text-[#1E1D1B] tabular-nums">
                    {dailyPercent}%
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#1E1D1B]">
                  <span className="h-3 w-3 rounded-full border border-[#1E1D1B] bg-[#D97706]" />
                  <span>
                    Completed today:{' '}
                    <span className="tabular-nums">{todayActionsCount}</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 font-semibold text-[#5C5851]">
                  <span className="h-3 w-3 rounded-full border border-[#1E1D1B] bg-[#FFEBD6]" />
                  <span>
                    Remaining:{' '}
                    <span className="tabular-nums">
                      {Math.max(0, VALIDATION_LIMITS.dailyGoalActions - todayActionsCount)}
                    </span>
                  </span>
                </div>
                <p className="pt-1 text-[#5C5851]">
                  {todayActionsCount >= VALIDATION_LIMITS.dailyGoalActions
                    ? 'Daily goal reached! Great consistency.'
                    : 'Every tutor question or material upload counts toward your day.'}
                </p>
              </div>
            </div>
          </RetroCard>
        </div>
        {/* Recent XP Transaction History */}
        <XpHistoryCard
          transactions={xpSummary.transactions}
          limit={5}
          title="Recent XP Rewards"
        />
      </div>

      {/* Right Column (matches approved retro screenshot) */}
      <div className="space-y-6 xl:col-span-4 xl:border-l-[1.5px] xl:border-dashed xl:border-[#C8C2B7] xl:pl-6">
        {/* Monthly Activity Calendar */}
        <RetroCard tone="butter" className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-[#1E1D1B]">
              <CalendarIcon className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
              Monthly Activity
            </h3>
            <span className="text-xs font-extrabold text-[#5C5851]">{monthName}</span>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] font-extrabold text-[#5C5851]">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, idx) => (
              <span key={idx}>{day}</span>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1.5 text-center">
            {calendarCells.map((dayNum, idx) => {
              if (dayNum === null) {
                return <span key={`empty-${idx}`} />;
              }
              const isToday = dayNum === now.getDate();
              const isActive = activeDaySet.has(dayNum);
              return (
                <div
                  key={dayNum}
                  aria-label={`${monthName} ${dayNum}${isActive ? ', studied' : ''}${isToday ? ', today' : ''}`}
                  className={cn(
                    'mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold tabular-nums',
                    isActive
                      ? 'border-[1.5px] border-[#1E1D1B] bg-[#C8660C] text-white'
                      : isToday
                        ? 'border-[1.5px] border-[#1E1D1B] bg-[#FACC15] text-[#1E1D1B]'
                        : 'text-[#45413B]',
                  )}
                >
                  {dayNum}
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[#D6BA73] pt-3 text-[11px] font-bold text-[#45413B]">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#C8660C]" /> Studied
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-[#1E1D1B] bg-[#FACC15]" /> Today
            </span>
            <span className="tabular-nums">Max streak: {profile.longestStreak}d</span>
          </div>
        </RetroCard>

        {/* Achievements Preview (derived strictly from real data) */}
        <RetroCard tone="white" className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-[#1E1D1B]">
              <Trophy className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
              Achievements
            </h3>
            <span className="text-xs font-bold text-[#5C5851] tabular-nums">
              {unlockedCount}/{realAchievements.length}
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            {realAchievements.map((badge) => (
              <div
                key={badge.id}
                className={cn(
                  'flex items-center gap-3 rounded-xl border-[1.5px] border-[#1E1D1B] px-3 py-2.5',
                  badge.unlocked ? 'bg-[#FFF4D6]' : 'bg-[#FAF8F4] opacity-75',
                )}
              >
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-[#1E1D1B]',
                    badge.unlocked ? 'bg-[#F5B726] text-[#1E1D1B]' : 'bg-white text-[#8E887E]',
                  )}
                >
                  <Award className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-extrabold text-[#1E1D1B]">{badge.title}</p>
                  <p className="truncate text-[11px] text-[#5C5851]">{badge.detail}</p>
                </div>
                <span
                  className={cn(
                    'shrink-0 text-[10px] font-extrabold',
                    badge.unlocked ? 'text-[#15803D]' : 'text-[#5C5851]',
                  )}
                >
                  {badge.unlocked ? 'Unlocked' : 'Locked'}
                </span>
              </div>
            ))}
          </div>
        </RetroCard>

        {/* Recent Learning Activity */}
        <RetroCard tone="white" className="p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-[#1E1D1B]">
              Recent Activity
            </h3>
            {recentActivities.length > 0 ? (
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="cursor-pointer text-xs font-bold text-[#B45309] hover:underline"
              >
                See all
              </button>
            ) : null}
          </div>

          {recentActivities.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-[#C8C2B7] bg-[#FAF8F4] p-4 text-xs text-[#5C5851]">
              No activity yet. Start a conversation with Bot_ brain AI Tutor or upload notes to see your timeline here.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {recentActivities.map((act) => (
                <li
                  key={act.id}
                  className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] px-3 py-2.5"
                >
                  <p className="truncate text-xs font-extrabold text-[#1E1D1B]">{act.title}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#5C5851]">
                    <span>{act.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatShortDate(toDateOrNull(act.createdAt))}</span>
                    {act.xpEarned > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-bold text-[#B45309] tabular-nums">
                          +{act.xpEarned} XP
                        </span>
                      </>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </RetroCard>
      </div>
    </div>
  );
}
