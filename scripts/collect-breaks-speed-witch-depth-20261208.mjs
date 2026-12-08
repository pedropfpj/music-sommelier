import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Build only these three reviewed catalogs. Public metadata is cached separately;
// no signed Bandcamp stream URL or unplayed preview is shipped in the payload.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = path.join(root, '.vercel/depth-20261208/breaks-speed-witch');
const source = 'style_depth_reviewed_20261208';
const read = async name => JSON.parse(await fs.readFile(path.join(work, name), 'utf8'));
const normalized = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const albums = [
  { id: 1061231740, style: 'psybreaks', title: 'The Best of Psybreaks', label: 'Breaks.SK Records', evidenceUrl: 'https://music.apple.com/us/album/the-best-of-psybreaks/1061231740' },
  { id: 1460715682, style: 'psybreaks', title: 'The Best of Psybreaks, Vol. 2', label: 'Breaks.SK Records', evidenceUrl: 'https://music.apple.com/us/album/the-best-of-psybreaks-vol-2/1460715682' },
  { id: 1537685664, style: 'psybreaks', title: 'The Best of Psybreaks, Vol. 3', label: 'Breaks.SK Records', evidenceUrl: 'https://music.apple.com/us/album/the-best-of-psybreaks-vol-3/1537685664' },
  { id: 727974154, style: 'psybreaks', title: 'Particle Accelerator - EP', label: 'Broken Robot Records', evidenceUrl: 'https://brokenrobotrecords.bandcamp.com/album/particle-accelerator-ep', evidenceNote: 'The issuing label explicitly describes this three-track EP as psy-breaks.' },
  { id: 1548486991, style: 'speedcore', title: 'Speedcore Invasion, Vol. 4', label: 'KyokudoCore Records', evidenceUrl: 'https://kyokudocorerecords.bandcamp.com/album/kcrcd015-v-a-speedcore-invasion-vol-4', publisher: 'speed-invasion4-bandcamp.json', html: 'speed-invasion4.html', phrase: 'new Speedcore compilation' },
  { id: 1839415117, style: 'speedcore', title: 'Speedcore Invasion Vol. 2', label: 'KyokudoCore Records', evidenceUrl: 'https://kyokudocorerecords.bandcamp.com/album/kcrcd007-v-a-speedcore-invasion-vol-2', publisher: 'speed-invasion2-bandcamp.json', html: 'speed-invasion2.html', phrase: 'new Speedcore compilation' },
  { id: 1732468902, style: 'witch_house', title: 'The First Seal', label: 'Untitled Burial', evidenceUrl: 'https://untitledburial.bandcamp.com/album/the-first-seal', publisher: 'witch-first-seal-bandcamp.json', html: 'witch-first-seal.html', phrase: 'Witch House scene', evidenceNote: 'The issuer identifies this specific release as a compilation of artists from the Witch House scene; this is release evidence, not the broad Apple Electronic category.' }
];
const participantOverrides = {
  '1061231880': ['Kill Time', 'Booyah'],
  '1061231881': ['Wolfaktif', 'Vortecx'],
  '1061231886': ['SHROOMANIC', 'Lior Naar'],
  '1460715896': ['Inner Time', 'Innsexx'],
  '1537685668': ['Inner Time', 'Innsexx'],
  '1537685669': ['Seth', 'Innsexx'],
  '1537685671': ['Anonyms', 'Kill Time'],
  '1537685673': ['Lior Naar', 'Andy Faze'],
  '1548487541': ['Loffciamcore', 'Your Favorite Neighbor'],
  '1548487545': ['SYOTALOLIC FACTORY', 'Ryonatology BPM']
};
const rejectedIds = new Map([
  ['1548487537', 'Apple omits the Rough Edit qualifier present on the label recording; exact edition link is unresolved.'],
  ['1839415120', 'Apple credits Kurwastyle Project Remix, while the label credits Ranzor Remix; do not merge these editions.']
]);
await fs.mkdir(work, { recursive: true });
const candidates = [], rejected = [];
for (const release of albums) {
  const data = await read(`album-${release.id}.json`);
  const lookupCheckedAt = (await fs.stat(path.join(work, `album-${release.id}.json`))).mtime.toISOString();
  const album = data.results.find(item => item.wrapperType === 'collection');
  assert.equal(album?.collectionId, release.id);
  assert.equal(album.collectionName, release.title);
  let publisher;
  if (release.publisher) {
    publisher = await read(release.publisher);
    const html = await fs.readFile(path.join(work, release.html), 'utf8');
    assert.ok(html.toLowerCase().includes(release.phrase.toLowerCase()), `Missing precise publisher genre evidence: ${release.id}`);
    assert.ok(publisher?.trackinfo?.length);
  }
  for (const track of data.results.filter(item => item.kind === 'song')) {
    const id = String(track.trackId);
    if (rejectedIds.has(id)) { rejected.push({ id, reason: rejectedIds.get(id) }); continue; }
    const preview = new URL(track.previewUrl || 'https://invalid.local');
    if (preview.origin !== 'https://audio-ssl.itunes.apple.com' || !preview.pathname.startsWith('/itunes-assets/AudioPreview')) {
      rejected.push({ id, reason: 'Preview is absent or uses a legacy Apple path unsupported by the existing strict recording validator; that validator is preserved.' }); continue;
    }
    assert.equal(track.collectionId, release.id);
    let publisherTrack;
    if (publisher) {
      const wanted = normalized(track.trackName);
      const matches = publisher.trackinfo.filter(row => {
        const title = row.title.includes(' - ') ? row.title.slice(row.title.indexOf(' - ') + 3) : row.title;
        return normalized(title) === wanted;
      });
      // Spacing and a feat credit can differ between distributor and issuer.
      if (!matches.length) {
        const base = wanted.replace(/ feat .+$/, '');
        for (const row of publisher.trackinfo) {
          const title = row.title.includes(' - ') ? row.title.slice(row.title.indexOf(' - ') + 3) : row.title;
          if (normalized(title).replace(/ feat .+$/, '') === base) matches.push(row);
        }
      }
      if (matches.length !== 1) { rejected.push({ id, artist: track.artistName, song: track.trackName, reason: 'Publisher exact-title binding is ambiguous or missing.' }); continue; }
      publisherTrack = matches[0];
      if (Math.abs(Number(track.trackTimeMillis) / 1000 - Number(publisherTrack.duration)) > 3) {
        rejected.push({ id, artist: track.artistName, song: track.trackName, reason: 'Publisher and Apple durations differ by more than three seconds.' }); continue;
      }
    }
    const recordingUrl = new URL(track.trackViewUrl); recordingUrl.searchParams.delete('uo');
    const tags = ['recording_identity_verified', 'publisher_recording_genre_verified', source, 'bpm_unknown', 'vocals_unknown'];
    const row = {
      style: release.style, artist: track.artistName, song: track.trackName, label: release.label,
      preview_url: track.previewUrl, cover_art_url: track.artworkUrl100 || '',
      release_date: track.releaseDate?.slice(0, 10) || '', duration_sec: String(Math.round(track.trackTimeMillis / 1000)),
      artist_genre: `${release.style.replaceAll('_', ' ')} — primary publisher release evidence`, confidence: 'high',
      genre_evidence_url: release.evidenceUrl, source_url: recordingUrl.href,
      recording_id: `apple_music:${id}`, itunes_country: 'us', source_tags: tags.join(';'), source
    };
    const proof = {
      style: row.style, artist: row.artist, song: row.song, recordingUrl: row.source_url,
      evidenceUrl: release.evidenceUrl, recordingId: row.recording_id, provider: 'apple_music',
      evidenceLabel: `${release.label} · ${release.title}`, previewUrl: row.preview_url, itunesCountry: 'us', appleTrackId: id,
      requiredTags: ['recording_identity_verified', 'audio_browser_verified', 'publisher_recording_genre_verified', source],
      evidenceNote: release.evidenceNote || `The issuing catalog identifies this release explicitly as ${release.style.replaceAll('_', ' ')}.`,
      publisherTrackUrl: publisherTrack ? new URL(publisherTrack.title_link, release.evidenceUrl).href : undefined,
      publisherTrackId: publisherTrack ? String(publisherTrack.id) : undefined,
      appleArtistId: String(track.artistId), collectionId: String(release.id), metadataCheckedAt: lookupCheckedAt
    };
    candidates.push({ row, proof, participants: participantOverrides[id] || [] });
  }
}
await fs.writeFile(path.join(work, 'candidates.json'), JSON.stringify(candidates, null, 2) + '\n');
await fs.writeFile(path.join(work, 'rejected.json'), JSON.stringify(rejected, null, 2) + '\n');
console.log(JSON.stringify({ stage: 'candidates', counts: Object.fromEntries(['psybreaks', 'speedcore', 'witch_house'].map(style => [style, { recordings: candidates.filter(item => item.row.style === style).length, artistCredits: new Set(candidates.filter(item => item.row.style === style).map(item => item.row.artist.toLowerCase())).size }])), rejected }));

if (process.argv.includes('--verify-audio')) {
  const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || 'playwright');
  const browser = await playwright.chromium.launch();
  const context = await browser.newContext({ viewport: { width: 680, height: 240 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.setContent('<!doctype html><html><body><p id="label"></p><audio id="audio" controls preload="none"></audio><button id="play" type="button">Play exact preview</button><script>document.getElementById("play").onclick=()=>document.getElementById("audio").play().catch(e=>window.playError=e.name);</script></body></html>');
  const results = [];
  try {
    for (const item of candidates) {
      await page.evaluate(({ id, url, label }) => {
        const audio = document.getElementById('audio'); audio.pause(); audio.removeAttribute('src'); audio.load();
        audio.dataset.recordingId = id; audio.src = url; audio.muted = false; audio.volume = 0.7; audio.load();
        window.playError = null; document.getElementById('label').textContent = label;
      }, { id: item.proof.recordingId, url: item.proof.previewUrl, label: `${item.row.artist} — ${item.row.song}` });
      const started = Date.now();
      await page.locator('#play').click();
      let ok = true;
      try {
        await page.waitForFunction(({ id, url }) => {
          const audio = document.getElementById('audio');
          return audio.dataset.recordingId === id && audio.currentSrc === url && !audio.paused && !audio.muted && audio.volume > 0 && audio.currentTime >= 1.05 && audio.played.length > 0 && audio.played.end(audio.played.length - 1) >= 1.05;
        }, { id: item.proof.recordingId, url: item.proof.previewUrl }, { timeout: 10000 });
      } catch { ok = false; }
      const media = await page.evaluate(() => { const audio = document.getElementById('audio'); return { currentTime: audio.currentTime, played: audio.played.length, paused: audio.paused, muted: audio.muted, volume: audio.volume, readyState: audio.readyState, playError: window.playError, mediaError: audio.error?.code || null, currentSrc: audio.currentSrc, recordingId: audio.dataset.recordingId }; });
      results.push({ recordingId: item.proof.recordingId, previewUrl: item.proof.previewUrl, style: item.row.style, artist: item.row.artist, song: item.row.song, ok, ms: Date.now() - started, media, checkedAt: new Date().toISOString() });
      console.log(JSON.stringify({ stage: 'audio', id: item.proof.recordingId, style: item.row.style, artist: item.row.artist, ok, seconds: media.currentTime }));
    }
  } finally { await context.close(); await browser.close(); }
  await fs.writeFile(path.join(work, 'audio-browser-results.json'), JSON.stringify({ engine: 'chromium', method: 'Real official Apple media; one context, one audio element, explicit click, currentSrc and recording ID bound; audible progression >=1.05s.', pageErrors, results }, null, 2) + '\n');
}

if (process.argv.includes('--write-approved')) {
  const audio = await read('audio-browser-results.json');
  for (const style of ['psybreaks', 'speedcore', 'witch_house']) {
    const records = [], recordingParticipants = [], identityAliases = [];
    for (const item of candidates.filter(item => item.row.style === style)) {
      const verified = audio.results.find(result => result.ok && result.recordingId === item.proof.recordingId && result.previewUrl === item.proof.previewUrl && result.media.currentTime >= 1.05);
      if (!verified) continue;
      const row = { ...item.row, source_tags: item.row.source_tags + ';audio_browser_verified' };
      const proof = { ...item.proof, audioVerifiedAt: verified.checkedAt, audioVerifiedSeconds: verified.media.currentTime };
      records.push({ row, proof });
      if (item.participants.length) recordingParticipants.push({ artist: row.artist, song: row.song, recordingId: row.recording_id, participants: item.participants });
      if (style === 'witch_house') {
        const forms = { 'Dirty Paws': 'DIЯTY|PΔWS', 'Allicorn': 'ΔLLICΘRN', 'Clepsydra': 'ᑡlepsydra' };
        if (forms[row.artist]) identityAliases.push({ artist: forms[row.artist], canonicalArtist: row.artist, evidenceUrl: proof.publisherTrackUrl });
      }
    }
    const payload = { version: 1, style, records, identityAliases, performerMemberships: [], recordingParticipants };
    await fs.writeFile(path.join(root, `data/${style}-depth-reviewed-20261208.json`), JSON.stringify(payload, null, 2) + '\n');
    console.log(JSON.stringify({ stage: 'approved', style, recordings: records.length, artistCredits: new Set(records.map(item => item.row.artist.toLowerCase())).size }));
  }
}
