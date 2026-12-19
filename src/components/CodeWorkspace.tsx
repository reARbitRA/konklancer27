import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Download,
  Copy,
  Check,
  Sparkles,
  FileText,
  Printer,
  Archive,
  Wand2,
  Eye,
  Edit3,
  Plus,
  Loader2,
  Layers,
  Award,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  X,
  Zap,
  Search,
  Save,
  CornerDownLeft,
  Terminal,
  Compass,
  Lock,
} from 'lucide-react';
import { ArchitecturePlan, DeliverableBlueprintMode, FreelanceJob } from '../types';
import {
  BLUEPRINT_MODES,
  DeliveryProgressState,
  buildExecutiveClientDocumentHtml,
  detectOptimalBlueprintMode,
  generateEnterpriseDeliverablePackage,
  refineSingleDeliverableFile,
} from '../services/deliveryEngine';
import { assertPlanApprovedForGeneration } from '../services/architecturePlanner';
import {
  ArbiterAuditResult,
  ServerVerificationEvidence,
  runArbiterQualityGate,
} from '../services/arbiterEngine';
import { hasConfiguredBrowserKey, isStandaloneClientMode } from '../services/browserLLM';
import { apiFetch } from '../utils/apiFetch';
import { createZipBlob } from '../utils/zipBuilder';
import { safeCopyText } from '../utils/safeClipboard';
import { downloadBlob } from '../utils/safeDownload';
import { BrutalCollapsible } from './brutalist/Collapsible';
import { FileTree } from './workspace/FileTree';
import { CodeEditor } from './workspace/CodeEditor';
import { MarkdownView } from './workspace/MarkdownView';
import { PromptDialog } from './workspace/PromptDialog';
import { StudioRunnerPanel } from './workspace/StudioRunnerPanel';
import { ArchitecturePlannerPanel } from './workspace/ArchitecturePlannerPanel';
import { buildFileTree, isValidFilePath, renameFileKey, searchInFiles, LANGUAGE_LABEL, languageOf } from './workspace/fileTree';

interface CodeWorkspaceProps {
  job: FreelanceJob | null;
  onUpdateJob?: (updatedJob: FreelanceJob) => void;
  onUpdateJobFiles?: (jobId: string, files: Record<string, string>) => void;
  onOpenGitHubPush?: (job: FreelanceJob, files: Record<string, string>) => void;
  onUpdateJobRepoUrl?: (jobId: string, repoUrl: string) => void;
  githubToken?: string;
  aiAvailable?: boolean | null;
  onOpenSettings?: () => void;
}

function defaultMode(): DeliverableBlueprintMode {
  return 'software_mvp';
}

export const CodeWorkspace: React.FC<CodeWorkspaceProps> = ({
  job,
  onUpdateJob,
  onUpdateJobFiles,
  onOpenGitHubPush,
  aiAvailable,
  onOpenSettings,
}) => {
  const [mode, setMode] = useState<DeliverableBlueprintMode>('software_mvp');
  const [architectBrief, setArchitectBrief] = useState('');
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [viewMode, setViewMode] = useState<'rendered' | 'editor'>('rendered');
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<DeliveryProgressState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refinePrompt, setRefinePrompt] = useState('');
  const [isRefining, setIsRefining] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newFileFolder, setNewFileFolder] = useState<string | null>(null);
  const [newFileName, setNewFileName] = useState('');
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [arbiterResult, setArbiterResult] = useState<ArbiterAuditResult | null>(null);
  const [fileListCollapsed, setFileListCollapsed] = useState(false);
  const [briefCollapsed, setBriefCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [revealLine, setRevealLine] = useState<number | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1, selected: 0 });
  const [savedFlash, setSavedFlash] = useState(false);
  const [editedPaths, setEditedPaths] = useState<Set<string>>(() => new Set());
  const [runnerOpen, setRunnerOpen] = useState(true);
  const [runnerBadge, setRunnerBadge] = useState<{ passed: boolean; summary: string } | null>(null);
  const generateAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!job) return;
    setMode(job.blueprintMode && job.blueprintMode !== 'auto' ? job.blueprintMode : detectOptimalBlueprintMode(job) || defaultMode());
    const merged = job.solutionCode || job.generatedFiles || {};
    const keys = Object.keys(merged);
    if (keys.length > 0) {
      setSelectedFile((prev) => (prev && merged[prev] ? prev : keys[0]));
      setViewMode(keys[0].endsWith('.md') ? 'rendered' : 'editor');
    } else setSelectedFile('');
    setErrorMessage(null);
    setEditedPaths(new Set());
    setRenameTarget(null);
    setDeleteTarget(null);
    setNewFileFolder(null);
    setRunnerBadge(null);
    setArbiterResult(null);
    return () => {
      generateAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id]);

  const files = useMemo(() => job?.solutionCode || job?.generatedFiles || {}, [job?.solutionCode, job?.generatedFiles]);
  const fileNames = useMemo(() => Object.keys(files).sort(), [files]);
  const tree = useMemo(() => buildFileTree(files), [files]);
  const searchHits = useMemo(() => searchInFiles(files, searchQuery), [files, searchQuery]);
  const totalMatches = useMemo(() => searchHits.reduce((sum, hit) => sum + hit.matches.length, 0), [searchHits]);

  const activeFile = selectedFile && files[selectedFile] !== undefined ? selectedFile : fileNames[0] || '';
  const activeContent = activeFile ? files[activeFile] || '' : '';
  const isMarkdown = activeFile.toLowerCase().endsWith('.md');

  const commit = (next: Record<string, string>, extra?: Partial<FreelanceJob>) => {
    if (!job) return;
    const updated: FreelanceJob = { ...job, ...extra, solutionCode: next, generatedFiles: next };
    onUpdateJob?.(updated);
    onUpdateJobFiles?.(job.id, next);
  };

  const savePlan = (nextPlan: ArchitecturePlan | undefined) => {
    if (!job) return;
    const updated: FreelanceJob = {
      ...job,
      architecturePlan: nextPlan,
      architecturePlanStatus: nextPlan?.status,
    };
    onUpdateJob?.(updated);
  };

  const planApproved =
    job?.architecturePlan?.status === 'approved' && Boolean(job?.architecturePlan?.approvedAt);

  if (!job) {
    return (
      <div className="max-w-[780px] mx-auto kl-panel p-10 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center mb-4 text-indigo-600 dark:text-indigo-400">
          <Award className="w-7 h-7" />
        </div>
        <h2 className="text-[17px] font-bold text-[var(--text-primary)]">استودیو معماری و پکیج تحویل</h2>
        <p className="text-[12.5px] text-[var(--text-muted)] mt-2 leading-6 max-w-[560px] mx-auto">
          یک پروژه از رادار شکار انتخاب کنید تا ابتدا طرح معماری آن طراحی و تأیید شود و سپس فایل‌های تحویلی در این محیط تولید شوند.
        </p>
      </div>
    );
  }

  const handleGenerate = async () => {
    try {
      assertPlanApprovedForGeneration(job.architecturePlan);
    } catch (gateErr: any) {
      setErrorMessage(gateErr?.message || 'ابتدا طرح معماری را بررسی و تأیید کنید.');
      return;
    }

    generateAbortRef.current?.abort();
    const controller = new AbortController();
    generateAbortRef.current = controller;

    setIsGenerating(true);
    setErrorMessage(null);
    setProgress({ stage: 1, totalStages: 3, label: 'آماده‌سازی تولید کد بر اساس طرح معماری تأییدشده...' });
    try {
      const result = await generateEnterpriseDeliverablePackage(job, {
        mode,
        customBrief: architectBrief,
        plan: job.architecturePlan,
        requireApprovedPlan: true,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
        partialFilesCallback: (pf) => {
          const keys = Object.keys(pf);
          if (keys.length) {
            commit({ ...files, ...pf }, { blueprintMode: mode });
            setSelectedFile((c) => c || keys[0]);
          }
        },
      });
      const finalKeys = Object.keys(result.files).sort();
      commit(result.files, {
        status: 'in_progress',
        blueprintMode: result.resolvedMode,
        executiveSummary: result.files['00-Executive-Pitch-and-Roadmap.md'] || '',
      });
      if (finalKeys.length) {
        setSelectedFile(finalKeys[0]);
        setViewMode(finalKeys[0].endsWith('.md') ? 'rendered' : 'editor');
      }
      setProgress(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'خطا در تولید پکیج');
      setProgress(null);
    } finally {
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const handleAudit = async () => {
    if (!fileNames.length || isAuditing || isGenerating) return;
    setIsAuditing(true);
    setErrorMessage(null);
    setProgress({ stage: 1, totalStages: 2, label: 'مرحله ۱ از ۲: اجرای بررسی واقعی سینتکس و تست روی سرور...' });

    let verificationEvidence: ServerVerificationEvidence = {
      status: 'not_run',
      reason: 'در حالت مستقل (بدون سرور محلی)، بررسی اجرایی سرور در دسترس نیست.',
    };

    if (!isStandaloneClientMode()) {
      try {
        const resp = await apiFetch('/api/studio/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            files,
            mode: 'auto',
            timeoutMs: 12000,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data?.success) {
          verificationEvidence = {
            status: data.passed ? 'passed' : 'failed',
            mode: data.mode,
            runtime: data.runtime,
            command: data.command,
            exitCode: data.exitCode ?? null,
            timedOut: Boolean(data.timedOut),
            durationMs: data.durationMs,
            checks: Array.isArray(data.checks) ? data.checks : [],
            parsedErrors: Array.isArray(data.parsedErrors) ? data.parsedErrors : [],
            testSummary: data.testSummary,
            stdout: typeof data.stdout === 'string' ? data.stdout : '',
            stderr: typeof data.stderr === 'string' ? data.stderr : '',
          };
          setRunnerBadge({
            passed: Boolean(data.passed),
            summary: data.passed
              ? data.testSummary
                ? `${data.testSummary.passed}/${data.testSummary.total} تست پاس شد`
                : 'تست و سینتکس تایید شد'
              : `${(data.parsedErrors?.length || 1)} خطا در اجرا`,
          });
        } else {
          verificationEvidence = {
            status: 'skipped',
            reason: data?.error || `بررسی سرور در دسترس نبود (HTTP ${resp.status}).`,
          };
        }
      } catch (runErr: any) {
        verificationEvidence = {
          status: 'skipped',
          reason: runErr?.message || 'برقراری ارتباط با محیط اجرای سرور ناموفق بود.',
        };
      }
    }

    try {
      setProgress({ stage: 2, totalStages: 2, label: 'مرحله ۲ از ۲: ممیزی ARBITER v3.0 با شواهد اجرایی...' });
      const audit = await runArbiterQualityGate({
        job,
        files,
        verificationEvidence,
        onProgress: (msg) => setProgress({ stage: 2, totalStages: 2, label: msg }),
      });
      setArbiterResult(audit);
      commit(audit.remediatedFiles, {
        status: 'in_progress',
        blueprintMode: mode,
        executiveSummary: audit.remediatedFiles['00-Executive-Pitch-and-Roadmap.md'] || '',
      });
      setSelectedFile('00-Arbiter-Quality-Audit.md');
      setViewMode('rendered');
      setProgress(null);
    } catch (err: any) {
      setErrorMessage(err?.message || 'خطا در ممیزی');
      setProgress(null);
    } finally {
      setIsAuditing(false);
    }
  };

  const handleRefine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFile || !refinePrompt.trim() || isRefining) return;
    setIsRefining(true);
    setErrorMessage(null);
    try {
      const res = await refineSingleDeliverableFile({
        job,
        fileName: activeFile,
        currentContent: activeContent,
        instruction: refinePrompt.trim(),
      });
      commit({ ...files, [activeFile]: res.updatedContent });
      setRefinePrompt('');
    } catch (err: any) {
      setErrorMessage(err?.message || 'خطا در ارتقا');
    } finally {
      setIsRefining(false);
    }
  };

  const handleEdit = (text: string) => {
    if (!activeFile) return;
    commit({ ...files, [activeFile]: text });
    setEditedPaths((prev) => {
      if (prev.has(activeFile)) return prev;
      const next = new Set(prev);
      next.add(activeFile);
      return next;
    });
  };

  const handleSave = () => {
    if (!activeFile) return;
    commit({ ...files });
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1500);
  };

  const openFile = (path: string, line?: number) => {
    setSelectedFile(path);
    setViewMode(path.toLowerCase().endsWith('.md') ? (line ? 'editor' : 'rendered') : 'editor');
    setRevealLine(line ?? null);
  };

  const startNewFile = (folder: string) => {
    setNewFileFolder(folder);
    setNewFileName('');
    setRenameTarget(null);
    setDeleteTarget(null);
  };

  const handleAddFile = (e: React.FormEvent) => {
    e.preventDefault();
    const folder = newFileFolder ?? '';
    const raw = newFileName.trim();
    if (!raw) return;
    const path = raw.includes('/') ? raw : `${folder ? `${folder}/` : ''}${raw}`;
    if (!isValidFilePath(path)) {
      setErrorMessage(`مسیر «${path}» معتبر نیست. مسیر نسبی و بدون ../ بنویسید.`);
      return;
    }
    if (files[path] !== undefined) {
      setErrorMessage(`فایل «${path}» از قبل وجود دارد.`);
      return;
    }
    setErrorMessage(null);
    commit({ ...files, [path]: path.toLowerCase().endsWith('.md') ? `# ${path.split('/').pop()}\n\n` : '' });
    setSelectedFile(path);
    setViewMode(path.toLowerCase().endsWith('.md') ? 'rendered' : 'editor');
    setNewFileFolder(null);
    setNewFileName('');
  };

  const startRename = (path: string) => {
    setRenameTarget(path);
    setRenameValue(path);
    setDeleteTarget(null);
    setNewFileFolder(null);
  };

  const handleRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const next = renameValue.trim().replace(/\\/g, '/');
    if (!next || next === renameTarget) {
      setRenameTarget(null);
      return;
    }
    if (!isValidFilePath(next)) {
      setErrorMessage(`مسیر «${next}» معتبر نیست.`);
      return;
    }
    if (files[next] !== undefined) {
      setErrorMessage(`فایل «${next}» از قبل وجود دارد.`);
      return;
    }
    setErrorMessage(null);
    commit(renameFileKey(files, renameTarget, next));
    if (selectedFile === renameTarget) setSelectedFile(next);
    setRenameTarget(null);
  };

  const handleDelete = (path: string) => setDeleteTarget(path);
  const confirmDelete = () => {
    if (!deleteTarget) return;
    const next = { ...files };
    delete next[deleteTarget];
    commit(next);
    if (selectedFile === deleteTarget) setSelectedFile(Object.keys(next).sort()[0] || '');
    setDeleteTarget(null);
  };

  const trigger = (blob: Blob, name: string) => downloadBlob(blob, name);
  const slug = job.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'deliverable';
  const handleZip = () => {
    if (!fileNames.length) return;
    trigger(createZipBlob(files), `KonkLancer-Deliverable-${slug}.zip`);
  };
  const handleHtml = () => {
    if (!fileNames.length) return;
    trigger(new Blob([buildExecutiveClientDocumentHtml(job, files)], { type: 'text/html' }), `Executive-Dossier-${slug}.html`);
  };
  const handleDoc = () => {
    if (!fileNames.length) return;
    trigger(new Blob([`\ufeff${buildExecutiveClientDocumentHtml(job, files)}`], { type: 'application/msword' }), `Spec-${slug}.doc`);
  };
  const handleSingle = () => {
    if (!activeFile) return;
    trigger(new Blob([activeContent], { type: 'text/plain' }), activeFile.split('/').pop() || activeFile);
  };
  const handleCopy = async (k: string, t: string) => {
    const ok = await safeCopyText(t);
    setCopiedKey(ok ? k : null);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="space-y-4 max-w-[1700px] mx-auto">
      {/* Phase 1: Architecture Planner & Explicit Approval Gate */}
      <BrutalCollapsible
        title="طراح معماری پروژه و دروازه تأیید مالک"
        icon={Compass}
        defaultOpen={fileNames.length === 0 || !planApproved}
        storageKey="studio-planner"
      >
        <ArchitecturePlannerPanel
          job={job}
          onSavePlan={savePlan}
          aiAvailable={aiAvailable}
          onOpenSettings={onOpenSettings}
        />
      </BrutalCollapsible>

      {/* Top Studio Configuration */}
      <BrutalCollapsible title={`استودیو: ${job.title.slice(0, 60)}`} icon={Layers} defaultOpen={true} storageKey="studio-top">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="kl-badge kl-badge--accent">
                {job.platform} · {job.category}
              </span>
              <span className="kl-badge font-mono tabular-nums">{job.budgetFormatted}</span>
              <span
                className="px-2.5 py-0.5 rounded-lg text-[11px] font-medium border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                data-testid="studio-ai-source"
              >
                {hasConfiguredBrowserKey()
                  ? 'کلید مستقیم دستگاه'
                  : aiAvailable
                    ? 'مسیر پشتیبان Gemini سرور'
                    : 'کلید هوش مصنوعی تنظیم نشده'}
              </span>
              {!planApproved && (
                <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  تولید کد نیازمند تأیید طرح معماری است
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isGenerating || isAuditing || !planApproved}
                title={planApproved ? 'تولید پکیج بر اساس طرح تأییدشده' : 'ابتدا طرح معماری را بسازید و تأیید کنید'}
                data-testid="studio-generate-btn"
                className="kl-btn kl-btn--primary kl-btn--sm"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : planApproved ? <Sparkles className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>{isGenerating ? 'در حال تولید ۳ مرحله‌ای...' : fileNames.length > 0 ? 'بازتولید کامل (۳ فاز)' : 'تولید معماری و فایل‌ها'}</span>
              </button>

              {fileNames.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setRunnerOpen((v) => !v)}
                    aria-pressed={runnerOpen}
                    className={`kl-btn kl-btn--sm ${runnerOpen ? 'kl-btn--mint' : 'kl-btn--subtle'}`}
                  >
                    <Terminal className="w-4 h-4" />
                    <span>اجرا، تست و دیباگ</span>
                    {runnerBadge && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md font-mono text-[10.5px] ${
                          runnerBadge.passed
                            ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                            : 'bg-red-500/20 text-red-800 dark:text-red-200'
                        }`}
                      >
                        {runnerBadge.summary}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleAudit}
                    disabled={isGenerating || isAuditing}
                    data-testid="studio-audit-btn"
                    className="kl-btn kl-btn--subtle kl-btn--sm"
                  >
                    {isAuditing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-emerald-500" />}
                    <span>ممیزی ARBITER</span>
                    {arbiterResult && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md font-mono text-[10.5px] tabular-nums ${
                          arbiterResult.verdict === 'VERIFIED_WITH_CHECKS'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : arbiterResult.verdict === 'CHECKS_FAILED'
                              ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                              : arbiterResult.verdict === 'NEEDS_REMEDIATION'
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                : 'bg-slate-500/15 text-[var(--text-secondary)]'
                        }`}
                      >
                        {arbiterResult.evidenceScore !== null ? `${arbiterResult.evidenceScore}/100` : 'بدون امتیاز'}
                      </span>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Blueprint selector */}
          <div className="rounded-xl border border-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => setBriefCollapsed(!briefCollapsed)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[12px] font-bold text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-indigo-500" /> الگوی مهندسی و خروجی تحویلی
              </span>
              {briefCollapsed ? <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" /> : <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />}
            </button>

            {!briefCollapsed && (
              <div className="p-3.5 space-y-3 bg-[var(--surface-card)]">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {BLUEPRINT_MODES.map((bm) => {
                    const sel = mode === bm.id;
                    return (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() => setMode(bm.id)}
                        className={`text-right p-3 rounded-xl border text-[12px] transition-all ${
                          sel
                            ? 'bg-indigo-600 text-white border-transparent shadow-xs'
                            : 'bg-[var(--surface-subtle)]/50 text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="font-bold">{bm.label}</div>
                        <span className={`block text-[10.5px] mt-1 ${sel ? 'text-indigo-100' : 'text-[var(--text-muted)]'}`}>
                          {bm.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
                    دستور اختصاصی برای معمار ارشد (اختیاری)
                  </label>
                  <textarea
                    rows={2}
                    value={architectBrief}
                    onChange={(e) => setArchitectBrief(e.target.value)}
                    placeholder="استک Python 3.11 + FastAPI + SQLite، لاگ کامل، تست pytest..."
                    className="kl-input min-h-[60px] text-[12px]"
                  />
                </div>
              </div>
            )}
          </div>

          {(isGenerating || isAuditing) && progress && (
            <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-indigo-500/30 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[var(--text-primary)]">
                <span className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin text-indigo-500" />
                  <span className="truncate">{progress.label}</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 tabular-nums">
                    Stage {progress.stage}/{progress.totalStages}
                  </span>
                  {isGenerating && (
                    <button
                      type="button"
                      onClick={() => generateAbortRef.current?.abort()}
                      className="kl-btn kl-btn--subtle !h-7 !px-2 !text-[11px]"
                    >
                      <X className="w-3 h-3" />
                      لغو
                    </button>
                  )}
                </div>
              </div>
              <div className="h-2 rounded-full bg-[var(--surface-card)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${Math.round((progress.stage / progress.totalStages) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {arbiterResult && (
            <div
              data-testid="arbiter-evidence-strip"
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-[12px] ${
                arbiterResult.verdict === 'VERIFIED_WITH_CHECKS'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                  : arbiterResult.verdict === 'CHECKS_FAILED'
                    ? 'bg-red-500/10 border-red-500/30 text-red-900 dark:text-red-200'
                    : arbiterResult.verdict === 'NEEDS_REMEDIATION'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                      : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-primary)]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="font-bold">{arbiterResult.verdictLabel}</span>
                <span className="text-[11px] opacity-85">
                  وضعیت سرور: {arbiterResult.verificationEvidence.status}
                  {arbiterResult.evidenceScore !== null ? ` · امتیاز: ${arbiterResult.evidenceScore}/100` : ' · بدون امتیاز اجرایی'}
                  {` · ${arbiterResult.findings.length} یافته`}
                  {arbiterResult.patchedFilesList.length > 0 ? ` · ${arbiterResult.patchedFilesList.length} فایل اصلاح‌شده (دوباره تست کنید)` : ''}
                </span>
              </div>
              {files['00-Arbiter-Quality-Audit.md'] && (
                <button
                  type="button"
                  onClick={() => openFile('00-Arbiter-Quality-Audit.md')}
                  className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
                >
                  مشاهده گزارش شواهد
                </button>
              )}
            </div>
          )}

          {aiAvailable === false && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-[12px] font-medium text-amber-800 dark:text-amber-200">
              <span>کلید API هوش مصنوعی تنظیم نشده است.</span>
              <button type="button" onClick={onOpenSettings} className="kl-btn kl-btn--subtle kl-btn--sm">
                مدیریت کلیدها
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-[12px] font-medium flex items-start justify-between gap-3">
              <span>{errorMessage}</span>
              <button type="button" onClick={() => setErrorMessage(null)} aria-label="بستن خطا" className="shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </BrutalCollapsible>

      {fileNames.length > 0 && (
        <>
          {runnerOpen && (
            <StudioRunnerPanel
              job={job}
              files={files}
              onApplyFiles={(nextFiles, changedPaths) => {
                commit(nextFiles);
                if (changedPaths && changedPaths.length > 0) {
                  setEditedPaths((prev) => {
                    const next = new Set(prev);
                    changedPaths.forEach((p) => next.add(p));
                    return next;
                  });
                  if (!selectedFile || !nextFiles[selectedFile]) {
                    setSelectedFile(changedPaths[0]);
                  }
                }
              }}
              onOpenFileAtLine={(path, line) => openFile(path, line)}
              onStatusChange={setRunnerBadge}
            />
          )}

          <BrutalCollapsible title={`خروجی‌های رسمی (${fileNames.length} فایل)`} icon={Archive} defaultOpen={true} storageKey="studio-exports">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleZip} className="kl-btn kl-btn--primary kl-btn--sm">
                <Archive className="w-3.5 h-3.5" /> ZIP کامل
              </button>
              <button type="button" onClick={handleHtml} className="kl-btn kl-btn--subtle kl-btn--sm">
                <Printer className="w-3.5 h-3.5" /> HTML / PDF
              </button>
              <button type="button" onClick={handleDoc} className="kl-btn kl-btn--subtle kl-btn--sm">
                <FileText className="w-3.5 h-3.5" /> Word .doc
              </button>
              {onOpenGitHubPush && (
                <button type="button" onClick={() => onOpenGitHubPush(job, files)} className="kl-btn kl-btn--subtle kl-btn--sm">
                  انتشار GitHub
                </button>
              )}
              {files['00-Executive-Pitch-and-Roadmap.md'] && (
                <button
                  type="button"
                  onClick={() => handleCopy('pitch', files['00-Executive-Pitch-and-Roadmap.md'])}
                  className="kl-btn kl-btn--ghost kl-btn--sm"
                >
                  {copiedKey === 'pitch' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'pitch' ? 'کپی شد' : 'کپی نقشه راه'}</span>
                </button>
              )}
            </div>
          </BrutalCollapsible>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* File Explorer */}
            <div className="lg:col-span-3 kl-panel overflow-hidden flex flex-col">
              <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[12px] font-bold text-[var(--text-primary)]">
                  <FolderOpen className="w-4 h-4 text-amber-500" />
                  <span>فایل‌ها</span>
                  <span className="font-mono text-[11px] font-normal text-[var(--text-muted)] tabular-nums">{fileNames.length}</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen((v) => !v);
                      if (searchOpen) setSearchQuery('');
                    }}
                    aria-label="جست‌وجو در پروژه"
                    aria-pressed={searchOpen}
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                      searchOpen
                        ? 'bg-indigo-600 text-white border-transparent'
                        : 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewFile('')}
                    aria-label="فایل جدید"
                    className="w-7 h-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFileListCollapsed(!fileListCollapsed)}
                    aria-label={fileListCollapsed ? 'باز کردن لیست فایل‌ها' : 'بستن لیست فایل‌ها'}
                    className="w-7 h-7 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
                  >
                    {fileListCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {!fileListCollapsed && (
                <div>
                  {searchOpen && (
                    <div className="p-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 space-y-2">
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="جست‌وجو در همه‌ی فایل‌ها..."
                        dir="auto"
                        aria-label="عبارت جست‌وجو"
                        className="kl-input !h-8 text-[12px] w-full"
                      />
                      {searchQuery.trim().length > 0 && searchQuery.trim().length < 2 && (
                        <div className="text-[11px] text-[var(--text-muted)]">حداقل ۲ نویسه وارد کنید.</div>
                      )}
                      {searchQuery.trim().length >= 2 && (
                        <div className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                          {totalMatches} نتیجه در {searchHits.length} فایل
                        </div>
                      )}
                      {searchHits.length > 0 && (
                        <div className="max-h-[240px] overflow-y-auto kl-scroll space-y-1.5" data-testid="project-search-results">
                          {searchHits.map((hit) => (
                            <div key={hit.path} className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-hidden">
                              <div className="px-2 py-1 bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] font-mono text-[10.5px] font-semibold truncate" dir="ltr" title={hit.path}>
                                {hit.path}
                              </div>
                              {hit.matches.slice(0, 6).map((m) => (
                                <button
                                  key={`${hit.path}:${m.line}:${m.column}`}
                                  type="button"
                                  onClick={() => openFile(hit.path, m.line)}
                                  className="w-full flex items-start gap-2 px-2 py-1 text-left hover:bg-indigo-500/10 border-b border-[var(--border-hairline)] last:border-b-0 transition-colors"
                                >
                                  <span className="font-mono text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0 w-7 text-right tabular-nums" dir="ltr">
                                    {m.line}
                                  </span>
                                  <span className="font-mono text-[10.5px] truncate text-[var(--text-secondary)]" dir="ltr">
                                    {m.text}
                                  </span>
                                </button>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                      {searchQuery.trim().length >= 2 && searchHits.length === 0 && (
                        <div className="text-[11px] text-[var(--text-muted)] py-2 text-center">چیزی پیدا نشد.</div>
                      )}
                    </div>
                  )}

                  {newFileFolder !== null && (
                    <form onSubmit={handleAddFile} className="p-2.5 border-b border-[var(--border-hairline)] space-y-1.5 bg-indigo-500/10">
                      <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                        فایل جدید {newFileFolder ? `در ${newFileFolder}/` : 'در ریشه'}
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          autoFocus
                          value={newFileName}
                          onChange={(e) => setNewFileName(e.target.value)}
                          placeholder="helper.py"
                          dir="ltr"
                          aria-label="نام فایل جدید"
                          className="flex-1 kl-input !h-8 font-mono text-[12px]"
                        />
                        <button type="submit" aria-label="ایجاد فایل" className="kl-btn kl-btn--primary !h-8 !px-2.5">
                          <CornerDownLeft className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => setNewFileFolder(null)} aria-label="لغو فایل جدید" className="kl-btn kl-btn--subtle !h-8 !px-2">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  )}

                  {renameTarget !== null && (
                    <form onSubmit={handleRename} className="p-2.5 border-b border-[var(--border-hairline)] space-y-1.5 bg-indigo-500/10">
                      <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 truncate" dir="ltr">
                        Rename: {renameTarget}
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          dir="ltr"
                          aria-label="مسیر جدید فایل"
                          className="flex-1 kl-input !h-8 font-mono text-[12px]"
                        />
                        <button type="submit" aria-label="تأیید تغییر نام" className="kl-btn kl-btn--primary !h-8 !px-2.5">
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => setRenameTarget(null)} aria-label="لغو تغییر نام" className="kl-btn kl-btn--subtle !h-8 !px-2">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="p-2 max-h-[600px] overflow-y-auto kl-scroll">
                    <FileTree
                      nodes={tree}
                      activePath={activeFile || null}
                      dirtyPaths={editedPaths}
                      onOpen={openFile}
                      onRename={startRename}
                      onDelete={handleDelete}
                      onNewFile={startNewFile}
                      forceExpanded={searchOpen && searchQuery.trim().length >= 2}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Editor Surface */}
            <div className="lg:col-span-9 kl-panel flex flex-col overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold truncate text-[12.5px] text-[var(--text-primary)]" dir="ltr">
                  {activeFile}
                </span>
                <span className="hidden sm:inline px-2 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[10px] font-semibold uppercase text-[var(--text-muted)] shrink-0">
                  {LANGUAGE_LABEL[languageOf(activeFile)]}
                </span>

                <div className="flex items-center gap-1.5 mr-auto">
                  {isMarkdown && (
                    <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewMode('rendered')}
                        aria-pressed={viewMode === 'rendered'}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                          viewMode === 'rendered'
                            ? 'bg-indigo-600 text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" /> مستند
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('editor')}
                        aria-pressed={viewMode === 'editor'}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                          viewMode === 'editor'
                            ? 'bg-indigo-600 text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Edit3 className="w-3.5 h-3.5" /> خام
                      </button>
                    </div>
                  )}
                  <button type="button" onClick={handleSave} aria-label="ذخیره" className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]">
                    {savedFlash ? <Check className="w-3 h-3 text-emerald-500" /> : <Save className="w-3 h-3" />}
                    <span>{savedFlash ? 'ذخیره شد' : 'ذخیره'}</span>
                  </button>
                  <button type="button" onClick={() => handleCopy('file', activeContent)} className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]">
                    {copiedKey === 'file' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'file' ? 'کپی شد' : 'کپی'}</span>
                  </button>
                  <button type="button" onClick={handleSingle} className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]">
                    <Download className="w-3 h-3" /> دانلود
                  </button>
                </div>
              </div>

              {isMarkdown && viewMode === 'rendered' ? (
                <div dir="rtl" className="overflow-y-auto max-h-[520px] bg-[var(--surface-card)] kl-scroll" data-testid="markdown-view">
                  <MarkdownView content={activeContent} emptyHint="این فایل خالی است. از تب «خام» شروع به نوشتن کنید." />
                </div>
              ) : (
                <div className="h-[520px] border-b border-[var(--border-hairline)]" data-testid="code-editor">
                  <CodeEditor
                    path={activeFile}
                    value={activeContent}
                    onChange={handleEdit}
                    onSave={handleSave}
                    onCursorChange={setCursor}
                    revealLine={revealLine}
                    onRevealHandled={() => setRevealLine(null)}
                  />
                </div>
              )}

              <div
                className="px-3.5 py-1.5 bg-[#0d1117] border-t border-slate-800 flex items-center gap-3 text-[10.5px] font-mono text-slate-400"
                dir="ltr"
              >
                <span className="text-indigo-400 font-semibold tabular-nums">
                  Ln {cursor.line}, Col {cursor.column}
                </span>
                {cursor.selected > 0 && <span className="tabular-nums">{cursor.selected} selected</span>}
                <span>UTF-8</span>
                <span>{LANGUAGE_LABEL[languageOf(activeFile)]}</span>
                <span className="ml-auto hidden sm:inline text-slate-500">Ctrl+S save · Tab indent · Ctrl+/ comment</span>
              </div>

              <form onSubmit={handleRefine} className="p-3 bg-[var(--surface-subtle)]/50 border-t border-[var(--border-hairline)] flex gap-2">
                <input
                  value={refinePrompt}
                  onChange={(e) => setRefinePrompt(e.target.value)}
                  placeholder={`دستور ارتقای «${activeFile}»...`}
                  className="flex-1 kl-input !h-9 text-[12px]"
                />
                <button type="submit" disabled={!refinePrompt.trim() || isRefining} className="kl-btn kl-btn--primary kl-btn--sm shrink-0">
                  {isRefining ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  <span>ارتقا</span>
                </button>
              </form>
            </div>
          </div>
        </>
      )}

      <PromptDialog
        open={deleteTarget !== null}
        title="حذف فایل"
        description={deleteTarget ? `فایل «${deleteTarget}» از پکیج تحویلی حذف می‌شود. این کار قابل بازگشت نیست، اما می‌توانید دوباره بسازید.` : undefined}
        confirmLabel="حذف کن"
        tone="danger"
        withInput={false}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
