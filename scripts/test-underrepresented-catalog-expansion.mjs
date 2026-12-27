#!/usr/bin/env node
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";
import { verifiedHistoricalAudio } from "./apple-swipe-historical-assets.mjs";
import { runtimeRowKey } from "./build-runtime-catalog.mjs";
import { AUTOMATIC_REVIEWED_CATALOG_SOURCE, AUTOMATIC_REVIEWED_STYLE_SOURCES, CATALOG_RUNTIME_SOURCE_FILES } from "./catalog-runtime-sources.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const runtimeDir = path.join(rootDir, "data", "runtime-catalog-v1");
const reportPath = path.join(rootDir, "reports", "underrepresented_subgenre_expansion_v18_20260820.json");
const manifest = JSON.parse(fs.readFileSync(path.join(runtimeDir, "manifest.json"), "utf8"));
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const runtimeSource = fs.readFileSync(path.join(rootDir, "catalog-runtime.js"), "utf8");
const read = file => fs.readFileSync(path.join(rootDir, file), "utf8");
const appSource = read("app.js");
const app = createAppRuntimeTestContext(appSource);
const sourceFile = "data/underrepresented_subgenre_expansion_v18_20260820.csv";

assert.ok(CATALOG_RUNTIME_SOURCE_FILES.includes(sourceFile), "Expansion source must feed the runtime build");
const version = runtimeSource.match(/const VERSION = "([^"]+)"/)?.[1];
assert.ok(version && read("index.html").includes(`catalog-runtime.min.js?v=${version}"`), "Page and loader must select the same catalog revision");
assert.ok(appSource.includes(`EXTERNAL_DATASET_CACHE_VERSION = "${version}"`), "The app must invalidate old catalog data with the loader");
assert.equal(report.stylesExpanded, 24, "Expansion must keep all 24 priority subgenres");
assert.ok(report.tracksAdded >= 450, "Expansion must keep at least 450 verified playable rows");
assert.ok(report.artistsAdded >= 120, "Expansion must diversify every style with at least five curated artists");
assert.ok(report.diversityIncrementalTracks >= 180, "This diversity pass must add at least 180 verified tracks");
assert.ok(report.diversityIncrementalArtists >= 48, "This diversity pass must add at least 48 style-artist pairs");
assert.deepEqual(report.missingArtists, [], "Expansion must not leave unresolved artists");

const batch = app.parseDatasetCsvRecords(read(sourceFile));
assert.equal(batch.length, report.tracksAdded);
assert.equal(new Set(batch.map(runtimeRowKey)).size, batch.length, "Duplicate title in original expansion");
assert.equal(new Set(batch.map(row => [row.style, row.artist].join("::"))).size, report.artistsAdded);
for (const [style, stats] of Object.entries(report.perStyle)) {
  const rows = batch.filter(row => row.style === style);
  assert.equal(rows.length, stats.addedTracks, style);
  assert.equal(new Set(rows.map(row => row.artist)).size, stats.addedArtists, style);
}
const legacyPath = /\/itunes-assets\/Music\d+\//i;
const repairs = new Map(read("data/web-apple-swipe-repairs-v1.jsonl").trim().split(/\r?\n/)
  .filter(line => legacyPath.test(line)).map(line => JSON.parse(line))
  .map(repair => [`apple_music:${repair.id}`, repair]));
const reviewedFiles = new Map([...AUTOMATIC_REVIEWED_STYLE_SOURCES].map(([file, style]) => [style, file]));
let totalTracks = 0;
const runtimeKeys = new Set();
const focusRows = [];

for (const [style, relativePath] of Object.entries(manifest.styles || {})) {
  const tracks = JSON.parse(fs.readFileSync(path.join(runtimeDir, relativePath), "utf8"));
  assert.equal(tracks.length, manifest.counts[style], style);
  const proofs = new Map(reviewedFiles.has(style)
    ? JSON.parse(read(reviewedFiles.get(style))).records.map(({ proof }) => [proof.recordingId, proof]) : []);
  const ids = new Set();
  totalTracks += tracks.length;
  for (const track of tracks) {
    assert.equal(track.style, style);
    assert.ok(track.artist?.trim() && track.song?.trim(), `Missing artist or title in ${style}`);
    const key = runtimeRowKey(track);
    assert.ok(!runtimeKeys.has(key), `Duplicate runtime track: ${key}`);
    if (track.recording_id) {
      assert.ok(!ids.has(track.recording_id), `Repeated recording in ${style}: ${track.recording_id}`);
      ids.add(track.recording_id);
    }
    // Permit only independently verified editions and specifically pinned historical Apple assets.
    if (track.source === AUTOMATIC_REVIEWED_CATALOG_SOURCE) {
      const proof = proofs.get(track.recording_id);
      assert.ok(proof && app.reviewedCatalogRowMatches(track, proof), `Unverified edition: ${key}`);
    } else if (legacyPath.test(track.preview_url)) {
      const repair = repairs.get(track.recording_id);
      assert.ok(repair && repair.style === style && repair.artist === track.artist && repair.song === track.song &&
        repair.recordingUrl === track.source_url && repair.previewUrl === track.preview_url &&
        verifiedHistoricalAudio(repair.id, track.preview_url, repair.proof.audioSha256), `Unverified legacy preview: ${key}`);
    }
    runtimeKeys.add(key);
  }
  if (!report.perStyle?.[style]) continue;
  const artists = new Set(tracks.map((track) => String(track.artist || "").trim().toLowerCase()).filter(Boolean));
  const direct = tracks.filter((track) => (
    track.preview_url ||
    track.deezer_track_id ||
    track.bandcamp_track_id ||
    track.bandcamp_track_url ||
    track.soundcloud_track_url
  ));
  const uniqueTitles = entries => new Set(entries.map(track => `${track.artist}::${track.song}`.toLowerCase())).size;
  focusRows.push({ style, tracks, artists, titles: uniqueTitles(tracks), direct: uniqueTitles(direct) });
}

assert.ok(totalTracks >= 8_480, `Runtime catalog unexpectedly shrank to ${totalTracks} tracks`);
assert.equal(focusRows.length, 24, "Every expanded style must have a runtime shard");

for (const row of focusRows) {
  const projected = Number(report.perStyle[row.style].projectedTracks || 0);
  assert.ok(row.titles >= projected - 1, `${row.style} has ${row.titles}/${projected} projected tracks after canonical deduplication`);
  assert.ok(row.artists.size >= 7, `${row.style} still lacks the requested depth of more than four artists`);
  assert.ok(row.direct >= 10, `${row.style} has fewer than 10 direct playback routes`);
}

const blocked = [
  ["big_beat", "Fatboy Slim", /eat sleep rave repeat|future rave remix/i],
  ["extratone", "DJ Skull Vomit", /drumstep/i],
  ["crossbreed", "DJ Hidden", /amor encarcelado|mi barrio|ardiendo por ti|million gang|te encontre/i],
  ["french_house", "Modjo", /acoustic/i],
  ["makina", "DJ Konik", /techno 2024/i],
  ["makina", "DJ Skudero", /rkt lgante/i],
  ["makina", "Sistema 3", /this is techno/i],
  ["makina", "DJ Nau", /i still love you|ofa taengata|ofa taongata|^quack$/i]
];

for (const [style, artist, pattern] of blocked) {
  const row = focusRows.find((entry) => entry.style === style);
  const invalid = row?.tracks.find((track) => track.artist === artist && pattern.test(String(track.song || "")));
  assert.equal(invalid, undefined, `${style} contains a blocked cross-genre title for ${artist}`);
}

const minimumArtistDepth = Math.min(...focusRows.map((row) => row.artists.size));
console.log(`Underrepresented catalog expansion passed: ${totalTracks} tracks, ${focusRows.length} expanded styles, ${report.artistsAdded} diversified style-artist pairs, minimum depth ${minimumArtistDepth} artists/style.`);
