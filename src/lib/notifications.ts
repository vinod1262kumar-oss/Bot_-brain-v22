export interface InboxNotification {
  id: string;
  title: string;
  body: string;
  category: 'progress' | 'system' | 'security';
  read: boolean;
  createdAt: string;
}

const STORAGE_KEY = 'bot_brain_notifications_v1';
const MAX_ITEMS = 25;

export function loadNotifications(): InboxNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is InboxNotification =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as InboxNotification).id === 'string' &&
          typeof (item as InboxNotification).title === 'string' &&
          typeof (item as InboxNotification).body === 'string' &&
          typeof (item as InboxNotification).createdAt === 'string',
      )
      .slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

export function saveNotifications(items: InboxNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
  } catch {
    // Ignore storage quota errors
  }
}

export function appendNotification(
  existing: InboxNotification[],
  input: Omit<InboxNotification, 'id' | 'read' | 'createdAt'>,
): InboxNotification[] {
  const nextItem: InboxNotification = {
    id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.slice(0, 80),
    body: input.body.slice(0, 220),
    category: input.category,
    read: false,
    createdAt: new Date().toISOString(),
  };
  const next = [nextItem, ...existing].slice(0, MAX_ITEMS);
  saveNotifications(next);
  return next;
}
