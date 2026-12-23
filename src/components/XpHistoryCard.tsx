import {Award, Clock, Sparkles} from 'lucide-react';
import {EmptyState, RetroCard} from '@/src/components/ui/Primitives';
import {cn} from '@/src/lib/utils';
import {formatStudyDuration, type LevelProgress, type XpTransaction} from '@/src/lib/xp';

interface LevelProgressCardProps {
  levelInfo: LevelProgress;
  compact?: boolean;
  className?: string;
}

export function LevelProgressCard({levelInfo, compact = false, className}: LevelProgressCardProps) {
  const maxLevel = levelInfo.maxLevel ?? 20;
  const isMax = Boolean(levelInfo.isMaxLevel);
  const nextLevelLabel = isMax ? 'MAX' : `Level ${levelInfo.nextLevel ?? levelInfo.level + 1}`;
  const remainingParts: string[] = [];
  if (!isMax && levelInfo.xpRemaining > 0) {
    remainingParts.push(`${levelInfo.xpRemaining.toLocaleString()} XP`);
  }
  if (!isMax && levelInfo.studySecondsRemaining > 0) {
    remainingParts.push(`${formatStudyDuration(levelInfo.studySecondsRemaining)} study time`);
  }

  return (
    <RetroCard tone={compact ? 'butter' : 'white'} className={cn('p-4 sm:p-5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl border-[1.5px] border-[#1E1D1B] bg-[#FFE194] shadow-[0_2px_0_#1E1D1B]">
            <Award className="h-4 w-4 text-[#1E1D1B]" aria-hidden="true" />
            <span className="font-display text-xs leading-none font-bold text-[#1E1D1B] tabular-nums">
              L{levelInfo.level}
            </span>
          </div>
          <div>
            <p className="font-display text-xl font-bold text-[#1E1D1B] tabular-nums">
              Level {levelInfo.level}
              <span className="ml-1.5 text-sm font-bold text-[#5C5851]">/ {maxLevel}</span>
            </p>
            <p className="text-xs font-bold text-[#5C5851] tabular-nums">
              {isMax ? (
                <>
                  {levelInfo.totalXp.toLocaleString()} total XP ·{' '}
                  {formatStudyDuration(levelInfo.totalStudySeconds)} verified study time
                </>
              ) : (
                <>
                  Need {remainingParts.length > 0 ? remainingParts.join(' & ') : 'requirements met'} for{' '}
                  {nextLevelLabel}
                </>
              )}
            </p>
          </div>
        </div>
        <span className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FFF4D6] px-3 py-1 text-xs font-extrabold text-[#1E1D1B] tabular-nums">
          {isMax ? 'Max Level 20' : `${levelInfo.progressPercent}% to L${levelInfo.nextLevel ?? levelInfo.level + 1}`}
        </span>
      </div>

      {/* Dual Progress Bars: XP + Verified Study Time */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] font-extrabold text-[#1E1D1B] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-[#D97706]" aria-hidden="true" />
              XP Progress
            </span>
            <span>{levelInfo.xpProgressPercent}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FFEBD6]">
            <div
              className="animate-retro-bar h-full rounded-full bg-[#D97706] transition-all duration-300"
              style={{width: `${levelInfo.xpProgressPercent}%`}}
              role="progressbar"
              aria-valuenow={levelInfo.xpProgressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Level ${levelInfo.level} XP progress`}
            />
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-[#5C5851] tabular-nums">
            {isMax ? (
              <>
                <span>{levelInfo.totalXp.toLocaleString()} XP total</span>
                <span>Permanent</span>
              </>
            ) : (
              <>
                <span>
                  {levelInfo.xpIntoLevel.toLocaleString()} / {levelInfo.xpNeededForNextLevel.toLocaleString()} XP
                </span>
                <span>Target: {levelInfo.nextLevelThreshold.toLocaleString()} XP</span>
              </>
            )}
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] font-extrabold text-[#1E1D1B] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-[#2563EB]" aria-hidden="true" />
              Verified Study Time
            </span>
            <span>{levelInfo.studyProgressPercent}%</span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[#1E1D1B] bg-[#DCEEFB]">
            <div
              className="animate-retro-bar h-full rounded-full bg-[#2563EB] transition-all duration-300"
              style={{width: `${levelInfo.studyProgressPercent}%`}}
              role="progressbar"
              aria-valuenow={levelInfo.studyProgressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Level ${levelInfo.level} verified study time progress`}
            />
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-[#5C5851] tabular-nums">
            {isMax ? (
              <>
                <span>{formatStudyDuration(levelInfo.totalStudySeconds)} total</span>
                <span>Max reached</span>
              </>
            ) : (
              <>
                <span>
                  {formatStudyDuration(levelInfo.totalStudySeconds)} logged
                </span>
                <span>Target: {formatStudyDuration(levelInfo.nextLevelStudySeconds)}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {isMax ? (
        <p className="mt-3 rounded-xl border border-[#1E1D1B]/30 bg-[#FFF4D6] px-3 py-1.5 text-[11px] font-bold text-[#45413B]">
          Maximum Level 20 achieved! Your XP and verified study time continue tracking permanently and never reset.
        </p>
      ) : (
        <p className="mt-2.5 text-[11px] font-semibold text-[#5C5851]">
          Both XP and server-verified active study time are required to advance to {nextLevelLabel}.
        </p>
      )}
    </RetroCard>
  );
}

interface XpHistoryListProps {
  transactions: XpTransaction[];
  limit?: number;
  title?: string;
}

function formatTxDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function XpHistoryCard({
  transactions,
  limit,
  title = 'XP Transaction History',
}: XpHistoryListProps) {
  const shown = typeof limit === 'number' ? transactions.slice(0, limit) : transactions;

  return (
    <RetroCard tone="white" className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-[#1E1D1B]">
            <Sparkles className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
            {title}
          </h3>
          <p className="mt-0.5 text-xs text-[#5C5851]">
            Server-verified learning XP log · Always free & permanent
          </p>
        </div>
        <span className="text-xs font-extrabold text-[#5C5851] tabular-nums">
          {transactions.length} {transactions.length === 1 ? 'entry' : 'entries'}
        </span>
      </div>

      {shown.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="No XP earned yet"
            description="Ask a question in AI Tutor, finish a Practice Quiz, complete today’s Daily Challenge, or mark a topic complete to start earning Level XP."
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b-[1.5px] border-dashed border-[#C8C2B7] text-[11px] font-extrabold tracking-wide text-[#5C5851]">
                <th className="py-2 pr-3">Activity</th>
                <th className="py-2 pr-3">Subject</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 text-right">Reward</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dashed divide-[#E5E0D6]">
              {shown.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-extrabold text-[#1E1D1B]">{tx.label}</p>
                    {tx.detail ? (
                      <p className="max-w-xs truncate text-[11px] text-[#5C5851]">{tx.detail}</p>
                    ) : null}
                  </td>
                  <td className="py-2.5 pr-3 font-bold text-[#45413B]">{tx.subject}</td>
                  <td className="py-2.5 pr-3 font-semibold text-[#5C5851] tabular-nums">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatTxDate(tx.createdAt)}
                    </span>
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <span className="inline-block rounded-lg border border-[#1E1D1B] bg-[#FCECC2] px-2 py-0.5 font-extrabold text-[#1E1D1B] tabular-nums">
                      +{tx.xpAwarded} XP
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </RetroCard>
  );
}
