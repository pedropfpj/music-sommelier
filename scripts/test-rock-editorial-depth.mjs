// Verify the provenance and recorded muted-media receipts of the Rock expansion.
// Offline. Run from the project root after building the web catalog.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const read = file => JSON.parse(readFileSync(join('data', file), 'utf8'));
const styles = [
  'rock', 'alternative_rock', 'classic_rock', 'grunge', 'hard_rock',
  'indie_rock', 'post_punk', 'psychedelic_rock', 'shoegaze'
];
const manifest = read('runtime-catalog-v1/manifest.json');
const marker = 'rock_editorial_20261218';
const artistIds = new Set(), previews = new Set(), audioHashes = new Set();
const sha256 = /^[a-f0-9]{64}$/;
const norm = value => value.normalize('NFKC').trim().toLowerCase();
const newNames = new Set();
for (const style of styles) {
  const payload = read(style.replaceAll('_', '-') + '-web-reviewed-recordings.json');
  const rows = read('runtime-catalog-v1/' + manifest.styles[style]);
  const byId = new Map(rows.map(row => [row.recording_id, row]));
  assert.ok(new Set(rows.filter(r => r.preview_url).map(r => norm(r.artist))).size >= 22, style);
  let added = 0;
  for (const { row, proof } of payload.records) {
    if (!row.source_tags.split(';').includes(marker)) continue;
    const live = byId.get(row.recording_id);
    assert.ok(live, row.recording_id);
    for (const key of ['artist', 'song', 'style', 'source_url', 'genre_evidence_url', 'preview_url', 'cover_art_url']) {
      assert.equal(live[key], row[key], row.recording_id + ' / ' + key);
    }
    assert.equal(proof.provider, 'apple_music');
    assert.equal(row.recording_id, 'apple_music:' + proof.appleTrackId);
    assert.equal(new URL(row.source_url).searchParams.get('i'), proof.appleTrackId);
    assert.equal(proof.evidenceUrl, row.genre_evidence_url);
    assert.match(proof.evidenceUrl, /^https:\/\/music\.apple\.com\/us\/playlist\/[^/]+\/pl\.[a-f0-9]+$/);
    const song = new URL(proof.playlist.url);
    assert.equal(song.origin, 'https://music.apple.com');
    assert.equal(song.pathname.split('/').at(-1), proof.appleTrackId);
    assert.ok(proof.playlist.position > 0 && Number.isInteger(proof.playlist.position));
    assert.ok(Date.parse(proof.playlist.observedAt) <= Date.parse(proof.checkedAt));
    for (const hash of [proof.metadataSha256, proof.playlist.sha256, proof.coverCheck.sha256, proof.previewCheck.sha256]) {
      assert.match(hash, sha256);
    }
    assert.equal(row.cover_art_url, proof.coverCheck.url);
    assert.ok(Math.min(proof.coverCheck.width, proof.coverCheck.height) >= 230);
    assert.equal(proof.coverCheck.httpStatus, 200);
    assert.equal(proof.previewCheck.httpStatus, 200);
    assert.equal(row.preview_url, proof.previewUrl);
    assert.equal(proof.browserPlayback.engine, 'WebKit');
    assert.equal(proof.browserPlayback.muted, true);
    assert.ok(proof.browserPlayback.seconds >= 3 && proof.previewCheck.durationSec >= 10 && proof.previewCheck.pcmBytes >= 88000);
    assert.match(proof.appleArtistId, /^[1-9]\d*$/);
    for (const [set, value] of [[artistIds, proof.appleArtistId], [newNames, norm(row.artist)], [audioHashes, proof.previewCheck.sha256], [previews, row.preview_url]]) {
      assert.ok(!set.has(value), 'Duplicate Rock entry ' + row.recording_id);
      set.add(value);
    }
    added++;
  }
  assert.ok(added > 0, style + ' has lost its editorial recordings');
}
console.log('Web Rock editorial evidence verified for ' + artistIds.size + ' artists in ' + styles.length + ' styles.');
