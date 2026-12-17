#!/usr/bin/env node
// Recording-level acceptance through the real Library replay UI. The single
// saved entry is an in-memory input fixture, not a normal recommendation or a
// real account write. Media, provider responses and playback policies stay real.
import assert from 'node:assert/strict';
import { assertStyleCatalogContract } from './style-catalog-contract.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, appendFile, rename, mkdir, lstat, open, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { WEB_GENRE_STYLES } from './catalog-runtime-sources.mjs';
import { validateReviewedWebGenreCatalog } from './web-genre-catalog-validation.mjs';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
import { recordingAuditRequestPolicy } from './lib/recording-audit-request-policy.mjs';
import { soundCloudSingleClickReadiness } from './lib/soundcloud-click-readiness.mjs';
export { recordingAuditRequestPolicy } from './lib/recording-audit-request-policy.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));
const option = (args, name, fallback = '') => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const clean = value => String(value ?? '').slice(0, 4000);

export function recordingIdsForRow(row) {
  const ids = new Set();
  if (/^(?:apple_music|deezer|bandcamp|soundcloud|spotify|youtube|isrc|mbid):\S+$/.test(row.recording_id || '')) ids.add(row.recording_id);
  try {
    const source = new URL(row.source_url);
    const id = source.searchParams.get('i') || (/^\/[a-z]{2}\/song\//i.test(source.pathname) ? source.pathname.split('/').at(-1) : '');
    if (source.origin === 'https://music.apple.com' && /^[1-9]\d*$/.test(id)) ids.add(`apple_music:${id}`);
  } catch {}
  for (const [field, provider] of [['deezer_track_id', 'deezer'], ['bandcamp_track_id', 'bandcamp'], ['soundcloud_track_id', 'soundcloud']]) {
    if (/^[1-9]\d*$/.test(String(row[field] || ''))) ids.add(`${provider}:${row[field]}`);
  }
  try { const url = new URL(row.youtube_track_url); const id = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed\/)?([\w-]{11})$/)?.[1]; if (/^[\w-]{11}$/.test(id)) ids.add(`youtube:${id}`); } catch {}
  return [...ids];
}

// This is an operator-declared, metadata-only conclusion. It never turns on a
// provider, attempts a stale URL, relaxes app eligibility, or proves that a song
// does not exist. Any plausible bound approved route must still reach the UI.
export function disabledProviderPreflight(entry, disabledProviders = [], now = Date.now()) {
  if (!disabledProviders.includes('deezer')) return null;
  const row = entry.row;
  const ids = [...new Set([...(entry.recordingIds || recordingIdsForRow(row)), entry.proof?.recordingId].filter(Boolean))];
  if (String(row.recording_id || '').trim() && !/^deezer:[1-9]\d*$/.test(String(row.recording_id))) return null;
  if (ids.some(id => !id.startsWith('deezer:'))) return null;
  if (['apple_track_id', 'itunes_track_id', 'spotify_track_id', 'isrc', 'mbid', 'recording_mbid', 'musicbrainz_recording_id'].some(field => String(row[field] || '').trim()) || entry.proof?.appleTrackId) return null;
  const http = value => { try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null; } catch { return null; } };
  const expiry = value => {
    const url = http(value); if (!url) return 0;
    const tokens = [url.searchParams.get('hdnea'), url.searchParams.get('hdnts'), url.searchParams.get('token'), value].filter(Boolean).join('~');
    return Number(tokens.match(/(?:^|[~&?])exp=(\d{9,12})(?:$|[~&])/i)?.[1]) || 0;
  };
  const expired = Boolean(entry.expiredAtPlan || ((entry.previewExpiryEpoch || expiry(row.preview_url)) > 0 && (entry.previewExpiryEpoch || expiry(row.preview_url)) <= Math.floor(now / 1000)));
  const previews = [entry.publishedPreview, row.preview_url, row.previewUrl, row.preview, row.audio_preview, row.sample_url,
    ...(Array.isArray(row.preview_candidates) ? row.preview_candidates : [row.preview_candidates]), ...(Array.isArray(row.preview_urls) ? row.preview_urls : [row.preview_urls])].filter(Boolean);
  if (previews.some(value => http(value) && (!expiry(value) || expiry(value) > Math.floor(now / 1000)) &&
    recordingAuditRequestPolicy({ url: value, disabledProviders })?.provider !== 'deezer')) return null;
  if (['bandcamp_track_id', 'soundcloud_track_id', 'youtube_video_id', 'youtube_track_id'].some(field => String(row[field] || '').trim())) return null;
  const urls = ['bandcamp_track_url', 'bandcamp_url', 'soundcloud_track_url', 'soundcloud_url', 'youtube_track_url', 'youtube_url', 'source_url', 'track_url', 'spotify_track_url', 'apple_music_url'].map(field => http(row[field])).filter(Boolean);
  for (const url of urls) {
    if (url.hostname === 'music.apple.com' && (/^[1-9]\d*$/.test(url.searchParams.get('i') || '') || /^\/[a-z]{2}\/song\/(?:[^/]+\/)?[1-9]\d*\/?$/i.test(url.pathname))) return null;
    if (/(^|\.)bandcamp\.com$/i.test(url.hostname) && (/^\/track\/[^/]+\/?$/.test(url.pathname) || /(?:^|\/)track=[1-9]\d*(?:\/|$)/.test(url.pathname))) return null;
    if (/^(?:www\.|m\.)?soundcloud\.com$/i.test(url.hostname) && /^\/[^/]+\/[^/]+\/?$/.test(url.pathname) && !/\/(?:sets|albums|reposts|tracks|likes|popular-tracks)\/?$/.test(url.pathname)) return null;
    if (url.hostname === 'api.soundcloud.com' && /^\/tracks\/[1-9]\d*\/?$/.test(url.pathname)) return null;
    if (/(^|\.)youtube(?:-nocookie)?\.com$/i.test(url.hostname) && (/^[\w-]{11}$/.test(url.searchParams.get('v') || '') || /^\/(?:embed|shorts|live)\/[\w-]{11}\/?$/.test(url.pathname))) return null;
    if (url.hostname === 'youtu.be' && /^\/[\w-]{11}\/?$/.test(url.pathname)) return null;
    if (url.hostname === 'open.spotify.com' && /^\/track\/[A-Za-z0-9]{22}\/?$/.test(url.pathname)) return null;
  }
  return { status: 'unavailable', reason: expired ? 'published_asset_expired_and_provider_disabled' : 'missing_bound_approved_source', browserAttempted: false,
    assessment: 'No currently bound approved playback source in this catalog snapshot; this is not evidence that the recording does not exist.',
    disabledProviders: [...disabledProviders], recordingIds: ids, publishedAssetExpired: expired };
}

export function assessArtwork(entry, cover) {
  if (!entry.row.cover_art_url) return { status: cover?.kind === 'cover' ? 'unbound_cover' : 'truthful_fallback_or_no_bound_cover', passed: cover?.kind !== 'cover' };
  const bound = allowedArtworkUrls(entry.row.cover_art_url).has(cover?.currentSrc);
  const decoded = cover?.complete && !cover.hidden && cover.width > 0 && cover.height > 0;
  return { status: !bound ? 'cover_identity_mismatch' : !decoded ? 'bound_cover_not_decoded' : cover.kind !== 'cover' ? 'cover_not_presented_as_cover' : 'bound_cover_decoded', passed: Boolean(bound && decoded && cover.kind === 'cover') };
}

export function allowedArtworkUrls(value) {
  const urls = new Set([value]);
  try {
    const url = new URL(value);
    const size = url.pathname.match(/\/(\d{2,4})x(\d{2,4})(bb(?:-\d+)?\.(?:jpg|jpeg|png|webp))$/i);
    if (url.protocol === 'https:' && /^is\d+(?:-ssl)?\.mzstatic\.com$/i.test(url.hostname) && size && size[1] === size[2] && Number(size[1]) < 600) {
      url.pathname = url.pathname.replace(/\/\d{2,4}x\d{2,4}(bb(?:-\d+)?\.(?:jpg|jpeg|png|webp))$/i, '/600x600$1');
      urls.add(url.href);
    }
  } catch {}
  return urls;
}

export function assessRecordingBinding(entry, state) {
  if (!state) return { passed: false, reason: 'no_observation' };
  const row = entry.row;
  if (!state.guest) return { passed: false, reason: 'guest_session_changed', terminal: true };
  if (state.activeTab && state.activeTab !== 'discover') return { passed: false, reason: 'left_discover_surface' };
  const ids = entry.recordingIds || recordingIdsForRow(row);
  if (state.style !== row.style || state.artist !== row.artist || state.title !== row.song ||
      (ids.length && !ids.some(id => state.recordingIds?.includes(id))) || !state.eligible ||
      (entry.proof && state.proofId !== entry.proof.recordingId) ||
      state.metadataPreview !== (entry.publishedPreview ?? row.preview_url ?? '') || state.metadataCover !== (row.cover_art_url || '')) {
    return { passed: false, reason: 'recording_binding_mismatch' };
  }
  const media = state.media;
  if (media.fallback) return { passed: false, reason: 'different_recording_fallback', terminal: true };
  return { passed: true, reason: null };
}

export function assessRecordingEvidence(entry, state, baseline, minimumSeconds = 1) {
  const binding = assessRecordingBinding(entry, state);
  if (!binding.passed) return binding;
  const row = entry.row, ids = entry.recordingIds || recordingIdsForRow(row), media = state.media;
  const allowedSources = new Set([entry.publishedPreview ?? row.preview_url, ...(state.exactProviderRefreshes || []).filter(receipt => ids[0] === receipt.recordingId).map(receipt => receipt.previewUrl)].filter(Boolean));
  if (!media.bound || !allowedSources.has(media.source) || media.owned !== media.source || media.declared !== media.source) {
    return { passed: false, reason: 'official_preview_not_owned' };
  }
  if (media.error) return { passed: false, reason: 'native_media_error' };
  if (!baseline || baseline.token !== state.renderToken || baseline.source !== media.source) return { passed: false, reason: 'awaiting_playback_baseline' };
  const progressed = media.playedSeconds - baseline.playedSeconds;
  const timeProgressed = media.time - baseline.time;
  if (media.paused || media.muted || media.volume <= 0 || media.ready < 2) return { passed: false, reason: media.paused ? 'native_audio_paused' : 'native_audio_not_ready_or_unmuted' };
  if (progressed < minimumSeconds || timeProgressed < minimumSeconds) return { passed: false, reason: 'insufficient_real_playback', progressed, timeProgressed };
  return { passed: true, reason: null, playedSeconds: progressed, timeProgressed, identityEvidence: entry.proof ? 'independently_reviewed_recording' : ids.length ? 'bound_catalog_provider_identity' : 'catalog_artist_title_preview_snapshot_only', artwork: assessArtwork(entry, state.cover) };
}

export function embeddedRecordingIdentity(entry, provider, frameUrl) {
  const row = entry.row;
  try {
    const frame = new URL(frameUrl);
    if (entry.proof && entry.proof.provider !== provider) return null;
    if (provider === 'bandcamp' && frame.protocol === 'https:' && /(^|\.)bandcamp\.com$/.test(frame.hostname)) {
      const id = frame.pathname.match(/(?:^|\/)track=(\d+)(?:\/|$)/)?.[1];
      const expected = String(entry.proof?.bandcampTrackId || row.bandcamp_track_id || '');
      return id && id === expected ? id : null;
    }
    if (provider === 'soundcloud' && frame.origin === 'https://w.soundcloud.com') {
      const target = new URL(frame.searchParams.get('url') || '');
      const source = new URL(row.soundcloud_track_url || entry.proof?.recordingUrl || '');
      const normalize = url => `${url.origin}${url.pathname.replace(/\/$/, '')}`;
      const id = String(entry.proof?.soundcloudTrackId || row.soundcloud_track_id || '');
      if (normalize(target) === normalize(source) || (id && target.origin === 'https://api.soundcloud.com' && target.pathname === `/tracks/${id}`)) return normalize(source);
    }
    if (provider === 'youtube' && frame.protocol === 'https:' && /(^|\.)(?:youtube(?:-nocookie)?\.com)$/.test(frame.hostname)) {
      const id = frame.pathname.match(/^\/embed\/([\w-]{11})$/)?.[1];
      return id && recordingIdsForRow(row).includes(`youtube:${id}`) ? id : null;
    }
  } catch {}
  return null;
}

export function assessEmbeddedEvidence(entry, state, playback, minimumSeconds = 1) {
  const binding = assessRecordingBinding(entry, state);
  if (!binding.passed) return binding;
  const id = embeddedRecordingIdentity(entry, playback.provider, playback.frameUrl);
  if (!id || id !== playback.providerRecordingId || playback.paused !== false || playback.muted !== false || !(playback.volume > 0) ||
      playback.playedSeconds < minimumSeconds || playback.timeProgressed < minimumSeconds) return { passed: false, reason: 'embedded_playback_not_exact_or_insufficient' };
  if (playback.provider === 'bandcamp') {
    try {
      const url = new URL(playback.source);
      if (url.protocol !== 'https:' || !/(^|\.)bcbits\.com$/.test(url.hostname) || url.pathname.match(/\/(?:mp3-\d+|aac-\d+)\/(\d+)(?:\/|$)/)?.[1] !== id) return { passed: false, reason: 'bandcamp_stream_identity_mismatch' };
    } catch { return { passed: false, reason: 'bandcamp_stream_identity_mismatch' }; }
  }
  if (playback.provider === 'youtube' && (playback.currentVideoId !== id || playback.advertisement || !/^https:\/\/[^/]*(?:googlevideo\.com|youtube\.com)\//.test(playback.source))) return { passed: false, reason: 'youtube_content_identity_mismatch' };
  if (playback.provider === 'soundcloud' && !playback.currentSoundIds?.includes(id)) return { passed: false, reason: 'soundcloud_content_identity_mismatch' };
  return { passed: true, reason: null, playedSeconds: playback.playedSeconds, timeProgressed: playback.timeProgressed, artwork: assessArtwork(entry, state.cover) };
}

export function canResumeEvidence(previous, identity) {
  return previous?.schemaVersion === 1 && previous.identityHash === identity && previous.provenance?.verificationStarted === true;
}

export function parseAuditJournal(text, identity) {
  const records = [], validLines = [], lines = text.split('\n');
  let interruptedTail = false;
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    try { records.push(JSON.parse(line)); validLines.push(line); }
    catch { assert.equal(index, lines.length - 1, 'Only an interrupted final journal line may be incomplete'); interruptedTail = true; }
  }
  for (const record of records.filter(record => record.type === 'run_started')) assert.equal(record.identityHash, identity, 'Journal provenance differs');
  return { records, validLines, interruptedTail };
}

export function providerPauseIsActive(value, now = Date.now()) {
  return Boolean(value && (!value.retryAt || Date.parse(value.retryAt) > now));
}

function selfTest() {
  const entry = { row: { style: 'hip_hop', artist: 'Test Artist', song: 'Test Recording', recording_id: 'apple_music:1', preview_url: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/test.m4a', cover_art_url: 'https://is1-ssl.mzstatic.com/image/thumb/identity/100x100bb.jpg' } };
  const state = { guest: true, style: 'hip_hop', artist: 'Test Artist', title: 'Test Recording', recordingId: 'apple_music:1', recordingIds: ['apple_music:1'], proofId: 'apple_music:1', source: 'dynamic_dataset_local_reviewed_hip_hop', eligible: true,
    metadataPreview: entry.row.preview_url, metadataCover: entry.row.cover_art_url, renderToken: 2,
    media: { source: entry.row.preview_url, declared: entry.row.preview_url, owned: entry.row.preview_url, bound: true, fallback: false, error: null, playedSeconds: 1.3, time: 1.3, paused: false, muted: false, volume: .8, ready: 4 },
    cover: { complete: true, hidden: false, width: 600, height: 600, kind: 'cover', currentSrc: [...allowedArtworkUrls(entry.row.cover_art_url)].at(-1) } };
  const baseline = { token: 2, source: entry.row.preview_url, playedSeconds: .1, time: .1 };
  assert.equal(assessRecordingEvidence(entry, state, baseline).passed, true);
  for (const mutate of [
    value => { value.media.paused = true; }, value => { value.media.playedSeconds = .2; value.media.time = .2; },
    value => { value.media.source += '?other-recording'; }, value => { value.media.owned = ''; },
    value => { value.media.fallback = true; }, value => { value.media.muted = true; }, value => { value.recordingIds = ['apple_music:2']; },
    value => { value.media.volume = 0; }, value => { value.renderToken = 3; }, value => { value.guest = false; }
  ]) { const invalid = clone(state); mutate(invalid); assert.equal(assessRecordingEvidence(entry, invalid, baseline).passed, false); }
  assert.equal(assessArtwork(entry, { ...state.cover, currentSrc: 'https://is1-ssl.mzstatic.com/other/600x600bb.jpg' }).passed, false);
  assert.equal(assessArtwork(entry, { ...state.cover, kind: 'artist' }).passed, false);
  const refreshed = clone(state); refreshed.media.source = refreshed.media.owned = refreshed.media.declared = 'https://cdn.example.test/exact.m4a';
  refreshed.exactProviderRefreshes = [{ recordingId: 'apple_music:2', previewUrl: refreshed.media.source }];
  assert.equal(assessRecordingEvidence(entry, refreshed, { ...baseline, source: refreshed.media.source }).passed, false, 'An unrelated provider ID cannot authorize a refresh');
  refreshed.exactProviderRefreshes[0].recordingId = 'apple_music:1';
  assert.equal(assessRecordingEvidence(entry, refreshed, { ...baseline, source: refreshed.media.source }).passed, true);
  assert.equal(allowedArtworkUrls('https://example.test/100x100bb.jpg').size, 1);
  assert.equal(embeddedRecordingIdentity({ row: { bandcamp_track_id: '123' } }, 'bandcamp', 'https://bandcamp.com/EmbeddedPlayer/track=123/size=large/'), '123');
  assert.equal(embeddedRecordingIdentity({ row: { bandcamp_track_id: '123' } }, 'bandcamp', 'https://bandcamp.com/EmbeddedPlayer/track=999/size=large/'), null);
  assert.equal(embeddedRecordingIdentity({ row: { bandcamp_track_id: '123' }, proof: { provider: 'apple_music' } }, 'bandcamp', 'https://bandcamp.com/EmbeddedPlayer/track=123/'), null, 'A reviewed Apple edition cannot borrow a Bandcamp identity');
  const embedEntry = { row: { ...entry.row, bandcamp_track_id: '123' } };
  const playback = { provider: 'bandcamp', providerRecordingId: '123', frameUrl: 'https://bandcamp.com/EmbeddedPlayer/track=123/', source: 'https://t4.bcbits.com/stream/identity/mp3-128/123', paused: false, muted: false, volume: 1, playedSeconds: 1.2, timeProgressed: 1.2 };
  assert.equal(assessEmbeddedEvidence(embedEntry, state, playback).passed, true);
  for (const change of [{ paused: true }, { playedSeconds: .2 }, { timeProgressed: .2 }, { providerRecordingId: '999' }, { source: 'https://t4.bcbits.com/stream/identity/mp3-128/999' }]) assert.equal(assessEmbeddedEvidence(embedEntry, state, { ...playback, ...change }).passed, false);
  assert.equal(canResumeEvidence({ schemaVersion: 1, identityHash: 'same', provenance: { verificationStarted: true } }, 'same'), true);
  assert.equal(canResumeEvidence({ schemaVersion: 1, identityHash: 'old', provenance: { verificationStarted: true } }, 'new'), false);
  const journal = JSON.stringify({ type: 'run_started', identityHash: 'same' }) + '\n' + JSON.stringify({ type: 'case_started', caseKey: 'retained-first-pass', attemptNumber: 1 }) + '\n' + '{"interrupted":';
  const parsed = parseAuditJournal(journal, 'same');
  assert.equal(parsed.interruptedTail, true); assert.equal(parsed.records[1].attemptNumber, 1);
  assert.throws(() => parseAuditJournal(journal, 'other')); assert.throws(() => parseAuditJournal('{invalid}\n{}\n', 'same'));
  assert.equal(providerPauseIsActive({ retryAt: null }, 1000), true, 'Missing Retry-After remains paused without an invented deadline');
  assert.equal(providerPauseIsActive({ retryAt: new Date(2000).toISOString() }, 1000), true);
  assert.equal(providerPauseIsActive({ retryAt: new Date(500).toISOString() }, 1000), false);
  const unavailable = { row: { style: 'fixture', recording_id: 'deezer:1', preview_url: 'https://cdns-preview-a.dzcdn.net/stream.mp3?hdnea=exp=1000000000~acl=*' }, recordingIds: ['deezer:1'], publishedPreview: '', expiredAtPlan: true };
  assert.equal(disabledProviderPreflight(unavailable), null, 'No provider is disabled implicitly');
  assert.equal(disabledProviderPreflight(unavailable, ['deezer']).reason, 'published_asset_expired_and_provider_disabled');
  assert.equal(disabledProviderPreflight({ row: { recording_id: 'deezer:1', preview_url: 'https://cdnt-preview.dzcdn.net/api/1/1/0/0/2/0/clip.mp3' } }, ['deezer']).status, 'unavailable', 'A fresh-looking disabled-provider CDN is not an approved route');
  assert.equal(disabledProviderPreflight({ row: {} }, ['deezer']).reason, 'missing_bound_approved_source');
  for (const changes of [
    { preview_url: entry.row.preview_url }, { source_url: 'https://music.apple.com/us/album/recording/100?i=123' },
    { recording_id: 'apple_music:123' }, { bandcamp_track_id: '123' }, { bandcamp_track_url: 'https://artist.bandcamp.com/track/recording' },
    { soundcloud_track_id: '123' }, { soundcloud_track_url: 'https://soundcloud.com/artist/recording' },
    { youtube_track_url: 'https://www.youtube.com/watch?v=abcdefghijk' }, { youtube_url: 'https://www.youtube-nocookie.com/embed/abcdefghijk' },
    { preview_candidates: [entry.row.preview_url] }, { isrc: 'USAAA0000001' }, { apple_track_id: '123' }, { recording_id: 'unknown-format-id' }
  ]) {
    const candidate = { ...unavailable, row: { ...unavailable.row, ...changes }, recordingIds: undefined };
    assert.equal(disabledProviderPreflight(candidate, ['deezer']), null, `An approved/identified candidate must reach the browser: ${JSON.stringify(changes)}`);
  }
  assert.equal(disabledProviderPreflight({ row: { youtube_url: 'https://www.youtube.com/results?search_query=artist+song' } }, ['deezer']).status, 'unavailable', 'A generic search is not an exact playback source');
  console.log('PASS evidence self-test: real-playback rejection, exact source/identity/artwork, strict resume/journal/rate limits, and explicit disabled-provider preflight (approved clips, Apple refresh and exact embeds always require browser). Synthetic pure-function inputs only; no browser/audio availability claim.');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: node scripts/verify-reviewed-genre-recordings.mjs ORIGIN --working-tree [--engine=both|chromium|webkit] [--report=PATH] [--resume] [--attempts=1] [--styles=id,id] [--catalog=all|genres] [--read-only-lookups] [--disabled-providers=deezer] [--disabled-provider-evidence=PATH]\nHosted: --sha=40-character-commit required; protected preview also requires SONIC_VERCEL_BYPASS_FILE. Default: EVERY RAW ROW in all 204 manifest styles, Chromium desktop then WebKit 393px, exactly one active media session. --catalog=genres is a separate 24-style diagnostic.\nDisabled-provider preflight is explicit: only expired/missing assets without any approved clip, Apple identity or exact BC/SC/YT route may become unavailable without browser; never a pass. Optional evidence attaches the operator production-probe artifact hash. --plan-only reads/validates local expected bytes without HTTP/browser; --self-test uses only synthetic evidence inputs. SONIC_PLAYWRIGHT_MODULE selects Playwright. No autoplay bypass, media mocks, account writes or direct evaluate(play).');
    return;
  }
  if (args.includes('--self-test')) return selfTest();
  const workingTree = args.includes('--working-tree');
  const planOnly = args.includes('--plan-only');
  const target = new URL(args.find(arg => /^https?:\/\//.test(arg)) || 'http://127.0.0.1:8795');
  const origin = target.origin;
  assert.equal(target.href, origin + '/', 'Use an origin without path, credentials, query or fragment');
  const local = target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname);
  assert.ok(local || origin === 'https://sonicsearch.app' || /^https:\/\/music-sommelier1-[a-z0-9]{9}-cbklabs\.vercel\.app$/.test(origin), 'Use the declared Sonic origin or loopback');
  assert.ok(!workingTree || local, 'Uncommitted assets are only accepted on loopback');
  const shaInput = option(args, 'sha', process.env.SONIC_RECORDING_SHA || '');
  if (!local) assert.match(shaInput, /^[a-f0-9]{40}$/, 'Hosted evidence requires its full committed SHA');
  const git = (...values) => execFileSync('git', values, { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  const sha = planOnly && workingTree ? (shaInput || 'uncommitted-plan-only') : git('rev-parse', '--verify', `${shaInput || 'HEAD'}^{commit}`).toString().trim();
  const expected = new Map();
  const expectedBytes = async file => {
    if (!expected.has(file)) expected.set(file, workingTree ? await readFile(path.join(root, file)) : git('show', `${sha}:${file}`));
    return expected.get(file);
  };
  const html = (await expectedBytes('index.html')).toString();
  const source = (await expectedBytes('app.js')).toString();
  const build = source.match(/\bconst SONIC_APP_BUILD_ID\s*=\s*"([^"]+)";/)?.[1];
  assert.ok(build, 'Expected source build ID');
  // Read the same versioned passive registry as the requested source, rather
  // than trusting a different checkout registry for hosted/commit evidence.
  const sourceRegistry = JSON.parse(execFileSync(process.execPath, ['-e', (await expectedBytes('web-genres.js')).toString() + ';process.stdout.write(JSON.stringify(module.exports));'], { maxBuffer: 1024 * 1024 }));
  const definitions = sourceRegistry.groups.flatMap(group => group.styles);
  assert.equal(definitions.length, WEB_GENRE_STYLES.size);
  assert.deepEqual(definitions.map(style => style.id).sort(), [...WEB_GENRE_STYLES.keys()].sort(), 'Runner and expected registry style IDs agree');
  const manifest = JSON.parse(await expectedBytes('data/runtime-catalog-v1/manifest.json'));
  const catalogMode = option(args, 'catalog', 'all');
  assert.ok(['all', 'genres'].includes(catalogMode));
  const fullStyleIds = Object.keys(manifest.styles).sort();
  assertStyleCatalogContract(fullStyleIds, 'The complete manifest preserves all legacy and new styles');
  const selectedStyles = option(args, 'styles').split(',').filter(Boolean);
  assert.ok(selectedStyles.every(style => fullStyleIds.includes(style)), 'Requested style must exist');
  const candidateStyleIds = catalogMode === 'genres' ? definitions.map(style => style.id) : fullStyleIds;
  const styleIds = selectedStyles.length ? candidateStyleIds.filter(style => selectedStyles.includes(style)) : candidateStyleIds;
  assert.ok(styleIds.length);
  const assetRefs = new Map([['index.html', '/']]);
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1], origin);
    if (url.origin === origin && /\.(?:js|css)$/.test(url.pathname)) assetRefs.set(url.pathname.slice(1), url.pathname + url.search);
  }
  const dataFiles = new Set(['data/runtime-catalog-v1/manifest.json', `data/runtime-catalog-v1/${manifest.core}`]);
  if (typeof manifest.catalogSummary === 'string') dataFiles.add(`data/runtime-catalog-v1/${manifest.catalogSummary}`);
  const plan = [];
  const appContext = createAppRuntimeTestContext(source);
  appContext.SonicWebGenres = sourceRegistry;
  const proofPaths = { ...appContext.REVIEWED_STYLE_CATALOG_PATHS, ...appContext.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS, ...appContext.WEB_ROCK_WAVE_REVIEWED_CATALOG_PATHS,
    ...Object.fromEntries(definitions.map(style => [style.id, style.catalogPath])) };
  const duplicateOccurrences = new Map();
  for (const style of styleIds) {
    let proofPayload = null;
    if (proofPaths[style]) {
      const file = proofPaths[style];
      proofPayload = JSON.parse(await expectedBytes(file)); dataFiles.add(file);
      if (definitions.some(definition => definition.id === style)) validateReviewedWebGenreCatalog(proofPayload, style, file);
    }
    const file = `data/runtime-catalog-v1/${manifest.styles[style]}`;
    const rows = JSON.parse(await expectedBytes(file)); dataFiles.add(file);
    assert.equal(rows.length, manifest.counts[style], `${style}: raw shard count agrees with manifest`);
    if (definitions.some(definition => definition.id === style)) {
      assert.equal(rows.length, proofPayload.records.length, `${style}: rebuild runtime after the reviewed pack changes; never audit a partial old shard`);
      for (const { row } of proofPayload.records) assert.ok(rows.some(candidate => candidate.recording_id === row.recording_id && candidate.artist === row.artist && candidate.song === row.song && candidate.preview_url === row.preview_url), `${style}: every reviewed source recording must ship in its exact runtime shard`);
    }
    for (const row of rows) {
      assert.equal(row.style, style, `${file}: raw style binding`);
      const recordingIds = recordingIdsForRow(row);
      const proof = proofPayload?.records?.find(record => record.row.artist === row.artist && record.row.song === row.song &&
        recordingIds.includes(record.proof.recordingId) && (record.row.preview_url || '') === (row.preview_url || ''))?.proof || null;
      const rowHash = digest(JSON.stringify(row));
      const stableKey = digest(JSON.stringify({ style, recordingIds, artist: row.artist, title: row.song, rowHash }));
      const occurrence = (duplicateOccurrences.get(stableKey) || 0) + 1; duplicateOccurrences.set(stableKey, occurrence);
      plan.push({ caseKey: `${style}|${recordingIds[0] || 'metadata-only'}|${stableKey.slice(0, 20)}|${occurrence}`, rowHash, catalogPath: file, rawIndex: plan.length, row, recordingIds, proof,
        publishedPreview: appContext.normalizePreviewUrl(row.preview_url || ''),
        previewExpiryEpoch: appContext.previewUrlExpiryEpoch(row.preview_url || ''), expiredAtPlan: appContext.previewUrlIsExpired(row.preview_url || '', 0),
        identityEvidence: proof ? 'independently_reviewed_recording' : recordingIds.length ? 'catalog_provider_ids_only' : 'catalog_metadata_only' });
    }
  }
  assert.equal(new Set(plan.map(entry => entry.caseKey)).size, plan.length, 'Exactly one stable case per raw row, including duplicate occurrences');
  const planByCaseKey = new Map(plan.map(entry => [entry.caseKey, entry]));
  for (const file of [...assetRefs.keys(), ...dataFiles]) await expectedBytes(file);
  const sourceHashes = Object.fromEntries([...expected].map(([file, bytes]) => [file, digest(bytes)]));
  const engines = option(args, 'engine', process.env.SONIC_RECORDING_ENGINE || 'both');
  assert.ok(['both', 'chromium', 'webkit'].includes(engines));
  const engineNames = engines === 'both' ? ['chromium', 'webkit'] : [engines];
  const minimumSeconds = Math.max(1, Number(option(args, 'minimum-seconds', '1')) || 1);
  const attempts = Math.max(1, Math.min(4, Number(option(args, 'attempts', '1')) || 1));
  const caseMs = Math.max(10000, Math.min(90000, Number(option(args, 'case-ms', '18000')) || 18000));
  const batchSize = Math.max(1, Math.min(72, Number(option(args, 'batch', '50')) || 50));
  const harnessDependencies = ['scripts/app-runtime-test-harness.mjs', 'scripts/catalog-runtime-sources.mjs', 'scripts/web-genre-catalog-validation.mjs', 'scripts/lib/recording-audit-request-policy.mjs', 'scripts/lib/soundcloud-click-readiness.mjs'];
  const harnessHash = digest(Buffer.concat([await readFile(fileURLToPath(import.meta.url)), ...await Promise.all(harnessDependencies.map(file => readFile(path.join(root, file))))]));
  const allowLookups = args.includes('--read-only-lookups');
  const researchPolicy = {}, researchPolicyEvidence = [];
  for (const provider of ['itunes', 'apple_music']) {
    const file = path.join(root, '.vercel/genre-depth-audit-20261209/provider-research', provider + '.json');
    const bytes = await readFile(file).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
    if (bytes) { researchPolicy[provider] = JSON.parse(bytes); researchPolicyEvidence.push({ provider, file, sha256: digest(bytes), paused: researchPolicy[provider].paused === true }); }
  }
  const disabledProviders = [...new Set(option(args, 'disabled-providers').split(',').filter(Boolean))].sort();
  assert.ok(disabledProviders.every(provider => provider === 'deezer'), 'Only the explicitly confirmed Deezer disable policy is implemented');
  const disabledEvidencePath = option(args, 'disabled-provider-evidence');
  const disabledProviderEvidence = disabledEvidencePath ? { path: path.resolve(root, disabledEvidencePath), sha256: digest(await readFile(path.resolve(root, disabledEvidencePath))) } : null;
  const identityHash = digest(JSON.stringify({ origin, sha, build, sourceHashes, harnessHash, minimumSeconds, caseMs, engineNames, allowLookups, disabledProviders, disabledProviderEvidence, researchPolicyEvidence, plan: plan.map(entry => [entry.caseKey, entry.rowHash, entry.publishedPreview]), mode: 'real-library-replay-in-memory-input-v2-lookup-get-policy' }));
  const coveragePlan = styleIds.map(style => ({ style, rows: plan.filter(entry => entry.row.style === style).length }));
  if (planOnly) {
    const metadataUnavailable = plan.filter(entry => disabledProviderPreflight(entry, disabledProviders));
    console.log(JSON.stringify({ planOnly: true, browserRun: false, catalogMode, allStyles: styleIds.length === fullStyleIds.length, plannedRows: plan.length, expiredPublishedPreviews: plan.filter(entry => entry.expiredAtPlan).length,
      plannedEngineCases: plan.length * engineNames.length, plannedBrowserCandidates: (plan.length - metadataUnavailable.length) * engineNames.length, plannedMetadataUnavailable: metadataUnavailable.length * engineNames.length,
      disabledProviders, disabledProviderEvidence, engines: engineNames, coveragePlan, identityHash, harnessHash, sourceHashes, evidence: 'Local byte/proof validation only; no HTTP/browser/audio availability claim' }, null, 2));
    return;
  }
  const reportPath = path.resolve(root, option(args, 'report', '.vercel/genre-depth-audit-20261209/recording-acceptance.json'));
  const journalPath = reportPath + '.jsonl';
  const previousReport = await readFile(reportPath, 'utf8').then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  assert.ok(!previousReport || args.includes('--resume'), 'Existing evidence must be resumed or use a fresh report path; never overwrite first pass');
  if (previousReport) assert.ok(canResumeEvidence(previousReport, identityHash), 'Resume denied: SHA/assets/data/plan/harness/criteria/engines/origin changed');
  const previousJournal = await readFile(journalPath, 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error; });
  assert.ok(!previousJournal || args.includes('--resume'), 'Existing journal must not be overwritten or reused by a new unrelated run');
  const { records: journalRecords, validLines: validJournalLines, interruptedTail: interruptedJournalTail } = parseAuditJournal(previousJournal, identityHash);
  let repairedJournal = null;
  if (previousJournal && (interruptedJournalTail || !previousJournal.endsWith('\n'))) {
    const backupPath = journalPath + '.interrupted-' + randomUUID();
    await writeFile(backupPath, previousJournal, { mode: 0o600, flag: 'wx' });
    await writeFile(journalPath + '.next', validJournalLines.join('\n') + '\n', { mode: 0o600 });
    await rename(journalPath + '.next', journalPath);
    repairedJournal = { type: 'preserved_interrupted_journal', backupPath, originalSha256: digest(previousJournal), incompleteTail: interruptedJournalTail };
  }
  await mkdir(path.dirname(reportPath), { recursive: true });
  const runId = randomUUID();
  let bypass = '';
  if (!local && origin !== 'https://sonicsearch.app') {
    const credentials = process.env.SONIC_VERCEL_BYPASS_FILE;
    assert.ok(credentials, 'Protected preview credentials file required');
    const metadata = await lstat(credentials);
    assert.ok(metadata.isFile() && !(metadata.mode & 0o077), 'Private protection file required');
    bypass = parseEnv(await readFile(credentials, 'utf8')).VERCEL_AUTOMATION_BYPASS_SECRET;
    assert.ok(bypass && /^\S+$/.test(bypass));
  }
  const redact = value => clean(bypass ? String(value).replaceAll(bypass, '[redacted]') : value);
  const report = { schemaVersion: 1, identityHash, runId, origin, sha, build, sourceMode: workingTree ? 'working-tree' : 'git-commit', harnessHash, sourceHashes,
    startedAt: new Date().toISOString(), configuration: { engineNames, minimumSeconds, caseMs, attempts, batchSize, workers: 1, catalogMode, readOnlyLookups: allowLookups, disabledProviders },
    disabledProviderPolicy: { authority: disabledProviders.length ? 'Explicit operator declaration based on confirmed user/provider approval state; no app/server flags are modified' : 'No disabled providers inferred', disabledProviders, evidence: disabledProviderEvidence },
    fixture: 'One real, source-bound Library entry supplied only in guest memory per case; actual Library button/replay/player and official remote media. Separate from normal recommendation coverage.',
    coveragePlan, plan: plan.map(entry => ({ caseKey: entry.caseKey, style: entry.row.style, recordingIds: entry.recordingIds, artist: entry.row.artist, title: entry.row.song, rowHash: entry.rowHash, previewUrl: entry.row.preview_url, coverArtUrl: entry.row.cover_art_url, catalogPath: entry.catalogPath, identityEvidence: entry.identityEvidence, previewExpiryEpoch: entry.previewExpiryEpoch, expiredAtPlan: entry.expiredAtPlan })),
    requestPolicy: { version: 2, scope: 'Current run only; imported phases retain their original traffic policy and limitations.', metadataGETAndPOSTControlled: true, researchPolicyEvidence },
    provenance: { verificationStarted: false, verificationFinished: false }, attempts: [], receipts: [], assetErrors: [], pageErrors: [], blockedWrites: {}, blockedLookups: {}, complete: false, passed: false };
  let active = null, interrupted = null, browser = null, context = null, page = null;
  let browserDevices = null;
  let browserLock = null;
  const browserLockPath = path.resolve(root, process.env.SONIC_RECORDING_BROWSER_LOCK || '.vercel/recording-audit-browser.lock');
  const providerRefreshes = new Map();
  const pendingResponses = new Set();
  const mediaHttpReceipts = new Map();
  const artworkHttpReceipts = new Map();
  const requestScopes = new WeakMap();
  const rateLimits = new Map();
  const caseRateLimits = new Map();
  function rateKey(url) {
    if (url.origin !== origin) return url.hostname;
    return url.pathname.startsWith('/api/') ? `app-lookup:${url.pathname}${url.pathname === '/api/music' ? '?route=' + url.searchParams.get('route') : ''}` : '';
  }
  function activeRateLimit(key) {
    const value = rateLimits.get(key);
    return providerPauseIsActive(value) ? value : null;
  }
  let writes = Promise.resolve();
  const receipt = async value => {
    const record = { runId, at: new Date().toISOString(), ...value };
    writes = writes.then(() => appendFile(journalPath, JSON.stringify(record) + '\n', { mode: 0o600 }));
    await writes;
    return record;
  };
  function summarize() {
    const latest = new Map(), first = new Map();
    for (const attempt of report.attempts) {
      const key = `${attempt.engine}|${attempt.caseKey}`;
      latest.set(key, attempt);
      if (!first.has(key)) first.set(key, attempt);
    }
    const target = plan.length * engineNames.length;
    report.progress = { target, observed: latest.size, played: [...latest.values()].filter(attempt => attempt.status === 'played').length };
    report.firstPass = { observed: first.size, played: [...first.values()].filter(attempt => attempt.status === 'played').length, failures: [...first.values()].filter(attempt => attempt.status !== 'played').map(attempt => ({ engine: attempt.engine, caseKey: attempt.caseKey, status: attempt.status, reason: attempt.reason, browserAttempted: attempt.browserAttempted })) };
    report.coverage = engineNames.flatMap(engine => coveragePlan.map(group => {
      const rows = [...latest.values()].filter(attempt => attempt.engine === engine && attempt.style === group.style);
      return { engine, style: group.style, target: group.rows, observed: rows.length, assessed: rows.filter(attempt => ['played', 'unavailable', 'gated', 'failed'].includes(attempt.status)).length,
        played: rows.filter(attempt => attempt.status === 'played').length, unavailable: rows.filter(attempt => attempt.status === 'unavailable').length, browserAttempted: rows.filter(attempt => attempt.browserAttempted).length };
    }));
    report.failures = [...latest.values()].filter(attempt => attempt.status !== 'played').map(attempt => ({ engine: attempt.engine, caseKey: attempt.caseKey, status: attempt.status, reason: attempt.reason, browserAttempted: attempt.browserAttempted }));
    report.assessedAllRows = latest.size === target && [...latest.values()].every(attempt => ['played', 'unavailable', 'gated', 'failed'].includes(attempt.status));
    report.complete = report.assessedAllRows;
    report.availability = { played: report.progress.played, gated: [...latest.values()].filter(attempt => attempt.status === 'gated').length,
      failed: [...latest.values()].filter(attempt => attempt.status === 'failed').length, interrupted: [...latest.values()].filter(attempt => attempt.status === 'interrupted').length,
      pending: [...latest.values()].filter(attempt => attempt.status === 'pending').length,
      unavailable: [...latest.values()].filter(attempt => attempt.status === 'unavailable').length,
      browserReplayInputs: [...latest.values()].filter(attempt => attempt.inputFixture?.inputStatus === 'source_bound_library_fixture').length };
    report.providerRateLimits = [...rateLimits.values()];
    report.identityEvidence = Object.fromEntries(['independently_reviewed_recording', 'catalog_provider_ids_only', 'catalog_metadata_only'].map(kind => [kind, plan.filter(entry => entry.identityEvidence === kind).length]));
    report.allPlaybackVerified = report.assessedAllRows && report.progress.played === target && report.provenance.verificationFinished && !report.assetErrors.length && !report.error && !interrupted;
    report.artwork = { observed: [...latest.values()].filter(attempt => attempt.artwork).length, failures: [...latest.values()].filter(attempt => attempt.artwork && !attempt.artwork.passed).map(attempt => ({ engine: attempt.engine, caseKey: attempt.caseKey, ...attempt.artwork })) };
    report.allRequestedPassed = report.allPlaybackVerified && !report.pageErrors.length && !report.artwork.failures.length;
    report.passed = report.allRequestedPassed && styleIds.length === fullStyleIds.length && engineNames.length === 2;
  }
  async function save({ full = false } = {}) {
    summarize();
    // Full evidence is append-only in JSONL after EVERY case. A small atomic
    // progress receipt avoids rewriting hundreds of MB thousands of times.
    // The complete report is checkpointed at start/engine/end/interruption.
    const checkpoint = full ? report : { schemaVersion: 1, identityHash, runId, updatedAt: new Date().toISOString(), origin, sha, build, progress: report.progress, coverage: report.coverage, assessedAllRows: report.assessedAllRows, allPlaybackVerified: report.allPlaybackVerified, availability: report.availability,
      firstPass: { observed: report.firstPass.observed, played: report.firstPass.played, failed: report.firstPass.failures.length }, failures: report.failures.length, active, journalPath,
      lastAttempt: report.attempts.at(-1) ? { engine: report.attempts.at(-1).engine, caseKey: report.attempts.at(-1).caseKey, status: report.attempts.at(-1).status, reason: report.attempts.at(-1).reason } : null };
    const outputPath = full ? reportPath : reportPath + '.progress.json';
    const body = JSON.stringify(checkpoint, null, 2) + '\n';
    writes = writes.then(async () => { await writeFile(outputPath + '.next', body, { mode: 0o600 }); await rename(outputPath + '.next', outputPath); });
    await writes;
  }
  const stop = signal => { interrupted = signal; void receipt({ type: 'interruption_requested', signal, active }).then(value => { report.receipts.push(value); return save({ full: true }); }); };
  const sigint = () => stop('SIGINT'), sigterm = () => stop('SIGTERM');
  process.on('SIGINT', sigint); process.on('SIGTERM', sigterm);
  async function verifyServed(phase) {
    for (const file of [...new Set([...assetRefs.keys(), ...dataFiles])]) {
      const response = await fetch(new URL(assetRefs.get(file) || '/' + file, origin), { headers: bypass ? { 'x-vercel-protection-bypass': bypass } : {}, redirect: 'manual', signal: AbortSignal.timeout(20000) });
      assert.equal(response.status, 200, `${phase}: ${file}`);
      const observed = digest(Buffer.from(await response.arrayBuffer()));
      assert.equal(observed, sourceHashes[file], `${phase}: exact bytes for ${file}`);
    }
    report.provenance[phase === 'start' ? 'verificationStarted' : 'verificationFinished'] = true;
    report.provenance[phase === 'start' ? 'startSourceHashes' : 'endSourceHashes'] = { ...sourceHashes };
    await receipt({ type: 'asset_verification', phase, sourceHashes });
  }
  async function enterGuest() {
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 40000 });
    await page.waitForFunction(exact => window.__sonicAppBuild === exact, build);
    for (let index = 0; index < 18; index++) {
      const selector = await page.waitForFunction(() => {
        const visible = selector => { const node = document.querySelector(selector); return node && node.getBoundingClientRect().height > 0 && getComputedStyle(node).visibility !== 'hidden'; };
        const control = ['#privacyEssentialBtn', '#languageScreen [data-lang="pt"]', '#authGuestBtn', '#usageGuideContinueBtn', '#startBtn', '#tasteCalibrationSkipBtn'].find(visible);
        if (control) return control;
        return ['guest', 'visitor'].includes(currentAuthUser?.mode) && !socialState.session?.user?.id && visible('#appContent:not(.hidden) #appTabBar') ? '__guest_ready__' : null;
      }, undefined, { timeout: 25000 }).then(handle => handle.jsonValue());
      if (selector === '__guest_ready__') return;
      await page.locator(selector).click();
    }
    throw new Error('normal_guest_entry_failed');
  }
  async function newSession(engine) {
    await context?.close().catch(() => {});
    context = await browser.newContext({ ...(engine === 'webkit' ? { ...browserDevices['iPhone 13'], viewport: { width: 393, height: 852 } } : { viewport: { width: 1440, height: 960 } }),
      locale: 'pt-BR', reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.addInitScript(() => {
      try { localStorage.setItem('sonic_search:privacy:analytics:v1', 'no'); } catch {}
      const observed = new Set();
      document.addEventListener('play', event => { if (event.target instanceof HTMLMediaElement) observed.add(event.target); }, true);
      // Observation only: no playback method, property or media event is mocked.
      window.__recordingAuditObserved = () => [...new Set([...observed, ...document.querySelectorAll('audio,video')])].map(media => {
        let playedSeconds = 0;
        for (let index = 0; index < media.played.length; index++) playedSeconds += media.played.end(index) - media.played.start(index);
        return { source: media.currentSrc || media.src || '', playedSeconds, time: media.currentTime, paused: media.paused, muted: media.muted, volume: media.volume, ready: media.readyState, error: media.error?.code || null };
      });
    });
    if (bypass) {
      const response = await context.request.get(origin + '/', { failOnStatusCode: false, maxRedirects: 0, headers: { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } });
      assert.ok([200, 302, 303, 307, 308].includes(response.status())); await response.dispose();
    }
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url());
      const policy = recordingAuditRequestPolicy({ url: url.href, method: request.method(), resourceType: request.resourceType(), origin, allowLookups, disabledProviders, researchPaused: researchPolicy });
      if (policy?.blocked) {
        const key = `${request.method()} ${url.origin}${url.pathname} ${policy.reason}`;
        report.blockedLookups[key] = (report.blockedLookups[key] || 0) + 1;
        const pending = receipt({ type: 'request_blocked_by_audit_policy', active: active ? { ...active } : null, method: request.method(), url: url.href, resourceType: request.resourceType(), policy }).catch(() => {});
        pendingResponses.add(pending); void pending.finally(() => pendingResponses.delete(pending));
        return route.abort('blockedbyclient');
      }
      const paused = activeRateLimit(rateKey(url));
      if (paused) {
        if (active) {
          const key = `${active.engine}|${active.caseKey}`, records = caseRateLimits.get(key) || [];
          records.push({ ...paused, blockedWithoutRequest: true, resourceType: request.resourceType() }); caseRateLimits.set(key, records);
        }
        return route.abort('blockedbyclient');
      }
      if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return route.continue();
      const endpoint = url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1] === 'music' ? url.searchParams.get('route') : url.pathname.match(/^\/api\/([a-z-]+)$/)?.[1];
      if (allowLookups && url.origin === origin && request.method() === 'POST' && ['track-metadata', 'cover-art'].includes(endpoint) && /^application\/json\b/i.test(request.headers()['content-type'] || '') && Buffer.byteLength(request.postData() || '') < 32768) return route.continue();
      if (url.origin === origin || /(^|\.)(?:sonicsearch\.app|cbklabs\.vercel\.app|supabase\.co|google-analytics\.com|analytics\.google\.com)$/.test(url.hostname)) {
        const key = `${request.method()} ${url.origin}${url.pathname}`; report.blockedWrites[key] = (report.blockedWrites[key] || 0) + 1;
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });
    page = await context.newPage();
    page.on('request', request => requestScopes.set(request, active ? { ...active } : null));
    page.on('pageerror', error => report.pageErrors.push({ at: new Date().toISOString(), engine, active, message: redact(error.message) }));
    page.on('response', response => {
      const url = new URL(response.url());
      if (response.request().resourceType() === 'image') {
        const list = artworkHttpReceipts.get(response.url()) || [];
        list.push({ responseUrl: response.url(), status: response.status(), contentType: response.headers()['content-type'] || '', observedAt: new Date().toISOString(), scope: requestScopes.get(response.request()) || null });
        artworkHttpReceipts.set(response.url(), list.slice(-4));
      }
      if (response.status() === 429 && rateKey(url)) {
        const retryAfter = response.headers()['retry-after'] || '';
        const at = /^\d+$/.test(retryAfter) ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter);
        const value = { key: rateKey(url), host: url.hostname, observedAt: new Date().toISOString(), responseUrl: response.url(), status: 429, retryAfter: retryAfter || null,
          retryAt: Number.isFinite(at) && at > Date.now() ? new Date(at).toISOString() : null };
        rateLimits.set(value.key, value);
        const scope = requestScopes.get(response.request());
        if (scope) { const key = `${scope.engine}|${scope.caseKey}`, records = caseRateLimits.get(key) || []; records.push({ ...value, blockedWithoutRequest: false, resourceType: response.request().resourceType() }); caseRateLimits.set(key, records); }
        const pending = receipt({ type: 'provider_rate_limit', value }).catch(() => {}); pendingResponses.add(pending); void pending.finally(() => pendingResponses.delete(pending));
      }
      if (response.request().resourceType() === 'media' || /^audio\//i.test(response.headers()['content-type'] || '')) {
        const list = mediaHttpReceipts.get(response.url()) || [];
        list.push({ responseUrl: response.url(), status: response.status(), contentType: response.headers()['content-type'] || '', contentRange: response.headers()['content-range'] || '',
          observedAt: new Date().toISOString(), scope: requestScopes.get(response.request()) || null });
        mediaHttpReceipts.set(response.url(), list.slice(-6));
      }
      const record = value => {
        if (!/^https:\/\//.test(value.previewUrl || '')) return;
        const list = providerRefreshes.get(value.recordingId) || [];
        if (!list.some(item => item.previewUrl === value.previewUrl)) list.push({ ...value, observedAt: new Date().toISOString(), responseUrl: response.url(), status: response.status() });
        providerRefreshes.set(value.recordingId, list);
      };
      const id = url.pathname.match(/^\/track\/([1-9]\d*)\/?$/)?.[1];
      const metadata = url.origin === origin && (url.pathname === '/api/track-metadata' || (url.pathname === '/api/music' && url.searchParams.get('route') === 'track-metadata'));
      if (url.origin === origin && url.pathname === '/api/deezer-preview' && /^[1-9]\d*$/.test(url.searchParams.get('id') || '') && [301, 302, 303, 307, 308].includes(response.status())) {
        const destination = response.headers().location || '';
        if (/^https:\/\/[^/]*\.dzcdn\.net\//i.test(destination)) record({ recordingId: `deezer:${url.searchParams.get('id')}`, previewUrl: response.url(), destination, evidence: 'same-id-app-route-redirect' });
      }
      if (!(url.hostname === 'api.deezer.com' && id) && !metadata) return;
      if (response.status() !== 200) return;
      const pending = response.text().then(text => {
        let payload; try { payload = JSON.parse(text); } catch { try { payload = JSON.parse(text.match(/^\s*[\w$.]+\(([\s\S]*)\)\s*;?\s*$/)?.[1] || ''); } catch { return; } }
        if (id && String(payload?.id) === id && !payload.error) record({ recordingId: `deezer:${id}`, previewUrl: payload.preview, providerMetadataHash: digest(text), evidence: 'official-deezer-exact-id-response' });
        if (metadata) {
          const best = payload?.best;
          const provider = best?.source === 'deezer' ? 'deezer' : best?.source === 'itunes' ? 'apple_music' : '';
          if (provider && /^[1-9]\d*$/.test(String(best.id))) record({ recordingId: `${provider}:${best.id}`, previewUrl: best.previewUrl, providerMetadataHash: digest(text), evidence: 'app-read-only-exact-provider-id-response' });
        }
      }).catch(() => {});
      pendingResponses.add(pending); void pending.finally(() => pendingResponses.delete(pending));
    });
    await enterGuest();
    await page.evaluate(() => {
      const media = document.getElementById('trackPreview');
      window.__recordingAuditEvents = [];
      for (const type of ['playing', 'play', 'pause', 'waiting', 'stalled', 'suspend', 'error', 'emptied', 'abort', 'ended', 'canplay', 'volumechange', 'loadedmetadata']) {
        media.addEventListener(type, () => {
          const events = window.__recordingAuditEvents;
          if (events.length < 100) events.push({ type, at: performance.now(), time: media.currentTime, paused: media.paused, ready: media.readyState, source: media.currentSrc, error: media.error?.code || null });
        });
      }
    });
  }
  async function snapshot() {
    return page.evaluate(() => {
      const track = currentRecommendation, metadata = track ? catalogTrackMetadata(track) : {}, proof = track ? reviewedCatalogRecording(track) : null;
      const media = document.getElementById('trackPreview'), image = document.getElementById('topSwipeImage');
      let playedSeconds = 0; const played = [];
      for (let index = 0; index < media.played.length; index++) { played.push([media.played.start(index), media.played.end(index)]); playedSeconds += media.played.end(index) - media.played.start(index); }
      return { guest: ['guest', 'visitor'].includes(currentAuthUser?.mode) && !socialState.session?.user?.id,
        style: track?.style || '', artist: track?.artist || '', title: track?.song || '', recordingId: track ? catalogTrackRecordingIds(track)[0] || '' : '', recordingIds: track ? catalogTrackRecordingIds(track) : [], proofId: proof?.recordingId || '', source: track?.source || '',
        eligible: Boolean(track && isTrackEligibleForRecommendation(track)), metadataPreview: metadata.preview_url || '', metadataCover: metadata.cover_art_url || '',
        activeTab: currentActiveAppTabName(), busy: discoveryActionBusy(), renderToken: recommendationPreviewRenderToken, route: track ? renderedPreviewHasPlaybackRoute(track) : false,
        generation: playbackGeneration, dataset: { ...media.dataset }, playButton: document.getElementById('previewPlayBtn')?.dataset.playbackState,
        previewStatus: document.getElementById('previewStatus')?.textContent || '', libraryStatus: document.getElementById('libraryReplayStatus')?.dataset.tone || '',
        providerPolicy: { clientDeezerEnabled: COMPLIANCE_CONFIG.clientDeezerEnabled === true },
        media: { source: media.currentSrc, declared: media.getAttribute('src') || '', owned: ownedTrackPreviewSource(track, media), bound: trackPreviewElementMatchesTrack(track),
          fallback: Boolean(track?.artistPreviewFallback), playedSeconds, played, time: media.currentTime, paused: media.paused, muted: media.muted, volume: media.volume, ready: media.readyState,
          error: media.error?.code || null, errorMessage: media.error?.message || null },
        cover: { currentSrc: image?.currentSrc || '', complete: Boolean(image?.complete), hidden: !image || image.hidden || !image.getBoundingClientRect().height || getComputedStyle(image).visibility === 'hidden',
          width: image?.naturalWidth || 0, height: image?.naturalHeight || 0, kind: document.getElementById('topSwipeCard')?.classList.contains('has-cover-image') ? 'cover' : 'other' },
        frames: Object.fromEntries(['bandcamp', 'soundcloud', 'youtube'].map(provider => { const frame = document.getElementById(`${provider}PreviewFrame`); return [provider, { url: frame?.getAttribute('src') || '', visible: Boolean(frame?.getBoundingClientRect().height) }]; })),
        expectedEmbeds: { bandcamp: track && trackHasDirectBandcampTrack(track) ? buildBandcampEmbedUrl(track) : '', soundcloud: track && trackHasDirectSoundCloudTrack(track) ? buildSoundCloudEmbedUrl(track, { autoplay: false }) : '', youtube: track && trackHasDirectYouTubeVideo(track) ? buildYouTubeEmbedUrl(track, { autoplay: false, attempt: 0 }) : '' },
        events: window.__recordingAuditEvents || [] };
    });
  }
  async function embeddedPlayback(entry, state, baselines, touched, interactions, readinessObservations) {
    if (!assessRecordingBinding(entry, state).passed || (!state.media.paused && state.media.ready >= 2)) return null;
    for (const provider of ['bandcamp', 'soundcloud', 'youtube']) {
      const desired = embeddedRecordingIdentity(entry, provider, state.frames[provider]?.url) ? state.frames[provider].url : state.expectedEmbeds[provider];
      const id = embeddedRecordingIdentity(entry, provider, desired);
      if (!id) continue;
      if (!state.frames[provider]?.visible) {
        const toggle = page.locator(`#${provider}PreviewToggleBtn`);
        if (!touched.has(`toggle:${provider}`) && await toggle.isVisible().catch(() => false) && await toggle.isEnabled().catch(() => false)) {
          await toggle.click(); touched.add(`toggle:${provider}`); interactions.push(`trusted-${provider}-panel-toggle`);
        }
        continue;
      }
      const element = await page.locator(`#${provider}PreviewFrame`).elementHandle().catch(() => null);
      const frame = await element?.contentFrame(); await element?.dispose().catch(() => {});
      if (!frame || embeddedRecordingIdentity(entry, provider, frame.url()) !== id) continue;
      const sample = await frame.evaluate(() => ({ media: window.__recordingAuditObserved?.() || [],
        stream: [...performance.getEntriesByType('resource')].reverse().find(item => /^https:\/\/[^/]*(?:googlevideo\.com|sndcdn\.com|bcbits\.com)\//.test(item.name) && /audio|videoplayback|stream|m4a|mp3|aac|hls/i.test(item.name))?.name || '',
        currentVideoId: document.getElementById('movie_player')?.getVideoData?.()?.video_id || null,
        advertisement: Boolean(document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting')) })).catch(() => ({ media: [] }));
      for (const media of sample.media) {
        // Advertising ranges must never become the baseline for the selected
        // music video's evidence window, even when a blob URL is reused.
        if (provider === 'youtube' && (sample.currentVideoId !== id || sample.advertisement)) continue;
        const source = /^https:\/\//.test(media.source) ? media.source : sample.stream;
        const key = `${provider}:${id}:${media.source}`;
        if (!baselines.has(key)) baselines.set(key, { playedSeconds: media.playedSeconds, time: media.time });
        const first = baselines.get(key);
        const evidence = { mode: 'official-embed-played-ranges', provider, providerRecordingId: id, frameUrl: frame.url(), source,
          playedSeconds: media.playedSeconds - first.playedSeconds, timeProgressed: media.time - first.time, paused: media.paused, muted: media.muted, volume: media.volume,
          currentVideoId: sample.currentVideoId, advertisement: sample.advertisement };
        if (assessEmbeddedEvidence(entry, state, evidence, minimumSeconds).passed) return evidence;
      }
      let soundCloudSample = null;
      if (provider === 'soundcloud') {
        const sample = await page.evaluate(async () => {
          const widget = getSoundCloudWidgetController(); if (!widget) return null;
          const ask = method => new Promise(resolve => { const timer = setTimeout(() => resolve(null), 700); try { widget[method](value => { clearTimeout(timer); resolve(value); }); } catch { clearTimeout(timer); resolve(null); } });
          const [sound, paused, position, volume] = await Promise.all([ask('getCurrentSound'), ask('isPaused'), ask('getPosition'), ask('getVolume')]);
          const normalize = value => { try { const url = new URL(value); return `https://${url.hostname === 'm.soundcloud.com' ? 'soundcloud.com' : url.hostname}${url.pathname.replace(/\/$/, '')}`; } catch { return ''; } };
          if (!sound) return null;
          return { currentSoundIds: [sound.permalink_url, sound.uri, `https://api.soundcloud.com/tracks/${sound.id}`].map(normalize), paused, time: Number(position) / 1000, rawPosition: position, volume: Number(volume), source: sound.permalink_url || sound.uri || '' };
        }).catch(() => null);
        soundCloudSample = sample;
        if (sample && sample.currentSoundIds.includes(id) && Number.isFinite(sample.time)) {
          const key = `soundcloud-widget:${id}`; if (!baselines.has(key)) baselines.set(key, { time: sample.time });
          const seconds = sample.time - baselines.get(key).time;
          const evidence = { mode: 'official-widget-position', provider, providerRecordingId: id, frameUrl: frame.url(), ...sample, muted: sample.volume <= 0, playedSeconds: seconds, timeProgressed: seconds };
          if (assessEmbeddedEvidence(entry, state, evidence, minimumSeconds).passed) return evidence;
        }
      }
      if (provider === 'soundcloud') {
        // A non-null existing sample means both the widget and getCurrentSound
        // were available. Reuse that presence; do not query SDK readiness again.
        const observed = soundCloudSample ? { widgetAvailable: true, sound: soundCloudSample,
          paused: soundCloudSample.paused, position: soundCloudSample.rawPosition } : null;
        const decision = soundCloudSingleClickReadiness({ sample: soundCloudSample, observed, expectedIdentity: id });
        readinessObservations.push({ at: new Date().toISOString(), expectedIdentity: id,
          sampleAvailable: Boolean(soundCloudSample), currentSoundIds: soundCloudSample?.currentSoundIds || [],
          paused: soundCloudSample?.paused ?? null, rawPosition: soundCloudSample?.rawPosition ?? null,
          time: soundCloudSample?.time ?? null, alreadyAttempted: touched.has(`play:${provider}`),
          iframeHasReadyPlayingMedia: sample.media.some(media => !media.paused && media.ready >= 2), decision });
        if (!decision.allowClick) continue;
      }
      // Trust actual provider controls; no synthetic media API invocation.
      if (!touched.has(`play:${provider}`) && !sample.media.some(media => !media.paused && media.ready >= 2)) {
        const selectors = { bandcamp: ['#big_play_button', '#play.embeddedplaybutton', '.playbutton'], soundcloud: ['.playButton', 'button[title="Play"]', '.sc-button-play'], youtube: ['.ytp-large-play-button', 'button[title="Play (k)"]'] };
        for (const selector of selectors[provider]) {
          const control = frame.locator(selector).first();
          if (await control.isVisible().catch(() => false) && await control.isEnabled().catch(() => false)) {
            await control.click({ timeout: 2000 }).catch(() => {}); touched.add(`play:${provider}`); interactions.push(`trusted-${provider}-play-click`); break;
          }
        }
      }
    }
    return null;
  }
  async function runCase(entry, engine, attemptNumber) {
    const started = Date.now();
    const record = { runId, engine, caseKey: entry.caseKey, style: entry.row.style, recordingId: entry.recordingIds[0] || null, recordingIds: entry.recordingIds, rowHash: entry.rowHash, artist: entry.row.artist, title: entry.row.song, identityEvidence: entry.identityEvidence, browserAttempted: false,
      attemptNumber, phase: attemptNumber === 1 ? 'first-pass' : 'retry', startedAt: new Date().toISOString(), interactions: [], observations: [], soundcloudClickReadiness: [] };
    active = { engine, caseKey: entry.caseKey, attemptNumber };
    await receipt({ type: 'case_started', ...active, rowHash: entry.rowHash }); await save();
    let state, baseline, lastReason = 'not_started', firstPlaybackAt = 0, confirmedPlayback = null;
    const embedBaselines = new Map(), embedTouched = new Set();
    let unavailableObservations = 0;
    try {
      const preflight = disabledProviderPreflight(entry, disabledProviders);
      if (preflight) return { ...record, ...preflight, elapsedMs: Date.now() - started };
      const sourceHost = (() => { try { return new URL(entry.publishedPreview).hostname; } catch { return ''; } })();
      const paused = activeRateLimit(sourceHost);
      if (paused) return { ...record, status: 'pending', reason: 'provider_rate_limit_pause_without_new_request', rateLimits: [paused], elapsedMs: Date.now() - started };
      record.browserAttempted = true;
      const seeded = await page.evaluate(async input => {
        const { row: expected, recordingIds, publishedPreview } = input;
        if (!['guest', 'visitor'].includes(currentAuthUser?.mode) || socialState.session?.user?.id) throw new Error('not_guest');
        if (discoveryActionBusy()) throw new Error('previous_case_still_busy');
        stopAllActivePlayback({ reason: 'recording_audit_case_boundary' });
        await hydrateExternalDatasetPackInBackground({ style: expected.style });
        const key = recommendationTrackKey({ artist: expected.artist, song: expected.song });
        const candidates = [...catalogTracksForStyle(expected.style), ...(alternateCatalogRecordings.get(key)?.values() || [])]
          .filter(track => track.style === expected.style && track.artist === expected.artist && track.song === expected.song);
        const track = candidates.find(track => {
          const metadata = catalogTrackMetadata(track);
          return (!recordingIds.length || catalogTrackRecordingIds(track).includes(recordingIds[0])) &&
            (metadata.preview_url || '') === publishedPreview && (metadata.cover_art_url || '') === (expected.cover_art_url || '');
        });
        if (!track) return { inputStatus: candidates.length ? 'source_snapshot_not_retained' : 'raw_row_not_hydrated', candidates: candidates.map(track => ({ source: track.source, recordingIds: catalogTrackRecordingIds(track), eligible: isTrackEligibleForRecommendation(track), metadata: catalogTrackMetadata(track) })) };
        const metadata = catalogTrackMetadata(track), proof = reviewedCatalogRecording(track);
        if (!isTrackEligibleForRecommendation(track)) return { inputStatus: 'ineligible_or_quarantined', source: track.source, recordingIds: catalogTrackRecordingIds(track), reviewedProof: proof?.recordingId || null, metadata };
        const entry = likedTrackHistoryEntry(track);
        if (recordingIds.length && entry.recordingId !== recordingIds[0]) throw new Error('saved_input_recording_id_mismatch');
        likedTrackHistory = [entry];
        for (const id of ['librarySearch', 'libraryStyle']) { const element = document.getElementById(id); if (element) element.value = ''; }
        setActiveAppTab('library'); renderLikedTrackHistory();
        window.__recordingAuditEvents = [];
        return { inputStatus: 'source_bound_library_fixture', key: entry.key, style: entry.style, recordingId: entry.recordingId, source: track.source, reviewedProof: proof?.recordingId || null, previousToken: recommendationPreviewRenderToken };
      }, { row: entry.row, recordingIds: entry.recordingIds, publishedPreview: entry.publishedPreview || '' });
      record.inputFixture = seeded;
      if (seeded.inputStatus !== 'source_bound_library_fixture') return { ...record, status: 'gated', reason: seeded.inputStatus, eligibility: seeded, elapsedMs: Date.now() - started };
      const play = page.locator('.liked-track-item .library-play');
      assert.equal(await play.count(), 1, 'Exactly one explicit saved input');
      await play.click({ timeout: 10000 }); record.interactions.push('trusted-library-play-click');
      let explicitPlay = false;
      while (Date.now() - started < caseMs && !interrupted) {
        state = await snapshot();
        state.exactProviderRefreshes = (entry.recordingIds.flatMap(id => providerRefreshes.get(id) || []));
        state.httpEvidence = mediaHttpReceipts.get(state.media.source) || [];
        state.artworkHttpEvidence = [...allowedArtworkUrls(entry.row.cover_art_url || '')].flatMap(url => artworkHttpReceipts.get(url) || []);
        const media = state.media;
        const allowedSources = new Set([entry.publishedPreview, ...state.exactProviderRefreshes.filter(value => value.recordingId === entry.recordingIds[0]).map(value => value.previewUrl)].filter(Boolean));
        if (!baseline && state.style === entry.row.style && (!entry.recordingIds.length || state.recordingIds.includes(entry.recordingIds[0])) && state.renderToken !== seeded.previousToken && media.bound && allowedSources.has(media.source) && media.owned === media.source) {
          baseline = { token: state.renderToken, source: media.source, playedSeconds: media.playedSeconds, time: media.time };
        }
        const assessment = assessRecordingEvidence(entry, state, baseline, minimumSeconds);
        lastReason = assessment.reason;
        const observation = { elapsedMs: Date.now() - started, assessment, style: state.style, recordingId: state.recordingId, renderToken: state.renderToken, generation: state.generation,
          media, cover: state.cover, playButton: state.playButton, busy: state.busy, previewStatus: state.previewStatus };
        if (record.observations.length < 35) record.observations.push(observation);
        if (!assessRecordingBinding(entry, state).passed) confirmedPlayback = null;
        if (assessment.passed) {
          firstPlaybackAt ||= Date.now();
          confirmedPlayback = { status: 'played', reason: null, playedSeconds: assessment.playedSeconds, source: media.source, artwork: assessment.artwork, cover: state.cover, final: state, baseline };
          if (assessment.artwork.passed || Date.now() - firstPlaybackAt >= 3000) return { ...record, ...confirmedPlayback, elapsedMs: Date.now() - started };
          // A successful second of audio may precede the real image decode.
          // Observe briefly, without substituting or fabricating artwork.
          await delay(200); continue;
        }
        if (assessment.terminal) { confirmedPlayback = null; break; }
        const embedded = await embeddedPlayback(entry, state, embedBaselines, embedTouched, record.interactions, record.soundcloudClickReadiness);
        if (embedded) {
          firstPlaybackAt ||= Date.now();
          confirmedPlayback = { status: 'played', reason: null, playedSeconds: embedded.playedSeconds, source: embedded.source, playback: embedded, artwork: assessArtwork(entry, state.cover), cover: state.cover, final: state, baseline };
          if (confirmedPlayback.artwork.passed || Date.now() - firstPlaybackAt >= 3000) return { ...record, ...confirmedPlayback, elapsedMs: Date.now() - started };
          await delay(200); continue;
        }
        const pausedRequests = (caseRateLimits.get(`${engine}|${entry.caseKey}`) || []).filter(item => !['image', 'font', 'stylesheet'].includes(item.resourceType));
        if (pausedRequests.length) {
          const observed429 = pausedRequests.some(item => !item.blockedWithoutRequest);
          return { ...record, status: observed429 ? 'failed' : 'pending', reason: observed429 ? 'provider_returned_429' : 'provider_rate_limit_pause_without_new_request', rateLimits: pausedRequests,
            final: state, baseline, artwork: assessArtwork(entry, state.cover), elapsedMs: Date.now() - started };
        }
        if (state.style === entry.row.style && !state.busy && !state.route && !media.owned && state.playButton === 'ready' && Date.now() - started >= 1800) {
          unavailableObservations++;
          if (unavailableObservations >= 3) { lastReason = 'no_functional_approved_playback_route'; break; }
        } else unavailableObservations = 0;
        // A normal explicit player click is allowed once when the Library
        // replay is ready but paused. Never toggle a playing/loading player,
        // retry a failed provider, or call media.play() from page.evaluate.
        if (!explicitPlay && media.paused && media.ready >= 2 && ['ready'].includes(state.playButton) && media.bound && allowedSources.has(media.owned)) {
          const control = page.locator('#previewPlayBtn:not([disabled])[data-playback-state="ready"]');
          if (await control.isVisible()) { await control.click(); explicitPlay = true; record.interactions.push('trusted-ready-player-click'); }
        }
        await delay(200);
      }
      if (confirmedPlayback && !interrupted) return { ...record, ...confirmedPlayback, elapsedMs: Date.now() - started };
      const reason = entry.expiredAtPlan && ['official_preview_not_owned', 'no_functional_approved_playback_route'].includes(lastReason) ? 'expired_published_preview_without_functional_approved_route' : lastReason;
      return { ...record, status: interrupted ? 'interrupted' : 'failed', reason: interrupted || reason, artwork: assessArtwork(entry, state?.cover), final: state, baseline, elapsedMs: Date.now() - started };
    } catch (error) {
      state = await snapshot().catch(() => null);
      return { ...record, status: interrupted ? 'interrupted' : 'failed', reason: interrupted || 'recording_replay_interaction_failed', error: redact(error.message), final: state, baseline, elapsedMs: Date.now() - started };
    }
  }
  try {
    await verifyServed('start');
    if (previousReport) {
      for (const item of previousReport.attempts || []) {
        const entry = planByCaseKey.get(item.caseKey);
        assert.ok(entry && entry.rowHash === item.rowHash && engineNames.includes(item.engine), 'Checkpoint row identity changed');
        if (item.status === 'played') assert.equal((item.playback ? assessEmbeddedEvidence(entry, item.final, item.playback, minimumSeconds) : assessRecordingEvidence(entry, item.final, item.baseline, minimumSeconds)).passed, true, 'Checkpoint playback evidence must remain independently valid');
        if (item.status === 'unavailable') assert.ok(item.browserAttempted === false && disabledProviderPreflight(entry, disabledProviders)?.reason === item.reason, 'Checkpoint unavailable conclusion must still satisfy the explicit metadata-only policy');
      }
      report.attempts = previousReport.attempts || [];
      report.receipts = previousReport.receipts || [];
      report.pageErrors = previousReport.pageErrors || [];
      report.blockedWrites = previousReport.blockedWrites || {};
      for (const value of previousReport.providerRateLimits || []) rateLimits.set(value.key, value);
      report.resumedFrom = { runId: previousReport.runId, reportHash: digest(JSON.stringify(previousReport)) };
    }
    if (previousJournal) {
      const records = journalRecords;
      for (const record of records.filter(record => record.type === 'provider_rate_limit')) rateLimits.set(record.value.key, record.value);
      const finished = new Set();
      for (const record of records.filter(record => record.type === 'case_finished' && record.result)) {
        const item = record.result;
        const entry = planByCaseKey.get(item.caseKey);
        assert.ok(entry && entry.rowHash === item.rowHash && engineNames.includes(item.engine), 'Journal row/engine identity changed');
        if (item.status === 'played') assert.equal((item.playback ? assessEmbeddedEvidence(entry, item.final, item.playback, minimumSeconds) : assessRecordingEvidence(entry, item.final, item.baseline, minimumSeconds)).passed, true, 'Resume must revalidate the actual stored playback evidence');
        if (item.status === 'unavailable') assert.ok(item.browserAttempted === false && disabledProviderPreflight(entry, disabledProviders)?.reason === item.reason, 'Journal unavailable conclusion must still satisfy the explicit metadata-only policy');
        finished.add(`${record.runId}|${item.engine}|${item.caseKey}|${item.attemptNumber}`);
        if (!report.attempts.some(previous => previous.engine === item.engine && previous.caseKey === item.caseKey && previous.attemptNumber === item.attemptNumber)) report.attempts.push(item);
      }
      for (const record of records.filter(record => record.type === 'case_started')) {
        const key = `${record.runId}|${record.engine}|${record.caseKey}|${record.attemptNumber}`;
        if (finished.has(key) || report.attempts.some(previous => previous.engine === record.engine && previous.caseKey === record.caseKey && previous.attemptNumber === record.attemptNumber)) continue;
        const entry = planByCaseKey.get(record.caseKey);
        assert.ok(entry && entry.rowHash === record.rowHash, 'Interrupted row identity changed');
        report.attempts.push({ engine: record.engine, caseKey: record.caseKey, style: entry.row.style, rowHash: entry.rowHash, attemptNumber: record.attemptNumber,
          phase: record.attemptNumber === 1 ? 'first-pass' : 'retry', startedAt: record.at, status: 'interrupted', reason: 'interrupted_before_case_finished', recoveredFromJournal: true });
      }
      report.attempts.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
    }
    if (repairedJournal) { report.receipts.push(repairedJournal); await receipt(repairedJournal); }
    await receipt({ type: 'run_started', identityHash, engines: engineNames, plannedRows: plan.length, fixture: report.fixture }); await save({ full: true });
    await mkdir(path.dirname(browserLockPath), { recursive: true });
    if (args.includes('--recover-stale-lock')) {
      const previous = await readFile(browserLockPath, 'utf8').then(JSON.parse).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
      if (previous) {
        assert.ok(Number.isInteger(previous.pid) && previous.pid > 0, 'A stale-lock receipt needs a valid process ID');
        let alive = true; try { process.kill(previous.pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; else throw error; }
        assert.equal(alive, false, 'Never recover the browser lock of a live audit process'); await unlink(browserLockPath);
        await receipt({ type: 'recovered_stale_browser_lock', previous });
      }
    }
    browserLock = await open(browserLockPath, 'wx', 0o600);
    await browserLock.writeFile(JSON.stringify({ pid: process.pid, runId, origin, identityHash, startedAt: new Date().toISOString() }) + '\n');
    const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
    browserDevices = playwright.devices;
    for (const engine of engineNames) {
      if (interrupted) break;
      browser = await playwright[engine].launch({ headless: true, ...(engine === 'chromium' && process.env.SONIC_CHROMIUM_EXECUTABLE ? { executablePath: process.env.SONIC_CHROMIUM_EXECUTABLE } : {}) });
      for (let round = 0; round < attempts && !interrupted; round++) {
        const pending = plan.filter(entry => !report.attempts.some(attempt => attempt.engine === engine && attempt.caseKey === entry.caseKey && ((attempt.status === 'played' && attempt.artwork?.passed) || attempt.status === 'unavailable' || (attempt.runId === runId && attempt.status === 'pending'))));
        if (!pending.length) break;
        let activeStyle = '', used = 0;
        for (const entry of pending) {
          if (interrupted) break;
          if (!disabledProviderPreflight(entry, disabledProviders) && (!context || activeStyle !== entry.row.style || used >= batchSize || page?.isClosed())) {
            await newSession(engine); activeStyle = entry.row.style; used = 0;
          }
          const number = Math.max(0, ...report.attempts.filter(attempt => attempt.engine === engine && attempt.caseKey === entry.caseKey).map(attempt => attempt.attemptNumber)) + 1;
          const result = await runCase(entry, engine, number);
          if (result.browserAttempted) {
            used++;
            try { await page.evaluate(() => stopAllActivePlayback({ reason: 'recording_audit_case_complete' })); result.interactions.push('stopped-completed-case-through-app-helper'); }
            catch { await context?.close().catch(() => {}); context = null; page = null; }
          }
          report.attempts.push(result); active = null;
          await receipt({ type: 'case_finished', result }); await save();
          console.log(`${result.status.toUpperCase()} | ${engine} | ${entry.caseKey} | ${result.reason || result.playedSeconds.toFixed(2) + 's'} | ${report.progress.observed}/${report.progress.target}`);
          if (result.reason === 'recording_replay_interaction_failed' || result.reason === 'guest_session_changed') { await context?.close().catch(() => {}); context = null; page = null; }
        }
        await context?.close().catch(() => {}); context = null; page = null;
      }
      await browser.close(); browser = null;
      await save({ full: true });
    }
    await Promise.allSettled([...pendingResponses]);
    await verifyServed('end');
  } catch (error) {
    report.error = redact(error.stack || error.message);
    const value = await receipt({ type: 'run_error', active, message: report.error }); report.receipts.push(value);
    process.exitCode = 1;
  } finally {
    if (active) { const value = await receipt({ type: 'unfinished_case', active, signal: interrupted }); report.receipts.push(value); }
    await context?.close().catch(() => {}); await browser?.close().catch(() => {});
    if (browserLock) { await browserLock.close(); await unlink(browserLockPath).catch(() => {}); }
    report.finishedAt = new Date().toISOString(); report.interrupted = interrupted;
    await receipt({ type: 'run_finished', interrupted, active }); await save({ full: true });
    process.off('SIGINT', sigint); process.off('SIGTERM', sigterm);
    console.log(JSON.stringify({ reportPath, ...report.progress, complete: report.complete, assessedAllRows: report.assessedAllRows, allPlaybackVerified: report.allPlaybackVerified, availability: report.availability, allRequestedPassed: report.allRequestedPassed, passed: report.passed, firstPass: report.firstPass }));
    if (!report.allRequestedPassed || interrupted) process.exitCode = interrupted ? 130 : 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
