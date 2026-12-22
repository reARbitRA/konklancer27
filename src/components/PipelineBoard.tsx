import React, { useState, useMemo } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import { Coins, Clock, Target, TrendingUp, CheckCircle2, Code2, Filter, ChevronDown, BarChart2, Layers, Tag } from 'lucide-react';
import { FreelanceJob, PriorityLevel } from '../types';
import { BrutalCollapsible } from './brutalist/Collapsible';
import { PipelineDashboard } from './PipelineDashboard';

interface PipelineBoardProps {
  jobs: FreelanceJob[];
  onSelectJobForAnalysis: (job: FreelanceJob) => void;
  onSelectJobForProposal: (job: FreelanceJob) => void;
  onSelectJobForCoding: (job: FreelanceJob) => void;
  onMoveJobStatus: (jobId: string, newStatus: FreelanceJob['status']) => void;
  onUpdatePriority?: (jobId: string, newPriority: PriorityLevel) => void;
  dailyEarningsGoal: number;
}

const PRIORITY_CFG: Record<PriorityLevel, { label: string; pill: string; dot: string }> = {
  High: {
    label: 'بالا',
    pill: 'bg-red-500/10 text-red-700 dark:text-red-300 border-red-500/25',
    dot: 'bg-red-500',
  },
  Medium: {
    label: 'متوسط',
    pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
    dot: 'bg-amber-500',
  },
  Low: {
    label: 'پایین',
    pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
};

const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const d = payload[0].payload;
    return (
      <div className="bg-[var(--surface-card)] text-[var(--text-primary)] border border-[var(--border-hairline)] rounded-xl shadow-[var(--shadow-elevated)] p-3 text-xs">
        <div className="font-bold">
          {d.fullDateLabel} — {d.dayName}
        </div>
        <div className="mt-1 text-indigo-600 dark:text-indigo-400 font-semibold tabular-nums">
          درآمد: {d.earnings.toLocaleString('fa-IR')} تومان
        </div>
        <div className="text-[var(--text-muted)] tabular-nums">{d.jobsCount} پروژه</div>
      </div>
    );
  }
  return null;
};

export const PipelineBoard: React.FC<PipelineBoardProps> = ({
  jobs,
  onSelectJobForProposal,
  onSelectJobForCoding,
  onMoveJobStatus,
  onUpdatePriority,
  dailyEarningsGoal,
}) => {
  const [priorityFilter, setPriorityFilter] = useState<'All' | PriorityLevel>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [priorityOpen, setPriorityOpen] = useState<string | null>(null);
  const [collapsedStages, setCollapsedStages] = useState<Record<string, boolean>>({});

  const completedJobs = useMemo(() => jobs.filter((j) => j.status === 'completed'), [jobs]);
  const last7DaysChartData = useMemo(() => {
    const dayNames = ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه', 'شنبه'];
    const res = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().split('T')[0];
      const dayName = i === 0 ? 'امروز' : i === 1 ? 'دیروز' : dayNames[d.getDay()];
      const dayMonth = d.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
      const dayJobs = completedJobs.filter((j) => (j.completedAt ? j.completedAt === iso : i === 0));
      const dayTotal = dayJobs.reduce((a, j) => a + (j.proposedPrice || j.budget || 0), 0);
      res.push({
        dateKey: iso,
        dayLabel: dayName,
        dayName: dayNames[d.getDay()],
        fullDateLabel: dayMonth,
        earnings: dayTotal,
        jobsCount: dayJobs.length,
      });
    }
    return res;
  }, [completedJobs]);

  const sevenDaysTotal = last7DaysChartData.reduce((a, d) => a + d.earnings, 0);
  const todayEarnings = last7DaysChartData[last7DaysChartData.length - 1]?.earnings || 0;
  const goalProgress = Math.min(100, Math.round((todayEarnings / (dailyEarningsGoal || 5000000)) * 100));

  const filteredJobs = useMemo(
    () =>
      jobs.filter((j) => {
        const mP = priorityFilter === 'All' || (j.priority || 'Medium') === priorityFilter;
        const mC = categoryFilter === 'All' || j.categorizedTag === categoryFilter;
        return mP && mC;
      }),
    [jobs, priorityFilter, categoryFilter],
  );

  const categoryOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const j of jobs) {
      const tag = j.categorizedTag || (j.categoryKey ? String(j.categoryKey) : '');
      if (!tag) continue;
      map.set(tag, (map.get(tag) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [jobs]);

  const priorityCounts = {
    All: jobs.length,
    High: jobs.filter((j) => (j.priority || 'Medium') === 'High').length,
    Medium: jobs.filter((j) => (j.priority || 'Medium') === 'Medium').length,
    Low: jobs.filter((j) => (j.priority || 'Medium') === 'Low').length,
  };

  const stages: { key: FreelanceJob['status']; title: string; desc: string; borderCls: string; dotCls: string }[] = [
    { key: 'new', title: 'شکارشده', desc: 'بررسی نشده', borderCls: 'border-t-amber-500', dotCls: 'bg-amber-500' },
    { key: 'bidded', title: 'پیشنهاد شده', desc: 'منتظر پاسخ', borderCls: 'border-t-sky-500', dotCls: 'bg-sky-500' },
    { key: 'in_progress', title: 'در حال اجرا', desc: 'ایجنت فعال', borderCls: 'border-t-indigo-500', dotCls: 'bg-indigo-500' },
    { key: 'ready', title: 'آماده تحویل', desc: 'در مخزن', borderCls: 'border-t-teal-500', dotCls: 'bg-teal-500' },
    { key: 'completed', title: 'تسویه شده', desc: 'واریز شد', borderCls: 'border-t-emerald-500', dotCls: 'bg-emerald-500' },
  ];

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto">
      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="kl-panel p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
            <span>درآمد امروز</span>
            <Coins className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-[22px] font-bold text-[var(--text-primary)] tabular-nums">
            {todayEarnings.toLocaleString('fa-IR')} تومان
          </div>
          <div className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
            {completedJobs.length.toLocaleString('fa-IR')} پروژه تسویه شده
          </div>
        </div>

        <div className="kl-panel p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
            <span>پیشرفت هدف روزانه</span>
            <Target className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="flex items-center gap-3 mt-1">
            <div className="flex-1 h-2.5 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${goalProgress}%` }}
              />
            </div>
            <span className="font-bold text-[14px] text-[var(--text-primary)] tabular-nums">{goalProgress}%</span>
          </div>
          <div className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
            هدف: {dailyEarningsGoal.toLocaleString('fa-IR')} تومان
          </div>
        </div>

        <div className="kl-panel p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--text-muted)]">
            <span>سرعت تحویل ایجنت</span>
            <Clock className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-[22px] font-bold text-[var(--text-primary)]">۴۵ دقیقه</div>
          <div className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
            رضایت ۹۸٪ · جمع ۷ روز: {sevenDaysTotal.toLocaleString('fa-IR')} ت
          </div>
        </div>
      </div>

      {/* Funnel dashboard (D3) */}
      <BrutalCollapsible title="قیف تبدیل پایپ‌لاین (Funnel)" icon={Layers} defaultOpen={false} storageKey="pipeline-funnel">
        <div className="p-2">
          <PipelineDashboard jobs={jobs} />
        </div>
      </BrutalCollapsible>

      {/* Revenue trend chart */}
      <BrutalCollapsible title="روند درآمد ۷ روز اخیر" icon={TrendingUp} defaultOpen={true} storageKey="pipeline-chart">
        <div className="h-[220px] w-full text-[var(--text-muted)]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={last7DaysChartData} margin={{ top: 10, right: 12, left: 12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.15} vertical={false} />
              <XAxis dataKey="dayLabel" stroke="currentColor" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke="currentColor" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `${(v / 1000000).toFixed(1)}M`} />
              <Tooltip content={<CustomTooltip />} />
              <Line
                type="monotone"
                dataKey="earnings"
                stroke="#6366f1"
                strokeWidth={2.5}
                dot={{ fill: '#6366f1', stroke: '#ffffff', strokeWidth: 2, r: 4 }}
                activeDot={{ fill: '#10b981', stroke: '#ffffff', strokeWidth: 2, r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </BrutalCollapsible>

      {/* Pipeline filters */}
      <BrutalCollapsible title="فیلتر پایپ‌لاین" icon={Filter} defaultOpen={true} storageKey="pipeline-filters">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['All', 'High', 'Medium', 'Low'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setPriorityFilter(k)}
                className={`px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold flex items-center gap-1.5 transition-colors tabular-nums ${
                  priorityFilter === k
                    ? 'bg-indigo-600 text-white border-transparent'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                }`}
              >
                {k !== 'All' && <span className={`w-2 h-2 rounded-full ${PRIORITY_CFG[k as PriorityLevel].dot}`} />}
                <span>{k === 'All' ? 'همه' : PRIORITY_CFG[k as PriorityLevel].label}</span>
                <span className="opacity-75 text-[10.5px]">({(priorityCounts as any)[k]})</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[var(--text-muted)]" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="kl-select !h-9 !w-auto text-[12px]"
            >
              <option value="All">همه دسته‌ها ({jobs.length})</option>
              {categoryOptions.map(([tag, count]) => (
                <option key={tag} value={tag}>
                  {tag} ({count})
                </option>
              ))}
            </select>
          </div>
        </div>
      </BrutalCollapsible>

      {/* Kanban board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5 items-start">
        {stages.map((stage) => {
          const stageJobs = filteredJobs.filter((j) => j.status === stage.key);
          const stageTotal = stageJobs.reduce((a, j) => a + (j.proposedPrice || j.budget || 0), 0);
          const collapsed = collapsedStages[stage.key];
          return (
            <div
              key={stage.key}
              className={`kl-panel border-t-[3px] ${stage.borderCls} flex flex-col overflow-hidden`}
            >
              <div className="px-3.5 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[12.5px] font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${stage.dotCls}`} />
                    <span>{stage.title}</span>
                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[10.5px] font-semibold tabular-nums">
                      {stageJobs.length}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                    {stage.desc}
                    {stageTotal > 0 ? ` · ${(stageTotal / 1000000).toFixed(1)} م.ت` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCollapsedStages((s) => ({ ...s, [stage.key]: !s[stage.key] }))}
                  className="w-7 h-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
                  aria-label="باز/بسته کردن ستون"
                >
                  {collapsed ? <ChevronDown className="w-4 h-4" /> : <BarChart2 className="w-4 h-4" />}
                </button>
              </div>

              {!collapsed && (
                <div className="flex-1 p-2.5 space-y-2.5 bg-[var(--surface-subtle)]/40 overflow-y-auto max-h-[560px] kl-scroll">
                  {stageJobs.length === 0 ? (
                    <div className="py-10 text-center text-[11.5px] text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-xl bg-[var(--surface-card)]/50">
                      موردی نیست
                    </div>
                  ) : (
                    stageJobs.map((job) => {
                      const pri = (job.priority || 'Medium') as PriorityLevel;
                      const cfg = PRIORITY_CFG[pri];
                      return (
                        <div key={job.id} className="kl-card p-3 space-y-2">
                          <h4 className="text-[12.5px] font-semibold text-[var(--text-primary)] leading-5 line-clamp-2">
                            {job.title}
                          </h4>

                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px]">
                            <div className="flex items-center gap-1.5 text-[var(--text-muted)] min-w-0">
                              <span className="truncate">{job.platform}</span>
                              {job.categorizedTag && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate max-w-[90px]">{job.categorizedTag}</span>
                                </>
                              )}
                            </div>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                              {(job.proposedPrice || job.budget).toLocaleString('fa-IR')} ت
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() => setPriorityOpen(priorityOpen === job.id ? null : job.id)}
                                className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 transition-colors"
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                                <span>اولویت {cfg.label}</span>
                                <ChevronDown className="w-3 h-3 opacity-60" />
                              </button>
                              {priorityOpen === job.id && (
                                <div className="absolute top-full right-0 mt-1 z-20 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-xl shadow-[var(--shadow-elevated)] p-1 min-w-[130px]">
                                  {(['High', 'Medium', 'Low'] as PriorityLevel[]).map((p) => (
                                    <button
                                      key={p}
                                      type="button"
                                      onClick={() => {
                                        onUpdatePriority?.(job.id, p);
                                        setPriorityOpen(null);
                                      }}
                                      className={`w-full text-right px-2.5 py-1.5 rounded-lg text-[11px] font-medium flex items-center justify-between transition-colors ${
                                        p === pri
                                          ? 'bg-indigo-600 text-white'
                                          : 'text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
                                      }`}
                                    >
                                      <span className="flex items-center gap-1.5">
                                        <span className={`w-2 h-2 rounded-full ${PRIORITY_CFG[p].dot}`} />
                                        {PRIORITY_CFG[p].label}
                                      </span>
                                      {p === pri && <CheckCircle2 className="w-3 h-3" />}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px] font-semibold">
                            {stage.key === 'new' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onSelectJobForProposal(job)}
                                  className="text-indigo-600 dark:text-indigo-400 hover:underline"
                                >
                                  پروپوزال
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onMoveJobStatus(job.id, 'bidded')}
                                  className="mr-auto kl-btn kl-btn--subtle !h-7 !px-2 !text-[10.5px]"
                                  title="ثبت پیشنهاد در کارنامه (SPEC-005)"
                                >
                                  ثبت پیشنهاد ←
                                </button>
                              </>
                            )}
                            {stage.key === 'bidded' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onSelectJobForCoding(job)}
                                  className="flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline"
                                >
                                  <Code2 className="w-3 h-3" /> کدنویسی
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onMoveJobStatus(job.id, 'in_progress')}
                                  className="mr-auto kl-btn kl-btn--subtle !h-7 !px-2 !text-[10.5px]"
                                >
                                  شروع ←
                                </button>
                              </>
                            )}
                            {stage.key === 'in_progress' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onSelectJobForCoding(job)}
                                  className="text-indigo-600 dark:text-indigo-400 hover:underline"
                                >
                                  سورس
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onMoveJobStatus(job.id, 'ready')}
                                  className="mr-auto kl-btn kl-btn--subtle !h-7 !px-2 !text-[10.5px]"
                                >
                                  آماده ←
                                </button>
                              </>
                            )}
                            {stage.key === 'ready' && (
                              <>
                                <span className="text-teal-600 dark:text-teal-400 text-[10.5px]">آماده تایید</span>
                                <button
                                  type="button"
                                  onClick={() => onMoveJobStatus(job.id, 'completed')}
                                  className="mr-auto kl-btn kl-btn--mint !h-7 !px-2 !text-[10.5px]"
                                >
                                  تسویه ✓
                                </button>
                              </>
                            )}
                            {stage.key === 'completed' && (
                              <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 w-full justify-center">
                                <CheckCircle2 className="w-3.5 h-3.5" /> تسویه شد
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
