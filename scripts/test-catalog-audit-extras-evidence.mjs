import assert from 'node:assert/strict';
import { supplementEntry, supplementPreflight, supplementBinding, assessSupplementNative } from './catalog-audit-extras-evidence.mjs';
import { recordingAuditRequestPolicy } from './lib/recording-audit-request-policy.mjs';
const url = 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/declared.m4a';
const item = { kind: 'inline', caseKey: 'fixture-inline', recordingIds: [], identityEvidence: 'inline_artist_title_and_candidates_only', origins: [{ source: 'app.js:catalog', index: 1 }],
  fixture: { originalTrackHash: 'fixture', expectedSource: null }, binding: { style: 'house', artist: 'Fixture Artist', title: 'Fixture Song',
    publishedMetadataSnapshot: { recordingId: '', declaredPreviewUrl: '', normalizedPreviewUrl: '', coverArtUrl: '', sourceUrl: '', editorialEvidenceUrl: '' },
    publishedCandidateUrls: [url], publishedCoverUrl: '', exactProviderDeclarations: {} } };
const entry = supplementEntry(item);
const state = { guest: true, activeTab: 'discover', source: '', style: 'house', artist: 'Fixture Artist', title: 'Fixture Song', eligible: true,
  recordingIds: [], metadataRecordingId: '', metadataPreview: '', metadataCover: '', metadataSourceUrl: '', metadataEditorialUrl: '', renderToken: 3,
  media: { source: url, owned: url, declared: url, bound: true, fallback: false, error: null, paused: false, muted: false, volume: .8, ready: 4, playedSeconds: 1.3, time: 1.3 },
  cover: { kind: 'fallback', complete: false, hidden: true, width: 0, height: 0, currentSrc: '' } };
const base = { token: 3, source: url, playedSeconds: .1, time: .1 };
assert.equal(assessSupplementNative(entry, state, base).passed, true, 'A real inline candidate does not require an invented metadata preview');
assert.equal(assessSupplementNative(entry, state, base).independentlyVerifiedIdentityHere, false);
for (const mutate of [
  value => { value.metadataPreview = url; }, value => { value.metadataCover = 'https://example.test/invented.jpg'; }, value => { value.source = 'made_up_source'; },
  value => { value.media.source += '?other'; }, value => { value.media.owned = ''; }, value => { value.media.bound = false; }, value => { value.media.fallback = true; },
  value => { value.media.paused = true; }, value => { value.media.muted = true; }, value => { value.media.volume = 0; }, value => { value.media.playedSeconds = .2; value.media.time = .2; },
  value => { value.guest = false; }, value => { value.renderToken = 4; }, value => { value.metadataRecordingId = 'apple_music:999'; }
]) { const changed = structuredClone(state); mutate(changed); assert.equal(assessSupplementNative(entry, changed, base).passed, false); }
const knownItem = structuredClone(item); knownItem.recordingIds = ['apple_music:123'];
const known = supplementEntry(knownItem), knownState = { ...state, recordingIds: ['apple_music:123'], metadataRecordingId: 'apple_music:123', replayRecordingId: 'apple_music:123' };
assert.equal(supplementBinding(known, knownState).passed, true, 'Only the real exact Apple replay-ID promotion may extend empty inline metadata');
const otherUrl = 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/refreshed.m4a';
const refreshed = structuredClone(knownState); refreshed.media.source = refreshed.media.owned = refreshed.media.declared = otherUrl;
refreshed.exactProviderRefreshes = [{ recordingId: 'apple_music:999', previewUrl: otherUrl }];
assert.equal(assessSupplementNative(known, refreshed, { ...base, source: otherUrl }).passed, false);
refreshed.exactProviderRefreshes[0].recordingId = 'apple_music:123';
assert.equal(assessSupplementNative(known, refreshed, { ...base, source: otherUrl }).passed, true);
const proxyItem = structuredClone(item); proxyItem.recordingIds = ['deezer:1']; proxyItem.binding.publishedCandidateUrls = ['https://sonicsearch.app/api/deezer-preview?id=1'];
assert.equal(supplementPreflight(supplementEntry(proxyItem), ['deezer']).browserAttempted, false);
const disabledCdn = structuredClone(proxyItem); disabledCdn.binding.publishedCandidateUrls = ['https://cdn-preview-1.dzcdn.net/preview/fixture.mp3'];
assert.equal(supplementPreflight(supplementEntry(disabledCdn), ['deezer']).browserAttempted, false, 'A fresh-looking disabled provider CDN is not approved playback');
const mixedSources = structuredClone(disabledCdn); mixedSources.binding.publishedCandidateUrls.push(url);
assert.equal(supplementPreflight(supplementEntry(mixedSources), ['deezer']), null, 'An approved source must not be skipped merely because another candidate is disabled');
assert.equal(supplementPreflight(entry, ['deezer']), null, 'Published approved clip must still reach browser');
for (const method of ['GET', 'POST']) assert.ok(recordingAuditRequestPolicy({ url: 'https://itunes.apple.com/search?callback=fixture', method, origin: 'https://sonicsearch.app', researchPaused: { itunes: { paused: true } } }));
assert.equal(recordingAuditRequestPolicy({ url, method: 'GET', origin: 'https://sonicsearch.app', researchPaused: { itunes: { paused: true } } }), null);
for (const allowLookups of [false, true]) assert.ok(recordingAuditRequestPolicy({ url: 'https://itunes.apple.com/lookup?id=123', method: 'GET', origin: 'https://sonicsearch.app', allowLookups, researchPaused: { apple_music: { paused: true } } }));
console.log('PASS supplement evidence: genuine empty inline metadata/candidates, source/owner, stale or paused/0.2s/muted/fallback/wrong-source negatives, exact-ID refresh, unknown identity truthfulness, disabled proxy and shared GET/POST lookup policy. Synthetic offline unit inputs only; no browser/request/playback.');
