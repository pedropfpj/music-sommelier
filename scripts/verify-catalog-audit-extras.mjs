#!/usr/bin/env node
// Separate supplemental runner. Transport/journal/cover-wait structure was copied
// from the frozen raw runner; only roster and the inline/reviewed fixtures differ.
// Shared evidence/request-policy modules are imported, never rewritten here.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, appendFile, rename, mkdir, lstat, open, unlink } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { WEB_GENRE_STYLES } from './catalog-runtime-sources.mjs';
import { allowedArtworkUrls, embeddedRecordingIdentity, canResumeEvidence, parseAuditJournal, providerPauseIsActive } from './verify-reviewed-genre-recordings.mjs';
import { recordingAuditRequestPolicy } from './lib/recording-audit-request-policy.mjs';
import { soundCloudSingleClickReadiness } from './lib/soundcloud-click-readiness.mjs';
import { validateSupplementPlan, inlineTrackSnapshotMatches } from './catalog-audit-extras-plan.mjs';
import { supplementEntry, supplementPreflight as disabledProviderPreflight, supplementBinding as assessRecordingBinding,
  supplementAllowedSources, assessSupplementNative, assessSupplementEmbedded, assessSupplementArtwork as assessArtwork } from './catalog-audit-extras-evidence.mjs';
const assessRecordingEvidence = (entry, state, baseline, seconds) => assessSupplementNative(entry, state, baseline, seconds, entry.auditDisabledProviders, entry.auditOrigin);
const assessEmbeddedEvidence = (entry, state, evidence, seconds) => assessSupplementEmbedded(entry, state, evidence, seconds);
const root = fileURLToPath(new URL('../', import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const option = (args, name, fallback = '') => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const clean = value => String(value ?? '').slice(0, 4000);
async function readRateBaseline(value, expectedHashes) {
  if (!value) return null;
  const file = path.resolve(root, value.endsWith('.jsonl') ? value : value + '.jsonl');
  const stream = createReadStream(file), hash = createHash('sha256'), limits = new Map();
  stream.on('data', bytes => hash.update(bytes));
  let assetProof = false;
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    const record = JSON.parse(line);
    if (record.type === 'asset_verification') { assert.equal(record.sourceHashes['app.min.js'], expectedHashes['app.min.js'], 'Rate-policy baseline belongs to another app source'); assetProof = true; }
    if (record.type === 'provider_rate_limit') limits.set(record.value.key, record.value);
  }
  assert.ok(assetProof, 'A rate baseline requires an exact served-app hash receipt');
  return { file, sha256: hash.digest('hex'), rateLimits: [...limits.values()], importedPlaybackEvidence: false };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: node scripts/verify-catalog-audit-extras.mjs ORIGIN --working-tree --plan=SUPPLEMENT_PLAN --rate-limit-baseline=RAW_REPORT [--engine=both|chromium|webkit] [--report=PATH] [--resume] [--attempts=1] [--styles=id,id] --disabled-providers=deezer\nSUPPLEMENT ONLY: every inline/reviewed-extra case in the immutable plan, separately from the raw phase. Native inline metadata remains original; published candidates and exact source/owner are checked separately. Chromium1440 then WebKit iPhone393, one context/audio at a time, shared browser lock.\nHosted: --sha=full-commit and preview bypass file when protected. Raw rate-limit JSONL is inherited without importing playback proofs. Metadata GET/POST and disabled providers use the same shared policy/research pauses as the raw runner.\n--plan-only requires no rate baseline and performs no HTTP/browser/Git with --working-tree; --self-test uses synthetic unit inputs only. No autoplay bypass, media mocks, account writes, invented ID or direct evaluate(play).');
    return;
  }
  if (args.includes('--self-test')) { await import('./test-catalog-audit-extras-evidence.mjs'); await import('./test-catalog-audit-extras-plan.mjs'); return; }
  const workingTree = args.includes('--working-tree');
  const planOnly = args.includes('--plan-only');
  const target = new URL(args.find(arg => /^https?:\/\//.test(arg)) || 'http://127.0.0.1:8795');
  const origin = target.origin;
  assert.equal(target.href, origin + '/', 'Use an origin without path, credentials, query or fragment');
  const local = target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname);
  assert.ok(local || origin === 'https://sonicsearch.app' || /^https:\/\/music-sommelier1-[a-z0-9]{9}-cbklabs\.vercel\.app$/.test(origin), 'Use the declared Sonic origin or loopback');
  assert.ok(!workingTree || local, 'Uncommitted assets are only accepted on loopback');
  const shaInput = option(args, 'sha', process.env.SONIC_RECORDING_SHA || '');
  if (!local) assert.match(shaInput, /^[a-f0-9]{40}$/, 'Hosted evidence requires its full committed SHA');
  const git = (...values) => execFileSync('git', values, { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  const sha = planOnly && workingTree ? (shaInput || 'uncommitted-plan-only') : git('rev-parse', '--verify', `${shaInput || 'HEAD'}^{commit}`).toString().trim();
  const expected = new Map();
  const expectedBytes = async file => {
    if (!expected.has(file)) expected.set(file, workingTree ? await readFile(path.join(root, file)) : git('show', `${sha}:${file}`));
    return expected.get(file);
  };
  const html = (await expectedBytes('index.html')).toString();
  const source = (await expectedBytes('app.js')).toString();
  const build = source.match(/\bconst SONIC_APP_BUILD_ID\s*=\s*"([^"]+)";/)?.[1];
  assert.ok(build, 'Expected source build ID');
  // Read the same versioned passive registry as the requested source, rather
  // than trusting a different checkout registry for hosted/commit evidence.
  const sourceRegistry = JSON.parse(execFileSync(process.execPath, ['-e', (await expectedBytes('web-genres.js')).toString() + ';process.stdout.write(JSON.stringify(module.exports));'], { maxBuffer: 1024 * 1024 }));
  const definitions = sourceRegistry.groups.flatMap(group => group.styles);
  assert.equal(definitions.length, WEB_GENRE_STYLES.size);
  assert.deepEqual(definitions.map(style => style.id).sort(), [...WEB_GENRE_STYLES.keys()].sort(), 'Runner and expected registry style IDs agree');
  const manifest = JSON.parse(await expectedBytes('data/runtime-catalog-v1/manifest.json'));
  const catalogMode = 'supplement';
  const fullStyleIds = Object.keys(manifest.styles).sort();
  const selectedStyles = option(args, 'styles').split(',').filter(Boolean);
  assert.ok(selectedStyles.every(style => fullStyleIds.includes(style)));
  const supplementPath = path.resolve(root, option(args, 'plan', '.vercel/genre-depth-audit-20261209/supplement-plan-final3.json'));
  const supplementBytes = await readFile(supplementPath), supplementPlan = JSON.parse(supplementBytes);
  const supplementPlanHash = digest(supplementBytes);
  assert.equal(supplementPlan.planOnly, true); assert.equal(supplementPlan.appBuild, build);
  assert.equal(supplementPlan.cases.length, supplementPlan.supplement.uniqueCases);
  const supplementCases = supplementPlan.cases.filter(item => !selectedStyles.length || selectedStyles.includes(item.style));
  const styleIds = [...new Set(supplementCases.map(item => item.style))].sort();
  assert.ok(styleIds.length && styleIds.every(style => fullStyleIds.includes(style)));
  const fullSupplementScope = !selectedStyles.length && supplementCases.length === supplementPlan.cases.length;
  const assetRefs = new Map([['index.html', '/']]);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1], origin);
    if (url.origin === origin && /\.(?:js|css)$/.test(url.pathname)) assetRefs.set(url.pathname.slice(1), url.pathname + url.search);
  }
  const dataFiles = new Set(['data/runtime-catalog-v1/manifest.json', `data/runtime-catalog-v1/${manifest.core}`]);
  if (typeof manifest.catalogSummary === 'string') dataFiles.add(`data/runtime-catalog-v1/${manifest.catalogSummary}`);
  for (const [file, hash] of Object.entries(supplementPlan.sourceHashes)) {
    if (file.startsWith('scripts/')) continue; // QA policy evolved; served sources/data remain pinned.
    assert.equal(digest(await expectedBytes(file)), hash, 'Supplement plan source changed: ' + file);
    if (file.startsWith('data/')) dataFiles.add(file);
  }
  const locatorValidation = await validateSupplementPlan(supplementPlan, expectedBytes);
  const plan = supplementCases.map(supplementEntry);
  assert.equal(new Set(plan.map(entry => entry.caseKey)).size, plan.length);
  const planByCaseKey = new Map(plan.map(entry => [entry.caseKey, entry]));
  for (const file of [...assetRefs.keys(), ...dataFiles]) await expectedBytes(file);
  const sourceHashes = Object.fromEntries([...expected].map(([file, bytes]) => [file, digest(bytes)]));
  const engines = option(args, 'engine', process.env.SONIC_RECORDING_ENGINE || 'both');
  assert.ok(['both', 'chromium', 'webkit'].includes(engines));
  const engineNames = engines === 'both' ? ['chromium', 'webkit'] : [engines];
  const minimumSeconds = Math.max(1, Number(option(args, 'minimum-seconds', '1')) || 1);
  const attempts = Math.max(1, Math.min(4, Number(option(args, 'attempts', '1')) || 1));
  const caseMs = Math.max(10000, Math.min(90000, Number(option(args, 'case-ms', '18000')) || 18000));
  const batchSize = Math.max(1, Math.min(72, Number(option(args, 'batch', '50')) || 50));
  const harnessDependencies = ['scripts/app-runtime-test-harness.mjs', 'scripts/build-runtime-catalog.mjs', 'scripts/catalog-runtime-sources.mjs', 'scripts/web-genre-catalog-validation.mjs', 'scripts/lib/recording-audit-request-policy.mjs', 'scripts/lib/soundcloud-click-readiness.mjs', 'scripts/verify-reviewed-genre-recordings.mjs', 'scripts/catalog-audit-extras-evidence.mjs', 'scripts/catalog-audit-extras-plan.mjs'];
  const harnessHash = digest(Buffer.concat([await readFile(fileURLToPath(import.meta.url)), ...await Promise.all(harnessDependencies.map(file => readFile(path.join(root, file))))]));
  const allowLookups = args.includes('--read-only-lookups');
  const researchPolicy = {}, researchPolicyEvidence = [];
  for (const provider of ['itunes', 'apple_music']) {
    const file = path.join(root, '.vercel/genre-depth-audit-20261209/provider-research', provider + '.json');
    const bytes = await readFile(file).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
    if (bytes) { researchPolicy[provider] = JSON.parse(bytes); researchPolicyEvidence.push({ provider, file, sha256: digest(bytes), paused: researchPolicy[provider].paused === true }); }
  }
  const disabledProviders = [...new Set(option(args, 'disabled-providers').split(',').filter(Boolean))].sort();
  assert.ok(disabledProviders.every(provider => provider === 'deezer'), 'Only the explicitly confirmed Deezer disable policy is implemented');
  assert.deepEqual([...disabledProviders].sort(), [...supplementPlan.disabledProviders].sort(), 'Supplement disabled-provider declaration changed');
  for (const entry of plan) { entry.auditDisabledProviders = disabledProviders; entry.auditOrigin = origin; }
  const inheritedRatePolicy = await readRateBaseline(option(args, 'rate-limit-baseline'), sourceHashes);
  const disabledEvidencePath = option(args, 'disabled-provider-evidence');
  const disabledProviderEvidence = disabledEvidencePath ? { path: path.resolve(root, disabledEvidencePath), sha256: digest(await readFile(path.resolve(root, disabledEvidencePath))) } : null;
  const identityHash = digest(JSON.stringify({ origin, sha, build, sourceHashes, harnessHash, supplementPlanHash, inheritedRatePolicy: inheritedRatePolicy?.sha256 || null, minimumSeconds, caseMs, engineNames, allowLookups, disabledProviders, disabledProviderEvidence, researchPolicyEvidence, plan: plan.map(entry => [entry.caseKey, entry.rowHash, entry.publishedPreview]), mode: 'supplement-library-replay-inline-and-reviewed-v1' }));
  const coveragePlan = styleIds.map(style => ({ style, rows: plan.filter(entry => entry.row.style === style).length }));
  if (planOnly) {
    const metadataUnavailable = plan.filter(entry => disabledProviderPreflight(entry, disabledProviders));
    console.log(JSON.stringify({ planOnly: true, browserRun: false, catalogMode, fullSupplementScope, supplementPlanHash, kinds: Object.fromEntries(['inline','reviewed-extra'].map(kind => [kind, plan.filter(entry => entry.supplement.kind === kind).length])), plannedRows: plan.length, expiredPublishedPreviews: plan.filter(entry => entry.expiredAtPlan).length,
      plannedEngineCases: plan.length * engineNames.length, plannedBrowserCandidates: (plan.length - metadataUnavailable.length) * engineNames.length, plannedMetadataUnavailable: metadataUnavailable.length * engineNames.length,
      disabledProviders, disabledProviderEvidence, engines: engineNames, coveragePlan, locatorValidation, identityHash, harnessHash, sourceHashes, evidence: 'Local byte/proof validation only; no HTTP/browser/audio availability claim' }, null, 2));
    return;
  }
  assert.ok(inheritedRatePolicy, 'Supplement execution must inherit the completed raw audit rate-pause journal through --rate-limit-baseline=RAW_REPORT');
  const reportPath = path.resolve(root, option(args, 'report', '.vercel/genre-depth-audit-20261209/supplement-acceptance.json'));
  const journalPath = reportPath + '.jsonl';
  const previousReport = await readFile(reportPath, 'utf8').then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  assert.ok(!previousReport || args.includes('--resume'), 'Existing evidence must be resumed or use a fresh report path; never overwrite first pass');
  if (previousReport) assert.ok(canResumeEvidence(previousReport, identityHash), 'Resume denied: SHA/assets/data/plan/harness/criteria/engines/origin changed');
  const previousJournal = await readFile(journalPath, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error; });
  assert.ok(!previousJournal || args.includes('--resume'), 'Existing journal must not be overwritten or reused by a new unrelated run');
  const { records: journalRecords, validLines: validJournalLines, interruptedTail: interruptedJournalTail } = parseAuditJournal(previousJournal, identityHash);
  let repairedJournal = null;
  if (previousJournal && (interruptedJournalTail || !previousJournal.endsWith('\n'))) {
    const backupPath = journalPath + '.interrupted-' + randomUUID();
    await writeFile(backupPath, previousJournal, { mode: 0o600, flag: 'wx' });
    await writeFile(journalPath + '.next', validJournalLines.join('\n') + '\n', { mode: 0o600 });
    await rename(journalPath + '.next', journalPath);
    repairedJournal = { type: 'preserved_interrupted_journal', backupPath, originalSha256: digest(previousJournal), incompleteTail: interruptedJournalTail };
  }
  await mkdir(path.dirname(reportPath), { recursive: true });
  const runId = randomUUID();
  let bypass = '';
  if (!local && origin !== 'https://sonicsearch.app') {
    const credentials = process.env.SONIC_VERCEL_BYPASS_FILE;
    assert.ok(credentials, 'Protected preview credentials file required');
    const metadata = await lstat(credentials);
    assert.ok(metadata.isFile() && !(metadata.mode & 0o077), 'Private protection file required');
    bypass = parseEnv(await readFile(credentials, 'utf8')).VERCEL_AUTOMATION_BYPASS_SECRET;
    assert.ok(bypass && /^\S+$/.test(bypass));
  }
  const redact = value => clean(bypass ? String(value).replaceAll(bypass, '[redacted]') : value);
  const report = { schemaVersion: 1, identityHash, runId, origin, sha, build, sourceMode: workingTree ? 'working-tree' : 'git-commit', harnessHash, sourceHashes,
    startedAt: new Date().toISOString(), configuration: { engineNames, minimumSeconds, caseMs, attempts, batchSize, workers: 1, catalogMode, readOnlyLookups: allowLookups, disabledProviders },
    disabledProviderPolicy: { authority: disabledProviders.length ? 'Explicit operator declaration based on confirmed user/provider approval state; no app/server flags are modified' : 'No disabled providers inferred', disabledProviders, evidence: disabledProviderEvidence },
    fixture: 'SUPPLEMENT ONLY: existing inline objects retain real empty metadata and published candidates/source separately; reviewed extras use their own served proof. One in-memory guest Library input and trusted UI replay. No raw-phase playback evidence is reused.',
    supplementScope: { supplementPath, supplementPlanHash, fullSupplementScope, parentRawRows: supplementPlan.rawPlan.rawRows, expectedAllExtraCases: supplementPlan.cases.length, inheritedRatePolicy, locatorValidation },
    coveragePlan, plan: plan.map(entry => ({ caseKey: entry.caseKey, style: entry.row.style, recordingIds: entry.recordingIds, artist: entry.row.artist, title: entry.row.song, rowHash: entry.rowHash, previewUrl: entry.row.preview_url, coverArtUrl: entry.row.cover_art_url, catalogPath: entry.catalogPath, identityEvidence: entry.identityEvidence, supplementKind: entry.supplement.kind, supplement: entry.supplement, previewExpiryEpoch: entry.previewExpiryEpoch, expiredAtPlan: entry.expiredAtPlan })),
    requestPolicy: { version: 2, scope: 'Current run only; imported phases retain their original traffic policy and limitations.', metadataGETAndPOSTControlled: true, researchPolicyEvidence },
    provenance: { verificationStarted: false, verificationFinished: false }, attempts: [], receipts: [], assetErrors: [], pageErrors: [], blockedWrites: {}, blockedLookups: {}, complete: false, passed: false };
  let active = null, interrupted = null, browser = null, context = null, page = null;
  let browserDevices = null;
  let browserLock = null;
  const browserLockPath = path.resolve(root, process.env.SONIC_RECORDING_BROWSER_LOCK || '.vercel/recording-audit-browser.lock');
  const providerRefreshes = new Map();
  const pendingResponses = new Set();
  const mediaHttpReceipts = new Map();
  const artworkHttpReceipts = new Map();
  const requestScopes = new WeakMap();
  const rateLimits = new Map((inheritedRatePolicy?.rateLimits || []).map(value => [value.key, value]));
  const caseRateLimits = new Map();
  function rateKey(url) {
    if (url.origin !== origin) return url.hostname;
    return url.pathname.startsWith('/api/') ? `app-lookup:${url.pathname}${url.pathname === '/api/music' ? '?route=' + url.searchParams.get('route') : ''}` : '';
  }
  function activeRateLimit(key) {
    const value = rateLimits.get(key);
    return providerPauseIsActive(value) ? value : null;
  }
  let writes = Promise.resolve();
  const receipt = async value => {
    const record = { runId, at: new Date().toISOString(), ...value };
    writes = writes.then(() => appendFile(journalPath, JSON.stringify(record) + '\n', { mode: 0o600 }));
    await writes;
    return record;
  };
  function summarize() {
    const latest = new Map(), first = new Map();
    for (const attempt of report.attempts) {
      const key = `${attempt.engine}|${attempt.caseKey}`;
      latest.set(key, attempt);
      if (!first.has(key)) first.set(key, attempt);
    }
    const target = plan.length * engineNames.length;
    report.progress = { target, observed: latest.size, played: [...latest.values()].filter(attempt => attempt.status === 'played').length };
    report.firstPass = { observed: first.size, played: [...first.values()].filter(attempt => attempt.status === 'played').length, failures: [...first.values()].filter(attempt => attempt.status !== 'played').map(attempt => ({ engine: attempt.engine, caseKey: attempt.caseKey, status: attempt.status, reason: attempt.reason, browserAttempted: attempt.browserAttempted })) };
    report.coverage = engineNames.flatMap(engine => coveragePlan.map(group => {
      const rows = [...latest.values()].filter(attempt => attempt.engine === engine && attempt.style === group.style);
      return { engine, style: group.style, target: group.rows, observed: rows.length, assessed: rows.filter(attempt => ['played', 'unavailable', 'gated', 'failed'].includes(attempt.status)).length,
        played: rows.filter(attempt => attempt.status === 'played').length, unavailable: rows.filter(attempt => attempt.status === 'unavailable').length, browserAttempted: rows.filter(attempt => attempt.browserAttempted).length };
    }));
    report.failures = [...latest.values()].filter(attempt => attempt.status !== 'played').map(attempt => ({ engine: attempt.engine, caseKey: attempt.caseKey, status: attempt.status, reason: attempt.reason, browserAttempted: attempt.browserAttempted }));
    report.assessedAllRows = latest.size === target && [...latest.values()].every(attempt => ['played', 'unavailable', 'gated', 'failed'].includes(attempt.status));
    report.complete = report.assessedAllRows;
    report.availability = { played: report.progress.played, gated: [...latest.values()].filter(attempt => attempt.status === 'gated').length,
      failed: [...latest.values()].filter(attempt => attempt.status === 'failed').length, interrupted: [...latest.values()].filter(attempt => attempt.status === 'interrupted').length,
      pending: [...latest.values()].filter(attempt => attempt.status === 'pending').length,
      unavailable: [...latest.values()].filter(attempt => attempt.status === 'unavailable').length,
      browserReplayInputs: [...latest.values()].filter(attempt => attempt.inputFixture?.inputStatus === 'source_bound_library_fixture').length };
    report.providerRateLimits = [...rateLimits.values()];
    report.identityEvidence = Object.fromEntries([...new Set(plan.map(entry => entry.identityEvidence))].sort().map(kind => [kind, plan.filter(entry => entry.identityEvidence === kind).length]));
    report.allPlaybackVerified = report.assessedAllRows && report.progress.played === target && report.provenance.verificationFinished && !report.assetErrors.length && !report.error && !interrupted;
    report.artwork = { observed: [...latest.values()].filter(attempt => attempt.artwork).length, failures: [...latest.values()].filter(attempt => attempt.artwork && !attempt.artwork.passed).map(attempt => ({ engine: attempt.engine, caseKey: attempt.caseKey, ...attempt.artwork })) };
    report.allRequestedPassed = report.allPlaybackVerified && !report.pageErrors.length && !report.artwork.failures.length;
    report.passed = report.allRequestedPassed && fullSupplementScope && engineNames.length === 2;
  }
  async function save({ full = false } = {}) {
    summarize();
    // Full evidence is append-only in JSONL after EVERY case. A small atomic
    // progress receipt avoids rewriting hundreds of MB thousands of times.
    // The complete report is checkpointed at start/engine/end/interruption.
    const checkpoint = full ? report : { schemaVersion: 1, identityHash, runId, updatedAt: new Date().toISOString(), origin, sha, build, progress: report.progress, coverage: report.coverage, assessedAllRows: report.assessedAllRows, allPlaybackVerified: report.allPlaybackVerified, availability: report.availability,
      firstPass: { observed: report.firstPass.observed, played: report.firstPass.played, failed: report.firstPass.failures.length }, failures: report.failures.length, active, journalPath,
      lastAttempt: report.attempts.at(-1) ? { engine: report.attempts.at(-1).engine, caseKey: report.attempts.at(-1).caseKey, status: report.attempts.at(-1).status, reason: report.attempts.at(-1).reason } : null };
    const outputPath = full ? reportPath : reportPath + '.progress.json';
    const body = JSON.stringify(checkpoint, null, 2) + '\n';
    writes = writes.then(async () => { await writeFile(outputPath + '.next', body, { mode: 0o600 }); await rename(outputPath + '.next', outputPath); });
    await writes;
  }
  const stop = signal => { interrupted = signal; void receipt({ type: 'interruption_requested', signal, active }).then(value => { report.receipts.push(value); return save({ full: true }); }); };
  const sigint = () => stop('SIGINT'), sigterm = () => stop('SIGTERM');
  process.on('SIGINT', sigint); process.on('SIGTERM', sigterm);
  async function verifyServed(phase) {
    for (const file of [...new Set([...assetRefs.keys(), ...dataFiles])]) {
      const response = await fetch(new URL(assetRefs.get(file) || '/' + file, origin), { headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {}, redirect: 'manual', signal: AbortSignal.timeout(20000) });
      assert.equal(response.status, 200, `${phase}: ${file}`);
      const observed = digest(Buffer.from(await response.arrayBuffer()));
      assert.equal(observed, sourceHashes[file], `${phase}: exact bytes for ${file}`);
    }
    report.provenance[phase === 'start' ? 'verificationStarted' : 'verificationFinished'] = true;
    report.provenance[phase === 'start' ? 'startSourceHashes' : 'endSourceHashes'] = { ...sourceHashes };
    await receipt({ type: 'asset_verification', phase, sourceHashes });
  }
  async function enterGuest() {
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 40000 });
    await page.waitForFunction(exact => window.__sonicAppBuild === exact, build);
    for (let index = 0; index < 18; index++) {
      const selector = await page.waitForFunction(() => {
        const visible = selector => { const node = document.querySelector(selector); return node && node.getBoundingClientRect().height > 0 && getComputedStyle(node).visibility !== 'hidden'; };
        const control = ['#privacyEssentialBtn', '#languageScreen [data-lang="pt"]', '#authGuestBtn', '#usageGuideContinueBtn', '#startBtn', '#tasteCalibrationSkipBtn'].find(visible);
        if (control) return control;
        return ['guest', 'visitor'].includes(currentAuthUser?.mode) && !socialState.session?.user?.id && visible('#appContent:not(.hidden) #appTabBar') ? '__guest_ready__' : null;
      }, undefined, { timeout: 25000 }).then(handle => handle.jsonValue());
      if (selector === '__guest_ready__') return;
      await page.locator(selector).click();
    }
    throw new Error('normal_guest_entry_failed');
  }
  async function newSession(engine) {
    await context?.close().catch(() => {});
    context = await browser.newContext({ ...(engine === 'webkit' ? { ...browserDevices['iPhone 13'], viewport: { width: 393, height: 852 } } : { viewport: { width: 1440, height: 960 } }),
      locale: 'pt-BR', reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.addInitScript(() => {
      try { localStorage.setItem('sonic_search:privacy:analytics:v1', 'no'); } catch {}
      const observed = new Set();
      document.addEventListener('play', event => { if (event.target instanceof HTMLMediaElement) observed.add(event.target); }, true);
      // Observation only: no playback method, property or media event is mocked.
      window.__recordingAuditObserved = () => [...new Set([...observed, ...document.querySelectorAll('audio,video')])].map(media => {
        let playedSeconds = 0;
        for (let index = 0; index < media.played.length; index++) playedSeconds += media.played.end(index) - media.played.start(index);
        return { source: media.currentSrc || media.src || '', playedSeconds, time: media.currentTime, paused: media.paused, muted: media.muted, volume: media.volume, ready: media.readyState, error: media.error?.code || null };
      });
    });
    await context.addInitScript({ content: `window.__recordingAuditInlineMatches = ${inlineTrackSnapshotMatches.toString()};` });
    if (bypass) {
      const response = await context.request.get(origin + '/', { failOnStatusCode: false, maxRedirects: 0, headers: { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } });
      assert.ok([200, 302, 303, 307, 308].includes(response.status())); await response.dispose();
    }
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      const policy = recordingAuditRequestPolicy({ url: url.href, method: request.method(), resourceType: request.resourceType(), origin, allowLookups, disabledProviders, researchPaused: researchPolicy });
      if (policy?.blocked) {
        const key = `${request.method()} ${url.origin}${url.pathname} ${policy.reason}`;
        report.blockedLookups[key] = (report.blockedLookups[key] || 0) + 1;
        const pending = receipt({ type: 'request_blocked_by_audit_policy', active: active ? { ...active } : null, method: request.method(), url: url.href, resourceType: request.resourceType(), policy }).catch(() => {});
        pendingResponses.add(pending); void pending.finally(() => pendingResponses.delete(pending));
        return route.abort('blockedbyclient');
      }
      const paused = activeRateLimit(rateKey(url));
      if (paused) {
        if (active) {
          const key = `${active.engine}|${active.caseKey}`, records = caseRateLimits.get(key) || [];
          records.push({ ...paused, blockedWithoutRequest: true, resourceType: request.resourceType() }); caseRateLimits.set(key, records);
        }
        return route.abort('blockedbyclient');
      }
      if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return route.continue();
      const endpoint = url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1] === 'music' ? url.searchParams.get('route') : url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1];
      if (allowLookups && url.origin === origin && request.method() === 'POST' && ['track-metadata', 'cover-art'].includes(endpoint) && /^application\/json\b/i.test(request.headers()['content-type'] || '') && Buffer.byteLength(request.postData() || '') < 32768) return route.continue();
      if (url.origin === origin || /(^|\.)(?:sonicsearch\.app|cbklabs\.vercel\.app|supabase\.co|google-analytics\.com|analytics\.google\.com)$/.test(url.hostname)) {
        const key = `${request.method()} ${url.origin}${url.pathname}`; report.blockedWrites[key] = (report.blockedWrites[key] || 0) + 1;
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });
    page = await context.newPage();
    page.on('request', request => requestScopes.set(request, active ? { ...active } : null));
    page.on('pageerror', error => report.pageErrors.push({ at: new Date().toISOString(), engine, active, message: redact(error.message) }));
    page.on('response', response => {
      const url = new URL(response.url());
      if (response.request().resourceType() === 'image') {
        const list = artworkHttpReceipts.get(response.url()) || [];
        list.push({ responseUrl: response.url(), status: response.status(), contentType: response.headers()['content-type'] || '', observedAt: new Date().toISOString(), scope: requestScopes.get(response.request()) || null });
        artworkHttpReceipts.set(response.url(), list.slice(-4));
      }
      if (response.status() === 429 && rateKey(url)) {
        const retryAfter = response.headers()['retry-after'] || '';
        const at = /^\d+$/.test(retryAfter) ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter);
        const value = { key: rateKey(url), host: url.hostname, observedAt: new Date().toISOString(), responseUrl: response.url(), status: 429, retryAfter: retryAfter || null,
          retryAt: Number.isFinite(at) && at > Date.now() ? new Date(at).toISOString() : null };
        rateLimits.set(value.key, value);
        const scope = requestScopes.get(response.request());
        if (scope) { const key = `${scope.engine}|${scope.caseKey}`, records = caseRateLimits.get(key) || []; records.push({ ...value, blockedWithoutRequest: false, resourceType: response.request().resourceType() }); caseRateLimits.set(key, records); }
        const pending = receipt({ type: 'provider_rate_limit', value }).catch(() => {}); pendingResponses.add(pending); void pending.finally(() => pendingResponses.delete(pending));
      }
      if (response.request().resourceType() === 'media' || /^audio\//i.test(response.headers()['content-type'] || '')) {
        const list = mediaHttpReceipts.get(response.url()) || [];
        list.push({ responseUrl: response.url(), status: response.status(), contentType: response.headers()['content-type'] || '', contentRange: response.headers()['content-range'] || '',
          observedAt: new Date().toISOString(), scope: requestScopes.get(response.request()) || null });
        mediaHttpReceipts.set(response.url(), list.slice(-6));
      }
      const record = value => {
        if (!/^https:\/\//.test(value.previewUrl || '')) return;
        const list = providerRefreshes.get(value.recordingId) || [];
        if (!list.some(item => item.previewUrl === value.previewUrl)) list.push({ ...value, observedAt: new Date().toISOString(), responseUrl: response.url(), status: response.status() });
        providerRefreshes.set(value.recordingId, list);
      };
      const id = url.pathname.match(/^\/track\/([1-9]\d*)\/?$/)?.[1];
      const metadata = url.origin === origin && (url.pathname === '/api/track-metadata' || (url.pathname === '/api/music' && url.searchParams.get('route') === 'track-metadata'));
      if (url.origin === origin && url.pathname === '/api/deezer-preview' && /^[1-9]\d*$/.test(url.searchParams.get('id') || '') && [301, 302, 303, 307, 308].includes(response.status())) {
        const destination = response.headers().location || '';
        if (/^https:\/\/[^/]*\.dzcdn\.net\//i.test(destination)) record({ recordingId: `deezer:${url.searchParams.get('id')}`, previewUrl: response.url(), destination, evidence: 'same-id-app-route-redirect' });
      }
      if (!(url.hostname === 'api.deezer.com' && id) && !metadata) return;
      if (response.status() !== 200) return;
      const pending = response.text().then(text => {
        let payload; try { payload = JSON.parse(text); } catch { try { payload = JSON.parse(text.match(/^\s*[\w$.]+\(([\s\S]*)\)\s*;?\s*$/)?.[1] || ''); } catch { return; } }
        if (id && String(payload?.id) === id && !payload.error) record({ recordingId: `deezer:${id}`, previewUrl: payload.preview, providerMetadataHash: digest(text), evidence: 'official-deezer-exact-id-response' });
        if (metadata) {
          const best = payload?.best;
          const provider = best?.source === 'deezer' ? 'deezer' : best?.source === 'itunes' ? 'apple_music' : '';
          if (provider && /^[1-9]\d*$/.test(String(best.id))) record({ recordingId: `${provider}:${best.id}`, previewUrl: best.previewUrl, providerMetadataHash: digest(text), evidence: 'app-read-only-exact-provider-id-response' });
        }
      }).catch(() => {});
      pendingResponses.add(pending); void pending.finally(() => pendingResponses.delete(pending));
    });
    await enterGuest();
    await page.evaluate(() => {
      const media = document.getElementById('trackPreview');
      window.__recordingAuditEvents = [];
      for (const type of ['playing', 'play', 'pause', 'waiting', 'stalled', 'suspend', 'error', 'emptied', 'abort', 'ended', 'canplay', 'volumechange', 'loadedmetadata']) {
        media.addEventListener(type, () => {
          const events = window.__recordingAuditEvents;
          if (events.length < 100) events.push({ type, at: performance.now(), time: media.currentTime, paused: media.paused, ready: media.readyState, source: media.currentSrc, error: media.error?.code || null });
        });
      }
    });
  }
  async function snapshot() {
    return page.evaluate(() => {
      const track = currentRecommendation, metadata = track ? catalogTrackMetadata(track) : {}, proof = track ? reviewedCatalogRecording(track) : null;
      const media = document.getElementById('trackPreview'), image = document.getElementById('topSwipeImage');
      let playedSeconds = 0; const played = [];
      for (let index = 0; index < media.played.length; index++) { played.push([media.played.start(index), media.played.end(index)]); playedSeconds += media.played.end(index) - media.played.start(index); }
      return { guest: ['guest', 'visitor'].includes(currentAuthUser?.mode) && !socialState.session?.user?.id,
        style: track?.style || '', artist: track?.artist || '', title: track?.song || '', recordingId: track ? catalogTrackRecordingIds(track)[0] || '' : '', recordingIds: track ? catalogTrackRecordingIds(track) : [], proofId: proof?.recordingId || '', source: track?.source || '',
        eligible: Boolean(track && isTrackEligibleForRecommendation(track)), metadataPreview: metadata.preview_url || '', metadataCover: metadata.cover_art_url || '', metadataRecordingId: metadata.recording_id || '', metadataSourceUrl: metadata.source_url || '', metadataEditorialUrl: metadata.genre_evidence_url || '', replayRecordingId: track ? catalogRecordingPlayback.get(track) || '' : '',
        activeTab: currentActiveAppTabName(), busy: discoveryActionBusy(), renderToken: recommendationPreviewRenderToken, route: track ? renderedPreviewHasPlaybackRoute(track) : false,
        generation: playbackGeneration, dataset: { ...media.dataset }, playButton: document.getElementById('previewPlayBtn')?.dataset.playbackState,
        previewStatus: document.getElementById('previewStatus')?.textContent || '', libraryStatus: document.getElementById('libraryReplayStatus')?.dataset.tone || '',
        providerPolicy: { clientDeezerEnabled: COMPLIANCE_CONFIG.clientDeezerEnabled === true },
        media: { source: media.currentSrc, declared: media.getAttribute('src') || '', owned: ownedTrackPreviewSource(track, media), bound: trackPreviewElementMatchesTrack(track),
          fallback: Boolean(track?.artistPreviewFallback), playedSeconds, played, time: media.currentTime, paused: media.paused, muted: media.muted, volume: media.volume, ready: media.readyState,
          error: media.error?.code || null, errorMessage: media.error?.message || null },
        cover: { currentSrc: image?.currentSrc || '', complete: Boolean(image?.complete), hidden: !image || image.hidden || !image.getBoundingClientRect().height || getComputedStyle(image).visibility === 'hidden',
          width: image?.naturalWidth || 0, height: image?.naturalHeight || 0, kind: document.getElementById('topSwipeCard')?.classList.contains('has-cover-image') ? 'cover' : 'other' },
        frames: Object.fromEntries(['bandcamp', 'soundcloud', 'youtube'].map(provider => { const frame = document.getElementById(`${provider}PreviewFrame`); return [provider, { url: frame?.getAttribute('src') || '', visible: Boolean(frame?.getBoundingClientRect().height) }]; })),
        expectedEmbeds: { bandcamp: track && trackHasDirectBandcampTrack(track) ? buildBandcampEmbedUrl(track) : '', soundcloud: track && trackHasDirectSoundCloudTrack(track) ? buildSoundCloudEmbedUrl(track, { autoplay: false }) : '', youtube: track && trackHasDirectYouTubeVideo(track) ? buildYouTubeEmbedUrl(track, { autoplay: false, attempt: 0 }) : '' },
        events: window.__recordingAuditEvents || [] };
    });
  }
  async function embeddedPlayback(entry, state, baselines, touched, interactions, readinessObservations) {
    if (!assessRecordingBinding(entry, state).passed || (!state.media.paused && state.media.ready >= 2)) return null;
    for (const provider of ['bandcamp', 'soundcloud', 'youtube']) {
      const desired = embeddedRecordingIdentity(entry, provider, state.frames[provider]?.url) ? state.frames[provider].url : state.expectedEmbeds[provider];
      const id = embeddedRecordingIdentity(entry, provider, desired);
      if (!id) continue;
      if (!state.frames[provider]?.visible) {
        const toggle = page.locator(`#${provider}PreviewToggleBtn`);
        if (!touched.has(`toggle:${provider}`) && await toggle.isVisible().catch(() => false) && await toggle.isEnabled().catch(() => false)) {
          await toggle.click(); touched.add(`toggle:${provider}`); interactions.push(`trusted-${provider}-panel-toggle`);
        }
        continue;
      }
      const element = await page.locator(`#${provider}PreviewFrame`).elementHandle().catch(() => null);
      const frame = await element?.contentFrame(); await element?.dispose().catch(() => {});
      if (!frame || embeddedRecordingIdentity(entry, provider, frame.url()) !== id) continue;
      const sample = await frame.evaluate(() => ({ media: window.__recordingAuditObserved?.() || [],
        stream: [...performance.getEntriesByType('resource')].reverse().find(item => /^https:\/\/[^/]*(?:googlevideo\.com|sndcdn\.com|bcbits\.com)\//.test(item.name) && /audio|videoplayback|stream|m4a|mp3|aac|hls/i.test(item.name))?.name || '',
        currentVideoId: document.getElementById('movie_player')?.getVideoData?.()?.video_id || null,
        advertisement: Boolean(document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting')) })).catch(() => ({ media: [] }));
      for (const media of sample.media) {
        // Advertising ranges must never become the baseline for the selected
        // music video's evidence window, even when a blob URL is reused.
        if (provider === 'youtube' && (sample.currentVideoId !== id || sample.advertisement)) continue;
        const source = /^https:\/\//.test(media.source) ? media.source : sample.stream;
        const key = `${provider}:${id}:${media.source}`;
        if (!baselines.has(key)) baselines.set(key, { playedSeconds: media.playedSeconds, time: media.time });
        const first = baselines.get(key);
        const evidence = { mode: 'official-embed-played-ranges', provider, providerRecordingId: id, frameUrl: frame.url(), source,
          playedSeconds: media.playedSeconds - first.playedSeconds, timeProgressed: media.time - first.time, paused: media.paused, muted: media.muted, volume: media.volume,
          currentVideoId: sample.currentVideoId, advertisement: sample.advertisement };
        if (assessEmbeddedEvidence(entry, state, evidence, minimumSeconds).passed) return evidence;
      }
      let soundCloudSample = null;
      if (provider === 'soundcloud') {
        const sample = await page.evaluate(async () => {
          const widget = getSoundCloudWidgetController(); if (!widget) return null;
          const ask = method => new Promise(resolve => { const timer = setTimeout(() => resolve(null), 700); try { widget[method](value => { clearTimeout(timer); resolve(value); }); } catch { clearTimeout(timer); resolve(null); } });
          const [sound, paused, position, volume] = await Promise.all([ask('getCurrentSound'), ask('isPaused'), ask('getPosition'), ask('getVolume')]);
          const normalize = value => { try { const url = new URL(value); return `https://${url.hostname === 'm.soundcloud.com' ? 'soundcloud.com' : url.hostname}${url.pathname.replace(/\/$/, '')}`; } catch { return ''; } };
          if (!sound) return null;
          return { currentSoundIds: [sound.permalink_url, sound.uri, `https://api.soundcloud.com/tracks/${sound.id}`].map(normalize), paused, time: Number(position) / 1000, rawPosition: position, volume: Number(volume), source: sound.permalink_url || sound.uri || '' };
        }).catch(() => null);
        soundCloudSample = sample;
        if (sample && sample.currentSoundIds.includes(id) && Number.isFinite(sample.time)) {
          const key = `soundcloud-widget:${id}`; if (!baselines.has(key)) baselines.set(key, { time: sample.time });
          const seconds = sample.time - baselines.get(key).time;
          const evidence = { mode: 'official-widget-position', provider, providerRecordingId: id, frameUrl: frame.url(), ...sample, muted: sample.volume <= 0, playedSeconds: seconds, timeProgressed: seconds };
          if (assessEmbeddedEvidence(entry, state, evidence, minimumSeconds).passed) return evidence;
        }
      }
      if (provider === 'soundcloud') {
        // A non-null existing sample means both the widget and getCurrentSound
        // were available. Reuse that presence; do not query SDK readiness again.
        const observed = soundCloudSample ? { widgetAvailable: true, sound: soundCloudSample,
          paused: soundCloudSample.paused, position: soundCloudSample.rawPosition } : null;
        const decision = soundCloudSingleClickReadiness({ sample: soundCloudSample, observed, expectedIdentity: id });
        readinessObservations.push({ at: new Date().toISOString(), expectedIdentity: id,
          sampleAvailable: Boolean(soundCloudSample), currentSoundIds: soundCloudSample?.currentSoundIds || [],
          paused: soundCloudSample?.paused ?? null, rawPosition: soundCloudSample?.rawPosition ?? null,
          time: soundCloudSample?.time ?? null, alreadyAttempted: touched.has(`play:${provider}`),
          iframeHasReadyPlayingMedia: sample.media.some(media => !media.paused && media.ready >= 2), decision });
        if (!decision.allowClick) continue;
      }
      // Trust actual provider controls; no synthetic media API invocation.
      if (!touched.has(`play:${provider}`) && !sample.media.some(media => !media.paused && media.ready >= 2)) {
        const selectors = { bandcamp: ['#big_play_button', '#play.embeddedplaybutton', '.playbutton'], soundcloud: ['.playButton', 'button[title="Play"]', '.sc-button-play'], youtube: ['.ytp-large-play-button', 'button[title="Play (k)"]'] };
        for (const selector of selectors[provider]) {
          const control = frame.locator(selector).first();
          if (await control.isVisible().catch(() => false) && await control.isEnabled().catch(() => false)) {
            await control.click({ timeout: 2000 }).catch(() => {}); touched.add(`play:${provider}`); interactions.push(`trusted-${provider}-play-click`); break;
          }
        }
      }
    }
    return null;
  }
  async function runCase(entry, engine, attemptNumber) {
    const started = Date.now();
    const record = { runId, engine, caseKey: entry.caseKey, style: entry.row.style, recordingId: entry.recordingIds[0] || null, recordingIds: entry.recordingIds, rowHash: entry.rowHash, artist: entry.row.artist, title: entry.row.song, identityEvidence: entry.identityEvidence, supplementKind: entry.supplement.kind, expectedBinding: entry.supplement.binding, expectedSource: entry.supplement.fixture.expectedSource, independentlyVerifiedIdentityHere: false, browserAttempted: false,
      attemptNumber, phase: attemptNumber === 1 ? 'first-pass' : 'retry', startedAt: new Date().toISOString(), interactions: [], observations: [], soundcloudClickReadiness: [] };
    active = { engine, caseKey: entry.caseKey, attemptNumber };
    await receipt({ type: 'case_started', ...active, rowHash: entry.rowHash }); await save();
    let state, baseline, lastReason = 'not_started', firstPlaybackAt = 0, confirmedPlayback = null;
    const embedBaselines = new Map(), embedTouched = new Set();
    let unavailableObservations = 0;
    try {
      const preflight = disabledProviderPreflight(entry, disabledProviders);
      if (preflight) return { ...record, ...preflight, elapsedMs: Date.now() - started };
      const sourceHost = (() => { try { return new URL(entry.publishedPreview).hostname; } catch { return ''; } })();
      const paused = activeRateLimit(sourceHost);
      if (paused) return { ...record, status: 'pending', reason: 'provider_rate_limit_pause_without_new_request', rateLimits: [paused], elapsedMs: Date.now() - started };
      record.browserAttempted = true;
      const seeded = await page.evaluate(async input => {
        const { row: expected, recordingIds, publishedPreview } = input;
        if (!['guest', 'visitor'].includes(currentAuthUser?.mode) || socialState.session?.user?.id) throw new Error('not_guest');
        if (discoveryActionBusy()) throw new Error('previous_case_still_busy');
        stopAllActivePlayback({ reason: 'recording_audit_case_boundary' });
        const supplement = input.supplement;
        if (supplement.kind === 'reviewed-extra') await hydrateExternalDatasetPackInBackground({ style: expected.style });
        const key = recommendationTrackKey({ artist: expected.artist, song: expected.song });
        // The source locator/hash was checked offline against the frozen app.
        // Runtime array positions may move after legitimate boot filtering;
        // accept only the same complete object snapshot, wherever retained.
        const pool = supplement.kind === 'inline' ? [catalog[supplement.fixture.catalogIndex], ...catalog, ...CURATED_FRIENDLY_OPENING_TRACKS].filter(Boolean) : [...catalogTracksForStyle(expected.style), ...(alternateCatalogRecordings.get(key)?.values() || [])];
        const candidates = pool.filter(track => track.style === expected.style && track.artist === expected.artist && track.song === expected.song);
        const track = candidates.find(track => {
          if (supplement.kind === 'inline' && !window.__recordingAuditInlineMatches(track, supplement.fixture)) return false;
          const metadata = catalogTrackMetadata(track);
          const expectedPreview = supplement.kind === 'inline' ? supplement.binding.publishedMetadataSnapshot.declaredPreviewUrl : publishedPreview;
          return (!recordingIds.length || catalogTrackRecordingIds(track).includes(recordingIds[0])) &&
            (track.source || '') === (supplement.fixture.expectedSource || '') &&
            (metadata.preview_url || '') === expectedPreview && (metadata.cover_art_url || '') === (expected.cover_art_url || '');
        });
        if (!track) return { inputStatus: supplement.kind === 'inline' ? 'inline_snapshot_not_active_or_replaced' : candidates.length ? 'source_snapshot_not_retained' : 'reviewed_extra_not_hydrated',
          candidates: candidates.map(track => ({ source: track.source, recordingIds: catalogTrackRecordingIds(track), eligible: isTrackEligibleForRecommendation(track), metadata: catalogTrackMetadata(track) })) };
        const metadata = catalogTrackMetadata(track), proof = reviewedCatalogRecording(track);
        if (!isTrackEligibleForRecommendation(track)) return { inputStatus: 'ineligible_or_quarantined', source: track.source, recordingIds: catalogTrackRecordingIds(track), reviewedProof: proof?.recordingId || null, metadata };
        const entry = likedTrackHistoryEntry(track);
        if (recordingIds.length && entry.recordingId !== recordingIds[0]) throw new Error('saved_input_recording_id_mismatch');
        likedTrackHistory = [entry];
        for (const id of ['librarySearch', 'libraryStyle']) { const element = document.getElementById(id); if (element) element.value = ''; }
        setActiveAppTab('library'); renderLikedTrackHistory();
        window.__recordingAuditEvents = [];
        return { inputStatus: 'source_bound_library_fixture', key: entry.key, style: entry.style, recordingId: entry.recordingId, source: track.source, reviewedProof: proof?.recordingId || null, previousToken: recommendationPreviewRenderToken,
          locator: supplement.kind === 'inline' ? { publishedCatalogIndex: supplement.fixture.catalogIndex, actualCatalogIndex: catalog.indexOf(track), friendlyOpeningIndex: CURATED_FRIENDLY_OPENING_TRACKS.indexOf(track), originalTrackHash: supplement.fixture.originalTrackHash, exactCanonicalSnapshotMatched: true } : supplement.origins };
      }, { row: entry.row, recordingIds: entry.recordingIds, publishedPreview: entry.publishedPreview || '', supplement: entry.supplement });
      record.inputFixture = { ...seeded, kind: entry.supplement.kind, publishedInlineSource: entry.supplement.fixture.expectedSource, independentlyVerifiedIdentityHere: false };
      if (seeded.inputStatus !== 'source_bound_library_fixture') return { ...record, status: 'gated', reason: seeded.inputStatus, eligibility: seeded, elapsedMs: Date.now() - started };
      const play = page.locator('.liked-track-item .library-play');
      assert.equal(await play.count(), 1, 'Exactly one explicit saved input');
      await play.click({ timeout: 10000 }); record.interactions.push('trusted-library-play-click');
      let explicitPlay = false;
      while (Date.now() - started < caseMs && !interrupted) {
        state = await snapshot();
        state.exactProviderRefreshes = (entry.recordingIds.flatMap(id => providerRefreshes.get(id) || []));
        state.httpEvidence = mediaHttpReceipts.get(state.media.source) || [];
        state.artworkHttpEvidence = [...allowedArtworkUrls(entry.supplement.binding.publishedCoverUrl || '')].flatMap(url => artworkHttpReceipts.get(url) || []);
        const media = state.media;
        const allowedSources = supplementAllowedSources(entry, state, disabledProviders, origin);
        if (!baseline && state.style === entry.row.style && (!entry.recordingIds.length || state.recordingIds.includes(entry.recordingIds[0])) && state.renderToken !== seeded.previousToken && media.bound && allowedSources.has(media.source) && media.owned === media.source) {
          baseline = { token: state.renderToken, source: media.source, playedSeconds: media.playedSeconds, time: media.time };
        }
        const assessment = assessRecordingEvidence(entry, state, baseline, minimumSeconds);
        lastReason = assessment.reason;
        const observation = { elapsedMs: Date.now() - started, assessment, style: state.style, recordingId: state.recordingId, renderToken: state.renderToken, generation: state.generation,
          media, cover: state.cover, playButton: state.playButton, busy: state.busy, previewStatus: state.previewStatus };
        if (record.observations.length < 35) record.observations.push(observation);
        if (!assessRecordingBinding(entry, state).passed) confirmedPlayback = null;
        if (assessment.passed) {
          firstPlaybackAt ||= Date.now();
          confirmedPlayback = { status: 'played', reason: null, playedSeconds: assessment.playedSeconds, source: media.source, artwork: assessment.artwork, cover: state.cover, final: state, baseline };
          if (assessment.artwork.passed || Date.now() - firstPlaybackAt >= 3000) return { ...record, ...confirmedPlayback, elapsedMs: Date.now() - started };
          // A successful second of audio may precede the real image decode.
          // Observe briefly, without substituting or fabricating artwork.
          await delay(200); continue;
        }
        if (assessment.terminal) { confirmedPlayback = null; break; }
        const embedded = await embeddedPlayback(entry, state, embedBaselines, embedTouched, record.interactions, record.soundcloudClickReadiness);
        if (embedded) {
          firstPlaybackAt ||= Date.now();
          confirmedPlayback = { status: 'played', reason: null, playedSeconds: embedded.playedSeconds, source: embedded.source, playback: embedded, artwork: assessArtwork(entry, state.cover), cover: state.cover, final: state, baseline };
          if (confirmedPlayback.artwork.passed || Date.now() - firstPlaybackAt >= 3000) return { ...record, ...confirmedPlayback, elapsedMs: Date.now() - started };
          await delay(200); continue;
        }
        const pausedRequests = (caseRateLimits.get(`${engine}|${entry.caseKey}`) || []).filter(item => !['image', 'font', 'stylesheet'].includes(item.resourceType));
        if (pausedRequests.length) {
          const observed429 = pausedRequests.some(item => !item.blockedWithoutRequest);
          return { ...record, status: observed429 ? 'failed' : 'pending', reason: observed429 ? 'provider_returned_429' : 'provider_rate_limit_pause_without_new_request', rateLimits: pausedRequests,
            final: state, baseline, artwork: assessArtwork(entry, state.cover), elapsedMs: Date.now() - started };
        }
        if (state.style === entry.row.style && !state.busy && !state.route && !media.owned && state.playButton === 'ready' && Date.now() - started >= 1800) {
          unavailableObservations++;
          if (unavailableObservations >= 3) { lastReason = 'no_functional_approved_playback_route'; break; }
        } else unavailableObservations = 0;
        // A normal explicit player click is allowed once when the Library
        // replay is ready but paused. Never toggle a playing/loading player,
        // retry a failed provider, or call media.play() from page.evaluate.
        if (!explicitPlay && media.paused && media.ready >= 2 && ['ready'].includes(state.playButton) && media.bound && allowedSources.has(media.owned)) {
          const control = page.locator('#previewPlayBtn:not([disabled])[data-playback-state="ready"]');
          if (await control.isVisible()) { await control.click(); explicitPlay = true; record.interactions.push('trusted-ready-player-click'); }
        }
        await delay(200);
      }
      if (confirmedPlayback && !interrupted) return { ...record, ...confirmedPlayback, elapsedMs: Date.now() - started };
      const reason = entry.expiredAtPlan && ['official_preview_not_owned', 'no_functional_approved_playback_route'].includes(lastReason) ? 'expired_published_preview_without_functional_approved_route' : lastReason;
      return { ...record, status: interrupted ? 'interrupted' : 'failed', reason: interrupted || reason, artwork: assessArtwork(entry, state?.cover), final: state, baseline, elapsedMs: Date.now() - started };
    } catch (error) {
      state = await snapshot().catch(() => null);
      return { ...record, status: interrupted ? 'interrupted' : 'failed', reason: interrupted || 'recording_replay_interaction_failed', error: redact(error.message), final: state, baseline, elapsedMs: Date.now() - started };
    }
  }
  try {
    await verifyServed('start');
    if (previousReport) {
      for (const item of previousReport.attempts || []) {
        const entry = planByCaseKey.get(item.caseKey);
        assert.ok(entry && entry.rowHash === item.rowHash && engineNames.includes(item.engine), 'Checkpoint row identity changed');
        if (item.status === 'played') assert.equal((item.playback ? assessEmbeddedEvidence(entry, item.final, item.playback, minimumSeconds) : assessRecordingEvidence(entry, item.final, item.baseline, minimumSeconds)).passed, true, 'Checkpoint playback evidence must remain independently valid');
        if (item.status === 'unavailable') assert.ok(item.browserAttempted === false && disabledProviderPreflight(entry, disabledProviders)?.reason === item.reason, 'Checkpoint unavailable conclusion must still satisfy the explicit metadata-only policy');
      }
      report.attempts = previousReport.attempts || [];
      report.receipts = previousReport.receipts || [];
      report.pageErrors = previousReport.pageErrors || [];
      report.blockedWrites = previousReport.blockedWrites || {};
      for (const value of previousReport.providerRateLimits || []) rateLimits.set(value.key, value);
      report.resumedFrom = { runId: previousReport.runId, reportHash: digest(JSON.stringify(previousReport)) };
    }
    if (previousJournal) {
      const records = journalRecords;
      for (const record of records.filter(record => record.type === 'provider_rate_limit')) rateLimits.set(record.value.key, record.value);
      const finished = new Set();
      for (const record of records.filter(record => record.type === 'case_finished' && record.result)) {
        const item = record.result;
        const entry = planByCaseKey.get(item.caseKey);
        assert.ok(entry && entry.rowHash === item.rowHash && engineNames.includes(item.engine), 'Journal row/engine identity changed');
        if (item.status === 'played') assert.equal((item.playback ? assessEmbeddedEvidence(entry, item.final, item.playback, minimumSeconds) : assessRecordingEvidence(entry, item.final, item.baseline, minimumSeconds)).passed, true, 'Resume must revalidate the actual stored playback evidence');
        if (item.status === 'unavailable') assert.ok(item.browserAttempted === false && disabledProviderPreflight(entry, disabledProviders)?.reason === item.reason, 'Journal unavailable conclusion must still satisfy the explicit metadata-only policy');
        finished.add(`${record.runId}|${item.engine}|${item.caseKey}|${item.attemptNumber}`);
        if (!report.attempts.some(previous => previous.engine === item.engine && previous.caseKey === item.caseKey && previous.attemptNumber === item.attemptNumber)) report.attempts.push(item);
      }
      for (const record of records.filter(record => record.type === 'case_started')) {
        const key = `${record.runId}|${record.engine}|${record.caseKey}|${record.attemptNumber}`;
        if (finished.has(key) || report.attempts.some(previous => previous.engine === record.engine && previous.caseKey === record.caseKey && previous.attemptNumber === record.attemptNumber)) continue;
        const entry = planByCaseKey.get(record.caseKey);
        assert.ok(entry && entry.rowHash === record.rowHash, 'Interrupted row identity changed');
        report.attempts.push({ engine: record.engine, caseKey: record.caseKey, style: entry.row.style, rowHash: entry.rowHash, attemptNumber: record.attemptNumber,
          phase: record.attemptNumber === 1 ? 'first-pass' : 'retry', startedAt: record.at, status: 'interrupted', reason: 'interrupted_before_case_finished', recoveredFromJournal: true });
      }
      report.attempts.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
    }
    if (repairedJournal) { report.receipts.push(repairedJournal); await receipt(repairedJournal); }
    await receipt({ type: 'run_started', identityHash, engines: engineNames, plannedRows: plan.length, fixture: report.fixture }); await save({ full: true });
    await mkdir(path.dirname(browserLockPath), { recursive: true });
    if (args.includes('--recover-stale-lock')) {
      const previous = await readFile(browserLockPath, 'utf8').then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
      if (previous) {
        assert.ok(Number.isInteger(previous.pid) && previous.pid > 0, 'A stale-lock receipt needs a valid process ID');
        let alive = true; try { process.kill(previous.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; else throw error; }
        assert.equal(alive, false, 'Never recover the browser lock of a live audit process'); await unlink(browserLockPath);
        await receipt({ type: 'recovered_stale_browser_lock', previous });
      }
    }
    browserLock = await open(browserLockPath, 'wx', 0o600);
    await browserLock.writeFile(JSON.stringify({ pid: process.pid, runId, origin, identityHash, startedAt: new Date().toISOString() }) + '\n');
    const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
    browserDevices = playwright.devices;
    for (const engine of engineNames) {
      if (interrupted) break;
      browser = await playwright[engine].launch({ headless: true, ...(engine === 'chromium' && process.env.SONIC_CHROMIUM_EXECUTABLE ? { executablePath: process.env.SONIC_CHROMIUM_EXECUTABLE } : {}) });
      for (let round = 0; round < attempts && !interrupted; round++) {
        const pending = plan.filter(entry => !report.attempts.some(attempt => attempt.engine === engine && attempt.caseKey === entry.caseKey && ((attempt.status === 'played' && attempt.artwork?.passed) || attempt.status === 'unavailable' || (attempt.runId === runId && attempt.status === 'pending'))));
        if (!pending.length) break;
        let activeStyle = '', used = 0;
        for (const entry of pending) {
          if (interrupted) break;
          if (!disabledProviderPreflight(entry, disabledProviders) && (!context || activeStyle !== entry.row.style || used >= batchSize || page?.isClosed())) {
            await newSession(engine); activeStyle = entry.row.style; used = 0;
          }
          const number = Math.max(0, ...report.attempts.filter(attempt => attempt.engine === engine && attempt.caseKey === entry.caseKey).map(attempt => attempt.attemptNumber)) + 1;
          const result = await runCase(entry, engine, number);
          if (result.browserAttempted) {
            used++;
            try { await page.evaluate(() => stopAllActivePlayback({ reason: 'recording_audit_case_complete' })); result.interactions.push('stopped-completed-case-through-app-helper'); }
            catch { await context?.close().catch(() => {}); context = null; page = null; }
          }
          report.attempts.push(result); active = null;
          await receipt({ type: 'case_finished', result }); await save();
          console.log(`${result.status.toUpperCase()} | ${engine} | ${entry.caseKey} | ${result.reason || result.playedSeconds.toFixed(2) + 's'} | ${report.progress.observed}/${report.progress.target}`);
          if (result.reason === 'recording_replay_interaction_failed' || result.reason === 'guest_session_changed') { await context?.close().catch(() => {}); context = null; page = null; }
        }
        await context?.close().catch(() => {}); context = null; page = null;
      }
      await browser.close(); browser = null;
      await save({ full: true });
    }
    await Promise.allSettled([...pendingResponses]);
    await verifyServed('end');
  } catch (error) {
    report.error = redact(error.stack || error.message);
    const value = await receipt({ type: 'run_error', active, message: report.error }); report.receipts.push(value);
    process.exitCode = 1;
  } finally {
    if (active) { const value = await receipt({ type: 'unfinished_case', active, signal: interrupted }); report.receipts.push(value); }
    await context?.close().catch(() => {}); await browser?.close().catch(() => {});
    if (browserLock) { await browserLock.close(); await unlink(browserLockPath).catch(() => {}); }
    report.finishedAt = new Date().toISOString(); report.interrupted = interrupted;
    await receipt({ type: 'run_finished', interrupted, active }); await save({ full: true });
    process.off('SIGINT', sigint); process.off('SIGTERM', sigterm);
    console.log(JSON.stringify({ reportPath, ...report.progress, complete: report.complete, assessedAllRows: report.assessedAllRows, allPlaybackVerified: report.allPlaybackVerified, availability: report.availability, allRequestedPassed: report.allRequestedPassed, passed: report.passed, firstPass: report.firstPass }));
    if (!report.allRequestedPassed || interrupted) process.exitCode = interrupted ? 130 : 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
