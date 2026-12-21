---
id: T-010
title: Fixing reliable Node and Android CI builds
spec: SPEC-011
status: DONE
branch: feat/T-010-reliable-ci-builds
verification: "npm ci --legacy-peer-deps && npm run lint && npm test && npm run build; verify both Android APK workflows upload an APK"
---
## Scope
- Add the root npm lockfile using the documented peer-dependency policy.
- Update root-dependency workflows so npm caching and clean installs use that lockfile consistently.
- Verify APK, CI, and multi-target release build paths without changing stable-release publication rules.

## Completed
- Added `package-lock.json`, updated npm-based workflows to use the documented `--legacy-peer-deps` policy, and fixed the preview target type/import errors that blocked lint and APK builds.
- Updated README setup guidance to use reproducible npm installation.
- Verified `npm ci --legacy-peer-deps`, `npm run lint`, 189 unit tests, `npm run build`, `npm run build:all`, `npm run test:dom` (102/102), and `npx cap sync android`.
- Hosted production and debug Android APK workflows both completed successfully and uploaded valid APK ZIP archives (3,723,922 bytes release; 4,662,206 bytes debug).
- Hosted multi-target release workflow completed successfully and uploaded its bundle.
- Stable APK publishing was skipped on the feature branch as intended.
- PR-triggered CI and push-triggered APK runs returned GitHub `action_required` without starting jobs; workflow_dispatch runs for both APK workflows and release packaging passed.
