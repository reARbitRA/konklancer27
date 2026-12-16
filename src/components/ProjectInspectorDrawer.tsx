import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Sparkles,
  FileText,
  Terminal,
  ExternalLink,
  Clock,
  UserCheck,
  Star,
  Copy,
  Check,
  Pin,
  Trash2,
  Gem,
  Layers,
  ArrowLeft,
  FileCode,
} from 'lucide-react';
import { FreelanceJob, PriorityLevel } from '../types';
import { categoryLabel } from '../../shared/taxonomy';

interface ProjectInspectorDrawerProps {
  job: FreelanceJob | null;
  isOpen?: boolean;
  onClose: () => void;
  onSelectForAnalysis: (job: FreelanceJob) => void;
  onSelectForProposal: (job: FreelanceJob) => void;
  onSelectForCoding: (job: FreelanceJob) => void;
  onTogglePin: (id: string) => void;
  onDeleteManual?: (id: string) => void;
  onMoveStatus?: (id: string, status: FreelanceJob['status']) => void;
  onUpdatePriority?: (id: string, priority: PriorityLevel) => void;
}

type TabKey = 'details' | 'ai' | 'proposal' | 'solution';

export const ProjectInspectorDrawer: React.FC<ProjectInspectorDrawerProps> = ({
  job,
  isOpen = true,
  onClose,
  onSelectForAnalysis,
  onSelectForProposal,
  onSelectForCoding,
  onTogglePin,
  onDeleteManual,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('details');
  const [copiedId, setCopiedId] = useState(false);
  const [copiedDesc, setCopiedDesc] = useState(false);

  // Reset active tab when inspecting a different project
  useEffect(() => {
    setActiveTab('details');
    setCopiedId(false);
    setCopiedDesc(false);
  }, [job?.id]);

  // Close drawer on Escape
  useEffect(() => {
    if (!job || !isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [job, isOpen, onClose]);

  const show = Boolean(job && isOpen);
  const isProtected = Boolean(job?.isManual || job?.pinned);

  const handleCopyId = () => {
    if (!job) return;
    try {
      navigator.clipboard.writeText(job.id);
    } catch {
      // fallback
    }
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1500);
  };

  const handleCopyDescription = () => {
    if (!job) return;
    try {
      navigator.clipboard.writeText(job.description);
    } catch {
      // fallback
    }
    setCopiedDesc(true);
    setTimeout(() => setCopiedDesc(false), 1500);
  };

  return (
    <AnimatePresence>
      {show && job && (
        <>
          {/* Click-outside backdrop */}
          <motion.div
            key="inspector-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
          />

          <motion.aside
            key="inspector-drawer"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            role="dialog"
            aria-modal="true"
            aria-label="کشوی جزئیات پروژه"
            className="fixed inset-y-0 left-0 z-[55] w-full sm:w-[540px] md:w-[600px] lg:w-[680px] bg-[var(--paper)] text-[var(--ink)] border-r-[3px] border-black shadow-[8px_8px_0px_0px_#000] flex flex-col overflow-hidden"
          >
            {/* Drawer Header */}
            <div className="h-14 bg-black text-[#FFFBF0] flex items-center justify-between px-4 border-b-[3px] border-black shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 bg-[#FFDE03] text-black text-[10px] font-black uppercase">
                  {job.platform}
                </span>
                <span className="font-mono text-[11px] font-bold text-white/80 truncate">{job.id}</span>
                {job.relevanceTier === 'prime' && (
                  <span className="px-1.5 py-0.5 bg-[#00E599] text-black text-[10px] font-black flex items-center gap-1">
                    <Gem className="w-3 h-3" /> طلایی
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onTogglePin(job.id)}
                  className={`w-8 h-8 border-[2px] border-white flex items-center justify-center transition-all ${
                    isProtected ? 'bg-[#8B5CF6] text-white' : 'bg-white text-black hover:bg-[#FFDE03]'
                  }`}
                  title={isProtected ? 'برداشتن سنجاق' : 'سنجاق دائمی'}
                  aria-label="سنجاق پروژه"
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                {isProtected && onDeleteManual && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteManual(job.id);
                      onClose();
                    }}
                    className="w-8 h-8 bg-[#FF3B30] text-white border-[2px] border-white flex items-center justify-center hover:bg-black transition-all"
                    title="حذف از گاوصندوق"
                    aria-label="حذف پروژه"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 bg-white text-black border-[2px] border-white flex items-center justify-center hover:bg-[#FF4D00] hover:text-white transition-all"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tab Navigation */}
            <div className="flex border-b-[2.5px] border-black bg-[var(--paper-2)] shrink-0 overflow-x-auto brutal-scroll" role="tablist">
              {[
                { key: 'details', label: 'شرح و کارفرما', icon: Layers },
                { key: 'ai', label: 'تحلیل هوش مصنوعی', icon: Sparkles },
                { key: 'proposal', label: 'پیشنهاد قیمت', icon: FileText },
                { key: 'solution', label: 'کد و تحویل', icon: Terminal },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.key}
                  onClick={() => setActiveTab(tab.key as TabKey)}
                  className={`flex items-center gap-1.5 px-3.5 py-2.5 text-[11px] font-black uppercase whitespace-nowrap border-l-[2px] border-black transition-all ${
                    activeTab === tab.key
                      ? 'bg-[#FFDE03] text-black'
                      : 'bg-[var(--surface)] text-[var(--ink-soft)] hover:bg-[var(--paper)]'
                  }`}
                >
                  <tab.icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 brutal-scroll">
              {/* Title and Top Highlights */}
              <div className="p-3.5 bg-[var(--surface)] border-[2.5px] border-black shadow-[3px_3px_0px_0px_var(--shadow-ink)]">
                <h2 className="text-[15px] font-black leading-6 text-[var(--ink)]">{job.title}</h2>

                <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t-[1.5px] border-black/20 text-[11px] font-bold">
                  <span className="px-2 py-0.5 bg-[var(--paper-2)] border border-black font-black">
                    {categoryLabel(job.categoryKey) || job.category}
                  </span>
                  <span className="px-2 py-0.5 bg-[#FFDE03] text-black border border-black font-mono font-black">
                    {job.budgetFormatted || `${(job.budget || 0).toLocaleString('fa-IR')} تومان`}
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[10px] bg-[var(--surface-2)] border border-black px-1.5 py-0.5">
                    <Clock className="w-3 h-3" /> {job.postedTime}
                  </span>
                  <span className="font-mono text-[10px] bg-black text-white px-1.5 py-0.5">
                    {job.proposalsCount.toLocaleString('fa-IR')} پیشنهاد
                  </span>
                </div>
              </div>

              {/* Tab 1: Details & Client */}
              {activeTab === 'details' && (
                <div className="space-y-3">
                  {/* Client Stats Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="bg-[var(--surface)] border-[2px] border-black p-2.5">
                      <div className="font-black flex items-center gap-1 text-[10px] opacity-70">
                        <UserCheck className="w-3 h-3" /> کارفرما
                      </div>
                      <div className="font-black mt-1 truncate">{job.clientName || 'نامشخص'}</div>
                      <div className="flex items-center gap-1 mt-1 text-[10px] font-bold">
                        <Star className="w-3 h-3 fill-current" /> {job.clientRating || 5.0}
                        <span className="opacity-60">({job.clientReviews || 0})</span>
                      </div>
                    </div>

                    <div className="bg-[var(--surface)] border-[2px] border-black p-2.5">
                      <div className="font-black flex items-center gap-1 text-[10px] opacity-70">
                        <Clock className="w-3 h-3" /> مهلت تحویل
                      </div>
                      <div className="font-mono font-bold mt-1">{job.deadline || 'توافقی'}</div>
                      <div className="text-[10px] opacity-60 mt-1">زمان‌بندی اولیه</div>
                    </div>

                    <div className="bg-[var(--surface)] border-[2px] border-black p-2.5">
                      <div className="font-black flex items-center gap-1 text-[10px] opacity-70">میانگین رقبا</div>
                      <div className="font-mono font-black mt-1">
                        {job.avgBid ? `${job.avgBid.toLocaleString('fa-IR')} ت` : 'بدون پیشنهاد'}
                      </div>
                      <div className="text-[10px] opacity-60 mt-1">نرخ رقابتی</div>
                    </div>

                    <div className="bg-[var(--surface)] border-[2px] border-black p-2.5">
                      <div className="font-black flex items-center gap-1 text-[10px] opacity-70">شناسه آگهی</div>
                      <div className="font-mono text-[10px] mt-1 truncate flex items-center justify-between">
                        <span>{job.id.slice(0, 10)}…</span>
                        <button
                          type="button"
                          onClick={handleCopyId}
                          className="p-1 border border-black bg-[var(--paper-2)] hover:bg-black hover:text-white"
                          aria-label="کپی شناسه"
                        >
                          {copiedId ? <Check className="w-3 h-3 text-[#00E599]" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      <div className="text-[10px] opacity-60 mt-1">یکتا در پایگاه</div>
                    </div>
                  </div>

                  {/* Tags */}
                  <div className="p-3 bg-[var(--surface)] border-[2px] border-black">
                    <span className="text-[10px] font-black uppercase opacity-70 block mb-1.5">
                      مهارت‌ها و برچسب‌های پروژه:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {job.tags.map((t, idx) => (
                        <span key={idx} className="brutal-tag text-[11px]">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Description */}
                  <div className="p-3.5 bg-[var(--surface)] border-[2px] border-black">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-black uppercase">متن کامل توضیحات کارفرما:</span>
                      <button
                        type="button"
                        onClick={handleCopyDescription}
                        className="flex items-center gap-1 text-[10px] font-black px-2 py-0.5 border border-black bg-[var(--paper-2)] hover:bg-[#FFDE03]"
                      >
                        {copiedDesc ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedDesc ? 'کپی شد' : 'کپی متن'}
                      </button>
                    </div>
                    <p className="text-[12.5px] leading-6 text-[var(--ink)] whitespace-pre-wrap select-text">
                      {job.description}
                    </p>
                  </div>

                  {/* External Platform Link */}
                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="brutal-btn w-full !h-10 bg-[var(--surface)] hover:bg-[#0066FF] hover:text-white justify-between"
                    >
                      <span>مشاهده آگهی در وب‌سایت {job.platform}</span>
                      <ExternalLink className="w-4 h-4 mr-2" />
                    </a>
                  )}
                </div>
              )}

              {/* Tab 2: AI Evaluation */}
              {activeTab === 'ai' && (
                <div className="space-y-3">
                  {job.aiAnalysis ? (
                    <div className="p-4 bg-[var(--surface)] border-[2.5px] border-black space-y-3">
                      <div className="flex items-center justify-between border-b-[2px] border-black pb-2">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-5 h-5 text-[#0066FF]" />
                          <span className="font-black text-[13px]">تحلیل فنی آماده است</span>
                        </div>
                        <span className="font-mono text-[10px] bg-black text-white px-2 py-0.5">
                          مدل: {(job.aiAnalysis as any).model || 'Gemini 2.5'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="bg-[var(--paper-2)] p-2.5 border border-black">
                          <div className="text-[10px] font-bold opacity-70">امتیاز خودکارسازی:</div>
                          <div className="text-[18px] font-black text-[#00875A] font-mono mt-0.5">
                            {job.aiAnalysis.automatabilityScore}٪
                          </div>
                        </div>
                        <div className="bg-[var(--paper-2)] p-2.5 border border-black">
                          <div className="text-[10px] font-bold opacity-70">پیشنهاد قیمت بهینه:</div>
                          <div className="text-[14px] font-black font-mono mt-0.5">
                            {job.aiAnalysis.recommendedBidFormatted ||
                              `${job.aiAnalysis.recommendedBid.toLocaleString('fa-IR')} تومان`}
                          </div>
                        </div>
                      </div>

                      <div className="p-3 bg-[var(--paper)] border border-black">
                        <span className="text-[10px] font-black opacity-70 block mb-1">
                          قلاب پیشنهادی برای شروع گفتگو (Kicker):
                        </span>
                        <p className="text-[12px] font-bold text-[var(--ink)] leading-5">
                          «{job.aiAnalysis.suggestedKicker}»
                        </p>
                      </div>

                      <div className="p-3 bg-[var(--paper)] border border-black">
                        <span className="text-[10px] font-black opacity-70 block mb-1">استدلال فنی معمار:</span>
                        <p className="text-[12px] leading-5 text-[var(--ink-soft)]">
                          {job.aiAnalysis.feasibilityReason}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-6 bg-[var(--surface)] border-[2.5px] border-black text-center space-y-3">
                      <div className="w-12 h-12 bg-[#FFDE03] border-[2px] border-black flex items-center justify-center mx-auto">
                        <Sparkles className="w-6 h-6 text-black" />
                      </div>
                      <h3 className="text-[14px] font-black">تحلیل هوشمند هنوز اجرا نشده است</h3>
                      <p className="text-[12px] opacity-80 leading-5">
                        هوش مصنوعی به سرعت امکان‌پذیری فنی، زمان تحویل و قیمت برنده را محاسبه می‌کند.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForAnalysis(job);
                        }}
                        className="brutal-btn brutal-btn--primary !h-10 px-5 text-[12px]"
                      >
                        اجرای فوری تحلیل با هوش مصنوعی
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Proposal */}
              {activeTab === 'proposal' && (
                <div className="space-y-3">
                  {job.proposal ? (
                    <div className="p-4 bg-[var(--surface)] border-[2.5px] border-black space-y-3">
                      <div className="flex items-center justify-between border-b-[2px] border-black pb-2">
                        <span className="font-black text-[13px]">پیشنهاد ثبت‌شده برای کارفرما:</span>
                        <span className="font-mono text-[11px] font-black px-2 py-0.5 bg-[#FFDE03] text-black border border-black">
                          {job.proposedPrice ? `${job.proposedPrice.toLocaleString('fa-IR')} ت` : ''}
                        </span>
                      </div>
                      <div className="p-3 bg-[var(--paper)] border border-black text-[12.5px] leading-6 whitespace-pre-wrap font-medium">
                        {job.proposal}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForProposal(job);
                        }}
                        className="brutal-btn brutal-btn--sm w-full hover:bg-[#FFDE03]"
                      >
                        ویرایش یا تولید دوباره پیشنهاد
                      </button>
                    </div>
                  ) : (
                    <div className="p-6 bg-[var(--surface)] border-[2.5px] border-black text-center space-y-3">
                      <div className="w-12 h-12 bg-[#00E599] border-[2px] border-black flex items-center justify-center mx-auto">
                        <FileText className="w-6 h-6 text-black" />
                      </div>
                      <h3 className="text-[14px] font-black">پیشنهادی برای این پروژه تنظیم نشده است</h3>
                      <p className="text-[12px] opacity-80 leading-5">
                        تولید پیشنهاد متقاعدکننده در ۳ لحن متفاوت، بدون جملات کلیشه‌ای و خسته‌کننده.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForProposal(job);
                        }}
                        className="brutal-btn brutal-btn--primary !h-10 px-5 text-[12px]"
                      >
                        ورود به استودیو نگارش پیشنهاد
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: Solution Code */}
              {activeTab === 'solution' && (
                <div className="space-y-3">
                  {job.solutionCode || job.generatedFiles ? (
                    <div className="p-4 bg-[var(--surface)] border-[2.5px] border-black space-y-3">
                      <div className="flex items-center justify-between border-b-[2px] border-black pb-2">
                        <div className="flex items-center gap-2">
                          <Terminal className="w-5 h-5 text-[#00E599]" />
                          <span className="font-black text-[13px]">پکیج راه‌حل کدنویسی آماده است</span>
                        </div>
                        <span className="font-mono text-[10px] bg-black text-white px-2 py-0.5">
                          {Object.keys(job.solutionCode || job.generatedFiles || {}).length} فایل تولیدشده
                        </span>
                      </div>

                      <div className="space-y-1 font-mono text-[11px]">
                        {Object.keys(job.solutionCode || job.generatedFiles || {}).map((filename) => (
                          <div
                            key={filename}
                            className="flex items-center gap-2 p-2 bg-[var(--paper-2)] border border-black font-bold"
                          >
                            <FileCode className="w-3.5 h-3.5" />
                            <span>{filename}</span>
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForCoding(job);
                        }}
                        className="brutal-btn brutal-btn--primary w-full !h-10"
                      >
                        باز کردن در کارگاه کد و گیت‌هاب <ArrowLeft className="w-4 h-4 mr-2" />
                      </button>
                    </div>
                  ) : (
                    <div className="p-6 bg-[var(--surface)] border-[2.5px] border-black text-center space-y-3">
                      <div className="w-12 h-12 bg-black text-white border-[2px] border-black flex items-center justify-center mx-auto">
                        <Terminal className="w-6 h-6 text-[#FFDE03]" />
                      </div>
                      <h3 className="text-[14px] font-black">کد پروژه هنوز ساخته نشده است</h3>
                      <p className="text-[12px] opacity-80 leading-5">
                        ایجاد خودکار ساختار فایل‌ها، اسکریپت اجرایی، پکیج تست و راهنمای نصب فارسی.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForCoding(job);
                        }}
                        className="brutal-btn brutal-btn--primary !h-10 px-5 text-[12px]"
                      >
                        ورود به کارگاه تولید کد
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Drawer Action Deck (Bottom) */}
            <div className="p-3 bg-[var(--surface)] border-t-[3px] border-black shrink-0 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectForAnalysis(job);
                }}
                className="brutal-btn brutal-btn--sm flex-1 hover:bg-[#0066FF] hover:text-white !h-[36px] text-[11px]"
              >
                <Sparkles className="w-3.5 h-3.5 ml-1" /> تحلیل هوش مصنوعی
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectForProposal(job);
                }}
                className="brutal-btn brutal-btn--sm flex-1 hover:bg-[#FFDE03] !h-[36px] text-[11px]"
              >
                <FileText className="w-3.5 h-3.5 ml-1" /> استودیو پیشنهاد
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectForCoding(job);
                }}
                className="brutal-btn brutal-btn--primary brutal-btn--sm flex-1 !h-[36px] text-[11px]"
              >
                <Terminal className="w-3.5 h-3.5 ml-1" /> کارگاه کد
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
