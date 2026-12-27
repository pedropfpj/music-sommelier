// Exercise the initial web catalog with actual style loaders and playback
// eligibility. This is a capability inventory, not an HTTP or sound check.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
import { reviews } from './recording-style-reviews.mjs';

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
// Preserve the audit trail, but never serve these provider mismatches.
// Each positive control is a separate, valid recording by that artist.
const quarantined = new Map([
  ['apple_music:1855797196', ['future_garage', 'apple_music:1355139432']],
  ['apple_music:1536772490', ['dub_techno', 'apple_music:441899264']],
  ['apple_music:1275771963', ['downtempo', 'apple_music:1218673798']],
  ['apple_music:1726496796', ['downtempo', 'apple_music:1218673798']],
  ['apple_music:1726496957', ['downtempo', 'apple_music:1218673798']],
  ['apple_music:1798838463', ['psycore', 'apple_music:1375234362']],
  ['apple_music:1798838314', ['psycore', 'apple_music:1375234362']],
  ['apple_music:282955202', ['psycore', 'apple_music:1375234362']],
  ['apple_music:1480229069', ['psytrance', 'apple_music:1781829030']],
  ['apple_music:83428268', ['psytrance', 'apple_music:1781829030']],
  ['apple_music:1746984514', ['freeform', 'apple_music:1777818123']],
  ['apple_music:1782523377', ['freeform', 'apple_music:1777818123']]
]);
for (const [id, [style]] of quarantined) {
  const binding = bindings.find(row => row.style === style && 'apple_music:' + row.id === id);
  assert.ok(binding && expected.delete(key(binding)), id);
  assert.ok(app.trackBlockedForStyle(style, { recording_id: id }));
}
// Keep the original audio receipt, but demand its exact ID, preview and
// credits under the reviewed style. Only explicit holds can leave the deck.
let held = quarantined.size;
for (const review of reviews) {
  const oldKey = key({ ...review, style:review.from });
  const binding = expected.get(oldKey);
  if (!binding) continue;
  assert.equal('apple_music:' + binding.id, review.id);
  assert.ok(app.trackBlockedForStyle(review.from, { ...binding, recording_id:review.id }));
  expected.delete(oldKey);
  if (review.to) {
    const newKey = key({ ...binding, style:review.to });
    assert.ok(!expected.has(newKey));
    expected.set(newKey, binding);
  } else {
    assert.ok(review.note && review.evidence);
    held++;
  }
}
// Count playable choices independently of the display credit. A collaboration
// consumes every participant and a second edition can share a recording key.
function independentChoices(tracks) {
  const choices = tracks.map(track => ({
    artists: [...app.reviewedCatalogArtistKeys(track)],
    keys: [...app.recordingIdentityKeys(track), ...app.catalogTrackRecordingIds(track),
      app.recommendationTrackKey(track), track.previewUrl]
  })).sort((a, b) => a.artists.length - b.artists.length);
  const artists = new Set(), used = new Set();
  let count = 0;
  for (const choice of choices) {
    if (!choice.artists.length || choice.artists.some(k => artists.has(k)) ||
        choice.keys.some(k => used.has(k))) continue;
    choice.artists.forEach(k => artists.add(k));
    choice.keys.forEach(k => used.add(k));
    if (++count === 30) break;
  }
  return count;
}
const all = [], depth = new Map(), independent = new Map();
for (const style of styles) {
  const ready = app.styleScopedEligibleTracks({ style, bpm: '' }).filter(app.trackHasAutomaticDiscoveryPreview);
  assert.ok(ready.length, 'No direct playback in ' + style);
  independent.set(style, independentChoices(ready));
  depth.set(style, new Set(ready.map(track => app.artistMatchKey(track.artist)).filter(Boolean)).size);
  const ids = new Set(), urls = new Set();
  for (const track of ready) {
    assert.equal(track.style, style);
    const id = app.catalogTrackRecordingIds(track)[0];
    assert.notEqual(quarantined.get(id)?.[0], style, id);
    assert.ok(!reviews.some(r => r.from === style && r.id === id), 'Stale membership: ' + id);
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
for (const [style, control] of quarantined.values()) {
  const controlStyle = style === 'psytrance' ? 'full_on_night' : style;
  assert.ok(all.some(t => t.style === controlStyle && app.catalogTrackRecordingIds(t).includes(control)), control);
}
// Alternate releases and tracks shared by two styles must not inflate the target.
const automaticTitles = new Set(all.map(track => app.recommendationTrackKey(track)));
const recordings = new Set(all.map(track => app.catalogTrackRecordingIds(track)[0]));
const atLeastThirty = [...depth.values()].filter(count => count >= 30).length;
const withThirtyChoices = [...independent.values()].filter(count => count >= 30).length;
assert.ok(styles.length >= 216, 'Missing discovery styles');
assert.ok(automaticTitles.size >= 15000 && recordings.size >= 15000, 'Automatic catalog below 15,000');
for (const style of styles) {
  assert.equal(independent.get(style), 30, style + ' needs 30 independent choices');
  assert.ok(depth.get(style) >= 30, style + ' needs at least 30 distinct artist credits');
}
assert.equal(styles.length, manifest.catalogSummary.styleCount);
assert.equal(expected.size, 0, 'Unreachable verified bindings: ' + [...expected.keys()].slice(0, 8).join(', '));
console.log(JSON.stringify({
  styles: styles.length, withThirtyChoices, memberships: all.length, verifiedBindings: bindings.length - held, quarantined: held,
  artistCredits: new Set(all.map(track => app.artistMatchKey(track.artist))).size,
  artistAndTitle: automaticTitles.size, recordingIds: recordings.size, stylesWithThirtyCredits: atLeastThirty,
  scope: 'automatic playback eligibility across all loaded styles, no media requests'
}));
