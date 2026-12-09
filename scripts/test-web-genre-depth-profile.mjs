#!/usr/bin/env node
// Offline acceptance gate. Reads data, immutable Git blobs and retained receipts only.
// It does not request providers, decode deleted media, or establish current playback.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const BASE = 'f79c7cfd4f6c9f56bb2e3e04958ef72f3e363db1';
const PRIVATE = path.join(ROOT, '.vercel/genre-depth-audit-20261209');
const STYLES = ['hip_hop', 'rap_brasileiro', 'reggae', 'roots_reggae', 'dub', 'dancehall',
  'pop', 'rnb', 'soul', 'funk_soul', 'jazz', 'blues', 'mpb', 'samba', 'bossa_nova',
  'forro', 'sertanejo', 'reggaeton', 'salsa', 'folk', 'country', 'afrobeats', 'metal', 'classical'];
const DEFAULT = Object.freeze({ tracks: 72, artists: 48, pairs: 24, maximum: 2 });
const EXCEPTIONS = Object.freeze({ bossa_nova: Object.freeze({ tracks: 69, artists: 46, pairs: 23, maximum: 2,
  excludedRecordingId: 'apple_music:1444000930',
  reason: 'Verified editorial pool is limited; Estatuinha / Zambi overlaps the preserved original Zambi.' }) });
const REQUIRED_TAGS = ['web_genres_v1', 'recording_identity_verified', 'editorial_membership_verified', 'provider_preview_verified'];
const NOW = Date.now();
const MAX_AGE = 24 * 60 * 60 * 1000;
const SHA256 = /^[a-f0-9]{64}$/;
const hash = value => createHash('sha256').update(value).digest('hex');
const json = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const identity = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

function canonical(value) {
  if (typeof value === 'string') return value.normalize('NFKC');
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).map(([key, item]) => [key.normalize('NFKC'), canonical(item)]);
    assert.equal(new Set(entries.map(([key]) => key)).size, entries.length, 'NFKC object-key collision');
    return Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  }
  return value;
}
const canonicalJson = value => JSON.stringify(canonical(value));
const canonicalHash = value => hash(canonicalJson(value));

function dated(value, where, fresh = false) {
  const time = Date.parse(value), now = Date.now();
  assert.ok(Number.isFinite(time) && time <= now, `${where}: invalid/future observation date`);
  if (fresh) assert.ok(now - time < MAX_AGE, `${where}: receipt older than24hours; refresh evidence without rewriting its original observation`);
  return time;
}
function https(value, where) {
  const url = new URL(value);
  assert.ok(url.protocol === 'https:' && !url.username && !url.password && !url.port, `${where}: clean HTTPS URL required`);
  return url;
}
function appleRecordingId(value) {
  const url = https(value, 'Apple recording');
  assert.equal(url.hostname, 'music.apple.com');
  const song = url.pathname.match(/^\/[a-z]{2}\/song\/[^/]+\/([1-9]\d*)\/?$/i);
  if (song) {
    assert.ok(!url.searchParams.has('i') || url.searchParams.get('i') === song[1], 'Conflicting Apple song IDs');
    return song[1];
  }
  assert.match(url.pathname, /^\/[a-z]{2}\/album\/[^/]+\/[1-9]\d*\/?$/i, 'An artist/playlist URL is not a recording');
  const id = url.searchParams.get('i');
  assert.match(id || '', /^[1-9]\d*$/, 'An album ID without its exact song selector is not a recording');
  return id;
}

// Preserve work/catalog/movement text. Only explicit edition clauses are removed.
// Slash inside parenthetical version/date clauses is never parsed as a medley.
const VERSION = /\b(?:remaster\w*|remix|mono|stereo|live|ao\s+vivo|en\s+vivo|acoustic|ac[uú]stic[oa])\b|\b(?:alternate\s+)?take(?:\s+[a-z]|\s*\d+[a-z]?)\b|\b(?:original|radio|single|album|extended)\s+(?:mix|edit|version|vers[aã]o)\b|\b(?:feat\.?|featuring|ft\.)\s+/i;
function editionFreeTitle(value) {
  let title = String(value || '').normalize('NFKC');
  for (let pass = 0; pass < 4; pass += 1) {
    const next = title.replace(/\([^()]*\)|\[[^\[\]]*\]/g, clause => VERSION.test(clause) ? ' ' : clause);
    if (next === title) break;
    title = next;
  }
  title = title.replace(/\s*[-–—]\s*((?:\d{4}\s+)?(?:remaster\w*|remix|live|ao\s+vivo|en\s+vivo|acoustic|ac[uú]stic[oa]|(?:original|radio|single|album|extended)\s+(?:mix|edit|version)|alternate\s+take|take\s+[\da-z]+).*)$/i, '');
  return title;
}
function titleKey(value) {
  return editionFreeTitle(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}
function titleEvidenceKeys(value, style) {
  const title = editionFreeTitle(value);
  const keys = new Set([titleKey(title)]);
  // Classical subtitles may contain slashes (for example Obsession / Swing).
  // Without independent work IDs, do not split them or erase movement numbers.
  if (style === 'classical') return keys;
  let depth = 0, piece = '';
  const pieces = [];
  for (const character of title) {
    if (character === '(' || character === '[') depth += 1;
    if (character === ')' || character === ']') depth = Math.max(0, depth - 1);
    if (character === '/' && depth === 0) { pieces.push(piece); piece = ''; }
    else piece += character;
  }
  pieces.push(piece);
  if (pieces.length > 1) for (const part of pieces) {
    const key = titleKey(part);
    if (key.length >= 3 && /\p{L}{2}/u.test(key)) keys.add(key);
  }
  return keys;
}
function titlesOverlap(a, b, style) {
  const first = titleEvidenceKeys(a, style);
  return [...titleEvidenceKeys(b, style)].some(key => first.has(key));
}

function assertProfile(style, entries, required = EXCEPTIONS[style] || DEFAULT) {
  assert.equal(entries.length, required.tracks, `${style}: exact reviewed roster size`);
  const ids = new Set(), artists = new Map();
  for (const entry of entries) {
    assert.ok(!ids.has(entry.id), `${style}: repeated provider recording ID`);
    ids.add(entry.id);
    const songs = artists.get(entry.apiArtistId) || [];
    for (const song of songs) assert.ok(!titlesOverlap(song, entry.song, style), `${style}/${entry.apiArtistId}: edition/medley overlap requires review: ${song} <> ${entry.song}`);
    songs.push(entry.song);
    artists.set(entry.apiArtistId, songs);
    assert.ok(songs.length <= required.maximum, `${style}: artist exceeds${required.maximum}recordings`);
  }
  const pairs = [...artists.values()].filter(songs => songs.length === 2).length;
  assert.ok(artists.size >= required.artists, `${style}: fewer than${required.artists}actual API mainArtistIDs`);
  assert.ok(pairs >= required.pairs, `${style}: fewer than${required.pairs}artists with two distinct titles`);
  return { style, tracks: ids.size, mainArtistIds: artists.size, artistsWithTwo: pairs,
    maximumPerArtist: Math.max(...[...artists.values()].map(songs => songs.length)) };
}
function preservedProof(current, original) {
  const extras = Object.keys(current).filter(key => !Object.hasOwn(original, key));
  assert.ok(extras.every(key => key === 'coverCheck'), 'Only the independently verified additive cover receipt may extend an original proof');
  const projection = {};
  for (const key of Object.keys(original)) {
    assert.ok(Object.hasOwn(current, key), `Original proof lost${key}`);
    projection[key] = current[key];
  }
  assert.equal(canonicalHash(projection), canonicalHash(original), 'Original proof/observation date changed');
  return canonicalHash(projection);
}
function preservedRelations(current, original) {
  for (const key of ['identityAliases', 'performerMemberships', 'recordingParticipants']) {
    assert.ok(Array.isArray(current[key]));
    assert.equal(canonicalHash(current[key]), canonicalHash(original[key]), `${key}: an invented artist relationship cannot change the frozen profile`);
  }
}
function lookupEnvelope(snapshot, where) {
  const url = https(snapshot.url, where);
  assert.equal(url.hostname, 'itunes.apple.com'); assert.equal(url.pathname, '/lookup');
  assert.equal(snapshot.status, 200); assert.ok(['us', 'br'].includes(snapshot.country));
  assert.equal(url.searchParams.getAll('country').length, 1);
  assert.equal(url.searchParams.get('country').toLowerCase(), snapshot.country, `${where}: query/receipt country mismatch`);
  assert.equal(url.searchParams.getAll('id').length, 1);
  const ids = url.searchParams.get('id').split(',');
  assert.ok(ids.length && ids.every(id => /^[1-9]\d*$/.test(id)), `${where}: exact requested track IDs required`);
  const requestedIds = new Set(ids);
  for (const row of snapshot.results || []) if (row.kind === 'song') {
    assert.ok(requestedIds.has(String(row.trackId)), `${where}: response song was not in the requested ID list`);
  }
}

function helperChecks() {
  const entries = Array.from({ length: 48 }, (_, artist) => ({ id: String(artist + 1), apiArtistId: String(artist), song: `Song${artist}` }));
  entries.push(...entries.slice(0, 24).map((entry, i) => ({ ...entry, id: String(49 + i), song: `Different title${i}` })));
  assertProfile('fixture', entries);
  assert.throws(() => assertProfile('fixture', entries.map((entry, i) => ({ ...entry, apiArtistId: String(Math.floor(i / 3)) }))));
  assert.throws(() => assertProfile('fixture', entries.map((entry, i) => ({ ...entry, apiArtistId: String(i) }))));
  assert.throws(() => assertProfile('fixture', [...entries.slice(0, -1), entries[0]]));
  for (const variant of ['Song (Live)', 'Song (Ao Vivo em São Paulo)', 'Song (Acústico)', 'Song -2011 Remaster', 'Song (Alternate Take2)']) {
    assert.ok(titlesOverlap('Song', variant, 'jazz'), `Edition helper missed${variant}`);
  }
  assert.ok(titlesOverlap('Zambi (Live)', 'Estatuinha / Zambi', 'bossa_nova'));
  assert.equal(titlesOverlap('Violin Concerto: I. Allegro', 'Violin Concerto: II. Andante', 'classical'), false);
  assert.equal(titlesOverlap('Étude No.1', 'Étude No.2', 'classical'), false);
  assert.equal(titlesOverlap('Must the Devil Have All the Good Tunes?: III. Piú mosso: Obsession / Swing', 'Swing', 'classical'), false);
  assert.equal(titlesOverlap('Concerto for Piano: I. - (Live at Symphony Hall, Boston /2019)', '2019', 'classical'), false);
  assert.ok(titlesOverlap('Concerto for Piano: I.', 'Concerto for Piano: I. - (Live at Symphony Hall, Boston /2019)', 'classical'));
  assert.equal(titlesOverlap('A Song (From Album /2019)', '2019', 'folk'), false);
  assert.equal(canonicalHash({ artist: 'José', data: { a: 1, b: 2 } }), canonicalHash({ data: { b: 2, a: 1 }, artist: 'Jose\u0301' }));
  const original = { artist: 'José', checkedAt: '2026-12-09T13:00:00Z', previewCheck: { sha256: 'unchanged' } };
  preservedProof({ ...original, coverCheck: { independentlyChecked: true } }, original);
  assert.throws(() => preservedProof({ ...original, checkedAt: '2026-12-09T14:00:00Z' }, original));
  const relations = { identityAliases: [], performerMemberships: [], recordingParticipants: [] };
  preservedRelations(relations, relations);
  assert.throws(() => preservedRelations({ ...relations, identityAliases: [{ artist: 'A', canonicalArtist: 'B' }] }, relations));
  assert.throws(() => dated(new Date(Date.now() + 60000).toISOString(), 'future fixture', true));
  const lookup = { country: 'us', url: 'https://itunes.apple.com/lookup?country=us&id=10', status: 200, results: [{ kind: 'song', trackId: 10 }] };
  lookupEnvelope(lookup, 'fixture');
  assert.throws(() => lookupEnvelope({ ...lookup, country: 'br' }, 'fixture'));
  assert.throws(() => lookupEnvelope({ ...lookup, results: [{ kind: 'song', trackId: 11 }] }, 'fixture'));
  assert.throws(() => appleRecordingId('https://music.apple.com/us/artist/name/123?i=456'));
  assert.throws(() => appleRecordingId('https://music.apple.com/us/album/name/123'));
  assert.equal(appleRecordingId('https://music.apple.com/us/album/name/123?i=456'), '456');
  return true;
}

async function loadEvidence() {
  const metadata = new Map(), media = new Map(), covers = new Map(), playlists = new Map();
  const add = (map, key, item) => map.set(key, [...(map.get(key) || []), item]);
  for (const folder of [path.join(PRIVATE, 'baseline-snapshots'), path.join(PRIVATE, 'snapshots')]) {
    for (const name of await fs.readdir(folder)) {
      if (!name.endsWith('.json')) continue;
      const file = path.join(folder, name);
      if (name.startsWith('lookup-')) {
        const snapshot = await json(file);
        lookupEnvelope(snapshot, name);
        for (const row of snapshot.results || []) if (row.kind === 'song') add(metadata, `${snapshot.country}:${row.trackId}`, { row, checkedAt: snapshot.checkedAt });
      } else if (name.startsWith('preview-check-')) {
        const receipt = await json(file); add(media, receipt.url, receipt);
      } else if (name.startsWith('cover-check-')) {
        const receipt = await json(file); add(covers, receipt.url, receipt);
      } else if (folder.endsWith('/snapshots') && name.startsWith('playlist-')) {
        const receipt = await json(file), bytes = await fs.readFile(file.replace(/\.json$/, '.html'));
        assert.equal(hash(bytes), receipt.htmlSha256, `${name}: retained HTML bytes changed`);
        const schemas = [...bytes.toString('utf8').matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
          .flatMap(match => { const value = JSON.parse(match[1]); return Array.isArray(value) ? value : [value, ...(value['@graph'] || [])]; });
        const playlist = schemas.find(item => item['@type'] === 'MusicPlaylist' && Array.isArray(item.track));
        assert.ok(playlist, `${name}: actual JSON-LD playlist missing`);
        assert.ok(playlist.url.endsWith('/' + receipt.playlistId));
        assert.equal(playlist.name, receipt.name);
        assert.equal(playlist.author.name, receipt.author);
        assert.match(playlist.author.name, /^Apple Music\b/);
        playlists.set(receipt.playlistId, { receipt, playlist });
      }
    }
  }
  return { metadata, media, covers, playlists };
}

function validateRecording(record, style, universe, evidence) {
  const { row, proof } = record, where = `${style}/${row?.recording_id}`;
  assert.equal(row.style, style); assert.equal(proof.style, style); assert.equal(row.universe, universe);
  assert.equal(row.source, 'web_genres_reviewed_20261209');
  assert.match(proof.appleTrackId, /^[1-9]\d*$/); assert.equal(proof.provider, 'apple_music');
  assert.equal(row.recording_id, `apple_music:${proof.appleTrackId}`); assert.equal(row.recording_id, proof.recordingId);
  assert.equal(appleRecordingId(row.source_url), proof.appleTrackId); assert.equal(row.source_url, proof.recordingUrl);
  assert.equal(identity(row.artist), identity(proof.artist)); assert.equal(identity(row.song), identity(proof.song));
  const candidates = evidence.metadata.get(`${proof.itunesCountry}:${proof.appleTrackId}`) || [];
  const observation = candidates.find(item => item.checkedAt === proof.providerMetadata?.checkedAt);
  assert.ok(observation, `${where}: exact raw lookup/date missing`);
  dated(observation.checkedAt, `${where}metadata`, true);
  const provider = observation.row;
  assert.ok(Number.isSafeInteger(provider.artistId) && provider.artistId > 0);
  assert.equal(proof.artistExternalId, String(provider.artistId), `${where}: forged/misbound API mainArtistID`);
  assert.equal(canonicalJson(row.artist), canonicalJson(provider.artistName));
  assert.equal(canonicalJson(row.song), canonicalJson(provider.trackName));
  assert.equal(String(provider.trackId), proof.appleTrackId);
  assert.equal(appleRecordingId(provider.trackViewUrl), proof.appleTrackId);
  assert.equal(row.preview_url, provider.previewUrl); assert.equal(row.preview_url, proof.previewUrl);
  assert.equal(row.cover_art_url, provider.artworkUrl100); assert.equal(row.cover_art_url, proof.providerMetadata.coverArtUrl);
  const tags = new Set(String(row.source_tags).split(';'));
  for (const tag of [...REQUIRED_TAGS, 'bpm_unknown', 'vocals_unknown']) assert.ok(tags.has(tag), `${where}: missing${tag}`);
  assert.deepEqual([...proof.requiredTags].sort(), [...REQUIRED_TAGS].sort());
  assert.equal(tags.has('audio_browser_verified'), false, `${where}: offline decoding is not browser playback`);
  for (const field of ['bpm', 'bpm_exact', 'tempo', 'energy', 'vocals', 'context']) assert.ok(row[field] === undefined || row[field] === '', `${where}: invented${field}`);
  dated(proof.checkedAt, `${where}original proof date`); // Immutable event, not rewritten for freshness.
  const membership = proof.editorialMembership, entry = evidence.playlists.get(membership.playlistId);
  assert.ok(entry, `${where}: raw editorial HTML missing`);
  dated(entry.receipt.checkedAt, `${where}editorial receipt`, true);
  assert.equal(membership.checkedAt, entry.receipt.checkedAt);
  assert.equal(membership.htmlSha256, entry.receipt.htmlSha256);
  assert.equal(membership.author, entry.playlist.author.name);
  assert.equal(membership.playlistName, entry.playlist.name);
  assert.equal(row.genre_evidence_url, proof.evidenceUrl); assert.equal(proof.evidenceUrl, entry.playlist.url);
  assert.equal(membership.recordingId, row.recording_id);
  assert.equal(appleRecordingId(membership.recordingUrl), proof.appleTrackId);
  assert.ok(Number.isInteger(membership.position) && membership.position > 0);
  const actualTrack = entry.playlist.track[membership.position - 1];
  assert.ok(actualTrack, `${where}: JSON-LD position out of range`);
  assert.equal(appleRecordingId(actualTrack.url), proof.appleTrackId, `${where}: wrong track at raw JSON-LD position`);
  assert.equal(identity(actualTrack.name), identity(row.song), `${where}: editorial title/version changed`);
  const preview = https(row.preview_url, where);
  assert.equal(preview.origin, 'https://audio-ssl.itunes.apple.com');
  assert.match(preview.pathname, /^\/itunes-assets\/AudioPreview/); assert.ok(!preview.search && !preview.hash);
  const check = proof.previewCheck;
  assert.equal(check.httpStatus, 200); assert.match(check.contentType, /^audio\//i);
  assert.ok(check.bytes >= 4096); assert.match(check.sha256, SHA256);
  assert.equal(check.decode.succeeded, true); assert.ok(check.decode.durationSec >= 1 && check.decode.durationSec <= 95);
  assert.ok(check.decode.decodedBytes >= 44100); assert.match(check.decode.method, /afconvert/);
  assert.equal(check.browserPlaybackVerified, false);
  const media = (evidence.media.get(row.preview_url) || []).find(receipt => receipt.sha256 === check.sha256 && NOW - Date.parse(receipt.checkedAt) < MAX_AGE);
  assert.ok(media, `${where}: no fresh matching HTTP/body/PCM receipt`);
  dated(media.checkedAt, `${where}preview receipt`, true);
  assert.equal(media.httpStatus, 200); assert.equal(media.bytes, check.bytes); assert.equal(media.contentType, check.contentType);
  assert.deepEqual(media.decode, check.decode);
  const coverUrl = https(row.cover_art_url, where);
  assert.ok(coverUrl.hostname.endsWith('.mzstatic.com'));
  const coverCheck = proof.coverCheck;
  assert.equal(coverCheck.url, row.cover_art_url); assert.equal(coverCheck.httpStatus, 200);
  assert.match(coverCheck.contentType, /^image\//i); assert.match(coverCheck.sha256, SHA256); assert.ok(coverCheck.bytes >= 100);
  assert.equal(coverCheck.decode.succeeded, true); assert.ok(coverCheck.decode.width >= 50 && coverCheck.decode.height >= 50);
  assert.match(coverCheck.decode.method, /sips/); dated(coverCheck.checkedAt, `${where}cover receipt`, true);
  const cover = (evidence.covers.get(row.cover_art_url) || []).find(receipt => receipt.sha256 === coverCheck.sha256);
  assert.ok(cover, `${where}: missing matching image receipt`); dated(cover.checkedAt, `${where}external cover receipt`, true);
  assert.equal(cover.httpStatus, 200); assert.equal(cover.bytes, coverCheck.bytes); assert.deepEqual(cover.decode, coverCheck.decode);
  assert.match(cover.contentType, /^image\//i); assert.equal(cover.contentType, coverCheck.contentType, `${where}: cover content type disagrees with its image receipt`);
  const { checkedAt: _proofCoverDate, ...inlineCover } = coverCheck;
  const { checkedAt: _retainedCoverDate, ...retainedCover } = cover;
  assert.equal(canonicalHash(inlineCover), canonicalHash(retainedCover), `${where}: additive cover receipt changed`);
  return { id: row.recording_id, apiArtistId: String(provider.artistId), song: row.song, previewUrl: row.preview_url, coverUrl: row.cover_art_url };
}

async function main() {
  const helperCount = helperChecks();
  const evidence = await loadEvidence();
  const audit = await json(path.join(PRIVATE, 'final-package-audit.json'));
  assert.equal(audit.passed, true); dated(audit.checkedAt, 'package audit', true);
  const expectedFiles = STYLES.map(style => `data/${style.replaceAll('_', '-')}-genre-reviewed-20261209.json`);
  assert.deepEqual(Object.keys(audit.catalogHashes).sort(), [...expectedFiles].sort());
  assert.equal(hash(canonicalJson(audit.catalogHashes)), audit.catalogHashManifestSha256, 'Package hash manifest changed');
  const profiles = [], baselineHashes = [], retainedHashes = [], globalIds = new Set(), globalArtists = new Set(), urls = new Set(), coverUrls = new Set();
  let protectedCount = 0;
  let sample = null;
  for (let index = 0; index < STYLES.length; index += 1) {
    const style = STYLES[index], file = expectedFiles[index], bytes = await fs.readFile(path.join(ROOT, file));
    assert.equal(hash(bytes), audit.catalogHashes[file], `${file}: data changed after package audit`);
    const data = JSON.parse(bytes);
    const baselineBytes = execFileSync('git', ['show', `${BASE}:${file}`], { cwd: ROOT, maxBuffer: 4000000 }); // Read-only, fixed commit; never HEAD.
    const baseline = JSON.parse(baselineBytes);
    assert.equal(baseline.records.length, 24, `${style}: original fixed-tree cohort changed`);
    assert.equal(data.version, 1); assert.equal(data.style, style);
    preservedRelations(data, baseline);
    const universe = baseline.records[0].row.universe;
    const recordsById = new Map(data.records.map(record => [record.row.recording_id, record]));
    assert.equal(recordsById.size, data.records.length);
    if (EXCEPTIONS[style]) assert.equal(recordsById.has(EXCEPTIONS[style].excludedRecordingId), false, 'Excluded overlapping Bossa medley returned');
    for (const original of baseline.records) {
      const id = original.row.recording_id, current = recordsById.get(id);
      assert.ok(current, `${style}/${id}: original recording removed`);
      const oldRowHash = canonicalHash(original.row), oldProofHash = canonicalHash(original.proof);
      assert.equal(canonicalHash(current.row), oldRowHash, `${style}/${id}: original row changed`);
      const proofHash = preservedProof(current.proof, original.proof);
      baselineHashes.push(`${style}:${id}:${oldRowHash}:${oldProofHash}`);
      retainedHashes.push(`${style}:${id}:${canonicalHash(current.row)}:${proofHash}`);
      protectedCount += 1;
    }
    const entries = data.records.map(record => validateRecording(record, style, universe, evidence));
    const profile = assertProfile(style, entries);
    assert.equal(profile.tracks, audit.styles[style].tracks); assert.equal(profile.mainArtistIds, audit.styles[style].mainArtistIds);
    assert.equal(profile.artistsWithTwo, audit.styles[style].artistsWithTwo); assert.equal(profile.maximumPerArtist, audit.styles[style].maximumPerArtist);
    profiles.push(profile);
    for (const entry of entries) { globalIds.add(entry.id); globalArtists.add(entry.apiArtistId); urls.add(entry.previewUrl); coverUrls.add(entry.coverUrl); }
    sample ||= { record: data.records[0], style, universe };
  }
  // Actual-record negative checks use retained evidence; no fixture is called playback.
  const changedArtist = structuredClone(sample.record); changedArtist.proof.artistExternalId = '999999999';
  assert.throws(() => validateRecording(changedArtist, sample.style, sample.universe, evidence), /API mainArtistID/);
  const changedCover = structuredClone(sample.record); changedCover.proof.coverCheck.sha256 = '0'.repeat(64);
  assert.throws(() => validateRecording(changedCover, sample.style, sample.universe, evidence), /image receipt/);
  const changedBody = structuredClone(sample.record); changedBody.proof.previewCheck.sha256 = '0'.repeat(64);
  assert.throws(() => validateRecording(changedBody, sample.style, sample.universe, evidence), /HTTP\/body\/PCM receipt/);
  const changedCoverType = structuredClone(sample.record); changedCoverType.proof.coverCheck.contentType = sample.record.proof.coverCheck.contentType === 'image/png' ? 'image/jpeg' : 'image/png';
  assert.throws(() => validateRecording(changedCoverType, sample.style, sample.universe, evidence), /cover content type/);
  assert.equal(protectedCount, 576); assert.equal(hash(baselineHashes.sort().join('\n')), hash(retainedHashes.sort().join('\n')));
  const total = profiles.reduce((sum, item) => sum + item.tracks, 0);
  assert.equal(total, 1725); assert.equal(total, audit.catalogRows); assert.equal(protectedCount, audit.preservedOriginalRows);
  assert.equal(globalIds.size, audit.uniqueAppleTrackIds); assert.equal(globalArtists.size, audit.uniqueMainArtistIds);
  assert.equal(urls.size, audit.uniquePreviewUrls); assert.equal(coverUrls.size, audit.uniqueCoverUrls);
  console.log(JSON.stringify({ passed: true, baselineCommit: BASE, originalRecordsPreserved: protectedCount,
    originalNfkcRowProofManifestSha256: hash(baselineHashes.sort().join('\n')), helperChecks: helperCount, actualRecordNegativeChecks: 4,
    styles: profiles.length, records: total, uniqueProviderRecordingIds: globalIds.size, uniqueMainArtistIds: globalArtists.size,
    packageManifestSha256: audit.catalogHashManifestSha256, narrowExceptions: EXCEPTIONS, profiles,
    evidence: 'Offline raw lookup artist/track IDs, actual HTML JSON-LD positions, immutable baseline and retained HTTP/body/PCM/image receipts. No network, decoding or browser playback performed.' }));
}

if (process.argv.includes('--help')) console.log('Usage: node scripts/test-web-genre-depth-profile.mjs [--self-test]\nRequires the fixed Gitbasef79c7cfd tree and .vercel/genre-depth-audit-20261209/{baseline-snapshots,snapshots,final-package-audit.json}. Reads only; receipts must be less than24hours old. Does not claim current provider availability or browser playback.');
else if (process.argv.includes('--self-test')) console.log(JSON.stringify({ passed: true, helperChecks: helperChecks(), evidence: 'Synthetic counting/identity helper checks only; no catalog or playback acceptance.' }));
else main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
