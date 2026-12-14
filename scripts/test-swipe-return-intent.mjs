import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Run the real begin/move/release, feedback, counters and Library mutations.
// Selection and decorative/I/O boundaries are controlled; this is not a
// browser, native-touch, animation-performance or actual-audio acceptance.
const source = await readFile(process.env.SONIC_SWIPE_RETURN_APP_PATH || new URL("../app.js", import.meta.url), "utf8");
const noop = () => {};
const original = { artist: "Frankie Knuckles", song: "The Whistle Song", style: "house", energy: "high", bpmExact: 124 };
const replacement = { artist: "Kerri Chandler", song: "Atmosphere", style: "house", energy: "low", bpmExact: 124 };

function setup() {
  const c = createAppRuntimeTestContext(source);
  const classes = new Set(), values = new Map();
  let now = 0, captured = false;
  const element = {
    offsetWidth: 366,
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
      contains: name => classes.has(name),
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
    },
    style: {
      setProperty: (key, value) => values.set(key, value),
      getPropertyValue: key => values.get(key) || "",
      removeProperty: key => values.delete(key)
    },
    setPointerCapture: () => { captured = true; },
    releasePointerCapture: () => { captured = false; },
    hasPointerCapture: () => captured
  };
  c.currentAuthUser = { mode: "login", username: "Return intent fixture" };
  c.currentRecommendation = original;
  c.lastPrefs = { style: "house", bpm: "" };
  c.currentActiveAppTabName = () => "discover";
  c.topSwipeCard = element; c.swipeTrackCard = null; c.primaryTrackCard = null;
  for (const name of ["swipeLikeBtn", "swipePassBtn", "topSwipeLikeBtn", "topSwipePassBtn"]) c[name] = { disabled: false };
  c.performance = { now: () => now };
  c.window.setTimeout = () => 0; c.window.clearTimeout = noop;
  c.feedbackMessage = { textContent: "" };
  c.consumeCount = 0; c.selectionCalls = 0;
  c.consumeDailyLike = () => { c.consumeCount += 1; return true; };
  c.hasConfirmedRecommendationListening = () => true;
  c.t = key => key;
  for (const name of ["stopPlaybackForFeedbackTransition", "registerSpiritSignal", "playUiSfx", "burstConfetti", "showToast",
    "syncQuickKnownDecision", "schedulePostBootIdleTask", "renderDiscoveryFilterSummary", "renderRecommendationRecovery",
    "reportDiscoveryInteractionLatency", "setRecommendationRunBusy", "showFirstRecommendationFailureSafely"]) c[name] = noop;
  c.shouldCelebrateSpiritUnlockOnSongs = () => false;
  c.animateTopSwipeExit = () => true;
  c.advanceAfterSwipeFeedback = () => {
    c.selectionCalls += 1;
    c.currentRecommendation = replacement;
    return true;
  };
  const start = { type: "pointerdown", pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, clientX: 200, clientY: 300 };
  function begin(at = 0) { now = at; c.beginSwipePointer(start, element); }
  function move(dx, at) {
    now = at;
    c.handleSwipePointerMove({ ...start, type: "pointermove", clientX: 200 + dx, cancelable: true, preventDefault: noop });
    assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 0, "A held/reversed gesture never votes before release");
    assert.equal(c.selectionCalls, 0, "A distance threshold must not select during pointermove");
  }
  async function release(dx, at) {
    now = at;
    c.finishSwipePointer({ ...start, type: "pointerup", clientX: 200 + dx });
    await new Promise(resolve => setImmediate(resolve));
  }
  return { c, element, values, begin, move, release, captured: () => captured };
}

const specs = [
  { name: "fresh-short-flick", moves: [[50, 60]], release: [50, 80], expected: "like" },
  { name: "fast-retreat-inside-release", moves: [[140, 20], [50, 60]], release: [50, 80], expected: "cancel" },
  { name: "retreat-in-final-pointerup", moves: [[140, 20]], release: [50, 80], expected: "cancel" },
  { name: "return-to-exact-origin", moves: [[140, 20], [0, 60]], release: [0, 80], expected: "cancel" },
  { name: "origin-touch-does-not-reset-same-side-retreat", moves: [[140, 20], [0, 40], [50, 60]], release: [50, 80], expected: "cancel" },
  { name: "cross-through-origin-allows-opposite-flick", moves: [[140, 20], [0, 40], [-50, 60]], release: [-50, 80], expected: "pass" },
  { name: "retract-then-hold", moves: [[140, 20], [50, 60]], release: [50, 1400], expected: "cancel" },
  { name: "same-side-outward-move-does-not-forget-retreat", moves: [[140, 20], [50, 60], [65, 80]], release: [65, 100], expected: "cancel" },
  { name: "reverse-right-to-left-distance", moves: [[140, 20], [-120, 50]], release: [-120, 80], expected: "pass" },
  { name: "reverse-left-to-right-distance", moves: [[-140, 20], [120, 50]], release: [120, 80], expected: "like" },
  { name: "cross-center-allows-opposite-flick", moves: [[140, 20], [-50, 50]], release: [-50, 80], expected: "pass" },
  { name: "retreat-then-final-distance-still-commits", moves: [[140, 20], [50, 60], [120, 100]], release: [120, 160], expected: "like" },
  { name: "hard-distance-held-until-release", moves: [[220, 20]], release: [220, 80], expected: "like" }
];

function verifyResult(fixture, expected) {
  const { c, values } = fixture;
  const voted = expected !== "cancel";
  assert.equal(c.likedTrackHistory.length, expected === "like" ? 1 : 0);
  assert.equal(c.dislikedTrackHistory.length, expected === "pass" ? 1 : 0);
  assert.equal(c.userStats.likedSongs, expected === "like" ? 1 : 0);
  assert.equal(c.userStats.skipped, expected === "pass" ? 1 : 0);
  assert.equal(c.userStats.swipeTrainingSignals, voted ? 1 : 0);
  assert.equal(c.consumeCount, expected === "like" ? 1 : 0);
  assert.equal(c.selectionCalls, voted ? 1 : 0);
  assert.equal(c.currentRecommendation, voted ? replacement : original);
  assert.equal(c.swipeDragState, null);
  assert.equal(c.swipeFeedbackBusy, false);
  assert.equal(fixture.captured(), false);
  if (!voted) {
    assert.equal(values.get("--swipe-x"), "0px");
    assert.equal(values.get("--swipe-like-opacity"), "0");
    assert.equal(values.get("--swipe-pass-opacity"), "0");
  }
}

const results = [];
for (const spec of specs) {
  try {
    const fixture = setup(); fixture.begin();
    for (const [dx, at] of spec.moves) fixture.move(dx, at);
    await fixture.release(...spec.release);
    verifyResult(fixture, spec.expected);
    results.push({ name: spec.name, passed: true });
  } catch (error) { results.push({ name: spec.name, passed: false, error: error.message }); }
}
try {
  const fixture = setup(); fixture.begin();
  fixture.move(140, 20); fixture.move(50, 60); await fixture.release(50, 80);
  verifyResult(fixture, "cancel");
  fixture.begin(2000); fixture.move(50, 2060); await fixture.release(50, 2080);
  verifyResult(fixture, "like");
  results.push({ name: "new-gesture-restores-fresh-flick", passed: true });
} catch (error) { results.push({ name: "new-gesture-restores-fresh-flick", passed: false, error: error.message }); }

const report = {
  kind: "swipe-return-intent-offline-regression", passed: results.every(item => item.passed),
  sourceHash: createHash("sha256").update(source).digest("hex"), cases: results.length, results,
  scope: "Actual app gesture+feedback+training+Library logic; selector/decoration/I/O boundaries controlled. No browser, media or performance claim."
};
if (process.env.SONIC_SWIPE_RETURN_REPORT) await writeFile(process.env.SONIC_SWIPE_RETURN_REPORT, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
