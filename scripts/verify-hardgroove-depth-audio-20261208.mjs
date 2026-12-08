// Bounded playback receipts for exact recordings published by Ben Sims and Perc Trax.
// Input: cached primary HTML/metadata in .vercel/depth-20261208; no search requests.
// Never writes signed streams or complete recordings to the published data package.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, '.vercel/depth-20261208/hardgroove');
const style = 'hardgroove_techno', source = 'style_depth_reviewed_20261208';
const maxBytes = 196608, checkedAt = new Date().toISOString();
const tralbum = JSON.parse(await fs.readFile(path.join(out, 'hardgroove-originals-tralbum.json'), 'utf8'));
const html = await fs.readFile(path.join(out, 'hardgroove-originals.html'), 'utf8');
const tags = [...html.matchAll(/<a[^>]+class="tag"[^>]*>([^<]+)<\/a>/g)].map(m => m[1]);
assert.equal(tralbum.current.title, 'Hardgroove Originals Vol. 1');
assert.ok(tags.includes('hardgroove') && tags.includes('techno'));
const publisher = {
  url: 'https://bensims.bandcamp.com/album/hardgroove-originals-vol-1',
  label: 'Ben Sims', title: tralbum.current.title, albumId: String(tralbum.id),
  artId: tralbum.art_id, releaseDate: tralbum.album_release_date,
  tags, evidenceKind: 'publisher_editorial_compilation',
  evidenceBasis: 'The official publisher names this four-track compilation Hardgroove Originals and tags it hardgroove and techno.',
  tracks: tralbum.trackinfo
};
const observations = JSON.parse(await fs.readFile(path.join(root, '.vercel/depth-20261208/techno/publisher-observations.json'), 'utf8'));
const redhead = observations.find(o => o.url === 'https://perctrax.bandcamp.com/album/running-in-circles');
assert.ok(redhead?.tags.includes('hardgroove techno'));
assert.equal(redhead.tracks.length, 1);
const publishers = [publisher, {
  ...redhead,
  evidenceKind: 'publisher_release_tags_and_description',
  evidenceBasis: 'The issuing label tags this single hardgroove techno and describes its artist as groove based percussive techno.'
}];
const wanted = new Set(['Ben Sims', 'Mark Broom', 'Mark Williams', 'Steve Redhead']);
const candidates = [];
for (const p of publishers) for (const track of p.tracks) {
  const artist = track.artist || p.artist;
  if (!wanted.has(artist)) continue; // Roku is omitted pending alias review, not counted as another artist.
  assert.ok(track.id && track.file?.['mp3-128'] && track.title_link.startsWith('/track/'));
  assert.ok(!track.album_preorder && !track.unreleased_track && track.duration > 120);
  const prefix = artist + ' - ';
  const song = track.title.startsWith(prefix) ? track.title.slice(prefix.length) : track.title;
  candidates.push({ artist, song, track, publisher: p, recordingUrl: new URL(track.title_link, p.url).href });
}
assert.equal(candidates.length, 4);
let cached = [];
if (process.argv.includes('--reuse-audio')) {
  try { cached = JSON.parse(await fs.readFile(path.join(out, 'native-provider-audio-observations.json'), 'utf8')); } catch {}
}
const { chromium } = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const passed = [], pending = [];
let providerLimited = false;
try {
  const page = await browser.newPage();
  await page.setContent('<audio id="sample" muted></audio>');
  for (const c of candidates) {
    try {
      const existing = cached.find(r => r.recordingId === 'bandcamp:' + c.track.id && r.recordingUrl === c.recordingUrl &&
        r.artist === c.artist && r.song === c.song && r.verification?.currentTimeAfter >= 0.55 && r.verification?.httpStatus === 206);
      if (existing) { passed.push({ ...c, verification: existing.verification }); continue; }
      if (providerLimited) throw Error('Stopped after provider rate limit or challenge');
      const response = await fetch(c.track.file['mp3-128'], {
        headers: { Range: `bytes=0-${maxBytes - 1}` }, signal: AbortSignal.timeout(15000), redirect: 'error'
      });
      if ([403, 429].includes(response.status)) providerLimited = true;
      const range = response.headers.get('content-range') || '', type = response.headers.get('content-type') || '';
      if (response.status !== 206 || !range.startsWith(`bytes 0-${maxBytes - 1}/`) ||
          Number(range.split('/')[1]) <= maxBytes || Number(response.headers.get('content-length')) !== maxBytes || !type.startsWith('audio/')) {
        await response.body?.cancel(); throw Error('No bounded audio sample: HTTP ' + response.status);
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.length, maxBytes);
      const audio = await page.evaluate(async ({ base64, type }) => {
        const a = document.getElementById('sample');
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type }));
        a.src = url; a.muted = true;
        return new Promise(resolve => {
          let finished = false;
          const done = ok => {
            if (finished) return; finished = true; clearTimeout(timer);
            const result = { ok, currentTime: a.currentTime, readyState: a.readyState, error: a.error?.code || null };
            a.pause(); a.removeAttribute('src'); a.load(); URL.revokeObjectURL(url);
            a.ontimeupdate = a.onerror = null; resolve(result);
          };
          const timer = setTimeout(() => done(false), 9000);
          a.onerror = () => done(false); a.ontimeupdate = () => { if (a.currentTime >= 0.55) done(true); };
          a.play().catch(() => done(false));
        });
      }, { base64: bytes.toString('base64'), type });
      assert.ok(audio.ok && audio.currentTime >= 0.55 && !audio.error, JSON.stringify(audio));
      const verification = {
        kind: 'native-provider-sample', checkedAt, httpStatus: 206, contentType: type, bytes: bytes.length,
        contentRange: range, sha256: createHash('sha256').update(bytes).digest('hex'), browser: 'chromium',
        currentTimeBefore: 0, currentTimeAfter: audio.currentTime, readyState: audio.readyState,
        mediaError: audio.error, widgetTested: false
      };
      passed.push({ ...c, verification });
      console.log(JSON.stringify({ artist: c.artist, song: c.song, trackId: c.track.id, audioSeconds: audio.currentTime }));
    } catch (error) {
      pending.push({ artist: c.artist, song: c.song, recordingId: 'bandcamp:' + c.track.id, recordingUrl: c.recordingUrl, reason: error.message });
      console.log(JSON.stringify({ artist: c.artist, pending: error.message }));
    }
  }
} finally { await browser.close(); }
await fs.writeFile(path.join(out, 'native-provider-audio-observations.json'), JSON.stringify(passed.map(c => ({
  artist: c.artist, song: c.song, recordingId: 'bandcamp:' + c.track.id, recordingUrl: c.recordingUrl, verification: c.verification
})), null, 2));
const records = passed.map(c => {
  const p = c.publisher, id = String(c.track.id);
  const requiredTags = [source, 'recording_identity_verified', 'audio_browser_verified', 'publisher_recording_genre_verified'];
  const row = {
    style, artist: c.artist, song: c.song, label: p.label, bandcamp_track_url: c.recordingUrl,
    bandcamp_track_id: id, cover_art_url: `https://f4.bcbits.com/img/a${p.artId}_5.jpg`,
    release_date: new Date(p.releaseDate).toISOString().slice(0, 10), duration_sec: String(Math.round(c.track.duration)),
    artist_genre: 'hardgroove techno — publisher release evidence', confidence: 'high',
    genre_evidence_url: p.url, source_url: c.recordingUrl, recording_id: 'bandcamp:' + id,
    source_tags: [...requiredTags, 'bpm_unknown', 'vocals_unknown'].join(';'), source
  };
  const proof = {
    style, artist: row.artist, song: row.song, recordingUrl: row.source_url, evidenceUrl: row.genre_evidence_url,
    recordingId: row.recording_id, provider: 'bandcamp', evidenceLabel: p.label + ' · ' + p.title,
    bandcampTrackId: id, bandcampAlbumId: String(p.albumId), requiredTags, checkedAt,
    releaseTitle: p.title, publisherTags: p.tags, evidenceKind: p.evidenceKind, evidenceBasis: p.evidenceBasis,
    publisherTrackTitle: c.track.title, releaseTrackId: id, releaseTrackUrl: c.recordingUrl,
    audioVerification: c.verification
  };
  return { row, proof };
});
const payload = { version: 1, style, records, identityAliases: [], performerMemberships: [], recordingParticipants: [] };
const report = {
  checkedAt, source, recordings: records.length, artistNames: records.map(r => r.row.artist), pending,
  rangeBytes: maxBytes, widgetTested: false,
  unmodifiedLegacyPending: { artist: 'Danilo Vigorito', song: 'Imaginary Boy', reason: 'No primary exact playable recording route established; third-party uploads and search URLs not accepted.' }
};
await fs.writeFile(path.join(out, 'audio-and-depth-report.json'), JSON.stringify(report, null, 2));
assert.equal(pending.length, 0, 'Do not publish a partially failed recovery package');
assert.equal(records.length, 4);
await fs.writeFile(path.join(root, 'data/hardgroove-audio-reviewed-20261208.json'), JSON.stringify(payload, null, 2) + '\n');
console.log(JSON.stringify(report));
