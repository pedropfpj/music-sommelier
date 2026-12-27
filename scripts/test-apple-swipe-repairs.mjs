import assert from 'node:assert/strict';
import { reviews, matchesRecording } from './recording-style-reviews.mjs';
import { assertStyleCatalogContract } from './style-catalog-contract.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { sameCreditOnOtherAlbum } from './apple-swipe-credits.mjs';
import { verifiedTitleBpm } from './build-runtime-catalog.mjs';
import { validateAppleBinding, verifiedAppleBinding } from './materialize-apple-swipe-repairs.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

test('only import tempo printed on both titles when no previous BPM exists', () => {
  const song = 'Future Kids (148 Bpm)';
  const check = (title, proof = title, bpm) => verifiedTitleBpm({ song: title, bpm }, { proof: { song: proof } });
  assert.equal(check(song), '148');
  assert.equal(check(song, song, '149'), '');
  assert.equal(check(song, 'Future Kids'), '');
  for (const title of ['148', 'Future Kids', 'Future Kids (148)', 'Future Kids (401 BPM)', '140 BPM (148 BPM)']) {
    assert.equal(check(title), '');
  }
});

const text = name => readFileSync(new URL('../data/' + name, import.meta.url), 'utf8');
const catalog = name => JSON.parse(text('runtime-catalog-v1/' + name));
const bindings = text('web-apple-swipe-repairs-v1.jsonl').trim().split('\n').map(line => JSON.parse(line));
const row = { style: 'house', artist: 'The Artist', song: 'Track (Original)', duration_sec: '240' };
const url = 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview121/test.m4a';
const candidate = { kind: 'song', trackId: 12, artistId: 34, trackTimeMillis: 239500,
  artistName: row.artist, trackName: row.song, trackViewUrl: 'https://music.apple.com/us/song/track/12',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/abc/100x100bb.jpg',
  previewUrl: url, metadataSha256: 'a'.repeat(64), primaryGenreName: 'Dance' };
const match = selectRecoveryCandidate(row, [candidate]);
test('a compilation can only corroborate an unchanged recording credit and exact duration', () => {
  const track = { ...candidate, trackName: 'Track (feat. Guest)', collectionId: 22,
    artistViewUrl: 'https://music.apple.com/us/artist/artist/34', collectionName: 'Original EP' };
  const other = { ...track, trackId: 13, collectionId: 23, collectionName: 'Compilation',
    trackViewUrl: 'https://music.apple.com/us/album/track/23?i=13' };
  assert.ok(sameCreditOnOtherAlbum(track, other));
  for (const change of [{ artistId: 33 }, { trackName: 'Track (feat. Someone)' },
    { trackTimeMillis: 239501 }, { collectionName: 'Original EP' }, { previewUrl: '' }]) {
    assert.equal(sameCreditOnOtherAlbum(track, { ...other, ...change }), false);
  }
});

function receipt() {
  const recordingId = 'apple_music:12';
  return {
    passed: true, recordingId, artistExternalId: '34', appleTrackId: '12', artist: row.artist,
    title: row.song, candidateUrl: url, recordingUrl: candidate.trackViewUrl,
    http: { status: 'available_http_decoded', httpStatus: 200, finalUrl: url, sha256: 'b'.repeat(64),
      decode: { succeeded: true, decodedBytes: 5000000, durationSec: 30 } },
    browser: { status: 'played', minimumObservedSeconds: 3.1, finishedAt: '2026-12-14T14:00:00Z',
      final: { recordingId, source: url, owned: url, declared: url, error: null, paused: false, muted: false, volume: 0.01,
        audit: { clicks: [{ isTrusted: true }], playResolved: true }, time: 3.1, playedSeconds: 3.1 } }
  };
}
test('the audio receipt must belong to this exact provider recording and advance in WebKit', () => {
  const result = verifiedAppleBinding(row, match, receipt());
  assert.equal(result.id, '12');
  for (const change of [
    r => delete r.http.decode.decodedBytes, r => delete r.browser.final.paused, r => delete r.browser.final.muted,
    r => r.http.decode.succeeded = false, r => r.browser.final.owned += 'x',
    r => r.browser.final.playedSeconds = 0.1, r => r.browser.final.paused = true,
    r => r.browser.final.muted = true, r => r.browser.final.recordingId = 'apple_music:13',
    r => r.browser.final.audit.clicks = [], r => r.browser.final.audit.playResolved = false,
    r => r.http.finalUrl = 'https://example.com/file', r => r.artistExternalId = '987',
    r => r.title = 'Track (Remix)', r => r.passed = false
  ]) {
    const changed = receipt();
    change(changed);
    assert.equal(verifiedAppleBinding(row, match, changed), null);
  }
  for (const change of [
    { durationSeconds: 181 }, { id: '55' }, { previewUrl: url.replace('test', 'other') },
    { artwork: 'https://other.example.com/a.jpg' }, { song: 'Track' },
    { proof: { ...result.proof, playedMs: 2900 } }
  ]) assert.throws(() => validateAppleBinding(row, { ...result, ...change }));
  assert.throws(() => validateAppleBinding({ ...row, recording_id: 'bandcamp:45' }, result));
});
test('an unbound Apple preview can only be refreshed for its original recording', () => {
  const source_url = 'https://music.apple.com/us/album/track/10?i=12';
  const existing = { ...row, source_url, preview_url: url.replace('test', 'earlier') };
  const original = { selection: 'original_apple_recording', candidate: { ...candidate, trackViewUrl: source_url } };
  const evidence = { ...receipt(), recordingUrl: source_url };
  const binding = verifiedAppleBinding(existing, original, evidence);
  const legacy = { ...existing, preview_url: url.replace('AudioPreview121/test', 'Music/f6/2e/ee/mzm.example.aac.p') };
  assert.equal(verifiedAppleBinding(legacy, original, evidence).previewUrl, url);
  assert.throws(() => verifiedAppleBinding({ ...legacy, preview_url: legacy.preview_url.replace('/f6/', '/bad/') }, original, evidence));
  assert.equal(binding.previewUrl, url);
  assert.equal(binding.id, '12');
  for (const changes of [
    { source_url: source_url.replace('i=12', 'i=22') }, { source_url: '' },
    { preview_url: url }, { recording_id: 'apple_music:12' }, { duration_sec: '180' }
  ]) assert.throws(() => validateAppleBinding({ ...existing, ...changes }, binding));
  assert.throws(() => verifiedAppleBinding(existing, { ...original, selection: 'single_exact_provider_match' }, evidence));
  const other = source_url.replace('i=12', 'i=22');
  assert.throws(() => verifiedAppleBinding({ ...existing, source_url: other },
    { ...original, candidate: { ...original.candidate, trackViewUrl: other } }, { ...evidence, recordingUrl: other }));
});

test('all published bindings have verified provider URLs and preserve the bundled catalog', () => {
  const manifest = catalog('manifest.json');
  assertStyleCatalogContract(Object.keys(manifest.styles));
  // The artist expansion adds new titles as well as editions of existing ones.
  const original = new Set(), expanded = new Set();
  const newStyles = new Set(readdirSync(new URL('../data/', import.meta.url))
    .filter(file => file.endsWith('-genre-reviewed-20261217.json')).map(file => JSON.parse(text(file)).style));
  assert.equal(newStyles.size, 12);
  const rapStyles = new Set(['trap_brasileiro','trap_rap']);
  const rapIds = new Set(), indieIds = new Set();
  const prior = new Set();
  const packs = readdirSync(new URL('../data/automatic-style-previews/', import.meta.url))
    .filter(file => file.endsWith('.json')).map(file => 'automatic-style-previews/' + file);
  const added = new Set([...packs, 'batida-reviewed-recordings.json']
    .flatMap(file => JSON.parse(text(file)).varietyCheck?.addedIds || []));
  const previousCatalog = new Set(), releaseIds = new Set(), depthIds = new Set();
  const newDepth = new Set(packs.flatMap(file => JSON.parse(text(file)).records
    .filter(({proof}) => proof.requiredTags.includes('automatic_variety_20261217'))
    .map(({row}) => row.recording_id)));
  const token = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const key = t => JSON.stringify([t.style, t.artist, t.song]);
  const byKey = new Map(bindings.map(r => [key(r), r]));
  assert.equal(byKey.size, bindings.length);
  const audio = new Map();
  for (const file of Object.values(manifest.styles)) {
    for (const track of catalog(file)) {
      const title = token(track.artist) + '::' + token(track.song);
      expanded.add(title);
      const tags = track.source_tags?.split(';') || [];
      if (tags.includes('artist_expansion_20261227') ||
          ['indie_brasileiro','rock_brasileiro','lofi_beats','indie_folk',
           'amapiano','bachata','indie_pop','cumbia','death_metal','black_metal','kpop'].includes(track.style)) {
        assert.ok(tags.includes('provider_headers_checked') && tags.includes('editorial_membership_verified'));
        assert.ok(track.recording_id && !indieIds.has(track.recording_id));
        indieIds.add(track.recording_id);
        continue;
      }
      if (rapStyles.has(track.style)) {
        assert.equal(track.universe, 'hip_hop_rap');
        assert.ok(tags.includes('editorial_membership_verified') && tags.includes('provider_preview_verified'));
        assert.ok(track.recording_id && !rapIds.has(track.recording_id), track.recording_id);
        rapIds.add(track.recording_id);
        continue;
      }
      if (tags.includes('automatic_variety_20261218c') ||
          tags.includes('automatic_variety_20261218b') || tags.includes('rock_editorial_20261218b')) {
        assert.ok(!tags.includes('apple_swipe_audio_verified'));
        assert.ok(track.recording_id && !depthIds.has(track.recording_id), track.recording_id);
        depthIds.add(track.recording_id);
        continue;
      }
      if (tags.includes('automatic_variety_20261218') || tags.includes('rock_editorial_20261218')) {
        assert.ok(!tags.includes('apple_swipe_audio_verified'));
        assert.ok(track.recording_id && !releaseIds.has(track.recording_id), track.recording_id);
        releaseIds.add(track.recording_id);
        continue;
      }
      previousCatalog.add(title);
      if (!newStyles.has(track.style) && !newDepth.has(track.recording_id)) {
        prior.add(title);
        if (!added.has(track.recording_id)) original.add(title);
      }
      if (!track.source_tags?.split(';').includes('apple_swipe_audio_verified')) continue;
      // The verified audio stays bound to its original edition after a style correction.
      const placement = reviews.find(r => r.to === track.style && matchesRecording(track, r));
      const originalKey = key(placement ? { ...track, style: placement.from } : track);
      const binding = byKey.get(originalKey);
      assert.ok(binding, 'unbound audio in ' + file);
      assert.ok(binding.proof.playedMs >= 3000 && binding.proof.pcmMs >= 3000);
      if (binding.proof.collaboration) assert.equal(track.recording_credit, binding.proof.collaboration.fullCredit);
      if (binding.proof.edition?.fullCredit) assert.equal(track.recording_credit, binding.proof.edition.fullCredit);
      if (binding.proof.edition?.guest) assert.equal(track.recording_credit, track.artist + ' feat. ' + binding.proof.edition.guest);
      assert.equal(track.recording_id, 'apple_music:' + binding.id);
      assert.equal(track.source_url, binding.recordingUrl);
      assert.equal(track.preview_url, binding.previewUrl);
      assert.equal(track.deezer_track_id, undefined);
      assert.equal(track.cover_art_url, binding.artwork.replace(/\/100x100bb\.jpg$/, '/600x600bb.jpg'));
      assert.equal(track.album_keywords, binding.genre);
      if (track.source_tags.split(';').includes('explicit_title_bpm')) {
        assert.ok(track.bpm && track.bpm === verifiedTitleBpm({ song: track.song }, binding));
      }
      const previous = audio.get(binding.id);
      if (previous) assert.equal(previous, binding.proof.audioSha256);
      audio.set(binding.id, binding.proof.audioSha256);
      byKey.delete(originalKey);
    }
  }
  assert.equal(byKey.size, 0);
  assert.equal(original.size, 12116);
  assert.equal(prior.size, 12995);
  assert.equal(previousCatalog.size, 14242);
  assert.equal(releaseIds.size, 1587);
  assert.equal(depthIds.size, 3642 + 774);
  for (const id of depthIds) assert.ok(!releaseIds.has(id), id);
  assert.equal(rapIds.size, 144);
  for (const id of rapIds) assert.ok(!releaseIds.has(id) && !depthIds.has(id), id);
  assert.ok(indieIds.size >= 11 * 48);
  for (const id of indieIds) assert.ok(!rapIds.has(id) && !releaseIds.has(id) && !depthIds.has(id), id);
  assert.equal(expanded.size, previousCatalog.size + releaseIds.size + depthIds.size + rapIds.size + indieIds.size);
  assert.equal(manifest.catalogSummary.titleCount, expanded.size);
});
