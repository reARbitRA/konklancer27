import React, { useState, useMemo } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { Radar, Activity, TrendingUp, Cpu, Play, Pause, RefreshCw } from 'lucide-react';
import { ActivityLogItem, UserSettings, FreelanceJob } from '../types';
import { BrutalCollapsible } from './brutalist/Collapsible';
import { apiFetch } from '../utils/apiFetch';

interface AutoPilotPanelProps {
  logs: ActivityLogItem[];
  settings: UserSettings;
  jobs: FreelanceJob[];
  onUpdateSettings: (newSettings: Partial<UserSettings>) => void;
  onTriggerManualScan: () => void;
  isScanning: boolean;
}

interface SchedulerState {
  enabled: boolean;
  intervalMinutes: number;
  running: boolean;
  lastRunAt: string | null;
  lastResult: 'ok' | 'error' | null;
  lastError: string | null;
  scans: number;
}

export const AutoPilotPanel: React.FC<AutoPilotPanelProps> = ({
  logs,
  settings,
  jobs,
  onUpdateSettings,
  onTriggerManualScan,
  isScanning,
}) => {
  const [scheduler, setScheduler] = useState<SchedulerState | null>(null);
  const [schedulerBusy, setSchedulerBusy] = useState(false);
  const [schedulerError, setSchedulerError] = useState<string | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<any>(null);
  const engineActive = scheduler?.enabled ?? false;

  const applyScheduler = async (patch: { enabled?: boolean; intervalMinutes?: number }) => {
    setSchedulerBusy(true);
    setSchedulerError(null);
    try {
      const res = await apiFetch('/api/scheduler', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data: any = await res.json();
      if (!res.ok || data?.success === false) throw new Error(data?.error || `HTTP ${res.status}`);
      setScheduler(data.scheduler);
    } catch (err: any) {
      setSchedulerError(err?.message || 'تنظیم زمان‌بند ناموفق بود');
    } finally {
      setSchedulerBusy(false);
    }
  };

  React.useEffect(() => {
    const setStandalone = () => setBridgeStatus('standalone');
    let cancelled = false;
    const timeout = setTimeout(() => {
      if (!cancelled) setStandalone();
    }, 2500);
    apiFetch('/api/bridge/status')
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((d) => {
        if (cancelled) return;
        setBridgeStatus(d?.status || 'online');
        if (d?.status?.scheduler) setScheduler(d.status.scheduler);
      })
      .catch(() => {
        if (!cancelled) setStandalone();
      })
      .finally(() => {
        if (!cancelled) clearTimeout(timeout);
      });
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, []);

  const completedJobs = useMemo(() => jobs.filter((j) => j.status === 'completed'), [jobs]);
  const chartData = useMemo(() => {
    const names = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه', 'شنبه'];
    const res = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().split('T')[0];
      const label = i === 0 ? 'امروز' : i === 1 ? 'دیروز' : names[d.getDay()];
      const dayJobs = completedJobs.filter((j) => (j.completedAt ? j.completedAt === iso : i === 0));
      const total = dayJobs.reduce((a, j) => a + (j.proposedPrice || j.budget || 0), 0);
      res.push({ dayLabel: label, earnings: total, fullDate: d.toLocaleDateString('fa-IR') });
    }
    return res;
  }, [completedJobs]);

  return (
    <div className="space-y-4 max-w-[1400px] mx-auto">
      {/* Header Banner */}
      <div className="kl-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h1 className="text-[14px] font-bold text-[var(--text-primary)]">مرکز فرمان رادار اتوماسیون — سایبورگ</h1>
            <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
              رصد مستمر پلتفرم‌ها و کانال‌های تلگرامی · فیلتر هوشمند تسک‌های زودبازده
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
              engineActive
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${engineActive ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
            {engineActive ? 'فعال' : 'متوقف'}
          </span>
        </div>
      </div>

      {/* 3 Control Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="kl-panel p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-[var(--text-primary)]">موتور رصد و زمان‌بندی</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${
                  engineActive
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/10 border-red-500/25 text-red-700 dark:text-red-300'
                }`}
              >
                {engineActive ? 'فعال' : 'متوقف'}
              </span>
            </div>

            <div className="text-[11.5px] text-[var(--text-secondary)] leading-6 tabular-nums" data-testid="scheduler-state">
              {scheduler
                ? `زمان‌بند: هر ${scheduler.intervalMinutes.toLocaleString('fa-IR')} دقیقه · اجراهای این نشست: ${scheduler.scans.toLocaleString('fa-IR')}${scheduler.lastRunAt ? ` · آخرین: ${new Date(scheduler.lastRunAt).toLocaleTimeString('fa-IR')}` : ''}`
                : 'در حال خواندن وضعیت زمان‌بند از سرور...'}
            </div>

            {schedulerError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                {schedulerError}
              </div>
            )}

            <div className="pt-1 border-t border-[var(--border-hairline)]">
              <h3 className="text-[12.5px] font-bold text-[var(--text-primary)]">
                {settings.cyborgMode ? 'حالت سایبورگ — تایید ۱ کلیک' : 'حالت تمام خودکار'}
              </h3>
              <p className="text-[11.5px] leading-5 text-[var(--text-muted)] mt-1">
                {settings.cyborgMode
                  ? 'ربات پروژه را شناسایی و پیش‌نویس را آماده می‌کند و تایید نهایی را از شما می‌گیرد.'
                  : 'مراحل طبق آستانه امتیاز هوش مصنوعی به‌صورت خودکار اجرا می‌شوند.'}
              </p>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => onUpdateSettings({ cyborgMode: !settings.cyborgMode })}
              className="flex-1 kl-btn kl-btn--subtle kl-btn--sm"
            >
              تغییر حالت
            </button>
            <button
              type="button"
              onClick={() => void applyScheduler({ enabled: !engineActive })}
              disabled={schedulerBusy}
              aria-label={engineActive ? 'توقف زمان‌بند اسکن' : 'روشن‌کردن زمان‌بند اسکن'}
              className={`kl-btn kl-btn--sm disabled:opacity-50 ${
                engineActive ? 'kl-btn--danger' : 'kl-btn--mint'
              }`}
            >
              {schedulerBusy ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : engineActive ? (
                <>
                  <Pause className="w-3.5 h-3.5" /> توقف
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" /> روشن
                </>
              )}
            </button>
          </div>
        </div>

        <div className="kl-panel p-4 space-y-4">
          <div className="text-[12px] font-bold text-[var(--text-primary)]">پارامترهای قیمت‌گذاری و امتیاز</div>

          <div>
            <div className="flex justify-between text-[11.5px] font-medium text-[var(--text-secondary)] mb-1.5">
              <span>تخفیف رقابتی</span>
              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {settings.defaultDiscountRate}٪
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={35}
              value={settings.defaultDiscountRate}
              onChange={(e) => onUpdateSettings({ defaultDiscountRate: parseInt(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11.5px] font-medium text-[var(--text-secondary)] mb-1.5">
              <span>حداقل امتیاز AI</span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {settings.autoBidThreshold}٪
              </span>
            </div>
            <input
              type="range"
              min={70}
              max={98}
              value={settings.autoBidThreshold}
              onChange={(e) => onUpdateSettings({ autoBidThreshold: parseInt(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="flex items-center justify-between text-[12px] pt-1 border-t border-[var(--border-hairline)]">
            <span className="font-medium text-[var(--text-secondary)]">فواصل رصد</span>
            <select
              aria-label="فواصل رصد"
              value={String(scheduler?.intervalMinutes ?? 30)}
              disabled={schedulerBusy}
              onChange={(e) => void applyScheduler({ intervalMinutes: Number(e.target.value) })}
              className="kl-select !h-8 !w-auto text-[11.5px]"
            >
              <option value="1">هر ۱ دقیقه</option>
              <option value="5">هر ۵ دقیقه</option>
              <option value="15">هر ۱۵ دقیقه</option>
              <option value="30">هر ۳۰ دقیقه</option>
              <option value="60">هر ۶۰ دقیقه</option>
            </select>
          </div>
        </div>

        <div className="kl-panel p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="text-[12px] font-bold text-[var(--text-primary)]">وضعیت فید واقعی (SPEC-004)</div>
            <div className="mt-3 space-y-2 text-[11.5px]">
              {bridgeStatus ? (
                <>
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--text-secondary)]">منبع</span>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] border border-[var(--border-hairline)] font-mono text-[10.5px] font-semibold">
                      {bridgeStatus.source === 'scanner'
                        ? 'اسکنر واقعی'
                        : bridgeStatus.source === 'demo'
                          ? 'دمو'
                          : bridgeStatus === 'standalone'
                            ? 'مستقل مرورگر'
                            : 'آماده'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-[var(--text-secondary)]">پروژه‌های فید</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {(bridgeStatus.feedJobs ?? 0).toLocaleString('fa-IR')} /{' '}
                      {(bridgeStatus.scannedProjects ?? 0).toLocaleString('fa-IR')}
                    </span>
                  </div>
                  {bridgeStatus.activePlatforms?.length > 0 ? (
                    bridgeStatus.activePlatforms.map((p: any) => (
                      <div key={p.name} className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                        <span>{p.name}</span>
                        <span>فعال</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[11px] text-[var(--text-muted)]">منابع پس‌زمینه قابل همگام‌سازی</p>
                  )}
                </>
              ) : (
                <p className="text-[var(--text-muted)]">در حال دریافت...</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onTriggerManualScan}
            disabled={isScanning}
            className="w-full kl-btn kl-btn--primary"
          >
            <Radar className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'در حال پایش...' : 'اجرای اسکن زنده'}</span>
          </button>
        </div>
      </div>

      {/* Revenue trend chart */}
      <BrutalCollapsible title="روند درآمد ۷ روز اخیر" icon={TrendingUp} defaultOpen={true} storageKey="ops-chart">
        <div className="h-[200px] text-[var(--text-muted)]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.15} vertical={false} />
              <XAxis dataKey="dayLabel" stroke="currentColor" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="currentColor" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000000).toFixed(1)}M`} />
              <Tooltip
                contentStyle={{
                  background: 'var(--surface-card)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: '10px',
                }}
              />
              <Line
                type="monotone"
                dataKey="earnings"
                stroke="#6366f1"
                strokeWidth={2.5}
                dot={{ fill: '#6366f1', stroke: '#ffffff', strokeWidth: 2, r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </BrutalCollapsible>

      {/* Activity logs */}
      <BrutalCollapsible title="لاگ فعالیت زنده سیستم" icon={Activity} defaultOpen={true} storageKey="ops-log">
        <div className="max-h-[280px] overflow-y-auto kl-scroll divide-y divide-[var(--border-hairline)] text-[12px]">
          {logs.length === 0 ? (
            <p className="py-8 text-center text-[var(--text-muted)]">لاگی ثبت نشده است</p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                <span className="flex gap-2 flex-1 text-[var(--text-primary)]">
                  <span className="text-indigo-500 font-bold">›</span>
                  <span>{log.message}</span>
                </span>
                <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0 tabular-nums">
                  {log.timestamp}
                </span>
              </div>
            ))
          )}
        </div>
      </BrutalCollapsible>
    </div>
  );
};
