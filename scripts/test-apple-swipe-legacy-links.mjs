// Exercise the real local loader and exact Apple approvals without a network request.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
import { approvedHistoricalPreview, verifiedHistoricalAudio } from './apple-swipe-historical-assets.mjs';

const read = name => readFile(new URL('../' + name, import.meta.url), 'utf8');
const json = async name => JSON.parse(await read(name));
const proofs = (await read('data/web-apple-legacy-previews-v1.jsonl')).trim().split('\n').map(s => JSON.parse(s));
const repairs = (await read('data/web-apple-swipe-repairs-v1.jsonl')).trim().split('\n').map(s => JSON.parse(s))
  .filter(r => r.previewUrl.includes('/itunes-assets/Music'));
const manifest = await json('data/runtime-catalog-v1/manifest.json');
const app = createAppRuntimeTestContext(await read('app.js'));
app.window.SonicDiscoveryExperience = createRequire(import.meta.url)('../discovery-experience.js');
app.window.location.protocol = 'http:';
app.document.documentElement.dataset.webAudience = 'true';
const element = () => ({ dataset: {}, children: [], append(...v) { this.children.push(...v); },
  insertBefore(v) { this.children.unshift(v); }, classList: { add() {}, remove() {}, toggle() {} }, querySelector() { return null; } });
app.document.createElement = element;
app.styleEl = { ...element(), value: '', options: Object.keys(manifest.styles).map(value => ({ value })) };
app.configureWebRockWaveDiscovery();
app.configureWebGenreDiscovery();
app.AbortController = AbortController;
app.window.setTimeout = setTimeout;
app.window.clearTimeout = clearTimeout;
app.fetch = async url => {
  const target = new URL(url, 'http://localhost');
  assert.equal(target.origin, 'http://localhost');
  assert.ok(target.pathname.startsWith('/data/'));
  return { ok: true, status: 200, json: () => json(target.pathname.slice(1)) };
};
const loadStyle = style => json('data/runtime-catalog-v1/' + manifest.styles[style]);
app.window.SonicCatalogRuntime = { loadCore: () => json('data/runtime-catalog-v1/core.json'), loadStyle };
const artist = s => s.replaceAll(' & ', ' and ').toLowerCase();
assert.ok(proofs.length > 0);
assert.equal(new Set(proofs.map(p => p.audioSha256)).size, proofs.length);
assert.equal(new Set(proofs.map(p => p.id)).size, proofs.length);
assert.ok(repairs.length > 0);
assert.equal(app.verifiedLegacyPreviewLinks.size, proofs.length + repairs.length);
assert.equal(new Set([...proofs, ...repairs].map(r => r.previewUrl)).size, proofs.length + repairs.length);
for (const style of new Set([...proofs, ...repairs].map(t => t.style))) {
  const source = await loadStyle(style);
  app.mergeExternalDatasetRows(await app.loadExternalDatasetRuntimeRows(style), 'dataset_local_runtime_' + style);
  const tracks = app.styleScopedEligibleTracks({ style, bpm: '' });
  for (const { id, artist, song, previewUrl, proof } of repairs.filter(t => t.style === style)) {
    assert.ok(verifiedHistoricalAudio(id, previewUrl, proof.audioSha256));
    assert.ok(!verifiedHistoricalAudio(id, previewUrl, '0'.repeat(64)));
    assert.ok(!approvedHistoricalPreview('9' + id, previewUrl));
    assert.ok(!approvedHistoricalPreview(id, previewUrl.replace('.m4a', '-other.m4a')));
    const track = tracks.find(t => t.artist === artist && t.song === song && t.previewUrl === previewUrl);
    assert.ok(app.verifiedLegacyPreviewForTrack(track, previewUrl), id);
    assert.ok(app.automaticDiscoveryPreviewCandidates(track).includes(previewUrl), id);
    for (const change of [{ song: 'Other' }, { artist: 'Other' }, { style: 'other' }, { source: 'external' },
      { previewChecked: false }, { artistPreviewFallback: true }, { previewUrl: previewUrl + '?extra' },
      { catalogMetadata: { ...track.catalogMetadata, recording_id: 'apple_music:999' } }]) {
      const changed = { ...track, ...change };
      assert.equal(app.verifiedLegacyPreviewForTrack(changed, changed.previewUrl), false, id);
    }
  }
  for (const p of proofs.filter(t => t.style === style)) {
    const row = source.find(r => r.artist === p.artist && r.song === p.song && r.preview_url === p.previewUrl);
    assert.ok(row, p.id);
    assert.equal(row.source_url, p.recordingUrl);
    assert.equal(new URL(p.recordingUrl).hostname, 'music.apple.com');
    assert.equal(new URL(p.recordingUrl).searchParams.get('i'), p.id);
    assert.equal(new URL(p.recordingUrl).pathname.split('/').at(-1), p.albumId);
    assert.equal(artist(row.artist), artist(p.artistCredit));
    assert.equal(row.label, p.album);
    assert.equal(row.release_date, p.releaseDate);
    assert.ok(Math.abs(Number(row.duration_sec) * 1000 - p.durationMs) <= 500);
    assert.match(p.previewUrl, /^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/Music\/[a-z0-9_./-]+\.m4a$/i);
    assert.match(p.metadataSha256, /^[a-f0-9]{64}$/);
    assert.match(p.audioSha256, /^[a-f0-9]{64}$/);
    assert.ok(p.httpStatus === 200 && p.decodedBytes > 0 && p.playedMs >= 3000 && Date.parse(p.checkedAt));
    const track = tracks.find(t => t.artist === p.artist && t.song === p.song);
    assert.ok(app.trackHasAutomaticDiscoveryPreview(track), p.id);
    assert.ok(app.automaticDiscoveryPreviewCandidates(track).includes(p.previewUrl));
    for (const change of [{ song: 'Other' }, { style: 'other' }, { artist: 'Other' }, { source: 'external' },
      { previewChecked: false }, { artistPreviewFallback: true }, { previewUrl: p.previewUrl + '?extra' },
      { previewUrl: p.previewUrl.replace('/Music/', '/Music6/') }]) {
      const changed = { ...track, ...change };
      assert.equal(app.verifiedLegacyPreviewForTrack(changed, changed.previewUrl), false);
    }
  }
}
console.log('Verified legacy Apple links, including negative controls:', proofs.length + repairs.length);
