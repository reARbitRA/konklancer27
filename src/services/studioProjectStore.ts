import { ArchitecturePlan, DeliverableBlueprintMode, FreelanceJob } from '../types';
import { safeGetJSON, safeSetJSON } from '../utils/safeStorage';

export const STUDIO_PROJECTS_STORAGE_KEY = 'konklancer_studio_projects_v1';
export const MAX_CHECKPOINTS_PER_PROJECT = 15;
export const MAX_STUDIO_PROJECTS = 40;

export type CheckpointReason =
  | 'manual'
  | 'pre_generate'
  | 'pre_patch'
  | 'pre_audit'
  | 'pre_restore';

export const CHECKPOINT_REASON_LABELS: Record<CheckpointReason, string> = {
  manual: 'ذخیره دستی',
  pre_generate: 'قبل از تولید مجدد',
  pre_patch: 'قبل از اعمال پچ',
  pre_audit: 'قبل از ممیزی',
  pre_restore: 'قبل از بازگردانی',
};

export interface StudioCheckpoint {
  id: string;
  label: string;
  reason: CheckpointReason;
  createdAt: string;
  fileCount: number;
  files: Record<string, string>;
}

export interface StudioProjectRecord {
  id: string;
  title: string;
  brief: string;
  linkedJobId?: string;
  blueprintMode: DeliverableBlueprintMode;
  architecturePlan?: ArchitecturePlan;
  files: Record<string, string>;
  activeFile?: string;
  createdAt: string;
  updatedAt: string;
  checkpoints: StudioCheckpoint[];
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function areFileMapsEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    if (keysA[i] !== keysB[i]) return false;
    if (a[keysA[i]] !== b[keysB[i]]) return false;
  }
  return true;
}

export function listStudioProjects(): StudioProjectRecord[] {
  const raw = safeGetJSON<unknown>(STUDIO_PROJECTS_STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is StudioProjectRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as StudioProjectRecord).id === 'string' &&
        typeof (item as StudioProjectRecord).title === 'string' &&
        typeof (item as StudioProjectRecord).files === 'object' &&
        (item as StudioProjectRecord).files !== null,
    )
    .map((item) => ({
      ...item,
      checkpoints: Array.isArray(item.checkpoints) ? item.checkpoints : [],
    }))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

function persistProjects(projects: StudioProjectRecord[]): boolean {
  const trimmed = projects
    .slice()
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, MAX_STUDIO_PROJECTS)
    .map((p) => ({
      ...p,
      checkpoints: p.checkpoints.slice(0, MAX_CHECKPOINTS_PER_PROJECT),
    }));

  if (safeSetJSON(STUDIO_PROJECTS_STORAGE_KEY, trimmed)) {
    return true;
  }

  // Graceful quota fallback: prune oldest checkpoints across projects until persistence succeeds.
  const compacted = trimmed.map((p) => ({ ...p, checkpoints: p.checkpoints.slice(0, 5) }));
  if (safeSetJSON(STUDIO_PROJECTS_STORAGE_KEY, compacted)) return true;

  const minimal = trimmed.map((p) => ({ ...p, checkpoints: p.checkpoints.slice(0, 1) }));
  return safeSetJSON(STUDIO_PROJECTS_STORAGE_KEY, minimal);
}

export function getStudioProject(id: string): StudioProjectRecord | null {
  return listStudioProjects().find((p) => p.id === id) || null;
}

export function findProjectByJobId(jobId: string): StudioProjectRecord | null {
  return listStudioProjects().find((p) => p.linkedJobId === jobId) || null;
}

export function upsertStudioProject(project: StudioProjectRecord): StudioProjectRecord[] {
  const now = new Date().toISOString();
  const nextRecord: StudioProjectRecord = {
    ...project,
    updatedAt: now,
    checkpoints: (project.checkpoints || []).slice(0, MAX_CHECKPOINTS_PER_PROJECT),
  };
  const existing = listStudioProjects().filter((p) => p.id !== nextRecord.id);
  const nextList = [nextRecord, ...existing];
  persistProjects(nextList);
  return nextList;
}

export function deleteStudioProject(id: string): StudioProjectRecord[] {
  const nextList = listStudioProjects().filter((p) => p.id !== id);
  persistProjects(nextList);
  return nextList;
}

export function createProjectFromJob(
  job: FreelanceJob,
  mode: DeliverableBlueprintMode = 'software_mvp',
): StudioProjectRecord {
  const existing = findProjectByJobId(job.id);
  if (existing) return existing;
  const now = new Date().toISOString();
  const files = { ...(job.solutionCode || job.generatedFiles || {}) };
  const record: StudioProjectRecord = {
    id: `proj-job-${job.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || makeId('p')}`,
    title: job.title,
    brief: job.description || '',
    linkedJobId: job.id,
    blueprintMode: job.blueprintMode && job.blueprintMode !== 'auto' ? job.blueprintMode : mode,
    architecturePlan: job.architecturePlan,
    files,
    activeFile: Object.keys(files).sort()[0],
    createdAt: now,
    updatedAt: now,
    checkpoints: [],
  };
  upsertStudioProject(record);
  return record;
}

export function createProjectFromBrief(params: {
  title: string;
  brief: string;
  blueprintMode?: DeliverableBlueprintMode;
  linkedJobId?: string;
}): StudioProjectRecord {
  const now = new Date().toISOString();
  const record: StudioProjectRecord = {
    id: makeId('studio'),
    title: params.title.trim() || 'پروژه بدون عنوان',
    brief: params.brief.trim(),
    linkedJobId: params.linkedJobId,
    blueprintMode: params.blueprintMode || 'software_mvp',
    files: {},
    createdAt: now,
    updatedAt: now,
    checkpoints: [],
  };
  upsertStudioProject(record);
  return record;
}

/**
 * Converts a standalone Studio project record into a minimal FreelanceJob shape
 * so the existing ArchitecturePlanner, DeliveryEngine, ARBITER, and Runner work
 * identically for both linked freelance jobs and standalone briefs.
 */
export function studioProjectToJob(project: StudioProjectRecord): FreelanceJob {
  return {
    id: project.linkedJobId || project.id,
    platform: 'Build Studio',
    platformKey: 'global',
    title: project.title,
    clientName: 'پروژه شخصی',
    clientRating: 5,
    clientReviews: 0,
    budget: 0,
    budgetFormatted: 'پروژه مستقل استودیو',
    deadline: 'نامشخص',
    postedTime: project.createdAt,
    category: 'توسعه نرم‌افزار',
    categoryKey: 'dev',
    tags: ['studio-project'],
    description: project.brief,
    proposalsCount: 0,
    avgBid: 0,
    status: Object.keys(project.files).length > 0 ? 'in_progress' : 'new',
    isManual: true,
    pinned: true,
    blueprintMode: project.blueprintMode,
    architecturePlan: project.architecturePlan,
    architecturePlanStatus: project.architecturePlan?.status,
    generatedFiles: { ...project.files },
    solutionCode: { ...project.files },
  };
}

/**
 * Creates a checkpoint snapshot on a project record. Skips creating a duplicate
 * if the most recent checkpoint has identical files (unless reason is 'manual').
 */
export function createCheckpoint(
  project: StudioProjectRecord,
  options: { label?: string; reason: CheckpointReason; files?: Record<string, string> },
): { project: StudioProjectRecord; checkpoint: StudioCheckpoint | null } {
  const snapshotFiles = { ...(options.files ?? project.files) };
  const fileCount = Object.keys(snapshotFiles).length;
  if (fileCount === 0) {
    return { project, checkpoint: null };
  }

  const latest = project.checkpoints[0];
  if (options.reason !== 'manual' && latest && areFileMapsEqual(latest.files, snapshotFiles)) {
    return { project, checkpoint: null };
  }

  const checkpoint: StudioCheckpoint = {
    id: makeId('cp'),
    label: options.label?.trim() || CHECKPOINT_REASON_LABELS[options.reason],
    reason: options.reason,
    createdAt: new Date().toISOString(),
    fileCount,
    files: snapshotFiles,
  };

  const updated: StudioProjectRecord = {
    ...project,
    checkpoints: [checkpoint, ...project.checkpoints].slice(0, MAX_CHECKPOINTS_PER_PROJECT),
    updatedAt: new Date().toISOString(),
  };
  upsertStudioProject(updated);
  return { project: updated, checkpoint };
}

export function deleteCheckpoint(project: StudioProjectRecord, checkpointId: string): StudioProjectRecord {
  const updated: StudioProjectRecord = {
    ...project,
    checkpoints: project.checkpoints.filter((cp) => cp.id !== checkpointId),
    updatedAt: new Date().toISOString(),
  };
  upsertStudioProject(updated);
  return updated;
}

/**
 * Restores a checkpoint safely by first saving a `pre_restore` checkpoint of the
 * current files so the restore itself is always reversible.
 */
export function restoreCheckpoint(
  project: StudioProjectRecord,
  checkpointId: string,
): { project: StudioProjectRecord; restoredFiles: Record<string, string> } | null {
  const target = project.checkpoints.find((cp) => cp.id === checkpointId);
  if (!target) return null;

  let working = project;
  if (Object.keys(project.files).length > 0 && !areFileMapsEqual(project.files, target.files)) {
    working = createCheckpoint(project, {
      label: `پشتیبان خودکار قبل از بازگردانی به «${target.label}»`,
      reason: 'pre_restore',
    }).project;
  }

  const restoredFiles = { ...target.files };
  const nextActive =
    working.activeFile && restoredFiles[working.activeFile] !== undefined
      ? working.activeFile
      : Object.keys(restoredFiles).sort()[0];

  const updated: StudioProjectRecord = {
    ...working,
    files: restoredFiles,
    activeFile: nextActive,
    updatedAt: new Date().toISOString(),
  };
  upsertStudioProject(updated);
  return { project: updated, restoredFiles };
}
