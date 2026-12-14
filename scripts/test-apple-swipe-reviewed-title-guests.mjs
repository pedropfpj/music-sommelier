// The searched artist is billed only in the official title. No live requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCollaborationIndex, parseLine } from './apple-swipe-credits.mjs';
import { selectReviewedCredit, validateReviewedCredit } from './apple-swipe-reviewed-credits.mjs';

const path = new URL('../data/verified_track_expansion_v8.csv', import.meta.url);
const lines = readFileSync(path, 'utf8').split(/\r?\n/);
const fields = parseLine(lines[0].replace(/^\ufeff/, ''));
const row = Object.fromEntries(parseLine(lines[741]).map((value, i) => [fields[i], value]));
const original = {
  kind: 'song', artistId: 283928791, artistName: 'Gesaffelstein',
  trackName: 'Forever (feat. The Hacker & Electric Youth)', trackId: 1453895669,
  collectionName: 'Hyperion', collectionId: 1453895416,
  primaryGenreName: 'Electronic', trackTimeMillis: 271733,
  trackExplicitness: 'notExplicit', releaseDate: '2019-03-08T12:00:00Z',
  artistViewUrl: 'https://music.apple.com/us/artist/test/283928791',
  trackViewUrl: 'https://music.apple.com/us/album/test/1453895416?i=1453895669',
  previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview1/test.m4a',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/test/100x100bb.jpg'
};
const select = (...items) => selectReviewedCredit(buildCollaborationIndex(items), row);

test('a reviewed title-only guest preserves both the catalog participant and the full Apple billing', () => {
  const result = select(original);
  assert.equal(result?.candidate, original);
  assert.equal(result.evidence.primaryArtist, 'Electric Youth');
  assert.equal(result.evidence.fullCredit, original.artistName);
  assert.equal(result.evidence.fullTitle, original.trackName);
  const binding = {
    id: String(original.trackId), artistId: String(original.artistId), genre: original.primaryGenreName,
    previewUrl: original.previewUrl, recordingUrl: original.trackViewUrl, artwork: original.artworkUrl100,
    durationSeconds: original.trackTimeMillis / 1000,
    proof: { selection: result.selection, artist: original.artistName, song: original.trackName, collaboration: result.evidence }
  };
  assert.equal(validateReviewedCredit(row, binding), true);
  assert.throws(() => validateReviewedCredit(row, { ...binding, proof: { ...binding.proof, artist: row.artist } }));
  assert.throws(() => validateReviewedCredit({ ...row, label: 'Other' }, binding));
});

test('a second edition with missing or conflicting credits blocks a title-only guest match', () => {
  for (const change of [
    { trackName: 'Forever' },
    { trackName: 'Forever (feat. The Hacker)' },
    { trackName: 'Forever (feat. Electric Youth Orchestra)' },
    { artistName: 'Someone Else' },
    { artistName: 'Electric Youth' }
  ]) {
    const other = {
      ...original, ...change, trackId: 123456,
      trackViewUrl: 'https://music.apple.com/us/album/test/1453895416?i=123456'
    };
    assert.equal(select(other), null);
    assert.equal(select(original, other), null);
    assert.equal(select(other, original), null);
  }
});

test('a catalog title shortened by the import can only select the version named by the release', () => {
  const source = new URL('../data/verified_track_expansion_v5.csv', import.meta.url);
  const csv = readFileSync(source, 'utf8').split(/\r?\n/);
  const columns = parseLine(csv[0].replace(/^\ufeff/, ''));
  const short = Object.fromEntries(parseLine(csv[967]).map((value, i) => [columns[i], value]));
  const remix = {
    ...original, artistId: 1257397468, artistName: 'Skeler & Devilish Trio',
    trackName: 'Nose to the Grindstone (Skeler Remix)', trackId: 1666052141,
    collectionName: 'Nose to the Grindstone (Skeler Remix) - Single', collectionId: 1666052140,
    trackTimeMillis: 199928, releaseDate: '2023-02-17T12:00:00Z',
    artistViewUrl: 'https://music.apple.com/us/artist/test/1257397468',
    trackViewUrl: 'https://music.apple.com/us/album/test/1666052140?i=1666052141'
  };
  const find = (...items) => selectReviewedCredit(buildCollaborationIndex(items), short);
  assert.equal(short.song, 'Nose to the Grindstone');
  assert.equal(short.label, remix.trackName);
  const result = find(remix);
  assert.equal(result?.candidate, remix);
  assert.equal(result.evidence.fullTitle, short.label);
  assert.equal(find({ ...remix, collectionName: short.song + ' - Single' }), null);
  assert.equal(find({ ...remix, trackName: short.song }), null);
  assert.equal(find({ ...remix, trackName: short.song + ' (Live)' }), null);
  assert.equal(selectReviewedCredit(buildCollaborationIndex([remix]), { ...short, label: short.song }), null);
  assert.equal(find(remix, {
    ...remix, trackId: 789, trackName: short.song,
    trackViewUrl: 'https://music.apple.com/us/album/test/1666052140?i=789'
  }), null);
});
