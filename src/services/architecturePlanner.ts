import {
  ArchitectureAssumption,
  ArchitectureDecision,
  ArchitectureKeyInterface,
  ArchitectureModuleBoundary,
  ArchitectureNonFunctionalRequirement,
  ArchitectureOption,
  ArchitecturePlan,
  ArchitectureQuestion,
  ArchitectureRequirement,
  ArchitectureRisk,
  ArchitectureRoadmapStage,
  ArchitectureTechChoice,
  FreelanceJob,
} from '../types';
import { ActiveCustomLLM } from '../utils/customLLMClient';
import { callBrowserLLM, parseJsonLooseClient } from './browserLLM';

export type ArchitecturePlannerErrorCode =
  | 'INVALID_JSON'
  | 'MALFORMED_PLAN_OUTPUT'
  | 'INSUFFICIENT_OPTIONS'
  | 'PLAN_NOT_APPROVED'
  | 'CANCELLED'
  | 'PROVIDER_ERROR';

export class ArchitecturePlannerError extends Error {
  readonly code: ArchitecturePlannerErrorCode;
  readonly details?: string[];

  constructor(code: ArchitecturePlannerErrorCode, message: string, details?: string[]) {
    super(message);
    this.name = 'ArchitecturePlannerError';
    this.code = code;
    this.details = details;
  }
}

export const ARCHITECTURE_PLAN_SCHEMA_VERSION = 1;

function asNonEmptyString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function normalizePriority(val: unknown): 'must' | 'should' | 'could' {
  const s = asNonEmptyString(val).toLowerCase();
  if (s === 'should' || s === 'could') return s;
  return 'must';
}

function normalizeSeverity(val: unknown): 'low' | 'medium' | 'high' {
  const s = asNonEmptyString(val).toLowerCase();
  if (s === 'low' || s === 'high') return s;
  return 'medium';
}

function normalizeSensitivity(val: unknown): 'public' | 'internal' | 'sensitive' | 'unknown' {
  const s = asNonEmptyString(val).toLowerCase();
  if (s === 'public' || s === 'internal' || s === 'sensitive') return s;
  return 'unknown';
}

function normalizeInterfaceKind(val: unknown): ArchitectureKeyInterface['kind'] {
  const s = asNonEmptyString(val).toLowerCase();
  if (s === 'api' || s === 'type' || s === 'event' || s === 'cli' || s === 'ui') return s;
  return 'other';
}

function normalizeTechChoices(raw: unknown): ArchitectureTechChoice[] {
  if (!Array.isArray(raw)) return [];
  const out: ArchitectureTechChoice[] = [];
  raw.forEach((item) => {
    if (!isPlainObject(item)) return;
    const layer = asNonEmptyString(item.layer);
    const choice = asNonEmptyString(item.choice);
    const purpose = asNonEmptyString(item.purpose);
    const rationale = asNonEmptyString(item.rationale);
    if (!choice || (!purpose && !rationale)) return;
    out.push({
      layer: layer || 'component',
      choice,
      purpose: purpose || rationale,
      rationale: rationale || purpose,
      alternatives: asStringArray(item.alternatives),
      tradeoffs: asNonEmptyString(item.tradeoffs) || 'نامشخص',
      versionConfidence: asNonEmptyString(item.versionConfidence) || 'نسخه دقیق باید در محیط هدف بررسی شود',
    });
  });
  return out;
}

function normalizeOption(raw: unknown, idx: number): ArchitectureOption | null {
  if (!isPlainObject(raw)) return null;
  const title = asNonEmptyString(raw.title);
  const summary = asNonEmptyString(raw.summary);
  if (!title || !summary) return null;

  const evalObj = isPlainObject(raw.evaluation) ? raw.evaluation : {};
  const evaluation = {
    fit: asNonEmptyString(evalObj.fit) || 'نامشخص',
    implementationEffort: asNonEmptyString(evalObj.implementationEffort) || 'نامشخص',
    maintainability: asNonEmptyString(evalObj.maintainability) || 'نامشخص',
    operationalBurden: asNonEmptyString(evalObj.operationalBurden) || 'نامشخص',
    security: asNonEmptyString(evalObj.security) || 'نامشخص',
    cost: asNonEmptyString(evalObj.cost) || 'نامشخص',
    migrationRisk: asNonEmptyString(evalObj.migrationRisk) || 'نامشخص',
  };

  const techStack = normalizeTechChoices(raw.techStack);
  if (techStack.length === 0) return null;

  return {
    id: asNonEmptyString(raw.id) || `option-${idx + 1}`,
    title,
    summary,
    evaluation,
    pros: asStringArray(raw.pros),
    cons: asStringArray(raw.cons),
    techStack,
  };
}

/**
 * Validates and normalizes raw LLM or persisted JSON into a strict ArchitecturePlan contract.
 * Fails loudly on malformed JSON objects, missing requirements/understanding, insufficient options
 * for non-trivial projects, or missing roadmap stages.
 */
export function validateAndNormalizeArchitecturePlan(
  raw: unknown,
  meta?: {
    modelUsed?: string;
    providerUsed?: string;
    generatedAt?: string;
    existingStatus?: ArchitecturePlan['status'];
    existingApprovedAt?: string;
    editedByOwner?: boolean;
  },
): ArchitecturePlan {
  if (!isPlainObject(raw)) {
    throw new ArchitecturePlannerError(
      'MALFORMED_PLAN_OUTPUT',
      'خروجی طرح معماری ساختار شیء JSON معتبر ندارد.',
    );
  }

  const errors: string[] = [];
  const projectGoal = asNonEmptyString(raw.projectGoal);
  const projectUnderstanding = asNonEmptyString(raw.projectUnderstanding);
  if (!projectGoal && !projectUnderstanding) {
    errors.push('فیلدهای projectGoal و projectUnderstanding هر دو خالی هستند.');
  }

  const isTrivialProject = Boolean(raw.isTrivialProject);

  // Users & journeys
  const users: ArchitecturePlan['users'] = Array.isArray(raw.users)
    ? raw.users
        .filter(isPlainObject)
        .map((u) => ({
          role: asNonEmptyString(u.role) || 'کاربر',
          description: asNonEmptyString(u.description),
        }))
        .filter((u) => Boolean(u.role || u.description))
    : [];
  const userJourneys = asStringArray(raw.userJourneys);

  // Functional requirements
  const functionalRequirements: ArchitectureRequirement[] = Array.isArray(raw.functionalRequirements)
    ? raw.functionalRequirements
        .filter(isPlainObject)
        .map((r, idx) => ({
          id: asNonEmptyString(r.id) || `REQ-${idx + 1}`,
          text: asNonEmptyString(r.text),
          priority: normalizePriority(r.priority),
          acceptance: asStringArray(r.acceptance),
        }))
        .filter((r) => Boolean(r.text))
    : [];

  if (functionalRequirements.length === 0) {
    errors.push('حداقل یک نیازمندی عملکردی (functionalRequirements) لازم است.');
  }

  const nonGoals = asStringArray(raw.nonGoals);

  // Constraints (never fabricated)
  const rawConstraints = isPlainObject(raw.constraints) ? raw.constraints : {};
  const constraints = {
    platform: asStringArray(rawConstraints.platform),
    budget: asNonEmptyString(rawConstraints.budget) || 'نامشخص / اعلام‌نشده',
    schedule: asNonEmptyString(rawConstraints.schedule) || 'نامشخص / اعلام‌نشده',
    deployment: asStringArray(rawConstraints.deployment),
    other: asStringArray(rawConstraints.other),
  };

  // Data, entities, roles & security
  const rawDataSec = isPlainObject(raw.dataAndSecurity) ? raw.dataAndSecurity : {};
  const entities = Array.isArray(rawDataSec.entities)
    ? rawDataSec.entities
        .filter(isPlainObject)
        .map((e) => ({
          name: asNonEmptyString(e.name),
          fields: asStringArray(e.fields),
          sensitivity: normalizeSensitivity(e.sensitivity),
        }))
        .filter((e) => Boolean(e.name))
    : [];
  const rolesAndPermissions = Array.isArray(rawDataSec.rolesAndPermissions)
    ? rawDataSec.rolesAndPermissions
        .filter(isPlainObject)
        .map((rp) => ({
          role: asNonEmptyString(rp.role),
          permissions: asStringArray(rp.permissions),
        }))
        .filter((rp) => Boolean(rp.role))
    : [];
  const securityNotes = asStringArray(rawDataSec.securityNotes);

  // Non-functional requirements strictly distinguish stated vs assumption
  const nonFunctionalRequirements: ArchitectureNonFunctionalRequirement[] = Array.isArray(
    raw.nonFunctionalRequirements,
  )
    ? raw.nonFunctionalRequirements
        .filter(isPlainObject)
        .map((nfr, idx) => ({
          id: asNonEmptyString(nfr.id) || `NFR-${idx + 1}`,
          category: asNonEmptyString(nfr.category) || 'general',
          text: asNonEmptyString(nfr.text),
          source: (asNonEmptyString(nfr.source).toLowerCase() === 'stated' ? 'stated' : 'assumption') as
            | 'stated'
            | 'assumption',
        }))
        .filter((n) => Boolean(n.text))
    : [];

  // Assumptions & open questions
  const assumptions: ArchitectureAssumption[] = Array.isArray(raw.assumptions)
    ? raw.assumptions
        .filter(isPlainObject)
        .map((a, idx) => ({
          id: asNonEmptyString(a.id) || `ASM-${idx + 1}`,
          text: asNonEmptyString(a.text),
          impact: asNonEmptyString(a.impact) || 'نیازمند بررسی در زمان اجرا',
        }))
        .filter((a) => Boolean(a.text))
    : [];

  const openQuestions: ArchitectureQuestion[] = Array.isArray(raw.openQuestions)
    ? raw.openQuestions
        .filter(isPlainObject)
        .map((q, idx) => ({
          id: asNonEmptyString(q.id) || `Q-${idx + 1}`,
          question: asNonEmptyString(q.question),
          whyItMatters: asNonEmptyString(q.whyItMatters) || 'بر انتخاب معماری یا محدوده تأثیر می‌گذارد',
          ...(asNonEmptyString(q.answer) ? { answer: asNonEmptyString(q.answer) } : {}),
        }))
        .filter((q) => Boolean(q.question))
    : [];

  // Options evaluation
  const options: ArchitectureOption[] = Array.isArray(raw.options)
    ? raw.options
        .map((opt, idx) => normalizeOption(opt, idx))
        .filter((o): o is ArchitectureOption => Boolean(o))
    : [];

  if (!isTrivialProject && options.length < 2) {
    throw new ArchitecturePlannerError(
      'INSUFFICIENT_OPTIONS',
      'برای پروژه‌های غیرساده باید حداقل ۲ گزینه معماری قابل اجرا و متفاوت مقایسه شود.',
      errors,
    );
  }
  if (options.length === 0) {
    errors.push('حداقل یک گزینه معماری معتبر با پشته فناوری توضیح‌داده‌شده الزامی است.');
  }

  let recommendedOptionId = asNonEmptyString(raw.recommendedOptionId);
  if (options.length > 0 && !options.some((o) => o.id === recommendedOptionId)) {
    // Only bind when an explicit valid ID is absent; fail if options itself are broken
    if (!recommendedOptionId) {
      errors.push('گزینه پیشنهادی (recommendedOptionId) مشخص نشده است.');
    } else {
      errors.push(`شناسه گزینه پیشنهادی «${recommendedOptionId}» در فهرست options وجود ندارد.`);
    }
  }

  const recommendationRationale = asNonEmptyString(raw.recommendationRationale);
  if (!recommendationRationale) {
    errors.push('دلیل انتخاب گزینه پیشنهادی (recommendationRationale) خالی است.');
  }

  const tradeOffsSummary = asNonEmptyString(raw.tradeOffsSummary) || 'نیازمند مرور توازن‌ها پیش از اجرا.';

  // Detailed design
  const rawDesign = isPlainObject(raw.architectureDesign) ? raw.architectureDesign : {};
  const moduleBoundaries: ArchitectureModuleBoundary[] = Array.isArray(rawDesign.moduleBoundaries)
    ? rawDesign.moduleBoundaries
        .filter(isPlainObject)
        .map((m) => ({
          name: asNonEmptyString(m.name),
          responsibility: asNonEmptyString(m.responsibility),
          dependsOn: asStringArray(m.dependsOn),
        }))
        .filter((m) => Boolean(m.name && m.responsibility))
    : [];

  const keyInterfaces: ArchitectureKeyInterface[] = Array.isArray(rawDesign.keyInterfaces)
    ? rawDesign.keyInterfaces
        .filter(isPlainObject)
        .map((k) => ({
          name: asNonEmptyString(k.name),
          kind: normalizeInterfaceKind(k.kind),
          contract: asNonEmptyString(k.contract),
        }))
        .filter((k) => Boolean(k.name && k.contract))
    : [];

  const deploymentApproach = asNonEmptyString(rawDesign.deploymentApproach) || 'نامشخص / نیازمند تصمیم مالک';
  const testingStrategy = asNonEmptyString(rawDesign.testingStrategy) || 'نیازمند تعریف تست‌های واحد و یکپارچه';

  const decisions: ArchitectureDecision[] = Array.isArray(raw.decisions)
    ? raw.decisions
        .filter(isPlainObject)
        .map((d, idx) => ({
          id: asNonEmptyString(d.id) || `ADR-${idx + 1}`,
          decision: asNonEmptyString(d.decision),
          rationale: asNonEmptyString(d.rationale),
          alternatives: asStringArray(d.alternatives),
          consequences: asStringArray(d.consequences),
        }))
        .filter((d) => Boolean(d.decision && d.rationale))
    : [];

  const risks: ArchitectureRisk[] = Array.isArray(raw.risks)
    ? raw.risks
        .filter(isPlainObject)
        .map((r, idx) => ({
          id: asNonEmptyString(r.id) || `RISK-${idx + 1}`,
          risk: asNonEmptyString(r.risk),
          severity: normalizeSeverity(r.severity),
          mitigation: asNonEmptyString(r.mitigation),
        }))
        .filter((r) => Boolean(r.risk && r.mitigation))
    : [];

  const roadmap: ArchitectureRoadmapStage[] = Array.isArray(raw.roadmap)
    ? raw.roadmap
        .filter(isPlainObject)
        .map((st, idx) => ({
          id: asNonEmptyString(st.id) || `STAGE-${idx + 1}`,
          goal: asNonEmptyString(st.goal),
          deliverables: asStringArray(st.deliverables),
          dependencies: asStringArray(st.dependencies),
          acceptanceChecks: asStringArray(st.acceptanceChecks),
        }))
        .filter((st) => Boolean(st.goal))
    : [];

  if (roadmap.length === 0) {
    errors.push('حداقل یک مرحله پیاده‌سازی در نقشه راه (roadmap) الزامی است.');
  }

  if (errors.length > 0) {
    throw new ArchitecturePlannerError(
      'MALFORMED_PLAN_OUTPUT',
      `خروجی طرح معماری ناقص یا نامعتبر است: ${errors[0]}`,
      errors,
    );
  }

  const hasUnansweredQuestions = openQuestions.some((q) => !q.answer?.trim());
  const rawStatus = asNonEmptyString(raw.status);
  const computedStatus: ArchitecturePlan['status'] =
    meta?.existingStatus === 'approved'
      ? 'approved'
      : rawStatus === 'approved' && meta?.existingApprovedAt
        ? 'approved'
        : hasUnansweredQuestions
          ? 'needs-answers'
          : 'ready-for-review';

  return {
    schemaVersion: Number(raw.schemaVersion) || ARCHITECTURE_PLAN_SCHEMA_VERSION,
    status: computedStatus,
    isTrivialProject,
    projectGoal: projectGoal || projectUnderstanding,
    projectUnderstanding: projectUnderstanding || projectGoal,
    users,
    userJourneys,
    functionalRequirements,
    nonGoals,
    constraints,
    dataAndSecurity: {
      entities,
      rolesAndPermissions,
      securityNotes,
    },
    nonFunctionalRequirements,
    assumptions,
    openQuestions,
    options,
    recommendedOptionId,
    recommendationRationale,
    tradeOffsSummary,
    architectureDesign: {
      moduleBoundaries,
      keyInterfaces,
      deploymentApproach,
      testingStrategy,
    },
    decisions,
    risks,
    roadmap,
    ...(asNonEmptyString(raw.ownerNotes) ? { ownerNotes: asNonEmptyString(raw.ownerNotes) } : {}),
    editedByOwner: Boolean(meta?.editedByOwner ?? raw.editedByOwner),
    modelUsed: meta?.modelUsed ?? (asNonEmptyString(raw.modelUsed) || undefined),
    providerUsed: meta?.providerUsed ?? (asNonEmptyString(raw.providerUsed) || undefined),
    generatedAt: meta?.generatedAt ?? (asNonEmptyString(raw.generatedAt) || new Date().toISOString()),
    ...(computedStatus === 'approved'
      ? { approvedAt: meta?.existingApprovedAt ?? (asNonEmptyString(raw.approvedAt) || new Date().toISOString()) }
      : {}),
  };
}

/**
 * Applies an owner edit to a plan and invalidates any previous approval so
 * unreviewed edits cannot silently proceed to code generation.
 */
export function applyArchitecturePlanEdit(
  plan: ArchitecturePlan,
  updater: (draft: ArchitecturePlan) => ArchitecturePlan,
): ArchitecturePlan {
  const updated = updater({ ...plan });
  const hasUnanswered = updated.openQuestions.some((q) => !q.answer?.trim());
  return {
    ...updated,
    editedByOwner: true,
    status: hasUnanswered ? 'needs-answers' : 'ready-for-review',
    approvedAt: undefined,
  };
}

export function selectRecommendedOption(plan: ArchitecturePlan, optionId: string): ArchitecturePlan {
  if (!plan.options.some((o) => o.id === optionId)) {
    throw new ArchitecturePlannerError('MALFORMED_PLAN_OUTPUT', `گزینه «${optionId}» در طرح وجود ندارد.`);
  }
  return applyArchitecturePlanEdit(plan, (draft) => ({
    ...draft,
    recommendedOptionId: optionId,
  }));
}

export function answerArchitectureQuestion(
  plan: ArchitecturePlan,
  questionId: string,
  answer: string,
): ArchitecturePlan {
  return applyArchitecturePlanEdit(plan, (draft) => ({
    ...draft,
    openQuestions: draft.openQuestions.map((q) =>
      q.id === questionId ? { ...q, answer } : q,
    ),
  }));
}

export function approveArchitecturePlan(plan: ArchitecturePlan): ArchitecturePlan {
  const validated = validateAndNormalizeArchitecturePlan(plan, {
    modelUsed: plan.modelUsed,
    providerUsed: plan.providerUsed,
    generatedAt: plan.generatedAt,
    editedByOwner: plan.editedByOwner,
  });
  return {
    ...validated,
    status: 'approved',
    approvedAt: new Date().toISOString(),
  };
}

export function assertPlanApprovedForGeneration(plan?: ArchitecturePlan | null): ArchitecturePlan {
  if (!plan) {
    throw new ArchitecturePlannerError(
      'PLAN_NOT_APPROVED',
      'طرح معماری هنوز ایجاد و تأیید نشده است. ابتدا در استودیو طرح معماری را بسازید و تأیید کنید.',
    );
  }
  if (plan.status !== 'approved' || !plan.approvedAt) {
    throw new ArchitecturePlannerError(
      'PLAN_NOT_APPROVED',
      'تولید کد بدون تأیید صریح مالک روی طرح معماری مجاز نیست. لطفاً ابتدا طرح را بررسی و تایید کنید.',
    );
  }
  return validateAndNormalizeArchitecturePlan(plan, {
    modelUsed: plan.modelUsed,
    providerUsed: plan.providerUsed,
    generatedAt: plan.generatedAt,
    existingStatus: 'approved',
    existingApprovedAt: plan.approvedAt,
    editedByOwner: plan.editedByOwner,
  });
}

export interface ApprovedPlanGenerationHandoff {
  schemaVersion: number;
  approvedAt: string;
  projectGoal: string;
  projectUnderstanding: string;
  users: ArchitecturePlan['users'];
  userJourneys: string[];
  functionalRequirements: ArchitectureRequirement[];
  nonGoals: string[];
  constraints: ArchitecturePlan['constraints'];
  dataAndSecurity: ArchitecturePlan['dataAndSecurity'];
  nonFunctionalRequirements: ArchitectureNonFunctionalRequirement[];
  assumptions: ArchitectureAssumption[];
  answeredQuestions: Array<{ question: string; answer: string }>;
  unresolvedQuestions: Array<{ question: string; whyItMatters: string }>;
  selectedOption: ArchitectureOption;
  rejectedOptions: Array<{ id: string; title: string; summary: string; keyCons: string[] }>;
  recommendationRationale: string;
  tradeOffsSummary: string;
  architectureDesign: ArchitecturePlan['architectureDesign'];
  decisions: ArchitectureDecision[];
  risks: ArchitectureRisk[];
  roadmap: ArchitectureRoadmapStage[];
  ownerNotes?: string;
}

/**
 * Produces a bounded, lossless structured decision record (zero arbitrary char slicing)
 * from an owner-approved ArchitecturePlan for downstream specification & code stages.
 */
export function buildApprovedPlanGenerationContext(plan: ArchitecturePlan): {
  record: ApprovedPlanGenerationHandoff;
  formattedPromptBlock: string;
} {
  const approved = assertPlanApprovedForGeneration(plan);
  const selectedOption =
    approved.options.find((o) => o.id === approved.recommendedOptionId) || approved.options[0];
  const rejectedOptions = approved.options
    .filter((o) => o.id !== selectedOption.id)
    .map((o) => ({
      id: o.id,
      title: o.title,
      summary: o.summary,
      keyCons: o.cons,
    }));

  const record: ApprovedPlanGenerationHandoff = {
    schemaVersion: approved.schemaVersion,
    approvedAt: approved.approvedAt || new Date().toISOString(),
    projectGoal: approved.projectGoal,
    projectUnderstanding: approved.projectUnderstanding,
    users: approved.users,
    userJourneys: approved.userJourneys,
    functionalRequirements: approved.functionalRequirements,
    nonGoals: approved.nonGoals,
    constraints: approved.constraints,
    dataAndSecurity: approved.dataAndSecurity,
    nonFunctionalRequirements: approved.nonFunctionalRequirements,
    assumptions: approved.assumptions,
    answeredQuestions: approved.openQuestions
      .filter((q) => Boolean(q.answer?.trim()))
      .map((q) => ({ question: q.question, answer: q.answer!.trim() })),
    unresolvedQuestions: approved.openQuestions
      .filter((q) => !q.answer?.trim())
      .map((q) => ({ question: q.question, whyItMatters: q.whyItMatters })),
    selectedOption,
    rejectedOptions,
    recommendationRationale: approved.recommendationRationale,
    tradeOffsSummary: approved.tradeOffsSummary,
    architectureDesign: approved.architectureDesign,
    decisions: approved.decisions,
    risks: approved.risks,
    roadmap: approved.roadmap,
    ...(approved.ownerNotes ? { ownerNotes: approved.ownerNotes } : {}),
  };

  return {
    record,
    formattedPromptBlock: JSON.stringify(record, null, 2),
  };
}

/**
 * Renders the owner-approved (or reviewed) ArchitecturePlan into deterministic Markdown
 * so the exported package mirrors owner edits rather than drifting from stale text.
 */
export function renderArchitecturePlanMarkdown(plan: ArchitecturePlan): string {
  const chosen = plan.options.find((o) => o.id === plan.recommendedOptionId) || plan.options[0];
  const statusText =
    plan.status === 'approved'
      ? `تأییدشده (${plan.approvedAt || ''})`
      : plan.status === 'needs-answers'
        ? 'نیازمند پاسخ به پرسش‌ها'
        : 'آماده بازبینی';

  const lines: string[] = [
    `# طرح معماری و تصمیم‌گیری مهندسی`,
    ``,
    `- **وضعیت:** ${statusText}`,
    `- **هدف پروژه:** ${plan.projectGoal}`,
    plan.modelUsed ? `- **مدل تولیدکننده:** \`${plan.modelUsed}\` (${plan.providerUsed || 'configured provider'})` : '',
    ``,
    `## ۱. درک مسأله، کاربران و مسیرهای کلیدی`,
    plan.projectUnderstanding,
    ``,
    ...plan.users.map((u) => `- **${u.role}:** ${u.description}`),
    ...(plan.userJourneys.length > 0 ? ['', '**سفرهای کاربری:**', ...plan.userJourneys.map((j, i) => `${i + 1}. ${j}`)] : []),
    ``,
    `## ۲. نیازمندی‌های عملکردی، خارج از محدوده و محدودیت‌ها`,
    ...plan.functionalRequirements.map(
      (r) => `- **[${r.id} · ${r.priority.toUpperCase()}]** ${r.text}${r.acceptance.length ? ` _(پذیرش: ${r.acceptance.join('؛ ')})_` : ''}`,
    ),
    ...(plan.nonGoals.length > 0 ? ['', '**خارج از محدوده (Non-goals):**', ...plan.nonGoals.map((n) => `- ${n}`)] : []),
    ``,
    `**محدودیت‌های اعلام‌شده:**`,
    `- پلتفرم: ${plan.constraints.platform.join('، ') || 'نامشخص / اعلام‌نشده'}`,
    `- بودجه: ${plan.constraints.budget}`,
    `- زمان‌بندی: ${plan.constraints.schedule}`,
    `- استقرار: ${plan.constraints.deployment.join('، ') || 'نامشخص / اعلام‌نشده'}`,
    ...(plan.constraints.other.length > 0 ? [`- سایر: ${plan.constraints.other.join('، ')}`] : []),
    ``,
    `## ۳. نیازمندی‌های غیرعملکردی، فرضیات و پرسش‌های باز`,
    ...(plan.nonFunctionalRequirements.length > 0
      ? plan.nonFunctionalRequirements.map(
          (n) => `- **[${n.source === 'stated' ? 'اعلام‌شده' : 'فرض'}] (${n.category}):** ${n.text}`,
        )
      : ['- مورد خاصی ذکر یا مفروض نشده است.']),
    ...(plan.assumptions.length > 0
      ? ['', '**فرضیات:**', ...plan.assumptions.map((a) => `- **${a.id}:** ${a.text} _(اثر: ${a.impact})_`)]
      : []),
    ...(plan.openQuestions.length > 0
      ? [
          '',
          '**پرسش‌های کلیدی:**',
          ...plan.openQuestions.map(
            (q) =>
              `- **${q.id}:** ${q.question} _(چرا مهم است: ${q.whyItMatters})_${q.answer ? ` → **پاسخ مالک:** ${q.answer}` : ' → _بی‌پاسخ_'}`,
          ),
        ]
      : []),
    ``,
    `## ۴. مقایسه گزینه‌های معماری و گزینه منتخب`,
    ...plan.options.flatMap((opt) => [
      `### ${opt.id === chosen?.id ? '✅ ' : ''}${opt.title} (\`${opt.id}\`)`,
      opt.summary,
      `- تناسب: ${opt.evaluation.fit} | تلاش اجرا: ${opt.evaluation.implementationEffort} | نگهداری: ${opt.evaluation.maintainability} | عملیات: ${opt.evaluation.operationalBurden} | امنیت: ${opt.evaluation.security} | هزینه: ${opt.evaluation.cost} | ریسک مهاجرت: ${opt.evaluation.migrationRisk}`,
      ...(opt.pros.length ? [`- نقاط قوت: ${opt.pros.join('؛ ')}`] : []),
      ...(opt.cons.length ? [`- نقاط ضعف: ${opt.cons.join('؛ ')}`] : []),
      ...opt.techStack.map(
        (t) =>
          `  - **${t.layer} → ${t.choice}**: ${t.rationale} (جایگزین‌ها: ${t.alternatives.join('، ') || 'ندارد'} | توازن: ${t.tradeoffs} | قطعیت نسخه: ${t.versionConfidence})`,
      ),
      '',
    ]),
    `**دلیل انتخاب گزینه نهایی (${chosen?.title || plan.recommendedOptionId}):** ${plan.recommendationRationale}`,
    `**توازن‌های پذیرفته‌شده:** ${plan.tradeOffsSummary}`,
    ``,
    `## ۵. مرز ماژول‌ها، قراردادها، استقرار و تست`,
    ...plan.architectureDesign.moduleBoundaries.map(
      (m) => `- **${m.name}**: ${m.responsibility}${m.dependsOn.length ? ` (وابسته به: ${m.dependsOn.join(', ')})` : ''}`,
    ),
    ...(plan.architectureDesign.keyInterfaces.length
      ? [
          '',
          '**قراردادهای کلیدی:**',
          ...plan.architectureDesign.keyInterfaces.map((k) => `- **${k.name} [${k.kind}]**: ${k.contract}`),
        ]
      : []),
    `- **استقرار:** ${plan.architectureDesign.deploymentApproach}`,
    `- **راهبرد تست:** ${plan.architectureDesign.testingStrategy}`,
    ``,
    `## ۶. ریسک‌ها و نقشه راه مرحله‌ای`,
    ...plan.risks.map((r) => `- **[${r.severity.toUpperCase()}] ${r.risk}** → کاهش ریسک: ${r.mitigation}`),
    '',
    ...plan.roadmap.map(
      (s, i) =>
        `${i + 1}. **${s.goal}** (${s.id}) — خروجی‌ها: ${s.deliverables.join('، ') || 'تعریف‌شده'} | چک پذیرش: ${s.acceptanceChecks.join('، ') || 'مشخص‌شده'}`,
    ),
    ...(plan.ownerNotes ? ['', `## یادداشت مالک`, plan.ownerNotes] : []),
  ];

  return lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n');
}

const PLANNER_SYSTEM_INSTRUCTION = `You are a Principal Software & Systems Architect designing a concrete, tailored engineering Architecture Plan from the supplied project brief.

NON-NEGOTIABLE RULES:
1. Derive EVERY section strictly from the actual brief and owner answers. Never paste a generic boilerplate stack or add databases, cloud services, or frameworks just because they are popular.
2. For non-trivial projects (isTrivialProject: false), compare at least TWO genuinely viable architecture options across: fit, implementationEffort, maintainability, operationalBurden, security, cost, and migrationRisk. Explain why one is recommended and what each rejected alternative trades off.
3. Explicitly distinguish stated Non-Functional Requirements ("source": "stated") from inferred ones ("source": "assumption").
4. Never fabricate exact library versions, SLA numbers, benchmark metrics, or pricing/provider capabilities not in the brief; write "نامشخص / نیازمند بررسی" or explain confidence transparently in versionConfidence.
5. When critical information is missing that could change architecture (deployment target, auth/data sensitivity, scale, integration limits), ask targeted questions in openQuestions AND record safe editable assumptions.
6. Return valid JSON ONLY matching the exact requested contract.`;

export interface GenerateArchitecturePlanOptions {
  briefOverride?: string;
  ownerNotes?: string;
  answeredQuestions?: ArchitectureQuestion[];
  signal?: AbortSignal;
  overrideConfig?: Partial<ActiveCustomLLM>;
  temperature?: number;
}

export async function generateArchitecturePlan(
  job: FreelanceJob,
  options?: GenerateArchitecturePlanOptions,
): Promise<ArchitecturePlan> {
  const briefText = (options?.briefOverride ?? job.description ?? '').trim();
  const answersBlock =
    options?.answeredQuestions && options.answeredQuestions.some((q) => q.answer?.trim())
      ? `\nپاسخ‌های ثبت‌شده مالک به پرسش‌های معماری:\n${options.answeredQuestions
          .filter((q) => q.answer?.trim())
          .map((q) => `- سؤال: ${q.question}\n  پاسخ مالک: ${q.answer!.trim()}`)
          .join('\n')}\n`
      : '';

  const analysisHint = job.aiAnalysis
    ? `\nتحلیل اولیه ثبت‌شده (صرفاً به‌عنوان سرنخ؛ در صورت تناقض با متن پروژه اصلاح شود):\n- استک اولیه: ${job.aiAnalysis.technicalStack.join(', ')}\n- ریسک‌های اولیه: ${(job.aiAnalysis.hiddenRisks || []).map((r) => r.risk).join(' | ') || 'ندارد'}\n`
    : '';

  const userPrompt = `طرح معماری دقیق و قابل بازبینی برای پروژه زیر تولید کنید (زبان مقادیر توصیفی فارسی روان مهندسی، و شناسه‌ها/نام‌های فنی انگلیسی دقیق باشد):

عنوان پروژه: ${job.title}
پلتفرم: ${job.platform} | دسته‌بندی: ${job.category}
بودجه اعلامی در آگهی: ${job.budgetFormatted || 'نامشخص'}
مهلت / ددلاین اعلامی: ${job.deadline || 'نامشخص'}
شرح پروژه (Brief):
${briefText || 'توضیحی ثبت نشده است؛ ابهامات را صریحاً به عنوان فرض و پرسش کلیدی بنویسید.'}
${answersBlock}${analysisHint}${options?.ownerNotes?.trim() ? `\nیادداشت و اولویت‌های مالک:\n${options.ownerNotes.trim()}\n` : ''}

ساختار JSON خروجی باید دقیقاً شامل این کلیدها باشد:
{
  "schemaVersion": 1,
  "isTrivialProject": false,
  "projectGoal": "هدف اصلی پروژه در ۱-۲ جمله",
  "projectUnderstanding": "درک دقیق مسأله، دامنه واقعی و نکات کلیدی پروژه",
  "users": [{ "role": "نقش کاربر", "description": "نیاز و تعامل با سیستم" }],
  "userJourneys": ["مسیر اصلی کاربر ۱", "مسیر ۲"],
  "functionalRequirements": [
    { "id": "REQ-1", "text": "نیازمندی عملکردی مشخص", "priority": "must", "acceptance": ["معیار پذیرش قابل تست"] }
  ],
  "nonGoals": ["مورد خارج از محدوده نسخه فعلی"],
  "constraints": {
    "platform": ["محدودیت پلتفرم اعلام‌شده یا خالی"],
    "budget": "بودجه اعلام‌شده یا نامشخص / اعلام‌نشده",
    "schedule": "زمان‌بندی اعلام‌شده یا نامشخص / اعلام‌نشده",
    "deployment": ["محدودیت استقرار اعلام‌شده یا خالی"],
    "other": []
  },
  "dataAndSecurity": {
    "entities": [{ "name": "EntityName", "fields": ["id", "field"], "sensitivity": "internal" }],
    "rolesAndPermissions": [{ "role": "owner", "permissions": ["manage"] }],
    "securityNotes": ["نکته امنیتی واقعی مرتبط با همین پروژه"]
  },
  "nonFunctionalRequirements": [
    { "id": "NFR-1", "category": "reliability", "text": "نیاز غیرعملکردی", "source": "stated" }
  ],
  "assumptions": [
    { "id": "ASM-1", "text": "فرض مهندسی برای بخش نامشخص بریف", "impact": "در صورت تغییر فرض چه می‌شود" }
  ],
  "openQuestions": [
    { "id": "Q-1", "question": "پرسش دقیق که انتخاب معماری را عوض می‌کند؟", "whyItMatters": "چرا پاسخ به این سؤال حیاتی است" }
  ],
  "options": [
    {
      "id": "option-a",
      "title": "نام گزینه معماری اول",
      "summary": "توضیح روشن روش اول",
      "evaluation": {
        "fit": "عالی/متوسط + توضیح کوتاه",
        "implementationEffort": "پایین/متوسط/بالا + برآورد نسبی",
        "maintainability": "ارزیابی نگهداری",
        "operationalBurden": "سادگی/سختی اجرا و استقرار",
        "security": "ارزیابی ریسک امنیتی",
        "cost": "هزینه اجرا/زیرساخت",
        "migrationRisk": "سهولت تغییر در آینده"
      },
      "pros": ["مزیت مشخص ۱"],
      "cons": ["محدودیت مشخص ۱"],
      "techStack": [
        {
          "layer": "runtime",
          "choice": "نام فناوری/زبان",
          "purpose": "نقش دقیق در سیستم",
          "rationale": "چرا متناسب با محدودیت‌های همین پروژه است",
          "alternatives": ["جایگزین بررسی‌شده"],
          "tradeoffs": "معاوضه و محدودیت این انتخاب",
          "versionConfidence": "مثلاً سازگار با محیط فعلی یا نیازمند تایید نسخه"
        }
      ]
    },
    {
      "id": "option-b",
      "title": "نام گزینه معماری دوم (متفاوت و واقعاً قابل اجرا)",
      "summary": "توضیح روش دوم",
      "evaluation": {
        "fit": "...",
        "implementationEffort": "...",
        "maintainability": "...",
        "operationalBurden": "...",
        "security": "...",
        "cost": "...",
        "migrationRisk": "..."
      },
      "pros": ["مزیت ۱"],
      "cons": ["نقطه ضعف ۱"],
      "techStack": [
        {
          "layer": "runtime",
          "choice": "فناوری گزینه دوم",
          "purpose": "نقش",
          "rationale": "دلیل",
          "alternatives": ["گزینه اول"],
          "tradeoffs": "توازن",
          "versionConfidence": "نیازمند بررسی"
        }
      ]
    }
  ],
  "recommendedOptionId": "option-a",
  "recommendationRationale": "چرا این گزینه نسبت به گزینه‌های دیگر برای همین پروژه ارجح است",
  "tradeOffsSummary": "خلاصه توازن‌های کلیدی پذیرفته‌شده",
  "architectureDesign": {
    "moduleBoundaries": [{ "name": "core-module", "responsibility": "مسئولیت واحد", "dependsOn": [] }],
    "keyInterfaces": [{ "name": "MainContract", "kind": "type", "contract": "ورودی و خروجی اصلی" }],
    "deploymentApproach": "نحوه اجرا و تحویل مطابق پلتفرم",
    "testingStrategy": "تست‌های واحد و پذیرش واقع‌بینانه"
  },
  "decisions": [
    { "id": "ADR-1", "decision": "تصمیم معماری کلیدی", "rationale": "دلیل", "alternatives": ["جایگزین"], "consequences": ["پیامد"] }
  ],
  "risks": [
    { "id": "RISK-1", "risk": "ریسک فنی واقعی", "severity": "medium", "mitigation": "راه‌حل کاهنده" }
  ],
  "roadmap": [
    { "id": "STAGE-1", "goal": "هدف مرحله اول", "deliverables": ["خروجی مشخص"], "dependencies": [], "acceptanceChecks": ["معیار بررسی"] }
  ]
}`;

  let llmResult: { text: string; model: string; provider: string };
  try {
    llmResult = await callBrowserLLM({
      systemPrompt: PLANNER_SYSTEM_INSTRUCTION,
      prompt: userPrompt,
      json: true,
      maxTokens: 5500,
      temperature: options?.temperature ?? 0.2,
      overrideConfig: options?.overrideConfig,
      signal: options?.signal,
    });
  } catch (err: any) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ArchitecturePlannerError('CANCELLED', 'تولید طرح معماری توسط کاربر لغو شد.');
    }
    throw new ArchitecturePlannerError(
      'PROVIDER_ERROR',
      err?.message || 'خطا در ارتباط با سرویس هوش مصنوعی هنگام طراحی معماری',
    );
  }

  const parsed = parseJsonLooseClient<unknown>(llmResult.text);
  if (!parsed) {
    throw new ArchitecturePlannerError(
      'INVALID_JSON',
      'پاسخ مدل هوش مصنوعی به‌صورت JSON معتبر قابل تجزیه نبود. می‌توانید دوباره تلاش کنید.',
    );
  }

  const plan = validateAndNormalizeArchitecturePlan(parsed, {
    modelUsed: llmResult.model,
    providerUsed: llmResult.provider,
    generatedAt: new Date().toISOString(),
  });

  if (options?.ownerNotes?.trim()) {
    plan.ownerNotes = options.ownerNotes.trim();
  }

  return plan;
}
