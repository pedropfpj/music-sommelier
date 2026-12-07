import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const root = new URL('../data/', import.meta.url);
const { safeTrack } = createRequire(import.meta.url)('../lib/api/_friends.js');
const load = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const newStyles = [
  'alternative_rock', 'indie_rock', 'psychedelic_rock', 'post_punk',
  'classic_rock', 'hard_rock', 'grunge', 'shoegaze'
];
const manifest = await load('runtime-catalog-v1/manifest.json');
const core = await load('runtime-catalog-v1/core.json');
const seen = new Map();
for (const style of ['rock', 'punk', 'new_wave', 'darkwave']) {
  const existing = await load(style.replaceAll('_', '-') + '-web-reviewed-recordings.json');
  for (const { row } of existing.records) seen.set(row.recording_id, style);
}
const totals = [];

for (const style of newStyles) {
  const payload = await load(style.replaceAll('_', '-') + '-web-reviewed-recordings.json');
  const shardPath = manifest.styles[style];
  assert.equal(payload.style, style);
  assert.equal(payload.version, 1);
  assert.ok(shardPath, `Missing generated style shard for ${style}`);
  const rows = await load('runtime-catalog-v1/' + shardPath);
  const proofs = new Map(payload.records.map(({ row, proof }) => [row.recording_id, proof]));
  const artists = new Set(rows.map(row => row.artist.normalize('NFKC').toLowerCase().trim()));
  assert.equal(rows.length, payload.records.length, `Each recorded proof must have one shipped ${style} entry`);
  assert.equal(rows.length, proofs.size, `Duplicate recording in ${style} evidence`);
  assert.equal(manifest.counts[style], rows.length);
  assert.ok(artists.size >= 8, `Fewer than eight distinct artists in ${style}`);
  assert.ok(core.every(row => row.style !== style), `${style} must load on demand instead of extending the initial core`);

  for (const row of rows) {
    const proof = proofs.get(row.recording_id);
    assert.ok(proof, `The published recording ${row.recording_id} lacks ${style} proof`);
    assert.equal(row.style, style);
    assert.equal(row.universe, 'rock_metal');
    assert.equal(proof.style, style);
    assert.equal(proof.artist, row.artist);
    assert.equal(proof.song, row.song);
    assert.equal(proof.recordingId, row.recording_id);
    assert.equal(proof.recordingUrl, row.source_url);
    assert.equal(proof.evidenceUrl, row.genre_evidence_url);
    assert.equal(proof.previewUrl, row.preview_url);
    assert.equal(proof.provider, 'apple_music');
    assert.match(proof.appleTrackId, /^\d+$/);
    assert.equal(row.recording_id, 'apple_music:' + proof.appleTrackId);

    const recording = new URL(row.source_url);
    const preview = new URL(row.preview_url);
    const evidence = new URL(row.genre_evidence_url);
    assert.equal(recording.origin, 'https://music.apple.com');
    assert.equal(recording.searchParams.get('i') || recording.pathname.split('/').at(-1), proof.appleTrackId);
    assert.equal(preview.origin, 'https://audio-ssl.itunes.apple.com');
    assert.match(preview.pathname, /^\/itunes-assets\/AudioPreview/);
    assert.equal(evidence.protocol, 'https:');
    assert.ok(Number.isFinite(Date.parse(proof.checkedAt)));
    const tags = new Set(row.source_tags.split(';'));
    for (const tag of ['recording_identity_verified', 'audio_browser_verified', 'bpm_unknown', 'vocals_unknown']) {
      assert.ok(tags.has(tag), `Expected ${tag} for ${row.recording_id}`);
    }
    assert.ok(proof.requiredTags.every(tag => tags.has(tag)));
    assert.ok(!row.bpm && !row.bpm_exact, `Unknown BPM became asserted for ${row.recording_id}`);
    const share = { artist:row.artist, title:row.song, style, catalogId:row.recording_id, url:row.source_url };
    assert.deepEqual(safeTrack(share), share, `Friends rejects the exact Rock card for ${row.recording_id}`);

    assert.ok(!seen.has(row.recording_id), `${row.recording_id} appears in both ${seen.get(row.recording_id)} and ${style}`);
    seen.set(row.recording_id, style);
  }
  totals.push(`${style} ${rows.length} tracks/${artists.size} artists`);
}

console.log(`Web rock catalog passed: ${totals.join(', ')}. Distinct Apple recording IDs, exact playable proof, no inferred BPM, shareable cards and on-demand shards.`);
