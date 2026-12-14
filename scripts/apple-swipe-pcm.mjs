// Offline Apple-only edition review. Compare decoded audio at the original
// rate. Use the full signal by default and handle padding separately.
import assert from 'node:assert/strict';
import { norm, trackShape } from './apple-swipe-credits.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

const hex = /^[a-f0-9]{64}$/;
const media = /^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/AudioPreview\d+\/[A-Za-z0-9._/-]+\.m4a$/;
const minScore = 0.9999;

export function compareSegments(a, b) {
  if (a.format !== b.format || a.pcm.length !== b.pcm.length || !a.format || a.pcm.length < 300000) return -1;
  let minimum = 1;
  for (let k = 0; k < 8; k++) {
    let xx = 0, yy = 0, xy = 0;
    for (let i = Math.floor(a.pcm.length * k / 8); i < Math.floor(a.pcm.length * (k + 1) / 8); i++) {
      const x = a.pcm[i], y = b.pcm[i];
      xx += x * x;
      yy += y * y;
      xy += x * y;
    }
    if (!xx || !yy) return -1;
    minimum = Math.min(minimum, xy / Math.sqrt(xx * yy));
  }
  return minimum;
}

// Some stereo 44.1 kHz AAC previews differ in encoder padding. Estimate a
// single offset in whole frames, then compare every overlapping sample in
// both channels. No stretching, resampling or separate offsets per section.
const stereo = 'feff020044ac000010b102000400100016001000030000000100000000001000800000aa00389b71';
const maxLag = 13230; // 150 ms, counted in interleaved samples
const minOverlap = 2610720; // 29.6 seconds
const overlap = (n, m, lag) => Math.min(n + Math.min(lag, 0), m - Math.max(lag, 0));
const enough = (n, m, size) => size >= minOverlap && Math.max(n, m) - size <= 22050;

export function comparePaddedSegments(a, b) {
  const x = a.pcm, y = b.pcm;
  if (a.format !== stereo || b.format !== stereo || Math.min(x.length, y.length) < minOverlap) return null;
  let best = -1, lag = 0;
  for (let d = -maxLag; d <= maxLag; d += 2) {
    let xx = 0, yy = 0, xy = 0;
    for (let j = 0; j < 176; j++) {
      const i = 135186 + j * 12718, u = x[i], v = y[i + d];
      xx += u * u;
      yy += v * v;
      xy += u * v;
    }
    const value = xy / Math.sqrt(xx * yy);
    if (value > best) { best = value; lag = d; }
  }
  const size = overlap(x.length, y.length, lag);
  if (!enough(x.length, y.length, size)) return null;
  const clip = (pcm, i) => ({ format: stereo, pcm: pcm.subarray(i, i + size) });
  const score = compareSegments(clip(x, Math.max(0, -lag)), clip(y, Math.max(0, lag)));
  return { score, lag, size };
}

function checkTiming(first, t, score) {
  if (first.format === undefined) return !t.format && !t.alignment && t.samples === first.samples;
  if (first.format !== stereo || t.format !== stereo) return false;
  if (t === first) return !t.alignment;
  if (!t.alignment) return false;
  const { lag, size, minimum } = t.alignment;
  return Number.isInteger(lag) && lag % 2 === 0 && Math.abs(lag) <= maxLag &&
    size === overlap(first.samples, t.samples, lag) && enough(first.samples, t.samples, size) &&
    Number.isFinite(minimum) && minimum >= score && minimum <= 1;
}

function consistent(proof) {
  const { score, copies } = proof;
  if (!Number.isFinite(score) || score < minScore || score > 1 || !Array.isArray(copies) ||
      new Set(copies.map(t => t.url)).size < 2 || new Set(copies.map(t => t.id)).size !== copies.length) return false;
  const first = copies[0];
  return copies.every(t => /^[1-9]\d*$/.test(t.id) && t.artistId === first.artistId &&
    t.explicitness && t.explicitness === first.explicitness && t.releaseDate === first.releaseDate &&
    Number.isFinite(Date.parse(t.releaseDate)) && Number.isFinite(Date.parse(t.checkedAt)) &&
    t.duration === first.duration && Number.isSafeInteger(t.duration) && t.duration > 0 &&
    [t.sha256, t.pcmSha256, t.metadataSha256].every(h => hex.test(h)) &&
    Number.isSafeInteger(t.samples) && t.samples >= 300000 && checkTiming(first, t, score) &&
    media.test(t.url));
}

export function selectPCM(index, row, check) {
  if (!check || row.recording_id || !Array.isArray(check.receipts) ||
      ['style', 'artist', 'song'].some(k => row[k] !== check[k])) return null;
  const group = selectRecoveryCandidate(row, index.titles.get(norm(row.song)) || []);
  if (group.status !== 'ambiguous_provider_editions_requires_review') return null;
  const receipts = new Map(check.receipts.map(t => [t.url, t]));
  const copies = [];
  for (const t of group.candidates) {
    const id = String(t.trackId), receipt = receipts.get(t.previewUrl);
    if (!trackShape(t) || index.conflicts.has(id) || !receipt ||
        norm(t.artistName) !== norm(row.artist) || norm(t.trackName) !== norm(row.song)) return null;
    copies.push({ id, artistId: String(t.artistId), releaseDate: t.releaseDate,
      explicitness: t.trackExplicitness, duration: t.trackTimeMillis, metadataSha256: t.metadataSha256,
      url: receipt.url, sha256: receipt.sha256, pcmSha256: receipt.pcmSha256,
      samples: receipt.samples, checkedAt: receipt.checkedAt,
      ...(receipt.format ? { format: receipt.format } : {}),
      ...(receipt.scores ? { alignment: { lag: receipt.lag, size: receipt.len, minimum: Math.min(...receipt.scores) } } : {}) });
  }
  const pcmReview = { score: check.score, copies };
  if (!consistent(pcmReview)) return null;
  return { selection: 'reviewed_apple_pcm', candidate: group.candidates[0], pcmReview };
}

export function validatePCM(binding) {
  const { proof } = binding;
  assert.ok(proof.selection === 'reviewed_apple_pcm' && consistent(proof.pcmReview));
  assert.ok(!proof.edition && !proof.collaboration && !proof.copies);
  const [first] = proof.pcmReview.copies;
  assert.equal(first.id, binding.id);
  assert.equal(first.artistId, binding.artistId);
  assert.equal(first.duration, Math.round(binding.durationSeconds * 1000));
  assert.equal(first.url, binding.previewUrl);
  assert.equal(first.sha256, proof.audioSha256);
  assert.equal(first.metadataSha256, proof.metadataSha256);
}
