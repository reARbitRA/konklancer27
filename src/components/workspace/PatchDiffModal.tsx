import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FileDiff,
  FilePlus2,
  FileEdit,
  FileMinus2,
  AlertTriangle,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrutalModal } from '../brutalist/Modal';
import { PatchFileEntry, StudioPatchProposal } from '../../utils/studioDiff';

interface PatchDiffModalProps {
  proposal: StudioPatchProposal | null;
  onCancel: () => void;
  onApply: (approvedPaths: string[]) => void;
}

const SOURCE_LABELS: Record<StudioPatchProposal['source'], string> = {
  refine: 'ارتقای فایل با AI',
  scoped_edit: 'ویرایش محدود با AI',
  arbiter: 'اصلاحات پیشنهادی ARBITER',
  auto_debug: 'اصلاح پیشنهادی دیباگر AI',
  generate: 'بازتولید کامل پروژه',
};

function statusMeta(entry: PatchFileEntry) {
  if (entry.status === 'added') {
    return {
      label: 'جدید',
      icon: FilePlus2,
      cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    };
  }
  if (entry.status === 'deleted') {
    return {
      label: 'حذف',
      icon: FileMinus2,
      cls: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
    };
  }
  return {
    label: 'تغییر',
    icon: FileEdit,
    cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/30',
  };
}

export const PatchDiffModal: React.FC<PatchDiffModalProps> = ({
  proposal,
  onCancel,
  onApply,
}) => {
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());
  const [activePath, setActivePath] = useState<string>('');

  useEffect(() => {
    if (!proposal) return;
    setSelectedPaths(new Set(proposal.entries.map((e) => e.path)));
    setActivePath(proposal.entries[0]?.path || '');
  }, [proposal]);

  const activeEntry = useMemo(
    () => proposal?.entries.find((e) => e.path === activePath) || proposal?.entries[0] || null,
    [proposal, activePath],
  );

  if (!proposal) return null;

  const togglePath = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedPaths.size === proposal.entries.length) {
      setSelectedPaths(new Set());
    } else {
      setSelectedPaths(new Set(proposal.entries.map((e) => e.path)));
    }
  };

  const approvedCount = selectedPaths.size;

  return (
    <BrutalModal
      isOpen={Boolean(proposal)}
      onClose={onCancel}
      title="بررسی و تأیید تغییرات پیشنهادی (Diff Review)"
      icon={<FileDiff className="w-4 h-4 text-indigo-500" />}
      maxWidth="max-w-5xl"
    >
      <div className="space-y-4" data-testid="patch-diff-modal">
        {/* Header summary */}
        <div className="p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 flex flex-wrap items-center justify-between gap-2.5 text-[12px]">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="kl-badge kl-badge--accent">{SOURCE_LABELS[proposal.source]}</span>
              {proposal.model && (
                <span className="kl-badge font-mono text-[10.5px]" dir="ltr">
                  {proposal.model}
                </span>
              )}
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 tabular-nums" dir="ltr">
                +{proposal.totalAdditions}
              </span>
              <span className="font-mono text-[11px] text-red-700 dark:text-red-300 tabular-nums" dir="ltr">
                -{proposal.totalDeletions}
              </span>
            </div>
            <p className="text-[12px] text-[var(--text-primary)] leading-5">{proposal.summary}</p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-2.5 py-1.5 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>قبل از اعمال، یک Checkpoint خودکار ذخیره می‌شود</span>
          </div>
        </div>

        {/* Rejected paths warning */}
        {proposal.rejected.length > 0 && (
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-[11.5px] text-amber-900 dark:text-amber-200 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{proposal.rejected.length} فایل پیشنهادی رد شد و اعمال نمی‌شود:</span>
            </div>
            <ul className="space-y-0.5 pr-5 list-disc">
              {proposal.rejected.slice(0, 6).map((rej, i) => (
                <li key={`${rej.path}-${i}`}>
                  <span className="font-mono" dir="ltr">{rej.path}</span> — {rej.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        {proposal.entries.length === 0 ? (
          <div className="p-6 text-center rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 text-[12.5px] text-[var(--text-muted)]">
            هیچ تغییر معتبری برای اعمال پیدا نشد.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[300px]">
            {/* File checklist */}
            <div className="lg:col-span-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-hidden flex flex-col">
              <div className="px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 flex items-center justify-between text-[11.5px]">
                <span className="font-bold text-[var(--text-primary)]">
                  فایل‌های پیشنهادی ({approvedCount}/{proposal.entries.length})
                </span>
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
                >
                  {selectedPaths.size === proposal.entries.length ? 'لغو همه' : 'انتخاب همه'}
                </button>
              </div>
              <div className="overflow-y-auto max-h-[380px] kl-scroll divide-y divide-[var(--border-hairline)]">
                {proposal.entries.map((entry) => {
                  const meta = statusMeta(entry);
                  const Icon = meta.icon;
                  const checked = selectedPaths.has(entry.path);
                  const isActive = activeEntry?.path === entry.path;
                  return (
                    <div
                      key={entry.path}
                      className={`flex items-center gap-2 px-2.5 py-2 transition-colors ${
                        isActive ? 'bg-indigo-500/10' : 'hover:bg-[var(--surface-subtle)]/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePath(entry.path)}
                        aria-label={`انتخاب ${entry.path}`}
                        className="accent-indigo-600 shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => setActivePath(entry.path)}
                        className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
                      >
                        <span className="font-mono text-[11.5px] font-semibold text-[var(--text-primary)] truncate" dir="ltr">
                          {entry.path}
                        </span>
                        <span className="flex items-center gap-1.5 text-[10px]">
                          <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border ${meta.cls}`}>
                            <Icon className="w-2.5 h-2.5" />
                            {meta.label}
                          </span>
                          <span className="font-mono text-emerald-700 dark:text-emerald-300 tabular-nums" dir="ltr">
                            +{entry.additions}
                          </span>
                          <span className="font-mono text-red-700 dark:text-red-300 tabular-nums" dir="ltr">
                            -{entry.deletions}
                          </span>
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Unified line diff viewer */}
            <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#0d1117] text-slate-200 overflow-hidden flex flex-col">
              {activeEntry ? (
                <>
                  <div className="px-3 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 text-[11px] font-mono" dir="ltr">
                    <span className="truncate font-semibold text-slate-100">{activeEntry.path}</span>
                    <span className="shrink-0 text-slate-400">
                      <span className="text-emerald-400">+{activeEntry.additions}</span>
                      {' / '}
                      <span className="text-red-400">-{activeEntry.deletions}</span>
                    </span>
                  </div>
                  {activeEntry.truncatedDiff && (
                    <div className="px-3 py-1.5 bg-amber-950/60 border-b border-amber-800/50 text-[10.5px] text-amber-200">
                      این فایل تغییر گسترده‌ای دارد؛ فقط بخشی از خطوط در پیش‌نمایش نشان داده شده است.
                    </div>
                  )}
                  <div className="overflow-auto max-h-[380px] kl-scroll font-mono text-[11.5px] leading-6" dir="ltr">
                    {activeEntry.diffLines.map((line, idx) => {
                      const rowCls =
                        line.type === 'add'
                          ? 'bg-emerald-500/15 text-emerald-200'
                          : line.type === 'remove'
                            ? 'bg-red-500/15 text-red-200'
                            : 'text-slate-400';
                      const marker = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';
                      return (
                        <div key={idx} className={`flex px-2 whitespace-pre ${rowCls}`}>
                          <span className="w-9 shrink-0 text-right pr-2 select-none opacity-50 tabular-nums">
                            {line.oldLine ?? ''}
                          </span>
                          <span className="w-9 shrink-0 text-right pr-2 select-none opacity-50 tabular-nums">
                            {line.newLine ?? ''}
                          </span>
                          <span className="w-4 shrink-0 select-none font-bold">{marker}</span>
                          <span className="flex-1 pr-3">{line.text}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <button type="button" onClick={onCancel} className="kl-btn kl-btn--subtle kl-btn--sm">
            <X className="w-3.5 h-3.5" />
            <span>رد و انصراف</span>
          </button>
          <button
            type="button"
            disabled={approvedCount === 0}
            onClick={() => onApply(Array.from(selectedPaths))}
            data-testid="patch-diff-apply-btn"
            className="kl-btn kl-btn--primary kl-btn--sm"
          >
            <Check className="w-3.5 h-3.5" />
            <span>تأیید و اعمال ({approvedCount} فایل)</span>
          </button>
        </div>
      </div>
    </BrutalModal>
  );
};
