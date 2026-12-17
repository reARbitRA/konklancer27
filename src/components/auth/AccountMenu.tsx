import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogIn, LogOut, RefreshCw, Settings2, ShieldCheck, User, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { PROVIDER_LABEL } from '../../services/auth';
import { LoginScreen } from './LoginScreen';

export const AccountMenu: React.FC = () => {
  const { ready, profile, signOut, busyProvider, availability } = useAuth();
  const [open, setOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const navigate = useNavigate();
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (profile) setLoginOpen(false);
  }, [profile]);

  if (!ready) {
    return (
      <div className="hidden h-9 items-center gap-2 rounded-lg border border-dashed border-[var(--border-hairline)] px-2.5 md:flex" aria-busy="true">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--text-muted)]" />
        <span className="font-mono text-[10px] text-[var(--text-muted)]">auth…</span>
      </div>
    );
  }

  const enabledCount = Object.values(availability).filter((state) => state.status === 'enabled').length;

  return (
    <div className="relative" ref={wrapRef}>
      <button
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={profile ? `حساب ${profile.fullName || profile.email || ''}` : 'ورود به حساب'}
        data-testid="account-chip"
        className={`flex h-8 items-center gap-2 rounded-lg border text-[11.5px] font-medium px-2.5 transition-colors ${
          profile
            ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-700 dark:text-indigo-300'
            : 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
        }`}
      >
        {profile?.avatarUrl ? (
          <img src={profile.avatarUrl} alt="" className="h-5 w-5 rounded-full object-cover border border-[var(--border-hairline)]" />
        ) : (
          <span className="flex h-5 w-5 rounded-full items-center justify-center bg-[var(--surface-subtle)] text-[var(--text-primary)]">
            {profile ? <User className="h-3 w-3" /> : <LogIn className="h-3 w-3" />}
          </span>
        )}
        <span className="hidden max-w-[110px] truncate xl:inline">
          {profile ? profile.fullName || profile.email || 'حساب من' : 'ورود'}
        </span>
        {profile && (
          <span className="hidden px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[10px] font-mono text-[var(--text-muted)] xl:inline">
            {PROVIDER_LABEL[profile.provider] || profile.provider}
          </span>
        )}
        <ChevronDown className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          className="fixed inset-x-3 top-[68px] z-[70] w-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+6px)] sm:w-[280px] max-h-[calc(100vh-8rem)] overflow-y-auto kl-scroll rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] shadow-[var(--shadow-dialog)]"
          data-testid="account-menu"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 px-3.5 py-2.5">
            <span className="font-mono text-[10.5px] font-bold text-[var(--text-muted)]">
              {profile ? 'ACCOUNT' : 'AUTH'}
            </span>
            <button onClick={() => setOpen(false)} aria-label="بستن منو">
              <X className="h-3.5 w-3.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]" />
            </button>
          </div>

          {profile ? (
            <div className="space-y-2.5 p-3">
              <div className="leading-tight">
                <div className="truncate text-[13px] font-bold text-[var(--text-primary)]">{profile.fullName || 'کاربر کنکلانسر'}</div>
                {profile.email && <div className="truncate font-mono text-[11px] text-[var(--text-muted)] mt-0.5" dir="ltr">{profile.email}</div>}
                {profile.telegramUsername && (
                  <div className="truncate font-mono text-[11px] text-indigo-500 mt-0.5" dir="ltr">@{profile.telegramUsername}</div>
                )}
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> روش ورود: {PROVIDER_LABEL[profile.provider] || profile.provider}
              </div>
              <button
                onClick={() => {
                  navigate('/account');
                  setOpen(false);
                }}
                className="w-full kl-btn kl-btn--subtle kl-btn--sm justify-center gap-1.5"
              >
                <Settings2 className="h-3.5 w-3.5" /> صفحه‌ی حساب
              </button>
              <button
                onClick={async () => {
                  await signOut();
                  setOpen(false);
                }}
                disabled={busyProvider === 'signout'}
                className="w-full kl-btn kl-btn--danger kl-btn--sm justify-center gap-1.5 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" /> {busyProvider === 'signout' ? 'در حال خروج…' : 'خروج از حساب'}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 p-3.5">
              <p className="text-[11.5px] leading-5 text-[var(--text-secondary)]">
                هنوز وارد نشده‌اید. با Google، GitHub یا Telegram وارد شوید.
              </p>
              <div className="flex items-center gap-1 text-[10.5px]">
                <span className={`px-2 py-0.5 rounded-md border font-medium ${enabledCount > 0 ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'}`}>
                  {enabledCount > 0 ? `${enabledCount} روش آماده` : 'هیچ provider فعال نیست'}
                </span>
              </div>
              <button
                onClick={() => {
                  navigate('/login');
                  setOpen(false);
                }}
                className="w-full kl-btn kl-btn--primary kl-btn--sm justify-center gap-1.5"
              >
                <LogIn className="h-4 w-4" /> ورود / ثبت‌نام
              </button>
            </div>
          )}
        </div>
      )}

      {loginOpen && !profile && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4" onMouseDown={() => setLoginOpen(false)}>
          <div onMouseDown={(event) => event.stopPropagation()}>
            <LoginScreen onClose={() => setLoginOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
};
