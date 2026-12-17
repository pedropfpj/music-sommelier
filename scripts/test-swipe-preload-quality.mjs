// Replay the original 8 × 16 web swipe benchmark against the real starter
// catalog. Measures whether the NEXT recording was requested before the vote.
// This is a prediction test, not a network, latency or playback measurement.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const styles = [
  "house", "tech_house", "deep_house", "progressive_house",
  "techno", "acid_techno", "melodic_techno", "minimal_techno",
  "psytrance", "full_on_morning", "dark_psy", "psycore",
  "liquid_dnb", "drum_and_bass", "uk_garage", "downtempo", "slambient"
];
const core = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/core.json", import.meta.url), "utf8"))
  .filter(track => styles.includes(track.style));
const votes = ["like", "taste_mismatch", "unheard_pass", "taste_mismatch", "like"];
let hits = 0, styleCount = 0, familyCount = 0;
for (let session = 1; session <= 8; session++) {
  const c = createAppRuntimeTestContext();
  let cursor = (session * 2217053271) >>> 0, now = Date.UTC(2026, 11, 17);
  c.Math = Object.assign(Object.create(Math), {
    random: () => (cursor = (Math.imul(cursor, 1664525) + 1013904223) >>> 0) / 4294967296
  });
  c.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };
  c.performance = { now: () => 0 };
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.currentAuthUser = { mode: "login", username: "benchmark" };
  c.currentActiveAppTabName = () => "discover";
  c.currentCurationUserSeed = () => "benchmark-user";
  c.currentCurationVisitId = () => "benchmark-visit";
  c.curationOpenSeed = "benchmark-open";
  c.discoveryModeEl = { checked: true };
  c.styleEl = { value: "", options: styles.map(value => ({ value })) };
  c.bpmEl = { value: "" };
  c.canUseMusicDiscovery = () => true;
  c.schedulePostBootIdleTask = () => {};
  const tasks = [];
  c.window.setTimeout = fn => tasks.push(fn);
  let forecast;
  c.prewarmPlaybackCandidates = tracks => {
    assert.equal(forecast, null, "one batch per decision");
    assert.ok(tracks.length <= 4, "do not inflate the prefetch budget");
    forecast = new Set(tracks);
  };
  c.mergeExternalDatasetRows(structuredClone(core), "dataset_local_runtime_core");
  c.sanitizeCatalogByStyleRules();
  c.catalog = c.catalog.filter(t => styles.includes(t.style));
  const artists = new Set(), recordings = new Set(), genres = new Set(), families = new Set();
  const present = track => {
    assert.ok(c.trackHasAutomaticDiscoveryPreview(track));
    const credits = c.reviewedCatalogArtistKeys(track);
    const ids = new Set([c.recommendationTrackKey(track), ...c.recordingIdentityKeys(track)]);
    for (const [keys, seen] of [[credits, artists], [ids, recordings]]) {
      for (const id of keys) {
        assert.ok(!seen.has(id), "Repeated recording or artist: " + id);
        seen.add(id);
      }
    }
    genres.add(track.style);
    families.add(c.familyOf(track.style));
    c.currentRecommendation = track;
    c.lastPrefs = { style: track.style, bpm: "", context: "", energy: "", vocals: "" };
    c.markRecommendationPresented(track, { persist: false });
    c.registerSwipeStyleExposure(track.style);
  };
  present(c.catalog.find(t => t.style === "house" && c.trackHasAutomaticDiscoveryPreview(t) &&
    c.isTrackEligibleForRecommendation(t) && c.trackMatchesRequestedSubgenreEvidence(t, { style: t.style })));

  for (let i = 0; i < 16; i++) {
    forecast = null;
    const source = c.currentRecommendation;
    c.schedulePreparedSwipeDeck({ allowRefill: false });
    for (let n = 0; tasks.length && n < 2000; n++) tasks.shift()();
    assert.equal(tasks.length, 0);
    const predicted = forecast;
    const vote = votes[i % votes.length], positive = vote === "like";
    const reason = positive ? "" : vote;
    now += 30000;
    if (positive) c.userStats.likedSongs++;
    else c.userStats.skipped++;
    c.registerTrackFeedback(source, positive, {
      source: positive ? "swipe_like" : "swipe_pass", reason,
      heard: vote !== "unheard_pass", deferEffects: true
    });
    const next = c.pickPreparedSwipeTrack(source, positive, reason, vote === "taste_mismatch" ? source.artist : "");
    assert.ok(next, "No prepared track for session " + session + ", swipe " + (i + 1));
    if (predicted?.has(next.track)) hits++;
    present(next.track);
  }
  styleCount += genres.size;
  familyCount += families.size;
}
console.log({ hits, swipes: 128, meanStyles: styleCount / 8, meanFamilies: familyCount / 8 });
assert.equal(hits, 128);
assert.ok(styleCount / 8 >= 9, "Preserve variety over the previous 8.125 styles per session");
