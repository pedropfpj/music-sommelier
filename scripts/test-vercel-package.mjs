// Run before pushing. Evaluate Vercel's ignore rules against tracked files,
// independent of the local .gitignore, build caches and untracked audit files.
import assert from 'node:assert/strict';
import { scriptHashes } from './web-csp.mjs';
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
  'spotify-playlist.js', 'spotify-match.js', 'spotify-playlist.css', 'spotify-callback.html', 'spotify-callback.js',
  'styles.min.css', 'assets/marketing/discovery-mobile.png', 'data/event_radar_goabase_upcoming_latest.json']) {
  requireFile(file, 'Web app');
}

// Safari can request the root icon even when the page specifies one.
requireFile('apple-touch-icon.png', 'iOS fallback');
requireFile('sonic-app.json', 'Home Screen manifest');
const shortcut = JSON.parse(read('sonic-app.json'));
assert.equal(shortcut.name, 'Sonic Search');
assert.equal(shortcut.short_name, shortcut.name);
assert.match(read('index.html'), /<link rel="manifest" href="sonic-app\.json"/);
for (const page of ['index.html', 'iphone.html']) {
  const html = read(page);
  assert.ok(html.includes('name="apple-mobile-web-app-title" content="' + shortcut.name + '"'));
  const touch = html.match(/<link rel="apple-touch-icon"[^>]*href="([^"]+)"/)?.[1];
  requireFile(touch, page);
  assert.deepEqual(readFileSync(root + touch), readFileSync(root + 'apple-touch-icon.png'));
  assert.ok(shortcut.icons.some(icon => icon.sizes === '180x180' && icon.src === touch));
}
for (const icon of shortcut.icons) {
  requireFile(icon.src, 'sonic-app.json');
  const png = readFileSync(root + icon.src);
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.equal(icon.sizes, png.readUInt32BE(16) + 'x' + png.readUInt32BE(20));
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
const csp = JSON.parse(read('vercel.json')).headers.find(group => group.source === '/(.*)')
  .headers.find(header => header.key === 'Content-Security-Policy').value;
const directives = new Map(csp.split(';').map(d => {
  const [name, ...values] = d.trim().split(/\s+/);
  return [name, values];
}));
const sources = directives.get('script-src');
assert.ok(sources.includes("'self'") && sources.every(s => s === "'self'" || /^'sha256-[a-zA-Z0-9+/=]+'$/.test(s) ||
  /^https:\/\/[a-zA-Z0-9.-]+(?:\/[a-zA-Z0-9./_-]*)?$/.test(s)), 'Unexpected executable source');
for (const name of ['script-src-attr', 'object-src', 'frame-ancestors']) assert.deepEqual(directives.get(name), ["'none'"]);
const hashes = new Set();
for (const file of deployed) {
  assert.doesNotMatch(file, /^(?:\.env|\.github\/|README\.md|SONIC_SEARCH_AUDIT\.md|capacitor\.config\.json|supabase\/|scripts\/|docs\/)/);
  if (!file.endsWith('.html')) continue;
  const html = read(file);
  assert.doesNotMatch(html, /<[^>]*\s(?:on[a-z]+\s*=|(?:href|src)\s*=\s*["']?\s*javascript:)/i, file);
  for (const hash of scriptHashes(html)) hashes.add(hash);
}
assert.deepEqual(new Set(sources.filter(s => s.startsWith("'sha256-"))), hashes, 'Review inline code and run node scripts/web-csp.mjs --write');

const bytes = [...deployed].reduce((sum, file) => sum + statSync(root + file).size, 0);
console.log('Vercel package checks passed', { trackedFilesAfterFiltering: deployed.size, bytes, styles: manifest.catalogSummary.styleCount });
