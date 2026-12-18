# Gemini Build Studio — Product Roadmap and AI Studio Implementation Prompts

- **Status:** Implementation guide for the owner-driven personal-use roadmap
- **Last updated:** 2026-12-17
- **Related specification:** [`SPEC-010`](../specs/SPEC-010-generated-artifact-quality.md)
- **Purpose:** A single source of truth for expanding Konklancer's architecture planner, generated-artifact quality, and Gemini-powered Build Studio. Use the prompts below sequentially in Google AI Studio's code assistant; do not paste all phases as one request.

## 1. Product direction

Konklancer should grow from a freelance opportunity assistant into a personal engineering workspace that helps the owner move from a project brief to a reviewed implementation:

1. Understand the project and its constraints.
2. Identify missing information and explicit assumptions.
3. Compare appropriate architecture and technology options.
4. Let the owner review and approve the plan.
5. Generate a multi-file project that follows the approved plan.
6. Preview, run supported checks, request targeted changes, inspect diffs, and restore checkpoints.
7. Export the resulting project.

The quality goal is **expert-level depth and a strong, evidence-backed recommendation**, not a claim that any generated answer is infallible. Do not repeatedly frame the product around disclaimers; instead, make the reasoning, trade-offs, checks, and limitations visible at the point they matter.

## 2. Current repository capabilities to reuse

Before changing code, the code assistant must verify these against the current branch rather than assuming they remain unchanged:

- `src/services/deliveryEngine.ts`: multi-stage deliverable generation, artifact extraction, project modes, file refinement, and document rendering.
- `src/services/browserLLM.ts`: user-configured provider profiles, model discovery, direct provider calls, and Gemini REST handling.
- `src/services/arbiterEngine.ts`: local heuristic inspection and AI-assisted review.
- `src/components/CodeWorkspace.tsx`: project file tree/editor, generation flow, refinement, auditing, ZIP export, and GitHub integration hooks.
- `src/components/workspace/StudioRunnerPanel.tsx`: existing run/check UI and browser preview assembly for supported HTML projects.
- `server/sandboxRunner.ts`: current local runner, path/size/time/output limits, and tests. This is not equivalent to OS/container isolation.
- `src/utils/zipBuilder.ts`, current storage utilities, existing routing/navigation, and test suites.

Extend these capabilities; avoid duplicating them in a separate, inconsistent subsystem.

## 3. Gemini-specific implementation guidance

The repository already has a Gemini path in `src/services/browserLLM.ts`. The code assistant must inspect its current request shape, model discovery, error handling, and tests before editing it.

Use Gemini capabilities deliberately and only when the selected model/API endpoint supports them:

- **System instructions:** Use them for stable role, output contract, and safety boundaries; put project-specific requirements in the user/task context.
- **Structured output:** Use Gemini JSON response mode and, when confirmed supported for the selected model, a JSON schema/structured-output constraint for architecture plans and file-operation proposals. Validate every response locally. A JSON MIME setting alone is not schema validation. If schema support is not available, use JSON response mode plus runtime validation and a clear repair/error path.
- **Model selection:** Use the app's model discovery and the user's selected model. Do not hardcode undocumented or assumed-current model IDs, silently change the user's selected model, or assume every model supports the same features. Use a fallback only where the existing user-facing behavior explicitly allows it, and report the actual model used.
- **Generation settings:** Set output budgets and sampling parameters per task: lower variation for structured planning/patches, appropriate room for creative UI/content generation. Do not use one arbitrary token/temperature profile for every stage. Respect provider limits and return actionable errors on truncation or safety blocks.
- **Multimodal input:** Design a later optional path for user-provided screenshots/reference images to inform UI generation. Reuse an explicit user-selected image input; do not silently upload local files or screenshots. First verify that the current Gemini transport and selected model can send the required media format, then add tests and clear consent/UI.
- **Function calling/tools:** Do not claim tool calling is used unless the client actually implements Gemini function declarations, call parsing, validation, and execution. For the first release, use validated structured file operations and explicit user approval rather than letting model text execute arbitrary actions.
- **Streaming:** Streaming can improve perceived responsiveness for long generation, but must be implemented with cancellation, partial-response state, parse/error handling, and no premature marking of a partial package as complete. Treat it as a separate enhancement if the current provider abstraction is non-streaming.
- **Context control:** Send the approved requirements, architecture decisions, relevant file summaries, and only the file contents needed for the requested change. Preserve interface and constraint information; do not truncate decision-critical content arbitrarily.
- **Secrets and privacy:** Continue using the user's configured provider profile. Never embed API keys in generated projects, logs, committed files, or prompts written to the repository. Do not transmit project files to a different provider or service than the user selected.

Every capability above is conditional on the current Gemini API contract and selected model. The code assistant must verify actual support in the repository's installed SDK/API usage and add mocked tests; it must not invent request fields.

## 4. Phased roadmap and acceptance goals

### Phase 0 — Baseline and spec alignment

- Read repository instructions, current SPEC-010, current implementation, and working-tree changes.
- Run baseline tests and record results.
- Update SPEC-010 and this roadmap if scope needs clarification.
- Keep the existing personal-use boundary. Billing, multi-tenant subscriptions, general rate limiting, public deployment, and production-scale queueing are out of scope for this roadmap.

**Exit:** A repository-specific plan, no lost user changes, and known baseline test state.

### Phase 1 — Expert Architecture Planner

- Extract goals, users, functional/non-functional requirements, constraints, assumptions, and unknowns.
- Ask targeted clarification questions when key choices depend on missing facts; otherwise label assumptions.
- Generate at least two viable options for non-trivial projects.
- Compare using project-specific priorities such as fit, delivery speed, maintainability, operational burden, security, and cost.
- Recommend language/runtime/framework/database/libraries with purpose, rationale, alternatives, trade-offs, versions/confidence where supportable.
- Describe module boundaries, data model, APIs, deployment, security, testing, risks, and staged roadmap.
- Produce validated structured data plus readable UI; allow owner edits and approval before implementation.
- Pass a compact, complete, typed decision record to subsequent stages instead of arbitrary text slices.

**Exit:** Planner output is validated, editable, persisted with the project, and covered by mocked tests; generation uses the approved version.

### Phase 2 — Build Studio project lifecycle and workspace

- Create a project from a brief or selected freelance job.
- Store brief, plan, files, conversation summary, and checkpoints using existing storage patterns without breaking existing job data.
- Reuse the existing tree/editor, settings/provider configuration, ZIP export, and UI conventions.
- Show supported project profiles explicitly. Start with verified profiles rather than presenting a long untested framework list.
- Protect existing files from accidental overwrite; support save state, rename/create/delete, search, and restore.

**Exit:** A project can be created, resumed, edited, checkpointed, and exported without regressing the existing freelance workflow.

### Phase 3 — Gemini-powered generation and iterative edits

- Generate multiple files from the approved architecture plan.
- Use a validated artifact/file-operation contract. Validate paths, duplicate names, empty content, allowed operation types, and file count/size before applying.
- Support scoped requests: selected file, selected files, or project-wide change.
- Show proposed file changes and a diff; require owner confirmation before applying AI patches.
- Preserve a pre-change checkpoint and support restore.
- Keep provider/model, partial-generation, cancellation, malformed-response, quota, network, and safety-block states visible and recoverable.
- Do not silently change the selected provider/model.

**Exit:** Mocked tests prove that partial/malformed responses cannot corrupt the project, patches are scoped, and the user can inspect and undo changes.

### Phase 4 — Live preview, run feedback, and verification evidence

- Make the supported static HTML/CSS/JS preview dependable, responsive, refreshable, and able to show loading/runtime errors.
- Add verified runtime profiles incrementally only when generation, execution, preview, and tests all work for that profile.
- Report syntax/typecheck/lint/build/tests/preview checks separately as passed, failed, skipped, or not applicable.
- Clearly label missing test suites and skipped checks; do not imply that no tests means success.
- Keep the current runner personal/local-use only. This roadmap does not authorize exposing it as a public hostile-code execution service or adding arbitrary dependency installation.

**Exit:** Each supported profile has repeatable fixture-based checks and the UI reports evidence, not an AI-only quality badge.

### Phase 5 — Acceptance, regression, and documentation

- Verify the full flow: brief → planner → owner approval → generation → editor → AI diff → apply → preview/checks → restore → export.
- Run relevant unit, integration, DOM, scanner, lint, and build checks.
- Update README and feature documentation to describe only implemented capabilities.
- Record exact test results and remaining unsupported cases.

**Exit:** Existing Konklancer tabs and data still work; the end-to-end Build Studio path is tested and documented.

## 5. English prompts for Google AI Studio Code Assistant

Run one prompt at a time. After each phase, inspect the diff and test results before starting the next. The code assistant should keep changes on the current branch, never commit/deploy, and never discard existing user work.

### Prompt A — Repository-aware kickoff

```text
You are working inside the existing Konklancer repository. The owner has approved
prioritizing a deep architecture planner, higher-quality generated deliverables,
and a substantially expanded personal-use Build Studio.

Read AGENTS.md, specs/INDEX.md, specs/SPEC-010-generated-artifact-quality.md,
this roadmap (docs/GEMINI-BUILD-STUDIO-ROADMAP.md), README.md, and the current
implementation/tests for deliveryEngine, browserLLM, arbiterEngine, CodeWorkspace,
StudioRunnerPanel, and sandboxRunner.

Inspect the current Git diff and working tree. Preserve all existing user changes.
Run the most relevant baseline checks and report actual results. Verify every
existing capability in code before relying on this document's inventory.

SPEC-010 is currently DRAFT. Do not mark it APPROVED or treat this prompt as
approval of unresolved product/technical decisions. First compare its scope with
this roadmap and report the exact additions or conflicts that require owner review.
The owner will approve the spec explicitly before implementation. Do not edit
APPROVED specifications. Do not modify unrelated specifications, commit, deploy, or
add secrets.

First provide a concise phased implementation plan that names existing code to
reuse, proposed changes, tests, risks, and unresolved owner decisions. Stop after
planning and wait for the owner to approve SPEC-010 and the implementation scope.
Do not begin product-code changes in this kickoff prompt.

Keep this personal-use for now. Do not implement billing, subscription entitlements,
multi-tenant SaaS, general rate limiting, public deployment, or public untrusted-code
execution. Do not claim unsupported runtime/framework coverage.

Use the existing user-configured provider path. Inspect browserLLM.ts and its tests
before changing Gemini calls. Use only verified Gemini API features and model
capabilities; validate structured responses locally. Never hardcode or expose API
keys. Add mocked tests; do not make live provider calls. Do not commit or deploy.
```

### Prompt B — Implement the Expert Architecture Planner

```text
Implement Phase 1 of docs/GEMINI-BUILD-STUDIO-ROADMAP.md and the approved SPEC-010.

Add an Architecture Planner before source generation. It must derive from the actual
project brief:
- business goal, users, user journeys;
- functional requirements and non-goals;
- platform, budget, schedule, and deployment constraints;
- data/entities, roles, permissions, and sensitivity;
- performance, reliability, maintenance, and security needs when stated;
- assumptions and unresolved questions.

When a missing fact could change the architecture, ask a concise question or label
an explicit assumption. Never turn an unknown into an invented requirement.

For non-trivial projects, produce at least two viable architecture options. Compare
project-specific fit, implementation speed, maintainability, operations, security,
cost, risks, and migration implications. Recommend one and explain why. Include
language(s), runtime, framework, database if needed, key libraries, module boundaries,
interfaces/data model, deployment, testing strategy, risks, and phased deliverables.
Explain the role and trade-offs of each technology; do not recommend a stack by
keyword matching alone.

Return a typed, runtime-validated result and render it in an editable Architecture
Review UI. Preserve owner edits. Require plan approval before code generation, and
pass the complete decision-critical plan to generation through a structured summary,
not arbitrary character slicing.

For Gemini, inspect the currently installed provider/API path and model discovery.
Use JSON response mode/schema only when the selected model and current API support it;
validate locally regardless. Do not invent Gemini request fields or silently switch
the selected model/provider. Add mock-based tests for incomplete briefs, assumptions,
questions, multiple options, invalid responses, owner edits, persistence, and use of
the approved plan by generation.

Run focused tests, npm run lint, and npm run build. Report exact results and any
checks not run. Do not commit or deploy.
```

### Prompt C — Build Studio project lifecycle and workspace

```text
Implement Phase 2 of docs/GEMINI-BUILD-STUDIO-ROADMAP.md.

Expand the existing CodeWorkspace into a coherent Build Studio. Reuse current file
tree/editor, project/job models, storage utilities, provider configuration, preview,
ZIP export, and GitHub integration hooks where verified. Do not create a parallel
workspace or storage system without a documented technical reason.

The user must be able to:
- start a Build Studio project from a new natural-language brief or a selected
  freelance job;
- select among a short list of verified project profiles;
- review/approve the Architecture Planner result before generation;
- reopen a saved project and retain its brief, approved plan, files, and checkpoints;
- create, rename, delete, search, and edit files with unsaved-change state;
- save/restore checkpoints and export the project as ZIP.

Start with profiles that the current code can genuinely support and verify, such as
static HTML/CSS/JavaScript, documentation/specification packages, and an existing
React/Vite profile only if its generation and preview/run checks are proven. Display
profile limitations in the UI. Do not imply that arbitrary frameworks or full-stack
services work in preview.

Preserve existing job data and storage compatibility. Prevent accidental overwrites
and make destructive actions reversible where practical. Add tests for project
creation, resume/persistence, job-to-project handoff, file operations, checkpoint
restore, ZIP export, and existing-workflow regressions.

Run relevant tests, DOM checks, lint, and build. Do not commit or deploy.
```

### Prompt D — Gemini generation, project-aware chat, and safe patches

```text
Implement Phase 3 of docs/GEMINI-BUILD-STUDIO-ROADMAP.md using the current
user-configured Gemini/provider integration.

Generate a multi-file project strictly from the owner-approved Architecture Plan.
Use a structured, runtime-validated file-operation contract for create/update/delete.
Validate every path and operation locally. Do not apply malformed, duplicate, empty,
out-of-scope, or oversized artifacts.

Add a project-aware chat for questions and requested changes. Build context from the
approved requirements/decisions, relevant file summaries, selected file contents,
and recent changes. Include only the context needed for the request. Do not silently
send project files to another provider or service.

For Gemini specifically:
- use system instructions for stable behavior/output constraints;
- use structured JSON output/schema only if supported by the currently selected
  model/API, then validate it locally in all cases;
- use the selected model and report the actual model used;
- use task-appropriate output-token/sampling settings;
- handle truncated, blocked, malformed, network, and quota responses explicitly;
- do not assume every discovered model supports the same capabilities;
- do not add function-calling/tool execution unless declarations, response parsing,
  validation, permission checks, and tests are implemented end to end.

Before applying any AI edit, show the changed file list and diff and require owner
confirmation. Save a checkpoint, apply the patch, refresh affected previews, and let
the owner restore the prior version. A partial generation must never replace the
existing complete project or be shown as complete.

Add mocked tests for model/provider errors, malformed structured output, scoped
patches, path attacks, preservation of untouched files, confirmation flow, partial
responses, diff generation, checkpoint restore, and project-context selection. Never
use live credentials in tests. Run tests, lint, and build; do not commit/deploy.
```

### Prompt E — Preview, supported runtimes, and evidence report

```text
Implement Phase 4 of docs/GEMINI-BUILD-STUDIO-ROADMAP.md.

Make the verified static HTML/CSS/JavaScript preview a dependable Build Studio
feature: responsive viewport controls, refresh, loading/empty/error states, runtime
console/error display where supported, and clear separation between preview and
production deployment. Reuse the existing preview assembly and test harness.

Add runtime/project profiles incrementally. A profile may be called supported only
when generation, file handling, execution/preview, and automated fixture tests all
work. Do not run arbitrary dependency installation or package lifecycle scripts.
Do not expose the current local runner as public untrusted-code execution.

Show checks independently as passed, failed, skipped, or not applicable, with command
and evidence where available: syntax, typecheck, lint, build, tests, and preview
smoke test. Missing tests must be marked as missing/skipped, not passed. Clearly
separate deterministic tool output from advisory Gemini review. Do not label a
package bug-free or production-certified.

Add tests for supported profiles, preview refresh after edits, runtime failure,
missing tests, skipped checks, failed build/tests, and evidence report correctness.
Run npm test, npm run lint, npm run test:dom, npm run test:scanner, and npm run
build as applicable. Report exact results and unsupported cases. Do not commit/deploy.
```

### Prompt F — End-to-end acceptance and documentation

```text
Perform the Phase 5 acceptance pass in docs/GEMINI-BUILD-STUDIO-ROADMAP.md. Do
not add unrelated features.

Exercise the full flow with fixtures and mocked provider responses:
brief/job → requirements and questions → architecture options → owner plan edits and
approval → multi-file generation → file editing → AI change proposal and diff →
owner confirmation → preview refresh → applicable checks → checkpoint restore → ZIP
export.

Verify existing Konklancer tabs, jobs, settings, storage, and exports still work.
Verify provider failures, cancellation, partial generation, and malformed patches do
not corrupt existing work. Check keyboard use, focus, narrow viewports, and reduced
motion for new UI.

Fix defects found in this flow and add regression tests. Update README and feature
matrix to describe only implemented and verified capabilities. Run the verification
commands documented in SPEC-010 and report exact outputs, changed files, unrun checks,
and remaining limitations. Do not commit or deploy.
```

## 6. Manual review checklist for the owner

Before accepting each phase, inspect:

- Does the plan address the actual client problem and constraints, or merely sound technical?
- Are technology choices explained against alternatives and project-specific trade-offs?
- Are assumptions visible and editable?
- Does generated code follow the approved architecture and contracts?
- Are AI changes shown as a diff before application?
- Does the preview/check report distinguish what actually ran from what did not?
- Can the project be resumed and exported without losing the original freelance job?
- Do test results come from executed commands rather than model-authored claims?

## 7. Deferred scope

The current priority is personal-use quality and the Build Studio workflow. The following remain deferred: billing/subscriptions, multi-user entitlements, general rate limiting, production-scale queues, public deployment, arbitrary dependency installation, and hardening the runner for hostile public workloads. Do not expose the current runner to untrusted public traffic while this boundary remains.

## 8. Implementation contracts and design decisions

This section makes the roadmap sufficiently concrete to guide implementation without forcing a premature rewrite of the app's current data model. Before changing persistence or component ownership, inspect the actual app state flow and choose the smallest compatible migration.

### 8.1 Core project record

Build Studio should have one explicit project record, either as a new typed entity or a carefully versioned extension of the current job model. Avoid storing the same mutable file map independently in several locations.

Minimum conceptual fields:

```ts
interface BuildProject {
  id: string;
  schemaVersion: number;
  title: string;
  source: { kind: 'brief' | 'freelance-job'; jobId?: string };
  brief: string;
  plan?: ArchitecturePlan;
  planStatus: 'draft' | 'needs-answers' | 'ready-for-review' | 'approved';
  files: Record<string, string>;
  checkpoints: ProjectCheckpoint[];
  conversation: BuildMessage[];
  profileId?: string;
  createdAt: string;
  updatedAt: string;
}
```

The code assistant must adapt names and storage to existing repository types, not copy this sample blindly. Add schema-versioned migration/default handling for existing saved jobs. Keep generated project state separate from provider secrets; never serialize API keys into the project record, checkpoint, ZIP, or conversation export.

### 8.2 Architecture Plan minimum contract

```ts
interface ArchitecturePlan {
  schemaVersion: number;
  projectUnderstanding: string;
  usersAndJourneys: string[];
  requirements: Array<{
    id: string;
    text: string;
    kind: 'functional' | 'quality' | 'constraint';
    priority: 'must' | 'should' | 'could';
    acceptance: string[];
  }>;
  assumptions: Array<{ id: string; text: string; impact: string }>;
  openQuestions: Array<{ id: string; question: string; whyItMatters: string }>;
  options: ArchitectureOption[];
  selectedOptionId?: string;
  decisions: Array<{
    id: string;
    decision: string;
    rationale: string;
    alternatives: string[];
    consequences: string[];
  }>;
  roadmap: Array<{
    id: string;
    goal: string;
    deliverables: string[];
    dependencies: string[];
    acceptanceChecks: string[];
  }>;
}
```

Technology recommendations must be tied to requirements/constraints, not merely listed. Model output must be runtime-validated and safely normalized before storage or display.

### 8.3 Build operation contract

AI edits should use a small, validated operation format. Apply operations to a copy of the file map, validate the complete resulting project, then show the diff. Do not mutate live state while parsing model output.

```ts
type BuildOperation =
  | { op: 'create' | 'update'; path: string; content: string; rationale: string }
  | { op: 'delete'; path: string; rationale: string };

interface BuildPatchProposal {
  summary: string;
  operations: BuildOperation[];
  checksToRun: string[];
  unresolvedItems: string[];
}
```

The implementation must reject absolute paths, traversal segments, invalid/duplicate operations, unexpected operations, excessive file counts/sizes, and attempts to alter files outside the selected scope. The owner approves the proposal before it is applied. A checkpoint records the previous file map so restore is deterministic.

### 8.4 Build Studio state machine

Use explicit states rather than inferring readiness from whether files happen to exist:

```text
empty → brief-ready → planning → needs-answers → plan-review → plan-approved
      → generating → generated → editing ↔ previewing → checks-running
      → changes-proposed → awaiting-approval → applied → checkpointed/exported
```

Every async transition must handle cancellation, provider error, invalid response, and stale project identity. A delayed result for one project must never overwrite a different project the user has since opened. Partial results should be labelled partial and must not replace the last complete checkpoint.

### 8.5 Gemini request strategy

Use task-specific request contracts and settings; do not route all jobs through a universal prompt:

| Task | Output contract | Generation preference | Required local handling |
|---|---|---|---|
| Requirement extraction | Typed JSON | Low variation | Schema validation; preserve uncertainty |
| Architecture options | Typed JSON | Low-to-moderate variation | Validate required fields and decision links |
| File generation | File artifacts/operations | Moderate, task-specific | Path/size/manifest checks; partial response handling |
| Scoped code edit | Patch proposal | Low variation | Scope validation, diff, approval, checkpoint |
| Advisory review | Findings with evidence references | Low variation | Mark as advisory; verify findings against actual files |
| UI concept generation | Files plus optional image references | Higher creative latitude | Never upload images without explicit selection/consent |

The current provider abstraction uses Gemini REST `generateContent`, system instructions, JSON response MIME mode, and model discovery; it does not currently establish support for schema-constrained output, streaming, image input, or function calling in the app's complete request/response flow. Verify the current API/model capability before implementing any of those. Do not add unsupported request parameters based on this document.

For multi-stage work, pass compact typed records plus explicit file/context selection. If output is truncated, identify the incomplete stage and resume/regenerate only that stage; never parse a truncated response as complete. Record the selected and actual model per generation run without recording secrets.

### 8.6 Quality scorecard

Do not collapse every quality signal into one opaque score. Show a scorecard with separate evidence-backed dimensions:

- requirement coverage: requirements linked to decisions/files/checks;
- architecture completeness: components, interfaces, data, deployment, risks;
- artifact integrity: parse, path, manifest, and cross-file consistency;
- verification: checks run/passed/failed/skipped and test count;
- unresolved assumptions and owner decisions;
- advisory AI review findings, clearly separated from deterministic results.

If a numeric score is later shown, document its rubric, show dimension-level evidence, and never let an AI self-rating override failed checks or missing evidence.

### 8.7 Test matrix and measurable exit gates

| Area | Minimum cases before phase exit |
|---|---|
| Planner | Complete brief; vague brief; conflicting constraints; missing critical information; malformed JSON; owner-edited decision preserved |
| Generation | Valid multi-file output; malformed extraction; truncated output; duplicate path; empty file; existing files preserved |
| Patch chat | Scoped edit; out-of-scope path; delete proposal; rejected proposal; accepted proposal; restore checkpoint |
| Gemini integration | Mocked success; 400/401/403/429/5xx; network failure; empty candidate; safety/block response; fallback model reported accurately |
| Preview | Empty project; valid static app; missing asset; runtime exception; refresh after patch; narrow viewport |
| Quality report | No tests; tests pass; tests fail; checks skipped; AI-only warning; deterministic evidence linked to file/command |
| Regression | Existing job-based CodeWorkspace generation, job files, ZIP export, settings/provider profiles, existing routes and tabs |

A phase exits only when its acceptance checks pass in automated tests and any manual checks are explicitly recorded as not run. Do not invent a pass result.

## 9. Current Gemini integration capability baseline

Based on repository inspection at the date above (recheck before implementation):

| Capability | Current status in app | Roadmap treatment |
|---|---|---|
| Gemini direct `generateContent` request | Present in `src/services/browserLLM.ts` | Reuse and test current path |
| System instruction | Present in request construction | Use for stable role/output contracts |
| JSON response MIME | Present when the caller asks for JSON, with compatibility fallback | Keep local runtime validation; do not treat MIME as schema validation |
| Gemini model discovery | Present | Respect selected/discovered model and report actual model |
| Runtime JSON schema constraint | Not established by current integration | Verify API/model support and add tests before using |
| Streaming generation | Not established in the current call path | Separate later phase; define cancellation/partial state first |
| Image/multimodal request payload | Not established in current call path | Later opt-in feature after implementation and consent UI |
| Gemini function calling | Not established end-to-end | Do not claim/use until complete tool loop exists |
| Gemini API key storage | User-managed provider profile in browser-side app | Never copy to generated artifact or server logs |

This matrix describes repository implementation, not a promise about all Gemini API models. Gemini API capabilities and model IDs change; discover and verify them at implementation time.

## 10. Owner decision defaults

To avoid blocking implementation on low-risk product choices, use these defaults unless the owner changes them:

1. **First project profiles:** static HTML/CSS/JavaScript, documentation/spec package, then React/Vite only after existing preview/build support is proven.
2. **Quality report placement:** an in-Studio panel plus an exportable Markdown report; keep deterministic results and advisory AI findings in distinct sections.
3. **AI edits:** always show diff and require explicit apply confirmation; checkpoint before applying.
4. **Clarification behavior:** ask only questions that can materially change architecture or delivery; otherwise record editable assumptions.
5. **Model routing:** use the selected provider/model. No hidden automatic switch. Any explicit fallback must be visible and report the model actually used.
6. **Multimodal:** defer screenshot input until text-based planning/build flow is reliable; then make image attachment explicit and opt-in.
7. **Build order:** Planner and plan approval first; project lifecycle/workspace second; Gemini multi-file generation and patching third; preview/evidence gates fourth; full regression acceptance fifth.

## 11. Suggested first AI Studio execution

Use this sequence in Google AI Studio's code assistant with the current repository/branch available to it:

1. Paste **Prompt A**. It must inspect the real tree/diff, report baseline results, identify mismatches with this roadmap, and stop before code changes.
2. Review the proposed SPEC-010 changes. SPEC-010 is DRAFT; explicitly approve or revise its scope before implementation. Never claim this roadmap itself changes the spec's status.
3. Once approved, paste **Prompt B** and complete focused tests, lint, and build. Review the diff before proceeding.
4. Continue with Prompts C–F one at a time, preserving the current branch and testing each milestone. Prompt G (CI) is a separate later task and should not block core Build Studio work.

Do not ask the code assistant to implement all phases in one oversized change. This sequencing makes architecture decisions and regressions reviewable. If the AI Studio session cannot access the repository or preserve the current branch, stop and use its supported repository workflow rather than pasting secrets or copying generated files blindly.

## 12. GitHub workflows and repository quality gates

GitHub Actions should provide deterministic, repeatable checks around changes made in Google AI Studio. The code assistant must inspect the workflows and lockfiles before proposing edits.

### Current repository observations (recheck before implementation)

- `.github/workflows/android-apk.yml` builds the web assets and Android APK and runs lint, but does not run the main Node test suite or DOM smoke suite. It uses `npm ci` while the repository currently contains `bun.lock` and no `package-lock.json`; this install strategy needs correction before relying on the workflow as a green quality gate.
- `.github/workflows/build-android-apk.yml` is a manual debug-APK build and similarly uses npm commands.
- `.github/workflows/scanner-feed.yml` runs scanner tests and a live scan, then has write permission to update feed/status files. Keep this operational data workflow separate from pull-request validation.
- `.github/workflows/android-apk.yml` currently generates a release signing key with fixed password literals in the workflow and publishes an APK/release from `main`. Review this before treating the artifact as a durable production release: use a stable signing key only through repository secrets, or restrict this workflow to debug artifacts until proper signing is configured. Never store a keystore or password in Git.
- The repository currently has no dedicated pull-request CI workflow that runs the core application checks as a required gate.

### Recommended workflow design

1. Add a pull-request/push CI workflow with read-only permissions by default. It should install from the repository's canonical lockfile using a frozen/immutable mode, then run lint, Node tests, build, scanner tests, and DOM smoke tests where the runner/browser setup is supported.
2. Keep Android build/release separate from core CI. Build release artifacts only with correctly configured signing secrets and only under an explicit release policy. Do not grant `contents: write` to ordinary test jobs.
3. Keep live scanner publishing separate from pull-request CI. Use concurrency control, minimal write permissions, and never let a forked pull request inherit secrets or write tokens.
4. Pin third-party Actions to reviewed immutable versions/SHAs where practical; keep `permissions` minimal; set job timeouts; avoid printing secrets or sensitive environment values.
5. Upload test reports/build artifacts for inspection, but do not publish a release from a feature branch.
6. Add branch protection/rulesets so required CI checks must pass before merge. Since the current work is on an Arena-managed branch, do not change branches or push from the code assistant prompt.
7. Consider GitHub CodeQL/code scanning and Dependabot after checking language coverage and repository settings. Treat their findings as additional signals, not substitutes for tests and review.
8. Use pull-request templates and issue templates to capture test evidence, scope, risks, and screenshots. These are low-risk process improvements that help review AI-generated changes.

Do not make Actions call Gemini merely to produce a second unverified opinion. Keep Gemini for planning/review inside the configured application flow; use GitHub Actions for deterministic lint, tests, builds, dependency/security scans, and artifact generation.

### Prompt G — Add dependable GitHub CI without changing release behavior

```text
Inspect the current GitHub Actions workflows, package manager files, lockfiles,
Android signing configuration, and repository branch rules before making changes.

The goal is to add dependable deterministic quality gates for changes produced in
Google AI Studio while preserving current release and scanner behavior unless a
specific defect is approved for correction.

Repository-specific facts to verify first:
- current workflows are under .github/workflows;
- the repository appears to have bun.lock but no package-lock.json, while existing
  workflows invoke npm ci;
- Android release workflow contains signing-key setup and release publishing;
- scanner-feed is an operational live-data workflow with write access.

Requirements:
1. Add a pull_request and default-branch push CI workflow with read-only permissions
   by default. Run the repository's canonical frozen-lockfile install, npm run lint,
   npm test, npm run build, and Python scanner tests. Add npm run test:dom only after
   confirming its browser/server setup works reliably on the hosted runner.
2. Select one package manager strategy consistent with the committed lockfile. Do
   not generate or commit a second lockfile merely to satisfy the workflow. Explain
   any required lockfile migration before changing it.
3. Keep live scanner-feed publishing separate from CI; fork PRs must not receive
   secrets or write permissions.
4. Keep Android packaging/release in a separate workflow/job. Never use a hardcoded
   signing password or an ephemeral release signing key for a durable published app.
   If stable signing secrets are not configured, build/upload a debug artifact or
   skip release publishing. Do not change release behavior silently.
5. Use least-privilege permissions, job timeouts, safe action versions, and artifact
   upload for test/build outputs. Do not expose secrets in logs.
6. Add a PR template with scope, tests run, risks, and screenshots when UI changes.
7. Do not add a Gemini call to CI. CI should provide deterministic checks.
8. Do not change branches, push, commit, deploy, or alter production secrets.

First report a minimal proposed workflow design and any release-signing decision
that requires owner input. Implement only changes that can be made safely without
that decision. Validate YAML/workflow configuration as available, run local
verification where possible, and document any hosted-runner behavior that cannot be
verified in this session.
```

## 13. Final calibrated order after repository audit

Read [`docs/REPOSITORY-AUDIT-2026-12-17.md`](REPOSITORY-AUDIT-2026-12-17.md) before starting implementation. Its verified findings and test baseline take precedence over any earlier roadmap order where they conflict.

### Gate 0 — Deployment safety (before any public exposure)

- Verify whether the Node relay or Supabase relay is deployed and whether server-side provider credentials are configured; never paste secret values into chat.
- Disable unused key-injecting relay paths or require actual auth and quotas before they can inject a provider secret.
- Fix the custom URL-fetch SSRF path before enabling it on a network-reachable server.
- Keep `/api/studio/run` personal/local until actual OS-level isolation exists.
- Remove fixed Android signing passwords; do not publish durable release APKs until stable protected signing credentials are configured.

These are conditional deployment risks. They do not displace the owner's personal-use quality goal, but they are mandatory before public exposure or release distribution.

### Priority 1 — Architecture and artifact quality

1. Finalize/approve SPEC-010 and start with the Architecture Planner.
2. Normalize requirements, assumptions, questions, constraints, alternatives, decisions, and acceptance criteria into a validated plan.
3. Replace arbitrary prompt truncation with structured decision-context handoff.
4. Replace model-authored certification and default passing scores with deterministic verification states.
5. Establish a small expert-reviewed evaluation set of actual project briefs and compare planner output against it.

### Priority 2 — Build Studio lifecycle and project-aware generation

1. Add one canonical project record and schema-versioned persistence while preserving existing freelance-job state.
2. Add plan approval, multi-file generation, scoped project chat, safe patch proposal, diff, owner confirmation, and checkpoints.
3. Improve supported static-web preview and check reporting.
4. Expand additional project profiles only after each has working generation, preview/run, and automated tests.
5. Defer multimodal screenshot input until the text-first workflow is reliable and explicit-consent handling is implemented.

### Priority 3 — Repository and release quality

1. Choose one package manager and commit its immutable lockfile; align README and GitHub Actions.
2. Add PR CI with least privilege; keep scanner publishing and release publishing separate.
3. Resolve dependency advisories from a committed lockfile and rerun all tests.
4. Reconcile stale state/task/feature/relay documentation without rewriting historical records.
5. Reduce bundle size and resolve the ineffective dynamic-import warning.
6. Decide the canonical Android project and quarantine/remove the legacy auto-bid script after owner review.

### Explicitly deferred

Billing/subscriptions, multi-user entitlements, production-scale infrastructure, general rate limiting, public arbitrary-code execution, automatic provider-key hosting, and autonomous bid submission remain outside this personal-use upgrade unless the owner explicitly changes direction.
