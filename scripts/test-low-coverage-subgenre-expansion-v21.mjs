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
const reportPath = path.join(rootDir, "reports", "low_coverage_subgenre_expansion_v21_20260820.json");
const manifest = JSON.parse(fs.readFileSync(path.join(runtimeDir, "manifest.json"), "utf8"));
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const runtimeSource = fs.readFileSync(path.join(rootDir, "catalog-runtime.js"), "utf8");
const read = file => fs.readFileSync(path.join(rootDir, file), "utf8");
const appSource = read("app.js");
const app = createAppRuntimeTestContext(appSource);
const sourceFile = "data/low_coverage_subgenre_expansion_v21_20260820.csv";

assert.ok(CATALOG_RUNTIME_SOURCE_FILES.includes(sourceFile), "Low-coverage expansion must feed the runtime build");
const version = runtimeSource.match(/const VERSION = "([^"]+)"/)?.[1];
assert.ok(version && read("index.html").includes(`catalog-runtime.min.js?v=${version}"`), "Page and loader must select the same catalog revision");
assert.ok(appSource.includes(`EXTERNAL_DATASET_CACHE_VERSION = "${version}"`), "The app must invalidate old catalog data with the loader");
assert.equal(report.stylesExpanded, 58, "Expansion must retain all 58 low-coverage subgenres");
assert.ok(report.tracksAdded >= 675, "Expansion must retain at least 675 verified playable rows");
assert.ok(report.artistsAdded >= 173, "Expansion must retain all curated style-artist pairs");
assert.deepEqual(report.missingArtists, [], "Expansion must not leave unresolved artists");

const rejectedHomonyms = new Map([
  ["ghettotech", new Set(["dj nasty"])],
  ["atmospheric_jungle", new Set(["blame"])],
  ["deconstructed_club", new Set(["sophie"])],
  ["chillstep", new Set(["sorrow"])],
  ["ghetto_house", new Set(["dj milton"])],
  ["chicago_house", new Set(["adonis"])],
  ["berlin_school", new Set(["redshift"])]
]);

// Keep the historical import strict even when later editions or reviewed style corrections change the live shards.
const batch = app.parseDatasetCsvRecords(read(sourceFile));
assert.equal(batch.length, report.tracksAdded);
assert.equal(new Set(batch.map(row => row.style)).size, report.stylesExpanded);
assert.equal(new Set(batch.map(row => [row.style, row.artist].join("::"))).size, report.artistsAdded);
assert.equal(new Set(batch.map(runtimeRowKey)).size, batch.length, "Duplicate title in original batch");
for (const [style, stats] of Object.entries(report.perStyle)) {
  const rows = batch.filter(row => row.style === style);
  assert.equal(rows.length, stats.addedTracks, style);
  assert.equal(new Set(rows.map(row => row.artist)).size, stats.batchArtists, style);
}
const legacyPath = /\/itunes-assets\/Music\d+\//i;
for (const row of batch) {
  assert.doesNotMatch(row.preview_url, legacyPath);
  assert.ok(!rejectedHomonyms.get(row.style)?.has(row.artist.trim().toLowerCase()), row.artist);
}

// Numbered Apple paths need either a matching reviewed recording or the exact pinned repair.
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
  const recordingIds = new Set();
  const direct = new Map();
  totalTracks += tracks.length;
  for (const track of tracks) {
    assert.equal(track.style, style, "Recording is in the wrong style shard");
    const artist = String(track.artist || "").trim().toLowerCase();
    const song = String(track.song || "").trim().toLowerCase();
    assert.ok(artist && song, `Missing artist or title in ${style}`);
    const key = runtimeRowKey(track);
    assert.ok(!runtimeKeys.has(key), `Duplicate runtime track: ${key}`);
    if (track.recording_id) {
      assert.ok(!recordingIds.has(track.recording_id), `Repeated recording in ${style}: ${track.recording_id}`);
      recordingIds.add(track.recording_id);
    }
    const reviewed = track.source === AUTOMATIC_REVIEWED_CATALOG_SOURCE;
    if (reviewed) {
      // A title or artist name alone never exempts a reissue or a previously rejected homonym.
      const proof = proofs.get(track.recording_id);
      assert.ok(proof && app.reviewedCatalogRowMatches(track, proof), `Unverified edition: ${key}`);
    } else {
      assert.ok(!rejectedHomonyms.get(style)?.has(artist), `${style} retained rejected homonym ${track.artist}`);
      if (legacyPath.test(track.preview_url)) {
        const repair = repairs.get(track.recording_id);
        assert.ok(repair && repair.style === style && repair.artist === track.artist && repair.song === track.song &&
          repair.recordingUrl === track.source_url && repair.previewUrl === track.preview_url &&
          verifiedHistoricalAudio(repair.id, track.preview_url, repair.proof.audioSha256), `Unverified legacy preview: ${key}`);
      }
    }
    assert.ok(!(style === "kuduro_eletronico" && artist === "pongo" && song === "lose my mind"), "Kuduro retained the blocked cross-genre Pongo title");
    runtimeKeys.add(key);
    // Native and web may expose different editions, but they contribute only one title to coverage.
    if (track.preview_url || track.deezer_track_id || track.bandcamp_track_id || track.bandcamp_track_url || track.soundcloud_track_url) {
      direct.set(`${artist}::${song}`, artist);
    }
  }
  if (!report.perStyle?.[style]) continue;
  focusRows.push({ style, direct: direct.size, directArtists: new Set(direct.values()).size });
}

assert.ok(totalTracks >= 9_160, `Runtime catalog unexpectedly shrank to ${totalTracks} tracks`);
assert.equal(focusRows.length, 58, "Every expanded low-coverage style must have a runtime shard");

for (const row of focusRows) {
  assert.ok(row.direct >= 18, `${row.style} has only ${row.direct} direct playback routes`);
  assert.ok(row.directArtists >= 5, `${row.style} has only ${row.directArtists} playable artists`);
}

const minimumTracks = Math.min(...focusRows.map((row) => row.direct));
const minimumArtists = Math.min(...focusRows.map((row) => row.directArtists));
console.log(`Low-coverage expansion passed: ${totalTracks} rows, ${focusRows.length} focus styles, minimum ${minimumTracks} distinct titles and ${minimumArtists} artists with direct playback routes/style.`);
