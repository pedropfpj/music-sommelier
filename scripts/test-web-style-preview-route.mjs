import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const source = process.env.SONIC_WEB_STYLE_ROUTE_APP_PATH
  ? await readFile(process.env.SONIC_WEB_STYLE_ROUTE_APP_PATH, "utf8") : undefined;
const rows = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/styles/psybient.json", import.meta.url), "utf8"));
const filters = { style: "psybient", context: "foco", energy: "low", bpm: "", vocals: "instrumental" };
const plain = value => JSON.parse(JSON.stringify(value));

function fixture({ imported = false, isolateRepair = false } = {}) {
  const ctx = createAppRuntimeTestContext(source);
  const calls = { hydration: 0, fast: [], generation: [], presented: [], changes: 0, failed: 0 };
  ctx.window.location.protocol = "http:";
  ctx.window.setTimeout = setTimeout; ctx.window.clearTimeout = clearTimeout;
  ctx.document.documentElement.dataset.webAudience = "true";
  ctx.Event = Event;
  ctx.styleEl = {
    value: "house", options: [{ value: "house" }, { value: "psybient" }],
    dispatchEvent(event) { assert.equal(event.type, "change"); calls.changes += 1; }
  };
  for (const [name, value] of Object.entries(filters)) {
    if (name !== "style") ctx[`${name}El`] = { value };
  }
  ctx.firstRecommendationCompleted = true;
  ctx.lastPrefs = { ...filters, style: "house" };
  ctx.canUseMusicDiscovery = () => true;
  for (const name of ["playUiSfx", "setRecommendationRunBusy", "savePreferences", "scrollResultPanelIntoView"]) ctx[name] = () => {};
  ctx.applyStyleFallbackMessage = ctx.applyBpmFallbackMessage = () => "";
  ctx.presentRecommendationFailure = () => { calls.failed += 1; return false; };
  ctx.withSearchOverlay = async (_message, run) => run(() => {});
  const merge = () => {
    // Retain the exact original regression even as other repairs join this pool.
    const catalog = isolateRepair ? rows.filter(row => row.song === "Abiogenesis" ||
      !row.source_tags?.includes("discovery_preview_repair_v1")) : rows;
    ctx.mergeExternalDatasetRows(catalog, "dataset_local_runtime_psybient");
    ctx.externalDatasetImportedStyles.add("psybient");
  };
  // File-backed production rows replace only the network hydration boundary.
  // No audio is played or claimed: presentation is a recorded UI boundary.
  ctx.hydrateExternalDatasetPackInBackground = async ({ style }) => {
    assert.equal(style, "psybient"); calls.hydration += 1; merge();
  };
  ctx.presentInstantSwipeRecommendation = ({ track, prefs }) => {
    calls.presented.push({ track, prefs: plain(prefs) });
    ctx.currentRecommendation = track; ctx.lastPrefs = prefs;
    ctx.automaticDiscoveryPreviewAttempts.set(track, Promise.resolve(ctx.trackHasAutomaticDiscoveryPreview(track)));
    return true;
  };
  const actualFast = ctx.tryPresentInteractionBudgetRecommendation;
  ctx.tryPresentInteractionBudgetRecommendation = request => {
    calls.fast.push({ prefs: plain(request.prefs), preferRepairedPreview: request.preferRepairedPreview });
    return actualFast(request);
  };
  const actualGenerate = ctx.generateRecommendationWithOverlay;
  ctx.generateRecommendationWithOverlay = (prefs, options, mode) => {
    calls.generation.push({ prefs: plain(prefs), options: plain(options), mode });
    assert.equal(options.preferReadyStylePreview, true, "The web style bridge must request hydrated ready routes and exact-recording resolution");
    return actualGenerate(prefs, options, mode).catch(error => { calls.error = error.stack; throw error; });
  };
  if (imported) merge();
  return { ctx, calls };
}

{
  const { ctx, calls } = fixture();
  const load = ctx.hydrateExternalDatasetPackInBackground;
  // A cold style tap must outlive the 1200 ms single-clip timeout.
  ctx.hydrateExternalDatasetPackInBackground = async options => {
    assert.ok(options.fetchTimeoutMs >= 1550);
    await new Promise(resolve => setTimeout(resolve, 1550));
    return load(options);
  };
  assert.equal(await ctx.chooseWebDiscoveryStyle("psybient"), true);
  assert.equal(calls.presented.length, 1);
  assert.equal(calls.failed, 0);
  assert.equal(calls.hydration, 1);
}

for (const imported of [false, true]) {
  const { ctx, calls } = fixture({ imported, isolateRepair: true });
  assert.equal(await ctx.chooseWebDiscoveryStyle("psybient"), true, JSON.stringify({ imported, calls, enabled: ctx.isWebVisualRefreshEnabled(), busy: ctx.discoveryActionBusy() }));
  assert.deepEqual(plain(ctx.prefsFromManualControls()), filters, "Changing style must preserve all other selected filters");
  assert.deepEqual(plain(ctx.lastPrefs), filters);
  assert.equal(calls.changes, 1);
  assert.equal(calls.presented.length, 1);
  const selected = calls.presented[0];
  assert.equal(selected.track.artist, "Carbon Based Lifeforms");
  assert.equal(selected.track.song, "Abiogenesis");
  assert.equal(ctx.isTrackEligibleForRecommendation(selected.track), true);
  assert.equal(ctx.trackHasReadyPlaybackRoute(selected.track), true);
  assert.equal(ctx.trackHasVerifiedImmediateAudioPreview(selected.track), true);
  assert.deepEqual(selected.prefs, filters);
  if (imported) {
    assert.equal(calls.hydration, 0);
    assert.equal(calls.generation.length, 0);
    assert.equal(calls.fast.length, 1);
    assert.equal(calls.fast[0].preferRepairedPreview, true, "An already imported style must still prioritize its repaired exact clip");
  } else {
    assert.equal(calls.fast.length, 0, "An unimported style must hydrate verified clips before legacy provider IDs can win");
    assert.equal(calls.hydration, 1);
    assert.equal(calls.generation.length, 1);
    assert.deepEqual(calls.generation[0].prefs, filters);
    assert.equal(calls.generation[0].options.allowKnownFallback, false);
  }
}

{
  for (const imported of [false, true]) {
    const { ctx, calls } = fixture({ imported });
    assert.equal(await ctx.chooseWebDiscoveryStyle("psybient"), true);
    assert.equal(calls.presented.length, 1);
    const { track, prefs } = calls.presented[0];
    assert.deepEqual(prefs, filters);
    assert.ok(ctx.trackHasAutomaticDiscoveryPreview(track));
    assert.ok(rows.some(row => row.source_tags?.includes("discovery_preview_repair_v1") &&
      row.artist === track.artist && row.song === track.song && row.preview_url === track.previewUrl),
      "The full catalog must deliver a verified repair for this exact recording");
  }
}

{
  const { ctx, calls } = fixture();
  ctx.bpmEl.value = "90-110";
  ctx.generateRecommendationWithOverlay = async (prefs, options) => {
    assert.deepEqual(plain(prefs), { ...filters, bpm: "90-110" });
    assert.equal(options.preferReadyStylePreview, true);
    return false;
  };
  assert.equal(await ctx.chooseWebDiscoveryStyle("psybient"), false);
  assert.deepEqual(plain(ctx.prefsFromManualControls()), { ...filters, bpm: "90-110" }, "An unavailable result must preserve the explicit BPM range too");
  assert.equal(calls.presented.length, 0);
  assert.equal(calls.failed, 1);
}

{
  const { ctx } = fixture({ imported: true });
  const pool = ctx.catalogTracksForStyle("psybient");
  const restored = pool.find(track => track.artist === "Entheogenic" && track.song === "Baranduin");
  assert.ok(restored && ctx.trackHasAutomaticDiscoveryPreview(restored));
  const unresolved = pool.find(track => track.artist === "Aes Dana" && track.song === "Adonai (Edit)");
  assert.ok(unresolved, "The regression must exercise the actual unresolved production recording");
  assert.equal(ctx.trackHasPlayablePreviewExperience(unresolved), true, "A refreshable provider ID can appear playable before resolution");
  assert.equal(ctx.trackHasReadyPlaybackRoute(unresolved), false, "That provider ID is not evidence of an exact ready route");
  ctx.currentRecommendation = unresolved;
  // Keep provider resolution offline; actual readiness and replacement helpers run.
  ctx.resolvePreviewForTrack = async () => null;
  const excludedTrackKeys = new Set();
  assert.equal(await ctx.ensureCurrentRecommendationPlayable(filters, { requireReadyRoute: true, excludedTrackKeys }), true);
  assert.notEqual(ctx.currentRecommendation, unresolved);
  assert.equal(ctx.trackHasReadyPlaybackRoute(ctx.currentRecommendation), true);
  assert.equal(ctx.currentRecommendation.style, "psybient");
  assert.equal(excludedTrackKeys.has(ctx.recommendationTrackKey(unresolved)), true);
}

console.log("Web style preview route passed: real psybient repair priority before/after hydration, preserved filters/BPM on failure, and actual ready-route replacement of an unresolved track. Metadata/provider-boundary test; no audio playback claimed.");
