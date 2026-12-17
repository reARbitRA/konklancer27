import React from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { LoginScreen } from './LoginScreen';
import { PROVIDER_LABEL, SUPABASE_URL } from '../../services/auth';

const ROW = 'flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] py-2.5';

export const AccountPage: React.FC = () => {
  const { profile, availability, providersRefreshedAt, refreshProviders, signOut, busyProvider, session } = useAuth();
  const [copied, setCopied] = React.useState(false);

  const copyUserId = async () => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[980px] px-3 py-4" data-testid="account-page">
      <div className="mb-4 flex items-center justify-between">
        <Link to="/hunt" className="kl-btn kl-btn--subtle kl-btn--sm gap-1.5">
          <ArrowLeft className="h-3.5 w-3.5" /> بازگشت به اپ
        </Link>
        <button onClick={() => void refreshProviders()} className="kl-btn kl-btn--primary kl-btn--sm">
          بررسی دوباره‌ی وضعیت
        </button>
      </div>

      {profile ? (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="kl-panel overflow-hidden">
            <header className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 px-4 py-2.5">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">SESSION</h2>
            </header>
            <div className="space-y-1 p-4">
              <div className={ROW}>
                <span className="text-[11.5px] font-medium text-[var(--text-muted)]">نام</span>
                <span className="text-[13px] font-bold text-[var(--text-primary)]">{profile.fullName || '—'}</span>
              </div>
              <div className={ROW}>
                <span className="text-[11.5px] font-medium text-[var(--text-muted)]">ایمیل</span>
                <span className="font-mono text-[12px] text-[var(--text-secondary)]" dir="ltr">{profile.email || '—'}</span>
              </div>
              <div className={ROW}>
                <span className="text-[11.5px] font-medium text-[var(--text-muted)]">روش ورود</span>
                <span className="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" /> {PROVIDER_LABEL[profile.provider] || profile.provider}
                </span>
              </div>
              {profile.telegramUsername && (
                <div className={ROW}>
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)]">تلگرام</span>
                  <span className="font-mono text-[12px] text-indigo-500" dir="ltr">@{profile.telegramUsername}</span>
                </div>
              )}
              <div className={ROW}>
                <span className="text-[11.5px] font-medium text-[var(--text-muted)]">شناسه</span>
                <button onClick={() => void copyUserId()} className="flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]" dir="ltr">
                  {profile.id.slice(0, 8)}…{copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
              <div className={ROW}>
                <span className="text-[11.5px] font-medium text-[var(--text-muted)]">انقضای توکن</span>
                <span className="font-mono text-[11px] text-[var(--text-secondary)]" dir="ltr">
                  {session?.expires_at ? new Date(session.expires_at * 1000).toLocaleString('fa-IR') : '—'}
                </span>
              </div>
              <button
                onClick={() => void signOut()}
                disabled={busyProvider === 'signout'}
                className="mt-3 w-full kl-btn kl-btn--danger justify-center disabled:opacity-50"
              >
                {busyProvider === 'signout' ? 'در حال خروج…' : 'خروج از حساب'}
              </button>
            </div>
          </section>

          <section className="kl-panel overflow-hidden">
            <header className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 px-4 py-2.5">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">PROVIDERS</h2>
            </header>
            <ul className="divide-y divide-[var(--border-hairline)] p-4">
              {(['google', 'github', 'telegram'] as const).map((id) => {
                const state = availability[id];
                const tone =
                  state.status === 'enabled'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : state.status === 'disabled'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                      : 'bg-[var(--surface-subtle)] text-[var(--text-muted)] border-[var(--border-hairline)]';
                return (
                  <li key={id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-bold text-[var(--text-primary)]">{PROVIDER_LABEL[id]}</span>
                      <span className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${tone}`}>
                        {state.status === 'enabled' ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                        {state.status}
                      </span>
                    </div>
                    {state.reason && <p className="mt-1 text-[11px] leading-4 text-[var(--text-muted)]">{state.reason}</p>}
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-[var(--border-hairline)] px-4 py-2 font-mono text-[10px] text-[var(--text-muted)]" dir="ltr">
              {SUPABASE_URL} · {providersRefreshedAt ? new Date(providersRefreshedAt).toLocaleTimeString('fa-IR') : '—'}
            </p>
          </section>
        </div>
      ) : (
        <LoginScreen />
      )}

      <section className="mt-4 kl-panel p-4">
        <h3 className="mb-2 text-[12.5px] font-bold text-[var(--text-primary)]">راه‌اندازی ورود (داشبورد Supabase)</h3>
        <ol className="list-decimal space-y-1.5 pr-5 text-[11.5px] leading-6 text-[var(--text-secondary)]">
          <li>
            <span className="font-mono text-[11px] text-[var(--text-primary)]">Authentication → Providers → GitHub</span> — Client ID/Secret را وارد و فعال کنید.
          </li>
          <li>
            <span className="font-mono text-[11px] text-[var(--text-primary)]">Authentication → Providers → Google</span> — Client ID/Secret را وارد و فعال کنید.
          </li>
          <li>
            <span className="font-mono text-[11px] text-[var(--text-primary)]">Authentication → URL Configuration</span> — دامنه‌ی برنامه را به Redirect allow list اضافه کنید.
          </li>
          <li>
            <span className="font-mono text-[11px] text-[var(--text-primary)]">Edge Functions → telegram-auth → Secrets</span> — <span className="font-mono">TELEGRAM_BOT_TOKEN</span> را تنظیم کنید.
          </li>
        </ol>
        <a
          href="https://supabase.com/dashboard/project/rwuyuhjkitcnekpwmoml/auth/providers"
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 kl-btn kl-btn--subtle kl-btn--sm"
        >
          <ExternalLink className="h-3 w-3" /> باز کردن داشبورد
        </a>
      </section>
    </div>
  );
};

export default AccountPage;
