import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Radar,
  Terminal,
  Workflow,
  Cpu,
  Settings,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  Bookmark,
} from 'lucide-react';
import { ActivityLogItem, FreelanceJob } from '../../types';
import { FeedSource } from '../FeedStatusBar';

interface BrutalSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  jobs: FreelanceJob[];
  logs?: ActivityLogItem[];
  feed: { source: FeedSource; scannedAt: string | null; scannedProjects: number };
  onOpenSettings: () => void;
}

const PLATFORMS = [
  { key: 'all', label: 'همه پلتفرم‌ها' },
  { key: 'ponisha', label: 'پونیشا' },
  { key: 'karlancer', label: 'کارلانسر' },
  { key: 'parskoders', label: 'پارس‌کدرز' },
] as const;

export const BrutalSidebar: React.FC<BrutalSidebarProps> = ({
  collapsed,
  onToggle,
  jobs,
  feed,
  onOpenSettings,
}) => {
  const navigate = useNavigate();

  const stats = {
    total: jobs.length,
    saved: jobs.filter((j) => j.isManual || j.pinned).length,
    newCount: jobs.filter((j) => j.status === 'new').length,
    inProgress: jobs.filter((j) => j.status === 'in_progress').length,
    completed: jobs.filter((j) => j.status === 'completed').length,
  };

  const triggerQuickHuntFilter = (detail: { platform?: string; search?: string }) => {
    navigate('/hunt');
    window.dispatchEvent(new CustomEvent('konklancer:quick-filter', { detail }));
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onToggle();
    }
  };

  const navLinks = [
    { to: '/hunt', label: 'رادار شکار', icon: Radar, count: stats.newCount },
    { to: '/pipeline', label: 'پایپ‌لاین', icon: Workflow, count: stats.inProgress },
    { to: '/studio', label: 'استودیو کد', icon: Terminal, count: undefined },
    { to: '/ops', label: 'اتوماسیون', icon: Cpu, count: undefined },
    { to: '/analytics', label: 'کارنامه', icon: BarChart3, count: stats.completed || undefined },
  ];

  if (collapsed) {
    return (
      <aside className="hidden lg:flex w-[64px] shrink-0 bg-[var(--surface-card)] border-l border-[var(--border-hairline)] flex-col sticky top-[60px] h-[calc(100vh-60px)] overflow-hidden">
        <div className="p-2.5 flex justify-center border-b border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={onToggle}
            aria-label="بازکردن سایدبار"
            className="w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
        <nav className="flex-1 p-2 flex flex-col items-center gap-1.5">
          {navLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              title={item.label}
              className={({ isActive }) =>
                `w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                  isActive
                    ? 'bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <item.icon className="w-4 h-4" />
            </NavLink>
          ))}
        </nav>
        <div className="p-2.5 border-t border-[var(--border-hairline)] flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="تنظیمات"
            title="تنظیمات"
            className="w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 z-[55] bg-slate-950/40 backdrop-blur-xs lg:hidden"
        onClick={onToggle}
        aria-hidden="true"
        data-testid="sidebar-backdrop"
      />
      <aside
        data-testid="sidebar"
        className="fixed inset-y-0 right-0 z-[60] flex w-[260px] flex-col overflow-hidden bg-[var(--surface-card)] border-l border-[var(--border-hairline)] lg:sticky lg:inset-auto lg:top-[60px] lg:right-auto lg:z-auto lg:h-[calc(100vh-60px)] lg:w-[232px] lg:shrink-0"
      >
        <div className="h-11 shrink-0 flex items-center justify-between px-3.5 border-b border-[var(--border-hairline)]">
          <span className="text-[12px] font-bold text-[var(--text-secondary)]">میز کار</span>
          <button
            type="button"
            onClick={onToggle}
            aria-label="جمع‌کردن سایدبار"
            className="w-7 h-7 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto kl-scroll px-3 py-3 space-y-6">
          <nav className="space-y-1">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => {
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) onToggle();
                }}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-600/10 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
                  }`
                }
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && item.count > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                    {item.count.toLocaleString('fa-IR')}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="space-y-1.5">
            <div className="px-3 text-[11px] font-semibold text-[var(--text-muted)]">فیلتر سریع پلتفرم</div>
            <div className="space-y-0.5">
              {PLATFORMS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => triggerQuickHuntFilter({ platform: p.key })}
                  className="w-full text-right px-3 py-1.5 rounded-lg text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="shrink-0 p-3 border-t border-[var(--border-hairline)] space-y-2">
          <div className="flex items-center justify-between px-2 py-1 text-[12px] text-[var(--text-secondary)]">
            <span className="flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5 text-indigo-500" />
              ذخیره‌شده
            </span>
            <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
              {stats.saved.toLocaleString('fa-IR')}
            </span>
          </div>
          <div className="flex items-center justify-between px-2 py-1 text-[11px] text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  feed.source === 'scanner' ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {feed.source === 'scanner' ? 'فید متصل' : 'آماده‌باش'}
            </span>
            <span className="font-mono tabular-nums">{stats.total.toLocaleString('fa-IR')} پروژه</span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full kl-btn kl-btn--sm justify-start gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>تنظیمات و کلیدهای API</span>
          </button>
        </div>
      </aside>
    </>
  );
};
