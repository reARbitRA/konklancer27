# SPEC-010 — Generated Artifact Quality and Evidence-Based Verification

- **Status:** DRAFT
- **Version:** 0.2.0
- **Owner direction:** Prioritize the quality, correctness, and reviewability of architectures and deliverables generated for freelance projects. Defer subscription billing, multi-user production readiness, and general rate-limit work.
- **Scope:** `src/types.ts`, `src/services/architecturePlanner.ts`, `src/services/deliveryEngine.ts`, `src/services/arbiterEngine.ts`, `src/services/browserLLM.ts`, `server/sandboxRunner.ts`, `src/components/CodeWorkspace.tsx`, `src/components/workspace/ArchitecturePlannerPanel.tsx`, `src/components/workspace/StudioRunnerPanel.tsx`, `server/architecturePlanner.test.ts`, and relevant documentation/UI copy. The expanded personal-use Build Studio roadmap and sequential Google AI Studio prompts are documented in [`docs/GEMINI-BUILD-STUDIO-ROADMAP.md`](../docs/GEMINI-BUILD-STUDIO-ROADMAP.md).

## 1. Problem

Konklancer generates an architecture proposal, technical specification, and multi-file deliverable using sequential LLM calls. It can inspect, execute, and attempt to repair generated files, but currently the user-facing flow can imply stronger guarantees than the available evidence proves. Static heuristics and an LLM-generated audit are not sufficient to certify production readiness or absence of defects.

## 2. Goals

1. Improve the consistency and completeness of generated project architecture and source artifacts.
2. Validate generated deliverables using reproducible, language-appropriate checks wherever feasible.
3. Make verification evidence, limitations, and unresolved issues visible to the user.
4. Ensure no output is labelled as bug-free, production-certified, or fully verified solely because an LLM says so.
5. Preserve the personal-use workflow and direct-provider configuration; do not introduce shared provider credentials.

## 3. Non-goals / Deferred

- Subscription billing, entitlement enforcement, and commercial multi-tenant storage.
- General API rate limiting or production-scale queueing.
- Publicly exposing the app or sandbox as an untrusted-code execution service.
- Guaranteeing that generated code is defect-free or production-ready for every context.
- Migrating the direct-provider LLM path to a gateway.

**Safety boundary:** Until OS/container-level isolation is designed and implemented under a separate approved specification, the current runner must be treated as a local/personal-use feature and must not be advertised as a secure public execution service. This specification does not claim to harden the runner against hostile code.

## 4. Requirements

### R1 — Structured Architecture Plan, requirements, and traceability
Before generating code in Build Studio, produce a schema-versioned, runtime-validated `ArchitecturePlan` derived from the actual brief: project goal, users and journeys, functional requirements, explicit non-goals, stated constraints, data/entities/roles/sensitivity, non-functional requirements (strictly distinguished as stated vs. explicit assumptions), assumptions, and targeted clarifying questions where missing facts could materially alter the architecture. For non-trivial projects, compare at least two genuinely viable architecture options across fit, effort, maintainability, operational burden, security, cost, and migration risk, then recommend one with rationale, technology justifications, module boundaries, key interfaces/data model, deployment approach, testing strategy, risks, and staged roadmap. Keep unsupported versions, prices, or SLAs explicitly unknown.

### R2 — Plan editing, explicit approval gate, and stage continuity
Allow the owner to review, edit, answer clarifying questions on, and explicitly approve the `ArchitecturePlan` in the UI, persisting edits with the job/project record. Any owner edit after approval must clear prior approval and require re-approval. Code generation must block execution when given an unapproved plan, and once approved must pass a structured, bounded decision summary (`buildApprovedPlanGenerationContext`)—not arbitrary character slicing—into technical-specification and implementation stages, reporting absent or malformed stage artifacts cleanly.

### R3 — Artifact integrity
Validate extracted paths, duplicate paths, empty/invalid artifacts, required project manifests, and file-to-file references before presenting a package as complete. If extraction fails, clearly label the response as a text fallback rather than a multi-file implementation.

### R4 — Deterministic verification gates
For supported languages, run available syntax/type/build/test checks against the generated package. Report each check as passed, failed, skipped, or not applicable. A missing test suite must never be reported as a passing test suite. Do not install arbitrary dependencies or execute package lifecycle scripts as part of verification.

### R5 — Evidence-backed audit
Separate deterministic tool findings from LLM review comments. Every deterministic finding should include evidence such as file, line, command, and output. LLM review must be labelled advisory and cannot independently certify production readiness. A remediation is marked complete only after the changed artifact is revalidated by the relevant checks.

### R6 — Repair loop limits and regressions
When repair is enabled, limit the number of attempts, preserve the pre-repair version, show changed paths and a concise diff/summary, and rerun the relevant checks. If a repair introduces a new failure or cannot be verified, preserve the result and report it honestly rather than claiming success.

### R7 — Quality report and language
Provide a concise quality report with: generated artifacts, checks run, checks skipped, test counts where reliably available, findings, assumptions, model/provider metadata where safe, and limitations. Replace absolute claims such as “bug-free” or “guaranteed production-ready” with evidence-specific language.

### R8 — Test coverage
Add tests for stage-output parsing, malformed/missing artifacts, path validation, status classification for skipped checks, audit evidence labeling, and repair/revalidation behavior. Tests must not require real provider credentials or make live provider calls.

## 5. Acceptance Criteria

- An unapproved `ArchitecturePlan` cannot be used to trigger Build Studio code generation; owner edits persist across reloads and invalidate stale approval.
- A non-trivial brief produces at least two genuinely viable options, explicit assumptions/questions for incomplete briefs, and validated structured fields without fabricated versions or guarantees.
- Malformed or incomplete planner output fails validation explicitly rather than passing silent mock defaults into generation.
- A generation result with no discovered test files is explicitly shown as “tests not present/skipped,” never “tests passed.”
- Syntax checks, tests, and builds are reported independently and with their command/result where available.
- An LLM-only audit cannot produce a certified/production-ready status without the deterministic checks required by the selected project type.
- A failed artifact extraction is not represented in the UI as a complete multi-file project.
- Repair status is only successful when the modified files pass applicable rerun checks; otherwise the unresolved state is visible.
- The generated quality report distinguishes assumptions, skipped checks, test evidence, and advisory AI findings.
- Automated tests cover the new behavior, and existing verification commands remain green.
- No provider secret is embedded, requested in chat, or committed.

## 6. Verification Plan

- `npm run lint`
- `npm test`
- `npm run test:dom`
- `npm run test:scanner`
- Add focused tests for generation artifact validation and quality-report behavior.
- No live provider call is required; use mocked provider responses and fixture projects.

## 7. Open Questions

1. Which generated languages are in the first quality-gate release: Python and JavaScript/TypeScript only, or also HTML/CSS and spreadsheets?
2. Should the quality report be a generated file inside the package, a UI panel, or both?
3. Should repair be user-confirmed before applying changes, or remain automatic with versioned rollback?
4. What project types should be explicitly marked “manual expert review required” by default?
