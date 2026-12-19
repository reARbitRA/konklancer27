/**
 * ARBITER-MVP v3.0 — Evidence-Based Quality Audit & Remediation Engine
 *
 * Directives (SPEC-010):
 * 1. EVIDENCE OR SILENCE: Every status comes strictly from executed checks and cited files/lines.
 * 2. NO MANUFACTURED SCORES: Never default a missing score to 95 or emit fake "CERTIFIED" stamps.
 * 3. CLEAR PROVENANCE: Separate deterministic static heuristics, executed server checks, and LLM advisory review.
 * 4. MISSING CHECKS ARE NEVER PASSES: Skipped or unavailable checks are reported honestly as skipped/not run.
 */

import { FreelanceJob } from '../types';
import { callBrowserLLM } from './browserLLM';
import { extractArtifactOrJsonFiles } from './deliveryEngine';
import { stripReasoningBlocks } from '../../shared/artifactExtractor';

export type ArbiterVerdict =
  | 'VERIFIED_WITH_CHECKS'
  | 'CHECKS_FAILED'
  | 'NEEDS_REMEDIATION'
  | 'ADVISORY_ONLY';

export type ArbiterFindingSource = 'static_heuristic' | 'executed_check' | 'llm_advisory';
export type ArbiterConfidence = 'high' | 'medium' | 'low';

export interface ArbiterFinding {
  severity: 'CRITICAL' | 'MAJOR' | 'MINOR' | 'INFO';
  file: string;
  issue: string;
  evidence: string;
  remediated: boolean;
  source?: ArbiterFindingSource;
  confidence?: ArbiterConfidence;
}

export interface ServerVerificationCheckItem {
  name: string;
  ok: boolean;
  detail: string;
}

export interface ServerVerificationErrorItem {
  file?: string;
  line?: number;
  message: string;
}

export interface ServerVerificationEvidence {
  status: 'passed' | 'failed' | 'skipped' | 'not_run';
  mode?: string;
  runtime?: string;
  command?: string;
  exitCode?: number | null;
  timedOut?: boolean;
  durationMs?: number;
  reason?: string;
  checks?: ServerVerificationCheckItem[];
  parsedErrors?: ServerVerificationErrorItem[];
  testSummary?: {
    total: number;
    passed: number;
    failed: number;
  };
  stdout?: string;
  stderr?: string;
}

export interface ArbiterAuditResult {
  verdict: ArbiterVerdict;
  verdictLabel: string;
  /** Deterministic evidence-based score (0-100) computed ONLY from real checks; null when no executable checks ran. */
  evidenceScore: number | null;
  /** Backwards-compatible display field: mirrors evidenceScore (never defaults to 95). */
  overallScore: number | null;
  scoreBasis: 'executed_checks' | 'static_only' | 'not_scored';
  verificationEvidence: ServerVerificationEvidence;
  findings: ArbiterFinding[];
  remediatedFiles: Record<string, string>;
  auditReportMarkdown: string;
  executionModel: string;
  advisorySummary: string;
  patchedFilesList: string[];
}

export const VERDICT_LABELS: Record<ArbiterVerdict, string> = {
  VERIFIED_WITH_CHECKS: 'تأییدشده با اجرای واقعی',
  CHECKS_FAILED: 'بررسی اجرایی ناموفق',
  NEEDS_REMEDIATION: 'نیازمند اصلاح',
  ADVISORY_ONLY: 'بررسی مشاوره‌ای (بدون اجرای واقعی)',
};

/** Maps common Python import module names to their canonical PyPI distribution names. */
const PYTHON_IMPORT_TO_PACKAGE: Record<string, string[]> = {
  bs4: ['beautifulsoup4', 'bs4'],
  cv2: ['opencv-python', 'opencv-python-headless', 'opencv-contrib-python', 'cv2'],
  pil: ['pillow', 'pil'],
  yaml: ['pyyaml', 'yaml'],
  sklearn: ['scikit-learn', 'sklearn'],
  telegram: ['python-telegram-bot', 'pytelegrambotapi', 'telethon', 'pyrogram'],
  dotenv: ['python-dotenv', 'dotenv'],
  dateutil: ['python-dateutil', 'dateutil'],
  jwt: ['pyjwt', 'jwt'],
  Crypto: ['pycryptodome', 'pycryptodomex'],
  crypto: ['pycryptodome', 'pycryptodomex'],
  fitz: ['pymupdf', 'fitz'],
  docx: ['python-docx', 'docx'],
  pptx: ['python-pptx', 'pptx'],
  magic: ['python-magic', 'python-magic-bin'],
  serial: ['pyserial'],
  websocket: ['websocket-client', 'websockets'],
  googleapiclient: ['google-api-python-client'],
  mysql: ['mysql-connector-python', 'pymysql', 'mysqlclient'],
  psycopg2: ['psycopg2', 'psycopg2-binary'],
  psycopg: ['psycopg', 'psycopg-binary'],
};

const KNOWN_PYTHON_STDLIB = new Set([
  '__future__', 'abc', 'argparse', 'array', 'ast', 'asyncio', 'base64', 'bisect',
  'calendar', 'cmath', 'codecs', 'collections', 'concurrent', 'configparser',
  'contextlib', 'contextvars', 'copy', 'csv', 'ctypes', 'dataclasses', 'datetime',
  'decimal', 'difflib', 'email', 'enum', 'errno', 'faulthandler', 'fnmatch',
  'fractions', 'functools', 'gc', 'getpass', 'gettext', 'glob', 'gzip', 'hashlib',
  'heapq', 'hmac', 'html', 'http', 'imaplib', 'importlib', 'inspect', 'io',
  'ipaddress', 'itertools', 'json', 'keyword', 'linecache', 'locale', 'logging',
  'lzma', 'math', 'mimetypes', 'multiprocessing', 'numbers', 'operator', 'os',
  'pathlib', 'pickle', 'pkgutil', 'platform', 'pprint', 'queue', 'random', 're',
  'secrets', 'select', 'selectors', 'shlex', 'shutil', 'signal', 'smtplib', 'socket',
  'sqlite3', 'ssl', 'stat', 'statistics', 'string', 'struct', 'subprocess', 'sys',
  'tarfile', 'tempfile', 'textwrap', 'threading', 'time', 'timeit', 'tkinter',
  'tomllib', 'traceback', 'types', 'typing', 'unicodedata', 'unittest', 'urllib',
  'uuid', 'warnings', 'weakref', 'webbrowser', 'xml', 'zipfile', 'zlib', 'zoneinfo',
]);

function normalizePyPackageToken(raw: string): string {
  return raw.toLowerCase().replace(/[-_.]+/g, '-');
}

function parseRequirementsNames(requirementsContent: string): Set<string> {
  const names = new Set<string>();
  for (const rawLine of requirementsContent.split('\n')) {
    const line = rawLine.split('#')[0].trim();
    if (!line || line.startsWith('-')) continue;
    const match = line.match(/^([a-zA-Z0-9][a-zA-Z0-9._-]*)/);
    if (match) names.add(normalizePyPackageToken(match[1]));
  }
  return names;
}

function isLocalPythonModule(files: Record<string, string>, pkg: string): boolean {
  const candidates = [
    `${pkg}.py`,
    `${pkg}/__init__.py`,
    `src/${pkg}.py`,
    `src/${pkg}/__init__.py`,
  ];
  return candidates.some((c) => Object.prototype.hasOwnProperty.call(files, c)) ||
    Object.keys(files).some((k) => k.endsWith(`/${pkg}.py`) || k.endsWith(`/${pkg}/__init__.py`));
}

/**
 * Step 1: Deterministic local heuristic inspection (low/medium confidence hints + exact JSON parse checks).
 * Findings explicitly record their provenance (`static_heuristic`) and confidence level.
 */
export function runLocalStaticInspection(files: Record<string, string>): ArbiterFinding[] {
  const findings: ArbiterFinding[] = [];

  const pythonFiles = Object.entries(files).filter(([name]) => name.endsWith('.py'));
  const requirementsEntry = Object.entries(files).find(([name]) => /(^|\/)requirements\.txt$/i.test(name));
  const requirementsFile = requirementsEntry?.[1] || '';
  const declaredRequirements = parseRequirementsNames(requirementsFile);

  const importedPackages = new Set<string>();

  for (const [fname, content] of pythonFiles) {
    const lines = content.split('\n');
    let inTripleQuote: string | null = null;

    lines.forEach((line, idx) => {
      const lineNum = idx + 1;
      const trimmed = line.trim();

      // Track basic triple-quoted docstrings/multiline literals to cut false positives
      for (const delim of ['"""', "'''"]) {
        const occurrences = line.split(delim).length - 1;
        if (occurrences % 2 === 1) {
          inTripleQuote = inTripleQuote === delim ? null : delim;
        }
      }

      if (inTripleQuote && !trimmed.includes('TODO')) return;

      const isStubComment =
        /^\s*(?:#|\/\/|\/\*)\s*(?:TODO|FIXME|implement here|rest of code)\b/i.test(line);
      const isTrailingStubComment =
        /(?:#|\/\/)\s*(?:TODO|FIXME)\b/i.test(line) && !/["'].*(?:TODO|FIXME).*["']/.test(line);
      const isEmptyPassBody =
        trimmed === 'pass' &&
        Boolean(lines[idx - 1]?.trim().endsWith(':')) &&
        (idx === lines.length - 1 || lines[idx + 1]?.trim() === '');

      if (isStubComment || isTrailingStubComment || isEmptyPassBody) {
        findings.push({
          severity: 'CRITICAL',
          file: fname,
          issue: 'وجود استاب ناتمام یا ماست‌مالی (Lazy Stub / Placeholder)',
          evidence: `Line ${lineNum}: ${trimmed.slice(0, 80)}`,
          remediated: false,
          source: 'static_heuristic',
          confidence: isEmptyPassBody ? 'high' : 'medium',
        });
      }
    });

    // Extract top-level imports (skip relative imports like `from .foo import bar`)
    const importRegex = /^(?:from\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+import|import\s+([a-zA-Z_][a-zA-Z0-9_]*))/gm;
    let match: RegExpExecArray | null;
    while ((match = importRegex.exec(content)) !== null) {
      const pkg = match[1] || match[2];
      if (!pkg) continue;
      if (KNOWN_PYTHON_STDLIB.has(pkg)) continue;
      if (isLocalPythonModule(files, pkg)) continue;
      importedPackages.add(pkg);
    }
  }

  if (pythonFiles.length > 0 && importedPackages.size > 0 && !requirementsFile) {
    findings.push({
      severity: 'CRITICAL',
      file: 'requirements.txt',
      issue: 'فقدان مانیفست وابستگی‌ها (Missing requirements.txt)',
      evidence: `پکیج‌های ${Array.from(importedPackages).join(', ')} در کدها استفاده شده اما requirements.txt وجود ندارد.`,
      remediated: false,
      source: 'static_heuristic',
      confidence: 'medium',
    });
  } else if (requirementsFile) {
    for (const pkg of importedPackages) {
      const pkgLower = pkg.toLowerCase();
      const normalized = normalizePyPackageToken(pkg);
      const aliases = (PYTHON_IMPORT_TO_PACKAGE[pkg] || PYTHON_IMPORT_TO_PACKAGE[pkgLower] || []).map(
        normalizePyPackageToken,
      );
      const matched =
        declaredRequirements.has(normalized) ||
        aliases.some((alias) => declaredRequirements.has(alias)) ||
        Array.from(declaredRequirements).some((req) => req.includes(normalized));

      if (!matched) {
        findings.push({
          severity: 'MAJOR',
          file: requirementsEntry?.[0] || 'requirements.txt',
          issue: `عدم ثبت پکیج در نیازمندی‌ها (Phantom Import: ${pkg})`,
          evidence: `پکیج ${pkg} در سورس ایمپورت شده اما نام یا معادل آن در requirements.txt پیدا نشد.`,
          remediated: false,
          source: 'static_heuristic',
          confidence: 'low',
        });
      }
    }
  }

  // JS/TS stub heuristic check
  const jsTsFiles = Object.entries(files).filter(([name]) => /\.(?:ts|tsx|js|jsx|mjs|cjs)$/i.test(name));
  for (const [fname, content] of jsTsFiles) {
    const lines = content.split('\n');
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      const isCommentStub = /^\s*(?:\/\/|\/\*)\s*(?:TODO|FIXME|implement here|rest of code)\b/i.test(line);
      const isThrowNotImpl = /\bthrow\s+new\s+(?:Error\(['"`].*not implemented|NotImplementedError)/i.test(line);
      if (isCommentStub || isThrowNotImpl) {
        findings.push({
          severity: 'CRITICAL',
          file: fname,
          issue: 'وجود استاب ناتمام یا Placeholder در کد JS/TS',
          evidence: `Line ${idx + 1}: ${trimmed.slice(0, 80)}`,
          remediated: false,
          source: 'static_heuristic',
          confidence: 'medium',
        });
      }
    });
  }

  // Exact JSON syntax validation (high confidence)
  for (const [fname, content] of Object.entries(files)) {
    if (!fname.toLowerCase().endsWith('.json')) continue;
    try {
      JSON.parse(content);
    } catch (err: any) {
      findings.push({
        severity: 'CRITICAL',
        file: fname,
        issue: 'خطای سینتکس در فایل JSON',
        evidence: err?.message || 'Invalid JSON syntax',
        remediated: false,
        source: 'executed_check',
        confidence: 'high',
      });
    }
  }

  // Handover guide presence check
  const hasGuide = Object.keys(files).some((k) => /handover|guide|readme/i.test(k));
  if (!hasGuide) {
    findings.push({
      severity: 'MAJOR',
      file: '99-Client-Handover-Guide.md',
      issue: 'فقدان راهنمای شفاف اجرای پروژه برای کارفرما (Missing Client Handover Guide)',
      evidence: 'هیچ فایل README یا Handover Guide در پکیج تحویلی شناسایی نشد.',
      remediated: false,
      source: 'static_heuristic',
      confidence: 'high',
    });
  }

  return findings;
}

/**
 * Converts executed server check results into explicit ArbiterFindings so failures appear in the ledger.
 */
export function buildFindingsFromVerificationEvidence(
  evidence: ServerVerificationEvidence,
): ArbiterFinding[] {
  const out: ArbiterFinding[] = [];
  if (evidence.status === 'skipped' || evidence.status === 'not_run') {
    out.push({
      severity: 'INFO',
      file: '(verification)',
      issue: 'بررسی اجرایی سرور انجام نشد (Skipped / Not Run)',
      evidence: evidence.reason || 'اجرای خودکار روی سرور انجام نشده است؛ این مورد به‌عنوان تأیید یا Pass محاسبه نمی‌شود.',
      remediated: false,
      source: 'executed_check',
      confidence: 'high',
    });
    return out;
  }

  if (evidence.timedOut) {
    out.push({
      severity: 'CRITICAL',
      file: '(verification)',
      issue: 'وقفه زمانی (Timeout) در اجرای بررسی سرور',
      evidence: `دستور: ${evidence.command || 'auto'}`,
      remediated: false,
      source: 'executed_check',
      confidence: 'high',
    });
  }

  for (const err of evidence.parsedErrors || []) {
    out.push({
      severity: 'CRITICAL',
      file: err.file || '(runtime)',
      issue: 'خطای واقعی در اجرای بررسی سرور',
      evidence: `${err.line ? `Line ${err.line}: ` : ''}${err.message}`,
      remediated: false,
      source: 'executed_check',
      confidence: 'high',
    });
  }

  for (const chk of evidence.checks || []) {
    if (!chk.ok) {
      out.push({
        severity: 'CRITICAL',
        file: chk.name,
        issue: `شکست چک اجرایی: ${chk.name}`,
        evidence: chk.detail,
        remediated: false,
        source: 'executed_check',
        confidence: 'high',
      });
    }
  }

  if (evidence.status === 'failed' && out.length === 0) {
    out.push({
      severity: 'CRITICAL',
      file: '(verification)',
      issue: 'خروج ناموفق از اجرای تست/سینتکس سرور',
      evidence: `exitCode=${evidence.exitCode ?? 'unknown'} · command=${evidence.command || 'auto'}`,
      remediated: false,
      source: 'executed_check',
      confidence: 'high',
    });
  }

  return out;
}

/**
 * Deterministic evidence-based verdict & score calculation.
 * Never fabricates a score (no fake 95 default) and never treats skipped checks as passing.
 */
export function evaluateDeterministicVerdict(params: {
  verificationEvidence: ServerVerificationEvidence;
  findings: ArbiterFinding[];
  patchedFilesList: string[];
}): {
  verdict: ArbiterVerdict;
  verdictLabel: string;
  evidenceScore: number | null;
  scoreBasis: 'executed_checks' | 'static_only' | 'not_scored';
} {
  const { verificationEvidence, findings, patchedFilesList } = params;
  const unresolvedCritical = findings.filter((f) => f.severity === 'CRITICAL' && !f.remediated).length;
  const unresolvedMajor = findings.filter((f) => f.severity === 'MAJOR' && !f.remediated).length;

  const hasExecutedChecks =
    verificationEvidence.status === 'passed' || verificationEvidence.status === 'failed';

  let evidenceScore: number | null = null;
  let scoreBasis: 'executed_checks' | 'static_only' | 'not_scored' = 'not_scored';

  if (hasExecutedChecks) {
    scoreBasis = 'executed_checks';
    const checkItems = verificationEvidence.checks || [];
    const totalChecks = checkItems.length;
    const passedChecks = checkItems.filter((c) => c.ok).length;

    let baseRatio: number;
    if (verificationEvidence.testSummary && verificationEvidence.testSummary.total > 0) {
      baseRatio = verificationEvidence.testSummary.passed / verificationEvidence.testSummary.total;
      if (totalChecks > 0) {
        baseRatio = (baseRatio * 0.7) + ((passedChecks / totalChecks) * 0.3);
      }
    } else if (totalChecks > 0) {
      baseRatio = passedChecks / totalChecks;
    } else {
      baseRatio = verificationEvidence.status === 'passed' ? 1 : 0;
    }

    const penalty = Math.min(40, unresolvedCritical * 15 + unresolvedMajor * 5);
    evidenceScore = Math.max(0, Math.min(100, Math.round(baseRatio * 100 - penalty)));
  }

  let verdict: ArbiterVerdict;
  if (verificationEvidence.status === 'failed') {
    verdict = 'CHECKS_FAILED';
  } else if (unresolvedCritical > 0) {
    verdict = 'NEEDS_REMEDIATION';
  } else if (verificationEvidence.status === 'passed') {
    // If patches were generated AFTER the last check, checks must be re-run before verifying.
    verdict = patchedFilesList.length > 0 ? 'NEEDS_REMEDIATION' : 'VERIFIED_WITH_CHECKS';
  } else {
    // Skipped / not_run checks can NEVER produce VERIFIED_WITH_CHECKS.
    verdict = patchedFilesList.length > 0 || unresolvedMajor > 0 ? 'NEEDS_REMEDIATION' : 'ADVISORY_ONLY';
  }

  return {
    verdict,
    verdictLabel: VERDICT_LABELS[verdict],
    evidenceScore,
    scoreBasis,
  };
}

function buildDeterministicAuditMarkdown(params: {
  verdict: ArbiterVerdict;
  verdictLabel: string;
  evidenceScore: number | null;
  scoreBasis: 'executed_checks' | 'static_only' | 'not_scored';
  verificationEvidence: ServerVerificationEvidence;
  findings: ArbiterFinding[];
  patchedFilesList: string[];
  advisoryMarkdown: string;
  executionModel: string;
}): string {
  const {
    verdict,
    verdictLabel,
    evidenceScore,
    scoreBasis,
    verificationEvidence,
    findings,
    patchedFilesList,
    advisoryMarkdown,
    executionModel,
  } = params;

  const scoreDisplay =
    evidenceScore !== null
      ? `${evidenceScore}/100 (مبتنی بر ${scoreBasis === 'executed_checks' ? 'چک‌های اجرایی سرور' : 'بررسی ایستا'})`
      : 'ثبت نشده (هیچ چک اجرایی روی سرور انجام نشد)';

  const checkStatusMap: Record<ServerVerificationEvidence['status'], string> = {
    passed: 'موفق (Executed & Passed)',
    failed: 'ناموفق (Executed & Failed)',
    skipped: 'انجام نشده / رد شده (Skipped — معادل Pass نیست)',
    not_run: 'اجرا نشده (Not Run — معادل Pass نیست)',
  };

  const checksTableRows = (verificationEvidence.checks || [])
    .map((c) => `| \`${c.name}\` | ${c.ok ? 'PASS' : 'FAIL'} | ${c.detail.replace(/\|/g, '\\|')} |`)
    .join('\n');

  const findingsRows = findings.length > 0
    ? findings
        .map(
          (f) =>
            `| ${f.severity} | ${f.source || 'static_heuristic'} | ${f.confidence || 'medium'} | \`${f.file}\` | ${f.issue.replace(/\|/g, '\\|')} | ${f.evidence.replace(/\|/g, '\\|').slice(0, 120)} | ${f.remediated ? 'پچ تولید شد (نیازمند اجرای مجدد)' : 'باز'} |`,
        )
        .join('\n')
    : '| INFO | static_heuristic | high | — | هیچ یافته ایستای شناخته‌شده‌ای ثبت نشد | بررسی هیوریستیک جایگزین تست اجرایی نیست | — |';

  const patchedBlock = patchedFilesList.length > 0
    ? patchedFilesList.map((p) => `- \`${p}\``).join('\n')
    : '- هیچ فایلی توسط بازبینی مشاوره‌ای تغییر نکرد.';

  const testSummaryLine = verificationEvidence.testSummary
    ? `\n- **خلاصه تست‌ها:** ${verificationEvidence.testSummary.passed}/${verificationEvidence.testSummary.total} موفق (${verificationEvidence.testSummary.failed} ناموفق)`
    : '';

  return `# گزارش ممیزی مبتنی بر شواهد — ARBITER v3.0

> این گزارش **صرفاً** بر اساس شواهد واقعی (چک‌های اجرایی سرور + بازرسی ایستای محلی) صادر شده است.
> بخش «بازبینی مشاوره‌ای هوش مصنوعی» یک نظر کمکی است و جایگزین تست واقعی یا تأیید نهایی انسانی نیست.

## خلاصه وضعیت عینی

- **وضعیت قطعی (Verdict):** \`${verdict}\` — **${verdictLabel}**
- **امتیاز مبتنی بر شواهد:** **${scoreDisplay}**
- **وضعیت چک‌های اجرایی سرور:** ${checkStatusMap[verificationEvidence.status]}
- **دستور / محیط اجرا:** \`${verificationEvidence.command || '—'}\` (${verificationEvidence.runtime || '—'})${verificationEvidence.exitCode !== undefined && verificationEvidence.exitCode !== null ? ` · exitCode=${verificationEvidence.exitCode}` : ''}${testSummaryLine}
- **مدل بازبینی مشاوره‌ای:** \`${executionModel}\`

## ۱. جدول شواهد چک‌های اجرایی سرور

${checksTableRows
    ? `| چک | نتیجه | جزئیات |\n|---|---|---|\n${checksTableRows}`
    : `_چک اجرایی روی سرور اجرا نشد یا نتیجه‌ای ثبت نکرد._ (${verificationEvidence.reason || 'برای ثبت شواهد واقعی از پنل «اجرا، تست و دیباگ» استفاده کنید.'})`}

## ۲. دفتر شواهد یافته‌ها (Evidence Ledger)

| شدت | منبع | اطمینان | فایل | مورد | شواهد | وضعیت |
|---|---|---|---|---|---|---|
${findingsRows}

## ۳. فایل‌های اصلاح‌شده (پچ پیشنهادی)

${patchedBlock}

${patchedFilesList.length > 0 ? '> **توجه:** پس از اعمال پچ روی فایل‌ها، حتماً چک‌های اجرایی سرور را دوباره اجرا کنید تا اصلاحات با شواهد واقعی راستی‌آزمایی شوند.\n' : ''}
---

## ۴. بازبینی مشاوره‌ای هوش مصنوعی (Advisory Review — غیرقطعی)

${advisoryMarkdown.trim() || '_پاسخ مشاوره‌ای از مدل دریافت نشد._'}
`;
}

/**
 * Full evidence-based ARBITER audit.
 * Accepts real server verification evidence (from `/api/studio/run`) so verdicts are grounded
 * in executed reality instead of model self-certification.
 */
export async function runArbiterQualityGate(params: {
  job: FreelanceJob;
  files: Record<string, string>;
  verificationEvidence?: ServerVerificationEvidence;
  onProgress?: (message: string) => void;
}): Promise<ArbiterAuditResult> {
  const { job, files, onProgress } = params;
  const verificationEvidence: ServerVerificationEvidence = params.verificationEvidence ?? {
    status: 'not_run',
    reason: 'هیچ نتیجه اجرای واقعی از سرور به ممیزی ارسال نشده است.',
  };

  onProgress?.('در حال اجرای بازرسی ایستای محلی و ثبت شواهد اجرایی سرور...');

  const staticFindings = runLocalStaticInspection(files);
  const evidenceFindings = buildFindingsFromVerificationEvidence(verificationEvidence);
  const combinedFindings: ArbiterFinding[] = [...evidenceFindings, ...staticFindings];
  const remediatedFiles: Record<string, string> = { ...files };

  onProgress?.('در حال دریافت بازبینی مشاوره‌ای (Advisory Review) از مدل فعال...');

  const fileManifest = Object.entries(files)
    .map(([fname, code]) => {
      const cap = 4000;
      return `=== [FILE: ${fname}] (${code.split('\n').length} lines) ===\n${code.slice(0, cap)}${code.length > cap ? `\n... [truncated ${code.length - cap} chars for prompt budget]` : ''}`;
    })
    .join('\n\n');

  const evidenceSummaryText = [
    `Execution status: ${verificationEvidence.status}`,
    verificationEvidence.command ? `Command: ${verificationEvidence.command}` : '',
    verificationEvidence.exitCode !== undefined && verificationEvidence.exitCode !== null
      ? `Exit code: ${verificationEvidence.exitCode}`
      : '',
    verificationEvidence.testSummary
      ? `Tests: ${verificationEvidence.testSummary.passed}/${verificationEvidence.testSummary.total} passed`
      : '',
    verificationEvidence.reason ? `Note: ${verificationEvidence.reason}` : '',
    ...(verificationEvidence.checks || []).map((c) => `- [${c.ok ? 'PASS' : 'FAIL'}] ${c.name}: ${c.detail}`),
    ...(verificationEvidence.parsedErrors || []).map((e) => `- [ERROR] ${e.file || 'runtime'}${e.line ? `:${e.line}` : ''}: ${e.message}`),
  ]
    .filter(Boolean)
    .join('\n');

  const preflightEvidenceText =
    combinedFindings.length > 0
      ? combinedFindings
          .map(
            (f) =>
              `- [${f.severity} | ${f.source || 'static_heuristic'} | confidence=${f.confidence || 'medium'}] ${f.file}: ${f.issue} (${f.evidence})`,
          )
          .join('\n')
      : 'No static heuristic issues detected (this is NOT proof of runtime correctness).';

  const arbiterPrompt = `You are a Principal Software Reviewer performing an evidence-based **advisory** code review.

Rules:
1. Do NOT invent scores, production certificates, approval stamps, or "zero bug" guarantees.
2. Separate observations backed by the cited files/lines and executed check logs from suggestions or unverified assumptions.
3. Never treat a skipped or missing check as passing.
4. Only output repaired files when addressing a concrete defect cited in the evidence below or directly visible in the provided source code.
5. Output any repaired or missing file in full using the provider-neutral format:

### FILE: path/to/filename.ext
\`\`\`language
[complete file content with no placeholders or omissions]
\`\`\`

Project Context:
- Title: ${job.title}
- Platform: ${job.platform} | Budget: ${job.budgetFormatted}
- Description: ${job.description}

Executed Server Verification Evidence:
${evidenceSummaryText}

Local Static Heuristic & Verification Findings:
${preflightEvidenceText}

Package Files:
${fileManifest}

Task (respond in clear, technical Persian Markdown):
1. Briefly summarize concrete risks, defects, or missing edge-case handling supported by the evidence above.
2. Flag any discrepancy between the project brief, executed checks, and the files provided.
3. Output complete repaired file(s) using ### FILE: ... if concrete defects can be safely fixed.
4. Explicitly state what could NOT be verified automatically and needs human/target-environment testing.
Do NOT output a fake score out of 100 or a certificate stamp.`;

  const res = await callBrowserLLM({
    prompt: arbiterPrompt,
    json: false,
    maxTokens: 8192,
    temperature: 0.15,
  });

  const cleanedText = stripReasoningBlocks(res.text);

  // Extract proposed patches (never let LLM overwrite our deterministic audit report file)
  const extractedPatches = extractArtifactOrJsonFiles(cleanedText);
  const patchedFilesList: string[] = [];

  for (const [fname, patchedContent] of Object.entries(extractedPatches)) {
    if (fname === '00-Arbiter-Quality-Audit.md') continue;
    if (typeof patchedContent === 'string' && patchedContent.trim() && remediatedFiles[fname] !== patchedContent) {
      remediatedFiles[fname] = patchedContent;
      patchedFilesList.push(fname);
    }
  }

  const patchedSet = new Set(patchedFilesList);
  const updatedFindings: ArbiterFinding[] = combinedFindings.map((f) => ({
    ...f,
    remediated: f.source !== 'executed_check' && patchedSet.has(f.file),
  }));

  const { verdict, verdictLabel, evidenceScore, scoreBasis } = evaluateDeterministicVerdict({
    verificationEvidence,
    findings: updatedFindings,
    patchedFilesList,
  });

  // Remove any extracted audit report artifact from the advisory body to avoid duplication
  const advisoryBody = extractedPatches['00-Arbiter-Quality-Audit.md']
    ? extractedPatches['00-Arbiter-Quality-Audit.md']
    : cleanedText;

  const auditDoc = buildDeterministicAuditMarkdown({
    verdict,
    verdictLabel,
    evidenceScore,
    scoreBasis,
    verificationEvidence,
    findings: updatedFindings,
    patchedFilesList,
    advisoryMarkdown: advisoryBody,
    executionModel: res.model,
  });

  remediatedFiles['00-Arbiter-Quality-Audit.md'] = auditDoc;

  return {
    verdict,
    verdictLabel,
    evidenceScore,
    overallScore: evidenceScore,
    scoreBasis,
    verificationEvidence,
    findings: updatedFindings,
    remediatedFiles,
    auditReportMarkdown: auditDoc,
    executionModel: res.model,
    advisorySummary: advisoryBody.slice(0, 400),
    patchedFilesList,
  };
}
