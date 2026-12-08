import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Cached, issuing-label metadata only. Signed streams stay in the ignored audit
// folder and are never shipped. A successful HTTP response is not audio proof.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = path.join(root, '.vercel/depth-20261208/psy');
const source = 'style_depth_reviewed_20261208';
const metadata = JSON.parse(await fs.readFile(path.join(work, 'albums.json'), 'utf8'));
const releases = [
  ['dark_progressive', 'zenon-records-10-years', 'Zenon Records', 'darkprog'],
  ['dark_progressive', 'the-new-breed-vol-7', 'Zenon Records', 'darkprog'],
  ['forest_psy', 'wandering-in-the-woods', 'Patronus Records', 'forestpsy'],
  ['dark_experimental', 'ep-4', 'Absolut Shit Records', 'experimental darkpsy'],
  ['dark_experimental', 'ep-5', 'Absolut Shit Records', 'experimental darkpsy'],
  ['dark_experimental', 'ep-6', 'Absolut Shit Records', 'experimental darkpsy'],
  ['dark_experimental', 'ep-9', 'Absolut Shit Records', 'experimental darkpsy'],
  ['dark_experimental', 'ep-10', 'Absolut Shit Records', 'experimental darkpsy'],
  ['dark_experimental', 'in-medias-resonance', 'Absolut Shit Records', 'experimental darkpsy', 2],
  ['dark_experimental', 'eclecticism', 'Absolut Shit Records', 'experimental darkpsy', 2],
  ['twilight_psy', 'v-a-twilight-core-vol-3-compiled-by-ishikawa', 'Phonix Records', 'twilight psytrance'],
  ['full_on', 'in-goa-presents-the-br-full-on-club', 'TIP Records', 'psytrance goatrance full on']
];
const participants = {
  'Hellquist vs Pspiralife': ['Hellquist', 'Pspiralife'],
  'Pspiralife::From The Womb (Shadow Fx RMX)': ['Pspiralife', 'Shadow Fx'],
  'Electrypnose::Micious (Pspiralife "Alien Contact" RMX)': ['Electrypnose', 'Pspiralife'],
  'Grouch::Switch Arms (HypoGeo RMX)': ['Grouch', 'HypoGeo'],
  'Delp::Butchers Dream of Life (Cindervomit Rmx)': ['Delp', 'CinderVOMIT'],
  'Yoshua EM::Miranda (CinderVOMIT rmx)': ['Yoshua EM', 'CinderVOMIT'],
  'Samyaza ft. Luuli': ['Samyaza', 'Luuli'],
  'Ionkhe::Unacceptable (Stack Rack RMX)': ['Ionkhe', 'Stack Rack'],
  'Earworm vs. Reborn': ['Earworm', 'Reborn']
};
const candidates = [];
for (const [style, slug, label, tag, limit] of releases) {
  const album = metadata.find(album => new URL(album.url).pathname === `/album/${slug}` && !album.error);
  assert.ok(album, `Missing cached official release ${slug}`);
  assert.ok(album.tags.includes(tag), `Missing issuing-label genre tag ${tag}`);
  for (const track of album.tracks.slice(0, limit || Infinity)) {
    if (!track.file?.['mp3-128'] || !track.title_link?.startsWith('/track/')) continue;
    const title = track.title.replace(/^\d+\.\s*/, '');
    const split = title.indexOf(' - ');
    const artist = (track.artist || (split >= 0 ? title.slice(0, split) : album.artist)).trim().replace(/\s{2,}/g, ' ');
    const song = (split >= 0 ? title.slice(split + 3) : title).trim();
    assert.ok(artist && song && !/^v\/a|various|records$/i.test(artist));
    const id = String(track.id);
    const url = new URL(track.title_link, album.url).href;
    const row = {
      style, artist, song, label, bandcamp_track_id: id, bandcamp_track_url: url,
      recording_id: `bandcamp:${id}`, source_url: url, genre_evidence_url: album.url,
      cover_art_url: `https://f4.bcbits.com/img/a${album.art}_10.jpg`,
      release_date: new Date(album.date).toISOString().slice(0, 10),
      duration_sec: String(Math.round(track.duration)), artist_genre: tag,
      confidence: 'high', source,
      source_tags: `recording_identity_verified;publisher_recording_genre_verified;${source};bpm_unknown;vocals_unknown`
    };
    const proof = {
      style, artist, song, recordingId: row.recording_id, provider: 'bandcamp', bandcampTrackId: id,
      recordingUrl: url, evidenceUrl: album.url,
      evidenceLabel: `${label} · ${album.album}`,
      evidenceNote: `The issuing label tags this exact release "${tag}"; track credit, exact edition, ID and official stream are bound by its published track list. No BPM inferred.`,
      requiredTags: ['recording_identity_verified', 'audio_browser_verified', 'publisher_recording_genre_verified', source]
    };
    if (style === 'twilight_psy' && artist === 'Tickets' && song === 'Technical Tickets') {
      row.bpm = '152'; proof.bpmExact = 152;
      row.source_tags = row.source_tags.replace('bpm_unknown', 'bpm_publisher_verified');
      proof.evidenceNote = 'The issuing label explicitly publishes 152 BPM for this recording in its release description; no BPM inferred.';
    }
    const names = participants[`${artist}::${song}`] || participants[artist] || artist.split(/\s+(?:&|vs\.?|and)\s+/i);
    candidates.push({ row, proof, participants: names.length > 1 ? names : [], stream: track.file['mp3-128'] });
  }
}
await fs.writeFile(path.join(work, 'candidates.json'), JSON.stringify(candidates, null, 2) + '\n');
console.log(JSON.stringify({ stage: 'candidates', count: candidates.length }));

if (process.argv.includes('--verify-audio')) {
  const { chromium } = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.setContent('<!doctype html><audio id="audio" controls preload="none"></audio><button id="play">Play exact official stream</button><script>play.onclick=()=>audio.play().catch(e=>window.playError=e.name)</script>');
  const results = [];
  try {
    for (const item of candidates) {
      await page.evaluate(({ id, url }) => {
        const audio = document.getElementById('audio'); audio.pause(); audio.removeAttribute('src'); audio.load();
        audio.src = url; audio.dataset.id = id; audio.muted = false; audio.volume = 0.25; window.playError = null;
      }, { id: item.proof.recordingId, url: item.stream });
      await page.locator('#play').click();
      let ok = true;
      try {
        await page.waitForFunction(({ id, url }) => {
          const a = document.getElementById('audio');
          return a.dataset.id === id && a.currentSrc === url && !a.paused && !a.muted && a.volume > 0 && a.currentTime >= 1.1 && a.played.length > 0 && a.played.end(a.played.length - 1) >= 1.1;
        }, { id: item.proof.recordingId, url: item.stream }, { timeout: 10000 });
      } catch { ok = false; }
      const media = await page.evaluate(() => {
        const a = document.getElementById('audio');
        return { currentTime: a.currentTime, played: a.played.length, currentSrc: a.currentSrc, paused: a.paused, muted: a.muted, volume: a.volume, readyState: a.readyState, error: a.error?.code, playError: window.playError };
      });
      await page.evaluate(() => { audio.pause(); audio.removeAttribute('src'); audio.load(); });
      results.push({ style: item.row.style, artist: item.row.artist, song: item.row.song, recordingId: item.proof.recordingId, stream: item.stream, ok, media, checkedAt: new Date().toISOString() });
      await fs.writeFile(path.join(work, 'audio-browser-results.json'), JSON.stringify({ engine: 'chromium', method: 'Actual official Bandcamp stream, one browser/page, explicit click, unmuted progression >=1.1s and matching source/recording ID. No media fixtures; playback is stopped after the short probe. Total network bytes are not measured by this collector.', results }, null, 2) + '\n');
      console.log(JSON.stringify({ stage: 'audio', index: results.length, total: candidates.length, style: item.row.style, artist: item.row.artist, ok, seconds: media.currentTime }));
    }
  } finally { await context.close(); await browser.close(); }
}

if (process.argv.includes('--write-approved')) {
  const audio = JSON.parse(await fs.readFile(path.join(work, 'audio-browser-results.json'), 'utf8'));
  for (const style of new Set(candidates.map(item => item.row.style))) {
    const records = [], recordingParticipants = [];
    for (const item of candidates.filter(item => item.row.style === style)) {
      const played = audio.results.find(result => result.ok && result.recordingId === item.proof.recordingId && result.stream === item.stream && result.media.currentTime >= 1.1);
      if (!played) continue;
      const row = { ...item.row, source_tags: `${item.row.source_tags};audio_browser_verified` };
      records.push({ row, proof: { ...item.proof, audioVerifiedAt: played.checkedAt, audioVerifiedSeconds: played.media.currentTime } });
      if (item.participants.length) recordingParticipants.push({ artist: row.artist, song: row.song, recordingId: row.recording_id, participants: item.participants });
    }
    const identityAliases = style === 'dark_experimental' ? [{ artist: 'Yoshua E.M.', canonicalArtist: 'Yoshua EM', evidenceUrl: 'https://asrecords.bandcamp.com/album/ep-6' }] : [];
    const payload = { version: 1, style, records, identityAliases, performerMemberships: [], recordingParticipants };
    await fs.writeFile(path.join(root, `data/${style}-depth-reviewed-20261208.json`), JSON.stringify(payload, null, 2) + '\n');
    console.log(JSON.stringify({ stage: 'approved', style, recordings: records.length, artistCredits: new Set(records.map(item => item.row.artist.toLowerCase())).size }));
  }
}
