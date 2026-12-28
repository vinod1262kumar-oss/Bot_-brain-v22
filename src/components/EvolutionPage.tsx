import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  History,
  Info,
  Lock,
  Shield,
  Sparkles,
} from 'lucide-react';
import {HeroStage3D} from '@/src/components/HeroStage3D';
import type {AssetManifestResponse, BuiltinHeroAssetStatus} from '@/src/lib/assetManifest';
import {
  CHARACTER_BY_ID,
  CHARACTER_ROSTER,
  RARITY_STYLE,
  type EvolutionStageNumber,
} from '@/src/lib/characters';
import {getIdToken} from '@/src/lib/firebase';
import type {CharactersResponse} from '@/src/lib/types';
import {cn} from '@/src/lib/utils';

const UNUPLOADED_FALLBACK_IDS = new Set([
  'duryodhana',
  'yudhishthira',
  'indrajit',
  'sugriva',
  'angada',
  'parashurama',
  'dronacharya',
  'kumbhakarna',
  'jatayu',
  'vibhishana',
]);

interface EvolutionPageProps {
  initialHeroId?: string;
  onBack: () => void;
  onOpenCollection: () => void;
  onCoinsUpdated: (coins: number) => void;
}

export function EvolutionPage({
  initialHeroId,
  onBack,
  onOpenCollection,
  onCoinsUpdated,
}: EvolutionPageProps) {
  const [data, setData] = useState<CharactersResponse | null>(null);
  const [assetStatusById, setAssetStatusById] = useState<Record<string, BuiltinHeroAssetStatus>>({});
  const [brokenImgIds, setBrokenImgIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState<string>(
    initialHeroId && CHARACTER_BY_ID[initialHeroId] ? initialHeroId : 'bhima',
  );
  const [previewStage, setPreviewStage] = useState<EvolutionStageNumber>(1);
  const [evolving, setEvolving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const [response, manifestRes] = await Promise.all([
        fetch('/api/characters', {headers: {Authorization: `Bearer ${token}`}}),
        fetch('/api/assets/manifest', {headers: {Authorization: `Bearer ${token}`}, cache: 'no-store'}),
      ]);
      const json = (await response.json().catch(() => ({}))) as CharactersResponse & {error?: string};
      if (!response.ok) {
        setError(json.error || 'Could not load character evolution state.');
        return;
      }
      if (manifestRes.ok) {
        const manifest = (await manifestRes.json().catch(() => null)) as AssetManifestResponse | null;
        if (manifest && Array.isArray(manifest.builtinHeroes)) {
          const map: Record<string, BuiltinHeroAssetStatus> = {};
          for (const row of manifest.builtinHeroes) {
            map[row.characterId] = row;
          }
          setAssetStatusById(map);
        }
      }
      setData(json);
      onCoinsUpdated(json.coins);
      const targetId =
        initialHeroId && CHARACTER_BY_ID[initialHeroId] ? initialHeroId : json.selectedHeroId;
      setSelectedHeroId((prev) => (CHARACTER_BY_ID[prev] ? prev : targetId));
      const heroState = json.heroes.find((h) => h.id === targetId);
      if (heroState) setPreviewStage(heroState.stage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load evolution data.');
    } finally {
      setLoading(false);
    }
  }, [initialHeroId, onCoinsUpdated]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const isHeroComingSoon = useCallback(
    (heroId: string): boolean => {
      const status = assetStatusById[heroId];
      if (status) {
        const hasImage =
          status.previewImageStatus === 'ready' ||
          status.cardImageStatus === 'ready' ||
          Boolean(status.customImage?.publicUrl);
        const hasModel =
          status.modelStatus === 'ready' || Boolean(status.customModel?.modelUrl);
        return !hasImage && !hasModel;
      }
      return UNUPLOADED_FALLBACK_IDS.has(heroId);
    },
    [assetStatusById],
  );

  const heroDef = CHARACTER_BY_ID[selectedHeroId] || CHARACTER_ROSTER[0];
  const heroState = data?.heroes.find((h) => h.id === heroDef.id);
  const currentStage: EvolutionStageNumber = heroState?.stage ?? 1;
  const activeHeroComingSoon = isHeroComingSoon(heroDef.id);
  const activeHeroAsset = assetStatusById[heroDef.id];
  const comingSoonCount = CHARACTER_ROSTER.filter((h) => isHeroComingSoon(h.id)).length;

  const chooseHero = (heroId: string) => {
    setSelectedHeroId(heroId);
    setNotice(null);
    setError(null);
    const st = data?.heroes.find((h) => h.id === heroId)?.stage ?? 1;
    setPreviewStage(st);
  };

  const handleEvolve = async () => {
    if (
      activeHeroComingSoon ||
      !heroState ||
      !heroState.nextEvolution ||
      !heroState.nextEvolution.canEvolve ||
      evolving
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    setEvolving(true);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/characters/evolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({heroId: heroDef.id}),
      });
      const json = (await response.json().catch(() => ({}))) as {
        evolved?: boolean;
        record?: {toStage: 2 | 3; coinsSpent: number};
        coins?: number;
        charactersData?: CharactersResponse;
        error?: string;
      };
      if (!response.ok || !json.charactersData) {
        setError(json.error || 'Could not evolve this hero right now.');
        return;
      }
      setData(json.charactersData);
      onCoinsUpdated(json.charactersData.coins);
      const nextSt = json.record?.toStage ?? currentStage;
      setPreviewStage(nextSt);
      setNotice(
        `${heroDef.name} evolved to Stage ${nextSt} (${heroDef.evolutionStages[nextSt - 1].label}) using ${json.record?.coinsSpent ?? 0} earned coins. HP remains 200 for fair balance!`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evolve hero right now.');
    } finally {
      setEvolving(false);
    }
  };

  const evoProgressPct = Math.round(((currentStage - 1) / 2) * 100);
  const previewStageMeta = heroDef.evolutionStages[previewStage - 1];

  return (
    <div className="min-h-screen bg-[#081124] text-slate-100">
      {/* Header */}
      <header className="border-b border-[#F5C451]/30 bg-[#0A1630]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#F5C451]/40 bg-[#0F1D3A] px-3 py-1.5 text-xs font-bold text-[#F5C451] hover:bg-[#16294F]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Bot_ brain
            </button>
            <button
              type="button"
              onClick={onOpenCollection}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-600 bg-[#0F1D3A] px-3 py-1.5 text-xs font-bold text-slate-200 hover:border-[#F5C451]/50"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Character Collection
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
            <span className="rounded-lg border border-sky-400/45 bg-[#0F1D3A] px-2.5 py-1 text-sky-200">
              Level {data?.level ?? 1}/{data?.maxLevel ?? 20}
            </span>
            <span className="rounded-lg border border-purple-400/45 bg-[#0F1D3A] px-2.5 py-1 text-purple-200">
              Challenges: {data?.challengesCompletedCount ?? 0}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-[#0F1D3A] px-2.5 py-1 text-amber-300">
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              {data?.coins ?? 0} coins
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="border-b border-[#F5C451]/20 pb-4">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#F5C451]">
            Visual Aura & Shrine Ascension
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
            Character Evolution
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
            Evolve unlocked heroes using only earned virtual coins and verified learning milestones — never real-money purchases. Evolution upgrades visual aura, halos, and pedestal effects while keeping every hero at strictly 200 HP.
          </p>
        </div>

        {error ? (
          <div className="rounded-xl border border-red-400/50 bg-red-950/60 px-4 py-2.5 text-xs font-semibold text-red-100">
            {error}
          </div>
        ) : null}
        {notice ? (
          <div className="rounded-xl border border-emerald-400/50 bg-emerald-950/60 px-4 py-2.5 text-xs font-semibold text-emerald-100">
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div className="rounded-2xl border border-[#F5C451]/30 bg-[#0F1D3A] py-16 text-center text-sm font-semibold text-amber-100">
            Loading hero evolution chamber...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Hero Picker Strip */}
            <div className="space-y-3 lg:col-span-4">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                Choose Hero to Inspect / Evolve
              </h2>
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-1">
                {CHARACTER_ROSTER.map((hero) => {
                  const st = data?.heroes.find((h) => h.id === hero.id);
                  const unlocked = Boolean(st?.unlocked);
                  const active = hero.id === heroDef.id;
                  const comingSoon = isHeroComingSoon(hero.id);
                  const imgSrc =
                    assetStatusById[hero.id]?.customImage?.publicUrl || hero.frontImage;
                  const hideImg = comingSoon || brokenImgIds[hero.id];
                  return (
                    <button
                      key={hero.id}
                      type="button"
                      onClick={() => chooseHero(hero.id)}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 text-left transition-colors',
                        active
                          ? 'border-[#F5C451] bg-[#16294F]'
                          : comingSoon
                            ? 'border-dashed border-slate-600/80 bg-[#0A1326] opacity-90 hover:border-slate-400'
                            : 'border-slate-700/80 bg-[#0F1D3A] hover:border-[#F5C451]/50',
                      )}
                    >
                      {hideImg ? (
                        <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-500/70 bg-[#081124] px-0.5 text-center text-[8px] font-extrabold uppercase leading-tight tracking-wide text-slate-300">
                          Coming Soon
                        </div>
                      ) : (
                        <img
                          src={imgSrc}
                          alt={hero.name}
                          onError={() =>
                            setBrokenImgIds((prev) => ({...prev, [hero.id]: true}))
                          }
                          className={cn(
                            'h-12 w-10 shrink-0 rounded-lg border border-[#F5C451]/35 object-cover object-top',
                            !unlocked && 'opacity-50 grayscale',
                          )}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold text-white">
                          {hero.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                          <span className={RARITY_STYLE[hero.rarity].text}>{hero.rarity}</span>
                          <span className="text-slate-500">·</span>
                          {comingSoon ? (
                            <span className="rounded border border-slate-500/70 bg-[#081124] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-200">
                              Coming Soon
                            </span>
                          ) : (
                            <span className={unlocked ? 'text-emerald-300' : 'text-amber-200'}>
                              {unlocked ? `Stage ${st?.stage ?? 1}/3` : 'Locked'}
                            </span>
                          )}
                        </div>
                      </div>
                      {comingSoon || !unlocked ? (
                        <Lock className="h-4 w-4 shrink-0 text-amber-200/80" aria-hidden="true" />
                      ) : st?.nextEvolution?.canEvolve ? (
                        <Sparkles className="h-4 w-4 shrink-0 text-[#F5C451]" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <div className="rounded-xl border border-dashed border-slate-600/80 bg-[#0A1326] px-3 py-2.5 text-[11px] leading-relaxed text-slate-300">
                <strong className="text-slate-100">
                  {comingSoonCount} Characters · COMING SOON:
                </strong>{' '}
                Characters without uploaded artwork or 3D models are marked Coming Soon and cannot be evolved until uploaded.
              </div>
            </div>

            {/* Evolution Chamber & Live Stage Preview */}
            <div className="space-y-5 lg:col-span-8">
              <div className="rounded-2xl border border-[#F5C451]/45 bg-[#0F1D3A] p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-white">
                      {heroDef.name}{' '}
                      <span className="text-base font-medium text-amber-200/85">
                        ({heroDef.hindiName})
                      </span>
                    </h2>
                    <p className="text-xs text-slate-300">
                      Current Stage: <strong className="text-[#F5C451]">Stage {currentStage} · {heroDef.evolutionStages[currentStage - 1].label}</strong>
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-xs font-extrabold text-emerald-200 tabular-nums">
                    Strictly 200 HP
                  </span>
                </div>

                {/* Stage Progress Bar */}
                <div className="mb-4">
                  <div className="mb-1 flex justify-between text-[11px] font-bold text-amber-200 tabular-nums">
                    <span>Evolution Progress</span>
                    <span>Stage {currentStage} of 3 ({evoProgressPct}%)</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#F5C451]/40 bg-[#081124]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#D99A1E] to-[#F5C451] transition-all duration-300"
                      style={{width: `${Math.max(12, evoProgressPct)}%`}}
                    />
                  </div>
                </div>

                {/* Live Preview Stage Switcher */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                    Preview Stage Appearance:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {([1, 2, 3] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setPreviewStage(st)}
                        className={cn(
                          'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition-colors',
                          previewStage === st
                            ? 'border-[#F5C451] bg-[#F5C451] text-[#081124]'
                            : 'border-slate-600 bg-[#081124] text-slate-200 hover:border-[#F5C451]/50',
                        )}
                      >
                        Stage {st}: {heroDef.evolutionStages[st - 1].label.replace(' Form', '')}
                      </button>
                    ))}
                  </div>
                </div>

                {activeHeroComingSoon ? (
                  <div className="mb-4 flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#F5C451]/45 bg-[#081124] px-6 py-12 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#F5C451]/60 bg-[#0F1D3A] text-[#F5C451]">
                      <Lock className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <span className="mt-4 rounded-lg border border-[#F5C451]/60 bg-[#0F1D3A] px-3 py-1 text-xs font-extrabold uppercase tracking-[0.2em] text-[#F5C451]">
                      Coming Soon
                    </span>
                    <h3 className="mt-3 font-display text-xl font-bold text-white">
                      {heroDef.name} is not uploaded yet
                    </h3>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-300">
                      This character&apos;s 3D model and portrait artwork have not been uploaded yet, so evolution is currently disabled.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenCollection}
                      className="mt-5 cursor-pointer rounded-xl border border-[#F5C451]/60 bg-[#0F1D3A] px-4 py-2 text-xs font-bold text-[#F5C451] hover:bg-[#16294F]"
                    >
                      Open Character Collection &amp; Assets
                    </button>
                  </div>
                ) : (
                  <HeroStage3D
                    hero={heroDef}
                    stage={previewStage}
                    previewImageOverride={activeHeroAsset?.customImage?.publicUrl || null}
                  />
                )}

                {/* Visual Changes Card for Previewed Stage */}
                <div className="mt-4 rounded-xl border border-[#F5C451]/25 bg-[#081124]/85 p-3.5">
                  <p className="text-xs font-extrabold text-[#F5C451]">
                    Stage {previewStage}: {previewStageMeta.label}
                  </p>
                  <p className="mt-1 text-xs text-slate-300">{previewStageMeta.auraDescription}</p>
                  <ul className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] text-slate-200 sm:grid-cols-3">
                    {previewStageMeta.visualChanges.map((change) => (
                      <li key={change} className="rounded-lg border border-slate-700/80 bg-[#0F1D3A] px-2.5 py-1.5">
                        ✦ {change}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Evolution Requirements & Action Button */}
                <div className="mt-4 rounded-xl border border-[#F5C451]/35 bg-[#081124]/90 p-4">
                  {activeHeroComingSoon ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold uppercase tracking-wider text-[#F5C451]">
                          Coming Soon
                        </p>
                        <p className="mt-0.5 text-xs text-slate-300">
                          Evolution for {heroDef.name} will unlock once this character&apos;s model and artwork are uploaded.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled
                        className="cursor-not-allowed rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-400"
                      >
                        Coming Soon
                      </button>
                    </div>
                  ) : !heroState?.unlocked ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-amber-200">
                          Unlock {heroDef.name} first
                        </p>
                        <p className="mt-0.5 text-xs text-slate-300">
                          {heroDef.unlockRequirement.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenCollection}
                        className="cursor-pointer rounded-xl border border-[#F5C451]/60 bg-[#0F1D3A] px-4 py-2 text-xs font-bold text-[#F5C451]"
                      >
                        View Unlock Steps
                      </button>
                    </div>
                  ) : !heroState.nextEvolution ? (
                    <div className="flex items-center gap-2.5 text-emerald-300">
                      <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-bold">Maximum Evolution Reached (Ascended Form)</p>
                        <p className="text-xs text-slate-300">
                          All shrine aura upgrades unlocked. {heroDef.name} remains strictly at 200 HP.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-white">
                          Requirements for Stage {heroState.nextEvolution.targetStage}:{' '}
                          <span className="text-[#F5C451]">{heroState.nextEvolution.label}</span>
                        </h3>
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-200 tabular-nums">
                          <Coins className="h-3 w-3" aria-hidden="true" />
                          {heroState.nextEvolution.coinCost} earned coins
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3 tabular-nums">
                        <div className="rounded-lg border border-slate-700 bg-[#0F1D3A] px-3 py-2">
                          <p className="text-slate-400">Student Level</p>
                          <p
                            className={cn(
                              'font-bold',
                              (data?.level ?? 1) >= heroState.nextEvolution.minLevel
                                ? 'text-emerald-300'
                                : 'text-amber-200',
                            )}
                          >
                            {data?.level ?? 1} / {heroState.nextEvolution.minLevel}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-700 bg-[#0F1D3A] px-3 py-2">
                          <p className="text-slate-400">Challenges Done</p>
                          <p
                            className={cn(
                              'font-bold',
                              (data?.challengesCompletedCount ?? 0) >= heroState.nextEvolution.minChallengesCompleted
                                ? 'text-emerald-300'
                                : 'text-amber-200',
                            )}
                          >
                            {data?.challengesCompletedCount ?? 0} / {heroState.nextEvolution.minChallengesCompleted}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-700 bg-[#0F1D3A] px-3 py-2">
                          <p className="text-slate-400">Virtual Coins</p>
                          <p
                            className={cn(
                              'font-bold',
                              (data?.coins ?? 0) >= heroState.nextEvolution.coinCost
                                ? 'text-emerald-300'
                                : 'text-amber-200',
                            )}
                          >
                            {data?.coins ?? 0} / {heroState.nextEvolution.coinCost}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!heroState.nextEvolution.canEvolve || evolving}
                        onClick={() => void handleEvolve()}
                        className={cn(
                          'inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-extrabold transition-all',
                          heroState.nextEvolution.canEvolve
                            ? 'cursor-pointer border-[#F5C451] bg-gradient-to-r from-[#D99A1E] to-[#F5C451] text-[#081124] hover:brightness-105'
                            : 'cursor-not-allowed border-slate-700 bg-slate-800 text-slate-400',
                        )}
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        {evolving
                          ? 'Evolving Hero...'
                          : heroState.nextEvolution.canEvolve
                            ? `Evolve to Stage ${heroState.nextEvolution.targetStage} (${heroState.nextEvolution.coinCost} coins)`
                            : `Locked: ${heroState.nextEvolution.missingReasons.join(' · ')}`}
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-400">
                  <Info className="h-3.5 w-3.5 shrink-0 text-[#F5C451]" aria-hidden="true" />
                  Official appearance, face, weapons, and 200 HP remain unchanged across every evolution stage.
                </div>
              </div>

              {/* Evolution History Log */}
              <div className="rounded-2xl border border-[#F5C451]/30 bg-[#0F1D3A] p-5">
                <h3 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                  <History className="h-4 w-4 text-[#F5C451]" aria-hidden="true" />
                  Evolution History
                </h3>
                {!data || data.evolutionHistory.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    No evolutions recorded yet. Earn coins from quizzes and challenges to evolve your unlocked heroes.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {data.evolutionHistory.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F5C451]/20 bg-[#081124]/80 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-white">{item.heroName}</span>
                          <span className="ml-2 text-amber-200">
                            Stage {item.fromStage} → Stage {item.toStage}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                          <span>-{item.coinsSpent} coins</span>
                          <span>{new Date(item.evolvedAt).toLocaleDateString()}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
