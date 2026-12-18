# Konklancer Repository Review — 2026-12-17

- **Repository/branch:** `reARbitRA/konklancer27`, `arena/d1a548f9-konklancer27`
- **Purpose:** Record actionable defects and upgrade priorities before the owner pushes/merges the documentation roadmap.
- **Scope:** Static review of tracked-file inventory, primary application/service/server/scanner/auth/AI/Android/Actions paths, repository documentation and specifications; automated baseline checks recorded below.
- **Important scope limit:** This report is a repository-wide risk/architecture review, not a claim that every line of all 306 tracked entries, binary image, generated Android resource, or vendored wrapper file was individually inspected. Binary assets cannot meaningfully receive a source line-by-line review. The concrete findings below cite inspected source lines and should be treated as verified observations; unmentioned files are not implicitly certified defect-free.
- **No product code was changed for this audit.** The roadmap/spec documentation changes remain in the working tree.
- **Coverage accounting:** The tracked-file inventory contains 306 paths. The review inspected high-risk application flows and associated tests/configuration, but did not perform a literal line-by-line read of all 306 paths. Binary images, generated `dist/` output, Android generated/wrapper resources, and every historical document were not individually audited. This report records findings discovered in reviewed paths; absence of a finding is not a clean bill of health.

### Review coverage map

| Area | Reviewed | Coverage boundary |
|---|---|---|
| React app and Build Studio | Main app, CodeWorkspace, generation/delivery, ARBITER, Markdown rendering, provider client, storage/safety utilities | Not every component/style line or every browser interaction |
| Node server and APIs | Auth guard, relay, URL scraper/security, sandbox runner, scanner bridge, representative routes and tests | No live hosted deployment or adversarial penetration test |
| Scanner | Python parser/taxonomy/scan paths and test suite | No authenticated live platform accounts or exhaustive live source scan |
| AI/provider integrations | Client request/default handling, server relay/key injection, prompt/output handoff | No live provider calls; no provider secret inspection |
| Android | Root manifest/build/signing workflows and mobile wrapper metadata | No Android SDK release build/device testing; wrapper parity not exhaustive |
| CI/repository | Workflows, package scripts, Bun/npm lockfile relationship, selected Forge/docs/specs | No hosted Actions run; not every historical document reconciled |
| Assets and generated output | Inventory only where binary/generated | No pixel-by-pixel asset, accessibility, or visual review |

## Executive summary

The repository is a substantial personal-use application with a broad feature set and meaningful automated tests. The recorded baseline is healthy for TypeScript and unit tests, and the scanner and DOM flows passed when their required environment was present. Dependency versions are represented by a committed `bun.lock`, but the workflows use `npm ci` without a compatible npm lockfile; installation is therefore inconsistent, rather than wholly unlocked. The production bundle is very large, and some operational documentation/state is stale.

The highest-risk issues are conditional on exposing or deploying the service: API authentication is optional; relay code can inject server-side model credentials; the custom URL fetch route does not use the existing SSRF validator; and the Studio runner executes generated programs as ordinary child processes rather than inside an OS-level sandbox. The Supabase relay source also disables JWT verification and does not itself enforce an application credential. These paths require deployment/configuration verification before public exposure.

The most important quality issue for the owner's stated goal is that the architecture and ARBITER stages use model-authored text as if it were verification. `deliveryEngine.ts` truncates earlier decision documents before passing them to later stages; `arbiterEngine.ts` defaults a missing score to 95 and can return `CERTIFIED` based on the AI-produced report. The feature direction is strong, but those status semantics need replacing with evidence-based planning and checks.

## Findings (ordered by priority)

### R-01 — Server-side LLM relay can use configured provider keys without a required app-level auth gate

- **Severity:** Critical if the Node service is reachable from untrusted networks and has provider keys configured; otherwise latent deployment risk.
- **Evidence:** `server.ts:82-99` installs the API guard, but `server/apiAuth.ts` explicitly allows requests when `KONKLANCER_API_TOKEN` is absent. `server.ts:1350-1403` exposes `/api/llm/relay`; it accepts caller-selected requests to an allow-listed provider and injects server-side credentials at `1370-1387`. The allow-list restricts destinations, not who can consume the keys or how much.
- **Impact:** Unauthenticated callers can potentially spend configured AI-provider quota and use server-managed keys. API-token query-string support in `server/apiAuth.ts` can also leak tokens through URLs/logging.
- **Action:** For any hosted deployment, fail closed on credential-injecting endpoints; require verified user/app authorization, enforce per-user/provider budget and request limits, remove query-token authentication, narrow methods/paths/body sizes, and keep keys exclusively server-side. For the owner's local-only deployment, do not expose the service publicly and verify the environment flag is enabled.
- **Verification limit:** This review did not query Vercel/Supabase deployment state or inspect secret values.

### R-02 — Supabase relay function is configured as unauthenticated and can inject provider secrets

- **Severity:** Critical if deployed with provider secrets; deployment state unknown.
- **Evidence:** `supabase/functions/konklancer-relay/index.ts:17` documents `verify_jwt: false`; request handling at `150-245` validates JSON and an upstream hostname allow-list but does not validate an app token/user session before forwarding. `injectServerKeys` at `95-145` can add provider keys from function secrets. CORS origin checks at `55-85` are browser policy, not server-side authentication; non-browser clients are not constrained by CORS.
- **Impact:** If deployed and secrets are present, external callers may invoke a credential-backed relay and consume provider quota.
- **Action:** Confirm whether this function is deployed. If not used by the current direct-provider path, disable/remove it and its secrets as a separately approved cleanup. If it remains, require verified Supabase JWT or a strong app credential, authenticate before key injection, restrict methods/paths, apply quotas, and test direct non-browser invocation.

### R-03 — Arbitrary URL fetch path does not call the existing SSRF validator

- **Severity:** High when API is reachable beyond the trusted local machine.
- **Evidence:** `server.ts:1432-1439` passes caller-supplied `url` directly to `fetchAndParseUrl`. `server/urlScraper.ts:241-265` only checks the `http(s)` prefix and then fetches it; there is no call to `validateExternalEndpointUrl` there. The repository has `server/urlSecurity.ts`, already used by custom LLM endpoint validation, but not by this scraper path.
- **Impact:** The endpoint may be used to make the server request internal/private addresses or metadata services (subject to fetch/runtime behavior and network access). The endpoint also persists parsed results into the scanner feed.
- **Action:** Parse and validate the destination, block private/reserved DNS results, revalidate redirects and final destination, enforce response/content-size/time limits, and add tests for loopback/private/IPv6-mapped/metadata/redirect cases. Do not rely on an API token alone as an SSRF mitigation.

### R-04 — Studio “sandbox” is process isolation only, not a hostile-code sandbox

- **Severity:** High if exposed to untrusted users; medium for a single-owner local tool.
- **Evidence:** `server/sandboxRunner.ts:154-168` constructs a reduced environment and `177-220` spawns a child process with `shell:false`; `504-547` writes to a temporary directory and applies path/file/size caps. These are useful controls, but there is no container, namespace, seccomp/AppArmor profile, OS user separation, network denial, filesystem jail, or memory/CPU quota in this runner. `server.ts:1571+` exposes it at `/api/studio/run`, behind only the optional global API guard.
- **Impact:** A malicious generated or user-provided script runs with the server process's OS permissions; it may access files/network available to that account or create resource pressure beyond the app's simple timeout.
- **Action:** Keep the runner personal/local and never market it as safe for public arbitrary code. Before public use, implement a separately reviewed container/VM boundary, non-root user, read-only/minimal filesystem, no network by default, cgroup limits, process-tree cleanup, and authenticated quotas.

### R-05 — Release APK signing uses fixed password defaults and an ephemeral fallback key

- **Severity:** High for durable/public Android releases.
- **Evidence:** `.github/workflows/android-apk.yml:60-75` creates a signing key with literal `konklancer2026` passwords if the file is absent. `android/app/build.gradle:19-35` repeats the same password defaults when environment variables are absent. The workflow publishes an APK/release from `main` at lines 100 onward.
- **Impact:** The signing credentials are public in source. An ephemeral generated key also changes between runners, which can prevent seamless update installation; a compromised signing identity cannot be treated as a durable release key.
- **Action:** Remove all hardcoded signing-password fallbacks. Until a stable keystore and passwords are provisioned as protected GitHub secrets, build/upload debug APKs only and skip release publication. Move write permissions into a narrowly scoped release job and keep ordinary verification jobs read-only.

### R-06 — Android manifest permits cleartext traffic and app backup

- **Severity:** Medium; review before distributing an APK containing user/API credentials.
- **Evidence:** `android/app/src/main/AndroidManifest.xml:4-6` sets `allowBackup="true"` and `usesCleartextTraffic="true"`.
- **Impact:** Cleartext HTTP may expose traffic when non-HTTPS endpoints are configured; backups can include app data depending on Android/device configuration. This is notable because provider credentials are stored on-device (with existing UI disclosure).
- **Action:** Set cleartext traffic off for release builds, use HTTPS-only network security configuration, review backup/data-extraction rules, and test the actual Capacitor server origin requirements before changing the manifest.

### R-07 — GitHub install workflow is not reproducible and `npm ci` is incompatible with the committed Bun lockfile

- **Severity:** High for CI reliability; medium for dependency supply-chain control.
- **Evidence:** Root contains `bun.lock` and no `package-lock.json` or npm shrinkwrap. `.github/workflows/android-apk.yml:53-58` and `build-android-apk.yml` use `npm ci`. `package.json` uses semver ranges and no enforced package-manager version. `npm ci` requires a compatible npm lockfile.
- **Impact:** Workflows can fail at dependency installation; an exact dependency graph exists in Bun's lockfile but the current npm workflow does not consume it.
- **Action:** Prefer adopting the existing `bun.lock` consistently: pin Bun in CI/docs and use frozen-lockfile installation, after verifying native scripts/platform compatibility. Alternatively migrate deliberately to npm and commit `package-lock.json`; do not keep competing lockfiles.

### R-08 — Temporary npm resolution has dependency advisories; audit is not yet reproducible against the canonical lockfile

- **Severity:** Medium; no High/Critical advisory was reported in this review's temporary npm resolution.
- **Evidence:** `npm install --legacy-peer-deps --no-package-lock --ignore-scripts` reported 5 findings. A temporary npm lockfile-based audit (generated outside the repo) reported 1 low and 4 moderate advisories, including `css-what`/`cheerio-select` and `esbuild` ranges. Installed resolution included `cheerio@1.2.0`, `cheerio-select@2.1.0`, `css-select@5.2.2`, `css-what@6.2.2`, `esbuild@0.27.7`. `npm audit` in the repository itself fails with `ENOLOCK` because no npm lockfile exists; the repo does track `bun.lock`, which this npm audit did not analyze.
- **Impact:** The temporary npm graph is not necessarily the same as Bun's committed graph. Advisory reachability/severity in the application needs review, not blind upgrades.
- **Action:** Audit the actual canonical manager/lockfile after resolving R-07; inspect advisory details and reachability, update safe compatible versions, then run the full suite. Do not use `npm audit fix --force` blindly.

### R-09 — ARBITER can manufacture a passing score and “CERTIFIED” verdict from its own prose

- **Severity:** High for output trust/claims.
- **Evidence:** `src/services/arbiterEngine.ts:267-281` uses the model-authored audit markdown; when no score is parsed it defaults to 95. `284-296` maps that score and a narrow local critical-finding count to `CERTIFIED`. The model prompt explicitly requests a quality certificate and production stamp at `230-244`.
- **Impact:** Missing/ambiguous score text can become 95, and passing a few heuristics can be mistaken for validated production quality. The finding list is not derived from executed build/test results.
- **Action:** Remove the default passing score and certificate language. Make status a deterministic summary of checks actually run; label LLM findings advisory and cite evidence. A missing check is `skipped`/`not run`, never a pass.

### R-10 — Static inspection is heuristic, not a robust code-quality validator

- **Severity:** Medium.
- **Evidence:** `src/services/arbiterEngine.ts:62-79` checks TODO/pass by string matching; `81-113` extracts Python imports with regex and compares raw package names to `requirements.txt`; `116-139` similarly scans JS/TS text. This misses AST cases, package-name/import-name mapping, dependency groups, dynamic imports, and false positives in comments/strings.
- **Impact:** The report can both miss defects and flag valid code. It should not be treated as a definitive quality gate.
- **Action:** Replace the broad claims with language-specific real tools where available (syntax/typecheck/lint/dependency manifests) and keep string heuristics as explicitly low-confidence hints. Add false-positive/negative fixtures.

### R-11 — Architecture pipeline truncates decisions and gives models incompatible quality mandates

- **Severity:** High for the owner's core goal (architecture/output quality).
- **Evidence:** `src/services/deliveryEngine.ts:201-215` sends only `stage1Doc.slice(0, 2200)` into Stage 2; Stage 3 uses only 1,800 characters of Stage 1 and 2,200 of Stage 2 at `248-253`. Stage 3 asks the model for “zero bugs” and “100% production” claims at `234-272`, but there is no deterministic basis for those promises. The prompt explicitly refers to “Claude Artifacts Format” while the configured provider may be Gemini (`277-284`).
- **Impact:** Critical architecture decisions, requirements, and interfaces may be cut off; a provider-specific response format can fail or fall back into one Markdown file; quality language encourages unsupported overclaiming.
- **Action:** Implement the structured, versioned ArchitecturePlan and decision record in SPEC-010; validate it locally; propagate required fields rather than string slices; use provider-neutral artifact contracts; verify actual generated files. Evaluate against a curated set of real project briefs and expert-reviewed expected decisions.

### R-12 — Markdown links from generated/user content are not protocol-allowlisted

- **Severity:** Medium/needs focused security test.
- **Evidence:** `src/components/workspace/MarkdownView.tsx:32-44` parses Markdown links and assigns the extracted target directly to `href` with a new tab. `rel="noopener noreferrer"` is present, but no explicit `https:`/`http:`/`mailto:` protocol validation is visible.
- **Impact:** Model/user-provided Markdown can create unsafe or misleading links. React/browser handling may mitigate some schemes, but the component itself does not enforce a safe URL policy.
- **Action:** Add a URL parser/allowlist and tests for `javascript:`, `data:`, protocol-relative links, malformed URLs, and safe HTTPS links; render unsafe targets as text.

### R-13 — Development server and Socket.IO are permissive; global API guard can be disabled

- **Severity:** Medium for personal local use; high if the development server is exposed.
- **Evidence:** `vite.config.ts` uses `host: '0.0.0.0'` and `allowedHosts: true`; `server.ts:58-67` creates Socket.IO with `origin: '*'`; `server/apiAuth.ts` allows all API calls when no valid `KONKLANCER_API_TOKEN` is configured. This can be intentional for local preview, but is not a secure hosted default.
- **Impact:** Network-reachable dev/API surfaces can be invoked by other hosts; socket-triggered scans and expensive endpoints have no per-user rate control.
- **Action:** Keep personal-only deployments private. Use explicit host/origin configuration and fail-closed auth for hosted mode. Separate preview compatibility settings from production security settings.

### R-14 — Legacy automation script contradicts product safety boundary

- **Severity:** Medium for repository clarity and platform-policy risk.
- **Evidence:** `freelance_pro_engine.py:1-25` describes stealth/zero-touch automation and sets `AUTO_BID=True`; `41-60` defines bid selectors; `118+` connects to a local Chrome CDP session. README/scanner docs warn not to run it, and the current product says it does not submit bids.
- **Impact:** Public-repo users may run a stale script that can act on logged-in accounts or violate platform terms; its presence conflicts with the current read-only product narrative.
- **Action:** Decide whether to remove it, move it to a clearly quarantined archive with an explicit non-executable warning, or delete it after owner approval. Ensure no npm/start workflow invokes it.

### R-15 — Repository operating-state documents are stale and refer to a different repo/branch history

- **Severity:** Medium for future AI-assisted changes and handoffs.
- **Evidence:** `.forge/STATE.md` describes branch `arena/8bfff631-konklancer2`, PR #9, and 2026-10-28 work; the current branch is `arena/d1a548f9-konklancer27`. `docs/FEATURE-MATRIX.md`, `docs/AUDIT-2026-10-10.md`, `docs/LIVE-VERIFICATION-FA.md`, `.forge/TRACE.md`, and task folders contain historical statuses/spec references that do not consistently match the current implementation. SPEC-010 is DRAFT and is not yet approved.
- **Impact:** Code assistants can follow stale deployment, provider, branch, or task instructions and report obsolete feature status as current.
- **Action:** After owner approval of the new scope, update the live state/feature matrix and mark historical audit notes as historical. Do not rewrite immutable historical decisions; add a dated current-state handoff and reconcile task/spec status.

### R-16 — Oversized production JavaScript bundle and ineffective dynamic import

- **Severity:** Medium (performance/maintainability).
- **Evidence:** `npm run build` outputs `dist/assets/index-*.js` at approximately 2.62 MB minified / 668 KB gzip and warns that chunks exceed 500 KB. It also reports the `deliveryEngine.ts` dynamic import is ineffective because the module is statically imported elsewhere.
- **Impact:** Slow cold loads and costly mobile data/low-memory WebView experience; current lazy-loading intent does not split the module.
- **Action:** Analyze bundle composition; split routes/heavy tools (editor, charts, ZIP, AI studio) at component boundaries; remove or correct ineffective dynamic imports; establish a bundle budget and verify with production build.

### R-17 — User-facing product metadata and historical implementation text are inconsistent

- **Severity:** Low-to-medium (trust/documentation).
- **Evidence:** `index.html:6-9` still brands the app “FreelanceFlow AI” and describes automatic delivery, while current README says bids and delivery are not automated. `mobile/README-fa.md` documents an APK without API authentication; root Android config differs from the `mobile/` wrapper/config. `docs/RELAY.md` and `docs/AUTH.md` contain older deployment/provider guidance.
- **Impact:** Users and future maintainers can misunderstand the current safety boundary and which Android project/workflow is canonical.
- **Action:** Choose the canonical Android path, mark obsolete wrapper docs, align metadata/store copy with implemented features, and reconcile relay/auth docs after the approved direct-provider direction.

## Automated verification performed

Dependencies were installed locally with `npm install --legacy-peer-deps --no-package-lock --ignore-scripts`; no package lock was created or committed. Python test dependencies were installed into an ignored local `.venv`.

| Check | Result | Notes |
|---|---|---|
| `npm run lint` | PASS | `tsc --noEmit` |
| `npm test` | PASS | 175 tests passed, 0 failed |
| `npm run build` | PASS with warnings | 2.62 MB JS bundle; ineffective dynamic import noted above |
| `npm run test:dom` | PASS | 102/102 checks when server was running on port 24678; first attempt failed because its expected server was not started |
| `.venv/bin/python -m pytest -q scanner/tests` | PASS | 58 tests passed |
| Dependency audit | INCOMPLETE / findings | Temporary lockfile audit: 1 low + 4 moderate; repo-native npm audit fails `ENOLOCK` without a committed npm lockfile |
| Live provider, OAuth, Supabase deployment, platform scans | NOT RUN | No secrets/live external services used |
| Android release build | NOT RUN | Android SDK/signing configuration not validated in this environment |
| Browser visual audit | NOT RUN | `npm run test:visual` not run; no confirmed Chromium path provided |

## Calibrated roadmap: do these in this order

### Gate 0 — Resolve deployment safety before any public exposure

1. Confirm whether the Node service or Supabase relay is deployed and whether server-side provider keys exist there; do not share secret values in chat.
2. Disable credential-injecting relays that are not needed by the current direct-provider flow, or require real auth before any key injection.
3. Fix SSRF in `/api/scraper/fetch-url`; keep the Studio runner local/personal and not public.
4. Remove hardcoded Android signing credentials and prevent release publication until a stable protected signing key is configured.

These are conditional exposure risks; for the owner's local-only workflow, keep the service private and do not expose it as a public endpoint.

### Phase 1 — Make the architecture planner expert and traceable

1. Approve and finalize SPEC-010.
2. Normalize brief → requirements, constraints, assumptions, unknowns, acceptance criteria.
3. Compare viable architecture options using project-specific criteria; explain languages, runtimes, frameworks, data stores, libraries, trade-offs, and rejection reasons.
4. Produce a validated ArchitecturePlan, let the owner edit/approve it, and pass its decision record intact to code generation.
5. Create a small golden set of real project briefs and have an experienced engineer review expected architecture choices.

### Phase 2 — Make generated code/quality reports evidence-based

1. Replace LLM-authored CERTIFIED/default-95 logic with deterministic check states.
2. Validate files, manifests, imports, paths, and truncation/extraction status.
3. Run supported syntax/type/lint/build/test checks and label skipped/missing checks explicitly.
4. Keep AI review advisory, tie findings to evidence, and revalidate after repairs.
5. Add regression tests for failures, malformed output, missing tests, partial responses, and repair rollback.

### Phase 3 — Build Studio expansion

1. Create/resume projects from a brief or freelance job using one canonical project state.
2. Add plan-first generation, multi-file operations, diff review, explicit apply, and checkpoints.
3. Improve supported static web preview and project-aware chat.
4. Add additional project profiles only after the full generate/run/preview/test workflow is verified for each.
5. Add optional screenshot-to-UI input only after Gemini request support, explicit consent, and privacy controls are implemented.

### Phase 4 — Repository quality and release reliability

1. Choose one package manager and commit its frozen lockfile.
2. Add pull-request CI with read-only permissions: install, lint, unit tests, build, scanner tests, and DOM checks with a reliable server/browser setup.
3. Keep live scanner data publishing separate; tighten its write permissions and fork-PR boundaries.
4. Run a lockfile-based dependency audit and update advisories deliberately.
5. Align Android wrappers, release signing, README, feature matrix, `.forge/STATE.md`, task statuses, and current provider docs.
6. Reduce bundle size and remove obsolete legacy automation after owner decision.

### Deferred until explicitly requested

Billing/subscriptions, multi-user entitlements, production-scale infrastructure, general rate limiting, public execution of arbitrary code, automatic provider-key hosting, and autonomous bid submission remain outside the current personal-use quality roadmap.

## Review conclusion

The project has a strong base for a personal engineering tool: core TypeScript checks, the Node test suite, DOM acceptance checks, and scanner tests pass. The highest-value next work is not adding more prompt adjectives or features. It is: (1) correct the conditional exposure risks, (2) make architecture choices structured and editable, (3) make generated-code checks reproducible and evidence-backed, and (4) then integrate those capabilities into Build Studio. The roadmap in `docs/GEMINI-BUILD-STUDIO-ROADMAP.md` should be treated alongside this audit; the audit's Gate 0 and phase ordering supersede any earlier order where they conflict.
