/**
 * UI design-system guard.
 *
 * The app was fundamentally redesigned from the noisy neo-brutalist layout to a
 * modern, refined Architectural Precision workspace with hairline borders,
 * soft elevation, fluid rounded panels, and dark-mode integration.
 *
 * This guard ensures that deprecated harsh brutalist artifacts (#FFDE03 neon blocks,
 * 3px hard black borders, 8px hard offset drop-shadows) do not regress into components,
 * and validates that modern tokens and shared shells are consistently maintained.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.join(import.meta.dirname, '..', 'src');
const IGNORED_DIRS = new Set(['node_modules']);
const IGNORED_FILES = new Set([
  'index.css', // defines the tokens themselves
]);

/** Deprecated harsh brutalist tokens that are banned in the modern UI. */
const BANNED_BRUTALIST_TOKENS = [
  /#FFDE03/i,
  /border-\[3px\]\s+border-\[#0a0a0a\]/,
  /shadow-\[8px_8px_0px_0px_#000\]/,
  /border-3\b/,
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      out.push(...walk(path.join(dir, entry.name)));
      continue;
    }
    if (!/\.(tsx?|jsx?)$/.test(entry.name)) continue;
    if (IGNORED_FILES.has(entry.name)) continue;
    out.push(path.join(dir, entry.name));
  }
  return out;
}

const files = walk(SRC);

test('design guard: every source file is scanned', () => {
  assert.ok(files.length > 10, `expected to scan the app sources, found ${files.length}`);
});

test('no deprecated harsh brutalist tokens remain in any component', () => {
  const offenders: string[] = [];
  for (const file of files) {
    const rel = path.relative(SRC, file);
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      for (const pattern of BANNED_BRUTALIST_TOKENS) {
        const match = line.match(pattern);
        if (match) offenders.push(`${rel}:${i + 1} → ${match[0]}`);
      }
    });
  }
  assert.deepEqual(offenders, [], `Banned brutalist tokens found:\n${offenders.join('\n')}`);
});

test('modern theme tokens and utilities are defined in index.css', () => {
  const css = fs.readFileSync(path.join(SRC, 'index.css'), 'utf8');
  assert.ok(css.includes('@custom-variant dark'), 'index.css must define @custom-variant dark for Tailwind v4');
  assert.ok(css.includes('--surface-card'), 'index.css must define --surface-card variable');
  assert.ok(css.includes('--border-hairline'), 'index.css must define --border-hairline variable');
  assert.ok(css.includes('.kl-card'), 'index.css must define .kl-card utility');
  assert.ok(css.includes('.kl-panel'), 'index.css must define .kl-panel utility');
});

test('every mounted dialog uses the shared modal shell', () => {
  const modals = ['AIEvaluatorModal.tsx', 'ProposalStudioModal.tsx', 'SettingsModal.tsx', 'GitHubDispatcher.tsx'];
  for (const name of modals) {
    const file = path.join(SRC, 'components', name);
    const src = fs.readFileSync(file, 'utf8');
    const hasModal = /BrutalModal|kl-panel/.test(src);
    assert.ok(hasModal, `${name} does not use the modal shell`);
  }
});

test('the retired legacy Header component is gone', () => {
  const header = path.join(SRC, 'components', 'Header.tsx');
  const src = fs.readFileSync(header, 'utf8');
  assert.ok(!/export const Header/.test(src), 'legacy Header component must not come back');
  assert.ok(/export type AppTab/.test(src), 'Header.tsx must keep exporting the AppTab type');
});
