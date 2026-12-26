import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {AlertCircle, CheckCircle2, Info, RotateCcw, X} from 'lucide-react';
import {cn} from '@/src/lib/utils';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastInput {
  id?: string;
  key?: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastItem extends Required<Pick<ToastInput, 'id' | 'title' | 'variant' | 'durationMs'>> {
  key?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  createdAt: number;
}

interface ToastContextValue {
  showToast: (input: ToastInput) => string | null;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const DEFAULT_DURATION_MS = 4500;
const MAX_VISIBLE_TOASTS = 4;
const DEDUPE_COOLDOWN_MS = 3500;

const ToastContext = createContext<ToastContextValue | null>(null);

export function shouldDedupeToast(
  existing: Array<{key?: string; title: string; variant: ToastVariant; createdAt: number}>,
  candidate: {key?: string; title: string; variant: ToastVariant},
  nowMs = Date.now(),
  cooldownMs = DEDUPE_COOLDOWN_MS,
): boolean {
  const candidateKey = candidate.key || `${candidate.variant}:${candidate.title}`;
  return existing.some((item) => {
    const itemKey = item.key || `${item.variant}:${item.title}`;
    return itemKey === candidateKey && nowMs - item.createdAt < cooldownMs;
  });
}

export function ToastProvider({children}: {children: React.ReactNode}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());
  const counterRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      window.clearTimeout(timer);
    }
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const showToast = useCallback(
    (input: ToastInput): string | null => {
      const variant: ToastVariant = input.variant ?? 'info';
      const durationMs = input.durationMs ?? (input.onAction ? 7000 : DEFAULT_DURATION_MS);
      const nowMs = Date.now();
      let assignedId: string | null = null;

      setToasts((prev) => {
        if (shouldDedupeToast(prev, {key: input.key, title: input.title, variant}, nowMs)) {
          return prev;
        }
        counterRef.current += 1;
        const id = input.id || `toast-${nowMs}-${counterRef.current}`;
        assignedId = id;
        const nextItem: ToastItem = {
          id,
          key: input.key,
          title: input.title,
          description: input.description,
          variant,
          durationMs,
          actionLabel: input.actionLabel,
          onAction: input.onAction,
          createdAt: nowMs,
        };
        const merged = [...prev, nextItem];
        if (merged.length > MAX_VISIBLE_TOASTS) {
          const dropped = merged.shift();
          if (dropped) {
            const droppedTimer = timersRef.current.get(dropped.id);
            if (droppedTimer !== undefined) {
              window.clearTimeout(droppedTimer);
              timersRef.current.delete(dropped.id);
            }
          }
        }
        return merged;
      });

      if (assignedId && durationMs > 0) {
        const idToClear = assignedId;
        const timer = window.setTimeout(() => {
          dismissToast(idToClear);
        }, durationMs);
        timersRef.current.set(idToClear, timer);
      }

      return assignedId;
    },
    [dismissToast],
  );

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) {
        window.clearTimeout(timer);
      }
      timersRef.current.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{showToast, dismissToast, clearToasts}}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="pointer-events-none fixed right-4 bottom-4 z-[90] flex w-full max-w-sm flex-col gap-2.5 px-2 sm:px-0"
      >
        {toasts.map((toast) => {
          const toneClass =
            toast.variant === 'success'
              ? 'border-[#166534] bg-[#DCF4E3] text-[#14532D]'
              : toast.variant === 'error'
                ? 'border-[#991B1B] bg-[#FEF2F2] text-[#7F1D1D]'
                : toast.variant === 'warning'
                  ? 'border-[#92400E] bg-[#FCECC2] text-[#78350F]'
                  : 'border-[#1E1D1B] bg-[#FAF8F4] text-[#1E1D1B]';
          const Icon =
            toast.variant === 'success'
              ? CheckCircle2
              : toast.variant === 'error' || toast.variant === 'warning'
                ? AlertCircle
                : Info;

          return (
            <div
              key={toast.id}
              role={toast.variant === 'error' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex items-start gap-2.5 rounded-xl border-[1.5px] px-3.5 py-3 shadow-[0_4px_0_rgba(30,29,27,0.12)]',
                toneClass,
              )}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold leading-snug">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-xs font-medium leading-snug opacity-90">
                    {toast.description}
                  </p>
                ) : null}
                {toast.actionLabel && toast.onAction ? (
                  <button
                    type="button"
                    onClick={() => {
                      const fn = toast.onAction;
                      dismissToast(toast.id);
                      fn?.();
                    }}
                    className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-lg border-[1.5px] border-current bg-white/75 px-2.5 py-1 text-xs font-extrabold hover:bg-white"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {toast.actionLabel}
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
                className="cursor-pointer rounded-md p-0.5 opacity-75 hover:bg-black/10 hover:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

const NOOP_TOAST_API: ToastContextValue = {
  showToast: () => null,
  dismissToast: () => undefined,
  clearToasts: () => undefined,
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  return ctx ?? NOOP_TOAST_API;
}
