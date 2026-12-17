import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';

/**
 * BrutalModal — shared dialog shell across the workspace.
 * Export symbol kept stable for backwards compatibility while delivering
 * an elevated, frosted hairline dialog experience.
 */
export interface BrutalModalProps {
  isOpen?: boolean;
  title: string;
  subtitle?: string;
  icon?: React.ElementType | React.ReactNode;
  meta?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  maxWidth?: string;
  variant?: 'ink' | 'accent' | 'electric';
  bodyClassName?: string;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
}

const SIZE_CLASS: Record<NonNullable<BrutalModalProps['size']>, string> = {
  sm: 'max-w-[480px]',
  md: 'max-w-[680px]',
  lg: 'max-w-[920px]',
  xl: 'max-w-[1180px]',
};

const ICON_TONE: Record<NonNullable<BrutalModalProps['variant']>, string> = {
  ink: 'bg-slate-900 text-white dark:bg-zinc-800 dark:text-zinc-100',
  accent: 'bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400',
  electric: 'bg-indigo-600 text-white dark:bg-indigo-500',
};

export const BrutalModal: React.FC<BrutalModalProps> = ({
  isOpen = true,
  title,
  subtitle,
  icon,
  meta,
  onClose,
  children,
  footer,
  size = 'md',
  maxWidth,
  variant = 'accent',
  bodyClassName = 'p-5 sm:p-6',
  closeOnBackdrop = true,
  closeOnEsc = true,
}) => {
  useEffect(() => {
    if (!isOpen || !closeOnEsc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, closeOnEsc, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center bg-slate-950/45 dark:bg-black/65 backdrop-blur-md p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className={`w-full ${maxWidth || SIZE_CLASS[size]} kl-panel rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-dialog)] overflow-hidden my-4 sm:my-8 flex flex-col max-h-[calc(100vh-2rem)]`}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--surface-card)]">
          <div className="flex items-center gap-3 min-w-0">
            {icon && (
              <span className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${ICON_TONE[variant]}`}>
                {React.isValidElement(icon)
                  ? icon
                  : React.createElement(icon as React.ElementType, { className: 'w-4 h-4' })}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="text-[14.5px] font-bold tracking-tight leading-5 truncate">{title}</h2>
              {subtitle && (
                <p className="text-[12px] text-[var(--text-muted)] truncate leading-4 mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {meta}
            <button
              type="button"
              onClick={onClose}
              aria-label="بستن"
              className="w-8 h-8 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className={`flex-1 min-h-0 overflow-y-auto kl-scroll bg-[var(--surface-card)] ${bodyClassName}`}>
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70">
            {footer}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};
