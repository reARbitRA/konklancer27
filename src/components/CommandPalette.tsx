import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Command, CornerDownLeft, Search, Sparkles, X } from 'lucide-react';
import type { FreelanceJob } from '../types';

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  icon: React.ElementType;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  jobs: FreelanceJob[];
  actions: PaletteAction[];
  onSelectJob: (job: FreelanceJob) => void;
}

const normalize = (v: string) => v.toLowerCase().replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک');

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose, jobs, actions, onSelectJob }) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCursor(0);
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [open]);

  const filteredActions = useMemo(() => {
    const n = normalize(query.trim());
    if (!n) return actions.slice(0, 7);
    return actions.filter((a) => normalize(`${a.label} ${a.hint ?? ''}`).includes(n)).slice(0, 7);
  }, [actions, query]);

  const filteredJobs = useMemo(() => {
    const n = normalize(query.trim());
    if (!n) return jobs.slice(0, 6);
    return jobs
      .filter((j) => normalize(`${j.title} ${j.description} ${j.platform} ${j.tags?.join(' ') ?? ''} ${j.category ?? ''}`).includes(n))
      .slice(0, 8);
  }, [jobs, query]);

  const total = filteredActions.length + filteredJobs.length;
  useEffect(() => setCursor((c) => Math.min(c, Math.max(0, total - 1))), [total]);
  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  if (!open) return null;

  const runAt = (idx: number) => {
    if (idx < filteredActions.length) {
      filteredActions[idx]?.run();
    } else {
      const j = filteredJobs[idx - filteredActions.length];
      if (j) onSelectJob(j);
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (total === 0 ? 0 : (c + 1) % total));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (total === 0 ? 0 : (c - 1 + total) % total));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runAt(cursor);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center bg-slate-950/60 px-4 pt-[10vh] backdrop-blur-sm"
      onMouseDown={onClose}
    >
      <motion.div
        dir="rtl"
        data-testid="command-palette"
        initial={{ opacity: 0, scale: 0.98, y: -6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        className="w-full max-w-xl bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-2xl shadow-[var(--shadow-dialog)] overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-4 py-3 bg-[var(--surface-subtle)]/50">
          <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            placeholder="جست‌وجوی پروژه، دستور، تنظیمات..."
            className="flex-1 bg-transparent text-[13px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="px-2 py-0.5 rounded-md bg-[var(--surface-card)] border border-[var(--border-hairline)] text-[10px] font-mono text-[var(--text-muted)]">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="w-7 h-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2.5 kl-scroll space-y-3">
          {filteredActions.length > 0 && (
            <div>
              <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                دستورها
              </p>
              <div className="mt-1 space-y-1">
                {filteredActions.map((a, i) => {
                  const Icon = a.icon;
                  const active = cursor === i;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      data-index={i}
                      onMouseEnter={() => setCursor(i)}
                      onClick={() => runAt(i)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-right transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          active ? 'bg-white/20 text-white' : 'bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-indigo-500'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="flex-1 truncate text-[12.5px] font-semibold">{a.label}</span>
                      {a.hint && (
                        <span className={`hidden sm:inline text-[11px] truncate ${active ? 'text-indigo-100' : 'text-[var(--text-muted)]'}`}>
                          {a.hint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {filteredJobs.length > 0 && (
            <div>
              <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                پروژه‌ها
              </p>
              <div className="mt-1 space-y-1">
                {filteredJobs.map((job, idx) => {
                  const gi = filteredActions.length + idx;
                  const active = cursor === gi;
                  return (
                    <button
                      key={job.id}
                      type="button"
                      data-index={gi}
                      onMouseEnter={() => setCursor(gi)}
                      onClick={() => runAt(gi)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-right transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          active ? 'bg-white/20 text-white' : 'bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-emerald-500'
                        }`}
                      >
                        <Sparkles className="w-4 h-4" />
                      </span>
                      <span className="flex-1 min-w-0 text-right">
                        <span className="block truncate text-[12.5px] font-semibold">{job.title}</span>
                        <span className={`block truncate text-[11px] font-mono ${active ? 'text-indigo-100' : 'text-[var(--text-muted)]'}`}>
                          {job.platform} · {job.budgetFormatted}
                        </span>
                      </span>
                      <ArrowLeft className="w-4 h-4 shrink-0 opacity-60" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {total === 0 && (
            <div className="px-4 py-10 text-center text-[12.5px] text-[var(--text-muted)]">چیزی پیدا نشد</div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span className="flex items-center gap-3">
            <span>↑ ↓ حرکت</span>
            <span className="flex items-center gap-1">
              <CornerDownLeft className="w-3 h-3" /> انتخاب
            </span>
          </span>
          <span className="flex items-center gap-1 font-mono" dir="ltr">
            <Command className="w-3 h-3" /> CTRL+K
          </span>
        </div>
      </motion.div>
    </div>
  );
};
