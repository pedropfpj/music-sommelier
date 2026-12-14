import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { reviewedAppleSingleTitleDigest } from './apple-single-title-reviews.mjs';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const app = createAppRuntimeTestContext(read('app.js'));
app.window.location.protocol = 'http:';
app.document.documentElement.dataset.webAudience = 'true';
app.window.SonicDiscoveryExperience = createRequire(import.meta.url)('../discovery-experience.js');

const bindings = read('data/web-apple-swipe-repairs-v1.jsonl').trim().split('\n').map(line => JSON.parse(line));

test('only reviewed singles from the bundled style loader can disambiguate titles', async () => {
  const reviews = bindings.filter(binding => reviewedAppleSingleTitleDigest(binding));
  assert.equal(reviews.length, 10);
  assert.equal(new Set(reviews.map(binding => binding.id)).size, 9);
  const proof = { ...reviews[0].proof, bindingSha256: '0'.repeat(64) };
  assert.equal(reviewedAppleSingleTitleDigest({ ...reviews[0], proof }), '');
  assert.throws(() => reviewedAppleSingleTitleDigest({ ...reviews[0], song: 'Live set' }));
  app.window.SonicCatalogRuntime = {
    loadCore: async () => [],
    loadStyle: async style => JSON.parse(read('data/runtime-catalog-v1/styles/' + style + '.json'))
  };
  app.fetch = async input => {
    const path = new URL(input, 'http://localhost').pathname.slice(1);
    assert.ok(path.startsWith('data/'));
    return { ok: true, json: async () => JSON.parse(read(path)) };
  };
  const rows = [];
  for (const style of new Set(reviews.map(t => t.style))) {
    const records = await app.loadExternalDatasetRuntimeRows(style);
    const singles = records.filter(row => row.apple_single_title_review);
    for (const row of singles) {
      const binding = reviews.find(t => t.style === style && 'apple_music:' + t.id === row.recording_id);
      assert.equal(row.apple_single_title_review, binding.proof.bindingSha256);
    }
    const source = 'dataset_local_runtime_' + style;
    app.mergeExternalDatasetRows(singles.map(t => ({ ...t })), source);
    assert.ok(!app.catalogTracksForStyle(style).some(t => singles.some(r => r.preview_url === t.previewUrl)),
      'An injected copy of the marker is not a reviewed row');
    rows.push(...singles);
    app.mergeExternalDatasetRows(singles, source);
  }
  assert.equal(rows.length, 10);
  for (const row of rows) {
    const prefs = { style: row.style };
    const track = app.styleScopedEligibleTracks(prefs).find(t => t.previewUrl === row.preview_url);
    assert.ok(track, row.artist + ' / ' + row.song);
    assert.equal(app.trackHasAutomaticDiscoveryPreview(track), true);
    assert.equal(app.reviewedAppleSingleTitle(track), true);
    const entry = { artist: track.artist, song: track.song, label: track.label, durationSec: track.durationSec };
    assert.equal(app.isLikelyCompilationEntry(entry, track), false);
    assert.equal(app.isLikelyCompilationEntry(entry, null), true, 'unverified candidates still fail');
    assert.equal(app.isLikelyCompilationEntry({ ...entry, durationSec: 720 }, track), true);
    for (const change of [{ style: 'ambient' }, { artist: 'Other artist' }, { song: 'Live Set' },
      { source: 'dynamic_itunes' }, { previewUrl: track.previewUrl + '?other=1' }]) {
      assert.equal(app.reviewedAppleSingleTitle({ ...track, ...change }), false);
    }
    assert.equal(app.reviewedAppleSingleTitle(JSON.parse(JSON.stringify(track))), false, 'cached copy');
    const metadata = track.catalogMetadata;
    for (const [key, value] of Object.entries({ recording_id: 'apple_music:123', source_url: '', source_tags: [], preview_url: '' })) {
      const saved = metadata[key];
      metadata[key] = value;
      assert.equal(app.reviewedAppleSingleTitle(track), false);
      metadata[key] = saved;
    }
    assert.equal(app.isTrackEligibleForRecommendation({ ...track, bpmExact: 390 }), false);
  }
  app.document.documentElement.dataset.webAudience = 'false';
  const first = app.catalogTracksForStyle(rows[0].style).find(t => t.previewUrl === rows[0].preview_url);
  assert.ok(first);
  assert.equal(app.reviewedAppleSingleTitle(first), false);
});
