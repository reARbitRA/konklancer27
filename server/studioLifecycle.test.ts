import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyPatchProposal,
  buildPatchProposal,
  computeLineDiff,
} from '../src/utils/studioDiff';
import {
  MAX_CHECKPOINTS_PER_PROJECT,
  STUDIO_PROJECTS_STORAGE_KEY,
  createCheckpoint,
  createProjectFromBrief,
  createProjectFromJob,
  deleteCheckpoint,
  deleteStudioProject,
  findProjectByJobId,
  listStudioProjects,
  restoreCheckpoint,
  studioProjectToJob,
} from '../src/services/studioProjectStore';
import { safeRemoveItem } from '../src/utils/safeStorage';
import type { FreelanceJob } from '../src/types';

function makeJob(overrides: Partial<FreelanceJob> = {}): FreelanceJob {
  return {
    id: 'job-studio-1',
    platform: 'Ponisha',
    platformKey: 'ponisha',
    title: 'داشبورد مدیریت سفارش',
    clientName: 'Client',
    clientRating: 5,
    clientReviews: 2,
    budget: 5000000,
    budgetFormatted: '۵٬۰۰۰٬۰۰۰ تومان',
    deadline: '۵ روز',
    postedTime: 'همین الان',
    category: 'توسعه وب',
    categoryKey: 'dev',
    tags: ['react'],
    description: 'ساخت داشبورد مدیریت سفارش با نمودار فروش',
    proposalsCount: 3,
    avgBid: 4500000,
    status: 'new',
    generatedFiles: { 'src/app.ts': 'export const v = 1;\n' },
    solutionCode: { 'src/app.ts': 'export const v = 1;\n' },
    ...overrides,
  };
}

test('computeLineDiff: detects additions, removals, and leaves unchanged files empty', () => {
  const unchanged = computeLineDiff('a\nb\nc', 'a\nb\nc');
  assert.equal(unchanged.lines.length, 0);
  assert.equal(unchanged.additions, 0);
  assert.equal(unchanged.deletions, 0);

  const changed = computeLineDiff('line1\nold\nline3', 'line1\nnew1\nnew2\nline3');
  assert.equal(changed.additions, 2);
  assert.equal(changed.deletions, 1);
  assert.ok(changed.lines.some((l) => l.type === 'remove' && l.text === 'old'));
  assert.ok(changed.lines.some((l) => l.type === 'add' && l.text === 'new1'));
  assert.ok(changed.lines.some((l) => l.type === 'add' && l.text === 'new2'));
});

test('buildPatchProposal: enforces allowedPaths scope, rejects traversal and empty content', () => {
  const current = {
    'src/a.ts': 'export const a = 1;\n',
    'src/b.ts': 'export const b = 2;\n',
  };
  const proposed = {
    'src/a.ts': 'export const a = 10;\n',
    'src/b.ts': 'export const b = 999;\n', // out of scope
    '../evil.ts': 'bad',
    'src/empty.ts': '   \n',
  };

  const proposal = buildPatchProposal(current, proposed, {
    source: 'scoped_edit',
    label: 'Scoped test',
    summary: 'Only src/a.ts allowed',
    allowedPaths: ['src/a.ts'],
  });

  assert.deepEqual(
    proposal.entries.map((e) => e.path),
    ['src/a.ts'],
  );
  assert.equal(proposal.totalAdditions, 1);
  assert.equal(proposal.totalDeletions, 1);
  assert.equal(proposal.rejected.length, 3);
  assert.ok(proposal.rejected.some((r) => r.path === 'src/b.ts'));
  assert.ok(proposal.rejected.some((r) => r.path === '../evil.ts'));
});

test('applyPatchProposal: applies only approved subset and never mutates original files', () => {
  const current = {
    'a.ts': 'const a = 1;',
    'b.ts': 'const b = 1;',
  };
  const proposal = buildPatchProposal(
    current,
    {
      'a.ts': 'const a = 2;',
      'b.ts': 'const b = 2;',
      'c.ts': 'const c = 3;',
    },
    { source: 'project' as any, label: 'Multi', summary: '3 files' },
  );

  const next = applyPatchProposal(current, proposal, ['a.ts', 'c.ts']);
  assert.equal(current['a.ts'], 'const a = 1;');
  assert.equal(next['a.ts'], 'const a = 2;');
  assert.equal(next['b.ts'], 'const b = 1;');
  assert.equal(next['c.ts'], 'const c = 3;');
});

test('studioProjectStore: creates brief/job projects, saves checkpoints, and restores reversibly', () => {
  safeRemoveItem(STUDIO_PROJECTS_STORAGE_KEY);

  const standalone = createProjectFromBrief({
    title: 'ابزار گزارش‌گیری',
    brief: 'تولید گزارش اکسل',
    blueprintMode: 'data_excel_financial',
  });
  assert.equal(listStudioProjects().length, 1);
  assert.equal(studioProjectToJob(standalone).platform, 'Build Studio');

  const linked = createProjectFromJob(makeJob());
  assert.equal(findProjectByJobId('job-studio-1')?.id, linked.id);

  // Save manual checkpoint v1
  const cp1 = createCheckpoint(linked, {
    label: 'v1',
    reason: 'manual',
    files: { 'src/app.ts': 'export const v = 1;\n' },
  });
  assert.ok(cp1.checkpoint);

  // Duplicate auto checkpoint with identical files is skipped
  const dup = createCheckpoint(cp1.project, {
    label: 'dup',
    reason: 'pre_patch',
    files: { 'src/app.ts': 'export const v = 1;\n' },
  });
  assert.equal(dup.checkpoint, null);

  // Modify project files, then restore v1 -> pre_restore backup should be created automatically
  const modifiedProj = {
    ...cp1.project,
    files: { 'src/app.ts': 'export const v = 2;\n' },
  };
  const restored = restoreCheckpoint(modifiedProj, cp1.checkpoint!.id);
  assert.ok(restored);
  assert.equal(restored!.restoredFiles['src/app.ts'], 'export const v = 1;\n');
  assert.ok(restored!.project.checkpoints.some((c) => c.reason === 'pre_restore'));
  assert.equal(restored!.project.checkpoints[0].files['src/app.ts'], 'export const v = 2;\n');

  // Delete checkpoint and cleanup
  const afterDelCp = deleteCheckpoint(restored!.project, cp1.checkpoint!.id);
  assert.ok(!afterDelCp.checkpoints.some((c) => c.id === cp1.checkpoint!.id));

  // Verify cap on checkpoints per project
  let capped = afterDelCp;
  for (let i = 0; i < MAX_CHECKPOINTS_PER_PROJECT + 4; i += 1) {
    capped = createCheckpoint(capped, {
      label: `snap-${i}`,
      reason: 'manual',
      files: { 'src/app.ts': `export const v = ${i};\n` },
    }).project;
  }
  assert.equal(capped.checkpoints.length, MAX_CHECKPOINTS_PER_PROJECT);

  deleteStudioProject(standalone.id);
  deleteStudioProject(linked.id);
  assert.equal(listStudioProjects().length, 0);
});

test('security hardening checks: relay fails closed and Android signing has no hardcoded password', () => {
  const root = path.join(import.meta.dirname, '..');

  const relaySrc = fs.readFileSync(path.join(root, 'supabase/functions/konklancer-relay/index.ts'), 'utf8');
  assert.ok(relaySrc.includes('RELAY_AUTH_REQUIRED'), 'Supabase relay must fail closed with RELAY_AUTH_REQUIRED');
  const serveBody = relaySrc.slice(relaySrc.indexOf('Deno.serve('));
  const authIdx = serveBody.indexOf('isAuthorizedRelayCaller(req)');
  const injectIdx = serveBody.indexOf('injectServerKeys(targetUrl');
  assert.ok(authIdx > 0 && injectIdx > authIdx, 'auth gate must execute before injectServerKeys');

  const gradleSrc = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(!gradleSrc.includes('konklancer2026'), 'build.gradle must not contain hardcoded signing password');

  const wfSrc = fs.readFileSync(path.join(root, '.github/workflows/android-apk.yml'), 'utf8');
  assert.ok(!wfSrc.includes('konklancer2026'), 'android-apk.yml must not contain hardcoded signing password');
  assert.ok(wfSrc.includes('contents: read'), 'workflow-level permissions should be read-only');
});

test('preview HTML assembler source injects isolated error bridge script', () => {
  const root = path.join(import.meta.dirname, '..');
  const runnerSrc = fs.readFileSync(path.join(root, 'src/components/workspace/StudioRunnerPanel.tsx'), 'utf8');
  assert.ok(runnerSrc.includes('PREVIEW_ERROR_BRIDGE_SCRIPT'));
  assert.ok(runnerSrc.includes('sandbox="allow-scripts"'));
  assert.ok(!runnerSrc.includes('allow-same-origin'), 'preview iframe must not allow-same-origin');
});
