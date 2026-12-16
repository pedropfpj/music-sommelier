import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import vm from "node:vm";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const require = createRequire(import.meta.url);
const acorn = require(require.resolve("acorn", { paths: [require.resolve("terser")] }));
const source = await readFile(process.env.SONIC_TOUCH_OWNERSHIP_APP_PATH || new URL("../app.js", import.meta.url), "utf8");
const tree = acorn.parse(source, { ecmaVersion: "latest", sourceType: "script" });
// Execute the actual registration block, not a recreated list of handlers.
const registration = tree.body.find(node => node.type === "ForOfStatement" &&
  source.slice(node.start, node.end).includes("retainSwipeTouchOwnership("));
const noop = () => {};
const original = { artist: "Frankie Knuckles", song: "Your Love", style: "house" };

function target(interactive = false) {
  // DOM closest() is a boundary; the app's actual interactive-target predicate runs.
  return { closest: selector => interactive && selector.includes("button") ? {} : null };
}
function setup() {
  const c = createAppRuntimeTestContext(source);
  let now = 0;
  function card() {
    let capture = false;
    const classes = new Set();
    const listeners = [];
    return {
      offsetWidth: 366, listeners,
      classList: { add: (...xs) => xs.forEach(x => classes.add(x)), remove: (...xs) => xs.forEach(x => classes.delete(x)),
        contains: x => classes.has(x), toggle: (x, on) => on ? classes.add(x) : classes.delete(x) },
      style: { setProperty: noop, removeProperty: noop },
      setPointerCapture: () => { capture = true; }, releasePointerCapture: () => { capture = false; },
      hasPointerCapture: () => capture,
      addEventListener: (type, handler, options) => listeners.push({ type, handler, options })
    };
  }
  const cards = [card(), card(), card()];
  [c.topSwipeCard, c.swipeTrackCard, c.primaryTrackCard] = cards;
  c.currentRecommendation = original; c.recommendationSessionGeneration = 12;
  c.firstRecommendationBusy = false; c.recommendationRunBusy = false; c.swipeFeedbackBusy = false;
  c.activeTab = "discover"; c.currentActiveAppTabName = () => c.activeTab;
  c.discoverTrendsTrackDetails = new WeakMap();
  c.performance = { now: () => now }; c.window.matchMedia = () => ({ matches: false });
  c.isWebVisualRefreshEnabled = () => true;
  c.clearSwipeReturnTimer = noop; c.cancelSwipeVisualMotion = noop;
  c.returnSwipeElementToCenter = () => { c.returns += 1; };
  c.completeSwipeFeedback = direction => { c.commits.push(direction); };
  c.returns = 0; c.commits = [];
  const pointer = { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, clientX: 201, clientY: 286, target: target() };
  function begin(element = cards[0], event = pointer) { c.beginSwipePointer(event, element); }
  function touch(type = "touchstart", options = {}) {
    let prevented = 0;
    const event = { type, cancelable: true, touches: [{}], target: target(), preventDefault() { prevented += 1; }, ...options };
    return { event, prevented: () => prevented };
  }
  function install() {
    assert.ok(registration, "The actual app must register touch ownership before input");
    vm.runInContext(source.slice(registration.start, registration.end), c);
  }
  function send(type, sample, element = cards[0]) {
    const matches = element.listeners.filter(item => item.type === type);
    assert.equal(matches.length, 1, "One registered handler per card/event prevents duplicate ownership work");
    matches[0].handler(sample.event);
  }
  function move(dx = 125, dy = 30) {
    now = 100;
    c.handleSwipePointerMove({ ...pointer, type: "pointermove", buttons: 1, clientX: 201 + dx, clientY: 286 + dy, cancelable: true, preventDefault: noop });
  }
  return { c, cards, pointer, begin, touch, install, send, move, setNow: value => { now = value; } };
}

const results = [];
async function check(name, run) {
  try { await run(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.message }); }
}

await check("actual-three-card-bindings-are-single-and-explicitly-nonpassive", () => {
  const f = setup(); f.install();
  for (const card of f.cards) for (const type of ["touchstart", "touchmove"]) {
    const handlers = card.listeners.filter(item => item.type === type);
    assert.equal(handlers.length, 1); assert.equal(handlers[0].options.passive, false);
  }
});
await check("accepted-start-retains-native-touch-without-voting", () => {
  const f = setup(); f.install(); f.begin(); const held = f.c.swipeDragState;
  assert.ok(held); assert.equal(held.locked, false);
  const t = f.touch(); f.send("touchstart", t);
  assert.equal(t.prevented(), 1); assert.equal(f.c.swipeDragState, held);
  assert.equal(held.locked, false); assert.equal(f.c.currentRecommendation, original); assert.equal(f.c.commits.length, 0);
});
await check("accepted-move-retains-owner-but-only-pointerup-commits", () => {
  const f = setup(); f.install(); f.begin(); f.move();
  assert.equal(f.c.swipeDragState.locked, true);
  const t = f.touch("touchmove"); f.send("touchmove", t);
  assert.equal(t.prevented(), 1); assert.equal(f.c.commits.length, 0);
  f.setNow(120); f.c.finishSwipePointer({ ...f.pointer, type: "pointerup", clientX: 326, clientY: 316, buttons: 0 });
  assert.equal(f.c.commits.length, 1); assert.equal(f.c.commits[0], "like"); assert.equal(f.c.swipeDragState, null);
});
await check("genuine-pointercancel-still-cancels-an-owned-ready-drag", () => {
  const f = setup(); f.install(); f.begin(); const t = f.touch(); f.send("touchstart", t); f.move();
  assert.equal(t.prevented(), 1); assert.equal(f.c.swipeDragState.locked, true);
  f.c.finishSwipePointer({ ...f.pointer, type: "pointercancel", clientX: 0, clientY: 0 }, true);
  assert.equal(f.c.commits.length, 0); assert.equal(f.c.swipeDragState, null); assert.equal(f.c.returns, 1);
});

for (const kind of ["no-owner", "other-card", "replaced-recording", "stale-generation", "changed-tab", "interactive-target", "two-touches", "zero-touches", "missing-touches", "not-cancelable"]) {
  await check(kind + "-does-not-prevent-or-create-a-vote", () => {
    const f = setup(); f.install(); if (kind !== "no-owner") f.begin();
    if (kind === "replaced-recording") f.c.currentRecommendation = { ...original };
    if (kind === "stale-generation") f.c.recommendationSessionGeneration += 1;
    if (kind === "changed-tab") f.c.activeTab = "library";
    const held = f.c.swipeDragState;
    const options = kind === "interactive-target" ? { target: target(true) } :
      kind === "two-touches" ? { touches: [{}, {}] } : kind === "zero-touches" ? { touches: [] } :
      kind === "missing-touches" ? { touches: undefined } : kind === "not-cancelable" ? { cancelable: false } : {};
    for (const type of ["touchstart", "touchmove"]) {
      const t = f.touch(type, options); f.send(type, t, kind === "other-card" ? f.cards[1] : f.cards[0]);
      assert.equal(t.prevented(), 0); assert.equal(f.c.swipeDragState, held); assert.equal(f.c.commits.length, 0);
    }
  });
}
await check("ios-claims-before-layout-recovers-from-early-cancel-and-ignores-stale-touch", () => {
  const f = setup(); f.install();
  const card = f.cards[0];
  f.c.window.CSS = { supports: () => true };
  f.c.swipeTouchGeometry = { width: 366, artCenter: { x: 100, y: 100 } };
  Object.defineProperty(card, "offsetWidth", { get() { throw Error("layout read during contact"); } });
  let claimed = 0;
  f.begin(card, { ...f.pointer, cancelable: true, preventDefault() { claimed++; } });
  assert.equal(claimed, 1);
  assert.equal(f.c.swipeDragState.width, 366);
  assert.equal(card.hasPointerCapture(), true);
  f.send("touchstart", f.touch("touchstart", { touches: [{ identifier: 9 }] }));
  const cancel = f.touch("touchcancel", { touches: [], changedTouches: [{ identifier: 9 }] });
  f.send("touchcancel", cancel);
  assert.equal(f.c.swipeDragState, null); assert.equal(card.hasPointerCapture(), false);
  assert.equal(f.c.returns, 0); assert.equal(f.c.commits.length, 0);
  f.c.finishSwipePointer({ ...f.pointer, type: "pointerup", clientX: 330 });
  assert.equal(f.c.commits.length, 0);
  f.begin(); f.send("touchstart", f.touch("touchstart", { touches: [{ identifier: 10 }] }));
  f.send("touchcancel", cancel); f.move(-126);
  f.c.finishSwipePointer({ ...f.pointer, type: "pointerup", clientX: 75, buttons: 0 });
  assert.deepEqual(f.c.commits, ["pass"]);
});
await check("interactive-pointerdown-never-acquires-touch-ownership", () => {
  const f = setup(); f.install(); f.begin(f.cards[0], { ...f.pointer, target: target(true) });
  assert.equal(f.c.swipeDragState, null);
  const t = f.touch(); f.send("touchstart", t); assert.equal(t.prevented(), 0); assert.equal(f.c.commits.length, 0);
});

const report = { kind: "swipe-touch-ownership-offline-regression", passed: results.every(item => item.passed),
  sourceHash: createHash("sha256").update(source).digest("hex"), cases: results.length, results,
  scope: "Actual app touch-owner guard, registration loop, begin/move/release and session predicate. Controlled DOM/clock and final feedback boundary. No native Safari, browser cancellation, provider audio, pinch or page-scroll acceptance claim." };
if (process.env.SONIC_TOUCH_OWNERSHIP_REPORT) await writeFile(process.env.SONIC_TOUCH_OWNERSHIP_REPORT, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify(report, null, 2)); if (!report.passed) process.exitCode = 1;
