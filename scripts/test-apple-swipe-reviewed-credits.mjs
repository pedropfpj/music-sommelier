import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCollaborationIndex, parseLine } from './apple-swipe-credits.mjs';
import { selectReviewedCredit, validateReviewedCredit } from './apple-swipe-reviewed-credits.mjs';

// Real catalog records and reviewed provider metadata with inert URL fixtures.
function fixture(file, line, artistName, trackName, artistId, trackId, trackTimeMillis,
    collectionName, collectionId, primaryGenreName, day) {
  const lines = readFileSync(new URL('../data/' + file + '.csv', import.meta.url), 'utf8').split(/\r?\n/);
  const fields = parseLine(lines[0]);
  const row = Object.fromEntries(parseLine(lines[line - 1]).map((s, i) => [fields[i], s]));
  const t = {
    artistName, trackName, artistId, trackId, trackTimeMillis, collectionName, collectionId, primaryGenreName,
    kind: 'song', releaseDate: day + 'T12:00:00Z',
    artistViewUrl: 'https://music.apple.com/us/artist/test/' + artistId,
    trackViewUrl: 'https://music.apple.com/us/album/test/' + collectionId + '?i=' + trackId,
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview1/example.m4a',
    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/test/100x100bb.jpg'
  };
  return { row, t };
}

const examples = [
  fixture('underrepresented_subgenre_expansion_v18_20260820', 256, 'Jude & Frank & Sandgino', 'Oxum',
    1093146050, 1765459506, 206400, 'Oxum - Single', 1765459505, 'House', '2024-09-27'),
  fixture('verified_track_expansion_v6', 261, 'Surgeon', 'THX-1139 (Level) [2014 Remaster]',
    1282770140, 1285341880, 348306, 'Rare Tracks 1995-1996 (2014 Remaster) - EP', 1285339378, 'Electronic', '2015-06-08'),
  fixture('electronic_artist_diversity_v24_20261105', 191, 'HALF OFFF, Half Queen & STATE OFFF',
    'BIG CHOON', 1865588842, 1866262449, 272635, 'BIG CHOON - Single', 1866262448, 'Electronic', '2026-02-13'),
  fixture('cosmic_crew_2026_playable_tracks', 4, 'Umber Vamber & Phagos Sonus', 'Dark Times',
    651774296, 1756686913, 426628, 'Paradigma: Galactic Darkness', 1756686900, 'Trance', '2024-07-11'),
  fixture('electronic_subgenre_expansion_v15_20260621', 1010, 'DJ Patife', 'Made In Bahia',
    199288794, 1170289745, 415280, 'Na Estrada', 1170289511, 'Worldwide', '2006-01-01'),
  fixture('verified_track_expansion_v5', 399, 'Curbi & Eleganto', 'Like That (feat. Janet Livv)',
    973161812, 1704775191, 174198, 'Like That (feat. Janet Livv) - Single', 1704775190, 'House', '2023-10-06'),
  fixture("verified_track_expansion_v5", 1136, "MC Kevin O Chris, MC Vitinho Avassalador & DJ CZ", "Biquini Cavadinho",
    1430297563, 1876985724, 112615, "Biquini Cavadinho - Single", 1876985722, "Latin", "2026-02-06"),
  fixture("verified_track_expansion_v5", 232, "Kai Tracid & Genlog", "Mockmoon (Peace, Love, XTC)",
    17503195, 1757602723, 368120, "Mockmoon (Peace, Love, XTC) - Single", 1757602719, "Techno", "2022-08-05"),
  fixture("verified_track_expansion_v10", 789, "Crypsis & Sasha F", "Get Hit (Alpha² Remix) [feat. Sasha F]",
    291840596, 1195184852, 179264, "Get Hit (Alpha² Remix) - Single", 1195184176, "Dance", "2016-08-05")
];
const find = (row, ...tracks) => selectReviewedCredit(buildCollaborationIndex(tracks), row);
for (const { row, t } of examples) {
  test('reviewed release and complete credits for ' + row.artist, () => {
    const result = find(row, t);
    assert.equal(result?.candidate, t);
    const binding = {
      id: String(t.trackId), artistId: String(t.artistId), artwork: t.artworkUrl100,
      recordingUrl: t.trackViewUrl, previewUrl: t.previewUrl, durationSeconds: t.trackTimeMillis / 1000,
      genre: t.primaryGenreName, proof: { artist: t.artistName, song: t.trackName,
        selection: result.selection, collaboration: result.evidence }
    };
    assert.equal(validateReviewedCredit(row, binding), true);
    for (const changed of [{ style: 'other' }, { song: row.song + ' (Edit)' },
      { album_title: 'Other album' }, { duration_sec: 30 }, { release_date: '2000-01-01' },
      { preview_url: 'other' }, { source: 'other' }, { recording_id: 'active:1' }]) {
      assert.equal(find({ ...row, ...changed }, t), null);
    }
    for (const changed of [{ artistId: 1 }, { trackId: 2 }, { collectionId: 3 },
      { primaryGenreName: 'Wrong genre' }, { trackTimeMillis: t.trackTimeMillis + 1 },
      { trackName: t.trackName + ' (Live)' }, { artistName: 'DJ ' + t.artistName },
      { releaseDate: '2020-01-01' }, { previewUrl: 'https://example.org/audio' }]) {
      assert.equal(find(row, { ...t, ...changed }), null);
    }
    assert.equal(find(row, t, { ...t, trackId: 987, trackViewUrl: t.trackViewUrl.replace(/i=\d+$/, 'i=987') }), null);
    assert.equal(find(row, t, { ...t, collectionName: 'Conflict' }), null);
    for (const change of [{ genre: 'Other' }, { id: '123' }, { artistId: '456' },
      { proof: { ...binding.proof, song: t.trackName + ' (Edit)' } },
      { proof: { ...binding.proof, collaboration: { ...result.evidence, csvLine: 0 } } }]) {
      assert.throws(() => validateReviewedCredit(row, { ...binding, ...change }));
    }
  });
}

test('a new artist spelling or unreviewed Bandcamp ID never extends the ledger', () => {
  const { row, t } = examples[2];
  assert.equal(find({ ...row, bandcamp_track_id: '12' }, t), null);
  assert.equal(find({ ...row, genre_evidence_url: 'https://example.org/album' }, t), null);
  const dj = examples[4];
  assert.equal(find({ ...dj.row, artist: 'DJ Patife' }, dj.t), null);
  assert.equal(find(dj.row, dj.t, { ...dj.t, artistName: 'Patife', trackId: 333 }), null);
});
