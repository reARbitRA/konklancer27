/**
 * Generates `release/build-manifest.json` summarizing every artifact
 * produced in the current build along with SHA-256 checksums, sizes,
 * toolchain versions, and git metadata.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
const releaseDir = path.resolve('release');
fs.mkdirSync(releaseDir, { recursive: true });

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function artifactInfo(relPath) {
  const full = path.resolve(relPath);
  if (!fs.existsSync(full)) return null;
  const stat = fs.statSync(full);
  return {
    path: relPath,
    sizeBytes: stat.size,
    sizeKB: Number((stat.size / 1024).toFixed(1)),
    sha256: stat.isFile() ? sha256(full) : null,
  };
}

let gitCommit = 'unknown';
let gitBranch = 'unknown';
try {
  gitCommit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  gitBranch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();
} catch {
  // Ignore if git metadata is unavailable
}

const manifest = {
  app: pkg.name,
  version: pkg.version,
  builtAt: new Date().toISOString(),
  git: {
    branch: gitBranch,
    commit: gitCommit,
  },
  toolchain: {
    node: process.version,
    react: pkg.dependencies?.react || null,
    vite: pkg.dependencies?.vite || null,
    tailwindcss: pkg.devDependencies?.tailwindcss || null,
    typescript: pkg.devDependencies?.typescript || null,
    capacitor: pkg.dependencies?.['@capacitor/core'] || null,
    genai: pkg.dependencies?.['@google/genai'] || null,
    supabase: pkg.dependencies?.['@supabase/supabase-js'] || null,
  },
  targets: {
    webDist: artifactInfo('dist/index.html'),
    standaloneHtml: artifactInfo('release/KonkLancer-Tablet-App-v3.html'),
    releaseZip: artifactInfo('release/zip/KonkLancer-Tablet-App-v3.zip'),
    chromeExtension: artifactInfo('release/extension/manifest.json'),
    dockerFile: artifactInfo('Dockerfile'),
    dockerCompose: artifactInfo('docker-compose.yml'),
  },
};

const outPath = path.join(releaseDir, 'build-manifest.json');
fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`[manifest] Wrote ${outPath}`);
