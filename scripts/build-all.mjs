/**
 * Unified multi-target build orchestrator for Konklancer.
 * Runs: web build -> standalone HTML -> release ZIP -> Manifest V3 extension -> build manifest.
 */
import { execSync } from 'node:child_process';

const steps = [
  { name: 'Web Bundle (Vite + CSS Modernize)', cmd: 'npm run build' },
  { name: 'Standalone Single-File HTML', cmd: 'node scripts/build-standalone-html.mjs' },
  { name: 'Release ZIP + SHA-256', cmd: 'node scripts/package-release-zip.mjs' },
  { name: 'Browser Extension (Manifest V3)', cmd: 'node scripts/build-extension.mjs' },
  { name: 'Build Manifest (metadata + checksums)', cmd: 'node scripts/build-manifest.mjs' },
];

const startedAt = Date.now();
for (const step of steps) {
  console.log(`\n=== [build:all] ${step.name} ===`);
  execSync(step.cmd, { stdio: 'inherit' });
}

const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
console.log(`\n=== [build:all] Completed all 5 targets in ${elapsed}s ===`);
