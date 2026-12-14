// Real catalog and Apple metadata, inert media URLs, no external requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCollaborationIndex, parseLine } from './apple-swipe-credits.mjs';
import { selectReviewedCredit, validateReviewedCredit } from './apple-swipe-reviewed-credits.mjs';

const csv = new URL('../data/festival_2026_2027_recommendations_20260622.csv', import.meta.url);
const lines = readFileSync(csv, 'utf8').split(/\r?\n/);
const fields = parseLine(lines[0]);
const row = Object.fromEntries(parseLine(lines[32]).map((value, i) => [fields[i], value]));
function edition(trackId, collectionId, collectionName) {
  return {
    kind: 'song', trackId, collectionId, collectionName,
    artistId: 368433979, artistName: 'Zedd', trackName: 'Clarity (feat. Foxes)',
    trackTimeMillis: 271707, primaryGenreName: 'Dance', trackExplicitness: 'notExplicit',
    releaseDate: '2012-10-02T12:00:00Z',
    artistViewUrl: 'https://music.apple.com/us/artist/test/368433979',
    trackViewUrl: 'https://music.apple.com/us/album/test/' + collectionId + '?i=' + trackId,
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview1/' + trackId + '.m4a',
    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/test/100x100bb.jpg'
  };
}
const original = edition(1440861976, 1440861402, 'Clarity');
const deluxe = edition(1440818495, 1440818485, 'Clarity (Deluxe Edition)');
const select = (...items) => selectReviewedCredit(buildCollaborationIndex(items), row);

test('only the documented album can supply the preview, regardless of ordering', () => {
  for (const items of [[original, deluxe], [deluxe, original]]) {
    const result = select(...items);
    assert.equal(result?.candidate, original);
    assert.equal(result.evidence.fullTitle, original.trackName);
    assert.equal(result.evidence.release, row.label);
    const binding = {
      id: String(original.trackId), artistId: String(original.artistId), genre: original.primaryGenreName,
      previewUrl: original.previewUrl, recordingUrl: original.trackViewUrl, artwork: original.artworkUrl100,
      durationSeconds: original.trackTimeMillis / 1000,
      proof: { selection: result.selection, artist: original.artistName, song: original.trackName, collaboration: result.evidence }
    };
    assert.equal(validateReviewedCredit(row, binding), true);
    assert.throws(() => validateReviewedCredit(row, { ...binding, id: String(deluxe.trackId) }));
    assert.throws(() => validateReviewedCredit(row, { ...binding, proof: { ...binding.proof, song: row.song } }));
  }
  assert.equal(select(deluxe), null);
  assert.equal(select({ ...original, trackName: row.song }), null);
  assert.equal(select({ ...original, trackName: row.song + ' (Live)' }), null);
  assert.equal(select({ ...original, trackExplicitness: undefined }), null);
});

test('a matching album cannot override disputed billing, edition or duration', () => {
  for (const change of [
    { trackExplicitness: 'explicit' }, { artistName: 'Zedd & Guest' },
    { trackName: 'Clarity (feat. Another Artist)' }, { collectionName: 'Clarity - Single' },
    { collectionName: undefined }, { trackTimeMillis: 270500 }
  ]) assert.equal(select(original, { ...deluxe, ...change }), null);
  assert.equal(select(original, { ...original, previewUrl: deluxe.previewUrl }), null);
});
