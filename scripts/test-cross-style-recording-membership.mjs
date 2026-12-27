import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';

const discovery = createRequire(import.meta.url)('../discovery-experience.js');
const sourcePath = process.argv.find(arg => arg.startsWith('--app-source='))?.slice('--app-source='.length);
const source = await readFile(sourcePath || new URL('../app.js', import.meta.url), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const rows = {};
for (const style of ['hardwave', 'wave']) {
  rows[style] = JSON.parse(await readFile(new URL(`../data/runtime-catalog-v1/styles/${style}.json`, import.meta.url), 'utf8'));
}
const identity = {artist: 'Skeler', song: 'Tel Aviv'};
const originalWave = rows.wave.find(row => row.artist === identity.artist && row.song === identity.song);
const originalHardwave = rows.hardwave.find(row => row.artist === identity.artist && row.song === identity.song);
assert.equal(originalWave.recording_id, 'apple_music:1355898339');
assert.equal(originalHardwave.deezer_track_id, '469359522');
assert.ok(originalWave.preview_url.startsWith('https://audio-ssl.itunes.apple.com/'));
function context() {
  const app = createAppRuntimeTestContext(source);
  app.window.SonicDiscoveryExperience = discovery;
  app.window.location.protocol = 'http:';
  app.document.documentElement.dataset.webAudience = 'true';
  app.saveDynamicCatalogCache = () => {};
  return app;
}
function merge(app, row, tag = `dataset_local_runtime_${row.style}`) {
  return app.mergeExternalDatasetRows([copy(row)], tag);
}
function matching(app) {
  return app.catalog.filter(track => app.recommendationTrackKey(track) === app.recommendationTrackKey(identity));
}
function wavePool(app) {
  return app.styleScopedEligibleTracks({style: 'wave', bpm: ''}).filter(track => app.recommendationTrackKey(track) === app.recommendationTrackKey(identity));
}
const app = context();
merge(app, originalHardwave);
const preferred = matching(app)[0];
assert.equal(preferred.style, 'hardwave');
assert.deepEqual([...app.catalogTrackRecordingIds(preferred)], ['deezer:469359522']);
assert.equal(app.trackHasAutomaticDiscoveryPreview(preferred), false);
const before = copy(preferred), originalCount = app.catalog.length;
merge(app, originalWave);
assert.equal(app.catalog.length, originalCount, 'A retained membership cannot duplicate the global title');
assert.equal(matching(app).length, 1);
assert.deepEqual(copy(preferred), before, 'Do not transfer the Apple identity, preview, BPM or Wave classification to the Hardwave edition');
const [wave] = wavePool(app);
assert.ok(wave, 'The independently valid Apple Wave row survives an earlier Hardwave title collision');
assert.notEqual(wave, preferred);
assert.equal(wave.style, 'wave');
assert.deepEqual([...app.catalogTrackRecordingIds(wave)], ['apple_music:1355898339']);
assert.equal(Number(originalWave.bpm), 133.8, 'The repaired Apple edition has a fractional tempo');
assert.equal(wave.bpmExact, Number(originalWave.bpm), 'Keep the declared tempo exactly, including fractional beats');
assert.equal(app.trackMatchesBpmPreference(wave, '134-145'), false, 'Do not round into a filter at its lower edge');
assert.equal(wave.catalogMetadata.source_url, originalWave.source_url);
assert.equal(wave.catalogMetadata.preview_url, originalWave.preview_url);
assert.equal(app.trackHasAutomaticDiscoveryPreview(wave), true);
assert.equal(app.trackMatchesRequestedSubgenreEvidence(wave, {style: 'wave'}), true);
assert.equal(app.styleScopedEligibleTracks({style: 'wave', bpm: '145-155'}).includes(wave), false, 'A retained edition still obeys exact BPM');
assert.equal(app.trackMatchesRequestedSubgenreEvidence(wave, {style: 'hardwave'}), false);
const key = app.recommendationTrackKey(identity);
assert.equal(app.findCatalogReplayTrack({key, style: 'wave', recordingId: 'apple_music:1355898339'}), wave);
assert.equal(app.findCatalogReplayTrack({key, style: 'hardwave', recordingId: 'apple_music:1355898339'}), null);
assert.equal(app.findCatalogReplayTrack({key, style: 'wave', recordingId: 'deezer:469359522'}), null, 'Declared cross-provider IDs are never treated as equivalent');
assert.equal(app.trackBlockedByKnownSignals(wave, new Set([key]), new Set()), true, 'Prior title exposure excludes the retained edition');
assert.equal(app.artistSetHasTrackMatch(new Set(app.reviewedCatalogArtistKeys(preferred)), wave), true, 'Changing style does not evade artist history');
merge(app, originalWave);
assert.equal(wavePool(app).length, 1);
assert.equal(app.alternateCatalogRecordings.get(key).size, 1, 'Repeated hydration is idempotent');
app.document.documentElement.dataset.sonicNativeApp = 'true';
assert.equal(wavePool(app).length, 0, 'The additional web membership does not change native catalog behavior');

const reverse = context();
merge(reverse, originalWave); merge(reverse, originalHardwave);
assert.equal(wavePool(reverse).length, 1, 'Wave remains available when it loads first');
assert.equal(wavePool(reverse)[0].catalogMetadata.recording_id, originalWave.recording_id);

const negatives = [
  ['invalid BPM', row => ({...row, bpm: '999'})],
  ['invalid decimal BPM', row => ({...row, bpm: '999,2 BPM'})],
  ['out-of-style BPM', row => ({...row, bpm: '240'})],
  ['no declared recording identity', row => ({...row, recording_id: '', source_url: ''})],
  ['manual embed only', row => ({...row, preview_url: '', recording_id: 'bandcamp:123', bandcamp_track_id: '123', bandcamp_track_url: 'https://artist.bandcamp.com/track/manual'})]
];
for (const [label, alter] of negatives) {
  const c = context(); merge(c, originalHardwave); merge(c, alter(copy(originalWave)));
  assert.equal(wavePool(c).length, 0, `Retention must not bypass ${label}`);
}
for (const bpm of ['', '120-140', 'unknown']) {
  const c = context(); merge(c, originalHardwave); merge(c, {...originalWave, bpm});
  const [withoutTempo] = wavePool(c);
  assert.ok(withoutTempo, 'Missing or descriptive tempo is not a contradictory numeric claim');
  assert.ok(!withoutTempo.bpmExact);
}
const generic = context();
merge(generic, originalHardwave);
merge(generic, originalWave, 'dataset_external');
assert.equal(wavePool(generic).length, 0, 'A generic import cannot acquire a runtime style membership');
const quarantined = context();
merge(quarantined, originalHardwave);
quarantined.TRACK_STYLE_BLOCKLIST.push({style: 'wave', ...identity, reason: 'Explicit negative classification'});
merge(quarantined, originalWave);
assert.equal(wavePool(quarantined).length, 0, 'A negative style classification still rejects retention');
console.log(JSON.stringify({passed: true, cases: 17, recordingIds: ['deezer:469359522', 'apple_music:1355898339'], evidence: 'Actual published local rows, real merge/style/replay/exclusion helpers and portable identity module; offline only, no provider or media request'}));
