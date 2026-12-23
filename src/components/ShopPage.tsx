import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  Coins,
  Crown,
  History,
  Palette,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
  UserCheck,
} from 'lucide-react';
import {getIdToken} from '@/src/lib/firebase';
import {SHOP_CATEGORY_LABELS} from '@/src/lib/phase3Catalog';
import type {
  CosmeticSlotKey,
  ShopCategory,
  ShopItemDefinition,
  ShopStateResponse,
} from '@/src/lib/types';
import {cn} from '@/src/lib/utils';

interface ShopPageProps {
  onBack: () => void;
  onOpenArena: () => void;
  onOpenRoyale: () => void;
  onOpenCollection: () => void;
  onCoinsUpdated: (coins: number) => void;
  onCosmeticsUpdated?: (equipped: ShopStateResponse['equippedCosmetics']) => void;
}

type ShopFilter = 'all' | ShopCategory;

function getCategoryIcon(category: ShopCategory) {
  switch (category) {
    case 'character_cosmetics':
      return Sparkles;
    case 'profile_customisation':
      return UserCheck;
    case 'arena_effects':
      return Swords;
    case 'backgrounds_themes':
      return Palette;
    case 'achievement_decorations':
      return Award;
    case 'learning_rewards':
      return BookOpen;
  }
}

export function ShopPage({
  onBack,
  onOpenArena,
  onOpenRoyale,
  onOpenCollection,
  onCoinsUpdated,
  onCosmeticsUpdated,
}: ShopPageProps) {
  const [data, setData] = useState<ShopStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [category, setCategory] = useState<ShopFilter>('all');

  const [pendingBuyItem, setPendingBuyItem] = useState<ShopItemDefinition | null>(null);
  const [buying, setBuying] = useState(false);
  const [equippingId, setEquippingId] = useState<string | null>(null);

  const loadShop = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/shop/state', {
        headers: {Authorization: `Bearer ${token}`},
      });
      const json = (await res.json().catch(() => ({}))) as ShopStateResponse & {error?: string};
      if (!res.ok) {
        setError(json.error || 'Could not load Virtual Shop.');
        return;
      }
      setData(json);
      onCoinsUpdated(json.coins);
      onCosmeticsUpdated?.(json.equippedCosmetics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Virtual Shop.');
    } finally {
      setLoading(false);
    }
  }, [onCoinsUpdated, onCosmeticsUpdated]);

  useEffect(() => {
    void loadShop();
  }, [loadShop]);

  const handleConfirmPurchase = async () => {
    if (!pendingBuyItem || buying) return;
    setBuying(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/shop/purchase', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({itemId: pendingBuyItem.id}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        purchasedItem?: ShopItemDefinition;
        shopState?: ShopStateResponse;
        error?: string;
      };
      if (!res.ok || !json.shopState) {
        setError(json.error || 'Could not complete purchase.');
        setPendingBuyItem(null);
        return;
      }
      setData(json.shopState);
      onCoinsUpdated(json.shopState.coins);
      onCosmeticsUpdated?.(json.shopState.equippedCosmetics);
      setNotice(`Unlocked "${pendingBuyItem.name}"! You can equip or swap it anytime.`);
      setPendingBuyItem(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purchase failed.');
      setPendingBuyItem(null);
    } finally {
      setBuying(false);
    }
  };

  const handleEquip = async (slot: CosmeticSlotKey, itemId: string | null) => {
    if (equippingId) return;
    setEquippingId(itemId || slot);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/shop/equip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({slot, itemId}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        shopState?: ShopStateResponse;
        error?: string;
      };
      if (!res.ok || !json.shopState) {
        setError(json.error || 'Could not update equipped cosmetic.');
        return;
      }
      setData(json.shopState);
      onCosmeticsUpdated?.(json.shopState.equippedCosmetics);
      setNotice(itemId ? 'Cosmetic equipped across your Bot_ brain profile.' : 'Cosmetic unequipped.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to equip cosmetic.');
    } finally {
      setEquippingId(null);
    }
  };

  const filteredItems = (data?.catalog ?? []).filter(
    (item) => category === 'all' || item.category === category,
  );

  return (
    <div className="min-h-screen bg-[#09121F] text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-emerald-400/30 bg-[#0D1A2B]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-[#12243B] px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-[#193252]"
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
              <h1 className="font-display text-lg font-extrabold tracking-wide text-emerald-300 sm:text-xl">
                Bot_ brain Virtual Shop
              </h1>
              <p className="text-[11px] font-semibold text-slate-300">
                Earned Learning Coins Only · Purely Cosmetic & Keepsakes · Zero Pay-to-Win
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl border border-[#F5C451]/55 bg-[#12243B] px-3.5 py-1.5 text-xs font-extrabold text-[#F5C451] tabular-nums">
              <Coins className="h-4 w-4 text-[#F5C451]" aria-hidden="true" />
              <span>{data?.coins ?? 0} Virtual Coins</span>
            </div>
            <button
              type="button"
              onClick={onOpenArena}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-600/60 bg-[#12243B] px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-[#193252]"
            >
              <Swords className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>Arena</span>
            </button>
            <button
              type="button"
              onClick={onOpenRoyale}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-amber-400/45 bg-[#12243B] px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-[#193252]"
            >
              <Crown className="h-3.5 w-3.5 text-[#F5C451]" aria-hidden="true" />
              <span>Royale</span>
            </button>
            <button
              type="button"
              onClick={onOpenCollection}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-600/60 bg-[#12243B] px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-[#193252]"
            >
              <Shield className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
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

        {notice ? (
          <div className="flex items-center justify-between rounded-xl border border-emerald-400/50 bg-emerald-950/60 px-4 py-3 text-sm font-semibold text-emerald-100">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="cursor-pointer text-xs font-bold text-emerald-200 underline"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Fairness Banner */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-400/35 bg-[#0D1A2B] p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold text-white">
                Fair Play & Free Economy Guarantee
              </p>
              <p className="text-xs text-slate-300">
                Shop items use only virtual learning coins earned in Bot_ brain. Every hero keeps 200 HP with zero combat advantage.
              </p>
            </div>
          </div>
          <div className="text-xs font-bold text-emerald-300 tabular-nums">
            Owned: {data?.ownedItemIds.length ?? 0} / {data?.catalog.length ?? 18} Items
          </div>
        </section>

        {/* 6 Required Categories Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={cn(
              'cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-extrabold transition-colors',
              category === 'all'
                ? 'border-emerald-400 bg-emerald-400 text-[#09121F]'
                : 'border-slate-700 bg-[#0D1A2B] text-slate-200 hover:border-emerald-400/50',
            )}
          >
            All Categories
          </button>
          {(Object.keys(SHOP_CATEGORY_LABELS) as ShopCategory[]).map((cat) => {
            const Icon = getCategoryIcon(cat);
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition-colors',
                  active
                    ? 'border-emerald-400 bg-emerald-400 text-[#09121F]'
                    : 'border-slate-700 bg-[#0D1A2B] text-slate-200 hover:border-emerald-400/50',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{SHOP_CATEGORY_LABELS[cat]}</span>
              </button>
            );
          })}
        </div>

        {loading && !data ? (
          <div className="rounded-2xl border border-slate-800 bg-[#0D1A2B] p-10 text-center text-sm font-bold text-slate-300">
            Stocking Bot_ brain Virtual Shop...
          </div>
        ) : null}

        {/* Items Grid */}
        {data ? (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => {
              const Icon = getCategoryIcon(item.category);
              const affordable = data.coins >= item.price;
              return (
                <article
                  key={item.id}
                  className={cn(
                    'flex flex-col justify-between rounded-2xl border bg-[#0D1A2B] p-5',
                    item.equipped
                      ? 'border-emerald-400'
                      : item.owned
                        ? 'border-sky-400/50'
                        : 'border-slate-800',
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className="flex h-12 w-12 items-center justify-center rounded-2xl border bg-[#09121F]"
                        style={{borderColor: item.accentHex, color: item.accentHex}}
                      >
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <div className="text-right">
                        <span
                          className="inline-block rounded-md border px-2 py-0.5 text-[10px] font-extrabold"
                          style={{borderColor: item.accentHex, color: item.accentHex}}
                        >
                          {item.rarity}
                        </span>
                        <p className="mt-1 text-[11px] font-bold text-slate-400">
                          {SHOP_CATEGORY_LABELS[item.category]}
                        </p>
                      </div>
                    </div>

                    <h2 className="mt-3 font-display text-lg font-extrabold text-white">
                      {item.name}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-slate-800 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-400">{item.previewTag}</span>
                      <span className="inline-flex items-center gap-1 text-sm font-extrabold text-[#F5C451] tabular-nums">
                        <Coins className="h-4 w-4" aria-hidden="true" />
                        {item.price}
                      </span>
                    </div>

                    {item.owned ? (
                      <div className="mt-3 flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-extrabold text-emerald-200">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Owned
                        </span>
                        {item.equipped ? (
                          <button
                            type="button"
                            disabled={equippingId !== null}
                            onClick={() => void handleEquip(item.slot, null)}
                            className="flex-1 cursor-pointer rounded-xl border border-slate-600 bg-[#09121F] px-3 py-2 text-xs font-extrabold text-slate-200 hover:bg-slate-800"
                          >
                            Unequip
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={equippingId !== null}
                            onClick={() => void handleEquip(item.slot, item.id)}
                            className="flex-1 cursor-pointer rounded-xl bg-emerald-400 px-3 py-2 text-xs font-extrabold text-[#09121F] hover:bg-emerald-300"
                          >
                            {equippingId === item.id ? 'Equipping...' : 'Equip Cosmetic'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!affordable}
                        onClick={() => setPendingBuyItem(item)}
                        className={cn(
                          'mt-3 w-full cursor-pointer rounded-xl px-4 py-2.5 text-xs font-extrabold transition-colors',
                          affordable
                            ? 'bg-[#F5C451] text-[#09121F] hover:bg-[#FDE047]'
                            : 'cursor-not-allowed border border-slate-700 bg-[#09121F] text-slate-400',
                        )}
                      >
                        {affordable
                          ? `Purchase for ${item.price} Coins`
                          : `Need ${item.price - data.coins} More Coins`}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        ) : null}

        {/* Coin Transaction History */}
        {data ? (
          <section className="rounded-2xl border border-slate-800 bg-[#0D1A2B] p-5">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-emerald-300" aria-hidden="true" />
              <h3 className="font-display text-lg font-extrabold text-white">
                Shop & Vault Coin Transaction History
              </h3>
            </div>
            {data.transactions.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No Virtual Shop purchases recorded yet. Your coin purchases and Vault rewards appear here.
              </p>
            ) : (
              <div className="mt-4 space-y-2">
                {data.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#09121F] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-white">{tx.reason}</p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {new Date(tx.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p
                        className={cn(
                          'font-extrabold',
                          tx.delta >= 0 ? 'text-emerald-300' : 'text-amber-300',
                        )}
                      >
                        {tx.delta >= 0 ? `+${tx.delta}` : tx.delta} Coins
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Balance: {tx.balanceAfter}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </main>

      {/* Purchase Confirmation Modal */}
      {pendingBuyItem && data ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => (buying ? undefined : setPendingBuyItem(null))}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-emerald-400 bg-[#0D1A2B] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-xl font-extrabold text-white">
              Confirm Virtual Shop Purchase
            </h3>
            <p className="mt-2 text-sm text-slate-300">
              Unlock cosmetic keepsake <strong className="text-white">{pendingBuyItem.name}</strong>?
            </p>
            <div className="mt-4 space-y-2 rounded-2xl border border-slate-700 bg-[#09121F] p-4 text-xs tabular-nums">
              <div className="flex justify-between text-slate-300">
                <span>Current Balance</span>
                <strong className="text-white">{data.coins} Coins</strong>
              </div>
              <div className="flex justify-between text-amber-300">
                <span>Item Price</span>
                <strong>−{pendingBuyItem.price} Coins</strong>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-2 text-emerald-300">
                <span>Balance After Purchase</span>
                <strong>{Math.max(0, data.coins - pendingBuyItem.price)} Coins</strong>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={buying}
                onClick={() => setPendingBuyItem(null)}
                className="cursor-pointer rounded-xl border border-slate-600 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={buying}
                onClick={() => void handleConfirmPurchase()}
                className="cursor-pointer rounded-xl bg-emerald-400 px-5 py-2 text-xs font-extrabold text-[#09121F] hover:bg-emerald-300 disabled:opacity-50"
              >
                {buying ? 'Purchasing...' : 'Confirm Purchase'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
