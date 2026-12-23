import {Award, Sparkles, Star, X} from 'lucide-react';
import {RetroButton, RetroCard} from '@/src/components/ui/Primitives';
import {computeLevelProgress, formatStudyDuration, type LevelUpPayload} from '@/src/lib/xp';

interface LevelUpModalProps {
  payload: LevelUpPayload | null;
  onClose: () => void;
}

export function LevelUpModal({payload, onClose}: LevelUpModalProps) {
  if (!payload) return null;
  const info = computeLevelProgress(payload.totalXp, payload.totalStudySeconds ?? 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1D1B]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="level-up-title"
      onClick={onClose}
    >
      <RetroCard
        tone="butter"
        className="animate-retro-pop relative w-full max-w-md overflow-hidden p-6 text-center sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close level-up celebration"
          className="absolute top-3 right-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-[#5C5851] hover:bg-white/70 hover:text-[#1E1D1B]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Subtle retro floating stars */}
        <div className="pointer-events-none relative mx-auto mb-3 flex h-24 w-24 items-center justify-center">
          <Star
            className="animate-retro-star absolute -top-1 -left-2 h-5 w-5 fill-[#F5B726] text-[#1E1D1B]"
            aria-hidden="true"
          />
          <Sparkles
            className="animate-retro-star absolute -top-2 -right-2 h-5 w-5 text-[#D97706]"
            aria-hidden="true"
          />
          <Star
            className="animate-retro-star absolute bottom-0 -right-3 h-4 w-4 fill-[#93C5FD] text-[#1E1D1B]"
            aria-hidden="true"
          />
          <div className="flex h-20 w-20 items-center justify-center rounded-full border-[2px] border-[#1E1D1B] bg-[#FFE194] shadow-[0_4px_0_#1E1D1B]">
            <Award className="h-10 w-10 text-[#1E1D1B]" aria-hidden="true" />
          </div>
        </div>

        <p className="text-xs font-extrabold tracking-widest text-[#B45309]">
          {info.isMaxLevel ? 'MAX LEVEL ACHIEVED!' : 'LEVEL UP!'}
        </p>
        <h2
          id="level-up-title"
          className="mt-1 font-display text-3xl font-bold text-[#1E1D1B] tabular-nums"
        >
          Level {payload.newLevel} Reached
        </h2>
        <p className="mt-1.5 text-sm font-semibold text-[#45413B]">
          {payload.xpAwarded > 0 ? (
            <>
              You advanced from Level {payload.previousLevel} to Level {payload.newLevel} after earning{' '}
              <strong className="text-[#1E1D1B] tabular-nums">+{payload.xpAwarded} XP</strong>!
            </>
          ) : (
            <>
              You advanced from Level {payload.previousLevel} to Level {payload.newLevel} through verified active study time!
            </>
          )}
        </p>

        <div className="mt-5 rounded-2xl border-[1.5px] border-[#1E1D1B] bg-white p-4 text-left">
          <div className="flex items-center justify-between text-xs font-extrabold text-[#1E1D1B]">
            <span>Total XP</span>
            <span className="tabular-nums">{info.totalXp.toLocaleString()} XP</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-[#5C5851]">
            <span>Verified Study Time</span>
            <span className="tabular-nums">{formatStudyDuration(info.totalStudySeconds)}</span>
          </div>
          <div className="mt-2 h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FFEBD6]">
            <div
              className="animate-retro-bar h-full rounded-full bg-[#D97706] transition-all duration-500"
              style={{width: `${info.progressPercent}%`}}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-bold text-[#5C5851] tabular-nums">
            {info.isMaxLevel
              ? 'Level 20 is the maximum level! Progress continues tracking permanently.'
              : `${info.xpRemaining.toLocaleString()} XP & ${formatStudyDuration(info.studySecondsRemaining)} study time to Level ${info.nextLevel}`}
          </p>
        </div>

        <RetroButton size="lg" onClick={onClose} className="mt-6 w-full justify-center">
          Keep Learning!
        </RetroButton>
      </RetroCard>
    </div>
  );
}

export interface XpToastData {
  id: string;
  amount: number;
  label: string;
  bonus?: number;
}

export function XpToast({toast, onDismiss}: {toast: XpToastData | null; onDismiss: () => void}) {
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-retro-pop fixed right-4 bottom-4 z-40 flex max-w-sm items-center gap-3 rounded-2xl border-[1.5px] border-[#1E1D1B] bg-[#FCECC2] px-4 py-3 shadow-[0_4px_0_#1E1D1B]"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FFE194]">
        <Sparkles className="h-4 w-4 text-[#1E1D1B]" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-display text-sm font-bold text-[#1E1D1B] tabular-nums">
          +{toast.amount} XP earned!
        </p>
        <p className="truncate text-xs font-semibold text-[#45413B]">{toast.label}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss XP notification"
        className="cursor-pointer rounded-lg p-1 text-[#5C5851] hover:bg-white/70 hover:text-[#1E1D1B]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
