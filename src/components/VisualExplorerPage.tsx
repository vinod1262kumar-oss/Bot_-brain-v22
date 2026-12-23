import React, {useState} from 'react';
import {addDoc, collection, doc, serverTimestamp, updateDoc} from 'firebase/firestore';
import {
  ArrowRight,
  Atom,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Leaf,
  Lightbulb,
  MessageSquare,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import {VisualPoster} from '@/src/components/VisualPoster';
import {
  CustomSubjectAdder,
  EmptyState,
  ErrorBanner,
  INPUT_CLASS,
  LoadingSpinner,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import {
  OperationType,
  db,
  getFriendlyFirestoreMessage,
  getIdToken,
  handleFirestoreError,
  isNetworkOrOfflineError,
} from '@/src/lib/firebase';
import type {UserProfile, VisualExplorationCard} from '@/src/lib/types';
import {
  VALIDATION_LIMITS,
  cn,
  computeNextStreak,
  getDateKey,
  makeSafeId,
  mergeSubjectOptions,
} from '@/src/lib/utils';

interface VisualExplorerPageProps {
  profile: UserProfile;
  onAddCustomSubject: (subject: string) => Promise<{ok: boolean; error?: string}>;
  onAskTutorAboutTopic: (subject: string, topic: string) => void;
  onCompleteTopic: (subject: string, topic: string) => Promise<{ok: boolean; alreadyCompleted?: boolean; xpAwarded?: number; error?: string}>;
  onRefreshData: () => Promise<void>;
}

const STARTER_TOPICS = [
  {subject: 'Science', topic: 'How do rainbows form after rain?'},
  {subject: 'Biology', topic: 'How does photosynthesis turn sunlight into food?'},
  {subject: 'Physics', topic: 'Why do airplanes stay in the air?'},
  {subject: 'General', topic: 'How do black holes bend light?'},
];

const NODE_TONES = ['bg-[#FCECC2]', 'bg-[#DCEEFF]', 'bg-[#FFEBD6]', 'bg-[#DCF4E3]'] as const;

function renderDiagramIcon(iconKey: string) {
  switch (iconKey.toLowerCase()) {
    case 'zap':
      return <Zap className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
    case 'globe':
      return <Globe className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
    case 'layers':
      return <Layers className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
    case 'compass':
      return <Compass className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
    case 'atom':
      return <Atom className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
    case 'leaf':
      return <Leaf className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
    case 'lightbulb':
      return <Lightbulb className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
    default:
      return <Sparkles className="h-5 w-5 text-[#1E1D1B]" aria-hidden="true" />;
  }
}

export function VisualExplorerPage({
  profile,
  onAddCustomSubject,
  onAskTutorAboutTopic,
  onCompleteTopic,
  onRefreshData,
}: VisualExplorerPageProps) {
  const [subject, setSubject] = useState<string>(profile.preferredSubjects[0] || 'Science');
  const [topicInput, setTopicInput] = useState('');
  const [showSubjectAdder, setShowSubjectAdder] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<VisualExplorationCard | null>(null);
  const [activeSubject, setActiveSubject] = useState<string>('');
  const [activeTopic, setActiveTopic] = useState<string>('');
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [rewardNotice, setRewardNotice] = useState<string | null>(null);
  const [markingComplete, setMarkingComplete] = useState(false);
  const [topicCompleted, setTopicCompleted] = useState(false);

  const subjectOptions = mergeSubjectOptions([
    ...profile.preferredSubjects,
    ...(subject ? [subject] : []),
  ]);

  const exploreTopic = async (overrideTopic?: string, overrideSubject?: string) => {
    const cleanTopic = (overrideTopic ?? topicInput).trim();
    const cleanSubject = (overrideSubject ?? subject).trim() || 'General';
    if (!cleanTopic || generating) return;
    if (cleanTopic.length > 300) {
      setError('Please keep your topic or question under 300 characters.');
      return;
    }

    if (overrideTopic !== undefined) setTopicInput(overrideTopic);
    if (overrideSubject !== undefined) setSubject(overrideSubject);

    setGenerating(true);
    setError(null);
    setRewardNotice(null);
    setAnswerRevealed(false);

    try {
      const token = await getIdToken();
      const response = await fetch('/api/visuals/explore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          topic: cleanTopic,
          subject: cleanSubject,
          student: {
            age: profile.age,
            classLevel: profile.classLevel,
          },
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        card?: VisualExplorationCard;
        subject?: string;
        topic?: string;
        error?: string;
      };

      if (!response.ok || !payload.card) {
        setError(payload.error || 'Could not generate a visual concept board right now.');
        return;
      }

      setCard(payload.card);
      setActiveSubject(payload.subject || cleanSubject);
      setActiveTopic(payload.topic || cleanTopic);
      setTopicCompleted(false);

      // Log visual exploration to Learning History (XP is awarded server-side when marking the topic complete)
      const today = getDateKey();
      const nextStreak = computeNextStreak(profile.lastActiveDate, profile.streakDays);
      const nextLongest = Math.max(profile.longestStreak, nextStreak);
      const activityTitle = `Visual board: ${payload.card.title || cleanTopic}`.slice(
        0,
        VALIDATION_LIMITS.activityTitleMax,
      );

      try {
        await addDoc(collection(db, 'users', profile.uid, 'activities'), {
          ownerId: profile.uid,
          type: 'visual_explore',
          title: activityTitle,
          subject: cleanSubject.slice(0, VALIDATION_LIMITS.subjectMax),
          topic: cleanTopic.slice(0, VALIDATION_LIMITS.topicMax),
          dateKey: today,
          xpEarned: 0,
          coinsEarned: 0,
          referenceId: makeSafeId('vis'),
          createdAt: serverTimestamp(),
        });

        await updateDoc(doc(db, 'users', profile.uid), {
          totalXp: profile.totalXp,
          coins: profile.coins,
          streakDays: nextStreak,
          longestStreak: nextLongest,
          lastActiveDate: today,
          updatedAt: serverTimestamp(),
        });

        setRewardNotice('Saved to your Learning History! Mark this topic complete below to earn +25 XP.');
        await onRefreshData();
      } catch (fsErr) {
        if (isNetworkOrOfflineError(fsErr)) {
          setError(getFriendlyFirestoreMessage(fsErr));
        } else {
          try {
            handleFirestoreError(fsErr, OperationType.WRITE, `users/${profile.uid}/activities`);
          } catch {
            setError(getFriendlyFirestoreMessage(fsErr));
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Visual Explorer right now.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void exploreTopic();
  };

  const handleReset = () => {
    setCard(null);
    setTopicInput('');
    setRewardNotice(null);
    setError(null);
    setAnswerRevealed(false);
  };

  return (
    <div className="space-y-6">
      {/* Input Prompt Card */}
      <RetroCard tone="butter" className="p-5 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#1E1D1B]">
              Visual Concept Explorer
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#45413B]">
              Enter any question or topic and Bot_ brain builds an interactive visual flow showing <strong className="text-[#1E1D1B]">how it works</strong> and <strong className="text-[#1E1D1B]">why it is so interesting</strong>.
            </p>
          </div>
          {card ? (
            <RetroButton variant="secondary" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              New Topic
            </RetroButton>
          ) : null}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="visual-subject" className="block text-xs font-extrabold text-[#1E1D1B]">
                  Subject
                </label>
                <button
                  type="button"
                  onClick={() => setShowSubjectAdder((prev) => !prev)}
                  className="cursor-pointer text-[11px] font-extrabold text-[#B45309] hover:underline"
                >
                  {showSubjectAdder ? 'Close' : '+ New subject'}
                </button>
              </div>
              <select
                id="visual-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                disabled={generating}
                className={INPUT_CLASS}
              >
                {subjectOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-8">
              <label htmlFor="visual-topic" className="mb-1 block text-xs font-extrabold text-[#1E1D1B]">
                Question or topic
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="visual-topic"
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="e.g., How do volcanoes erupt and shape islands?"
                  maxLength={300}
                  disabled={generating}
                  className={cn(INPUT_CLASS, 'flex-1')}
                />
                <RetroButton type="submit" disabled={generating || !topicInput.trim()}>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {generating ? 'Building...' : 'Visualize'}
                </RetroButton>
              </div>
            </div>
          </div>

          {showSubjectAdder ? (
            <div className="rounded-xl border-[1.5px] border-dashed border-[#D6BA73] bg-white p-3">
              <CustomSubjectAdder
                compact
                existingSubjects={profile.preferredSubjects}
                onAdd={async (newSubject) => {
                  const res = await onAddCustomSubject(newSubject);
                  if (res.ok) {
                    setSubject(newSubject);
                    setShowSubjectAdder(false);
                  }
                  return res;
                }}
              />
            </div>
          ) : null}
        </form>
      </RetroCard>

      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}
      {rewardNotice ? (
        <div className="rounded-xl border-[1.5px] border-[#166534] bg-[#DCF4E3] px-4 py-2.5 text-xs font-extrabold text-[#14532D]">
          {rewardNotice}
        </div>
      ) : null}

      {/* Main Content Area */}
      {generating ? (
        <RetroCard tone="white" className="py-16">
          <LoadingSpinner label="Bot_ brain is designing your visual concept board..." />
        </RetroCard>
      ) : !card ? (
        <RetroCard tone="white" className="p-6">
          <EmptyState
            icon={<Lightbulb className="h-6 w-6" />}
            title="Turn any topic into a visual concept board"
            description="Ask how something works or why it matters. Bot_ brain breaks it down into a connected diagram flow, step-by-step mechanics, surprising facts, and a quick curiosity check."
          />
          <div className="mx-auto mt-5 grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
            {STARTER_TOPICS.map((starter) => (
              <button
                key={starter.topic}
                type="button"
                onClick={() => void exploreTopic(starter.topic, starter.subject)}
                className="cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] px-3.5 py-3 text-left transition-colors hover:bg-[#FCECC2]"
              >
                <p className="text-[11px] font-extrabold text-[#B45309]">{starter.subject}</p>
                <p className="mt-0.5 text-xs font-bold text-[#1E1D1B]">{starter.topic}</p>
              </button>
            ))}
          </div>
        </RetroCard>
      ) : (
        <div className="space-y-6">
          {/* Illustrated Visual Poster Image (downloadable PNG) */}
          <VisualPoster card={card} subject={activeSubject} />

          {/* Result Header Card */}
          <RetroCard tone="white" className="p-5 sm:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="space-y-1.5">
                <p className="text-xs font-extrabold tracking-wide text-[#B45309]">
                  {activeSubject.toUpperCase()} · {profile.classLevel}
                </p>
                <h3 className="font-display text-2xl font-bold text-[#1E1D1B] sm:text-3xl">
                  {card.title}
                </h3>
                <p className="max-w-2xl text-sm leading-relaxed text-[#45413B]">
                  {card.summary}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start">
                <RetroButton
                  variant="secondary"
                  disabled={markingComplete || topicCompleted}
                  onClick={() => {
                    setMarkingComplete(true);
                    void onCompleteTopic(activeSubject, card.title || activeTopic)
                      .then((res) => {
                        if (res.ok) {
                          setTopicCompleted(true);
                          setRewardNotice(
                            res.alreadyCompleted
                              ? 'This topic was already completed earlier (no duplicate XP awarded).'
                              : `Topic completed! +${res.xpAwarded ?? 25} XP awarded.`,
                          );
                        } else if (res.error) {
                          setError(res.error);
                        }
                      })
                      .finally(() => setMarkingComplete(false));
                  }}
                >
                  <CheckCircle2 className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                  {topicCompleted
                    ? 'Topic Completed'
                    : markingComplete
                      ? 'Saving...'
                      : 'Complete Topic (+25 XP)'}
                </RetroButton>
                <RetroButton
                  onClick={() => onAskTutorAboutTopic(activeSubject, activeTopic || card.title)}
                  className="shrink-0"
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  Ask AI Tutor about this
                </RetroButton>
              </div>
            </div>
          </RetroCard>

          {/* Interactive Concept Flow Diagram */}
          {Array.isArray(card.diagramNodes) && card.diagramNodes.length > 0 ? (
            <RetroCard tone="soft" className="p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h4 className="font-display text-lg font-bold text-[#1E1D1B]">
                  Concept Flow Diagram
                </h4>
                <span className="text-xs font-bold text-[#5C5851]">Follow steps left to right</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {card.diagramNodes.slice(0, 4).map((node, idx, arr) => (
                  <div key={`${node.label}-${idx}`} className="relative flex items-stretch gap-2">
                    <div
                      className={cn(
                        'flex flex-1 flex-col rounded-2xl border-[1.5px] border-[#1E1D1B] p-4 shadow-[0_3px_0_rgba(30,29,27,0.08)]',
                        NODE_TONES[idx % NODE_TONES.length],
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-white">
                          {renderDiagramIcon(node.iconKey)}
                        </div>
                        <span className="font-display text-xs font-bold text-[#5C5851] tabular-nums">
                          0{idx + 1}
                        </span>
                      </div>
                      <h5 className="mt-3 font-display text-base font-bold text-[#1E1D1B]">
                        {node.label}
                      </h5>
                      <p className="mt-1 text-xs leading-relaxed text-[#45413B]">{node.detail}</p>
                    </div>
                    {idx < arr.length - 1 ? (
                      <div
                        aria-hidden="true"
                        className="hidden items-center justify-center text-[#1E1D1B] lg:flex"
                      >
                        <ArrowRight className="h-4 w-4 shrink-0" />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </RetroCard>
          ) : null}

          {/* How It Works + Why It's Interesting */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <RetroCard tone="sky" className="p-5 sm:p-6 lg:col-span-7">
              <h4 className="font-display text-xl font-bold text-[#1E1D1B]">How It Works</h4>
              <p className="mt-0.5 text-xs font-semibold text-[#45413B]">
                Step-by-step breakdown tailored for your level
              </p>

              <ol className="mt-4 space-y-3">
                {(card.howItWorks || []).map((item, idx) => (
                  <li
                    key={`${item.step}-${idx}`}
                    className="flex items-start gap-3 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white p-3.5"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#1E1D1B] bg-[#FFE194] font-display text-xs font-bold text-[#1E1D1B] tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#1E1D1B]">{item.step}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#45413B]">{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </RetroCard>

            <RetroCard tone="peach" className="p-5 sm:p-6 lg:col-span-5">
              <h4 className="font-display text-xl font-bold text-[#1E1D1B]">
                Why It’s So Interesting
              </h4>
              <p className="mt-0.5 text-xs font-semibold text-[#45413B]">
                Surprising connections worth remembering
              </p>

              <ul className="mt-4 space-y-3">
                {(card.whyInteresting || []).map((fact, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white p-3.5 text-xs leading-relaxed font-semibold text-[#1E1D1B]"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            </RetroCard>
          </div>

          {/* Curiosity Check Card */}
          {card.curiosityQuestion ? (
            <RetroCard tone="mint" className="p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-extrabold tracking-wide text-[#15803D]">
                    CURIOSITY CHECK
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-[#1E1D1B]">
                    {card.curiosityQuestion}
                  </p>
                </div>
                <RetroButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setAnswerRevealed((prev) => !prev)}
                  className="shrink-0 self-start sm:self-center"
                >
                  {answerRevealed ? (
                    <>
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                      Hide Answer
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      Reveal Answer
                    </>
                  )}
                </RetroButton>
              </div>
              {answerRevealed ? (
                <div className="mt-4 rounded-xl border-[1.5px] border-[#1E1D1B] bg-white p-4 text-sm leading-relaxed font-semibold text-[#1E1D1B]">
                  {card.curiosityAnswer}
                </div>
              ) : null}
            </RetroCard>
          ) : null}
        </div>
      )}
    </div>
  );
}
