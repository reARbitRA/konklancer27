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
  Filter,
  Tag,
  Hash,
  Zap,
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

  // ── SORTING SYSTEM ──
  const [sortConfig, setSortConfig] = useState<SortConfig>(() =>
    readStoredSort(typeof window !== 'undefined' ? window.localStorage : null),
  );

  useEffect(() => {
    if (!showAddModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAddModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showAddModal]);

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
              ? `${built.length.toLocaleString('fa-IR')} پروژه استخراج و به گاوصندوق دائمی اضافه شد!`
              : 'صفحه خوانده شد اما کارت پروژه‌ای یافت نشد؛ از تب ۲ یا ۳ استفاده کنید.',
        });
        return;
      }
      setUrlScrapeResult({
        success: false,
        message: 'اتصال مستقیم برقرار نشد؛ لطفاً سورس HTML را در تب ۲ پیست کنید یا دستی ثبت نمایید.',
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
            ? `${built.length.toLocaleString('fa-IR')} پروژه از HTML استخراج شد!`
            : 'کارت پروژه‌ای تشخیص داده نشد.',
      });
      if (built.length > 0) setHtmlInput('');
    } catch (err: any) {
      setHtmlScrapeResult({ success: false, message: err.message || 'خطا در پردازش HTML' });
    } finally {
      setIsHtmlScraping(false);
    }
  };

  const sortLabel: Record<SortBy, string> = { default: 'پیش‌فرض', time: 'زمان', price: 'قیمت', type: 'نوع' };
  const activeSortSummary =
    sortConfig.by !== 'default' ? `● ${sortLabel[sortConfig.by]} ${sortConfig.dir === 'desc' ? '↓' : '↑'}` : '';

  return (
    <div className="space-y-3.5 max-w-[1600px] mx-auto">
      {/* ── UNIFIED RADAR CONTROL DOCK (Clutter-free, progressive disclosure) ── */}
      <div className="brutal-panel">
        {/* Top Bar */}
        <div className="brutal-header brutal-header--ink flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Zap className="w-4 h-4 text-[#FFDE03] shrink-0" />
            <span className="truncate">رادار هوشمند شکار و دسته‌بندی پروژه‌ها</span>
            <span className="px-2 py-0.5 bg-[#FFDE03] text-[#0a0a0a] border border-white text-[10px] font-black shrink-0">
              {sortedJobs.length.toLocaleString('fa-IR')} پروژه {activeSortSummary}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewDensity((d) => (d === 'cards' ? 'compact' : 'cards'))}
              className="px-2.5 py-1 bg-white text-[#0a0a0a] border-[2px] border-black text-[11px] font-black flex items-center gap-1 hover:bg-[#FFDE03] transition-colors"
              title={viewDensity === 'cards' ? 'تغییر به نمای متراکم' : 'تغییر به نمای کارت‌ها'}
            >
              {viewDensity === 'cards' ? <List className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{viewDensity === 'cards' ? 'نمای متراکم' : 'نمای کارت‌ها'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-expanded={showFilters}
              className={`px-2.5 py-1 border-[2px] border-black text-[11px] font-black flex items-center gap-1 transition-colors ${
                showFilters || activeAdvancedFilterCount > 0
                  ? 'bg-[#FFDE03] text-[#0a0a0a]'
                  : 'bg-white text-[#0a0a0a] hover:bg-[#FFDE03]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فیلترها</span>
              {activeAdvancedFilterCount > 0 && (
                <span className="px-1 bg-[#0a0a0a] text-white text-[9px] font-mono">
                  {activeAdvancedFilterCount}
                </span>
              )}
              {showFilters ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddModal(true);
                setModalTab('url');
                setUrlScrapeResult(null);
                setHtmlScrapeResult(null);
              }}
              className="brutal-btn brutal-btn--primary !h-[28px] !px-2.5 !text-[11px] gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> افزودن پروژه جدید
            </button>
          </div>
        </div>

        {/* Row 1: Quick Search + Relevance Tabs */}
        <div className="p-3 bg-[var(--surface-2)] border-b-[2px] border-black flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--ink-muted)] pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="مثلاً: ربات تلگرام، FastAPI، Pandas..."
              aria-label="جستجو در عنوان و مهارت‌ها"
              className="brutal-input !h-[38px] pr-9 pl-8 text-[12px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="پاک کردن جستجو"
                className="absolute left-2 top-1/2 -translate-y-1/2 p-1 hover:bg-[#FFDE03] text-[var(--ink)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { k: 'relevant', label: `مرتبط (${relevantCount})`, icon: Target, activeCls: 'bg-[#0a0a0a] text-white', idleCls: 'bg-[#00E599] text-[#0a0a0a]' },
                { k: 'prime', label: `طلایی (${primeCount})`, icon: Gem, activeCls: 'bg-[#0a0a0a] text-white', idleCls: 'bg-[#FFDE03] text-[#0a0a0a]' },
                { k: 'saved', label: `گاوصندوق (${savedCount})`, icon: Pin, activeCls: 'bg-[#0a0a0a] text-white', idleCls: 'bg-[#8B5CF6] text-white' },
                { k: 'all', label: `همه (${enrichedJobs.length})`, icon: Layers, activeCls: 'bg-[#0a0a0a] text-white', idleCls: 'bg-white text-[#0a0a0a]' },
              ] as const
            ).map((f) => (
              <button
                key={f.k}
                type="button"
                onClick={() => setRelevanceFilter(f.k)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 border-[2px] border-[#0a0a0a] text-[11px] font-black transition-all ${
                  relevanceFilter === f.k
                    ? `${f.activeCls} shadow-[2px_2px_0px_0px_var(--shadow-ink)]`
                    : `${f.idleCls} hover:shadow-[2px_2px_0px_0px_var(--shadow-ink)]`
                }`}
              >
                <f.icon className="w-3.5 h-3.5" /> {f.label}
              </button>
            ))}

            {hiddenJunkCount > 0 && relevanceFilter !== 'all' && (
              <span className="hidden xl:inline-flex px-2 py-1 bg-[#00E599]/30 border border-black text-[10px] font-black">
                ✓ {hiddenJunkCount.toLocaleString('fa-IR')} نویز مخفی شد
              </span>
            )}
          </div>
        </div>

        {/* Row 2: Compact Tactile Sort Strip */}
        <div className="px-3 py-2 bg-[var(--surface)] flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-black text-[10px] uppercase tracking-wider opacity-70 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" /> مرتب‌سازی:
          </span>

          <button
            type="button"
            onClick={() => setSort('time')}
            className={`px-2.5 py-1.5 border-[2px] border-black font-black flex items-center gap-1.5 transition-all ${
              sortConfig.by === 'time'
                ? 'bg-black text-white shadow-[2px_2px_0px_0px_var(--shadow-ink)]'
                : 'bg-[var(--surface-2)] hover:bg-[#FFDE03]'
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
            className={`px-2.5 py-1.5 border-[2px] border-black font-black flex items-center gap-1.5 transition-all ${
              sortConfig.by === 'type'
                ? 'bg-[#0066FF] text-white shadow-[2px_2px_0px_0px_var(--shadow-ink)]'
                : 'bg-[var(--surface-2)] hover:bg-[#FFDE03]'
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
            className={`px-2.5 py-1.5 border-[2px] border-black font-black flex items-center gap-1.5 transition-all ${
              sortConfig.by === 'price'
                ? 'bg-[#00E599] text-black shadow-[2px_2px_0px_0px_var(--shadow-ink)]'
                : 'bg-[var(--surface-2)] hover:bg-[#00E599]'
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
            className="px-2.5 py-1.5 bg-[var(--surface)] border-[2px] border-black hover:bg-[#FFDE03] font-bold flex items-center gap-1"
            title="تغییر جهت مرتب‌سازی"
          >
            {sortConfig.dir === 'desc' ? (
              <>
                <ArrowDown className="w-3.5 h-3.5" />{' '}
                {sortConfig.by === 'time'
                  ? 'جدیدترین → قدیمی‌ترین'
                  : sortConfig.by === 'price'
                    ? 'گران‌ترین → ارزان‌ترین'
                    : 'نزولی (ی → آ)'}
              </>
            ) : (
              <>
                <ArrowUp className="w-3.5 h-3.5" />{' '}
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
              className="px-2.5 py-1.5 bg-[var(--surface)] border-[2px] border-black font-black hover:bg-black hover:text-white"
            >
              بازنشانی
            </button>
          )}

          <div className="flex items-center gap-1.5 mr-auto">
            <button
              type="button"
              onClick={() => setExpandedAll((v) => !v)}
              className="px-2.5 py-1.5 bg-[var(--surface)] border-[2px] border-black font-black flex items-center gap-1 hover:bg-[#FFDE03]"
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

        {/* Contextual Advanced Filters Drawer (Collapsed by default to eliminate clutter) */}
        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden border-t-[2.5px] border-black bg-[var(--surface-2)]"
            >
              <div className="p-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5 field-group">
                  <label className="field-group__label flex items-center justify-between">
                    <span>پلتفرم مبدا</span>
                    {selectedPlatform !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedPlatform('all')}
                        className="text-[10px] underline hover:text-[#FFDE03]"
                      >
                        پاک کردن
                      </button>
                    )}
                  </label>
                  <div className="flex flex-wrap gap-1.5 p-2.5 bg-[var(--surface)]">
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
                        className={`px-2.5 py-1 border-[2px] border-black text-[11px] font-black transition-colors ${
                          selectedPlatform === item.key ? 'bg-black text-white' : 'bg-[var(--surface)] hover:bg-[#FFDE03]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-7 field-group">
                  <label className="field-group__label flex items-center justify-between">
                    <span>دسته‌بندی تخصصی</span>
                    {selectedCategory !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedCategory('all')}
                        className="text-[10px] underline hover:text-[#FFDE03]"
                      >
                        پاک کردن
                      </button>
                    )}
                  </label>
                  <div className="p-2.5 bg-[var(--surface)] flex flex-wrap gap-1.5 max-h-[96px] overflow-y-auto brutal-scroll">
                    {[
                      { key: 'all', label: 'همه' } as any,
                      ...ALL_CATEGORIES.filter((c) => c.key !== 'other').map((c) => ({ key: c.key, label: c.fa })),
                    ].map((cat: any) => (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => setSelectedCategory(cat.key)}
                        className={`px-2 py-1 border-[1.5px] border-black text-[10px] font-bold transition-colors ${
                          selectedCategory === cat.key
                            ? 'bg-[#FFDE03] text-black'
                            : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:bg-[var(--surface-2)]'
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

      {/* ── PROJECT FEED GRID / COMPACT LIST ── */}
      <div
        className={
          viewDensity === 'compact'
            ? 'grid grid-cols-1 gap-2'
            : 'grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3'
        }
      >
        {sortedJobs.length === 0 ? (
          <div className="md:col-span-2 2xl:col-span-3 brutal-panel p-10 text-center bg-[var(--surface)]">
            <div className="w-16 h-16 mx-auto bg-[#FFDE03] text-black border-[2.5px] border-black flex items-center justify-center mb-4">
              <Search className="w-8 h-8" />
            </div>
            <p className="text-[14px] font-black">هیچ پروژه‌ای مطابق فیلترها یافت نشد</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedPlatform('all');
                setSelectedCategory('all');
                setRelevanceFilter('relevant');
              }}
              className="mt-3 brutal-btn brutal-btn--sm"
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

            return (
              <div
                key={job.id}
                className={`job-brutal flex flex-col ${
                  isProtected ? 'job-brutal--pinned' : job.relevanceTier === 'prime' ? 'job-brutal--prime' : ''
                } ${isExpanded && viewDensity === 'cards' ? 'xl:col-span-2' : ''}`}
              >
                {/* Compact Header — always visible */}
                <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-[var(--surface-2)] border-b-[2.5px] border-black text-[11px] font-bold leading-none">
                  <span className="px-2 py-1 bg-black text-white border border-black text-[10px]">{job.platform}</span>
                  <span className="px-2 py-1 bg-[var(--surface)] border-[2px] border-black text-[11px] font-black truncate max-w-[140px]">
                    {categoryLabel(job.categoryKey) || job.category}
                  </span>
                  {isProtected && (
                    <span className="brutal-badge brutal-badge--violet !h-[20px] !px-1.5">
                      <ShieldCheck className="w-3 h-3" /> دائمی
                    </span>
                  )}
                  {job.relevanceTier === 'prime' && (
                    <span className="brutal-badge brutal-badge--accent !h-[20px]">
                      <Gem className="w-3 h-3" /> طلایی
                    </span>
                  )}
                  <span className="hidden sm:flex items-center gap-1 font-mono text-[10px] bg-[var(--surface)] border border-black px-1.5 py-1">
                    <Clock className="w-3 h-3" /> {job.postedTime}
                  </span>
                  <span className="mr-auto px-2.5 py-1 bg-[#FFDE03] text-black border-[2px] border-black font-mono font-black text-[11px]">
                    {job.budgetFormatted}
                  </span>
                </div>

                {/* Title + quick meta */}
                <div className={isCompact ? 'px-3 py-2 flex-1 flex flex-col' : 'p-3 flex-1 flex flex-col'}>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[13px] font-black leading-5 line-clamp-2 flex-1">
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
                        className="cursor-pointer hover:text-[#0066FF] transition-colors focus:outline-none"
                        title="باز کردن پنل بازرسی سریع"
                      >
                        {job.title}
                      </span>
                      {job.relevanceReason && (
                        <span className="mr-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#00E599] text-black border border-black text-[9px] font-black uppercase align-middle">
                          ✦ {job.relevanceReason}
                        </span>
                      )}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setExpandedJobId(isExpanded && !expandedAll ? null : job.id)}
                      className={`shrink-0 w-7 h-7 border-[2px] border-black flex items-center justify-center transition-colors ${
                        isExpanded ? 'bg-black text-white' : 'bg-[var(--surface)] hover:bg-[#FFDE03]'
                      }`}
                      title={isExpanded ? 'بستن جزئیات' : 'نمایش جزئیات کامل'}
                      aria-label={isExpanded ? 'بستن جزئیات' : 'نمایش جزئیات کامل'}
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Tags row */}
                  {!isCompact && (
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {job.tags.slice(0, 4).map((t, idx) => (
                        <span key={idx} className="brutal-tag !h-[18px] !text-[10px] !px-1.5">
                          {t}
                        </span>
                      ))}
                      {job.tags.length > 4 && (
                        <span className="text-[10px] font-mono font-bold">+{job.tags.length - 4}</span>
                      )}
                      <span className="mr-auto flex items-center gap-1">
                        <span className="text-[10px] font-mono bg-black text-white px-1.5 py-0.5 border border-black">
                          {job.proposalsCount.toLocaleString('fa-IR')} پیشنهاد
                        </span>
                        <span className="hidden sm:inline text-[10px] font-mono bg-[var(--surface)] border border-black px-1.5 py-0.5">
                          {timeMins < 1440 ? formatRelativeMinutes(timeMins) : job.postedTime}
                        </span>
                      </span>
                    </div>
                  )}

                  {/* Collapsed preview line */}
                  {!isExpanded && !isCompact && (
                    <p className="mt-2 text-[12px] leading-5 text-[var(--ink-muted)] line-clamp-2">
                      {job.description}
                    </p>
                  )}

                  {/* Expanded Details */}
                  {isExpanded && (
                    <div className="mt-3 space-y-3 animate-brutal-in">
                      <p className="text-[13px] leading-7 text-[var(--ink)] bg-[var(--surface-2)] border-[2px] border-black p-3 whitespace-pre-wrap">
                        {job.description}
                      </p>

                      {/* Metadata grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div className="bg-[var(--surface)] border-[2px] border-black p-2">
                          <div className="font-black flex items-center gap-1">
                            <UserCheck className="w-3 h-3" /> کارفرما
                          </div>
                          <div className="font-bold mt-1 truncate">{job.clientName}</div>
                          <div className="flex items-center gap-1 mt-1">
                            <Star className="w-3 h-3 fill-current" /> {job.clientRating}{' '}
                            <span className="opacity-60">({job.clientReviews})</span>
                          </div>
                        </div>
                        <div className="bg-[var(--surface)] border-[2px] border-black p-2">
                          <div className="font-black flex items-center gap-1">
                            <Clock className="w-3 h-3" /> مهلت
                          </div>
                          <div className="font-mono font-bold mt-1">{job.deadline}</div>
                          <div className="text-[10px] opacity-60 mt-1">ارسال: {job.postedTime}</div>
                        </div>
                        <div className="bg-[var(--surface)] border-[2px] border-black p-2">
                          <div className="font-black flex items-center gap-1">
                            <DollarSign className="w-3 h-3" /> بودجه
                          </div>
                          <div className="font-mono font-black mt-1">{job.budgetFormatted}</div>
                          <div className="text-[10px] opacity-60 mt-1">
                            میانگین: {job.avgBid.toLocaleString('fa-IR')} ت
                          </div>
                        </div>
                        <div className="bg-[var(--surface)] border-[2px] border-black p-2">
                          <div className="font-black flex items-center gap-1">
                            <Hash className="w-3 h-3" /> شناسه
                          </div>
                          <div className="font-mono text-[10px] mt-1 truncate flex items-center gap-1">
                            {job.id.slice(0, 16)}
                            <button
                              type="button"
                              onClick={() => handleCopyId(job.id)}
                              className="p-0.5 border border-black bg-[var(--surface)] hover:bg-black hover:text-white"
                            >
                              {copiedId === job.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                          <div className="text-[10px] opacity-60 mt-1 flex items-center gap-1">
                            <TrendingUp className="w-3 h-3" /> {job.proposalsCount} پیشنهاد
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.tags.map((t, idx) => (
                          <span key={idx} className="brutal-tag">
                            {t}
                          </span>
                        ))}
                        {job.score !== undefined && (
                          <span className="px-2 py-1 bg-[#FFDE03] text-black border-[2px] border-black text-[11px] font-black">
                            امتیاز: {job.score}
                          </span>
                        )}
                        {job.source && (
                          <span className="px-2 py-1 bg-[var(--surface)] border border-black text-[10px] font-mono">
                            منبع: {job.source}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Actions — tactile & accessible */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pt-2 border-t-[2px] border-black">
                    <button
                      type="button"
                      onClick={() => setInspectingJob(job)}
                      className="brutal-btn brutal-btn--sm !h-[30px] !px-2 !text-[11px] flex items-center gap-1 hover:bg-[#FFDE03]"
                      title="بازرسی عمیق و میز کار متمرکز"
                    >
                      <Maximize2 className="w-3.5 h-3.5" /> بازرسی
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectJobForAnalysis(job)}
                      className="brutal-btn brutal-btn--sm !h-[30px] !px-2 !text-[11px] hover:bg-[#0066FF] hover:text-white"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> تحلیل
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectJobForProposal(job)}
                      className="brutal-btn brutal-btn--sm !h-[30px] !px-2 !text-[11px] hover:bg-[#FFDE03]"
                    >
                      <FileText className="w-3.5 h-3.5" /> پروپوزال
                    </button>
                    {job.url && (
                      <a
                        href={job.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="brutal-btn brutal-btn--sm brutal-btn--ghost !h-[30px] !px-2 !text-[11px] border-[2px]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> آگهی
                      </a>
                    )}
                    <div className="flex items-center gap-1 mr-auto">
                      <button
                        type="button"
                        onClick={() => onTogglePinJob(job.id)}
                        className={`w-7 h-7 border-[2px] border-black flex items-center justify-center transition-colors ${
                          isProtected ? 'bg-[#8B5CF6] text-white' : 'bg-[var(--surface)] hover:bg-black hover:text-white'
                        }`}
                        title={isProtected ? 'برداشتن سنجاق' : 'سنجاق دائمی'}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      {isProtected && (
                        <button
                          type="button"
                          onClick={() => onDeleteManualJob(job.id)}
                          className="w-7 h-7 bg-[#FF3B30] text-white border-[2px] border-black flex items-center justify-center hover:bg-black"
                          title="حذف از گاوصندوق"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectJobForCoding(job)}
                        className="brutal-btn brutal-btn--primary brutal-btn--sm !h-[30px] !px-2.5 !text-[11px] gap-1"
                      >
                        <Terminal className="w-3.5 h-3.5" /> استودیو <ArrowLeft className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Manual / URL / HTML Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="ثبت و استخراج دائمی پروژه"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddModal(false);
          }}
        >
          <div className="w-full max-w-[720px] bg-white border-[3px] border-black shadow-[8px_8px_0px_0px_#000] overflow-hidden my-6 animate-brutal-in">
            <div className="h-12 bg-black text-white flex items-center justify-between px-4 border-b-[3px] border-black">
              <div className="flex items-center gap-2 font-black text-[13px] tracking-wide uppercase">
                <Globe className="w-5 h-5 text-[#FFDE03]" /> ثبت و استخراج دائمی — گاوصندوق
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="بستن"
                className="w-8 h-8 bg-white text-black border-[2px] border-white flex items-center justify-center hover:bg-[#FFDE03]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex border-b-[2.5px] border-black bg-[#FFFBF0] overflow-x-auto">
              {(
                [
                  { k: 'url', label: '۱. استخراج از URL', icon: Link2 },
                  { k: 'html', label: '۲. پیست HTML', icon: FileCode },
                  { k: 'manual', label: '۳. ثبت دستی', icon: Plus },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.k}
                  type="button"
                  onClick={() => setModalTab(tab.k)}
                  className={`flex items-center gap-2 px-4 py-3 font-black text-[12px] uppercase whitespace-nowrap border-r-[2.5px] border-black last:border-0 ${
                    modalTab === tab.k ? 'bg-[#FFDE03] text-black' : 'bg-white hover:bg-[#FFFBF0]'
                  }`}
                >
                  <tab.icon className="w-4 h-4" /> {tab.label}
                </button>
              ))}
            </div>
            <div className="p-5">
              {modalTab === 'url' && (
                <form onSubmit={handleScrapeUrl} className="space-y-3">
                  <div className="field-group">
                    <label className="field-group__label">نشانی اینترنتی هدف (URL)</label>
                    <input
                      type="url"
                      required
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://ponisha.ir/project/..."
                      dir="ltr"
                      className="brutal-input !border-0 !shadow-none font-mono text-[13px]"
                    />
                  </div>
                  <button type="submit" disabled={isUrlScraping} className="w-full brutal-btn brutal-btn--primary">
                    <RefreshCw className={`w-4 h-4 ${isUrlScraping ? 'animate-spin' : ''}`} />{' '}
                    {isUrlScraping ? 'در حال استخراج...' : 'استخراج و ثبت در گاوصندوق'}
                  </button>
                  {urlScrapeResult && (
                    <div
                      className={`p-3 border-[2.5px] border-black text-[12px] font-bold ${
                        urlScrapeResult.success ? 'bg-[#00E599] text-black' : 'bg-[#FF3B30] text-white'
                      }`}
                    >
                      {urlScrapeResult.message}
                    </div>
                  )}
                </form>
              )}
              {modalTab === 'html' && (
                <form onSubmit={handleScrapeHtml} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-black uppercase">پلتفرم سورس:</span>
                    <select
                      value={htmlPlatform}
                      onChange={(e) => setHtmlPlatform(e.target.value)}
                      className="brutal-select !h-[36px] !w-auto"
                    >
                      <option value="ponisha">پونیشا</option>
                      <option value="karlancer">کارلانسر</option>
                      <option value="parscoders">پارس‌کدرز</option>
                    </select>
                  </div>
                  <div className="field-group">
                    <label className="field-group__label">سورس HTML صفحه لیست پروژه‌ها</label>
                    <textarea
                      rows={6}
                      required
                      value={htmlInput}
                      onChange={(e) => setHtmlInput(e.target.value)}
                      placeholder="HTML را پیست کنید..."
                      dir="ltr"
                      className="brutal-input !border-0 !shadow-none font-mono text-[12px] min-h-[160px]"
                    />
                  </div>
                  <button type="submit" disabled={isHtmlScraping} className="w-full brutal-btn brutal-btn--primary">
                    <RefreshCw className={`w-4 h-4 ${isHtmlScraping ? 'animate-spin' : ''}`} />{' '}
                    {isHtmlScraping ? 'در حال پردازش...' : 'استخراج از HTML'}
                  </button>
                  {htmlScrapeResult && (
                    <div
                      className={`p-3 border-[2.5px] border-black text-[12px] font-bold ${
                        htmlScrapeResult.success ? 'bg-[#00E599] text-black' : 'bg-[#FF3B30] text-white'
                      }`}
                    >
                      {htmlScrapeResult.message}
                    </div>
                  )}
                </form>
              )}
              {modalTab === 'manual' && (
                <form onSubmit={handleCreateManualJob} className="space-y-3">
                  <div className="field-group">
                    <label className="field-group__label">عنوان پروژه *</label>
                    <input
                      type="text"
                      required
                      value={manualTitle}
                      onChange={(e) => setManualTitle(e.target.value)}
                      placeholder="مثلاً: طراحی بک‌اند ربات تلگرام..."
                      className="brutal-input !border-0 !shadow-none text-[13px]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="field-group">
                      <label className="field-group__label">بودجه (تومان)</label>
                      <input
                        type="number"
                        required
                        value={manualBudget}
                        onChange={(e) => setManualBudget(e.target.value)}
                        className="brutal-input !border-0 !shadow-none font-mono"
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-group__label">پلتفرم</label>
                      <select
                        value={manualPlatform}
                        onChange={(e) => setManualPlatform(e.target.value)}
                        className="brutal-select !border-0 !shadow-none"
                      >
                        <option value="پونیشا">پونیشا</option>
                        <option value="کارلانسر">کارلانسر</option>
                        <option value="پارس‌کدرز">پارس‌کدرز</option>
                        <option value="کارفرمای مستقیم">مستقیم</option>
                      </select>
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-group__label">شرح پروژه *</label>
                    <textarea
                      rows={4}
                      required
                      value={manualDesc}
                      onChange={(e) => setManualDesc(e.target.value)}
                      placeholder="توضیحات کارفرما..."
                      className="brutal-input !border-0 !shadow-none min-h-[100px] text-[13px]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 brutal-btn">
                      انصراف
                    </button>
                    <button type="submit" className="flex-1 brutal-btn brutal-btn--primary">
                      ثبت در گاوصندوق
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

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
