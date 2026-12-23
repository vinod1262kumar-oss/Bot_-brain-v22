import React, {useCallback, useEffect, useState} from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Flame,
  History,
  Lock,
  Shield,
  Sparkles,
  Star,
  Swords,
  Target,
  Trophy,
} from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  LoadingSpinner,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import {getIdToken} from '@/src/lib/firebase';
import {ACHIEVEMENT_CATEGORY_LABELS, SHOP_ITEM_BY_ID} from '@/src/lib/phase3Catalog';
import type {
  AchievementCategory,
  AchievementStateRow,
  AchievementsStateResponse,
  AchievementUnlockRecord,
} from '@/src/lib/types';
import {cn} from '@/src/lib/utils';

interface AchievementsPageProps {
  onCoinsUpdated: (coins: number) => void;
}

type StatusFilter = 'all' | 'ready' | 'in_progress' | 'locked' | 'claimed';

function renderAchievementIcon(iconKey: AchievementStateRow['iconKey']) {
  const cls = 'h-5 w-5';
  switch (iconKey) {
    case 'sparkles':
      return <Sparkles className={cls} aria-hidden="true" />;
    case 'check':
      return <CheckCircle2 className={cls} aria-hidden="true" />;
    case 'book':
      return <BookOpen className={cls} aria-hidden="true" />;
    case 'clock':
      return <Clock className={cls} aria-hidden="true" />;
    case 'flame':
      return <Flame className={cls} aria-hidden="true" />;
    case 'target':
      return <Target className={cls} aria-hidden="true" />;
    case 'trophy':
      return <Trophy className={cls} aria-hidden="true" />;
    case 'award':
      return <Award className={cls} aria-hidden="true" />;
    case 'star':
      return <Star className={cls} aria-hidden="true" />;
    case 'shield':
      return <Shield className={cls} aria-hidden="true" />;
    case 'crown':
      return <Crown className={cls} aria-hidden="true" />;
    case 'swords':
      return <Swords className={cls} aria-hidden="true" />;
  }
}

export function AchievementsPage({onCoinsUpdated}: AchievementsPageProps) {
  const [data, setData] = useState<AchievementsStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | AchievementCategory>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [unlockToast, setUnlockToast] = useState<AchievementUnlockRecord | null>(null);

  const loadAchievements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/achievements/state', {
        headers: {Authorization: `Bearer ${token}`},
      });
      const json = (await res.json().catch(() => ({}))) as AchievementsStateResponse & {
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || 'Could not load Achievements.');
        return;
      }
      setData(json);
      onCoinsUpdated(json.coins);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Achievements.');
    } finally {
      setLoading(false);
    }
  }, [onCoinsUpdated]);

  useEffect(() => {
    void loadAchievements();
  }, [loadAchievements]);

  const handleClaim = async (achievementId: string) => {
    if (claimingId) return;
    setClaimingId(achievementId);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/achievements/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({achievementId}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        claimedRecord?: AchievementUnlockRecord;
        achievementsState?: AchievementsStateResponse;
        error?: string;
      };
      if (!res.ok || !json.achievementsState) {
        setError(json.error || 'Could not claim this achievement reward.');
        return;
      }
      setData(json.achievementsState);
      onCoinsUpdated(json.achievementsState.coins);
      if (json.claimedRecord) {
        setUnlockToast(json.claimedRecord);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim achievement.');
    } finally {
      setClaimingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="py-12">
        <LoadingSpinner label="Checking your verified Bot_ brain achievements..." />
      </div>
    );
  }

  const equippedFrame = data?.equippedAchievementFrame
    ? SHOP_ITEM_BY_ID[data.equippedAchievementFrame]
    : null;

  const filtered = (data?.achievements ?? []).filter((row) => {
    if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
    if (statusFilter === 'ready') return row.status === 'completed' && !row.claimed;
    if (statusFilter === 'in_progress') return row.status === 'in_progress';
    if (statusFilter === 'locked') return row.status === 'locked';
    if (statusFilter === 'claimed') return row.claimed;
    return true;
  });

  return (
    <div className="space-y-6">
      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

      {unlockToast ? (
        <RetroCard tone="mint" className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-white text-[#14532D]">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-base font-bold text-[#1E1D1B]">
                Achievement Claimed: {unlockToast.title}
              </p>
              <p className="text-xs font-semibold text-[#14532D] tabular-nums">
                Badge "{unlockToast.badgeLabel}" unlocked · +{unlockToast.coinsAwarded} Virtual Coins credited
              </p>
            </div>
          </div>
          <RetroButton size="sm" variant="secondary" onClick={() => setUnlockToast(null)}>
            Dismiss
          </RetroButton>
        </RetroCard>
      ) : null}

      {/* Top Retro Header & Equipped Trophy Frame Note */}
      <RetroCard
        tone="butter"
        className="p-5"
        style={
          equippedFrame
            ? {borderColor: equippedFrame.accentHex, boxShadow: `0 4px 0 ${equippedFrame.accentHex}55`}
            : undefined
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-lg border-[1.5px] border-[#1E1D1B] bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#1E1D1B]">
                <Trophy className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                Achievements & Rewards Hall
              </span>
              {equippedFrame ? (
                <span
                  className="inline-flex items-center gap-1 rounded-lg border-[1.5px] bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#1E1D1B]"
                  style={{borderColor: equippedFrame.accentHex}}
                >
                  <Sparkles className="h-3.5 w-3.5" style={{color: equippedFrame.accentHex}} />
                  Trim: {equippedFrame.name}
                </span>
              ) : null}
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold text-[#1E1D1B]">
              Scholar Milestones Across 8 Disciplines
            </h2>
            <p className="mt-1 text-sm text-[#5C5851]">
              All progress is verified automatically from your real Bot_ brain study records, quizzes, challenges, character unlocks, evolutions, and Fight Arena battles.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white px-4 py-2.5 font-display text-base font-bold text-[#1E1D1B] tabular-nums">
            <Coins className="h-5 w-5 text-[#D97706]" aria-hidden="true" />
            <span>{data?.coins ?? 0} Coins</span>
          </div>
        </div>
      </RetroCard>

      {/* KPI Metrics Row */}
      {data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <RetroCard tone="white" className="p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#5C5851]">
              Completed
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {data.stats.completedCount} / {data.stats.totalCount}
            </p>
            <p className="text-xs text-[#5C5851]">Milestones satisfied</p>
          </RetroCard>
          <RetroCard tone="amber" className="p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#78350F]">
              Ready to Claim
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {data.stats.readyToClaimCount}
            </p>
            <p className="text-xs text-[#78350F]">Unclaimed coin rewards</p>
          </RetroCard>
          <RetroCard tone="mint" className="p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#14532D]">
              Badges Claimed
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              {data.stats.claimedCount}
            </p>
            <p className="text-xs text-[#14532D]">Recorded permanently</p>
          </RetroCard>
          <RetroCard tone="sky" className="p-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#0C4A6E]">
              Coins Earned Here
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#1E1D1B] tabular-nums">
              +{data.stats.totalCoinsFromAchievements}
            </p>
            <p className="text-xs text-[#0C4A6E]">From claimed trophies</p>
          </RetroCard>
        </div>
      ) : null}

      {/* Category Filter Row (All 8 Required Categories) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={cn(
              'cursor-pointer rounded-xl border-[1.5px] px-3 py-1.5 text-xs font-extrabold transition-colors',
              categoryFilter === 'all'
                ? 'border-[#1E1D1B] bg-[#FFF1C9] text-[#1E1D1B]'
                : 'border-[#C8C2B7] bg-white text-[#5C5851] hover:border-[#1E1D1B]',
            )}
          >
            All 8 Categories
          </button>
          {(Object.keys(ACHIEVEMENT_CATEGORY_LABELS) as AchievementCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={cn(
                'cursor-pointer rounded-xl border-[1.5px] px-3 py-1.5 text-xs font-extrabold transition-colors',
                categoryFilter === cat
                  ? 'border-[#1E1D1B] bg-[#FFF1C9] text-[#1E1D1B]'
                  : 'border-[#C8C2B7] bg-white text-[#5C5851] hover:border-[#1E1D1B]',
              )}
            >
              {ACHIEVEMENT_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              {id: 'all', label: 'All States'},
              {id: 'ready', label: 'Ready to Claim'},
              {id: 'in_progress', label: 'In Progress'},
              {id: 'locked', label: 'Locked'},
              {id: 'claimed', label: 'Claimed'},
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusFilter(s.id)}
              className={cn(
                'cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors',
                statusFilter === s.id
                  ? 'border-[#1E1D1B] bg-[#1E1D1B] text-white'
                  : 'border-[#C8C2B7] bg-[#FAF8F4] text-[#5C5851] hover:text-[#1E1D1B]',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Achievements Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-6 w-6" />}
          title="No Achievements Match This Filter"
          description="Try switching back to All Categories or All States to view every available Bot_ brain achievement."
          action={
            <RetroButton
              variant="secondary"
              onClick={() => {
                setCategoryFilter('all');
                setStatusFilter('all');
              }}
            >
              Reset Filters
            </RetroButton>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((ach) => {
            const readyToClaim = ach.status === 'completed' && !ach.claimed;
            const tone = ach.claimed
              ? 'mint'
              : readyToClaim
                ? 'butter'
                : ach.status === 'in_progress'
                  ? 'white'
                  : 'soft';

            return (
              <RetroCard
                key={ach.id}
                tone={tone}
                className="flex flex-col justify-between p-5"
                style={
                  ach.claimed && equippedFrame
                    ? {borderColor: equippedFrame.accentHex}
                    : undefined
                }
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B]',
                          ach.claimed
                            ? 'bg-white text-[#14532D]'
                            : readyToClaim
                              ? 'bg-[#D97706] text-white'
                              : ach.status === 'in_progress'
                                ? 'bg-[#DCEEFF] text-[#1E1D1B]'
                                : 'bg-[#ECEAE5] text-[#5C5851]',
                        )}
                      >
                        {renderAchievementIcon(ach.iconKey)}
                      </div>
                      <div>
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#5C5851]">
                          {ACHIEVEMENT_CATEGORY_LABELS[ach.category]}
                        </span>
                        <h3 className="font-display text-lg font-bold text-[#1E1D1B]">
                          {ach.title}
                        </h3>
                      </div>
                    </div>

                    <span
                      className={cn(
                        'shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-extrabold',
                        ach.claimed
                          ? 'border-[#166534] bg-white text-[#14532D]'
                          : readyToClaim
                            ? 'border-[#B45309] bg-[#FFE194] text-[#78350F]'
                            : ach.status === 'in_progress'
                              ? 'border-[#0369A1] bg-[#DCEEFF] text-[#0C4A6E]'
                              : 'border-[#C8C2B7] bg-white text-[#5C5851]',
                      )}
                    >
                      {ach.claimed
                        ? 'Claimed'
                        : readyToClaim
                          ? 'Ready to Claim'
                          : ach.status === 'in_progress'
                            ? 'In Progress'
                            : 'Locked'}
                    </span>
                  </div>

                  <p className="mt-2.5 text-sm text-[#5C5851]">{ach.description}</p>
                  <p className="mt-1 text-xs font-bold text-[#1E1D1B]">
                    Requirement: {ach.requirementText}
                  </p>

                  {/* Progress Bar */}
                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold text-[#1E1D1B] tabular-nums">
                      <span>Progress</span>
                      <span>
                        {ach.current} / {ach.target} ({ach.progressPercent}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#1E1D1B] bg-white">
                      <div
                        className={cn(
                          'h-full transition-all duration-300',
                          ach.claimed || readyToClaim ? 'bg-[#16A34A]' : 'bg-[#D97706]',
                        )}
                        style={{width: `${ach.progressPercent}%`}}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#C8C2B7] pt-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
                    <Coins className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                    <span>+{ach.coinReward} Coins</span>
                    <span className="text-[#8E887E]">·</span>
                    <span>Badge: {ach.badgeLabel}</span>
                  </div>

                  {ach.claimed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#14532D]">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Claimed
                    </span>
                  ) : readyToClaim ? (
                    <RetroButton
                      size="sm"
                      disabled={claimingId === ach.id}
                      onClick={() => void handleClaim(ach.id)}
                    >
                      {claimingId === ach.id ? 'Claiming...' : `Claim +${ach.coinReward} Coins`}
                    </RetroButton>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#5C5851]">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Complete Goal
                    </span>
                  )}
                </div>
              </RetroCard>
            );
          })}
        </div>
      )}

      {/* Achievement Claim History */}
      {data ? (
        <RetroCard tone="white" className="p-5">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#D97706]" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-[#1E1D1B]">
              Achievement Unlock History
            </h3>
          </div>
          {data.history.length === 0 ? (
            <p className="mt-2 text-sm text-[#5C5851]">
              Claim your first completed achievement above to start your trophy history log.
            </p>
          ) : (
            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.history.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-bold text-[#1E1D1B]">
                    <span>{rec.badgeLabel}</span>
                    <span className="text-[#14532D] tabular-nums">+{rec.coinsAwarded} Coins</span>
                  </div>
                  <p className="mt-1 font-bold text-[#5C5851]">{rec.title}</p>
                  <p className="mt-0.5 text-[11px] text-[#8E887E] tabular-nums">
                    {new Date(rec.claimedAt).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </RetroCard>
      ) : null}
    </div>
  );
}
