export interface LocalCookiePreferences {
  essential: true;
  analytics: boolean;
  preferences: boolean;
  savedAt: string;
}

const CONSENT_STORAGE_KEY = 'bot_brain_cookie_consent_v1';
const LAST_SUBJECT_KEY = 'bot_brain_last_subject';

export function loadLocalCookieConsent(): LocalCookiePreferences | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalCookiePreferences>;
    if (typeof parsed.analytics !== 'boolean' || typeof parsed.preferences !== 'boolean') {
      return null;
    }
    return {
      essential: true,
      analytics: parsed.analytics,
      preferences: parsed.preferences,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveLocalCookieConsent(analytics: boolean, preferences: boolean): LocalCookiePreferences {
  const state: LocalCookiePreferences = {
    essential: true,
    analytics,
    preferences,
    savedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(state));
    if (!preferences) {
      window.localStorage.removeItem(LAST_SUBJECT_KEY);
    }
  } catch {
    // Storage may be blocked in restricted browser contexts.
  }
  return state;
}

export function savePreferredSubjectIfConsented(subject: string): void {
  const consent = loadLocalCookieConsent();
  if (!consent?.preferences) return;
  try {
    window.localStorage.setItem(LAST_SUBJECT_KEY, subject);
  } catch {
    // Ignore storage quota errors.
  }
}

export function loadPreferredSubjectIfConsented(): string | null {
  const consent = loadLocalCookieConsent();
  if (!consent?.preferences) return null;
  try {
    return window.localStorage.getItem(LAST_SUBJECT_KEY);
  } catch {
    return null;
  }
}
