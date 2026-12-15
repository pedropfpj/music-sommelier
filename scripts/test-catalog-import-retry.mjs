import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const runtime = await readFile(new URL("../catalog-runtime.js", import.meta.url), "utf8");

test("a stalled warmup and an empty response both leave the next opening request usable", async () => {
  const c = createAppRuntimeTestContext();
  const deadlines = new Set();
  c.AbortController = AbortController;
  c.setTimeout = callback => { deadlines.add(callback); return callback; };
  c.clearTimeout = handle => deadlines.delete(handle);
  let calls = 0, merges = 0;
  c.fetch = async (url, { signal }) => {
    if (url.includes("manifest.json")) return { ok: true, json: async () => ({ core: "core.json" }) };
    assert.ok(url.includes("core.json"));
    calls++;
    if (calls === 1) {
      return { ok: true, json: () => new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new Error("stalled body")));
        assert.equal(deadlines.size, 1);
        [...deadlines][0]();
      }) };
    }
    return { ok: true, json: async () => calls === 2 ? [] : [{ style: "house" }] };
  };
  vm.runInContext(runtime, c);
  c.mergeExternalDatasetRows = rows => { merges++; return { tracksImported: rows.length }; };
  c.finalizeExternalDatasetRuntimeMerge = result => result;
  const load = () => c.hydrateExternalDatasetPackInBackground();
  const assertReleased = () => {
    assert.equal(deadlines.size, 0);
    assert.equal(c.externalDatasetImportPromise, null);
    assert.equal(c.externalDatasetImportStarted, false);
    assert.equal(c.externalDatasetImportDone, false);
  };
  const joined = await Promise.allSettled([load(), load()]);
  assert.equal(calls, 1);
  for (const result of joined) assert.match(result.reason.message, /stalled body/);
  assertReleased();
  await assert.rejects(load(), /runtime_catalog_empty_core/);
  assertReleased();
  assert.equal((await load()).tracksImported, 1);
  assert.equal(c.externalDatasetImportDone, true);
  assert.equal(await load(), null);
  assert.equal(calls, 3);
  assert.equal(merges, 1);
  assert.equal(deadlines.size, 0);
});

test("an empty fallback read does not retire core or style hydration", async () => {
  const c = createAppRuntimeTestContext();
  c.readExternalDatasetRowsFromPath = async () => [];
  c.REVIEWED_STYLE_CATALOG_PATHS = c.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS = {};
  c.mergeExternalDatasetRows = rows => ({ tracksImported: rows.length });
  c.finalizeExternalDatasetRuntimeMerge = result => result;
  for (const style of ["", "house"]) await c.hydrateExternalDatasetPackInBackground({ style });
  assert.equal(c.externalDatasetImportDone, false);
  assert.equal(c.externalDatasetImportedStyles.has("house"), false);
  c.readExternalDatasetRowsFromPath = async () => [{ style: "house" }];
  for (const style of ["", "house"]) await c.hydrateExternalDatasetPackInBackground({ style });
  assert.equal(c.externalDatasetImportDone, true);
  assert.equal(c.externalDatasetImportedStyles.has("house"), true);
});

const opening = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/opening.json", import.meta.url), "utf8"));

test("the opening reserve has distinct artists, covers and automatic clips independent of the primary recordings", async () => {
  const core = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/core.json", import.meta.url), "utf8"));
  const clips = new Set(core.map(row => row.preview_url));
  const names = new Set(core.map(row => row.artist));
  assert.ok(opening.length > 0 && opening.some(row => !names.has(row.artist)));
  assert.equal(new Set(opening.map(row => row.artist)).size, opening.length);
  for (const row of opening) {
    assert.match(row.cover_art_url, /^https:\/\//);
    assert.match(row.preview_url, /^https:\/\/audio-ssl\.itunes\.apple\.com\/itunes-assets\/AudioPreview/);
    assert.ok(!clips.has(row.preview_url));
    clips.add(row.preview_url);
  }
});

// Exercise the actual button, loader, history checks and presenter. Only the
// network, initial boot work, DOM and audio output are replaced here.
function returningGuest() {
  const c = createAppRuntimeTestContext();
  Object.assign(c.window, { setTimeout, clearTimeout });
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.currentAuthUser = { mode: "guest" };
  c.Math = Object.assign(Object.create(Math), { random: () => 0.37 });
  c.styleEl = { value: "", options: Object.keys(c.STYLE_BPM_RULES).map(value => ({ value })) };
  c.discoveryModeEl = { checked: false };
  const storage = new Map();
  c.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const heard = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview).filter(c.isTrackEligibleForRecommendation);
  assert.ok(heard.length);
  for (const track of heard) c.rememberAnonymousExposure(track);
  c.anonymousExposureCache = null;
  const requests = [], attempts = [];
  c.ensureOpeningRotationSlot = c.startLocalBootCatalogHydration = async () => null;
  c.loadAuthorizedPreviewCatalog = () => null;
  c.withSearchOverlay = async (_message, run) => run(() => {});
  for (const key of [
    "playUiSfx", "reportDiscoveryInteractionLatency", "trackFirstRecommendationEvent",
    "restoreInitialRecommendationUiSafely", "setInitialRecommendationBusy", "setRecommendationRunBusy",
    "renderStyleInfoBubble", "applyGenreVibeTheme", "renderSwipeStyleRail", "renderRecommendation",
    "renderDiscovery", "scheduleSuggestionQueueRefresh", "scrollResultPanelIntoView", "savePreferences"
  ]) c[key] = () => {};
  c.applyStyleFallbackMessage = c.applyBpmFallbackMessage = () => "";
  c.registerRecommendationDelivery = track => c.rememberAnonymousExposure(track);
  c.renderPreview = async (track, { requireAutomaticPlayback }) => {
    attempts.push({ track, requireAutomaticPlayback, blocked: c.trackBlockedByKnownSignals(track) });
    return c.trackHasAutomaticDiscoveryPreview(track);
  };
  c.window.SonicCatalogRuntime = {
    loadCore: async () => { requests.push("core"); throw new Error("core offline"); },
    loadStyle: async style => { requests.push(style); return []; }
  };
  c.fetchWithTimeout = async url => {
    requests.push(url.split("?")[0]);
    return { ok: true, json: async () => opening };
  };
  assert.equal(c.tryRunInstantPrimaryRecommendation(), false, "All starters have already been heard");
  return { c, attempts, requests, heard };
}

test("a returning guest tapping twice during an outage receives one fresh automatic preview from the reserve", async () => {
  const { c, attempts, requests, heard } = returningGuest();
  const taps = await Promise.all([c.runPrimaryRecommendationAction(), c.runPrimaryRecommendationAction()]);
  assert.deepEqual(taps, [true, true]);
  assert.deepEqual(requests, ["core", "data/runtime-catalog-v1/opening.json"]);
  assert.equal(attempts.length, 1);
  const { track, blocked, requireAutomaticPlayback } = attempts[0];
  assert.equal(requireAutomaticPlayback, true);
  assert.equal(blocked, false);
  assert.equal(c.trackHasAutomaticDiscoveryPreview(track), true);
  assert.ok(opening.some(row => row.preview_url === track.previewUrl));
  assert.ok(heard.every(old => c.anonymousTrackWasRecentlyExposed(old)));
  assert.equal(c.firstRecommendationCompleted, true);
  assert.equal(await c.runPrimaryRecommendationAction(), true);
  assert.equal(attempts.length, 2);
  assert.notEqual(c.recommendationTrackKey(attempts[1].track), c.recommendationTrackKey(track));
  assert.notEqual(attempts[1].track.artist, track.artist);
});

for (const change of ["filter", "session"]) {
  test(`a reserve response cannot start playback after the ${change} changes`, async () => {
    const { c, attempts, requests } = returningGuest();
    const before = c.catalog.length;
    const fetch = c.fetchWithTimeout;
    c.fetchWithTimeout = async url => {
      const result = await fetch(url);
      if (change === "filter") c.styleEl.value = "house";
      else c.recommendationSessionGeneration++;
      return result;
    };
    assert.equal(await c.runPrimaryRecommendationAction(), false);
    assert.deepEqual(requests, ["core", "data/runtime-catalog-v1/opening.json"]);
    assert.equal(c.catalog.length, before);
    assert.equal(attempts.length, 0);
    assert.equal(c.firstRecommendationCompleted, false);
  });
}

test("a slow core cannot replace the first card once the reserve starts playing", async () => {
  const { c, attempts } = returningGuest();
  let resolve;
  c.window.SonicCatalogRuntime.loadCore = () => new Promise(done => { resolve = done; });
  assert.equal(await c.runPrimaryRecommendationAction(), true);
  const shown = c.currentRecommendation;
  resolve(opening);
  await new Promise(done => setImmediate(done));
  assert.equal(c.openingCatalogRequest, null);
  assert.equal(c.currentRecommendation, shown);
  assert.equal(attempts.length, 1);
});

test("a restored style loads only its own shard when the starter catalog is exhausted", async () => {
  const { c, attempts, requests } = returningGuest();
  c.styleEl.value = "full_on_night";
  const rows = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/styles/full_on_night.json", import.meta.url), "utf8"));
  c.window.SonicCatalogRuntime.loadStyle = async style => { requests.push(style); return rows; };
  assert.equal(await c.runPrimaryRecommendationAction(), true);
  assert.deepEqual(requests, ["full_on_night"]);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].requireAutomaticPlayback, true);
  assert.equal(attempts[0].track.style, "full_on_night");
  assert.equal(attempts[0].blocked, false);
});
