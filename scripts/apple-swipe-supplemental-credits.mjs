// Offline suggestions for a named co-artist or a complete final (feat. ...) credit.
// The caller still needs a playback receipt, catalog filtering and duplicate checks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { legacyEvidence, norm, parseLine, restoredTitle } from './apple-swipe-credits.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

const selection = 'legacy_joint_credit_exact_album';
const refuse = status => ({ status, candidates: [] });
const guestSuffix = / \(feat\. ([^()[\]]+)\)$/i;
const credits = /, | & | feat\. | with | x | vs\.? /;
const digits = /^[1-9]\d*$/;
const v5 = 'verified_deezer_expansion_v5';
const v9 = 'verified_deezer_expansion_v9_psytrance_subgenres';
const csvByBatch = new Map();

// A guest may appear on records in unrelated genres. Limit this fallback
// to the observed style/genre pairs reviewed for the current catalog.
const genresByStyle = new Map([
  ...['full_on_morning', 'freeform', 'psy_comercial', 'psytrance', 'progressive_psy', 'goa_trance']
    .map(style => [style, ['Trance']]),
  ...['ragga_jungle', 'latin_house', 'sambass', 'hi_nrg', 'euphoric_hardstyle', 'melodic_techno', 'electro', 'house']
    .map(style => [style, ['Dance']]),
  ...['microsound', 'space_ambient', 'hardwave', 'future_garage', 'dub_techno', 'techno']
    .map(style => [style, ['Electronic']]),
  ['psybient', ['Ambient', 'Downtempo', 'Electronic']],
  ['ambient', ['Ambient', 'Electronic']],
  ['psycore', ['Trance', 'Electronic']],
  ['hardstyle', ['Dance', 'Hardcore']],
  ['frenchcore', ['Hardcore']],
  ['ballroom_vogue_beats', ['House']]
]);

// These two CSVs use quoted, single-line cells with doubled internal quotes.
function originalRows(batch) {
  if (csvByBatch.has(batch)) return csvByBatch.get(batch);
  const csv = 'data/verified_track_expansion_v' + batch + '.csv';
  const lines = readFileSync(new URL('../' + csv, import.meta.url), 'utf8').split(/\r?\n/);
  const fields = parseLine(lines[0].replace(/^\ufeff/, ''));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseLine(lines[i]);
    if (!fields.length || cells.length !== fields.length) continue;
    const row = Object.fromEntries(fields.map((key, j) => [key, cells[j]]));
    // Ignore only the expiring signature. Require the same origin and full asset path.
    const asset = row.preview_url?.match(/^https:\/\/cdnt-preview\.dzcdn\.net(\/api\/[\da-f/]+\/[\da-f]{32}\.mp3)(?:\?|$)/)?.[1];
    if (asset) rows.push({ ...row, csv, csvLine: i + 1, asset });
  }
  csvByBatch.set(batch, rows);
  return rows;
}

function jointSource(row) {
  if (!genresByStyle.has(row.style)) return null;
  if (row.source !== v5) {
    const ref = legacyEvidence(row);
    if (!ref?.album || ref.contributors || row.source === 'michael_bibi_playable_expansion_20260621') return null;
    const dated = /^\d{4}-\d{2}-\d{2}$/.test(row.release_date);
    return { csv: ref.csv, csvLine: ref.csvLine, album: ref.album, ...(dated && { day: row.release_date }) };
  }
  // V5 did not type its album field. Require a second, independently named
  // V9 row for the same preview, title, day and duration with a typed album.
  if (row.recording_id || row.bandcamp_track_id || !/^\d{4}-\d{2}-\d{2}$/.test(row.release_date)) return null;
  const matches = originalRows(5).filter(r =>
    r.source === v5 && r.style === row.style && r.artist === row.artist && r.song === row.song &&
    r.label === row.label && r.release_date === row.release_date && r.preview_url === row.preview_url &&
    Number(r.duration_sec) > 0 && Number(r.duration_sec) === Number(row.duration_sec)
  );
  if (matches.length !== 1) return null;
  const seed = matches[0];
  const proof = originalRows(9).filter(r => r.source === v9 && r.asset === seed.asset);
  if (proof.length !== 1) return null;
  const other = proof[0];
  if (!other.artist || norm(other.artist) === norm(seed.artist) || norm(other.song) !== norm(seed.song) ||
      !other.album_title || norm(other.album_title) !== norm(seed.label) || other.release_date !== seed.release_date ||
      Number(other.duration_sec) !== Number(seed.duration_sec) || !digits.test(other.deezer_track_id) ||
      !digits.test(other.deezer_album_id)) return null;
  return {
    csv: seed.csv, csvLine: seed.csvLine, album: other.album_title,
    coArtist: other.artist, secondCsv: other.csv, secondCsvLine: other.csvLine, day: seed.release_date
  };
}

// Apple can append a product type to the collection title. Only allow the
// literal final suffix. Never remove anything from the recording title.
const productStyles = new Map([
  ['Dance', new Set([
    'bassline', 'big_room_house', 'big_room_techno', 'chillstep', 'complextro', 'dream_trance', 'drumstep',
    'edm', 'electronic_dance_pop', 'euphoric_hardstyle', 'frenchcore', 'funky_house', 'future_house',
    'hardstyle', 'hardwave', 'house', 'latin_house', 'mainstage_techno', 'melodic_dubstep', 'melodic_techno',
    'minimal_techno', 'nu_skool_breaks', 'progressive_edm', 'reverse_bass', 'slap_house', 'tropical_house',
    'uk_hardcore', 'ragga_jungle'
  ])],
  ['Electronic', new Set([
    'ambient_dub', 'ballroom_vogue_beats', 'breakcore', 'edm_trap', 'florida_breaks', 'future_garage',
    'future_house', 'hardstep', 'hardwave', 'jersey_club', 'minimal_techno', 'outrun', 'tribal_house',
    'uk_bass', 'uk_hardcore', 'wonky', 'techno', 'electro', 'glitch_hop'
  ])],
  ['House', new Set(['chicago_house', 'future_house', 'tech_house', 'house'])],
  ['Hardcore', new Set(['frenchcore', 'hardcore', 'terrorcore'])],
  ['Techno', new Set(['big_room_techno', 'mainstage_techno', 'melodic_techno', 'techno'])],
  ['Trance', new Set(['goa_trance', 'progressive_psy', 'psy_comercial', 'psytrance', 'psycore'])]
]);

function collectionSource(row, track) {
  const ref = legacyEvidence(row);
  if (!ref?.album || ref.contributors || row.source === 'michael_bibi_playable_expansion_20260621' ||
      !productStyles.get(track.primaryGenreName)?.has(row.style) ||
      norm(track.trackName) !== norm(row.song) || track.discCount !== 1 || track.discNumber !== 1 ||
      !Number.isSafeInteger(track.trackNumber) || !Number.isSafeInteger(track.trackCount) ||
      track.trackNumber < 1 || track.trackNumber > track.trackCount) return null;

  const name = track.collectionName;
  if (typeof name !== 'string') return null;
  const type = name.endsWith(' - Single') ? 'Single' : name.endsWith(' - EP') ? 'EP' : null;
  if (!type || norm(name.slice(0, -type.length - 3)) !== norm(ref.album)) return null;
  if (type === 'Single' && (track.trackCount !== 1 || norm(ref.album) !== norm(row.song))) return null;
  if (type === 'EP' && (track.trackCount < 2 || track.trackCount > 6)) return null;
  if ([row.album_title, row.release_title].some(v => v && norm(v) !== norm(ref.album))) return null;
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(row.release_date);
  return {
    csv: ref.csv, csvLine: ref.csvLine, album: ref.album, ...(dated && { day: row.release_date }),
    product: { type, trackNumber: track.trackNumber, trackCount: track.trackCount, discCount: 1, discNumber: 1 }
  };
}

function namedParticipant(row, track) {
  const primary = norm(row.artist);
  return norm(track.artistName) === primary || norm(track.artistName).split(credits).includes(primary) ||
    norm(track.trackName.match(guestSuffix)?.[1]) === primary;
}

function creditFor(row, ref, artist, title) {
  const primary = norm(row.artist);
  const names = norm(artist).split(credits);
  if (!primary || names.some(name => !/\p{L}/u.test(name) || /^(?:unknown(?: artist)?|various artists|n\/a)$/i.test(name)) ||
      new Set(names).size !== names.length) return null;

  if (ref.product) {
    return names.length > 1 && names.includes(primary) && norm(title) === norm(row.song) ? artist : null;
  }
  if (ref.coArtist) {
    if (names.length !== 2 || !names.includes(primary) || !names.includes(norm(ref.coArtist)) ||
        norm(title) !== norm(row.song)) return null;
    return artist;
  }
  if (norm(title) === norm(row.song)) {
    // The leading-artist and solo cases have their own existing selectors.
    return names.indexOf(primary) > 0 ? artist : null;
  }
  const credit = restoredTitle(row, title);
  if (!credit?.guest || norm(credit.base) !== norm(row.song) || norm(credit.guest) !== primary ||
      names.includes(primary) || credits.test(primary)) return null;
  return artist + ' feat. ' + credit.guest;
}

function evidence(row, ref, track) {
  const fullCredit = creditFor(row, ref, track.artistName, track.trackName);
  const deltaMs = Math.abs(Number(row.duration_sec) * 1000 - track.trackTimeMillis);
  if (!fullCredit || (!ref.product && !genresByStyle.get(row.style)?.includes(track.primaryGenreName)) ||
      !Number.isFinite(deltaMs) || deltaMs > 2100 ||
      (!ref.product && norm(track.collectionName) !== norm(ref.album)) || !digits.test(track.collectionId) ||
      !digits.test(track.artistId) || !digits.test(track.trackId) ||
      (ref.day && track.releaseDate?.slice(0, 10) !== ref.day)) return null;
  let url, artistUrl;
  try {
    url = new URL(track.trackViewUrl);
    artistUrl = new URL(track.artistViewUrl);
  } catch {
    return null;
  }
  if ([url, artistUrl].some(u => u.origin !== 'https://music.apple.com' || u.username || u.password || u.hash) ||
      !/^\/[a-z]{2}\/album\/[^/]+\/\d+\/?$/i.test(url.pathname) ||
      !url.pathname.replace(/\/$/, '').endsWith('/' + track.collectionId) ||
      url.searchParams.getAll('i').join() !== String(track.trackId) ||
      !/^\/[a-z]{2}\/artist\/[^/]+\/\d+\/?$/i.test(artistUrl.pathname) ||
      !artistUrl.pathname.replace(/\/$/, '').endsWith('/' + track.artistId)) return null;
  return {
    source: row.source, ...ref,
    primaryArtist: row.artist, fullCredit, artistId: String(track.artistId), artistUrl: track.artistViewUrl,
    appleAlbum: track.collectionName, collectionId: String(track.collectionId),
    genre: track.primaryGenreName, deltaMs, crossProviderEquivalence: false
  };
}

const byBaseTitle = new WeakMap();
function titleCandidates(index, name) {
  if (!byBaseTitle.has(index)) {
    const base = new Map();
    for (const [title, items] of index.titles) {
      const stripped = title.replace(guestSuffix, '');
      if (stripped === title) continue;
      if (!base.has(stripped)) base.set(stripped, []);
      for (const t of items) base.get(stripped).push(t);
    }
    byBaseTitle.set(index, base);
  }
  return [...(index.titles.get(name) || []), ...(byBaseTitle.get(index).get(name) || [])];
}

export function selectSupplementalCredit(index, row) {
  let ref = jointSource(row);
  const all = titleCandidates(index, norm(row.song)).filter(t =>
    Math.abs(t.trackTimeMillis - Number(row.duration_sec) * 1000) <= 2100
  );
  let pool = ref ? all.filter(t => norm(t.collectionName) === norm(ref.album)) : [];
  if (!pool.length) {
    // For a product suffix, any other credit or recording ID with this
    // artist and title in the same time window precludes automatic recovery.
    pool = all.filter(t => namedParticipant(row, t));
    ref = pool.length ? collectionSource(row, pool[0]) : null;
  }
  if (!ref || [row.album_title, row.release_title].some(v => v && norm(v) !== norm(ref.album))) {
    return refuse('no_documented_joint_release');
  }
  if (new Set(pool.map(t => String(t.trackId))).size !== 1) return refuse('missing_or_ambiguous_joint_release');
  const t = pool[0], id = String(t.trackId);
  if (index.conflicts.has(id) || !index.solo.get(norm(t.artistName))?.has(id)) return refuse('invalid_joint_metadata');
  const proof = evidence(row, ref, t);
  if (!proof) return refuse('unconfirmed_joint_credit');

  const result = selectRecoveryCandidate({
    ...row, artist: t.artistName, song: t.trackName, album_title: ref.album
  }, pool);
  if (!result.candidate || String(result.candidate.trackId) !== id ||
      !pool.every(item => item.trackViewUrl === t.trackViewUrl && item.artistViewUrl === t.artistViewUrl &&
        item.trackName === t.trackName && item.artistName === t.artistName &&
        item.releaseDate === t.releaseDate && item.primaryGenreName === t.primaryGenreName &&
        item.collectionName === t.collectionName && item.trackCount === t.trackCount &&
        item.trackNumber === t.trackNumber && item.discCount === t.discCount && item.discNumber === t.discNumber)) {
    return refuse('conflicting_joint_metadata');
  }
  return { ...result, selection, evidence: proof };
}

// Run inside validateAppleBinding, in addition to its URL, audio and hash checks.
export function validateSupplementalCredit(row, binding) {
  const { proof } = binding;
  assert.equal(proof.selection, selection);
  assert.ok(proof.collaboration, 'Missing joint credit source');
  const product = proof.collaboration.product;
  const track = {
    trackCount: product?.trackCount, trackNumber: product?.trackNumber,
    discCount: product?.discCount, discNumber: product?.discNumber,
    primaryGenreName: binding.genre, artistName: proof.artist, trackName: proof.song, artistId: binding.artistId,
    artistViewUrl: proof.collaboration.artistUrl, trackId: binding.id, trackViewUrl: binding.recordingUrl,
    collectionName: proof.collaboration.appleAlbum, collectionId: proof.collaboration.collectionId,
    trackTimeMillis: Math.round(binding.durationSeconds * 1000), releaseDate: proof.collaboration.day
  };
  const ref = product ? collectionSource(row, track) : jointSource(row);
  assert.ok(ref, 'Missing joint release evidence');
  const expected = evidence(row, ref, track);
  assert.ok(expected, 'Unconfirmed joint credit or changed edition');
  assert.deepEqual(proof.collaboration, expected);
  return true;
}
