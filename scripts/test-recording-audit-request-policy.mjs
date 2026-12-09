import assert from 'node:assert/strict';
import { recordingAuditRequestPolicy as policy } from './lib/recording-audit-request-policy.mjs';
const input = { origin: 'http://127.0.0.1:8798', disabledProviders: ['deezer'] };
for (const method of ['GET', 'POST']) {
  for (const url of ['https://itunes.apple.com/search?callback=jsonp&term=artist', 'https://itunes.apple.com/lookup?id=1', 'http://127.0.0.1:8798/api/track-metadata', 'http://127.0.0.1:8798/api/music?route=cover-art']) {
    assert.equal(policy({ ...input, method, url }).reason, 'dynamic_metadata_lookup_disabled');
  }
}
for (const url of ['https://api.deezer.com/track/1?output=jsonp', 'https://cdnt-preview.dzcdn.net/api/1/1/stream/example.mp3', 'https://cdnt-preview.dzcdn.net/api/1/1/0/0/2/0/example.mp3', 'https://cdns-preview-a.dzcdn.net/stream.mp3', 'https://cdn-preview-b.dzcdn.net/path/no-extension', 'http://127.0.0.1:8798/api/music?route=deezer-preview']) {
  assert.equal(policy({ ...input, url, allowLookups: true }).reason, 'provider_explicitly_disabled');
}
for (const url of ['https://itunes.apple.com/lookup?id=1', 'https://api.music.apple.com/v1/catalog/us/songs/1', 'http://127.0.0.1:8798/api/music?route=track-metadata']) {
  assert.equal(policy({ ...input, url, allowLookups: true, researchPaused: { itunes: { paused: true } } }).reason, 'provider_research_paused');
}
for (const url of ['https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/example.m4a', 'https://audio-ssl.mzstatic.com/itunes-assets/AudioPreview/example.m4a', 'https://is1-ssl.mzstatic.com/image/thumb/cover/600x600bb.jpg', 'https://e-cdns-images.dzcdn.net/images/cover/example/500x500.jpg', 'https://bandcamp.com/EmbeddedPlayer/track=1/', 'https://t4.bcbits.com/stream/a/mp3-128/1', 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F1', 'http://127.0.0.1:8798/api/access-context']) {
  assert.equal(policy({ ...input, url, researchPaused: { itunes: { paused: true } } }), null);
}
assert.equal(policy({ ...input, url: 'https://itunes.apple.com/lookup?id=1', allowLookups: true }), null);
assert.equal(policy({ ...input, url: 'https://itunes.apple.com/lookup?id=1', allowLookups: true, researchPaused: { itunes: { paused: false } } }), null);
for (const [url, method] of [['https://api.music.apple.com/v1/me/library/playlists', 'POST'], ['https://api.music.apple.com/v1/me/library/playlists', 'GET'], ['https://itunes.apple.com/search?term=test', 'POST']]) {
  assert.equal(policy({ ...input, url, method, allowLookups: true }).reason, 'metadata_endpoint_not_read_only');
}
assert.equal(policy({ ...input, url: 'https://api.music.apple.com/v1/catalog/us/songs/1', allowLookups: true }), null);
for (const method of ['GET', 'POST']) assert.equal(policy({ ...input, url: input.origin + '/api/cover-art', method, allowLookups: true }).reason, 'cover_resolver_disabled_provider_not_proven');
console.log('Audit request policy passed: GET/JSONP and POST lookup controls, persistent pause, disabled Deezer; approved media CDNs and exact widgets remain separate. No requests.');
