import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Exercise the app's selector, exclusions and audio-source checks against the
// starter catalog. Only scheduling, actual I/O and final presentation are fakes.
function fixture() {
  const c = createAppRuntimeTestContext();
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.currentAuthUser = { mode: "login", username: "offline-deck-test" };
  c.currentActiveAppTabName = () => "discover";
  c.Math = Object.assign(Object.create(Math), { random: () => 0 });
  const [source, sameStyle] = c.catalog.filter(t => t.style === "house" && c.trackHasAutomaticDiscoveryPreview(t));
  const other = c.catalog.find(t => t.style === "melodic_techno" && c.trackHasAutomaticDiscoveryPreview(t));
  assert.ok(source && sameStyle && other, "Need playable starter recordings in two families");
  c.currentRecommendation = source;
  c.lastPrefs = { style: source.style };
  c.discoveryModeEl = { checked: true };
  c.bpmEl = { value: "" };
  c.canUseMusicDiscovery = () => true;
  const tasks = [], warmed = [];
  c.window.setTimeout = fn => tasks.push(fn);
  c.prewarmPlaybackCandidates = tracks => warmed.push(...tracks);
  const step = () => { assert.ok(tasks.length, "Preparation should resume"); tasks.shift()(); };
  const finish = () => {
    for (let i = 0; tasks.length && i < 1000; i++) step();
    assert.equal(tasks.length, 0, "Preparation must stop once the pool is exhausted or the deck is full");
  };
  const prepare = tracks => {
    if (tracks) c.catalog = tracks;
    c.schedulePreparedSwipeDeck();
    finish();
  };
  const pick = () => c.pickPreparedSwipeTrack(source, true)?.track;
  return { c, source, sameStyle, other, tasks, warmed, step, finish, prepare, pick };
}

test("background selection yields to the finger, animation and active selector without recording deliveries", () => {
  const { c, source, step, finish, warmed } = fixture();
  let checks = 0;
  const eligible = c.isTrackEligibleForRecommendation;
  c.isTrackEligibleForRecommendation = track => { checks++; return eligible(track); };
  c.schedulePreparedSwipeDeck();
  c.swipeDragState = { pointerId: 1 }; step(); c.swipeDragState = null;
  c.swipeVisualGhosts.add({}); step(); c.swipeVisualGhosts.clear();
  c.recommendationRunBusy = true; step(); c.recommendationRunBusy = false;
  assert.equal(checks, 0);
  assert.equal(warmed.length, 0);
  finish();
  assert.ok(checks > 0 && warmed.length > 0);
  assert.equal(c.currentRecommendation, source);
  assert.equal(c.seenTrackKeysMemory.size + c.seenArtistsMemory.size + c.seenRecordingIdsMemory.size, 0);
  assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 0);
});

test("a large pool is processed in slices and release uses bounded work independent of catalog size", async () => {
  const { c, source, step, finish } = fixture();
  const row = c.catalog.find(t => !c.trackHasAutomaticDiscoveryPreview(t));
  c.catalog = [...Array(500).fill(row), ...c.catalog];
  let visits = 0, scores = 0;
  const allowed = c.preparedSwipeAllowed;
  c.preparedSwipeAllowed = (...args) => { visits++; return allowed(...args); };
  c.schedulePreparedSwipeDeck();
  step();
  assert.ok(visits < 100, "A single callback should not scan the entire catalog");
  finish();
  assert.ok(c.preparedSwipeTracks.length > 8, "Exercise a deck larger than the scoring window");
  visits = 0;
  c.getAdaptiveScore = () => ++scores;
  c.pickAuthorizedPreviewTrack = () => assert.fail("Should not enter the fallback search");
  c.catalog = new Proxy(c.catalog, { get() { assert.fail("No catalog scan on release"); } });
  let delivered;
  c.presentInstantSwipeRecommendation = ({ track }) => { delivered = track; return true; };
  const advance = c.advanceAfterSwipeFeedback({ likedTrack: source });
  assert.ok(delivered && delivered !== source, "Dispatch presentation inside the gesture task");
  assert.ok(await advance);
  assert.ok(scores > 0 && scores <= 8 && visits <= 16);
});

test("a short rebuild slice keeps a complete selection window for a rapid second swipe", () => {
  const { c, prepare, step, finish, pick } = fixture();
  prepare();
  const ready = Array.from(c.preparedSwipeTracks);
  assert.ok(ready.length >= 8);
  let now = 0;
  c.performance = { now: () => now += 5 };
  c.schedulePreparedSwipeDeck();
  step();
  assert.deepEqual(Array.from(c.preparedSwipeTracks), ready);
  assert.ok(ready.includes(pick()));
  finish();
});

test("artist identity parsing is reusable without sharing the mutable exclusions", () => {
  const { c } = fixture();
  const name = "Alicia & Team";
  const a = c.artistMatchingKeys(name);
  assert.ok(a.size);
  a.add("different performer");
  assert.ok(!c.artistMatchingKeys(name).has("different performer"));
  c.artistMatchingKeys(name).clear();
  assert.ok(c.artistMatchingKeys(name).size);
});

test("a buffered player waiting to start keeps priority until playback or the deadline", () => {
  const { c } = fixture();
  let now = 1;
  c.performance = { now: () => now };
  c.swipePreviewPriorityUntil = 300;
  c.trackPreview = { readyState: 4, dataset: { previewTrackKey: "current" } };
  c.activePlayback = { type: "preview", player: c.trackPreview, state: "loading" };
  assert.ok(c.swipePreviewStarting());
  c.activePlayback.state = "playing";
  assert.ok(!c.swipePreviewStarting());
  c.activePlayback.state = "loading";
  now = 301;
  assert.ok(!c.swipePreviewStarting());
});

test("first delivery can be prepared before lastPrefs, then resumed after a hidden tab", () => {
  const { c, prepare, pick, warmed } = fixture();
  c.lastPrefs = null;
  c.document.hidden = true;
  prepare();
  assert.equal(c.preparedSwipeJob.suspended, true);
  assert.equal(warmed.length, 0);
  c.document.hidden = false;
  prepare();
  assert.equal(c.preparedSwipeJob, null);
  assert.ok(pick());
});

test("release validates only until a playable winner and can use the reserves", () => {
  const { c, source, prepare } = fixture();
  prepare();
  const order = Array.from(c.preparedSwipeTracks);
  assert.ok(order.length > 8);
  c.crossFamilyExplorationDue = () => false;
  c.preparedSwipeScore = track => order.indexOf(track);
  const check = c.preparedSwipeAllowed;
  for (const blocked of [0, 2, 8, order.length]) {
    const tested = [];
    c.preparedSwipeAllowed = (track, ...args) => {
      tested.push(track);
      return tested.length > blocked && check(track, ...args);
    };
    const choice = c.pickPreparedSwipeTrack(source, true);
    assert.equal(choice?.track, blocked < 8 ? order[7 - blocked] : order[blocked]);
    assert.equal(tested.length, Math.min(order.length, blocked + 1));
    assert.deepEqual(Array.from(c.preparedSwipeTracks), order);
  }
});

test("four warm slots cover both votes without reordering the deck or committing a prediction", () => {
  const { c, source, sameStyle, prepare, warmed } = fixture();
  prepare();
  const other = c.preparedSwipeTracks.filter(t => c.familyOf(t.style) !== c.familyOf(source.style)).slice(0, 5);
  assert.equal(other.length, 5);
  const retained = [...other, sameStyle];
  c.preparedSwipeTracks = retained.slice();
  warmed.length = 0;
  // Three projections share one candidate extraction. Release is still
  // independently bounded by the eight-candidate test above.
  const features = c.preparedSwipeFeatures;
  const extracted = new Set();
  c.preparedSwipeFeatures = (...args) => {
    assert.ok(!extracted.has(args[0]));
    extracted.add(args[0]);
    return features(...args);
  };
  let scored = 0;
  c.getAdaptiveScore = track => {
    scored++;
    return track === sameStyle ? 0 : track === other[4] ? 5 : 3;
  };
  c.personalTasteScore = () => 0;
  prepare();
  assert.equal(extracted.size, 8);
  assert.equal(scored, 3 * 8);
  c.preparedSwipeFeatures = features;
  assert.deepEqual(Array.from(c.preparedSwipeTracks.slice(0, retained.length)), retained);
  assert.equal(new Set(warmed).size, 4);
  assert.equal(warmed.length, 4);
  assert.ok(warmed.includes(sameStyle) && warmed.includes(other[4]));
  assert.equal(c.pickPreparedSwipeTrack(source, true).track, sameStyle);
  assert.equal(c.pickPreparedSwipeTrack(source, false, "taste_mismatch").track, other[4]);
  c.getAdaptiveScore = track => track === other[0] ? 100 : 0;
  assert.equal(c.pickPreparedSwipeTrack(source, true).track, other[0]);
});

test("a mixed batch keeps ready audio and artwork even when a miss precedes the oldest hit", () => {
  const c = createAppRuntimeTestContext();
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.refreshGlobalDiscoveryExposure = () => {};
  let loads = 0;
  c.Image = class {};
  c.Audio = class {
    listeners = {};
    addEventListener(name, listener) { this.listeners[name] = listener; }
    load() { if (this.src) loads++; }
    removeAttribute() { this.src = ""; }
  };
  const tracks = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview).slice(0, 9);
  const keys = tracks.map(c.recommendationTrackKey);
  assert.equal(new Set(keys).size, 9);
  tracks.forEach((track, i) => {
    track.coverArtUrl = track.coverUrl = "";
    track.imageUrl = `https://is1-ssl.mzstatic.com/test/${i}/100x100bb.jpg`;
  });
  const cover = i => c.prewarmedSwipeCovers.get(c.topSwipeArtworkUrl(tracks[i].imageUrl));
  c.prewarmPlaybackCandidates(tracks.slice(0, 8));
  const audio = c.prewarmedSwipeAudioByTrack.get(keys[0]), art = cover(0);
  assert.ok(art);
  audio.currentSrc = audio.src;
  audio.readyState = 2;
  audio.listeners.loadeddata();
  assert.ok(!c.prewarmedSwipeTrackKeys.has(keys[0]), "one frame is not enough for player reuse");
  audio.readyState = 3;
  audio.listeners.canplay();
  c.prewarmPlaybackCandidates([tracks[8], tracks[0]]);
  assert.equal(loads, 9);
  assert.equal(c.prewarmedSwipeAudioByTrack.size, 8);
  assert.equal(c.prewarmedSwipeCovers.size, 8);
  assert.equal(c.prewarmedSwipeAudioByTrack.get(keys[0]), audio);
  assert.ok(c.prewarmedSwipeTrackKeys.has(keys[0]));
  assert.equal(cover(0), art);
  assert.equal(c.prewarmedSwipeAudioByTrack.has(keys[1]), false);
  assert.equal(cover(1), undefined);
});

test("consecutive alternating decisions can consume retained cards without an idle gap", () => {
  const { c, prepare } = fixture();
  prepare();
  const recordings = new Set(), artists = new Set();
  for (let i = 0; i < 7; i++) {
    const source = c.currentRecommendation;
    const key = c.recommendationTrackKey(source);
    assert.ok(!recordings.has(key) && !artists.has(source.artist));
    recordings.add(key);
    artists.add(source.artist);
    c.seenTrackKeysMemory.add(key);
    c.seenArtistsMemory.add(source.artist);
    c.rememberRecordingIdentity(source);
    if (i === 6) break;
    const next = c.pickPreparedSwipeTrack(source, i % 2 === 0, "taste_mismatch");
    assert.ok(next, "A fast swipe should still have a prepared track");
    c.currentRecommendation = next.track;
    c.schedulePreparedSwipeDeck();
  }
});

test("pending callbacks and populated decks cannot cross filter or session changes", () => {
  for (const invalidate of [c => c.recommendationSessionGeneration++, c => { c.bpmEl.value = "180-200"; }]) {
    const { c, step, finish, warmed, prepare, pick } = fixture();
    prepare();
    assert.ok(pick());
    warmed.length = 0;
    c.schedulePreparedSwipeDeck();
    step();
    invalidate(c);
    finish();
    assert.equal(pick(), undefined);
    assert.equal(warmed.length, 0);
  }
});

test("a surprise can explore on demand without a vote or breaking explicit filters", () => {
  const { c, source, sameStyle, other, prepare } = fixture();
  c.crossFamilyExplorationDue = () => false;
  const surprise = () => c.pickPreparedSwipeTrack(source, false, "surprise", source.artist)?.track;
  prepare([sameStyle, other]);
  assert.equal(surprise(), other);
  assert.equal(c.recentSwipeTaste({}).explore, false);
  c.swipeUserAnchoredStyle = "house";
  assert.equal(surprise(), undefined, "Stale deck cannot bypass the new filter");
  prepare();
  assert.equal(surprise(), sameStyle);
  c.bpmEl.value = "180-200";
  prepare();
  assert.equal(surprise(), undefined);
  assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 0);
});

test("an inferred style permits exploration while explicit style and tempo stay strict", () => {
  const { c, sameStyle, other, prepare, pick } = fixture();
  prepare([sameStyle, other]);
  c.crossFamilyExplorationDue = () => true;
  assert.equal(pick(), other);
  c.swipeUserAnchoredStyle = "house";
  prepare();
  assert.equal(pick(), sameStyle);
  c.bpmEl.value = "180-200";
  prepare();
  assert.equal(pick(), undefined);
});

test("revalidate exact audio, artist and recording history between preparation and release", () => {
  const { c, sameStyle, prepare, pick } = fixture();
  sameStyle.isrc = "GBABC2601234";
  prepare([sameStyle]);
  assert.equal(pick(), sameStyle);
  const key = c.recommendationTrackKey(sameStyle);
  sameStyle.previewChecked = false;
  c.prewarmedSwipeTrackKeys.add(key);
  const audio = { readyState: 4, currentSrc: sameStyle.previewUrl + "?wrong=1" };
  c.prewarmedSwipeAudioByTrack.set(key, audio);
  assert.equal(pick(), undefined);
  audio.currentSrc = sameStyle.previewUrl;
  assert.equal(pick(), sameStyle);
  audio.error = { code: 2 };
  assert.equal(pick(), undefined);
  audio.error = null;
  c.blockedArtistsMemory.add(sameStyle.artist);
  assert.equal(pick(), undefined);
  c.blockedArtistsMemory.clear();
  c.rememberRecordingIdentity({ isrc: sameStyle.isrc, song: "Alternate title" });
  assert.equal(pick(), undefined);
});

test("an unheard pass stays neutral and falls back if prepared audio disappears", async () => {
  const { c, source, sameStyle, other, prepare } = fixture();
  prepare([sameStyle, other]);
  c.getAdaptiveScore = track => track === sameStyle ? 1 : 0;
  c.personalTasteScore = () => 0;
  c.stopPlaybackForFeedbackTransition = c.schedulePostBootIdleTask = () => {};
  let delivered;
  c.presentInstantSwipeRecommendation = ({ track }) => { delivered = track; return true; };
  assert.equal(c.pickPreparedSwipeTrack(source, false, "taste_mismatch").track, other);
  const signals = c.swipeTrainingSignalCount();
  assert.equal(await c.passCurrentTrackFromSwipe(), true);
  assert.equal(delivered, sameStyle);
  assert.equal(c.swipeTrainingSignalCount(), signals);
  assert.equal(c.dislikedTrackHistory[0].source, "unheard_pass");
  sameStyle.previewMissing = other.previewMissing = true;
  let fallback;
  c.runPrimaryRecommendationAction = async options => { fallback = options.source; return true; };
  assert.equal(await c.advanceAfterSwipeFeedback({ likedTrack: source, positive: false, feedbackReason: "unheard_pass" }), true);
  assert.equal(fallback, "feedback_neutral");
});

test("returning guest can open a fresh track after exhausting the starter clips without bypassing a pinned style", async () => {
  const c = createAppRuntimeTestContext();
  Object.assign(c.window, { setTimeout, clearTimeout });
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.currentAuthUser = { mode: "guest" };
  c.Math = Object.assign(Object.create(Math), { random: () => 0.37 });
  c.styleEl = { value: "", options: Object.keys(c.STYLE_BPM_RULES).map(value => ({ value })) };
  const storage = new Map();
  c.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const heard = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview).filter(c.isTrackEligibleForRecommendation);
  assert.ok(heard.length);
  for (const track of heard) c.rememberAnonymousExposure(track);
  c.anonymousExposureCache = null; // Read persisted guest history as on reload.
  let delivered, loads = 0;
  c.presentInstantSwipeRecommendation = ({ track }) => { delivered = track; return true; };
  assert.equal(c.tryRunInstantPrimaryRecommendation(), false);

  const core = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/core.json", import.meta.url), "utf8"));
  c.window.SonicCatalogRuntime = {
    loadCore: async () => { loads++; return core; },
    loadStyle: () => assert.fail("The unfiltered opener must not import an arbitrary style")
  };
  c.styleEl.value = c.swipeUserAnchoredStyle = "house";
  await c.replenishWebOpeningCatalog();
  assert.equal(loads, 0);
  c.styleEl.value = c.swipeUserAnchoredStyle = "";
  await c.replenishWebOpeningCatalog();
  assert.equal(loads, 1);
  assert.equal(c.tryRunInstantPrimaryRecommendation(), true);
  assert.ok(c.trackHasAutomaticDiscoveryPreview(delivered));
  assert.equal(c.trackBlockedByKnownSignals(delivered), false);
  assert.ok(heard.every(track => c.anonymousTrackWasRecentlyExposed(track)), "Keep guest exclusions intact");
});

test("a delayed opening catalog cannot update a superseded guest session", async () => {
  const c = createAppRuntimeTestContext();
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.currentAuthUser = { mode: "guest" };
  const initialSize = c.catalog.length;
  let resolveCore;
  c.window.SonicCatalogRuntime = {
    loadCore: () => new Promise(resolve => { resolveCore = resolve; }),
    loadStyle: () => assert.fail("Expected an unfiltered request")
  };
  const pending = c.replenishWebOpeningCatalog();
  c.recommendationSessionGeneration++;
  const core = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/core.json", import.meta.url), "utf8"));
  resolveCore(core);
  assert.equal(await pending, false);
  assert.equal(c.catalog.length, initialSize);
  assert.equal(c.openingCatalogRequest, null);
});

test("an active guest deck refills from the core when all starter clips were already heard", async () => {
  const { c, source, tasks, finish, pick } = fixture();
  c.currentAuthUser = { mode: "guest" };
  const storage = new Map();
  c.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const starters = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview);
  for (const track of starters) c.rememberAnonymousExposure(track);
  const history = JSON.stringify(c.readAnonymousExposureLedger());
  const core = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/core.json", import.meta.url), "utf8"));
  let loads = 0;
  c.window.SonicCatalogRuntime = {
    loadCore: async () => { loads++; return core; },
    loadStyle: () => assert.fail("An inferred style must not lock the refill")
  };

  c.schedulePreparedSwipeDeck();
  finish();
  assert.equal(pick(), undefined, "The starter catalog is exhausted before the async import");
  assert.equal(loads, 1, "The background selector must request additional clips");
  // Each batch yields via a timer before scheduling the next through a Promise.
  for (let turn = 0; turn < 100; turn++) {
    await new Promise(resolve => setImmediate(resolve));
    if (!tasks.length) break;
    finish();
  }
  assert.equal(loads, 1, "Revalidation must not trigger an endless refill");
  const next = pick();
  assert.ok(next && c.preparedSwipeTracks.includes(next));
  assert.ok(c.trackHasAutomaticDiscoveryPreview(next));
  assert.equal(c.trackBlockedByKnownSignals(next), false);
  assert.equal(c.currentRecommendation, source);
  assert.equal(JSON.stringify(c.readAnonymousExposureLedger()), history);
  assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 0);
});

test("style coverage warmup yields to an active deck, then resumes outside discovery", async () => {
  const { c, tasks, step } = fixture();
  const styles = [];
  c.getAllSelectableStyles = () => ["house", "techno"];
  c.hydrateCatalogUntilCoverage = async style => { styles.push(style); };
  c.waitForExternalDatasetIdleSlot = async () => {};
  c.window.requestIdleCallback = fn => fn();
  await c.warmupCatalogInBackground();
  assert.deepEqual(styles, []);
  assert.equal(tasks.length, 1);
  c.currentActiveAppTabName = () => "library";
  step();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(styles, ["house", "techno"]);
  assert.equal(tasks.length, 0);
});

test("the full catalog timers wait while the active deck is low and resume outside discovery", () => {
  const { c, step, tasks } = fixture();
  c.window.clearTimeout = () => {};
  c.window.requestIdleCallback = fn => fn();
  c.searchOverlay = null;
  c.preparedSwipeTracks = [];
  let fullImports = 0, maintenance = 0;
  c.hydrateExternalDatasetPackInBackground = async () => { fullImports++; };
  c.sanitizeCatalogByStyleRules = () => { maintenance++; };
  c.normalizeTrustedSlambientCatalog = c.purgeDynamicMismatches = c.dedupeCatalogByTrackKey = c.saveDynamicCatalogCache = () => {};
  c.scheduleExternalDatasetWarmup();
  c.scheduleCatalogMaintenance();
  step();
  step();
  assert.equal(fullImports, 0);
  assert.equal(maintenance, 0);
  assert.equal(tasks.length, 2);
  c.currentActiveAppTabName = () => "library";
  step();
  step();
  assert.equal(fullImports, 1);
  assert.equal(maintenance, 1);
  assert.equal(tasks.length, 0);
});

test("warm the first scoring window once, before filling the reserve", () => {
  const { c, step, finish, warmed } = fixture();
  let now = 0;
  c.performance = { now: () => now += 5 };
  c.schedulePreparedSwipeDeck();
  for (let i = 0; !warmed.length && i < 500; i++) step();
  assert.equal(warmed.length, 4);
  assert.equal(c.preparedSwipeTracks.length, 8);
  finish();
  assert.ok(c.preparedSwipeTracks.length > 8 && c.preparedSwipeTracks.length <= 16);
  assert.equal(warmed.length, 4);
});

for (const outcome of ["canplay", "timeout", "superseded"]) {
  test("prioritize the active decoder during preparation until " + outcome, () => {
    const { c, step, finish, warmed, source, other } = fixture();
    let now = 0;
    c.performance = { now: () => now };
    c.trackPreview = { dataset: { previewTrackKey: c.recommendationTrackKey(source) }, readyState: 1 };
    c.swipePreviewPriorityUntil = 1200;
    c.schedulePreparedSwipeDeck();
    for (let i = 0; i < 20; i++) step();
    assert.ok(c.preparedSwipeTracks.length >= 8);
    assert.equal(warmed.length, 0);
    if (outcome === "canplay") c.trackPreview.readyState = 3;
    if (outcome === "timeout") now = 1201;
    if (outcome === "superseded") c.currentRecommendation = other;
    finish();
    assert.equal(warmed.length, outcome === "superseded" ? 0 : 4);
  });
}

test("plain paths bypass expiry parsing but direct and encoded expirations remain binding", () => {
  const { c } = fixture();
  const base = "https://example.invalid/preview.m4a";
  assert.equal(c.normalizePreviewUrl(base), base);
  assert.equal(c.normalizePreviewUrl(base + "?exp=1000000000"), "");
  assert.equal(c.normalizePreviewUrl(base + "?hdnea=foo%7Eexp%3D1000000000%7Ebar"), "");
  assert.equal(c.normalizePreviewUrl(base + "~exp=1000000000"), "");
});

test("compute recent tempo once per vote and use only eight valid recordings", () => {
  const { c } = fixture();
  const tempo = { style: "house", bpmExact: 124 };
  const cache = new Map();
  const invalid = { ...tempo, bpmExact: 999 };
  const older = { ...tempo, get bpmExact() { assert.fail("Do not scan past eight valid tempos"); } };
  c.likedTrackHistory = [invalid, ...Array(8).fill(tempo), older];
  assert.equal(c.recentTempoAffinityScore(tempo, cache), 2);
  c.likedTrackHistory = [older];
  assert.equal(c.recentTempoAffinityScore(tempo, cache), 2);
  c.likedTrackHistory = [tempo];
  assert.equal(c.recentTempoAffinityScore(tempo, new Map()), 0);
});

test("credit deduplication preserves the first overlapping entry and parses each name once", () => {
  const { c } = fixture();
  const names = ["Sol", "Lua", "Sol feat. Lua", "Camo & Krooked", "Camo", "Lua"];
  const reference = [];
  for (const name of names) {
    const first = reference.findIndex(item => c.artistsShareIdentity(item, name));
    if (first !== -1) reference.splice(first, 1);
    reference.push(name);
  }
  const keys = c.artistMatchingKeys;
  let calls = 0;
  c.artistMatchingKeys = name => { calls++; return keys(name); };
  assert.deepEqual(Array.from(c.sanitizeRecentPresentedArtists(names)), reference);
  assert.equal(calls, names.length);
});

test("one artist lookup per prepared score, using the latest feedback on every vote", () => {
  const { c, sameStyle } = fixture();
  const track = { ...sameStyle, artist: "First Credit feat. Second Credit" };
  const keys = c.artistMatchingKeys;
  const ids = [...keys(track.artist)];
  assert.ok(ids.length > 1);
  c.adaptiveModel.likedArtists.set(ids[0], 1);
  c.adaptiveModel.likedArtists.set(ids[1], 4);
  c.adaptiveModel.dislikedArtists.set(ids[0], 2);
  const positive = c.adaptiveArtistSignal(c.adaptiveModel.likedArtists, track.artist);
  const negative = c.adaptiveArtistSignal(c.adaptiveModel.dislikedArtists, track.artist);
  assert.deepEqual({ ...c.artistFeedbackSignals(track.artist) }, { artistLike: positive, artistDislike: negative });
  const prefs = { style: track.style };
  c.recentLabelDiversityPenalty = () => 0;
  const expected = c.getAdaptiveScore(track) + c.personalTasteScore(track, prefs) + 3;
  let calls = 0;
  c.artistMatchingKeys = name => { calls++; return keys(name); };
  assert.equal(c.preparedSwipeScore(track, prefs, 3), expected);
  assert.equal(calls, 1);
  c.adaptiveModel.likedArtists.clear();
  assert.ok(c.preparedSwipeScore(track, prefs, 3) < expected);
  assert.equal(calls, 2);
});

test("recent changes in either direction beat a longer prior without training on silent passes", () => {
  const { c, sameStyle, other } = fixture();
  const now = Date.UTC(2026, 11, 17);
  const at = n => new Date(now - n * 1000).toISOString();
  for (const [old, fresh] of [[sameStyle, other], [other, sameStyle]]) {
    c.adaptiveModel.likedStyles = new Map([[old.style, 40], [fresh.style, 4]]);
    c.likedTrackHistory = Array.from({ length: 12 }, (_, i) => ({
      style: i < 4 ? fresh.style : old.style, likedAt: at(i)
    }));
    c.dislikedTrackHistory = [];
    const score = track => c.preparedSwipeScore(track, {});
    assert.ok(score(fresh) > score(old), "four recent likes shift the ranking");
    const before = score(fresh);
    c.dislikedTrackHistory = ["unheard_pass", "preview_issue", "preview_issue_button"].map((source, i) =>
      ({ style: fresh.style, likedAt: at(-3 + i), source }));
    assert.equal(score(fresh), before);
    c.dislikedTrackHistory = c.dislikedTrackHistory.map(entry => ({ ...entry, source: "swipe_pass" }));
    assert.ok(score(fresh) < score(old), "heard rejections count in chronological order");
    c.likedTrackHistory = [{ style: fresh.style, likedAt: "" }];
    c.dislikedTrackHistory = [];
    assert.equal(c.recentSwipeTaste({}).styles.size, 0, "undated imports are not recent votes");
  }
});

test("requested mood, energy and vocals guide the ready deck without rewarding unknown metadata", () => {
  const { c, sameStyle } = fixture();
  const track = { ...sameStyle, context: [], vocals: "unknown", energy: "unknown" };
  const rank = (fields, prefs) => c.preparedSwipeScore({ ...track, ...fields }, { style: track.style, ...prefs });
  const baseline = rank({}, {});
  c.adaptiveModel.likedEnergies.set("unknown", 500);
  assert.equal(rank({}, {}), baseline);
  c.adaptiveModel.likedEnergies.set("low", 80);
  assert.ok(rank({ energy: "high" }, { energy: "high" }) > rank({}, { energy: "high" }));
  assert.ok(rank({}, { energy: "high" }) > rank({ energy: "low" }, { energy: "high" }));
  assert.ok(rank({ vocals: "instrumental" }, { vocals: "instrumental" }) >
    rank({ vocals: "vocal" }, { vocals: "instrumental" }));
  assert.ok(rank({ context: ["treino"] }, { context: "treino" }) > rank({}, { context: "treino" }));
});

test("a like still has a related candidate when the retained queue has no matching style", () => {
  const { c, source, sameStyle, prepare } = fixture();
  prepare();
  const previous = c.preparedSwipeTracks.filter(t => t.style !== source.style);
  assert.ok(previous.length > 8);
  c.preparedSwipeTracks = previous;
  prepare();
  assert.deepEqual(Array.from(c.preparedSwipeTracks.slice(0, 6)), Array.from(previous.slice(0, 6)));
  assert.ok(c.preparedSwipeTracks.slice(0, 8).includes(sameStyle));
  assert.equal(c.pickPreparedSwipeTrack(source, true).track, sameStyle);
  const neighbor = c.catalog.find(t => t.style === "deep_house" && c.trackHasAutomaticDiscoveryPreview(t));
  assert.ok(neighbor);
  c.preparedSwipeTracks = [c.catalog.find(t => t.style === "melodic_techno" && c.trackHasAutomaticDiscoveryPreview(t)), neighbor];
  assert.equal(c.pickPreparedSwipeTrack(source, true).track, neighbor);
  c.recentSwipeStyles = [source.style, source.style];
  c.adaptiveModel.likedStyles.set(source.style, 100);
  c.preparedSwipeTracks = [sameStyle, neighbor];
  assert.equal(c.pickPreparedSwipeTrack(source, true).track, neighbor);
  c.swipeUserAnchoredStyle = source.style;
  prepare();
  assert.equal(c.pickPreparedSwipeTrack(source, true).track, sameStyle);
});

test("a vote that triggers cross-family exploration already has audio warming", () => {
  const { c, source, prepare, warmed } = fixture();
  c.userStats.swipeTrainingSignals = 5;
  prepare();
  assert.equal(warmed.length, 4);
  c.userStats.swipeTrainingSignals++;
  const next = c.pickPreparedSwipeTrack(source, true).track;
  assert.notEqual(c.familyOf(next.style), c.familyOf(source.style));
  assert.ok(warmed.includes(next));
});

test("web genres without a curated neighbor list can seed siblings from the loaded catalog", () => {
  const { c } = fixture();
  c.document.createElement = () => ({ dataset: {}, children: [], append(item) { this.children.push(item); } });
  c.styleEl = { value: "", options: [], querySelector: () => null, append() {} };
  c.configureWebGenreDiscovery();
  const sibling = { style: "rap_brasileiro" };
  c.catalog = [{ style: "reggae" }, sibling, { style: "techno" }];
  const candidates = Array.from(c.preparedSwipeSeeds("hip_hop", c.recentSwipeTaste({}), new Map()));
  assert.deepEqual(candidates, [sibling]);
  c.adaptiveModel.dislikedStyles.set(sibling.style, 4);
  assert.deepEqual(Array.from(c.preparedSwipeSeeds("hip_hop", c.recentSwipeTaste({}), new Map())), []);
});

test("preparation covers the silent skip and heard vote windows at the same exploration boundary", () => {
  const { c, source, prepare, warmed } = fixture();
  prepare();
  const outside = t => c.familyOf(t.style) !== c.familyOf(source.style);
  const ranked = c.preparedSwipeTracks;
  const reserve = ranked.slice(8).find(outside);
  assert.ok(reserve, "a different family must be available beyond the ordinary window");
  c.userStats.swipeTrainingSignals = 6;
  c.preparedSwipeScore = t => t === reserve ? 10 : outside(t) ? 0 : 15;
  warmed.length = 0;
  prepare();
  assert.equal(warmed.length, 4);
  const neutral = c.pickPreparedSwipeTrack(source, false, "unheard_pass");
  assert.equal(neutral.track, reserve);
  assert.ok(warmed.includes(neutral.track));
  c.userStats.swipeTrainingSignals++;
  const liked = c.pickPreparedSwipeTrack(source, true);
  assert.ok(!outside(liked.track) && warmed.includes(liked.track));
});

test("background preloads keep the four vote predictions and stage the first two usable players", () => {
  const c = createAppRuntimeTestContext();
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.refreshGlobalDiscoveryExposure = () => {};
  c.trackPreview = { isConnected: true, controls: true, after() {} };
  c.Audio = class {
    paused = true;
    addEventListener() {}
    setAttribute() {}
    removeAttribute() {}
    load() {}
    remove() {}
  };
  const tracks = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview).slice(0, 12);
  const audio = track => c.prewarmedSwipeAudioByTrack.get(c.recommendationTrackKey(track));
  c.prewarmPlaybackCandidates(tracks.slice(0, 4), { stageControls: true });
  const protectedPlayers = tracks.slice(0, 4).map(audio);
  assert.ok(protectedPlayers.every(Boolean));
  protectedPlayers[0].ended = true;
  c.stageSwipePlayers(tracks.slice(0, 4).map(track => ({ track, knownPreview: track.previewUrl })));
  assert.equal(c.stagedSwipePlayers.size, 2);
  assert.ok(c.stagedSwipePlayers.has(protectedPlayers[1]));
  assert.ok(c.stagedSwipePlayers.has(protectedPlayers[2]));
  c.prewarmPlaybackCandidates(tracks.slice(4));
  assert.equal(c.prewarmedSwipeAudioByTrack.size, 8);
  protectedPlayers.forEach((player, i) => assert.equal(audio(tracks[i]), player));
});

test("projected likes and heard passes match committed rankings without touching history", () => {
  for (const liked of [true, false]) {
    const { c, source, sameStyle, other } = fixture();
    c.userStats.swipeTrainingSignals = 9;
    c.adaptiveModel.likedStyles.set(source.style, 2);
    c.likedTrackHistory = [{ style: source.style, bpmExact: 123, likedAt: "2025-12-01T12:00:00Z" }];
    const prefs = c.preparedSwipePreferences();
    const projected = c.recentSwipeTaste(prefs, source, liked);
    const score = taste => [sameStyle, other].map(track =>
      c.preparedSwipeVoteScore(track, prefs, source, liked, liked ? "" : "taste_mismatch", taste));
    const expected = score(projected);
    assert.equal(c.likedTrackHistory.length, 1);
    assert.equal(c.dislikedTrackHistory.length, 0);
    assert.equal(c.swipeTrainingSignalCount(), 9);
    assert.equal(c.adaptiveModel.likedStyles.get(source.style), 2);
    assert.equal(c.adaptiveModel.dislikedStyles.size, 0);
    c.schedulePostBootIdleTask = () => {};
    c.registerTrackFeedback(source, liked, { source: liked ? "swipe_like" : "swipe_pass",
      reason: liked ? "" : "taste_mismatch", heard: true, deferEffects: true });
    const actual = c.recentSwipeTaste(prefs);
    assert.equal(actual.explore, true);
    assert.equal(actual.explore, projected.explore);
    assert.deepEqual(score(actual), expected);
  }
});

test("repeated family likes open up a fresh sibling without bypassing live artist and recording exclusions", () => {
  const { c, source, sameStyle, prepare, pick, warmed } = fixture();
  const neighbor = c.catalog.find(t => t.style === "deep_house" && c.trackHasAutomaticDiscoveryPreview(t));
  assert.ok(neighbor);
  c.registerSwipeStyleExposure(source.style);
  const rank = (track, taste) => c.preparedSwipeVoteScore(track, {}, source, true, "", taste);
  const first = c.recentSwipeTaste({}, source, true);
  assert.ok(rank(sameStyle, first) > rank(neighbor, first), "a first like still supports continuity");
  c.likedTrackHistory = [{ style: "progressive_house", likedAt: "2026-12-17T12:00:00Z", source: "swipe_like" }];
  const second = c.recentSwipeTaste({}, source, true);
  assert.ok(rank(neighbor, second) > rank(sameStyle, second));
  prepare([sameStyle, neighbor]);
  assert.ok(warmed.includes(neighbor));
  c.likedTrackHistory.unshift({ style: source.style, likedAt: "2026-12-17T12:00:02Z", source: "swipe_like" });
  assert.equal(pick(), neighbor);
  c.blockedArtistsMemory.add(neighbor.artist);
  assert.equal(pick(), sameStyle, "late artist block defeats a warmed favorite");
  c.blockedArtistsMemory.clear();
  c.markRecommendationPresented(neighbor, { persist: false });
  assert.equal(pick(), sameStyle, "an already heard recording cannot win either");
});

test("a filtered deck can serve both independent artists instead of consuming their joint credit", async () => {
  const rows = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/styles/psy_comercial.json", import.meta.url), "utf8"));
  const { c, prepare, source, warmed } = fixture();
  const style = "psy_comercial";
  c.styleEl = { value: style, options: [{ value: style }] };
  c.swipeUserAnchoredStyle = style;
  c.mergeExternalDatasetRows(rows, "dataset_local_runtime_" + style);
  const pool = c.catalogTracksForStyle(style);
  const find = (artist, title) => pool.find(t => t.artist === artist && t.song === title);
  const a = find("Blastoyz", "Mandala"), b = find("Upgrade", "Spanish"), joint = find("Upgrade", "The Light");
  assert.ok(a && b && joint && c.reviewedCatalogArtistKeys(joint).has("blastoyz"));
  // A large number of rows does not imply a large pool of artists.
  // Pad beyond the former 96-row cutoff with already blocked credits.
  const blocked = Array.from({ length: 95 }, (_, i) => ({ ...a, song: "Unavailable " + i, artist: source.artist }));
  prepare([joint, ...blocked, a, b]);
  assert.deepEqual(new Set(c.preparedSwipeTracks), new Set([a, b]));
  assert.ok(warmed.includes(a) && warmed.includes(b));
  c.preparedSwipeSharedCredits = () => assert.fail("No credit scan on release");
  assert.ok([a, b].includes(c.pickPreparedSwipeTrack(source, true)?.track));
});

test("a collaboration stays in order without two eligible, artist- and recording-independent alternatives", () => {
  const { c, source } = fixture();
  const track = (artist, song) => ({ artist, song, style: source.style });
  const group = track("Mira & Kira", "Shared"), a = track("Mira", "One"), b = track("Kira", "Two");
  const blocked = new Set();
  c.preparedSwipeAllowed = t => !blocked.has(t);
  function shouldDefer(...options) {
    const deferred = new Set();
    Array.from(c.preparedSwipeSharedCredits([group, ...options], { style: source.style }, source, { blockedArtists: new Set() }, deferred));
    return deferred.has(group);
  }
  assert.equal(shouldDefer(a), false);
  assert.equal(shouldDefer(a, track("Mira", "Three")), false);
  assert.equal(shouldDefer(track("Mira & Echo", "One"), track("Kira & Echo", "Two")), false);
  blocked.add(b);
  assert.equal(shouldDefer(a, b), false);
  blocked.clear();
  assert.equal(shouldDefer(a, b), true);
  a.isrc = b.isrc = "USABC2600011";
  assert.equal(shouldDefer(a, b), false);
});

test("a stalled first byte can yield to a close, buffered match without lowering discovery safeguards", () => {
  const { c, source, sameStyle, prepare, pick } = fixture();
  const alternative = { ...sameStyle, artist: "Second Artist", song: "Second Song" };
  prepare([source, sameStyle]);
  c.preparedSwipeTracks = [sameStyle, alternative];
  c.swipeFeedbackBusy = true;
  const key = c.recommendationTrackKey(alternative);
  const url = alternative.previewUrl;
  assert.ok(url);
  let margin = .5;
  c.preparedSwipeVoteScore = track => track === sameStyle ? margin : 0;
  const valid = c.preparedSwipeAllowed;
  let blocked = false;
  c.preparedSwipeAllowed = (...args) => args[0] === alternative ? !blocked : valid(...args);
  c.automaticDiscoveryPlaybackSource = track => track.previewUrl;
  const warm = { readyState: 4, paused: true, currentTime: 0, src: url, currentSrc: url };
  c.prewarmedSwipeAudioByTrack.set(key,warm);
  assert.equal(pick(), alternative);
  blocked = true;
  assert.equal(pick(), sameStyle);
  blocked = false;
  margin = 2;
  assert.equal(pick(), sameStyle);
  margin = .5;
  for (const patch of [{error:{}},{readyState:1},{paused:false},{currentSrc:url+"?wrong"},{src:url+"?wrong"}]) {
    c.prewarmedSwipeAudioByTrack.set(key,{...warm,...patch});
    assert.equal(pick(), sameStyle);
  }
  c.prewarmedSwipeAudioByTrack.set(key,warm);
  c.prewarmedSwipeAudioByTrack.set(c.recommendationTrackKey(sameStyle),warm);
  assert.equal(pick(), sameStyle);
  c.prewarmedSwipeAudioByTrack.delete(c.recommendationTrackKey(sameStyle));
  c.swipeFeedbackBusy = false;
  assert.equal(pick(), sameStyle);
  c.swipeFeedbackBusy = true;
  alternative.style = "techno";
  assert.equal(pick(), sameStyle);
});

test("exploration prefers an unheard curated bridge and respects negative feedback and exclusions", () => {
  const { c, source, other, prepare, pick, warmed } = fixture();
  const bridge = c.catalog.find(t => t.style === "uk_garage" && c.trackHasAutomaticDiscoveryPreview(t));
  assert.ok(bridge && c.STYLE_FAMILY_DISCOVERY_BRIDGES.house.includes(bridge.style));
  c.userStats.swipeTrainingSignals = 5;
  prepare([other, bridge]);
  assert.equal(pick(), other, "outside exploration the existing order is preserved on a tie");
  assert.ok(warmed.includes(bridge), "the hypothetical next vote prepares the bridge in advance");
  c.userStats.swipeTrainingSignals++;
  assert.equal(pick(), bridge);
  c.swipeStyleExposureCounts.set(bridge.style, 1);
  assert.equal(pick(), other, "a repeated style loses its discovery bonus");
  c.swipeStyleExposureCounts.clear();

  const pass = { style: bridge.style, source: "unheard_pass", likedAt: new Date().toISOString() };
  c.dislikedTrackHistory = [pass];
  assert.equal(pick(), bridge, "an inaudible preview cannot teach a rejection");
  pass.source = "swipe_pass";
  assert.equal(pick(), other);
  pass.style = "dubstep";
  assert.equal(pick(), other, "a fresh rejection in the destination family vetoes the bonus");
  c.dislikedTrackHistory = [];
  c.adaptiveModel.dislikedStyles.set(bridge.style, 1);
  assert.equal(pick(), other);
  c.adaptiveModel.dislikedStyles.clear();
  assert.equal(pick(), bridge);
  c.markRecommendationPresented(bridge, { persist: false });
  assert.equal(pick(), other, "a previous delivery cannot win again");
});

test("sample across artist clusters with full coverage even for multiples of 31", () => {
  const { c } = fixture();
  for (const size of [1, 2, 3, 12, 31, 60, 62, 70, 72, 93, 124, 160, 480]) {
    const stride = c.swipeSampleStride(size);
    const picks = new Set(Array.from({ length: size }, (_, i) => (9 + i * stride) % size));
    assert.equal(picks.size, size);
    if (size >= 31) assert.ok(stride > 1 && stride < size - 1);
  }
});

function trapFixture() {
  const { c } = fixture();
  const style = "trap";
  c.styleEl = { value: style, options: [{ value: style, text: "Trap eletrônico" }, { value: "edm_trap", text: "EDM Trap" }] };
  c.document.createElement = () => ({ dataset: {}, children: [], append(item) { this.children.push(item); } });
  c.styleEl.querySelector = () => null;
  c.styleEl.append = group => c.styleEl.options.push(...group.children);
  c.configureWebGenreDiscovery();
  return c;
}

test("Festival Trap evidence stays electronic and a compilation cannot monopolize equal scores", async () => {
  const c = trapFixture();
  const style = "trap";
  const filters = ["trap", "edm_trap", "trap_rap", "trap_brasileiro"];
  assert.equal(c.normalizeRecommendationPrefs({ style: "trap_rap" }).style, "trap_rap");
  for (const query of ["festival trap", "trap eletronico", "electronic trap"]) {
    assert.deepEqual(Array.from(c.matchSwipeStyles(filters, query)), [style]);
  }
  assert.deepEqual(Array.from(c.matchSwipeStyles(filters, "edm trap")), ["edm_trap"]);
  const data = JSON.parse(await readFile(new URL("../data/automatic-style-previews/trap.json", import.meta.url), "utf8"));
  c.mergeExternalDatasetRows(c.registerReviewedStyleCatalog(style, data), "dataset_local_runtime_trap");
  const find = name => c.catalogTracksForStyle(style).find(t => t.artist === name && c.reviewedCatalogRecording(t));
  const a = find("KLVMP"), b = find("ZipZap"), other = find("ARIUS");
  assert.ok(a && b && other);
  assert.match(c.recommendationStyleDisplayLabel(a), /álbum|album/i);
  assert.equal(c.recommendationStyleDisplayLabel(other), "Trap eletrônico");
  for (const r of [a, b, other]) {
    for (const style of ["trap_rap", "trap_brasileiro"]) assert.equal(c.trackMatchesRequestedSubgenreEvidence(r, { style }), false);
  }
  c.currentRecommendation = a;
  const prefs = { style };
  assert.ok(c.recentLabelDiversityPenalty(b, prefs) > c.recentLabelDiversityPenalty(other, prefs));
  assert.ok(c.preparedSwipeAllowed(b, prefs, a, c.preparedSwipeConstraints(a)), "A shared album alone must not block the last artist");
  c.currentRecommendation = other;
  assert.equal(c.recentLabelDiversityPenalty(b, prefs), 0);
});

test("the measured Trap wave belongs only to the playing recording and duration", async () => {
  const c = trapFixture();
  const data = JSON.parse(await readFile(new URL("../data/trap-brasileiro-genre-reviewed-20261221.json", import.meta.url), "utf8"));
  const style = data.style;
  c.mergeExternalDatasetRows(c.registerReviewedStyleCatalog(style, data), "dataset_local_runtime_" + style);
  const [track, next] = c.catalogTracksForStyle(style).filter(t => c.reviewedCatalogRecording(t));
  assert.ok(track && next);
  const { rms544, durationMs } = c.reviewedCatalogRecording(track).previewCheck.envelope;
  c.currentRecommendation = track;
  const key = c.recommendationTrackKey(track);
  const seconds = durationMs / 1000;
  assert.equal(c.studioPreviewEnvelope(key, track.previewUrl, seconds), rms544);
  assert.equal(c.studioPreviewEnvelope(key, next.previewUrl, seconds), null);
  assert.equal(c.studioPreviewEnvelope(key, track.previewUrl, seconds + 2), null);
  assert.equal(c.studioPreviewEnvelope(c.recommendationTrackKey(next), track.previewUrl, seconds), null);
  c.currentRecommendation = next;
  assert.equal(c.studioPreviewEnvelope(key, track.previewUrl, seconds), null);
});

test("indexed selection keeps title exclusions symmetric and refreshes dislikes between decisions", () => {
  const { c, source, sameStyle } = fixture();
  const titles = new Set(["VÉNTURA (feat. Mira)", "Late night drive", "X", ""]);
  const index = c.indexKnownTitles(titles);
  for (const song of ["ventura", "Ventura II", "Ventura extended", "Late Night", "Late night drives", "X", ""]) {
    const expected = [...titles].some(title => c.strictTitleMatch(song, title) || c.strictTitleMatch(title, song));
    assert.equal(c.trackMatchesKnownTitle({ song }, titles, index), expected, song);
    assert.equal(c.trackMatchesKnownTitle({ song }, titles), expected, song);
  }
  const key = c.recommendationTrackKey(sameStyle);
  const constraints = c.preparedSwipeConstraints(source);
  const blocked = snapshot => c.trackBlockedByKnownSignals(sameStyle, snapshot.excludedTrackKeys,
    snapshot.excludedTrackTitles, snapshot.history);
  assert.equal(blocked(constraints), false);
  c.dislikedTrackHistory = [{ key }];
  assert.equal(blocked(constraints), true);
  const after = c.preparedSwipeConstraints(source);
  assert.equal(blocked(after), true);
  c.dislikedTrackHistory = [{ key: "another recording" }];
  assert.equal(blocked(after), false);
  assert.equal(blocked(c.preparedSwipeConstraints(source)), false);
});

test("recording proof reuse is confined to a single synchronous selection, even after a failure", () => {
  const { c } = fixture();
  const original = c.reviewedCatalogRecording.batch;
  assert.throws(() => c.withReviewedRecordingBatch(() => {
    const outer = c.reviewedCatalogRecording.batch;
    assert.ok(outer);
    c.withReviewedRecordingBatch(() => assert.notEqual(c.reviewedCatalogRecording.batch, outer));
    assert.equal(c.reviewedCatalogRecording.batch, outer);
    throw new Error("selection interrupted");
  }), /selection interrupted/);
  assert.equal(c.reviewedCatalogRecording.batch, original);
});
