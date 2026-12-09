// Pure supplementary-audit adapters. Observations remain untouched: an inline
// metadata preview can be empty while its published track candidate is real.
import { assessRecordingBinding as baseBinding, assessRecordingEvidence as baseNative, assessEmbeddedEvidence as baseEmbedded,
  assessArtwork, disabledProviderPreflight } from './verify-reviewed-genre-recordings.mjs';
import { recordingAuditRequestPolicy } from './lib/recording-audit-request-policy.mjs';

function currentUrl(value, origin = 'https://sonicsearch.app', now = Date.now()) {
  if (!/^https?:\/\//i.test(value || '')) return '';
  try {
    const url = new URL(value);
    if (url.username || url.password) return '';
    const tokens = [url.searchParams.get('hdnea'), url.searchParams.get('hdnts'), url.searchParams.get('token'), value].filter(Boolean).join('~');
    const expires = Number(tokens.match(/(?:^|[~&?])exp=(\d{9,12})(?:$|[~&])/i)?.[1]) || 0;
    if (expires && expires <= Math.floor(now / 1000)) return '';
    if (url.protocol === 'http:' && !(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.origin === origin)) url.protocol = 'https:';
    return url.href;
  } catch { return ''; }
}
export function disabledDeezerCandidate(value, disabledProviders = []) {
  try {
    const url = new URL(value, 'https://sonicsearch.app');
    return disabledProviders.includes('deezer') && (url.pathname === '/api/deezer-preview' || recordingAuditRequestPolicy({ url: url.href, method: 'GET', origin: 'https://sonicsearch.app', disabledProviders })?.reason === 'provider_explicitly_disabled');
  } catch { return false; }
}
export function supplementEntry(item) {
  const b = item.binding, m = b.publishedMetadataSnapshot, e = b.exactProviderDeclarations;
  const row = item.kind === 'reviewed-extra' ? item.fixture.row : {
    style: b.style, artist: b.artist, song: b.title, recording_id: m.recordingId, preview_url: m.declaredPreviewUrl, cover_art_url: m.coverArtUrl,
    source_url: m.sourceUrl, genre_evidence_url: m.editorialEvidenceUrl, bandcamp_track_id: e.bandcampTrackId, bandcamp_track_url: e.bandcampTrackUrl,
    soundcloud_track_id: e.soundcloudTrackId, soundcloud_track_url: e.soundcloudTrackUrl, youtube_track_url: e.youtubeTrackUrl
  };
  return { caseKey: item.caseKey, rowHash: item.fixture.originalTrackHash || item.origins[0].originalRecordHash, row,
    proof: item.kind === 'reviewed-extra' ? item.fixture.proof : null, recordingIds: item.recordingIds, identityEvidence: item.identityEvidence,
    publishedPreview: item.kind === 'reviewed-extra' ? currentUrl(row.preview_url) : undefined,
    catalogPath: item.origins[0].source, supplement: item, expiredAtPlan: false };
}
export function supplementPreflight(entry, disabledProviders = []) {
  if (entry.supplement.kind !== 'inline') return disabledProviderPreflight(entry, disabledProviders);
  const b = entry.supplement.binding;
  const disabled = b.publishedCandidateUrls.filter(url => disabledDeezerCandidate(url, disabledProviders));
  const other = b.publishedCandidateUrls.filter(url => !disabledDeezerCandidate(url, disabledProviders));
  const row = { ...entry.row, recording_id: entry.recordingIds[0] || '', preview_url: other[0] || '', preview_candidates: other.slice(1) };
  const assessment = disabledProviderPreflight({ ...entry, row, publishedPreview: currentUrl(row.preview_url) }, disabledProviders);
  return assessment ? { ...assessment, reason: disabled.length && !other.length ? 'disabled_deezer_proxy_no_bound_approved_source' : assessment.reason } : null;
}
export function supplementBinding(entry, state) {
  const result = baseBinding(entry, state);
  if (!result.passed) return result;
  const expected = entry.supplement.fixture.expectedSource || '';
  if ((state.source || '') !== expected) return { passed: false, reason: 'supplement_track_source_mismatch' };
  if (entry.supplement.kind === 'inline') {
    const m = entry.supplement.binding.publishedMetadataSnapshot;
    const observedId = state.metadataRecordingId || '';
    const exactApplePromotion = !m.recordingId && entry.recordingIds[0]?.startsWith('apple_music:') &&
      state.replayRecordingId === entry.recordingIds[0] && observedId === entry.recordingIds[0];
    if (observedId !== m.recordingId && !exactApplePromotion) return { passed: false, reason: 'inline_metadata_identity_changed' };
    if ((state.metadataSourceUrl || '') !== m.sourceUrl || (state.metadataEditorialUrl || '') !== m.editorialEvidenceUrl) return { passed: false, reason: 'inline_published_metadata_changed' };
  }
  return result;
}
export function supplementAllowedSources(entry, state, disabledProviders = [], origin) {
  const originals = entry.supplement.kind === 'inline' ? entry.supplement.binding.publishedCandidateUrls : [entry.row.preview_url];
  const refreshes = (state.exactProviderRefreshes || []).filter(receipt => receipt.recordingId === entry.recordingIds[0] && !disabledProviders.includes(receipt.recordingId.split(':')[0])).map(receipt => receipt.previewUrl);
  return new Set([...originals, ...refreshes].filter(value => !disabledDeezerCandidate(value, disabledProviders)).map(value => currentUrl(value, origin)).filter(Boolean));
}
export function assessSupplementArtwork(entry, cover) {
  const expectedCover = entry.supplement.kind === 'inline' ? entry.supplement.binding.publishedCoverUrl : entry.row.cover_art_url;
  return assessArtwork({ row: { cover_art_url: expectedCover } }, cover);
}
const artwork = (entry, state) => assessSupplementArtwork(entry, state?.cover);
export function assessSupplementNative(entry, state, baseline, seconds = 1, disabledProviders = [], origin) {
  const bound = supplementBinding(entry, state);
  if (!bound.passed) return bound;
  if (entry.supplement.kind !== 'inline') {
    if (!supplementAllowedSources(entry, state, disabledProviders, origin).has(state.media.source)) return { passed: false, reason: 'supplement_unpublished_or_disabled_preview_source' };
    return baseNative(entry, state, baseline, seconds);
  }
  const media = state.media;
  if (!media.bound || media.owned !== media.source || media.declared !== media.source || !supplementAllowedSources(entry, state, disabledProviders, origin).has(media.source)) return { passed: false, reason: 'inline_unpublished_or_unowned_preview_source' };
  if (media.error) return { passed: false, reason: 'native_media_error' };
  if (!baseline || baseline.token !== state.renderToken || baseline.source !== media.source) return { passed: false, reason: 'awaiting_playback_baseline' };
  if (media.paused || media.muted || !(media.volume > 0) || media.ready < 2) return { passed: false, reason: 'native_audio_paused_muted_or_not_ready' };
  const playedSeconds = media.playedSeconds - baseline.playedSeconds, timeProgressed = media.time - baseline.time;
  if (playedSeconds < seconds || timeProgressed < seconds) return { passed: false, reason: 'insufficient_real_playback' };
  return { passed: true, reason: null, playedSeconds, timeProgressed, artwork: artwork(entry, state), identityEvidence: entry.identityEvidence, independentlyVerifiedIdentityHere: false };
}
export function assessSupplementEmbedded(entry, state, playback, seconds = 1) {
  const bound = supplementBinding(entry, state);
  if (!bound.passed) return bound;
  const result = baseEmbedded(entry, state, playback, seconds);
  return result.passed ? { ...result, artwork: artwork(entry, state), identityEvidence: entry.identityEvidence, independentlyVerifiedIdentityHere: false } : result;
}
