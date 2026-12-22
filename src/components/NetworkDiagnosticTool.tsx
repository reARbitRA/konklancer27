import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Play,
  Plus,
  Server,
  ShieldAlert,
  Wifi,
  Zap,
  XCircle,
  SkipForward,
} from 'lucide-react';
import { LLMProviderId, SavedApiKeyProfile } from '../types';
import { PROVIDER_DEFAULTS_MAP } from '../utils/customLLMClient';
import {
  ClientDiagnosticReport,
  DiscoveredClientModel,
  detectProviderClient,
  isStandaloneClientMode,
  runClientEndpointDiagnostic,
} from '../services/browserLLM';
import { apiFetch } from '../utils/apiFetch';
import { safeCopyText } from '../utils/safeClipboard';

export interface DiagnosticTargetSeed {
  label?: string;
  provider?: LLMProviderId;
  endpoint?: string;
  apiKey?: string;
  model?: string;
}

interface NetworkDiagnosticToolProps {
  profiles: SavedApiKeyProfile[];
  activeProfileId: string;
  initialTarget?: DiagnosticTargetSeed | null;
  onSaveEndpointToVault: (profile: {
    label?: string;
    provider: LLMProviderId;
    endpoint: string;
    apiKey: string;
    selectedModel: string;
    availableModels: DiscoveredClientModel[];
    lastPingMs?: number;
  }) => void;
}

type TransportMode = 'dual' | 'browser' | 'server';

const PRESET_LIST: Array<{ id: LLMProviderId; label: string; endpoint: string; model: string }> = [
  { id: 'arena', label: 'Arena.ai', endpoint: 'https://api.arena.ai/v1', model: 'arena-auto' },
  { id: 'openrouter', label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1', model: 'openrouter/free' },
  { id: 'groq', label: 'Groq', endpoint: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  { id: 'gemini', label: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-4-hydrogen' },
  { id: 'custom', label: 'DeepSeek', endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'openai', label: 'OpenAI', endpoint: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'ollama', label: 'Ollama (لوکال)', endpoint: 'http://localhost:11434/v1', model: 'llama3.2' },
];

function redactKey(key: string): string {
  const clean = key.trim();
  if (!clean) return '(none)';
  if (clean.length <= 8) return '***';
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

export const NetworkDiagnosticTool: React.FC<NetworkDiagnosticToolProps> = ({
  profiles,
  activeProfileId,
  initialTarget,
  onSaveEndpointToVault,
}) => {
  const defaultProfile = profiles.find((p) => p.id === activeProfileId) || profiles[0] || null;
  const standalone = isStandaloneClientMode();

  const [selectedProfileId, setSelectedProfileId] = useState<string>(defaultProfile?.id || '');
  const [provider, setProvider] = useState<string>(initialTarget?.provider || defaultProfile?.provider || 'custom');
  const [endpoint, setEndpoint] = useState<string>(
    initialTarget?.endpoint || defaultProfile?.endpoint || 'https://api.deepseek.com/v1',
  );
  const [apiKey, setApiKey] = useState<string>(initialTarget?.apiKey || defaultProfile?.apiKey || '');
  const [model, setModel] = useState<string>(initialTarget?.model || defaultProfile?.selectedModel || '');
  const [showKey, setShowKey] = useState(false);

  const [transport, setTransport] = useState<TransportMode>(standalone ? 'browser' : 'dual');
  const [runChatTest, setRunChatTest] = useState(true);
  const [runJsonTest, setRunJsonTest] = useState(true);

  const [isRunning, setIsRunning] = useState(false);
  const [browserReport, setBrowserReport] = useState<ClientDiagnosticReport | null>(null);
  const [serverReport, setServerReport] = useState<ClientDiagnosticReport | null>(null);

  const [checkingRelay, setCheckingRelay] = useState(false);
  const [relayInfo, setRelayInfo] = useState<{
    serverAiConfigured?: boolean;
    serverAiProvider?: string | null;
    serverAiModel?: string | null;
    relayOk?: boolean;
    supabaseDeployed?: boolean;
    error?: string;
  } | null>(null);

  const [copiedReport, setCopiedReport] = useState(false);
  const [savedToVaultFlash, setSavedToVaultFlash] = useState(false);

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.endpoint !== undefined) setEndpoint(initialTarget.endpoint);
    if (initialTarget.apiKey !== undefined) setApiKey(initialTarget.apiKey);
    if (initialTarget.model !== undefined) setModel(initialTarget.model);
    if (initialTarget.provider !== undefined) setProvider(initialTarget.provider);
    setBrowserReport(null);
    setServerReport(null);
  }, [initialTarget]);

  const handleLoadProfile = (profileId: string) => {
    setSelectedProfileId(profileId);
    const p = profiles.find((item) => item.id === profileId);
    if (!p) return;
    setProvider(p.provider);
    setEndpoint(p.endpoint);
    setApiKey(p.apiKey);
    setModel(p.selectedModel);
    setBrowserReport(null);
    setServerReport(null);
  };

  const handleApplyPreset = (preset: (typeof PRESET_LIST)[number]) => {
    setSelectedProfileId('');
    setProvider(preset.id);
    setEndpoint(preset.endpoint);
    setModel(preset.model);
    setBrowserReport(null);
    setServerReport(null);
  };

  const handleRunDiagnostics = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!endpoint.trim() || isRunning) return;

    setIsRunning(true);
    setBrowserReport(null);
    setServerReport(null);

    const effectiveProvider =
      provider === 'auto' ? detectProviderClient(endpoint, undefined, apiKey) : provider;

    try {
      if (transport === 'browser' || transport === 'dual') {
        const directRes = await runClientEndpointDiagnostic({
          endpoint: endpoint.trim(),
          apiKey: apiKey.trim(),
          model: model.trim() || undefined,
          provider: effectiveProvider,
          runChatTest,
          runJsonTest,
        });
        setBrowserReport(directRes);
        if (!model.trim() && directRes.resolvedModel) {
          setModel(directRes.resolvedModel);
        }
      }

      if ((transport === 'server' || transport === 'dual') && !standalone) {
        try {
          const res = await apiFetch('/api/llm/diagnose', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              endpoint: endpoint.trim(),
              apiKey: apiKey.trim(),
              model: model.trim() || undefined,
              provider: effectiveProvider,
              runChatTest,
              runJsonTest,
            }),
          });
          const rawData = (await res.json().catch(() => ({}))) as Partial<ClientDiagnosticReport> & { error?: string };
          const data: ClientDiagnosticReport = {
            ok: Boolean(rawData.ok),
            transport: 'server_relay',
            detectedProvider: rawData.detectedProvider || effectiveProvider,
            resolvedEndpoint: rawData.resolvedEndpoint || endpoint.trim(),
            resolvedModel: rawData.resolvedModel || model.trim(),
            totalLatencyMs: typeof rawData.totalLatencyMs === 'number' ? rawData.totalLatencyMs : 0,
            discoveredModelsCount: typeof rawData.discoveredModelsCount === 'number' ? rawData.discoveredModelsCount : 0,
            freeModelsCount: typeof rawData.freeModelsCount === 'number' ? rawData.freeModelsCount : 0,
            sampleModels: Array.isArray(rawData.sampleModels) ? rawData.sampleModels : [],
            replyPreview: rawData.replyPreview,
            resolvedIps: Array.isArray(rawData.resolvedIps) ? rawData.resolvedIps : undefined,
            ssrfBlocked: rawData.ssrfBlocked,
            diagnosisCode: rawData.diagnosisCode || (rawData.ok ? 'HEALTHY' : 'NETWORK_ERROR'),
            diagnosisSummary: rawData.diagnosisSummary || rawData.error || `پاسخ HTTP ${res.status} از سرور دریافت شد.`,
            remediation: Array.isArray(rawData.remediation) ? rawData.remediation : [],
            steps: Array.isArray(rawData.steps) ? rawData.steps : [],
          };
          setServerReport(data);
          if (!model.trim() && data.resolvedModel) {
            setModel(data.resolvedModel);
          }
        } catch (err: any) {
          setServerReport({
            ok: false,
            transport: 'server_relay',
            detectedProvider: effectiveProvider,
            resolvedEndpoint: endpoint.trim(),
            resolvedModel: model.trim(),
            totalLatencyMs: 0,
            discoveredModelsCount: 0,
            freeModelsCount: 0,
            sampleModels: [],
            diagnosisCode: 'NETWORK_ERROR',
            diagnosisSummary: `ارتباط با سرور اپلیکیشن برای تست رله برقرار نشد: ${err?.message || err}`,
            remediation: ['در حالت بدون سرور، تست را روی «اتصال مستقیم مرورگر» قرار دهید.'],
            steps: [],
          });
        }
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleCheckRelayHealth = async () => {
    if (checkingRelay || standalone) return;
    setCheckingRelay(true);
    try {
      const [statusRes, relayRes] = await Promise.all([
        apiFetch('/api/ai/status').then((r) => (r.ok ? r.json() : null)).catch(() => null),
        apiFetch('/api/llm/relay-health').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      setRelayInfo({
        serverAiConfigured: Boolean(statusRes?.serverAiConfigured),
        serverAiProvider: statusRes?.provider || null,
        serverAiModel: statusRes?.model || null,
        relayOk: Boolean(relayRes?.success),
        supabaseDeployed: Boolean(relayRes?.relay?.supabaseRelay?.probe?.deployed),
      });
    } catch (err: any) {
      setRelayInfo({ error: err?.message || 'بررسی رله سرور ناموفق بود' });
    } finally {
      setCheckingRelay(false);
    }
  };

  const primaryReport = serverReport?.ok ? serverReport : browserReport || serverReport;
  const discoveredModels: DiscoveredClientModel[] =
    (browserReport?.sampleModels?.length ? browserReport.sampleModels : serverReport?.sampleModels) || [];

  const handleSaveToVault = () => {
    const resolvedProv = ((primaryReport?.detectedProvider ||
      detectProviderClient(endpoint, provider === 'auto' ? undefined : provider, apiKey)) as LLMProviderId) || 'custom';
    const validProviders: LLMProviderId[] = ['arena', 'openrouter', 'gemini', 'groq', 'openai', 'ollama', 'custom'];
    const safeProv: LLMProviderId = validProviders.includes(resolvedProv) ? resolvedProv : 'custom';
    const defs = PROVIDER_DEFAULTS_MAP[safeProv] || PROVIDER_DEFAULTS_MAP.custom;
    const isOvhKeyless = endpoint.toLowerCase().includes('oai.endpoints.kepler.ai.cloud.ovh.net');

    onSaveEndpointToVault({
      label: initialTarget?.label || `${defs.label} (تاییدشده)`,
      provider: safeProv,
      endpoint: primaryReport?.resolvedEndpoint || endpoint.trim() || defs.endpoint,
      apiKey: apiKey.trim() || (safeProv === 'ollama' ? 'ollama' : isOvhKeyless ? 'no-key' : ''),
      selectedModel: model.trim() || primaryReport?.resolvedModel || defs.defaultModel,
      availableModels: discoveredModels,
      lastPingMs: primaryReport?.totalLatencyMs,
    });
    setSavedToVaultFlash(true);
    setTimeout(() => setSavedToVaultFlash(false), 2500);
  };

  const handleCopySanitizedReport = async () => {
    const payload = {
      timestamp: new Date().toISOString(),
      endpoint: endpoint.trim(),
      provider,
      model: model.trim(),
      apiKeyPreview: redactKey(apiKey),
      browserDirect: browserReport,
      serverRelay: serverReport,
      relayHealth: relayInfo,
    };
    const ok = await safeCopyText(JSON.stringify(payload, null, 2));
    if (ok) {
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2000);
    }
  };

  const renderReportCard = (title: string, report: ClientDiagnosticReport, icon: React.ReactNode) => {
    return (
      <div
        data-testid={`diagnostic-report-${report.transport}`}
        className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-hidden shadow-xs"
      >
        <div
          className={`px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 ${
            report.ok
              ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-500/10 text-red-800 dark:text-red-200'
          }`}
        >
          <span className="flex items-center gap-2 text-xs font-bold">
            {icon}
            {title}
          </span>
          <div className="flex items-center gap-2 text-[11px] font-mono font-semibold">
            <span className="px-2 py-0.5 rounded-md bg-[var(--surface-card)] border border-[var(--border-hairline)] text-[var(--text-primary)]">
              {report.diagnosisCode}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[var(--surface-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] tabular-nums">
              {report.totalLatencyMs.toLocaleString('fa-IR')} ms
            </span>
          </div>
        </div>

        <div className="p-4 space-y-3.5">
          <div className="text-xs font-semibold text-[var(--text-primary)] leading-5">{report.diagnosisSummary}</div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
            <div className="p-2.5 rounded-lg bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
              <div className="text-[10px] text-[var(--text-muted)]">پروتکل شناسایی‌شده</div>
              <div className="font-mono font-semibold text-[var(--text-primary)] mt-0.5" dir="ltr">
                {report.detectedProvider}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
              <div className="text-[10px] text-[var(--text-muted)]">مدل تست‌شده</div>
              <div className="font-mono font-semibold text-[var(--text-primary)] mt-0.5 truncate" dir="ltr" title={report.resolvedModel}>
                {report.resolvedModel || '—'}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
              <div className="text-[10px] text-[var(--text-muted)]">مدل‌های کشف‌شده</div>
              <div className="font-mono font-semibold text-[var(--text-primary)] mt-0.5 tabular-nums">
                {report.discoveredModelsCount.toLocaleString('fa-IR')} ({report.freeModelsCount.toLocaleString('fa-IR')} رایگان)
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
              <div className="text-[10px] text-[var(--text-muted)]">IP مقصد / مسیر</div>
              <div className="font-mono font-semibold text-[var(--text-primary)] mt-0.5 truncate" dir="ltr">
                {report.resolvedIps?.length ? report.resolvedIps[0] : report.transport}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            {report.steps.map((step) => {
              const badgeCls =
                step.status === 'pass'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                  : step.status === 'warn'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25'
                    : step.status === 'fail'
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/25'
                      : 'bg-slate-500/10 text-[var(--text-muted)] border-[var(--border-hairline)]';
              const StepIcon =
                step.status === 'pass'
                  ? CheckCircle2
                  : step.status === 'warn'
                    ? AlertTriangle
                    : step.status === 'fail'
                      ? XCircle
                      : SkipForward;

              return (
                <div
                  key={step.id}
                  className="p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span className={`px-1.5 py-0.5 rounded-md border flex items-center gap-1 text-[10px] font-semibold shrink-0 ${badgeCls}`}>
                      <StepIcon className="w-3 h-3" />
                      {step.status.toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">{step.title}</div>
                      <div className="text-[11.5px] text-[var(--text-secondary)] break-words">{step.summary}</div>
                      {step.detail && (
                        <div className="mt-1 text-[10.5px] font-mono text-[var(--text-muted)] break-all" dir="ltr">
                          {step.detail}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10.5px] tabular-nums" dir="ltr">
                    {step.httpStatus !== undefined && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)]">
                        HTTP {step.httpStatus}
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)]">
                      {step.latencyMs}ms
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {report.remediation && report.remediation.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-1">
              <div className="text-[11.5px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-500" /> پیشنهاد رفع خطا:
              </div>
              <ul className="list-disc pr-5 text-[11px] text-amber-900/90 dark:text-amber-200/90 space-y-0.5">
                {report.remediation.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4" data-testid="network-diagnostic-tool">
      {/* Intro Banner */}
      <div className="p-4 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-indigo-500" />
            آزمایشگاه تشخیص شبکه و تست Endpoint های سفارشی LLM
          </div>
          <p className="text-[11.5px] text-[var(--text-muted)]">
            بررسی کامل دسترسی‌پذیری شبکه، CORS، احراز هویت، کشف مدل‌ها، تاخیر (Latency)، استنتاج زنده و سازگاری JSON.
          </p>
        </div>

        {!standalone && (
          <button
            type="button"
            onClick={handleCheckRelayHealth}
            disabled={checkingRelay}
            className="kl-btn kl-btn--subtle kl-btn--sm"
          >
            {checkingRelay ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Server className="w-3.5 h-3.5" />}
            <span>وضعیت سرور و رله</span>
          </button>
        )}
      </div>

      {relayInfo && (
        <div className="p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[11.5px] flex flex-wrap items-center gap-2">
          {relayInfo.error ? (
            <span className="text-red-600 dark:text-red-400 font-semibold">{relayInfo.error}</span>
          ) : (
            <>
              <span
                className={`px-2 py-0.5 rounded-md border font-semibold ${
                  relayInfo.serverAiConfigured ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
                }`}
              >
                AI سرور: {relayInfo.serverAiConfigured ? `فعال (${relayInfo.serverAiProvider})` : 'تنظیم‌نشده'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border font-semibold ${
                  relayInfo.relayOk ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' : 'bg-slate-500/10 border-[var(--border-hairline)]'
                }`}
              >
                رله سرور: {relayInfo.relayOk ? 'آنلاین' : 'نامشخص'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border font-semibold ${
                  relayInfo.supabaseDeployed ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' : 'bg-slate-500/10 border-[var(--border-hairline)]'
                }`}
              >
                Edge Relay: {relayInfo.supabaseDeployed ? 'مستقر' : 'غیرفعال'}
              </span>
            </>
          )}
        </div>
      )}

      {/* Target Input Form */}
      <form onSubmit={handleRunDiagnostics} className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
          <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">پیش‌تنظیم سریع یا انتخاب از گاوصندوق:</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {profiles.length > 0 && (
              <select
                aria-label="بارگذاری از پروفایل گاوصندوق"
                value={selectedProfileId}
                onChange={(e) => handleLoadProfile(e.target.value)}
                className="kl-select !h-7 !w-auto text-[11px]"
              >
                <option value="">انتخاب پروفایل ذخیره‌شده...</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.provider})
                  </option>
                ))}
              </select>
            )}
            {PRESET_LIST.map((preset) => (
              <button
                key={preset.id + preset.label}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="kl-btn kl-btn--ghost !h-7 !px-2 !text-[10.5px]"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-indigo-500" /> آدرس Base URL اندپوینت
            </label>
            <input
              type="text"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://api.deepseek.com/v1 یا http://localhost:11434/v1"
              dir="ltr"
              required
              aria-label="آدرس Endpoint"
              className="kl-input font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1">پروتکل ارائه‌دهنده</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              aria-label="پروتکل ارائه‌دهنده"
              className="kl-select text-xs"
            >
              <option value="auto">تشخیص خودکار از URL و کلید</option>
              <option value="arena">Arena.ai API</option>
              <option value="custom">OpenAI-Compatible (Custom / DeepSeek / Together / vLLM)</option>
              <option value="openrouter">OpenRouter</option>
              <option value="groq">Groq Cloud</option>
              <option value="gemini">Google Gemini Native</option>
              <option value="openai">OpenAI Official</option>
              <option value="ollama">Ollama Local</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1">کلید API (برای Ollama اختیاری)</label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-... / AIza... / gsk_..."
                dir="ltr"
                autoComplete="off"
                aria-label="کلید API جهت تست"
                className="kl-input font-mono text-xs pl-9"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'مخفی کردن کلید' : 'نمایش کلید'}
                className="absolute left-2.5 top-2 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1">شناسه مدل هدف (خالی = انتخاب خودکار)</label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="مثال: deepseek-chat یا gemini-4-hydrogen"
              dir="ltr"
              aria-label="شناسه مدل جهت تست"
              className="kl-input font-mono text-xs"
            />
          </div>
        </div>

        {/* Transport selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {!standalone && (
              <button
                type="button"
                onClick={() => setTransport('dual')}
                className={`kl-btn !h-7 !px-2.5 !text-[11px] ${
                  transport === 'dual' ? 'kl-btn--primary' : 'kl-btn--subtle'
                }`}
              >
                <Zap className="w-3 h-3" /> تست دوگانه (مرورگر + سرور)
              </button>
            )}
            <button
              type="button"
              onClick={() => setTransport('browser')}
              className={`kl-btn !h-7 !px-2.5 !text-[11px] ${
                transport === 'browser' ? 'kl-btn--primary' : 'kl-btn--subtle'
              }`}
            >
              <Wifi className="w-3 h-3" /> اتصال مستقیم مرورگر
            </button>
            {!standalone && (
              <button
                type="button"
                onClick={() => setTransport('server')}
                className={`kl-btn !h-7 !px-2.5 !text-[11px] ${
                  transport === 'server' ? 'kl-btn--primary' : 'kl-btn--subtle'
                }`}
              >
                <Server className="w-3 h-3" /> از مسیر رله سرور
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11.5px] font-medium text-[var(--text-secondary)]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={runChatTest}
                onChange={(e) => setRunChatTest(e.target.checked)}
                className="accent-indigo-600"
              />
              تست استنتاج زنده
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={runJsonTest}
                disabled={!runChatTest}
                onChange={(e) => setRunJsonTest(e.target.checked)}
                className="accent-indigo-600"
              />
              تست JSON Mode
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={!endpoint.trim() || isRunning}
          className="w-full kl-btn kl-btn--primary gap-2"
        >
          {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          <span>{isRunning ? 'در حال اجرای مراحل تشخیص شبکه...' : 'شروع تشخیص کامل شبکه و Endpoint'}</span>
        </button>
      </form>

      {/* Dual path insight */}
      {browserReport && serverReport && !browserReport.ok && serverReport.ok && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          <div>
            <div>تشخیص کلیدی: Endpoint از سمت سرور کاملاً در دسترس است اما مرورگر مستقیم مسدود شده (احتمالاً محدودیت CORS یا شبکه کاربر).</div>
            <div className="text-[11px] font-normal mt-0.5 text-amber-800 dark:text-amber-300">
              در محیط وب، می‌توانید از مسیر رله سرور یا تنظیم CORS روی سرور مقصد استفاده کنید.
            </div>
          </div>
        </div>
      )}

      {/* Results */}
      {browserReport && renderReportCard('نتیجه مسیر مستقیم مرورگر (Browser Direct)', browserReport, <Wifi className="w-4 h-4" />)}
      {serverReport && renderReportCard('نتیجه مسیر رله سرور (Server Relay)', serverReport, <Server className="w-4 h-4" />)}

      {/* Discovered Models & Actions */}
      {(browserReport || serverReport) && (
        <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 space-y-3">
          {discoveredModels.length > 0 && (
            <div>
              <div className="text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                انتخاب مدل از لیست کشف‌شده ({discoveredModels.length} مورد):
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto kl-scroll" dir="ltr">
                {discoveredModels.slice(0, 20).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModel(m.id)}
                    className={`px-2 py-1 rounded-md border font-mono text-[10.5px] font-medium transition-colors ${
                      model === m.id
                        ? 'bg-indigo-600 text-white border-transparent'
                        : 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {m.id} {m.isFree ? '★' : ''}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={handleCopySanitizedReport}
              className="kl-btn kl-btn--subtle kl-btn--sm"
            >
              {copiedReport ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedReport ? 'گزارش کپی شد!' : 'کپی گزارش عیب‌یابی'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveToVault}
              disabled={!endpoint.trim() || (!apiKey.trim() && provider !== 'ollama' && !endpoint.toLowerCase().includes('ovh.net'))}
              className="kl-btn kl-btn--mint kl-btn--sm"
            >
              {savedToVaultFlash ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{savedToVaultFlash ? 'در گاوصندوق ذخیره و فعال شد!' : 'ذخیره Endpoint تاییدشده در گاوصندوق'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
