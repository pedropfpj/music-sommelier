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

test("artist hints share one lookup pass, preserve eligibility and skip the catalog on cache hits", () => {
  const c = setup();
  const artists = Array.from({ length: 18 }, (_, i) => ({ name: "Artist " + i, style: "house" }));
  c.discoveryCatalog = artists;
  c.catalog = artists.flatMap(({ name }) => ["house", "deep", "rock", "hidden"].map(style =>
    ({ artist: name, song: style, style })));
  c.recentArtistSignals = new Map([
    [1, { artist: "Artist 2", releaseDate: "2020-01-01" }],
    [2, { artist: "ARTIST 2", releaseDate: "2022-01-01" }]
  ]);
  c.familyOf = style => style === "rock" ? "rock" : "house";
  c.isTrackEligibleForRecommendation = track => track.style !== "hidden";
  c.hasReliableBpmForTrack = c.isTrustedCuratedCatalogTrack = () => true;
  c.trackHasPlayablePreviewExperience = track => track.style === "deep";
  c.recommendationTrackKey = track => track.artist + track.song;
  const seen = new Map();
  let visits = 0;
  const key = c.artistMatchKey;
  c.artistMatchKey = name => { visits++; return key(name); };
  c.discoveryArtistScore = (artist, prefs, known, main, batch) => {
    const stats = c.discoveryArtistCatalogStats(artist, batch);
    seen.set(artist.name, stats);
    return stats.tracks;
  };
  const pick = () => c.pickDiscovery({ style: "house" }, new Set(), "");
  pick();
  assert.equal(seen.size, artists.length);
  assert.ok(visits < c.catalog.length * 3, "must not scan the catalog per artist");
  assert.equal(seen.get("Artist 2").tracks, 2);
  assert.equal(seen.get("Artist 2").previewTracks, 1);
  assert.equal(seen.get("Artist 2").recentSignal, c.parseReleaseDateSafe("2022-01-01").getTime());
  const first = seen.get("Artist 2");
  visits = 0;
  pick();
  assert.equal(seen.get("Artist 2"), first);
  assert.ok(visits < c.catalog.length);
  c.catalog.push({ artist: "Artist 2", song: "New", style: "house" });
  pick();
  assert.equal(seen.get("Artist 2").tracks, 3);
});

test("ready swipe updates yield in order, including after a failed secondary renderer", () => {
  const c = setup(), timers = [], idle = [], calls = [];
  c.schedulePostBootIdleTask = (cb, { delayMs } = {}) => (delayMs === 260 ? timers : idle).push(cb);
  c.swipePreviewStarting = () => false;
  c.swipeDragState = {};
  for (let i = 0; i < 3; i++) c.scheduleSwipeUiUpdate(() => {
    calls.push(i);
    if (i === 1) throw new Error("detached panel");
  });
  timers.forEach(cb => cb());
  assert.equal(idle.length, 1);
  idle.shift()();
  assert.deepEqual(calls, []);
  c.swipeDragState = null;
  idle.shift()();
  assert.deepEqual(calls, [0]);
  assert.throws(idle.shift(), /detached panel/);
  idle.shift()();
  assert.deepEqual(calls, [0, 1, 2]);
  assert.equal(idle.length, 0);
});

test("only detached, retired covers can be recycled and late cleanup cannot steal a live sleeve", () => {
  const c = setup();
  let allocations = 0, draws = 0;
  const ctx = { drawImage(image, x, y, w, h) {
    assert.equal(this.globalCompositeOperation, "copy");
    assert.equal(image, c.topSwipeImage);
    assert.deepEqual([x, y, w, h], [0, 0, 600, 600]);
    draws++;
  } };
  c.document.createElement = tag => {
    assert.equal(tag, "canvas");
    allocations++;
    return { isConnected: false, remove() {}, getContext: () => ctx };
  };
  const prepare = token => {
    const url = "cover" + token;
    c.topSwipeImage = { complete: true, naturalWidth: 600, naturalHeight: 600, dataset: { artworkToken: String(token) }, getAttribute: () => url };
    c.topSwipeArtworkRequestToken = token;
    c.currentRecommendation = { song: "recording" + token };
    c.topSwipeArtworkRequest = { status: "loaded", token, url, track: c.currentRecommendation };
    return c.prepareSwipeExitArtwork(c.topSwipeArtworkRequest);
  };
  const retire = surface => {
    const ghost = { surface, node: { remove() {}, contains: node => node === surface } };
    c.swipeVisualGhosts.add(ghost);
    c.removeSwipeVisualGhost(ghost);
    return ghost;
  };
  const first = prepare(1);
  retire(first);
  assert.equal(c.spareSwipeSurface, null);
  const second = prepare(2);
  assert.notEqual(second, first);
  const stale = retire(first);
  const third = prepare(3);
  assert.equal(third, first);
  third.isConnected = true;
  c.removeSwipeVisualGhost(stale);
  retire(third);
  assert.equal(c.spareSwipeSurface, null);
  assert.equal(allocations, 2);
  assert.equal(draws, 3);
});

test("live swipe warms two leading previews first, never resumes a superseded forecast", () => {
  for (const action of ["finish", "new-player", "new-vote", "new-session", "new-ticket", "hidden", "during-reserve", "before-mount"]) {
    const c = setup(), jobs = [], staged = [];
    c.refreshGlobalDiscoveryExposure = () => {};
    c.currentActiveAppTabName = () => "discover";
    c.trackPreview = { ownerDocument: c.document };
    c.stageSwipePlayers = batch => staged.push(batch.length);
    c.Audio = class { addEventListener() {} load() {} };
    c.window.requestAnimationFrame = () => {};
    c.schedulePostBootIdleTask = fn => jobs.push(fn);
    const tracks = c.catalog.filter(c.trackHasAutomaticDiscoveryPreview).slice(0, 5);
    c.currentRecommendation = tracks[4];
    c.prewarmPlaybackCandidates(tracks.slice(0, 4), { stageControls: true });
    assert.equal(jobs.length, 1);
    assert.equal(c.prioritySwipeAudioKeys.size, 4);
    assert.equal(c.prewarmedSwipeAudioByTrack.size, 2);
    assert.deepEqual([...c.prewarmedSwipeAudioByTrack.keys()], Array.from(tracks.slice(0, 2), t => c.recommendationTrackKey(t)));
    if (action === "new-player") c.trackPreview = {};
    if (action === "new-vote") c.currentRecommendation = tracks[0];
    if (action === "new-session") c.recommendationSessionGeneration++;
    if (action === "new-ticket") c.swipeControlMountTicket++;
    if (action === "hidden") c.document.hidden = true;
    jobs.shift()();
    const continued = ["finish", "during-reserve", "before-mount"].includes(action);
    assert.equal(c.prewarmedSwipeAudioByTrack.size, continued ? 3 : 2);
    assert.deepEqual(staged, []);
    if (continued) {
      if (action === "during-reserve") c.currentRecommendation = tracks[1];
      jobs.shift()();
      assert.equal(c.prewarmedSwipeAudioByTrack.size, action === "during-reserve" ? 3 : 4);
      assert.deepEqual(staged, []);
      if (action === "before-mount") c.swipeControlMountTicket++;
      if (action !== "during-reserve") jobs.shift()();
    }
    assert.equal(jobs.length, 0);
    assert.deepEqual(staged, action === "finish" ? [4] : []);
  }
});

test("long drag retains the latest 64 samples and a pause restarts its 120 ms window", () => {
  const c = setup(), state = { locked: true, startedAt: 0, dx: 0 };
  for (let i = 1; i <= 95; i++) {
    c.updateSwipePointerIntent(state, i, i);
    state.dx = i;
  }
  assert.equal(state.motionSamples.length, 64);
  assert.equal(state.motionSamples[0].dx, 32);
  assert.equal(c.swipePointerReleaseVelocity(state), 1);
  c.updateSwipePointerIntent(state, 96, 215);
  assert.equal(state.motionSamples[0].dx, 95);
  c.updateSwipePointerIntent(state, 75, 600);
  assert.equal(state.motionSamples.length, 2);
  assert.equal(c.swipePointerReleaseVelocity(state), 0);
  assert.ok(state.suppressFlick);
});

test("a retired decoder waits for idle and cannot clear a reclaimed player", async () => {
  for (const reclaim of [false, true]) {
    const c = setup(), jobs = [], calls = [];
    c.queueMicrotask = queueMicrotask;
    c.schedulePostBootIdleTask = fn => jobs.push(fn);
    const old = c.trackPreview = { dataset: {}, isConnected: false, paused: false, networkState: 2,
      hasAttribute: () => false, querySelector: () => null, removeAttribute() {},
      pause: () => calls.push("pause"), load: () => calls.push("load") };
    c.resetTrackPreviewElement(old, true);
    c.trackPreview = {};
    await Promise.resolve();
    assert.deepEqual(calls, ["pause"]);
    if (reclaim) c.trackPreview = old;
    jobs.shift()();
    assert.deepEqual(calls, reclaim ? ["pause"] : ["pause", "load"]);
  }
});

test("detail renderers share the vote queue and yield to a new gesture between groups", async () => {
  const c = setup(), jobs = [], calls = [];
  c.currentRecommendation = { artist: "One", song: "First", style: "house" };
  c.schedulePostBootIdleTask = fn => jobs.push(fn);
  c.swipePreviewStarting = () => false;
  c.swipeAnimationCompletions = () => [];
  c.hydrateTrackCoverArt = c.hydrateSpotifyLinkForTrack = c.loadSocialComments = () => {};
  c.socialCommentsState = {};
  c.renderRecordingDetails = () => calls.push("recording");
  c.renderRecommendationWhy = () => calls.push("why");
  c.renderTrackCardSignals = () => calls.push("signals");
  c.scheduleRecommendationDetailRender(c.currentRecommendation, {}, true, {});
  await new Promise(resolve => setImmediate(resolve));
  const details = jobs.shift();
  c.scheduleSwipeUiUpdate(() => calls.push("vote"));
  jobs.shift()();
  details();
  assert.deepEqual(calls, []);
  jobs.shift()();
  assert.deepEqual(calls, ["vote"]);
  jobs.shift()();
  assert.deepEqual(calls, ["vote", "recording"]);
  c.swipeDragState = {};
  jobs.shift()();
  assert.equal(calls.length, 2);
  c.swipeDragState = null;
  jobs.shift()();
  assert.deepEqual(calls, ["vote", "recording", "why", "signals"]);
  c.currentRecommendation = null;
  jobs.shift()();
  assert.equal(jobs.length, 0);
});

test("interface sounds use one soft voice, without overlapping media or repeated actions", () => {
  for (const kind of ["like", "dislike", "confirm", "notice", "error"]) {
    const c = setup(), voices = [];
    c.audioEnabled = c.audioUnlocked = c.uiEffectsEnabled = true;
    c.audioUnavailable = false;
    c.audioVolume = .8;
    c.audioFxGain = {};
    c.audioContext = { state: "running", currentTime: 1 };
    c.trackPreview = { paused: true };
    c.activePlayback = { type: "none" };
    c.spawnUiTone = (cue, time) => voices.push({ cue, time });
    c.spawnUiTransient = () => assert.fail("no noise bursts");
    for (const silent of ["tap", "swap", "search-start", "search-done"]) c.playUiSfx(silent);
    assert.equal(voices.length, 0);
    c.playUiSfx(kind);
    c.playUiSfx(kind);
    assert.equal(voices.length, 1);
    assert.equal(voices[0].time, 1);
    assert.equal(voices[0].cue.type, "sine");
    assert.ok(voices[0].cue.duration < .1 && voices[0].cue.volume <= .022);
    c.audioContext.currentTime = 2;
    c.trackPreview.paused = false;
    c.playUiSfx(kind);
    c.trackPreview.paused = true;
    c.activePlayback = { type: "youtube", state: "playing" };
    c.playUiSfx(kind);
    c.activePlayback = { type: "none" };
    c.uiEffectsEnabled = false;
    c.playUiSfx(kind);
    c.uiEffectsEnabled = true;
    c.audioEnabled = false;
    c.playUiSfx(kind);
    c.audioEnabled = true;
    c.audioContext.state = "suspended";
    c.playUiSfx(kind);
    assert.equal(voices.length, 1);
    c.audioContext.state = "running";
    c.playUiSfx(kind);
    assert.equal(voices.length, 2);
  }
});

test("a late animation completion cannot restart a superseded deck", async () => {
  const c = setup(), jobs = [];
  let complete;
  c.currentActiveAppTabName = () => "discover";
  c.window.requestAnimationFrame = () => {};
  c.window.setTimeout = fn => jobs.push(fn);
  c.currentRecommendation = c.catalog[0];
  c.preparedSwipePreferences = () => ({ style: "techno" });
  c.swipeVisualGhosts.add({ animation: { finished: new Promise(resolve => { complete = resolve; }) } });
  c.schedulePreparedSwipeDeck();
  jobs.shift()();
  assert.equal(jobs.length, 0);
  c.preparedSwipeJob = null;
  complete();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(jobs.length, 0);
});

test("a background rail yields between groups and never publishes a superseded vote", () => {
  for (const supersede of [false, true]) {
    const c = setup(), jobs = [], scored = [], rendered = [];
    const anchor = c.catalog[0];
    const candidates = Array.from({ length: 12 }, (_, i) => ({ artist: "Person " + i, song: "Song " + i }));
    c.window.requestAnimationFrame = () => {};
    c.currentRecommendation = anchor;
    c.lastPrefs = { style: "techno" };
    c.preparedSwipePreferences = () => c.lastPrefs;
    c.preparedSwipeTracks = candidates;
    c.preparedSwipeContext = c.recommendationSessionGeneration + "|" + c.recommendationContextKey(c.lastPrefs);
    c.swipePreviewStarting = () => false;
    c.schedulePostBootIdleTask = f => jobs.push(f);
    c.styleScopedEligibleTracks = (_, rows) => rows;
    c.buildGlobalArtistExclusionSet = () => new Set();
    c.recommendationScore = track => scored.push(track);
    c.renderSuggestionQueue = () => rendered.push(c.suggestionQueueTracks);
    c.prewarmSuggestionQueue = () => {};
    c.buildSuggestionQueueFromPrefs = (_, current, rows, scores) => {
      assert.equal(current, anchor);
      assert.equal(scores.size, 12);
      return [anchor, ...rows];
    };
    c.swipeUiJobs.push(() => {});
    c.scheduleSuggestionQueueRefresh(c.lastPrefs, anchor);
    jobs.shift()();
    assert.equal(scored.length, 0, "Do not stack ranking on top of pending details");
    assert.equal(c.swipeUiJobs.length, 2);
    c.drainSwipeUiJobs();
    jobs.shift()();
    assert(scored.length > 0 && scored.length <= 4);
    assert.equal(rendered.length, 0);
    if (supersede) c.currentRecommendation = candidates[0];
    for (let i = 0; i < 16 && jobs.length; i++) jobs.shift()();
    assert.equal(rendered.length, supersede ? 0 : 1);
    assert.equal(jobs.length, 0);
    if (!supersede) assert.deepEqual(scored, candidates);
  }
});

test("library replay prepares the next swipe without counting a new discovery", async () => {
  const c = setup(), track = c.catalog[0];
  const calls = [];
  c.currentRecommendation = null;
  c.prepareExplicitPreviewAudio = c.stopAllActivePlayback = c.setActiveAppTab = () => {};
  c.sessionProfileKey = () => "local";
  c.currentActiveAppTabName = () => "discover";
  c.resolveCatalogReplayTrack = async () => track;
  c.prepareCatalogReplayTrack = () => track;
  c.restoreRecommendationSurfaceSnapshot = snapshot => { c.currentRecommendation = snapshot.track; };
  c.registerRecommendationDelivery = () => calls.push("delivery");
  c.setLibraryReplayStatus = state => calls.push(state);
  c.schedulePreparedSwipeDeck = options => {
    assert.equal(c.currentRecommendation, track);
    calls.push(options.allowRefill);
  };
  c.trackRecommendationEvent = () => {};
  c.discoveryExperienceCopy = () => ({ opening: "Loading", play: "Play" });
  await c.openSavedLibraryTrack({ key: c.recommendationTrackKey(track) }, {});
  assert.deepEqual(calls, ["loading", false, "ready"]);
});

test("vinyl uses the current decoded sleeve once, never a late cover or an artist photo", () => {
  const c = setup();
  const track = c.currentRecommendation = { artist: "A", song: "S" };
  const request = c.topSwipeArtworkRequest = { track, token: 1, status: "loaded", url: "cover" };
  c.topSwipeArtworkRequestToken = 1;
  c.topSwipeImage = { naturalWidth: 600, src: "cover", currentSrc: "cover",
    dataset: { artworkToken: "1" }, getAttribute: () => "cover" };
  const draws = [];
  const ctx = { drawImage: (...args) => draws.push(args) };
  const tint = c.studioVinylReflection = { width: 6, height: 12, hidden: true, getContext: () => ctx };
  c.tintStudioVinyl(request);
  assert.deepEqual(draws, [[c.topSwipeImage, 0, 0, 6, 12]]);
  assert.equal(ctx.globalCompositeOperation, "copy");
  assert.equal(tint.hidden, false);
  tint.hidden = true;
  request.artistImage = true;
  c.tintStudioVinyl(request);
  request.artistImage = false;
  c.topSwipeImage.currentSrc = "other";
  c.tintStudioVinyl(request);
  c.topSwipeImage.currentSrc = "cover";
  c.topSwipeArtworkRequestToken++;
  c.tintStudioVinyl(request);
  assert.equal(draws.length, 1);
  assert.equal(tint.hidden, true);
});
