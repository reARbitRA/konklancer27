/**
 * Packages the built web app (`dist/`) into a Manifest V3 Chrome/Edge
 * extension folder at `release/extension/` with Side Panel support.
 */
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('dist');
const outDir = path.resolve('release', 'extension');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('[extension] dist/index.html not found — run `npm run build` first');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(distDir, outDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));

const manifest = {
  manifest_version: 3,
  name: 'Konklancer — AI Freelance Workspace',
  short_name: 'Konklancer',
  version: pkg.version && pkg.version !== '0.0.0' ? pkg.version : '1.0.0',
  description: 'سامانه هوشمند اتوماسیون فریلنسری با هوش مصنوعی (Side Panel Extension)',
  action: {
    default_title: 'Open Konklancer',
  },
  background: {
    service_worker: 'background.js',
    type: 'module',
  },
  side_panel: {
    default_path: 'index.html',
  },
  permissions: ['sidePanel', 'storage'],
};

fs.writeFileSync(
  path.join(outDir, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n',
  'utf8',
);

const backgroundJs = `chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});
`;
fs.writeFileSync(path.join(outDir, 'background.js'), backgroundJs, 'utf8');

console.log(`[extension] Packaged Manifest V3 extension at ${outDir}`);
