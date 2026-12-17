import React from 'react';
import { BarChart3, Radar, Sparkles, Terminal, Workflow } from 'lucide-react';
import type { AppTab } from './Header';
import type { FeedSource } from './FeedStatusBar';

interface StatusBarProps {
  socketConnected: boolean;
  feedSource: FeedSource;
  jobCount: number;
  activeTab: AppTab;
  onOpenSettings?: () => void;
  onOpenCommandPalette?: () => void;
}

/**
 * Desktop bottom telemetry strip removed intentionally to keep the workspace
 * calm and maximize vertical canvas. MobileNav remains for mobile viewports.
 */
export const StatusBar: React.FC<StatusBarProps> = () => null;

interface MobileNavProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  activeJobsCount: number;
}

const MOBILE_TABS: Array<{ key: AppTab; label: string; icon: React.ElementType }> = [
  { key: 'hunter', label: 'رادار', icon: Radar },
  { key: 'pipeline', label: 'پایپ‌لاین', icon: Workflow },
  { key: 'coder', label: 'استودیو', icon: Terminal },
  { key: 'autopilot', label: 'سایبورگ', icon: Sparkles },
  { key: 'analytics', label: 'کارنامه', icon: BarChart3 },
];

export const MobileNav: React.FC<MobileNavProps> = ({ activeTab, setActiveTab, activeJobsCount }) => (
  <nav
    aria-label="ناوبری موبایل"
    className="flex md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface-card)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] pb-[env(safe-area-inset-bottom)]"
  >
    {MOBILE_TABS.map((tab) => {
      const Icon = tab.icon;
      const active = tab.key === activeTab;
      return (
        <button
          key={tab.key}
          type="button"
          onClick={() => setActiveTab(tab.key)}
          className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
            active ? 'text-indigo-600 dark:text-indigo-400 font-semibold' : 'text-[var(--text-muted)]'
          }`}
        >
          <span className="relative">
            <Icon className="w-5 h-5" />
            {tab.key === 'pipeline' && activeJobsCount > 0 && (
              <span className="absolute -top-1 -left-2 px-1 rounded-full bg-indigo-600 text-white font-mono text-[9px] leading-tight">
                {activeJobsCount}
              </span>
            )}
          </span>
          <span>{tab.label}</span>
        </button>
      );
    })}
  </nav>
);
