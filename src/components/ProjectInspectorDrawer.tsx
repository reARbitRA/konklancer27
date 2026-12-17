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

  useEffect(() => {
    setActiveTab('details');
    setCopiedId(false);
    setCopiedDesc(false);
  }, [job?.id]);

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
    } catch {}
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1500);
  };

  const handleCopyDescription = () => {
    if (!job) return;
    try {
      navigator.clipboard.writeText(job.description);
    } catch {}
    setCopiedDesc(true);
    setTimeout(() => setCopiedDesc(false), 1500);
  };

  const tabs: Array<{ key: TabKey; label: string; icon: React.ElementType }> = [
    { key: 'details', label: 'مشخصات و شرح', icon: Layers },
    { key: 'ai', label: 'تحلیل هوشمند', icon: Sparkles },
    { key: 'proposal', label: 'پیشنهاد قیمت', icon: FileText },
    { key: 'solution', label: 'کد و تحویل', icon: Terminal },
  ];

  return (
    <AnimatePresence>
      {show && job && (
        <>
          <motion.div
            key="inspector-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-50 bg-slate-950/45 dark:bg-black/65 backdrop-blur-sm"
          />

          <motion.aside
            key="inspector-drawer"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            role="dialog"
            aria-modal="true"
            aria-label="کشوی جزئیات پروژه"
            className="fixed inset-y-0 left-0 z-[55] w-full sm:w-[520px] md:w-[580px] lg:w-[640px] bg-[var(--surface-card)] text-[var(--text-primary)] border-r border-[var(--border-hairline)] shadow-[var(--shadow-dialog)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="h-14 flex items-center justify-between px-5 border-b border-[var(--border-hairline)] shrink-0">
              <div className="flex items-center gap-2 min-w-0 text-[12px] text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">{job.platform}</span>
                <span>·</span>
                <span className="font-mono text-[11px] truncate" dir="ltr">
                  {job.id.slice(0, 18)}
                </span>
                {job.relevanceTier === 'prime' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    <Gem className="w-3 h-3" /> ویژه
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onTogglePin(job.id)}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    isProtected
                      ? 'bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                  title={isProtected ? 'برداشتن سنجاق' : 'ذخیره دائمی'}
                  aria-label="سنجاق پروژه"
                >
                  <Pin className="w-4 h-4" />
                </button>
                {isProtected && onDeleteManual && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteManual(job.id);
                      onClose();
                    }}
                    className="w-8 h-8 rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10 flex items-center justify-center transition-colors"
                    title="حذف از گاوصندوق"
                    aria-label="حذف پروژه"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center justify-center transition-colors"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div
              className="flex items-center gap-1 px-4 py-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 shrink-0 overflow-x-auto kl-scroll"
              role="tablist"
            >
              {tabs.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.key)}
                    className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold whitespace-nowrap transition-colors ${
                      active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="inspector-tab-bg"
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-[var(--surface-card)] shadow-[var(--shadow-card)] border border-[var(--border-hairline)]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      <tab.icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 kl-scroll">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[17px] font-bold leading-7 text-[var(--text-primary)]">{job.title}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--text-secondary)]">
                  <span>{categoryLabel(job.categoryKey) || job.category}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                    {job.budgetFormatted || `${(job.budget || 0).toLocaleString('fa-IR')} تومان`}
                  </span>
                  <span>·</span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {job.postedTime}
                  </span>
                  <span>·</span>
                  <span className="tabular-nums">{job.proposalsCount.toLocaleString('fa-IR')} پیشنهاد</span>
                </div>
              </div>

              {activeTab === 'details' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
                      <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                        <UserCheck className="w-3 h-3" /> کارفرما
                      </div>
                      <div className="text-[12.5px] font-semibold mt-1 truncate">{job.clientName || 'نامشخص'}</div>
                      <div className="flex items-center gap-1 mt-1 text-[11px] text-[var(--text-muted)]">
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> {job.clientRating || 5.0} ({job.clientReviews || 0})
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
                      <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                        <Clock className="w-3 h-3" /> مهلت تحویل
                      </div>
                      <div className="text-[12.5px] font-semibold mt-1">{job.deadline || 'توافقی'}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1">برآورد کارفرما</div>
                    </div>

                    <div className="p-3 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
                      <div className="text-[11px] text-[var(--text-muted)]">میانگین رقبا</div>
                      <div className="text-[12.5px] font-mono tabular-nums font-semibold mt-1">
                        {job.avgBid ? `${job.avgBid.toLocaleString('fa-IR')} ت` : 'بدون پیشنهاد'}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1">نرخ فعلی</div>
                    </div>

                    <div className="p-3 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
                      <div className="text-[11px] text-[var(--text-muted)]">شناسه</div>
                      <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[11px]">
                        <span className="truncate">{job.id.slice(0, 10)}</span>
                        <button
                          type="button"
                          onClick={handleCopyId}
                          className="p-1 rounded hover:bg-[var(--surface-card)] text-[var(--text-secondary)]"
                          aria-label="کپی شناسه"
                        >
                          {copiedId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1">شناسه یکتا</div>
                    </div>
                  </div>

                  {job.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {job.tags.map((t, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded-md bg-[var(--surface-subtle)] text-[var(--text-secondary)] text-[11px] font-medium"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[12px] font-semibold text-[var(--text-secondary)]">شرح کامل پروژه</span>
                      <button
                        type="button"
                        onClick={handleCopyDescription}
                        className="kl-btn kl-btn--ghost kl-btn--sm"
                      >
                        {copiedDesc ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedDesc ? 'کپی شد' : 'کپی متن'}</span>
                      </button>
                    </div>
                    <p className="text-[13px] leading-7 text-[var(--text-primary)] whitespace-pre-wrap select-text">
                      {job.description}
                    </p>
                  </div>

                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="kl-btn w-full justify-between"
                    >
                      <span>مشاهده آگهی در {job.platform}</span>
                      <ExternalLink className="w-4 h-4 text-[var(--text-muted)]" />
                    </a>
                  )}
                </div>
              )}

              {activeTab === 'ai' && (
                <div className="space-y-3">
                  {job.aiAnalysis ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
                          <div className="text-[11px] text-[var(--text-muted)]">امتیاز خودکارسازی</div>
                          <div className="text-[22px] font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                            {job.aiAnalysis.automatabilityScore}٪
                          </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-hairline)]">
                          <div className="text-[11px] text-[var(--text-muted)]">پیشنهاد قیمت بهینه</div>
                          <div className="text-[16px] font-bold font-mono tabular-nums mt-1">
                            {job.aiAnalysis.recommendedBidFormatted ||
                              `${job.aiAnalysis.recommendedBid.toLocaleString('fa-IR')} تومان`}
                          </div>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl border border-indigo-500/20 bg-indigo-500/5">
                        <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 block mb-1">
                          خط اول پیشنهادی برای شروع گفتگو
                        </span>
                        <p className="text-[13px] font-medium leading-6">«{job.aiAnalysis.suggestedKicker}»</p>
                      </div>

                      <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40">
                        <span className="text-[11px] font-semibold text-[var(--text-muted)] block mb-1">استدلال فنی</span>
                        <p className="text-[12.5px] leading-6 text-[var(--text-secondary)]">
                          {job.aiAnalysis.feasibilityReason}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-8 rounded-xl border border-[var(--border-hairline)] text-center space-y-3">
                      <Sparkles className="w-8 h-8 text-indigo-500 mx-auto" />
                      <h3 className="text-[14px] font-bold">تحلیل هوشمند هنوز اجرا نشده است</h3>
                      <p className="text-[12.5px] text-[var(--text-secondary)] leading-6 max-w-sm mx-auto">
                        امکان‌پذیری فنی، زمان تحویل و قیمت برنده به‌صورت خودکار برآورد می‌شود.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForAnalysis(job);
                        }}
                        className="kl-btn kl-btn--primary"
                      >
                        اجرای تحلیل با هوش مصنوعی
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'proposal' && (
                <div className="space-y-3">
                  {job.proposal ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-semibold">پیشنهاد ذخیره‌شده</span>
                        {job.proposedPrice && (
                          <span className="font-mono tabular-nums text-[12px] font-semibold text-emerald-600 dark:text-emerald-400">
                            {job.proposedPrice.toLocaleString('fa-IR')} تومان
                          </span>
                        )}
                      </div>
                      <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 text-[13px] leading-7 whitespace-pre-wrap">
                        {job.proposal}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForProposal(job);
                        }}
                        className="kl-btn w-full"
                      >
                        ویرایش یا بازنویسی پیشنهاد
                      </button>
                    </div>
                  ) : (
                    <div className="p-8 rounded-xl border border-[var(--border-hairline)] text-center space-y-3">
                      <FileText className="w-8 h-8 text-emerald-500 mx-auto" />
                      <h3 className="text-[14px] font-bold">پیشنهادی تنظیم نشده است</h3>
                      <p className="text-[12.5px] text-[var(--text-secondary)] leading-6 max-w-sm mx-auto">
                        تولید پیشنهاد متقاعدکننده در ۳ لحن حرفه‌ای بدون جملات کلیشه‌ای.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForProposal(job);
                        }}
                        className="kl-btn kl-btn--primary"
                      >
                        باز کردن استودیو پیشنهاد
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'solution' && (
                <div className="space-y-3">
                  {job.solutionCode || job.generatedFiles ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] font-semibold">فایل‌های پکیج تحویلی</span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {Object.keys(job.solutionCode || job.generatedFiles || {}).length} فایل
                        </span>
                      </div>
                      <div className="space-y-1.5 font-mono text-[12px]" dir="ltr">
                        {Object.keys(job.solutionCode || job.generatedFiles || {}).map((filename) => (
                          <div
                            key={filename}
                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
                          >
                            <FileCode className="w-3.5 h-3.5 text-indigo-500" />
                            <span className="truncate">{filename}</span>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForCoding(job);
                        }}
                        className="kl-btn kl-btn--primary w-full"
                      >
                        باز کردن در کارگاه کد <ArrowLeft className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="p-8 rounded-xl border border-[var(--border-hairline)] text-center space-y-3">
                      <Terminal className="w-8 h-8 text-indigo-500 mx-auto" />
                      <h3 className="text-[14px] font-bold">پکیج کد هنوز تولید نشده است</h3>
                      <p className="text-[12.5px] text-[var(--text-secondary)] leading-6 max-w-sm mx-auto">
                        تولید خودکار ساختار فایل‌ها، اسکریپت اصلی، تست‌ها و مستندات فارسی.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectForCoding(job);
                        }}
                        className="kl-btn kl-btn--primary"
                      >
                        ورود به کارگاه تولید کد
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div className="px-5 py-3.5 bg-[var(--surface-subtle)]/70 border-t border-[var(--border-hairline)] shrink-0 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectForAnalysis(job);
                }}
                className="kl-btn kl-btn--sm flex-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> تحلیل هوشمند
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectForProposal(job);
                }}
                className="kl-btn kl-btn--sm flex-1"
              >
                <FileText className="w-3.5 h-3.5" /> پیشنهاد قیمت
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectForCoding(job);
                }}
                className="kl-btn kl-btn--primary kl-btn--sm flex-1"
              >
                <Terminal className="w-3.5 h-3.5" /> کارگاه کد
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
