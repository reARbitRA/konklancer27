import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, MessageSquare } from 'lucide-react';
import { BrutalModal } from '../brutalist/Modal';

interface PromptDialogProps {
  open: boolean;
  title: string;
  description?: string;
  label?: string;
  initialValue?: string;
  confirmLabel?: string;
  tone?: 'default' | 'danger';
  withInput?: boolean;
  validate?: (value: string) => string | null;
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

export const PromptDialog: React.FC<PromptDialogProps> = ({
  open,
  title,
  description,
  label,
  initialValue = '',
  confirmLabel = 'تأیید',
  tone = 'default',
  withInput = true,
  validate,
  onCancel,
  onConfirm,
}) => {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setValue(initialValue);
    setError(null);
    if (!withInput) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open, initialValue, withInput]);

  if (!open) return null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!withInput) {
      onConfirm('');
      return;
    }
    const trimmed = value.trim();
    const invalid = validate ? validate(trimmed) : trimmed ? null : 'مقدار نمی‌تواند خالی باشد.';
    if (invalid) {
      setError(invalid);
      return;
    }
    onConfirm(trimmed);
  };

  const danger = tone === 'danger';

  return (
    <BrutalModal
      isOpen={open}
      title={title}
      subtitle={description}
      icon={danger ? AlertTriangle : MessageSquare}
      size="sm"
      onClose={onCancel}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onCancel} className="kl-btn kl-btn--subtle kl-btn--sm">
            انصراف
          </button>
          <button
            type="submit"
            form="prompt-dialog-form"
            className={`kl-btn kl-btn--sm ${danger ? 'kl-btn--danger' : 'kl-btn--primary'}`}
          >
            {confirmLabel}
          </button>
        </div>
      }
    >
      <form id="prompt-dialog-form" onSubmit={submit} className="space-y-3">
        {withInput && (
          <label className="block">
            {label && <span className="mb-1.5 block text-[11.5px] font-semibold text-[var(--text-secondary)]">{label}</span>}
            <input
              ref={inputRef}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
              dir="ltr"
              aria-label={label ?? title}
              className="kl-input font-mono text-[12.5px] w-full"
            />
          </label>
        )}
        {error && (
          <p className="flex items-start gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11.5px] font-medium text-red-700 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
          </p>
        )}
      </form>
    </BrutalModal>
  );
};
