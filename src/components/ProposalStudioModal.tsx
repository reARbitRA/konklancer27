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
  Cpu,
  MessageSquarePlus,
  Award,
} from 'lucide-react';
import { FreelanceJob } from '../types';
import { generateProposalDirect, ProposalTone } from '../services/browserLLM';
import { safeCopyText } from '../utils/safeClipboard';
import { BrutalModal } from './brutalist/Modal';

interface ProposalStudioModalProps {
  job: FreelanceJob | null;
  onClose: () => void;
  onProceedToCoding: (job: FreelanceJob) => void;
  onSaveProposalToJob: (jobId: string, proposal: string, price: number) => void;
}

const TONES: Array<{
  key: ProposalTone;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'architect_consultative', label: 'معمار راهکار (برنده بالاتر)', desc: 'تشخیص ریسک + نقشه راه', icon: Cpu },
  { key: 'friendly_expert', label: 'صمیمی و ارشد', desc: 'بیشترین جلب اعتماد', icon: ThumbsUp },
  { key: 'direct_urgent', label: 'صریح و فوری', desc: 'تحویل تا چند ساعت', icon: Clock },
  { key: 'technical_detailed', label: 'فنی و ساختاریافته', desc: 'کتابخانه‌ها و تست', icon: Code2 },
];

export const ProposalStudioModal: React.FC<ProposalStudioModalProps> = ({
  job,
  onClose,
  onProceedToCoding,
  onSaveProposalToJob,
}) => {
  const [tone, setTone] = useState<ProposalTone>('architect_consultative');
  const [customPrice, setCustomPrice] = useState<number>(0);
  const [proposalText, setProposalText] = useState<string>('');
  const [hookSentence, setHookSentence] = useState<string>('');
  const [followUpMessage, setFollowUpMessage] = useState<string>('');
  const [whyThisWins, setWhyThisWins] = useState<string>('');
  const [deliveryTime, setDeliveryTime] = useState<string>('۱ الی ۲ روز کاری');
  const [customHighlight, setCustomHighlight] = useState<string>('');
  const [includeArchitecturePreview, setIncludeArchitecturePreview] = useState<boolean>(true);
  const [includeDiscoveryQuestion, setIncludeDiscoveryQuestion] = useState<boolean>(true);
  const [includeDeliverablesList, setIncludeDeliverablesList] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedFollowUp, setCopiedFollowUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasGenerated, setHasGenerated] = useState(false);

  useEffect(() => {
    if (!job) return;
    const initialPrice =
      job.proposedPrice ||
      job.aiAnalysis?.recommendedBid ||
      (job.budget ? Math.round(job.budget * 0.84) : 2500000);
    setCustomPrice(initialPrice);
    setDeliveryTime(job.aiAnalysis?.suggestedDuration || '۱ الی ۲ روز کاری');
    setError(null);
    setHookSentence('');
    setFollowUpMessage('');
    setWhyThisWins('');
    if (job.proposal) {
      setProposalText(job.proposal);
      setHasGenerated(true);
    } else {
      setProposalText('');
      setHasGenerated(false);
    }
  }, [job?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!job) return null;

  const generateProposal = async (
    selectedTone: ProposalTone = tone,
    price = customPrice,
    extraNote?: string,
  ) => {
    setLoading(true);
    setError(null);
    try {
      const highlight = [customHighlight.trim(), extraNote].filter(Boolean).join(' — ');
      const data = await generateProposalDirect(job, selectedTone, price, {
        deliveryTime,
        customHighlight: highlight,
        includeArchitecturePreview,
        includeDiscoveryQuestion,
        includeDeliverablesList,
      });
      setProposalText(data.proposal);
      setHookSentence(data.hookSentence || '');
      setFollowUpMessage(data.followUpMessage || '');
      setWhyThisWins(data.whyThisWins || '');
      setDeliveryTime(data.deliveryTime || deliveryTime);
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
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyFollowUp = async () => {
    const ok = await safeCopyText(followUpMessage);
    setCopiedFollowUp(ok);
    window.setTimeout(() => setCopiedFollowUp(false), 2000);
  };

  const handleSaveAndAdvance = () => {
    onSaveProposalToJob(job.id, proposalText, customPrice);
    onClose();
    onProceedToCoding(job);
  };

  const pricing = job.aiAnalysis?.pricingStrategy;

  return (
    <BrutalModal
      isOpen={Boolean(job)}
      title="استودیو نگارش پیشنهاد متقاعدکننده"
      subtitle={`${job.platform} · ${job.title.slice(0, 44)}`}
      icon={FileText}
      onClose={onClose}
      size="lg"
      meta={<span className="hidden sm:inline-flex kl-badge kl-badge--accent">WIN-OPTIMIZED</span>}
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
            انتخاب سبک و استراتژی متقاعدسازی
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {TONES.map((item) => {
              const active = tone === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setTone(item.key);
                    generateProposal(item.key, customPrice);
                  }}
                  className={`p-2.5 rounded-xl border text-right transition-all ${
                    active
                      ? 'bg-indigo-600 text-white border-transparent shadow-xs'
                      : 'bg-[var(--surface-subtle)]/50 text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-[12px] font-bold">
                    <item.icon className="w-3.5 h-3.5 shrink-0" /> {item.label}
                  </span>
                  <span className={`block text-[10.5px] mt-0.5 ${active ? 'text-indigo-100' : 'text-[var(--text-muted)]'}`}>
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
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[var(--text-muted)]">بودجه: {job.budgetFormatted}</span>
              {pricing && (
                <>
                  <button
                    type="button"
                    onClick={() => setCustomPrice(pricing.competitiveBid)}
                    className="px-2 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[10.5px] font-semibold hover:border-indigo-500"
                  >
                    رقابتی
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomPrice(pricing.anchorBid)}
                    className="px-2 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[10.5px] font-semibold hover:border-indigo-500"
                  >
                    استاندارد
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomPrice(pricing.fastTrackBid)}
                    className="px-2 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[10.5px] font-semibold hover:border-indigo-500"
                  >
                    فوری VIP
                  </button>
                </>
              )}
            </div>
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
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1.5 block">
              {job.aiAnalysis ? 'تحلیل هوشمند پروژه به صورت خودکار در متن پروپوزال تزریق می‌شود.' : 'تحویل سریع + سؤال هوشمندانه = بیشترین نرخ پاسخ'}
            </span>
          </div>
        </div>

        {/* Win Boosters */}
        <div className="p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-2.5">
          <div className="flex flex-wrap items-center gap-3 text-[11.5px]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={includeArchitecturePreview}
                onChange={(e) => setIncludeArchitecturePreview(e.target.checked)}
                className="accent-indigo-600"
              />
              پیش‌نمایش معماری فنی
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={includeDeliverablesList}
                onChange={(e) => setIncludeDeliverablesList(e.target.checked)}
                className="accent-indigo-600"
              />
              فهرست اقلام تحویلی و تست
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={includeDiscoveryQuestion}
                onChange={(e) => setIncludeDiscoveryQuestion(e.target.checked)}
                className="accent-indigo-600"
              />
              سؤال هوشمند پایان پروپوزال
            </label>
          </div>
          <input
            type="text"
            value={customHighlight}
            onChange={(e) => setCustomHighlight(e.target.value)}
            placeholder="مزیت اختصاصی شما یا نمونه کار مرتبط برای درج در پروپوزال (اختیاری)..."
            className="kl-input !h-8 text-[12px]"
          />
        </div>

        {/* Hook & Conversion Insight */}
        {(hookSentence || whyThisWins) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {hookSentence && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11.5px]">
                <span className="font-bold text-amber-800 dark:text-amber-300 block mb-0.5">قلاب جمله اول</span>
                <p className="text-[var(--text-primary)] leading-5">{hookSentence}</p>
              </div>
            )}
            {whyThisWins && (
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11.5px]">
                <span className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1 mb-0.5">
                  <Award className="w-3.5 h-3.5" /> چرا این پیشنهاد می‌برد؟
                </span>
                <p className="text-[var(--text-primary)] leading-5">{whyThisWins}</p>
              </div>
            )}
          </div>
        )}

        {/* Proposal text */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-[11.5px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-500" /> متن نهایی پیشنهاد
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => generateProposal(tone, customPrice, 'متن را فشرده‌تر، کوبنده‌تر و زیر ۱۴۰ کلمه بنویس')}
                disabled={loading}
                className="kl-btn kl-btn--ghost !h-7 !px-2 !text-[10.5px]"
              >
                کوتاه‌تر
              </button>
              <button
                type="button"
                onClick={() => generateProposal(tone, customPrice, 'تأکید ویژه روی تست خودکار، کد تمیز و مستند فارسی تحویل')}
                disabled={loading}
                className="kl-btn kl-btn--ghost !h-7 !px-2 !text-[10.5px]"
              >
                تأکید بر تست و کیفیت
              </button>
              <button
                type="button"
                onClick={() => generateProposal(tone, customPrice)}
                disabled={loading}
                className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'در حال نگارش…' : hasGenerated ? 'بازنویسی مجدد' : 'تولید پیشنهاد'}</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <textarea
              rows={7}
              value={proposalText}
              onChange={(e) => setProposalText(e.target.value)}
              placeholder={loading ? 'متن پروپوزال توسط هوش مصنوعی در حال نگارش است…' : 'متن پروپوزال اینجا نمایش داده می‌شود…'}
              className="kl-input p-3.5 pb-12 text-[12.5px] leading-7 min-h-[175px]"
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

          {/* 4-hour Follow-up Message */}
          {followUpMessage && (
            <div className="mt-3 p-3 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <MessageSquarePlus className="w-3.5 h-3.5 text-indigo-500" /> پیام پیگیری ۲ تا ۴ ساعت بعد
                </span>
                <button
                  type="button"
                  onClick={handleCopyFollowUp}
                  className="kl-btn kl-btn--ghost !h-6 !px-2 !text-[10.5px]"
                >
                  {copiedFollowUp ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  {copiedFollowUp ? 'کپی شد' : 'کپی پیگیری'}
                </button>
              </div>
              <p className="text-[12px] leading-6 text-[var(--text-secondary)]">{followUpMessage}</p>
            </div>
          )}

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
              هنوز پیشنهادی تولید نشده — یک لحن را انتخاب کنید یا «تولید پیشنهاد» را بزنید.
            </p>
          )}
        </div>
      </div>
    </BrutalModal>
  );
};
