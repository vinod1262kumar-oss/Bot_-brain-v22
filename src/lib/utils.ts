import {clsx, type ClassValue} from 'clsx';
import {twMerge} from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const SUBJECT_OPTIONS = [
  'Mathematics',
  'Science',
  'English',
  'History',
  'Geography',
  'Computer Science',
  'Physics',
  'Chemistry',
  'Biology',
  'General',
] as const;

export const CLASS_LEVEL_OPTIONS = [
  'Class 1',
  'Class 2',
  'Class 3',
  'Class 4',
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
  'College / University',
] as const;

export const LEARNING_STYLE_OPTIONS = [
  {
    value: 'simple' as const,
    label: 'Simple & Friendly',
    description: 'Short sentences, everyday words, and relatable analogies.',
  },
  {
    value: 'step_by_step' as const,
    label: 'Step-by-Step',
    description: 'Numbered walkthroughs with clear logic and quick recaps.',
  },
  {
    value: 'visual' as const,
    label: 'Visual Learner',
    description: 'Structured comparisons, mental models, and clean tables.',
  },
  {
    value: 'practice' as const,
    label: 'Practice First',
    description: 'Brief explanation followed by 1–2 quick practice questions.',
  },
];

export const VALIDATION_LIMITS = {
  displayNameMax: 80,
  classLevelMax: 40,
  subjectMax: 60,
  topicMax: 100,
  titleMax: 120,
  activityTitleMax: 160,
  previewMax: 240,
  maxSubjects: 10,
  minAge: 5,
  maxAge: 25,
  maxUploadBytes: 5 * 1024 * 1024,
  dailyGoalActions: 3,
} as const;

export function getDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getDateKey(d);
}

export function computeNextStreak(lastActiveDate: string, currentStreak: number): number {
  const today = getDateKey();
  const yesterday = getYesterdayDateKey();
  if (lastActiveDate === today) {
    return Math.max(1, currentStreak);
  }
  if (lastActiveDate === yesterday) {
    return currentStreak + 1;
  }
  return 1;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatShortDate(date: Date | null): string {
  if (!date) return 'Just now';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTime(date: Date | null): string {
  if (!date) return '';
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 18);
  return `${prefix}_${rand}`;
}

export function toDateOrNull(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as {toDate: () => Date}).toDate;
    if (typeof fn === 'function') {
      try {
        return fn.call(value);
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function mergeSubjectOptions(customSubjects: string[] = []): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const subj of [...SUBJECT_OPTIONS, ...customSubjects]) {
    const clean = subj.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function validateCustomSubject(
  raw: string,
  existing: string[],
): {value?: string; error?: string} {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) {
    return {error: 'Enter a subject name.'};
  }
  if (clean.length > 40) {
    return {error: 'Subject name must be 40 characters or fewer.'};
  }
  if (existing.some((item) => item.toLowerCase() === clean.toLowerCase())) {
    return {error: `"${clean}" is already in your subjects.`};
  }
  if (existing.length >= VALIDATION_LIMITS.maxSubjects) {
    return {error: `You can keep up to ${VALIDATION_LIMITS.maxSubjects} preferred subjects.`};
  }
  return {value: clean};
}

