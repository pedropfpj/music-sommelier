import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Actual fast presenter, pass/advance/controller, availability and feedback.
// Candidate selection, rendering, preview promises and background scheduling
// are controlled boundaries. This is not a media or browser acceptance test.
const source = await readFile(process.env.SONIC_FAST_NEGATIVE_APP_PATH || new URL("../app.js", import.meta.url), "utf8");
const noop = () => {};
const flush = () => new Promise(resolve => setImmediate(resolve));
const prefs = { style: "house", context: "", energy: "", bpm: "", vocals: "" };
const tracks = [
  { artist: "Frankie Knuckles", song: "The Whistle Song", style: "house", energy: "high", bpmExact: 124 },
  { artist: "Kerri Chandler", song: "Atmosphere", style: "house", energy: "low", bpmExact: 124 },
  { artist: "Larry Heard", song: "Can You Feel It", style: "house", energy: "mid", bpmExact: 124 }
];
const buttonNames = ["swipeLikeBtn", "swipePassBtn", "topSwipeLikeBtn", "topSwipePassBtn"];

function node() {
  const classes = new Set(), values = new Map(), captures = new Set();
  return {
    dataset: {}, disabled: false, textContent: "", offsetWidth: 366,
    classList: { add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)),
      contains: name => classes.has(name), toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name) },
    style: { setProperty: (key, value) => values.set(key, value) },
    setPointerCapture: id => captures.add(id), releasePointerCapture: id => captures.delete(id), hasPointerCapture: id => captures.has(id)
  };
}

function setup() {
  const c = createAppRuntimeTestContext(source), phases = [], deliveries = [], previews = [], jobs = [], timers = [];
  let now = 0, picks = 0;
  c.currentAuthUser = { mode: "login", username: "Fast feedback readiness fixture" };
  c.currentRecommendation = tracks[0]; c.lastPrefs = prefs;
  c.currentActiveAppTabName = () => "discover";
  c.isWebVisualRefreshEnabled = () => true;
  c.topSwipeCard = node(); c.swipeTrackCard = null; c.primaryTrackCard = null;
  c.document.body = node();
  for (const name of buttonNames) c[name] = node();
  c.feedbackMessage = node(); c.discoveryModeEl = { checked: true };
  c.performance = { now: () => now };
  c.window.setTimeout = (callback, delay) => { timers.push({ callback, delay }); return timers.length; };
  c.window.clearTimeout = noop;
  c.canUseMusicDiscovery = () => true;
  c.automaticDiscoveryCandidateAllowed = () => true;
  c.recommendationArtistBlockedForPresentation = () => false;
  c.prefsFromManualControls = () => ({ ...prefs });
  c.pickAuthorizedPreviewTrack = () => null; c.pickWebOpeningSequenceTrack = () => null;
  c.pickFastNegativeFeedbackTrack = () => ({ track: tracks[++picks], prefs: { ...prefs } });
  c.hasConfirmedRecommendationListening = () => true;
  c.t = key => key; c.consumeDailyLike = () => true;
  for (const name of ["stopPlaybackForFeedbackTransition", "syncInferredStyleControl", "renderStyleInfoBubble", "applyGenreVibeTheme",
    "renderSwipeStyleRail", "renderDiscovery", "renderSuggestionQueue", "scrollResultPanelIntoView", "savePreferences", "saveProgress",
    "renderDiscoveryFilterSummary", "renderRecommendationRecovery", "reportDiscoveryInteractionLatency", "showFirstRecommendationFailureSafely",
    "playUiSfx", "showToast", "burstConfetti", "syncQuickKnownDecision", "trackRecommendationEvent", "trackBetaReactionMilestone"]) c[name] = noop;
  c.animateTopSwipeExit = () => true;
  c.renderRecommendation = track => {
    phases.push({ phase: "render", runBusy: c.recommendationRunBusy, swipeBusy: c.swipeFeedbackBusy, track, current: c.currentRecommendation });
    c.syncSwipeFeedbackControls(track);
  };
  c.registerRecommendationDelivery = track => deliveries.push(track);
  c.renderPreview = (track, options) => {
    const preview = { track, options, runBusyAtDispatch: c.recommendationRunBusy, swipeBusyAtDispatch: c.swipeFeedbackBusy };
    preview.promise = new Promise((resolve, reject) => { preview.resolve = resolve; preview.reject = reject; });
    previews.push(preview); return preview.promise;
  };
  c.schedulePostBootIdleTask = (callback, options) => jobs.push({ callback, options, anchor: c.currentRecommendation });
  c.refreshCalls = 0; c.discoveryCalls = 0; c.recoveryCalls = 0;
  c.refreshSuggestionQueue = () => { c.refreshCalls += 1; };
  c.pickDiscovery = () => { c.discoveryCalls += 1; return null; };
  c.recoverCurrentPreviewAfterPlaybackIssue = () => { c.recoveryCalls += 1; };
  function controls(disabled) { assert.ok(buttonNames.every(name => c[name].disabled === disabled)); }
  const pointer = { type: "pointerdown", pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, clientX: 200, clientY: 300 };
  function begin() { c.beginSwipePointer(pointer, c.topSwipeCard); }
  async function dragPass() {
    begin(); assert.ok(c.swipeDragState, "The next card must accept DOWN immediately, without a cooldown clock advance");
    now += 40;
    c.handleSwipePointerMove({ ...pointer, type: "pointermove", clientX: 80, clientY: 302, cancelable: true, preventDefault: noop });
    now += 20;
    c.finishSwipePointer({ ...pointer, type: "pointerup", clientX: 80, clientY: 302 });
    await flush();
  }
  return { c, phases, deliveries, previews, jobs, timers, controls, pointer, begin, dragPass, picks: () => picks };
}

const results = [];
async function check(name, fn) {
  try { await fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.message }); }
}
async function firstPass(f) {
  assert.equal(await f.c.completeSwipeFeedback("pass", f.c.topSwipeCard), true);
  assert.equal(f.c.currentRecommendation, tracks[1]);
  assert.equal(f.c.dislikedTrackHistory.length, 1);
}

await check("synchronous-render-still-owns-run-lock", async () => {
  const f = setup(); await firstPass(f);
  assert.equal(f.phases.length, 1); assert.equal(f.phases[0].runBusy, true); assert.equal(f.phases[0].swipeBusy, true);
  assert.equal(f.phases[0].track, tracks[1]); assert.equal(f.phases[0].current, tracks[1]);
});
await check("manual-fast-caller-dispatches-preview-before-release", async () => {
  const f = setup();
  assert.equal(f.c.tryAdvanceNegativeFeedbackInstantly(), true);
  assert.equal(f.previews.length, 1); assert.equal(f.previews[0].runBusyAtDispatch, true);
  assert.equal(f.previews[0].track, tracks[1]); assert.equal(f.previews[0].options.requireAutomaticPlayback, true);
  assert.equal(f.c.recommendationRunBusy, false, "Pending playback is not a pending selector"); f.controls(false);
});
await check("outer-feedback-lock-remains-until-controller-finally", async () => {
  const f = setup(), original = f.c.presentFastNegativeFeedbackRecommendation;
  let afterPresenter;
  f.c.presentFastNegativeFeedbackRecommendation = function(...args) {
    const result = original.apply(this, args);
    afterPresenter = { run: f.c.recommendationRunBusy, swipe: f.c.swipeFeedbackBusy };
    f.controls(true); return result;
  };
  await firstPass(f);
  assert.deepEqual(afterPresenter, { run: false, swipe: true });
  assert.equal(f.c.swipeFeedbackBusy, false); f.controls(false);
});
await check("immediate-next-down-is-accepted-without-running-timers", async () => {
  const f = setup(); await firstPass(f); f.begin();
  assert.ok(f.c.swipeDragState, "An already painted next card must not discard the next complete gesture");
  assert.equal(f.c.swipeDragState.track, tracks[1]);
  f.c.finishSwipePointer(null, true);
  assert.equal(f.c.dislikedTrackHistory.length, 1); assert.equal(f.picks(), 1);
});
await check("immediate-next-drag-records-and-advances-once", async () => {
  const f = setup(); await firstPass(f); await f.dragPass();
  assert.equal(f.c.currentRecommendation, tracks[2]); assert.equal(f.picks(), 2);
  assert.equal(f.c.userStats.skipped, 2); assert.equal(f.c.userStats.swipeTrainingSignals, 2);
  assert.equal(f.c.dislikedTrackHistory.length, 2);
  assert.equal(new Set(f.c.dislikedTrackHistory.map(row => row.key)).size, 2);
  assert.deepEqual(f.deliveries, [tracks[1], tracks[2]]); f.controls(false);
});
await check("late-old-preview-cannot-recover-over-the-new-card", async () => {
  const f = setup(); await firstPass(f); await f.dragPass();
  f.previews[0].resolve(false); await flush();
  assert.equal(f.c.currentRecommendation, tracks[2]); assert.equal(f.c.recoveryCalls, 0);
  assert.equal(f.previews.length, 2); assert.equal(f.c.dislikedTrackHistory.length, 2);
});
await check("late-old-queue-and-discovery-work-cannot-rewrite-new-card", async () => {
  const f = setup(); await firstPass(f);
  const oldJobs = f.jobs.filter(job => job.anchor === tracks[1] && [120, 260].includes(job.options.delayMs));
  assert.equal(oldJobs.length, 2, "Exercise the actual queue and discovery callbacks, not an empty list");
  await f.dragPass();
  for (const job of oldJobs) job.callback();
  await flush();
  assert.equal(f.c.currentRecommendation, tracks[2]); assert.equal(f.c.refreshCalls, 0); assert.equal(f.c.discoveryCalls, 0);
  assert.equal(f.c.dislikedTrackHistory.length, 2);
});
await check("a-preexisting-real-owner-is-never-released", async () => {
  const f = setup(); f.c.recommendationRunBusy = true; f.c.syncSwipeFeedbackControls();
  assert.equal(f.c.tryAdvanceNegativeFeedbackInstantly(), false);
  assert.equal(f.c.recommendationRunBusy, true); f.controls(true);
  assert.equal(f.picks(), 0); assert.equal(f.previews.length, 0); assert.equal(f.deliveries.length, 0);
});

const report = { kind: "fast-negative-feedback-readiness-offline-regression", passed: results.every(item => item.passed),
  sourceHash: createHash("sha256").update(source).digest("hex"), cases: results.length, results,
  scope: "Actual presenter/pass/advance/controller, feedback and availability; controlled eligibility/scoring/render/I-O boundaries. No browser, actual media or provider ownership claim." };
if (process.env.SONIC_FAST_NEGATIVE_REPORT) await writeFile(process.env.SONIC_FAST_NEGATIVE_REPORT, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
