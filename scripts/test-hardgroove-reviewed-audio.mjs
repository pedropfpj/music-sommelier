import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

const style = 'hardgroove_techno';
const payload = JSON.parse(await fs.readFile(new URL('../data/hardgroove-audio-reviewed-20261208.json', import.meta.url), 'utf8'));
const app = createAppRuntimeTestContext();
app.catalog.length = 0;
assert.equal(payload.version, 1);
assert.equal(payload.style, style);
assert.equal(payload.records.length, 4);
const observedIds = new Map([
  ['bandcamp:178933926', ['Ben Sims', "Snapshot '99"]],
  ['bandcamp:1481556276', ['Mark Broom', 'W.W.W.W.W.W.W.WORK']],
  ['bandcamp:199629014', ['Mark Williams', 'Next21s']],
  ['bandcamp:1507385453', ['Steve Redhead', 'Running In Circles']]
]);
for (const { row, proof } of payload.records) {
  assert.deepEqual([row.artist, row.song], observedIds.get(row.recording_id), 'Exact primary track credits must stay bound to the observed audio ID');
  assert.equal(app.reviewedCatalogRowMatches(row, proof), true);
  assert.equal(row.source, 'style_depth_reviewed_20261208');
  assert.ok(row.source_tags.split(';').includes('bpm_unknown'));
  assert.ok(!row.source_tags.split(';').includes('reviewed_recording_style_v27'));
  assert.equal(row.bpm, undefined);
  assert.equal(proof.bpmExact, undefined);
  assert.ok(proof.publisherTags.includes('hardgroove techno') ||
    (proof.publisherTags.includes('hardgroove') && proof.publisherTags.includes('techno')), 'Classification requires explicit publisher genre tags');
  assert.equal(proof.audioVerification.kind, 'native-provider-sample');
  assert.equal(proof.audioVerification.httpStatus, 206);
  assert.equal(proof.audioVerification.bytes, 196608);
  assert.ok(proof.audioVerification.currentTimeAfter >= 0.55);
  assert.equal(proof.audioVerification.mediaError, null);
  assert.equal(proof.audioVerification.widgetTested, false, 'A bounded sample is not an embedded-widget claim');
  assert.ok(!JSON.stringify({ row, proof }).includes('bcbits.com/stream/'), 'Do not publish expiring signed audio routes');
  for (const mutation of [{ ...row, bpm: '140' }, { ...row, song: row.song + ' (Remix)' }, { ...row, bandcamp_track_id: '123' }]) {
    assert.equal(app.reviewedCatalogRowMatches(mutation, proof), false, 'Changed tempo, edition or audio ID needs new authority');
  }
}
const rows = app.registerReviewedStyleCatalog(style, payload);
app.mergeExternalDatasetRows(rows, `dataset_local_runtime_${style}`);
assert.equal(app.catalog.length, 4);
for (const track of app.catalog) {
  assert.ok(app.reviewedCatalogRecording(track));
  assert.equal(app.isTrackEligibleForRecommendation(track), true);
  assert.equal(app.trackMatchesRequestedSubgenreEvidence(track, { style }), true);
  assert.equal(app.trackMatchesRequestedSubgenreEvidence(track, { style: 'industrial_techno' }), false);
  assert.equal(app.trackMatchesBpmPreference(track, '125-145'), false, 'Unknown BPM must not satisfy a numeric filter');
  assert.equal(app.trackHasPlayablePreviewExperience(track), true);
  assert.match(app.buildBandcampEmbedUrl(track), /track=\d+/);
  app.markRecommendationPresented(track);
  assert.equal(app.recommendationArtistBlockedForPresentation(track), true, 'Recovery must obey the existing no-repeat history');
}
console.log(JSON.stringify({ style, recordings: app.catalog.length, artists: new Set(app.catalog.map(t => t.artist)).size, exactAudioBound: true, unknownBpmPreserved: true }));
