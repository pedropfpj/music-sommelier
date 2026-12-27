import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
import {reviews, reviewPlacement} from './recording-style-reviews.mjs';
import {compactRow} from './build-runtime-catalog.mjs';

function recordings(file) {
  const url = new URL('../data/runtime-catalog-v1/' + file + '.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')).filter(isOriginal);
}
function isOriginal(t) {
  return t.artist === 'Modestep' && t.song === 'To the Stars';
}

const [row] = recordings('styles/dubstep');
assert.ok(row);
assert.deepEqual(recordings('core'), [row]);
assert.deepEqual(recordings('styles/drumstep'), []);
assert.equal(row.style, 'dubstep');
assert.equal(row.vocals, 'vocal');
assert.doesNotMatch(row.source_tags, /drumstep|curated_artist/i);
assert.ok(row.preview_url && row.cover_art_url);

const stale = {...row, style: 'drumstep', artist_genre: 'Drumstep', genre_evidence_url: '',
  source_tags: 'drumstep;Drumstep;curated_artist;itunes_verified;deezer_verified', vocals: ''};
const review = reviews.find(isOriginal);
const rebuild = candidate => reviewPlacement(compactRow(candidate, 'legacy.csv'), review);
const corrected = rebuild(stale);
for (const key of ['style', 'vocals', 'genre_evidence_url', 'preview_url', 'cover_art_url']) {
  assert.equal(corrected[key], row[key], key);
}
const app = createAppRuntimeTestContext(readFileSync(new URL('../app.js', import.meta.url), 'utf8'));
app.window.location.protocol = 'https:';
app.document.documentElement.dataset.webAudience = 'true';
app.saveDynamicCatalogCache = () => {};
for (const change of [{artist:'Another artist'}, {song:'To the Stars (xKore Remix)'},
  {song:'Another song'}, {deezer_track_id:'999999'}]) {
  const other = {...stale, ...change};
  assert.equal(rebuild(other).style, 'drumstep');
  assert.equal(app.trackBlockedForStyle('drumstep', other), false);
}
assert.equal(rebuild({...stale, source_url:'https://example.org/?i=1442858418&uo=4'}).style, 'drumstep');
assert.equal(app.trackBlockedForStyle('drumstep', stale), true);
app.mergeExternalDatasetRows([stale], 'dataset_local_runtime_drumstep');
assert.equal(app.catalog.some(isOriginal), false);
app.mergeExternalDatasetRows([row], 'dataset_local_runtime_dubstep');
app.mergeExternalDatasetRows(recordings('core'), 'dataset_local_runtime_core');
const matches = app.catalog.filter(isOriginal);
assert.equal(matches.length, 1);
const [track] = matches;
assert.equal(track.style, 'dubstep');
assert.equal(app.trackStyleCertainty(track), 'confirmed');
assert.equal(app.trackHasAutomaticDiscoveryPreview(track), true);
assert.equal(app.styleScopedEligibleTracks({style:'dubstep'}, [track]).length, 1);
assert.equal(app.styleScopedEligibleTracks({style:'drumstep'}, [track]).length, 0);
assert.ok(!track.bpmExact);
assert.equal(app.trackMatchesBpmPreference(track, '155-175'), false);
assert.equal(track.energy, 'unknown');
assert.equal(track.vocals, 'vocal');
const score = vocals => app.recommendationPrecisionScore(track, {style:'dubstep', vocals});
assert.ok(score('vocal') > score('instrumental'));
console.log('Recording review passed: original, alternate versions, stale import, style, vocals and tempo.');
