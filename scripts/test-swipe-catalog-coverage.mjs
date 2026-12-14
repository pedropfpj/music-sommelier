// Exercise the initial web catalog with actual style loaders and playback
// eligibility. This is a capability inventory, not an HTTP or sound check.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

const data = async file => JSON.parse(await readFile(new URL('../data/' + file, import.meta.url), 'utf8'));
const manifest = await data('runtime-catalog-v1/manifest.json');
const styles = Object.keys(manifest.styles);
const app = createAppRuntimeTestContext();
app.window.SonicDiscoveryExperience = createRequire(import.meta.url)('../discovery-experience.js');
app.window.location.protocol = 'http:';
app.document.documentElement.dataset.webAudience = 'true';
const element = () => ({
  dataset: {}, children: [], append(...options) { this.children.push(...options); },
  insertBefore(option) { this.children.unshift(option); },
  classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  querySelector() { return null; }
});
app.document.createElement = element;
app.styleEl = { ...element(), value: '', options: styles.map(value => ({ value })) };
app.configureWebRockWaveDiscovery();
app.configureWebGenreDiscovery();
app.AbortController = AbortController;
Object.assign(app.window, { setTimeout, clearTimeout });
app.fetch = async input => {
  const url = new URL(input, 'http://localhost');
  assert.equal(url.origin, 'http://localhost');
  assert.ok(url.pathname.startsWith('/data/'));
  return { ok: true, json: () => data(url.pathname.slice(6)) };
};
app.window.SonicCatalogRuntime = {
  loadCore: () => data('runtime-catalog-v1/core.json'),
  loadStyle: style => data('runtime-catalog-v1/' + manifest.styles[style])
};
for (const style of styles) {
  app.mergeExternalDatasetRows(await app.loadExternalDatasetRuntimeRows(style), 'dataset_local_runtime_' + style);
}
const bindings = (await readFile(new URL('../data/web-apple-swipe-repairs-v1.jsonl', import.meta.url), 'utf8'))
  .trim().split('\n').map(line => JSON.parse(line));
const key = t => JSON.stringify([t.style, t.artist, t.song]);
const expected = new Map(bindings.map(r => [key(r), r]));
const all = [];
for (const style of styles) {
  const ready = app.styleScopedEligibleTracks({ style, bpm: '' }).filter(app.trackHasAutomaticDiscoveryPreview);
  assert.ok(ready.length, 'No direct playback in ' + style);
  const ids = new Set(), urls = new Set();
  for (const track of ready) {
    assert.equal(track.style, style);
    const id = app.catalogTrackRecordingIds(track)[0];
    assert.ok(id && !ids.has(id), 'Duplicate or missing recording ID in ' + style);
    ids.add(id);
    assert.ok(!urls.has(track.previewUrl), 'Duplicate audio in ' + style);
    urls.add(track.previewUrl);
    const binding = expected.get(key(track));
    if (binding) {
      assert.equal(id, 'apple_music:' + binding.id);
      assert.equal(track.previewUrl, binding.previewUrl);
      assert.ok(app.automaticDiscoveryPreviewCandidates(track).includes(binding.previewUrl));
      if (binding.proof.collaboration || binding.proof.edition?.fullCredit || binding.proof.edition?.guest || binding.proof.selection === 'legacy_full_title_exact_album') {
        const credit = binding.proof.collaboration?.fullCredit || binding.proof.edition?.fullCredit || binding.proof.edition?.guest ||
          (binding.proof.song.match(/ \(feat\. ([^()[\]]+)\)$/i)?.[1]);
        if (credit) {
          assert.ok(app.swipeRecordingCredit(track).includes(credit));
          const participants = app.reviewedCatalogArtistKeys(track);
          for (const name of app.artistMatchingKeys(credit)) assert.ok(participants.has(name), 'Untracked credit: ' + credit);
        }
      }
      expected.delete(key(track));
    }
    all.push(track);
  }
}
assert.equal(styles.length, manifest.catalogSummary.styleCount);
assert.equal(expected.size, 0, 'Unreachable verified bindings: ' + [...expected.keys()].slice(0, 8).join(', '));
console.log(JSON.stringify({
  styles: styles.length, memberships: all.length, verifiedBindings: bindings.length,
  artistCredits: new Set(all.map(track => app.artistMatchKey(track.artist))).size,
  artistAndTitle: new Set(all.map(track => app.recommendationTrackKey(track))).size,
  scope: 'automatic playback eligibility across all loaded styles, no media requests'
}));
