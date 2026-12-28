import assert from "node:assert/strict";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

function session() {
  const c = createAppRuntimeTestContext();
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.currentAuthUser = { mode: "login", username: "offline-continuation" };
  c.currentActiveAppTabName = () => "discover";
  c.performance = { now: () => 0 };
  c.discoveryModeEl = { checked: true };
  c.styleEl = { options: Object.keys(c.STYLE_BPM_RULES).map(value => ({ value, text: value })), value: "house" };
  c.swipeUserAnchoredStyle = "house";
  c.bpmEl = { value: "", options: [] };
  c.externalDatasetImportedStyles.add("house");
  c.prewarmPlaybackCandidates = c.renderDiscoveryFilterSummary = c.showToast = () => {};
  const tracks = c.catalog.filter(t => t.style === "house" && c.trackHasAutomaticDiscoveryPreview(t));
  c.currentRecommendation = tracks[0];
  c.lastPrefs = c.preparedSwipePreferences();
  c.canUseMusicDiscovery = () => true;
  const played = [];
  c.presentInstantSwipeRecommendation = options => {
    played.push(options);
    c.currentRecommendation = options.track;
    return true;
  };
  return { c, tracks, played };
}

test("three distinct passes change style even with a warm exact deck, without fabricating taste votes", async () => {
  const { c, tracks, played } = session();
  const pass = t => c.recordStylePass(t, "unheard_pass");
  pass(tracks[0]); pass(tracks[0]);
  assert.equal(c.swipePassRun.count, 1);
  c.recordStylePass(tracks[1], "preview_issue");
  assert.equal(c.swipePassRun, null);
  pass(tracks[0]); pass(tracks[1]);
  const source = c.currentRecommendation = { ...tracks[1], song: "Third" };
  await c.prepareStyleContinuation(source, c.lastPrefs, true, false);
  assert.equal(c.presentStyleContinuation(source), false);
  pass(source);
  c.pickPreparedSwipeTrack = () => assert.fail("the old anchor must not win on the third pass");
  assert.ok(await c.selectAfterSwipeFeedback({ likedTrack: source, positive: false, feedbackReason: "unheard_pass", afterTouchGlide: true }, 16));
  assert.equal(played.length, 1);
  assert.notEqual(played[0].track.style, "house");
  assert.equal(played[0].stoppedGeneration, 16);
  assert.equal(played[0].afterTouchGlide, true);
  assert.equal(c.styleEl.value, "");
  assert.equal(c.swipePassRun, null);
  assert.equal(c.adaptiveModel.dislikedStyles.size, 0);
  assert.equal(c.dislikedTrackHistory.length, 0);
  assert.equal(c.preparedSwipeAllowed(tracks[0], {}, played[0].track, c.preparedSwipeConstraints(played[0].track)), false);
  for (let i = 0; i < 8; i++) c.registerSwipeStyleExposure("techno");
  assert.equal(c.recentStyleExits.has("house"), false);
});

test("exhaustion prefers a related artist, checks BPM and preserves the manual context", async () => {
  const { c, tracks, played } = session();
  const source = tracks[0];
  c.bpmEl.value = "120-130";
  c.contextEl = { value: "warmup" };
  c.externalDatasetImportedStyles.add("deep_house");
  const prefs = c.preparedSwipePreferences();
  assert.equal(await c.continueAfterStyleExhaustion(source, prefs), false);
  for (const t of tracks) c.addArtistKeysToSet(c.seenArtistsMemory, t.artist);
  assert.equal(await c.continueAfterStyleExhaustion(source, prefs), true);
  assert.equal(played[0].track.style, "deep_house");
  assert.equal(c.explicitSwipeAnchorStyle(), "deep_house");
  assert.equal(played[0].prefs.context, "warmup");
  assert.equal(played[0].prefs.bpm, "120-130");
  assert.ok(c.trackMatchesBpmPreference(played[0].track, "120-130"));
  assert.ok(c.trackHasAutomaticDiscoveryPreview(played[0].track));
  assert.equal(c.recommendationArtistBlockedForPresentation(played[0].track, source), false);
});

test("an artist blocked after preparation and an already heard recording cannot be served", async () => {
  const { c, tracks, played } = session();
  await c.prepareStyleContinuation(tracks[0], c.lastPrefs, false, true);
  const [a,b,d] = c.swipeContinuation.tracks;
  c.addArtistKeysToSet(c.blockedArtistsMemory, a.artist);
  c.seenTrackKeysMemory.add(c.recommendationTrackKey(b));
  assert.ok(c.presentStyleContinuation(tracks[0]));
  assert.equal(played[0].track, d);
});

test("changed session, control, visibility, quota or failed presentation leave selection intact", async () => {
  for (const change of [
    c => c.recommendationSessionGeneration++, c => c.bpmEl.value = "155-175",
    c => c.discoveryModeEl.checked = false, c => c.document.hidden = true,
    c => c.canUseMusicDiscovery = () => false, c => c.presentInstantSwipeRecommendation = () => false
  ]) {
    const { c, tracks, played } = session();
    await c.prepareStyleContinuation(tracks[0], c.lastPrefs, false, true);
    change(c);
    assert.equal(c.presentStyleContinuation(tracks[0]), false);
    assert.equal(c.styleEl.value, "house");
    assert.equal(c.explicitSwipeAnchorStyle(), "house");
    assert.equal(played.length, 0);
  }
});

test("unloaded styles and incompatible tempos do not silently drop filters", async () => {
  const { c, tracks, played } = session();
  c.externalDatasetImportedStyles.clear();
  assert.equal(await c.continueAfterStyleExhaustion(tracks[0], c.lastPrefs), false);
  c.bpmEl.value = "200-220";
  await c.prepareStyleContinuation(tracks[0], c.preparedSwipePreferences(), false, true);
  assert.equal(c.presentStyleContinuation(tracks[0]), false);
  assert.equal(played.length, 0);
  assert.equal(c.bpmEl.value, "200-220");
});

test("a narrow BPM refill reads the local catalog and only stages matching fresh recordings", async () => {
  const { c, tracks } = session();
  const rows = JSON.parse(await (await import("node:fs/promises")).readFile(
    new URL("../data/runtime-catalog-v1/core.json", import.meta.url), "utf8"));
  c.window.SonicCatalogRuntime = { loadCore: async () => rows, loadStyle: async () => [] };
  c.window.setTimeout = callback => queueMicrotask(callback);
  const prefs = { ...c.lastPrefs, style: "", bpm: "155-175", context: "peak" };
  const before = c.catalog.length;
  assert.equal(await c.refillTempoDeck(tracks[0], prefs, () => false), false);
  assert.equal(c.catalog.length, before);
  assert.ok(await c.refillTempoDeck(tracks[0], prefs, () => true));
  const constraints = c.preparedSwipeConstraints(tracks[0]);
  const playable = c.catalog.slice(before).filter(t => c.preparedSwipeAllowed(t, prefs, tracks[0], constraints));
  assert.ok(new Set(playable.map(t => t.style)).size >= 3);
  assert.ok(playable.every(track => c.resolveExactBpm(track) >= 155 && c.resolveExactBpm(track) <= 175));
  assert.equal(c.currentRecommendation, tracks[0]);
});

test("switching tabs while a style loads cancels the previous handoff", async () => {
  const { c, tracks, played } = session();
  c.window.SonicCatalogRuntime = { loadStyle: async () => [] };
  c.hydrateExternalDatasetPackInBackground = async () => { c.currentActiveAppTabName = () => "library"; };
  await c.prepareStyleContinuation(tracks[0], c.lastPrefs, false, true);
  assert.equal(c.presentStyleContinuation(tracks[0]), false);
  assert.equal(played.length, 0);
  assert.equal(c.styleEl.value, "house");
});

test("two different heard rejections pivot early, while a cloned card or an unheard pass cannot count twice", async () => {
  const { c, tracks, played } = session();
  c.recordStylePass(tracks[0], "taste_mismatch");
  c.recordStylePass({ ...tracks[0] }, "taste_mismatch");
  assert.equal(c.swipePassRun.count, 1);
  const second = c.currentRecommendation = tracks[1];
  await c.prepareStyleContinuation(second, c.lastPrefs, true, false);
  c.recordStylePass(second, "taste_mismatch");
  c.pickPreparedSwipeTrack = () => assert.fail("must leave the rejected station");
  assert.ok(await c.selectAfterSwipeFeedback({ likedTrack: second, positive: false }, 1));
  assert.equal(played.length, 1);
  assert.notEqual(played[0].track.style, "house");
  assert.equal(c.recentStyleExits.get("house"), 8);
  assert.equal(c.recentHeardPasses.has("house"), false);

  const other = session();
  other.c.recordStylePass(other.tracks[0], "unheard_pass");
  other.c.recordStylePass(other.tracks[1], "taste_mismatch");
  assert.equal(other.c.swipePassRun.heard, 1);
  other.c.discoveryModeEl.checked = false;
  other.c.recordStylePass(other.tracks[0], "taste_mismatch");
  assert.equal(other.c.swipePassRun, null);
});

test("interleaved rejections expire and do not cross manual filter contexts", () => {
  for (const mode of ["recent", "old", "different"]) {
    const { c, tracks } = session();
    c.styleEl.value = c.swipeUserAnchoredStyle = "";
    c.recordStylePass(tracks[0], "taste_mismatch");
    c.recordStylePass({ ...tracks[0], style: "techno", song: "Other" }, "unheard_pass");
    for (let n = 0; n < (mode === "old" ? 7 : 2); n++) c.registerSwipeStyleExposure("techno");
    if (mode === "different") c.bpmEl.value = "120-130";
    c.recordStylePass(tracks[1], "taste_mismatch");
    assert.equal(c.swipePassRun.count, 1);
    assert.equal(c.swipePassRun.heard, mode === "recent" ? 2 : 1);
  }
});

test("the backup remains usable while a more relevant style loads and stale results cannot hijack it", async () => {
  const { c, tracks, played } = session();
  let release, requested;
  c.swipeContinuationStyles = () => ["indie_pop", "deep_house", "techno", "afro_house"];
  c.currentProfileMusicStyles = () => ["indie_pop"];
  c.window.SonicCatalogRuntime = { loadStyle: async () => [] };
  c.hydrateExternalDatasetPackInBackground = ({style}) => {
    requested = style;
    return new Promise(resolve => { release = resolve; });
  };
  const loading = c.prepareStyleContinuation(tracks[0], c.lastPrefs, true, false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requested, "indie_pop");
  assert.ok(c.presentStyleContinuation(tracks[0], { changingTaste: true }));
  assert.equal(played.length, 1);
  release();
  await loading;
  assert.equal(played.length, 1);
});

test("recent taste can lift a relevant option over an equally liked but recently rejected one", () => {
  const { c } = session();
  const rank = (like, pass) => {
    c.likedTrackHistory = [{ style: like, likedAt: "2026-12-10" }];
    c.dislikedTrackHistory = [{ style: pass, likedAt: "2026-12-11", source: "swipe_pass" }];
    return c.swipeContinuationStyles("house", true, c.lastPrefs);
  };
  const a = rank("techno", "melodic_techno");
  const b = rank("melodic_techno", "techno");
  assert.ok(a.includes("techno") && a.includes("melodic_techno"));
  assert.ok(a.indexOf("techno") < a.indexOf("melodic_techno"));
  assert.ok(b.indexOf("melodic_techno") < b.indexOf("techno"));
});

test("open discovery takes a short detour only after hearing distinct sibling styles", () => {
  const { c, tracks } = session();
  c.swipeUserAnchoredStyle = c.styleEl.value = "";
  const prefs = c.preparedSwipePreferences();
  const house = tracks[0];
  const deep = c.catalog.find(t => t.style === "deep_house");
  const family = c.familyOf(house.style);
  const detour = () => !!c.recentSwipeTaste(prefs).detours?.has(family);
  c.recordStylePass(house, "taste_mismatch");
  c.recordStylePass(deep, "unheard_pass");
  assert.equal(detour(), false);
  c.recordStylePass(deep, "preview_issue");
  assert.equal(detour(), false);
  assert.ok(c.recentSwipeTaste(prefs, deep, false).detours.has(family));
  assert.equal(detour(), false, "predicting a pass does not train the session");
  c.recordStylePass(deep, "taste_mismatch");
  assert.equal(detour(), true);
  assert.equal(c.recentSwipeTaste({ ...prefs, context: "warmup" }).detours, null);
  assert.equal(c.recentSwipeTaste({ ...prefs, style: "house" }).detours, null);
  const taste = c.recentSwipeTaste(prefs);
  c.preparedSwipeScore = (_track, _prefs, score) => score;
  const score = style => c.preparedSwipeVoteScore({style}, prefs, deep, false, "taste_mismatch", taste);
  assert.ok(score("uk_garage") > score("techno"));
  assert.ok(score("techno") > score("house"));
  c.resetSwipeFamilyPasses("techno");
  assert.equal(detour(), true);
  c.resetSwipeFamilyPasses("house");
  assert.equal(detour(), false);
  c.recordStylePass(house, "taste_mismatch");
  c.recordStylePass(deep, "taste_mismatch");
  assert.equal(detour(), true);
  for (let i = 0; i < 7; i++) c.registerSwipeStyleExposure("techno");
  assert.equal(detour(), false);
});

test("one recording tagged in two subgenres is not a family rejection", () => {
  const { c, tracks } = session();
  c.swipeUserAnchoredStyle = c.styleEl.value = "";
  c.recordStylePass(tracks[0], "taste_mismatch");
  c.recordStylePass({ ...tracks[0], style: "deep_house" }, "taste_mismatch");
  assert.equal(c.recentSwipeTaste(c.preparedSwipePreferences()).detours, null);
});
