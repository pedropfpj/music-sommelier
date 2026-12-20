import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Offline lifecycle fault injection against extracted, unchanged app functions.
// The DOM, clock, rAF and native Animation are controlled boundaries. This does
// not verify browser geometry, frame rate, selection, persistence or audio.
const root = fileURLToPath(new URL("../", import.meta.url));
const sourcePath = process.env.SONIC_SWIPE_LIFECYCLE_APP_PATH || path.join(root, "app.js");
const source = await readFile(sourcePath, "utf8");
const baseCommit = "4561ec80f78cca6c8803559779ad0b91cd773772";
const baseline = execFileSync("git", ["show", `${baseCommit}:app.js`], { cwd: root, encoding: "utf8", maxBuffer: 8e6 });
const sha = value => createHash("sha256").update(value).digest("hex");
const helpers = ["cancelSwipeVisualMotion", "finishSwipeVisualMotion", "swipeMotionFinished", "swipeAnimationCompletions",
  "clearSwipeVisualGhosts", "removeSwipeVisualGhost", "clearSwipeVisuals", "releaseSwipePointerState",
  "animateSwipeAfterPaint", "animateTopSwipeEntry", "buildSwipeExitGhost", "buildSwipeReaction", "animateTopSwipeExit", "resetSwipeElementPosition",
  "clearSwipeReturnTimer", "returnSwipeElementToCenter", "swipeThresholds", "swipeGestureDecision",
  "shouldCancelSwipeForVerticalGesture", "setSwipeDragVisual", "updateSwipePointerIntent", "swipePointerReleaseVelocity", "finishSwipePointer", "handleSwipePointerMove",
  "shouldIgnoreSwipePointerStart", "beginSwipePointer"];
function extract(text, name) {
  const match = new RegExp(`^(?:async )?function ${name}\\(`, "m").exec(text);
  assert.ok(match, `Missing actual app function ${name}`);
  const tail = text.slice(match.index);
  const next = /\n(?:async )?function \w+\(/.exec(tail);
  return tail.slice(0, next ? next.index : undefined).trim();
}
const flush = async () => { for (let n = 0; n < 12; n++) await Promise.resolve(); };

function setup(text = source, names = helpers, faults = {}) {
  let now = 0, serial = 0, reduced = false;
  const timers = new Map(), frames = new Map(), animations = [], sideEffects = [];
  const setTimeout = (fn, delay = 0) => { const id = ++serial; timers.set(id, { fn, at: now + Math.max(0, Number(delay)) }); return id; };
  const clearTimeout = id => timers.delete(id);
  const requestAnimationFrame = fn => { const id = ++serial; frames.set(id, fn); return id; };
  const cancelAnimationFrame = id => frames.delete(id);
  async function advance(ms) {
    const end = now + ms;
    for (let guard = 0; guard < 1000; guard++) {
      const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) { now = end; await flush(); return; }
      now = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
    }
    throw new Error("Fake-clock runaway");
  }
  async function frame() {
    const pending = [...frames]; frames.clear(); now += 16;
    for (const [, fn] of pending) fn(now);
    await flush();
  }
  function animation(options = {}) {
    let resolve, reject, nativeSettled = false;
    const finished = new Promise((yes, no) => { resolve = yes; reject = no; });
    finished.catch(() => {});
    const a = {
      effect: { timing: options }, playState: "running", pauses: 0, plays: 0, cancels: 0, finishes: 0,
      finished,
      pause() { a.pauses++; if (faults.pauseThrows) throw new Error("fixture_pause"); a.playState = "paused"; },
      play() { a.plays++; if (faults.playThrows) throw new Error("fixture_play"); a.playState = "running"; },
      cancel() {
        a.cancels++; if (faults.cancelThrows) throw new Error("fixture_cancel"); a.playState = "idle";
        if (!faults.nativeNeverSettles) { nativeSettled = true; reject(new Error("fixture_cancelled")); }
      },
      finish() { a.finishes++; a.playState = "finished"; if (!faults.nativeNeverSettles) { nativeSettled = true; resolve(); } },
      resolveNative() { nativeSettled = true; a.playState = "finished"; resolve(); },
      rejectNative() { nativeSettled = true; a.playState = "idle"; reject(new Error("fixture_native_reject")); },
      nativeSettled: () => nativeSettled
    };
    animations.push(a); return a;
  }
  function element(tag = "div") {
    const classes = new Set(), values = new Map(), captures = new Set();
    const e = {
      tagName: tag.toUpperCase(), children: [], parentNode: null, parentElement: null, isConnected: false,
      offsetLeft: 0, offsetTop: 0, offsetWidth: 366, offsetHeight: 370,
      classList: {
        add: (...names) => names.forEach(name => classes.add(name)),
        remove: (...names) => names.forEach(name => classes.delete(name)),
        contains: name => classes.has(name),
        toggle(name, force = !classes.has(name)) { force ? classes.add(name) : classes.delete(name); return force; }
      },
      style: { setProperty: (key, value) => values.set(key, String(value)), getPropertyValue: key => values.get(key) || "" },
      setAttribute() {}, removeAttribute() {}, closest: () => null,
      querySelectorAll(selector) { return selector === "*" ? e.children.flatMap(child => [child, ...child.querySelectorAll("*")]) : []; },
      appendChild(child) { e.children.push(child); child.parentNode = child.parentElement = e; child.isConnected = true; return child; },
      removeChild(child) { e.children = e.children.filter(value => value !== child); child.parentNode = child.parentElement = null; child.isConnected = false; },
      remove() { e.parentNode?.removeChild(e); },
      cloneNode(deep) { const clone = element(tag); for (const name of classes) clone.classList.add(name); if (deep) for (const child of e.children) clone.appendChild(child.cloneNode(true)); return clone; },
      animate: (_frames, options) => animation(options),
      setPointerCapture: id => captures.add(id), releasePointerCapture: id => captures.delete(id), hasPointerCapture: id => captures.has(id)
    };
    return e;
  }
  const host = element(), card = element(); host.isConnected = true; host.appendChild(card); card.offsetParent = host;
  const document = { visibilityState: "visible", createElement: element, createElementNS: (_ns, tag) => element(tag) };
  const window = { setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame,
    matchMedia: () => ({ matches: reduced }),
    getComputedStyle: node => ({ getPropertyValue: key => node.style.getPropertyValue(key) || (key === "transform" ? "none" : "") }) };
  const c = vm.createContext({ console, Promise, Map, Set, WeakMap, Math, Number, Boolean, String,
    window, document, performance: { now: () => now }, setTimeout, clearTimeout,
    topSwipeArtworkRequest: null, topSwipeCard: card, swipeTrackCard: null, primaryTrackCard: null,
    swipeVisualMotions: new WeakMap(), swipeVisualLifecycles: new WeakMap(), swipeReturnTimers: new WeakMap(), swipeVisualGhosts: new Set(),
    swipeDragState: null, currentRecommendation: { artist: "Synthetic lifecycle fixture", song: "No media" },
    recommendationSessionGeneration: 1, swipeFeedbackBusy: false, recommendationRunBusy: false, firstRecommendationBusy: false,
    discoverTrendsTrackDetails: new Map(), currentActiveAppTabName: () => "discover",
    recommendationSessionIsCurrent: generation => generation === c.recommendationSessionGeneration,
    isWebVisualRefreshEnabled: () => true,
    completeSwipeFeedback: (...args) => { sideEffects.push(["feedback", ...args]); },
    resetSwipeCardPosition: () => { sideEffects.push(["global-reset"]); },
    stopAllActivePlayback: () => { sideEffects.push(["stop-audio"]); },
    stopPlaybackForFeedbackTransition: () => { sideEffects.push(["stop-audio"]); },
    renderPreview: () => { sideEffects.push(["preview"]); }, playUiSfx: () => { sideEffects.push(["sfx"]); }
  });
  vm.runInContext(names.map(name => extract(text, name)).join("\n\n"), c, { filename: "actual-swipe-functions.js" });
  const pointer = { type: "pointerdown", pointerId: 7, pointerType: "touch", button: 0, isPrimary: true, target: card, clientX: 100, clientY: 300 };
  function begin() { c.beginSwipePointer(pointer, card); }
  function move(dx) { c.handleSwipePointerMove({ ...pointer, type: "pointermove", clientX: pointer.clientX + dx, cancelable: true, preventDefault() {} }); }
  return { c, card, host, animations, sideEffects, timers, frames, advance, frame, begin, move, pointer,
    setReduced: value => { reduced = value; }, now: () => now };
}
function observe(promise) { const state = { settled: false }; promise.then(() => { state.settled = true; }, () => { state.settled = true; }); return state; }
function clean(f) { assert.equal(f.timers.size, 0, "No pending owned timer"); assert.equal(f.frames.size, 0, "No pending owned rAF"); assert.equal(f.sideEffects.length, 0, "Decorative cleanup cannot vote, reset a newer gesture or touch audio"); }
function held(f, state, dx = 110) {
  assert.equal(f.c.swipeDragState, state, "An old lifecycle must preserve the next pointer state");
  assert.equal(state.locked, true); assert.equal(f.card.hasPointerCapture(7), true);
  assert.equal(f.card.classList.contains("is-dragging"), true);
  assert.equal(f.card.style.getPropertyValue("--swipe-x"), `${dx}px`);
}

const receipt = { scope: "Offline actual-function lifecycle fault injection; no browser, audio, providers, catalog or persistence claims", sourcePath,
  sourceSha256: sha(source), baseCommit, baseAppSha256: sha(baseline),
  helperSha256: Object.fromEntries(helpers.map(name => [name, sha(extract(source, name))])),
  baselineCounterproofs: [], cases: [], failures: [] };
async function test(name, fn, group = "cases") {
  try { const detail = await fn(); receipt[group].push({ name, status: "pass", ...detail }); }
  catch (error) { receipt.failures.push({ name, error: String(error.stack || error) }); }
}

await test("baseline-two-rAF-can-remain-paused-forever", async () => {
  const f = setup(baseline, ["animateSwipeAfterPaint"], { nativeNeverSettles: true });
  const a = f.c.animateSwipeAfterPaint(f.card, [], { duration: 230 }), pending = observe(a.finished);
  await f.advance(5000);
  assert.equal(a.playState, "paused"); assert.equal(pending.settled, false); assert.equal(f.frames.size, 1); assert.notEqual(a.effect, null);
  return { elapsedMs: f.now(), nativeStillPending: true, paused: true, queuedRaf: f.frames.size };
}, "baselineCounterproofs");
await test("baseline-throwing-cancel-retains-ghost", async () => {
  const f = setup(baseline, ["clearSwipeVisualGhosts"], { cancelThrows: true });
  const node = f.card.cloneNode(true); f.host.appendChild(node);
  f.c.swipeVisualGhosts.add({ node, animation: node.animate([], {}) });
  assert.throws(() => f.c.clearSwipeVisualGhosts(), /fixture_cancel/);
  assert.equal(node.isConnected, true); assert.equal(f.c.swipeVisualGhosts.size, 1);
  return { strandedGhosts: 1 };
}, "baselineCounterproofs");
await test("baseline-old-return-timer-clears-new-return", async () => {
  const f = setup(baseline, ["returnSwipeElementToCenter"]);
  f.c.returnSwipeElementToCenter(f.card); await f.advance(200); f.c.returnSwipeElementToCenter(f.card); await f.advance(220);
  assert.equal(f.card.classList.contains("is-returning"), false);
  return { oldTimerRemovedNewReturnAtMs: f.now(), expectedNewReturnDeadlineMs: 620 };
}, "baselineCounterproofs");

await test("first-frame-starts-once-native-finish-detaches", async () => {
  const f = setup(), a = f.c.animateSwipeAfterPaint(f.card, [], { duration: 230 }), done = observe(f.c.swipeMotionFinished(a));
  assert.equal(a.playState, "paused");
  assert.equal(a.plays, 0);
  a.currentTime = 175; // Simulate a compositor clock advancing during a pending pause.
  await f.frame(); assert.equal(a.plays, 1);
  assert.equal(a.currentTime, 0, "Playback must not start partway through the outgoing animation");
  assert.equal(f.frames.size, 0, "The first paint must not schedule a second start");
  a.resolveNative(); await flush(); assert.equal(done.settled, true); assert.equal(a.effect, null);
  await f.advance(1200); assert.equal(a.plays, 1); clean(f);
});
for (const pointerType of ["mouse", "touch"]) await test(pointerType + "-release-does-not-flush-the-held-layout", async () => {
  const f = setup();
  f.pointer.pointerType = pointerType;
  f.begin();
  f.move(110);
  const drag = f.c.swipeDragState;
  const noLayout = () => { throw Error("Layout read on " + pointerType + " release"); };
  for (const field of ["offsetParent", "offsetLeft", "offsetTop", "offsetWidth", "offsetHeight"]) {
    Object.defineProperty(f.card, field, { get: noLayout });
  }
  f.c.window.getComputedStyle = noLayout;
  for (const key of ["innerWidth", "innerHeight"]) Object.defineProperty(f.c.window, key, { get: noLayout });
  assert.equal(f.c.animateTopSwipeExit("like", 0, drag), true);
  const ghost = f.host.children.find(node => node.classList.contains("web-swipe-exit-ghost"));
  assert.ok(ghost.style.transform.includes("110px"));
  assert.equal(ghost.style.width, "366px");
  f.c.clearSwipeVisuals();
  await flush();
  clean(f);
});
await test("warm-exit-uses-the-current-gesture-without-cloning-on-release", async () => {
  const f = setup();
  f.c.document.documentElement = { lang: "pt" };
  f.c.topSwipeImage = { getAttribute: () => "current.jpg" };
  f.c.topSwipeArtworkRequestIsCurrent = () => true;
  const ghost = f.c.buildSwipeExitGhost(f.card);
  const exitReactions = { like: f.c.buildSwipeReaction("like"), pass: f.c.buildSwipeReaction("pass") };
  f.c.topSwipeArtworkRequest = { exitGhost: ghost, exitReactions, status: "loaded", exitLanguage: "pt", url: "current.jpg" };
  f.c.document.createElementNS = () => { throw Error("Built SVG on release"); };
  f.card.cloneNode = () => { throw Error("Cloned at release"); };
  f.pointer.pointerType = "mouse"; f.begin(); f.move(-115);
  assert.equal(f.c.animateTopSwipeExit("pass", 0, f.c.swipeDragState), true);
  assert.equal(f.c.topSwipeArtworkRequest.exitGhost, null);
  assert.ok(f.host.children.includes(ghost));
  assert.ok(ghost.style.transform.includes("-115px"));
  assert.ok(f.host.children.includes(exitReactions.pass));
  assert.equal(exitReactions.like.isConnected, false);
  assert.equal(f.c.topSwipeArtworkRequest.exitReactions, null);
  f.c.clearSwipeVisuals();
  await flush();
  clean(f);
});
for (const delay of [50, 499]) await test("mouse-compositor-after-real-paint-" + delay, async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true });
  f.pointer.pointerType = "mouse"; f.begin(); f.move(-112);
  f.c.animateTopSwipeExit("pass", 0, f.c.swipeDragState);
  f.c.animateTopSwipeEntry(f.c.currentRecommendation);
  assert.equal(f.animations.length, 3);
  await f.advance(delay);
  for (const a of f.animations) assert.equal(a.plays, 0, "No motion before the first paint");
  await f.frame();
  for (const a of f.animations) {
    assert.equal(a.plays, 1);
    assert.equal(a.currentTime, 0);
    a.currentTime = 87;
  }
  assert.equal(f.frames.size, 0, "The compositor owns subsequent frames");
  await f.advance(210); await f.frame();
  for (const a of f.animations) assert.equal(a.currentTime, 87, "Do not rewind on the next callback");
  await f.advance(900);
  assert.deepEqual(f.host.children, [f.card]);
  clean(f);
});
await test("late-first-paint-preserves-fade-even-when-next-frame-is-stalled", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true });
  f.c.animateTopSwipeExit("pass");
  f.c.animateTopSwipeEntry(f.c.currentRecommendation);
  const exit = f.animations[0];
  const entry = f.c.swipeVisualMotions.get(f.card);
  await f.advance(40); await f.frame();
  for (const effect of [exit, entry]) {
    assert.equal(effect.plays, 0);
    assert.equal(effect.currentTime, 0);
  }
  await f.advance(210); await f.frame();
  for (const effect of [exit, entry]) assert.equal(effect.currentTime, 32);
  for (let i = 0; i < 14; i++) await f.frame();
  assert.equal(exit.effect, null);
  assert.equal(entry.effect, null);
  clean(f);
});
await test("cloned-exit-and-incoming-card-start-on-the-same-paint", async () => {
  const f = setup();
  assert.equal(f.c.animateTopSwipeExit("pass"), true);
  f.c.animateTopSwipeEntry(f.c.currentRecommendation);
  const entry = f.c.swipeVisualMotions.get(f.card);
  assert.equal(entry.playState, "paused");
  await f.frame();
  for (const effect of f.animations) {
    assert.equal(effect.plays, 1);
    assert.equal(effect.currentTime, 0);
  }
  f.c.clearSwipeVisuals();
  await flush();
  clean(f);
});
await test("incoming-card-keeps-running-if-next-frame-is-late", async () => {
  const f = setup();
  f.c.animateTopSwipeEntry(f.c.currentRecommendation);
  const [entry] = f.animations;
  assert.equal(entry.playState, "running");
  assert.equal(entry.pauses, 0);
  entry.currentTime = 70;
  await f.advance(70);
  await f.frame();
  assert.equal(entry.currentTime, 70, "A late callback must not rewind the new cover");
  entry.resolveNative();
  await flush();
  assert.equal(f.c.swipeVisualMotions.has(f.card), false);
  clean(f);
});
await test("ios-exit-does-not-skip-frames-when-audio-blocks-the-clock", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true });
  f.card.classList.add("is-positioned-swipe");
  f.card.style.setProperty("--swipe-x", "-125px");
  f.card.offsetLeft = -125;
  f.c.animateTopSwipeExit("pass");
  const [exit, reaction] = f.animations;
  assert.ok(exit.effect.timing.duration <= 190 && reaction.effect.timing.duration <= 250);
  assert.equal(f.host.children[2].style.left, "183px");
  const done = observe(f.c.swipeMotionFinished(exit));
  await f.advance(250); await f.frame();
  assert.equal(exit.currentTime, 0);
  await f.advance(150); await f.frame();
  assert.equal(exit.currentTime, 32);
  assert.equal(exit.plays, 0);
  assert.equal(done.settled, false);
  for (let i = 0; i < 16; i++) await f.frame();
  assert.equal(done.settled, true);
  assert.equal(exit.effect, null);
  reaction.resolveNative(); await flush(); clean(f);
});
await test("native-rejection-settles-owned-promise", async () => {
  const f = setup(), a = f.c.animateSwipeAfterPaint(f.card, [], {}), done = observe(f.c.swipeMotionFinished(a));
  a.rejectNative(); await flush(); assert.equal(done.settled, true); assert.equal(a.effect, null); clean(f);
});
await test("timer-before-a-delayed-first-paint-preserves-the-outgoing-sleeve", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true });
  const a = f.c.animateSwipeAfterPaint(f.card, [], { duration: 138 });
  const done = observe(f.c.swipeMotionFinished(a));
  await f.advance(499);
  assert.equal(a.plays, 0);
  assert.equal(a.currentTime, 0);
  await f.frame();
  assert.equal(a.currentTime, 32);
  assert.equal(done.settled, false);
  for (let i = 0; i < 8; i++) await f.frame();
  assert.equal(done.settled, true);
  clean(f);
});
await test("blocked-rAF-fallback64-watchdog900-independent-of-native", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true }), a = f.c.animateSwipeAfterPaint(f.card, [], {}), done = observe(f.c.swipeMotionFinished(a));
  await f.advance(63); assert.equal(a.plays, 0); await f.advance(1); assert.equal(a.plays, 1);
  assert.equal(f.frames.size, 0); await f.advance(835); assert.equal(done.settled, false); await f.advance(1);
  assert.equal(done.settled, true); assert.equal(a.nativeSettled(), false); assert.equal(a.effect, null); clean(f);
  return { fallbackStartMs: 64, ownedCompletionMs: f.now(), nativeStillPending: true };
});
await test("tab-hidden-between-frames-cannot-strand-or-restart", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true }), a = f.c.animateSwipeAfterPaint(f.card, [], {}), done = observe(f.c.swipeMotionFinished(a));
  await f.frame(); f.c.document.visibilityState = "hidden"; await f.advance(1000);
  assert.equal(done.settled, true); assert.equal(a.effect, null); const plays = a.plays;
  f.c.document.visibilityState = "visible"; await f.frame(); assert.equal(a.plays, plays); clean(f);
});
await test("initially-hidden-settles-without-scheduling", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true }); f.c.document.visibilityState = "hidden";
  const a = f.c.animateSwipeAfterPaint(f.card, [], {}), done = observe(f.c.swipeMotionFinished(a)); await flush();
  assert.equal(done.settled, true); assert.equal(a.effect, null); assert.equal(a.plays, 0); clean(f);
});
await test("without-rAF-running-effect-still-bounded", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true }); f.c.window.requestAnimationFrame = undefined;
  const a = f.c.animateSwipeAfterPaint(f.card, [], {}), done = observe(f.c.swipeMotionFinished(a));
  assert.equal(a.pauses, 0); await f.advance(900); assert.equal(done.settled, true); assert.equal(a.effect, null); clean(f);
});
for (const fault of ["pauseThrows", "playThrows"]) await test(`${fault}-still-settles-and-cleans`, async () => {
  const f = setup(source, helpers, { [fault]: true, nativeNeverSettles: true }), a = f.c.animateSwipeAfterPaint(f.card, [], {}), done = observe(f.c.swipeMotionFinished(a));
  await f.advance(64); assert.equal(done.settled, true); assert.equal(a.effect, null); clean(f);
});
await test("throwing-cancel-never-settling-native-explicit-finish-is-idempotent", async () => {
  const f = setup(source, helpers, { cancelThrows: true, nativeNeverSettles: true }), a = f.c.animateSwipeAfterPaint(f.card, [], {}), done = observe(f.c.swipeMotionFinished(a));
  f.c.finishSwipeVisualMotion(a); f.c.finishSwipeVisualMotion(a); await flush();
  assert.equal(done.settled, true); assert.equal(a.cancels, 1); assert.equal(a.nativeSettled(), false); assert.equal(a.effect, null); clean(f);
});
await test("actual-ghost-reaction-entry-clean-despite-cancel-throw", async () => {
  const f = setup(source, helpers, { cancelThrows: true, nativeNeverSettles: true });
  f.c.animateTopSwipeEntry(f.c.currentRecommendation); assert.equal(f.c.animateTopSwipeExit("like"), true);
  assert.equal(f.c.swipeVisualGhosts.size, 2); assert.equal(f.host.children.length, 3);
  const done = observe(Promise.allSettled(f.c.swipeAnimationCompletions())); f.c.clearSwipeVisuals(); await flush();
  assert.equal(done.settled, true); assert.equal(f.c.swipeVisualGhosts.size, 0); assert.equal(f.c.swipeVisualMotions.get(f.card), undefined);
  assert.deepEqual(f.host.children, [f.card]); for (const a of f.animations) assert.equal(a.effect, null); clean(f);
});
await test("old-entry-completion-cannot-remove-new-entry", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true }); f.c.animateTopSwipeEntry(f.c.currentRecommendation);
  const first = f.c.swipeVisualMotions.get(f.card); f.c.animateTopSwipeEntry(f.c.currentRecommendation);
  const second = f.c.swipeVisualMotions.get(f.card); assert.notEqual(first, second); await flush();
  assert.equal(f.c.swipeVisualMotions.get(f.card), second); first.resolveNative(); await flush();
  assert.equal(f.c.swipeVisualMotions.get(f.card), second); f.c.clearSwipeVisuals(); await flush(); clean(f);
});
await test("old-ghost-deadline-cannot-reset-next-held-gesture", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true, cancelThrows: true });
  f.c.animateTopSwipeEntry(f.c.currentRecommendation); f.c.animateTopSwipeExit("pass");
  await f.advance(100); f.begin(); f.move(110); const state = f.c.swipeDragState; held(f, state);
  await f.advance(1000); held(f, state); assert.equal(f.c.swipeVisualGhosts.size, 0);
  assert.deepEqual(f.host.children, [f.card]); for (const a of f.animations) assert.equal(a.effect, null); clean(f);
});
await test("clear-visuals-preserves-current-direct-drag", async () => {
  const f = setup(source, helpers, { nativeNeverSettles: true }); f.c.animateTopSwipeExit("like"); f.begin(); f.move(110);
  const state = f.c.swipeDragState; f.setReduced(true); f.c.clearSwipeVisuals(); await flush(); held(f, state);
  assert.equal(f.c.swipeVisualGhosts.size, 0); clean(f);
});
await test("new-return-timer-protected-from-previous-expiry", async () => {
  const f = setup(); f.c.returnSwipeElementToCenter(f.card); await f.advance(200); f.c.returnSwipeElementToCenter(f.card);
  await f.advance(220); assert.equal(f.card.classList.contains("is-returning"), true);
  await f.advance(199); assert.equal(f.card.classList.contains("is-returning"), true);
  await f.advance(1); assert.equal(f.card.classList.contains("is-returning"), false); assert.equal(f.c.swipeReturnTimers.get(f.card), undefined); clean(f);
});
await test("new-pointer-clears-return-timer-without-old-reset", async () => {
  const f = setup(); f.c.returnSwipeElementToCenter(f.card); await f.advance(200); f.begin(); f.move(110);
  const state = f.c.swipeDragState; assert.equal(f.c.swipeReturnTimers.get(f.card), undefined); await f.advance(1000); held(f, state); clean(f);
});
await test("reset-position-clears-owned-return-timer", async () => {
  const f = setup(); f.c.returnSwipeElementToCenter(f.card); f.c.resetSwipeElementPosition(f.card);
  assert.equal(f.card.classList.contains("is-returning"), false); assert.equal(f.c.swipeReturnTimers.get(f.card), undefined);
  assert.equal(f.card.style.getPropertyValue("--swipe-x"), "0px"); clean(f);
});

receipt.status = receipt.failures.length ? "failed" : "passed";
receipt.harnessSha256 = sha(await readFile(fileURLToPath(import.meta.url)));
const out = process.env.SONIC_SWIPE_LIFECYCLE_REPORT || path.join(root, ".vercel/swipe-lifecycle-20261214", `${new Date().toISOString().replaceAll(":", "-")}.json`);
await mkdir(path.dirname(out), { recursive: true }); await writeFile(out, `${JSON.stringify(receipt, null, 2)}\n`);
console.log(JSON.stringify({ status: receipt.status, cases: receipt.cases.length, baselineCounterproofs: receipt.baselineCounterproofs.length,
  failures: receipt.failures, sourceSha256: receipt.sourceSha256, receipt: out, receiptSha256: sha(await readFile(out)) }, null, 2));
if (receipt.failures.length) process.exitCode = 1;
