#!/usr/bin/env node
// Actual browser HTTP-cache fixture, deliberately NOT the Sonic app or audio.
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, writeFile, appendFile, rename, mkdir, mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contract, digest, verifyLiteralVersionDelta } from './verify-genre-depth-release-delta.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), args = process.argv.slice(2);
const opt = (name, fallback = '') => args.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
if (args.includes('--help')) { console.log('node scripts/verify-runtime-catalog-cache-epoch.mjs [--baseline=.vercel/genre-depth-audit-20261209/release-delta2-baseline/manifest.cache3.json] [--report=NEW_CACHE_FIXTURE.json] [--engine=both|chromium|webkit] [--context=ephemeral|persistent]\nPrivate loopback bare pages and memory-only catalog JSON; real HTTP cache with max-age3600. No app script, media element, AudioContext, provider/API request, route interception or audio-browser lock. Fresh document for each phase prevents JS-promise memoization from pretending to be HTTP cache. Loader2 retention is observed, not forced; required safety is fresh epoch3 URL/data. Writes cache-test evidence only.'); process.exit(0); }
const baselinePath = opt('baseline', '.vercel/genre-depth-audit-20261209/release-delta2-baseline/manifest.cache3.json');
const baselineBytes = await readFile(path.resolve(root, baselinePath)), baseline = JSON.parse(baselineBytes);
assert.equal(baseline.policyRevision?.kind, 'cache-epoch3-authorized-delta');
const inputHashes = { [baselinePath]: digest(baselineBytes) };
async function pinned(info) {
  const bytes = await readFile(path.resolve(root, info.path)); assert.equal(digest(bytes), info.sha256, 'Pinned fixture source changed: ' + info.path);
  inputHashes[info.path] = digest(bytes); return bytes;
}
const loader2 = (await pinned(baseline.baseFiles['catalog-runtime.js'])).toString(), loader3 = (await pinned(baseline.cacheCandidates['catalog-runtime.js'])).toString();
verifyLiteralVersionDelta(loader2, loader3, `const VERSION = "${contract.snapshotBuild}";`, `const VERSION = "${contract.deltaBuild}";`, 'fixture runtime loader');
const core2 = await pinned(baseline.snapshotFiles[contract.corePath]), break2 = await pinned(baseline.snapshotFiles[contract.breakbeatPath]);
const manifestPath = 'data/runtime-catalog-v1/manifest.json', manifestBytes = await readFile(path.resolve(root, manifestPath));
assert.equal(digest(manifestBytes), baseline.rawSourceHashes[manifestPath]); inputHashes[manifestPath] = digest(manifestBytes);
const newCore = JSON.parse(core2), newBreaks = JSON.parse(break2); assert.equal(newCore[241].bandcamp_track_id, contract.recordingId); assert.equal(newBreaks[1].bandcamp_track_id, contract.recordingId);
assert.equal(newCore[241].cover_art_url, contract.oldCover); assert.equal(newBreaks[1].cover_art_url, contract.oldCover);
newCore[241].cover_art_url = contract.newCover; newBreaks[1].cover_art_url = contract.newCover;
const core3 = Buffer.from(JSON.stringify(newCore) + '\n'), break3 = Buffer.from(JSON.stringify(newBreaks) + '\n');
const manifest = JSON.parse(manifestBytes); assert.equal(manifest.core, 'core.json'); assert.equal(manifest.styles.breakbeat, 'styles/breakbeat.json');
const bodies = { old: new Map([['/' + manifestPath, manifestBytes], ['/' + contract.corePath, core2], ['/' + contract.breakbeatPath, break2]]),
  new: new Map([['/' + manifestPath, manifestBytes], ['/' + contract.corePath, core3], ['/' + contract.breakbeatPath, break3]]) };
const engineArg = opt('engine', 'both'); assert.ok(['both', 'chromium', 'webkit'].includes(engineArg));
const engines = engineArg === 'both' ? ['chromium', 'webkit'] : [engineArg];
const contextMode = opt('context', 'ephemeral'); assert.ok(['ephemeral', 'persistent'].includes(contextMode));
const reportPath = path.resolve(root, opt('report', '.vercel/genre-depth-audit-20261209/cache-epoch3-fixture.json'));
assert.ok(reportPath.startsWith(root)); await mkdir(path.dirname(reportPath), { recursive: true });
const report = { schemaVersion: 1, kind: 'runtime_catalog_http_cache_fixture_not_audio', startedAt: new Date().toISOString(), passed: false, complete: false,
  scope: 'Actual catalog loader2/3 on bare private pages; only local metadata JSON, never the app, media, provider requests or browser audio.',
  sourceHashes: inputHashes, fixtureHash: digest(await readFile(new URL(import.meta.url))), oldNewJsonHashes: { core2: digest(core2), core3: digest(core3), breakbeat2: digest(break2), breakbeat3: digest(break3), manifest: digest(manifestBytes) },
  contextMode, cacheHeaders: 'public, max-age=3600, immutable', routeInterceptionUsed: false, audioBrowserLockUsed: false, mediaElementsCreated: false, appLoaded: false,
  acceptance: 'Old epoch2 retention is a risk observation and may differ by browser policy; epoch3 must request its new URLs and return only the changed-cover datasets.',
  serverHits: [], unexpectedServerPaths: [], requests: [], externalRequests: [], engines: [], browserOrAudioAcceptanceClaimedForApp: false };
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
await writeFile(reportPath + '.jsonl', '', { flag: 'wx', mode: 0o600 });
const event = async value => appendFile(reportPath + '.jsonl', JSON.stringify({ at: new Date().toISOString(), ...value }) + '\n', { mode: 0o600 });
async function save() { await writeFile(reportPath + '.next', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); await rename(reportPath + '.next', reportPath); }
let generation = 'old', active = { engine: null, phase: null }, browser = null, context = null;
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (request.method === 'GET' && url.pathname === '/empty') {
    response.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none';script-src 'unsafe-inline';connect-src 'self';img-src 'none';media-src 'none';frame-src 'none';object-src 'none';base-uri 'none'" });
    response.end('<!doctype html><html><head><meta charset="utf-8"><title>Private JSON cache fixture</title></head><body></body></html>'); return;
  }
  if (request.method === 'GET' && url.pathname === '/favicon.ico') { response.writeHead(204, { 'Cache-Control': 'no-store' }); response.end(); return; }
  if (request.method !== 'GET' || !bodies[generation].has(url.pathname) || url.searchParams.size !== 1 || ![contract.snapshotBuild, contract.deltaBuild].includes(url.searchParams.get('v'))) {
    report.unexpectedServerPaths.push({ method: request.method, path: url.pathname, query: url.search, ...active }); response.writeHead(404, { 'Cache-Control': 'no-store' }); response.end(); return;
  }
  const body = bodies[generation].get(url.pathname);
  report.serverHits.push({ ...active, generation, path: url.pathname, query: url.search, bodySha256: digest(body), cacheControl: report.cacheHeaders, requestCacheControl: request.headers['cache-control'] || '', requestPragma: request.headers.pragma || '' });
  response.writeHead(200, { 'Content-Type': 'application/json;charset=utf-8', 'Cache-Control': report.cacheHeaders, 'ETag': '"' + digest(body) + '"', 'Content-Length': body.length, 'X-Content-Type-Options': 'nosniff' }); response.end(body);
});
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origin = 'http://127.0.0.1:' + server.address().port; report.origin = origin;
  const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
  for (const engine of engines) {
    generation = 'old'; active = { engine, phase: 'old2' };
    const launchOptions = { headless: true, ...(engine === 'chromium' && process.env.SONIC_CHROMIUM_EXECUTABLE ? { executablePath: process.env.SONIC_CHROMIUM_EXECUTABLE } : {}) };
    let userDataDir = null;
    if (contextMode === 'persistent') {
      await mkdir(reportPath + '.profiles', { recursive: true }); userDataDir = await mkdtemp(path.join(reportPath + '.profiles', engine + '-'));
      context = await playwright[engine].launchPersistentContext(userDataDir, { ...launchOptions, serviceWorkers: 'block' }); browser = context.browser();
    } else { browser = await playwright[engine].launch(launchOptions); context = await browser.newContext({ serviceWorkers: 'block' }); }
    context.on('request', request => {
      const value = { ...active, url: request.url(), method: request.method(), resourceType: request.resourceType() }; report.requests.push(value);
      if (new URL(request.url()).origin !== origin) report.externalRequests.push(value);
    });
    const page = context.pages()[0] || await context.newPage(), result = { engine, browserVersion: browser.version(), contextMode, userDataDir, phases: [], passed: false }; report.engines.push(result);
    async function sample(phase, source, version, expectedCover, expectedCoreHash, expectedBreakHash) {
      active = { engine, phase }; const hitsBefore = report.serverHits.length;
      await page.goto(origin + '/empty?phase=' + phase, { waitUntil: 'domcontentloaded' });
      assert.equal(await page.evaluate(() => typeof window.SonicCatalogRuntime), 'undefined', 'Each phase needs a fresh document, not a retained JS promise');
      await page.addScriptTag({ content: source });
      const value = await page.evaluate(async () => {
        const [core, tracks] = await Promise.all([window.SonicCatalogRuntime.loadCore(), window.SonicCatalogRuntime.loadStyle('breakbeat')]);
        const hash = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data) + '\n')))).map(byte => byte.toString(16).padStart(2, '0')).join('');
        return { version: window.SonicCatalogRuntime.version, documentURL: location.href, timeOrigin: performance.timeOrigin,
          core: { count: core.length, target: core[241], sha256: await hash(core) }, breakbeat: { count: tracks.length, target: tracks[1], sha256: await hash(tracks) },
          mediaElementCount: document.querySelectorAll('audio,video,iframe').length, appBuildPresent: '__sonicAppBuild' in window };
      });
      assert.equal(value.version, version);
      if (expectedCover) { assert.equal(value.core.target.cover_art_url, expectedCover); assert.equal(value.breakbeat.target.cover_art_url, expectedCover); }
      else { assert.ok([contract.oldCover, contract.newCover].includes(value.core.target.cover_art_url)); assert.ok([contract.oldCover, contract.newCover].includes(value.breakbeat.target.cover_art_url)); }
      assert.equal(value.core.target.bandcamp_track_id, contract.recordingId); assert.equal(value.breakbeat.target.bandcamp_track_id, contract.recordingId);
      if (expectedCoreHash) assert.equal(value.core.sha256, expectedCoreHash); else assert.ok([digest(core2), digest(core3)].includes(value.core.sha256));
      if (expectedBreakHash) assert.equal(value.breakbeat.sha256, expectedBreakHash); else assert.ok([digest(break2), digest(break3)].includes(value.breakbeat.sha256));
      assert.equal(value.mediaElementCount, 0); assert.equal(value.appBuildPresent, false);
      const record = { phase, generation, serverJsonHits: report.serverHits.length - hitsBefore, observed: value }; result.phases.push(record); await event({ type: 'cache_phase', engine, ...record }); await save(); return record;
    }
    const first = await sample('old2', loader2, contract.snapshotBuild, contract.oldCover, digest(core2), digest(break2)); assert.equal(first.serverJsonHits, 3);
    generation = 'new';
    const cached = await sample('new_data_loader2', loader2, contract.snapshotBuild, null, null, null);
    assert.notEqual(cached.observed.timeOrigin, first.observed.timeOrigin);
    result.loader2ObservedBehavior = cached.observed.core.target.cover_art_url === contract.oldCover && cached.observed.breakbeat.target.cover_art_url === contract.oldCover ? 'old_data_retained' :
      cached.observed.core.target.cover_art_url === contract.newCover && cached.observed.breakbeat.target.cover_art_url === contract.newCover ? 'new_data_fetched' : 'partially_cached';
    const refreshed = await sample('new_data_loader3', loader3, contract.deltaBuild, contract.newCover, digest(core3), digest(break3)); assert.equal(refreshed.serverJsonHits, 3);
    assert.equal(report.externalRequests.length, 0); assert.equal(report.unexpectedServerPaths.length, 0); assert.ok(report.requests.every(request => !['media', 'websocket'].includes(request.resourceType)));
    result.passed = true; result.oldUrlRetainedByHttpCacheAfterServerChange = result.loader2ObservedBehavior === 'old_data_retained' && cached.serverJsonHits === 0; result.newEpochFetchedChangedCover = true;
    await context.close(); context = null; await browser.close().catch(() => {}); browser = null; await save();
  }
  for (const [file, hash] of Object.entries(inputHashes)) assert.equal(digest(await readFile(path.resolve(root, file))), hash, 'Fixture input changed: ' + file);
  report.complete = true; report.passed = engines.length === 2 && report.engines.every(value => value.passed);
} catch (error) { report.error = error.stack || error.message; process.exitCode = 1; }
finally {
  await context?.close().catch(() => {}); await browser?.close().catch(() => {});
  await new Promise(resolve => server.close(resolve)); report.finishedAt = new Date().toISOString(); await event({ type: 'cache_fixture_finished', passed: report.passed, complete: report.complete, error: report.error || null }); await save();
  console.log(JSON.stringify({ report: reportPath, passed: report.passed, complete: report.complete, engines: report.engines.map(value => ({ engine: value.engine, passed: value.passed })), externalRequests: report.externalRequests.length, appLoaded: false, mediaElementsCreated: false, audioAcceptanceClaimed: false }));
  if (!report.passed) process.exitCode = 1;
}
