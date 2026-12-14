import { approvedHistoricalPreview } from './apple-swipe-historical-assets.mjs';

// Offline metadata suggestions only. Require a legacy import whose generator
// stored a primary artist instead of all the participants in the recording.
import { readFileSync } from 'node:fs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

export const norm = s => String(s ?? '')
  .normalize('NFKC')
  .replace(/&amp;/gi, '&')
  .replace(/[’‘]/g, "'")
  .replace(/[–—]/g, '-')
  .trim()
  .toLowerCase()
  .replace(/\s+/g, ' ');

const credits = / & |, | feat\. | with | x | vs\.? /;

export function extendedCredit(artistName, primary) {
  const display = norm(artistName);
  if (!display.startsWith(primary)) return null;
  const [prefix, ...others] = display.slice(primary.length).split(credits);
  if (prefix !== '' || !others.length || new Set(others).size !== others.length) return null;
  if (others.some(a =>
    !/[\p{L}]/u.test(a) ||
    /^[&,]|^unknown(?: artist)?$|^various artists$|^n\/a$/.test(a) ||
    a === primary
  )) return null;
  return others;
}

const num = v => /^[1-9]\d*$/.test(String(v || ''));
const media = /^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/AudioPreview\d+\/[A-Za-z0-9._/-]+\.m4a$/;
const reject = status => ({ status, candidates: [] });
const sourceRows = new Map();

// Each batch identifies its generator, optional CSV basename, source line
// and optional album column. Only use a label column directly if the import
// always populated it from the album title.
const rules = new Map([
  ['verified_deezer_expansion_v7_curated',
    ['catalog-expansion-v7-v9', 'verified_track_expansion_v7', 154, 'label']],
  ['verified_deezer_expansion_v8_scene_depth',
    ['catalog-expansion-v10', 'verified_track_expansion_v8', 244, 'label']],
  ['verified_deezer_expansion_v9_psytrance_subgenres',
    ['psytrance-subgenre-expansion-v1', 'verified_track_expansion_v9', 533, 'album_title']],
  ['verified_deezer_expansion_v10_playable_depth',
    ['catalog-expansion-v13', 'verified_track_expansion_v10', 331, 'label']],
  ['electronic_subgenre_expansion_v15_20260621',
    ['electronic-subgenre-expansion-v15', null, 598]],
  ['catalog_playable_depth_v16_20260622',
    ['catalog-playable-depth-v16', null, 311, 'label']],
  ['catalog_playable_focus_club_v17_20260622',
    ['catalog-playable-depth-v16', null, 311, 'label']],
  ['underrepresented_subgenre_expansion_v18_20260820',
    ['underrepresented-subgenre-expansion-v18', null, 329]],
  ['low_coverage_subgenre_expansion_v21_20260820',
    ['low-coverage-subgenre-expansion-v21', null, 166]],
  ['michael_bibi_playable_expansion_20260621',
    ['michael-bibi-playable-expansion', 'michael_bibi_playable_tracks_20260621', 235, 'label']]
]);

// Some batches used a fallback label when the album title was missing.
// Withhold the album if its value could have come from that fallback.
let anchors;

function documentedAlbum(row, column) {
  if (column) return row[column] || '';
  if (!row.label || !row.deezer_track_id || !row.cover_art_url || row.status !== 'published') return '';

  if (row.source === 'electronic_subgenre_expansion_v15_20260621') {
    if (row.source_type !== 'deezer_artist_top_track_depth') return '';
    if (!anchors) {
      anchors = new Map();
      const generator = new URL('./generate-electronic-subgenre-expansion-v15.mjs', import.meta.url);
      for (const line of readFileSync(generator, 'utf8').split(/\r?\n/)) {
        const call = line.trim().match(/^t\((.+)\),?$/);
        if (!call) continue;
        let args;
        try {
          args = JSON.parse('[' + call[1] + ']');
        } catch {
          continue;
        }
        const [style, artist, , label] = args;
        const key = style + '::' + artist;
        anchors.set(key, anchors.has(key) ? null : label);
      }
    }
    const fallback = anchors.get(row.style + '::' + row.artist);
    return fallback && norm(fallback) !== norm(row.label) ? row.label : '';
  }

  if ([
    'low_coverage_subgenre_expansion_v21_20260820',
    'underrepresented_subgenre_expansion_v18_20260820'
  ].includes(row.source)) {
    return row.artist_genre && norm(row.artist_genre) !== norm(row.label) ? row.label : '';
  }
  return '';
}

export function parseLine(line) {
  const values = [];
  let quoted = false, value = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && ch === ',') {
      values.push(value.trim());
      value = '';
    } else value += ch;
  }
  values.push(value.trim());
  return quoted ? [] : values;
}

const legacyKey = row => JSON.stringify([row.style, row.artist, row.song, Number(row.duration_sec)]);

export function legacyEvidence(row) {
  const rule = rules.get(row.source);
  if (
    !rule || !row.artist || !row.song || !(Number(row.duration_sec) > 0) ||
    row.recording_id || row.bandcamp_track_id ||
    !/^https:\/\/cdnt-preview\.dzcdn\.net\//.test(row.preview_url || '')
  ) return null;

  if (!sourceRows.has(row.source)) {
    const [generator, name, assignmentLine, albumColumn] = rule;
    const script = 'scripts/generate-' + generator + '.mjs', csv = 'data/' + (name || row.source) + '.csv';
    const path = file => new URL('../' + file, import.meta.url);
    const lines = readFileSync(path(csv), 'utf8').replace(/^\ufeff/, '').split(/\r?\n/);
    const fields = parseLine(lines[0]), index = new Map();

    for (let j = 1; j < lines.length; j++) {
      const cells = parseLine(lines[j]);
      if (cells.length !== fields.length) continue;
      const r = Object.fromEntries(fields.map((k, i) => [k, cells[i]]));
      if (r.source !== row.source || !(Number(r.duration_sec) > 0)) continue;
      const album = documentedAlbum(r, albumColumn);
      const key = legacyKey(r);
      // A duplicate key cannot identify a single source row.
      index.set(key, index.has(key) ? null : {
        script,
        assignmentLine,
        csv,
        csvLine: j + 1,
        album: norm(album) === 'deezer' ? '' : album,
        contributors: r.contributors || '',
        trackId: r.deezer_track_id || '',
        preview: r.preview_url
      });
    }
    sourceRows.set(row.source, index);
  }

  const ref = sourceRows.get(row.source).get(legacyKey(row));
  if (!ref || ref.preview !== row.preview_url || (ref.trackId && ref.trackId !== String(row.deezer_track_id || ''))) return null;
  return ref;
}

export function trackShape(t) {
  return (media.test(t.previewUrl || '') || approvedHistoricalPreview(t.trackId, t.previewUrl)) && trackMetadataShape(t);
}

export function trackMetadataShape(t) {
  if (
    !num(t.artistId) || !num(t.trackId) ||
    !Number.isSafeInteger(t.trackTimeMillis) || t.trackTimeMillis <= 0 ||
    !/^https:\/\/is\d+(?:-ssl)?\.mzstatic\.com\/[^?#]+/i.test(t.artworkUrl100 || '')
  ) return false;

  try {
    const artist = new URL(t.artistViewUrl);
    if (
      artist.origin !== 'https://music.apple.com' || artist.username || artist.password || artist.hash ||
      !artist.pathname.includes('/artist/') || !artist.pathname.replace(/\/$/, '').endsWith('/' + t.artistId)
    ) return false;
    const u = new URL(t.trackViewUrl);
    if (u.origin !== 'https://music.apple.com' || u.username || u.password || u.hash) return false;
    if (u.pathname.includes('/album/')) return num(t.collectionId) &&
      u.pathname.replace(/\/$/, '').endsWith('/' + t.collectionId) &&
      u.searchParams.getAll('i').join() === String(t.trackId);
    return u.pathname.includes('/song/') && u.pathname.replace(/\/$/, '').endsWith('/' + t.trackId);
  } catch {
    return false;
  }
}

const isIndex = Symbol('collaboration index');

export function buildCollaborationIndex(items) {
  const durations = new Map();
  const titles = new Map(), solo = new Map(), signatures = new Map(), conflicts = new Set();

  for (const t of items) {
    if (t?.kind !== 'song' || !t.artistName || !t.trackName) continue;
    const a = norm(t.artistName), s = norm(t.trackName), id = String(t.trackId);

    // Include both neighbors so rounding never hides a competing version.
    if (!Number.isSafeInteger(t.trackTimeMillis) || t.trackTimeMillis <= 0) continue;
    const bucket = Math.round(t.trackTimeMillis / 5000);
    for (let n = bucket - 1; n <= bucket + 1; n++) {
      if (!durations.has(n)) durations.set(n, []);
      durations.get(n).push(t);
    }
    const byTitle = titles.get(s) || [];
    byTitle.push(t);
    titles.set(s, byTitle);

    const sig = JSON.stringify([
      a, s, String(t.artistId), String(t.collectionId), norm(t.collectionName),
      Number(t.trackTimeMillis), t.previewUrl
    ]);
    if (signatures.has(id) && signatures.get(id) !== sig) conflicts.add(id);
    signatures.set(id, sig);

    if (!trackShape(t)) continue;
    const byArtist = solo.get(a) || new Map();
    byArtist.set(id, t);
    solo.set(a, byArtist);
  }
  return { [isIndex]: true, titles, solo, conflicts, durations };
}

export function selectCollaborationCandidate(indexOrItems, row, album = '') {
  const ref = legacyEvidence(row);
  if (!ref) return reject('no_supported_original_primary_credit');
  const idx = indexOrItems?.[isIndex] ? indexOrItems : buildCollaborationIndex(indexOrItems);
  const primary = norm(row.artist), title = norm(row.song), duration = Number(row.duration_sec);

  const known = [album, row.album_title, row.release_title, ref.album].map(norm).filter(Boolean);
  if (known.length && !ref.album) return reject('unproven_legacy_album');
  if (new Set(known).size > 1) return reject('conflicting_original_albums');
  const targetAlbum = known[0] || '';

  const pool = (idx.titles.get(title) || []).filter(t =>
    Math.abs(Number(t.trackTimeMillis) - duration * 1000) <= 2100
  );
  if (pool.some(t => norm(t.artistName) === primary)) return reject('primary_only_recording_also_present');
  const group = pool.filter(t => extendedCredit(t.artistName, primary));
  if (!group.length) return reject('no_exact_extended_credit');

  const eligible = targetAlbum ? group.filter(t => norm(t.collectionName) === targetAlbum) : group;
  if (!eligible.length) return reject('different_known_album');
  if (new Set(eligible.map(t => String(t.trackId))).size !== 1) return reject('ambiguous_extended_credit_editions');
  const t = eligible[0];
  if (idx.conflicts.has(String(t.trackId)) || !eligible.every(trackShape)) return reject('conflicting_or_invalid_apple_metadata');

  // Without a documented album, require a different solo track that
  // corroborates exactly one Apple artist ID for the original credit.
  const solo = [...(idx.solo.get(primary)?.values() || [])].filter(p =>
    norm(p.trackName) !== title && !idx.conflicts.has(String(p.trackId))
  );
  const ids = new Set(solo.map(p => String(p.artistId)));
  if (ids.size && !ids.has(String(t.artistId))) return reject('different_primary_artist_id');
  const witness = solo.find(p => String(p.artistId) === String(t.artistId));
  if (!targetAlbum && (ids.size !== 1 || !witness)) return reject('no_unambiguous_solo_identity');

  if (ref.contributors) {
    const participants = ref.contributors.split(';').map(norm).filter(Boolean);
    const apple = extendedCredit(t.artistName, primary);
    if (!participants.includes(primary) || apple.some(a => !participants.includes(a))) return reject('unsupported_original_contributor');
  }

  // Keep the source row intact. Use the full Apple credit only for validation.
  const selection = selectRecoveryCandidate({ ...row, artist: t.artistName, album_title: targetAlbum }, group);
  if (!selection.candidate || String(selection.candidate.trackId) !== String(t.trackId)) return reject('unresolved_provider_editions');
  return {
    ...selection,
    selection: targetAlbum ? 'legacy_full_credit_exact_album' : 'legacy_full_credit_confirmed_solo_id',
    evidence: {
      source: row.source,
      script: ref.script,
      assignmentLine: ref.assignmentLine,
      csv: ref.csv,
      csvLine: ref.csvLine,
      primaryArtist: row.artist,
      fullCredit: t.artistName,
      artistId: String(t.artistId),
      artistUrl: t.artistViewUrl,
      knownAlbum: targetAlbum ? (album || ref.album || row.album_title || row.release_title) : null,
      appleAlbum: t.collectionName,
      deltaMs: Math.abs(Number(t.trackTimeMillis) - duration * 1000),
      recoverySelection: selection.selection,
      soloWitness: witness ? {
        trackId: String(witness.trackId),
        artist: witness.artistName,
        title: witness.trackName,
        link: witness.trackViewUrl,
        artistId: String(witness.artistId),
        metadataSha256: witness.metadataSha256
      } : null,
      crossProviderEquivalence: false
    }
  };
}

// A legacy title_short may lack a final featured-artist credit. Preserve all
// edition text, require an exact documented album and reject competing versions.
const feature = / \(feat\. ([^()[\]]+)\)$/i;
const noAccents = value => norm(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function restoredTitle(row, appleTitle) {
  const base = appleTitle.replace(feature, '');
  const guest = appleTitle.match(feature)?.[1];
  const restoredAccent = row.source === 'verified_deezer_expansion_v9_psytrance_subgenres' &&
    noAccents(base) === norm(row.song) && norm(base) !== norm(row.song);
  if (norm(base) !== norm(row.song) && !restoredAccent) return null;
  if (!guest && !restoredAccent) return null;
  if (guest && (
    !/\p{L}/u.test(guest) ||
    /\b(edit|mix|remix|version|dub|master|live|acoustic|rework|remaster|instrumental|radio|extended|original|remastered)\b/i.test(guest)
  )) return null;
  return { base, guest };
}

// One edition can also appear on a compilation. It cannot stand in for
// the requested album, and its metadata must independently agree.
export function sameCreditOnOtherAlbum(track, other) {
  return trackShape(other) && !!norm(other.collectionName) &&
    norm(other.collectionName) !== norm(track.collectionName) &&
    String(other.collectionId) !== String(track.collectionId) &&
    String(other.artistId) === String(track.artistId) &&
    norm(other.artistName) === norm(track.artistName) &&
    norm(other.trackName) === norm(track.trackName) &&
    other.trackTimeMillis === track.trackTimeMillis;
}

export function selectRestoredTitle(index, row) {
  const ref = legacyEvidence(row);
  if (!ref?.album) return reject('missing_release');
  const title = noAccents(row.song), artist = noAccents(row.artist);
  const alternatives = [...(index.solo.get(norm(row.artist))?.values() || [])].filter(track =>
    noAccents(track.trackName).startsWith(title) &&
    Math.abs(track.trackTimeMillis - Number(row.duration_sec) * 1000) <= 2100
  );
  const onAlbum = alternatives.filter(t => norm(t.collectionName) === norm(ref.album));
  if (onAlbum.length !== 1) return reject('unresolved_title');
  const track = onAlbum[0];
  if (
    !restoredTitle(row, track.trackName) || norm(track.collectionName) !== norm(ref.album) ||
    index.conflicts.has(String(track.trackId))
  ) return reject('not_same_release');

  // Count a competing collaboration or edit even when it has a different album.
  for (const other of index.durations.get(Math.round(Number(row.duration_sec) / 5)) || []) {
    if (
      other.trackId !== track.trackId &&
      Math.abs(other.trackTimeMillis - Number(row.duration_sec) * 1000) <= 2100 &&
      noAccents(other.artistName).startsWith(artist) &&
      noAccents(other.trackName).startsWith(title) &&
      (index.conflicts.has(String(other.trackId)) || !sameCreditOnOtherAlbum(track, other))
    ) return reject('conflicting_version');
  }
  const result = selectRecoveryCandidate({ ...row, song: track.trackName }, onAlbum);
  return result.candidate ? { ...result, selection: 'legacy_full_title_exact_album' } : result;
}
