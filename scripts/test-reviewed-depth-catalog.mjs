import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext as createRuntimeContext } from './app-runtime-test-harness.mjs';
import { REVIEWED_DEPTH_SOURCES, AUTOMATIC_REVIEWED_STYLE_SOURCES, AUTOMATIC_REVIEWED_CATALOG_SOURCE } from './catalog-runtime-sources.mjs';
import { compactRow, mergeRows } from './build-runtime-catalog.mjs';

// The real page loads the portable recording-ID module before app.js. Without
// it, unrelated reviewed IDs normalize to one empty fixture identity.
const discoveryModule = createRequire(import.meta.url)('../discovery-experience.js');
function createAppRuntimeTestContext() {
  const app = createRuntimeContext();
  app.window.SonicDiscoveryExperience = discoveryModule;
  return app;
}

// Default is the complete 13-style release gate. --available is explicitly a
// partial development audit; --runtime additionally verifies regenerated shards.
const availableOnly = process.argv.includes('--available');
const checkRuntime = process.argv.includes('--runtime');
const source = 'style_depth_reviewed_20261208';
const styles = [
  'dark_experimental', 'dark_progressive', 'forest_psy', 'full_on', 'full_on_morning',
  'hypnotic_techno', 'industrial_techno', 'peak_time_techno', 'progressive_trance',
  'psybreaks', 'speedcore', 'twilight_psy', 'witch_house'
];
const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const stableKey = (app, track) => `${track.style}::${app.recommendationTrackKey(track)}::${app.catalogTrackRecordingIds(track).join(',')}`;
const clone = value => JSON.parse(JSON.stringify(value));
const results = [], missing = [];
function restoreSession(app, storage, username) {
  app.currentAuthUser = { mode: 'login', username };
  app.localStorage = { getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
  // Keep DOM painting outside the storage regression; loading, saving, clearing,
  // receipt hydration and all eligibility/history decisions remain real.
  app.updateStats = () => {}; app.updateSwipeFeedbackCard = () => {};
  app.renderTrackRating = () => {}; app.renderMusicalSpirit = async () => {};
  app.loadProgress();
  assert.equal(app.progressStorageReady, true);
}
assert.deepEqual([...REVIEWED_DEPTH_SOURCES.values()].sort(), [...styles].sort());

for (const style of styles) {
  const file = `data/${style}-depth-reviewed-20261208.json`;
  let payload;
  try { payload = JSON.parse(await read(file)); }
  catch (error) { if (error.code === 'ENOENT') { missing.push(style); continue; } throw error; }
  assert.equal(REVIEWED_DEPTH_SOURCES.get(file), style);
  const app = createAppRuntimeTestContext();
  const activePath = app.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS[style];
  if (activePath !== file) {
    // The production authority can add an observed Apple edition without
    // changing any immutable 20261208 receipt. Verify that union first, then
    // isolate this legacy loader/storage fixture from the newer cohort.
    const union = JSON.parse(await read(activePath));
    assert.equal(union.style, style);
    const unionRecords = new Map(union.records.map(record => [record.row.recording_id, record]));
    for (const record of payload.records) assert.deepEqual(unionRecords.get(record.row.recording_id), record);
    for (const field of ['identityAliases', 'performerMemberships', 'recordingParticipants']) {
      for (const entry of payload[field]) assert.ok(union[field].some(value => JSON.stringify(value) === JSON.stringify(entry)));
    }
    app.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS[style] = file;
  }
  assert.equal(app.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS[style], file);
  assert.equal(app.REVIEWED_STYLE_CATALOG_PATHS[style], undefined, 'Additive packs must not activate strict reviewed-style flow gates');
  assert.equal(app.hasReviewedStyleCatalog(style), false);
  assert.equal(app.reviewedStyleAllowsTrackDepth(style), false, 'The depth expansion must not enable previously presented artists');
  const legacyRows = JSON.parse(await read(`data/runtime-catalog-v1/styles/${style}.json`))
    .filter(row => row.source !== source);
  app.mergeExternalDatasetRows(legacyRows, `dataset_local_runtime_${style}`);
  const before = app.styleScopedEligibleTracks({ style, bpm: '' });
  const beforeKeys = new Set(before.map(track => stableKey(app, track)));

  assert.equal(payload.version, 1);
  assert.equal(payload.style, style);
  assert.ok(payload.records.length > 0);
  for (const { row, proof } of payload.records) {
    assert.equal(row.source, source);
    assert.equal(row.style, style);
    assert.equal(proof.style, style);
    assert.equal(app.reviewedCatalogRowMatches(row, proof), true, row.recording_id);
    assert.ok(row.source_tags.split(';').includes(source));
    assert.ok(proof.requiredTags.includes(source));
    assert.equal(row.source_tags.split(';').includes('reviewed_recording_style_v27'), false,
      'New version-1 receipts must not claim membership in the older static v27 recording list');
    assert.equal(proof.requiredTags.includes('reviewed_recording_style_v27'), false);
    assert.ok(!JSON.stringify({ row, proof }).includes('bcbits.com/stream/'), 'Signed streams must not ship');
    assert.equal(proof.recordingUrl, row.source_url);
    assert.equal(proof.evidenceUrl, row.genre_evidence_url);
    if (proof.audioVerification) {
      const audio = proof.audioVerification;
      assert.ok(audio.currentTimeAfter > audio.currentTimeBefore, 'A status code alone is not audio proof');
      assert.equal(audio.mediaError, null);
      if (audio.kind === 'native-provider-sample') assert.equal(audio.widgetTested, false);
    } else {
      assert.ok(proof.audioVerifiedSeconds > 0, 'A record must carry observed browser progress');
      assert.ok(proof.audioVerifiedAt);
    }
  }

  const requests = [];
  app.AbortController = AbortController;
  app.window.setTimeout = setTimeout; app.window.clearTimeout = clearTimeout;
  app.window.SonicCatalogRuntime = { loadCore: async () => [], loadStyle: async requested => {
    assert.equal(requested, style); return legacyRows;
  } };
  let unavailable = true;
  app.fetch = async value => {
    const url = new URL(value, 'http://localhost');
    assert.equal(url.origin, 'http://localhost', 'This test never contacts a provider');
    assert.equal(url.pathname, `/${file}`); requests.push(url.pathname);
    return unavailable ? { ok: false, status: 503 } : { ok: true, json: async () => clone(payload) };
  };
  await assert.rejects(app.loadExternalDatasetRuntimeRows(style), /reviewed_style_catalog_unavailable/);
  assert.equal(app.reviewedStyleCatalogs.has(style), false, 'Failed authority fetch cannot import a partial pack');
  for (const track of before) assert.equal(app.isTrackEligibleForRecommendation(track), true, 'A failed pack does not invalidate existing tracks');
  unavailable = false;
  const loadedRows = await app.loadExternalDatasetRuntimeRows(style);
  assert.equal(requests.length, 2, 'Additive loader retries its own exact proof without strict-flow registration');
  assert.equal(loadedRows.length, legacyRows.length + payload.records.length);
  assert.equal(app.hasReviewedStyleCatalog(style), false);
  assert.equal(app.reviewedStyleAllowsTrackDepth(style), false);
  const rows = loadedRows.filter(row => row.source === source);
  const merge = app.mergeExternalDatasetRows(rows, `dataset_local_runtime_${style}`);
  const newTracks = app.catalog.filter(track => app.reviewedCatalogRecording(track)?.style === style);
  assert.equal(newTracks.length, payload.records.length, `${style}: every bound recording imports`);
  assert.equal(merge.tracksImported, payload.records.length, `${style}: no reviewed recording silently dropped`);
  const eligible = app.styleScopedEligibleTracks({ style, bpm: '' });
  const afterKeys = new Set(eligible.map(track => stableKey(app, track)));
  for (const key of beforeKeys) assert.ok(afterKeys.has(key), `${style}: loading depth lost legacy recording ${key}`);
  for (const track of before) assert.equal(app.trackMatchesRequestedSubgenreEvidence(track, { style }), true);

  const unauthorized = createAppRuntimeTestContext();
  for (const track of newTracks) {
    const proof = app.reviewedCatalogRecording(track);
    assert.equal(app.isTrackEligibleForRecommendation(track), true, proof.recordingId);
    assert.equal(app.trackMatchesRequestedSubgenreEvidence(track, { style }), true);
    assert.equal(app.artistAllowedForStyle(style, track.artist, track), true,
      `${proof.recordingId}: the final manual-style guard must honor the same bound recording as the picker`);
    assert.equal(app.labelAllowedForStyle(style, track.label), true,
      `${proof.recordingId}: a selected recording must also survive the final label guard`);
    assert.equal(app.trackMatchesRequestedSubgenreEvidence(track, { style: style === 'house' ? 'techno' : 'house' }), false);
    const exact = Number(proof.bpmExact) || 0;
    assert.equal(Number(track.bpmExact) || 0, exact, 'Published exact BPM must survive import');
    if (exact) {
      assert.equal(app.trackMatchesBpmPreference(track, `${Math.floor(exact) - 1}-${Math.ceil(exact) + 1}`), true);
      assert.equal(app.trackMatchesBpmPreference(track, `${Math.ceil(exact) + 2}-${Math.ceil(exact) + 8}`), false);
    } else assert.equal(app.trackMatchesBpmPreference(track, '125-145'), false, 'Unknown BPM is never inferred from style');
    if (style === 'twilight_psy' && track.artist === 'Tickets' && track.song === 'Technical Tickets') {
      assert.equal(exact, 152, 'The issuing label explicitly publishes 152 BPM');
      assert.equal(app.trackMatchesBpmPreference(track, '145-155'), true);
    }
    if (style === 'full_on_morning' && track.artist === 'Life Extension') {
      assert.equal(app.artistAllowedForStyle(style, track.artist), false,
        'A recording receipt must not expand the global artist whitelist');
      assert.equal(app.artistAllowedForStyle(style, track.artist, { ...track, song: track.song + ' (Unreviewed Version)' }), false,
        'The reviewed recording exception must not authorize a different recording by that artist');
      assert.equal(app.artistAllowedForStyle(style, track.artist, { ...track, style: 'full_on' }), false,
        'A reviewed recording must not authorize a different requested style');
    }
    assert.equal(unauthorized.reviewedCatalogRecording(track), null, 'Copied tracks cannot supply their own authority');
    assert.equal(unauthorized.isTrackEligibleForRecommendation(track), false);
    assert.equal(unauthorized.buildBandcampEmbedUrl(track), '');
    const atomic = compactRow(payload.records.find(record => record.proof.recordingId === proof.recordingId).row, file);
    const staleEdition = { ...atomic, source: 'legacy_dataset', recording_id: 'apple_music:999999999',
      preview_url: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/stale.m4a',
      bandcamp_track_id: '999999999', bpm: '999', source_tags: '' };
    assert.deepEqual(mergeRows(staleEdition, atomic), atomic, 'A reviewed edition cannot borrow stale provider IDs, audio or BPM');
    assert.deepEqual(mergeRows(atomic, staleEdition), atomic);
  }

  for (const alias of payload.identityAliases) {
    const track = newTracks.find(track => app.artistMatchKey(track.artist) === app.artistMatchKey(alias.canonicalArtist));
    if (track) assert.ok(app.reviewedCatalogArtistKeys(track).has(app.artistMatchKey(alias.artist)), 'Alias must block the same performer');
  }
  for (const membership of payload.performerMemberships) {
    const track = newTracks.find(track => app.artistMatchKey(track.artist) === app.artistMatchKey(membership.artist));
    if (track) assert.ok(app.reviewedCatalogArtistKeys(track).has(app.artistMatchKey(membership.member)), 'Group members must share the history identity');
  }
  for (const credit of payload.recordingParticipants) {
    const track = newTracks.find(track => app.reviewedCatalogRecording(track).recordingId === credit.recordingId);
    assert.ok(track);
    for (const participant of credit.participants) assert.ok(app.reviewedCatalogArtistKeys(track).has(app.artistMatchKey(participant)), 'Collaborators/remixers must not inflate no-repeat breadth');
  }
  if (style === 'hypnotic_techno') {
    assert.ok(payload.performerMemberships.some(item => item.artist === 'Pianeti Sintetici' && item.member === 'Davide Perrone'),
      'The Esplora issuer identifies Pianeti Sintetici and Primal Code member Davide Perrone as the same performer');
  }

  const pairNames = style === 'dark_progressive' ? ['Pspiralife', 'Electrypnose']
    : style === 'hypnotic_techno' ? ['Primal Code', 'Pianeti Sintetici']
      : style === 'full_on_morning' ? ['FFT', 'Lamat'] : null;
  if (pairNames) {
    const pair = pairNames.map(artist => payload.records.find(record => record.row.artist === artist));
    assert.ok(pair.every(Boolean));
    const isolated = createAppRuntimeTestContext(); isolated.catalog.length = 0;
    const pairPayload = { ...payload, records: pair, recordingParticipants: payload.recordingParticipants
      .filter(item => pair.some(record => record.proof.recordingId === item.recordingId)) };
    const pairRows = isolated.registerReviewedStyleCatalog(style, pairPayload);
    isolated.mergeExternalDatasetRows(pairRows, `dataset_local_runtime_${style}`);
    const anchor = isolated.catalog.find(track => track.artist === pairNames[0]);
    const candidate = isolated.catalog.find(track => track.artist === pairNames[1]);
    assert.equal(isolated.isTrackEligibleForRecommendation(candidate), true);
    const pairPrefs = isolated.normalizeRecommendationPrefs({ style, bpm: '' });
    for (const first of [anchor, candidate]) {
      const queue = isolated.buildSuggestionQueueFromPrefs(pairPrefs, first);
      assert.equal(queue.length, 1, `${style}: pending queue must reserve every performer identity in either order`);
      assert.equal(queue[0], first);
    }
    const storage = new Map();
    const username = `depth-${style}`;
    restoreSession(isolated, storage, username);
    isolated.markRecommendationPresented(anchor);
    const progressKey = isolated.storageKeyForSession(isolated.PROGRESS_STORAGE_KEY);
    assert.ok(storage.has(progressKey), 'The real progress writer must persist the presented identities');
    isolated.lastPrefs = pairPrefs;
    isolated.clearFilters();
    assert.equal(isolated.recommendationArtistBlockedForPresentation(candidate, anchor), true);
    const signals = isolated.buildGlobalTrackExclusionSet();
    const known = isolated.buildGlobalArtistExclusionSet();
    assert.equal(isolated.pickRecommendation(pairPrefs, known, known, signals.keys, signals.titles), null,
      `${style}: a different project or remix credit must not replay a heard performer`);
    if (style !== 'full_on_morning') {
      const reopened = createAppRuntimeTestContext(); reopened.catalog.length = 0;
      restoreSession(reopened, storage, username);
      const restoredRows = reopened.registerReviewedStyleCatalog(style, pairPayload);
      reopened.mergeExternalDatasetRows(restoredRows, `dataset_local_runtime_${style}`);
      const restoredCandidate = reopened.catalog.find(track => track.artist === pairNames[1]);
      const restoredKnown = reopened.buildGlobalArtistExclusionSet();
      assert.equal(reopened.artistSetHasTrackMatch(restoredKnown, restoredCandidate), true,
        `${style}: saved performer identities must still exclude another project after clear and reload`);
      const restoredTracks = reopened.buildGlobalTrackExclusionSet();
      assert.equal(reopened.pickRecommendation(pairPrefs, restoredKnown, restoredKnown, restoredTracks.keys, restoredTracks.titles), null);
      const other = createAppRuntimeTestContext(); other.catalog.length = 0;
      restoreSession(other, storage, `${username}-other`);
      const otherRows = other.registerReviewedStyleCatalog(style, pairPayload);
      other.mergeExternalDatasetRows(otherRows, `dataset_local_runtime_${style}`);
      assert.equal(other.artistSetHasTrackMatch(other.buildGlobalArtistExclusionSet(), other.catalog.find(track => track.artist === pairNames[1])), false,
        'A different account must not inherit the reviewed performer history');
    }
  }

  // Invalid last rows must not publish a partial authority table. Exercise the
  // identity, source, evidence, edition and BPM binding independently.
  const isolated = createAppRuntimeTestContext();
  for (const mutate of [
    row => { row.artist += ' Different'; }, row => { row.song += ' (Different Mix)'; },
    row => { row.source_url = 'https://example.com/foreign-recording'; },
    row => { row.genre_evidence_url = 'https://example.com/foreign-genre'; },
    row => { row.recording_id += '1'; }, row => { row.bpm = String((Number(row.bpm) || 0) + 1); },
    row => { row.source_tags = row.source_tags.replace('audio_browser_verified', 'audio_http_checked'); }
  ]) {
    const broken = clone(payload); mutate(broken.records.at(-1).row);
    assert.throws(() => isolated.registerReviewedStyleCatalog(style, broken));
    assert.equal(isolated.reviewedStyleCatalogs.has(style), false);
  }

  // Use the real recommendation and history functions, rather than a nominal
  // artist count. Repeated aliases, group members and collaborators are blocked.
  app.swipeUserAnchoredStyle = style;
  app.lastPrefs = app.normalizeRecommendationPrefs({ style, bpm: '' });
  const select = () => {
    const tracks = app.buildGlobalTrackExclusionSet();
    return app.pickRecommendation(app.lastPrefs, app.buildGlobalArtistExclusionSet(), new Set(), tracks.keys, tracks.titles);
  };
  const heardKeys = new Set(), heardRecordings = new Set(), delivered = [];
  for (let index = 0; index <= eligible.length; index++) {
    const track = select();
    if (!track) break;
    assert.equal(track.style, style);
    assert.equal(app.trackMatchesRequestedSubgenreEvidence(track, { style }), true);
    const keys = app.reviewedCatalogArtistKeys(track);
    assert.equal([...keys].some(key => heardKeys.has(key)), false, `${style}: repeated performer ${track.artist}`);
    const recording = app.catalogTrackRecordingIds(track)[0] || app.recommendationTrackKey(track);
    assert.equal(heardRecordings.has(recording), false);
    heardRecordings.add(recording); for (const key of keys) heardKeys.add(key);
    delivered.push(track.artist); app.markRecommendationPresented(track);
  }
  assert.ok(delivered.length >= 10, `${style}: exhausted after ${delivered.length} independent artists`);
  assert.ok(delivered.length <= eligible.length, `${style}: exhaustion must not replay the catalog`);
  assert.equal(select(), null, `${style}: exhausted selection must stop`);
  const previous = delivered.length ? app.catalog.find(track => track.style === style && track.artist === delivered.at(-1)) : null;
  assert.ok(!app.pickInstantSwipeTrack({ sourceTrack: previous, positive: true })?.track, `${style}: like path must not revive a heard performer`);
  assert.ok(!app.pickFastNegativeFeedbackTrack({ rejectedTrack: previous, prefs: app.lastPrefs })?.track, `${style}: pass path must not revive a heard performer`);
  assert.ok(!app.pickInstantPrimaryNextTrack(previous, style), `${style}: another-track path must stop at real exhaustion`);
  if (checkRuntime) {
    const runtimeRows = JSON.parse(await read(`data/runtime-catalog-v1/styles/${style}.json`));
    for (const { row, proof } of payload.records) {
      const compact = compactRow(row, file);
      const candidate = runtimeRows.find(candidate => candidate.source === source && candidate.recording_id === row.recording_id);
      if (candidate) {
        assert.deepEqual(candidate, compact, `${style}: regenerated shard must preserve the exact reviewed row`);
      } else {
        // A compact title entry can prefer a separate observed Apple edition.
        // Its original manual edition must still be published verbatim in the
        // authority the real style loader fetches; identifiers never substitute.
        assert.equal(AUTOMATIC_REVIEWED_STYLE_SOURCES.get(activePath), style);
        const authority = JSON.parse(await read(activePath));
        const original = authority.records.find(record => record.row.recording_id === row.recording_id);
        assert.deepEqual(original, {row, proof}, `${style}: original edition/proof must survive exactly`);
        const oldHash = createHash('sha256').update(await read(file)).digest('hex');
        assert.ok(authority.provenance.priorCatalogs.some(entry => entry.file === file && entry.sha256 === oldHash));
        const replacement = runtimeRows.find(value => value.source === AUTOMATIC_REVIEWED_CATALOG_SOURCE &&
          app.reviewedCatalogIdentity(value.artist) === app.reviewedCatalogIdentity(row.artist) &&
          app.reviewedCatalogIdentity(value.song) === app.reviewedCatalogIdentity(row.song));
        assert.ok(replacement, `${style}: missing shard entry needs an independently bound new edition`);
        assert.notEqual(replacement.recording_id, row.recording_id);
        const own = authority.records.find(record => record.row.recording_id === replacement.recording_id);
        assert.ok(own);
        assert.deepEqual(replacement, compactRow(own.row, activePath));
      }
    }
  }
  results.push({ style, reviewedRecordings: newTracks.length, legacyEligibleBefore: before.length,
    eligibleAfter: eligible.length, deliveredIndependentArtists: delivered.length, delivered });
}
if (checkRuntime) {
  const core = JSON.parse(await read('data/runtime-catalog-v1/core.json'));
  assert.equal(core.some(row => row.source === source), false, 'Startup core cannot import new depth without its on-demand proof');
}
console.log(JSON.stringify({ mode: availableOnly ? 'partial-available-audit' : 'complete-release-gate', runtimeChecked: checkRuntime, results, missing }, null, 2));
if (!availableOnly) assert.deepEqual(missing, [], `Missing required reviewed depth packs: ${missing.join(', ')}`);
assert.ok(results.length > 0);
console.log(availableOnly ? `Partial depth audit passed for ${results.length}/13 styles; missing packs remain a release blocker.` : 'Reviewed depth release gate passed for all 13 styles.');
