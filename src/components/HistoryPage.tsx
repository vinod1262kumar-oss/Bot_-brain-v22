import {useMemo, useState} from 'react';
import {
  Clock,
  FileText,
  History,
  MessageSquare,
  Search,
} from 'lucide-react';
import {
  EmptyState,
  INPUT_CLASS,
  RetroButton,
  RetroCard,
} from '@/src/components/ui/Primitives';
import {XpHistoryCard} from '@/src/components/XpHistoryCard';
import type {
  ActivityEventRecord,
  ConversationRecord,
  StudyMaterialRecord,
} from '@/src/lib/types';
import {
  cn,
  formatBytes,
  formatShortDate,
  mergeSubjectOptions,
  toDateOrNull,
} from '@/src/lib/utils';
import type {XpTransaction} from '@/src/lib/xp';

interface HistoryPageProps {
  customSubjects: string[];
  xpTransactions: XpTransaction[];
  conversations: ConversationRecord[];
  materials: StudyMaterialRecord[];
  activities: ActivityEventRecord[];
  onReopenConversation: (conversation: ConversationRecord) => void;
  onOpenMaterials: () => void;
  onAskAboutMaterial: (materialId: string) => void;
}

type HistoryTab = 'timeline' | 'xp' | 'conversations' | 'materials';

const ACTIVITY_LABELS: Record<string, string> = {
  tutor_question: 'AI Tutor',
  visual_explore: 'Visual Explorer',
  material_upload: 'Upload',
  practice_quiz: 'Practice Quiz',
  daily_challenge: 'Daily Challenge',
  topic_complete: 'Topic Completed',
  weekly_goal: 'Weekly Goal',
  onboarding_complete: 'Onboarding',
  profile_update: 'Profile',
};

export function HistoryPage({
  customSubjects,
  xpTransactions,
  conversations,
  materials,
  activities,
  onReopenConversation,
  onOpenMaterials,
  onAskAboutMaterial,
}: HistoryPageProps) {
  const [activeTab, setActiveTab] = useState<HistoryTab>('timeline');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  const needle = searchQuery.trim().toLowerCase();

  const subjectFilterOptions = useMemo(() => {
    const discovered = [
      ...customSubjects,
      ...activities.map((a) => a.subject),
      ...conversations.map((c) => c.subject),
      ...materials.map((m) => m.subject),
    ].filter(Boolean);
    return mergeSubjectOptions(discovered);
  }, [customSubjects, activities, conversations, materials]);

  const recentSubjects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const act of activities) {
      if (
        act.subject &&
        (act.type === 'tutor_question' ||
          act.type === 'material_upload' ||
          act.type === 'visual_explore')
      ) {
        counts.set(act.subject, (counts.get(act.subject) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [activities]);

  const filteredActivities = useMemo(() => {
    return activities.filter((act) => {
      if (subjectFilter !== 'ALL' && act.subject !== subjectFilter) return false;
      if (typeFilter !== 'ALL' && act.type !== typeFilter) return false;
      if (needle) {
        const hay = `${act.title} ${act.subject} ${act.topic}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [activities, subjectFilter, typeFilter, needle]);

  const filteredConversations = useMemo(() => {
    return conversations.filter((conv) => {
      if (subjectFilter !== 'ALL' && conv.subject !== subjectFilter) return false;
      if (needle) {
        const hay = `${conv.title} ${conv.subject} ${conv.topic} ${conv.lastMessagePreview}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [conversations, subjectFilter, needle]);

  const filteredMaterials = useMemo(() => {
    return materials.filter((mat) => {
      if (subjectFilter !== 'ALL' && mat.subject !== subjectFilter) return false;
      if (needle) {
        const hay = `${mat.fileName} ${mat.subject}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [materials, subjectFilter, needle]);

  return (
    <div className="space-y-6">
      {/* Recently Studied Subjects Strip */}
      {recentSubjects.length > 0 ? (
        <RetroCard tone="butter" className="p-4">
          <p className="text-xs font-extrabold text-[#1E1D1B]">Recently studied subjects</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {recentSubjects.map(([subj, count]) => (
              <button
                key={subj}
                type="button"
                onClick={() => setSubjectFilter(subjectFilter === subj ? 'ALL' : subj)}
                className={cn(
                  'cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] px-3 py-1 text-xs font-bold tabular-nums transition-colors',
                  subjectFilter === subj ? 'bg-[#D97706] text-white' : 'bg-white text-[#1E1D1B] hover:bg-[#FFF4D6]',
                )}
              >
                {subj} · {count}
              </button>
            ))}
          </div>
        </RetroCard>
      ) : null}

      {/* Tabs + Search/Filter Controls */}
      <RetroCard tone="white" className="p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {[
              {id: 'timeline' as const, label: 'Timeline', count: filteredActivities.length},
              {id: 'xp' as const, label: 'XP Log', count: xpTransactions.length},
              {id: 'conversations' as const, label: 'Tutor Chats', count: filteredConversations.length},
              {id: 'materials' as const, label: 'Materials', count: filteredMaterials.length},
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'min-h-[38px] cursor-pointer rounded-xl border-[1.5px] border-[#1E1D1B] px-3.5 py-1.5 text-xs font-extrabold whitespace-nowrap tabular-nums transition-colors',
                  activeTab === tab.id ? 'bg-[#FFE194] text-[#1E1D1B]' : 'bg-white text-[#5C5851] hover:bg-[#FAF8F4]',
                )}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5C5851]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search history..."
                aria-label="Search learning history"
                className={cn(INPUT_CLASS, 'pl-9')}
              />
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filter by subject"
              className={INPUT_CLASS}
            >
              <option value="ALL">All subjects</option>
              {subjectFilterOptions.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            {activeTab === 'timeline' ? (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filter by activity type"
                className={INPUT_CLASS}
              >
                <option value="ALL">All activity types</option>
                <option value="tutor_question">AI Tutor questions</option>
                <option value="practice_quiz">Practice quizzes</option>
                <option value="daily_challenge">Daily challenges</option>
                <option value="topic_complete">Topics completed</option>
                <option value="weekly_goal">Weekly goals</option>
                <option value="visual_explore">Visual Explorer boards</option>
                <option value="material_upload">Study material uploads</option>
                <option value="onboarding_complete">Onboarding</option>
                <option value="profile_update">Profile updates</option>
              </select>
            ) : (
              <RetroButton
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSubjectFilter('ALL');
                  setTypeFilter('ALL');
                }}
              >
                Clear filters
              </RetroButton>
            )}
          </div>
        </div>
      </RetroCard>

      {/* Active Tab Content */}
      {activeTab === 'timeline' ? (
        filteredActivities.length === 0 ? (
          <EmptyState
            icon={<History className="h-6 w-6" />}
            title="No learning activity found"
            description="Your real tutoring questions, uploads, and milestones will appear here as you learn."
          />
        ) : (
          <div className="space-y-3">
            {filteredActivities.map((act) => {
              const linkedConv =
                act.type === 'tutor_question'
                  ? conversations.find((c) => c.id === act.referenceId)
                  : undefined;
              return (
                <RetroCard key={act.id} tone="white" className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-display text-base font-semibold text-[#1E1D1B]">
                        {act.title}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5C5851]">
                        <span>{ACTIVITY_LABELS[act.type] || act.type}</span>
                        <span aria-hidden="true">·</span>
                        <span>{act.subject}</span>
                        {act.topic ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{act.topic}</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatShortDate(toDateOrNull(act.createdAt))}
                        </span>
                        {act.xpEarned > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-extrabold text-[#B45309] tabular-nums">
                              +{act.xpEarned} XP
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    {linkedConv ? (
                      <RetroButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onReopenConversation(linkedConv)}
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Reopen chat
                      </RetroButton>
                    ) : act.type === 'material_upload' ? (
                      <RetroButton variant="secondary" size="sm" onClick={onOpenMaterials}>
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        View file
                      </RetroButton>
                    ) : null}
                  </div>
                </RetroCard>
              );
            })}
          </div>
        )
      ) : null}

      {activeTab === 'xp' ? <XpHistoryCard transactions={xpTransactions} /> : null}

      {activeTab === 'conversations' ? (
        filteredConversations.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="h-6 w-6" />}
            title="No saved conversations yet"
            description="Every question you ask the Bot_ brain AI Tutor is saved privately here so you can review and continue later."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredConversations.map((conv) => (
              <RetroCard key={conv.id} tone="white" className="flex flex-col justify-between p-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-[#1E1D1B]">
                    {conv.title}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-[#5C5851] tabular-nums">
                    {conv.subject}
                    {conv.topic ? ` · ${conv.topic}` : ''} · {conv.messageCount} messages ·{' '}
                    {formatShortDate(toDateOrNull(conv.updatedAt))}
                  </p>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#45413B]">
                    {conv.lastMessagePreview}
                  </p>
                  {conv.materialName ? (
                    <p className="mt-2 text-[11px] font-bold text-[#1D4ED8]">
                      Attached: {conv.materialName}
                    </p>
                  ) : null}
                </div>
                <div className="mt-4 flex justify-end border-t border-dashed border-[#C8C2B7] pt-3">
                  <RetroButton size="sm" onClick={() => onReopenConversation(conv)}>
                    Reopen conversation
                  </RetroButton>
                </div>
              </RetroCard>
            ))}
          </div>
        )
      ) : null}

      {activeTab === 'materials' ? (
        filteredMaterials.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title="No uploaded study materials match"
            description="Upload PDFs, images, or notes in Study Materials to keep them organized here."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredMaterials.map((mat) => (
              <RetroCard key={mat.id} tone="white" className="flex flex-col justify-between p-4">
                <div>
                  <h3 className="truncate font-display text-base font-semibold text-[#1E1D1B]">
                    {mat.fileName}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-[#5C5851] tabular-nums">
                    {mat.subject} · {formatBytes(mat.sizeBytes)} ·{' '}
                    {formatShortDate(toDateOrNull(mat.createdAt))}
                  </p>
                </div>
                <div className="mt-4 flex items-center gap-2 border-t border-dashed border-[#C8C2B7] pt-3">
                  <RetroButton variant="secondary" size="sm" onClick={onOpenMaterials}>
                    Open library
                  </RetroButton>
                  <RetroButton size="sm" onClick={() => onAskAboutMaterial(mat.id)}>
                    Ask AI Tutor
                  </RetroButton>
                </div>
              </RetroCard>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
