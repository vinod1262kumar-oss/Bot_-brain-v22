import React, {useState} from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  History,
  MessageSquare,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {PreLoginIntro} from '@/src/components/PreLoginIntro';
import {
  BotBrainLogo,
  CustomSubjectAdder,
  ErrorBanner,
  FormField,
  INPUT_CLASS,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import type {LearningStyle} from '@/src/lib/types';
import {
  CLASS_LEVEL_OPTIONS,
  LEARNING_STYLE_OPTIONS,
  VALIDATION_LIMITS,
  cn,
  mergeSubjectOptions,
} from '@/src/lib/utils';

interface LoginViewProps {
  busy: boolean;
  error: string | null;
  onSignIn: () => void;
  onClearError: () => void;
  onOpenCookiePrefs: () => void;
}

export function LoginScreen({
  busy,
  error,
  onSignIn,
  onClearError,
  onOpenCookiePrefs,
}: LoginViewProps) {
  return (
    <div id="login-top" className="min-h-screen w-full overflow-x-clip bg-[#ECEAE5]">
      <div className="flex min-h-svh flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-4xl overflow-hidden rounded-[24px] border-[1.5px] border-[#1E1D1B] bg-white shadow-[0_6px_0_rgba(30,29,27,0.08)]">
          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Left: Brand & Sign In */}
            <div className="flex flex-col justify-between p-6 sm:p-10 md:col-span-6 md:dashed-divider-r">
              <div>
                <BotBrainLogo className="h-14 max-w-[230px]" />
                <h1 className="mt-8 font-display text-3xl font-bold tracking-tight text-[#1E1D1B]">
                  Welcome to Bot_ brain
                </h1>
                <p className="mt-2.5 text-sm leading-relaxed text-[#5C5851]">
                  Your friendly AI student learning companion. Sign in with your Google account to create your student profile, chat with your adaptive AI tutor, upload private study materials, and track your real learning history.
                </p>

                {error ? (
                  <ErrorBanner message={error} onDismiss={onClearError} className="mt-5" />
                ) : null}

                <div className="mt-7 space-y-3">
                  <RetroButton
                    size="lg"
                    className="w-full justify-center"
                    onClick={onSignIn}
                    disabled={busy}
                  >
                    {busy ? 'Signing you in...' : 'Continue with Google'}
                  </RetroButton>
                  <p className="text-center text-xs text-[#5C5851]">
                    Google Sign-In keeps your account verified and private. We never ask for your home address, school address, or full date of birth.
                  </p>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#C8C2B7] pt-4 text-xs text-[#5C5851]">
                <span>Bot_ brain · Student Privacy First</span>
                <button
                  type="button"
                  onClick={onOpenCookiePrefs}
                  className="cursor-pointer font-bold text-[#1E1D1B] underline decoration-[#D97706] underline-offset-2 hover:text-[#B45309]"
                >
                  Cookie preferences
                </button>
              </div>
            </div>

            {/* Right: Friendly Overview Cards */}
            <div className="flex flex-col justify-center gap-4 bg-[#FAF8F4] p-6 sm:p-8 md:col-span-6">
              <h2 className="font-display text-lg font-semibold text-[#1E1D1B]">
                Inside Bot_ brain
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <RetroCard tone="butter" flat className="p-4">
                  <MessageSquare className="h-5 w-5 text-[#B45309]" aria-hidden="true" />
                  <p className="mt-2 font-display text-sm font-semibold text-[#1E1D1B]">
                    AI Tutor
                  </p>
                  <p className="mt-0.5 text-xs text-[#45413B]">
                    Step-by-step explanations adapted to your age and class.
                  </p>
                </RetroCard>

                <RetroCard tone="sky" flat className="p-4">
                  <FileText className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
                  <p className="mt-2 font-display text-sm font-semibold text-[#1E1D1B]">
                    Study Materials
                  </p>
                  <p className="mt-0.5 text-xs text-[#45413B]">
                    Upload private PDFs, notes, or images and ask questions about them.
                  </p>
                </RetroCard>

                <RetroCard tone="amber" flat className="p-4">
                  <BookOpen className="h-5 w-5 text-[#9A3412]" aria-hidden="true" />
                  <p className="mt-2 font-display text-sm font-semibold text-[#1E1D1B]">
                    Real Dashboard
                  </p>
                  <p className="mt-0.5 text-xs text-[#45413B]">
                    Track your actual XP, coins, streaks, and daily activity.
                  </p>
                </RetroCard>

                <RetroCard tone="coral" flat className="p-4">
                  <History className="h-5 w-5 text-[#9F1239]" aria-hidden="true" />
                  <p className="mt-2 font-display text-sm font-semibold text-[#1E1D1B]">
                    Learning History
                  </p>
                  <p className="mt-0.5 text-xs text-[#45413B]">
                    Revisit past tutor conversations and uploaded files anytime.
                  </p>
                </RetroCard>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white px-4 py-3 text-xs text-[#45413B]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
                <span>
                  Your tutor conversations and study materials are stored privately for your account only.
                </span>
              </div>
            </div>
          </div>
        </div>

        <a
          href="#bot-brain-intro"
          className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-[#5C5851] transition hover:text-[#1E1D1B]"
        >
          <span>See how Bot_ brain works before signing in</span>
          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <PreLoginIntro busy={busy} onSignIn={onSignIn} />
    </div>
  );
}

export interface OnboardingPayload {
  displayName: string;
  age: number;
  classLevel: string;
  learningStyle: LearningStyle;
  preferredSubjects: string[];
  privacyAccepted: boolean;
  analyticsConsent: boolean;
  preferencesConsent: boolean;
}

interface OnboardingFlowProps {
  defaultName: string;
  initialAnalytics: boolean;
  initialPreferences: boolean;
  busy: boolean;
  error: string | null;
  onComplete: (payload: OnboardingPayload) => void;
  onSignOut: () => void;
}

export function OnboardingFlow({
  defaultName,
  initialAnalytics,
  initialPreferences,
  busy,
  error,
  onComplete,
  onSignOut,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(defaultName.slice(0, VALIDATION_LIMITS.displayNameMax));
  const [ageInput, setAgeInput] = useState('14');
  const [classLevel, setClassLevel] = useState<string>('Class 8');
  const [learningStyle, setLearningStyle] = useState<LearningStyle>('step_by_step');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(['Mathematics', 'Science']);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [analyticsConsent, setAnalyticsConsent] = useState(initialAnalytics);
  const [preferencesConsent, setPreferencesConsent] = useState(initialPreferences);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const toggleSubject = (subject: string) => {
    setSelectedSubjects((prev) => {
      if (prev.includes(subject)) {
        return prev.filter((item) => item !== subject);
      }
      if (prev.length >= VALIDATION_LIMITS.maxSubjects) {
        return prev;
      }
      return [...prev, subject];
    });
  };

  const validateStep1 = (): boolean => {
    const errors: Record<string, string> = {};
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      errors.displayName = 'Please enter your name.';
    } else if (trimmedName.length > VALIDATION_LIMITS.displayNameMax) {
      errors.displayName = `Name must be ${VALIDATION_LIMITS.displayNameMax} characters or fewer.`;
    }
    const parsedAge = Number(ageInput);
    if (!Number.isInteger(parsedAge) || parsedAge < VALIDATION_LIMITS.minAge || parsedAge > VALIDATION_LIMITS.maxAge) {
      errors.age = `Please enter an age between ${VALIDATION_LIMITS.minAge} and ${VALIDATION_LIMITS.maxAge}.`;
    }
    if (!classLevel.trim()) {
      errors.classLevel = 'Please select your current school class or grade.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const validateStep2 = (): boolean => {
    const errors: Record<string, string> = {};
    if (selectedSubjects.length === 0) {
      errors.subjects = 'Choose at least 1 subject you want to study.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!privacyAccepted) {
      setFieldErrors({privacy: 'Please confirm that you have read and accept the student privacy notice.'});
      return;
    }
    onComplete({
      displayName: displayName.trim(),
      age: Number(ageInput),
      classLevel: classLevel.trim(),
      learningStyle,
      preferredSubjects: selectedSubjects,
      privacyAccepted: true,
      analyticsConsent,
      preferencesConsent,
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#ECEAE5] p-4 sm:p-6">
      <div className="w-full max-w-2xl">
        <div className="mb-4 flex items-center justify-between px-1">
          <BotBrainLogo compact />
          <button
            type="button"
            onClick={onSignOut}
            className="cursor-pointer text-xs font-bold text-[#5C5851] hover:text-[#1E1D1B]"
          >
            Sign out
          </button>
        </div>

        <RetroCard tone="white" className="p-6 sm:p-8">
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-dashed border-[#C8C2B7] pb-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#1E1D1B]">
                Set up your Bot_ brain profile
              </h1>
              <p className="mt-1 text-sm text-[#5C5851]">
                Step {step} of 3 · Takes less than a minute
              </p>
            </div>
            <div className="flex items-center gap-2">
              {[1, 2, 3].map((num) => (
                <span
                  key={num}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-[#1E1D1B] text-xs font-extrabold tabular-nums',
                    step === num
                      ? 'bg-[#FFE194] text-[#1E1D1B]'
                      : step > num
                        ? 'bg-[#DCF4E3] text-[#166534]'
                        : 'bg-white text-[#5C5851]',
                  )}
                >
                  {step > num ? <Check className="h-4 w-4" /> : num}
                </span>
              ))}
            </div>
          </div>

          {error ? <ErrorBanner message={error} className="mb-5" /> : null}

          <form onSubmit={handleSubmit} noValidate>
            {step === 1 ? (
              <div className="space-y-4">
                <FormField
                  label="Your name"
                  htmlFor="onboard-name"
                  hint="Bot_ brain uses this to greet you on your dashboard."
                  error={fieldErrors.displayName}
                  required
                >
                  <input
                    id="onboard-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Aarav Sharma"
                    maxLength={VALIDATION_LIMITS.displayNameMax}
                    className={INPUT_CLASS}
                  />
                </FormField>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Age"
                    htmlFor="onboard-age"
                    hint="Used only to adjust AI explanation difficulty."
                    error={fieldErrors.age}
                    required
                  >
                    <input
                      id="onboard-age"
                      type="number"
                      min={VALIDATION_LIMITS.minAge}
                      max={VALIDATION_LIMITS.maxAge}
                      value={ageInput}
                      onChange={(e) => setAgeInput(e.target.value)}
                      className={cn(INPUT_CLASS, 'tabular-nums')}
                    />
                  </FormField>

                  <FormField
                    label="Current school class"
                    htmlFor="onboard-class"
                    hint="Helps tailor examples to your curriculum level."
                    error={fieldErrors.classLevel}
                    required
                  >
                    <select
                      id="onboard-class"
                      value={classLevel}
                      onChange={(e) => setClassLevel(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      {CLASS_LEVEL_OPTIONS.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>

                <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] px-4 py-3 text-xs text-[#5C5851]">
                  We intentionally do <strong className="text-[#1E1D1B]">not</strong> ask for your full date of birth, phone number, home address, or school address.
                </div>
              </div>
            ) : null}

            {step === 2 ? (
              <div className="space-y-5">
                <div>
                  <p className="mb-2 text-sm font-bold text-[#1E1D1B]">
                    How should Bot_ brain explain topics?
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {LEARNING_STYLE_OPTIONS.map((opt) => {
                      const active = learningStyle === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setLearningStyle(opt.value)}
                          className={cn(
                            'cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] p-3.5 text-left transition-colors',
                            active ? 'bg-[#FCECC2]' : 'bg-white hover:bg-[#FAF8F4]',
                          )}
                        >
                          <p className="text-sm font-extrabold text-[#1E1D1B]">{opt.label}</p>
                          <p className="mt-0.5 text-xs text-[#5C5851]">{opt.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#1E1D1B]">
                      Preferred subjects <span className="text-[#B91C1C]">*</span>
                    </p>
                    <span className="text-xs font-semibold text-[#5C5851] tabular-nums">
                      {selectedSubjects.length}/{VALIDATION_LIMITS.maxSubjects} selected
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {mergeSubjectOptions(selectedSubjects).map((subject) => {
                      const selected = selectedSubjects.includes(subject);
                      return (
                        <button
                          key={subject}
                          type="button"
                          onClick={() => toggleSubject(subject)}
                          className={cn(
                            'min-h-[38px] cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] px-3.5 py-1.5 text-xs font-bold transition-colors',
                            selected ? 'bg-[#FFE194] text-[#1E1D1B]' : 'bg-white text-[#5C5851] hover:bg-[#FAF8F4]',
                          )}
                        >
                          {selected ? '✓ ' : ''}
                          {subject}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3">
                    <CustomSubjectAdder
                      compact
                      existingSubjects={selectedSubjects}
                      onAdd={(newSubject) => {
                        setSelectedSubjects((prev) =>
                          prev.some((item) => item.toLowerCase() === newSubject.toLowerCase())
                            ? prev
                            : [...prev, newSubject],
                        );
                        setFieldErrors((prev) => ({...prev, subjects: ''}));
                        return {ok: true};
                      }}
                    />
                  </div>
                  {fieldErrors.subjects ? (
                    <p role="alert" className="mt-2 text-xs font-semibold text-[#B91C1C]">
                      {fieldErrors.subjects}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {step === 3 ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FCECC2] p-3.5">
                    <div className="flex items-center gap-2 font-bold text-sm text-[#1E1D1B]">
                      <UserCheck className="h-4 w-4" /> Dashboard
                    </div>
                    <p className="mt-1 text-xs text-[#45413B]">
                      Shows your real XP, coins, streak, daily progress, and activity calendar.
                    </p>
                  </div>
                  <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#DCEEFF] p-3.5">
                    <div className="flex items-center gap-2 font-bold text-sm text-[#1E1D1B]">
                      <MessageSquare className="h-4 w-4" /> AI Tutor
                    </div>
                    <p className="mt-1 text-xs text-[#45413B]">
                      Explains concepts tailored to {classLevel} and remembers follow-ups in each chat.
                    </p>
                  </div>
                  <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FFEBD6] p-3.5">
                    <div className="flex items-center gap-2 font-bold text-sm text-[#1E1D1B]">
                      <FileText className="h-4 w-4" /> Study Materials
                    </div>
                    <p className="mt-1 text-xs text-[#45413B]">
                      Keep PDFs, notes, and images private and ask the AI Tutor directly about them.
                    </p>
                  </div>
                  <div className="rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FFD2D5] p-3.5">
                    <div className="flex items-center gap-2 font-bold text-sm text-[#1E1D1B]">
                      <History className="h-4 w-4" /> Learning History
                    </div>
                    <p className="mt-1 text-xs text-[#45413B]">
                      Search, filter, and reopen your previous conversations and study files.
                    </p>
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] p-4">
                  <p className="text-sm font-extrabold text-[#1E1D1B]">Privacy & cookie preferences</p>

                  <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#45413B]">
                    <input
                      type="checkbox"
                      checked={privacyAccepted}
                      onChange={(e) => {
                        setPrivacyAccepted(e.target.checked);
                        setFieldErrors((prev) => ({...prev, privacy: ''}));
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#D97706]"
                    />
                    <span>
                      I agree to the Bot_ brain privacy notice: my profile, AI Tutor chats, and uploaded study materials are stored privately for my account and never shared with other students.
                    </span>
                  </label>
                  {fieldErrors.privacy ? (
                    <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
                      {fieldErrors.privacy}
                    </p>
                  ) : null}

                  <div className="grid grid-cols-1 gap-2 border-t border-dashed border-[#C8C2B7] pt-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1E1D1B]">
                      <input
                        type="checkbox"
                        checked={preferencesConsent}
                        onChange={(e) => setPreferencesConsent(e.target.checked)}
                        className="h-4 w-4 cursor-pointer accent-[#D97706]"
                      />
                      Allow preference cookies
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1E1D1B]">
                      <input
                        type="checkbox"
                        checked={analyticsConsent}
                        onChange={(e) => setAnalyticsConsent(e.target.checked)}
                        className="h-4 w-4 cursor-pointer accent-[#D97706]"
                      />
                      Allow optional analytics cookies
                    </label>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="mt-7 flex items-center justify-between gap-3">
              {step > 1 ? (
                <RetroButton
                  variant="secondary"
                  onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                  disabled={busy}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </RetroButton>
              ) : (
                <span />
              )}

              {step < 3 ? (
                <RetroButton
                  onClick={() => {
                    if (step === 1 && validateStep1()) setStep(2);
                    if (step === 2 && validateStep2()) setStep(3);
                  }}
                >
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </RetroButton>
              ) : (
                <RetroButton type="submit" disabled={busy}>
                  {busy ? 'Saving profile...' : 'Finish & open Dashboard'}
                </RetroButton>
              )}
            </div>
          </form>
        </RetroCard>
      </div>
    </div>
  );
}
