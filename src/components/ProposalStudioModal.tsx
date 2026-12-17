import React, { useState, useEffect } from 'react';
import {
  FileText,
  Copy,
  Check,
  Sparkles,
  X,
  Coins,
  Clock,
  Send,
  Code2,
  ThumbsUp,
  RefreshCw,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { FreelanceJob } from '../types';
import { generateProposalDirect } from '../services/browserLLM';
import { safeCopyText } from '../utils/safeClipboard';
import { BrutalModal } from './brutalist/Modal';

interface ProposalStudioModalProps {
  job: FreelanceJob | null;
  onClose: () => void;
  onProceedToCoding: (job: FreelanceJob) => void;
  onSaveProposalToJob: (jobId: string, proposal: string, price: number) => void;
}

const TONES = [
  { key: 'friendly_expert', label: 'صمیمی و ارشد', desc: 'بیشترین جلب اعتماد', icon: ThumbsUp },
  { key: 'direct_urgent', label: 'صریح و فوری', desc: 'تحویل تا چند ساعت', icon: Clock },
  { key: 'technical_detailed', label: 'فنی و ساختاریافته', desc: 'کتابخانه‌ها و تست', icon: Code2 },
] as const;

export const ProposalStudioModal: React.FC<ProposalStudioModalProps> = ({
  job,
  onClose,
  onProceedToCoding,
  onSaveProposalToJob,
}) => {
  const [tone, setTone] = useState<'friendly_expert' | 'direct_urgent' | 'technical_detailed'>('friendly_expert');
  const [customPrice, setCustomPrice] = useState<number>(0);
  const [proposalText, setProposalText] = useState<string>('');
  const [deliveryTime, setDeliveryTime] = useState<string>('۴ ساعت');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasGenerated, setHasGenerated] = useState(false);

  useEffect(() => {
    if (!job) return;
    const initialPrice = job.proposedPrice || (job.budget ? Math.round(job.budget * 0.82) : 2500000);
    setCustomPrice(initialPrice);
    setError(null);
    if (job.proposal) {
      setProposalText(job.proposal);
      setHasGenerated(true);
    } else {
      setProposalText('');
      setHasGenerated(false);
    }
  }, [job?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!job) return null;

  const generateProposal = async (selectedTone = tone, price = customPrice) => {
    setLoading(true);
    setError(null);
    try {
      const data = await generateProposalDirect(job, selectedTone, price);
      setProposalText(data.proposal);
      setDeliveryTime(data.deliveryTime || '۴ ساعت');
      setHasGenerated(true);
      onSaveProposalToJob(job.id, data.proposal, price);
    } catch (err: any) {
      setError(err.message || 'خطا در ارتباط با سرور هوش مصنوعی');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    const ok = await safeCopyText(proposalText);
    setCopied(ok);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveAndAdvance = () => {
    onSaveProposalToJob(job.id, proposalText, customPrice);
    onClose();
    onProceedToCoding(job);
  };

  return (
    <BrutalModal
      isOpen={Boolean(job)}
      title="استودیو نگارش پیشنهاد متقاعدکننده"
      subtitle={`${job.platform} · ${job.title.slice(0, 44)}`}
      icon={FileText}
      onClose={onClose}
      size="lg"
      meta={<span className="hidden sm:inline-flex kl-badge kl-badge--accent">ANTI-CLICHÉ</span>}
      footer={
        <>
          <button type="button" onClick={onClose} className="kl-btn kl-btn--subtle kl-btn--sm">
            <X className="w-3.5 h-3.5" /> انصراف
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleCopy} className="kl-btn kl-btn--subtle kl-btn--sm">
              <Copy className="w-3.5 h-3.5" /> کپی متن
            </button>
            <button type="button" onClick={handleSaveAndAdvance} className="kl-btn kl-btn--mint kl-btn--sm">
              <Code2 className="w-3.5 h-3.5" /> ثبت پیشنهاد و شروع کدنویسی <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        {/* Tone selector */}
        <div>
          <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-2">
            انتخاب سبک و لحن روانشناسی
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {TONES.map((item) => {
              const active = tone === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    const t = item.key as any;
                    setTone(t);
                    generateProposal(t, customPrice);
                  }}
                  className={`p-3 rounded-xl border text-right transition-all ${
                    active
                      ? 'bg-indigo-600 text-white border-transparent shadow-xs'
                      : 'bg-[var(--surface-subtle)]/50 text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-[12.5px] font-bold">
                    <item.icon className="w-3.5 h-3.5" /> {item.label}
                  </span>
                  <span className={`block text-[11px] mt-0.5 ${active ? 'text-indigo-100' : 'text-[var(--text-muted)]'}`}>
                    {item.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Price + delivery */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)]">
          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1">
              <Coins className="w-3.5 h-3.5 text-amber-500" /> مبلغ پیشنهادی (تومان)
            </label>
            <input
              type="number"
              value={customPrice}
              onChange={(e) => setCustomPrice(parseInt(e.target.value) || 0)}
              className="kl-input font-mono font-bold tabular-nums"
            />
            <span className="text-[11px] text-[var(--text-muted)] mt-1 block">بودجه کارفرما: {job.budgetFormatted}</span>
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-sky-500" /> زمان تحویل
            </label>
            <input
              type="text"
              value={deliveryTime}
              onChange={(e) => setDeliveryTime(e.target.value)}
              placeholder="مثال: ۴ ساعت یا ۱ روز"
              className="kl-input font-medium"
            />
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 block">
              تحویل سریع = ۸۰٪ افزایش شانس برد
            </span>
          </div>
        </div>

        {/* Proposal text */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="text-[11.5px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" /> متن نهایی پیشنهاد
            </label>
            <button
              type="button"
              onClick={() => generateProposal(tone, customPrice)}
              disabled={loading}
              className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>{loading ? 'در حال بازنویسی…' : 'بازنویسی مجدد'}</span>
            </button>
          </div>

          <div className="relative">
            <textarea
              rows={7}
              value={proposalText}
              onChange={(e) => setProposalText(e.target.value)}
              placeholder={loading ? 'متن پروپوزال توسط هوش مصنوعی در حال نگارش است…' : 'متن پروپوزال اینجا نمایش داده می‌شود…'}
              className="kl-input p-3.5 pb-12 text-[12.5px] leading-7 min-h-[170px]"
            />
            <button
              type="button"
              onClick={handleCopy}
              className={`absolute left-2.5 bottom-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                copied
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3" /> کپی شد!
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" /> کپی برای چت کارفرما
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="mt-2.5 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-[11.5px] font-medium flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          <p className="mt-2 text-[11.5px] text-[var(--text-muted)] flex items-start gap-1.5">
            <Send className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-500" />
            این متن را مستقیماً داخل کادر پیشنهاد در سایت {job.platform} پیست و ارسال کنید.
          </p>

          {!hasGenerated && !loading && (
            <p className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5 inline-block">
              هنوز پیشنهادی تولید نشده — یک لحن را انتخاب کنید یا «بازنویسی مجدد» را بزنید.
            </p>
          )}
        </div>
      </div>
    </BrutalModal>
  );
};
