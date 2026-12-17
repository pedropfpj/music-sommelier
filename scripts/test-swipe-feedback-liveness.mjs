import assert from "node:assert/strict";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Offline fault injection. Feedback and its in-memory history are the actual
// app implementation; selectors/decoration are controlled boundaries. This
// proves cleanup and ownership, not third-party audio or real network latency.
const noop = () => {};
const original = { artist: "Frankie Knuckles", song: "The Whistle Song", style: "house", energy: "high", bpmExact: 124 };
const replacement = { artist: "Kerri Chandler", song: "Atmosphere", style: "house", energy: "low", bpmExact: 124 };
function card() {
  const classes = new Set();
  return {
    classList: {
      add: (...values) => values.forEach(value => classes.add(value)),
      remove: (...values) => values.forEach(value => classes.delete(value)),
      contains: value => classes.has(value),
      toggle: (value, enabled) => enabled ? classes.add(value) : classes.delete(value)
    },
    style: { setProperty: noop }, getBoundingClientRect: () => ({ width: 320 })
  };
}
function context() {
  const c = createAppRuntimeTestContext();
  c.window.clearTimeout = clearTimeout;
  c.currentAuthUser = { mode: "login", username: "Swipe liveness fixture" };
  c.currentRecommendation = original;
  c.lastPrefs = { style: "house", bpm: "" };
  c.activeTab = "discover";
  c.currentActiveAppTabName = () => c.activeTab;
  c.topSwipeCard = card(); c.swipeTrackCard = null; c.primaryTrackCard = null;
  const buttons = ["swipeLikeBtn", "swipePassBtn", "topSwipeLikeBtn", "topSwipePassBtn"];
  buttons.forEach(name => { c[name] = { disabled: false }; });
  c.feedbackMessage = { textContent: "" };
  c.quota = 0; c.recoveries = 0; c.nextCalls = 0;
  c.consumeDailyLike = () => { c.quota += 1; return true; };
  c.t = key => key;
  c.stopPlaybackForFeedbackTransition = noop;
  c.registerSpiritSignal = noop; c.playUiSfx = noop; c.burstConfetti = noop; c.showToast = noop;
  c.shouldCelebrateSpiritUnlockOnSongs = () => false;
  c.syncQuickKnownDecision = noop; c.schedulePostBootIdleTask = noop;
  c.renderDiscoveryFilterSummary = noop; c.renderRecommendationRecovery = noop;
  c.reportDiscoveryInteractionLatency = noop; c.setRecommendationRunBusy = noop;
  c.showFirstRecommendationFailureSafely = () => { c.recoveries += 1; };
  c.animateTopSwipeExit = () => true;
  c.advanceAfterSwipeFeedback = () => {
    c.nextCalls += 1;
    c.currentRecommendation = replacement;
    c.topSwipeCard.classList.remove("is-swipe-awaiting");
    return true;
  };
  return { c, buttons };
}
function released(c, buttons) {
  assert.equal(c.swipeFeedbackBusy, false);
  assert.equal(c.swipeDragState, null);
  buttons.forEach(name => assert.equal(c[name].disabled, !c.currentRecommendation, name));
  assert.equal(c.topSwipeCard.classList.contains("is-swipe-awaiting"), false);
  assert.equal(c.topSwipeCard.classList.contains("is-accepted"), false);
  assert.equal(c.topSwipeCard.classList.contains("is-rejected"), false);
}
let cases = 0;
for (const before of [0, 9, 10, 19]) {
  const { c, buttons } = context();
  const jobs = [], followups = [];
  c.isWebVisualRefreshEnabled = () => true;
  c.userStats.likedSongs = before;
  c.spiritLastReviewedSongLikes = before >= 10 ? 10 : 0;
  c.scheduleSwipeUiUpdate = fn => jobs.push(fn);
  c.runPositiveFeedbackFollowups = async () => { followups.push(c.userStats.likedSongs); };
  c.registerTrackFeedback = noop;
  for (const name of ["applyCloudLikedTrackSignals", "recalculateRatingStats", "pruneInvalidArtistSignals",
    "updateSpiritProgressText", "scheduleMusicalSpiritRefresh", "applyGenreVibeTheme",
    "scheduleQuizChallengeEvaluation", "saveProgress"]) c[name] = noop;
  let profiles = 0;
  c.renderProfileStatsSummary = () => { profiles++; };
  assert.equal(await c.completeSwipeFeedback("like", c.topSwipeCard), true);
  released(c, buttons);
  assert.equal(jobs.length, 1);
  jobs[0]();
  assert.equal(c.swipeProfileStatsPending, true);
  assert.equal(profiles, 0);
  assert.deepEqual(followups, before % 10 === 9 ? [before + 1] : []);
  c.activeTab = "profile";
  c.scheduleStorySharePrewarm = c.profileStoryFallbackImageUrl = noop;
  c.updateStats({ fromSwipe: true });
  assert.equal(profiles, 1);
  cases++;
}
for (const direction of ["like", "pass"]) {
  for (const scenario of ["playing", "flick", "composited", "composited-stalled", "paused", "unowned", "reduced", "stalled", "cancel", "replaced", "navigation"]) {
    const { c, buttons } = context();
    let now = 0, frame, deadline, delay, stops = 0, clones = 0;
    const sign = direction === "like" ? 1 : -1, values = new Map();
    c.performance = { now: () => now };
    c.isWebVisualRefreshEnabled = () => true;
    const composited = scenario.startsWith("composited");
    if (composited) c.topSwipeCard.animate = noop;
    else c.topSwipeCard.classList.add("is-positioned-swipe");
    c.topSwipeCard.style.setProperty = (key, value) => values.set(key, value);
    c.animateTopSwipeExit = () => { clones++; return true; };
    c.trackPreview = { paused: scenario === "paused", ended: false, error: null };
    c.activePlaybackMatches = () => scenario !== "unowned";
    c.trackPreviewElementMatchesTrack = () => true;
    c.previewAutoplayRequested = () => true;
    c.window.matchMedia = () => ({ matches: scenario === "reduced" });
    c.window.requestAnimationFrame = fn => { frame = fn; return 1; };
    c.window.cancelAnimationFrame = () => { frame = null; };
    c.window.setTimeout = (fn, ms) => { deadline = fn; delay = ms; return 2; };
    c.window.clearTimeout = () => { deadline = null; };
    c.stopPlaybackForFeedbackTransition = () => { stops++; };
    const pending = c.completeSwipeFeedback(direction, c.topSwipeCard, { gesture: { dx: sign * 125, width: 366, releaseVelocity: scenario === "flick" ? 2 : 0 } });
    assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 1);
    const immediate = ["paused", "unowned", "reduced"].includes(scenario);
    assert.equal(clones, Number(immediate || composited), "Positioned gestures must use the original card");
    assert.equal(stops, Number(immediate), "The current music continues under the exit");
    assert.equal(c.nextCalls, Number(immediate), "Only a playing, owned player may defer its source change");
    assert.equal(await c.completeSwipeFeedback(direction, c.topSwipeCard), false);
    if (composited) {
      assert.ok(c.topSwipeCard.classList.contains("is-swipe-awaiting"));
      if (scenario === "composited") {
        frame();
        assert.equal(stops, 0, "No source switch in the first paint callback");
      }
      deadline();
      assert.equal(frame, null);
      assert.equal(deadline, null);
      assert.equal(c.swipeVisualMotions.has(c.topSwipeCard), false);
    } else if (!immediate) {
      const x = () => sign * parseFloat(values.get("--swipe-x"));
      assert.ok(x() > 125 && x() < 145, "The release task advances the sleeve immediately");
      const duration = parseFloat(values.get("--swipe-glide-duration"));
      assert.ok(duration >= 104 && duration <= (scenario === "flick" ? 106 : 126));
      if (scenario === "playing") assert.ok(duration >= 120, "Slow releases must retain a smooth glide");
      const initial = x();
      now = 16; frame();
      assert.ok(x() > initial && x() - initial < 30, "The first frame keeps moving");
      if (scenario === "replaced") c.currentRecommendation = replacement;
      if (scenario === "navigation") c.activeTab = "library";
      if (scenario === "stalled") deadline();
      else if (scenario === "cancel") c.clearSwipeVisuals();
      else {
        for (let i = 0; frame && i < 15; i++) {
          const last = x();
          // A browser consumes a frame request before calling its handler.
          const paint = frame;
          frame = null;
          now += 16; paint();
          assert.ok(x() > last && x() - last < 30);
        }
        assert.equal(frame, null);
        await Promise.resolve();
        assert.equal(stops, 0, "The final glide frame cannot synchronously switch players");
        assert.equal(delay, 0, "Handoff uses the next task without an extra frame or fixed delay");
        assert.equal(c.swipeVisualMotions.has(c.topSwipeCard), true);
        deadline();
      }
      assert.equal(frame, null);
      assert.ok(now <= duration + 16, "Handoff cannot wait for an extra frame");
      assert.equal(deadline, null);
      assert.equal(c.swipeVisualMotions.has(c.topSwipeCard), false);
    }
    const shouldAdvance = !["navigation", "replaced"].includes(scenario);
    assert.equal(await pending, shouldAdvance);
    assert.equal(stops, Number(shouldAdvance));
    assert.equal(c.nextCalls, Number(shouldAdvance));
    assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 1);
    released(c, buttons); cases++;
  }
}
for (const fault of ["renderDiscoveryFilterSummary", "animateSwipeCommit", "animateTopSwipeExit", "burstConfetti", "showToast", "appendSwipeLearningMessage", "syncQuickKnownDecision", "shouldCelebrateSpiritUnlockOnSongs", "reportDiscoveryInteractionLatency"]) {
  const { c, buttons } = context();
  c[fault] = () => { throw new Error(`fixture_${fault}`); };
  const pending = c.completeSwipeFeedback("like", c.topSwipeCard);
  assert.equal(c.likedTrackHistory.length, 1, "visual failures cannot defer the vote beyond the original gesture stack");
  assert.equal(c.nextCalls, 1, "a decoration failure must not skip selection");
  assert.equal(await pending, true);
  assert.equal(c.currentRecommendation, replacement);
  assert.equal(c.likedTrackHistory.length, 1);
  assert.equal(c.userStats.likedSongs, 1);
  assert.equal(c.quota, 1);
  assert.equal(c.recoveries, 0);
  released(c, buttons); cases += 1;
}
for (const direction of ["like", "pass"]) {
  for (const failure of ["false", "empty_false", "reject", "nested_busy_setup_throw"]) {
    const { c, buttons } = context();
    c.advanceAfterSwipeFeedback = async () => {
      c.nextCalls += 1;
      if (failure === "false") return false;
      if (failure === "empty_false") { c.currentRecommendation = null; return false; }
      if (failure === "nested_busy_setup_throw") c.recommendationRunBusy = true;
      throw new Error("fixture_selector_failed");
    };
    c.resetSwipeCardPosition = () => { throw new Error("fixture_cleanup_failed"); };
    c.reportDiscoveryInteractionLatency = () => { throw new Error("fixture_diagnostic_failed"); };
    assert.equal(await c.completeSwipeFeedback(direction, c.topSwipeCard), false);
    assert.equal(c.nextCalls, 1);
    assert.equal(c.currentRecommendation, failure === "empty_false" ? null : original);
    assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 1, "selection failure does not undo or reapply the user's vote");
    assert.equal(c.recommendationRunBusy, false);
    assert.equal(c.recoveries, 1);
    released(c, buttons); cases += 1;
  }
}
{
  const { c, buttons } = context();
  let finish;
  c.advanceAfterSwipeFeedback = () => new Promise(resolve => { finish = resolve; });
  const first = c.completeSwipeFeedback("like", c.topSwipeCard);
  assert.equal(c.swipeFeedbackBusy, true);
  assert.equal(await c.completeSwipeFeedback("like", c.topSwipeCard), false);
  assert.equal(await c.completeSwipeFeedback("pass", c.topSwipeCard), false);
  assert.equal(c.likedTrackHistory.length, 1);
  assert.equal(c.dislikedTrackHistory.length, 0);
  assert.equal(c.userStats.likedSongs, 1);
  assert.equal(c.quota, 1);
  finish(false); await first;
  released(c, buttons); cases += 1;
}
{
  const { c, buttons } = context();
  let reject;
  c.advanceAfterSwipeFeedback = () => new Promise((_resolve, fail) => { reject = fail; });
  const first = c.completeSwipeFeedback("pass", c.topSwipeCard);
  c.activeTab = "library";
  reject(new Error("fixture_rejected_after_navigation"));
  assert.equal(await first, false);
  assert.equal(c.recoveries, 0, "a late error cannot pull the listener back from another tab");
  assert.equal(c.activeTab, "library");
  released(c, buttons); cases += 1;
}
{
  const { c, buttons } = context();
  let finish;
  c.advanceAfterSwipeFeedback = () => new Promise(resolve => { finish = resolve; });
  const old = c.completeSwipeFeedback("like", c.topSwipeCard);
  c.recommendationSessionGeneration += 1;
  c.swipeFeedbackBusy = true;
  buttons.forEach(name => { c[name].disabled = true; });
  finish(false); await old;
  assert.equal(c.swipeFeedbackBusy, true, "an older profile cannot unlock a newer profile's active swipe");
  buttons.forEach(name => assert.equal(c[name].disabled, true)); cases += 1;
}
for (const busy of ["recommendationRunBusy", "firstRecommendationBusy"]) {
  const { c } = context(); c[busy] = true;
  assert.equal(await c.completeSwipeFeedback("like", c.topSwipeCard), false);
  assert.equal(c.quota, 0); assert.equal(c.likedTrackHistory.length, 0); cases += 1;
}
{
  const { c, buttons } = context();
  c.registerTrackFeedback = () => { throw new Error("fixture_feedback_failed"); };
  const unhandled = [];
  const observe = error => unhandled.push(error);
  process.on("unhandledRejection", observe);
  try {
    // Match the production event listeners, which intentionally do not await.
    void c.completeSwipeFeedback("like", c.topSwipeCard);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
    assert.equal(c.nextCalls, 0);
    released(c, buttons);
  } finally { process.off("unhandledRejection", observe); }
  cases += 1;
}
for (const direction of ["like", "pass"]) {
  const { c, buttons } = context();
  const nextRequests = [];
  c.advanceAfterSwipeFeedback = async options => {
    nextRequests.push(options);
    if (nextRequests.length === 1) return false;
    c.currentRecommendation = replacement;
    return true;
  };
  assert.equal(await c.completeSwipeFeedback(direction, c.topSwipeCard), false);
  const originalVote = [c.quota, c.userStats.likedSongs, c.userStats.skipped, c.userStats.swipeTrainingSignals];
  // A second like after a like, or a conflicting like after a pass, only retries selection.
  assert.equal(await c.completeSwipeFeedback("like", c.topSwipeCard), true);
  assert.equal(nextRequests[1], nextRequests[0], "Retry preserves the accepted decision and original selection constraints");
  assert.deepEqual([c.quota, c.userStats.likedSongs, c.userStats.skipped, c.userStats.swipeTrainingSignals], originalVote,
    "A retained card cannot count or learn a second vote");
  assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 1);
  await c.completeSwipeFeedback("like", c.topSwipeCard);
  assert.equal(c.userStats.likedSongs, originalVote[1] + 1, "The new recording still accepts a fresh like");
  released(c, buttons); cases += 1;
}
for (const block of ["recommendationRunBusy", "firstRecommendationBusy", "quota"]) {
  const { c } = context();
  const element = c.topSwipeCard;
  const values = new Map();
  element.style.setProperty = (key, value) => values.set(key, value);
  c.window.setTimeout = () => 0;
  c.setSwipeDragVisual(120, element);
  c.swipeDragState = { element, pointerId: 5, track: c.currentRecommendation, generation: c.recommendationSessionGeneration,
    tab: c.activeTab, startX: 0, startY: 0, dx: 120, dy: 0, locked: true, startedAt: 0 };
  if (block === "quota") c.consumeDailyLike = () => false;
  else c[block] = true;
  c.finishSwipePointer({ type: "pointerup", pointerId: 5, clientX: 120, clientY: 0 });
  assert.equal(values.get("--swipe-x"), "0px", "A blocked release must return the dragged card to its origin");
  assert.equal(values.get("--swipe-progress"), "0");
  assert.equal(c.swipeDragState, null);
  assert.equal(c.likedTrackHistory.length, 0);
  cases += 1;
}
for (const interruption of ["vertical-scroll", "second-pointer", "lost-capture"]) {
  const { c } = context();
  let prevented = false;
  const element = c.topSwipeCard;
  const start = { type: "pointerdown", pointerId: 5, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 };
  c.shouldIgnoreSwipePointerStart = () => false;
  c.window.setTimeout = () => 0;
  c.beginSwipePointer(start, element);
  c.handleSwipePointerMove({ ...start, type: "pointermove", cancelable: true, clientX: interruption === "vertical-scroll" ? 2 : 100,
    clientY: interruption === "vertical-scroll" ? 100 : 2, preventDefault() { prevented = true; } });
  if (interruption === "second-pointer") c.beginSwipePointer({ ...start, pointerId: 6, isPrimary: false }, element);
  if (interruption === "lost-capture") c.finishSwipePointer({ ...start, type: "lostpointercapture", target: element }, true);
  assert.equal(c.swipeDragState, null, "Interrupted drags release ownership");
  assert.equal(prevented, interruption !== "vertical-scroll", "Scrolling stays native until the horizontal gesture locks");
  c.finishSwipePointer({ ...start, type: "pointerup", clientX: 140 });
  assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 0, "A late release cannot vote after cancellation");
  c.beginSwipePointer({ ...start, pointerId: 7 }, element);
  assert.equal(c.swipeDragState.pointerId, 7, "A fresh interaction starts immediately after cancellation");
  cases += 1;
}
for (const superseded of [false, true]) {
  const { c } = context();
  let finishExit, cancelEntry;
  const exit = { finished: new Promise(resolve => { finishExit = resolve; }) };
  const entry = { finished: new Promise((_, reject) => { cancelEntry = reject; }) };
  c.swipeVisualGhosts.add({ animation: exit });
  c.swipeVisualMotions.set(c.topSwipeCard, entry);
  const scheduled = [], calls = [];
  c.schedulePostBootIdleTask = job => scheduled.push(job);
  for (const name of ["hydrateTrackCoverArt", "renderRecommendationWhy", "renderTrackCardSignals", "renderGenreGuide",
    "renderArtistVisualFallback", "hydrateArtistVisual", "resetRadioBrowserPanel", "revealListeningNarrative",
    "applyGenreVibeTheme", "renderSwipeStyleRail", "renderArtistHub", "pulseLine", "renderRecentListeners",
    "renderTopListeners", "renderTrackInsightPanel"]) c[name] = () => calls.push(name);
  c.renderRecordingDetails = track => { assert.equal(track, original); calls.push("recordingDetails"); };
  c.scheduleRecommendationDetailRender(original, c.lastPrefs, true, { signals: {}, displayLabel: "Label" });
  assert.deepEqual(calls, ["hydrateTrackCoverArt"], "Missing artwork starts while the card is entering");
  finishExit();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(scheduled.length, 0, "The departing card cannot release detail work while entry is pending");
  if (superseded) c.currentRecommendation = replacement;
  cancelEntry(new Error("New interaction"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(scheduled.length, 1, "Cancellation also releases the detail renderer");
  scheduled.shift()();
  assert.equal(calls.includes("recordingDetails"), !superseded, "A late detail task must never overwrite a newer release");
  assert.equal(calls.includes("renderTrackInsightPanel"), false, "Secondary panels must yield after recording details");
  assert.equal(scheduled.length, Number(!superseded), "Obsolete releases must not enqueue panels");
  for (let i = 0; scheduled.length && i < 6; i++) scheduled.shift()();
  assert.equal(scheduled.length, 0, "Deferred panels must finish");
  assert.equal(calls.includes("renderTrackInsightPanel"), !superseded, "Only the current recording can update its panels");
  assert.equal(calls.filter(name => name === "hydrateTrackCoverArt").length, 1);
  cases++;
}
{
  const { c } = context();
  c.canonicalOriginForArtist = () => null;
  c.catalog = [{ artist: "No origin tags" }, { artist: "Target", artistCountry: "Germany" }, { artist: "Target", artistArea: "Berlin" }];
  c.isArtistMatch = () => { throw new Error("Rows without origin data must not invoke the artist matcher"); };
  assert.equal(c.quizOriginSignalForArtist("Target").country, "Germany");
  assert.equal(c.quizOriginSignalForArtist("Target").area, "Berlin");
  c.catalog.push({ artist: "Target", artistCountry: "France" });
  assert.equal(c.quizOriginSignalForArtist("Target"), null, "Conflicting country evidence remains ambiguous");
  cases++;
}
{
  const { c } = context();
  const lookups = [];
  c.Intl = { DisplayNames: class {
    of(code) { lookups.push(code); return code; }
  }};
  c.currentLanguage = "pt";
  c.canonicalOriginForArtist = () => null;
  c.catalog = [{ artist: "Fixture", artistCountry: "International" }];
  // Cover both explicit metadata and a second track with the same artist.
  c.updateArtistOriginFlags(c.catalog[0]);
  c.updateArtistOriginFlags({ artist: "Fixture" });
  assert.equal(c.countryNameToCode(" Internacional "), "");
  assert.equal(c.countryNameToCode("Lithuania"), "LT");
  assert.equal(c.countryNameToCode("Tanzania"), "TZ");
  assert.equal(lookups.length, 0, "Known regions and catalog placeholders must not enumerate country codes");
  cases++;
}
{
  const { c } = context();
  c.trackPreview = { get paused() { throw Error("Mouse must not query touch glide eligibility"); } };
  assert.equal(c.glidePlayingSwipe(c.topSwipeCard, "like", { pointerType: "mouse" }), null);
  cases++;
}
{
  const { c } = context();
  const jobs = [], writes = [];
  c.scheduleSwipeUiUpdate = job => jobs.push(job);
  c.progressStorageReady = true;
  c.saveProgress = () => writes.push(c.currentAuthUser);
  const initial = c.currentAuthUser;
  c.scheduleSwipeProgress();
  c.scheduleSwipeProgress();
  assert.equal(jobs.length, 1);
  assert.equal(writes.length, 0);
  c.flushSwipeProgress();
  assert.deepEqual(writes, [initial]);
  c.scheduleSwipeProgress();
  jobs.shift()();
  assert.equal(writes.length, 1, "Previous idle callback cannot flush a later vote");
  c.recommendationSessionGeneration++;
  jobs.shift()();
  assert.equal(writes.length, 1, "An obsolete vote cannot save in another session");
  c.scheduleSwipeProgress();
  c.currentAuthUser = { mode: "login", username: "other" };
  jobs.shift()();
  assert.equal(writes.length, 1, "The account must also match");
  c.scheduleSwipeProgress();
  jobs.shift()();
  assert.equal(writes.length, 2);
  cases++;
}
{
  const { c } = context();
  let reads = 0;
  const states = new Map();
  c.discoverShortcutOptions = new Map([[{ value: "house" }, {
    getAttribute(k) { reads++; return states.get(k); },
    setAttribute(k, v) { states.set(k, v); }
  }]]);
  c.updateDiscoverStyleShortcuts("house", false);
  c.updateDiscoverStyleShortcuts("house", false);
  assert.equal(reads, 2);
  c.updateDiscoverStyleShortcuts("techno", true);
  assert.equal(states.get("aria-pressed"), "false");
  assert.equal(states.get("aria-disabled"), "true");
  cases++;
}
for (const outcome of ["ready", "late", "track", "hidden", "session"]) {
  const { c } = context();
  let now = 0, starting = true;
  const jobs = [], effects = [];
  c.performance = { now: () => now };
  c.isWebVisualRefreshEnabled = () => true;
  c.window.requestAnimationFrame = fn => jobs.push(fn);
  c.window.setTimeout = fn => jobs.push(fn);
  c.swipePreviewStarting = () => starting;
  c.playUiSfx = type => effects.push(type);
  c.playSwipeReaction("like", c.recommendationSessionGeneration);
  jobs.shift()(); jobs.shift()();
  assert.deepEqual(effects, [], "The decoder gets priority");
  assert.equal(jobs.length, 1);
  now = outcome === "late" ? 185 : 40;
  starting = false;
  if (outcome === "track") c.currentRecommendation = replacement;
  if (outcome === "hidden") c.document.hidden = true;
  if (outcome === "session") c.recommendationSessionGeneration++;
  jobs.shift()();
  assert.deepEqual(effects, outcome === "ready" ? ["like"] : []);
  assert.equal(jobs.length, 0);
  cases++;
}
console.log(`Swipe feedback liveness passed: ${cases} offline fault/race/ownership cases; no provider audio or network.`);
