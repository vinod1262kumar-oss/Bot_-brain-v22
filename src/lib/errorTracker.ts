export type ErrorSeverity = 'error' | 'warning' | 'fatal';

export interface SanitizedClientError {
  message: string;
  name: string;
  stack: string;
  source: string;
  severity: ErrorSeverity;
  route: string;
  timestamp: string;
}

const MAX_MESSAGE_LEN = 400;
const MAX_STACK_LEN = 1200;
const DEDUPE_WINDOW_MS = 10_000;
const MAX_REPORTS_PER_MINUTE = 10;

const recentFingerprints = new Map<string, number>();
let windowStartMs = 0;
let windowCount = 0;
let globalListenersAttached = false;

/**
 * Redacts common tokens, keys, emails, passwords, cookies, and query secrets
 * before any diagnostic log leaves the browser or hits server logs.
 */
export function redactSensitiveText(input: unknown, maxLen = MAX_MESSAGE_LEN): string {
  const raw = typeof input === 'string' ? input : input instanceof Error ? input.message : String(input ?? '');
  return raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/eyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]*/g, '[REDACTED_JWT]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/((?:password|passwd|secret|token|apikey|api_key|authorization|cookie)\s*[:=]\s*)["']?[^\s"',;}]+["']?/gi, '$1[REDACTED]')
    .replace(/([?&](?:token|key|apiKey|auth|code|session)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b\d{10,15}\b/g, '[REDACTED_NUMBER]')
    .slice(0, maxLen);
}

export function buildSanitizedErrorPayload(
  error: unknown,
  context: {source?: string; severity?: ErrorSeverity; route?: string} = {},
): SanitizedClientError {
  const errObj = error instanceof Error ? error : null;
  const name = redactSensitiveText(errObj?.name || 'Error', 80);
  const message = redactSensitiveText(
    errObj?.message || (typeof error === 'string' ? error : 'Unknown runtime error'),
    MAX_MESSAGE_LEN,
  );
  const stack = errObj?.stack ? redactSensitiveText(errObj.stack, MAX_STACK_LEN) : '';
  const source = redactSensitiveText(context.source || 'client', 80);
  const route = redactSensitiveText(
    context.route || (typeof window !== 'undefined' ? window.location.pathname : '/'),
    120,
  );
  return {
    name,
    message,
    stack,
    source,
    severity: context.severity || 'error',
    route,
    timestamp: new Date().toISOString(),
  };
}

export function shouldReportError(fingerprint: string, nowMs = Date.now()): boolean {
  if (nowMs - windowStartMs > 60_000) {
    windowStartMs = nowMs;
    windowCount = 0;
  }
  if (windowCount >= MAX_REPORTS_PER_MINUTE) {
    return false;
  }
  const lastSeen = recentFingerprints.get(fingerprint);
  if (lastSeen !== undefined && nowMs - lastSeen < DEDUPE_WINDOW_MS) {
    return false;
  }
  recentFingerprints.set(fingerprint, nowMs);
  if (recentFingerprints.size > 100) {
    const cutoff = nowMs - DEDUPE_WINDOW_MS;
    for (const [key, ts] of recentFingerprints) {
      if (ts < cutoff) recentFingerprints.delete(key);
    }
  }
  windowCount += 1;
  return true;
}

export function isIgnoredBenignRuntimeError(error: unknown): boolean {
  const msg =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name}: ${error.message}\n${error.stack || ''}`
        : String(error ?? '');
  if (/WebSocket closed without opened\.?/i.test(msg)) {
    return true;
  }
  if (/failed to connect to websocket/i.test(msg) && /@vite\/client|vite-hmr/i.test(msg)) {
    return true;
  }
  return false;
}

export function reportClientError(
  error: unknown,
  context: {source?: string; severity?: ErrorSeverity; route?: string} = {},
): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  if (isIgnoredBenignRuntimeError(error)) return;
  const payload = buildSanitizedErrorPayload(error, context);
  const fingerprint = `${payload.source}:${payload.name}:${payload.message.slice(0, 120)}`;
  if (!shouldReportError(fingerprint)) return;

  try {
    void fetch('/api/client-error', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Never cascade error reporting failures back into the UI
    });
  } catch {
    // Ignore synchronous dispatch issues
  }
}

export function installGlobalErrorHandlers(): void {
  if (typeof window === 'undefined' || globalListenersAttached) return;
  globalListenersAttached = true;

  window.addEventListener('error', (event) => {
    const target = event.error || event.message || 'Unhandled window error';
    if (isIgnoredBenignRuntimeError(target)) {
      event.preventDefault();
      return;
    }
    reportClientError(target, {source: 'window.onerror', severity: 'error'});
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason || 'Unhandled promise rejection';
    if (isIgnoredBenignRuntimeError(reason)) {
      event.preventDefault();
      return;
    }
    reportClientError(reason, {
      source: 'window.unhandledrejection',
      severity: 'error',
    });
  });
}

export function __resetErrorTrackerForTests(): void {
  recentFingerprints.clear();
  windowStartMs = 0;
  windowCount = 0;
}
