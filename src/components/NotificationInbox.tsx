import {useEffect, useRef, useState} from 'react';
import {Bell, CheckCheck, Trash2, X} from 'lucide-react';
import type {InboxNotification} from '@/src/lib/notifications';
import {cn} from '@/src/lib/utils';

interface NotificationInboxProps {
  items: InboxNotification[];
  onMarkAllRead: () => void;
  onDismiss: (id: string) => void;
  onClearAll: () => void;
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function NotificationInbox({
  items,
  onMarkAllRead,
  onDismiss,
  onClearAll,
}: NotificationInboxProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const unreadCount = items.filter((item) => !item.read).length;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-[1.5px] border-[#1E1D1B] bg-[#FAF8F4] text-[#1E1D1B] transition-colors hover:bg-[#FCECC2] dark:border-[#4A433A] dark:bg-[#2A2622] dark:text-[#F5EFE6] dark:hover:bg-[#3A332B]"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full border border-[#1E1D1B] bg-[#D97706] px-1 text-[10px] font-extrabold text-white tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Notification inbox"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border-[1.5px] border-[#1E1D1B] bg-white shadow-[0_6px_0_rgba(30,29,27,0.14)] dark:border-[#4A433A] dark:bg-[#211E1A]"
        >
          <div className="flex items-center justify-between border-b-[1.5px] border-dashed border-[#C8C2B7] px-3.5 py-2.5 dark:border-[#403A33]">
            <h2 className="font-display text-sm font-bold text-[#1E1D1B] dark:text-[#F5EFE6]">
              Notifications
            </h2>
            <div className="flex items-center gap-1">
              {unreadCount > 0 ? (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#B45309] hover:bg-[#FCECC2] dark:text-[#FBBF24] dark:hover:bg-[#3A332B]"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Read all
                </button>
              ) : null}
              {items.length > 0 ? (
                <button
                  type="button"
                  onClick={onClearAll}
                  aria-label="Clear all notifications"
                  className="inline-flex cursor-pointer items-center rounded-lg p-1 text-[#5C5851] hover:bg-[#FEE2E2] hover:text-[#991B1B] dark:text-[#B8AEA1] dark:hover:bg-[#3E2424] dark:hover:text-[#FCA5A5]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-bold text-[#1E1D1B] dark:text-[#F5EFE6]">
                  All caught up
                </p>
                <p className="mt-1 text-xs font-medium text-[#5C5851] dark:text-[#B8AEA1]">
                  Progress milestones, sync updates, and alerts appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-dashed divide-[#DED8CE] dark:divide-[#3A342E]">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={cn(
                      'flex items-start gap-2.5 px-3.5 py-2.5 text-left',
                      !item.read && 'bg-[#FFF9E8] dark:bg-[#2B251E]',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                        item.category === 'security'
                          ? 'bg-[#DC2626]'
                          : item.category === 'progress'
                            ? 'bg-[#D97706]'
                            : 'bg-[#2563EB]',
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-[#1E1D1B] dark:text-[#F5EFE6]">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-[11px] font-medium leading-snug text-[#5C5851] dark:text-[#C4B9AB]">
                        {item.body}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold text-[#8E887E] dark:text-[#9A9084]">
                        {formatRelativeTime(item.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDismiss(item.id)}
                      aria-label={`Dismiss ${item.title}`}
                      className="cursor-pointer rounded-md p-0.5 text-[#8E887E] hover:bg-black/5 hover:text-[#1E1D1B] dark:hover:bg-white/10 dark:hover:text-[#F5EFE6]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
