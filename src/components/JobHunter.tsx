import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  ExternalLink,
  Sparkles,
  FileText,
  Clock,
  UserCheck,
  Plus,
  Globe,
  FileCode,
  RefreshCw,
  Link2,
  Pin,
  Trash2,
  Gem,
  Target,
  Layers,
  ShieldCheck,
  Terminal,
  ChevronDown,
  ChevronUp,
  X,
  Tag,
  Hash,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  DollarSign,
  TrendingUp,
  Star,
  Eye,
  EyeOff,
  Copy,
  Check,
  LayoutGrid,
  List,
  Maximize2,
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
  SortConfig,
  DEFAULT_SORT,
  sortJobs as sortJobsPure,
  nextSortConfig,
  readStoredSort,
  writeStoredSort,
  parsePostedTimeMinutes,
  formatRelativeMinutes,
} from '../utils/jobSort';

type RelevanceFilterMode = 'relevant' | 'prime' | 'saved' | 'all';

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
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [expandedAll, setExpandedAll] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inspectingJob, setInspectingJob] = useState<FreelanceJob | null>(null);
  const [viewDensity, setViewDensity] = useState<'cards' | 'compact'>('cards');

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

  const applySort = (next: SortConfig) => {
    setSortConfig(next);
    if (typeof window !== 'undefined') writeStoredSort(window.localStorage, next);
  };

  const setSort = (by: SortBy) => applySort(nextSortConfig(sortConfig, by));
  const toggleDir = () => applySort({ ...sortConfig, dir: sortConfig.dir === 'asc' ? 'desc' : 'asc' });
  const resetSort = () => applySort(DEFAULT_SORT);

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

  const hiddenJunkCount = useMemo(
    () => enrichedJobs.filter((j) => !j.isManual && !j.pinned && j.relevanceTier === 'junk').length,
    [enrichedJobs],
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

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = id;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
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

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto">
      {/* ── Architectural Control Surface ── */}
      <div className="kl-panel overflow-hidden">
        {/* Top Utility Strip */}
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-[14px] font-bold tracking-tight text-[var(--text-primary)] truncate">
              رادار هوشمند شکار پروژه‌ها
            </h1>
            <span className="text-[12px] font-medium text-[var(--text-muted)] tabular-nums shrink-0">
              {sortedJobs.length.toLocaleString('fa-IR')} پروژه
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewDensity((d) => (d === 'cards' ? 'compact' : 'cards'))}
              className="kl-btn kl-btn--ghost !h-8 !px-2.5 !text-[11.5px]"
              title={viewDensity === 'cards' ? 'نمای متراکم' : 'نمای کارت‌ها'}
            >
              {viewDensity === 'cards' ? <List className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{viewDensity === 'cards' ? 'نمای متراکم' : 'نمای کارت‌ها'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={`kl-btn !h-8 !px-2.5 !text-[11.5px] ${
                showFilters || activeAdvancedFilterCount > 0 ? 'kl-btn--subtle !border-indigo-500/40 !text-indigo-600 dark:!text-indigo-300' : 'kl-btn--ghost'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فیلترها</span>
              {activeAdvancedFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-semibold tabular-nums">
                  {activeAdvancedFilterCount}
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
              className="kl-btn kl-btn--primary !h-8 !px-3 !text-[11.5px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>افزودن پروژه جدید</span>
            </button>
          </div>
        </div>

        {/* Search + Relevance Segmented Control */}
        <div className="p-3.5 flex flex-col lg:flex-row lg:items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="مثلاً: ربات تلگرام، FastAPI، Pandas..."
              aria-label="جستجو در عنوان و مهارت‌ها"
              className="kl-input !h-9 pr-9 pl-8 text-[12.5px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute left-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-card)] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--surface-card)] border border-[var(--border-hairline)]">
              {(
                [
                  { k: 'relevant', label: `مرتبط (${relevantCount})`, icon: Target },
                  { k: 'prime', label: `طلایی (${primeCount})`, icon: Gem },
                  { k: 'saved', label: `گاوصندوق (${savedCount})`, icon: Pin },
                  { k: 'all', label: `همه (${enrichedJobs.length})`, icon: Layers },
                ] as const
              ).map((f) => {
                const active = relevanceFilter === f.k;
                return (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setRelevanceFilter(f.k)}
                    aria-pressed={active}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold transition-all tabular-nums ${
                      active
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <f.icon className="w-3.5 h-3.5" />
                    <span>{f.label}</span>
                  </button>
                );
              })}
            </div>

            {hiddenJunkCount > 0 && relevanceFilter !== 'all' && (
              <span className="hidden xl:inline-flex items-center px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                {hiddenJunkCount.toLocaleString('fa-IR')} مورد نامرتبط پنهان شد
              </span>
            )}
          </div>
        </div>

        {/* Sort & Bulk Expand Strip */}
        <div className="px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11.5px]">
          <span className="text-[11px] font-semibold text-[var(--text-muted)] flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" /> مرتب‌سازی:
          </span>

          <button
            type="button"
            onClick={() => setSort('time')}
            aria-pressed={sortConfig.by === 'time'}
            className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium flex items-center gap-1.5 transition-colors ${
              sortConfig.by === 'time'
                ? 'bg-[var(--text-primary)] text-[var(--surface-card)] border-transparent'
                : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>زمان انتشار</span>
            {sortConfig.by === 'time' &&
              (sortConfig.dir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
          </button>

          <button
            type="button"
            onClick={() => setSort('type')}
            aria-pressed={sortConfig.by === 'type'}
            className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium flex items-center gap-1.5 transition-colors ${
              sortConfig.by === 'type'
                ? 'bg-indigo-600 text-white border-transparent'
                : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Tag className="w-3.5 h-3.5" />
            <span>نوع / دسته‌بندی</span>
            {sortConfig.by === 'type' &&
              (sortConfig.dir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
          </button>

          <button
            type="button"
            onClick={() => setSort('price')}
            aria-pressed={sortConfig.by === 'price'}
            className={`px-2.5 py-1 rounded-lg border text-[11.5px] font-medium flex items-center gap-1.5 transition-colors ${
              sortConfig.by === 'price'
                ? 'bg-emerald-600 text-white border-transparent'
                : 'bg-[var(--surface-card)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>قیمت / بودجه</span>
            {sortConfig.by === 'price' &&
              (sortConfig.dir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
          </button>

          <button
            type="button"
            onClick={toggleDir}
            className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] font-medium flex items-center gap-1 transition-colors"
            title="تغییر جهت مرتب‌سازی"
          >
            {sortConfig.dir === 'desc' ? (
              <>
                <ArrowDown className="w-3.5 h-3.5" />
                {sortConfig.by === 'time'
                  ? 'جدیدترین → قدیمی‌ترین'
                  : sortConfig.by === 'price'
                    ? 'گران‌ترین → ارزان‌ترین'
                    : 'نزولی (ی → آ)'}
              </>
            ) : (
              <>
                <ArrowUp className="w-3.5 h-3.5" />
                {sortConfig.by === 'time'
                  ? 'قدیمی‌ترین → جدیدترین'
                  : sortConfig.by === 'price'
                    ? 'ارزان‌ترین → گران‌ترین'
                    : 'صعودی (آ → ی)'}
              </>
            )}
          </button>

          {sortConfig.by !== 'default' && (
            <button
              type="button"
              onClick={resetSort}
              className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium transition-colors"
            >
              بازنشانی
            </button>
          )}

          <div className="flex items-center gap-1.5 mr-auto">
            <button
              type="button"
              onClick={() => setExpandedAll((v) => !v)}
              className="px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] font-medium flex items-center gap-1.5 transition-colors"
            >
              {expandedAll ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" /> بستن همه
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" /> بازکردن همه جزئیات
                </>
              )}
            </button>
          </div>
        </div>

        {/* Progressive Advanced Filters Drawer */}
        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70"
            >
              <div className="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">پلتفرم مبدا</span>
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
                        className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-medium transition-colors ${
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

                <div className="md:col-span-7">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">دسته‌بندی تخصصی</span>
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
                  <div className="flex flex-wrap gap-1.5 max-h-[96px] overflow-y-auto kl-scroll pl-1">
                    {[
                      { key: 'all', label: 'همه' } as any,
                      ...ALL_CATEGORIES.filter((c) => c.key !== 'other').map((c) => ({ key: c.key, label: c.fa })),
                    ].map((cat: any) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setSelectedCategory(cat.key)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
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

      {/* ── Project Feed Grid / List ── */}
      <div
        className={
          viewDensity === 'compact'
            ? 'grid grid-cols-1 gap-2.5'
            : 'grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5'
        }
      >
        {sortedJobs.length === 0 ? (
          <div className="md:col-span-2 2xl:col-span-3 kl-panel p-12 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
              <Search className="w-6 h-6" />
            </div>
            <p className="text-[14px] font-bold text-[var(--text-primary)]">هیچ پروژه‌ای مطابق فیلترها یافت نشد</p>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">فیلترهای فعلی را پاک کنید یا عبارت جست‌وجو را تغییر دهید.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedPlatform('all');
                setSelectedCategory('all');
                setRelevanceFilter('relevant');
              }}
              className="mt-4 kl-btn kl-btn--subtle kl-btn--sm"
            >
              بازنشانی فیلترها
            </button>
          </div>
        ) : (
          sortedJobs.map((job) => {
            const isProtected = Boolean(job.isManual || job.pinned);
            const isExpanded = expandedAll || expandedJobId === job.id;
            const timeMins = parsePostedTimeMinutes(job.postedTime, job.scrapedAt);
            const isCompact = viewDensity === 'compact' && !isExpanded;
            const catText = categoryLabel(job.categoryKey) || job.category;

            return (
              <article
                key={job.id}
                data-testid="job-card"
                className={`kl-card kl-job-card job-brutal flex flex-col p-4 ${
                  isProtected ? 'kl-card--pinned' : job.relevanceTier === 'prime' ? 'kl-card--prime' : ''
                } ${isExpanded && viewDensity === 'cards' ? 'xl:col-span-2' : ''}`}
              >
                {/* Unboxed typographic metadata + budget row */}
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11.5px] text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">{job.platform}</span>
                    <span className="text-[var(--text-muted)]">·</span>
                    <span className="truncate max-w-[140px]">{catText}</span>
                    <span className="hidden sm:inline text-[var(--text-muted)]">·</span>
                    <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] tabular-nums">
                      {timeMins < 1440 ? formatRelativeMinutes(timeMins) : job.postedTime}
                    </span>
                    {isProtected && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 mr-1">
                        <ShieldCheck className="w-3 h-3" /> دائمی
                      </span>
                    )}
                    {job.relevanceTier === 'prime' && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400 mr-1">
                        <Gem className="w-3 h-3" /> طلایی
                      </span>
                    )}
                  </div>

                  <span className="shrink-0 font-bold text-[12.5px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {job.budgetFormatted}
                  </span>
                </div>

                {/* Title + quick expand */}
                <div className="pt-3 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2.5">
                    <h3 className="text-[13.5px] font-bold leading-6 text-[var(--text-primary)] flex-1">
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={() => setInspectingJob(job)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setInspectingJob(job);
                          }
                        }}
                        className="cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors focus:outline-none line-clamp-2"
                        title="باز کردن پنل بازرسی سریع"
                      >
                        {job.title}
                      </span>
                    </h3>

                    <button
                      type="button"
                      onClick={() => setExpandedJobId(isExpanded && !expandedAll ? null : job.id)}
                      className={`shrink-0 w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                        isExpanded
                          ? 'bg-indigo-600 text-white border-transparent'
                          : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                      title={isExpanded ? 'بستن جزئیات' : 'نمایش جزئیات کامل'}
                      aria-label={isExpanded ? 'بستن جزئیات' : 'نمایش جزئیات کامل'}
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Relevance hint + tags summary */}
                  {!isCompact && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.tags.slice(0, 3).map((t, idx) => (
                          <span key={idx} className="kl-tag">
                            {t}
                          </span>
                        ))}
                        {job.tags.length > 3 && (
                          <span className="text-[10.5px] font-medium text-[var(--text-muted)] tabular-nums">
                            +{job.tags.length - 3}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                        {job.proposalsCount.toLocaleString('fa-IR')} پیشنهاد
                      </span>
                    </div>
                  )}

                  {/* Collapsed preview */}
                  {!isExpanded && !isCompact && (
                    <p className="mt-2 text-[12px] leading-6 text-[var(--text-secondary)] line-clamp-2">
                      {job.description}
                    </p>
                  )}

                  {/* Expanded Details */}
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.16 }}
                      className="mt-3 space-y-3"
                    >
                      <p className="text-[12.5px] leading-7 text-[var(--text-primary)] bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-xl p-3.5 whitespace-pre-wrap">
                        {job.description}
                      </p>

                      {/* 4-cell metadata grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
                        <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg p-2.5">
                          <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                            <UserCheck className="w-3 h-3" /> کارفرما
                          </div>
                          <div className="font-semibold text-[var(--text-primary)] mt-1 truncate">{job.clientName}</div>
                          <div className="flex items-center gap-1 mt-0.5 text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
                            <Star className="w-3 h-3 fill-current" /> {job.clientRating}
                            <span className="text-[var(--text-muted)]">({job.clientReviews})</span>
                          </div>
                        </div>

                        <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg p-2.5">
                          <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                            <Clock className="w-3 h-3" /> مهلت
                          </div>
                          <div className="font-semibold text-[var(--text-primary)] mt-1">{job.deadline}</div>
                          <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">ارسال: {job.postedTime}</div>
                        </div>

                        <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg p-2.5">
                          <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                            <DollarSign className="w-3 h-3" /> بودجه
                          </div>
                          <div className="font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                            {job.budgetFormatted}
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                            میانگین: {job.avgBid.toLocaleString('fa-IR')} ت
                          </div>
                        </div>

                        <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-lg p-2.5">
                          <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                            <Hash className="w-3 h-3" /> شناسه
                          </div>
                          <div className="font-mono text-[10.5px] text-[var(--text-primary)] mt-1 truncate flex items-center gap-1">
                            {job.id.slice(0, 14)}
                            <button
                              type="button"
                              onClick={() => handleCopyId(job.id)}
                              className="p-0.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-indigo-500/50 transition-colors"
                              aria-label="کپی شناسه"
                            >
                              {copiedId === job.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                          <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                            {job.proposalsCount} پیشنهاد
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.tags.map((t, idx) => (
                          <span key={idx} className="kl-tag">
                            {t}
                          </span>
                        ))}
                        {job.relevanceReason && (
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 px-2 py-0.5">
                            ✦ {job.relevanceReason}
                          </span>
                        )}
                        {job.source && (
                          <span className="text-[10.5px] font-mono text-[var(--text-muted)] mr-auto">
                            {job.source}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )}

                  {/* Card Footer Actions */}
                  <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInspectingJob(job)}
                      className="kl-btn kl-btn--ghost !h-7 !px-2 !text-[11px]"
                      title="بازرسی سریع پروژه"
                    >
                      <Maximize2 className="w-3 h-3" /> بازرسی
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectJobForAnalysis(job)}
                      className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
                    >
                      <Sparkles className="w-3 h-3 text-indigo-500" /> تحلیل
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectJobForProposal(job)}
                      className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
                    >
                      <FileText className="w-3 h-3" /> پروپوزال
                    </button>
                    {job.url && (
                      <a
                        href={job.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="kl-btn kl-btn--ghost !h-7 !px-2 !text-[11px]"
                      >
                        <ExternalLink className="w-3 h-3" /> آگهی
                      </a>
                    )}

                    <div className="flex items-center gap-1 mr-auto">
                      <button
                        type="button"
                        onClick={() => onTogglePinJob(job.id)}
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                          isProtected
                            ? 'bg-indigo-600 text-white border-transparent'
                            : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                          className="w-7 h-7 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 flex items-center justify-center hover:bg-red-600 hover:text-white transition-colors"
                          title="حذف از گاوصندوق"
                          aria-label="حذف از گاوصندوق"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectJobForCoding(job)}
                        className="kl-btn kl-btn--primary !h-7 !px-2.5 !text-[11px]"
                      >
                        <Terminal className="w-3 h-3" /> استودیو <ArrowLeft className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Add Manual / URL / HTML Modal (using modern BrutalModal shell) */}
      <BrutalModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="افزودن پروژه به گاوصندوق دائمی"
        subtitle="استخراج خودکار از لینک، سورس HTML یا ثبت دستی"
        icon={<Globe className="w-4 h-4 text-indigo-500" />}
        maxWidth="max-w-[680px]"
      >
        <div className="space-y-4">
          {/* Segmented Modal Tabs */}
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
