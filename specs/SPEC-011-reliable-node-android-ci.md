# SPEC-011 — Reliable Node and Android CI Builds

- **Status:** APPROVED
- **Version:** 1.0.0
- **Scope:** Root Node dependency locking and the GitHub Actions workflows that install root dependencies, verify the app, build release bundles, and build Android APKs.

## 1. Problem

The repository has a `bun.lock` but no npm lockfile. Four workflows configure `actions/setup-node` with npm caching, which fails before their jobs can install dependencies. Those workflows also use `npm ci`, although the repository documents that dependency installation requires `--legacy-peer-deps`.

## 2. Goals

1. Make dependency installation deterministic and compatible with the package manifest and its peer-dependency configuration.
2. Ensure every workflow that installs root Node dependencies uses a lockfile supported by its package manager and cache configuration.
3. Allow CI verification, release packaging, and Android APK builds to proceed through their existing checks and artifact steps.
4. Preserve the existing release and publication boundaries; do not change which branches publish stable APK releases.

## 3. Requirements

### R1 — Reproducible root dependency installation
Provide and maintain a committed root lockfile that is consistent with `package.json`. Use the same peer-dependency resolution policy for lockfile generation and clean CI installs.

### R2 — Workflow consistency
Update every workflow that installs root dependencies to use the repository's chosen lockfile and install command. Dependency caching must not fail due to a missing lockfile.

### R3 — Android APK build
The Android release workflow must run dependency installation, lint, web build, Capacitor sync, and Gradle release assembly before uploading the generated APK. Build failures must remain visible as failed workflow runs.

### R4 — Other build pipelines
The CI verification, debug APK, and multi-target release workflows must continue to perform their existing checks and produce their expected artifacts.

## 4. Acceptance Criteria

- Clean CI dependency installation succeeds from a fresh checkout without relying on an untracked lockfile or pre-existing `node_modules`.
- The root npm lockfile is recognized by the configured npm cache.
- Lint, tests, and production web build can run after installation.
- Both Android APK workflows reach Gradle assembly and upload an APK when the Android build succeeds.
- The multi-target release workflow can run its existing packaging commands.
- Stable release publication remains restricted to its existing main-branch condition.

## 5. Verification Plan

- `npm ci --legacy-peer-deps`
- `npm run lint`
- `npm test`
- `npm run build`
- Run the Android release/debug Gradle assembly in CI and confirm the APK artifact exists.
- Run the multi-target release build commands in CI.
