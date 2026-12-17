import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown } from 'lucide-react';

interface BrutalCollapsibleProps {
  title: string;
  subtitle?: string;
  icon?: React.ElementType;
  badge?: string | number;
  badgeVariant?: 'accent' | 'ink' | 'electric' | 'mint' | 'orange' | 'violet';
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  variant?: 'default' | 'accent' | 'ink' | 'electric';
  collapsible?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  storageKey?: string;
}

const BADGE_CLASSES: Record<NonNullable<BrutalCollapsibleProps['badgeVariant']>, string> = {
  accent: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  ink: 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300',
  electric: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  mint: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  orange: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
};

export const BrutalCollapsible: React.FC<BrutalCollapsibleProps> = ({
  title,
  subtitle,
  icon: Icon,
  badge,
  badgeVariant = 'accent',
  defaultOpen = true,
  open: controlledOpen,
  onToggle,
  collapsible = true,
  actions,
  children,
  className = '',
  storageKey,
}) => {
  const [internalOpen, setInternalOpen] = useState(() => {
    if (storageKey) {
      try {
        const saved = localStorage.getItem(`kl-collapse:${storageKey}`);
        if (saved !== null) return saved === '1';
      } catch {}
    }
    return defaultOpen;
  });

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen! : internalOpen;

  const toggle = () => {
    const next = !open;
    if (!isControlled) setInternalOpen(next);
    if (storageKey) {
      try {
        localStorage.setItem(`kl-collapse:${storageKey}`, next ? '1' : '0');
      } catch {}
    }
    onToggle?.(next);
  };

  return (
    <section className={`kl-panel overflow-hidden ${className}`}>
      <button
        type="button"
        onClick={collapsible ? toggle : undefined}
        className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-right transition-colors ${
          open ? 'border-b border-[var(--border-hairline)]' : ''
        } ${collapsible ? 'cursor-pointer hover:bg-[var(--surface-subtle)]/60' : 'cursor-default'}`}
        aria-expanded={open}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {Icon && (
            <div className="w-8 h-8 shrink-0 rounded-lg bg-[var(--surface-subtle)] text-[var(--text-secondary)] flex items-center justify-center">
              <Icon className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0 text-right">
            <div className="text-[13.5px] font-bold leading-snug text-[var(--text-primary)] truncate">{title}</div>
            {subtitle && <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5 truncate">{subtitle}</div>}
          </div>
          {badge !== undefined && (
            <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${BADGE_CLASSES[badgeVariant]}`}>
              {badge}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {actions && (
            <span onClick={(e) => e.stopPropagation()} className="flex items-center gap-1.5">
              {actions}
            </span>
          )}
          {collapsible && (
            <span className="w-7 h-7 rounded-lg text-[var(--text-muted)] flex items-center justify-center shrink-0">
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            </span>
          )}
        </div>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="p-4 sm:p-5 bg-[var(--surface-card)]">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

export const BrutalSectionToggle: React.FC<{
  label: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  icon?: React.ElementType;
}> = ({ label, count, open, onToggle, icon: Icon }) => (
  <button
    type="button"
    onClick={onToggle}
    className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-[12.5px] font-semibold transition-all ${
      open
        ? 'bg-[var(--surface-subtle)] border-[var(--border-strong)] text-[var(--text-primary)]'
        : 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
    }`}
  >
    <span className="flex items-center gap-2">
      {Icon && <Icon className="w-4 h-4" />}
      {label}
      {count !== undefined && (
        <span className="px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums bg-[var(--surface-subtle)] text-[var(--text-muted)]">
          {count}
        </span>
      )}
    </span>
    <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
  </button>
);
