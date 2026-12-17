import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Github, Loader2, LogIn, RefreshCw, Send, ShieldCheck, X, Zap } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { PROVIDER_LABEL, type LoginProviderId, type ProviderAvailability } from '../../services/auth';

const STATUS_STYLE: Record<ProviderAvailability['status'], string> = {
  enabled: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
  disabled: 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300',
  unknown: 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]',
};

const STATUS_TEXT: Record<ProviderAvailability['status'], string> = {
  enabled: 'آماده',
  disabled: 'تنظیم نشده',
  unknown: 'نامشخص',
};

const GoogleGlyph: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.5 14.7 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.06-1.1-.15-1.6H12z" />
  </svg>
);

const TelegramLoginButton: React.FC<{ botUsername: string; onAuth: (payload: Record<string, unknown>) => void }> = ({ botUsername, onAuth }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    (window as any).onKonklancerTelegramAuth = onAuth;
    host.innerHTML = '';
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', botUsername.replace(/^@/, ''));
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-radius', '8');
    script.setAttribute('data-request-access', 'write');
    script.setAttribute('data-onauth', 'onKonklancerTelegramAuth(user)');
    host.appendChild(script);
    return () => {
      delete (window as any).onKonklancerTelegramAuth;
      host.innerHTML = '';
    };
  }, [botUsername, onAuth]);

  return <div ref={hostRef} data-testid="telegram-widget" className="flex min-h-[44px] items-center justify-center" />;
};

interface LoginScreenProps {
  fullScreen?: boolean;
  onGuestContinue?: () => void;
  onClose?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ fullScreen = false, onGuestContinue, onClose }) => {
  const {
    availability,
    providersRefreshedAt,
    busyProvider,
    error,
    clearError,
    signInWithProvider,
    signInWithTelegramPayload,
    telegramBotUsername,
    refreshProviders,
  } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [telegramFailed, setTelegramFailed] = useState<string | null>(null);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshProviders();
    setRefreshing(false);
  };

  const handleTelegramAuth = async (payload: Record<string, unknown>) => {
    setTelegramFailed(null);
    const ok = await signInWithTelegramPayload(payload);
    if (!ok) setTelegramFailed('ورود تلگرام انجام نشد؛ پیام خطای بالا را ببینید.');
  };

  const body = (
    <div className={`w-full max-w-[540px] ${fullScreen ? '' : 'mx-auto'}`} data-testid="login-panel">
      <div className="kl-panel overflow-hidden shadow-[var(--shadow-dialog)]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Zap className="h-4.5 w-4.5" />
            </div>
            <div className="leading-tight">
              <div className="text-[14px] font-bold text-[var(--text-primary)]">ورود به KONKLANCER</div>
              <div className="mt-0.5 font-mono text-[10.5px] uppercase tracking-wider text-[var(--text-muted)]">SUPABASE AUTH · OAUTH + TELEGRAM</div>
            </div>
          </div>
          {onClose && (
            <button onClick={onClose} aria-label="بستن ورود" className="w-8 h-8 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="space-y-3.5 p-5">
          <p className="text-[12.5px] leading-6 text-[var(--text-secondary)]">
            با یکی از روش‌های زیر وارد شوید. نشست شما به‌صورت امن ذخیره می‌شود و با بستن مرورگر از بین نمی‌رود.
          </p>

          {error && (
            <div className="flex items-start justify-between gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-[12px] font-medium text-red-700 dark:text-red-300" role="alert">
              <span className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}</span>
              <button onClick={clearError} aria-label="بستن خطا"><X className="h-4 w-4" /></button>
            </div>
          )}

          {(['google', 'github', 'telegram'] as LoginProviderId[]).map((id) => {
            const state = availability[id];
            const busy = busyProvider === id;
            const isTelegram = id === 'telegram';
            const canUse = state.status !== 'disabled' && (isTelegram ? Boolean(telegramBotUsername) : true);
            const Icon = id === 'google' ? GoogleGlyph : id === 'github' ? Github : Send;
            return (
              <div key={id} className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-hidden">
                <div className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block text-[13px] font-bold text-[var(--text-primary)]">{PROVIDER_LABEL[id]}</span>
                    <span className={`mt-0.5 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[state.status]}`}>
                      {STATUS_TEXT[state.status]}
                    </span>
                  </span>
                  {isTelegram ? (
                    <span className="text-[11px] text-[var(--text-muted)] font-medium">ویجت رسمی</span>
                  ) : (
                    <button
                      onClick={() => void signInWithProvider(id)}
                      disabled={busy || !canUse}
                      aria-label={`ورود با ${PROVIDER_LABEL[id]}`}
                      className="kl-btn kl-btn--primary !h-8 !px-3 !text-[11.5px] disabled:opacity-40"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogIn className="h-3.5 w-3.5" />}
                      ورود
                    </button>
                  )}
                </div>

                {isTelegram && (
                  <div className="border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 px-3.5 py-2.5">
                    {telegramBotUsername ? (
                      <TelegramLoginButton botUsername={telegramBotUsername} onAuth={handleTelegramAuth} />
                    ) : (
                      <div className="text-[11px] leading-5 text-[var(--text-muted)]">
                        نام ربات تلگرام تنظیم نشده است. <code dir="ltr" className="px-1 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)]">VITE_TELEGRAM_BOT_USERNAME</code> را
                        قرار دهید و secret <code dir="ltr" className="px-1 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)]">TELEGRAM_BOT_TOKEN</code> را در سرور تنظیم فرمایید.
                      </div>
                    )}
                  </div>
                )}

                {state.status !== 'enabled' && state.reason && (
                  <div className="border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 px-3.5 py-1.5 text-[10.5px] text-[var(--text-muted)]">
                    {state.reason}
                  </div>
                )}
              </div>
            );
          })}

          {telegramFailed && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11.5px] font-medium text-red-700 dark:text-red-300">{telegramFailed}</div>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-hairline)] pt-3.5">
            <button
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="kl-btn kl-btn--subtle kl-btn--sm"
            >
              {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              بررسی وضعیت providerها
            </button>
            {providersRefreshedAt && (
              <span className="font-mono text-[10.5px] text-[var(--text-muted)]" dir="ltr">
                checked {new Date(providersRefreshedAt).toLocaleTimeString('en-GB')}
              </span>
            )}
            <span className="mr-auto inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" /> PKCE · RLS
            </span>
          </div>

          {onGuestContinue && (
            <button
              onClick={onGuestContinue}
              className="w-full kl-btn kl-btn--subtle justify-center"
            >
              ادامه به‌صورت مهمان (بدون حساب)
            </button>
          )}

          <p className="text-[10.5px] leading-5 text-[var(--text-muted)]">
            ورود تلگرام از ویجت رسمی تلگرام استفاده می‌کند و امضا در سرور بررسی می‌شود؛ توکن ربات به مرورگر ارسال نمی‌گردد.
          </p>
        </div>
      </div>
    </div>
  );

  if (!fullScreen) return body;

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--surface-canvas)] p-4" data-testid="login-screen">
      <div className="w-full max-w-[540px] space-y-3">
        {body}
        <div className="flex items-center justify-center gap-1 text-[11px] text-[var(--text-muted)]">
          <Check className="h-3.5 w-3.5 text-emerald-500" /> امنیت احراز هویت با Supabase Auth
        </div>
      </div>
    </div>
  );
};
