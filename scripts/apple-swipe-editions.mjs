// Resolve an edition against release evidence without equating provider IDs.
// No media requests. The selected ID still needs its own browser receipt.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { legacyEvidence, norm, parseLine, trackShape } from './apple-swipe-credits.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

const day = value => String(value || '').slice(0, 10);
const key = r => JSON.stringify([r.style, r.artist, r.song, Number(r.duration_sec), r.preview_url]);
let dated;

// Early exports also have a release date. A legacy label alone is never
// sufficient: require the original row, its media reference, the exact
// publication day and Apple's matching collection name. A curated anchor may
// have won the merge, so look up the source independently of its display label.
function datedSources(row) {
  if (!row.preview_url || row.bandcamp_track_id) return [];
  if (!dated) {
    dated = new Map();
    for (const version of [5, 6]) {
      const csv = 'data/verified_track_expansion_v' + version + '.csv';
      const lines = readFileSync(new URL('../' + csv, import.meta.url), 'utf8').split(/\r?\n/);
      const header = parseLine(lines[0]);
      for (let i = 1; i < lines.length; i++) {
        const values = parseLine(lines[i]);
        if (values.length !== header.length) continue;
        const r = Object.fromEntries(header.map((name, n) => [name, values[n]]));
        if (r.source !== 'verified_deezer_expansion_v' + version || !r.preview_url ||
            !r.label || !/^\d{4}-\d\d-\d\d$/.test(r.release_date) ||
            r.release_date.endsWith('-01-01') || !(Number(r.duration_sec) > 0)) continue;
        const k = key(r);
        if (!dated.has(k)) dated.set(k, []);
        dated.get(k).push({ csv, line: i + 1, name: r.label, day: r.release_date });
      }
    }
  }
  return dated.get(key(row)) || [];
}

// Keep the words, version markers, accents and numbers. Ignore spacing and
// typography around punctuation, as in "IZ-US" and "Iz - Us".
const typography = text => norm(text).replace(/[\u200b\u2060\ufeff]/g, '')
  .replace(/[‐‑]/g, '-').replace(/\s*([,.:;()&/?!-])\s*/g, '$1');

const creditSuffix = / \(feat\. ([^()[\]]+)\)$/i;
const releaseName = name => typography(String(name || '').replace(/ - (EP|Single)$/i, ''));
export function matchRelease(row, track) {
  if (norm(track.artistName) !== norm(row.artist) || !track.collectionName) return null;
  let guest;
  if (typography(track.trackName) !== typography(row.song)) {
    const suffix = track.trackName.match(creditSuffix);
    if (!suffix || typography(track.trackName.replace(creditSuffix, '')) !== typography(row.song) ||
      !/\p{L}/u.test(suffix[1]) || /\b(?:dub|mix|remix|edit|live|instrumental|radio|version|extended|remaster(?:ed)?)\b/i.test(suffix[1])) return null;
    guest = suffix[1];
  }
  const matchesAlbum = original => {
    if (!original) return false;
    const target = typography(original);
    if (releaseName(track.collectionName) === target) return true;
    // Some Apple singles repeat exactly the same featured billing in both
    // the collection title and the track credit.
    const base = track.collectionName.replace(/ - (EP|Single)$/i, '');
    return guest && norm(base.match(creditSuffix)?.[1]) === norm(guest) &&
      typography(base.replace(creditSuffix, '')) === target;
  };
  const documented = legacyEvidence(row)?.album;
  let origin;
  if (documented) {
    if (!matchesAlbum(documented)) return null;
    origin = { name: documented };
  } else {
    const history = datedSources(row);
    if (!history.length || !history.every(r => matchesAlbum(r.name) && r.day === day(track.releaseDate))) return null;
    origin = history[0];
  }
  return { origin, collection: track.collectionName, releaseDate: day(track.releaseDate), ...(guest && {guest}) };
}


// For a co-billed track, require a full participant token, the unmodified
// title, and the same documented release used for solo recordings. A generic
// Dance tag alone does not establish the style: the original row must still
// pass the runtime's independent style and tempo policies.
const jointStyles = new Map([
  ['Dance', 'afro_house ballroom_vogue_beats bass_house bassline big_room_house breakbeat chicago_house deep_techno detroit_techno disco_house dream_trance drumstep edm_trap electro_house electronic_dance_pop euphoric_hardstyle eurodance forest_psy frenchcore future_bass future_house gabber garage_house ghetto_house goa_trance halftime_bass hard_techno hardcore hardstyle hi_tech house jersey_club jump_up jungle liquid_dnb melodic_dubstep melodic_house melodic_techno neurofunk neurohop organic_house progressive_edm progressive_house progressive_psy progressive_trance psy_comercial ragga_jungle rawstyle reverse_bass slap_house speedcore tech_trance techno trap tribal_house tropical_house uk_garage'],
  ['Electronic', 'afro_house ambient big_room_techno breakbeat dark_psy detroit_techno drum_and_bass drumstep electro_house experimental_bass freeform funky_house future_bass future_garage gabber glitch_hop halftime_bass hard_techno hardgroove_techno hardstyle hardwave idm jackin_house jersey_club latin_house liquid_dnb melodic_house melodic_techno neurofunk neurohop organic_house outrun post_dubstep psycore riddim sambass techno trap uk_garage wave witch_house wonky'],
  ['House', 'bass_house disco_house funky_house jackin_house melodic_techno organic_house progressive_house soulful_house tech_house uk_garage'],
  ['Hardcore', 'frenchcore gabber hardcore hardstyle rawstyle terrorcore'],
  ['Techno', 'big_room_techno detroit_techno dub_techno hard_dance hard_techno mainstage_techno melodic_techno peak_time_techno techno'],
  ['Trance', 'balearic_trance dark_progressive dark_psy forest_psy freeform full_on full_on_morning full_on_night hi_tech progressive_psy psy_comercial psybreaks psycore psytrance tech_trance trance_uplifting twilight_psy vocal_trance'],
  ['Ambient', 'ambient'], ['Downtempo', 'psybient'], ['Baile Funk', 'brazilian_funk'], ['Disco', 'disco_house'],
  ['Dubstep', 'brostep experimental_bass'], ['Electronica', 'experimental_bass future_garage hardwave melodic_techno'],
  ["Jungle/Drum'n'bass", 'drum_and_bass jump_up liquid_dnb neurofunk ragga_jungle']
].map(([genre, styles]) => [genre, new Set(styles.split(' '))]));

function jointRelease(row, track) {
  if (!jointStyles.get(track.primaryGenreName)?.has(row.style) || norm(track.trackName) !== norm(row.song)) return null;
  const artists = norm(track.artistName).split(/, | & | feat\. | with | x | vs\.? /);
  if (artists.length < 2 || !artists.includes(norm(row.artist)) || new Set(artists).size !== artists.length ||
      artists.some(name => !/\p{L}/u.test(name) || /^(?:various artists|unknown(?: artist)?|n\/a)$/.test(name))) return null;
  const ref = legacyEvidence(row);
  if (ref?.contributors) {
    const original = ref.contributors.split(';').map(norm);
    if (!artists.every(name => original.includes(name))) return null;
  }
  const evidence = matchRelease(row, { ...track, artistName: row.artist });
  if (!evidence || (row.album_title && norm(row.album_title) !== norm(evidence.origin.name)) ||
      (row.release_title && norm(row.release_title) !== norm(evidence.origin.name))) return null;
  if (/^\d{4}-\d\d-\d\d$/.test(row.release_date) && day(track.releaseDate) !== row.release_date) return null;
  return { ...evidence, fullCredit: track.artistName };
}


// A small, closed list for punctuation and diacritics. Never strip symbols
// from arbitrary artist names, song titles, guest lists or version names.
// [style, artist, song, Apple artist, Apple title, artist ID, song ID, album ID]
const spellingReviews = [
  ["industrial_dance", "Front 242", "Masterhit, Pt. 1 & 2", "Front 242", "Masterhit, Pts. 1 & 2", 484849, 139886441, 139885347],
  ["ghettotech", "Mr. De'", "Sex On The Beach 2000", "Mr. Dé", "Sex On the Beach 2000", 212911371, 313437748, 313437685],
  ["speedcore", "Passenger of Shit", "Ate Her Pussy Clean", "Passenger of Shit", "Ate Her P***y Clean", 262642524, 1648536214, 1648535988],
  ["tech_house", "Prok and Fitch", "Indiance", "Prok & Fitch", "Indiance", 272778656, 1516970637, 1516970635],
  ["hi_tech", "Maramba", "Passageiro", "Marambá", "Passageiro", 931851331, 6794662446, 6794662445],
  ["hi_tech", "Maramba", "Terrafunda -180-", "Marambá", "Terrafunda -180-", 931851331, 1375234319, 1375234318],
  ["breakcore", "Venetian Snares", "Winnipeg Is A Frozen Shithole", "Venetian Snares", "Winnipeg Is A Frozen S******e", 27156818, 482452690, 482452689],
  ["forest_psy", "Pantomiman", "Cosmic Pussy", "Pantomiman", "Cosmic P***y", 374106071, 1234341120, 1234340708],
  ["atmospheric_jungle", "PFM", "The Mystics", "P.F.M.", "The Mystics", 137165306, 595861938, 595861771],
  ["ballroom_vogue_beats", "Byrell The Great", "Bubble Drip (feat. Kassandra Ebony, WARREN B., Princess Precious)", "Byrell The Great", "Bubble Drip (feat. Kassandra Ebony, WARREN B. & Princess Precious)", 975500894, 1128555942, 1128555728],
  ["dub_techno", "Basic Channel", "Q1.1/I", "Basic Channel", "Q1.1 I", 47295960, 276507497, 276507487],
  ["euphoric_hardstyle", "Brennan Heart", "Born & Raised (feat. Enina) (Official I AM HARDSTYLE Anthem 2020)", "Brennan Heart", "Born & Raised (feat. Enina) [Official I AM HARDSTYLE Anthem 2020]", 258174147, 1538772971, 1538771544],
  ["melodic_techno", "Patrice Baumel", "Serpent", "Patrice Bäumel", "Serpent", 214854277, 1716714985, 1716714981],
  ["microhouse", "Isolee", "Allowance", "Isolée", "Allowance", 4040057, 1784708964, 1784708682],
  ["microhouse", "Isolee", "Brazil.com", "Isolée", "Brazil.com", 4040057, 879083232, 879083057],
  ["microhouse", "Isolee", "Démon", "Isolée", "Démon", 4040057, 1783616593, 1783616587],
  ["microhouse", "Isolee", "Rest Encore", "Isolée", "Rest Encore", 4040057, 1783617000, 1783616587],
  ["microhouse", "Isolee", "Tout se complique", "Isolée", "Tout se complique", 4040057, 1783616996, 1783616587],
  ["psybient", "H.U.V.A. Network", ".Blank", "H.U.V.A. Network", "Blank", 26115248, 309105913, 309105906],
  ["psybient", "Shpongle", "A New Way To Say Hooray!", "Shpongle", "A New Way to Say \"Hooray!\"", 4695467, 5296655, 5296669],
  ["speedcore", "Noisekick", "Wij Zijn Nederland (feat. Mick Runs) (220BPM Edit)", "Noisekick", "Wij Zijn Nederland (feat. Mick Runs) [220BPM Edit]", 206394086, 1544303698, 1544303693]
];
function spellingReview(row) {
  return spellingReviews.find(([style, artist, song]) =>
    row.style === style && row.artist === artist && row.song === song);
}
function reviewedSpelling(row, track) {
  const review = spellingReview(row);
  if (!review || review[3] !== track.artistName || review[4] !== track.trackName ||
      String(review[5]) !== String(track.artistId) || String(review[6]) !== String(track.trackId) ||
      !new URL(track.trackViewUrl).pathname.endsWith('/' + review[7])) return null;
  const origin = matchRelease(row, { ...track, artistName: row.artist, trackName: row.song });
  if (!origin) return null;
  return { ...origin, spelling: true, ...(row.artist !== track.artistName && { fullCredit: track.artistName }) };
}

export function validateEdition(row, binding) {
  const info = binding.proof.edition;
  const validate = info?.spelling ? reviewedSpelling : info?.fullCredit ? jointRelease : matchRelease;
  const ref = validate(row, { artistId: binding.artistId, trackId: binding.id, trackViewUrl: binding.recordingUrl,
    primaryGenreName: binding.genre, artistName: binding.proof.artist, trackName: binding.proof.song,
    collectionName: info?.collection, releaseDate: info?.releaseDate });
  assert.ok(ref && binding.proof.selection === 'verified_catalog_release');
  assert.deepEqual(ref, info);
}

export function selectEdition(index, row) {
  const duration = Number(row.duration_sec) * 1000;
  if (!(duration > 0)) return null;
  const entries = new Map();
  for (const t of index.solo.get(norm(row.artist))?.values() || []) {
    if (Math.abs(t.trackTimeMillis - duration) > 2100) continue;
    const edition = matchRelease(row, t);
    if (edition) entries.set(String(t.trackId), { t, edition });
  }
  if (!entries.size) {
    for (const t of index.titles.get(norm(row.song)) || []) {
      if (Math.abs(t.trackTimeMillis - duration) > 2100) continue;
      const edition = jointRelease(row, t);
      if (edition) entries.set(String(t.trackId), { t, edition });
    }
  }
  if (!entries.size) {
    const review = spellingReview(row);
    const t = review && index.solo.get(norm(review[3]))?.get(String(review[6]));
    if (t && trackShape(t) && Math.abs(t.trackTimeMillis - duration) <= 2100) {
      const edition = reviewedSpelling(row, t);
      if (edition) entries.set(String(t.trackId), { t, edition });
    }
  }
  if (entries.size !== 1) return null;
  const [{t, edition}] = entries.values();
  if (!trackShape(t) || index.conflicts.has(String(t.trackId))) return null;
  const result = selectRecoveryCandidate({ ...row, artist: t.artistName, song: t.trackName }, [t]);
  return result.candidate ? { ...result, selection: 'verified_catalog_release', edition } : null;
}

// Multiple provider pages can serve the same bytes from distinct URLs.
// Every matching edition needs its own HTTP receipt. The selected recording
// must additionally pass the normal decode, playback and artwork gates.
const audioURL = /^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/AudioPreview\d+\/[A-Za-z0-9._/-]+\.m4a$/;
const hex = /^[0-9a-f]{64}$/;
export function selectIdenticalAudio(index, row, receipts) {
  if (!receipts?.length || row.recording_id) return null;
  const result = selectRecoveryCandidate(row, index.titles.get(norm(row.song)) || []);
  if (result.status !== 'ambiguous_provider_editions_requires_review') return null;
  const lookup = new Map(receipts.map(item => [item.url, item]));
  const editions = result.candidates.sort((a, b) => Number(a.trackId) - Number(b.trackId));
  const candidate = editions[0];
  const copies = [];
  for (const t of editions) {
    const receipt = lookup.get(t.previewUrl);
    if (!trackShape(t) || index.conflicts.has(String(t.trackId)) ||
        !/^\d{4}-\d\d-\d\d$/.test(day(t.releaseDate)) || day(t.releaseDate) !== day(candidate.releaseDate) ||
        !t.trackExplicitness || t.trackExplicitness !== candidate.trackExplicitness ||
        String(t.artistId) !== String(candidate.artistId) || norm(t.artistName) !== norm(row.artist) ||
        norm(t.trackName) !== norm(row.song) || !audioURL.test(t.previewUrl) ||
        receipt?.status !== 200 || !hex.test(receipt.sha256) || !hex.test(t.metadataSha256) ||
        !Number.isFinite(Date.parse(receipt.checkedAt)) || !(receipt.bytes > 0)) return null;
    copies.push({ track: String(t.trackId), artist: String(t.artistId), duration: t.trackTimeMillis,
      date: day(t.releaseDate), explicitness: t.trackExplicitness,
      url: t.previewUrl, metadataSha256: t.metadataSha256, sha256: receipt.sha256,
      bytes: receipt.bytes, checkedAt: receipt.checkedAt });
  }
  const times = copies.map(x => x.duration);
  if (Math.max(...times) - Math.min(...times) > 200 ||
      new Set(copies.map(item => item.sha256)).size !== 1 ||
      new Set(copies.map(item => item.bytes)).size !== 1) return null;
  return { candidate, selection: 'identical_apple_audio_sha256', copies };
}

export function validateIdenticalAudio(binding) {
  const { proof, artistId, id, previewUrl, durationSeconds } = binding;
  const copies = proof.copies;
  assert.ok(proof.selection === 'identical_apple_audio_sha256' && copies.length > 1 &&
    !proof.collaboration && !proof.edition);
  const first = copies[0];
  assert.equal(first.track, id);
  assert.equal(first.metadataSha256, proof.metadataSha256);
  assert.equal(first.url, previewUrl);
  assert.equal(first.duration, Math.round(durationSeconds * 1000));
  assert.ok(new Set(copies.map(item => item.url)).size > 1);
  let previous = 0;
  for (const item of copies) {
    assert.ok(/^[1-9]\d*$/.test(item.track) && Number(item.track) > previous && item.artist === artistId);
    assert.ok(audioURL.test(item.url) && hex.test(item.metadataSha256) && Number.isFinite(Date.parse(item.checkedAt)));
    assert.ok(Number.isSafeInteger(item.bytes) && item.bytes > 0 && item.bytes === first.bytes);
    assert.ok(/^\d{4}-\d\d-\d\d$/.test(item.date) && item.date === first.date);
    assert.ok(item.explicitness && item.explicitness === first.explicitness);
    assert.equal(item.sha256, proof.audioSha256);
    previous = Number(item.track);
  }
  const times = copies.map(x => x.duration);
  assert.ok(Math.max(...times) - Math.min(...times) <= 200);
}
