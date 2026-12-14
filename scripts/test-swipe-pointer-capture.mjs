import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(process.env.SONIC_TOUCH_APP_SOURCE || new URL("../app.js", import.meta.url), "utf8");
const thresholdsStart = source.indexOf("function swipeThresholds(");
const thresholdsEnd = source.indexOf("function swipeGestureDecision(", thresholdsStart);
assert.ok(thresholdsStart > 0 && thresholdsEnd > thresholdsStart);
const finishStart = source.indexOf("function finishSwipePointer(");
const intentStart = source.indexOf("function updateSwipePointerIntent(");
const start = intentStart >= 0 ? intentStart : finishStart;
const end = source.indexOf("function handleSwipePointerMove(", start);
assert.ok(start > 0 && end > start);
function setup(ownsCapture = true) {
  const element = { hasPointerCapture: id => ownsCapture && id === 7 };
  const track = { artist: "Fixture artist", song: "Fixture recording" };
  const state = { element, pointerId: 7, startX: 0, startY: 0, dx: 120, dy: 3, startedAt: 0, locked: true, track, generation: 4, tab: "discover" };
  const sandbox = vm.createContext({
    swipeDragState: state, currentRecommendation: track, performance: { now: () => 300 },
    recommendationSessionIsCurrent: generation => generation === 4,
    currentActiveAppTabName: () => "discover",
    swipeGestureDecision: (_element, dx) => ({ shouldCommit: Math.abs(dx) >= 80, direction: dx > 0 ? "like" : "pass" }),
    commits: [], resets: 0
  });
  sandbox.releaseSwipePointerState = () => { sandbox.swipeDragState = null; };
  sandbox.completeSwipeFeedback = (direction, target) => sandbox.commits.push({ direction, target });
  sandbox.returnSwipeElementToCenter = () => { sandbox.resets += 1; };
  vm.runInContext(source.slice(thresholdsStart, thresholdsEnd) + source.slice(start, end), sandbox);
  return { sandbox, state, element, child: {} };
}
let checks = 0;
{
  const { sandbox, state, element, child } = setup();
  sandbox.finishSwipePointer({ type: "lostpointercapture", target: child, pointerId: 7, clientX: 15, clientY: 1 }, true);
  assert.equal(sandbox.swipeDragState, state, "a bubbling child loss during transfer must retain the captured card's gesture");
  assert.equal(sandbox.commits.length, 0);
  assert.equal(sandbox.resets, 0);
  sandbox.finishSwipePointer({ type: "pointerup", target: element, pointerId: 7, clientX: 120, clientY: 3 });
  assert.equal(sandbox.swipeDragState, null);
  assert.equal(sandbox.commits.length, 1);
  assert.equal(sandbox.commits[0].direction, "like");
  checks += 1;
}
for (const kind of ["card-lost", "child-lost-without-card-capture", "pointercancel-child"]) {
  const { sandbox, element, child } = setup(kind !== "child-lost-without-card-capture");
  sandbox.finishSwipePointer({ type: kind === "pointercancel-child" ? "pointercancel" : "lostpointercapture", target: kind === "card-lost" ? element : child, pointerId: 7, clientX: 120, clientY: 3 }, true);
  assert.equal(sandbox.swipeDragState, null, `${kind} must retain genuine cancellation`);
  assert.equal(sandbox.commits.length, 0);
  assert.equal(sandbox.resets, 1);
  checks += 1;
}
{
  const { sandbox, state, child } = setup();
  sandbox.finishSwipePointer({ type: "lostpointercapture", target: child, pointerId: 8, clientX: 120, clientY: 3 }, true);
  assert.equal(sandbox.swipeDragState, state);
  assert.equal(sandbox.commits.length, 0);
  checks += 1;
}
for (const stale of ["recording", "profile", "tab"]) {
  const { sandbox, element } = setup();
  if (stale === "recording") sandbox.currentRecommendation = {};
  if (stale === "profile") sandbox.recommendationSessionIsCurrent = () => false;
  if (stale === "tab") sandbox.currentActiveAppTabName = () => "library";
  sandbox.finishSwipePointer({ type: "pointerup", target: element, pointerId: 7, clientX: 120, clientY: 3 });
  assert.equal(sandbox.swipeDragState, null);
  assert.equal(sandbox.commits.length, 0, `${stale} transition cannot vote on a stale recording`);
  checks += 1;
}
console.log(`Swipe pointer capture passed: ${checks} offline transfer/cancellation/ownership checks. Browser trusted-touch evidence is separate.`);
