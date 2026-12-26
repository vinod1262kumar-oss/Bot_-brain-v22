export type FeatureFlagKey =
  | 'arena'
  | 'pvp'
  | 'tutor'
  | 'materials'
  | 'shop'
  | 'royale'
  | 'visualExplorer';

export type FeatureFlagsMap = Record<FeatureFlagKey, boolean>;

export const FEATURE_FLAG_KEYS: readonly FeatureFlagKey[] = [
  'arena',
  'pvp',
  'tutor',
  'materials',
  'shop',
  'royale',
  'visualExplorer',
] as const;

export const DEFAULT_FEATURE_FLAGS: FeatureFlagsMap = {
  arena: true,
  pvp: true,
  tutor: true,
  materials: true,
  shop: true,
  royale: true,
  visualExplorer: true,
};

export function normalizeFeatureFlags(raw: unknown): FeatureFlagsMap {
  const next: FeatureFlagsMap = {...DEFAULT_FEATURE_FLAGS};
  if (!raw || typeof raw !== 'object') return next;
  const record = raw as Record<string, unknown>;
  for (const key of FEATURE_FLAG_KEYS) {
    if (typeof record[key] === 'boolean') {
      next[key] = record[key];
    }
  }
  return next;
}

export function isRouteEnabledByFlags(route: string, flags: FeatureFlagsMap): boolean {
  switch (route) {
    case 'arena':
      return flags.arena;
    case 'tutor':
      return flags.tutor;
    case 'materials':
      return flags.materials;
    case 'shop':
      return flags.shop;
    case 'royale':
      return flags.royale;
    case 'visual':
      return flags.visualExplorer;
    default:
      return true;
  }
}

export async function fetchFeatureFlags(): Promise<FeatureFlagsMap> {
  try {
    const res = await fetch('/api/config/flags', {
      method: 'GET',
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) return {...DEFAULT_FEATURE_FLAGS};
    const data = (await res.json()) as {flags?: unknown};
    return normalizeFeatureFlags(data.flags);
  } catch {
    return {...DEFAULT_FEATURE_FLAGS};
  }
}
