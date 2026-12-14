import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseLine, buildCollaborationIndex } from './apple-swipe-credits.mjs';
import { compareSegments, comparePaddedSegments, selectPCM, validatePCM } from './apple-swipe-pcm.mjs';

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


test('the entire decoded preview must match at the same sample positions', () => {
  const wave = { format: '44100 s16 stereo', pcm: Int16Array.from({ length: 320000 }, (_, i) => 9000 * Math.sin(0.21 * i)) };
  const compare = pcm => compareSegments(wave, { ...wave, pcm });
  assert.ok(compare(wave.pcm.map(x => 2 * x)) >= 0.9999);
  assert.ok(compare(wave.pcm.map((_, i, a) => a[(i + 1) % a.length])) < 0.9999);
  for (let k = 0; k < 8; k++) {
    assert.equal(compare(wave.pcm.slice().fill(0, k * 40000, (k + 1) * 40000)), -1);
    assert.ok(compare(wave.pcm.map((x, i) => Math.floor(i / 40000) === k ? -x : x)) < 0.9999);
  }
  assert.equal(compare(wave.pcm.slice(1)), -1);
  assert.equal(compareSegments(wave, { ...wave, format: '48000 s16 stereo' }), -1);
});

test('a PCM comparison cannot resolve a credit, version, date, duration or identity conflict', () => {
  const one = { ...track, metadataSha256: '1'.repeat(64), collectionName: 'Compilation A' };
  const other = { ...track, trackId: 102, trackViewUrl: 'https://music.apple.com/us/album/test/100?i=102',
    previewUrl: track.previewUrl.replace('test.m4a', 'other.m4a'), metadataSha256: '2'.repeat(64),
    collectionName: 'Compilation B' };
  const check = { ...row, score: 0.99998, receipts: [one, other].map((t, i) => ({ url: t.previewUrl, samples: 500000,
    checkedAt: '2026-12-14T12:00:00Z', sha256: (i ? 'c' : 'd').repeat(64), pcmSha256: (i ? 'e' : 'f').repeat(64) })) };
  const select = (patch = {}, peer = {}, source = row) =>
    selectPCM(buildCollaborationIndex([one, { ...other, ...peer }]), source, { ...check, ...patch });
  const { selection, pcmReview } = select();
  const binding = { id: '101', artistId: '10', previewUrl: track.previewUrl, durationSeconds: track.trackTimeMillis / 1000,
    proof: { selection, pcmReview, audioSha256: check.receipts[0].sha256, metadataSha256: one.metadataSha256 } };
  validatePCM(binding);
  for (const patch of [{ score: 0.99989 }, { score: NaN }, { receipts: check.receipts.slice(1) }, { style: 'other' },
    { receipts: [check.receipts[0], { ...check.receipts[1], pcmSha256: 'bad' }] }]) assert.equal(select(patch), null);
  for (const peer of [{ releaseDate: '2011-01-09' }, { trackTimeMillis: one.trackTimeMillis + 1 },
    { trackExplicitness: 'explicit' }, { trackName: row.song + ' (Live)' }]) assert.equal(select({}, peer), null);
  assert.equal(select({}, {}, { ...row, recording_id: 'apple_music:102' }), null);
  for (const patch of [{ audioSha256: 'a'.repeat(64) }, { metadataSha256: '3'.repeat(64) },
    { pcmReview: { ...pcmReview, score: 0.8 } }, { pcmReview: { ...pcmReview, copies: pcmReview.copies.slice(1) } }]) {
    assert.throws(() => validatePCM({ ...binding, proof: { ...binding.proof, ...patch } }));
  }
});

test('only a single small stereo padding difference is allowed, with the same minimum throughout', () => {
  const format = 'feff020044ac000010b102000400100016001000030000000100000000001000800000aa00389b71';
  const pcm = new Int16Array(2639744);
  let state = 73;
  for (let i = 0; i < pcm.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    pcm[i] = state >>> 16;
  }
  const padded = new Int16Array(pcm.length + 6000);
  padded.set(pcm, 2472);
  const a = { pcm, format }, b = { format, pcm: padded };
  assert.deepEqual(comparePaddedSegments(a, b), { lag: 2472, size: pcm.length, score: 1 });
  assert.deepEqual(comparePaddedSegments(b, a), { lag: -2472, size: pcm.length, score: 1 });
  assert.equal(comparePaddedSegments(a, { ...b, format: 'different' }), null);
  assert.equal(comparePaddedSegments(a, { ...b, pcm: padded.subarray(0, 2300000) }), null);
  padded.fill(0, 2500000);
  assert.ok(comparePaddedSegments(a, b).score < 0.9999);
});
