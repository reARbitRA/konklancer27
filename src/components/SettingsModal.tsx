import React, { useState, useEffect } from 'react';
import {
  X,
  Key,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Cpu,
  Globe,
  RefreshCw,
  Plus,
  Trash2,
  ShieldCheck,
  Zap,
  Check,
  BellRing,
  Activity,
} from 'lucide-react';
import { NetworkDiagnosticTool, DiagnosticTargetSeed } from './NetworkDiagnosticTool';
import { FreeProvidersHub } from './FreeProvidersHub';
import { notificationPermission, requestNotificationPermission } from '../utils/reminders';
import { LLMProviderId, SavedApiKeyProfile, UserSettings } from '../types';
import {
  PROVIDER_DEFAULTS_MAP,
  readKeyVault,
  writeKeyVault,
  purgeAllApiKeys,
} from '../utils/customLLMClient';
import { writeApiToken } from '../utils/apiFetch';
import {
  detectProviderClient,
  scanModelsDirect,
  testConnectionDirect,
} from '../services/browserLLM';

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

interface SettingsModalProps {
  isOpen?: boolean;
  onClose: () => void;
  settings: UserSettings;
  onSave: (newSettings: UserSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen = true,
  onClose,
  settings,
  onSave,
}) => {
  const [keys, setKeys] = useState<SavedApiKeyProfile[]>([]);
  const [activeKeyId, setActiveKeyId] = useState<string>('');
  const [autoFailover, setAutoFailover] = useState<boolean>(true);
  const [githubToken, setGithubToken] = useState<string>(settings.githubToken || '');
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(Boolean(settings.notificationsEnabled));
  const [permission, setPermission] = useState<string>(() => notificationPermission());
  const [apiToken, setApiToken] = useState<string>(settings.apiToken || '');

  const [newLabel, setNewLabel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [newBaseUrl, setNewBaseUrl] = useState('');
  const [addingKey, setAddingKey] = useState(false);

  const [scanningId, setScanningId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [customModelInput, setCustomModelInput] = useState('');
  const [savedToast, setSavedToast] = useState(false);
  const [wipedToast, setWipedToast] = useState(false);
  const [activeTab, setActiveTab] = useState<'vault' | 'diagnostics'>('vault');
  const [diagnosticSeed, setDiagnosticSeed] = useState<DiagnosticTargetSeed | null>(null);

  const handleWipeAllKeys = () => {
    if (window.confirm('آیا از امحای کامل و غیرقابل‌بازگشت کلیه کلیدهای API از روی این دستگاه مطمئن هستید؟')) {
      purgeAllApiKeys();
      setKeys([]);
      setActiveKeyId('');
      setWipedToast(true);
      setStatusMsg({
        type: 'ok',
        text: 'تمامی کلیدها با موفقیت از روی دستگاه پاکسازی شدند.',
      });
      setTimeout(() => setWipedToast(false), 3000);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const vault = readKeyVault();
    setKeys(vault.profiles);
    setActiveKeyId(vault.activeProfileId);
    setAutoFailover(vault.autoFailoverKeys);
    setGithubToken(settings.githubToken || '');
    setNotificationsEnabled(Boolean(settings.notificationsEnabled));
    setPermission(notificationPermission());
    setApiToken(settings.apiToken || '');
    setStatusMsg(null);
    setActiveTab('vault');
    setDiagnosticSeed(null);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeProfile = keys.find((k) => k.id === activeKeyId) || keys[0] || null;

  const commitVault = (nextKeys: SavedApiKeyProfile[], nextActiveId: string, nextFailover: boolean) => {
    setKeys(nextKeys);
    setActiveKeyId(nextActiveId);
    setAutoFailover(nextFailover);
    writeKeyVault(nextKeys, nextActiveId, nextFailover);
    const current = nextKeys.find((k) => k.id === nextActiveId) || nextKeys[0];
    const cleanApiToken = apiToken.trim();
    writeApiToken(cleanApiToken);
    onSave({
      ...settings,
      githubToken,
      apiToken: cleanApiToken,
      notificationsEnabled,
      apiKeyProfiles: nextKeys,
      activeProfileId: current?.id || '',
      autoFailoverKeys: nextFailover,
      customLLM: current
        ? {
            enabled: true,
            provider: current.provider,
            endpoint: current.endpoint,
            apiKey: current.apiKey,
            selectedModel: current.selectedModel,
            availableModels: current.availableModels || [],
            lastPingMs: current.lastPingMs,
          }
        : undefined,
    });
  };

  const handleAddKeyToVault = async (e: React.FormEvent) => {
    e.preventDefault();
    const isKeylessUrl = /localhost|127\.0\.0\.1|11434|oai\.endpoints\.kepler\.ai\.cloud\.ovh\.net/i.test(newBaseUrl);
    const rawKey = newApiKey.trim() || (isKeylessUrl ? (/ovh\.net/i.test(newBaseUrl) ? 'no-key' : 'ollama') : '');
    if (!rawKey) return;
    setAddingKey(true);
    setStatusMsg(null);

    const detectedProv = detectProviderClient(newBaseUrl.trim(), undefined, rawKey) as LLMProviderId;
    const defs = PROVIDER_DEFAULTS_MAP[detectedProv] || PROVIDER_DEFAULTS_MAP.openrouter;
    const endpoint = newBaseUrl.trim() || defs.endpoint;

    const scanRes = await scanModelsDirect({
      provider: detectedProv,
      endpoint,
      apiKey: rawKey,
      model: defs.defaultModel,
    });
    const chosenModel = scanRes.defaultModel || defs.defaultModel;

    const newProfile: SavedApiKeyProfile = {
      id: `key-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      label: newLabel.trim() || `${defs.label} #${keys.length + 1}`,
      apiKey: rawKey,
      endpoint,
      provider: (scanRes.detectedProvider as LLMProviderId) || detectedProv,
      selectedModel: chosenModel,
      availableModels: scanRes.models,
      lastPingMs: scanRes.latencyMs,
      enabled: true,
    };

    const nextKeys = [...keys, newProfile];
    commitVault(nextKeys, newProfile.id, autoFailover);
    setAddingKey(false);
    setNewLabel('');
    setNewApiKey('');
    setNewBaseUrl('');

    if (!scanRes.success) {
      setStatusMsg({
        type: 'err',
        text: `کلید ذخیره شد، اما اسکن اولیه مدل‌ها هشدار داد: ${scanRes.error}`,
      });
    } else {
      setStatusMsg({
        type: 'ok',
        text: `کلید «${newProfile.label}» با ${scanRes.models.length.toLocaleString('fa-IR')} مدل زنده اضافه و فعال شد.`,
      });
    }
  };

  const handleScanModels = async (profile: SavedApiKeyProfile) => {
    setScanningId(profile.id);
    setStatusMsg(null);
    const res = await scanModelsDirect({
      provider: profile.provider,
      endpoint: profile.endpoint,
      apiKey: profile.apiKey,
      model: profile.selectedModel,
    });
    setScanningId(null);
    if (!res.success) {
      setStatusMsg({ type: 'err', text: `خطا در اسکن «${profile.label}»: ${res.error}` });
      return;
    }
    const nextModel = res.models.some((m) => m.id === profile.selectedModel)
      ? profile.selectedModel
      : res.defaultModel || profile.selectedModel;
    const nextKeys = keys.map((k) =>
      k.id === profile.id
        ? {
            ...k,
            provider: (res.detectedProvider as LLMProviderId) || k.provider,
            availableModels: res.models,
            selectedModel: nextModel,
            lastPingMs: res.latencyMs,
          }
        : k,
    );
    commitVault(nextKeys, activeKeyId || profile.id, autoFailover);
    setStatusMsg({
      type: 'ok',
      text: `${res.models.length.toLocaleString('fa-IR')} مدل زنده برای «${profile.label}» به‌روزرسانی شد.`,
    });
  };

  const handlePingKey = async (profile: SavedApiKeyProfile) => {
    setTestingId(profile.id);
    setStatusMsg(null);
    try {
      const res = await testConnectionDirect({
        provider: profile.provider,
        endpoint: profile.endpoint,
        apiKey: profile.apiKey,
        model: profile.selectedModel,
      });
      setStatusMsg({
        type: 'ok',
        text: `پاسخ زنده از «${profile.label}» (${res.model}) در ${res.latencyMs.toLocaleString('fa-IR')} میلی‌ثانیه دریافت شد.`,
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'err',
        text: `تست «${profile.label}» ناموفق بود: ${err?.message || 'خطای اتصال'}`,
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleUpdateProfileField = (id: string, patch: Partial<SavedApiKeyProfile>) => {
    const nextKeys = keys.map((k) => (k.id === id ? { ...k, ...patch } : k));
    commitVault(nextKeys, activeKeyId, autoFailover);
  };

  const handleDeleteKey = (id: string) => {
    const nextKeys = keys.filter((k) => k.id !== id);
    const nextActive = id === activeKeyId ? nextKeys[0]?.id || '' : activeKeyId;
    commitVault(nextKeys, nextActive, autoFailover);
  };

  const handleAddCustomModel = () => {
    if (!activeProfile || !customModelInput.trim()) return;
    const clean = customModelInput.trim();
    const existing = activeProfile.availableModels || [];
    const mergedModels = existing.some((m) => m.id === clean)
      ? existing
      : [{ id: clean, name: clean, isFree: false }, ...existing];
    handleUpdateProfileField(activeProfile.id, {
      availableModels: mergedModels,
      selectedModel: clean,
    });
    setCustomModelInput('');
  };

  const handleLaunchDiagnosticForProfile = (profile: SavedApiKeyProfile) => {
    setDiagnosticSeed({
      label: profile.label,
      provider: profile.provider,
      endpoint: profile.endpoint,
      apiKey: profile.apiKey,
      model: profile.selectedModel,
    });
    setActiveTab('diagnostics');
  };

  const handleSaveDiagnosticEndpoint = (payload: {
    label?: string;
    provider: LLMProviderId;
    endpoint: string;
    apiKey: string;
    selectedModel: string;
    availableModels: { id: string; name: string; contextLength?: number; isFree?: boolean }[];
    lastPingMs?: number;
  }) => {
    const cleanEndpoint = payload.endpoint.trim().replace(/\/+$/, '');
    const cleanKey = payload.apiKey.trim();
    const existing = keys.find(
      (k) => k.endpoint.trim().replace(/\/+$/, '') === cleanEndpoint && k.apiKey.trim() === cleanKey,
    );

    const normalizedModels = payload.availableModels.map((m) => ({
      id: m.id,
      name: m.name,
      isFree: Boolean(m.isFree),
      ...(m.contextLength !== undefined ? { contextLength: m.contextLength } : {}),
    }));

    if (existing) {
      const nextKeys = keys.map((k) =>
        k.id === existing.id
          ? {
              ...k,
              provider: payload.provider,
              endpoint: cleanEndpoint,
              selectedModel: payload.selectedModel || k.selectedModel,
              availableModels: normalizedModels.length > 0 ? normalizedModels : k.availableModels,
              lastPingMs: payload.lastPingMs ?? k.lastPingMs,
              enabled: true,
            }
          : k,
      );
      commitVault(nextKeys, existing.id, autoFailover);
      setStatusMsg({
        type: 'ok',
        text: `پروفایل «${existing.label}» پس از عیب‌یابی با مدل ${payload.selectedModel} به‌روزرسانی و فعال شد.`,
      });
      return;
    }

    const defs = PROVIDER_DEFAULTS_MAP[payload.provider] || PROVIDER_DEFAULTS_MAP.custom;
    const newProfile: SavedApiKeyProfile = {
      id: `key-${payload.provider}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      label: payload.label?.trim() || `${defs.label} #${keys.length + 1}`,
      provider: payload.provider,
      endpoint: cleanEndpoint || defs.endpoint,
      apiKey: cleanKey,
      selectedModel: payload.selectedModel || defs.defaultModel,
      availableModels: normalizedModels,
      lastPingMs: payload.lastPingMs,
      enabled: true,
    };
    const nextKeys = [...keys, newProfile];
    commitVault(nextKeys, newProfile.id, autoFailover);
    setStatusMsg({
      type: 'ok',
      text: `Endpoint جدید «${newProfile.label}» (${newProfile.selectedModel}) در گاوصندوق ذخیره و فعال شد.`,
    });
  };

  const handleDone = () => {
    commitVault(keys, activeKeyId, autoFailover);
    setSavedToast(true);
    setTimeout(() => {
      setSavedToast(false);
      onClose();
    }, 450);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="گاوصندوق API"
    >
      <div className="w-full max-w-3xl kl-panel rounded-2xl shadow-[var(--shadow-dialog)] overflow-hidden my-4 sm:my-8 max-h-[calc(100vh-2rem)] flex flex-col">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 shrink-0 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Cpu className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[14px] font-bold text-[var(--text-primary)]">گاوصندوق چندکلیدی API</h3>
              <p className="text-[11.5px] text-[var(--text-muted)] truncate">
                Gemini · Arena · Groq · OpenRouter · DeepSeek · OpenAI — سوییچ آنی + چرخش خودکار
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="shrink-0 grid grid-cols-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vault'}
            data-testid="settings-tab-vault"
            onClick={() => setActiveTab('vault')}
            className={`px-4 py-3 text-[12px] font-semibold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'vault'
                ? 'bg-[var(--surface-card)] text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            گاوصندوق کلیدها و تنظیمات
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'diagnostics'}
            data-testid="settings-tab-diagnostics"
            onClick={() => setActiveTab('diagnostics')}
            className={`px-4 py-3 text-[12px] font-semibold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'diagnostics'
                ? 'bg-[var(--surface-card)] text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            آزمایشگاه تشخیص شبکه و Endpoint
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 kl-scroll">
          {statusMsg && (
            <div
              className={`p-3.5 rounded-xl border text-[12px] flex items-start gap-2.5 font-medium ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {activeTab === 'diagnostics' ? (
            <NetworkDiagnosticTool
              profiles={keys}
              activeProfileId={activeKeyId}
              initialTarget={diagnosticSeed}
              onSaveEndpointToVault={handleSaveDiagnosticEndpoint}
            />
          ) : (
            <>
              <section
                aria-label="هشدار امنیت و حریم خصوصی ارائه‌دهنده‌ی هوش مصنوعی"
                data-testid="direct-provider-security-notice"
                className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2"
              >
                <h4 className="text-[12px] font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-500" /> امنیت کلید و حریم خصوصی هوش مصنوعی مستقیم
                </h4>
                <ul className="text-[11.5px] leading-6 text-amber-900/90 dark:text-amber-200/90 list-disc pr-5 space-y-1">
                  <li>کلیدها به‌صورت امن در حافظه محلی همین دستگاه ذخیره می‌شوند و برای استنتاج مستقیماً به ارائه‌دهنده انتخابی ارسال می‌شوند.</li>
                  <li>درخواست‌ها هرگز به سرورهای واسط یا ناشناس فرستاده نمی‌شوند؛ شرایط نگه‌داری داده ارائه‌دهنده رسمی اعمال می‌شود.</li>
                  <li>کلیدهای محرمانه را در شبکه‌های عمومی یا دستگاه‌های اشتراکی رها نکنید؛ در صورت لزوم از دکمه «پاکسازی همه کلیدها» استفاده فرمایید.</li>
                </ul>
              </section>

              {/* Notification & Server Security Settings */}
              <section className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 space-y-3.5" data-testid="settings-notifications">
                <h4 className="text-[12.5px] font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <BellRing className="w-4 h-4 text-indigo-500" /> یادآور و امنیت API
                </h4>

                <label className="flex items-start justify-between gap-3 cursor-pointer">
                  <span>
                    <span className="block text-[12px] font-semibold text-[var(--text-primary)]">یادآور مرورگر برای پیشنهادهای بی‌نتیجه</span>
                    <span className="block text-[11.5px] text-[var(--text-muted)] leading-5 mt-0.5">
                      اگر پیشنهادی بیش از ۴ ساعت در وضعیت «ارسال‌شده» بماند، یک اعلان مرورگر دریافت می‌کنید تا نتیجه را ثبت کنید.
                      وضعیت مجوز: <b className="text-[var(--text-primary)]">{permission === 'granted' ? 'داده شده' : permission === 'denied' ? 'رد شده از طرف مرورگر' : permission === 'unsupported' ? 'مرورگر پشتیبانی نمی‌کند' : 'هنوز پرسیده نشده'}</b>
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    aria-label="فعال‌سازی یادآور مرورگر"
                    checked={notificationsEnabled}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      setNotificationsEnabled(next);
                      if (next) {
                        const result = await requestNotificationPermission();
                        setPermission(result);
                        if (result !== 'granted') {
                          setStatusMsg({ type: 'err', text: 'مرورگر اجازه اعلان نداد؛ یادآور فقط داخل برنامه نمایش داده می‌شود.' });
                        }
                      }
                      onSave({ ...settings, notificationsEnabled: next, apiToken });
                    }}
                    className="w-5 h-5 mt-1 accent-indigo-600 cursor-pointer shrink-0"
                  />
                </label>

                <div>
                  <span className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1">توکن API سرور (اختیاری)</span>
                  <input
                    type="password"
                    value={apiToken}
                    onChange={(e) => setApiToken(e.target.value)}
                    onBlur={() => onSave({ ...settings, apiToken: apiToken.trim(), notificationsEnabled })}
                    placeholder="اگر سرور دارای KONKLANCER_API_TOKEN است، اینجا وارد کنید"
                    dir="ltr"
                    autoComplete="off"
                    aria-label="توکن API سرور"
                    className="kl-input font-mono text-[12px]"
                  />
                  <span className="mt-1 block text-[11px] text-[var(--text-muted)]">
                    توکن در حافظه مرورگر نگهداری شده و با هدر <code dir="ltr" className="px-1 py-0.5 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)]">x-api-token</code> ارسال می‌شود.
                  </span>
                </div>
              </section>

              {/* Failover setting */}
              <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
                  <div>
                    <div className="text-[12.5px] font-bold text-[var(--text-primary)]">
                      چرخش خودکار بدون توقف بین کلیدها (Smart Multi-Key Failover)
                    </div>
                    <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
                      در صورت برخورد کلید فعال با محدودیت سرعت (429)، سیستم خودکار با کلید بعدی ادامه می‌دهد.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoFailover}
                  onChange={(e) => commitVault(keys, activeKeyId, e.target.checked)}
                  className="w-5 h-5 accent-indigo-600 cursor-pointer shrink-0"
                />
              </div>

              {/* Add Key Form */}
              <form onSubmit={handleAddKeyToVault} className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-[var(--border-hairline)]">
                  <div className="flex items-center gap-2 text-[12.5px] font-bold text-indigo-600 dark:text-indigo-400">
                    <Plus className="w-4 h-4" /> افزودن کلید جدید به گاوصندوق
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('diagnostics')}
                    className="kl-btn kl-btn--ghost !h-7 !px-2.5 !text-[11px]"
                  >
                    <Activity className="w-3.5 h-3.5 text-indigo-500" /> تست اتصال قبل از ذخیره
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1">نام دلخواه کلید</label>
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      placeholder="مثلاً: Gemini 4 Hydrogen / Groq سریع"
                      className="kl-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                      <Globe className="w-3 h-3 text-[var(--text-muted)]" /> Base URL سفارشی (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={newBaseUrl}
                      onChange={(e) => setNewBaseUrl(e.target.value)}
                      placeholder="خالی بگذارید تا خودکار تشخیص دهد"
                      dir="ltr"
                      className="kl-input text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={newApiKey}
                      onChange={(e) => setNewApiKey(e.target.value)}
                      placeholder="کلید API را بچسبانید (AIza... / gsk_... / sk-or-...)"
                      dir="ltr"
                      className="kl-input text-xs font-mono pr-16"
                    />
                    <button
                      type="button"
                      onClick={(e) =>
                        pasteFromClipboard(
                          (e.currentTarget.previousElementSibling as HTMLInputElement) ||
                            (document.activeElement as HTMLInputElement),
                        )
                      }
                      className="absolute right-1.5 top-1.5 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-md"
                    >
                      پِست
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={(!newApiKey.trim() && !/localhost|127\.0\.0\.1|11434|oai\.endpoints\.kepler\.ai\.cloud\.ovh\.net/i.test(newBaseUrl)) || addingKey}
                    className="kl-btn kl-btn--primary shrink-0"
                  >
                    {addingKey ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    <span>{addingKey ? 'در حال اسکن مدل‌ها...' : 'افزودن و اسکن مدل‌ها'}</span>
                  </button>
                </div>
              </form>

              {/* Saved Keys List */}
              <div>
                <h4 className="text-[12px] font-bold text-[var(--text-primary)] mb-2.5">
                  کلیدهای ذخیره‌شده در گاوصندوق ({keys.length.toLocaleString('fa-IR')} کلید)
                </h4>
                {keys.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-[var(--surface-subtle)]/50 border border-dashed border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                    هنوز هیچ کلیدی ذخیره نشده است. اولین کلید خود را در کادر بالا وارد کنید.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {keys.map((k) => {
                      const isActive = activeProfile?.id === k.id;
                      const modelList = Array.from(
                        new Set([
                          k.selectedModel,
                          ...(k.availableModels?.map((m) => m.id) || []),
                          ...(PROVIDER_DEFAULTS_MAP[k.provider]?.quickModels || []),
                        ]),
                      );
                      return (
                        <div
                          key={k.id}
                          className={`p-3.5 rounded-xl border transition-all ${
                            isActive
                              ? 'bg-emerald-500/10 border-emerald-500/30'
                              : 'bg-[var(--surface-card)] border-[var(--border-hairline)]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => commitVault(keys, k.id, autoFailover)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                                  isActive
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {isActive && <Check className="w-3.5 h-3.5" />}
                                {isActive ? 'کلید فعال اصلی' : 'انتخاب به عنوان فعال'}
                              </button>
                              <input
                                type="text"
                                value={k.label}
                                onChange={(e) => handleUpdateProfileField(k.id, { label: e.target.value })}
                                className="bg-transparent border-b border-transparent hover:border-[var(--border-strong)] focus:border-indigo-600 text-[13px] font-bold text-[var(--text-primary)] focus:outline-none px-1 py-0.5 min-w-0"
                              />
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                                {k.provider}
                              </span>
                              <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums" dir="ltr">
                                {k.apiKey.slice(0, 6)}…{k.apiKey.slice(-4)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <label className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] ml-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={k.enabled}
                                  onChange={(e) => handleUpdateProfileField(k.id, { enabled: e.target.checked })}
                                  className="accent-indigo-600"
                                />
                                چرخش خودکار
                              </label>
                              <button
                                type="button"
                                onClick={() => handlePingKey(k)}
                                disabled={testingId === k.id}
                                className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
                              >
                                {testingId === k.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-emerald-500" />}
                                تست زنده
                              </button>
                              <button
                                type="button"
                                onClick={() => handleScanModels(k)}
                                disabled={scanningId === k.id}
                                className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${scanningId === k.id ? 'animate-spin' : ''}`} />
                                اسکن مدل‌ها
                              </button>
                              <button
                                type="button"
                                onClick={() => handleLaunchDiagnosticForProfile(k)}
                                className="kl-btn kl-btn--ghost !h-7 !px-2.5 !text-[11px]"
                                title="عیب‌یابی شبکه و تاخیر"
                              >
                                <Activity className="w-3.5 h-3.5 text-indigo-500" />
                                عیب‌یابی
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteKey(k.id)}
                                className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/15 transition-colors"
                                title="حذف کلید"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center gap-2">
                            <span className="text-xs text-[var(--text-muted)] shrink-0">مدل انتخابی این کلید:</span>
                            <select
                              value={k.selectedModel}
                              onChange={(e) => handleUpdateProfileField(k.id, { selectedModel: e.target.value })}
                              dir="ltr"
                              className="flex-1 kl-select !h-8 text-xs font-mono"
                            >
                              {modelList.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {activeProfile && (
                <div className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 flex flex-col sm:flex-row gap-2 items-center">
                  <span className="text-xs text-[var(--text-secondary)] shrink-0">
                    افزودن دستی شناسه مدل سفارشی به «{activeProfile.label}»:
                  </span>
                  <input
                    type="text"
                    value={customModelInput}
                    onChange={(e) => setCustomModelInput(e.target.value)}
                    placeholder="مثلاً: gemini-4-hydrogen یا deepseek/deepseek-r1"
                    dir="ltr"
                    className="flex-1 w-full kl-input !h-8 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomModel}
                    disabled={!customModelInput.trim()}
                    className="kl-btn kl-btn--subtle !h-8 !px-3 !text-[11.5px] shrink-0"
                  >
                    ثبت مدل
                  </button>
                </div>
              )}

              <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-2">
                <label className="block text-xs font-bold text-[var(--text-primary)]">
                  توکن GitHub جهت انتشار مخزن تحویلی (اختیاری - ذخیره امن در نشست فعلی)
                </label>
                <div className="relative">
                  <input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={githubToken}
                    onChange={(e) => setGithubToken(e.target.value)}
                    placeholder="ghp_... یا github_pat_..."
                    dir="ltr"
                    className="kl-input text-xs font-mono pr-16"
                  />
                  <button
                    type="button"
                    onClick={(e) =>
                      pasteFromClipboard(
                        (e.currentTarget.previousElementSibling as HTMLInputElement) ||
                          (document.activeElement as HTMLInputElement),
                      )
                    }
                    className="absolute right-1.5 top-1.5 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-md"
                  >
                    پِست
                  </button>
                </div>
              </div>

              {/* Permanent Safe Storage Guarantees */}
              <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>ذخیره‌سازی دائمی و خودکار کلیدها (Permanent Safe Storage)</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleWipeAllKeys}
                    className="kl-btn kl-btn--danger !h-7 !px-2.5 !text-[10.5px]"
                    title="پاکسازی دستی تمامی کلیدها از حافظه این دستگاه"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{wipedToast ? 'پاک شد!' : 'پاکسازی همه کلیدها'}</span>
                  </button>
                </div>

                <p className="text-[11.5px] leading-6 text-[var(--text-secondary)]">
                  تمامی کلیدهای اضافه‌شده به‌صورت ماندگار در حافظه بومی دستگاه و مرورگر ذخیره می‌شوند و با بستن مرورگر یا ری‌استارت تبلت حذف نخواهند شد.
                </p>
              </div>
            </>
          )}

          <FreeProvidersHub />

          <div className="pt-3 flex justify-end gap-3 border-t border-[var(--border-hairline)]">
            <button type="button" onClick={handleDone} className="kl-btn kl-btn--primary gap-2">
              {savedToast ? (
                <>
                  <CheckCircle2 className="w-4 h-4" /> ذخیره و اعمال شد!
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" /> تایید و بازگشت به محیط کار
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
