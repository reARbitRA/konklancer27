---
id: T-010
title: Fixing reliable Node and Android CI builds
spec: SPEC-011
status: DOING
branch: feat/T-010-reliable-ci-builds
verification: "npm ci --legacy-peer-deps && npm run lint && npm test && npm run build; verify both Android APK workflows upload an APK"
---
## Scope
- Add the root npm lockfile using the documented peer-dependency policy.
- Update root-dependency workflows so npm caching and clean installs use that lockfile consistently.
- Verify APK, CI, and multi-target release build paths without changing stable-release publication rules.

## Status
- SPEC-011 approved by the owner; implementation and CI verification are in progress.
