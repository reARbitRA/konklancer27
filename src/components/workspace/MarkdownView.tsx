import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { highlight } from './highlight';
import { languageOf } from './fileTree';

const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|\[[^\]\n]+\]\([^)\n]+\))/g;

/**
 * Allows only safe link targets (`https:`, `http:`, `mailto:`, `#anchor`, single-slash relative paths).
 * Rejects `javascript:`, `data:`, `vbscript:`, protocol-relative `//...`, and malformed URLs.
 */
export function sanitizeMarkdownHref(rawUrl: string | undefined): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (trimmed.startsWith('//')) return null;
  if (trimmed.startsWith('#') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(INLINE.source, 'g');
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${match.index}-${token.slice(0, 8)}`;
    if (token.startsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-indigo-600 dark:text-indigo-300"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(
        <strong key={key} className="font-bold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      const safeHref = sanitizeMarkdownHref(linkMatch?.[2]);
      if (safeHref) {
        nodes.push(
          <a
            key={key}
            href={safeHref}
            target={safeHref.startsWith('#') ? undefined : '_blank'}
            rel={safeHref.startsWith('#') ? undefined : 'noopener noreferrer'}
            className="font-medium text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:text-indigo-500"
          >
            {linkMatch?.[1] ?? token}
          </a>,
        );
      } else {
        nodes.push(
          <span key={key} className="text-[var(--text-secondary)]" title="لینک ناامن مسدود شد">
            {linkMatch?.[1] ?? token}
          </span>,
        );
      }
    } else {
      nodes.push(
        <em key={key} className="text-[var(--text-secondary)]">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

const CodeBlock: React.FC<{ code: string; language?: string }> = ({ code, language }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group my-3 overflow-hidden rounded-xl border border-[var(--border-hairline)] shadow-xs">
      <div
        className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[#161b22] px-3 py-1.5"
        dir="ltr"
      >
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          }}
          className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10.5px] font-medium text-slate-200 hover:bg-slate-700 transition-colors"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          {copied ? 'کپی شد' : 'کپی'}
        </button>
      </div>
      <pre className="code-surface overflow-x-auto p-3.5" dir="ltr">
        <code dangerouslySetInnerHTML={{ __html: highlight(code, languageOf(`x.${language || 'txt'}`)) }} />
      </pre>
    </div>
  );
};

interface MarkdownViewProps {
  content: string;
  emptyHint?: string;
}

export const MarkdownView: React.FC<MarkdownViewProps> = ({ content, emptyHint }) => {
  const blocks = useMemo(() => {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const nodes: React.ReactNode[] = [];
    let index = 0;
    let key = 0;

    while (index < lines.length) {
      const line = lines[index];

      if (/^```/.test(line.trim())) {
        const language = line.trim().replace(/^```/, '').trim();
        const buffer: string[] = [];
        index += 1;
        while (index < lines.length && !/^```/.test(lines[index].trim())) {
          buffer.push(lines[index]);
          index += 1;
        }
        index += 1;
        nodes.push(<CodeBlock key={`code-${key++}`} code={buffer.join('\n')} language={language} />);
        continue;
      }

      if (!line.trim()) {
        index += 1;
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        const level = heading[1].length;
        const text = heading[2];
        const sizes: Record<number, string> = {
          1: 'mt-2 mb-3 text-[20px] font-bold tracking-tight text-[var(--text-primary)]',
          2: 'mt-5 mb-2.5 text-[16px] font-bold text-[var(--text-primary)] border-b border-[var(--border-hairline)] pb-2',
          3: 'mt-4 mb-2 text-[14px] font-bold text-indigo-600 dark:text-indigo-400',
          4: 'mt-3 mb-1.5 text-[13px] font-semibold text-[var(--text-primary)]',
          5: 'mt-3 mb-1 text-xs font-semibold text-[var(--text-secondary)]',
          6: 'mt-2 mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]',
        };
        nodes.push(
          React.createElement(
            `h${Math.min(6, level)}`,
            { key: `h-${key++}`, className: sizes[level] ?? sizes[4] },
            renderInline(text),
          ),
        );
        index += 1;
        continue;
      }

      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {
        nodes.push(<hr key={`hr-${key++}`} className="my-4 border-t border-[var(--border-hairline)]" />);
        index += 1;
        continue;
      }

      if (/^>\s?/.test(line)) {
        const buffer: string[] = [];
        while (index < lines.length && /^>\s?/.test(lines[index])) {
          buffer.push(lines[index].replace(/^>\s?/, ''));
          index += 1;
        }
        nodes.push(
          <blockquote
            key={`quote-${key++}`}
            className="my-3 rounded-lg border-s-4 border-indigo-500 bg-[var(--surface-subtle)] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]"
          >
            {renderInline(buffer.join(' '))}
          </blockquote>,
        );
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
        const ordered = /^\s*\d+\.\s+/.test(line);
        const items: string[] = [];
        while (index < lines.length && (/^\s*[-*+]\s+/.test(lines[index]) || /^\s*\d+\.\s+/.test(lines[index]))) {
          items.push(lines[index].replace(/^\s*(?:[-*+]|\d+\.)\s+/, ''));
          index += 1;
        }
        nodes.push(
          React.createElement(
            ordered ? 'ol' : 'ul',
            {
              key: `list-${key++}`,
              className: `my-2 space-y-1.5 ps-5 text-[12.5px] leading-relaxed text-[var(--text-primary)] ${
                ordered ? 'list-decimal' : 'list-disc'
              } marker:text-indigo-500`,
            },
            items.map((item, itemIndex) => {
              const checkbox = item.match(/^\[( |x|X)\]\s+(.*)$/);
              if (checkbox) {
                return (
                  <li key={itemIndex} className="list-none ps-0">
                    <span className="flex items-start gap-2">
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checkbox[1].toLowerCase() === 'x'
                            ? 'bg-emerald-500 border-emerald-600 text-white'
                            : 'bg-[var(--surface-card)] border-[var(--border-strong)]'
                        }`}
                      >
                        {checkbox[1].toLowerCase() === 'x' ? <Check className="h-2.5 w-2.5" /> : null}
                      </span>
                      <span>{renderInline(checkbox[2])}</span>
                    </span>
                  </li>
                );
              }
              return <li key={itemIndex}>{renderInline(item)}</li>;
            }),
          ),
        );
        continue;
      }

      const paragraph: string[] = [];
      while (
        index < lines.length &&
        lines[index].trim() &&
        !/^(#{1,6}\s|```|>\s?|\s*[-*+]\s+|\s*\d+\.\s+|\s*(---|\*\*\*|___)\s*$)/.test(lines[index])
      ) {
        paragraph.push(lines[index]);
        index += 1;
      }
      nodes.push(
        <p key={`p-${key++}`} className="my-2 text-[12.5px] leading-7 text-[var(--text-secondary)]">
          {renderInline(paragraph.join(' '))}
        </p>,
      );
    }
    return nodes;
  }, [content]);

  if (!content.trim()) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-xs text-[var(--text-muted)]">
        {emptyHint ?? 'محتوایی برای نمایش وجود ندارد.'}
      </div>
    );
  }

  return <div className="mx-auto w-full max-w-[820px] px-6 py-5">{blocks}</div>;
};
