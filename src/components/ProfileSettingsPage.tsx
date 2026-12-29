import React, {useEffect, useState} from 'react';
import {addDoc, collection, doc, serverTimestamp, updateDoc} from 'firebase/firestore';
import {Cookie, ShieldCheck} from 'lucide-react';
import {
  CustomSubjectAdder,
  ErrorBanner,
  FormField,
  INPUT_CLASS,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import {useToast} from '@/src/components/ui/ToastProvider';
import {LevelProgressCard, XpHistoryCard} from '@/src/components/XpHistoryCard';
import {
  OperationType,
  db,
  getFriendlyFirestoreMessage,
  handleFirestoreError,
  isNetworkOrOfflineError,
} from '@/src/lib/firebase';
import type {LearningStyle, UserProfile} from '@/src/lib/types';
import {
  CLASS_LEVEL_OPTIONS,
  LEARNING_STYLE_OPTIONS,
  VALIDATION_LIMITS,
  cn,
  getDateKey,
  mergeSubjectOptions,
} from '@/src/lib/utils';
import type {XpSummaryResponse} from '@/src/lib/xp';

interface ProfileSettingsPageProps {
  profile: UserProfile;
  xpSummary: XpSummaryResponse;
  onOpenCookieModal: () => void;
  onRefreshData: () => Promise<void>;
}

export function ProfileSettingsPage({
  profile,
  xpSummary,
  onOpenCookieModal,
  onRefreshData,
}: ProfileSettingsPageProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [ageInput, setAgeInput] = useState(String(profile.age));
  const [classLevel, setClassLevel] = useState(profile.classLevel);
  const [learningStyle, setLearningStyle] = useState<LearningStyle>(profile.learningStyle);
  const [preferredSubjects, setPreferredSubjects] = useState<string[]>(profile.preferredSubjects);
  const {showToast} = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const hasUnsavedChanges =
    displayName.trim() !== profile.displayName.trim() ||
    ageInput.trim() !== String(profile.age) ||
    classLevel !== profile.classLevel ||
    learningStyle !== profile.learningStyle ||
    JSON.stringify([...preferredSubjects].sort()) !==
      JSON.stringify([...profile.preferredSubjects].sort());

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  const toggleSubject = (subject: string) => {
    setPreferredSubjects((prev) => {
      if (prev.includes(subject)) return prev.filter((item) => item !== subject);
      if (prev.length >= VALIDATION_LIMITS.maxSubjects) return prev;
      return [...prev, subject];
    });
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSavedNotice(null);
    setError(null);

    const errors: Record<string, string> = {};
    const cleanName = displayName.trim();
    if (!cleanName) {
      errors.displayName = 'Name cannot be empty.';
    } else if (cleanName.length > VALIDATION_LIMITS.displayNameMax) {
      errors.displayName = `Name must be ${VALIDATION_LIMITS.displayNameMax} characters or fewer.`;
    }
    const parsedAge = Number(ageInput);
    if (!Number.isInteger(parsedAge) || parsedAge < VALIDATION_LIMITS.minAge || parsedAge > VALIDATION_LIMITS.maxAge) {
      errors.age = `Enter an age between ${VALIDATION_LIMITS.minAge} and ${VALIDATION_LIMITS.maxAge}.`;
    }
    if (preferredSubjects.length === 0) {
      errors.subjects = 'Keep at least 1 preferred subject selected.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const previousSnapshot = {
      displayName: profile.displayName,
      age: profile.age,
      classLevel: profile.classLevel,
      learningStyle: profile.learningStyle,
      preferredSubjects: [...profile.preferredSubjects],
    };

    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: cleanName,
        age: parsedAge,
        classLevel: classLevel.trim(),
        learningStyle,
        preferredSubjects,
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'users', profile.uid, 'activities'), {
        ownerId: profile.uid,
        type: 'profile_update',
        title: 'Updated learning profile & preferences',
        subject: preferredSubjects[0] || 'General',
        topic: '',
        dateKey: getDateKey(),
        xpEarned: 0,
        coinsEarned: 0,
        referenceId: profile.uid,
        createdAt: serverTimestamp(),
      });

      await onRefreshData();
      setSavedNotice('Profile settings saved. The AI Tutor will adapt right away.');

      const hasChanges =
        previousSnapshot.displayName !== cleanName ||
        previousSnapshot.age !== parsedAge ||
        previousSnapshot.classLevel !== classLevel.trim() ||
        previousSnapshot.learningStyle !== learningStyle ||
        JSON.stringify(previousSnapshot.preferredSubjects) !== JSON.stringify(preferredSubjects);

      showToast({
        key: 'profile-saved',
        variant: 'success',
        title: 'Profile preferences saved',
        description: hasChanges
          ? 'The AI Tutor will adapt to your updated settings.'
          : 'Your preferences are up to date.',
        actionLabel: hasChanges ? 'Undo' : undefined,
        onAction: hasChanges
          ? () => {
              void (async () => {
                try {
                  await updateDoc(doc(db, 'users', profile.uid), {
                    displayName: previousSnapshot.displayName,
                    age: previousSnapshot.age,
                    classLevel: previousSnapshot.classLevel,
                    learningStyle: previousSnapshot.learningStyle,
                    preferredSubjects: previousSnapshot.preferredSubjects,
                    updatedAt: serverTimestamp(),
                  });
                  setDisplayName(previousSnapshot.displayName);
                  setAgeInput(String(previousSnapshot.age));
                  setClassLevel(previousSnapshot.classLevel);
                  setLearningStyle(previousSnapshot.learningStyle);
                  setPreferredSubjects(previousSnapshot.preferredSubjects);
                  await onRefreshData();
                  setSavedNotice('Reverted to your previous profile settings.');
                  showToast({
                    key: 'profile-reverted',
                    variant: 'info',
                    title: 'Previous preferences restored',
                  });
                } catch (undoErr) {
                  const message = getFriendlyFirestoreMessage(undoErr);
                  setError(message);
                  showToast({
                    key: 'profile-undo-error',
                    variant: 'error',
                    title: 'Could not undo profile changes',
                    description: message,
                  });
                }
              })();
            }
          : undefined,
      });
    } catch (err) {
      const msg = getFriendlyFirestoreMessage(err);
      if (isNetworkOrOfflineError(err)) {
        setError(msg);
      } else {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
        } catch {
          setError(msg);
        }
      }
      showToast({
        key: 'profile-save-error',
        variant: 'error',
        title: 'Could not save preferences',
        description: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <LevelProgressCard levelInfo={xpSummary.levelInfo} compact />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-8">
        <RetroCard tone="white" className="p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-[#1E1D1B]">
            Student Profile & Learning Preferences
          </h2>
          <p className="mt-0.5 text-xs text-[#5C5851]">
            Updates here immediately adjust how Bot_ brain explains topics in the AI Tutor.
          </p>

          {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} className="mt-4" /> : null}
          {savedNotice ? (
            <div className="mt-4 rounded-xl border-[1.5px] border-[#166534] bg-[#DCF4E3] px-4 py-3 text-sm font-bold text-[#14532D]">
              {savedNotice}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-5" noValidate>
            <FormField
              label="Display name"
              htmlFor="settings-name"
              error={fieldErrors.displayName}
              required
            >
              <input
                id="settings-name"
                type="text"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (fieldErrors.displayName) setFieldErrors((prev) => ({...prev, displayName: ''}));
                }}
                maxLength={VALIDATION_LIMITS.displayNameMax}
                aria-invalid={Boolean(fieldErrors.displayName)}
                aria-describedby={fieldErrors.displayName ? 'settings-name-error' : undefined}
                className={INPUT_CLASS}
              />
            </FormField>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                label="Age"
                htmlFor="settings-age"
                error={fieldErrors.age}
                required
              >
                <input
                  id="settings-age"
                  type="number"
                  min={VALIDATION_LIMITS.minAge}
                  max={VALIDATION_LIMITS.maxAge}
                  value={ageInput}
                  onChange={(e) => {
                    setAgeInput(e.target.value);
                    if (fieldErrors.age) setFieldErrors((prev) => ({...prev, age: ''}));
                  }}
                  aria-invalid={Boolean(fieldErrors.age)}
                  aria-describedby={fieldErrors.age ? 'settings-age-error' : undefined}
                  className={cn(INPUT_CLASS, 'tabular-nums')}
                />
              </FormField>

              <FormField label="Current school class" htmlFor="settings-class" required>
                <select
                  id="settings-class"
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

            <div>
              <p className="mb-2 text-sm font-bold text-[#1E1D1B]">Preferred explanation style</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {LEARNING_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLearningStyle(opt.value)}
                    className={cn(
                      'cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] p-3 text-left transition-colors',
                      learningStyle === opt.value ? 'bg-[#FCECC2]' : 'bg-white hover:bg-[#FAF8F4]',
                    )}
                  >
                    <p className="text-sm font-extrabold text-[#1E1D1B]">{opt.label}</p>
                    <p className="mt-0.5 text-xs text-[#5C5851]">{opt.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#1E1D1B]">Preferred subjects</p>
                <span className="text-xs font-semibold text-[#5C5851] tabular-nums">
                  {preferredSubjects.length}/{VALIDATION_LIMITS.maxSubjects} selected
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {mergeSubjectOptions(preferredSubjects).map((subject) => {
                  const selected = preferredSubjects.includes(subject);
                  return (
                    <button
                      key={subject}
                      type="button"
                      onClick={() => toggleSubject(subject)}
                      className={cn(
                        'min-h-[36px] cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] px-3 py-1.5 text-xs font-bold transition-colors',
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
                  existingSubjects={preferredSubjects}
                  onAdd={(newSubject) => {
                    setPreferredSubjects((prev) =>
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
                <p role="alert" className="mt-1.5 text-xs font-semibold text-[#B91C1C]">
                  {fieldErrors.subjects}
                </p>
              ) : null}
            </div>

            <div className="flex justify-end pt-2">
              <RetroButton type="submit" disabled={saving}>
                {saving ? 'Saving changes...' : 'Save Preferences'}
              </RetroButton>
            </div>
          </form>
        </RetroCard>
      </div>

      <div className="space-y-4 lg:col-span-4">
        <RetroCard tone="butter" className="p-5">
          <div className="flex items-center gap-2 font-display text-lg font-semibold text-[#1E1D1B]">
            <ShieldCheck className="h-5 w-5 text-[#15803D]" aria-hidden="true" />
            Privacy & Data Safety
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#45413B]">
            Bot_ brain only stores the minimal learning details needed to adapt your AI Tutor. We never collect your full date of birth, phone number, home address, or school address.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[#45413B]">
            All AI Tutor conversations and uploaded study materials are private to your signed-in account.
          </p>
        </RetroCard>

        <RetroCard tone="white" className="p-5">
          <div className="flex items-center gap-2 font-display text-lg font-semibold text-[#1E1D1B]">
            <Cookie className="h-5 w-5 text-[#D97706]" aria-hidden="true" />
            Cookie Consent
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#5C5851]">
            Essential cookies: <strong className="text-[#15803D]">Always on</strong>
            <br />
            Preference cookies:{' '}
            <strong className="text-[#1E1D1B]">
              {profile.cookieConsent?.preferences ? 'Allowed' : 'Off'}
            </strong>
            <br />
            Optional analytics:{' '}
            <strong className="text-[#1E1D1B]">
              {profile.cookieConsent?.analytics ? 'Allowed' : 'Off'}
            </strong>
          </p>
          <RetroButton
            variant="secondary"
            size="sm"
            className="mt-4 w-full"
            onClick={onOpenCookieModal}
          >
            Manage Cookie Preferences
          </RetroButton>
          </RetroCard>
        </div>
      </div>

      <XpHistoryCard transactions={xpSummary.transactions} />
    </div>
  );
}
