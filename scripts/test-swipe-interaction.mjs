import assert from "node:assert/strict";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

function setup() {
  const c = createAppRuntimeTestContext();
  c.isWebVisualRefreshEnabled = () => true;
  c.window.location.protocol = "http:";
  return c;
}

test("touch release animates independently of layout, resolves once and recovers from a missing finish event", async () => {
  const c = setup();
  c.window.CSS = { supports: () => true };
  c.window.requestAnimationFrame = () => assert.fail("no per-frame JS on accelerated exits");
  c.activePlaybackMatches = c.trackPreviewElementMatchesTrack = c.previewAutoplayRequested = () => true;
  c.trackPreview = { paused: false };
  let expiry, resolve, cancels = 0, end;
  c.window.setTimeout = fn => { expiry = fn; return 1; };
  c.window.clearTimeout = () => { expiry = null; };
  c.topSwipeCard = {
    classList: { contains: cls => cls === "is-positioned-swipe", add() {} },
    style: { setProperty: key => assert.notEqual(key, "--swipe-x") },
    animate(frames) {
      end = parseFloat(frames.at(-1).translate);
      return { cancel: () => cancels++, finished: new Promise(r => { resolve = r; }) };
    }
  };
  for (const sign of [-1, 1]) {
    const pending = c.glidePlayingSwipe(c.topSwipeCard, sign > 0 ? "like" : "pass",
      { pointerType: "touch", dx: sign * 91, width: 300 });
    assert.ok(end * sign > 80);
    if (sign > 0) { resolve(); await Promise.resolve(); }
    expiry();
    assert.equal(await pending, true);
    assert.equal(c.swipeVisualMotions.has(c.topSwipeCard), false);
    resolve(); await Promise.resolve();
    assert.equal(expiry, null);
  }
  assert.equal(cancels, 2);
});

test("two confirmed passes in a narrow BPM range inform the next vote without overriding a like or a filter", () => {
  const c = setup();
  const clip = { style: "house", artist: "A", song: "A", bpmExact: 124 };
  const pass = { ...clip, source: "swipe_pass", likedAt: "2026-01-01" };
  c.getAdaptiveScore = c.personalTasteScore = () => 0;
  const score = (prefs = {}, pending = null, bpmExact = 124) => c.preparedSwipeScore(
    { ...clip, bpmExact }, prefs, 0, c.recentSwipeTaste(prefs, pending, false), { feedback: {}, intent: 0 });
  c.dislikedTrackHistory = [pass, { ...pass, source: "unheard_pass" }, { ...pass, source: "preview_issue" }];
  assert.equal(score(), 0);
  const next = { ...pass, artist: "B", song: "B", bpmExact: 125, likedAt: "2026-01-02" };
  const predicted = score({}, next);
  assert.ok(predicted < 0 && predicted > -1);
  c.dislikedTrackHistory.unshift(next);
  assert.equal(score(), predicted);
  assert.equal(score({ bpm: "120-130" }), 0);
  assert.equal(score({}, null, 999), 0);
  assert.equal(score({}, null, 120), 0);
  c.likedTrackHistory = [{ ...clip, source: "swipe_like", likedAt: "2026-01-03" }];
  assert.equal(score(), 0);
});

test("live style options are indexed once and immediate replacements invalidate stale labels", () => {
  const c = setup();
  let reads = 0, changed = false, rows = [{ value: "house", text: "House" }];
  c.window.MutationObserver = class {
    observe() {}
    takeRecords() { const records = changed ? [{}] : []; changed = false; return records; }
  };
  c.styleEl = { nodeType: 1, get options() { reads++; return rows; } };
  assert.equal(c.selectableSwipeStyle("house"), "house");
  assert.equal(c.styleLabelByValue("house"), "House");
  c.getAllSelectableStyles().pop();
  assert.equal(c.selectableSwipeStyle("techno"), "");
  assert.equal(reads, 1);
  rows = [{ value: "techno", text: "Techno" }];
  changed = true;
  assert.equal(c.selectableSwipeStyle("techno"), "techno");
  assert.equal(c.selectableSwipeStyle("house"), "");
  assert.equal(reads, 2);
});

test("protect four forecasts in eight slots and share an in-flight image across rapid votes without stale artwork", () => {
  const c = setup();
  const key = n => "https://is1-ssl.mzstatic.com/test/" + n + "/600x600bb.jpg";
  const images = [];
  c.Image = class {
    constructor() { images.push(this); }
    listeners = {};
    addEventListener(name, fn) { this.listeners[name] = fn; }
    removeEventListener(name) { delete this.listeners[name]; }
    decode() { return Promise.resolve(); }
    removeAttribute() { assert.fail("do not abort a shared prefetch"); }
  };
  c.prewarmSwipeCovers([0,1,2,3].map(key), true);
  const first = images[0], second = images[1];
  c.prewarmSwipeCovers([4,5,6,7,8,9,10,11].map(key));
  assert.equal(c.prewarmedSwipeCovers.size, 8);
  for (let i = 0; i < 4; i++) assert.equal(c.prewarmedSwipeCovers.get(key(i)), images[i]);
  const classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  c.topSwipeCard = { classList };
  c.topSwipeImage = { dataset: {}, classList, removeAttribute() {} };
  c.topSwipeFallback = null;
  c.shouldSuppressUnverifiedArtistImage = () => true;
  c.topSwipeArtworkDescription = track => track.song;
  const show = i => {
    c.currentRecommendation = { song: "S" + i, artist: "A" + i, coverUrl: key(i) };
    c.renderTopSwipeArtwork(c.currentRecommendation);
  };
  show(0);
  const stale = first.listeners.load;
  assert.equal(first.fetchPriority, "high");
  show(1);
  assert.equal(first.listeners.load, undefined);
  assert.equal(images.length, 12);
  second.listeners.load();
  stale();
  assert.equal(c.topSwipeImage.src, key(1));
  assert.equal(c.topSwipeImage.alt, "S1");
  assert.equal(c.topSwipeArtworkRequest.status, "loaded");
});

test("a burst of feedback and deliveries saves one snapshot with every vote", () => {
  const c = setup();
  const jobs = [], writes = [];
  c.currentAuthUser = { mode: "login", username: "qa" };
  c.progressStorageReady = true;
  c.swipeFeedbackBusy = true;
  c.scheduleSwipeUiUpdate = (run, delay = 260) => jobs.push({ run, delay });
  c.saveProgress = () => writes.push([c.likedTrackHistory.length, c.dislikedTrackHistory.length]);
  for (const fn of ["finishTrackLibraryFeedback", "recordDailyMusicAction", "trackRecommendationEvent", "trackBetaReactionMilestone"]) {
    c[fn] = () => {};
  }
  for (let i = 0; i < 4; i++) {
    const like = i % 2 === 0;
    c.registerTrackFeedback({ artist: "Artist " + i, song: "Title " + i, style: "house", bpmExact: 124 }, like, {
      source: like ? "swipe_like" : "swipe_pass", reason: like ? "" : "taste_mismatch", heard: true, deferEffects: true
    });
    c.scheduleSwipeProgress();
  }
  assert.equal(writes.length, 0);
  for (const job of jobs.sort((a,b) => a.delay-b.delay)) job.run();
  assert.deepEqual(writes, [[2, 2]]);
});

test("a newer vote supersedes all remaining panels even if the same recording returns", async () => {
  const c = setup(), jobs = [], effects = [];
  const track = { artist: "First Artist", song: "First Recording", style: "house" };
  c.currentRecommendation = track;
  c.swipePreviewStarting = () => false;
  c.swipeAnimationCompletions = () => [];
  c.schedulePostBootIdleTask = fn => jobs.push(fn);
  for (const fn of ["renderRecordingDetails", "hydrateSpotifyLinkForTrack", "loadSocialComments",
    "renderRecommendationWhy", "renderTrackCardSignals", "renderGenreGuide", "renderStyleInfoBubble",
    "renderArtistVisualFallback", "hydrateArtistVisual", "hydrateTrackCoverArt", "resetRadioBrowserPanel",
    "revealListeningNarrative", "applyGenreVibeTheme", "renderSwipeStyleRail", "renderArtistHub",
    "renderRecentListeners", "renderTopListeners", "renderTrackInsightPanel"]) c[fn] = () => effects.push(fn);
  c.socialCommentsState = {};
  c.generatedBadge = null;
  c.scheduleRecommendationDetailRender(track, {}, true, {});
  assert.deepEqual(effects, ["hydrateTrackCoverArt"]);
  await new Promise(resolve => setImmediate(resolve));
  jobs.shift()();
  assert.ok(effects.includes("renderRecordingDetails"));
  assert.ok(!effects.includes("hydrateArtistVisual"));
  c.scheduleRecommendationDetailRender(track, {}, true, {});
  const count = effects.length;
  jobs.shift()();
  assert.equal(effects.length, count);
  await new Promise(resolve => setImmediate(resolve));
  for (let i = 0; jobs.length && i < 8; i++) jobs.shift()();
  assert.equal(effects.filter(name => name === "renderTrackInsightPanel").length, 1);
  assert.equal(jobs.length, 0);
});

test("long histories validate each new row once and never trust an edit or an imported entry", () => {
  const c = setup(), cache = new WeakMap();
  const baseline = c.likedTrackHistoryEntry;
  const rows = Array.from({ length: 75 }, (_, i) => baseline({
    artist: "Artist " + i, song: "Recording " + i, style: "techno"
  }, "swipe_like", "2026-12-01"));
  let validations = 0;
  c.likedTrackHistoryEntry = (...args) => { validations++; return baseline(...args); };
  const snapshot = () => c.sanitizeLikedTrackHistory(rows, cache);
  const initial = snapshot();
  assert.equal(initial.length, rows.length);
  initial[0].song = "changed snapshot";
  for (let i = 0; i < 20; i++) assert.equal(snapshot()[0].song, "Recording 0");
  assert.equal(validations, 75);
  rows[0].song = "new edition";
  rows[1].spotifyUrl = "javascript:alert(0)";
  const result = snapshot();
  assert.equal(validations, 77);
  assert.equal(result[0].song, rows[0].song);
  assert.notEqual(result[1].spotifyUrl, rows[1].spotifyUrl);
  assert.deepEqual(result, c.sanitizeLikedTrackHistory(rows));
  assert.equal(validations, 152);
});

test("an unlimited session never rewrites the quota ledger and configured limits still debit once", () => {
  const c = setup();
  let count = 0;
  const usage = { musicActions: 0, musicTrackKeys: {} };
  c.readDailyProductUsage = () => { count++; return usage; };
  c.saveDailyProductUsage = () => {};
  const track = { artist: "A", song: "S" };
  c.dailyFreeDiscoveryLimit = () => 0;
  c.recordDailyMusicAction(track);
  assert.equal(count, 0);
  c.dailyFreeDiscoveryLimit = () => 5;
  c.recordDailyMusicAction(track);
  c.recordDailyMusicAction(track, "like");
  assert.equal(usage.musicActions, 1);
});

test("genre suggestions leave bandwidth to the active deck only while its filter matches", () => {
  const c = setup(), anchor = c.catalog[0], prefs = { style: "" };
  c.currentRecommendation = anchor;
  c.preparedSwipePreferences = () => prefs;
  c.preparedSwipeContext = c.recommendationSessionGeneration + "|" + c.recommendationContextKey(prefs);
  c.preparedSwipeTracks = c.catalog.slice(1, 5);
  c.prioritySwipeAudioKeys.add("live");
  c.suggestionQueueTracks = [anchor, ...c.catalog.slice(5, 9)];
  let calls = 0;
  c.prewarmPlaybackCandidates = () => calls++;
  c.prewarmSuggestionQueue(anchor);
  assert.equal(calls, 0);
  prefs.style = "techno";
  c.prewarmSuggestionQueue(anchor);
  assert.equal(calls, 1);
});

test("a delayed second control cannot attach after a new gesture or a change of session", () => {
  for (const action of ["normal", "vote", "gesture", "session", "eviction"]) {
    const c = setup(), jobs = [], mounted = [];
    c.schedulePostBootIdleTask = fn => jobs.push(fn);
    c.window.requestAnimationFrame = () => {};
    c.swipePreviewStarting = () => false;
    c.trackPreview = { controls: true, isConnected: true, after: el => mounted.push(el) };
    const tracks = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview).slice(0, 2);
    const batch = tracks.map(track => {
      const key = c.recommendationTrackKey(track);
      const player = { ownerDocument: c.document, paused: true, setAttribute() {} };
      c.prioritySwipeAudioKeys.add(key);
      c.prewarmedSwipeAudioByTrack.set(key, player);
      return { track, knownPreview: track.previewUrl };
    });
    c.stageSwipePlayers(batch);
    assert.equal(mounted.length, 1);
    if (action === "vote") c.currentRecommendation = tracks[0];
    if (action === "gesture") c.swipeDragState = {};
    if (action === "session") c.recommendationSessionGeneration++;
    if (action === "eviction") c.prewarmedSwipeAudioByTrack.clear();
    jobs.shift()();
    assert.equal(mounted.length, action === "normal" ? 2 : 1);
  }
});

test("Studio warms both outcomes without native controls and honors a browser-control request between mounts", () => {
  for (const mode of ["wave", "request", "unmanaged"]) {
    const c = setup(), jobs = [], mounted = [];
    c.schedulePostBootIdleTask = fn => jobs.push(fn);
    c.window.requestAnimationFrame = () => {};
    c.swipePreviewStarting = () => false;
    const dataset = mode === "unmanaged" ? {} : { studioTransport: "wave" };
    c.trackPreview = { controls: false, parentNode: { dataset }, isConnected: true, after: el => mounted.push(el) };
    const batch = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview).slice(0, 2).map(track => {
      const key = c.recommendationTrackKey(track);
      c.prioritySwipeAudioKeys.add(key);
      c.prewarmedSwipeAudioByTrack.set(key, { controls: true, ownerDocument: c.document, paused: true, setAttribute() {} });
      return { track, knownPreview: track.previewUrl };
    });
    c.stageSwipePlayers(batch);
    if (mode === "unmanaged") {
      assert.equal(mounted.length, 0);
      continue;
    }
    assert.equal(mounted[0].controls, false);
    if (mode === "request") {
      delete dataset.studioTransport;
      c.trackPreview.controls = true;
    }
    jobs.shift()();
    assert.equal(mounted[1].controls, mode === "request");
  }
});
