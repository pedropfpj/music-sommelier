import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseLine, buildCollaborationIndex } from './apple-swipe-credits.mjs';
import { matchRelease, selectEdition, validateEdition, selectIdenticalAudio, validateIdenticalAudio } from './apple-swipe-editions.mjs';

const lines = readFileSync(new URL('../data/verified_track_expansion_v5.csv', import.meta.url), 'utf8').split(/\r?\n/);
const fields = parseLine(lines[0]);
const values = parseLine(lines.find(s => s.startsWith('"minimal_deep_tech","East End Dubs","bRave"')));
const row = Object.fromEntries(fields.map((key, index) => [key, values[index]]));
const track = {
  kind: 'song', trackExplicitness: 'notExplicit', artistName: row.artist, trackName: row.song, trackId: 101, collectionId: 100, artistId: 10,
  trackTimeMillis: Number(row.duration_sec) * 1000, releaseDate: row.release_date + 'T12:00:00Z',
  collectionName: row.label + ' - EP', primaryGenreName: 'Dance',
  artistViewUrl: 'https://music.apple.com/us/artist/test/10',
  trackViewUrl: 'https://music.apple.com/us/album/test/100?i=101',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/test/100x100bb.jpg',
  previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview111/test.m4a'
};
const choose = (...tracks) => selectEdition(buildCollaborationIndex(tracks), row);

test('a dated original must match the exact release and original catalog reference', () => {
  const selected = choose(track);
  assert.equal(selected.candidate.trackId, 101);
  const proof = { artist: track.artistName, song: track.trackName, selection: selected.selection, edition: selected.edition };
  validateEdition(row, { proof });
  assert.throws(() => validateEdition(row, { proof: { ...proof, edition: { ...proof.edition, releaseDate: '2018-08-30' } } }));
  assert.equal(matchRelease({ ...row, preview_url: '' }, track), null);
  assert.equal(matchRelease({ ...row, bandcamp_track_id: '100' }, track), null);
  for (const changes of [
    { trackName: 'bRave (DJ Mix)' }, { artistName: 'East End' }, { collectionName: 'Brave Remix' },
    { releaseDate: '2019-08-31' }, { trackTimeMillis: track.trackTimeMillis + 2101 },
    { previewUrl: '' }, { trackViewUrl: track.trackViewUrl + '2' }
  ]) assert.equal(choose({ ...track, ...changes }), null);
});

test('ambiguous editions are rejected even when the durations match', () => {
  const other = { ...track, trackId: 102, trackViewUrl: 'https://music.apple.com/us/album/test/100?i=102' };
  assert.equal(choose(track, other), null);
  assert.equal(choose(track, { ...other, collectionName: 'Other' }).candidate.trackId, track.trackId);
});

test('a trailing guest credit is preserved without erasing version names', () => {
  const guest = { ...track, trackName: 'bRave (feat. Example)', collectionName: row.label + ' (feat. Example) - Single' };
  assert.equal(choose(guest).edition.guest, 'Example');
  assert.equal(choose({ ...guest, collectionName: row.label + ' (feat. Other) - Single' }), null);
  assert.equal(choose({ ...track, trackName: 'bRave (feat. Example Remix)' }), null);
  assert.equal(choose({ ...track, trackName: 'bRave (Edit) (feat. Example)' }), null);
});

test('an exact dated co-credit requires a full name, compatible style and identical release', () => {
  const cells = parseLine(lines.find(s => s.startsWith('"bass_house","Curbi","BRUH"')));
  const source = Object.fromEntries(fields.map((key, index) => [key, cells[index]]));
  const t = { ...track, artistName: 'Curbi & Mesto', trackName: source.song, releaseDate: source.release_date,
    trackTimeMillis: Number(source.duration_sec) * 1000, collectionName: 'BRUH - Single' };
  const select = change => selectEdition(buildCollaborationIndex([{ ...t, ...change }]), source);
  assert.equal(select({}).edition.fullCredit, t.artistName);
  for (const changes of [
    { artistName: 'Other Curbi & Mesto' }, { artistName: 'Curbi & Curbi' }, { primaryGenreName: 'Metal' },
    { collectionName: 'Other' }, { releaseDate: '2012-10-20' }, { trackName: 'BRUH (Live)' }
  ]) assert.equal(select(changes), null);
});

test('a spelling review is bound to one song ID, artist ID and collection', () => {
  const csv = readFileSync(new URL('../data/electronic_subgenre_expansion_v15_20260621.csv', import.meta.url), 'utf8').split(/\r?\n/);
  const cells = parseLine(csv.find(line => line.startsWith('"atmospheric_jungle","PFM","The Mystics"')));
  const source = Object.fromEntries(parseLine(csv[0]).map((name, i) => [name, cells[i]]));
  const t = { ...track, artistName: 'P.F.M.', artistId: 137165306, trackId: 595861938,
    collectionId: 595861771, trackName: source.song, trackTimeMillis: 455307,
    artistViewUrl: 'https://music.apple.com/us/artist/test/137165306',
    trackViewUrl: 'https://music.apple.com/us/album/test/595861771?i=595861938',
    collectionName: 'Producer 02', primaryGenreName: 'Electronic' };
  const select = change => selectEdition(buildCollaborationIndex([{ ...t, ...change }]), source);
  assert.equal(select({}).edition.fullCredit, t.artistName);
  assert.equal(select({ artistId: 10, artistViewUrl: track.artistViewUrl }), null);
  assert.equal(select({ trackId: 595861939, trackViewUrl: t.trackViewUrl.replace('1938', '1939') }), null);
  assert.equal(select({ collectionName: 'Originals' }), null);
});

test('different editions require identical bytes across every qualified preview', () => {
  const one = { ...track, metadataSha256: '1'.repeat(64), collectionName: 'Compilation A' };
  const other = { ...track, trackId: 102, trackViewUrl: 'https://music.apple.com/us/album/test/100?i=102',
    previewUrl: track.previewUrl.replace('test.m4a', 'second.m4a'), metadataSha256: '2'.repeat(64),
    collectionName: 'Compilation B' };
  const receipts = [one, other].map(t => ({ url: t.previewUrl, status: 200, bytes: 123456,
    checkedAt: '2026-12-14T12:00:00Z', sha256: 'f'.repeat(64) }));
  const select = (receipt = receipts[1], edition = other) =>
    selectIdenticalAudio(buildCollaborationIndex([one, edition]), row, [receipts[0], receipt]);
  const { copies, selection } = select();
  const binding = { id: '101', artistId: '10', previewUrl: track.previewUrl, durationSeconds: track.trackTimeMillis / 1000,
    proof: { copies, selection, audioSha256: receipts[0].sha256, metadataSha256: one.metadataSha256 } };
  validateIdenticalAudio(binding);
  for (const change of [{ status: 404 }, { bytes: 123457 }, { url: '' }, { sha256: 'd'.repeat(64) }]) {
    assert.equal(select({ ...receipts[1], ...change }), null);
  }
  assert.equal(select(receipts[1], { ...other, trackExplicitness: 'explicit' }), null);
  assert.equal(select(receipts[1], { ...other, releaseDate: '2018-02-02' }), null);
  assert.equal(select(receipts[1], { ...other, trackTimeMillis: track.trackTimeMillis + 201 }), null);
  assert.throws(() => validateIdenticalAudio({ ...binding, proof: { ...binding.proof, audioSha256: 'c'.repeat(64) } }));
});
