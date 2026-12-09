#!/usr/bin/env node
// Pure offline buffers/metadata fixtures. No promoted release or audio claim.
import assert from 'node:assert/strict';
import { readFile, writeFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { minifyJavaScript } from './web-build-utils.mjs';
import { contract, digest, inspectIdentitySourceDelta, verifyAppDelta, verifyLiteralVersionDelta, verifyRuntimeRegistryDelta, verifyIndexDelta, verifyFrozenHashes, verifyCoverDelta, verifyCanonicalMinApp, verifyReadSetStable, verifyAuditPrerequisites, verifySlambientDiagnostic, deriveNewGenreAcceptance, rawRosterForRows, prepareNewGenreGateEntries } from './verify-genre-depth-release-delta.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), opt = name => process.argv.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3);
let negatives = 0;
const refuses = (fn, label) => { assert.throws(fn, /Release delta refused:/, label); negatives++; };
const rejects = async (fn, label) => { await assert.rejects(fn, /Release delta refused:/, label); negatives++; };

const before = `const SONIC_APP_BUILD_ID = "${contract.snapshotBuild}";\n\nfunction recordingIdentityKeys(track) { return []; }\n\nfunction anonymousExposureRecordingKeys(track) { return []; }\n\nfunction renderPreview(track) { return track; }\n`;
const helper = 'function providerRecordingIdentityKey(id) { return id; }';
const after = before.replace(contract.snapshotBuild, contract.deltaBuild)
  .replace('function recordingIdentityKeys(track) { return []; }', helper + '\n\nfunction recordingIdentityKeys(track) { return [track.id]; }')
  .replace('function anonymousExposureRecordingKeys(track) { return []; }', 'function anonymousExposureRecordingKeys(track) { return [track.id]; }');
assert.equal(inspectIdentitySourceDelta(before, after, 1).unchangedExistingFunctions, 1);
refuses(() => inspectIdentitySourceDelta(before, after.replace('return track;', 'return null;'), 1), 'unrelated player function');
refuses(() => inspectIdentitySourceDelta(before, after + '\nconst extra = true;\n', 1), 'extra non-history bytes');
refuses(() => inspectIdentitySourceDelta(before, after + '\nfunction extra() {}\n', 1), 'extra function');
refuses(() => inspectIdentitySourceDelta(before, after, 2126), 'fixture cannot satisfy real function count');
refuses(() => verifyAppDelta(Buffer.from(before), Buffer.from(after)), 'production hash pins reject tiny synthetic app');

const html = ['catalog-runtime.min.js', 'web-genres.js', 'app.min.js'].map(asset => `<script src="${asset}?v=${contract.snapshotBuild}"></script>\n`).join('');
const promotedHtml = html.replaceAll(contract.snapshotBuild, contract.deltaBuild);
assert.equal(verifyIndexDelta(Buffer.from(html), Buffer.from(promotedHtml)).exactlyThreeQueriesChanged, true);
for (const value of [html, promotedHtml.replace('catalog-runtime.min.js?v=' + contract.deltaBuild, 'catalog-runtime.min.js?v=' + contract.snapshotBuild), promotedHtml.replace('web-genres.js?v=' + contract.deltaBuild, 'web-genres.js?v=' + contract.snapshotBuild), promotedHtml + '\n', promotedHtml.replace('<script', '<script defer')]) refuses(() => verifyIndexDelta(html, value), 'index three-query scope');
const runtime2 = `const VERSION = "${contract.snapshotBuild}";\nfunction loadCore() { return VERSION; }\n`, runtime3 = runtime2.replace(contract.snapshotBuild, contract.deltaBuild);
const registry2 = `const registry = {version: "${contract.snapshotBuild}", groups: []};\n`, registry3 = registry2.replace(contract.snapshotBuild, contract.deltaBuild);
assert.equal(verifyRuntimeRegistryDelta(runtime2, runtime3, registry2, registry3).versionsAgree, true);
for (const [r, g] of [[runtime2, registry3], [runtime3, registry2], [runtime3.replace('return VERSION', 'return null'), registry3], [runtime3, registry3.replace('groups: []', 'groups: [1]')]]) refuses(() => verifyRuntimeRegistryDelta(runtime2, r, registry2, g), 'only runtime/registry cache epoch may change');
const cache2 = 'const EXTERNAL_DATASET_CACHE_VERSION = "20261208depth2";', cache3 = `const EXTERNAL_DATASET_CACHE_VERSION = "${contract.deltaBuild}";`;
assert.equal(verifyLiteralVersionDelta(cache2, cache3, cache2, cache3, 'app cache constant'), true);
refuses(() => verifyLiteralVersionDelta(cache2, cache3 + '\nconst extra = true;', cache2, cache3, 'app cache constant'), 'extra change beyond cache assignment');

const csv = Buffer.from('style,artist,song,bandcamp_track_id,cover_art_url\n' + Array.from({ length: 19 }, (_, i) => `other,Other${i},Untouched,1,other.jpg`).join('\n') + `\nbreakbeat,Atrice,Bath Tube,3046613237,${contract.oldCover}\n`);
const newCsv = Buffer.from(csv.toString().replace(contract.oldCover, contract.newCover));
const row = { style: contract.style, artist: contract.artist, song: contract.title, bandcamp_track_id: contract.recordingId, cover_art_url: contract.oldCover, preview_url: 'unchanged_declared_preview_value' };
const core = Array.from({ length: 242 }, () => ({ untouched: true })), breaks = [{ untouched: true }, structuredClone(row)]; core[241] = structuredClone(row);
const nextCore = structuredClone(core), nextBreaks = structuredClone(breaks); nextCore[241].cover_art_url = contract.newCover; nextBreaks[1].cover_art_url = contract.newCover;
const json = value => Buffer.from(JSON.stringify(value) + '\n');
const coverFixture = { beforeCsv: csv, afterCsv: newCsv, beforeCore: json(core), afterCore: json(nextCore), beforeBreakbeat: json(breaks), afterBreakbeat: json(nextBreaks) };
assert.equal(verifyCoverDelta(coverFixture).recordingIdsPreviewUrlsMetricsAndCreditsUnchanged, true);
for (const changed of [
  { afterCsv: Buffer.from(newCsv.toString().replace('Other0', 'Changed')) },
  { afterCsv: Buffer.from(newCsv.toString().replace(contract.newCover, contract.oldCover)) },
  { afterCsv: Buffer.from(newCsv.toString().replaceAll('\n', '\r\n')) },
  { beforeCsv: Buffer.concat([csv, Buffer.from(contract.oldCover)]) },
  { afterCore: json(nextCore.map((r, i) => i === 241 ? { ...r, bandcamp_track_id: '999' } : r)) },
  { afterCore: json(nextCore.map((r, i) => i === 241 ? { ...r, preview_url: 'changed' } : r)) },
  { afterCore: json(nextCore.map((r, i) => i === 241 ? { ...r, artist: 'Another artist' } : r)) },
  { afterCore: json(nextCore.map((r, i) => i === 0 ? { ...r, cover_art_url: contract.newCover } : r)) },
  { afterCore: json(nextCore.map((r, i) => i === 241 ? { ...r, extra: true } : r)) },
  { afterCore: Buffer.from(JSON.stringify(nextCore, null, 2) + '\n') },
  { afterBreakbeat: json(nextBreaks.slice(1)) }, { afterBreakbeat: json([...nextBreaks].reverse()) }, { afterCore: json(core) }
]) refuses(() => verifyCoverDelta({ ...coverFixture, ...changed }), 'only one bound cover field/byte delta');

const frozen = Object.fromEntries(['app.js', 'app.min.js', 'index.html', contract.corePath, contract.breakbeatPath, 'data/runtime-catalog-v1/manifest.json', 'data/other-style.json', 'catalog-runtime.js', 'catalog-runtime.min.js', 'web-genres.js', 'lib/api/_cover-art.js'].map(file => [file, digest(file)]));
verifyFrozenHashes(frozen, { ...frozen, 'app.js': digest('new source'), [contract.corePath]: digest('one allowed cover field') });
for (const file of ['data/runtime-catalog-v1/manifest.json', 'data/other-style.json', 'lib/api/_cover-art.js']) refuses(() => verifyFrozenHashes(frozen, { ...frozen, [file]: digest('extra change') }), 'no blanket manifest/data/guard exemption');
const missing = { ...frozen }; delete missing[contract.corePath]; refuses(() => verifyFrozenHashes(frozen, missing), 'missing allowed output is still an error');

const miniSource = 'const sourceDeltaFixture = 3;globalThis.sourceDeltaFixture=sourceDeltaFixture;';
const min = Buffer.from(await minifyJavaScript(miniSource)); await verifyCanonicalMinApp(miniSource, min);
await rejects(() => verifyCanonicalMinApp(miniSource, Buffer.from(min.toString() + '\n')), 'extra/noncanonical min bytes');
await rejects(() => verifyCanonicalMinApp(miniSource, Buffer.from('globalThis.sourceDeltaFixture=2;\n')), 'stale minapp');
const runtimeMin = Buffer.from(await minifyJavaScript(runtime3, 'catalog-runtime.js')); await verifyCanonicalMinApp(runtime3, runtimeMin, 'catalog-runtime.js');
const staleRuntimeMin = Buffer.from(await minifyJavaScript(runtime2, 'catalog-runtime.js'));
await rejects(() => verifyCanonicalMinApp(runtime3, staleRuntimeMin, 'catalog-runtime.js'), 'stale minruntime');
assert.equal((await verifyReadSetStable({ 'app.js': digest('same') }, async () => Buffer.from('same'))).sourceDataHashesIdenticalAtStartAndEnd, true);
await rejects(() => verifyReadSetStable({ 'app.js': digest('same') }, async () => Buffer.from('changed during check')), 'end verification cannot accept a stale read');

function auditFixture() {
  const hashes = { 'app.js': contract.baseAppHash, 'app.min.js': digest('min2'), 'index.html': digest('index2') };
  const make = (rows, runId) => ({ build: contract.snapshotBuild, runId, origin: 'https://sonicsearch.app', sha: 'f'.repeat(40), sourceHashes: structuredClone(hashes),
    provenance: { verificationStarted: true, verificationFinished: true, startSourceHashes: structuredClone(hashes), endSourceHashes: structuredClone(hashes) },
    finishedAt: '2026-12-09T18:00:00Z', assessedAllRows: true, complete: true, plan: Array(rows).fill(null), progress: { observed: rows * 2, target: rows * 2 },
    configuration: { engineNames: ['chromium', 'webkit'], readOnlyLookups: false, minimumSeconds: 1 }, attempts: [], assetErrors: [], pageErrors: [] });
  const raw = make(11893, 'raw2'), supplement = make(569, 'supplement2');
  raw.pageErrors = [{ message: 'synthetic preserved error, not playback evidence' }];
  supplement.assetErrors = [{ message: 'synthetic supplement asset error' }];
  const newGenreStyles = Array.from({ length: 24 }, (_, i) => 'synthetic_style_' + i), newGenreEntries = new Map();
  for (let i = 0; i < 1725; i++) {
    const row = { style: newGenreStyles[i % 24], artist: 'Synthetic artist ' + i, song: 'Synthetic title ' + i, recording_id: 'apple_music:' + (100000 + i), preview_url: 'https://fixture.invalid/preview/' + i, cover_art_url: 'https://fixture.invalid/cover/' + i };
    const p = rawRosterForRows(row.style, [row], 'synthetic-shard.json')[0];
    newGenreEntries.set(p.caseKey, { ...p, row, proof: { recordingId: row.recording_id }, independentProofVerified: true, publishedPreview: row.preview_url });
  }
  for (const [engineIndex, engine] of ['chromium', 'webkit'].entries()) for (const [i, entry] of [...newGenreEntries.values()].entries()) {
    const a = { engine, caseKey: entry.caseKey, style: entry.style, rowHash: entry.rowHash, attemptNumber: 1, startedAt: new Date(Date.parse('2026-12-09T17:00:00Z') + engineIndex * 1725 + i).toISOString(), status: 'failed', reason: 'synthetic unavailable playback observation' };
    if (i < 2) {
      a.status = 'played'; a.reason = null; a.browserAttempted = true;
      a.final = { guest: true, activeTab: 'discover', style: entry.style, artist: entry.artist, title: entry.title, recordingIds: entry.recordingIds, eligible: true, proofId: entry.proof.recordingId,
        metadataPreview: entry.row.preview_url, metadataCover: entry.row.cover_art_url, renderToken: 'fixture-new-token',
        media: { bound: true, source: entry.row.preview_url, declared: entry.row.preview_url, owned: entry.row.preview_url, paused: false, muted: false, volume: 1, ready: 4, playedSeconds: 1.2, time: 1.2 },
        cover: { kind: 'cover', currentSrc: entry.row.cover_art_url, complete: i !== 0, hidden: false, width: 600, height: 600 } };
      a.baseline = { token: a.final.renderToken, source: entry.row.preview_url, playedSeconds: 0, time: 0 };
    }
    raw.attempts.push(a);
  }
  // Input storage order does not determine latest results or failure ordering.
  raw.attempts.reverse();
  const rawHash = digest(JSON.stringify(raw)), supplementHash = digest(JSON.stringify(supplement));
  const summary = { kind: 'offline_catalog_playback_audit_summary', build: contract.snapshotBuild, auditComplete: true, allPlaybackVerified: false, sourceSHA: raw.sha, origin: raw.origin,
    inputs: { raw: { sha256: rawHash }, supplement: { sha256: supplementHash } }, inputRunIds: { raw: raw.runId, supplement: supplement.runId }, sharedSourceHashes: structuredClone(hashes),
    coverage: { styles: 204, engines: ['chromium', 'webkit'], rawRowsPerEngine: 11893, supplementRowsPerEngine: 569, totalCasesPerEngine: 12462, totalCaseEnginePairs: 24924, explicitLatestResults: 24924 },
    diagnostics: { pageErrors: { raw: structuredClone(raw.pageErrors), supplement: structuredClone(supplement.pageErrors) }, assetErrors: { raw: structuredClone(raw.assetErrors), supplement: structuredClone(supplement.assetErrors) } }, newGenreReleaseAcceptance: deriveNewGenreAcceptance(raw, newGenreEntries, newGenreStyles) };
  return { raw, supplement, summary, rawHash, supplementHash, baselineHashes: hashes, newGenreEntries, newGenreStyles };
}
const a = auditFixture(), observed = verifyAuditPrerequisites(a);
assert.equal(observed.snapshot2AcceptancePreserved.played, 4); assert.equal(observed.snapshot2AcceptancePreserved.boundCoverDecoded, 2); assert.equal(observed.snapshot2AcceptancePreserved.independentProofBound, 4); assert.equal(observed.snapshot2AcceptancePreserved.failures.length, 3448); assert.equal(observed.snapshot2AcceptancePreserved.failures[0].cover, 'bound_cover_not_decoded');
assert.equal(observed.snapshot2AcceptancePreserved.pageErrorGate.passed, false); assert.equal(observed.snapshot2AcceptancePreserved.pageErrorCount, 1);
assert.equal(observed.snapshot2AcceptancePreserved.passed, false); assert.equal(observed.snapshot2PageErrorsPreserved.raw.length, 1); assert.equal(observed.build3BrowserAcceptanceClaimed, false);
for (const change of [
  x => { x.raw.build = contract.deltaBuild; }, x => { x.supplement.build = contract.deltaBuild; }, x => { x.summary.build = contract.deltaBuild; },
  x => { x.raw.provenance.verificationFinished = false; }, x => { x.raw.interrupted = 'SIGINT'; }, x => { x.raw.progress.observed--; },
  x => { x.supplement.plan.pop(); }, x => { x.summary.auditComplete = false; }, x => { x.summary.coverage.explicitLatestResults--; },
  x => { x.raw.provenance.endSourceHashes = {}; }, x => { x.raw.priorPhases = ['historical']; }, x => { x.raw.sourceHashes['app.js'] = contract.candidateAppHash; },
  x => { x.summary.inputs.raw.sha256 = digest('another file'); }, x => { x.summary.sharedSourceHashes['index.html'] = digest('index3'); },
  x => { x.summary.inputRunIds.raw = 'different run'; }, x => { x.supplement.origin = 'https://another.example'; }, x => { x.raw.configuration.readOnlyLookups = true; },
  x => { x.summary.diagnostics.pageErrors.raw = []; }, x => { delete x.summary.diagnostics.pageErrors; },
  x => { x.summary.diagnostics.assetErrors.supplement = []; }, x => { x.summary.diagnostics.pageErrors.raw[0].message = 'changed error'; },
  x => { delete x.summary.newGenreReleaseAcceptance; }, x => { x.summary.newGenreReleaseAcceptance.passed = true; },
  x => { x.summary.newGenreReleaseAcceptance.boundCoverDecoded++; }, x => { x.summary.newGenreReleaseAcceptance.played++; },
  x => { x.summary.newGenreReleaseAcceptance.independentProofBound++; }, x => { x.summary.newGenreReleaseAcceptance.pageErrorCount = 0; },
  x => { x.summary.newGenreReleaseAcceptance.pageErrorGate.passed = true; }, x => { x.summary.newGenreReleaseAcceptance.failures.shift(); },
  x => { x.summary.newGenreReleaseAcceptance.failures.reverse(); }, x => { x.newGenreEntries.delete(x.newGenreEntries.keys().next().value); },
  x => { x.raw.attempts.find(a => a.status === 'played').final.media.paused = true; },
  x => { x.raw.attempts.find(a => a.status === 'played').final.media.playedSeconds = 0.2; },
  x => { x.raw.attempts.find(a => a.status === 'played').final.media.source = 'https://fixture.invalid/other-recording'; }
]) { const changed = structuredClone(a); change(changed); refuses(() => verifyAuditPrerequisites(changed), 'unfinished/partial/relabelled snapshot2'); }

const diagnosticRoster = rawRosterForRows('slambient', Array.from({ length: 13 }, (_, i) => ({ style: 'slambient', artist: 'Synthetic diagnostic ' + i, song: 'Track ' + i, recording_id: 'apple_music:' + (200000 + i) })), 'synthetic-slambient.json');
const diagnostic = { ...structuredClone(a.raw), harnessHash: contract.diagnosticHarnessHash, runId: 'synthetic-observer2', plan: structuredClone(diagnosticRoster), progress: { observed: 13, target: 13 },
  attempts: diagnosticRoster.map((p, i) => ({ engine: 'chromium', ...p, attemptNumber: 1, startedAt: new Date(Date.parse('2026-12-09T17:30:00Z') + i).toISOString(), status: ['failed', 'gated', 'unavailable'][i % 3] })),
  configuration: { engineNames: ['chromium'], readOnlyLookups: false, minimumSeconds: 1 }, pageErrors: [{ message: 'original diagnostic error retained without attribution' }], passed: false };
const diagnosticOptions = { baselineHashes: a.baselineHashes, sourceSHA: a.raw.sha, origin: a.raw.origin, runnerHash: contract.diagnosticRunnerHash, expectedRoster: diagnosticRoster };
assert.equal(verifySlambientDiagnostic(diagnostic, diagnosticOptions).originalPassed, false);
assert.equal(verifySlambientDiagnostic(diagnostic, diagnosticOptions).pageErrorsPreserved.length, 1);
assert.equal(verifySlambientDiagnostic(diagnostic, diagnosticOptions).terminalCases, 13);
for (const change of [x => { x.build = contract.deltaBuild; }, x => { x.harnessHash = digest('different observer'); }, x => { x.provenance.verificationFinished = false; },
  x => { x.progress.observed--; }, x => { x.plan[0].style = 'breakbeat'; }, x => { x.sourceHashes['app.js'] = contract.candidateAppHash; },
  x => { x.configuration.readOnlyLookups = true; }, x => { x.interrupted = 'SIGINT'; },
  x => { x.complete = false; }, x => { x.assessedAllRows = false; }, x => { x.attempts.forEach(a => { a.status = 'pending'; }); },
  x => { x.attempts[0].status = 'interrupted'; }, x => { x.attempts.pop(); }, x => { x.attempts[0].caseKey = 'unknown'; },
  x => { x.plan[0].caseKey = x.plan[1].caseKey; }, x => { x.plan[0].recordingIds = ['apple_music:999999']; },
  x => { x.attempts.push(structuredClone(x.attempts[0])); }, x => { x.attempts[0].rowHash = digest('different row'); },
  x => { x.attempts[0].engine = 'webkit'; }, x => { x.attempts[0].startedAt = 'not a date'; },
  x => { x.attempts.push({ ...x.attempts[0], attemptNumber: 2, startedAt: '2026-12-09T17:40:00Z', status: 'pending' }); }
]) { const changed = structuredClone(diagnostic); change(changed); refuses(() => verifySlambientDiagnostic(changed, diagnosticOptions), 'diagnostic2 requires exact terminal coverage, never audio PASS'); }
refuses(() => verifySlambientDiagnostic(diagnostic, { ...diagnosticOptions, runnerHash: digest('changed observer file') }), 'fixed private observer source hash');
refuses(() => verifySlambientDiagnostic(diagnostic, { ...diagnosticOptions, expectedRoster: undefined }), 'expected frozen source roster is required');
const recoveredDiagnostic = structuredClone(diagnostic); recoveredDiagnostic.attempts.push({ ...diagnostic.attempts[0], attemptNumber: 2, startedAt: '2026-12-09T17:29:00Z', status: 'pending' });
assert.equal(verifySlambientDiagnostic(recoveredDiagnostic, diagnosticOptions).terminalCases, 13, 'older pending attempt remains preserved but terminal latest result is required');

let campaign = null;
if (opt('baseline')) {
  const baseline = JSON.parse(await readFile(path.resolve(root, opt('baseline'))));
  const baseApp = await readFile(path.resolve(root, baseline.baseFiles['app.js'].path));
  const candidate = await readFile(path.resolve(root, baseline.candidateApp.path));
  campaign = { actualAppDelta: verifyAppDelta(baseApp, candidate), candidateHash: digest(candidate), currentStateRefused: null };
  const logic = await readFile(path.resolve(root, baseline.logicCandidateApp.path));
  refuses(() => verifyAppDelta(baseApp, logic), 'logic917405 alone lacks cache epoch3');
  refuses(() => verifyAppDelta(baseApp, Buffer.from(candidate.toString() + '\n')), 'cache3 app must be exact derived hash');
  const oldRuntime = await readFile(path.resolve(root, baseline.baseFiles['catalog-runtime.js'].path)), nextRuntime = await readFile(path.resolve(root, baseline.cacheCandidates['catalog-runtime.js'].path));
  const oldRegistry = await readFile(path.resolve(root, baseline.baseFiles['web-genres.js'].path)), nextRegistry = await readFile(path.resolve(root, baseline.cacheCandidates['web-genres.js'].path));
  campaign.actualCacheLayerDelta = verifyRuntimeRegistryDelta(oldRuntime, nextRuntime, oldRegistry, nextRegistry);
  const manifestPath = 'data/runtime-catalog-v1/manifest.json', manifest = JSON.parse(await readFile(path.resolve(root, manifestPath)));
  const allNewPlans = [];
  for (const style of a.newGenreStyles) assert.match(style, /^synthetic_style_/); // No synthetic row enters the source campaign below.
  for (const style of Object.keys(manifest.styles).sort()) {
    const file = 'data/runtime-catalog-v1/' + manifest.styles[style];
    if (!/genre-reviewed/.test(manifest.styles[style])) {
      const registry = await import('../web-genres.js');
      if (!registry.default.groups.some(group => group.styles.some(def => def.id === style))) continue;
    }
    const rows = JSON.parse(await readFile(path.resolve(root, file))); allNewPlans.push(...rawRosterForRows(style, rows, file));
  }
  const actualNew = await prepareNewGenreGateEntries({ rawPlan: allNewPlans, registryBytes: oldRegistry, sourceHashes: baseline.rawSourceHashes });
  assert.equal(actualNew.entries.size, 1725); assert.equal(actualNew.styles.length, 24);
  campaign.actualNewGenreSourceBindings = { styles: actualNew.styles.length, entries: actualNew.entries.size, frozenPackShardProofBindings: true };
  const badPlan = structuredClone(allNewPlans); badPlan[0].recordingIds = ['apple_music:999999'];
  await rejects(() => prepareNewGenreGateEntries({ rawPlan: badPlan, registryBytes: oldRegistry, sourceHashes: baseline.rawSourceHashes }), 'source roster binding mismatch');
  await rejects(() => prepareNewGenreGateEntries({ rawPlan: allNewPlans, registryBytes: nextRegistry, sourceHashes: baseline.rawSourceHashes }), 'registry3 cannot replace saved registry2 for historical roster');
  if (process.argv.includes('--assert-unpromoted')) {
    const refusedReceipt = '.vercel/genre-depth-audit-20261209/release-delta-refusal-' + randomUUID() + '.json';
    const run = spawnSync(process.execPath, ['scripts/verify-genre-depth-release-delta.mjs', '--baseline=' + opt('baseline'), '--report=' + refusedReceipt], { cwd: root, encoding: 'utf8' });
    assert.equal(run.status, 1); assert.match(run.stderr, /app.js is not the exact promoted cache3 candidate/);
    await assert.rejects(access(path.resolve(root, refusedReceipt)), { code: 'ENOENT' });
    campaign.currentStateRefused = { exitCode: run.status, stderr: run.stderr.trim(), receiptWritten: false };
  }
}
const qa = { kind: 'offline_release_delta_gate_tests_not_release_acceptance', passed: true, negativeCases: negatives, syntheticBuffersOnly: true, campaign, promotedStateValidated: false, browserOrHttpRequests: 0, releaseReceiptWritten: false,
  testSourceHash: digest(await readFile(new URL(import.meta.url))), verifierSourceHash: digest(await readFile(new URL('./verify-genre-depth-release-delta.mjs', import.meta.url))) };
if (opt('report')) await writeFile(path.resolve(root, opt('report')), JSON.stringify(qa, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ passed: true, negativeCases: negatives, actualSourceCampaign: Boolean(campaign), currentUnpromotedStateRefused: Boolean(campaign?.currentStateRefused), releaseAccepted: false, browserOrHttpRequests: 0 }));
