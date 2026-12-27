import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
import {clientReviewTable, matchesRecording, reviews, reviewPlacement} from './recording-style-reviews.mjs';

const read = file => JSON.parse(readFileSync(new URL('../data/runtime-catalog-v1/' + file, import.meta.url)));
const manifest = read('manifest.json');
const app = createAppRuntimeTestContext();
app.window.location.protocol = 'https:';
app.document.documentElement.dataset.webAudience = 'true';
app.saveDynamicCatalogCache = () => {};
assert.deepEqual(JSON.parse(JSON.stringify(app.RECORDING_STYLE_EDITS)), clientReviewTable(),
  'Sync identity guards with node scripts/recording-style-reviews.mjs --sync-client');

// Dark Wave on the web additionally requires the bound editorial collection.
// Verify that the exact browser receipt was carried over, not just a new tag.
const darkwave = JSON.parse(readFileSync(new URL('../data/darkwave-web-reviewed-recordings.json', import.meta.url)));
const receipts = readFileSync(new URL('../data/web-apple-swipe-repairs-v1.jsonl', import.meta.url), 'utf8')
  .trim().split('\n').map(line => JSON.parse(line));
for (const r of reviews.filter(r => r.to === 'darkwave')) {
  const {row, proof} = darkwave.records.find(entry => entry.row.recording_id === r.id);
  const receipt = receipts.find(t => t.style === r.from && 'apple_music:' + t.id === r.id && t.song === r.song && t.artist === r.artist);
  assert.ok(matchesRecording(row, r) && app.reviewedCatalogRowMatches(row, proof));
  assert.equal(proof.evidenceUrl, r.evidence);
  assert.equal(proof.originalBindingSha256, receipt.proof.bindingSha256);
  assert.equal(proof.previewUrl, receipt.previewUrl);
  assert.equal(proof.recordingUrl, receipt.recordingUrl);
  assert.ok(receipt.proof.playedMs >= 3000 && receipt.proof.pcmMs >= 3000);
}

const all = [];
const counts = {styles: 0, rows: 0, moved: 0, excluded: 0, artistOnlyWithoutReference: 0};
for (const [style, file] of Object.entries(manifest.styles)) {
  const rows = read(file);
  counts.styles++;
  counts.rows += rows.length;
  assert.equal(rows.length, manifest.counts[style]);
  for (const row of rows) {
    assert.equal(row.style, style);
    const tags = (row.source_tags || '').split(';');
    if (tags.includes('curated_artist') && !row.genre_evidence_url) counts.artistOnlyWithoutReference++;
    if (tags.includes('recording_style_review') || tags.includes('excluded_style_review')) {
      const match = reviews.filter(r => (r.to || r.from) === style && matchesRecording(row, r));
      assert.equal(match.length, 1, 'Missing or conflicting review for ' + row.song);
      assert.equal(tags.includes('recording_style_review'), Boolean(match[0].to));
      assert.equal(tags.includes('excluded_style_review'), !match[0].to);
    }
    all.push(row);
  }
}
for (const row of [...read(manifest.core), ...read('opening.json')]) {
  assert.ok(!row.source_tags?.includes('excluded_style_review'), 'Hold in the opening pool: ' + row.song);
}
for (const review of reviews) {
  const {from, to, id} = review;
  const editions = all.filter(r => r.style === (to || from) && matchesRecording(r, review));
  assert.equal(editions.length, 1, id);
  const [row] = editions;
  const previous = {...row, style:from};
  assert.equal(app.trackBlockedForStyle(from, previous), true, id);
  const remix = {...previous, song:row.song+' (A Different Remix)', recording_id:'apple_music:9999999999'};
  assert.equal(app.recordingStyleChange(from, remix, true), false);
  assert.equal(reviewPlacement(remix, review), remix);
  assert.equal(app.recordingStyleChange(from, {...previous, recording_id:'apple_music:9999999999'}, true), false);
  assert.equal(app.recordingStyleChange(from, {...previous, artist:'Other'}, true), false);
  if (!to) {
    assert.ok(review.note && review.evidence);
    counts.excluded++;
    continue;
  }
  assert.ok(!all.some(r => r.style === from && matchesRecording(r, review)), id);
  assert.equal(row.genre_evidence_url, review.evidence);
  assert.equal(app.trackBlockedForStyle(to, row), false);
  app.mergeExternalDatasetRows([row], 'dataset_local_runtime_' + to);
  const t = app.catalog.find(t => t.artist === row.artist && t.song === row.song && t.style === to);
  assert.ok(t, 'Missing corrected track ' + id);
  assert.equal(app.trackStyleCertainty(t), 'confirmed', id);
  assert.equal(app.styleScopedEligibleTracks({style:to}, [t]).length, 1, id);
  assert.equal(app.styleScopedEligibleTracks({style:from}, [t]).length, 0, id);
  if (!row.bpm) {
    assert.ok(!t.bpmExact);
    assert.equal(t.energy, 'unknown');
  }
  counts.moved++;
}
const weak = all.find(r => r.style === 'french_house' && r.artist === 'Daft Punk' && r.song === 'Digital Love');
app.mergeExternalDatasetRows([weak], 'dataset_local_runtime_french_house');
const track = app.catalog.find(t => t.song === weak.song && t.artist === weak.artist);
assert.ok(app.suggestedByArtistOnly(track));
assert.equal(app.trackStyleCertainty(track), 'estimated');
assert.equal(track.energy, 'unknown');
assert.equal(app.trackMatchesBpmPreference(track, '120-140'), false);
console.log(JSON.stringify(counts));
