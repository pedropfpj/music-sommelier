import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCollaborationIndex, parseLine } from './apple-swipe-credits.mjs';
import { selectSpecificRelease, validateSpecificRelease } from './apple-swipe-specific-release.mjs';

const data = new URL('../data/electronic_subgenre_expansion_v15_20260621.csv', import.meta.url);
const lines = readFileSync(data, 'utf8').split(/\r?\n/);
const fields = parseLine(lines[0]);
const row = Object.fromEntries(parseLine(lines[96]).map((value, i) => [fields[i], value]));

function edition(trackId, collectionId, primaryGenreName) {
  return {
    kind: 'song', trackId, collectionId, primaryGenreName, artistId: 41369321,
    artistName: row.artist, trackName: row.song, collectionName: row.label,
    trackTimeMillis: 130973, trackExplicitness: 'notExplicit', releaseDate: '2010-10-18',
    trackNumber: 24, trackCount: 30, discNumber: 1, discCount: 1,
    trackViewUrl: 'https://music.apple.com/us/album/item/' + collectionId + '?i=' + trackId,
    artistViewUrl: 'https://music.apple.com/us/artist/name/41369321',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview1/' + trackId + '.m4a',
    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/test/100x100bb.jpg'
  };
}

const original = edition(1698287946, 1698286508, 'Electronic');
const alternate = edition(399223038, 399222783, 'Hip-Hop/Rap');
const choose = (...items) => selectSpecificRelease(buildCollaborationIndex(items), row);

test('two editions of the same album resolve to the reviewed track in either order', () => {
  assert.equal(choose(alternate, original)?.candidate, original);
  const result = choose(original, alternate);
  assert.equal(result?.candidate, original);
  const binding = {
    recordingUrl: original.trackViewUrl, id: String(original.trackId), artistId: String(original.artistId),
    durationSeconds: 130.973, genre: original.primaryGenreName,
    proof: { artist: row.artist, song: row.song, selection: result.selection, collaboration: result.evidence }
  };
  assert.equal(validateSpecificRelease(row, binding), true);
  binding.proof.collaboration.slot.alternatives.length = 0;
  assert.throws(() => validateSpecificRelease(row, binding));
  assert.equal(choose(original, alternate)?.candidate, original);
});

test('a missing, new, altered or conflicting edition blocks automatic selection', () => {
  const unknown = edition(999, 998, 'Electronic');
  assert.equal(choose(original), null);
  assert.equal(choose(original, unknown), null);
  assert.equal(choose(original, alternate, unknown), null);
  assert.equal(choose(original, alternate, { ...alternate, previewUrl: original.previewUrl }), null);
  for (const patch of [
    { trackNumber: 23 }, { trackCount: 31 }, { discNumber: 2 }, { discCount: 2 },
    { trackTimeMillis: 130974 }, { artistId: 123 }, { trackExplicitness: 'explicit' },
    { releaseDate: '2011-10-18' }, { trackName: row.song + ' (Remix)' }, { previewUrl: '' }
  ]) {
    assert.equal(choose({ ...original, ...patch }, alternate), null);
    assert.equal(choose(original, { ...alternate, ...patch }), null);
  }
});

test('the dated album can differ from its earlier standalone release only as reviewed', () => {
  const file = new URL('../data/verified_track_expansion_v5.csv', import.meta.url);
  const csv = readFileSync(file, 'utf8').split(/\r?\n/);
  const keys = parseLine(csv[0]);
  const source = Object.fromEntries(parseLine(csv[926]).map((v, i) => [keys[i], v]));
  const copy = (trackId, albumId, collectionName, trackCount) => ({
    ...edition(trackId, albumId, "Jungle/Drum'n'bass"),
    artistId: 269399600, artistViewUrl: 'https://music.apple.com/us/artist/name/269399600',
    artistName: source.artist, trackName: source.song, trackNumber: 1, trackCount,
    trackTimeMillis: 145018, releaseDate: '2017-11-21', collectionName
  });
  const ep = copy(1483485573, 1483485572, 'Drone Warfare - EP', 4);
  const single = copy(1482820339, 1482820338, 'Oksana - Single', 1);
  const find = (r, t) => selectSpecificRelease(buildCollaborationIndex([single, t]), r);
  const result = find(source, ep);
  assert.equal(result?.candidate, ep);
  assert.equal(result.evidence.slot.albumDate, '2017-11-28');
  assert.equal(find({ ...source, release_date: ep.releaseDate }, ep), null);
  assert.equal(find(source, { ...ep, releaseDate: source.release_date }), null);
  assert.equal(find(source, { ...ep, collectionName: single.collectionName }), null);
});
