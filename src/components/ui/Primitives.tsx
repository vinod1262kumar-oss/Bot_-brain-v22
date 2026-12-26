import React, {useState} from 'react';
import {AlertCircle, Loader2, Plus} from 'lucide-react';
import {cn, validateCustomSubject} from '@/src/lib/utils';

interface BotBrainLogoProps {
  compact?: boolean;
  className?: string;
}

export function BotBrainLogo({compact = false, className}: BotBrainLogoProps) {
  return (
    <img
      src="/assets/bot-brain-logo.png"
      alt="Bot_ brain"
      className={cn(
        'block select-none object-contain',
        compact ? 'h-9 w-auto max-w-[140px]' : 'h-12 w-auto max-w-[196px]',
        className,
      )}
    />
  );
}

interface RetroCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: 'white' | 'butter' | 'sky' | 'amber' | 'coral' | 'peach' | 'soft' | 'mint';
  flat?: boolean;
}

const TONE_CLASSES: Record<NonNullable<RetroCardProps['tone']>, string> = {
  white: 'bg-white',
  butter: 'bg-[#FCECC2]',
  sky: 'bg-[#DCEEFF]',
  amber: 'bg-[#FFE194]',
  coral: 'bg-[#FFD2D5]',
  peach: 'bg-[#FFEBD6]',
  soft: 'bg-[#FAF8F4]',
  mint: 'bg-[#DCF4E3]',
};

export function RetroCard({tone = 'white', flat = false, className, ...props}: RetroCardProps) {
  return (
    <div
      className={cn(flat ? 'retro-card-flat' : 'retro-card', TONE_CLASSES[tone], className)}
      {...props}
    />
  );
}

interface RetroButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export function RetroButton({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: RetroButtonProps) {
  const variantClass =
    variant === 'primary'
      ? 'bg-[#D97706] text-white hover:bg-[#C26705]'
      : variant === 'secondary'
        ? 'bg-white text-[#1E1D1B] hover:bg-[#FFF4D6]'
        : variant === 'danger'
          ? 'bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]'
          : 'bg-transparent border-transparent shadow-none text-[#5C5851] hover:bg-[#FAF8F4] hover:text-[#1E1D1B]';

  const sizeClass =
    size === 'sm'
      ? 'min-h-[36px] px-3 py-1.5 text-sm gap-1.5'
      : size === 'lg'
        ? 'min-h-[48px] px-6 py-3 text-base gap-2'
        : 'min-h-[42px] px-4 py-2 text-sm gap-2';

  return (
    <button
      type={type}
      className={cn(
        variant === 'ghost'
          ? 'inline-flex cursor-pointer items-center justify-center rounded-xl font-bold transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-50'
          : 'retro-btn inline-flex cursor-pointer items-center justify-center font-bold whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-50',
        variantClass,
        sizeClass,
        className,
      )}
      {...props}
    />
  );
}

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

export function FormField({label, htmlFor, hint, error, required, children}: FormFieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-bold text-[#1E1D1B]">
        {label}
        {required ? <span className="ml-0.5 text-[#B91C1C]">*</span> : null}
      </label>
      {children}
      {hint && !error ? <p className="text-xs text-[#5C5851]">{hint}</p> : null}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="text-xs font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const INPUT_CLASS =
  'w-full rounded-xl border-[1.5px] border-[#1E1D1B] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1E1D1B] placeholder:text-[#8E887E] focus:outline-none focus:ring-2 focus:ring-[#D97706] focus:ring-offset-1 disabled:bg-[#F3F0EA]';

interface LoadingSpinnerProps {
  label?: string;
  className?: string;
}

export function LoadingSpinner({label = 'Loading...', className}: LoadingSpinnerProps) {
  return (
    <div className={cn('flex items-center justify-center gap-2.5 text-sm font-bold text-[#5C5851]', className)}>
      <Loader2 className="h-5 w-5 animate-spin text-[#D97706]" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

interface ErrorBannerProps {
  message: string;
  onDismiss?: () => void;
  className?: string;
}

export function ErrorBanner({message, onDismiss, className}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-start justify-between gap-3 rounded-xl border-[1.5px] border-[#991B1B] bg-[#FEF2F2] px-4 py-3 text-sm text-[#7F1D1D]',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" aria-hidden="true" />
        <p className="font-semibold leading-snug">{message}</p>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="cursor-pointer rounded-md px-1.5 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
        >
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({icon, title, description, action, className}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border-[1.5px] border-dashed border-[#C8C2B7] bg-[#FAF8F4] px-6 py-10 text-center',
        className,
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[#1E1D1B] bg-[#FCECC2] text-[#1E1D1B]">
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold text-[#1E1D1B]">{title}</h3>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-[#5C5851]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  busy = false,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1D1B]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={busy ? undefined : onCancel}
    >
      <RetroCard
        tone="white"
        className="w-full max-w-md p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-dialog-title" className="font-display text-xl font-semibold text-[#1E1D1B]">
          {title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[#5C5851]">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <RetroButton variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </RetroButton>
          <RetroButton variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {busy ? 'Working...' : confirmLabel}
          </RetroButton>
        </div>
      </RetroCard>
    </div>
  );
}

/** Safe markdown text renderer using plain React nodes (no raw HTML injection). */
export function SafeMarkdown({content}: {content: string}) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const flushList = (keyBase: string) => {
    if (!listType || listItems.length === 0) return;
    const Tag = listType;
    blocks.push(
      <Tag
        key={`${keyBase}-list`}
        className={cn(
          'my-2 space-y-1 pl-5 text-sm leading-relaxed text-[#1E1D1B]',
          listType === 'ol' ? 'list-decimal' : 'list-disc',
        )}
      >
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInline(item)}</li>
        ))}
      </Tag>,
    );
    listItems = [];
    listType = null;
  };

  const renderInline = (text: string): React.ReactNode[] => {
    const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return tokens.map((token, idx) => {
      if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
        return (
          <strong key={idx} className="font-extrabold text-[#1E1D1B]">
            {token.slice(2, -2)}
          </strong>
        );
      }
      if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
        return (
          <code
            key={idx}
            className="rounded bg-[#FAF8F4] px-1.5 py-0.5 font-mono text-[13px] text-[#1E1D1B]"
          >
            {token.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={idx}>{token}</React.Fragment>;
    });
  };

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList(`l-${index}`);
      return;
    }

    const bulletMatch = /^[-*]\s+(.+)/.exec(trimmed);
    const orderedMatch = /^\d+\.\s+(.+)/.exec(trimmed);

    if (bulletMatch) {
      if (listType && listType !== 'ul') flushList(`l-${index}`);
      listType = 'ul';
      listItems.push(bulletMatch[1]);
      return;
    }
    if (orderedMatch) {
      if (listType && listType !== 'ol') flushList(`l-${index}`);
      listType = 'ol';
      listItems.push(orderedMatch[1]);
      return;
    }

    flushList(`l-${index}`);

    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={`h3-${index}`} className="mt-3 mb-1 font-display text-base font-semibold text-[#1E1D1B]">
          {renderInline(trimmed.slice(4))}
        </h4>,
      );
      return;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3 key={`h2-${index}`} className="mt-3 mb-1 font-display text-lg font-semibold text-[#1E1D1B]">
          {renderInline(trimmed.slice(3))}
        </h3>,
      );
      return;
    }

    blocks.push(
      <p key={`p-${index}`} className="my-1.5 text-sm leading-relaxed text-[#1E1D1B]">
        {renderInline(trimmed)}
      </p>,
    );
  });

  flushList('end');
  return <div className="space-y-0.5">{blocks}</div>;
}

interface CustomSubjectAdderProps {
  existingSubjects: string[];
  onAdd: (subject: string) => {ok: boolean; error?: string} | Promise<{ok: boolean; error?: string}>;
  compact?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

export function CustomSubjectAdder({
  existingSubjects,
  onAdd,
  compact = false,
  disabled = false,
  placeholder = 'Add a subject (e.g., Astronomy, Robotics)',
  className,
}: CustomSubjectAdderProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (disabled || saving) return;
    const check = validateCustomSubject(value, existingSubjects);
    if (check.error || !check.value) {
      setError(check.error || 'Enter a valid subject name.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const result = await onAdd(check.value);
      if (result.ok) {
        setValue('');
      } else {
        setError(result.error || 'Could not add that subject.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that subject.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className={cn('flex items-center gap-2', compact ? 'flex-wrap sm:flex-nowrap' : '')}>
        <input
          type="text"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder={placeholder}
          maxLength={40}
          disabled={disabled || saving}
          aria-label="Add custom subject"
          className={cn(
            INPUT_CLASS,
            compact ? 'min-h-[38px] py-1.5 text-xs' : '',
            'min-w-0 flex-1',
          )}
        />
        <RetroButton
          type="button"
          variant="secondary"
          size={compact ? 'sm' : 'md'}
          onClick={() => void handleSubmit()}
          disabled={disabled || saving || !value.trim()}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {saving ? 'Adding...' : 'Add'}
        </RetroButton>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
    </div>
  );
}

