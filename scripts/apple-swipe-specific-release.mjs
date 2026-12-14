// Reviewed exact Apple releases among compilations. Never infer an album
// from arbitrary row.label values: the V15 fallback labels were checked
// individually against generate-electronic-subgenre-expansion-v15.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { norm, parseLine, trackShape } from './apple-swipe-credits.mjs';
import { selectRecoveryCandidate } from './collect-catalog-apple-recovery.mjs';

const selection = 'reviewed_specific_release';
const key = row => JSON.stringify([row.style, row.artist, row.song]);
const byKey = new Map();
const files = new Map();
const v15 = 'data/electronic_subgenre_expansion_v15_20260621.csv';
const v5 = 'data/verified_track_expansion_v5.csv';
const bridge = 'data/uk_garage_mattik_bridge_v1_20260704.csv';
for (const [csv, csvLine, trackId, artistId, collectionId, release, genre, day, ms, explicit] of [
  [v15, 226, 978477609, 16509807, 978477083, "Freedom - EP", "Electronic", "2015-03-18", 362683, "notExplicit"],
  [v15, 175, 1649005919, 268115002, 1649005918, "Heute Nacht - Single", "Techno", "2022-10-14", 204444, "notExplicit"],
  [bridge, 22, 1658771254, 1129806758, 1658771019, "So U Kno - Single", "Electronic", "2021-06-16", 343506, "notExplicit"],
  [v15, 372, 601136935, 526199085, 601136812, "Harlem Shake - Single", "Dance", "2012-05-22", 196664, "notExplicit"],
  [v5, 828, 1619262807, 167622885, 1619262803, "Dubby (feat. DJ Rashad & Danny Brown) - Single", "Dance", "2015-08-19", 268085, "notExplicit"],
  [v15, 561, 1112610715, 350121467, 1112610635, "Meraki", "Dance", "2014-03-21", 373067, "notExplicit"],
  [v15, 672, 1579842635, 954381329, 1579842626, "Microdosing - Single", "Dance", "2021-09-22", 238168, "explicit"],
  [v15, 788, 1642148378, 1498625105, 1642148114, "In Memory of Mille Plateaux, Vol. 3", "Electronic", "2002-05-14", 539213, "notExplicit"],
  [v15, 894, 1445836133, 252131157, 1445836131, "Someday - Single", "Dance", "1989-11-14", 437299, "notExplicit"],
  [v15, 1061, 1283409472, 111544402, 1283409011, "Gas Mask / Bacteria - Single", "Dance", "1999-05-01", 407467, "notExplicit"],
  [bridge, 9, 1722674462, 1518613324, 1722674459, "Mr. Sandman - Single", "Garage", "2024-01-26", 145455, "notExplicit"]
]) {
  if (!files.has(csv)) files.set(csv, readFileSync(new URL('../' + csv, import.meta.url), 'utf8').split(/\r?\n/));
  const lines = files.get(csv), fields = parseLine(lines[0]), cells = parseLine(lines[csvLine - 1]);
  const original = Object.fromEntries(fields.map((field, i) => [field, cells[i]]));
  const proof = {csv, csvLine, source: original.source, primaryArtist: original.artist, fullCredit: original.artist,
    artistId: String(artistId), collectionId: String(collectionId), appleAlbum: release, genre,
    day, ms, explicit, crossProviderEquivalence: false};
  byKey.set(key(original), { original, trackId, proof });
}

function reference(row) {
  const ref = byKey.get(key(row));
  if (!ref || row.recording_id || row.bandcamp_track_id || row.album_title || row.release_title) return null;
  const { original, proof } = ref;
  if ((proof.csv === bridge
      ? !original.deezer_track_id || original.source_url !== row.source_url ||
        original.source_url !== 'https://www.deezer.com/track/' + original.deezer_track_id
      : !original.preview_url) || !Number(row.duration_sec) ||
      Math.abs(1000 * row.duration_sec - proof.ms) > 1000 ||
      ['source','preview_url','label','release_date','duration_sec','deezer_track_id'].some(k =>
        String(row[k] || '') !== String(original[k] || ''))) return null;
  if (proof.csv === v15) {
    if (!original.deezer_track_id || original.status !== 'published' || original.release_date ||
        (norm(original.label) !== norm(proof.appleAlbum) &&
         norm(original.label) !== norm(proof.appleAlbum.replace(/ - (Single|EP)$/, '')))) return null;
  } else if (original.release_date !== proof.day || proof.day.endsWith('-01-01') ||
      norm(proof.appleAlbum) !== norm(row.song) + ' - single' ||
      (original.label && norm(original.label) !== norm(proof.appleAlbum))) return null;
  return ref;
}

export function selectSpecificRelease(index, row) {
  const ref = reference(row);
  if (!ref) return null;
  const { proof, trackId } = ref;
  const pool = (index.titles.get(norm(row.song)) || []).filter(t =>
    norm(t.artistName) === norm(row.artist) && Math.abs(t.trackTimeMillis - row.duration_sec * 1000) <= 2100);
  if (new Set(pool.map(t => t.trackId)).size < 2 || pool.some(t =>
    !trackShape(t) || index.conflicts.has(String(t.trackId)) || String(t.artistId) !== proof.artistId ||
    t.trackExplicitness !== proof.explicit || t.releaseDate?.slice(0, 10) !== proof.day ||
    Math.abs(t.trackTimeMillis - proof.ms) > 200)) return null;
  const exact = pool.filter(t => norm(t.collectionName) === norm(proof.appleAlbum));
  if (exact.length !== 1) return null;
  const t = exact[0];
  if (t.trackId !== trackId || t.trackTimeMillis !== proof.ms || String(t.collectionId) !== proof.collectionId ||
      t.primaryGenreName !== proof.genre || (proof.csv !== v15 && (t.trackCount !== 1 || t.trackNumber !== 1))) return null;
  const result = selectRecoveryCandidate(row, exact);
  return result.candidate ? { ...result, selection, evidence: { ...proof } } : null;
}

export function validateSpecificRelease(row, binding) {
  const ref = reference(row);
  assert.ok(ref && binding.proof.selection === selection && !binding.proof.copies && !binding.proof.edition);
  const { proof, trackId } = ref;
  assert.deepEqual(binding.proof.collaboration, proof);
  const url = new URL(binding.recordingUrl);
  assert.ok(binding.id === String(trackId) && binding.artistId === proof.artistId &&
    norm(binding.proof.artist) === norm(row.artist) && norm(binding.proof.song) === norm(row.song) &&
    binding.genre === proof.genre && Math.round(1000 * binding.durationSeconds) === proof.ms &&
    url.origin === 'https://music.apple.com' && url.pathname.endsWith('/' + proof.collectionId) &&
    url.searchParams.getAll('i').join() === binding.id);
  return true;
}
