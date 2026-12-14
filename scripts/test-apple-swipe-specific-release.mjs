import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCollaborationIndex, parseLine } from './apple-swipe-credits.mjs';
import { selectSpecificRelease, validateSpecificRelease } from './apple-swipe-specific-release.mjs';

const pairs = [
  ['electronic_subgenre_expansion_v15_20260621', 226, 'Freedom - EP',
    978477609, 16509807, 978477083, 'Electronic', '2015-03-18', 362683],
  ['uk_garage_mattik_bridge_v1_20260704', 22, 'So U Kno - Single',
    1658771254, 1129806758, 1658771019, 'Electronic', '2021-06-16', 343506],
  ['verified_track_expansion_v5', 828, 'Dubby (feat. DJ Rashad & Danny Brown) - Single',
    1619262807, 167622885, 1619262803, 'Dance', '2015-08-19', 268085],
  ['electronic_subgenre_expansion_v15_20260621', 372, 'Harlem Shake - Single',
    601136935, 526199085, 601136812, 'Dance', '2012-05-22', 196664]
];

for (const [csv, line, collectionName, trackId, artistId, collectionId, primaryGenreName,
  releaseDate, trackTimeMillis] of pairs) {
  test('original release evidence for ' + collectionName, () => {
    const lines = readFileSync(new URL('../data/' + csv + '.csv', import.meta.url), 'utf8').split(/\r?\n/);
    const names = parseLine(lines[0]);
    const row = Object.fromEntries(parseLine(lines[line - 1]).map((v, i) => [names[i], v]));
    const t = {
      kind: 'song', trackId, artistId, trackTimeMillis, collectionName, collectionId,
      primaryGenreName, releaseDate, trackExplicitness: 'notExplicit', artistName: row.artist,
      trackName: row.song, trackNumber: 1, trackCount: 1,
      trackViewUrl: 'https://music.apple.com/us/album/item/' + collectionId + '?i=' + trackId,
      artistViewUrl: 'https://music.apple.com/us/artist/name/' + artistId,
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview1/fixture.m4a',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/test/100x100bb.jpg'
    };
    const compilation = { ...t, collectionId: 100, trackId: 101, collectionName: 'Compilation',
      trackViewUrl: 'https://music.apple.com/us/album/test/100?i=101', trackCount: 20 };
    const find = (r, a, b) => selectSpecificRelease(buildCollaborationIndex([b, a]), r);
    const result = find(row, t, compilation);
    assert.equal(result?.candidate, t);
    const binding = { recordingUrl: t.trackViewUrl, id: String(trackId), artistId: String(artistId),
      durationSeconds: trackTimeMillis / 1000, genre: primaryGenreName, proof: { artist: row.artist,
        song: row.song, selection: result.selection, collaboration: result.evidence } };
    assert.equal(validateSpecificRelease(row, binding), true);
    assert.throws(() => validateSpecificRelease(row, { ...binding, id: '101' }));
    for (const changes of [{ collectionName }, { artistId: 9 }, { releaseDate: '2013-03-01' },
      { trackExplicitness: 'explicit' }, { trackTimeMillis: trackTimeMillis + 201 }]) {
      assert.equal(find(row, t, { ...compilation, ...changes }), null);
    }
    for (const changes of [{ song: row.song + ' (Remix)' }, { release_date: '2015-12-22' },
      { label: 'Compilation' }, { style: 'other' }, { preview_url: 'other' }]) {
      assert.equal(find({ ...row, ...changes }, t, compilation), null);
    }
  });
}
