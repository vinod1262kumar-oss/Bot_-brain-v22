import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  Crown,
  Gift,
  History,
  Lock,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
} from 'lucide-react';
import {getIdToken} from '@/src/lib/firebase';
import type {RoyaleClaimHistoryRecord, RoyaleStateResponse} from '@/src/lib/types';
import {cn} from '@/src/lib/utils';

interface LuckyRoyalePageProps {
  onBack: () => void;
  onOpenArena: () => void;
  onOpenShop: () => void;
  onOpenCollection: () => void;
  onCoinsUpdated: (coins: number) => void;
}

function playVaultRevealTone() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.06, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.32);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Web Audio fanfare is optional
  }
}

export function LuckyRoyalePage({
  onBack,
  onOpenArena,
  onOpenShop,
  onOpenCollection,
  onCoinsUpdated,
}: LuckyRoyalePageProps) {
  const [data, setData] = useState<RoyaleStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<1 | 5 | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [justClaimed, setJustClaimed] = useState<RoyaleClaimHistoryRecord[] | null>(null);
  const [revealCount, setRevealCount] = useState(0);

  const loadRoyale = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/royale/state', {
        headers: {Authorization: `Bearer ${token}`},
      });
      const json = (await res.json().catch(() => ({}))) as RoyaleStateResponse & {error?: string};
      if (!res.ok) {
        setError(json.error || 'Could not load Royal Vault.');
        return;
      }
      setData(json);
      onCoinsUpdated(json.coins);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Royal Vault.');
    } finally {
      setLoading(false);
    }
  }, [onCoinsUpdated]);

  useEffect(() => {
    void loadRoyale();
  }, [loadRoyale]);

  // Sequential card reveal choreography when rewards are claimed
  useEffect(() => {
    if (!justClaimed || justClaimed.length === 0) {
      setRevealCount(0);
      return;
    }
    setRevealCount(1);
    if (justClaimed.length <= 1) return;
    const timer = window.setInterval(() => {
      setRevealCount((prev) => {
        if (prev >= justClaimed.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 1;
      });
    }, 240);
    return () => window.clearInterval(timer);
  }, [justClaimed]);

  const handleConfirmClaim = async () => {
    if (!confirmMode || claiming) return;
    setClaiming(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/royale/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({count: confirmMode}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        claimedItems?: RoyaleClaimHistoryRecord[];
        royaleState?: RoyaleStateResponse;
        error?: string;
      };
      if (!res.ok || !json.royaleState) {
        setError(json.error || 'Could not claim Vault rewards.');
        setConfirmMode(null);
        return;
      }
      setData(json.royaleState);
      onCoinsUpdated(json.royaleState.coins);
      setJustClaimed(json.claimedItems ?? []);
      setConfirmMode(null);
      playVaultRevealTone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim rewards right now.');
      setConfirmMode(null);
    } finally {
      setClaiming(false);
    }
  };

  const previewList =
    confirmMode === 5
      ? data?.nextFivePreview ?? []
      : data?.nextOnePreview
        ? [data.nextOnePreview]
        : [];

  const totalClaimedCoins = (justClaimed ?? []).reduce((sum, r) => sum + r.coinBonus, 0);

  return (
    <div className="min-h-screen bg-[#0B0D18] text-slate-100">
      {/* Gold Royal Vault Top Bar */}
      <header className="border-b border-[#F5C451]/40 bg-gradient-to-r from-[#121526] via-[#1C1628] to-[#121526]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#F5C451]/45 bg-[#1B1F36] px-3 py-1.5 text-xs font-bold text-[#F5C451] hover:bg-[#252B4A]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Bot_ brain</span>
            </button>
            <img
              src="/assets/bot-brain-logo.png"
              alt="Bot_ brain"
              className="hidden h-8 w-auto rounded bg-white/95 px-2 py-0.5 sm:block"
            />
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-wide text-[#F5C451] sm:text-xl">
                Royal Vault · Milestone Showcase
              </h1>
              <p className="text-[11px] font-semibold text-amber-100/80">
                Guaranteed Milestone Progression · Zero Spinning Wheels · Zero Coin Risk
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-[#F5C451]/55 bg-[#1B1F36] px-3 py-1.5 text-xs font-extrabold text-[#F5C451] tabular-nums">
              <Gift className="h-4 w-4 text-[#F5C451]" aria-hidden="true" />
              <span>{data?.availableTokens ?? 0} Tokens</span>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-[#1B1F36] px-3 py-1.5 text-xs font-extrabold text-amber-200 tabular-nums">
              <Coins className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <span>{data?.coins ?? 0} Coins</span>
            </div>
            <button
              type="button"
              onClick={onOpenArena}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-600/60 bg-[#1B1F36] px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-[#252B4A]"
            >
              <Swords className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>Arena</span>
            </button>
            <button
              type="button"
              onClick={onOpenShop}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-400/45 bg-[#1B1F36] px-2.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-[#252B4A]"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>Shop</span>
            </button>
            <button
              type="button"
              onClick={onOpenCollection}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-600/60 bg-[#1B1F36] px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-[#252B4A]"
            >
              <Shield className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>Heroes</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {error ? (
          <div className="rounded-xl border border-red-400/50 bg-red-950/70 px-4 py-3 text-sm font-semibold text-red-100">
            {error}
          </div>
        ) : null}

        {loading && !data ? (
          <div className="rounded-2xl border border-slate-800 bg-[#121526] p-10 text-center text-sm font-bold text-slate-300">
            Opening Bot_ brain Royal Vault...
          </div>
        ) : null}

        {data ? (
          <>
            {/* Featured Royal Gold Vault Pedestal Showcase + Balance */}
            <section className="grid gap-5 lg:grid-cols-12">
              <div className="relative overflow-hidden rounded-3xl border-2 border-[#F5C451]/65 bg-gradient-to-br from-[#231914] via-[#17121E] to-[#26180F] p-6 shadow-2xl lg:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-xl">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5C451]/60 bg-[#F5C451]/15 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#F5C451]">
                      <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                      Featured Royal Vault · Tier #{data.featuredReward.tierNumber}
                    </span>
                    <h2 className="mt-3 font-display text-2xl font-extrabold text-white sm:text-3xl">
                      {data.featuredReward.name}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-amber-100/85">
                      {data.featuredReward.description}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3 text-xs font-extrabold tabular-nums">
                      <span className="rounded-xl border border-[#F5C451]/55 bg-[#0B0D18]/85 px-3 py-1.5 text-[#F5C451]">
                        +{data.featuredReward.coinBonus} Guaranteed Coins
                      </span>
                      <span className="rounded-xl border border-purple-400/50 bg-[#0B0D18]/85 px-3 py-1.5 text-purple-200">
                        Unlocks Profile Title Cosmetic
                      </span>
                    </div>
                  </div>

                  {/* Gold Crest Shrine Icon */}
                  <div className="flex h-36 w-36 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-[#F5C451] bg-gradient-to-b from-[#2B1F10] to-[#0B0D18] text-center shadow-xl">
                    <Crown className="h-14 w-14 text-[#F5C451]" aria-hidden="true" />
                    <span className="mt-2 rounded-md border border-[#F5C451]/45 bg-[#F5C451]/15 px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#F5C451] tabular-nums">
                      Tier #{data.featuredReward.tierNumber}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-3xl border border-[#F5C451]/35 bg-[#121526] p-5 lg:col-span-4">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                    Royal Vault Token Ledger
                  </p>
                  <p className="mt-1 font-display text-3xl font-extrabold text-[#F5C451] tabular-nums">
                    {data.availableTokens} Available
                  </p>
                  <p className="text-xs font-semibold text-slate-300 tabular-nums">
                    {data.totalEarnedTokens} Total Earned · {data.usedTokens} Claimed
                  </p>

                  <div className="mt-4 space-y-1.5 border-t border-slate-800 pt-3 text-xs">
                    <div className="flex justify-between text-slate-300 tabular-nums">
                      <span>Completed Challenges (+1 each)</span>
                      <strong className="text-white">{data.milestoneBreakdown.fromChallenges}</strong>
                    </div>
                    <div className="flex justify-between text-slate-300 tabular-nums">
                      <span>Learning Activity Pairs (+1 per 2)</span>
                      <strong className="text-white">{data.milestoneBreakdown.fromLearningActivities}</strong>
                    </div>
                    <div className="flex justify-between text-slate-300 tabular-nums">
                      <span>Fight Arena Victories (+1 each)</span>
                      <strong className="text-white">{data.milestoneBreakdown.fromArenaVictories}</strong>
                    </div>
                  </div>
                </div>

                <p className="mt-4 text-[11px] font-semibold text-emerald-300">
                  Every reward in the Royal Vault is predetermined and previewed before claiming — zero probability or real-money purchases.
                </p>
              </div>
            </section>

            {/* Transparent 1-Reward & 5-Reward Guaranteed Claim Panels */}
            <section className="grid gap-5 lg:grid-cols-2">
              {/* 1-Reward Claim */}
              <div className="flex flex-col justify-between rounded-3xl border border-[#F5C451]/45 bg-[#121526] p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-extrabold text-sky-200">
                      1-REWARD GUARANTEED CLAIM
                    </span>
                    <span className="text-xs font-extrabold text-[#F5C451] tabular-nums">
                      Cost: 1 Vault Token
                    </span>
                  </div>

                  <div className="mt-4 rounded-2xl border border-[#F5C451]/30 bg-[#0B0D18] p-4">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                      Exact Next Vault Reward (Tier #{data.nextOnePreview.tierNumber})
                    </p>
                    <h3 className="mt-1 font-display text-xl font-extrabold text-white">
                      {data.nextOnePreview.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">{data.nextOnePreview.description}</p>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold tabular-nums">
                      <span className="rounded border border-[#F5C451]/45 px-2 py-0.5 text-[#F5C451]">
                        +{data.nextOnePreview.coinBonus} Coins
                      </span>
                      <span className="rounded border border-slate-600 px-2 py-0.5 text-slate-200">
                        {data.nextOnePreview.categoryLabel}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={data.availableTokens < 1}
                  onClick={() => setConfirmMode(1)}
                  className="mt-5 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#F5C451] px-5 py-3 text-sm font-extrabold text-[#0B0D18] hover:bg-[#FDE047] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Gift className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {data.availableTokens >= 1
                      ? 'Reveal & Claim 1 Reward (1 Token)'
                      : 'Earn 1 Milestone Token to Claim'}
                  </span>
                </button>
              </div>

              {/* 5-Reward Bundle Claim */}
              <div className="flex flex-col justify-between rounded-3xl border-2 border-[#F5C451]/65 bg-gradient-to-b from-[#1E1728] to-[#121526] p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg border border-[#F5C451]/60 bg-[#F5C451]/15 px-2.5 py-1 text-[11px] font-extrabold text-[#F5C451]">
                      5-REWARD GUARANTEED BUNDLE
                    </span>
                    <span className="text-xs font-extrabold text-[#F5C451] tabular-nums">
                      Cost: 5 Vault Tokens
                    </span>
                  </div>

                  <p className="mt-3 text-xs font-semibold text-slate-300">
                    Transparent 5-item Vault bundle — reveal & collect 5 consecutive tiers at once:
                  </p>
                  <div className="mt-3 space-y-2">
                    {data.nextFivePreview.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-[#0B0D18] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="mr-2 font-extrabold text-[#F5C451] tabular-nums">
                            #{item.tierNumber}
                          </span>
                          <span className="font-bold text-white">{item.name}</span>
                        </div>
                        <span className="shrink-0 font-bold text-amber-300 tabular-nums">
                          +{item.coinBonus} Coins
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={data.availableTokens < 5}
                  onClick={() => setConfirmMode(5)}
                  className="mt-5 inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#F5C451] bg-gradient-to-r from-[#D97706] to-[#F59E0B] px-5 py-3 text-sm font-extrabold text-[#0B0D18] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {data.availableTokens >= 5
                      ? 'Reveal & Claim 5 Rewards (5 Tokens)'
                      : `Need ${Math.max(0, 5 - data.availableTokens)} More Token${5 - data.availableTokens === 1 ? '' : 's'}`}
                  </span>
                </button>
              </div>
            </section>

            {/* Transparent Upcoming Vault Track */}
            <section className="rounded-2xl border border-slate-800 bg-[#121526] p-5">
              <h3 className="font-display text-lg font-extrabold text-[#F5C451]">
                Predetermined Royal Vault Track
              </h3>
              <p className="mt-1 text-xs text-slate-300">
                Every student unlocks rewards in this exact fixed progression track based on real learning milestones.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {data.upcomingTrack.map((tier) => (
                  <div
                    key={tier.id}
                    className={cn(
                      'rounded-2xl border p-4',
                      tier.claimed
                        ? 'border-emerald-500/45 bg-emerald-950/20'
                        : tier.featured
                          ? 'border-[#F5C451]/65 bg-[#1D1812]'
                          : 'border-slate-700/80 bg-[#0B0D18]',
                    )}
                  >
                    <div className="flex items-center justify-between text-xs font-extrabold">
                      <span style={{color: tier.accentHex}} className="tabular-nums">
                        Tier #{tier.tierNumber} · {tier.rarity}
                      </span>
                      {tier.claimed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Claimed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Lock className="h-3 w-3" /> Upcoming
                        </span>
                      )}
                    </div>
                    <p className="mt-2 font-display text-base font-extrabold text-white">
                      {tier.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-300">{tier.description}</p>
                    <p className="mt-2.5 text-xs font-bold text-[#F5C451] tabular-nums">
                      +{tier.coinBonus} Coins {tier.cosmeticItemId ? '· Includes Cosmetic' : ''}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Reward Claim History */}
            <section className="rounded-2xl border border-slate-800 bg-[#121526] p-5">
              <div className="flex items-center gap-2">
                <History className="h-5 w-5 text-[#F5C451]" aria-hidden="true" />
                <h3 className="font-display text-lg font-extrabold text-white">
                  Royal Vault Collection History
                </h3>
              </div>
              {data.history.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">
                  No Vault rewards claimed yet. Earn Milestone Tokens by completing challenges, learning activities, or Arena victories.
                </p>
              ) : (
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {data.history.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-800 bg-[#0B0D18] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-[#F5C451] tabular-nums">
                          Tier #{rec.tierNumber} ({rec.claimMode})
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {new Date(rec.claimedAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="mt-1 font-bold text-white">{rec.name}</p>
                      <p className="mt-0.5 text-amber-300 tabular-nums">
                        +{rec.coinBonus} Coins · {rec.categoryLabel}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>

      {/* Transparent Pre-Claim Confirmation Modal */}
      {confirmMode && data ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => (claiming ? undefined : setConfirmMode(null))}
        >
          <div
            className="w-full max-w-lg rounded-3xl border-2 border-[#F5C451] bg-[#121526] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-xl font-extrabold text-[#F5C451]">
              Confirm {confirmMode}-Reward Vault Claim
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              Exchanging {confirmMode} earned Milestone Token{confirmMode > 1 ? 's' : ''} (0 Coins spent) for these exact guaranteed rewards:
            </p>
            <div className="mt-4 space-y-2">
              {previewList.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-slate-700 bg-[#0B0D18] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-white">
                      Tier #{item.tierNumber}: {item.name}
                    </p>
                    <p className="text-slate-400">{item.categoryLabel}</p>
                  </div>
                  <span className="font-extrabold text-[#F5C451] tabular-nums">
                    +{item.coinBonus} Coins
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={claiming}
                onClick={() => setConfirmMode(null)}
                className="cursor-pointer rounded-xl border border-slate-600 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={claiming}
                onClick={() => void handleConfirmClaim()}
                className="cursor-pointer rounded-xl bg-[#F5C451] px-5 py-2 text-xs font-extrabold text-[#0B0D18] hover:bg-[#FDE047] disabled:opacity-50"
              >
                {claiming ? 'Unlocking Vault...' : `Confirm & Reveal (${confirmMode} Token${confirmMode > 1 ? 's' : ''})`}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Sequential Animated Royal Vault Reward Reveal Showcase Modal */}
      {justClaimed && justClaimed.length > 0 ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060812]/90 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-3xl border-2 border-[#F5C451] bg-gradient-to-b from-[#231914] to-[#121526] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-[#F5C451] bg-[#F5C451]/15">
              <Crown className="h-8 w-8 text-[#F5C451]" />
            </div>
            <h3 className="mt-3 font-display text-2xl font-extrabold text-[#F5C451]">
              Royal Vault Unlocked!
            </h3>
            <p className="mt-1 text-xs font-semibold text-amber-100/85 tabular-nums">
              Added +{totalClaimedCoins} Coins directly to your balance · {justClaimed.length} reward{justClaimed.length > 1 ? 's' : ''} added to your inventory
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {justClaimed.map((item, idx) => {
                const visible = idx < revealCount;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'rounded-2xl border-2 p-3.5 text-left transition-all duration-300',
                      visible
                        ? 'scale-100 border-[#F5C451] bg-[#0B0D18] opacity-100 shadow-lg'
                        : 'scale-90 border-slate-800 bg-[#0B0D18]/40 opacity-0',
                    )}
                  >
                    <div className="flex items-center justify-between text-[10px] font-extrabold text-[#F5C451] tabular-nums">
                      <span>TIER #{item.tierNumber}</span>
                      <Sparkles className="h-3.5 w-3.5" />
                    </div>
                    <p className="mt-1.5 font-display text-sm font-extrabold text-white">
                      {item.name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{item.categoryLabel}</p>
                    <p className="mt-2 text-xs font-black text-amber-300 tabular-nums">
                      +{item.coinBonus} Coins
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setJustClaimed(null);
                  onOpenShop();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#F5C451]/60 bg-[#1B1F36] px-4 py-2.5 text-xs font-extrabold text-[#F5C451] hover:bg-[#252B4A]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Equip in Shop</span>
              </button>
              <button
                type="button"
                onClick={() => setJustClaimed(null)}
                className="cursor-pointer rounded-xl bg-[#F5C451] px-6 py-2.5 text-xs font-extrabold text-[#0B0D18] hover:bg-[#FDE047]"
              >
                Collect & Continue
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
