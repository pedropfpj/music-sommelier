import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildCollaborationIndex } from './apple-swipe-credits.mjs';
import { selectSupplementalCredit, validateSupplementalCredit } from './apple-swipe-supplemental-credits.mjs';

function source(csv, number) {
  const lines = readFileSync(new URL('../data/' + csv + '.csv', import.meta.url), 'utf8').split(/\r?\n/);
  const parse = line => line.slice(1, -1).split('","').map(value => value.replace(/""/g, '"'));
  const fields = parse(lines[0]), cells = parse(lines[number - 1]);
  assert.equal(cells.length, fields.length);
  return Object.fromEntries(fields.map((key, i) => [key, cells[i]]));
}

const tristan = source('verified_track_expansion_v5', 124);
const congo = source('electronic_subgenre_expansion_v15_20260621', 959);
const marky = source('electronic_subgenre_expansion_v15_20260621', 1006);

function fixture(trackId, artistId, collectionId, fields) {
  return {
    kind: 'song', trackId, artistId, collectionId,
    artistViewUrl: 'https://music.apple.com/us/artist/test/' + artistId,
    trackViewUrl: 'https://music.apple.com/us/album/test/' + collectionId + '?i=' + trackId,
    artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/abc/100x100bb.jpg',
    previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview121/fixture.m4a',
    ...fields
  };
}

const joint = fixture(1332720696, 347950071, 1332720682, {
  artistName: 'Tristan & Raja Ram', trackName: 'Take a Trip', collectionName: 'Stash Bag, Vol. 6',
  trackTimeMillis: 396388, primaryGenreName: 'Trance', releaseDate: '2018-02-09T12:00:00Z'
});
const guest = fixture(1439162625, 168358608, 1439162622, {
  artistName: 'Benny Page & Sweetie Irie', trackName: 'Power (feat. Congo Natty)', collectionName: 'P.U.R.P.L.E',
  trackTimeMillis: 212190, primaryGenreName: 'Dance', releaseDate: '2018-11-02T12:00:00Z'
});
const group = fixture(1828540798, 1524038608, 1828540794, {
  artistName: 'Deekapz, Criolo, DJ Marky & Makoto', trackName: 'Onde Anda O Meu Amor', collectionName: 'Deekapz FM',
  trackTimeMillis: 265774, primaryGenreName: 'Dance', releaseDate: '2025-08-06T12:00:00Z'
});
const choose = (row, ...tracks) => selectSupplementalCredit(buildCollaborationIndex(tracks), row);

test('two original credits and a typed release distinguish the correct Tristan edition', () => {
  const other = {
    ...joint, trackId: 1523860742, collectionId: 1523860730, collectionName: 'The Tristan Collection',
    trackViewUrl: 'https://music.apple.com/us/album/test/1523860730?i=1523860742'
  };
  const pick = choose(tristan, other, joint);
  assert.equal(pick.candidate.trackId, joint.trackId);
  assert.equal(pick.evidence.secondCsvLine, 950);
  assert.equal(pick.evidence.coArtist, 'Raja Ram');
  assert.equal(pick.evidence.crossProviderEquivalence, false);
  assert.ok(!choose(tristan, other).candidate);
  for (const changes of [
    { artistName: 'Tristan & Raja Ramos' }, { artistName: 'Tristan' },
    { artistName: 'Tristan, Raja Ram & Third' }, { trackName: 'Take a Trip (Edit)' },
    { trackTimeMillis: 398101 }, { releaseDate: '2018-02-10' }, { primaryGenreName: 'Rock' }
  ]) assert.ok(!choose(tristan, { ...joint, ...changes }).candidate);
  for (const changes of [
    { preview_url: tristan.preview_url + 'x' }, { song: 'Take a Trip (Remix)' },
    { recording_id: 'bandcamp:123' }, { bandcamp_track_id: '123' }, { label: 'The Tristan Collection' }
  ]) assert.ok(!choose({ ...tristan, ...changes }, joint).candidate);
});

test('exact featured credit, full original album and genre are mandatory', () => {
  const picked = choose(congo, guest);
  assert.equal(picked.selection, 'legacy_joint_credit_exact_album');
  assert.equal(picked.evidence.fullCredit, 'Benny Page & Sweetie Irie feat. Congo Natty');
  assert.equal(picked.candidate.trackName, guest.trackName);
  assert.equal(picked.evidence.deltaMs, 190);
  for (const changes of [
    { trackName: 'Power (feat. Congo Natty Jr.)' }, { trackName: 'Power (feat. Congo Natty) [Mixed]' },
    { trackName: 'Power (Remix) (feat. Congo Natty)' }, { trackName: 'Power' },
    { artistName: 'Benny Page & Congo Natty' }, { collectionName: 'P.U.R.P.L.E (Bonus Track Version)' },
    { primaryGenreName: 'Pop Latino' }, { previewUrl: '' }, { artworkUrl100: '' },
    { trackViewUrl: guest.trackViewUrl + '&i=' + guest.trackId }, { artistId: 100 },
    { collectionId: 100 }, { trackId: 101 }
  ]) assert.ok(!choose(congo, { ...guest, ...changes }).candidate);
  const competing = { ...guest, trackId: 235, trackViewUrl: guest.trackViewUrl.replace(String(guest.trackId), '235') };
  assert.ok(!choose(congo, guest, competing).candidate);
  assert.ok(!choose(congo, guest, { ...guest, trackTimeMillis: 212100 }).candidate);
});

test('secondary credits must be complete names, not substrings', () => {
  assert.equal(choose(marky, group).candidate.trackId, group.trackId);
  for (const artistName of ['Deekapz & Marky', 'Deekapz & DJ Marky Jr.', 'Deekapz & DJ Marky & DJ Marky']) {
    assert.ok(!choose(marky, { ...group, artistName }).candidate);
  }
});

test('revalidation reconstructs the same evidence from the original CSV and binding', () => {
  for (const [row, t] of [[tristan, joint], [congo, guest], [marky, group]]) {
    const result = choose(row, t);
    const binding = {
      genre: t.primaryGenreName, id: String(t.trackId), artistId: String(t.artistId),
      recordingUrl: t.trackViewUrl, durationSeconds: t.trackTimeMillis / 1000,
      proof: { selection: result.selection, artist: t.artistName, song: t.trackName, collaboration: result.evidence }
    };
    assert.ok(validateSupplementalCredit(row, JSON.parse(JSON.stringify(binding))));
    for (const mutate of [
      p => p.proof.collaboration.csvLine++, p => p.proof.collaboration.fullCredit = row.artist,
      p => p.proof.collaboration.crossProviderEquivalence = true, p => p.durationSeconds += 3,
      p => p.proof.song += ' (Radio Edit)', p => p.proof.collaboration.appleAlbum += ' - EP'
    ]) {
      const copy = structuredClone(binding);
      mutate(copy);
      assert.throws(() => validateSupplementalCredit(row, copy));
    }
  }
});

test('a single retains every word and version marker of the original track', () => {
  const row = source('electronic_subgenre_expansion_v15_20260621', 29);
  const title = 'Metallic Spheres In Colour: Movement 1 - Excerpt';
  const single = fixture(1700311332, 77255, 1700311322, {
    artistName: 'The Orb & David Gilmour', trackName: title, collectionName: title + ' - Single',
    trackTimeMillis: 281333, primaryGenreName: 'Electronic', releaseDate: '2023-08-10T12:00:00Z',
    trackNumber: 1, trackCount: 1, discNumber: 1, discCount: 1
  });
  assert.equal(choose(row, single).evidence.product.type, 'Single');
  for (const changes of [
    { artistName: 'The Orb' }, { artistName: 'The Orbs & David Gilmour' },
    { trackCount: 2 }, { trackNumber: 2 }, { discCount: 2 }, { discNumber: 0 },
    { primaryGenreName: 'Rock' }, { collectionName: title + ' (Radio Edit) - Single' },
    { trackName: title.replace(' - Excerpt', '') }, { trackName: title + ' (feat. David Gilmour)' },
    { trackName: title + ' [Mixed]' }, { collectionName: title + ' - Album' }
  ]) assert.ok(!choose(row, { ...single, ...changes }).candidate);
});

test('an EP needs a single edition and must agree with the original album name', () => {
  const row = source('electronic_subgenre_expansion_v15_20260621', 338);
  const ep = fixture(6798743481, 375569761, 6798743480, {
    artistName: 'Swedish House Mafia & Knife Party', trackName: 'Antidote', collectionName: 'Antidote - EP',
    trackTimeMillis: 177250, primaryGenreName: 'Dance', releaseDate: '2011-12-16T12:00:00Z',
    trackCount: 5, trackNumber: 1, discCount: 1, discNumber: 1
  });
  const pick = choose(row, ep);
  assert.equal(pick.evidence.product.type, 'EP');
  const binding = {
    id: String(ep.trackId), artistId: String(ep.artistId), recordingUrl: ep.trackViewUrl,
    durationSeconds: ep.trackTimeMillis / 1000, genre: ep.primaryGenreName,
    proof: { selection: pick.selection, artist: ep.artistName, song: ep.trackName, collaboration: pick.evidence }
  };
  assert.ok(validateSupplementalCredit(row, binding));
  for (const changes of [
    { trackCount: 1 }, { trackNumber: 6 }, { trackNumber: 1.1 }, { trackCount: 9 },
    { collectionName: 'Antidote (Remixes) - EP' }, { trackName: 'Antidote (Original Mix)' },
    { trackTimeMillis: 180101 }, { artistName: 'Swedish House Mafia & Knife Party 2' }
  ]) assert.ok(!choose(row, { ...ep, ...changes }).candidate);
  const competing = { ...ep, collectionName: 'Compilation', trackId: 90, trackViewUrl: ep.trackViewUrl.replace('i=6798743481', 'i=90') };
  assert.ok(!choose(row, ep, competing).candidate);
  binding.proof.collaboration.product.discCount = 2;
  assert.throws(() => validateSupplementalCredit(row, binding));
});
