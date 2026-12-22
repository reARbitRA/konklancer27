import React, { useEffect, useRef, useState } from 'react';
import {
  KeyRound,
  ChevronDown,
  Check,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Settings,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { LLMProviderId, SavedApiKeyProfile } from '../types';
import {
  PROVIDER_DEFAULTS_MAP,
  readKeyVault,
  subscribeVaultChanges,
  switchActiveKeyOrModel,
  writeKeyVault,
} from '../utils/customLLMClient';
import { detectProviderClient, scanModelsDirect } from '../services/browserLLM';

async function pasteFromClipboard(inputEl: HTMLInputElement | HTMLTextAreaElement): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (typeof text === 'string') {
      const start = inputEl.selectionStart ?? inputEl.value.length;
      const end = inputEl.selectionEnd ?? inputEl.value.length;
      inputEl.value = inputEl.value.slice(0, start) + text + inputEl.value.slice(end);
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.setSelectionRange(start + text.length, start + text.length);
    }
  } catch {
    // clipboard blocked
  }
}

interface LiveModelSwitcherProps {
  onOpenFullSettings: () => void;
  compact?: boolean;
}

export const LiveModelSwitcher: React.FC<LiveModelSwitcherProps> = ({ onOpenFullSettings, compact = false }) => {
  const [vault, setVault] = useState(() => readKeyVault());
  const [open, setOpen] = useState(false);
  const [scanningId, setScanningId] = useState<string | null>(null);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickLabel, setQuickLabel] = useState('');
  const [quickKey, setQuickKey] = useState('');
  const [quickAdding, setQuickAdding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setVault(readKeyVault());
    return subscribeVaultChanges(sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('click', onOutside);
    return () => document.removeEventListener('click', onOutside);
  }, [open]);

  const activeProfile: SavedApiKeyProfile | null =
    vault.profiles.find((k) => k.id === vault.activeProfileId) || vault.profiles[0] || null;
  const enabledCount = vault.profiles.filter((k) => k.enabled !== false && k.apiKey.trim()).length;

  const handleSelectProfile = (id: string) => {
    const updated = switchActiveKeyOrModel(id);
    setVault(updated);
    setFeedback('کلید فعال فوراً تعویض شد.');
    setTimeout(() => setFeedback(null), 2000);
  };

  const handleSelectModel = (modelId: string) => {
    if (!activeProfile) return;
    const updated = switchActiveKeyOrModel(activeProfile.id, modelId);
    setVault(updated);
    setFeedback(`مدل فعال به ${modelId} تغییر کرد.`);
    setTimeout(() => setFeedback(null), 2000);
  };

  const handleScanModelsForActive = async () => {
    if (!activeProfile) return;
    setScanningId(activeProfile.id);
    setFeedback(null);
    const res = await scanModelsDirect({
      provider: activeProfile.provider,
      endpoint: activeProfile.endpoint,
      apiKey: activeProfile.apiKey,
      model: activeProfile.selectedModel,
    });
    setScanningId(null);
    if (!res.success) {
      setFeedback(`خطا: ${res.error}`);
      return;
    }
    const chosen = res.models.some((m) => m.id === activeProfile.selectedModel)
      ? activeProfile.selectedModel
      : res.defaultModel || activeProfile.selectedModel;
    const nextProfiles = vault.profiles.map((p) =>
      p.id === activeProfile.id
        ? {
            ...p,
            provider: (res.detectedProvider as LLMProviderId) || p.provider,
            availableModels: res.models,
            selectedModel: chosen,
            lastPingMs: res.latencyMs,
          }
        : p,
    );
    const updated = writeKeyVault(nextProfiles, activeProfile.id, vault.autoFailoverKeys);
    setVault(updated);
    setFeedback(`${res.models.length.toLocaleString('fa-IR')} مدل زنده شناسایی شد.`);
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawKey = quickKey.trim();
    if (!rawKey) return;
    setQuickAdding(true);
    setFeedback(null);

    const detectedProv = detectProviderClient('', undefined, rawKey) as LLMProviderId;
    const defs = PROVIDER_DEFAULTS_MAP[detectedProv] || PROVIDER_DEFAULTS_MAP.openrouter;
    const scanRes = await scanModelsDirect({
      provider: detectedProv,
      endpoint: defs.endpoint,
      apiKey: rawKey,
      model: defs.defaultModel,
    });

    const chosenModel = scanRes.defaultModel || defs.defaultModel;
    const created: SavedApiKeyProfile = {
      id: `key-${detectedProv}-${Date.now().toString(36)}`,
      label: quickLabel.trim() || `${defs.label} #${vault.profiles.length + 1}`,
      provider: (scanRes.detectedProvider as LLMProviderId) || detectedProv,
      endpoint: scanRes.endpoint || defs.endpoint,
      apiKey: rawKey,
      selectedModel: chosenModel,
      availableModels: scanRes.models,
      lastPingMs: scanRes.latencyMs,
      enabled: true,
    };

    const updated = writeKeyVault([...vault.profiles, created], created.id, vault.autoFailoverKeys);
    setQuickAdding(false);
    setVault(updated);
    setQuickKey('');
    setQuickLabel('');
    setShowQuickAdd(false);
    setFeedback(
      scanRes.success
        ? `کلید «${created.label}» با ${scanRes.models.length.toLocaleString('fa-IR')} مدل اضافه و فعال شد!`
        : `کلید ذخیره شد (${scanRes.error || 'مدل پیش‌فرض تنظیم شد'})`,
    );
  };

  const shortModelName = (m?: string) => {
    if (!m) return 'بدون مدل';
    const parts = m.split('/');
    const tail = parts[parts.length - 1];
    return tail.length > 22 ? `${tail.slice(0, 20)}…` : tail;
  };

  const modelOptionsForActive: string[] = activeProfile
    ? Array.from(
        new Set([
          activeProfile.selectedModel,
          ...(activeProfile.availableModels?.map((m) => m.id) || []),
          ...(PROVIDER_DEFAULTS_MAP[activeProfile.provider]?.quickModels || []),
        ]),
      )
    : [];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="کلید API و مدل هوش مصنوعی"
        aria-expanded={open}
        className={`flex items-center justify-center gap-2 rounded-lg border text-[11.5px] font-medium transition-colors ${
          compact ? 'h-9 w-9 shrink-0' : 'h-8 px-2.5'
        } ${
          activeProfile
            ? 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
        }`}
        title="تعویض آنی کلید API و مدل هوش مصنوعی در هر لحظه"
      >
        <KeyRound className={`w-3.5 h-3.5 shrink-0 ${activeProfile ? 'text-emerald-500' : 'text-amber-500'}`} />
        {compact ? (
          <span
            aria-hidden
            className={`h-1.5 w-1.5 rounded-full ${activeProfile ? 'bg-emerald-500' : 'bg-amber-500'}`}
          />
        ) : activeProfile ? (
          <>
            <span className="max-w-[88px] truncate font-semibold text-emerald-700 dark:text-emerald-400">
              {activeProfile.label}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="font-mono text-[11px] text-[var(--text-secondary)] max-w-[125px] truncate" dir="ltr">
              {shortModelName(activeProfile.selectedModel)}
            </span>
          </>
        ) : (
          <span>افزودن کلید API</span>
        )}
        {!compact && (
          <ChevronDown className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
        )}
      </button>

      {open && (
        <div
          dir="rtl"
          data-testid="model-switcher-panel"
          className="fixed inset-x-3 bottom-3 max-h-[72vh] lg:absolute lg:inset-x-auto lg:bottom-auto lg:right-0 lg:left-auto lg:top-full lg:mt-2 lg:w-[420px] lg:max-w-[calc(100vw-1.5rem)] lg:max-h-[calc(100vh-7rem)] overflow-y-auto kl-scroll bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-2xl shadow-[var(--shadow-dialog)] z-[75] overflow-x-hidden"
        >
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-500" />
              <span className="text-[12.5px] font-bold text-[var(--text-primary)]">سوئیچر زنده کلید و مدل</span>
            </div>
            <div className="flex items-center gap-2">
              {enabledCount > 1 && vault.autoFailoverKeys && (
                <span className="inline-flex items-center gap-1 text-[10.5px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 rounded-full px-2 py-0.5 font-medium">
                  <ShieldCheck className="w-3 h-3" /> چرخش خودکار
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenFullSettings();
                }}
                className="kl-btn kl-btn--subtle !h-7 !px-2 !text-[11px]"
              >
                <Settings className="w-3 h-3" /> مدیریت کامل
              </button>
            </div>
          </div>

          {feedback && (
            <div className="px-4 py-2 bg-emerald-500/10 border-b border-[var(--border-hairline)] text-[11.5px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto kl-scroll">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  ۱. کلیدهای ذخیره‌شده ({vault.profiles.length.toLocaleString('fa-IR')})
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickAdd((v) => !v)}
                  className="text-[11.5px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> کلید جدید فوری
                </button>
              </div>

              {showQuickAdd && (
                <form
                  onSubmit={handleQuickAddSubmit}
                  className="mb-3 p-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5"
                >
                  <input
                    type="text"
                    value={quickLabel}
                    onChange={(e) => setQuickLabel(e.target.value)}
                    placeholder="نام دلخواه (مثلاً Gemini اصلی، Groq سریع...)"
                    className="kl-input !h-8 text-xs"
                  />
                  <div className="relative">
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={quickKey}
                      onChange={(e) => setQuickKey(e.target.value)}
                      placeholder="چسباندن کلید API (AIza... / gsk_... / sk-or-...)"
                      dir="ltr"
                      className="kl-input !h-8 pr-16 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={(e) =>
                        pasteFromClipboard(
                          (e.currentTarget.previousElementSibling as HTMLInputElement) ||
                            (document.activeElement as HTMLInputElement),
                        )
                      }
                      className="absolute right-1.5 top-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 bg-[var(--surface-card)] border border-[var(--border-hairline)]"
                    >
                      پِست
                    </button>
                  </div>
                  {quickKey.trim() && (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      سرویس تشخیص داده‌شده:{' '}
                      <strong className="text-emerald-600 dark:text-emerald-400">
                        {detectProviderClient('', undefined, quickKey.trim())}
                      </strong>
                    </div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowQuickAdd(false)}
                      className="kl-btn kl-btn--ghost !h-7 !px-2.5 !text-[11px]"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      disabled={!quickKey.trim() || quickAdding}
                      className="kl-btn kl-btn--mint !h-7 !px-2.5 !text-[11px]"
                    >
                      {quickAdding ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                      ذخیره و فعال‌سازی
                    </button>
                  </div>
                </form>
              )}

              {vault.profiles.length === 0 ? (
                <div className="p-4 text-center rounded-xl bg-[var(--surface-subtle)]/50 border border-dashed border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                  هنوز کلیدی ثبت نشده است. روی «کلید جدید فوری» بزنید تا کلید خود را ذخیره کنید.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {vault.profiles.map((k: SavedApiKeyProfile) => {
                    const isSelected = activeProfile?.id === k.id;
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => handleSelectProfile(k.id)}
                        className={`w-full text-right px-3 py-2.5 rounded-xl border transition-all flex items-center justify-between ${
                          isSelected
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-[var(--text-primary)]'
                            : 'bg-[var(--surface-card)] border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold truncate text-[var(--text-primary)]">{k.label}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                              {k.provider}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5" dir="ltr">
                            {k.selectedModel}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 mr-2">
                          <span className="text-[10.5px] font-mono text-[var(--text-muted)] tabular-nums" dir="ltr">
                            {k.apiKey && k.apiKey !== 'no-key' && k.apiKey !== 'ollama' ? `…${k.apiKey.slice(-4)}` : 'keyless'}
                          </span>
                          {isSelected && <Check className="w-4 h-4 text-emerald-500" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {activeProfile && (
              <div className="pt-3 border-t border-[var(--border-hairline)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                    ۲. تغییر آنی مدل روی «{activeProfile.label}»
                  </span>
                  <button
                    type="button"
                    onClick={handleScanModelsForActive}
                    disabled={scanningId === activeProfile.id}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${scanningId === activeProfile.id ? 'animate-spin' : ''}`} />
                    بروزرسانی لیست مدل‌ها
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto kl-scroll pr-0.5" dir="ltr">
                  {modelOptionsForActive.map((m: string) => {
                    const active = m === activeProfile.selectedModel;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleSelectModel(m)}
                        className={`px-3 py-1.5 rounded-lg text-left font-mono text-xs flex items-center justify-between border transition-colors ${
                          active
                            ? 'bg-indigo-500/12 border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-semibold'
                            : 'bg-[var(--surface-subtle)]/50 border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="truncate">{m}</span>
                        {active && <Check className="w-3.5 h-3.5 text-indigo-500 shrink-0 ml-2" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
