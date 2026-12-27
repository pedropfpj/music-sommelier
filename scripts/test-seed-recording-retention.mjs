import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
import { recordingIdsForRow } from './verify-reviewed-genre-recordings.mjs';
const discovery = createRequire(import.meta.url)('../discovery-experience.js');
const copy = value => JSON.parse(JSON.stringify(value));
function context() {
  const c = createAppRuntimeTestContext();
  c.window.SonicDiscoveryExperience = discovery;
  c.window.location.protocol = 'http:';
  c.document.documentElement.dataset.webAudience = 'true';
  c.saveProgress = () => {}; c.saveDynamicCatalogCache = () => {};
  return c;
}
const cases = [['acid_techno', 'Emmanuel Top', 'Acid Phase'], ['bass_house', 'JOYRYDE', 'HOT DRUM'], ['bass_house', 'Jauz', 'Feel the Volume']];
const results = [];
for (const [style, artist, title] of cases) {
  const rows = JSON.parse(await readFile(new URL(`../data/runtime-catalog-v1/styles/${style}.json`, import.meta.url), 'utf8'));
  const row = rows.find(row => row.artist === artist && row.song === title); assert.ok(row);
  // These formerly replay-only recordings also have a same-style preview repair.
  // Exercise both paths with the same actual recording, varying just that proof.
  const tags = row.source_tags.split(';');
  assert.ok(tags.includes('discovery_preview_repair_v1'));
  verifyRetention(style, artist, title, row, true);
  verifyRetention(style, artist, title, {
    ...row, source_tags: tags.filter(tag => tag !== 'discovery_preview_repair_v1').join(';')
  }, false);
}
function verifyRetention(style, artist, title, row, repaired) {
  const c = context(), key = c.recommendationTrackKey({ artist, song: title });
  const seed = c.catalog.find(track => track.style === style && c.recommendationTrackKey(track) === key); assert.ok(seed);
  const before = copy(seed), originalCount = c.catalog.length, titleCount = c.catalog.filter(track => c.recommendationTrackKey(track) === key).length;
  assert.equal(c.catalogTrackRecordingIds(seed).length, 0, 'The actual collision begins with an unidentified seed');
  c.mergeExternalDatasetRows([copy(row)], `dataset_local_runtime_${style}`);
  assert.deepEqual(copy(seed), before, 'Do not attach the incoming recording ID/metadata to an unidentified edition');
  assert.equal(c.catalog.length, originalCount); assert.equal(c.catalog.filter(track => c.recommendationTrackKey(track) === key).length, titleCount, 'Keep global discovery title deduplication');
  const recordingId = recordingIdsForRow(row)[0]; assert.ok(recordingId);
  const replay = c.findCatalogReplayTrack({ key, style, artist, song: title, recordingId });
  assert.ok(replay, `${artist}/${title}: preserve the independently identified runtime entry for exact replay`);
  assert.notEqual(replay, seed); assert.equal(replay.style, style);
  assert.equal(replay.catalogMetadata.source_url, row.source_url); assert.equal(replay.catalogMetadata.preview_url, row.preview_url); assert.equal(replay.catalogMetadata.cover_art_url, row.cover_art_url);
  assert.equal(c.isTrackEligibleForRecommendation(replay), true); assert.equal(c.catalogTrackRecordingIds(seed).length, 0);
  assert.equal(c.findCatalogReplayTrack({ key, style, recordingId: 'apple_music:1' }), null, 'An unknown edition cannot fall back to the seed');
  assert.equal(c.findCatalogReplayTrack({ key, style: style === 'acid_techno' ? 'acid_trance' : 'house', recordingId }), null, 'An explicit replay cannot change style');
  c.mergeExternalDatasetRows([copy(row)], `dataset_local_runtime_${style}`);
  const reloaded = c.findCatalogReplayTrack({ key, style, artist, song: title, recordingId });
  assert.ok(reloaded && reloaded.catalogMetadata.preview_url === row.preview_url);
  assert.equal(c.alternateCatalogRecordings.get(key)?.size || 0, repaired ? 0 : 1,
    'Repeated hydration must never add another copy of a recording');
  assert.equal(c.catalog.includes(seed), !repaired, 'Only a verified repair can replace this unidentified seed');
  assert.equal(c.catalog.includes(reloaded), repaired, 'A repaired preview must be available directly in discovery');
  if (repaired) assert.equal(c.trackHasAutomaticDiscoveryPreview(reloaded), true);
  assert.deepEqual(copy(seed), before);
  assert.equal(c.catalog.length, originalCount);
  for (const mode of ['quarantine', 'invalid-exact-bpm']) {
    const blocked = context();
    if (mode === 'quarantine') blocked.TRACK_STYLE_BLOCKLIST.push({ style, artist, song: title, reason: 'Explicit negative fixture' });
    const input = mode === 'invalid-exact-bpm' ? { ...copy(row), bpm: '999' } : copy(row);
    blocked.mergeExternalDatasetRows([input], `dataset_local_runtime_${style}`);
    assert.equal(blocked.alternateCatalogRecordings.get(key)?.size || 0, 0, `Retention cannot bypass ${mode}`);
    assert.equal(blocked.findCatalogReplayTrack({ key, style, recordingId }), null);
  }
  results.push({ style, artist, title, recordingId, retainedForExactReplay: true, replacedSeed: repaired });
}
console.log(JSON.stringify({ passed: true, cases: results, evidence: 'Actual frozen rows and real merge/replay/eligibility helpers; no network/browser/audio, no source identity inferred for the seed' }));
