import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Target,
  Layers,
  Wallet,
  Trophy,
  X,
  Trash2,
  ChevronDown,
  ChevronUp,
  BellRing,
  Server,
} from 'lucide-react';
import { BrutalCollapsible } from './brutalist/Collapsible';
import {
  ApiError,
  BID_STATUS_LABEL,
  fetchAlertsStatus,
  fetchStats,
  formatPercent,
  listBids,
  toPersianDigits,
  updateBid,
  deleteBid,
  type AlertsStatus,
  type BidRecord,
  type BidStats,
  type BidStatus,
  type StatsBucket,
} from '../services/outcomeApi';

const BUCKET_ICON: Record<string, React.ElementType> = {
  byPlatform: Layers,
  byCategory: Target,
  byBudgetBand: Wallet,
};

const STATUS_STYLE: Record<BidStatus, string> = {
  sent: 'bg-[var(--surface-subtle)] text-[var(--text-primary)] border-[var(--border-hairline)]',
  won: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  lost: 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/30',
  no_reply: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  withdrawn: 'bg-[var(--surface-subtle)] text-[var(--text-muted)] border-[var(--border-hairline)]',
};

function RateBar({ bucket }: { bucket: StatsBucket }) {
  const pct = bucket.winRate === null ? 0 : Math.round(bucket.winRate * 100);
  return (
    <div
      className="h-2 w-full rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] overflow-hidden"
      role="img"
      aria-label={`نرخ برد ${bucket.label}: ${formatPercent(bucket.winRate)}`}
    >
      <div
        className={`h-full rounded-full transition-all ${
          bucket.winRate === null
            ? 'bg-slate-400/40'
            : pct >= 50
              ? 'bg-emerald-500'
              : pct >= 25
                ? 'bg-amber-500'
                : 'bg-red-500'
        }`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function BucketTable({ title, buckets, icon }: { title: string; buckets: StatsBucket[]; icon: React.ElementType }) {
  if (buckets.length === 0) {
    return (
      <div className="p-3 text-[12px] text-[var(--text-muted)]">
        هنوز داده‌ای در این دسته‌بندی نیست. با ثبت پیشنهاد و نتیجه‌اش، جدول پر می‌شود.
      </div>
    );
  }
  const Icon = icon;
  return (
    <div className="overflow-x-auto kl-scroll rounded-xl border border-[var(--border-hairline)]">
      <table className="w-full border-collapse text-[12px]" data-testid={`stats-table-${title}`}>
        <thead>
          <tr className="bg-[var(--surface-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
            <th className="px-3 py-2 text-right font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 text-indigo-500" /> {title}
              </span>
            </th>
            <th className="px-3 py-2 font-semibold">کل</th>
            <th className="px-3 py-2 font-semibold">برنده</th>
            <th className="px-3 py-2 font-semibold">نرخ برد</th>
            <th className="px-3 py-2 font-semibold w-[130px]">نمودار</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-hairline)]">
          {buckets.map((bucket) => (
            <tr key={bucket.key} className="hover:bg-[var(--surface-subtle)]/50 transition-colors">
              <td className="px-3 py-2 font-medium text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-1.5">
                  {bucket.label}
                  {bucket.insufficientSample && (
                    <span
                      className="rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-semibold"
                      title={bucket.sampleNote}
                    >
                      نمونه ناکافی
                    </span>
                  )}
                </span>
              </td>
              <td className="px-3 py-2 text-center font-mono font-semibold tabular-nums">{toPersianDigits(bucket.total)}</td>
              <td className="px-3 py-2 text-center font-mono font-semibold tabular-nums">{toPersianDigits(bucket.won)}</td>
              <td className="px-3 py-2 text-center font-mono font-semibold tabular-nums">{formatPercent(bucket.winRate)}</td>
              <td className="px-3 py-2">
                <RateBar bucket={bucket} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const OutcomeAnalytics: React.FC<{ apiTokenConfigured?: boolean }> = () => {
  const [stats, setStats] = useState<BidStats | null>(null);
  const [bids, setBids] = useState<BidRecord[]>([]);
  const [alerts, setAlerts] = useState<AlertsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | BidStatus>('all');
  const [showRecent, setShowRecent] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextStats, nextBids, nextAlerts] = await Promise.all([
        fetchStats(),
        listBids(),
        fetchAlertsStatus().catch(() => null),
      ]);
      setStats(nextStats);
      setBids(nextBids);
      setAlerts(nextAlerts);
    } catch (err: any) {
      const message =
        err instanceof ApiError && err.status === 401
          ? 'این سرور API را با توکن محافظت می‌کند. توکن را در تنظیمات → امنیت وارد کنید.'
          : err?.message || 'خطا در دریافت آمار';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleBids = useMemo(
    () => (filter === 'all' ? bids : bids.filter((bid) => bid.status === filter)),
    [bids, filter],
  );

  const applyStatus = async (bid: BidRecord, status: BidStatus) => {
    setBusyId(bid.id);
    setError(null);
    try {
      const updated = await updateBid(bid.id, { status });
      setBids((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      const nextStats = await fetchStats();
      setStats(nextStats);
    } catch (err: any) {
      setError(err?.message || 'خطا در ثبت نتیجه');
    } finally {
      setBusyId(null);
    }
  };

  const removeBid = async (bid: BidRecord) => {
    setBusyId(bid.id);
    try {
      await deleteBid(bid.id);
      setBids((prev) => prev.filter((item) => item.id !== bid.id));
      setStats(await fetchStats());
    } catch (err: any) {
      setError(err?.message || 'خطا در حذف پیشنهاد');
    } finally {
      setBusyId(null);
    }
  };

  const overall = stats?.overall;

  return (
    <div className="space-y-4 max-w-[1500px] mx-auto" data-testid="outcome-analytics">
      <BrutalCollapsible title="کارنامه‌ی پیشنهادها و کالیبراسیون" icon={BarChart3} defaultOpen storageKey="analytics-overview">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="kl-badge kl-badge--accent">ثبت دستی، بدون ارسال خودکار</span>
            {overall && (
              <span className={`kl-badge ${overall.insufficientSample ? 'kl-badge--warn' : 'kl-badge--mint'}`}>
                {overall.insufficientSample ? 'تخمین اولیه، نمونه ناکافی' : 'کالیبره‌شده با داده‌ی واقعی'}
              </span>
            )}
            <button onClick={() => void load()} disabled={loading} className="kl-btn kl-btn--subtle kl-btn--sm mr-auto">
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>بازخوانی</span>
            </button>
          </div>

          {error && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-[12px] font-medium text-red-700 dark:text-red-300">
              <span>{error}</span>
              <button onClick={() => setError(null)} aria-label="بستن خطا">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'کل پیشنهادها', value: overall ? toPersianDigits(overall.total) : '—', icon: Layers, accent: 'text-indigo-500' },
              { label: 'بسته‌شده', value: overall ? toPersianDigits(overall.closed) : '—', icon: Check, accent: 'text-sky-500' },
              { label: 'برنده', value: overall ? toPersianDigits(overall.won) : '—', icon: Trophy, accent: 'text-emerald-500' },
              { label: 'نرخ برد', value: overall ? formatPercent(overall.winRate) : '—', icon: Target, accent: 'text-amber-500' },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                  <card.icon className={`w-3.5 h-3.5 ${card.accent}`} /> {card.label}
                </div>
                <div className="mt-1.5 font-mono text-[22px] font-bold text-[var(--text-primary)] leading-none tabular-nums">
                  {card.value}
                </div>
              </div>
            ))}
          </div>

          {overall && overall.insufficientSample && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[12px] text-amber-800 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>
                برای کالیبره‌کردن نرخ برد به حداقل {toPersianDigits(stats?.minSample ?? 30)} نتیجه‌ی ثبت‌شده نیاز است؛
                اکنون {toPersianDigits(overall.closed)} نتیجه ثبت شده. تا آن زمان این عدد فقط «تخمین اولیه» است.
              </span>
            </div>
          )}
        </div>
      </BrutalCollapsible>

      <BrutalCollapsible title="تفکیک بر پایه‌ی پلتفرم، دسته و بودجه" icon={Target} defaultOpen storageKey="analytics-breakdown">
        <div className="space-y-4">
          <BucketTable title="پلتفرم" buckets={stats?.byPlatform ?? []} icon={BUCKET_ICON.byPlatform} />
          <BucketTable title="دسته" buckets={stats?.byCategory ?? []} icon={BUCKET_ICON.byCategory} />
          <BucketTable title="بازه‌ی بودجه" buckets={stats?.byBudgetBand ?? []} icon={BUCKET_ICON.byBudgetBand} />
        </div>
      </BrutalCollapsible>

      <BrutalCollapsible title={`پیشنهادهای ثبت‌شده (${toPersianDigits(bids.length)})`} icon={Trophy} defaultOpen storageKey="analytics-bids">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'sent', 'won', 'lost', 'no_reply', 'withdrawn'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className={`rounded-lg border px-2.5 py-1 text-[11.5px] font-semibold transition-colors tabular-nums ${
                  filter === key
                    ? 'bg-indigo-600 text-white border-transparent'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {key === 'all' ? 'همه' : BID_STATUS_LABEL[key]} (
                {toPersianDigits(key === 'all' ? bids.length : bids.filter((b) => b.status === key).length)})
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowRecent((v) => !v)}
              className="mr-auto flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {showRecent ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />} جزئیات
            </button>
          </div>

          {visibleBids.length === 0 && (
            <div className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 p-6 text-center text-[12px] text-[var(--text-muted)]">
              پیشنهادی با این فیلتر نیست. از صفحه‌ی قیف، روی یک پروژه «ثبت پیشنهاد» بزنید.
            </div>
          )}

          {visibleBids.length > 0 && (
            <div className="space-y-2" data-testid="bids-list">
              {visibleBids.map((bid) => (
                <div key={bid.id} className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-hidden">
                  <div className="flex flex-wrap items-center gap-2.5 px-3 py-2.5">
                    <span className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${STATUS_STYLE[bid.status]}`}>
                      {BID_STATUS_LABEL[bid.status]}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--text-primary)]" title={bid.title || bid.projectId}>
                      {bid.title || bid.projectId}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]" dir="ltr">
                      {bid.platform || '—'}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                      {bid.budgetBid ? `${toPersianDigits(bid.budgetBid.toLocaleString('en-US'))} تومان` : '—'}
                    </span>
                    <span className="font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums" dir="ltr">
                      {bid.bidAt.slice(0, 10)}
                    </span>
                  </div>
                  {showRecent && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 px-3 py-2">
                      {(['won', 'lost', 'no_reply', 'withdrawn'] as BidStatus[]).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => void applyStatus(bid, status)}
                          disabled={busyId === bid.id || bid.status === status}
                          className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold disabled:opacity-40 transition-colors ${STATUS_STYLE[status]}`}
                        >
                          {BID_STATUS_LABEL[status]}
                        </button>
                      ))}
                      {bid.notes && <span className="text-[11px] text-[var(--text-muted)] truncate max-w-[280px]">{bid.notes}</span>}
                      <button
                        type="button"
                        onClick={() => void removeBid(bid)}
                        disabled={busyId === bid.id}
                        aria-label={`حذف پیشنهاد ${bid.title || bid.projectId}`}
                        className="mr-auto rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-1.5 text-[var(--text-muted)] hover:bg-red-600 hover:text-white hover:border-transparent disabled:opacity-40 transition-colors"
                      >
                        {busyId === bid.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </BrutalCollapsible>

      <BrutalCollapsible title="اعلان‌ها و اتصال سرور" icon={BellRing} defaultOpen={false} storageKey="analytics-alerts">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
          <div
            className={`rounded-xl border p-3.5 ${
              alerts?.enabled
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-500/10 border-amber-500/25 text-amber-800 dark:text-amber-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              <BellRing className="w-4 h-4" /> اعلان تلگرام
            </div>
            <div className="mt-1.5 leading-5">
              {alerts?.enabled
                ? `فعال — آستانه ${toPersianDigits(alerts.threshold)}، ارسال‌شده در این نشست: ${toPersianDigits(alerts.sentCount)}`
                : alerts?.reason || 'وضعیت اعلان نامشخص است.'}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 p-3.5">
            <div className="flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
              <Server className="w-4 h-4 text-indigo-500" /> ذخیره‌سازی
            </div>
            <div className="mt-1.5 text-[var(--text-secondary)]">
              SQLite روی سرور (<span dir="ltr" className="font-mono">data/konklancer.db</span>) — نه فقط مرورگر.
            </div>
            {stats && (
              <div className="mt-1 font-mono text-[10.5px] text-[var(--text-muted)]" dir="ltr">
                updated: {stats.generatedAt.slice(0, 19)}
              </div>
            )}
          </div>
        </div>
      </BrutalCollapsible>
    </div>
  );
};
