import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Sparkles,
  FileText,
  Plus,
  Globe,
  FileCode,
  RefreshCw,
  Link2,
  Pin,
  Trash2,
  Terminal,
  ChevronDown,
  ChevronUp,
  X,
  LayoutGrid,
  List,
  SlidersHorizontal,
} from 'lucide-react';
import { FreelanceJob, PlatformKey, CategoryKey } from '../types';
import { ALL_CATEGORIES, categoryLabel, detectCategory } from '../../shared/taxonomy';
import { evaluateProjectRelevance } from '../../shared/relevanceEngine';
import { buildJobsFromRows, fetchHtmlSmart, parsePlatformHtmlClient } from '../services/standaloneFeed';
import { ProjectInspectorDrawer } from './ProjectInspectorDrawer';
import { BrutalModal } from './brutalist/Modal';
import {
  SortBy,
  SortDir,
  SortConfig,
  sortJobs as sortJobsPure,
  readStoredSort,
  writeStoredSort,
  parsePostedTimeMinutes,
  formatRelativeMinutes,
} from '../utils/jobSort';

type RelevanceFilterMode = 'relevant' | 'prime' | 'saved' | 'all';
type JobViewMode = 'list' | 'cards';

const VIEW_STORAGE_KEY = 'konklancer_job_view';
const PAGE_SIZE = 50;

function readStoredView(): JobViewMode {
  if (typeof window === 'undefined') return 'list';
  try {
    const val = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return val === 'cards' ? 'cards' : 'list';
  } catch {
    return 'list';
  }
}

function writeStoredView(mode: JobViewMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
  } catch {
    /* ignore storage errors */
  }
}

function formatCompactTime(postedTime: string, scrapedAt?: string): string {
  const timeMins = parsePostedTimeMinutes(postedTime, scrapedAt);
  if (!Number.isFinite(timeMins) || timeMins >= 1440) return postedTime;
  return formatRelativeMinutes(timeMins);
}

interface JobHunterProps {
  jobs: FreelanceJob[];
  onSelectJobForAnalysis: (job: FreelanceJob) => void;
  onSelectJobForProposal: (job: FreelanceJob) => void;
  onSelectJobForCoding: (job: FreelanceJob) => void;
  onAddNewManualJob: (job: Partial<FreelanceJob>) => Promise<void> | void;
  onTogglePinJob: (jobId: string) => void;
  onDeleteManualJob: (jobId: string) => void;
}

export const JobHunter: React.FC<JobHunterProps> = ({
  jobs,
  onSelectJobForAnalysis,
  onSelectJobForProposal,
  onSelectJobForCoding,
  onAddNewManualJob,
  onTogglePinJob,
  onDeleteManualJob,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformKey>('all');
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey>('all');
  const [relevanceFilter, setRelevanceFilter] = useState<RelevanceFilterMode>('relevant');
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState<JobViewMode>(() => readStoredView());
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [inspectingJob, setInspectingJob] = useState<FreelanceJob | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [modalTab, setModalTab] = useState<'url' | 'html' | 'manual'>('url');
  const [urlInput, setUrlInput] = useState('https://ponisha.ir');
  const [isUrlScraping, setIsUrlScraping] = useState(false);
  const [urlScrapeResult, setUrlScrapeResult] = useState<{ success: boolean; message: string; count?: number } | null>(null);
  const [htmlInput, setHtmlInput] = useState('');
  const [htmlPlatform, setHtmlPlatform] = useState('ponisha');
  const [isHtmlScraping, setIsHtmlScraping] = useState(false);
  const [htmlScrapeResult, setHtmlScrapeResult] = useState<{ success: boolean; message: string; count?: number } | null>(null);
  const [manualTitle, setManualTitle] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualBudget, setManualBudget] = useState('5000000');
  const [manualPlatform, setManualPlatform] = useState('پونیشا');

  const [sortConfig, setSortConfig] = useState<SortConfig>(() =>
    readStoredSort(typeof window !== 'undefined' ? window.localStorage : null),
  );

  useEffect(() => {
    const onQuickFilter = (e: Event) => {
      const detail = (e as CustomEvent<{ platform?: string; search?: string }>).detail || {};
      if (detail.platform) {
        setSelectedPlatform(detail.platform as PlatformKey);
        setShowFilters(true);
      }
      if (detail.search !== undefined) {
        setSearchQuery(detail.search);
      }
    };
    window.addEventListener('konklancer:quick-filter', onQuickFilter);
    return () => window.removeEventListener('konklancer:quick-filter', onQuickFilter);
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchQuery, selectedPlatform, selectedCategory, relevanceFilter, sortConfig.by, sortConfig.dir]);

  const changeViewMode = (mode: JobViewMode) => {
    setViewMode(mode);
    writeStoredView(mode);
  };

  const applySort = (next: SortConfig) => {
    setSortConfig(next);
    if (typeof window !== 'undefined') writeStoredSort(window.localStorage, next);
  };

  const handleSortSelect = (value: string) => {
    const [byRaw, dirRaw] = value.split(':');
    const by: SortBy =
      byRaw === 'time' || byRaw === 'price' || byRaw === 'type' ? byRaw : 'default';
    const dir: SortDir = dirRaw === 'asc' ? 'asc' : 'desc';
    applySort({ by, dir });
  };

  const sortSelectValue = sortConfig.by === 'default' ? 'default:desc' : `${sortConfig.by}:${sortConfig.dir}`;

  const enrichedJobs = useMemo(
    () =>
      jobs.map((job) => {
        if (job.relevanceTier) return job;
        const rel = evaluateProjectRelevance(job.title, job.description, job.categoryKey, job.tags);
        return {
          ...job,
          relevanceTier: rel.tier,
          relevanceScore: rel.relevanceScore,
          relevanceReason: rel.reason,
        };
      }),
    [jobs],
  );

  const primeCount = useMemo(
    () => enrichedJobs.filter((j) => j.isManual || j.pinned || j.relevanceTier === 'prime').length,
    [enrichedJobs],
  );
  const savedCount = useMemo(() => enrichedJobs.filter((j) => j.isManual || j.pinned).length, [enrichedJobs]);
  const relevantCount = useMemo(
    () => enrichedJobs.filter((j) => j.isManual || j.pinned || j.relevanceTier !== 'junk').length,
    [enrichedJobs],
  );

  const activeAdvancedFilterCount =
    (selectedPlatform !== 'all' ? 1 : 0) + (selectedCategory !== 'all' ? 1 : 0);

  const filteredJobs = useMemo(
    () =>
      enrichedJobs.filter((job) => {
        const isSaved = Boolean(job.isManual || job.pinned);
        if (relevanceFilter === 'saved' && !isSaved) return false;
        if (relevanceFilter === 'prime' && !isSaved && job.relevanceTier !== 'prime') return false;
        if (relevanceFilter === 'relevant' && !isSaved && job.relevanceTier === 'junk') return false;
        const q = searchQuery.trim().toLowerCase();
        const matchesSearch =
          !q ||
          job.title.toLowerCase().includes(q) ||
          job.description.toLowerCase().includes(q) ||
          job.tags.some((t) => t.toLowerCase().includes(q)) ||
          job.category.toLowerCase().includes(q);
        const matchesPlatform = selectedPlatform === 'all' || job.platformKey === selectedPlatform;
        const matchesCategory = selectedCategory === 'all' || job.categoryKey === selectedCategory;
        return matchesSearch && matchesPlatform && matchesCategory;
      }),
    [enrichedJobs, relevanceFilter, searchQuery, selectedPlatform, selectedCategory],
  );

  const sortedJobs = useMemo(() => sortJobsPure(filteredJobs, sortConfig), [filteredJobs, sortConfig]);
  const displayedJobs = useMemo(() => sortedJobs.slice(0, visibleCount), [sortedJobs, visibleCount]);
  const remainingCount = Math.max(0, sortedJobs.length - displayedJobs.length);

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedPlatform('all');
    setSelectedCategory('all');
    setRelevanceFilter('relevant');
  };

  const handleCreateManualJob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim() || !manualDesc.trim()) return;
    const budgetNum = parseInt(manualBudget, 10) || 5000000;
    const detected = detectCategory(manualTitle, manualDesc);
    onAddNewManualJob({
      id: `manual-${Date.now()}`,
      title: manualTitle.trim(),
      description: manualDesc.trim(),
      budget: budgetNum,
      budgetFormatted: `${budgetNum.toLocaleString('fa-IR')} تومان`,
      platform: manualPlatform,
      platformKey: manualPlatform.includes('کارلانسر')
        ? 'karlancer'
        : manualPlatform.includes('پارس')
          ? 'parskoders'
          : 'ponisha',
      clientName: 'کارفرمای اختصاصی',
      clientRating: 5.0,
      clientReviews: 10,
      deadline: 'امروز',
      postedTime: 'هم‌اکنون',
      category: categoryLabel(detected.key),
      categoryKey: detected.key,
      tags: [detected.key, 'Manual Vault'],
      proposalsCount: 0,
      avgBid: budgetNum,
      status: 'new',
      isManual: true,
      pinned: true,
    });
    setManualTitle('');
    setManualDesc('');
    setShowAddModal(false);
  };

  const handleScrapeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    setIsUrlScraping(true);
    setUrlScrapeResult(null);
    try {
      const targetUrl = urlInput.trim();
      const html = await fetchHtmlSmart(targetUrl);
      if (html) {
        const host = targetUrl.toLowerCase();
        const src = host.includes('ponisha_ir')
          ? 'telegram:ponisha_ir'
          : host.includes('ponisha')
            ? 'ponisha'
            : host.includes('karlancer')
              ? 'karlancer'
              : host.includes('t.me/') || host.includes('telegram.me/')
                ? `telegram:${targetUrl.split('/').filter(Boolean).pop()?.split('?')[0]}`
                : 'parscoders';
        const rows = parsePlatformHtmlClient(html, src, targetUrl);
        const { jobs: built } = buildJobsFromRows(rows);
        for (const j of built) await onAddNewManualJob({ ...j, isManual: true, pinned: true });
        setUrlScrapeResult({
          success: built.length > 0,
          count: built.length,
          message:
            built.length > 0
              ? `${built.length.toLocaleString('fa-IR')} پروژه استخراج و به گاوصندوق دائمی اضافه شد.`
              : 'صفحه خوانده شد اما کارت پروژه‌ای یافت نشد؛ از تب HTML یا ثبت دستی استفاده کنید.',
        });
        return;
      }
      setUrlScrapeResult({
        success: false,
        message: 'اتصال مستقیم برقرار نشد؛ لطفاً سورس HTML را در تب دوم وارد کنید یا دستی ثبت نمایید.',
      });
    } catch (err: any) {
      setUrlScrapeResult({ success: false, message: err.message || 'خطا در استخراج' });
    } finally {
      setIsUrlScraping(false);
    }
  };

  const handleScrapeHtml = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!htmlInput.trim()) return;
    setIsHtmlScraping(true);
    setHtmlScrapeResult(null);
    try {
      const base =
        htmlPlatform === 'ponisha'
          ? 'https://ponisha.ir'
          : htmlPlatform === 'karlancer'
            ? 'https://www.karlancer.com'
            : 'https://parscoders.com';
      const rows = parsePlatformHtmlClient(htmlInput.trim(), htmlPlatform, base);
      const { jobs: built } = buildJobsFromRows(rows);
      for (const j of built) await onAddNewManualJob({ ...j, isManual: true, pinned: true });
      setHtmlScrapeResult({
        success: built.length > 0,
        count: built.length,
        message:
          built.length > 0
            ? `${built.length.toLocaleString('fa-IR')} پروژه از HTML استخراج شد.`
            : 'کارت پروژه‌ای تشخیص داده نشد.',
      });
      if (built.length > 0) setHtmlInput('');
    } catch (err: any) {
      setHtmlScrapeResult({ success: false, message: err.message || 'خطا در پردازش HTML' });
    } finally {
      setIsHtmlScraping(false);
    }
  };

  const handleRowKeyDown = (e: React.KeyboardEvent, job: FreelanceJob) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setInspectingJob(job);
    }
  };

  return (
    <div className="space-y-3.5 max-w-[1440px] mx-auto">
      {/* ── Calm 2-Row Control Panel ── */}
      <div className="kl-panel overflow-hidden">
        {/* Row 1: Title + View Toggle + Filters + Primary CTA */}
        <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-[14.5px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              رادار پروژه‌ها
            </h1>
            <span className="text-[12px] font-medium text-[var(--text-muted)] tabular-nums whitespace-nowrap">
              {sortedJobs.length.toLocaleString('fa-IR')} مورد
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]"
              role="group"
              aria-label="حالت نمایش"
            >
              <button
                type="button"
                onClick={() => changeViewMode('list')}
                aria-pressed={viewMode === 'list'}
                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'list'
                    ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>فهرست</span>
              </button>
              <button
                type="button"
                onClick={() => changeViewMode('cards')}
                aria-pressed={viewMode === 'cards'}
                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === 'cards'
                    ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>شبکه</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={`kl-btn !h-8 !px-2.5 !text-[11.5px] whitespace-nowrap shrink-0 ${
                showFilters || activeAdvancedFilterCount > 0
                  ? 'kl-btn--subtle !border-indigo-500/35 !text-indigo-600 dark:!text-indigo-300'
                  : 'kl-btn--ghost'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فیلترها</span>
              {activeAdvancedFilterCount > 0 && (
                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
                  ({activeAdvancedFilterCount.toLocaleString('fa-IR')})
                </span>
              )}
              {showFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddModal(true);
                setModalTab('url');
                setUrlScrapeResult(null);
                setHtmlScrapeResult(null);
              }}
              className="kl-btn kl-btn--primary !h-8 !px-3 !text-[11.5px] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>افزودن پروژه</span>
            </button>
          </div>
        </div>

        {/* Row 2: Search + Relevance Segments + Sort Select */}
        <div className="px-4 py-2.5 flex flex-col lg:flex-row lg:items-center gap-2.5 bg-[var(--surface-subtle)]/40">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در عنوان، مهارت یا دسته‌بندی..."
              aria-label="جستجو در عنوان و مهارت‌ها"
              className="kl-input !h-8 pr-8 pl-8 text-[12px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute left-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-card)] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <div
              className="inline-flex items-center p-0.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-hairline)] overflow-x-auto max-w-full"
              role="group"
              aria-label="فیلتر مرتبط‌بودن"
            >
              {(
                [
                  { k: 'relevant', label: 'مرتبط', count: relevantCount },
                  { k: 'prime', label: 'طلایی', count: primeCount },
                  { k: 'saved', label: 'ذخیره‌شده', count: savedCount },
                  { k: 'all', label: 'همه', count: enrichedJobs.length },
                ] as const
              ).map((f) => {
                const active = relevanceFilter === f.k;
                return (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setRelevanceFilter(f.k)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11.5px] font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className={active ? 'text-indigo-100 text-[10.5px]' : 'text-[var(--text-muted)] text-[10.5px]'}>
                      {f.count.toLocaleString('fa-IR')}
                    </span>
                  </button>
                );
              })}
            </div>

            <select
              value={sortSelectValue}
              onChange={(e) => handleSortSelect(e.target.value)}
              aria-label="مرتب‌سازی پروژه‌ها"
              className="kl-select !w-auto !h-8 !py-0 !pl-7 !pr-2.5 text-[11.5px] font-medium shrink-0"
            >
              <option value="default:desc">مرتب‌سازی: پیش‌فرض</option>
              <option value="time:desc">زمان: جدیدترین</option>
              <option value="time:asc">زمان: قدیمی‌ترین</option>
              <option value="price:desc">بودجه: بیشترین</option>
              <option value="price:asc">بودجه: کمترین</option>
              <option value="type:asc">دسته‌بندی: آ-ی</option>
              <option value="type:desc">دسته‌بندی: ی-آ</option>
            </select>
          </div>
        </div>

        {/* Progressive Advanced Filters Drawer */}
        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="overflow-hidden border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50"
            >
              <div className="px-4 py-3 grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-4">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">پلتفرم</span>
                    {selectedPlatform !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedPlatform('all')}
                        className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        پاک کردن
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: 'all', label: 'همه' },
                        { key: 'ponisha', label: 'پونیشا' },
                        { key: 'karlancer', label: 'کارلانسر' },
                        { key: 'parskoders', label: 'پارس‌کدرز' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setSelectedPlatform(item.key)}
                        className={`h-7 px-2.5 rounded-md border text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                          selectedPlatform === item.key
                            ? 'bg-indigo-600 text-white border-transparent'
                            : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-8">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">دسته‌بندی</span>
                    {selectedCategory !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedCategory('all')}
                        className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        پاک کردن
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-[88px] overflow-y-auto kl-scroll pl-1">
                    {[
                      { key: 'all', label: 'همه' } as { key: CategoryKey; label: string },
                      ...ALL_CATEGORIES.filter((c) => c.key !== 'other').map((c) => ({
                        key: c.key as CategoryKey,
                        label: c.fa,
                      })),
                    ].map((cat) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setSelectedCategory(cat.key)}
                        className={`h-7 px-2.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                          selectedCategory === cat.key
                            ? 'bg-indigo-600 text-white border-transparent'
                            : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Empty State ── */}
      {sortedJobs.length === 0 ? (
        <div className="kl-panel p-12 text-center">
          <div className="w-11 h-11 mx-auto rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)] flex items-center justify-center mb-3">
            <Search className="w-5 h-5" />
          </div>
          <p className="text-[14px] font-semibold text-[var(--text-primary)]">
            هیچ پروژه‌ای مطابق فیلترهای فعلی یافت نشد
          </p>
          <p className="mt-1 text-[12px] text-[var(--text-muted)]">
            عبارت جستجو یا فیلترها را تغییر دهید تا موارد بیشتری نمایش داده شوند.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="mt-4 kl-btn kl-btn--subtle kl-btn--sm"
          >
            بازنشانی فیلترها
          </button>
        </div>
      ) : viewMode === 'list' ? (
        /* ── Default Flat List View (Zero Nested Cards) ── */
        <div className="kl-panel overflow-hidden">
          {displayedJobs.map((job) => {
            const isProtected = Boolean(job.isManual || job.pinned);
            const isPrime = job.relevanceTier === 'prime';
            const catText = categoryLabel(job.categoryKey) || job.category;
            const timeText = formatCompactTime(job.postedTime, job.scrapedAt);
            const previewSkills = job.tags.slice(0, 2);

            return (
              <article
                key={job.id}
                data-testid="job-card"
                role="button"
                tabIndex={0}
                onClick={() => setInspectingJob(job)}
                onKeyDown={(e) => handleRowKeyDown(e, job)}
                className="kl-row group px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 cursor-pointer focus-visible:outline-none focus-visible:bg-[var(--surface-subtle)]"
              >
                {/* Right: Title + Unboxed Metadata Line */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-[13.5px] font-semibold leading-6 text-[var(--text-primary)] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors truncate">
                      {job.title}
                    </h3>
                    {isProtected && (
                      <span className="shrink-0 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                        سنجاق
                      </span>
                    )}
                    {!isProtected && isPrime && (
                      <span className="shrink-0 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        طلایی
                      </span>
                    )}
                  </div>

                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-[var(--text-muted)]">
                    <span className="font-medium text-[var(--text-secondary)]">{job.platform}</span>
                    <span>·</span>
                    <span className="truncate max-w-[160px]">{catText}</span>
                    <span>·</span>
                    <span className="tabular-nums whitespace-nowrap">{timeText}</span>
                    <span>·</span>
                    <span className="tabular-nums whitespace-nowrap">
                      {job.proposalsCount.toLocaleString('fa-IR')} پیشنهاد
                    </span>
                    {previewSkills.length > 0 && (
                      <span className="hidden xl:inline text-[var(--text-muted)]">
                        · {previewSkills.join(' · ')}
                      </span>
                    )}
                  </div>
                </div>

                {/* Left: Budget + Calm Inline Actions */}
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="text-[13px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {job.budgetFormatted}
                  </span>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectJobForAnalysis(job)}
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-[var(--surface-card)] transition-colors sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                      title="تحلیل فنی"
                      aria-label="تحلیل فنی"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectJobForProposal(job)}
                      className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-card)] transition-colors sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                      title="نوشتن پروپوزال"
                      aria-label="نوشتن پروپوزال"
                    >
                      <FileText className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePinJob(job.id)}
                      className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors ${
                        isProtected
                          ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-card)] sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
                      }`}
                      title={isProtected ? 'برداشتن سنجاق' : 'سنجاق دائمی'}
                      aria-label={isProtected ? 'برداشتن سنجاق' : 'سنجاق دائمی'}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    {isProtected && (
                      <button
                        type="button"
                        onClick={() => onDeleteManualJob(job.id)}
                        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                        title="حذف از گاوصندوق"
                        aria-label="حذف از گاوصندوق"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectJobForCoding(job)}
                      className="kl-btn kl-btn--subtle kl-btn--sm !h-7 !px-2.5 !text-[11.5px] whitespace-nowrap shrink-0 group-hover:!bg-indigo-600 group-hover:!text-white group-hover:!border-transparent transition-colors"
                    >
                      <Terminal className="w-3 h-3" />
                      <span>استودیو</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* ── Clean 2-Column Editorial Grid View ── */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {displayedJobs.map((job) => {
            const isProtected = Boolean(job.isManual || job.pinned);
            const isPrime = job.relevanceTier === 'prime';
            const catText = categoryLabel(job.categoryKey) || job.category;
            const timeText = formatCompactTime(job.postedTime, job.scrapedAt);
            const descTrimmed = (job.description || '').trim();
            const showDesc = descTrimmed.length > 0 && descTrimmed !== job.title.trim();
            const previewSkills = job.tags.slice(0, 2);

            return (
              <article
                key={job.id}
                data-testid="job-card"
                role="button"
                tabIndex={0}
                onClick={() => setInspectingJob(job)}
                onKeyDown={(e) => handleRowKeyDown(e, job)}
                className={`kl-card group flex flex-col p-4 cursor-pointer focus-visible:outline-none focus-visible:border-indigo-500 ${
                  isProtected ? 'kl-card--pinned' : isPrime ? 'kl-card--prime' : ''
                }`}
              >
                {/* Zone 1: Unboxed Metadata + Budget */}
                <div className="flex items-center justify-between gap-3 text-[11.5px]">
                  <div className="flex items-center gap-1.5 min-w-0 text-[var(--text-muted)]">
                    <span className="font-medium text-[var(--text-secondary)] shrink-0">{job.platform}</span>
                    <span>·</span>
                    <span className="truncate">{catText}</span>
                    <span className="hidden sm:inline">·</span>
                    <span className="hidden sm:inline tabular-nums shrink-0">{timeText}</span>
                    {isProtected && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                          سنجاق
                        </span>
                      </>
                    )}
                    {!isProtected && isPrime && (
                      <>
                        <span>·</span>
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                          طلایی
                        </span>
                      </>
                    )}
                  </div>

                  <span className="shrink-0 text-[13px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {job.budgetFormatted}
                  </span>
                </div>

                {/* Zone 2: Clean Title + Concise 1-line Description */}
                <div className="mt-2.5 flex-1 min-w-0">
                  <h3 className="text-[14px] font-semibold leading-6 text-[var(--text-primary)] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-2">
                    {job.title}
                  </h3>
                  {showDesc && (
                    <p className="mt-1 text-[12.5px] leading-6 text-[var(--text-secondary)] line-clamp-1">
                      {descTrimmed}
                    </p>
                  )}
                </div>

                {/* Zone 3: Hairline Footer (Single Line) */}
                <div className="mt-3.5 pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 text-[11.5px] text-[var(--text-muted)]">
                    <span className="tabular-nums whitespace-nowrap shrink-0">
                      {job.proposalsCount.toLocaleString('fa-IR')} پیشنهاد
                    </span>
                    {previewSkills.length > 0 && (
                      <span className="hidden sm:inline truncate">
                        · {previewSkills.join(' · ')}
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectJobForAnalysis(job)}
                      className="kl-btn kl-btn--ghost !h-7 !px-2 !text-[11px] whitespace-nowrap shrink-0"
                      title="تحلیل فنی"
                    >
                      <Sparkles className="w-3 h-3 text-indigo-500" />
                      <span className="hidden sm:inline">تحلیل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectJobForProposal(job)}
                      className="kl-btn kl-btn--ghost !h-7 !px-2 !text-[11px] whitespace-nowrap shrink-0"
                      title="نوشتن پروپوزال"
                    >
                      <FileText className="w-3 h-3" />
                      <span className="hidden sm:inline">پروپوزال</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePinJob(job.id)}
                      className={`w-7 h-7 rounded-md inline-flex items-center justify-center transition-colors shrink-0 ${
                        isProtected
                          ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                      title={isProtected ? 'برداشتن سنجاق' : 'سنجاق دائمی'}
                      aria-label={isProtected ? 'برداشتن سنجاق' : 'سنجاق دائمی'}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    {isProtected && (
                      <button
                        type="button"
                        onClick={() => onDeleteManualJob(job.id)}
                        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors shrink-0"
                        title="حذف از گاوصندوق"
                        aria-label="حذف از گاوصندوق"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectJobForCoding(job)}
                      className="kl-btn kl-btn--subtle kl-btn--sm !h-7 !px-2.5 !text-[11px] whitespace-nowrap shrink-0 group-hover:!bg-indigo-600 group-hover:!text-white group-hover:!border-transparent transition-colors"
                    >
                      <Terminal className="w-3 h-3" />
                      <span>استودیو</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ── Progressive Load More ── */}
      {remainingCount > 0 && (
        <div className="pt-1 pb-2 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
            className="kl-btn kl-btn--subtle !h-9 !px-5 !text-[12px] tabular-nums"
          >
            نمایش {Math.min(PAGE_SIZE, remainingCount).toLocaleString('fa-IR')} پروژه بعدی (
            {remainingCount.toLocaleString('fa-IR')} باقی‌مانده)
          </button>
        </div>
      )}

      {/* Add Manual / URL / HTML Modal */}
      <BrutalModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="افزودن پروژه به گاوصندوق دائمی"
        subtitle="استخراج خودکار از لینک، سورس HTML یا ثبت دستی"
        icon={<Globe className="w-4 h-4 text-indigo-500" />}
        maxWidth="max-w-[680px]"
      >
        <div className="space-y-4">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
            {(
              [
                { k: 'url', label: 'استخراج از URL', icon: Link2 },
                { k: 'html', label: 'ورود سورس HTML', icon: FileCode },
                { k: 'manual', label: 'ثبت دستی', icon: Plus },
              ] as const
            ).map((tab) => (
              <button
                key={tab.k}
                type="button"
                onClick={() => setModalTab(tab.k)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-all ${
                  modalTab === tab.k
                    ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-xs border border-[var(--border-hairline)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {modalTab === 'url' && (
            <form onSubmit={handleScrapeUrl} className="space-y-3">
              <div>
                <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  نشانی اینترنتی هدف (URL)
                </label>
                <input
                  type="url"
                  required
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://ponisha.ir/project/..."
                  dir="ltr"
                  className="kl-input font-mono text-[12.5px]"
                />
              </div>
              <button type="submit" disabled={isUrlScraping} className="w-full kl-btn kl-btn--primary">
                <RefreshCw className={`w-4 h-4 ${isUrlScraping ? 'animate-spin' : ''}`} />
                <span>{isUrlScraping ? 'در حال استخراج...' : 'استخراج و ثبت در گاوصندوق'}</span>
              </button>
              {urlScrapeResult && (
                <div
                  className={`p-3 rounded-xl border text-[12px] font-medium ${
                    urlScrapeResult.success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                  }`}
                >
                  {urlScrapeResult.message}
                </div>
              )}
            </form>
          )}

          {modalTab === 'html' && (
            <form onSubmit={handleScrapeHtml} className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-[12px] font-semibold text-[var(--text-secondary)]">پلتفرم سورس:</span>
                <select
                  value={htmlPlatform}
                  onChange={(e) => setHtmlPlatform(e.target.value)}
                  className="kl-select !w-auto !h-9"
                >
                  <option value="ponisha">پونیشا</option>
                  <option value="karlancer">کارلانسر</option>
                  <option value="parscoders">پارس‌کدرز</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  سورس HTML صفحه لیست پروژه‌ها
                </label>
                <textarea
                  rows={6}
                  required
                  value={htmlInput}
                  onChange={(e) => setHtmlInput(e.target.value)}
                  placeholder="HTML را پیست کنید..."
                  dir="ltr"
                  className="kl-input font-mono text-[12px] min-h-[150px]"
                />
              </div>
              <button type="submit" disabled={isHtmlScraping} className="w-full kl-btn kl-btn--primary">
                <RefreshCw className={`w-4 h-4 ${isHtmlScraping ? 'animate-spin' : ''}`} />
                <span>{isHtmlScraping ? 'در حال پردازش...' : 'استخراج از HTML'}</span>
              </button>
              {htmlScrapeResult && (
                <div
                  className={`p-3 rounded-xl border text-[12px] font-medium ${
                    htmlScrapeResult.success
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                  }`}
                >
                  {htmlScrapeResult.message}
                </div>
              )}
            </form>
          )}

          {modalTab === 'manual' && (
            <form onSubmit={handleCreateManualJob} className="space-y-3">
              <div>
                <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  عنوان پروژه *
                </label>
                <input
                  type="text"
                  required
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="مثلاً: طراحی بک‌اند ربات تلگرام..."
                  className="kl-input text-[13px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                    بودجه (تومان)
                  </label>
                  <input
                    type="number"
                    required
                    value={manualBudget}
                    onChange={(e) => setManualBudget(e.target.value)}
                    className="kl-input font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                    پلتفرم
                  </label>
                  <select
                    value={manualPlatform}
                    onChange={(e) => setManualPlatform(e.target.value)}
                    className="kl-select"
                  >
                    <option value="پونیشا">پونیشا</option>
                    <option value="کارلانسر">کارلانسر</option>
                    <option value="پارس‌کدرز">پارس‌کدرز</option>
                    <option value="کارفرمای مستقیم">مستقیم</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                  شرح پروژه *
                </label>
                <textarea
                  rows={4}
                  required
                  value={manualDesc}
                  onChange={(e) => setManualDesc(e.target.value)}
                  placeholder="توضیحات کارفرما..."
                  className="kl-input min-h-[100px] text-[13px]"
                />
              </div>
              <div className="flex gap-2.5 pt-1">
                <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 kl-btn kl-btn--subtle">
                  انصراف
                </button>
                <button type="submit" className="flex-1 kl-btn kl-btn--primary">
                  ثبت در گاوصندوق
                </button>
              </div>
            </form>
          )}
        </div>
      </BrutalModal>

      {/* Contextual Project Inspector Drawer */}
      <ProjectInspectorDrawer
        job={inspectingJob}
        isOpen={Boolean(inspectingJob)}
        onClose={() => setInspectingJob(null)}
        onSelectForAnalysis={(j) => {
          setInspectingJob(null);
          onSelectJobForAnalysis(j);
        }}
        onSelectForProposal={(j) => {
          setInspectingJob(null);
          onSelectJobForProposal(j);
        }}
        onSelectForCoding={(j) => {
          setInspectingJob(null);
          onSelectJobForCoding(j);
        }}
        onTogglePin={onTogglePinJob}
        onDeleteManual={onDeleteManualJob}
      />
    </div>
  );
};
