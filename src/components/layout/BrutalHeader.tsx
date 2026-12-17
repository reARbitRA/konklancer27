import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Radar,
  Terminal,
  Workflow,
  Cpu,
  Settings,
  Search,
  Command,
  Zap,
  TrendingUp,
  Menu,
  X,
  Sun,
  Moon,
  HelpCircle,
} from 'lucide-react';
import { LiveModelSwitcher } from '../LiveModelSwitcher';
import { AccountMenu } from '../auth/AccountMenu';

interface BrutalHeaderProps {
  onOpenSettings: () => void;
  onOpenCommandPalette: () => void;
  onQuickScan: () => void;
  isScanning: boolean;
  scanStatusText?: string | null;
  totalEarningsToday: number;
  activeJobsCount: number;
  socketConnected: boolean;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onOpenTour?: () => void;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const handler = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handler);
      return () => mql.removeEventListener('change', handler);
    }
    mql.addListener(handler);
    return () => mql.removeListener(handler);
  }, [query]);
  return matches;
}

const NAV_ITEMS = [
  { to: '/hunt', label: 'رادار', icon: Radar },
  { to: '/pipeline', label: 'پایپ‌لاین', icon: Workflow },
  { to: '/studio', label: 'استودیو', icon: Terminal },
  { to: '/ops', label: 'سایبورگ', icon: Cpu },
  { to: '/analytics', label: 'کارنامه', icon: TrendingUp },
] as const;

export const BrutalHeader: React.FC<BrutalHeaderProps> = ({
  onOpenSettings,
  onOpenCommandPalette,
  onQuickScan,
  isScanning,
  scanStatusText,
  activeJobsCount,
  sidebarCollapsed,
  onToggleSidebar,
  theme = 'light',
  onToggleTheme,
  onOpenTour,
}) => {
  const isWide = useMediaQuery('(min-width: 1280px)');

  return (
    <header className="sticky top-0 z-40 w-full bg-[var(--surface-card)]/90 backdrop-blur-md border-b border-[var(--border-hairline)] overflow-x-clip">
      <div className="max-w-[1600px] mx-auto flex min-w-0 items-center justify-between gap-3 px-3 sm:px-5 h-[60px]">
        {/* Brand & Mobile Sidebar Toggle */}
        <div className="flex min-w-0 items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="w-9 h-9 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] flex items-center justify-center lg:hidden transition-colors"
            aria-label="باز و بسته کردن منو"
          >
            {sidebarCollapsed ? <Menu className="w-4 h-4" /> : <X className="w-4 h-4" />}
          </button>

          <NavLink to="/hunt" className="flex items-center gap-2.5 group focus:outline-none">
            <span className="w-8 h-8 rounded-lg bg-indigo-600 dark:bg-indigo-500 text-white flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
              <Zap className="w-4 h-4 fill-current" />
            </span>
            <span className="hidden sm:inline-block text-[16px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              Konklancer
            </span>
          </NavLink>
        </div>

        {/* Center Desktop Navigation */}
        <nav
          aria-label="ناوبری اصلی"
          className="hidden md:flex items-center gap-1 rounded-xl bg-[var(--surface-subtle)]/80 p-1 border border-[var(--border-hairline)]"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="header-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-lg bg-[var(--surface-card)] shadow-[var(--shadow-card)] border border-[var(--border-hairline)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <item.icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                    {item.to === '/pipeline' && activeJobsCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-md bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300 text-[10.5px] font-mono tabular-nums font-bold">
                        {activeJobsCount}
                      </span>
                    )}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Action Cluster */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="جستجو در دستورها"
            className="kl-btn kl-btn--sm !h-9 px-2.5 sm:px-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Search className="w-4 h-4" />
            <span className="hidden xl:inline text-[12px]">جستجو</span>
            <kbd className="hidden xl:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[10px] font-mono text-[var(--text-muted)]">
              <Command className="w-2.5 h-2.5" />K
            </kbd>
          </button>

          <LiveModelSwitcher onOpenFullSettings={onOpenSettings} compact={!isWide} />

          <button
            type="button"
            onClick={onQuickScan}
            disabled={isScanning}
            className="kl-btn kl-btn--primary kl-btn--sm !h-9 px-3 sm:px-3.5"
          >
            <Radar className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{isScanning ? 'در حال اسکن...' : 'اسکن زنده'}</span>
          </button>

          <div className="hidden sm:flex items-center gap-1 border-r border-[var(--border-hairline)] pr-1.5 mr-0.5">
            {onOpenTour && (
              <button
                type="button"
                onClick={onOpenTour}
                className="w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
                title="تور و راهنمای کاربری"
                aria-label="راهنمای کاربری"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
            )}

            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
                title={theme === 'dark' ? 'حالت روز' : 'حالت شب'}
                aria-label={theme === 'dark' ? 'حالت روز' : 'حالت شب'}
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              className="w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
              title="تنظیمات"
              aria-label="تنظیمات"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          <AccountMenu />
        </div>
      </div>

      {/* Live Scan Status Strip — shown only when active */}
      {isScanning && scanStatusText && (
        <div className="border-t border-[var(--border-hairline)] bg-indigo-600/8 dark:bg-indigo-500/12 text-[var(--text-primary)] px-4 py-1.5 flex items-center gap-2.5 text-[12px] font-medium">
          <span className="w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400 animate-pulse shrink-0" />
          <span className="truncate">{scanStatusText}</span>
        </div>
      )}
    </header>
  );
};
