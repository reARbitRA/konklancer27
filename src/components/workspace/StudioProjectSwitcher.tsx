import React, { useState } from 'react';
import { FolderKanban, Plus, Link2, Sparkles, Trash2, X } from 'lucide-react';
import { DeliverableBlueprintMode } from '../../types';
import { StudioProjectRecord } from '../../services/studioProjectStore';
import { BLUEPRINT_MODES } from '../../services/deliveryEngine';

interface StudioProjectSwitcherProps {
  projects: StudioProjectRecord[];
  activeProjectId: string | null;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (params: { title: string; brief: string; blueprintMode: DeliverableBlueprintMode }) => void;
  onDeleteProject: (projectId: string) => void;
}

export const StudioProjectSwitcher: React.FC<StudioProjectSwitcherProps> = ({
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
}) => {
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [blueprintMode, setBlueprintMode] = useState<DeliverableBlueprintMode>('software_mvp');

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onCreateProject({ title: title.trim(), brief: brief.trim(), blueprintMode });
    setTitle('');
    setBrief('');
    setCreating(false);
  };

  return (
    <div className="kl-panel p-3 space-y-3" data-testid="studio-project-switcher">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <FolderKanban className="w-4 h-4 text-indigo-500 shrink-0" />
          <span className="text-[12px] font-bold text-[var(--text-primary)] shrink-0">پروژه فعال استودیو:</span>
          {projects.length > 0 ? (
            <select
              value={activeProjectId || ''}
              onChange={(e) => e.target.value && onSelectProject(e.target.value)}
              aria-label="انتخاب پروژه استودیو"
              className="kl-input !h-8 !w-auto max-w-[320px] text-[12px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({Object.keys(p.files).length} فایل)
                </option>
              ))}
            </select>
          ) : (
            <span className="text-[11.5px] text-[var(--text-muted)]">پروژه‌ای ذخیره نشده است</span>
          )}
          {activeProject && (
            <span className="kl-badge !text-[10.5px] inline-flex items-center gap-1">
              {activeProject.linkedJobId ? (
                <>
                  <Link2 className="w-3 h-3 text-sky-500" /> متصل به آگهی
                </>
              ) : (
                <>
                  <Sparkles className="w-3 h-3 text-indigo-500" /> پروژه مستقل
                </>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeProject && !activeProject.linkedJobId && (
            <button
              type="button"
              onClick={() => onDeleteProject(activeProject.id)}
              title="حذف پروژه مستقل"
              aria-label="حذف پروژه مستقل"
              className="kl-btn kl-btn--ghost !h-8 !px-2 text-[var(--text-muted)] hover:text-red-500"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            data-testid="new-studio-project-btn"
            className="kl-btn kl-btn--subtle !h-8 !px-2.5 !text-[11.5px]"
          >
            {creating ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{creating ? 'بستن' : 'پروژه جدید از بریف'}</span>
          </button>
        </div>
      </div>

      {creating && (
        <form onSubmit={handleSubmit} className="p-3 rounded-xl border border-indigo-500/25 bg-indigo-500/5 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان پروژه (مثلاً: داشبورد مدیریت موجودی)..."
              className="kl-input !h-9 text-[12px] md:col-span-2"
            />
            <select
              value={blueprintMode}
              onChange={(e) => setBlueprintMode(e.target.value as DeliverableBlueprintMode)}
              className="kl-input !h-9 text-[12px]"
            >
              {BLUEPRINT_MODES.map((bm) => (
                <option key={bm.id} value={bm.id}>
                  {bm.label}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="توضیح کوتاه نیازمندی‌ها، کاربران هدف، محدودیت‌ها و خروجی مورد انتظار..."
            className="kl-input text-[12px] min-h-[64px]"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreating(false)} className="kl-btn kl-btn--ghost kl-btn--sm">
              انصراف
            </button>
            <button type="submit" disabled={!title.trim()} className="kl-btn kl-btn--primary kl-btn--sm">
              ایجاد و باز کردن پروژه
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
