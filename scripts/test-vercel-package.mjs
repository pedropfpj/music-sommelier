// Run before pushing. Evaluate Vercel's ignore rules against tracked files,
// independent of the local .gitignore, build caches and untracked audit files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(root + file, 'utf8');
const files = (...args) => execFileSync('git', ['ls-files', '-z', ...args], {
  cwd: root, encoding: 'utf8'
}).split('\0').filter(Boolean);
const ignored = new Set(files('-ci', '--exclude-from=.vercelignore'));
const deployed = new Set(files().filter(file => !ignored.has(file)));
const requireFile = (file, from) => assert.ok(deployed.has(file), from + ' requires ' + file);

for (const file of ['index.html', 'iphone.html', 'app.min.js', 'catalog-runtime.min.js',
  'styles.min.css', 'assets/marketing/discovery-mobile.png', 'data/event_radar_goabase_upcoming_latest.json']) {
  requireFile(file, 'Web app');
}

const runtime = 'data/runtime-catalog-v1/';
const manifestPath = runtime + 'manifest.json';
requireFile(manifestPath, 'Catalog');
const manifest = JSON.parse(read(manifestPath));
assert.equal(Object.keys(manifest.styles).length, manifest.catalogSummary.styleCount);
for (const part of [manifest.core, ...Object.values(manifest.styles)]) {
  requireFile(runtime + part, manifestPath);
}

// Include dynamically constructed catalog paths, server imports and certificates.
for (const file of files('data', 'lib', 'api', 'assets/apple-pki')) {
  if (file.startsWith('data/codex_dataset_pack_v14/')) continue;
  if (file.startsWith('data/') && !file.endsWith('.json')) continue;
  requireFile(file, 'Catalog or API');
}
for (const file of files('web-style-art')) requireFile(file, 'Style art');
for (const file of deployed) {
  assert.doesNotMatch(file, /^(?:reports\/|data\/(?:codex_dataset_pack_v14\/|[^/]+\.(?:csv|jsonl)$)|assets\/marketing\/(?:app-store|source)\/)/);
  if (!/\.(?:html|css)$/.test(file)) continue;
  const pattern = file.endsWith('.html')
    ? /\b(?:src|href|poster)\s*=\s*["']([^"']+)["']/gi
    : /url\(\s*["']?([^"')]+)["']?\s*\)/gi;
  for (const [, ref] of read(file).matchAll(pattern)) {
    const path = ref.trim().split(/[?#]/)[0];
    if (!path || path === '/' || /^(?:[a-z]+:|\/\/)/i.test(path)) continue;
    const local = posix.resolve('/', posix.dirname(file), decodeURIComponent(path)).slice(1);
    if (local === '_vercel/insights/script.js') continue; // Injected by Vercel.
    requireFile(local, file);
  }
}
for (const raw of ['app.js', 'catalog-runtime.js', 'styles.css']) {
  assert.ok(ignored.has(raw), 'Ship only the minified version of ' + raw);
}
const bytes = [...deployed].reduce((sum, file) => sum + statSync(root + file).size, 0);
console.log('Vercel package checks passed', { trackedFilesAfterFiltering: deployed.size, bytes, styles: manifest.catalogSummary.styleCount });
