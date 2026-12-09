#!/usr/bin/env node
// Offline source delta gate. Snapshot2 playback receipts never become build3
// receipts. This file neither promotes sources nor performs a build/request.
import { runInNewContext } from 'node:vm';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { minifyJavaScript } from './web-build-utils.mjs';
import { assessRecordingEvidence, assessEmbeddedEvidence, assessArtwork, recordingIdsForRow } from './verify-reviewed-genre-recordings.mjs';
import { validateReviewedWebGenreCatalog } from './web-genre-catalog-validation.mjs';
import { compactRow } from './build-runtime-catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), require = createRequire(import.meta.url);
const acorn = require(require.resolve('acorn', { paths: [require.resolve('terser')] }));
export const contract = Object.freeze({
  snapshotBuild: '20261209genredepth2', deltaBuild: '20261209genredepth3',
  baseAppHash: '15b93da581c2f95bd94677eaf6cbafe813ef37667c74842df5f49d0860537607',
  logicCandidateHash: '917405358c536c3d5e64a08ca6650578175e1df7261c26e24ed377095d9cee78',
  candidateAppHash: 'fc92be1006b4e4cb13295327885461ecad4870f66c614fce064e4a1c6ec35215',
  coverCandidateHash: '20fd50dbdbeacf7ce62bd9dd2acbdb1cee63516cb129bd17ddf2a0a29d9a6ff1',
  apiCoverGuardHash: '2dbe80ca26d623347705ef27b5d3da8e1d59dcb38ee4dae12d26f235331a7f19',
  diagnosticRunnerPath: '.vercel/genre-depth-audit-20261209/diagnose-pageerror-raw2.mjs',
  diagnosticRunnerHash: '337a458c0c746677689f63001a8ac5b666cd65788a2b7912f26265e54709e3ef',
  diagnosticHarnessHash: 'e13e3f297348bb074662a6939d9df48a7fbbbf57df87834ec77c231a38c77ff9',
  csvPath: 'data/electronic_artist_diversity_v24_20261105.csv', corePath: 'data/runtime-catalog-v1/core.json', breakbeatPath: 'data/runtime-catalog-v1/styles/breakbeat.json',
  oldCover: 'https://f4.bcbits.com/img/a1128648562_10.jpg', newCover: 'https://f4.bcbits.com/img/a2451936454_10.jpg',
  recordingId: '3046613237', artist: 'Atrice', title: 'Bath Tube', style: 'breakbeat', rawSourceHashCount: 294
});
export const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (ok, reason) => { if (!ok) throw new Error('Release delta refused: ' + reason); };
const text = bytes => Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes);
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
const buildDeclaration = source => source.match(/const SONIC_APP_BUILD_ID\s*=\s*"[^"]+";/)?.[0];
const rawAllowed = new Set(['app.js', 'app.min.js', 'index.html', 'catalog-runtime.js', 'catalog-runtime.min.js', 'web-genres.js', contract.corePath, contract.breakbeatPath]);
function local(file) {
  fail(typeof file === 'string' && file && !path.isAbsolute(file), 'expected a relative local path');
  const absolute = path.resolve(root, file); fail(absolute.startsWith(root) && absolute !== root, 'path leaves checkout'); return absolute;
}

export function inspectIdentitySourceDelta(before, after, expectedUnchanged = 2126) {
  const functions = source => new Map(acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' }).body.filter(node => node.type === 'FunctionDeclaration').map(node => [node.id.name, source.slice(node.start, node.end)]));
  const old = functions(before), next = functions(after), changed = [...old].filter(([name, value]) => next.get(name) !== value).map(([name]) => name).sort();
  fail(same(changed, ['anonymousExposureRecordingKeys', 'recordingIdentityKeys']), 'unexpected changed or missing app function');
  fail(same([...next.keys()].filter(name => !old.has(name)), ['providerRecordingIdentityKey']), 'unexpected added app function');
  fail(old.size - changed.length === expectedUnchanged, 'unchanged function count differs');
  let reconstructed = after;
  for (const name of changed) reconstructed = reconstructed.replace(next.get(name), old.get(name));
  reconstructed = reconstructed.replace(next.get('providerRecordingIdentityKey') + '\n\n', '').replace(buildDeclaration(after), buildDeclaration(before));
  fail(reconstructed === before, 'non-history app bytes changed');
  return { changedExistingFunctions: changed, newFunction: 'providerRecordingIdentityKey', unchangedExistingFunctions: expectedUnchanged,
    otherBytesIdenticalExceptBuildId: true, librarySourcePreviewRenderBytesIdentical: true };
}
export function verifyAppDelta(before, after) {
  fail(digest(before) === contract.baseAppHash, 'base app2 snapshot hash differs');
  fail(digest(after) === contract.candidateAppHash, 'app.js is not the exact promoted cache3 candidatefc92; app2/logic917405 drafts are refused');
  const oldCache = 'const EXTERNAL_DATASET_CACHE_VERSION = "20261208depth2";', nextCache = `const EXTERNAL_DATASET_CACHE_VERSION = "${contract.deltaBuild}";`;
  fail(text(after).split(nextCache).length === 2, 'app cache epoch3 assignment is not unique');
  const logicSource = text(after).replace(nextCache, oldCache);
  fail(digest(logicSource) === contract.logicCandidateHash, 'cache3 app differs from logic917405 beyond the one cache constant');
  return { ...inspectIdentitySourceDelta(text(before), logicSource), logicProofSourceHash: contract.logicCandidateHash, cache3SourceHash: contract.candidateAppHash,
    cacheConstantOnlyFromLogicCandidate: true, allFunctionBodiesIdenticalToLogic917405: true, externalCacheEpoch: contract.deltaBuild };
}
export function verifyLiteralVersionDelta(before, after, oldLiteral, nextLiteral, label) {
  fail(text(before).split(oldLiteral).length === 2, label + ' old version occurrence is not unique');
  fail(text(after) === text(before).replace(oldLiteral, nextLiteral), label + ' changed beyond its exact cache version literal');
  return true;
}
export function verifyRuntimeRegistryDelta(beforeRuntime, afterRuntime, beforeRegistry, afterRegistry) {
  verifyLiteralVersionDelta(beforeRuntime, afterRuntime, `const VERSION = "${contract.snapshotBuild}";`, `const VERSION = "${contract.deltaBuild}";`, 'runtime');
  verifyLiteralVersionDelta(beforeRegistry, afterRegistry, `version: "${contract.snapshotBuild}"`, `version: "${contract.deltaBuild}"`, 'registry');
  return { runtimeVersion: contract.deltaBuild, registryVersion: contract.deltaBuild, onlyVersionLiteralsChanged: true, versionsAgree: true };
}
export function verifyIndexDelta(before, after) {
  let expected = text(before);
  const assets = ['app.min.js', 'catalog-runtime.min.js', 'web-genres.js'];
  for (const asset of assets) {
    const old = `${asset}?v=${contract.snapshotBuild}`, next = `${asset}?v=${contract.deltaBuild}`;
    fail(expected.split(old).length === 2, 'baseline must contain exactly one version2 query: ' + asset); expected = expected.replace(old, next);
  }
  fail(text(after) === expected, 'index may change only the three app/runtime/registry queries2 to3');
  return { exactlyThreeQueriesChanged: true, assets, queryEpoch: contract.deltaBuild, allOtherBytesIdentical: true };
}
export function verifyFrozenHashes(expected, observed, allowed = rawAllowed) {
  fail(expected && observed && Object.keys(expected).length, 'empty source-hash inventory');
  for (const [file, hash] of Object.entries(expected)) {
    fail(/^[a-f0-9]{64}$/.test(hash), 'invalid frozen hash: ' + file);
    fail(Object.hasOwn(observed, file), 'missing current file hash: ' + file);
    if (!allowed.has(file)) fail(observed[file] === hash, 'unapproved raw source change: ' + file);
  }
  return { checked: Object.keys(expected).length, allowedPaths: [...allowed], manifestIntegrityNotExempted: true };
}
export function verifyCoverDelta({ beforeCsv, afterCsv, beforeCore, afterCore, beforeBreakbeat, afterBreakbeat }) {
  const oldUrl = Buffer.from(contract.oldCover), csv = Buffer.from(beforeCsv), at = csv.indexOf(oldUrl);
  fail(at >= 0 && csv.indexOf(oldUrl, at + 1) === -1, 'old CSV cover must occur exactly once');
  fail(csv.subarray(0, at).toString('utf8').split(/\r?\n/).length === 21, 'CSV cover locator is not physical line21');
  const expectedCsv = Buffer.concat([csv.subarray(0, at), Buffer.from(contract.newCover), csv.subarray(at + oldUrl.length)]);
  fail(Buffer.from(afterCsv).equals(expectedCsv), 'CSV bytes differ beyond the one cover URL replacement');
  const changes = [];
  for (const [file, beforeBytes, afterBytes, index] of [[contract.corePath, beforeCore, afterCore, 241], [contract.breakbeatPath, beforeBreakbeat, afterBreakbeat, 1]]) {
    const before = JSON.parse(text(beforeBytes)), after = JSON.parse(text(afterBytes));
    fail(Array.isArray(before) && Array.isArray(after), 'runtime data must remain arrays');
    const row = before[index];
    fail(row?.artist === contract.artist && row.song === contract.title && row.style === contract.style && String(row.bandcamp_track_id) === contract.recordingId && row.cover_art_url === contract.oldCover, 'wrong source row locator: ' + file);
    const expected = structuredClone(before); expected[index].cover_art_url = contract.newCover;
    fail(same(after, expected), 'JSON changed beyond allowed cover_art_url: ' + file);
    // The frozen builder emits compact JSON plus newline. Reject formatting or
    // property-order noise too, so unrelated recording row hashes stay stable.
    fail(Buffer.from(afterBytes).equals(Buffer.from(JSON.stringify(expected) + '\n')), 'noncanonical or extra generated JSON byte delta: ' + file);
    changes.push({ path: file, arrayIndex: index, changedFields: ['cover_art_url'], otherRowsFieldsAndOrderIdentical: true });
  }
  return { sourceCsv: { path: contract.csvPath, line: 21, occurrencesReplaced: 1, allOtherBytesIdentical: true }, generated: changes,
    recordingIdsPreviewUrlsMetricsAndCreditsUnchanged: true, identityOrAudioProofAdded: false };
}
export async function verifyCanonicalMinApp(source, actualMin, asset = 'app.js') {
  const expected = await minifyJavaScript(text(source), asset);
  fail(Buffer.from(actualMin).equals(Buffer.from(expected)), asset + ' minified output is stale or not canonical');
  return { canonical: true, asset, sha256: digest(actualMin), canonicalSha256: digest(expected), comparedToSourceNotDeclaredIdenticalToSnapshot2: true };
}
export async function verifyReadSetStable(observed, reader = file => readFile(local(file))) {
  const checks = await Promise.allSettled(Object.entries(observed).map(async ([file, hash]) => fail(digest(await reader(file)) === hash, 'source changed while verifying: ' + file)));
  for (const check of checks) if (check.status === 'rejected') throw check.reason;
  return { checkedFiles: checks.length, sourceDataHashesIdenticalAtStartAndEnd: true };
}
// Rebuild only the unchanged new24 memberships. The frozen full summarizer's
// preparer reads app2/registry2 live bytes, which will correctly reject app3;
// this gate instead reads its saved registry2 and hash-pinned unchanged packs.
export function rawRosterForRows(style, rows, catalogPath) {
  const occurrences = new Map();
  return rows.map(row => {
    fail(row.style === style, 'shard contains a different style: ' + style);
    const rowHash = digest(JSON.stringify(row)), recordingIds = recordingIdsForRow(row);
    const stable = digest(JSON.stringify({ style, recordingIds, artist: row.artist, title: row.song, rowHash }));
    const n = (occurrences.get(stable) || 0) + 1; occurrences.set(stable, n);
    return { caseKey: `${style}|${recordingIds[0] || 'metadata-only'}|${stable.slice(0, 20)}|${n}`, style, recordingIds,
      artist: row.artist, title: row.song, rowHash, catalogPath };
  });
}
export async function prepareNewGenreGateEntries({ rawPlan, registryBytes, sourceHashes, readSource = file => readFile(local(file)) }) {
  fail(digest(registryBytes) === sourceHashes['web-genres.js'], 'saved registry2 does not match audit2');
  const sandbox = { module: { exports: {} } }; runInNewContext(text(registryBytes), sandbox);
  const definitions = sandbox.module.exports.groups.flatMap(group => group.styles);
  const styles = definitions.map(definition => definition.id);
  fail(styles.length === 24 && new Set(styles).size === 24, 'new24 registry roster differs');
  const read = async file => { const bytes = await readSource(file); fail(digest(bytes) === sourceHashes[file], 'new24 source differs from audit2: ' + file); return JSON.parse(text(bytes)); };
  const manifest = await read('data/runtime-catalog-v1/manifest.json'), entries = new Map(), expectedRoster = [];
  for (const definition of [...definitions].sort((a, b) => a.id.localeCompare(b.id))) {
    const payload = await read(definition.catalogPath); validateReviewedWebGenreCatalog(payload, definition.id, definition.catalogPath);
    const proofs = new Map(payload.records.map(record => {
      const row = compactRow(record.row, definition.catalogPath); fail(row, 'new24 row cannot be compacted');
      return [digest(JSON.stringify(row)), record.proof];
    }));
    const file = 'data/runtime-catalog-v1/' + manifest.styles[definition.id], rows = await read(file);
    fail(rows.length === manifest.counts[definition.id] && rows.length === payload.records.length, 'new24 pack/shard count differs');
    const roster = rawRosterForRows(definition.id, rows, file); expectedRoster.push(...roster);
    for (const [index, p] of roster.entries()) {
      const row = rows[index], proof = proofs.get(p.rowHash);
      fail(proof?.recordingId === row.recording_id && proof.style === row.style, 'new24 row lacks its own exact proof');
      fail(!entries.has(p.caseKey), 'duplicate new24 case key');
      entries.set(p.caseKey, { ...p, row, proof, independentProofVerified: true, publishedPreview: row.preview_url });
    }
  }
  const planned = rawPlan.filter(p => styles.includes(p?.style));
  fail(expectedRoster.length === 1725 && planned.length === 1725, 'new24 membership count differs');
  fail(same(planned.map(p => Object.fromEntries(Object.keys(expectedRoster[0]).map(key => [key, p[key]]))), expectedRoster), 'new24 plan omits, changes or reorders a frozen membership');
  return { entries, styles };
}
// Mirrors the frozen summary's new24 predicate and iteration order, using the
// original pure media/art validators. Failed/gated/unavailable remain failures.
export function deriveNewGenreAcceptance(raw, entries, styles) {
  fail(entries instanceof Map && entries.size > 0 && Array.isArray(styles) && styles.length > 0, 'bound new-genre inputs required');
  fail(Array.isArray(raw.attempts) && Array.isArray(raw.assetErrors) && Array.isArray(raw.pageErrors), 'raw evidence/diagnostic arrays missing');
  const latest = new Map(), attemptKeys = new Set(), engines = ['chromium', 'webkit'];
  const ordered = [...raw.attempts].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.attemptNumber - b.attemptNumber);
  for (const a of ordered) {
    const entry = entries.get(a.caseKey); if (!entry) { fail(!styles.includes(a.style), 'unknown new24 attempt'); continue; }
    fail(engines.includes(a.engine) && a.rowHash === entry.rowHash && Number.isSafeInteger(a.attemptNumber) && a.attemptNumber > 0 && Number.isFinite(Date.parse(a.startedAt)), 'invalid new24 attempt identity/order');
    for (const [key, expected] of [['style', entry.style], ['artist', entry.artist], ['title', entry.title], ['recordingIds', entry.recordingIds]]) if (a[key] !== undefined) fail(same(a[key], expected), 'new24 attempt binding differs: ' + key);
    const attemptKey = a.engine + '|' + a.caseKey + '|' + a.attemptNumber;
    fail(!attemptKeys.has(attemptKey), 'duplicate new24 attempt'); attemptKeys.add(attemptKey);
    fail(['played', 'failed', 'gated', 'unavailable', 'pending', 'interrupted'].includes(a.status), 'unknown new24 status');
    let audioVerified = false, cover = { status: 'unobserved', passed: false }, proofBound = false;
    if (a.status === 'played') {
      fail(a.browserAttempted === true, 'played new24 case has no browser attempt');
      const evidence = a.playback ? assessEmbeddedEvidence(entry, a.final, a.playback, raw.configuration.minimumSeconds) : assessRecordingEvidence(entry, a.final, a.baseline, raw.configuration.minimumSeconds);
      fail(evidence?.passed === true, 'new24 played evidence does not revalidate: ' + a.caseKey + ': ' + evidence?.reason);
      audioVerified = true; cover = assessArtwork(entry, a.final?.cover);
      proofBound = entry.independentProofVerified === true && Boolean(entry.proof?.recordingId) && a.final?.proofId === entry.proof.recordingId;
    }
    latest.set(a.engine + '|' + a.caseKey, { engine: a.engine, caseKey: a.caseKey, style: entry.style, status: a.status, reason: a.reason || null, audioVerified, cover, proofBound });
  }
  for (const entry of entries.values()) for (const engine of engines) fail(latest.has(engine + '|' + entry.caseKey), 'missing new24 result');
  const cells = [...latest.values()], failures = cells.filter(c => c.status !== 'played' || !c.audioVerified || c.cover.status !== 'bound_cover_decoded' || !c.cover.passed || !c.proofBound);
  return { passed: cells.length === entries.size * 2 && failures.length === 0 && raw.assetErrors.length === 0 && raw.pageErrors.length === 0,
    pageErrorCount: raw.pageErrors.length, pageErrorGate: { passed: raw.pageErrors.length === 0, scope: 'entire raw campaign, including legacy styles; zero JavaScript errors required', reason: raw.pageErrors.length ? 'raw_campaign_has_javascript_errors' : null },
    styles: [...styles].sort(), membershipsPerEngine: entries.size, requiredCaseEnginePairs: entries.size * 2, observed: cells.length,
    played: cells.filter(c => c.status === 'played' && c.audioVerified).length,
    boundCoverDecoded: cells.filter(c => c.cover.status === 'bound_cover_decoded' && c.cover.passed).length,
    independentProofBound: cells.filter(c => c.proofBound).length,
    failures: failures.map(c => ({ engine: c.engine, caseKey: c.caseKey, style: c.style, status: c.status, reason: c.reason, cover: c.cover.status, proofBound: c.proofBound })) };
}
export function verifyAuditPrerequisites({ raw, supplement, summary, rawHash, supplementHash, baselineHashes, newGenreEntries, newGenreStyles }) {
  for (const [label, report, rows] of [['raw', raw, 11893], ['supplement', supplement, 569]]) {
    fail(report?.build === contract.snapshotBuild, label + ' must remain snapshot2, never relabeled as3');
    fail(report.provenance?.verificationStarted === true && report.provenance?.verificationFinished === true && report.finishedAt && !report.error && !report.interrupted, label + ' is unfinished or interrupted');
    fail(report.assessedAllRows === true && report.complete === true && report.plan?.length === rows && report.progress?.observed === rows * 2 && report.progress?.target === rows * 2, label + ' coverage is incomplete');
    fail(same(report.provenance.startSourceHashes, report.sourceHashes) && same(report.provenance.endSourceHashes, report.sourceHashes), label + ' source verification differs');
    fail(same(report.configuration?.engineNames, ['chromium', 'webkit']) && report.configuration.readOnlyLookups === false && report.configuration.minimumSeconds >= 1, label + ' playback/request criteria differ');
    fail(!report.priorPhases?.length && !report.provenance.priorPhases?.length, label + ' imports historical phases');
  }
  fail(same(raw.sourceHashes, baselineHashes), 'final raw2 differs from the captured source inventory');
  const common = Object.keys(raw.sourceHashes).filter(file => Object.hasOwn(supplement.sourceHashes, file)).sort();
  for (const file of common) fail(raw.sourceHashes[file] === supplement.sourceHashes[file], 'raw2/supplement2 shared hash differs: ' + file);
  fail(raw.origin === supplement.origin && raw.sha === supplement.sha, 'snapshot2 origins/source SHA differ');
  fail(summary?.kind === 'offline_catalog_playback_audit_summary' && summary.build === contract.snapshotBuild && summary.auditComplete === true, 'finished summary2 is required; summary3 relabeling is refused');
  fail(summary.inputs?.raw?.sha256 === rawHash && summary.inputs?.supplement?.sha256 === supplementHash, 'summary2 does not bind these exact completed inputs');
  fail(same(summary.inputRunIds, { raw: raw.runId, supplement: supplement.runId }) && summary.sourceSHA === raw.sha && summary.origin === raw.origin, 'summary2 run/source identity differs');
  fail(same(summary.sharedSourceHashes, Object.fromEntries(common.map(file => [file, raw.sourceHashes[file]]))), 'summary2 shared source hashes differ');
  const c = summary.coverage;
  fail(c?.styles === 204 && same(c.engines, ['chromium', 'webkit']) && c.rawRowsPerEngine === 11893 && c.supplementRowsPerEngine === 569 && c.totalCasesPerEngine === 12462 && c.totalCaseEnginePairs === 24924 && c.explicitLatestResults === 24924, 'summary2 is partial or its matrix totals differ');
  for (const report of [raw, supplement]) fail(Array.isArray(report.pageErrors) && Array.isArray(report.assetErrors), 'source diagnostic arrays missing');
  const diagnostics = { assetErrors: { raw: raw.assetErrors, supplement: supplement.assetErrors }, pageErrors: { raw: raw.pageErrors, supplement: supplement.pageErrors } };
  fail(same(summary.diagnostics, diagnostics), 'summary2 omits or changes original error diagnostics');
  fail(newGenreEntries instanceof Map && newGenreEntries.size === 1725 && newGenreStyles?.length === 24 && new Set(newGenreStyles).size === 24, 'exact source-bound new24 inputs required');
  fail(same(summary.newGenreReleaseAcceptance, deriveNewGenreAcceptance(raw, newGenreEntries, newGenreStyles)), 'summary2 new24 audio/cover/proof/error acceptance differs from original evidence');
  return { snapshotBuild: contract.snapshotBuild, matrixCases: 24924, auditComplete: true, allPlaybackVerified: summary.allPlaybackVerified,
    snapshot2PageErrorsPreserved: summary.diagnostics?.pageErrors || null, snapshot2AcceptancePreserved: summary.newGenreReleaseAcceptance,
    deltaBuild: contract.deltaBuild, snapshot2NotRelabeledAs3: true, build3BrowserAcceptanceClaimed: false };
}
export function verifySlambientDiagnostic(diagnostic, { baselineHashes, sourceSHA, origin, runnerHash, expectedRoster }) {
  fail(runnerHash === contract.diagnosticRunnerHash && diagnostic?.harnessHash === contract.diagnosticHarnessHash, 'Slambient diagnostic runner/harness differs from the fixed observer');
  fail(diagnostic.build === contract.snapshotBuild && diagnostic.sha === sourceSHA && diagnostic.origin === origin, 'Slambient diagnostic must remain on the same snapshot2');
  fail(diagnostic.provenance?.verificationStarted === true && diagnostic.provenance?.verificationFinished === true && diagnostic.finishedAt && !diagnostic.error && !diagnostic.interrupted, 'Slambient diagnostic has not concluded source verification');
  fail(same(diagnostic.provenance.startSourceHashes, diagnostic.sourceHashes) && same(diagnostic.provenance.endSourceHashes, diagnostic.sourceHashes), 'Slambient diagnostic start/end sources differ');
  fail(diagnostic.sourceHashes?.['app.js'] === contract.baseAppHash, 'Slambient diagnostic app is not snapshot2');
  for (const [file, hash] of Object.entries(diagnostic.sourceHashes)) fail(baselineHashes[file] === hash, 'Slambient diagnostic source differs: ' + file);
  fail(diagnostic.plan?.length === 13 && diagnostic.plan.every(row => row.style === 'slambient') && diagnostic.progress?.observed === 13 && diagnostic.progress?.target === 13, 'Slambient diagnostic plan/observations are incomplete');
  fail(diagnostic.complete === true && diagnostic.assessedAllRows === true, 'Slambient diagnostic is not completely assessed');
  fail(expectedRoster?.length === 13 && new Set(expectedRoster.map(p => p.caseKey)).size === 13 && expectedRoster.every(p => p.style === 'slambient'), 'exact Slambient source roster required');
  const planIdentity = p => Object.fromEntries(Object.keys(expectedRoster[0]).map(key => [key, p[key]]));
  fail(same(diagnostic.plan.map(planIdentity), expectedRoster), 'Slambient diagnostic roster differs from frozen shard');
  fail(Array.isArray(diagnostic.attempts), 'Slambient attempts missing');
  const roster = new Map(expectedRoster.map(p => [p.caseKey, p])), latest = new Map(), seen = new Set();
  for (const a of [...diagnostic.attempts].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.attemptNumber - b.attemptNumber)) {
    const p = roster.get(a.caseKey), attemptKey = a.caseKey + '|' + a.attemptNumber;
    fail(p && a.engine === 'chromium' && a.rowHash === p.rowHash && Number.isSafeInteger(a.attemptNumber) && a.attemptNumber > 0 && Number.isFinite(Date.parse(a.startedAt)), 'Slambient attempt identity/order differs');
    fail(!seen.has(attemptKey), 'duplicate Slambient attempt'); seen.add(attemptKey);
    for (const key of ['style', 'artist', 'title', 'recordingIds']) if (a[key] !== undefined) fail(same(a[key], p[key]), 'Slambient attempt binding differs');
    latest.set(a.caseKey, a);
  }
  fail(latest.size === 13 && [...latest.values()].every(a => ['played', 'unavailable', 'gated', 'failed'].includes(a.status)), 'Slambient has missing, pending or interrupted latest results');
  fail(same(diagnostic.configuration?.engineNames, ['chromium']) && diagnostic.configuration.readOnlyLookups === false && diagnostic.configuration.minimumSeconds >= 1, 'Slambient diagnostic criteria differ');
  fail(!diagnostic.priorPhases?.length && !diagnostic.provenance.priorPhases?.length, 'Slambient diagnostic imports another phase');
  return { build: contract.snapshotBuild, concluded: true, runId: diagnostic.runId, harnessHash: contract.diagnosticHarnessHash, runnerHash,
    complete: true, assessedAllRows: true, terminalCases: latest.size, pageErrorsPreserved: diagnostic.pageErrors, originalPassed: diagnostic.passed, originalAvailability: diagnostic.availability,
    audioPassRequiredByThisStageGate: false, errorAttributionAdded: false, relabeledAsBuild3: false };
}

async function loadBaseline(file) {
  const bytes = await readFile(local(file)), b = JSON.parse(bytes);
  fail(b.kind === 'source_snapshot2_only_not_release_acceptance' && b.snapshotBuild === contract.snapshotBuild && b.futureDeltaBuild === contract.deltaBuild, 'wrong baseline snapshot kind/build');
  fail(b.policyRevision?.kind === 'cache-epoch3-authorized-delta', 'baseline lacks the authorized cache3 policy revision');
  fail(Object.keys(b.rawSourceHashes || {}).length === contract.rawSourceHashCount && b.rawSourceHashes['app.js'] === contract.baseAppHash, 'baseline raw inventory differs');
  fail(b.logicCandidateApp?.sha256 === contract.logicCandidateHash && b.candidateApp?.sha256 === contract.candidateAppHash && b.coverCandidate?.sha256 === contract.coverCandidateHash, 'candidate pins differ');
  const saved = {};
  for (const [source, info] of Object.entries({ ...b.snapshotFiles, ...b.baseFiles })) {
    const value = await readFile(local(info.path)); fail(digest(value) === info.sha256, 'private baseline bytes changed: ' + source); saved[source] = value;
    if (b.rawSourceHashes[source]) fail(info.sha256 === b.rawSourceHashes[source], 'private baseline does not match raw2: ' + source);
    if (b.extraSourceHashes[source]) fail(info.sha256 === b.extraSourceHashes[source], 'private baseline does not match extra source pin: ' + source);
  }
  for (const source of [contract.csvPath, contract.corePath, contract.breakbeatPath, 'app.js', 'app.min.js', 'index.html', 'catalog-runtime.js', 'web-genres.js']) fail(saved[source], 'missing baseline copy: ' + source);
  const coverBytes = await readFile(local(b.coverCandidate.path)); fail(digest(coverBytes) === contract.coverCandidateHash, 'official cover candidate changed');
  const cover = JSON.parse(coverBytes); fail(cover.recordingId === 'bandcamp:' + contract.recordingId && cover.oldImageURL === contract.oldCover && cover.newImageURL === contract.newCover, 'official artwork binding differs');
  fail(cover.sourcePayload.path === contract.csvPath && cover.sourcePayload.csvLine === 21 && cover.sourcePayload.dataRowIndex === 19, 'official CSV locator differs');
  fail(digest(saved[contract.csvPath]) === cover.sourcePayload.sha256Before, 'source CSV is not the official cover candidate baseline');
  for (const [file, index] of [[contract.corePath, 241], [contract.breakbeatPath, 1]]) {
    const locator = cover.generatedPayloadLocators.find(value => value.path === file && value.arrayIndex === index);
    fail(locator && digest(saved[file]) === locator.sourceFileSha256Before, 'official generated source locator differs: ' + file);
    const row = JSON.parse(text(saved[file]))[index]; fail(digest(JSON.stringify(row)) === locator.rowHashBefore, 'official old row hash differs: ' + file);
    const expected = { ...row, cover_art_url: contract.newCover }; fail(digest(JSON.stringify(expected)) === locator.rowHashCandidate, 'official new row hash differs: ' + file);
  }
  for (const artifact of cover.artifacts) fail(digest(await readFile(local(artifact.path))) === artifact.sha256, 'official artwork artifact changed: ' + artifact.path);
  return { baseline: b, saved, cover, manifestHash: digest(bytes) };
}

async function main() {
  const args = process.argv.slice(2), opt = (key, fallback = '') => args.find(arg => arg.startsWith('--' + key + '='))?.slice(key.length + 3) ?? fallback;
  if (args.includes('--help')) { console.log('node scripts/verify-genre-depth-release-delta.mjs --raw=FINAL_RAW2 --supplement=FINAL_SUPPLEMENT2 --summary=FINAL_SUMMARY2 --slambient-diagnostic=CONCLUDED_DIAGNOSTIC2 [--baseline=.vercel/genre-depth-audit-20261209/release-delta2-baseline/manifest.cache3.json] [--report=NEW_RECEIPT.json]\nOffline source-delta gate only. Exact cache3 derivation from logic917405, runtime/registry3, three index queries3, canonical app/runtime mins, one cover patch. Requires completed snapshot2 bulk/supplement/summary and fixed Slambient observer; diagnostic errors/audio failures remain preserved. Refuses unpromoted app2/logic-only917405, extra data/manifest/API-guard changes or unfinished/relabelled audit2. Writes only an explicitly requested new receipt after every check passes; never promotes, builds, fetches or claims browser/audio acceptance for3.'); return; }
  fail(args.every(arg => /^--(?:raw|supplement|summary|slambient-diagnostic|baseline|report)=/.test(arg)), 'unknown or unsafe CLI argument');
  const baselinePath = opt('baseline', '.vercel/genre-depth-audit-20261209/release-delta2-baseline/manifest.cache3.json');
  const { baseline: b, saved, cover, manifestHash } = await loadBaseline(baselinePath);
  const app = await readFile(local('app.js'));
  // Refuse today's unpromoted app before touching future/missing audit inputs.
  const sourceDelta = verifyAppDelta(saved['app.js'], app);
  const files = [...new Set([...Object.keys(b.rawSourceHashes), ...Object.keys(b.extraSourceHashes), contract.csvPath])];
  const current = new Map();
  for (const file of files) current.set(file, await readFile(local(file)));
  const currentHashes = Object.fromEntries([...current].map(([file, bytes]) => [file, digest(bytes)]));
  fail(currentHashes['app.js'] === contract.candidateAppHash && current.get('app.js').equals(app), 'app changed between source and inventory reads');
  const frozen = verifyFrozenHashes(b.rawSourceHashes, currentHashes);
  verifyFrozenHashes(b.extraSourceHashes, currentHashes, new Set(['catalog-runtime.js', 'catalog-runtime.min.js', 'web-genres.js']));
  fail(currentHashes['lib/api/_cover-art.js'] === contract.apiCoverGuardHash, 'API cover provider guard hash differs');
  const cacheLayerDelta = verifyRuntimeRegistryDelta(saved['catalog-runtime.js'], current.get('catalog-runtime.js'), saved['web-genres.js'], current.get('web-genres.js'));
  fail(require('terser/package.json').version === b.minifier.version, 'minifier version differs from captured build tooling');
  const indexDelta = verifyIndexDelta(saved['index.html'], current.get('index.html'));
  const coverDelta = verifyCoverDelta({ beforeCsv: saved[contract.csvPath], afterCsv: current.get(contract.csvPath), beforeCore: saved[contract.corePath], afterCore: current.get(contract.corePath), beforeBreakbeat: saved[contract.breakbeatPath], afterBreakbeat: current.get(contract.breakbeatPath) });
  fail(currentHashes[contract.csvPath] === cover.sourcePayload.candidateSha256, 'CSV candidate digest differs');
  const minApp = await verifyCanonicalMinApp(app, current.get('app.min.js'));
  const minRuntime = await verifyCanonicalMinApp(current.get('catalog-runtime.js'), current.get('catalog-runtime.min.js'), 'catalog-runtime.js');
  fail(opt('raw') && opt('supplement') && opt('summary') && opt('slambient-diagnostic'), '--raw, --supplement, --summary and --slambient-diagnostic concluded inputs are required');
  const inputs = {};
  for (const key of ['raw', 'supplement', 'summary', 'slambient-diagnostic']) { const file = opt(key), bytes = await readFile(local(file)); inputs[key] = { path: file, sha256: digest(bytes), value: JSON.parse(bytes) }; }
  const newGenres = await prepareNewGenreGateEntries({ rawPlan: inputs.raw.value.plan, registryBytes: saved['web-genres.js'], sourceHashes: b.rawSourceHashes });
  const snapshot2 = verifyAuditPrerequisites({ raw: inputs.raw.value, supplement: inputs.supplement.value, summary: inputs.summary.value, rawHash: inputs.raw.sha256, supplementHash: inputs.supplement.sha256, baselineHashes: b.rawSourceHashes, newGenreEntries: newGenres.entries, newGenreStyles: newGenres.styles });
  const runnerHash = digest(await readFile(local(contract.diagnosticRunnerPath))); currentHashes[contract.diagnosticRunnerPath] = runnerHash;
  const slambientPath = 'data/runtime-catalog-v1/styles/slambient.json';
  fail(currentHashes[slambientPath] === b.rawSourceHashes[slambientPath], 'Slambient frozen shard differs');
  const expectedRoster = rawRosterForRows('slambient', JSON.parse(text(current.get(slambientPath))), slambientPath);
  const priorDiagnostic2 = verifySlambientDiagnostic(inputs['slambient-diagnostic'].value, { baselineHashes: b.rawSourceHashes, sourceSHA: inputs.raw.value.sha, origin: inputs.raw.value.origin, runnerHash, expectedRoster });
  for (const file of Object.keys(inputs.supplement.value.sourceHashes)) {
    if (!Object.hasOwn(currentHashes, file)) currentHashes[file] = digest(await readFile(local(file)));
  }
  verifyFrozenHashes(inputs.supplement.value.sourceHashes, currentHashes, rawAllowed);
  const endVerification = await verifyReadSetStable(currentHashes);
  const receipt = { schemaVersion: 1, kind: 'genre_depth_release_source_delta_verification', passed: true, sourceDeltaOnly: true, verifiedAt: new Date().toISOString(),
    snapshot2, priorDiagnostic2, deltaBuild: contract.deltaBuild, baseline: { path: baselinePath, sha256: manifestHash }, inputs: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, { path: v.path, sha256: v.sha256 }])),
    sourceDelta, cacheLayerDelta, indexDelta, coverDelta, minApp, minRuntime, frozen, endVerification, apiCoverGuard: { path: 'lib/api/_cover-art.js', sha256: contract.apiCoverGuardHash, unchanged: true },
    currentAllowedDeltaHashes: Object.fromEntries([...rawAllowed, contract.csvPath].map(file => [file, currentHashes[file]])),
    limits: ['Snapshot2 playback matrix and its first failures remain snapshot2.', 'This validates an exact source/data delta; it performs no browser/audio/HTTP test for3.', 'Official cover metadata/HTTP/pixel-decode artifacts are pinned; future browser artwork acceptance is separate.', 'No provider equivalence, new audio proof or generic manifest-integrity exemption is introduced.'] };
  if (opt('report')) {
    const file = opt('report'); fail(file.endsWith('.json') && /^(?:reports\/|\.vercel\/)/.test(file), 'receipt must be a new local reports/private JSON');
    const target = local(file); await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }
  console.log(JSON.stringify({ passed: true, sourceDeltaOnly: true, snapshotBuild: contract.snapshotBuild, deltaBuild: contract.deltaBuild, report: opt('report') || null, build3BrowserAcceptanceClaimed: false }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
