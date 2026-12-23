import React, {useEffect, useRef, useState} from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {FileText, Plus, Send, Sparkles, X} from 'lucide-react';
import {
  CustomSubjectAdder,
  EmptyState,
  ErrorBanner,
  INPUT_CLASS,
  LoadingSpinner,
  RetroButton,
  RetroCard,
  SafeMarkdown,
} from '@/src/components/ui/Primitives';
import {
  loadPreferredSubjectIfConsented,
  savePreferredSubjectIfConsented,
} from '@/src/lib/cookieConsent';
import {
  OperationType,
  db,
  getFriendlyFirestoreMessage,
  getIdToken,
  handleFirestoreError,
  isNetworkOrOfflineError,
} from '@/src/lib/firebase';
import type {
  ConversationRecord,
  StudyMaterialRecord,
  TutorMessageRecord,
  UserProfile,
} from '@/src/lib/types';
import {
  VALIDATION_LIMITS,
  cn,
  computeNextStreak,
  formatTime,
  getDateKey,
  makeSafeId,
  mergeSubjectOptions,
  toDateOrNull,
} from '@/src/lib/utils';

interface TutorPageProps {
  profile: UserProfile;
  materials: StudyMaterialRecord[];
  activeConversation: ConversationRecord | null;
  preselectedMaterialId: string | null;
  preselectedSubject?: string | null;
  preselectedTopic?: string | null;
  onClearPreselectedMaterial: () => void;
  onClearPreselectedTopic?: () => void;
  onSelectConversation: (conversation: ConversationRecord | null) => void;
  onAddCustomSubject: (subject: string) => Promise<{ok: boolean; error?: string}>;
  onServerXpReward: (reward: {
    xpAwarded: number;
    coinsAwarded?: number;
    coins?: number;
    label: string;
    totalXp: number;
    previousLevel: number;
    leveledUp: boolean;
  }) => Promise<void>;
  onRefreshData: () => Promise<void>;
}

const STARTER_PROMPTS = [
  'Explain fractions using a simple pizza example',
  'Give me a step-by-step guide to photosynthesis',
  'Quiz me with 2 quick practice questions on my subject',
  'Help me break down how to solve a linear equation',
];

export function TutorPage({
  profile,
  materials,
  activeConversation,
  preselectedMaterialId,
  preselectedSubject,
  preselectedTopic,
  onClearPreselectedMaterial,
  onClearPreselectedTopic,
  onSelectConversation,
  onAddCustomSubject,
  onServerXpReward,
  onRefreshData,
}: TutorPageProps) {
  const defaultSubject =
    preselectedSubject ||
    activeConversation?.subject ||
    loadPreferredSubjectIfConsented() ||
    profile.preferredSubjects[0] ||
    'General';

  const [subject, setSubject] = useState<string>(defaultSubject);
  const [topic, setTopic] = useState<string>(preselectedTopic || activeConversation?.topic || '');
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>(
    preselectedMaterialId || activeConversation?.materialId || '',
  );
  const [messages, setMessages] = useState<TutorMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSubjectAdder, setShowSubjectAdder] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const subjectOptions = mergeSubjectOptions([
    ...profile.preferredSubjects,
    ...(subject ? [subject] : []),
  ]);

  useEffect(() => {
    if (preselectedMaterialId) {
      setSelectedMaterialId(preselectedMaterialId);
      const mat = materials.find((m) => m.id === preselectedMaterialId);
      if (mat) setSubject(mat.subject);
      onClearPreselectedMaterial();
    }
  }, [preselectedMaterialId, materials, onClearPreselectedMaterial]);

  useEffect(() => {
    if (preselectedSubject || preselectedTopic) {
      if (preselectedSubject) setSubject(preselectedSubject);
      if (preselectedTopic) {
        setTopic(preselectedTopic);
        setInput(`Can you explain "${preselectedTopic}" in more detail with a fun example?`);
      }
      onClearPreselectedTopic?.();
    }
  }, [preselectedSubject, preselectedTopic, onClearPreselectedTopic]);

  useEffect(() => {
    if (!activeConversation) {
      setMessages([]);
      return;
    }
    setSubject(activeConversation.subject);
    setTopic(activeConversation.topic || '');
    setSelectedMaterialId(activeConversation.materialId || '');

    let cancelled = false;
    const loadMessages = async () => {
      setLoadingMessages(true);
      setError(null);
      const path = `users/${profile.uid}/conversations/${activeConversation.id}/messages`;
      try {
        const q = query(
          collection(db, path),
          where('ownerId', '==', profile.uid),
          limit(100),
        );
        const snap = await getDocs(q);
        if (!cancelled) {
          const items = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<TutorMessageRecord, 'id'>),
            }))
            .sort((a, b) => {
              const msA = toDateOrNull(a.createdAt)?.getTime() ?? 0;
              const msB = toDateOrNull(b.createdAt)?.getTime() ?? 0;
              return msA - msB;
            });
          setMessages(items);
        }
      } catch (err) {
        if (!cancelled) {
          if (isNetworkOrOfflineError(err)) {
            setError(getFriendlyFirestoreMessage(err));
          } else {
            try {
              handleFirestoreError(err, OperationType.LIST, path);
            } catch {
              setError(getFriendlyFirestoreMessage(err));
            }
          }
        }
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    };
    loadMessages();
    return () => {
      cancelled = true;
    };
  }, [activeConversation, profile.uid]);

  useEffect(() => {
    endRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
  }, [messages, sending]);

  const selectedMaterial = materials.find((m) => m.id === selectedMaterialId) || null;

  const handleSubjectChange = (newSubject: string) => {
    setSubject(newSubject);
    savePreferredSubjectIfConsented(newSubject);
  };

  const handleNewChat = () => {
    onSelectConversation(null);
    setMessages([]);
    setTopic('');
    setInput('');
    setError(null);
  };

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;
    if (trimmed.length > 4000) {
      setError('Please keep your question under 4,000 characters.');
      return;
    }

    setSending(true);
    setError(null);

    try {
      const token = await getIdToken();
      const historyForAi = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const response = await fetch('/api/tutor/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: trimmed,
          subject,
          topic: topic.trim(),
          materialId: selectedMaterial?.id || '',
          history: historyForAi,
          student: {
            displayName: profile.displayName,
            age: profile.age,
            classLevel: profile.classLevel,
            learningStyle: profile.learningStyle,
          },
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        reply?: string;
        error?: string;
        materialUsed?: string | null;
        xpReward?: {
          awarded: boolean;
          duplicate: boolean;
          xpAwarded: number;
          coinsAwarded?: number;
          coins?: number;
          label: string;
          totalXp: number;
          previousLevel: number;
          leveledUp: boolean;
          reason?: string;
        } | null;
      };

      if (!response.ok || !payload.reply) {
        setError(payload.error || 'Could not get an answer from the AI Tutor right now.');
        setSending(false);
        return;
      }

      const replyText = payload.reply.slice(0, 15500);
      const nowConvId = activeConversation?.id || makeSafeId('conv');
      const convRef = doc(db, 'users', profile.uid, 'conversations', nowConvId);
      const cleanTitle = (trimmed.length > 72 ? `${trimmed.slice(0, 69)}...` : trimmed).slice(
        0,
        VALIDATION_LIMITS.titleMax,
      );
      const preview = replyText.slice(0, VALIDATION_LIMITS.previewMax);
      const materialName = selectedMaterial?.fileName || '';

      try {
        if (!activeConversation) {
          await setDoc(convRef, {
            ownerId: profile.uid,
            title: cleanTitle,
            subject: subject.slice(0, VALIDATION_LIMITS.subjectMax),
            topic: topic.trim().slice(0, VALIDATION_LIMITS.topicMax),
            materialId: selectedMaterial?.id || '',
            materialName: materialName.slice(0, 200),
            messageCount: 2,
            lastMessagePreview: preview,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(convRef, {
            subject: subject.slice(0, VALIDATION_LIMITS.subjectMax),
            topic: topic.trim().slice(0, VALIDATION_LIMITS.topicMax),
            materialId: selectedMaterial?.id || '',
            materialName: materialName.slice(0, 200),
            messageCount: Math.min(1000, (activeConversation.messageCount || messages.length) + 2),
            lastMessagePreview: preview,
            updatedAt: serverTimestamp(),
          });
        }

        const msgCol = collection(db, 'users', profile.uid, 'conversations', nowConvId, 'messages');
        const userMsgDoc = await addDoc(msgCol, {
          ownerId: profile.uid,
          role: 'user',
          content: trimmed,
          subject: subject.slice(0, VALIDATION_LIMITS.subjectMax),
          materialName: materialName.slice(0, 200),
          createdAt: serverTimestamp(),
        });

        const assistantMsgDoc = await addDoc(msgCol, {
          ownerId: profile.uid,
          role: 'assistant',
          content: replyText,
          subject: subject.slice(0, VALIDATION_LIMITS.subjectMax),
          materialName: materialName.slice(0, 200),
          createdAt: serverTimestamp(),
        });

        // Record real learning activity; XP and coins are strictly determined by the server response.
        const today = getDateKey();
        const nextStreak = computeNextStreak(profile.lastActiveDate, profile.streakDays);
        const nextLongest = Math.max(profile.longestStreak, nextStreak);
        const serverXp = payload.xpReward?.awarded ? payload.xpReward.xpAwarded : 0;
        const serverCoinsAwarded = payload.xpReward?.awarded
          ? (payload.xpReward.coinsAwarded ?? 0)
          : 0;

        await addDoc(collection(db, 'users', profile.uid, 'activities'), {
          ownerId: profile.uid,
          type: 'tutor_question',
          title: cleanTitle.slice(0, VALIDATION_LIMITS.activityTitleMax),
          subject: subject.slice(0, VALIDATION_LIMITS.subjectMax),
          topic: topic.trim().slice(0, VALIDATION_LIMITS.topicMax),
          dateKey: today,
          xpEarned: serverXp,
          coinsEarned: serverCoinsAwarded,
          referenceId: nowConvId,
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

        if (payload.xpReward?.awarded) {
          await onServerXpReward(payload.xpReward);
        }

        const newLocalMessages: TutorMessageRecord[] = [
          ...messages,
          {
            id: userMsgDoc.id,
            ownerId: profile.uid,
            role: 'user',
            content: trimmed,
            subject,
            materialName,
            createdAt: new Date(),
          },
          {
            id: assistantMsgDoc.id,
            ownerId: profile.uid,
            role: 'assistant',
            content: replyText,
            subject,
            materialName,
            createdAt: new Date(),
          },
        ];

        setMessages(newLocalMessages);
        setInput('');

        if (!activeConversation) {
          onSelectConversation({
            id: nowConvId,
            ownerId: profile.uid,
            title: cleanTitle,
            subject,
            topic: topic.trim(),
            materialId: selectedMaterial?.id || '',
            materialName,
            messageCount: 2,
            lastMessagePreview: preview,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }

        await onRefreshData();
      } catch (fsErr) {
        if (isNetworkOrOfflineError(fsErr)) {
          setError(getFriendlyFirestoreMessage(fsErr));
        } else {
          try {
            handleFirestoreError(fsErr, OperationType.WRITE, `users/${profile.uid}/conversations/${nowConvId}`);
          } catch {
            setError(getFriendlyFirestoreMessage(fsErr));
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your question right now.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void sendQuestion(input);
  };

  return (
    <div className="space-y-4">
      {/* Context Controls Toolbar */}
      <RetroCard tone="white" className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="tutor-subject" className="block text-xs font-extrabold text-[#1E1D1B]">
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
                id="tutor-subject"
                value={subject}
                onChange={(e) => handleSubjectChange(e.target.value)}
                className={INPUT_CLASS}
              >
                {subjectOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tutor-topic" className="mb-1 block text-xs font-extrabold text-[#1E1D1B]">
                Topic (optional)
              </label>
              <input
                id="tutor-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Linear equations"
                maxLength={VALIDATION_LIMITS.topicMax}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="tutor-material" className="mb-1 block text-xs font-extrabold text-[#1E1D1B]">
                Study Material Context
              </label>
              <select
                id="tutor-material"
                value={selectedMaterialId}
                onChange={(e) => setSelectedMaterialId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">None (general tutoring)</option>
                {materials.map((mat) => (
                  <option key={mat.id} value={mat.id}>
                    {mat.fileName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <RetroButton variant="secondary" size="sm" onClick={handleNewChat} className="self-start lg:self-end">
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Chat
          </RetroButton>
        </div>

        {showSubjectAdder ? (
          <div className="mt-3 rounded-xl border-[1.5px] border-dashed border-[#C8C2B7] bg-[#FAF8F4] p-3">
            <CustomSubjectAdder
              compact
              existingSubjects={profile.preferredSubjects}
              onAdd={async (newSubject) => {
                const res = await onAddCustomSubject(newSubject);
                if (res.ok) {
                  handleSubjectChange(newSubject);
                  setShowSubjectAdder(false);
                }
                return res;
              }}
            />
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5851]">
          <span>
            Adapted for <strong className="text-[#1E1D1B]">{profile.classLevel}</strong> · Age{' '}
            <span className="tabular-nums">{profile.age}</span> · Style:{' '}
            <strong className="text-[#1E1D1B]">{profile.learningStyle.replace('_', ' ')}</strong>
          </span>
          {selectedMaterial ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-[#1D4ED8]">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Using: {selectedMaterial.fileName}
              <button
                type="button"
                onClick={() => setSelectedMaterialId('')}
                aria-label="Detach study material"
                className="ml-0.5 cursor-pointer rounded hover:bg-[#DCEEFF]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : null}
        </div>
      </RetroCard>

      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

      {/* Conversation Area */}
      <RetroCard tone="white" className="flex min-h-[460px] flex-col overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {loadingMessages ? (
            <LoadingSpinner label="Loading conversation history..." className="py-16" />
          ) : messages.length === 0 ? (
            <div className="space-y-5 py-4">
              <EmptyState
                icon={<Sparkles className="h-6 w-6" />}
                title={`Ready to study ${subject}?`}
                description="Ask any homework question, request a step-by-step explanation, or attach one of your uploaded study materials above."
              />
              <div className="mx-auto grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    disabled={sending}
                    className="cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] px-3.5 py-2.5 text-left text-xs font-bold text-[#1E1D1B] transition-colors hover:bg-[#FCECC2] disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={cn('flex', isUser ? 'justify-end' : 'justify-start')}
                >
                  <div
                    className={cn(
                      'max-w-[88%] rounded-2xl border-[1.5px] border-[#1E1D1B] px-4 py-3 sm:max-w-[78%]',
                      isUser ? 'bg-[#FFE194]' : 'bg-[#FAF8F4]',
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-4 text-[11px] font-extrabold text-[#5C5851]">
                      <span>{isUser ? profile.displayName : 'Bot_ brain'}</span>
                      <span>{formatTime(toDateOrNull(msg.createdAt))}</span>
                    </div>
                    {isUser ? (
                      <p className="whitespace-pre-wrap text-sm font-semibold leading-relaxed text-[#1E1D1B]">
                        {msg.content}
                      </p>
                    ) : (
                      <SafeMarkdown content={msg.content} />
                    )}
                  </div>
                </div>
              );
            })
          )}

          {sending ? (
            <div className="flex justify-start">
              <div className="rounded-2xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] px-4 py-3">
                <LoadingSpinner label="Bot_ brain is thinking..." />
              </div>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t-[1.5px] border-dashed border-[#C8C2B7] bg-[#FAF8F4] p-3 sm:p-4"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="tutor-question" className="sr-only">
                Ask Bot_ brain a question
              </label>
              <textarea
                id="tutor-question"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendQuestion(input);
                  }
                }}
                placeholder={
                  selectedMaterial
                    ? `Ask a question about ${selectedMaterial.fileName}...`
                    : `Ask a question about ${subject}...`
                }
                disabled={sending}
                maxLength={4000}
                className={cn(INPUT_CLASS, 'resize-none')}
              />
            </div>
            <RetroButton type="submit" disabled={sending || !input.trim()} className="sm:mb-0.5">
              <Send className="h-4 w-4" aria-hidden="true" />
              {sending ? 'Sending...' : 'Ask Tutor'}
            </RetroButton>
          </div>
          <p className="mt-2 text-[11px] font-semibold text-[#5C5851]">
            AI responses use Gemini and may be subject to temporary free-tier usage limits. Always double-check important school answers.
          </p>
        </form>
      </RetroCard>
    </div>
  );
}
