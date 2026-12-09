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
    classList: { add: (...values) => values.forEach(value => classes.add(value)), remove: (...values) => values.forEach(value => classes.delete(value)), contains: value => classes.has(value) },
    style: { setProperty: noop }, getBoundingClientRect: () => ({ width: 320 })
  };
}
function context() {
  const c = createAppRuntimeTestContext();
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
console.log(`Swipe feedback liveness passed: ${cases} offline fault/race/ownership cases; no provider audio or network.`);
