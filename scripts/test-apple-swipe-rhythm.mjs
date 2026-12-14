import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { reviewedPreviewPulse } from './apple-swipe-rhythm.mjs';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const bindings = read('data/web-apple-swipe-repairs-v1.jsonl').trim().split('\n')
  .map(line => JSON.parse(line)).filter(row => row.proof.rhythm);

test('rhythm corroborates a specific recording, never generic or ambiguous evidence', () => {
  const binding = bindings.find(b => b.style === 'full_on_morning');
  const original = { style: binding.style, artist_genre: 'full-on morning' };
  const inspect = rhythm => reviewedPreviewPulse(original, { ...binding, proof: { ...binding.proof, rhythm } });
  const receipt = binding.proof.rhythm;
  assert.ok(inspect(receipt) > 0);
  assert.equal(inspect(undefined), null);
  for (const patch of [{ id: '1' }, { sha256: '0'.repeat(64) }, { seconds: 10 }, { at: 'invalid' },
    { low: [] }, { lowA: [140, NaN, 0, 1, 1] }, { low: [146, 3, 0, 1, 1] }]) {
    assert.throws(() => inspect({ ...receipt, ...patch }));
  }
  for (const patch of [{ artist_genre: '' }, { bpm: '135' }, { recording_id: 'apple_music:1' }, { style: 'techno' }]) {
    assert.throws(() => reviewedPreviewPulse({ ...original, ...patch }, binding));
  }

  const ambiguous = { ...receipt, lowGrid: undefined, fluxGrid: undefined };
  const beat = [145, .8, .1, .8, .8];
  const other = [112, .8, .1, .8, .8];
  Object.assign(ambiguous, { low: beat, flux: beat, lowA: other, fluxA: other, lowB: beat, fluxB: beat });
  assert.throws(() => inspect(ambiguous));
  const grid = { ...ambiguous, lowGrid: [145.1, 50, 3], fluxGrid: [144.9, 30, 2.5] };
  assert.equal(inspect(grid), 145);
  assert.throws(() => inspect({ ...grid, fluxGrid: [112, 50, 3] }));
  assert.throws(() => inspect({ ...grid, lowGrid: [145, 2, 1] }));
  assert.throws(() => inspect({ ...grid, lowB: other, fluxB: other }));
});

test('reviewed pulses stay bound to their style shard and never satisfy exact tempo filters', async () => {
  const app = createAppRuntimeTestContext(read('app.js'));
  app.window.location.protocol = 'http:';
  app.document.documentElement.dataset.webAudience = 'true';
  app.window.SonicDiscoveryExperience = createRequire(import.meta.url)('../discovery-experience.js');
  app.window.SonicCatalogRuntime = {
    loadCore: async () => [],
    loadStyle: async style => JSON.parse(read('data/runtime-catalog-v1/styles/' + style + '.json'))
  };
  app.fetch = async input => {
    const path = new URL(input, 'http://localhost').pathname.slice(1);
    assert.ok(path.startsWith('data/'));
    return { ok: true, json: async () => JSON.parse(read(path)) };
  };
  // Full-On first used to make the first overlapping Morning song disappear.
  for (const style of ['full_on', 'full_on_morning']) {
    const rows = await app.loadExternalDatasetRuntimeRows(style);
    app.mergeExternalDatasetRows(rows, 'dataset_local_runtime_' + style);
  }
  const style = 'full_on_morning';
  const expected = bindings.filter(b => b.style === style);
  assert.ok(expected.length >= 16 && expected.some(b => b.song === 'Balkanika'));
  const ready = app.styleScopedEligibleTracks({ style });
  for (const entry of expected) {
    const track = ready.find(t => t.previewUrl === entry.previewUrl);
    assert.ok(track, entry.artist + ' / ' + entry.song);
    assert.equal(app.reviewedPulseSupportsStyle(track), true);
    assert.equal(app.trackHasAutomaticDiscoveryPreview(track), true);
    assert.equal(app.trackStyleCertainty(track), 'confirmed');
    assert.equal(app.hasReliableBpmForTrack(track), false);
    assert.equal(app.trackMatchesBpmPreference(track, '100-200'), false);
    assert.equal(app.reviewedAppleSingleTitle(track), false);
    for (const patch of [{ style: 'full_on' }, { source: 'dynamic_cache' }, { artist: 'Other' },
      { artistGenre: 'other' }, { song: 'Other' }, { previewUrl: entry.previewUrl + '?other' },
      { catalogMetadata: { ...track.catalogMetadata } }, { bpmExact: 141 }]) {
      assert.equal(app.reviewedPulseSupportsStyle({ ...track, ...patch }), false);
    }
    for (const field of ['recording_id', 'source_url', 'preview_url', 'source_tags']) {
      const saved = track.catalogMetadata[field];
      track.catalogMetadata[field] = 'changed';
      assert.equal(app.reviewedPulseSupportsStyle(track), false);
      track.catalogMetadata[field] = saved;
    }
    app.document.documentElement.dataset.sonicNativeApp = 'true';
    assert.equal(app.reviewedPulseSupportsStyle(track), false);
    app.document.documentElement.dataset.sonicNativeApp = 'false';
  }
});
