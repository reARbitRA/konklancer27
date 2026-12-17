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
  Copy,
  Check,
  Cpu,
  HelpCircle,
  ListChecks,
} from 'lucide-react';
import { FreelanceJob, AIAnalysis } from '../types';
import { analyzeJobDirect } from '../services/browserLLM';
import { safeCopyText } from '../utils/safeClipboard';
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
  const [copiedQuestionIdx, setCopiedQuestionIdx] = useState<number | null>(null);

  React.useEffect(() => {
    setAnalysis(job?.aiAnalysis || null);
    setError(null);
    setCopiedQuestionIdx(null);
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

  const handleSelectPriceTier = (bid: number) => {
    if (!analysis || !bid) return;
    const updated: AIAnalysis = {
      ...analysis,
      recommendedBid: bid,
      recommendedBidFormatted: `${bid.toLocaleString('fa-IR')} تومان`,
    };
    setAnalysis(updated);
    onUpdateAnalysis(job.id, updated);
  };

  const handleCopyQuestion = async (text: string, idx: number) => {
    const ok = await safeCopyText(text);
    if (ok) {
      setCopiedQuestionIdx(idx);
      window.setTimeout(() => setCopiedQuestionIdx(null), 1800);
    }
  };

  const risk = analysis ? RISK_LABEL[analysis.riskLevel] || RISK_LABEL.medium : null;
  const pricing = analysis?.pricingStrategy;

  return (
    <BrutalModal
      isOpen={Boolean(job)}
      title="تحلیل هوشمند معماری و استراتژی برد پروژه"
      subtitle={`${job.platform} · ${job.id.slice(0, 18)}`}
      icon={Sparkles}
      onClose={onClose}
      size="lg"
      meta={<span className="hidden sm:inline-flex kl-badge kl-badge--accent">AI ARCHITECT</span>}
      footer={
        <>
          <button type="button" onClick={onClose} className="kl-btn kl-btn--subtle kl-btn--sm">
            <X className="w-3.5 h-3.5" /> بستن
          </button>
          {analysis && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={runAnalysis}
                disabled={loading}
                className="kl-btn kl-btn--ghost kl-btn--sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> تحلیل مجدد
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextJob: FreelanceJob = {
                    ...job,
                    aiAnalysis: analysis,
                    proposedPrice: analysis.recommendedBid || job.proposedPrice,
                  };
                  onClose();
                  onProceedToProposal(nextJob);
                }}
                className="kl-btn kl-btn--subtle kl-btn--sm"
              >
                <FileText className="w-3.5 h-3.5" /> نگارش پروپوزال با این تحلیل
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextJob: FreelanceJob = {
                    ...job,
                    aiAnalysis: analysis,
                    proposedPrice: analysis.recommendedBid || job.proposedPrice,
                  };
                  onClose();
                  onProceedToCoding(nextJob);
                }}
                className="kl-btn kl-btn--primary kl-btn--sm"
              >
                <Code2 className="w-3.5 h-3.5" /> طراحی معماری و تولید سورس <ArrowLeft className="w-3 h-3" />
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
            <h3 className="text-[14px] font-bold text-[var(--text-primary)]">کالبدشکافی عمیق پروژه پیش از ارسال پیشنهاد</h3>
            <p className="text-[12px] leading-6 text-[var(--text-muted)] max-w-md mx-auto">
              هوش مصنوعی علاوه بر تخمین امتیاز اتوماسیون، بهترین معماری نرم‌افزار، ریسک‌های پنهان، قیمت‌گذاری ۳ سطحی و سؤالات طلایی برای متقاعد کردن کارفرما را استخراج می‌کند.
            </p>
            <button type="button" onClick={runAnalysis} className="kl-btn kl-btn--primary">
              <Sparkles className="w-4 h-4" /> اجرای تحلیل هوشمند
            </button>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="rounded-xl border border-[var(--border-hairline)] p-10 text-center space-y-3 bg-[var(--surface-subtle)]/50">
            <RefreshCw className="w-7 h-7 mx-auto animate-spin text-indigo-500" />
            <p className="text-[12.5px] font-semibold text-[var(--text-primary)]">
              در حال تحلیل معماری، ریسک‌های پنهان و استراتژی قیمت‌گذاری برنده…
            </p>
            <div className="h-2 w-full max-w-sm mx-auto rounded-full bg-[var(--surface-card)] border border-[var(--border-hairline)] overflow-hidden">
              <div className="h-full rounded-full bg-indigo-600 animate-pulse" style={{ width: '68%' }} />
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
            {/* Top 3 Metrics */}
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
                <div className="mt-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  {analysis.automatabilityScore >= 75 ? 'آماده ساخت و تحویل خودکار' : 'نیازمند بررسی دقیق جزئیات'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
                <div className="flex items-center justify-between text-[11.5px] font-semibold text-[var(--text-muted)]">
                  <span>مبلغ هدف برای پروپوزال</span>
                  <Coins className="w-4 h-4 text-amber-500" />
                </div>
                <div className="mt-1.5 font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                  {analysis.recommendedBidFormatted}
                </div>
                <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                  {pricing?.reasoning ? pricing.reasoning.slice(0, 70) + (pricing.reasoning.length > 70 ? '…' : '') : 'کالیبره‌شده برای بیشترین نرخ تبدیل'}
                </p>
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
                  احتمال برد: {analysis.winProbability}
                </p>
              </div>
            </div>

            {/* 3-Tier Pricing Strategy */}
            {pricing && (
              <div className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-[12px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-amber-500" /> استراتژی قیمت‌گذاری ۳ سطحی (برای انتخاب کلیک کنید)
                  </h4>
                  <span className="text-[11px] text-[var(--text-muted)]">مستقیماً روی پروپوزال اعمال می‌شود</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { key: 'comp', label: 'رقابتی (برد سریع)', bid: pricing.competitiveBid },
                    { key: 'anchor', label: 'استاندارد (تعادلی)', bid: pricing.anchorBid },
                    { key: 'vip', label: 'فوری VIP (تحویل ویژه)', bid: pricing.fastTrackBid },
                  ].map((tier) => {
                    const active = analysis.recommendedBid === tier.bid;
                    return (
                      <button
                        key={tier.key}
                        type="button"
                        onClick={() => handleSelectPriceTier(tier.bid)}
                        className={`p-2.5 rounded-xl border text-right transition-all ${
                          active
                            ? 'bg-indigo-600 text-white border-transparent shadow-xs'
                            : 'bg-[var(--surface-subtle)]/50 text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className={`text-[11px] font-semibold ${active ? 'text-indigo-100' : 'text-[var(--text-muted)]'}`}>
                          {tier.label}
                        </div>
                        <div className="mt-1 font-mono text-[13px] font-bold tabular-nums">
                          {tier.bid.toLocaleString('fa-IR')} تومان
                        </div>
                      </button>
                    );
                  })}
                </div>
                {pricing.reasoning && (
                  <p className="text-[11.5px] leading-6 text-[var(--text-secondary)]">{pricing.reasoning}</p>
                )}
              </div>
            )}

            {/* Recommended Architecture & Feasibility */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {analysis.recommendedArchitecture && (
                <div className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
                  <h4 className="text-[12px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-sky-500" /> معماری برگزیده سیستم
                  </h4>
                  <p className="mt-1.5 text-[12px] leading-6 text-[var(--text-secondary)]">
                    {analysis.recommendedArchitecture}
                  </p>
                </div>
              )}

              <div className={`p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] ${!analysis.recommendedArchitecture ? 'md:col-span-2' : ''}`}>
                <h4 className="text-[12px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-500" /> تحلیل استراتژیک و دلیل توجیه فنی
                </h4>
                <p className="mt-1.5 text-[12px] leading-6 text-[var(--text-secondary)]">{analysis.feasibilityReason}</p>
              </div>
            </div>

            {/* Key Hook */}
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 block">
                قلاب خط اول پروپوزال (ضدکلیشه)
              </span>
              <p className="mt-1 text-[12.5px] font-medium leading-6 text-[var(--text-primary)]">
                «{analysis.suggestedKicker}»
              </p>
            </div>

            {/* Hidden Risks & Mitigations */}
            {analysis.hiddenRisks && analysis.hiddenRisks.length > 0 && (
              <div className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-2">
                <h4 className="text-[12px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500" /> ریسک‌های فنی پنهان و راهکار مهندسی
                </h4>
                <div className="space-y-2">
                  {analysis.hiddenRisks.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)] text-[12px] space-y-1"
                    >
                      <div className="font-semibold text-[var(--text-primary)]">• {item.risk}</div>
                      <div className="text-emerald-700 dark:text-emerald-300 text-[11.5px] leading-5">
                        راه‌حل: {item.mitigation}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Deliverables & Client Discovery Questions */}
            {((analysis.deliverablesChecklist && analysis.deliverablesChecklist.length > 0) ||
              (analysis.clientQuestions && analysis.clientQuestions.length > 0)) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {analysis.deliverablesChecklist && analysis.deliverablesChecklist.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-2">
                    <h4 className="text-[12px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <ListChecks className="w-4 h-4 text-emerald-500" /> چک‌لیست اقلام تحویلی برنده
                    </h4>
                    <ul className="space-y-1.5 text-[12px] text-[var(--text-secondary)]">
                      {analysis.deliverablesChecklist.map((item, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-1" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {analysis.clientQuestions && analysis.clientQuestions.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-2">
                    <h4 className="text-[12px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4 text-indigo-500" /> سؤالات هوشمندانه برای کارفرما
                    </h4>
                    <div className="space-y-1.5">
                      {analysis.clientQuestions.map((q, i) => (
                        <div
                          key={i}
                          className="flex items-start justify-between gap-2 p-2 rounded-lg bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)] text-[11.5px] leading-5 text-[var(--text-secondary)]"
                        >
                          <span>{q}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyQuestion(q, i)}
                            aria-label="کپی سؤال"
                            className="shrink-0 p-1 rounded-md hover:bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {copiedQuestionIdx === i ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Risk, Win & Tech Stack Footer Badges */}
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
