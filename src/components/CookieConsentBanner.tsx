import {useEffect, useState} from 'react';
import {Cookie, ShieldCheck, X} from 'lucide-react';
import {RetroButton, RetroCard} from '@/src/components/ui/Primitives';

interface CookieConsentProps {
  visibleBanner: boolean;
  modalOpen: boolean;
  initialAnalytics: boolean;
  initialPreferences: boolean;
  onSave: (analytics: boolean, preferences: boolean) => void;
  onOpenModal: () => void;
  onCloseModal: () => void;
}

export function CookieConsent({
  visibleBanner,
  modalOpen,
  initialAnalytics,
  initialPreferences,
  onSave,
  onOpenModal,
  onCloseModal,
}: CookieConsentProps) {
  const [analytics, setAnalytics] = useState(initialAnalytics);
  const [preferences, setPreferences] = useState(initialPreferences);

  useEffect(() => {
    setAnalytics(initialAnalytics);
    setPreferences(initialPreferences);
  }, [initialAnalytics, initialPreferences, modalOpen]);

  return (
    <>
      {visibleBanner && !modalOpen ? (
        <div
          role="region"
          aria-label="Cookie consent"
          className="fixed right-4 bottom-4 left-4 z-40 mx-auto max-w-4xl"
        >
          <RetroCard tone="butter" className="p-4 sm:p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-white">
                  <Cookie className="h-5 w-5 text-[#D97706]" aria-hidden="true" />
                </div>
                <div className="space-y-0.5">
                  <h2 className="font-display text-base font-semibold text-[#1E1D1B]">
                    Your privacy & cookie choices
                  </h2>
                  <p className="text-xs leading-relaxed text-[#45413B]">
                    Bot_ brain uses essential storage to keep you signed in securely. Optional analytics and preference cookies stay off unless you allow them.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <RetroButton
                  variant="secondary"
                  size="sm"
                  onClick={() => onSave(false, false)}
                >
                  Reject Optional
                </RetroButton>
                <RetroButton variant="secondary" size="sm" onClick={onOpenModal}>
                  Customise
                </RetroButton>
                <RetroButton size="sm" onClick={() => onSave(true, true)}>
                  Accept All
                </RetroButton>
              </div>
            </div>
          </RetroCard>
        </div>
      ) : null}

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1D1B]/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-modal-title"
          onClick={onCloseModal}
        >
          <RetroCard
            tone="white"
            className="w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FCECC2]">
                  <ShieldCheck className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="cookie-modal-title" className="font-display text-xl font-semibold text-[#1E1D1B]">
                    Cookie Preferences
                  </h2>
                  <p className="text-xs text-[#5C5851]">You can change these choices anytime.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Close cookie preferences"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-[#5C5851] hover:bg-[#FAF8F4] hover:text-[#1E1D1B]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex items-start justify-between gap-4 rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-4">
                <div>
                  <p className="text-sm font-bold text-[#1E1D1B]">Essential Cookies</p>
                  <p className="mt-0.5 text-xs text-[#5C5851]">
                    Required for secure student sign-in, session protection, and saving your consent choice.
                  </p>
                </div>
                <span className="shrink-0 text-xs font-extrabold text-[#15803D]">Always on</span>
              </div>

              <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white p-4">
                <div>
                  <p className="text-sm font-bold text-[#1E1D1B]">Learning Preferences</p>
                  <p className="mt-0.5 text-xs text-[#5C5851]">
                    Remembers convenience choices like your last selected subject on this device.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={preferences}
                  onChange={(e) => setPreferences(e.target.checked)}
                  className="mt-1 h-5 w-5 cursor-pointer rounded accent-[#D97706]"
                />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white p-4">
                <div>
                  <p className="text-sm font-bold text-[#1E1D1B]">Optional Analytics</p>
                  <p className="mt-0.5 text-xs text-[#5C5851]">
                    Allows anonymous feature-usage measurement in the future. No external trackers are active today.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={analytics}
                  onChange={(e) => setAnalytics(e.target.checked)}
                  className="mt-1 h-5 w-5 cursor-pointer rounded accent-[#D97706]"
                />
              </label>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
              <RetroButton
                variant="secondary"
                size="sm"
                onClick={() => onSave(false, false)}
              >
                Reject Optional
              </RetroButton>
              <RetroButton
                variant="secondary"
                size="sm"
                onClick={() => onSave(analytics, preferences)}
              >
                Save Choices
              </RetroButton>
              <RetroButton size="sm" onClick={() => onSave(true, true)}>
                Accept All
              </RetroButton>
            </div>
          </RetroCard>
        </div>
      ) : null}
    </>
  );
}
