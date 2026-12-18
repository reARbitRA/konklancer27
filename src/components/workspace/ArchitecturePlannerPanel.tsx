import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  FileCheck2,
  HelpCircle,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ArchitecturePlan, FreelanceJob } from '../../types';
import {
  answerArchitectureQuestion,
  applyArchitecturePlanEdit,
  approveArchitecturePlan,
  generateArchitecturePlan,
  selectRecommendedOption,
} from '../../services/architecturePlanner';

interface ArchitecturePlannerPanelProps {
  job: FreelanceJob;
  onSavePlan: (plan: ArchitecturePlan | undefined) => void;
  aiAvailable?: boolean | null;
  onOpenSettings?: () => void;
}

type PlannerTab = 'overview' | 'questions' | 'options' | 'roadmap';

const STATUS_BADGE_MAP: Record<
  ArchitecturePlan['status'],
  { label: string; className: string }
> = {
  draft: {
    label: 'پیش‌نویس',
    className:
      'bg-slate-500/15 text-slate-800 dark:text-slate-200 border border-slate-500/30',
  },
  'needs-answers': {
    label: 'نیازمند پاسخ به پرسش‌ها',
    className:
      'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30',
  },
  'ready-for-review': {
    label: 'آماده بازبینی و تأیید',
    className:
      'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border border-indigo-500/30',
  },
  approved: {
    label: 'تأییدشده توسط مالک',
    className:
      'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30',
  },
};

export const ArchitecturePlannerPanel: React.FC<ArchitecturePlannerPanelProps> = ({
  job,
  onSavePlan,
  aiAvailable,
  onOpenSettings,
}) => {
  const plan = job.architecturePlan;
  const [activeTab, setActiveTab] = useState<PlannerTab>('overview');
  const [briefOverride, setBriefOverride] = useState<string>(job.description || '');
  const [ownerNotesDraft, setOwnerNotesDraft] = useState<string>(plan?.ownerNotes || '');
  const [isPlanning, setIsPlanning] = useState(false);
  const [plannerError, setPlannerError] = useState<{
    message: string;
    details?: string[];
  } | null>(null);
  const [newRequirementText, setNewRequirementText] = useState('');
  const [newNonGoalText, setNewNonGoalText] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setBriefOverride(job.description || '');
    setOwnerNotesDraft(job.architecturePlan?.ownerNotes || '');
    setPlannerError(null);
    setNewRequirementText('');
    setNewNonGoalText('');
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id]);

  const handleRunPlanner = async (includeExistingAnswers: boolean) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsPlanning(true);
    setPlannerError(null);
    try {
      const generated = await generateArchitecturePlan(job, {
        briefOverride,
        ownerNotes: ownerNotesDraft,
        answeredQuestions: includeExistingAnswers ? plan?.openQuestions : undefined,
        signal: controller.signal,
      });
      onSavePlan(generated);
      if (generated.openQuestions.some((q) => !q.answer?.trim())) {
        setActiveTab('questions');
      } else {
        setActiveTab('options');
      }
    } catch (err: any) {
      setPlannerError({
        message: err?.message || 'تولید طرح معماری ناموفق بود.',
        details: Array.isArray(err?.details) ? err.details : undefined,
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsPlanning(false);
    }
  };

  const handleCancelPlanner = () => {
    abortRef.current?.abort();
  };

  const commitEdit = (updater: (draft: ArchitecturePlan) => ArchitecturePlan) => {
    if (!plan) return;
    setPlannerError(null);
    onSavePlan(applyArchitecturePlanEdit(plan, updater));
  };

  const handleApprove = () => {
    if (!plan) return;
    try {
      setPlannerError(null);
      const approved = approveArchitecturePlan(plan);
      onSavePlan(approved);
    } catch (err: any) {
      setPlannerError({
        message: err?.message || 'طرح برای تأیید معتبر نیست.',
        details: Array.isArray(err?.details) ? err.details : undefined,
      });
    }
  };

  const handleRevokeApproval = () => {
    if (!plan) return;
    const hasUnanswered = plan.openQuestions.some((q) => !q.answer?.trim());
    onSavePlan({
      ...plan,
      status: hasUnanswered ? 'needs-answers' : 'ready-for-review',
      approvedAt: undefined,
    });
  };

  const unansweredCount = plan
    ? plan.openQuestions.filter((q) => !q.answer?.trim()).length
    : 0;

  return (
    <div
      className="kl-panel p-4 space-y-4 bg-[var(--surface-card)]"
      data-testid="architecture-planner-panel"
    >
      {/* Header & Primary Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/12 border border-indigo-500/25 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-[13.5px] font-bold text-[var(--text-primary)]">
              مرحله ۱: طراح معماری و تایید مالک (Architecture Planner)
            </h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              پیش از تولید کد، مسئله، گزینه‌ها، فرضیات، محدودیت‌ها و نقشه راه را بررسی، ویرایش و تأیید کنید.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {plan && (
            <span
              data-testid="planner-status-badge"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${STATUS_BADGE_MAP[plan.status].className}`}
            >
              {STATUS_BADGE_MAP[plan.status].label}
            </span>
          )}
          {plan?.editedByOwner && plan.status !== 'approved' && (
            <span className="px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-sky-500/12 text-sky-700 dark:text-sky-300 border border-sky-500/25">
              ویرایش‌شده (نیازمند تأیید)
            </span>
          )}
          {isPlanning ? (
            <button
              type="button"
              onClick={handleCancelPlanner}
              className="kl-btn kl-btn--subtle kl-btn--sm text-red-600 dark:text-red-400"
            >
              <X className="w-3.5 h-3.5" />
              <span>لغو طراحی</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleRunPlanner(Boolean(plan))}
                disabled={aiAvailable === false}
                data-testid="generate-plan-btn"
                className="kl-btn kl-btn--primary kl-btn--sm"
              >
                {plan ? (
                  <RefreshCw className="w-3.5 h-3.5" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{plan ? 'بازطراحی با پاسخ‌ها' : 'طراحی طرح معماری'}</span>
              </button>
              {plan && plan.status !== 'approved' && (
                <button
                  type="button"
                  onClick={handleApprove}
                  data-testid="approve-plan-btn"
                  className="kl-btn kl-btn--mint kl-btn--sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>تأیید طرح و آزادسازی تولید کد</span>
                </button>
              )}
              {plan && plan.status === 'approved' && (
                <button
                  type="button"
                  onClick={handleRevokeApproval}
                  className="kl-btn kl-btn--subtle kl-btn--sm"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>لغو تأیید برای ویرایش</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Brief & Owner Priorities Input */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
            متن بریف / دامنه پروژه (قابل تکمیل پیش از طراحی)
          </label>
          <textarea
            rows={2}
            value={briefOverride}
            onChange={(e) => setBriefOverride(e.target.value)}
            placeholder="شرح پروژه کارفرما، محدودیت‌ها و ورودی‌های واقعی..."
            className="kl-input min-h-[58px] text-[12px]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
            یادداشت و اولویت‌های مالک (بودجه، استقرار، استک ترجیحی یا خط قرمزها)
          </label>
          <textarea
            rows={2}
            value={ownerNotesDraft}
            onChange={(e) => {
              const val = e.target.value;
              setOwnerNotesDraft(val);
              if (plan) {
                commitEdit((draft) => ({ ...draft, ownerNotes: val }));
              }
            }}
            placeholder="مثال: اجرا روی سرور تک‌گره‌ای بدون دیتابیس خارجی، اولویت نگهداری ساده..."
            className="kl-input min-h-[58px] text-[12px]"
          />
        </div>
      </div>

      {aiAvailable === false && (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-[11.5px] text-amber-800 dark:text-amber-200">
          <span>کلید یا سرویس هوش مصنوعی برای طراح معماری فعال نیست.</span>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="kl-btn kl-btn--subtle kl-btn--sm"
            >
              تنظیمات AI
            </button>
          )}
        </div>
      )}

      {isPlanning && (
        <div className="p-3 rounded-xl bg-[var(--surface-subtle)] border border-indigo-500/30 flex items-center gap-2.5 text-[12px] text-[var(--text-primary)]">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500 shrink-0" />
          <span>
            در حال تحلیل بریف، استخراج نیازمندی‌ها، فرضیات، پرسش‌ها و مقایسه گزینه‌های معماری...
          </span>
        </div>
      )}

      {plannerError && (
        <div
          className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-[12px] space-y-1.5"
          role="alert"
        >
          <div className="flex items-start justify-between gap-2 font-semibold">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {plannerError.message}
            </span>
            <button
              type="button"
              onClick={() => setPlannerError(null)}
              aria-label="بستن خطای طراح"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {plannerError.details && plannerError.details.length > 0 && (
            <ul className="list-disc pr-5 text-[11px] space-y-0.5">
              {plannerError.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Plan Review & Editing Surface */}
      {plan && (
        <div className="space-y-3 border-t border-[var(--border-hairline)] pt-3">
          {/* Sub-navigation Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'overview', label: 'پروژه، نیازمندی‌ها و داده', icon: FileCheck2 },
                  {
                    id: 'questions',
                    label: `فرضیات و پرسش‌ها (${unansweredCount > 0 ? `${unansweredCount} بی‌پاسخ` : plan.openQuestions.length})`,
                    icon: HelpCircle,
                  },
                  {
                    id: 'options',
                    label: `مقایسه گزینه‌ها (${plan.options.length}) و طراحی`,
                    icon: Layers,
                  },
                  { id: 'roadmap', label: 'نقشه راه و ریسک‌ها', icon: ShieldAlert },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11.5px] font-semibold flex items-center gap-1.5 border transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-transparent'
                        : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {plan.modelUsed && (
              <span className="text-[10.5px] font-mono text-[var(--text-muted)]" dir="ltr">
                {plan.providerUsed ? `${plan.providerUsed} · ` : ''}
                {plan.modelUsed}
              </span>
            )}
          </div>

          {/* TAB 1: Overview, Requirements, Non-Goals, Constraints, NFRs, Data */}
          {activeTab === 'overview' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    هدف پروژه (Project Goal)
                  </label>
                  <input
                    value={plan.projectGoal}
                    onChange={(e) =>
                      commitEdit((d) => ({ ...d, projectGoal: e.target.value }))
                    }
                    className="kl-input text-[12px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    سفرهای کاربری (هر خط یک مسیر)
                  </label>
                  <textarea
                    rows={2}
                    value={plan.userJourneys.join('\n')}
                    onChange={(e) =>
                      commitEdit((d) => ({
                        ...d,
                        userJourneys: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }))
                    }
                    className="kl-input min-h-[54px] text-[12px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  درک دقیق مسأله (Project Understanding)
                </label>
                <textarea
                  rows={2}
                  value={plan.projectUnderstanding}
                  onChange={(e) =>
                    commitEdit((d) => ({ ...d, projectUnderstanding: e.target.value }))
                  }
                  className="kl-input min-h-[56px] text-[12px]"
                />
              </div>

              {/* Functional Requirements & Non-goals */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-2 bg-[var(--surface-subtle)]/40">
                  <div className="text-[12px] font-bold text-[var(--text-primary)]">
                    نیازمندی‌های عملکردی ({plan.functionalRequirements.length})
                  </div>
                  <div className="space-y-1.5 max-h-[220px] overflow-y-auto kl-scroll">
                    {plan.functionalRequirements.map((req, idx) => (
                      <div
                        key={req.id}
                        className="flex items-center gap-1.5 bg-[var(--surface-card)] p-1.5 rounded-lg border border-[var(--border-hairline)]"
                      >
                        <select
                          aria-label={`اولویت ${req.id}`}
                          value={req.priority}
                          onChange={(e) =>
                            commitEdit((d) => ({
                              ...d,
                              functionalRequirements: d.functionalRequirements.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      priority: e.target.value as 'must' | 'should' | 'could',
                                    }
                                  : r,
                              ),
                            }))
                          }
                          className="kl-input !h-7 !w-20 !px-1.5 text-[10.5px] font-mono shrink-0"
                        >
                          <option value="must">MUST</option>
                          <option value="should">SHOULD</option>
                          <option value="could">COULD</option>
                        </select>
                        <input
                          value={req.text}
                          onChange={(e) =>
                            commitEdit((d) => ({
                              ...d,
                              functionalRequirements: d.functionalRequirements.map((r, i) =>
                                i === idx ? { ...r, text: e.target.value } : r,
                              ),
                            }))
                          }
                          className="kl-input !h-7 text-[11.5px] flex-1"
                        />
                        {plan.functionalRequirements.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              commitEdit((d) => ({
                                ...d,
                                functionalRequirements: d.functionalRequirements.filter(
                                  (_, i) => i !== idx,
                                ),
                              }))
                            }
                            aria-label={`حذف ${req.id}`}
                            className="p-1 text-[var(--text-muted)] hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={newRequirementText}
                      onChange={(e) => setNewRequirementText(e.target.value)}
                      placeholder="افزودن نیازمندی جدید..."
                      className="kl-input !h-8 text-[11.5px] flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const text = newRequirementText.trim();
                        if (!text) return;
                        commitEdit((d) => ({
                          ...d,
                          functionalRequirements: [
                            ...d.functionalRequirements,
                            {
                              id: `REQ-${d.functionalRequirements.length + 1}`,
                              text,
                              priority: 'must',
                              acceptance: [],
                            },
                          ],
                        }));
                        setNewRequirementText('');
                      }}
                      className="kl-btn kl-btn--subtle !h-8 !px-2.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Non-goals & Constraints */}
                <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-2 bg-[var(--surface-subtle)]/40">
                  <div className="text-[12px] font-bold text-[var(--text-primary)]">
                    خارج از محدوده (Non-goals) و محدودیت‌ها
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10.5px] text-[var(--text-muted)]">بودجه</label>
                      <input
                        value={plan.constraints.budget}
                        onChange={(e) =>
                          commitEdit((d) => ({
                            ...d,
                            constraints: { ...d.constraints, budget: e.target.value },
                          }))
                        }
                        className="kl-input !h-8 text-[11.5px]"
                      />
                    </div>
                    <div>
                      <label className="text-[10.5px] text-[var(--text-muted)]">زمان‌بندی</label>
                      <input
                        value={plan.constraints.schedule}
                        onChange={(e) =>
                          commitEdit((d) => ({
                            ...d,
                            constraints: { ...d.constraints, schedule: e.target.value },
                          }))
                        }
                        className="kl-input !h-8 text-[11.5px]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1 max-h-[120px] overflow-y-auto kl-scroll">
                    {plan.nonGoals.map((ng, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          value={ng}
                          onChange={(e) =>
                            commitEdit((d) => ({
                              ...d,
                              nonGoals: d.nonGoals.map((item, i) =>
                                i === idx ? e.target.value : item,
                              ),
                            }))
                          }
                          className="kl-input !h-7 text-[11.5px] flex-1"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            commitEdit((d) => ({
                              ...d,
                              nonGoals: d.nonGoals.filter((_, i) => i !== idx),
                            }))
                          }
                          aria-label="حذف مورد خارج از محدوده"
                          className="p-1 text-[var(--text-muted)] hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={newNonGoalText}
                      onChange={(e) => setNewNonGoalText(e.target.value)}
                      placeholder="افزودن مورد خارج از محدوده (Non-goal)..."
                      className="kl-input !h-8 text-[11.5px] flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const t = newNonGoalText.trim();
                        if (!t) return;
                        commitEdit((d) => ({ ...d, nonGoals: [...d.nonGoals, t] }));
                        setNewNonGoalText('');
                      }}
                      className="kl-btn kl-btn--subtle !h-8 !px-2.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Non-Functional Requirements (Stated vs Assumption) & Data Sensitivity */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-1.5">
                  <div className="text-[12px] font-bold text-[var(--text-primary)]">
                    نیازمندی‌های غیرعملکردی (تفکیک اعلام‌شده / فرض)
                  </div>
                  {plan.nonFunctionalRequirements.length === 0 ? (
                    <div className="text-[11px] text-[var(--text-muted)]">
                      مورد غیرعملکردی خاصی اعلام یا مفروض نشده است.
                    </div>
                  ) : (
                    plan.nonFunctionalRequirements.map((nfr, idx) => (
                      <div
                        key={nfr.id}
                        className="flex items-center gap-2 text-[11.5px] p-1.5 rounded-lg bg-[var(--surface-subtle)]/50"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            commitEdit((d) => ({
                              ...d,
                              nonFunctionalRequirements: d.nonFunctionalRequirements.map(
                                (item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        source:
                                          item.source === 'stated' ? 'assumption' : 'stated',
                                      }
                                    : item,
                              ),
                            }))
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            nfr.source === 'stated'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {nfr.source === 'stated' ? 'اعلام‌شده' : 'فرض'}
                        </button>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {nfr.category}
                        </span>
                        <span className="text-[var(--text-primary)]">{nfr.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-1.5">
                  <div className="text-[12px] font-bold text-[var(--text-primary)]">
                    موجودیت‌های داده، نقش‌ها و حساسیت
                  </div>
                  {plan.dataAndSecurity.entities.map((ent, idx) => (
                    <div
                      key={`${ent.name}-${idx}`}
                      className="text-[11px] p-1.5 rounded-lg bg-[var(--surface-subtle)]/50 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-bold font-mono" dir="ltr">
                        {ent.name}
                      </span>
                      <span className="text-[var(--text-muted)]" dir="ltr">
                        {ent.fields.join(', ')}
                      </span>
                      <span className="kl-badge text-[10px]">{ent.sensitivity}</span>
                    </div>
                  ))}
                  {plan.dataAndSecurity.rolesAndPermissions.length > 0 && (
                    <div className="text-[11px] text-[var(--text-secondary)] pt-1">
                      نقش‌ها:{' '}
                      {plan.dataAndSecurity.rolesAndPermissions
                        .map((rp) => `${rp.role} (${rp.permissions.join(', ')})`)
                        .join(' | ')}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Assumptions & Targeted Questions */}
          {activeTab === 'questions' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-2">
                <div className="text-[12px] font-bold text-[var(--text-primary)]">
                  پرسش‌های کلیدی مؤثر بر معماری ({plan.openQuestions.length})
                </div>
                {plan.openQuestions.length === 0 ? (
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    پرسش باز مؤثر بر معماری ثبت نشده است.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {plan.openQuestions.map((q) => (
                      <div
                        key={q.id}
                        className="p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 space-y-1.5"
                      >
                        <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                          {q.question}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-muted)]">
                          تأثیر: {q.whyItMatters}
                        </div>
                        <input
                          value={q.answer || ''}
                          onChange={(e) => {
                            setPlannerError(null);
                            onSavePlan(
                              answerArchitectureQuestion(plan, q.id, e.target.value),
                            );
                          }}
                          placeholder="پاسخ خود را بنویسید (ذخیره و وضعیت به صورت خودکار به‌روز می‌شود)..."
                          data-testid={`question-answer-${q.id}`}
                          className="kl-input !h-8 text-[11.5px]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-2">
                <div className="text-[12px] font-bold text-[var(--text-primary)]">
                  فرضیات صریح طرح ({plan.assumptions.length})
                </div>
                {plan.assumptions.length === 0 ? (
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    فرضی ثبت نشده است.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {plan.assumptions.map((asm, idx) => (
                      <div
                        key={asm.id}
                        className="p-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 space-y-1"
                      >
                        <input
                          value={asm.text}
                          onChange={(e) =>
                            commitEdit((d) => ({
                              ...d,
                              assumptions: d.assumptions.map((item, i) =>
                                i === idx ? { ...item, text: e.target.value } : item,
                              ),
                            }))
                          }
                          className="kl-input !h-8 text-[11.5px]"
                        />
                        <div className="text-[10.5px] text-[var(--text-muted)]">
                          اثر فرض: {asm.impact}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Options Comparison, Tech Stack, Module Boundaries */}
          {activeTab === 'options' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {plan.options.map((opt) => {
                  const selected = plan.recommendedOptionId === opt.id;
                  return (
                    <div
                      key={opt.id}
                      data-testid={`arch-option-${opt.id}`}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                        selected
                          ? 'border-emerald-500/60 bg-emerald-500/5'
                          : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]/35'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[12.5px] font-bold text-[var(--text-primary)]">
                            {opt.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                            {opt.summary}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSavePlan(selectRecommendedOption(plan, opt.id))}
                          data-testid={`select-option-${opt.id}`}
                          className={`kl-btn kl-btn--sm shrink-0 ${
                            selected ? 'kl-btn--mint' : 'kl-btn--subtle'
                          }`}
                        >
                          {selected ? (
                            <>
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>گزینه منتخب</span>
                            </>
                          ) : (
                            <span>انتخاب این گزینه</span>
                          )}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[10.5px] bg-[var(--surface-card)] p-2 rounded-lg border border-[var(--border-hairline)]">
                        <div>
                          <strong>تناسب:</strong> {opt.evaluation.fit}
                        </div>
                        <div>
                          <strong>تلاش اجرا:</strong> {opt.evaluation.implementationEffort}
                        </div>
                        <div>
                          <strong>نگهداری:</strong> {opt.evaluation.maintainability}
                        </div>
                        <div>
                          <strong>بار عملیاتی:</strong> {opt.evaluation.operationalBurden}
                        </div>
                        <div>
                          <strong>امنیت:</strong> {opt.evaluation.security}
                        </div>
                        <div>
                          <strong>هزینه:</strong> {opt.evaluation.cost}
                        </div>
                        <div className="col-span-2">
                          <strong>ریسک مهاجرت:</strong> {opt.evaluation.migrationRisk}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                          پشته فناوری و توجیه انتخاب:
                        </div>
                        {opt.techStack.map((tech, idx) => (
                          <div
                            key={`${tech.layer}-${idx}`}
                            className="text-[11px] p-1.5 rounded bg-[var(--surface-card)] border border-[var(--border-hairline)]"
                          >
                            <span className="font-bold text-indigo-600 dark:text-indigo-400">
                              {tech.layer}: {tech.choice}
                            </span>{' '}
                            — {tech.rationale}{' '}
                            <span className="text-[10px] text-[var(--text-muted)]">
                              ({tech.versionConfidence})
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    دلیل انتخاب گزینه پیشنهادی (قابل ویرایش)
                  </label>
                  <textarea
                    rows={2}
                    value={plan.recommendationRationale}
                    onChange={(e) =>
                      commitEdit((d) => ({ ...d, recommendationRationale: e.target.value }))
                    }
                    className="kl-input min-h-[54px] text-[12px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    خلاصه توازن‌ها (Trade-offs)
                  </label>
                  <textarea
                    rows={2}
                    value={plan.tradeOffsSummary}
                    onChange={(e) =>
                      commitEdit((d) => ({ ...d, tradeOffsSummary: e.target.value }))
                    }
                    className="kl-input min-h-[54px] text-[12px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    نحوه استقرار (Deployment Approach)
                  </label>
                  <input
                    value={plan.architectureDesign.deploymentApproach}
                    onChange={(e) =>
                      commitEdit((d) => ({
                        ...d,
                        architectureDesign: {
                          ...d.architectureDesign,
                          deploymentApproach: e.target.value,
                        },
                      }))
                    }
                    className="kl-input text-[12px]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                    راهبرد تست (Testing Strategy)
                  </label>
                  <input
                    value={plan.architectureDesign.testingStrategy}
                    onChange={(e) =>
                      commitEdit((d) => ({
                        ...d,
                        architectureDesign: {
                          ...d.architectureDesign,
                          testingStrategy: e.target.value,
                        },
                      }))
                    }
                    className="kl-input text-[12px]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: Risks & Staged Roadmap */}
          {activeTab === 'roadmap' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-2">
                <div className="text-[12px] font-bold text-[var(--text-primary)]">
                  نقشه راه مرحله‌ای ({plan.roadmap.length})
                </div>
                {plan.roadmap.map((stage, idx) => (
                  <div
                    key={stage.id}
                    className="p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 space-y-1"
                  >
                    <input
                      value={stage.goal}
                      onChange={(e) =>
                        commitEdit((d) => ({
                          ...d,
                          roadmap: d.roadmap.map((st, i) =>
                            i === idx ? { ...st, goal: e.target.value } : st,
                          ),
                        }))
                      }
                      className="kl-input !h-8 text-[12px] font-semibold"
                    />
                    <div className="text-[10.5px] text-[var(--text-muted)]">
                      خروجی‌ها: {stage.deliverables.join('، ') || 'مشخص‌شده'}
                    </div>
                    {stage.acceptanceChecks.length > 0 && (
                      <div className="text-[10.5px] text-[var(--text-secondary)]">
                        بررسی پذیرش: {stage.acceptanceChecks.join('، ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-2">
                <div className="text-[12px] font-bold text-[var(--text-primary)]">
                  ریسک‌های فنی و راهکار کاهش ریسک ({plan.risks.length})
                </div>
                {plan.risks.map((r) => (
                  <div
                    key={r.id}
                    className="p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/40 text-[11.5px] space-y-0.5"
                  >
                    <div className="font-semibold text-[var(--text-primary)]">
                      [{r.severity.toUpperCase()}] {r.risk}
                    </div>
                    <div className="text-[var(--text-secondary)]">
                      کاهش ریسک: {r.mitigation}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
