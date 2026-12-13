import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
import {AUTOMATIC_REVIEWED_CATALOG_SOURCE as sourceTag, AUTOMATIC_REVIEWED_STYLE_SOURCES, REVIEWED_RUNTIME_SOURCES, CATALOG_RUNTIME_SOURCE_FILES, REVIEWED_DEPTH_SOURCES, REVIEWED_PLAYBACK_RECOVERY_SOURCES} from './catalog-runtime-sources.mjs';
import {compactRow, mergeRows, runtimeCoreTracksForStyle, runtimeRowKey} from './build-runtime-catalog.mjs';

const discovery = createRequire(import.meta.url)('../discovery-experience.js');
const sourcePath = process.argv.find(arg => arg.startsWith('--app-source='))?.slice('--app-source='.length);
const source = await readFile(sourcePath || new URL('../app.js', import.meta.url), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8').then(JSON.parse);
const checkRuntime = process.argv.includes('--runtime');
function context() {
  const c = createAppRuntimeTestContext(source);
  c.window.SonicDiscoveryExperience = discovery;
  c.window.location.protocol = 'http:';
  c.document.documentElement.dataset.webAudience = 'true';
  c.saveDynamicCatalogCache = () => {}; c.saveProgress = () => {};
  c.currentAuthUser = {mode: 'guest', username: 'Offline reviewed catalog regression'};
  const storage = new Map(); c.localStorage = {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key)};
  c.AbortController = AbortController;
  c.window.setTimeout = setTimeout; c.window.clearTimeout = clearTimeout;
  c.fetch = async () => { throw new Error('Provider requests are forbidden'); };
  return c;
}
const oldSources = new Map([...REVIEWED_DEPTH_SOURCES, ...REVIEWED_PLAYBACK_RECOVERY_SOURCES].map(([file, style]) => [style, file]));
const results = [], nativeFixtures = [];
for (const [file, style] of AUTOMATIC_REVIEWED_STYLE_SOURCES) {
  const payload = await read(file), incoming = payload.records.filter(record => record.row.source === sourceTag);
  assert.ok(incoming.length, style + ': no approved direct recordings');
  const oldFile = oldSources.get(style), oldPayload = oldFile ? await read(oldFile) : null;
  if (oldPayload) {
    const priorIds = new Set(oldPayload.records.map(record => record.row.recording_id));
    assert.deepEqual(payload.records.filter(record => priorIds.has(record.row.recording_id)), oldPayload.records, 'Union must preserve every original row/proof unchanged');
    for (const field of ['identityAliases', 'performerMemberships', 'recordingParticipants']) {
      for (const entry of oldPayload[field]) assert.ok(payload[field].some(value => JSON.stringify(value) === JSON.stringify(entry)), 'Union lost original ' + field);
    }
  }
  const c = context();
  // This explicit authority fixture also lets --app-source baseline exercise
  // the edition/eligibility behavior, rather than merely missing a new map.
  c.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS[style] = file;
  c.window.SonicCatalogRuntime = {loadCore: async () => [], loadStyle: async () => []};
  let fail = true;
  c.fetch = async input => {
    const url = new URL(input, 'http://localhost');
    assert.equal(url.origin, 'http://localhost'); assert.equal(url.pathname, '/' + file);
    return fail ? {ok: false, status: 503} : {ok: true, json: async () => copy(payload)};
  };
  await assert.rejects(c.loadExternalDatasetRuntimeRows(style), /reviewed_style_catalog_unavailable/);
  assert.equal(c.reviewedStyleCatalogs.has(style), false, 'Failed load must not register partial authority');
  fail = false;
  const loaded = await c.loadExternalDatasetRuntimeRows(style);
  if (oldPayload) c.mergeExternalDatasetRows(oldPayload.records.map(record => copy(record.row)), `dataset_local_runtime_${style}`);
  const preferredSnapshots = c.catalog.map(track => [track, copy(track)]), globalCount = c.catalog.length;
  const preexistingGlobalTitleMultiplicity = [];
  c.mergeExternalDatasetRows(loaded, `dataset_local_runtime_${style}`);
  const scoped = c.styleScopedEligibleTracks({style, bpm: ''});
  const automatic = scoped.filter(track => c.trackHasAutomaticDiscoveryPreview(track));
  const boundDirect = automatic.filter(track => c.reviewedCatalogRecording(track)?.requiredTags.includes(sourceTag));
  for (const {row, proof} of incoming) {
    assert.equal(c.reviewedCatalogRowMatches(row, proof), true, row.recording_id);
    assert.ok(proof.requiredTags.includes(sourceTag)); assert.ok(row.source_tags.split(';').includes('audio_browser_verified'));
    assert.equal(proof.previewCheck.status, 'available_http_decoded'); assert.equal(proof.previewCheck.decode.succeeded, true);
    assert.equal(proof.browserPlayback.sourceBound, true); assert.ok(proof.browserPlayback.minimumObservedSeconds >= 3);
    assert.equal(proof.browserPlayback.previewUrl, row.preview_url); assert.equal(proof.browserPlayback.recordingId, row.recording_id);
    const track = boundDirect.find(track => c.catalogTrackRecordingIds(track).includes(row.recording_id));
    assert.ok(track, `${style}: the own approved Apple edition must reach the strict automatic pool: ${row.recording_id}`);
    assert.equal(track.artist, row.artist); assert.equal(track.song, row.song); assert.equal(track.style, style);
    assert.equal(track.catalogMetadata.preview_url, row.preview_url); assert.equal(c.trackMatchesBpmPreference(track, '125-145'), false, 'Unknown BPM is never inferred');
    const key = c.recommendationTrackKey(track);
    assert.equal(c.findCatalogReplayTrack({key, style, recordingId: row.recording_id}), track);
    assert.equal(c.trackBlockedByKnownSignals(track, new Set([key]), new Set()), true);
    assert.equal(c.artistSetHasTrackMatch(new Set(c.reviewedCatalogArtistKeys(track)), track), true);
    const previousRows = preferredSnapshots.filter(([prior]) => c.recommendationTrackKey(prior) === key);
    if (previousRows.length) {
      assert.equal(c.catalog.filter(value => c.recommendationTrackKey(value) === key).length, previousRows.length,
        'A retained edition must not increase the preexisting global title count');
      for (const [prior, snapshot] of previousRows) {
        assert.deepEqual(copy(prior), snapshot, 'Do not attach Apple identity, audio, BPM or style to any preexisting row');
        if (c.reviewedCatalogRecording(prior)?.provider === 'bandcamp') {
          assert.equal(c.trackHasEmbeddableBandcampTrack(prior), true, 'Exact manual Bandcamp playback remains available');
        }
        assert.notEqual(prior, track);
        for (const id of c.catalogTrackRecordingIds(prior).filter(id => id !== row.recording_id)) {
          assert.equal(c.catalogTrackRecordingIds(track).includes(id), false, 'No new cross-provider ID equivalence');
        }
      }
      if (previousRows.length > 1) preexistingGlobalTitleMultiplicity.push({artist: row.artist, title: row.song,
        rows: previousRows.map(([prior]) => ({style: prior.style, source: prior.source || null, recordingIds: [...c.catalogTrackRecordingIds(prior)]}))});
    }
    const atomic = compactRow(row, file), stale = {...atomic, source: 'legacy_unreviewed', recording_id: 'apple_music:1', preview_url: '', bpm: '999', source_tags: '', bandcamp_track_id: '1'};
    if (proof.requiredTags.includes('independent_preview_edition')) {
      assert.notEqual(runtimeRowKey(atomic), runtimeRowKey(stale), 'The web edition must not replace a legacy source for the same title');
      assert.notEqual(runtimeRowKey(atomic), runtimeRowKey({...atomic, recording_id: 'apple_music:1'}));
    }
    assert.deepEqual(mergeRows(stale, atomic), atomic); assert.deepEqual(mergeRows(atomic, stale), atomic);
    assert.ok(runtimeCoreTracksForStyle(style, [atomic, stale]).every(value => value.source !== sourceTag), 'Web-only reviewed recordings cannot enter startup/native core');
    for (const field of ['artist', 'song', 'recording_id', 'source_url', 'preview_url', 'genre_evidence_url']) {
      assert.equal(c.reviewedCatalogRowMatches({...row, [field]: String(row[field]) + '_incorrect'}, proof), false, 'Proof must reject changed ' + field);
    }
    assert.equal(c.reviewedCatalogRowMatches({...row, bpm: '999'}, proof), false);
    assert.equal(c.reviewedCatalogRowMatches({...row, source_tags: row.source_tags.split(';').filter(tag => tag !== 'audio_browser_verified').join(';')}, proof), false);
  }
  assert.equal(boundDirect.length, incoming.length, `${style}: every approved edition has exactly one automatic membership`);
  c.styleEl = {value: style, options: Array.from(AUTOMATIC_REVIEWED_STYLE_SOURCES.values(), value => ({value}))};
  for (const name of ['context', 'energy', 'bpm', 'vocals']) c[name + 'El'] = {value: ''};
  c.lastPrefs = {style, bpm: '', context: '', energy: '', vocals: ''}; c.swipeUserAnchoredStyle = style;
  const anchor = boundDirect[0]; c.currentRecommendation = anchor;
  if (style === 'slambient') {
    const unlistedLabel = anchor.label;
    assert.equal(c.labelAllowedForStyle(style, unlistedLabel), false, 'The raw label alone does not identify Slambient');
    assert.equal(c.labelAllowedForStyle(style, unlistedLabel, anchor), true, 'The approved recording itself has exact Slambient evidence');
    assert.equal(c.labelAllowedForStyle(style, unlistedLabel, {...anchor, song: anchor.song + ' (unverified edition)'}), false,
      'A recording with a changed title cannot inherit the label exception');
    assert.equal(c.labelAllowedForStyle(style, unlistedLabel, {...anchor, style: 'ambient'}), false,
      'The bound style cannot be used as evidence for another style');
  }
  for (const positive of [true, false]) {
    const next = c.pickInstantSwipeTrack({sourceTrack: anchor, positive});
    assert.ok(next, `${style}: actual fast ${positive ? 'like' : 'pass'} selector must accept bound unknown-BPM audio without a BPM filter`);
    assert.equal(next.track.style, style); assert.notEqual(c.recommendationTrackKey(next.track), c.recommendationTrackKey(anchor));
    assert.equal(c.trackHasAutomaticDiscoveryPreview(next.track), true);
    c.lastPrefs.bpm = '125-145'; c.bpmEl.value = '125-145';
    const filtered = c.pickInstantSwipeTrack({sourceTrack: anchor, positive});
    if (filtered) {
      assert.ok(automatic.includes(filtered.track) && !boundDirect.includes(filtered.track));
      assert.ok(c.trackMatchesBpmPreference(filtered.track, '125-145'), 'Only a preexisting track with matching tempo may survive the filter');
    }
    c.lastPrefs.bpm = ''; c.bpmEl.value = '';
  }
  const heardIds = new Set(), heardArtists = new Set(), delivered = [];
  let selected = anchor;
  while (selected) {
    const ids = [...c.catalogTrackRecordingIds(selected)], artists = [...c.reviewedCatalogArtistKeys(selected)];
    assert.ok(ids.length && !ids.some(id => heardIds.has(id)), 'No recording repeat across independent editions');
    assert.ok(!artists.some(artist => heardArtists.has(artist)), 'No artist/participant repeat after real delivery bookkeeping');
    ids.forEach(id => heardIds.add(id)); artists.forEach(artist => heardArtists.add(artist));
    assert.ok(automatic.includes(selected), style + ': delivery must come from the eligible automatic pool');
    delivered.push(ids[0]); assert.ok(delivered.length <= automatic.length, style + ': finite automatic pool must exhaust');
    c.currentRecommendation = selected; c.registerRecommendationDelivery(selected, c.lastPrefs);
    const next = c.pickInstantSwipeTrack({sourceTrack: selected, positive: delivered.length % 2 === 1});
    selected = next?.track || null;
  }
  assert.ok(delivered.length > 0); assert.equal(c.pickInstantPrimaryNextTrack(c.currentRecommendation, style), null, 'Exhaustion cannot revive a presented artist or manual-only edition');
  c.mergeExternalDatasetRows(loaded, `dataset_local_runtime_${style}`);
  assert.equal(c.styleScopedEligibleTracks({style, bpm: ''}).filter(track => c.reviewedCatalogRecording(track)?.requiredTags.includes(sourceTag) && c.trackHasAutomaticDiscoveryPreview(track)).length, incoming.length, 'Hydration is idempotent');
  const unbound = context(); unbound.mergeExternalDatasetRows(incoming.map(record => record.row), `dataset_local_runtime_${style}`);
  assert.equal(unbound.catalog.some(track => track.sourceTags?.includes(sourceTag)), false, 'Raw shard records cannot bypass their exact authority');
  assert.equal(c.hasReviewedStyleCatalog(style), false); assert.equal(c.reviewedStyleAllowsTrackDepth(style), false, 'Additive audio must not enable presented-artist depth');
  nativeFixtures.push({style, payload, incoming, oldPayload, tracks: boundDirect});
  if (checkRuntime) {
    const shard = await read(`data/runtime-catalog-v1/styles/${style}.json`);
    for (const {row} of incoming) assert.ok(shard.some(value => value.recording_id === row.recording_id && value.preview_url === row.preview_url && value.source === sourceTag), 'Generated shard lost the own atomic Apple row');
  }
  results.push({style, approvedDirect: incoming.length, preservedAuthorityRecords: payload.records.length - incoming.length, globalBefore: globalCount, globalAfter: c.catalog.length, deliveredWithoutRepeatingArtist: delivered.length, preexistingGlobalTitleMultiplicity});
}
for (const {style, payload, incoming, oldPayload, tracks} of nativeFixtures) {
  const native = context(); native.document.documentElement.dataset.sonicNativeApp = 'true';
  native.registerReviewedStyleCatalog(style, copy(payload));
  native.mergeExternalDatasetRows(payload.records.map(record => copy(record.row)), `dataset_local_runtime_${style}`);
  assert.equal(native.catalog.some(track => track.sourceTags?.includes(sourceTag)), false, 'Only the new source is denied on native');
  for (const track of tracks) assert.equal(native.isTrackEligibleForRecommendation(track), false, 'A copied/cache recording cannot evade the native denial');
  if (oldPayload) for (const record of oldPayload.records) assert.ok(native.catalog.some(track => native.reviewedCatalogRecording(track)?.recordingId === record.row.recording_id), 'Native denial must preserve old manual reviewed recordings');
  assert.equal(incoming.length, tracks.length);
}
const current = context();
assert.equal(current.AUTOMATIC_REVIEWED_CATALOG_SOURCE, sourceTag);
for (const [file, style] of AUTOMATIC_REVIEWED_STYLE_SOURCES) {
  assert.equal(current.AUTOMATIC_REVIEWED_STYLE_CATALOG_PATHS[style], file);
  assert.equal(current.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS[style], file);
  assert.equal(REVIEWED_RUNTIME_SOURCES.get(file), style); assert.ok(CATALOG_RUNTIME_SOURCE_FILES.includes(file));
  assert.equal(current.REVIEWED_STYLE_CATALOG_PATHS[style], undefined);
}
console.log(JSON.stringify({passed: true, runtime: checkRuntime, styles: results, scope: 'Offline integration of materialized browser-verified receipts via actual app loader/merge/style/history/replay helpers. No new media, provider request or integrated autoplay confirmation.'}));
