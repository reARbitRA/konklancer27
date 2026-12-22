import React, { useState } from 'react';
import { History, RotateCcw, BookmarkPlus, Trash2 } from 'lucide-react';
import { CHECKPOINT_REASON_LABELS, StudioCheckpoint } from '../../services/studioProjectStore';

interface CheckpointsDrawerProps {
  checkpoints: StudioCheckpoint[];
  hasFiles: boolean;
  onCreateCheckpoint: (label: string) => void;
  onRestoreCheckpoint: (checkpointId: string) => void;
  onDeleteCheckpoint: (checkpointId: string) => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const CheckpointsDrawer: React.FC<CheckpointsDrawerProps> = ({
  checkpoints,
  hasFiles,
  onCreateCheckpoint,
  onRestoreCheckpoint,
  onDeleteCheckpoint,
}) => {
  const [label, setLabel] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasFiles) return;
    onCreateCheckpoint(label.trim());
    setLabel('');
  };

  return (
    <div className="space-y-3" data-testid="checkpoints-drawer">
      <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="نام دلخواه Checkpoint (مثلاً: نسخه قبل از ریفکتور)..."
          disabled={!hasFiles}
          className="kl-input !h-9 text-[12px] flex-1 min-w-[200px]"
        />
        <button
          type="submit"
          disabled={!hasFiles}
          data-testid="create-checkpoint-btn"
          className="kl-btn kl-btn--primary kl-btn--sm shrink-0"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          <span>ثبت Checkpoint دستی</span>
        </button>
      </form>

      {checkpoints.length === 0 ? (
        <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 text-[12px] text-[var(--text-muted)] text-center flex items-center justify-center gap-2">
          <History className="w-4 h-4" />
          <span>هنوز نقطه‌ی بازگشتی ذخیره نشده است. قبل از هر تغییر AI به‌صورت خودکار یک Checkpoint ساخته می‌شود.</span>
        </div>
      ) : (
        <div className="space-y-2 max-h-[280px] overflow-y-auto kl-scroll">
          {checkpoints.map((cp) => (
            <div
              key={cp.id}
              data-testid={`checkpoint-item-${cp.id}`}
              className="p-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] flex flex-wrap items-center justify-between gap-2 text-[12px]"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-[var(--text-primary)] truncate">{cp.label}</div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                  <span className="kl-badge !py-0 !px-1.5 !text-[10px]">
                    {CHECKPOINT_REASON_LABELS[cp.reason]}
                  </span>
                  <span className="tabular-nums">{cp.fileCount} فایل</span>
                  <span>·</span>
                  <span>{formatTime(cp.createdAt)}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onRestoreCheckpoint(cp.id)}
                  className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
                >
                  <RotateCcw className="w-3 h-3 text-indigo-500" />
                  <span>بازگردانی</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCheckpoint(cp.id)}
                  aria-label={`حذف ${cp.label}`}
                  className="w-7 h-7 rounded-lg border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-red-500 hover:border-red-500/40 flex items-center justify-center transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
