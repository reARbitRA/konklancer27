import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  FlaskConical,
  ShieldCheck,
  Wrench,
  Terminal,
  AlertTriangle,
  CheckCircle2,
  Globe,
  Loader2,
  Clock,
  FileWarning,
  X,
  RotateCcw,
  Monitor,
  Tablet,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { FreelanceJob } from '../../types';
import { apiFetch } from '../../utils/apiFetch';
import { autoDebugProjectFiles } from '../../services/deliveryEngine';

export type RunnerMode = 'auto' | 'syntax' | 'test' | 'run';

export interface StudioRunnerParsedError {
  file?: string;
  line?: number;
  message: string;
}

export interface StudioRunnerCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface StudioRunnerResult {
  ok: boolean;
  passed: boolean;
  mode: RunnerMode;
  runtime: string;
  command: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  parsedErrors: StudioRunnerParsedError[];
  checks: StudioRunnerCheck[];
  testSummary?: {
    total: number;
    passed: number;
    failed: number;
  };
  detectedEntryFile?: string | null;
  detectedTestFiles?: string[];
  detectedHtmlFiles?: string[];
}

interface StudioRunnerPanelProps {
  job: FreelanceJob;
  files: Record<string, string>;
  onApplyFiles: (nextFiles: Record<string, string>, changedPaths?: string[]) => void;
  onProposePatch?: (payload: {
    proposedFiles: Record<string, string>;
    summary: string;
    model?: string;
    source: 'auto_debug';
    label: string;
  }) => void;
  onOpenFileAtLine: (path: string, line?: number) => void;
  onStatusChange?: (status: { passed: boolean; summary: string } | null) => void;
}

export interface PreviewConsoleEntry {
  level: 'error' | 'warn';
  message: string;
  line?: number;
  column?: number;
  timestamp: string;
}

const PREVIEW_ERROR_BRIDGE_SCRIPT = `<script>
(function () {
  function send(level, msg, line, col) {
    try {
      parent.postMessage({
        __klPreview: true,
        level: level,
        message: String(msg || 'Unknown runtime error').slice(0, 1200),
        line: typeof line === 'number' ? line : undefined,
        column: typeof col === 'number' ? col : undefined,
        timestamp: new Date().toISOString()
      }, '*');
    } catch (e) {}
  }
  window.addEventListener('error', function (ev) {
    send('error', ev.message || (ev.error && ev.error.stack) || 'Script error', ev.lineno, ev.colno);
  });
  window.addEventListener('unhandledrejection', function (ev) {
    var reason = ev.reason;
    var text = reason && (reason.stack || reason.message) ? (reason.stack || reason.message) : String(reason);
    send('error', 'Unhandled Promise Rejection: ' + text);
  });
  ['error', 'warn'].forEach(function (lvl) {
    var orig = console[lvl];
    console[lvl] = function () {
      try {
        var parts = Array.prototype.slice.call(arguments).map(function (a) {
          if (typeof a === 'string') return a;
          try { return JSON.stringify(a); } catch (e) { return String(a); }
        });
        send(lvl, parts.join(' '));
      } catch (e) {}
      if (typeof orig === 'function') orig.apply(console, arguments);
    };
  });
})();
</script>`;

function isTestPath(p: string): boolean {
  const lower = p.toLowerCase();
  const base = lower.split('/').pop() || '';
  return (
    (lower.endsWith('.py') && (base.startsWith('test_') || base.endsWith('_test.py') || base === 'tests.py')) ||
    /\.(test|spec)\.(mjs|js|cjs|ts|mts)$/.test(lower) ||
    /(^|\/)test_suite\.(mjs|js|ts)$/.test(lower)
  );
}

export function assembleWebPreviewHtml(
  files: Record<string, string>,
  htmlPath: string,
  options?: { injectErrorBridge?: boolean },
): string {
  const raw = files[htmlPath] || '';
  if (!raw.trim()) return '';
  let assembled = raw;

  // Inline local <link rel="stylesheet" href="..."> and <script src="..."> if present in virtual project files
  assembled = assembled.replace(
    /<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi,
    (full, href) => {
      const normalized = href.replace(/^\.\//, '');
      const css = files[normalized] ?? files[Object.keys(files).find((k) => k.endsWith('/' + normalized)) || ''];
      return css !== undefined ? `<style>\n${css}\n</style>` : full;
    },
  );
  assembled = assembled.replace(
    /<script\b[^>]*src=["']([^"']+\.(?:js|mjs))["'][^>]*>\s*<\/script>/gi,
    (full, src) => {
      const normalized = src.replace(/^\.\//, '');
      const js = files[normalized] ?? files[Object.keys(files).find((k) => k.endsWith('/' + normalized)) || ''];
      return js !== undefined ? `<script>\n${js}\n</script>` : full;
    },
  );

  if (options?.injectErrorBridge !== false) {
    if (/<head[^>]*>/i.test(assembled)) {
      assembled = assembled.replace(/<head[^>]*>/i, (m) => `${m}\n${PREVIEW_ERROR_BRIDGE_SCRIPT}`);
    } else if (/<html[^>]*>/i.test(assembled)) {
      assembled = assembled.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${PREVIEW_ERROR_BRIDGE_SCRIPT}</head>`);
    } else {
      assembled = `${PREVIEW_ERROR_BRIDGE_SCRIPT}\n${assembled}`;
    }
  }

  return assembled;
}

export const StudioRunnerPanel: React.FC<StudioRunnerPanelProps> = ({
  job,
  files,
  onApplyFiles,
  onProposePatch,
  onOpenFileAtLine,
  onStatusChange,
}) => {
  const [activeTab, setActiveTab] = useState<'console' | 'preview'>('console');
  const [mode, setMode] = useState<RunnerMode>('auto');
  const [selectedEntry, setSelectedEntry] = useState<string>('');
  const [selectedHtml, setSelectedHtml] = useState<string>('');
  const [stdinText, setStdinText] = useState<string>('');
  const [isRunning, setIsRunning] = useState(false);
  const [isDebugging, setIsDebugging] = useState(false);
  const [debugNote, setDebugNote] = useState('');
  const [debugLogs, setDebugLogs] = useState<string[]>([]);
  const [result, setResult] = useState<StudioRunnerResult | null>(null);
  const [runnerError, setRunnerError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewLogs, setPreviewLogs] = useState<PreviewConsoleEntry[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const fileList = useMemo(() => Object.keys(files).sort(), [files]);

  const runnableEntries = useMemo(
    () =>
      fileList.filter(
        (p) => !isTestPath(p) && /\.(py|mjs|js|cjs|ts|mts)$/i.test(p) && !p.toLowerCase().endsWith('.d.ts'),
      ),
    [fileList],
  );

  const htmlFiles = useMemo(() => fileList.filter((p) => /\.html?$/i.test(p)), [fileList]);
  const testFiles = useMemo(() => fileList.filter((p) => isTestPath(p)), [fileList]);

  const effectiveEntry = selectedEntry && files[selectedEntry] !== undefined ? selectedEntry : runnableEntries[0] || '';
  const effectiveHtml = selectedHtml && files[selectedHtml] !== undefined ? selectedHtml : htmlFiles[0] || '';

  const previewHtmlDoc = useMemo(() => {
    if (!effectiveHtml) return '';
    return assembleWebPreviewHtml(files, effectiveHtml, { injectErrorBridge: true });
  }, [files, effectiveHtml]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data as {
        __klPreview?: boolean;
        level?: 'error' | 'warn';
        message?: string;
        line?: number;
        column?: number;
        timestamp?: string;
      } | null;
      if (!data || data.__klPreview !== true) return;
      const entry: PreviewConsoleEntry = {
        level: data.level === 'warn' ? 'warn' : 'error',
        message: String(data.message || 'Runtime error').slice(0, 1200),
        line: typeof data.line === 'number' ? data.line : undefined,
        column: typeof data.column === 'number' ? data.column : undefined,
        timestamp: data.timestamp || new Date().toISOString(),
      };
      setPreviewLogs((prev) => [entry, ...prev].slice(0, 50));
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const refreshPreview = () => {
    setPreviewLogs([]);
    setPreviewNonce((n) => n + 1);
  };

  const executeSandbox = async (
    targetMode: RunnerMode = mode,
    overrideFiles: Record<string, string> = files,
  ): Promise<StudioRunnerResult | null> => {
    setIsRunning(true);
    setRunnerError(null);
    setMode(targetMode);
    setActiveTab('console');
    try {
      const resp = await apiFetch('/api/studio/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: overrideFiles,
          mode: targetMode,
          entryFile: targetMode === 'run' ? effectiveEntry || undefined : undefined,
          stdin: stdinText || undefined,
          timeoutMs: 12000,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success) {
        throw new Error(data.error || `خطا در اجرای سندباکس (${resp.status})`);
      }
      const typed = data as StudioRunnerResult;
      setResult(typed);
      onStatusChange?.({
        passed: typed.passed,
        summary: typed.passed
          ? typed.testSummary
            ? `${typed.testSummary.passed}/${typed.testSummary.total} تست پاس شد`
            : 'تست و سینتکس تایید شد'
          : `${typed.parsedErrors.length || 1} خطا در اجرا`,
      });
      return typed;
    } catch (err: any) {
      setRunnerError(err?.message || 'خطا در برقراری ارتباط با محیط اجرای سرور');
      onStatusChange?.(null);
      return null;
    } finally {
      setIsRunning(false);
    }
  };

  const handleAutoDebugLoop = async () => {
    if (isDebugging || isRunning) return;
    setIsDebugging(true);
    setRunnerError(null);
    setDebugLogs([]);
    setActiveTab('console');

    const logStep = (msg: string) => {
      setDebugLogs((prev) => [...prev, msg]);
    };

    try {
      let workingFiles = { ...files };
      let currentResult = result;

      // اگر هنوز اجرایی انجام نشده، ابتدا تست خودکار را اجرا کن
      if (!currentResult) {
        logStep('گام ۱: اجرای اولیه برای کشف خطاهای سینتکس و منطقی...');
        currentResult = await executeSandbox('auto', workingFiles);
        if (!currentResult) return;
        if (currentResult.passed && !debugNote.trim()) {
          logStep('تمام تست‌ها و بررسی‌های سینتکس از همین ابتدا با موفقیت پاس شدند.');
          return;
        }
      }

      const maxAttempts = 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (currentResult && currentResult.passed && !debugNote.trim()) {
          logStep(`تایید نهایی: تمام تست‌ها در دور ${attempt - 1} پاس شدند!`);
          break;
        }

        logStep(`تلاش ${attempt} از ${maxAttempts}: تحلیل ریشه‌ای خطاها توسط دیباگر هوش مصنوعی...`);
        const patch = await autoDebugProjectFiles({
          job,
          files: workingFiles,
          runResult: {
            mode: currentResult?.mode || mode,
            command: currentResult?.command,
            exitCode: currentResult?.exitCode,
            stdout: currentResult?.stdout,
            stderr: currentResult?.stderr,
            parsedErrors: currentResult?.parsedErrors,
          },
          userNote: attempt === 1 ? debugNote : undefined,
        });

        if (patch.changedPaths.length === 0) {
          logStep(`نتیجه تحلیل: ${patch.summary}`);
          break;
        }

        if (onProposePatch) {
          const proposedSubset: Record<string, string> = {};
          for (const p of patch.changedPaths) {
            if (patch.patchedFiles[p] !== undefined) proposedSubset[p] = patch.patchedFiles[p];
          }
          onProposePatch({
            proposedFiles: proposedSubset,
            summary: patch.summary,
            model: patch.model,
            source: 'auto_debug',
            label: `پیشنهاد دیباگر AI (${patch.changedPaths.length} فایل)`,
          });
          logStep(`پیشنهاد اصلاح آماده بررسی Diff است (${patch.changedPaths.join(', ')}): ${patch.summary}`);
          break;
        }

        workingFiles = patch.patchedFiles;
        onApplyFiles(workingFiles, patch.changedPaths);
        logStep(`اصلاح اعمال شد (${patch.changedPaths.join(', ')}): ${patch.summary}`);

        logStep(`اجرای مجدد سندباکس برای راستی‌آزمایی اصلاحات دور ${attempt}...`);
        currentResult = await executeSandbox('auto', workingFiles);
        if (!currentResult) break;

        if (currentResult.passed) {
          logStep('تمام بررسی‌های سینتکس و تست‌های خودکار با موفقیت پاس شدند. بسته آماده تحویل است!');
          setDebugNote('');
          break;
        }
      }
    } catch (err: any) {
      setRunnerError(err?.message || 'خطا در دیباگ خودکار');
    } finally {
      setIsDebugging(false);
    }
  };

  return (
    <div className="kl-panel overflow-hidden" data-testid="studio-runner-panel">
      {/* Header Bar */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Terminal className="w-4 h-4 text-indigo-500" />
          <span className="text-[13px] font-bold text-[var(--text-primary)]">
            آزمایشگاه اجرا، تست و دیباگ خودکار (Sandbox)
          </span>
          {testFiles.length > 0 && (
            <span className="kl-badge text-[10.5px] font-mono tabular-nums">
              {testFiles.length} تست
            </span>
          )}
          {result && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                result.passed
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/15 border-red-500/30 text-red-700 dark:text-red-300'
              }`}
            >
              {result.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {result.passed ? 'تست‌شده و آماده تحویل' : 'نیازمند اصلاح'}
            </span>
          )}
        </div>

        {/* Console vs Web Preview tabs */}
        <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
          <button
            type="button"
            onClick={() => setActiveTab('console')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              activeTab === 'console'
                ? 'bg-indigo-600 text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" /> خروجی و تست
          </button>
          {htmlFiles.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                activeTab === 'preview'
                  ? 'bg-indigo-600 text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" /> پیش‌نمایش زنده وب
            </button>
          )}
        </div>
      </div>

      {activeTab === 'console' ? (
        <div className="p-4 space-y-3.5">
          {/* Controls Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => executeSandbox('auto')}
              disabled={isRunning || isDebugging}
              className="kl-btn kl-btn--primary kl-btn--sm"
            >
              {isRunning && mode === 'auto' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>بررسی و تست خودکار</span>
            </button>

            <button
              type="button"
              onClick={() => executeSandbox('syntax')}
              disabled={isRunning || isDebugging}
              className="kl-btn kl-btn--subtle kl-btn--sm"
            >
              {isRunning && mode === 'syntax' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 text-sky-500" />}
              <span>بررسی سینتکس کل پروژه</span>
            </button>

            <button
              type="button"
              onClick={() => executeSandbox('test')}
              disabled={isRunning || isDebugging || testFiles.length === 0}
              className="kl-btn kl-btn--subtle kl-btn--sm"
            >
              {isRunning && mode === 'test' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5 text-emerald-500" />}
              <span>اجرای Unit Tests</span>
            </button>

            {runnableEntries.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mr-auto">
                <select
                  value={effectiveEntry}
                  onChange={(e) => setSelectedEntry(e.target.value)}
                  dir="ltr"
                  aria-label="فایل ورودی اجرا"
                  className="kl-input !h-8 !w-auto min-w-[140px] font-mono text-[11.5px]"
                >
                  {runnableEntries.map((entry) => (
                    <option key={entry} value={entry}>
                      {entry}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => executeSandbox('run')}
                  disabled={isRunning || isDebugging || !effectiveEntry}
                  className="kl-btn kl-btn--mint kl-btn--sm"
                >
                  {isRunning && mode === 'run' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  <span>اجرای فایل</span>
                </button>
              </div>
            )}
          </div>

          {/* Optional stdin + AI Auto-Debug Trigger */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            {runnableEntries.length > 0 && (
              <div className="md:col-span-5">
                <input
                  type="text"
                  value={stdinText}
                  onChange={(e) => setStdinText(e.target.value)}
                  placeholder="ورودی استاندارد اختیاری (stdin) برای اجرای برنامه..."
                  dir="auto"
                  className="kl-input !h-9 text-[12px]"
                />
              </div>
            )}

            <div className={`${runnableEntries.length > 0 ? 'md:col-span-7' : 'md:col-span-12'} flex flex-wrap sm:flex-nowrap items-center gap-2`}>
              <input
                type="text"
                value={debugNote}
                onChange={(e) => setDebugNote(e.target.value)}
                placeholder="دستور یا شرح باگ برای دیباگر خودکار (اختیاری)..."
                className="kl-input !h-9 text-[12px] flex-1"
              />
              <button
                type="button"
                onClick={handleAutoDebugLoop}
                disabled={isDebugging || isRunning}
                className="kl-btn kl-btn--subtle kl-btn--sm shrink-0 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20"
              >
                {isDebugging ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
                <span>{isDebugging ? 'در حال دیباگ و تست مجدد…' : 'عیب‌یابی و رفع خودکار AI'}</span>
              </button>
            </div>
          </div>

          {runnerError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-[12px] flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" /> {runnerError}
              </span>
              <button type="button" onClick={() => setRunnerError(null)} aria-label="بستن خطا">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Auto-debug progress trail */}
          {debugLogs.length > 0 && (
            <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 space-y-1.5">
              <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                گزارش چرخه عیب‌یابی خودکار:
              </div>
              {debugLogs.map((msg, idx) => (
                <div key={idx} className="text-[11.5px] text-[var(--text-primary)] leading-5">
                  {idx + 1}. {msg}
                </div>
              ))}
            </div>
          )}

          {/* Execution Result */}
          {result && (
            <div className="space-y-3">
              {/* Summary Badges */}
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="kl-badge font-mono" dir="ltr">
                  $ {result.command}
                </span>
                <span className="kl-badge font-mono tabular-nums">
                  <Clock className="w-3 h-3" /> {result.durationMs}ms
                </span>
                <span className="kl-badge font-mono tabular-nums">
                  Exit: {result.exitCode ?? '—'}
                </span>
                {result.testSummary && (
                  <span
                    className={`kl-badge font-mono tabular-nums ${
                      result.testSummary.failed === 0
                        ? 'text-emerald-700 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
                        : 'text-red-700 dark:text-red-300 border-red-500/30 bg-red-500/10'
                    }`}
                  >
                    Tests: {result.testSummary.passed}/{result.testSummary.total} passed
                  </span>
                )}
              </div>

              {/* Check Items */}
              {result.checks.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {result.checks.map((chk, i) => (
                    <div
                      key={i}
                      className={`p-2.5 rounded-xl border text-[11.5px] flex items-start gap-2 ${
                        chk.ok
                          ? 'bg-emerald-500/5 border-emerald-500/25 text-[var(--text-primary)]'
                          : 'bg-red-500/10 border-red-500/30 text-red-800 dark:text-red-200'
                      }`}
                    >
                      {chk.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold truncate" dir="auto">{chk.name}</div>
                        <div className="text-[11px] opacity-85 mt-0.5 leading-5">{chk.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Clickable Parsed Errors */}
              {result.parsedErrors.length > 0 && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                      <FileWarning className="w-4 h-4" /> خطاهای شناسایی‌شده (برای پرش به خط کد کلیک کنید)
                    </span>
                    <button
                      type="button"
                      onClick={() => executeSandbox(mode)}
                      className="kl-btn kl-btn--ghost !h-6 !px-2 !text-[10.5px]"
                    >
                      <RotateCcw className="w-3 h-3" /> تست مجدد
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {result.parsedErrors.map((err, i) => (
                      <button
                        key={i}
                        type="button"
                        disabled={!err.file}
                        onClick={() => err.file && onOpenFileAtLine(err.file, err.line)}
                        className={`w-full text-right p-2 rounded-lg border bg-[var(--surface-card)] border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[11.5px] transition-colors ${
                          err.file ? 'hover:border-indigo-500 cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        <span className="font-mono text-red-700 dark:text-red-300 truncate max-w-full" dir="ltr">
                          {err.message}
                        </span>
                        {err.file && (
                          <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 shrink-0" dir="ltr">
                            {err.file}{err.line ? `:${err.line}` : ''}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Terminal Output */}
              {(result.stdout || result.stderr) && (
                <div className="rounded-xl overflow-hidden border border-slate-800 bg-[#0d1117] text-slate-200">
                  <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[10.5px] font-mono text-slate-400 flex items-center justify-between" dir="ltr">
                    <span>SANDBOX OUTPUT</span>
                    <span>{result.runtime.toUpperCase()}</span>
                  </div>
                  <pre className="p-3 text-[11.5px] font-mono leading-6 overflow-x-auto max-h-[260px] kl-scroll whitespace-pre-wrap" dir="ltr">
                    {result.stdout}
                    {result.stderr ? `${result.stdout ? '\n--- STDERR ---\n' : ''}${result.stderr}` : ''}
                  </pre>
                </div>
              )}
            </div>
          )}

          {!result && !isRunning && !runnerError && (
            <p className="text-[11.5px] text-[var(--text-muted)] leading-6">
              با کلیک روی «بررسی و تست خودکار»، تمام فایل‌ها در یک محیط ایزوله و امن از نظر سینتکس، ساختار JSON و تست‌های خودکار اجرا و راستی‌آزمایی می‌شوند. در صورت خطا، دیباگر هوش مصنوعی می‌تواند کد را اصلاح کرده و دوباره تست بگیرد.
            </p>
          )}
        </div>
      ) : (
        <div className="p-4 space-y-3" data-testid="live-preview-pane">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {htmlFiles.length > 1 && (
                <select
                  value={effectiveHtml}
                  onChange={(e) => {
                    setSelectedHtml(e.target.value);
                    setPreviewLogs([]);
                    setPreviewNonce((n) => n + 1);
                  }}
                  dir="ltr"
                  aria-label="فایل HTML پیش‌نمایش"
                  className="kl-input !h-8 !w-auto font-mono text-[11.5px]"
                >
                  {htmlFiles.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={refreshPreview}
                data-testid="preview-refresh-btn"
                className="kl-btn kl-btn--subtle !h-8 !px-2.5 !text-[11px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بازخوانی</span>
              </button>
              {previewLogs.length > 0 && (
                <span
                  data-testid="preview-error-badge"
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold tabular-nums ${
                    previewLogs.some((l) => l.level === 'error')
                      ? 'bg-red-500/15 border-red-500/30 text-red-700 dark:text-red-300'
                      : 'bg-amber-500/15 border-amber-500/30 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {previewLogs.length} پیام کنسول / خطا
                </span>
              )}
            </div>

            <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
              {(
                [
                  { id: 'desktop', label: 'دسکتاپ', icon: Monitor },
                  { id: 'tablet', label: 'تبلت', icon: Tablet },
                  { id: 'mobile', label: 'موبایل', icon: Smartphone },
                ] as const
              ).map((vp) => {
                const Icon = vp.icon;
                const active = previewViewport === vp.id;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => setPreviewViewport(vp.id)}
                    aria-pressed={active}
                    className={`px-2 py-1 rounded-md text-[10.5px] font-semibold flex items-center gap-1 transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span className="hidden sm:inline">{vp.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 p-2 flex justify-center overflow-x-auto">
            <div
              className="rounded-lg overflow-hidden border border-[var(--border-hairline)] bg-white transition-all duration-200 w-full"
              style={{
                maxWidth:
                  previewViewport === 'mobile'
                    ? '390px'
                    : previewViewport === 'tablet'
                      ? '768px'
                      : '100%',
              }}
            >
              <iframe
                key={`${effectiveHtml}-${previewNonce}`}
                ref={iframeRef}
                title={`Web Preview: ${effectiveHtml}`}
                sandbox="allow-scripts"
                srcDoc={previewHtmlDoc}
                className="w-full h-[460px] border-0 bg-white"
              />
            </div>
          </div>

          {previewLogs.length > 0 && (
            <div
              data-testid="preview-console-logs"
              className="rounded-xl overflow-hidden border border-slate-800 bg-[#0d1117] text-slate-200"
            >
              <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[10.5px] font-mono text-slate-300 flex items-center justify-between" dir="ltr">
                <span>PREVIEW CONSOLE ({previewLogs.length})</span>
                <button
                  type="button"
                  onClick={() => setPreviewLogs([])}
                  className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              </div>
              <div className="max-h-[180px] overflow-y-auto kl-scroll divide-y divide-slate-800/80 font-mono text-[11px]" dir="ltr">
                {previewLogs.map((log, idx) => (
                  <div
                    key={`${log.timestamp}-${idx}`}
                    className={`px-3 py-1.5 flex items-start gap-2 whitespace-pre-wrap break-words ${
                      log.level === 'error' ? 'text-red-300 bg-red-500/10' : 'text-amber-200 bg-amber-500/5'
                    }`}
                  >
                    <span className="uppercase text-[10px] font-bold shrink-0 opacity-80">{log.level}</span>
                    <span className="flex-1">
                      {log.message}
                      {log.line ? ` (line ${log.line}${log.column ? `:${log.column}` : ''})` : ''}
                    </span>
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
