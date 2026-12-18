import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

const ctx = createAppRuntimeTestContext();
const apiSource = await fs.readFile(new URL('../api/catalog-extra.js', import.meta.url), 'utf8');
const api = { require: () => ({}), module: { exports: {} }, URL, URLSearchParams };
vm.runInNewContext(apiSource + '\nthis.passes=catalogTrackPassesPsytranceIntegrity; this.psyStyles=[...PSYTRANCE_CATALOG_STYLES];', api);
const rawBytes = await fs.readFile(new URL('../data/runtime-catalog-v1/styles/full_on_night.json', import.meta.url), 'utf8');
const rows = JSON.parse(rawBytes);
const row = rows.find(t => t.artist === 'Braincell' && t.song === 'Hanging Out Under The Trees');
assert.equal(row.deezer_track_id, '3603698542'); assert.equal(row.release_date, '2025-10-24'); assert.equal(row.duration_sec, '379');
const track = { artist: row.artist, song: row.song, style: row.style, deezerTrackId: row.deezer_track_id, previewUrl: 'https://audio.example.test/quarantined.m4a', source: 'dynamic_dataset_local_runtime_full_on_night', artistGenre: row.artist_genre };
for (const style of api.psyStyles) {
  assert.equal(ctx.trackBlockedForStyle(style, { ...track, style }), true, style);
  assert.equal(api.passes({ ...row, style }), false, style);
}
for (const style of ['ambient', 'downtempo', 'house', 'techno', 'drum_and_bass']) {
  assert.equal(ctx.trackBlockedForStyle(style, { ...track, style }), false, 'No new block outside psy: ' + style);
  assert.equal(api.passes({ ...row, style }), true);
}
assert.equal(ctx.isTrackEligibleForRecommendation(track), false);
assert.equal(api.passes({ style: 'full_on_night', artist: 'Different credit', song: 'Different metadata', metadata: JSON.stringify({ deezer_track_id: '3603698542' }) }), false, 'Known provider ID identifies the same audio despite a truncated/wrong credit');
assert.equal(ctx.trackBlockedForStyle('full_on_night', { artist: 'Different credit', song: 'Different metadata', itunesTrackId: '1846331779' }), true);
for (const artist of ['Braincell', 'Undercover Babas', 'Braincell & Mandala (UK) & Undercover Babas', 'Mandala (UK), Braincell']) {
  const noId = { artist, song: row.song, style: 'full_on_night' };
  assert.equal(ctx.trackBlockedForStyle(noId.style, noId), true, artist);
  assert.equal(api.passes(noId), false, artist);
}
for (const unaffected of [
  { artist: 'Braincell', song: 'Signal 404', deezerTrackId: '3399309651' },
  { artist: 'Other Braincell', song: row.song },
  { artist: 'Braincell & Another Artist', song: row.song },
  { artist: 'Mandala', song: row.song },
  { artist: 'Braincell', song: row.song + ' (Unverified Remix)' },
  { artist: 'Braincell', song: row.song, deezerTrackId: '123456789' }
]) {
  const t = { ...unaffected, style: 'full_on_night' };
  assert.equal(ctx.trackBlockedForStyle(t.style, t), false, JSON.stringify(t));
  assert.equal(api.passes(t), true, JSON.stringify(t));
}
const before = ctx.catalog.filter(t => t.artist === row.artist && t.song === row.song).length;
ctx.mergeExternalDatasetRows([row], 'dataset_local_runtime_full_on_night');
assert.equal(ctx.catalog.filter(t => t.artist === row.artist && t.song === row.song).length, before, 'The original source row is refused on import');
ctx.catalog.push({ ...track });
ctx.sanitizeCatalogByStyleRules();
assert.equal(ctx.catalog.some(t => t.artist === row.artist && t.song === row.song), false, 'A cached old classification is quarantined too');
assert.equal(await fs.readFile(new URL('../data/runtime-catalog-v1/styles/full_on_night.json', import.meta.url), 'utf8'), rawBytes, 'Original provenance/snapshot stays intact');
console.log('Recording quarantine passed: exact provider/confirmed-credit identity, psy-only scope, original shard/cache/API gates, and no artist/global/remix ban.');

// Match IDs from both raw rows and hydrated tracks. Artists and their
// other releases in the same style must remain eligible.
const web = createAppRuntimeTestContext();
web.window.location.protocol = 'https:';
web.document.documentElement.dataset.webAudience = 'true';
assert.ok(web.isWebVisualRefreshEnabled());
for (const [style, ids] of Object.entries({
  future_garage: ['apple_music:1855797196'],
  dub_techno: ['apple_music:1536772490'],
  downtempo: ['apple_music:1275771963', 'apple_music:1726496796', 'apple_music:1726496957'],
  freeform: ['apple_music:1746984514', 'apple_music:1782523377'],
  psycore: ['apple_music:1798838463', 'apple_music:1798838314', 'apple_music:282955202'],
  psytrance: ['apple_music:1480229069', 'apple_music:83428268']
})) {
  const shard = JSON.parse(await fs.readFile(new URL('../data/runtime-catalog-v1/styles/' + style + '.json', import.meta.url), 'utf8'));
  for (const id of ids) {
    const original = shard.find(r => r.recording_id === id);
    assert.ok(original, id);
    assert.ok(web.trackBlockedForStyle(style, original));
    assert.ok(web.trackBlockedForStyle(style, { catalogMetadata: { recording_id: id } }));
    assert.equal(web.trackBlockedForStyle(style, { artist: original.artist, song: original.song, recording_id: 'apple_music:999999' }), false);
    assert.equal(web.trackBlockedForStyle('chillstep', { recording_id: id }), false);
  }
}
