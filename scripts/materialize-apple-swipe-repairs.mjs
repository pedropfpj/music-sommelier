import { verifiedHistoricalAudio } from './apple-swipe-historical-assets.mjs';

// Bind only already verified Apple editions to existing catalog tracks.
// Input is a local metadata cache and playback receipts. Never fetch or store audio.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCollaborationIndex, restoredTitle, selectRestoredTitle, extendedCredit, legacyEvidence, norm as normalize, selectCollaborationCandidate } from './apple-swipe-credits.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';
import { selectSupplementalCredit, validateSupplementalCredit } from './apple-swipe-supplemental-credits.mjs';
import { selectEdition, validateEdition, selectIdenticalAudio, validateIdenticalAudio } from './apple-swipe-editions.mjs';

import { selectReviewedCredit, validateReviewedCredit } from './apple-swipe-reviewed-credits.mjs';
import { selectSpecificRelease, validateSpecificRelease } from './apple-swipe-specific-release.mjs';
import { selectPCM, validatePCM } from './apple-swipe-pcm.mjs';

const sha = input => createHash('sha256').update(input).digest('hex');

const titleKey = (artist, song) => normalize(artist) + '::' + normalize(song);
const key = row => [row.style, row.artist, row.song].join('::');
const digest = /^[a-f0-9]{64}$/;
const selections = new Set(['single_exact_provider_match', 'identical_provider_preview_asset_across_editions',
  'exact_known_release_name_and_duration']);

// Observed artist homonyms and conflicting secondary credits. Withhold the
// individual editions for manual review rather than blocking a whole genre.
const withheldEditions = new Set([
  '1804591037', '1804591039', '1804591415', // DEUX (K-pop)
  '1658767508', // Trold (metal)
  '1721718997', '1741104680', // Tristan (pop)
  '1296731195', '6770656584', '6770642612', // ambiguous biosphere / Kuba
  '1877672219', '6769052856', // trance editions in Detroit techno
  '1383985537' // unconfirmed House / Piano House
]);

function withheld(row, id) {
  return withheldEditions.has(id) ||
    (row.style === 'chicago_house' && id === '964005429'); // Future House version
}

export function validateAppleBinding(row, binding) {
  const { id, artistId, recordingUrl, previewUrl, artwork, durationSeconds, proof } = binding;
  assert.ok(row && key(row) === key(binding) && row.duration_sec > 0, 'Missing existing track');
  assert.ok(!row.recording_id, 'Preserve existing recording identity');
  // Some early imports have an Apple URL but no binding for automatic playback.
  // Only the original Apple edition may refresh its own CDN address.
  if (proof.selection === 'original_apple_recording') {
    // The oldest imported links used the Music/xx/xx/xx/ path. A replacement
    // must still be a verified AudioPreview URL for the same recording below.
    assert.match(row.preview_url || '', /^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/(?:AudioPreview\d+\/[A-Za-z0-9_./-]+|Music\/(?:[0-9a-f]{2}\/){3}mzm\.[a-z0-9]+\.aac\.p)\.m4a$/);
    assert.equal(proof.originalPreviewSha256, sha(row.preview_url));
    assert.equal(row.source_url, recordingUrl);
    const source = new URL(recordingUrl);
    assert.equal(source.origin, 'https://music.apple.com');
    assert.equal(source.searchParams.get('i'), id);
    assert.ok(!proof.collaboration && !proof.edition && !proof.pcmReview && !proof.copies);
  } else {
    assert.ok(!proof.originalPreviewSha256 && !/^https:\/\/audio-ssl\./.test(row.preview_url || ''), 'Preserve existing audio');
  }
  assert.ok(!binding.creditedArtist && !binding.creditedSong && !binding.reviewedExactEdition && binding.bpm === undefined);
  assert.ok(binding.provider === 'apple_music' && /^[1-9]\d*$/.test(id) && /^[1-9]\d*$/.test(artistId));
  assert.ok(!withheld(row, id), 'Unconfirmed recording or artist');
  const extra = proof.collaboration;
  const reviewed = proof.selection === 'reviewed_complete_credit';
  const specific = proof.selection === 'reviewed_specific_release';
  const joint = reviewed || specific || proof.selection === 'legacy_joint_credit_exact_album';
  const edition = proof.selection === 'verified_catalog_release';
  if (edition) {
    assert.ok(!extra);
    validateEdition(row, binding);
  } else if (specific) {
    validateSpecificRelease(row, binding);
  } else if (reviewed) {
    validateReviewedCredit(row, binding);
  } else if (joint) {
    validateSupplementalCredit(row, binding);
  } else if (extra) {
    const ref = legacyEvidence(row);
    assert.ok(ref && extra.source === row.source && extra.csv === ref.csv && extra.csvLine === ref.csvLine);
    assert.ok(extra.primaryArtist === row.artist && extendedCredit(proof.artist, normalize(row.artist)));
    assert.equal(extra.fullCredit, proof.artist);
    assert.equal(extra.artistId, artistId);
    assert.equal(extra.crossProviderEquivalence, false);
    if (proof.selection === 'legacy_full_credit_exact_album') {
      assert.ok(ref.album && normalize(ref.album) === normalize(extra.appleAlbum));
    } else {
      const witness = extra.soloWitness;
      assert.equal(proof.selection, 'legacy_full_credit_confirmed_solo_id');
      assert.ok(!ref.album && witness && witness.artistId === artistId && normalize(witness.artist) === normalize(row.artist));
      assert.ok(witness.trackId !== id && normalize(witness.title) !== normalize(row.song) && digest.test(witness.metadataSha256));
    }
  }
  if (proof.pcmReview) validatePCM(binding);
  if (proof.copies) validateIdenticalAudio(binding);
  const fullTitle = proof.selection === 'legacy_full_title_exact_album';
  if (fullTitle) assert.ok(!extra && restoredTitle(row, proof.song), 'Invalid expanded credit');
  const validationRow = {
    ...row,
    ...((extra || edition) && { artist: proof.artist }),
    ...((fullTitle || joint || edition) && { song: proof.song })
  };
  const result = selectRecoveryCandidate(validationRow, [{
    kind: 'song', trackId: id, trackViewUrl: recordingUrl, previewUrl, artworkUrl100: artwork,
    artistName: proof.artist, trackName: proof.song, trackTimeMillis: durationSeconds * 1000
  }]);
  assert.ok(result.candidate && (extra || fullTitle || edition || proof.copies || proof.pcmReview ||
    proof.selection === 'original_apple_recording' || selections.has(proof.selection)), 'Unbound edition or changed artist/title/duration');
  if (fullTitle || proof.selection === 'exact_known_release_name_and_duration') {
    assert.ok(proof.album && proof.album === legacyEvidence(row)?.album && normalize(proof.album) === normalize(proof.collection), 'Unbound release');
  }
  assert.ok(/^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/AudioPreview\d+\/[A-Za-z0-9._/-]+\.m4a$/.test(previewUrl) ||
    verifiedHistoricalAudio(id, previewUrl, proof.audioSha256));
  assert.ok([proof.audioSha256, proof.metadataSha256].every(h => digest.test(h)));
  assert.ok(proof.pcmMs >= 3000 && proof.playedMs >= 3000 && Number.isFinite(Date.parse(proof.checkedAt)));
  assert.equal(proof.bindingSha256, sha(JSON.stringify({ ...binding, proof: { ...proof, bindingSha256: undefined } })),
    'The verified binding changed. Recheck metadata and playback.');
}

export function verifiedAppleBinding(row, result, receipt, album) {
  const track = result.candidate;
  if (!track || receipt?.passed !== true) return null;
  const { http, browser } = receipt;
  const final = browser?.final;
  const id = String(track.trackId), recordingId = 'apple_music:' + id;
  if (withheld(row, id)) return null;
  const previewUrl = track.previewUrl;
  if (receipt.recordingId !== recordingId || receipt.appleTrackId !== id ||
      String(receipt.artistExternalId) !== String(track.artistId) ||
      receipt.recordingUrl !== track.trackViewUrl ||
      titleKey(receipt.artist, receipt.title) !== titleKey(track.artistName, track.trackName) ||
      http?.status !== 'available_http_decoded' || http.httpStatus !== 200 || http.decode?.succeeded !== true ||
      !Number.isSafeInteger(http.decode.decodedBytes) || http.decode.decodedBytes <= 0 || browser?.status !== 'played' ||
      final?.recordingId !== recordingId || !final.audit?.clicks?.some(click => click.isTrusted === true) ||
      final.audit.playResolved !== true || final.error !== null || final.paused !== false || final.muted !== false || !(final.volume > 0) ||
      ![receipt.candidateUrl, http.finalUrl, final.owned, final.source, final.declared].every(url => url === previewUrl) ||
      !(Math.min(browser.minimumObservedSeconds, final.time, final.playedSeconds) >= 3)) return null;
  const binding = {
    style: row.style, artist: row.artist, song: row.song, provider: 'apple_music', id,
    artistId: String(track.artistId), recordingUrl: track.trackViewUrl, previewUrl,
    durationSeconds: track.trackTimeMillis / 1000, artwork: track.artworkUrl100, genre: track.primaryGenreName,
    proof: {
      artist: track.artistName, song: track.trackName, selection: result.selection,
      ...(result.selection === 'original_apple_recording' && { originalPreviewSha256: sha(row.preview_url) }),
      ...(result.evidence && { collaboration: result.evidence }),
      ...(result.edition && { edition: result.edition }),
      ...(result.pcmReview && { pcmReview: result.pcmReview }),
      ...(result.copies && { copies: result.copies }),
      ...(['exact_known_release_name_and_duration', 'legacy_full_title_exact_album'].includes(result.selection) ? { album, collection: track.collectionName } : {}),
      metadataSha256: track.metadataSha256, audioSha256: http.sha256,
      pcmMs: Math.floor(http.decode.durationSec * 1000), playedMs: Math.floor(browser.minimumObservedSeconds * 1000),
      checkedAt: browser.finishedAt
    }
  };
  binding.proof.bindingSha256 = sha(JSON.stringify(binding));
  validateAppleBinding(row, binding);
  return binding;
}

function materialize(dir, destination, allowList, duplicateProof) {
  const read = file => JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
  const lines = file => readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  const allowed = allowList && new Map(lines(allowList).map(row => [key(row), row.previewUrl]));
  const rows = read('targets.json');
  const groups = duplicateProof ? JSON.parse(readFileSync(duplicateProof, 'utf8')).proof : [];
  const filesHere = readdirSync(dir);
  const pcm = new Map(['pcm.ndjson', 'aligned.ndjson'].filter(f => filesHere.includes(f))
    .flatMap(lines).filter(r => r.same).map(r => [key(r), r]));
  const duplicateAudio = new Map(groups.map(group => [key(group), group.receipts]));
  const all = [];
  const receipts = new Map(lines(path.join(dir, 'browser/results.ndjson')).filter(r => r.passed)
    .map(r => [r.recordingId, r]));
  const index = new Map(rows.map(r => [titleKey(r.artist, r.song), []]));
  const files = readdirSync(path.join(dir, 'itunes')).filter(f => f.endsWith('.json')).sort();
  for (const file of files) {
    const response = read(path.join('itunes', file));
    const u = new URL(response.url);
    assert.ok(response.status === 200 && u.origin === 'https://itunes.apple.com' &&
      ['/lookup', '/search'].includes(u.pathname) && sha(response.url) + '.json' === file);
    for (const track of response.results) {
      if (track.kind !== 'song') continue;
      track.metadataSha256 = response.sha256;
      all.push(track);
      index.get(titleKey(track.artistName, track.trackName))?.push(track);
    }
  }
  const collaborations = buildCollaborationIndex(all);
  const existing = lines(path.join(dir, 'deck/ready.jsonl'));
  const seen = new Set(existing.flatMap(r => [r.style + '|' + r.recordingId, r.style + '|' + r.previewUrl]));
  // A recording already established in another style can only carry a
  // compatible tempo here. Keep the old playback path on conflicting rows.
  const tempos = new Map();
  for (const { recordingId, bpm } of existing) {
    if (!(Number(bpm) > 0)) continue;
    if (!tempos.has(recordingId)) tempos.set(recordingId, []);
    tempos.get(recordingId).push(Number(bpm));
  }
  const records = [];
  for (const row of rows) {
    // These legacy artist-level imports lack recording-specific evidence for Schranz.
    if (row.style === 'schranz' && ['Drexciya', 'Front 242', 'Helena Hauff', 'Phase Fatale'].includes(row.artist)) continue;
    const album = legacyEvidence(row)?.album;
    let match = selectRecoveryCandidate({ ...row, album_title: album }, index.get(titleKey(row.artist, row.song)));
    if (!match.candidate) match = selectCollaborationCandidate(collaborations, row, album);
    if (!match.candidate && album) match = selectRestoredTitle(collaborations, row);
    if (!match.candidate) match = selectEdition(collaborations, row) ?? selectSupplementalCredit(collaborations, row);
    if (!match.candidate && duplicateAudio.has(key(row))) {
      match = selectIdenticalAudio(collaborations, row, duplicateAudio.get(key(row))) || match;
    }
    if (!match.candidate) match = selectReviewedCredit(collaborations, row) || match;
    if (!match.candidate && pcm.has(key(row))) match = selectPCM(collaborations, row, pcm.get(key(row))) || match;
    if (!match.candidate) match = selectSpecificRelease(collaborations, row) || match;
    if (!match.candidate) continue;
    const receipt = receipts.get('apple_music:' + match.candidate.trackId);
    const binding = verifiedAppleBinding(row, match, receipt, album);
    if (!binding || (allowed && allowed.get(key(row)) !== binding.previewUrl)) continue;
    const temposForId = tempos.get('apple_music:' + binding.id);
    if (Number(row.bpm) > 0 && temposForId?.some(bpm => Math.abs(bpm - Number(row.bpm)) > 1)) continue;
    const keys = [row.style + '|apple_music:' + binding.id, row.style + '|' + binding.previewUrl];
    if (keys.some(k => seen.has(k))) continue;
    keys.forEach(k => seen.add(k));
    records.push(binding);
  }
  assert.ok(records.length, 'No verified audio');
  assert.equal(new Set(records.map(key)).size, records.length);
  writeFileSync(destination, records.map(item => JSON.stringify(item)).join('\n') + '\n');
  console.log(JSON.stringify({ responses: files.length, successfulReceipts: receipts.size, bindings: records.length,
    recordings: new Set(records.map(r => r.id)).size, styles: new Set(records.map(r => r.style)).size }));
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  assert.ok(process.argv[2] && process.argv[3], 'Expected RESEARCH_DIR OUTPUT_JSONL [ELIGIBLE_JSONL] [DUPLICATE_PROOF]');
  materialize(...process.argv.slice(2));
}
