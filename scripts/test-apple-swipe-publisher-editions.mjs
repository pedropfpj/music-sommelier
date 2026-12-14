import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { norm } from './apple-swipe-credits.mjs';

const packs = new URL('../data/automatic-style-previews/', import.meta.url);
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = object => sha(JSON.stringify(object));
const hex = /^[a-f0-9]{64}$/;
const album = s => norm(s).replace(/ - (ep|single)$/, '').replace(/ \*back in stock!$/, '').replace(/ \(sg[a-z]* ?[0-9]+\)$/, '');

function verify({ row, proof }) {
  const { publisherMembership: link, providerMetadata: apple, previewCheck: audio, browserPlayback: play } = proof;
  assert.match(link.sourceFile, /^data\/[a-z0-9_-]+-depth-reviewed-20261208\.json$/);
  const input = readFileSync(new URL('../' + link.sourceFile, import.meta.url));
  assert.equal(sha(input), link.sourceFileSha256);
  const [, index] = /^records\[(\d+)\]$/.exec(link.recordLocator);
  const { row: prior, proof: publisher } = JSON.parse(input).records[index];
  assert.equal(digest(prior), link.originalRowCanonicalSha256);
  assert.equal(digest(publisher), link.originalProofCanonicalSha256);
  assert.equal(publisher.provider, 'bandcamp');
  assert.ok(publisher.requiredTags.includes('publisher_recording_genre_verified'));
  assert.equal(row.style, prior.style);
  assert.equal(row.genre_evidence_url, publisher.evidenceUrl);
  assert.equal(row.artist_genre, prior.artist_genre);
  assert.equal(norm(row.artist), norm(prior.artist));
  assert.equal(norm(row.song), norm(prior.song));
  assert.equal(row.artist, apple.fullArtist);
  assert.equal(row.song, apple.title);
  assert.equal(apple.collectionId, proof.appleCollectionId);
  assert.equal(apple.collectionTitle, proof.releaseTitle);
  const slug = apple.collectionTitle.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/-$/, '');
  const compilation = publisher.evidenceLabel === prior.label + ' · V/A - ' + apple.collectionTitle &&
    publisher.evidenceUrl.endsWith('/album/v-a-' + slug) && prior.release_date === row.release_date;
  const reviewedAlbum = link.labelReview;
  if (reviewedAlbum) {
    assert.equal(publisher.releaseTitle, 'Art Of Rage (SG1885)');
    assert.equal(apple.collectionTitle, 'The Art of Rage - EP');
    assert.equal(apple.collectionId, '1434077836');
    assert.equal(row.artist, 'Max Durante');
    assert.equal(reviewedAlbum.providerAlbumId, apple.collectionId);
    assert.equal(reviewedAlbum.copyright, '℗ 2018 Sonic Groove');
    assert.equal(prior.label, 'Sonic Groove');
    assert.match(reviewedAlbum.responseSha256, hex);
  }
  assert.ok(reviewedAlbum || compilation || album(publisher.releaseTitle) === album(apple.collectionTitle) || publisher.evidenceUrl.endsWith('/album/' + slug));
  assert.equal(Number(row.duration_sec), apple.durationSeconds);
  const delta = Math.abs(Math.round(apple.durationSeconds * 1000) - 1000 * Number(prior.duration_sec));
  assert.equal(delta, Math.round(link.appleDurationDeltaSeconds * 1000));
  assert.ok(delta <= 1000);
  assert.equal(proof.bpmExact, 0);
  assert.ok(!row.bpm && !row.bandcamp_track_id);
  assert.ok(row.source_tags.split(';').includes('independent_preview_edition'));
  assert.notEqual(prior.recording_id, row.recording_id);
  assert.equal(row.recording_id, 'apple_music:' + proof.appleTrackId);
  assert.equal(new URL(row.source_url).searchParams.get('i'), proof.appleTrackId);
  assert.equal(new URL(apple.url).hostname, 'itunes.apple.com');
  for (const h of [apple.sourceFileSha256, apple.responseBodySha256, audio.sha256, play.receiptSha256,
    play.approvedInputRecordSha256]) assert.match(h, hex);
  assert.equal(audio.decode.succeeded, true);
  assert.ok(audio.decode.durationSec > 3 && audio.decode.decodedBytes > 0 && audio.browserPlaybackVerified);
  assert.equal(row.preview_url, proof.previewUrl);
  assert.equal(row.preview_url, play.previewUrl);
  assert.equal(row.recording_id, play.recordingId);
  assert.ok(play.sourceBound && play.engine === 'WebKit' && play.minimumObservedSeconds >= 3);
  assert.equal(play.muted, false);
  assert.equal(play.extraPlayCalls, 0);
}

test('independent Apple previews keep the publisher style and require separate audio and metadata', () => {
  const entries = [];
  for (const file of readdirSync(packs).filter(f => f.endsWith('.json'))) {
    const pack = JSON.parse(readFileSync(new URL(file, packs)));
    for (const entry of pack.records) {
      if (!pack.provenance.additionalRecordingIds?.includes(entry.row.recording_id)) continue;
      assert.ok(entry.proof.publisherMembership?.oldBandcampAudioEvidenceNotTransferred);
      verify(entry);
      entries.push(entry);
    }
  }
  assert.ok(entries.length > 0);
  const { row, proof } = entries[0];
  for (const change of [{ artist: 'Other' }, { song: 'Other' }, { bpm: 133 }, { duration_sec: '23' },
    { recording_id: 'bandcamp:123' }, { preview_url: row.preview_url + '?other' }]) {
    assert.throws(() => verify({ row: { ...row, ...change }, proof }));
  }
  assert.throws(() => verify({ row, proof: { ...proof, browserPlayback: { ...proof.browserPlayback, muted: true } } }));
});
