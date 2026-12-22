import { isValidFilePath } from '../components/workspace/fileTree';

export type StudioPatchSource = 'refine' | 'scoped_edit' | 'arbiter' | 'auto_debug' | 'generate';

export type DiffLineKind = 'context' | 'add' | 'remove';

export interface DiffLine {
  type: DiffLineKind;
  text: string;
  oldLine?: number;
  newLine?: number;
}

export type PatchFileStatus = 'added' | 'modified' | 'deleted';

export interface PatchFileEntry {
  path: string;
  status: PatchFileStatus;
  before: string;
  after: string;
  additions: number;
  deletions: number;
  diffLines: DiffLine[];
  truncatedDiff?: boolean;
}

export interface RejectedPatchPath {
  path: string;
  reason: string;
}

export interface StudioPatchProposal {
  id: string;
  source: StudioPatchSource;
  label: string;
  summary: string;
  model?: string;
  createdAt: string;
  allowedPaths?: string[];
  entries: PatchFileEntry[];
  rejected: RejectedPatchPath[];
  totalAdditions: number;
  totalDeletions: number;
}

const MAX_LCS_CELLS = 250_000;
const MAX_PATCH_FILES = 60;
const MAX_FILE_BYTES = 1_500_000;
const CONTEXT_LINES = 3;

function normalizeNewlines(text: string): string {
  return (text || '').replace(/\r\n/g, '\n');
}

function splitLines(text: string): string[] {
  const norm = normalizeNewlines(text);
  if (!norm) return [];
  return norm.split('\n');
}

/**
 * Computes a unified line diff with surrounding context lines folded.
 * Falls back to a coarse prefix/suffix hunk view when the LCS matrix would
 * exceed MAX_LCS_CELLS so large generated files never freeze the UI.
 */
export function computeLineDiff(beforeRaw: string, afterRaw: string): {
  lines: DiffLine[];
  additions: number;
  deletions: number;
  truncatedDiff: boolean;
} {
  const before = splitLines(beforeRaw);
  const after = splitLines(afterRaw);

  if (before.length === 0 && after.length === 0) {
    return { lines: [], additions: 0, deletions: 0, truncatedDiff: false };
  }

  // Fast path: identical
  if (before.length === after.length && before.every((l, i) => l === after[i])) {
    return { lines: [], additions: 0, deletions: 0, truncatedDiff: false };
  }

  // Fast path: trim common prefix and suffix before running DP
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const midA = before.slice(prefix, before.length - suffix);
  const midB = after.slice(prefix, after.length - suffix);

  let rawOps: DiffLine[] = [];
  let truncatedDiff = false;

  // Leading context (only up to CONTEXT_LINES before first change)
  const leadStart = Math.max(0, prefix - CONTEXT_LINES);
  for (let i = leadStart; i < prefix; i += 1) {
    rawOps.push({ type: 'context', text: before[i], oldLine: i + 1, newLine: i + 1 });
  }

  if (midA.length === 0) {
    for (let j = 0; j < midB.length; j += 1) {
      rawOps.push({ type: 'add', text: midB[j], newLine: prefix + j + 1 });
    }
  } else if (midB.length === 0) {
    for (let i = 0; i < midA.length; i += 1) {
      rawOps.push({ type: 'remove', text: midA[i], oldLine: prefix + i + 1 });
    }
  } else if (midA.length * midB.length > MAX_LCS_CELLS) {
    truncatedDiff = true;
    const cap = 160;
    for (let i = 0; i < Math.min(midA.length, cap); i += 1) {
      rawOps.push({ type: 'remove', text: midA[i], oldLine: prefix + i + 1 });
    }
    if (midA.length > cap) {
      rawOps.push({ type: 'context', text: `... (${midA.length - cap} removed lines omitted)` });
    }
    for (let j = 0; j < Math.min(midB.length, cap); j += 1) {
      rawOps.push({ type: 'add', text: midB[j], newLine: prefix + j + 1 });
    }
    if (midB.length > cap) {
      rawOps.push({ type: 'context', text: `... (${midB.length - cap} added lines omitted)` });
    }
  } else {
    const n = midA.length;
    const m = midB.length;
    const cols = m + 1;
    const dp = new Int32Array((n + 1) * cols);

    for (let i = n - 1; i >= 0; i -= 1) {
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;
      for (let j = m - 1; j >= 0; j -= 1) {
        if (midA[i] === midB[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    const midOps: DiffLine[] = [];
    while (i < n && j < m) {
      if (midA[i] === midB[j]) {
        midOps.push({
          type: 'context',
          text: midA[i],
          oldLine: prefix + i + 1,
          newLine: prefix + j + 1,
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        midOps.push({ type: 'remove', text: midA[i], oldLine: prefix + i + 1 });
        i += 1;
      } else {
        midOps.push({ type: 'add', text: midB[j], newLine: prefix + j + 1 });
        j += 1;
      }
    }
    while (i < n) {
      midOps.push({ type: 'remove', text: midA[i], oldLine: prefix + i + 1 });
      i += 1;
    }
    while (j < m) {
      midOps.push({ type: 'add', text: midB[j], newLine: prefix + j + 1 });
      j += 1;
    }

    rawOps = rawOps.concat(foldContextLines(midOps, CONTEXT_LINES));
  }

  // Trailing context
  const trailCount = Math.min(suffix, CONTEXT_LINES);
  for (let k = 0; k < trailCount; k += 1) {
    const oldIdx = before.length - suffix + k;
    const newIdx = after.length - suffix + k;
    rawOps.push({ type: 'context', text: before[oldIdx], oldLine: oldIdx + 1, newLine: newIdx + 1 });
  }

  let additions = 0;
  let deletions = 0;
  if (truncatedDiff) {
    additions = midB.length;
    deletions = midA.length;
  } else {
    for (const op of rawOps) {
      if (op.type === 'add') additions += 1;
      else if (op.type === 'remove') deletions += 1;
    }
  }

  return { lines: rawOps, additions, deletions, truncatedDiff };
}

function foldContextLines(ops: DiffLine[], context: number): DiffLine[] {
  const keep = new Uint8Array(ops.length);
  for (let i = 0; i < ops.length; i += 1) {
    if (ops[i].type !== 'context') {
      const start = Math.max(0, i - context);
      const end = Math.min(ops.length - 1, i + context);
      for (let k = start; k <= end; k += 1) keep[k] = 1;
    }
  }

  const folded: DiffLine[] = [];
  let skipping = false;
  for (let i = 0; i < ops.length; i += 1) {
    if (keep[i]) {
      folded.push(ops[i]);
      skipping = false;
    } else if (!skipping) {
      folded.push({ type: 'context', text: '···' });
      skipping = true;
    }
  }
  return folded;
}

/**
 * Validates proposed file changes, enforces optional scope restrictions,
 * and builds a reviewable diff proposal without mutating currentFiles.
 */
export function buildPatchProposal(
  currentFiles: Record<string, string>,
  proposedFiles: Record<string, string>,
  meta: {
    id?: string;
    source: StudioPatchSource;
    label: string;
    summary: string;
    model?: string;
    allowedPaths?: string[];
    includeDeletions?: boolean;
  },
): StudioPatchProposal {
  const allowedSet = meta.allowedPaths ? new Set(meta.allowedPaths) : null;
  const entries: PatchFileEntry[] = [];
  const rejected: RejectedPatchPath[] = [];

  const candidatePaths = Object.keys(proposedFiles).sort();
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const rawPath of candidatePaths) {
    const filePath = rawPath.replace(/\\/g, '/').trim();
    if (!isValidFilePath(filePath)) {
      rejected.push({ path: rawPath, reason: 'مسیر فایل نامعتبر است.' });
      continue;
    }
    if (allowedSet && !allowedSet.has(filePath)) {
      rejected.push({ path: filePath, reason: 'خارج از محدوده فایل‌های انتخاب‌شده است.' });
      continue;
    }
    const nextContent = proposedFiles[rawPath];
    if (typeof nextContent !== 'string') {
      rejected.push({ path: filePath, reason: 'محتوای فایل معتبر نیست.' });
      continue;
    }
    if (nextContent.length > MAX_FILE_BYTES) {
      rejected.push({ path: filePath, reason: 'حجم فایل بیش از حد مجاز است.' });
      continue;
    }
    const hasExisting = Object.prototype.hasOwnProperty.call(currentFiles, filePath);
    const prevContent = hasExisting ? currentFiles[filePath] : '';
    if (hasExisting && normalizeNewlines(prevContent) === normalizeNewlines(nextContent)) {
      continue;
    }
    if (!nextContent.trim()) {
      rejected.push({ path: filePath, reason: 'محتوای خالی برای فایل پیشنهادی رد شد.' });
      continue;
    }
    if (entries.length >= MAX_PATCH_FILES) {
      rejected.push({ path: filePath, reason: `سقف مجاز ${MAX_PATCH_FILES} فایل در یک پچ پر شده است.` });
      continue;
    }

    const diff = computeLineDiff(prevContent, nextContent);
    entries.push({
      path: filePath,
      status: hasExisting ? 'modified' : 'added',
      before: prevContent,
      after: nextContent,
      additions: diff.additions,
      deletions: diff.deletions,
      diffLines: diff.lines,
      truncatedDiff: diff.truncatedDiff,
    });
    totalAdditions += diff.additions;
    totalDeletions += diff.deletions;
  }

  if (meta.includeDeletions) {
    for (const existingPath of Object.keys(currentFiles).sort()) {
      if (Object.prototype.hasOwnProperty.call(proposedFiles, existingPath)) continue;
      if (allowedSet && !allowedSet.has(existingPath)) continue;
      if (entries.length >= MAX_PATCH_FILES) break;
      const diff = computeLineDiff(currentFiles[existingPath], '');
      entries.push({
        path: existingPath,
        status: 'deleted',
        before: currentFiles[existingPath],
        after: '',
        additions: 0,
        deletions: diff.deletions,
        diffLines: diff.lines,
        truncatedDiff: diff.truncatedDiff,
      });
      totalDeletions += diff.deletions;
    }
  }

  return {
    id: meta.id || `patch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    source: meta.source,
    label: meta.label,
    summary: meta.summary,
    model: meta.model,
    createdAt: new Date().toISOString(),
    allowedPaths: meta.allowedPaths ? [...meta.allowedPaths] : undefined,
    entries,
    rejected,
    totalAdditions,
    totalDeletions,
  };
}

/**
 * Applies only the owner-approved file entries from a patch proposal.
 * Returns a fresh file map without mutating currentFiles.
 */
export function applyPatchProposal(
  currentFiles: Record<string, string>,
  proposal: StudioPatchProposal,
  approvedPaths?: string[],
): Record<string, string> {
  const allow = approvedPaths ? new Set(approvedPaths) : null;
  const next: Record<string, string> = { ...currentFiles };

  for (const entry of proposal.entries) {
    if (allow && !allow.has(entry.path)) continue;
    if (entry.status === 'deleted') {
      delete next[entry.path];
    } else {
      next[entry.path] = entry.after;
    }
  }

  return next;
}
