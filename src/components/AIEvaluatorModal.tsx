import React, { useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Layers,
  Coins,
  X,
  ArrowLeft,
  Flame,
  FileText,
  Code2,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { FreelanceJob, AIAnalysis } from '../types';
import { analyzeJobDirect } from '../services/browserLLM';
import { BrutalModal } from './brutalist/Modal';

interface AIEvaluatorModalProps {
  job: FreelanceJob | null;
  onClose: () => void;
  onProceedToProposal: (job: FreelanceJob) => void;
  onProceedToCoding: (job: FreelanceJob) => void;
  onUpdateAnalysis: (jobId: string, analysis: AIAnalysis) => void;
}

const RISK_LABEL: Record<string, { label: string; cls: string }> = {
  low: { label: 'ریسک پایین', cls: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' },
  medium: { label: 'ریسک متوسط', cls: 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300' },
  high: { label: 'ریسک بالا', cls: 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300' },
};

export const AIEvaluatorModal: React.FC<AIEvaluatorModalProps> = ({
  job,
  onClose,
  onProceedToProposal,
  onProceedToCoding,
  onUpdateAnalysis,
}) => {
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<AIAnalysis | null>(job?.aiAnalysis || null);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    setAnalysis(job?.aiAnalysis || null);
    setError(null);
  }, [job?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!job) return null;

  const runAnalysis = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await analyzeJobDirect(job);
      setAnalysis(data);
      onUpdateAnalysis(job.id, data);
    } catch (err: any) {
      setError(err.message || 'خطا در برقراری ارتباط با مدل هوش مصنوعی');
    } finally {
      setLoading(false);
    }
  };

  const risk = analysis ? RISK_LABEL[analysis.riskLevel] || RISK_LABEL.medium : null;

  return (
    <BrutalModal
      isOpen={Boolean(job)}
      title="ارزیابی هوشمند پروژه با هوش مصنوعی"
      subtitle={`${job.platform} · ${job.id.slice(0, 18)}`}
      icon={Sparkles}
      onClose={onClose}
      size="lg"
      meta={<span className="hidden sm:inline-flex kl-badge kl-badge--accent">AI ENGINE</span>}
      footer={
        <>
          <button type="button" onClick={onClose} className="kl-btn kl-btn--subtle kl-btn--sm">
            <X className="w-3.5 h-3.5" /> بستن
          </button>
          {analysis && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onProceedToProposal(job);
                }}
                className="kl-btn kl-btn--subtle kl-btn--sm"
              >
                <FileText className="w-3.5 h-3.5" /> نگارش پروپوزال با این تحلیل
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onProceedToCoding(job);
                }}
                className="kl-btn kl-btn--primary kl-btn--sm"
              >
                <Code2 className="w-3.5 h-3.5" /> تولید خودکار سورس <ArrowLeft className="w-3 h-3" />
              </button>
            </div>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {/* Job summary */}
        <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className="text-[13.5px] font-bold leading-6 text-[var(--text-primary)]">{job.title}</span>
            <span className="shrink-0 font-mono font-bold text-[12px] text-emerald-700 dark:text-emerald-400 tabular-nums">
              {job.budgetFormatted}
            </span>
          </div>
          <p className="mt-2 text-[12px] leading-6 text-[var(--text-secondary)] line-clamp-3">{job.description}</p>
        </div>

        {/* Idle */}
        {!analysis && !loading && (
          <div className="rounded-xl border border-[var(--border-hairline)] p-8 text-center space-y-3 bg-[var(--surface-card)]">
            <div className="w-12 h-12 mx-auto rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-[14px] font-bold text-[var(--text-primary)]">شروع تحلیل پتانسیل اتوماسیون پروژه</h3>
            <p className="text-[12px] leading-6 text-[var(--text-muted)] max-w-md mx-auto">
              هوش مصنوعی متن پروژه را بررسی می‌کند تا درصد امکان انجام خودکار، قیمت رقابتی برنده و استراتژی ورود را مشخص کند.
            </p>
            <button type="button" onClick={runAnalysis} className="kl-btn kl-btn--primary">
              <Sparkles className="w-4 h-4" /> اجرای تحلیل فوری
            </button>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="rounded-xl border border-[var(--border-hairline)] p-10 text-center space-y-3 bg-[var(--surface-subtle)]/50">
            <RefreshCw className="w-7 h-7 mx-auto animate-spin text-indigo-500" />
            <p className="text-[12.5px] font-semibold text-[var(--text-primary)]">
              در حال ارزیابی کدنویسی، ضریب سود و بررسی محدودیت‌های فنی کارفرما…
            </p>
            <div className="h-2 w-full max-w-sm mx-auto rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] overflow-hidden">
              <div className="h-full rounded-full bg-indigo-600 animate-pulse" style={{ width: '65%' }} />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-medium flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </span>
            <button type="button" onClick={runAnalysis} className="kl-btn kl-btn--subtle kl-btn--sm">
              تلاش مجدد
            </button>
          </div>
        )}

        {/* Results */}
        {analysis && !loading && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
                <div className="flex items-center justify-between text-[11.5px] font-semibold text-[var(--text-muted)]">
                  <span>امتیاز اتوماسیون</span>
                  <Flame className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="mt-1.5 font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                  {analysis.automatabilityScore}٪
                </div>
                <div className="mt-2 h-2 w-full rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] overflow-hidden">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${analysis.automatabilityScore}%` }} />
                </div>
                <div className="mt-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">آماده اجرای خودکار</div>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
                <div className="flex items-center justify-between text-[11.5px] font-semibold text-[var(--text-muted)]">
                  <span>قیمت پیشنهادی برنده</span>
                  <Coins className="w-4 h-4 text-amber-500" />
                </div>
                <div className="mt-1.5 font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                  {analysis.recommendedBidFormatted}
                </div>
                <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">~۱۸٪ پایین‌تر از سقف بودجه برای تایید فوری</p>
              </div>

              <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25">
                <div className="flex items-center justify-between text-[11.5px] font-semibold text-indigo-700 dark:text-indigo-300">
                  <span>زمان تحویل پیشنهادی</span>
                  <Clock className="w-4 h-4" />
                </div>
                <div className="mt-1.5 font-mono text-lg font-bold text-indigo-700 dark:text-indigo-200">
                  {analysis.suggestedDuration}
                </div>
                <p className="mt-1.5 text-[11px] text-indigo-600/80 dark:text-indigo-300/80">
                  احتمال برنده شدن: {analysis.winProbability}
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
              <h4 className="text-[12px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-indigo-500" /> تحلیل استراتژیک ایجنت
              </h4>
              <p className="mt-1.5 text-[12.5px] leading-6 text-[var(--text-secondary)]">{analysis.feasibilityReason}</p>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 block">نکته کلیدی خط اول پروپوزال</span>
              <p className="mt-1 text-[12.5px] font-medium italic leading-6 text-[var(--text-primary)]">
                «{analysis.suggestedKicker}»
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {risk && (
                <span className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1 ${risk.cls}`}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {risk.label}
                </span>
              )}
              <span className="kl-badge font-semibold">
                <TrendingUp className="w-3.5 h-3.5 text-indigo-500" /> برد: {analysis.winProbability}
              </span>
              <span className="flex items-center gap-1 text-[11.5px] font-semibold text-[var(--text-muted)] mr-2">
                <Layers className="w-3.5 h-3.5" /> پشته فنی:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {analysis.technicalStack.map((tech, i) => (
                  <span key={i} className="kl-tag">
                    {tech}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </BrutalModal>
  );
};
