import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  Info,
  Lock,
  Shield,
  Sparkles,
  Star,
  Upload,
} from 'lucide-react';
import {AssetManagerModal} from '@/src/components/AssetManagerModal';
import {FutureSlotArt} from '@/src/components/FutureSlotArt';
import {HeroStage3D} from '@/src/components/HeroStage3D';
import type {AssetManifestEntry, AssetManifestResponse} from '@/src/lib/assetManifest';
import {
  clearCustomHeroAssetOverride,
  setCustomHeroAssetOverride,
} from '@/src/lib/arena3d/glbLoader';
import {
  CHARACTER_BY_ID,
  CHARACTER_ROSTER,
  FUTURE_CHARACTER_SLOTS,
  RARITY_STYLE,
  type CharacterDefinition,
} from '@/src/lib/characters';
import {getIdToken} from '@/src/lib/firebase';
import type {CharactersResponse} from '@/src/lib/types';
import {cn} from '@/src/lib/utils';

interface CharactersPageProps {
  onBack: () => void;
  onOpenEvolution: (heroId: string) => void;
  onCharacterSelected: (heroId: string, coins: number) => void;
}

export function CharactersPage({
  onBack,
  onOpenEvolution,
  onCharacterSelected,
}: CharactersPageProps) {
  const [data, setData] = useState<CharactersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeHeroId, setActiveHeroId] = useState<string>('bhima');
  const [selecting, setSelecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [rarityFilter, setRarityFilter] = useState<'All' | 'Rare' | 'Epic' | 'Legendary'>('All');
  const [assetManagerOpen, setAssetManagerOpen] = useState(false);
  const [assetReloadVersion, setAssetReloadVersion] = useState(0);
  const [customImageByHero, setCustomImageByHero] = useState<Record<string, string>>({});
  const [brokenCardIds, setBrokenCardIds] = useState<Record<string, boolean>>({});

  const applyManifestOverrides = useCallback((manifest: AssetManifestResponse) => {
    const imgMap: Record<string, string> = {};
    for (const heroRow of manifest.builtinHeroes) {
      if (heroRow.customModel?.modelUrl) {
        setCustomHeroAssetOverride(heroRow.characterId, {
          modelUrl: heroRow.customModel.modelUrl,
          format: heroRow.customModel.format === 'gltf' ? 'gltf' : 'glb',
          originalFileName: heroRow.customModel.originalFileName,
        });
      } else {
        clearCustomHeroAssetOverride(heroRow.characterId);
      }
      if (heroRow.customImage?.publicUrl) {
        imgMap[heroRow.characterId] = heroRow.customImage.publicUrl;
      }
    }
    setCustomImageByHero(imgMap);
    setBrokenCardIds({});
    setAssetReloadVersion((v) => v + 1);
  }, []);

  const loadCharacters = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const [charRes, manifestRes] = await Promise.all([
        fetch('/api/characters', {headers: {Authorization: `Bearer ${token}`}}),
        fetch('/api/assets/manifest', {headers: {Authorization: `Bearer ${token}`}, cache: 'no-store'}),
      ]);
      const json = (await charRes.json().catch(() => ({}))) as CharactersResponse & {error?: string};
      if (!charRes.ok) {
        setError(json.error || 'Could not load your character collection right now.');
        return;
      }
      setData(json);
      setActiveHeroId((prev) => (CHARACTER_BY_ID[prev] ? prev : json.selectedHeroId));
      onCharacterSelected(json.selectedHeroId, json.coins);
      if (manifestRes.ok) {
        const manifestJson = (await manifestRes.json().catch(() => null)) as AssetManifestResponse | null;
        if (manifestJson && Array.isArray(manifestJson.builtinHeroes)) {
          applyManifestOverrides(manifestJson);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load characters.');
    } finally {
      setLoading(false);
    }
  }, [applyManifestOverrides, onCharacterSelected]);

  useEffect(() => {
    void loadCharacters();
  }, [loadCharacters]);

  const handleSelectHero = async (hero: CharacterDefinition) => {
    if (selecting) return;
    setError(null);
    setNotice(null);
    setSelecting(true);
    try {
      const token = await getIdToken();
      const response = await fetch('/api/characters/select', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({heroId: hero.id}),
      });
      const json = (await response.json().catch(() => ({}))) as {
        charactersData?: CharactersResponse;
        error?: string;
      };
      if (!response.ok || !json.charactersData) {
        setError(json.error || 'Could not select this character.');
        return;
      }
      setData(json.charactersData);
      onCharacterSelected(json.charactersData.selectedHeroId, json.charactersData.coins);
      setNotice(`${hero.name} is now your active selected hero.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to select character.');
    } finally {
      setSelecting(false);
    }
  };

  const activeHeroDef = CHARACTER_BY_ID[activeHeroId] || CHARACTER_ROSTER[0];
  const activeHeroState = data?.heroes.find((h) => h.id === activeHeroDef.id);
  const filteredRoster =
    rarityFilter === 'All'
      ? CHARACTER_ROSTER
      : CHARACTER_ROSTER.filter((h) => h.rarity === rarityFilter);

  return (
    <div className="min-h-screen bg-[#081124] text-slate-100">
      {/* Cinematic Dark Navy & Gold Top Bar */}
      <header className="border-b border-[#F5C451]/30 bg-[#0A1630]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#F5C451]/40 bg-[#0F1D3A] px-3 py-1.5 text-xs font-bold text-[#F5C451] hover:bg-[#16294F]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Bot_ brain
            </button>
            <img
              src="/assets/bot-brain-logo.png"
              alt="Bot_ brain"
              className="hidden h-8 w-auto rounded bg-white/95 px-1.5 py-0.5 sm:block"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold tabular-nums">
            <span className="rounded-lg border border-[#F5C451]/45 bg-[#0F1D3A] px-2.5 py-1 text-amber-200">
              Owned: {data?.unlockedCount ?? 1}/{data?.totalCount ?? 10}
            </span>
            <span className="rounded-lg border border-slate-500/55 bg-[#0F1D3A] px-2.5 py-1 text-slate-300">
              {data?.totalCount ?? 10} Playable · {FUTURE_CHARACTER_SLOTS.length} Coming Soon ({data?.totalCollectionSlots ?? 20} Slots)
            </span>
            <span className="rounded-lg border border-sky-400/45 bg-[#0F1D3A] px-2.5 py-1 text-sky-200">
              Level {data?.level ?? 1}/{data?.maxLevel ?? 20}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/50 bg-[#0F1D3A] px-2.5 py-1 text-amber-300">
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              {data?.coins ?? 0} coins
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Hero Banner Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#F5C451]/20 pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#F5C451]">
              Mahabharata & Ramayana Roster · 20 Total Slots
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
              Character Collection
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
              10 playable legends preserved from your approved reference design (strictly 200 HP each, with Shri Ram Ji and Shri Krishna Ji as rare advanced-level unlocks) plus 10 additional upcoming character slots arriving in a future update.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAssetManagerOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-sky-400/70 bg-[#0F1D3A] px-3.5 py-2.5 text-xs font-bold text-sky-200 hover:bg-[#16294F]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              3D & Image Assets
            </button>
            <button
              type="button"
              onClick={() => onOpenEvolution(activeHeroDef.id)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#F5C451] bg-gradient-to-r from-[#D99A1E] to-[#F5C451] px-4 py-2.5 text-xs font-extrabold text-[#081124] hover:brightness-105"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Open Character Evolution
            </button>
          </div>
        </div>

        {/* Honest Shared 3D Character Model Notice */}
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-[#0F1D3A] px-4 py-3 text-xs leading-relaxed text-slate-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F5C451]" aria-hidden="true" />
          <p>
            <strong className="text-[#F5C451]">Shared 3D Hero Pipeline:</strong> Every hero uses the same Three.js 3D viewer across Character Collection, Evolution, and Fight Arena. Verified server <code className="text-amber-200">.glb</code> assets (and any custom <code className="text-amber-200">.glb/.gltf</code> models you upload via <strong className="text-sky-200">3D &amp; Image Assets</strong>) load directly from validated server storage with real error reporting if a file is missing.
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
            Loading official 10-hero roster...
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Individual 10-Hero Roster Grid */}
            <div className="space-y-4 lg:col-span-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-200">
                  Official Heroes ({filteredRoster.length})
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'Rare', 'Epic', 'Legendary'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setRarityFilter(tier)}
                      className={cn(
                        'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors',
                        rarityFilter === tier
                          ? 'border-[#F5C451] bg-[#F5C451] text-[#081124]'
                          : 'border-slate-700 bg-[#0F1D3A] text-slate-300 hover:border-[#F5C451]/50',
                      )}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {filteredRoster.map((hero) => {
                  const state = data?.heroes.find((h) => h.id === hero.id);
                  const unlocked = Boolean(state?.unlocked);
                  const isSelected = Boolean(state?.selected);
                  const isViewing = hero.id === activeHeroDef.id;
                  const rStyle = RARITY_STYLE[hero.rarity];

                  return (
                    <button
                      key={hero.id}
                      type="button"
                      onClick={() => setActiveHeroId(hero.id)}
                      className={cn(
                        'group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-[#0F1D3A] text-left transition-all',
                        isViewing
                          ? 'border-[#F5C451] ring-2 ring-[#F5C451]/50'
                          : 'border-slate-700/80 hover:border-[#F5C451]/60',
                      )}
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#081124]">
                        {brokenCardIds[hero.id] ? (
                          <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center text-[10px] text-rose-200">
                            <span className="font-bold">Image missing on server</span>
                            <code className="mt-1 break-all text-[9px] text-rose-300/90">
                              {customImageByHero[hero.id] || hero.cardImage}
                            </code>
                          </div>
                        ) : (
                          <img
                            src={customImageByHero[hero.id] || hero.cardImage}
                            alt={`${hero.name} (${hero.rarity}, 200 HP)`}
                            onError={() =>
                              setBrokenCardIds((prev) => ({...prev, [hero.id]: true}))
                            }
                            className={cn(
                              'h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]',
                              !unlocked && 'opacity-55 saturate-50',
                            )}
                          />
                        )}
                        {!unlocked ? (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#081124]/55">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#F5C451]/70 bg-[#081124]/90 text-[#F5C451]">
                              <Lock className="h-4 w-4" aria-hidden="true" />
                            </div>
                            <span className="mt-1.5 rounded bg-[#081124]/90 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                              Locked
                            </span>
                          </div>
                        ) : null}
                        {isSelected ? (
                          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md border border-emerald-400/70 bg-emerald-950/90 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-200">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Selected
                          </span>
                        ) : null}
                        <span className="absolute top-2 right-2 rounded-md border border-[#F5C451]/60 bg-[#081124]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#F5C451]">
                          S{state?.stage ?? 1}
                        </span>
                      </div>

                      <div className="space-y-1 p-2.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-display text-xs font-bold text-white">
                            {hero.name}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                          <span className={cn('rounded border px-1.5 py-0.5', rStyle.badge)}>
                            {hero.rarity}
                          </span>
                          <span className="text-emerald-300 tabular-nums">200 HP</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Detailed Hero Inspector with Live Three.js Pedestal */}
            <div className="space-y-4 lg:col-span-6">
              <div className="rounded-2xl border border-[#F5C451]/45 bg-[#0F1D3A] p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase',
                          RARITY_STYLE[activeHeroDef.rarity].badge,
                        )}
                      >
                        {activeHeroDef.rarity}
                      </span>
                      <span className="rounded-md border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-200 tabular-nums">
                        200 HP
                      </span>
                      <span className="rounded-md border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
                        Stage {activeHeroState?.stage ?? 1} · {activeHeroDef.evolutionStages[(activeHeroState?.stage ?? 1) - 1].label}
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-display text-2xl font-bold text-white">
                      {activeHeroDef.name}{' '}
                      <span className="text-base font-medium text-amber-200/90">
                        ({activeHeroDef.hindiName})
                      </span>
                    </h2>
                    <p className="text-xs font-semibold text-amber-300/85">{activeHeroDef.title}</p>
                  </div>

                  {activeHeroState?.unlocked ? (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-200">
                      <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                      Unlocked
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-[#081124] px-2.5 py-1 text-xs font-bold text-amber-200">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Locked
                    </span>
                  )}
                </div>

                {/* Live Three.js 3D Temple Pedestal */}
                <HeroStage3D
                  hero={activeHeroDef}
                  stage={(activeHeroState?.stage ?? 1) as 1 | 2 | 3}
                  reloadVersion={assetReloadVersion}
                  previewImageOverride={customImageByHero[activeHeroDef.id] || null}
                />

                <p className="mt-4 text-xs leading-relaxed text-slate-200">
                  {activeHeroDef.description}
                </p>

                {/* Four Signature Abilities */}
                <div className="mt-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#F5C451]">
                    <Star className="h-3.5 w-3.5" aria-hidden="true" />
                    Four Signature Abilities
                  </h3>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeHeroDef.abilities.map((ab) => (
                      <div
                        key={ab.name}
                        className="rounded-xl border border-[#F5C451]/25 bg-[#081124]/80 p-3"
                      >
                        <p className="text-xs font-extrabold text-amber-200">
                          {ab.name}{' '}
                          <span className="font-medium text-slate-400">· {ab.hindiName}</span>
                        </p>
                        <p className="mt-1 text-[11px] leading-snug text-slate-300">{ab.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Unlock Requirements Checklist */}
                <div className="mt-4 rounded-xl border border-[#F5C451]/25 bg-[#081124]/80 p-3.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-amber-200">
                    Unlock Requirements
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-300">
                    {activeHeroDef.unlockRequirement.description}
                  </p>
                  {activeHeroState && activeHeroState.unlockChecks.length > 0 ? (
                    <div className="mt-2.5 space-y-1.5">
                      {activeHeroState.unlockChecks.map((check) => (
                        <div
                          key={check.label}
                          className="flex items-center justify-between gap-2 text-xs tabular-nums"
                        >
                          <span className={check.met ? 'text-emerald-300 font-semibold' : 'text-slate-300'}>
                            {check.met ? '✓ ' : '○ '}
                            {check.label}
                          </span>
                          <span className={check.met ? 'font-bold text-emerald-300' : 'font-bold text-amber-200'}>
                            {Math.min(check.current, check.required)} / {check.required}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                {/* Action Buttons */}
                <div className="mt-4 flex flex-wrap gap-3">
                  {activeHeroState?.unlocked ? (
                    <>
                      <button
                        type="button"
                        disabled={activeHeroState.selected || selecting}
                        onClick={() => void handleSelectHero(activeHeroDef)}
                        className={cn(
                          'flex-1 rounded-xl border px-4 py-2.5 text-xs font-extrabold transition-colors',
                          activeHeroState.selected
                            ? 'cursor-default border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                            : 'cursor-pointer border-[#F5C451] bg-[#F5C451] text-[#081124] hover:brightness-105',
                        )}
                      >
                        {activeHeroState.selected
                          ? 'Active Selected Hero'
                          : selecting
                            ? 'Saving Selection...'
                            : 'Select Hero'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenEvolution(activeHeroDef.id)}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#F5C451]/60 bg-[#081124] px-4 py-2.5 text-xs font-extrabold text-[#F5C451] hover:bg-[#16294F]"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Evolve Hero
                      </button>
                    </>
                  ) : (
                    <div className="w-full rounded-xl border border-amber-400/30 bg-[#081124] px-4 py-2.5 text-center text-xs font-bold text-slate-300">
                      Complete the requirements above to unlock {activeHeroDef.name}.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 10 Distinct Future Character Slots (Locked, Non-Playable, COMING SOON) */}
        <section
          aria-labelledby="upcoming-heroes-heading"
          className="space-y-4 border-t border-dashed border-[#F5C451]/30 pt-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-slate-400">
                Expansion Preview · Not Counted as Owned
              </p>
              <h2
                id="upcoming-heroes-heading"
                className="mt-0.5 font-display text-2xl font-bold text-white"
              >
                Upcoming Character Slots ({FUTURE_CHARACTER_SLOTS.length})
              </h2>
              <p className="mt-1 text-xs text-slate-300">
                New heroes are arriving in a future update. These 10 slots remain locked and cannot be selected, unlocked, evolved, or used in battle yet.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] font-bold tabular-nums">
              <span className="rounded-lg border border-[#F5C451]/40 bg-[#0F1D3A] px-2.5 py-1 text-amber-200">
                Playable: {CHARACTER_ROSTER.length}
              </span>
              <span className="rounded-lg border border-slate-600 bg-[#0F1D3A] px-2.5 py-1 text-slate-300">
                Upcoming: {FUTURE_CHARACTER_SLOTS.length}
              </span>
              <span className="rounded-lg border border-sky-400/35 bg-[#0F1D3A] px-2.5 py-1 text-sky-200">
                Total: {CHARACTER_ROSTER.length + FUTURE_CHARACTER_SLOTS.length}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {FUTURE_CHARACTER_SLOTS.map((slot) => (
              <div
                key={slot.id}
                aria-disabled="true"
                data-future-slot={slot.id}
                className="relative flex select-none flex-col overflow-hidden rounded-2xl border border-dashed bg-[#0A1326] text-left opacity-90"
                style={{borderColor: slot.borderTintHex}}
              >
                <div className="relative aspect-[10/13] w-full overflow-hidden bg-[#050A16]">
                  <FutureSlotArt
                    silhouetteKey={slot.silhouetteKey}
                    tintHex={slot.tintHex}
                    accentHex={slot.borderTintHex}
                  />
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#050A16]/40 px-2 text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-400/50 bg-[#081124]/90 text-slate-200">
                      <Lock className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <span className="mt-2 rounded-md border border-slate-400/50 bg-[#081124]/95 px-2 py-0.5 text-[10px] font-extrabold tracking-widest text-slate-100">
                      {slot.status}
                    </span>
                  </div>
                  <span className="absolute top-2 left-2 rounded border border-slate-600/80 bg-[#081124]/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-300 tabular-nums">
                    Slot {String(CHARACTER_ROSTER.length + slot.slotNumber).padStart(2, '0')}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2 border-t border-slate-700/60 p-2.5">
                  <div>
                    <p className="text-[11px] font-extrabold tracking-wider text-slate-200">
                      {slot.status}
                    </p>
                    <p className="mt-1 text-[10px] leading-snug text-slate-400">
                      {slot.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="w-full cursor-not-allowed rounded-lg border border-slate-700/80 bg-[#0F182D] px-2 py-1 text-[10px] font-bold text-slate-400"
                  >
                    Unavailable
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <AssetManagerModal
        open={assetManagerOpen}
        initialHeroId={activeHeroDef.id}
        onClose={() => setAssetManagerOpen(false)}
        onManifestUpdated={applyManifestOverrides}
        onPreviewHeroModel={(heroId: string, entry?: AssetManifestEntry) => {
          if (entry?.modelUrl) {
            setCustomHeroAssetOverride(heroId, {
              modelUrl: entry.modelUrl,
              format: entry.format === 'gltf' ? 'gltf' : 'glb',
              originalFileName: entry.originalFileName,
            });
          }
          setActiveHeroId(heroId);
          setAssetReloadVersion((v) => v + 1);
        }}
      />
    </div>
  );
}
