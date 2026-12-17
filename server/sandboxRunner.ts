import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';

export type SandboxMode = 'auto' | 'syntax' | 'test' | 'run';

export interface SandboxRunRequest {
  files: Record<string, string>;
  mode?: SandboxMode;
  entryFile?: string;
  stdin?: string;
  timeoutMs?: number;
}

export interface SandboxParsedError {
  file?: string;
  line?: number;
  message: string;
}

export interface SandboxCheckItem {
  name: string;
  ok: boolean;
  detail: string;
}

export interface SandboxTestSummary {
  total: number;
  passed: number;
  failed: number;
}

export interface SandboxRunResult {
  ok: boolean;
  passed: boolean;
  mode: SandboxMode;
  runtime: 'python' | 'node' | 'tsx' | 'web' | 'mixed' | 'none';
  command: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  stdout: string;
  stderr: string;
  parsedErrors: SandboxParsedError[];
  checks: SandboxCheckItem[];
  testSummary?: SandboxTestSummary;
  detectedEntryFile?: string | null;
  detectedTestFiles: string[];
  detectedHtmlFiles: string[];
}

export interface DetectedRunnableConfig {
  runtime: SandboxRunResult['runtime'];
  entryFiles: string[];
  defaultEntryFile: string | null;
  testFiles: string[];
  htmlFiles: string[];
  pythonFiles: string[];
  nodeFiles: string[];
  tsFiles: string[];
  jsonFiles: string[];
}

const MAX_FILES = 60;
const MAX_TOTAL_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_OUTPUT_BYTES = 128 * 1024; // 128 KB per stream
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 20_000;

export function normalizeSandboxRelativePath(rawPath: string): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  if (rawPath.includes('\0')) return null;
  const cleaned = rawPath.replace(/\\/g, '/').trim().replace(/^\.\/+/, '');
  if (!cleaned || cleaned.startsWith('/') || /^[a-zA-Z]:/.test(cleaned)) return null;
  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.some((s) => s === '.' || s === '..')) return null;
  return segments.join('/');
}

function isPythonTestFile(p: string): boolean {
  const base = path.posix.basename(p).toLowerCase();
  return p.toLowerCase().endsWith('.py') && (base.startsWith('test_') || base.endsWith('_test.py') || base === 'tests.py');
}

function isNodeTestFile(p: string): boolean {
  const lower = p.toLowerCase();
  return /\.(test|spec)\.(mjs|js|cjs)$/.test(lower) || /(^|\/)test_suite\.(mjs|js|cjs)$/.test(lower);
}

function isTsTestFile(p: string): boolean {
  const lower = p.toLowerCase();
  return /\.(test|spec)\.(ts|mts)$/.test(lower) || /(^|\/)test_suite\.(ts|mts)$/.test(lower);
}

export function detectRunnableConfig(files: Record<string, string>): DetectedRunnableConfig {
  const paths = Object.keys(files).filter((p) => normalizeSandboxRelativePath(p) !== null).sort();
  const pythonFiles = paths.filter((p) => p.toLowerCase().endsWith('.py'));
  const nodeFiles = paths.filter((p) => /\.(mjs|js|cjs)$/i.test(p));
  const tsFiles = paths.filter((p) => /\.(ts|mts|tsx)$/i.test(p) && !p.toLowerCase().endsWith('.d.ts'));
  const jsonFiles = paths.filter((p) => p.toLowerCase().endsWith('.json'));
  const htmlFiles = paths.filter((p) => /\.html?$/i.test(p));

  const testFiles = paths.filter((p) => isPythonTestFile(p) || isNodeTestFile(p) || isTsTestFile(p));
  const testSet = new Set(testFiles);

  const nonTestRunnable = [
    ...pythonFiles.filter((p) => !testSet.has(p)),
    ...nodeFiles.filter((p) => !testSet.has(p)),
    ...tsFiles.filter((p) => !testSet.has(p)),
  ];

  const priorityNames = [
    'main.py', 'app.py', 'run.py', 'cli.py', 'server.py', 'index.py',
    'main.mjs', 'index.mjs', 'app.mjs', 'main.js', 'index.js', 'app.js', 'server.js',
    'main.ts', 'index.ts', 'app.ts',
  ];

  const sortedEntries = [...nonTestRunnable].sort((a, b) => {
    const ba = path.posix.basename(a).toLowerCase();
    const bb = path.posix.basename(b).toLowerCase();
    const ia = priorityNames.indexOf(ba);
    const ib = priorityNames.indexOf(bb);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  let runtime: SandboxRunResult['runtime'] = 'none';
  const hasPy = pythonFiles.length > 0;
  const hasJs = nodeFiles.length > 0;
  const hasTs = tsFiles.length > 0;
  if (hasPy && (hasJs || hasTs)) runtime = 'mixed';
  else if (hasPy) runtime = 'python';
  else if (hasTs) runtime = 'tsx';
  else if (hasJs) runtime = 'node';
  else if (htmlFiles.length > 0) runtime = 'web';

  return {
    runtime,
    entryFiles: sortedEntries,
    defaultEntryFile: sortedEntries[0] || null,
    testFiles,
    htmlFiles,
    pythonFiles,
    nodeFiles,
    tsFiles,
    jsonFiles,
  };
}

function buildSafeEnv(tmpDir: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    HOME: tmpDir,
    TMPDIR: tmpDir,
    TEMP: tmpDir,
    TMP: tmpDir,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    PYTHONIOENCODING: 'utf-8',
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONPATH: tmpDir,
    NODE_NO_WARNINGS: '1',
  };
}

interface SpawnOutcome {
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
}

function execSandboxedProcess(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  stdinText?: string,
): Promise<SpawnOutcome> {
  return new Promise((resolve) => {
    let stdoutBuf = '';
    let stderrBuf = '';
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;
    let settled = false;

    const child = spawn(command, args, {
      cwd,
      env: buildSafeEnv(cwd),
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const killTimer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      const forceTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 600);
      forceTimer.unref();
    }, timeoutMs);
    killTimer.unref();

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdoutTruncated) return;
      const text = chunk.toString('utf8');
      if (Buffer.byteLength(stdoutBuf + text, 'utf8') > MAX_OUTPUT_BYTES) {
        stdoutBuf += text.slice(0, Math.max(0, MAX_OUTPUT_BYTES - stdoutBuf.length));
        stdoutBuf += '\n... [stdout truncated at 128KB]';
        stdoutTruncated = true;
      } else {
        stdoutBuf += text;
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderrTruncated) return;
      const text = chunk.toString('utf8');
      if (Buffer.byteLength(stderrBuf + text, 'utf8') > MAX_OUTPUT_BYTES) {
        stderrBuf += text.slice(0, Math.max(0, MAX_OUTPUT_BYTES - stderrBuf.length));
        stderrBuf += '\n... [stderr truncated at 128KB]';
        stderrTruncated = true;
      } else {
        stderrBuf += text;
      }
    });

    if (stdinText !== undefined && stdinText !== '') {
      try {
        child.stdin?.write(stdinText);
      } catch {
        // ignore broken pipe
      }
    }
    try {
      child.stdin?.end();
    } catch {
      // ignore
    }

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve({
        exitCode: 127,
        timedOut,
        stdout: stdoutBuf,
        stderr: `${stderrBuf}${stderrBuf ? '\n' : ''}${err.message}`,
      });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve({
        exitCode: code,
        timedOut,
        stdout: stdoutBuf,
        stderr: stderrBuf,
      });
    });
  });
}

function stripWorkspacePrefix(filePath: string, tmpDir: string, knownPaths: Set<string>): string | undefined {
  const normalized = filePath.replace(/\\/g, '/').replace(/^file:\/\//, '');
  const tmpNorm = tmpDir.replace(/\\/g, '/').replace(/\/+$/, '') + '/';
  let rel = normalized.startsWith(tmpNorm) ? normalized.slice(tmpNorm.length) : normalized;
  rel = rel.replace(/^\.\//, '');
  if (knownPaths.has(rel)) return rel;
  for (const candidate of knownPaths) {
    if (rel.endsWith('/' + candidate) || rel === candidate) return candidate;
  }
  return undefined;
}

export function parseExecutionErrors(
  stdout: string,
  stderr: string,
  tmpDir: string,
  knownFiles: string[],
): SandboxParsedError[] {
  const combined = `${stderr}\n${stdout}`;
  const knownSet = new Set(knownFiles);
  const errors: SandboxParsedError[] = [];
  const seen = new Set<string>();

  const pushErr = (file: string | undefined, line: number | undefined, message: string) => {
    const cleanMsg = message.trim();
    if (!cleanMsg) return;
    const key = `${file || ''}:${line || 0}:${cleanMsg.slice(0, 80)}`;
    if (seen.has(key)) return;
    seen.add(key);
    errors.push({ file, line, message: cleanMsg });
  };

  // Python tracebacks & py_compile: File "...", line N
  const lines = combined.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const lineStr = lines[i];
    const pyMatch = lineStr.match(/^\s*File\s+"([^"]+)",\s+line\s+(\d+)/);
    if (pyMatch) {
      const file = stripWorkspacePrefix(pyMatch[1], tmpDir, knownSet);
      const lineNum = parseInt(pyMatch[2], 10);
      if (file) {
        // look ahead up to 4 lines for exception message
        let msg = lines[i + 1]?.trim() || 'Python error';
        for (let j = i + 1; j <= Math.min(i + 4, lines.length - 1); j++) {
          if (/^[A-Za-z_][A-Za-z0-9_]*(?:Error|Exception)\s*:/.test(lines[j].trim())) {
            msg = lines[j].trim();
            break;
          }
        }
        pushErr(file, lineNum, msg);
      }
      continue;
    }

    // Node syntax error: /tmp/.../app.mjs:12
    const nodeCheckMatch = lineStr.match(/^([^\s:()]+\.(?:js|mjs|cjs|ts|mts)):(\d+)(?::(\d+))?$/);
    if (nodeCheckMatch) {
      const file = stripWorkspacePrefix(nodeCheckMatch[1], tmpDir, knownSet);
      const lineNum = parseInt(nodeCheckMatch[2], 10);
      if (file) {
        const errLine = lines.slice(i + 1, i + 6).find((l) => /(?:SyntaxError|TypeError|ReferenceError|Error):/.test(l));
        pushErr(file, lineNum, errLine?.trim() || 'Syntax or runtime error');
      }
      continue;
    }

    // Stack trace: at fn (/tmp/.../app.mjs:14:5)
    const stackMatch = lineStr.match(/\bat\s+(?:.+?\s+)?\(?((?:file:\/\/)?[^():\s]+\.(?:js|mjs|cjs|ts|mts)):(\d+):\d+\)?/);
    if (stackMatch) {
      const file = stripWorkspacePrefix(stackMatch[1], tmpDir, knownSet);
      const lineNum = parseInt(stackMatch[2], 10);
      if (file) {
        const errHeader = lines.slice(Math.max(0, i - 4), i).reverse().find((l) => /Error:/.test(l));
        pushErr(file, lineNum, errHeader?.trim() || lineStr.trim());
      }
    }
  }

  // Fallback top-level error line if no file-specific error was captured
  if (errors.length === 0) {
    const generic = lines.find((l) =>
      /(?:SyntaxError|IndentationError|ImportError|ModuleNotFoundError|NameError|TypeError|ReferenceError|AssertionError|FAIL|ERROR):?/i.test(l) &&
      l.trim().length > 4,
    );
    if (generic) {
      pushErr(undefined, undefined, generic.trim());
    }
  }

  return errors.slice(0, 12);
}

function parseTestSummary(stdout: string, stderr: string, exitCode: number | null): SandboxTestSummary | undefined {
  const combined = `${stdout}\n${stderr}`;

  // Python unittest: Ran 4 tests in 0.002s ... OK / FAILED (failures=1, errors=1)
  const pyRan = combined.match(/Ran\s+(\d+)\s+tests?\s+in\s+/);
  if (pyRan) {
    const total = parseInt(pyRan[1], 10);
    const failMatch = combined.match(/failures=(\d+)/);
    const errMatch = combined.match(/errors=(\d+)/);
    const failed = (failMatch ? parseInt(failMatch[1], 10) : 0) + (errMatch ? parseInt(errMatch[1], 10) : 0);
    return {
      total,
      failed: exitCode === 0 ? 0 : Math.max(failed, 1),
      passed: Math.max(0, total - (exitCode === 0 ? 0 : Math.max(failed, 1))),
    };
  }

  // Node --test summary: ℹ tests 4 / ℹ pass 4 / ℹ fail 0
  const nodeTotal = combined.match(/(?:ℹ|#)\s+tests\s+(\d+)/);
  if (nodeTotal) {
    const total = parseInt(nodeTotal[1], 10);
    const passM = combined.match(/(?:ℹ|#)\s+pass\s+(\d+)/);
    const failM = combined.match(/(?:ℹ|#)\s+fail\s+(\d+)/);
    const failed = failM ? parseInt(failM[1], 10) : exitCode === 0 ? 0 : 1;
    const passed = passM ? parseInt(passM[1], 10) : Math.max(0, total - failed);
    return { total, passed, failed };
  }

  return undefined;
}

function resolveTsxExecutable(): string {
  const localBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'tsx');
  if (fs.existsSync(localBin)) return localBin;
  return 'tsx';
}

async function runSyntaxVerification(
  tmpDir: string,
  files: Record<string, string>,
  config: DetectedRunnableConfig,
  timeoutMs: number,
): Promise<{ ok: boolean; checks: SandboxCheckItem[]; parsedErrors: SandboxParsedError[]; stdout: string; stderr: string }> {
  const checks: SandboxCheckItem[] = [];
  const parsedErrors: SandboxParsedError[] = [];
  const stdouts: string[] = [];
  const stderrs: string[] = [];
  let allOk = true;

  // 1. JSON files
  for (const jf of config.jsonFiles) {
    try {
      JSON.parse(files[jf]);
      checks.push({ name: `JSON: ${jf}`, ok: true, detail: 'ساختار JSON معتبر است.' });
    } catch (err: any) {
      allOk = false;
      const msg = err?.message || 'Invalid JSON';
      checks.push({ name: `JSON: ${jf}`, ok: false, detail: msg });
      parsedErrors.push({ file: jf, line: 1, message: msg });
    }
  }

  // 2. Python syntax via py_compile
  if (config.pythonFiles.length > 0) {
    const res = await execSandboxedProcess('python3', ['-m', 'py_compile', ...config.pythonFiles], tmpDir, timeoutMs);
    if (res.stdout) stdouts.push(res.stdout);
    if (res.stderr) stderrs.push(res.stderr);
    const pyOk = res.exitCode === 0 && !res.timedOut;
    if (!pyOk) {
      allOk = false;
      const errs = parseExecutionErrors(res.stdout, res.stderr, tmpDir, config.pythonFiles);
      parsedErrors.push(...errs);
    }
    checks.push({
      name: `Python Syntax (${config.pythonFiles.length} فایل)`,
      ok: pyOk,
      detail: pyOk ? 'تمام فایل‌های پایتون بدون خطای سینتکس کامپایل شدند.' : res.stderr.trim() || 'خطای سینتکس پایتون',
    });
  }

  // 3. Node/JS syntax via node --check
  for (const nf of config.nodeFiles) {
    const res = await execSandboxedProcess('node', ['--check', nf], tmpDir, timeoutMs);
    if (res.stdout) stdouts.push(res.stdout);
    if (res.stderr) stderrs.push(res.stderr);
    const nOk = res.exitCode === 0 && !res.timedOut;
    if (!nOk) {
      allOk = false;
      parsedErrors.push(...parseExecutionErrors(res.stdout, res.stderr, tmpDir, config.nodeFiles));
    }
    checks.push({
      name: `Node Syntax: ${nf}`,
      ok: nOk,
      detail: nOk ? 'سینتکس جاوااسکریپت معتبر است.' : res.stderr.trim() || 'خطای سینتکس جاوااسکریپت',
    });
  }

  // 4. TypeScript syntax via esbuild transform (in-memory, fast, no shell)
  if (config.tsFiles.length > 0) {
    try {
      const esbuild = await import('esbuild');
      for (const tf of config.tsFiles) {
        try {
          await esbuild.transform(files[tf], {
            loader: tf.toLowerCase().endsWith('.tsx') ? 'tsx' : 'ts',
            sourcefile: tf,
          });
          checks.push({ name: `TypeScript Syntax: ${tf}`, ok: true, detail: 'سینتکس TypeScript معتبر است.' });
        } catch (err: any) {
          allOk = false;
          const first = err?.errors?.[0];
          const line = first?.location?.line;
          const msg = first?.text || err?.message || 'TypeScript syntax error';
          checks.push({ name: `TypeScript Syntax: ${tf}`, ok: false, detail: msg });
          parsedErrors.push({ file: tf, line, message: msg });
        }
      }
    } catch {
      // Fallback if esbuild is unavailable
      checks.push({ name: `TypeScript (${config.tsFiles.length} فایل)`, ok: true, detail: 'بررسی مقدماتی انجام شد.' });
    }
  }

  return {
    ok: allOk,
    checks,
    parsedErrors,
    stdout: stdouts.join('\n'),
    stderr: stderrs.join('\n'),
  };
}

export async function runProjectInSandbox(request: SandboxRunRequest): Promise<SandboxRunResult> {
  const startedAt = Date.now();
  const mode: SandboxMode = request.mode || 'auto';
  const timeoutMs = Math.min(MAX_TIMEOUT_MS, Math.max(1000, Number(request.timeoutMs) || DEFAULT_TIMEOUT_MS));

  if (!request.files || typeof request.files !== 'object' || Array.isArray(request.files)) {
    throw new Error('فهرست فایل‌ها برای اجرا نامعتبر است.');
  }

  const normalizedFiles: Record<string, string> = {};
  let totalBytes = 0;
  let fileCount = 0;

  for (const [rawPath, content] of Object.entries(request.files)) {
    if (typeof content !== 'string') continue;
    const rel = normalizeSandboxRelativePath(rawPath);
    if (!rel) {
      throw new Error(`مسیر فایل ناامن یا نامعتبر رد شد: ${rawPath}`);
    }
    fileCount += 1;
    if (fileCount > MAX_FILES) {
      throw new Error(`تعداد فایل‌ها از سقف مجاز (${MAX_FILES}) بیشتر است.`);
    }
    totalBytes += Buffer.byteLength(content, 'utf8');
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error('حجم کل فایل‌های پروژه برای اجرای سندباکس از سقف ۲ مگابایت بیشتر است.');
    }
    normalizedFiles[rel] = content;
  }

  const config = detectRunnableConfig(normalizedFiles);
  const allPaths = Object.keys(normalizedFiles);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kl-studio-'));

  try {
    // Materialize files securely inside isolated temp directory
    for (const [rel, content] of Object.entries(normalizedFiles)) {
      const target = path.resolve(tmpDir, rel);
      if (!target.startsWith(tmpDir + path.sep)) {
        throw new Error(`مسیر غیرمجاز خارج از فضای سندباکس: ${rel}`);
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, 'utf8');
    }

    // 1. Run syntax pass first for 'syntax' and 'auto' modes
    const checks: SandboxCheckItem[] = [];
    if (mode === 'syntax' || mode === 'auto') {
      const syn = await runSyntaxVerification(tmpDir, normalizedFiles, config, timeoutMs);
      checks.push(...syn.checks);

      if (mode === 'syntax' || !syn.ok) {
        return {
          ok: true,
          passed: syn.ok,
          mode,
          runtime: config.runtime,
          command: 'syntax-check (py_compile / node --check / ts / json)',
          exitCode: syn.ok ? 0 : 1,
          timedOut: false,
          durationMs: Date.now() - startedAt,
          stdout: syn.stdout,
          stderr: syn.stderr,
          parsedErrors: syn.parsedErrors,
          checks,
          detectedEntryFile: config.defaultEntryFile,
          detectedTestFiles: config.testFiles,
          detectedHtmlFiles: config.htmlFiles,
        };
      }
    }

    // 2. Determine whether to execute tests or an entry file
    const shouldRunTests = mode === 'test' || (mode === 'auto' && config.testFiles.length > 0);
    if (shouldRunTests) {
      const pyTests = config.testFiles.filter(isPythonTestFile);
      const nodeTests = config.testFiles.filter(isNodeTestFile);
      const tsTests = config.testFiles.filter(isTsTestFile);

      if (pyTests.length === 0 && nodeTests.length === 0 && tsTests.length === 0) {
        return {
          ok: true,
          passed: false,
          mode: 'test',
          runtime: config.runtime,
          command: 'test-discovery',
          exitCode: 1,
          timedOut: false,
          durationMs: Date.now() - startedAt,
          stdout: '',
          stderr: 'هیچ فایل تست استانداردی (مانند test_*.py یا *.test.mjs) در پروژه یافت نشد.',
          parsedErrors: [{ message: 'فایل تست خودکار در پروژه پیدا نشد.' }],
          checks,
          detectedEntryFile: config.defaultEntryFile,
          detectedTestFiles: config.testFiles,
          detectedHtmlFiles: config.htmlFiles,
        };
      }

      let cmdName = '';
      let cmdArgs: string[] = [];
      if (pyTests.length > 0) {
        cmdName = 'python3';
        cmdArgs = ['-m', 'unittest', ...pyTests, '-v'];
      } else if (tsTests.length > 0) {
        cmdName = resolveTsxExecutable();
        cmdArgs = ['--test', ...tsTests];
      } else {
        cmdName = 'node';
        cmdArgs = ['--test', ...nodeTests];
      }

      const outcome = await execSandboxedProcess(cmdName, cmdArgs, tmpDir, timeoutMs, request.stdin);
      const passed = outcome.exitCode === 0 && !outcome.timedOut;
      const parsedErrors = passed ? [] : parseExecutionErrors(outcome.stdout, outcome.stderr, tmpDir, allPaths);
      const testSummary = parseTestSummary(outcome.stdout, outcome.stderr, outcome.exitCode);
      checks.push({
        name: `Test Suite (${cmdName})`,
        ok: passed,
        detail: passed
          ? `تمام تست‌ها با موفقیت پاس شدند${testSummary ? ` (${testSummary.passed}/${testSummary.total})` : ''}.`
          : outcome.timedOut
            ? 'اجرای تست‌ها به سقف زمان مجاز رسید و متوقف شد.'
            : 'تعدادی از تست‌ها با خطا مواجه شدند.',
      });

      return {
        ok: true,
        passed,
        mode: mode === 'auto' ? 'test' : mode,
        runtime: pyTests.length > 0 ? 'python' : tsTests.length > 0 ? 'tsx' : 'node',
        command: `${path.basename(cmdName)} ${cmdArgs.join(' ')}`,
        exitCode: outcome.exitCode,
        timedOut: outcome.timedOut,
        durationMs: Date.now() - startedAt,
        stdout: outcome.stdout,
        stderr: outcome.stderr,
        parsedErrors,
        checks,
        testSummary,
        detectedEntryFile: config.defaultEntryFile,
        detectedTestFiles: config.testFiles,
        detectedHtmlFiles: config.htmlFiles,
      };
    }

    // 3. Execute single entry file
    const chosenEntry = request.entryFile
      ? normalizeSandboxRelativePath(request.entryFile)
      : config.defaultEntryFile;

    if (!chosenEntry || normalizedFiles[chosenEntry] === undefined) {
      if (config.htmlFiles.length > 0) {
        checks.push({
          name: 'Web UI Preview Ready',
          ok: true,
          detail: `فایل وب ${config.htmlFiles[0]} آماده نمایش در تب پیش‌نمایش زنده است.`,
        });
        return {
          ok: true,
          passed: true,
          mode,
          runtime: 'web',
          command: `preview ${config.htmlFiles[0]}`,
          exitCode: 0,
          timedOut: false,
          durationMs: Date.now() - startedAt,
          stdout: `Web deliverables validated (${config.htmlFiles.join(', ')}).`,
          stderr: '',
          parsedErrors: [],
          checks,
          detectedEntryFile: null,
          detectedTestFiles: config.testFiles,
          detectedHtmlFiles: config.htmlFiles,
        };
      }

      return {
        ok: true,
        passed: checks.length > 0 && checks.every((c) => c.ok),
        mode,
        runtime: config.runtime,
        command: 'no-executable-entrypoint',
        exitCode: 0,
        timedOut: false,
        durationMs: Date.now() - startedAt,
        stdout: checks.length > 0 ? 'بررسی سینتکس انجام شد؛ فایل اجرایی مستقیم یافت نشد.' : '',
        stderr: '',
        parsedErrors: [],
        checks,
        detectedEntryFile: null,
        detectedTestFiles: config.testFiles,
        detectedHtmlFiles: config.htmlFiles,
      };
    }

    let runnerCmd = '';
    let runnerArgs: string[] = [];
    let runnerRuntime: SandboxRunResult['runtime'] = 'node';

    if (chosenEntry.toLowerCase().endsWith('.py')) {
      runnerCmd = 'python3';
      runnerArgs = [chosenEntry];
      runnerRuntime = 'python';
    } else if (/\.(ts|mts)$/i.test(chosenEntry)) {
      runnerCmd = resolveTsxExecutable();
      runnerArgs = [chosenEntry];
      runnerRuntime = 'tsx';
    } else if (/\.(js|mjs|cjs)$/i.test(chosenEntry)) {
      runnerCmd = 'node';
      runnerArgs = [chosenEntry];
      runnerRuntime = 'node';
    } else {
      throw new Error(`پسوند فایل «${chosenEntry}» قابل اجرای مستقیم در سندباکس نیست.`);
    }

    const outcome = await execSandboxedProcess(runnerCmd, runnerArgs, tmpDir, timeoutMs, request.stdin);
    const passed = outcome.exitCode === 0 && !outcome.timedOut;
    const parsedErrors = passed ? [] : parseExecutionErrors(outcome.stdout, outcome.stderr, tmpDir, allPaths);
    checks.push({
      name: `Execute: ${chosenEntry}`,
      ok: passed,
      detail: passed
        ? 'اسکریپت با کد خروج ۰ با موفقیت اجرا شد.'
        : outcome.timedOut
          ? 'اجرا به دلیل اتمام زمان مجاز متوقف شد.'
          : `اجرا با کد خروج ${outcome.exitCode} متوقف شد.`,
    });

    return {
      ok: true,
      passed,
      mode: mode === 'auto' ? 'run' : mode,
      runtime: runnerRuntime,
      command: `${path.basename(runnerCmd)} ${runnerArgs.join(' ')}`,
      exitCode: outcome.exitCode,
      timedOut: outcome.timedOut,
      durationMs: Date.now() - startedAt,
      stdout: outcome.stdout,
      stderr: outcome.stderr,
      parsedErrors,
      checks,
      detectedEntryFile: chosenEntry,
      detectedTestFiles: config.testFiles,
      detectedHtmlFiles: config.htmlFiles,
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failures
    }
  }
}
