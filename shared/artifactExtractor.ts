/**
 * Shared reasoning-tag cleanup, loose JSON parser, and multi-file artifact extractor
 * used identically by both the backend server and the frontend delivery/arbiter engines.
 */

export function stripReasoningBlocks(raw: string): string {
  if (!raw) return '';
  let cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .trim();

  // If a reasoning model truncated mid-<think> before emitting </think>, strip trailing unclosed block
  // only when there is still content outside it.
  if (/<think(?:ing)?>/i.test(cleaned)) {
    const withoutUnclosed = cleaned.replace(/<think(?:ing)?>[\s\S]*$/gi, '').trim();
    if (withoutUnclosed) {
      cleaned = withoutUnclosed;
    }
  }

  return cleaned || raw.trim();
}

export function extractBalancedJsonBlock(text: string): string | null {
  const startObj = text.indexOf('{');
  const startArr = text.indexOf('[');
  const start =
    startObj === -1 ? startArr : startArr === -1 ? startObj : Math.min(startObj, startArr);
  if (start === -1) return null;

  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (esc) {
      esc = false;
      continue;
    }
    if (ch === '\\') {
      esc = true;
      continue;
    }
    if (ch === '"') {
      inStr = !inStr;
      continue;
    }
    if (inStr) continue;
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) {
      return text.slice(start, i + 1);
    }
  }
  return null;
}

export function parseJsonLooseShared<T = any>(raw: string): T | null {
  if (!raw || typeof raw !== 'string') return null;
  const noThink = stripReasoningBlocks(raw);
  const unfenced = noThink
    .replace(/^```(?:json)?[ \t]*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();

  const rawUnfenced = raw
    .trim()
    .replace(/^```(?:json)?[ \t]*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();

  const candidates = [
    unfenced,
    extractBalancedJsonBlock(unfenced),
    extractBalancedJsonBlock(noThink),
    rawUnfenced,
    extractBalancedJsonBlock(raw),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Extracts multi-file packages from:
 * 1. `### FILE: path/to/file.ext` or `<artifact file="...">`
 * 2. ```` ```lang:path/to/file.ext ```` or ```` ```lang file="path/to/file.ext" ````
 * 3. JSON fallback `{ "files": { "path": "content" } }`
 */
export function extractArtifactOrJsonFilesShared(rawText: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!rawText || !rawText.trim()) return result;

  const cleanText = stripReasoningBlocks(rawText);

  // Note: JS RegExp does NOT support \Z; use (?![\s\S]) for true end-of-string anchor.
  const filePattern = `(?:[a-zA-Z0-9_\\-./]*[a-zA-Z0-9_]+\\.[a-zA-Z0-9_]+|(?:[a-zA-Z0-9_\\-./]*\\/)?(?:\\.[a-zA-Z0-9_.]+|Dockerfile|Makefile|Procfile|LICENSE|README))`;
  const artifactRegex = new RegExp(
    `(?:###?\\s*(?:FILE|File|فایل):\\s*[\`'"]?(${filePattern})[\`'"]?|<artifact[^>]*?(?:file|identifier)=["'](${filePattern})["'][^>]*?>)\\s*(?:\`\`\`[a-zA-Z0-9_.-]*[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n?\`\`\`|([\\s\\S]*?)(?=###?\\s*(?:FILE|File|فایل):|<artifact|(?![\\s\\S])))`,
    'gi',
  );

  let match: RegExpExecArray | null;
  while ((match = artifactRegex.exec(cleanText)) !== null) {
    const fileName = (match[1] || match[2] || '').trim();
    let content = match[3] !== undefined ? match[3] : match[4] || '';
    content = content.replace(/<\/artifact>\s*$/i, '').trim();
    if (fileName && content) {
      result[fileName] = content;
    }
  }

  if (Object.keys(result).length === 0) {
    const fenceRegex = new RegExp(
      `\`\`\`[a-zA-Z0-9_.-]*[:\\s]+(?:file=)?["']?(${filePattern})["']?[ \\t]*\\r?\\n([\\s\\S]*?)\\r?\\n?\`\`\``,
      'gi',
    );
    while ((match = fenceRegex.exec(cleanText)) !== null) {
      const fileName = match[1].trim();
      const content = match[2].trim();
      if (fileName && content) {
        result[fileName] = content;
      }
    }
  }

  if (Object.keys(result).length === 0) {
    const parsed = parseJsonLooseShared<{ files?: Record<string, string> }>(cleanText);
    if (parsed?.files && typeof parsed.files === 'object') {
      for (const [k, v] of Object.entries(parsed.files)) {
        if (k && typeof v === 'string' && v.trim()) {
          result[k.trim()] = v;
        }
      }
    }
  }

  return result;
}

/**
 * Cleans refined single-file output from LLMs (removes reasoning tags and outer ```lang fences for code files).
 */
export function unwrapRefinedFileContent(raw: string, fileName: string): string {
  const cleaned = stripReasoningBlocks(raw);
  const lower = (fileName || '').toLowerCase();
  const isMarkdown = lower.endsWith('.md') || lower.endsWith('.markdown');
  if (isMarkdown) {
    const mdFence = cleaned.match(/^```(?:markdown|md)[ \t]*\r?\n([\s\S]*?)\r?\n?```$/i);
    return mdFence ? mdFence[1].trim() : cleaned;
  }

  const singleFence = cleaned.match(/^```[a-zA-Z0-9_.-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/);
  if (singleFence) {
    return singleFence[1].trim();
  }

  // Also check if `### FILE: ...` header was emitted for this single file
  const extracted = extractArtifactOrJsonFilesShared(cleaned);
  const keys = Object.keys(extracted);
  if (keys.length === 1) {
    return extracted[keys[0]];
  }
  if (extracted[fileName]) {
    return extracted[fileName];
  }

  return cleaned;
}
