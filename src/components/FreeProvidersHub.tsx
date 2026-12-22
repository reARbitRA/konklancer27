import React, { useState } from 'react';
import { Check, Copy, Cpu, ExternalLink, Globe, Sparkles } from 'lucide-react';
import { FREE_API_PROVIDERS, FREE_GPU_LAUNCHERS } from '../services/freeProvidersCatalog';

export const FreeProvidersHub: React.FC = () => {
  const [tab, setTab] = useState<'apis' | 'gpus'>('apis');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeGpuId, setActiveGpuId] = useState(FREE_GPU_LAUNCHERS[0].id);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const activeGpu = FREE_GPU_LAUNCHERS.find((g) => g.id === activeGpuId) || FREE_GPU_LAUNCHERS[0];

  return (
    <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-500" />
          <span className="text-[13px] font-bold text-[var(--text-primary)]">
            مرکز پروایدرهای رایگان و GPUهای آماده اجرا
          </span>
        </div>

        <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-app)] p-0.5 text-[11.5px] font-semibold">
          <button
            type="button"
            onClick={() => setTab('apis')}
            className={`px-3 py-1 rounded-md flex items-center gap-1 transition-colors ${
              tab === 'apis' ? 'bg-indigo-600 text-white' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" /> APIهای رایگان ({FREE_API_PROVIDERS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('gpus')}
            className={`px-3 py-1 rounded-md flex items-center gap-1 transition-colors ${
              tab === 'gpus' ? 'bg-indigo-600 text-white' : 'text-[var(--text-secondary)]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" /> Kaggle / Colab / Lightning / HF
          </button>
        </div>
      </div>

      {tab === 'apis' ? (
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto">
          {FREE_API_PROVIDERS.map((p) => {
            const snippet = `Base URL: ${p.endpoint}\nModel: ${p.defaultModel}`;
            return (
              <div
                key={p.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-app)] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-bold text-[var(--text-primary)]">{p.name}</span>
                  {p.noCardRequired && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600">
                      بدون کارت
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-indigo-600 font-semibold">{p.freeQuotaFa}</div>
                <div dir="ltr" className="text-[10.5px] font-mono text-[var(--text-secondary)] truncate">
                  {p.endpoint}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">{p.notesFa}</div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => copyText(p.id, snippet)}
                    className="kl-btn kl-btn--subtle kl-btn--sm"
                  >
                    {copiedId === p.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === p.id ? 'کپی شد' : 'کپی تنظیمات'}</span>
                  </button>
                  <a
                    href={p.signupUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="kl-btn kl-btn--subtle kl-btn--sm"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> دریافت کلید
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {FREE_GPU_LAUNCHERS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setActiveGpuId(g.id)}
                className={`px-3 py-1.5 rounded-lg text-[11.5px] font-semibold border transition-colors ${
                  activeGpuId === g.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-[var(--surface-app)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-app)] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[13px] font-bold text-[var(--text-primary)]">{activeGpu.name}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {activeGpu.vram} · {activeGpu.quotaFa} · مدل پیشنهادی:{' '}
                  <span className="font-mono text-indigo-600">{activeGpu.recommendedModel}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(activeGpu.id, activeGpu.script)}
                  className="kl-btn kl-btn--primary kl-btn--sm"
                >
                  {copiedId === activeGpu.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === activeGpu.id ? 'کپی شد' : 'کپی اسکریپت آماده'}</span>
                </button>
                <a
                  href={activeGpu.launchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="kl-btn kl-btn--subtle kl-btn--sm"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> باز کردن پلتفرم
                </a>
              </div>
            </div>

            <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-[var(--text-secondary)]">
              {activeGpu.stepsFa.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ol>

            <pre
              dir="ltr"
              className="rounded-lg bg-[#0b1020] text-slate-200 p-3 text-[11px] font-mono overflow-x-auto max-h-[260px]"
            >
              {activeGpu.script}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
