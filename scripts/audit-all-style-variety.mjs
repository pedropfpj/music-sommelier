#!/usr/bin/env node
// Offline diagnosis, not playback acceptance. Real app catalog/eligibility/
// selector/history functions run in VM; no provider, browser or media is used.
import assert from 'node:assert/strict';
import { assertStyleCatalogContract } from './style-catalog-contract.mjs';
import { readFile, writeFile, appendFile, mkdir, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const argument = (name, fallback = '') => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
if (args.includes('--help')) {
  console.log('Usage: node scripts/audit-all-style-variety.mjs [--report=PATH] [--steps=12..24] [--styles=id,id] [--app-source=LOCAL_SOURCE]\nDefault: all configured manifest styles,24 actual offline selections per fresh VM profile. An optional local source permits a separately hashed private candidate; served assets remain unchanged. Local proof/shard rows pass through real merge/finalize/eligibility; ranked, instant and interaction selectors share actual presentation history. Reports source/identity gaps, route POTENTIAL and hard exclusions. Does not resolve providers, prepare media, infer BPM or establish playback. No app/assets/data/harness writes.');
  process.exit(0);
}
const digest = value => createHash('sha256').update(value).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const discovery = createRequire(import.meta.url)('../discovery-experience.js');
const steps = Number(argument('steps', '24'));
assert.ok(Number.isInteger(steps) && steps >= 12 && steps <= 24);
const reportPath = path.resolve(root, argument('report', '.vercel/genre-depth-audit-20261209/all-style-variety.json'));
await mkdir(path.dirname(reportPath), { recursive: true });
await writeFile(reportPath + '.jsonl', '', { flag: 'wx', mode: 0o600 });
const bytesByFile = new Map();
async function bytes(file) {
  if (!bytesByFile.has(file)) bytesByFile.set(file, await readFile(path.join(root, file)));
  return bytesByFile.get(file);
}
const json = async file => JSON.parse(await bytes(file));
const appSource = path.relative(root, path.resolve(root, argument('app-source', 'app.js')));
assert.ok(appSource && !appSource.split(path.sep).includes('..'), 'App source must be an explicit local file inside the checkout');
const source = (await bytes(appSource)).toString();
const manifest = await json('data/runtime-catalog-v1/manifest.json');
const coreRows = await json(`data/runtime-catalog-v1/${manifest.core}`);
const allStyles = Object.keys(manifest.styles).sort();
assertStyleCatalogContract(allStyles);
const selected = argument('styles').split(',').filter(Boolean);
assert.ok(selected.every(style => allStyles.includes(style)));
const styles = selected.length ? allStyles.filter(style => selected.includes(style)) : allStyles;

class DomNode {
  constructor(tag = 'option') { this.tag = tag; this.children = []; this.dataset = {}; this.value = ''; }
  append(...nodes) { for (const node of nodes) { if (node.parentElement) node.parentElement.children = node.parentElement.children.filter(item => item !== node); node.parentElement = this; this.children.push(node); } }
  insertBefore(node, reference) { this.append(node); const index = this.children.indexOf(reference); if (index >= 0) { this.children.pop(); this.children.splice(index, 0, node); } }
  get options() { return this.children.flatMap(node => node.tag === 'option' ? [node] : node.options); }
  querySelector(selector) { return this.children.find(node => selector === '[data-web-genre-group]' ? node.dataset.webGenreGroup : selector === '[data-web-rock-wave]' ? node.dataset.webRockWave : selector === 'optgroup' && node.tag === 'optgroup') || null; }
}
function context(style) {
  const c = createAppRuntimeTestContext(source);
  c.window.location.protocol = 'http:';
  c.window.SonicDiscoveryExperience = discovery;
  c.document.documentElement.dataset.webAudience = 'true';
  c.document.createElement = tag => new DomNode(tag);
  c.styleEl = new DomNode('select');
  for (const id of Object.keys(c.STYLE_BPM_RULES)) { const node = new DomNode(); node.value = id; c.styleEl.append(node); }
  c.configureWebRockWaveDiscovery(); c.configureWebGenreDiscovery();
  assert.deepEqual([...new Set(c.styleEl.options.map(option => option.value))].sort(), allStyles, 'The VM web selector must expose the same canonical styles');
  c.styleEl.value = style;
  c.currentAuthUser = { mode: 'guest', username: 'offline-variety-audit' };
  c.lastPrefs = { style, context: '', energy: '', bpm: '', vocals: '' };
  let seed = Number.parseInt(digest(style).slice(0, 8), 16);
  c.Math = Object.assign(Object.create(Math), { random: () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) });
  const io = { suppressedProfileSaves: 0, suppressedCatalogSaves: 0, blockedNetwork: [] };
  // Explicit I/O-only fixture: histories still change in memory through the
  // actual helpers; no account or localStorage persistence is performed.
  c.saveProgress = () => { io.suppressedProfileSaves++; };
  c.saveDynamicCatalogCache = () => { io.suppressedCatalogSaves++; };
  c.fetch = async value => { io.blockedNetwork.push(String(value)); throw new Error('offline_provider_transport_not_available'); };
  return { c, io };
}
const initial = context(styles[0]);
const proofPaths = { ...initial.c.REVIEWED_STYLE_CATALOG_PATHS, ...initial.c.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS };
const shards = new Map(), proofs = new Map();
for (const style of styles) {
  const rows = await json(`data/runtime-catalog-v1/${manifest.styles[style]}`);
  assert.equal(rows.length, manifest.counts[style]); shards.set(style, rows);
  if (proofPaths[style]) proofs.set(style, await json(proofPaths[style]));
}
for (const file of ['universal-music.js', 'web-genres.js', 'discovery-experience.js', 'scripts/app-runtime-test-harness.mjs']) await bytes(file);
const sourceHashes = Object.fromEntries([...bytesByFile].map(([file, value]) => [file, digest(value)]));
const report = { schemaVersion: 1, startedAt: new Date().toISOString(), complete: false, allStyles: styles.length === allStyles.length, appBuild: initial.c.SONIC_APP_BUILD_ID, appSource,
  harnessHash: digest(await readFile(fileURLToPath(import.meta.url))), sourceHashes, targetStyles: styles.length, stepsPerStyle: steps,
  method: { profile: 'Fresh guest VM per style; deterministic random seed, no inherited account/history',
    hydration: 'Actual local core merge/finalize, then registerReviewedStyleCatalog + style merge/finalize on shipped JSON; no fetch success is mocked',
    selections: 'Actual ranked/instant/interaction selectors, followed by actual markRecommendationPresented; no playback or votes',
    fixtures: 'Minimal selector DOM, deterministic random seed, empty nonpersistent localStorage and two suppressed persistence callbacks; no eligibility/ranking/history/media readiness override',
    exclusionScenarios: 'Explicit synthetic all-known artists / all-disliked track entries in VM memory, preserving the main presentation history',
    limits: 'Route/ID fields are local metadata potential, not provider identity verification or browser playback. Provider/API preparation is deliberately not executed. Artist credits are not a claim of unique people.' },
  results: [], errors: [] };
async function save() {
  report.progress = { observed: report.results.length, target: styles.length, delivered: report.results.reduce((sum, row) => sum + (row.sequence?.delivered || 0), 0) };
  await writeFile(reportPath + '.next', JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); await rename(reportPath + '.next', reportPath);
}
await appendFile(reportPath + '.jsonl', JSON.stringify({ type: 'started', at: report.startedAt, appBuild: report.appBuild, sourceHashes, steps, targetStyles: styles.length }) + '\n');
await save();

function trackInfo(c, track) {
  const ids = c.catalogTrackRecordingIds(track);
  return { key: c.recommendationTrackKey(track), artist: track.artist, title: track.song, style: track.style, recordingId: c.reviewedCatalogRecording(track)?.recordingId || ids[0] || null,
    // Host arrays avoid retaining the entire VM realm through its prototypes.
    declaredProviderIds: [...ids], identityKeys: [...c.recordingIdentityKeys(track)], artistCreditKey: c.artistMatchKey(track.artist), source: track.source || null,
    readyLocalRoutePotential: c.trackHasReadyPlaybackRoute(track), appPlayableExperiencePotential: c.trackHasPlayablePreviewExperience(track) };
}
function picks(c, prefs) {
  const tracks = c.buildGlobalTrackExclusionSet();
  const artists = c.buildGlobalArtistExclusionSet([c.currentRecommendation?.artist || '']);
  return {
    ranked: () => c.hasReviewedStyleCatalog(prefs.style) ? c.pickReviewedStyleRecommendation(prefs, { sourceTrack: c.currentRecommendation }) : c.pickRecommendation(prefs, artists, artists, tracks.keys, tracks.titles),
    instant: () => c.pickInstantPrimaryNextTrack(c.currentRecommendation, prefs.style),
    interaction: () => c.pickInteractionBudgetTrack({ prefs, sourceTrack: c.currentRecommendation, preferRepairedPreview: true })
  };
}
function safePick(c, prefs, name, gaps) {
  try {
    const result = picks(c, prefs)[name]();
    if (result && typeof result.then === 'function') { result.catch(() => {}); gaps.push({ helper: name, reason: 'asynchronous_preparation_not_executed' }); return null; }
    return result || null;
  } catch (error) { gaps.push({ helper: name, reason: 'helper_not_reportable_in_offline_vm', error: String(error.message).slice(0, 250) }); return null; }
}
function rawIds(c, row) {
  return c.catalogTrackRecordingIds({ style: row.style, artist: row.artist, song: row.song, catalogMetadata: row, deezerTrackId: row.deezer_track_id, bandcampTrackId: row.bandcamp_track_id,
    bandcampTrackUrl: row.bandcamp_track_url, soundcloudTrackUrl: row.soundcloud_track_url, youtubeTrackUrl: row.youtube_track_url, spotifyTrackUrl: row.spotify_track_url });
}
function nativeClosed(c, tracks) {
  const webOnly = tracks.filter(track => c.isWebOnlyReviewedDiscoveryStyle(track.style));
  c.window.Capacitor = { isNativePlatform: () => true };
  const leaked = webOnly.filter(track => c.isTrackEligibleForRecommendation(track)).length;
  c.window.Capacitor = undefined;
  return { checkedWebOnlyRows: webOnly.length, leaked };
}

for (const style of styles) {
  const started = Date.now(), { c, io } = context(style), rows = shards.get(style), prefs = clone(c.lastPrefs), payload = proofs.get(style);
  const result = { style, raw: {}, hydration: {}, potential: {}, sequence: {}, hardExclusions: {}, reportabilityGaps: [], violations: [] };
  const gaps = result.reportabilityGaps;
  try {
    const staticStarterCount = c.catalogTracksForStyle(style).length;
    const coreMerged = c.mergeExternalDatasetRows(clone(coreRows), 'dataset_local_runtime_core');
    c.finalizeExternalDatasetRuntimeMerge(coreMerged); c.externalDatasetImportDone = true;
    const starterCount = c.catalogTracksForStyle(style).length;
    const reviewedRows = payload ? c.registerReviewedStyleCatalog(style, clone(payload)) : [];
    const merged = c.mergeExternalDatasetRows([...reviewedRows, ...clone(rows)], `dataset_local_runtime_${style}`);
    c.externalDatasetImportedStyles.add(style);
    c.finalizeExternalDatasetRuntimeMerge(merged);
    const hydrated = [...c.catalogTracksForStyle(style)];
    const eligible = hydrated.filter(track => c.isTrackEligibleForRecommendation(track));
    const scoped = c.styleScopedEligibleTracks(prefs);
    const normalizedCredits = new Set(rows.map(row => c.artistMatchKey(row.artist)).filter(Boolean));
    const mainArtistIds = new Set(), mainIdRows = new Set();
    for (const row of rows) {
      const ownProof = payload?.records.find(record => record.row.artist === row.artist && record.row.song === row.song && record.row.recording_id === row.recording_id)?.proof;
      const id = ownProof?.artistExternalId || row.artist_external_id || row.main_artist_id || row.artist_id;
      if (id) { mainArtistIds.add(`${ownProof?.provider || row.provider || 'declared'}:${id}`); mainIdRows.add(row); }
    }
    const rawMemberships = rows.map(row => {
      const key = c.recommendationTrackKey({ artist: row.artist, song: row.song });
      const ids = rawIds(c, row);
      const matches = hydrated.filter(track => c.recommendationTrackKey(track) === key);
      const exact = matches.find(track => !ids.length || c.catalogTrackRecordingIds(track).includes(ids[0]));
      const alternatives = [...(c.alternateCatalogRecordings.get(key)?.values() || [])].filter(track => track.style === style && (!ids.length || c.catalogTrackRecordingIds(track).includes(ids[0])));
      return { key, id: ids[0] || null, state: exact ? 'discovery_identity_retained' : alternatives.length ? 'replay_edition_retained_only' : matches.length ? 'same_title_other_recording_preferred' : 'not_retained_by_import_or_global_dedup',
        eligible: Boolean(exact && c.isTrackEligibleForRecommendation(exact)) };
    });
    const states = {}; for (const row of rawMemberships) states[row.state] = (states[row.state] || 0) + 1;
    const snapshotKey = row => JSON.stringify([style, c.normalize(row.artist || ''), c.normalize(row.song || ''), rawIds(c, row)[0] || '', c.normalizePreviewUrl(row.preview_url || ''), row.cover_art_url || '']);
    const rawSnapshots = new Set(rows.map(snapshotKey));
    const reviewedOutsideRaw = reviewedRows.filter(row => !rawSnapshots.has(snapshotKey(row)));
    result.raw = { tracks: rows.length, normalizedArtistCredits: normalizedCredits.size, declaredMainArtistIds: mainArtistIds.size, rowsWithMainArtistId: mainIdRows.size,
      rowsWithoutMainArtistId: rows.length - mainIdRows.size, mainArtistIdMeaning: 'Declared raw/proof IDs, not a new upstream lookup',
      expiredPublishedPreviews: rows.filter(row => c.previewUrlIsExpired(row.preview_url || '', 0)).length,
      primaryRecordingIds: new Set(rows.map(row => rawIds(c, row)[0]).filter(Boolean)).size };
    result.hydration = { staticStarterStyleRows: staticStarterCount, styleRowsAfterCoreBeforeStyleImport: starterCount, coreMergedCounters: clone(coreMerged), mergedCounters: clone(merged), reviewedSourceRows: reviewedRows.length,
      reviewedRecordingSnapshotsOutsideRaw: reviewedOutsideRaw.length, reviewedOutsideRawExamples: reviewedOutsideRaw.slice(0, 4).map(row => ({ artist: row.artist, title: row.song, recordingId: row.recording_id })),
      styleRows: hydrated.length, eligibleRows: eligible.length, scopedEligibleRows: scoped.length,
      rawMembershipStates: states, rawIdentityRetainedAndEligible: rawMemberships.filter(row => row.eligible).length,
      unretainedExamples: rawMemberships.filter(row => row.state !== 'discovery_identity_retained').slice(0, 4) };
    const ready = scoped.filter(track => c.trackHasReadyPlaybackRoute(track));
    result.potential = { readyLocalRouteRows: ready.length, readyLocalRouteArtistCredits: new Set(ready.map(track => c.artistMatchKey(track.artist))).size,
      playableExperienceMetadataRows: scoped.filter(track => c.trackHasPlayablePreviewExperience(track)).length,
      needsExternalPreparationOrHasNoReadyRoute: scoped.length - ready.length,
      exactBpmRows: scoped.filter(track => Number(track.bpmExact) > 0).length, guideOrUnknownBpmRows: scoped.filter(track => !(Number(track.bpmExact) > 0)).length,
      clientDeezerEnabled: c.COMPLIANCE_CONFIG.clientDeezerEnabled === true, playbackVerified: false };
    const unknownBpm = scoped.filter(track => !(Number(track.bpmExact) > 0));
    const unknownBpmLeaks = unknownBpm.filter(track => c.trackMatchesBpmPreference(track, '90-110'));
    if (unknownBpmLeaks.length) result.violations.push({ type: 'unknown_bpm_passed_explicit_filter', count: unknownBpmLeaks.length });
    result.nativeBoundary = nativeClosed(c, hydrated);
    if (result.nativeBoundary.leaked) result.violations.push({ type: 'web_only_native_eligibility_leak', ...result.nativeBoundary });
    const delivered = [], seenKeys = new Set(), seenIds = new Set(), artistCredits = new Set(), names = ['ranked', 'instant', 'interaction'];
    let firstReappearance = null, exhausted = false;
    const nullByPath = { ranked: 0, instant: 0, interaction: 0 }, deliveredByPath = { ranked: 0, instant: 0, interaction: 0 };
    for (let index = 0; index < steps; index++) {
      let track = null, via = null;
      for (let offset = 0; offset < names.length; offset++) {
        const name = names[(index + offset) % names.length];
        const candidate = safePick(c, prefs, name, gaps);
        if (candidate) { track = candidate; via = name; break; }
        nullByPath[name]++;
      }
      if (!track) { exhausted = true; break; }
      const info = trackInfo(c, track);
      if (track.style !== style || !c.isTrackEligibleForRecommendation(track) || !c.trackMatchesRequestedSubgenreEvidence(track, prefs)) result.violations.push({ type: 'selector_broke_style_or_eligibility', via, track: info });
      if (seenKeys.has(info.key)) result.violations.push({ type: 'repeated_artist_title_recording', via, track: info });
      if (info.recordingId && seenIds.has(info.recordingId)) result.violations.push({ type: 'repeated_declared_primary_recording_id', via, track: info });
      if (c.trackBlockedByKnownSignals(track)) result.violations.push({ type: 'selector_returned_history_blocked_recording', via, track: info });
      if (artistCredits.has(info.artistCreditKey) && firstReappearance === null) {
        const blocked = c.buildGlobalArtistExclusionSet([c.currentRecommendation?.artist || '']), sourceKeys = c.reviewedCatalogArtistKeys(c.currentRecommendation);
        const fresh = scoped.filter(candidate => !c.trackBlockedByKnownSignals(candidate) && c.trackHasReadyPlaybackRoute(candidate) &&
          ![...c.reviewedCatalogArtistKeys(candidate)].some(key => blocked.has(key) || sourceKeys.has(key)));
        firstReappearance = { delivery: index + 1, distinctArtistCreditsBefore: artistCredits.size, freshLocalReadyRowsRemaining: fresh.length };
        if (fresh.length) result.violations.push({ type: 'artist_reappeared_with_fresh_ready_rows_available', via, artist: track.artist, freshRows: fresh.length });
      }
      delivered.push({ ...info, via }); seenKeys.add(info.key); if (info.recordingId) seenIds.add(info.recordingId); artistCredits.add(info.artistCreditKey);
      c.markRecommendationPresented(track); c.currentRecommendation = track; deliveredByPath[via]++;
      if (result.violations.some(value => value.type.startsWith('repeated_'))) break;
    }
    const remaining = scoped.filter(track => !c.trackBlockedByKnownSignals(track) && c.recommendationTrackKey(track) !== c.recommendationTrackKey(c.currentRecommendation));
    const hardArtistSet = c.buildGlobalArtistExclusionSet([c.currentRecommendation?.artist || '']);
    const remainingFresh = remaining.filter(track => !c.artistSetHasTrackMatch(hardArtistSet, track));
    let exhaustionReason = null;
    if (exhausted) exhaustionReason = !scoped.length ? 'no_eligible_style_memberships_after_real_import_gates' : !remaining.length ? 'unheard_recordings_exhausted' : !remainingFresh.length ? 'fresh_artist_policy_exhausted_with_other_recordings_remaining' :
      !remainingFresh.some(track => c.trackHasReadyPlaybackRoute(track)) ? 'unheard_fresh_tracks_require_unexecuted_provider_or_media_preparation' : 'selector_policy_or_vm_reportability_gap';
    if (exhaustionReason === 'unheard_fresh_tracks_require_unexecuted_provider_or_media_preparation') gaps.push({ helper: 'provider/media preparation', reason: exhaustionReason, rows: remainingFresh.length });
    result.sequence = { requested: steps, delivered: delivered.length, distinctArtistCredits: artistCredits.size, knownPrimaryRecordingIds: seenIds.size,
      metadataOnlyIdentityDeliveries: delivered.filter(track => !track.recordingId).length, noRepeatedArtistTitle: !result.violations.some(value => value.type === 'repeated_artist_title_recording'),
      noRepeatedDeclaredPrimaryId: !result.violations.some(value => value.type === 'repeated_declared_primary_recording_id'), readyLocalRoutePotentialDeliveries: delivered.filter(track => track.readyLocalRoutePotential).length,
      firstArtistReappearance: firstReappearance, exhausted, exhaustionReason, unheardScopedRowsRemaining: remaining.length, freshArtistRowsRemaining: remainingFresh.length,
      deliveredByPath, nullByPath, trace: delivered };
    const knownBefore = new Set(c.knownArtistsMemory);
    for (const track of scoped) c.addArtistKeysToSet(c.knownArtistsMemory, track.artist);
    const knownReturned = names.flatMap(name => { const track = safePick(c, prefs, name, gaps); return track ? [{ via: name, track: trackInfo(c, track) }] : []; });
    c.knownArtistsMemory = knownBefore;
    const dislikesBefore = c.dislikedTrackHistory;
    c.dislikedTrackHistory = scoped.map(track => c.likedTrackHistoryEntry(track)).filter(Boolean);
    const dislikedReturned = names.flatMap(name => { const track = safePick(c, prefs, name, gaps); return track ? [{ via: name, track: trackInfo(c, track) }] : []; });
    c.dislikedTrackHistory = dislikesBefore;
    result.hardExclusions = { testedScopedRows: scoped.length, allKnownArtistLeaks: knownReturned, allDislikedTrackLeaks: dislikedReturned, actualSelectorPathsChecked: names.length * 2,
      notTestable: scoped.length ? null : 'No scoped eligible track to exercise the negative scenario' };
    if (knownReturned.length) result.violations.push({ type: 'hard_known_artist_exclusion_leak', count: knownReturned.length });
    if (dislikedReturned.length) result.violations.push({ type: 'hard_disliked_recording_exclusion_leak', count: dislikedReturned.length });
    result.assessed = true;
    result.summary = result.violations.length ? 'integrity_violation' : delivered.length >= 12 ? (result.sequence.readyLocalRoutePotentialDeliveries >= 12 ? '12plus_unique_recommendations_with_local_route_potential' : '12plus_unique_ranked_recommendations_but_ready_route_scarcity') :
      exhausted ? 'below12_with_explicit_exhaustion_or_preparation_gap' : 'below12_reportability_gap';
  } catch (error) {
    result.assessed = false; result.error = String(error.stack || error.message).slice(0, 2500);
    gaps.push({ helper: 'catalog merge/finalize or diagnosis', reason: 'offline_vm_error', error: String(error.message).slice(0, 300) });
  }
  result.io = io; result.elapsedMs = Date.now() - started;
  if (io.blockedNetwork.length) gaps.push({ helper: 'network transport', reason: 'attempted_transport_blocked_no_response_fabricated', attempts: io.blockedNetwork.length });
  report.results.push(result);
  await appendFile(reportPath + '.jsonl', JSON.stringify({ type: 'style_assessed', at: new Date().toISOString(), ...result }) + '\n'); await save();
  console.log(`${result.assessed ? 'ASSESSED' : 'GAP'} ${report.results.length}/${styles.length} ${style}: raw${result.raw.tracks ?? '?'} eligible${result.hydration.scopedEligibleRows ?? '?'} readyPotential${result.potential.readyLocalRouteRows ?? '?'} selected${result.sequence.delivered ?? 0}/${steps}, artists${result.sequence.distinctArtistCredits ?? 0}, violations${result.violations.length}`);
}
for (const [file, initial] of bytesByFile) assert.equal(digest(await readFile(path.join(root, file))), digest(initial), 'Source changed during audit: ' + file);
report.finishedAt = new Date().toISOString(); report.complete = report.results.length === styles.length && report.results.every(row => row.assessed);
report.summary = { styles: styles.length, assessed: report.results.filter(row => row.assessed).length, stylesWith12plusSelections: report.results.filter(row => row.sequence?.delivered >= 12).length,
  stylesWith12plusLocalReadyPotentialSelections: report.results.filter(row => row.sequence?.readyLocalRoutePotentialDeliveries >= 12).length,
  stylesWithIntegrityViolations: report.results.filter(row => row.violations.length).map(row => ({ style: row.style, types: row.violations.map(value => value.type) })),
  stylesWithPreparationOrVmGaps: report.results.filter(row => row.reportabilityGaps.length).map(row => row.style),
  totalDelivered: report.results.reduce((sum, row) => sum + (row.sequence?.delivered || 0), 0), playbackVerified: false, allStylesReviewed: report.complete && styles.length === allStyles.length };
await appendFile(reportPath + '.jsonl', JSON.stringify({ type: 'completed', at: report.finishedAt, ...report.summary }) + '\n'); await save();
console.log(JSON.stringify({ reportPath, complete: report.complete, ...report.summary }));
if (!report.complete || report.summary.stylesWithIntegrityViolations.length) process.exitCode = 1;
