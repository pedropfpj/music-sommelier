import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Run the real begin/move/release, feedback, counters and Library mutations.
// Selection and decorative/I/O boundaries are controlled; this is not a
// browser, native-touch, animation-performance or actual-audio acceptance.
const source = await readFile(process.env.SONIC_SWIPE_GESTURE_APP_PATH || new URL("../app.js", import.meta.url), "utf8");
const noop = () => {};
const original = { artist: "Frankie Knuckles", song: "The Whistle Song", style: "house", energy: "high", bpmExact: 124 };
const replacement = { artist: "Kerri Chandler", song: "Atmosphere", style: "house", energy: "low", bpmExact: 124 };

function setup(pointerType = "touch") {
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
  c.activeTab = "discover"; c.currentActiveAppTabName = () => c.activeTab;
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
  const start = { type: "pointerdown", pointerId: 7, pointerType, isPrimary: true, button: 0, clientX: 200, clientY: 300 };
  function begin(at = 0) { now = at; c.beginSwipePointer(start, element); }
  function move(dx, at, dy = 0) {
    now = at;
    c.handleSwipePointerMove({ ...start, type: "pointermove", clientX: 200 + dx, clientY: 300 + dy, buttons: 1, cancelable: true, preventDefault: noop });
    assert.equal(c.likedTrackHistory.length + c.dislikedTrackHistory.length, 0, "A held/reversed gesture never votes before release");
    assert.equal(c.selectionCalls, 0, "A distance threshold must not select during pointermove");
  }
  async function release(dx, at, dy = 0) {
    now = at;
    c.finishSwipePointer({ ...start, type: "pointerup", clientX: 200 + dx, clientY: 300 + dy, buttons: 0 });
    await new Promise(resolve => setImmediate(resolve));
  }
  return { c, element, values, start, setNow: at => { now = at; }, begin, move, release, captured: () => captured };
}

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


const specs = [
  { name: "coalesced-right-release", moves: [], release: [125,30,40], expected: "like" },
  { name: "coalesced-left-release", moves: [], release: [-125,20,40], expected: "pass" },
  { name: "coalesced-short-release-does-not-flick", moves: [], release: [55,5,40], expected: "cancel" },
  { name: "coalesced-vertical-release", moves: [], release: [115,155,50], expected: "cancel" },
  { name: "oblique-first-move-then-horizontal", moves: [[6,11,20],[115,25,180]], release: [115,25,200], expected: "like" },
  { name: "locked-horizontal-curves-through-center", moves: [[100,4,40],[10,26,150],[110,29,240]], release: [110,29,260], expected: "like" },
  { name: "one-pixel-jitter-keeps-short-flick", moves: [[55,1,20],[54,2,30],[60,2,60]], release: [60,2,80], expected: "like" },
  { name: "cumulative-retreat-over-slop-cancels", moves: [[60,0,20],[57,0,30],[54,0,40],[50,0,50],[46,0,60]], release: [46,0,80], expected: "cancel" },
  { name: "long-hold-then-short-fast-flick", moves: [[50,1,1260]], release: [50,1,1280], expected: "like" },
  { name: "stopped-short-drag-is-not-a-late-flick", moves: [[60,1,40]], release: [60,1,1000], expected: "cancel" },
  { name: "intentional-140-to80-retract-cancels", moves: [[140,1,20],[80,2,60]], release: [80,2,80], expected: "cancel" },
  { name: "intentional-140-to0-retract-cancels", moves: [[140,1,20],[0,2,60]], release: [0,2,80], expected: "cancel" },
  { name: "opposite-final-distance-still-passes", moves: [[140,2,20],[-120,18,80]], release: [-120,18,100], expected: "pass" },
  { name: "genuine-vertical-scroll-cancels-before-lock", moves: [[5,40,20],[115,42,160]], release: [115,42,180], expected: "cancel" },
  { name: "ready-badge-requires-full-release-distance", moves: [[85,0,20],[84,0,40],[86,0,1000]], release: [86,0,1200], expected: "cancel", ready: false }
];
const results = [];
async function check(name, fn) {
  try { await fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.message }); }
}
for (const sign of [1, -1]) {
  await check("release-follows-final-coalesced-position-" + sign, async () => {
    const f = setup();
    let release;
    f.c.glidePlayingSwipe = (_, direction, gesture) => {
      release = { x: f.values.get("--swipe-x"), dx: gesture.dx, velocity: gesture.releaseVelocity };
      return null;
    };
    f.begin();
    f.move(sign * 60, 40);
    await f.release(sign * 125, 70);
    verifyResult(f, sign > 0 ? "like" : "pass");
    assert.equal(release.x, sign * 125 + "px");
    assert.equal(release.dx, sign * 125);
    assert.ok(release.velocity > 1);
  });
}
await check("early-web-response-saturated-movement-and-reversal", async () => {
  const f = setup();
  f.c.isWebVisualRefreshEnabled = () => true;
  f.begin();
  f.move(5, 16);
  assert.equal(f.c.swipeDragState.locked, false);
  f.move(7, 32);
  assert.equal(f.values.get("--swipe-x"), "7px");
  f.move(98, 200);
  assert.equal(f.values.get("--swipe-like-opacity"), "1");
  const writes = [];
  const set = f.element.style.setProperty;
  f.element.style.setProperty = (key, value) => { writes.push(key); set(key, value); };
  f.move(132, 240, 9);
  assert.deepEqual(writes, ["--swipe-x", "--swipe-y"]);
  f.move(-101, 510);
  assert.equal(f.values.get("--swipe-like-opacity"), "0");
  assert.equal(f.values.get("--swipe-pass-opacity"), "1");
  f.move(0, 670);
  assert.equal(f.values.get("--swipe-pass-opacity"), "0");
  await f.release(0, 750);
  verifyResult(f, "cancel");
});
await check("ios-position-follows-touch-through-reversal-and-return", async () => {
  const f = setup();
  f.c.isWebVisualRefreshEnabled = () => true;
  f.c.window.CSS = { supports: (key, value) => key === "-webkit-touch-callout" && value === "none" };
  let finishReturn;
  f.c.window.setTimeout = fn => { finishReturn = fn; return 1; };
  f.begin();
  for (const [dx, at] of [[112, 300], [0, 450], [-110, 700], [-22, 900]]) {
    f.move(dx, at);
    assert.ok(f.element.classList.contains("is-positioned-swipe"));
    assert.equal(f.values.get("--swipe-x"), dx + "px");
  }
  await f.release(-22, 1000);
  verifyResult(f, "cancel");
  assert.ok(f.element.classList.contains("is-positioned-swipe"));
  finishReturn();
  assert.ok(!f.element.classList.contains("is-positioned-swipe"));
  f.start.pointerType = "mouse";
  f.begin(1600);
  assert.ok(!f.element.classList.contains("is-positioned-swipe"));
  await f.release(0, 1700);
  verifyResult(f, "cancel");
});
for (const spec of specs) await check(spec.name, async () => {
  const f = setup(); f.begin();
  for (const [dx,dy,at] of spec.moves) f.move(dx,at,dy);
  if (typeof spec.ready === "boolean") assert.equal(f.element.classList.contains("is-ready"), spec.ready);
  await f.release(spec.release[0],spec.release[2],spec.release[1]);
  verifyResult(f,spec.expected);
});
for (const interruption of ["pointercancel","capture-lost","second-pointer","stale-profile","stale-recording","tab-change"]) await check(interruption+"-never-votes",async()=>{
 const f=setup();f.begin();f.move(120,40,2);
 if(interruption==="pointercancel")f.c.finishSwipePointer({...f.start,type:"pointercancel",clientX:320,clientY:302},true);
 if(interruption==="capture-lost")f.c.finishSwipePointer({...f.start,type:"lostpointercapture",target:f.element,clientX:320,clientY:302},true);
 if(interruption==="second-pointer")f.c.beginSwipePointer({...f.start,pointerId:8,isPrimary:false},f.element);
 const initial=f.c.currentRecommendation;
 if(interruption==="stale-profile")f.c.recommendationSessionGeneration+=1;
 if(interruption==="stale-recording")f.c.currentRecommendation={...replacement};
 if(interruption==="tab-change")f.c.activeTab="library";
 await f.release(140,80,2);
 assert.equal(f.c.likedTrackHistory.length+f.c.dislikedTrackHistory.length,0);
 assert.equal(f.c.selectionCalls,0);assert.equal(f.c.consumeCount,0);assert.equal(f.c.swipeDragState,null);assert.equal(f.captured(),false);
 if(interruption!=="stale-recording")assert.equal(f.c.currentRecommendation,initial);
 assert.equal(f.values.get("--swipe-x"),"0px");
});
await check("foreign-pointer-does-not-steal-current-owner",async()=>{
 const f=setup();f.begin();f.move(120,40,2);const state=f.c.swipeDragState;
 f.c.handleSwipePointerMove({...f.start,pointerId:8,type:"pointermove",clientX:500,clientY:302,buttons:1});
 f.c.finishSwipePointer({...f.start,pointerId:8,type:"pointerup",clientX:500,clientY:302});
 assert.equal(f.c.swipeDragState,state);assert.equal(f.c.selectionCalls,0);
 await f.release(120,80,2);verifyResult(f,"like");
});
await check("mouse-edge-leap-uses-single-window-route-and-down-capture",async()=>{
 const f=setup("mouse");const handlers=[];f.c.window.addEventListener=(name,handler)=>{if(name==="pointermove")handlers.push(handler)};
 const marker='bind(window, "pointermove",';const start=source.indexOf(marker);assert.ok(start>=0,"Actual global pointermove route must exist");
 assert.equal(source.indexOf(marker,start+marker.length),-1,"A single move route avoids duplicate input samples");
 assert.equal(/bind\((?:topSwipeCard|swipeTrackCard|primaryTrackCard),\s*"pointermove"/.test(source),false,"Card moves must use that one bubbling global route");
 const end=source.indexOf('\n});',start);assert.ok(end>start);vm.runInContext(source.slice(start,end+4),f.c);
 f.begin();assert.equal(f.captured(),true,"Capture on DOWN must retain an edge-leaping pointer before the first move");assert.equal(handlers.length,1);
 f.setNow(40);await handlers[0]({...f.start,type:"pointermove",clientX:360,clientY:302,buttons:1,cancelable:true,preventDefault:noop,target:{}});
 assert.equal(f.c.swipeDragState.locked,true);assert.equal(f.values.get("--swipe-x"),"160px");assert.equal(f.c.selectionCalls,0);
 await f.release(160,80,2);verifyResult(f,"like");
});
// Exercise the actual capture-phase listeners with a mouse, including a
// release retargeted to a different element and a missing pointerup.
function desktopFixture({ zeroButtons = false } = {}) {
  const f = setup("mouse");
  const { c, element, start } = f;
  if (zeroButtons) start.buttons = 0;
  element.offsetWidth = 800; // The web layout includes a second text column.
  c.isWebVisualRefreshEnabled = () => true;
  Object.assign(c.window, {
    innerWidth: 1280, innerHeight: 900,
    matchMedia: query => ({ matches: query === "(pointer: fine)" })
  });
  const handlers = new Map(), timers = new Map();
  let serial = 0;
  c.window.setTimeout = fn => { timers.set(++serial, fn); return serial; };
  c.window.clearTimeout = id => timers.delete(id);
  c.window.addEventListener = (type, handler, capture) => {
    assert.equal(capture, true);
    assert.equal(handlers.has(type), false);
    handlers.set(type, handler);
  };
  const from = source.indexOf('window.addEventListener("pointerup", event => finishSwipePointer(');
  const to = source.indexOf("for (const card of [topSwipeCard,", from);
  assert.ok(from > 0 && to > from);
  vm.runInContext(source.slice(from, to), c);
  function send(type, dx, extra = {}) {
    const e = { ...start, type, clientX: start.clientX + dx, buttons: 0, target: {}, ...extra };
    if (type === "mouseup" || type === "mouseout") delete e.pointerId;
    handlers.get(type)(e);
  }
  f.begin();
  assert.equal(c.swipeDragState.pointerType, "mouse");
  return { ...f, send, expire: () => [...timers.values()].forEach(fn => fn()) };
}
for (const sign of [-1, 1]) {
  for (const destination of ["commit", "recenter", "reverse", "vertical", "cancel", "lost"]) {
    await check("desktop-captured-zero-buttons-" + sign + "-" + destination, async () => {
      const f = desktopFixture({ zeroButtons: true });
      const move = (dx, dy = 0) => f.c.handleSwipePointerMove({
        ...f.start, type: "pointermove", clientX: 200 + dx, clientY: 300 + dy, cancelable: true, preventDefault() {}
      });
      f.setNow(15);
      move(0);
      f.setNow(260);
      f.expire();
      if (destination === "vertical") move(2, 55);
      move(sign * 100);
      if (destination !== "vertical") {
        assert.ok(f.element.classList.contains("is-ready"), "Keep tracking an owned primary drag across the old 120 ms guard");
        assert.equal(f.c.selectionCalls, 0);
      }
      if (destination === "cancel") f.send("pointercancel", sign * 100);
      if (destination === "lost") {
        f.element.releasePointerCapture(7);
        f.c.finishSwipePointer({ ...f.start, type: "lostpointercapture", target: f.element }, true);
        move(sign * 140);
        f.expire();
      }
      const end = destination === "recenter" ? 0 : destination === "reverse" ? -sign * 105 : sign * 105;
      f.setNow(1250);
      move(end);
      f.send("pointerup", end);
      f.send("mouseup", end);
      await new Promise(resolve => setImmediate(resolve));
      verifyResult(f, ["commit", "reverse"].includes(destination) ? end > 0 ? "like" : "pass" : "cancel");
    });
  }
  await check("desktop-label-and-outside-release-" + sign, async () => {
    const f = desktopFixture();
    f.move(sign * 63, 250);
    assert.equal(f.element.classList.contains("is-ready"), false);
    f.move(sign * 64, 410);
    assert.equal(f.element.classList.contains("is-ready"), true);
    assert.equal(f.values.get(sign > 0 ? "--swipe-like-opacity" : "--swipe-pass-opacity"), "1");
    f.send("mouseout", sign * 64, { relatedTarget: {} });
    f.setNow(850);
    f.send("pointerup", sign * 78);
    f.send("mouseup", sign * 78);
    await new Promise(resolve => setImmediate(resolve));
    verifyResult(f, sign > 0 ? "like" : "pass");
  });
  await check("desktop-captured-release-past-edge-" + sign, async () => {
    const f = desktopFixture();
    f.move(sign * 105, 250);
    f.setNow(400);
    f.send("pointerup", sign * 1150, { target: f.element });
    f.send("mouseup", sign * 1150);
    await new Promise(resolve => setImmediate(resolve));
    verifyResult(f, sign > 0 ? "like" : "pass");
  });
  await check("desktop-missing-pointerup-" + sign, async () => {
    const f = desktopFixture();
    f.move(sign * 102, 240);
    f.c.finishSwipePointer({ ...f.start, type: "lostpointercapture", target: f.element, buttons: 0 }, true);
    f.c.handleSwipePointerMove({ ...f.start, type: "pointermove", clientX: 200 + sign * 105, buttons: 0 });
    assert.equal(f.c.selectionCalls, 0);
    f.setNow(500);
    f.send("mouseup", sign * 110);
    f.send("pointerup", sign * 110);
    await new Promise(resolve => setImmediate(resolve));
    verifyResult(f, sign > 0 ? "like" : "pass");
  });
}
for (const interruption of ["return", "pointercancel", "leave-window", "outside-window", "no-release"]) {
  await check("desktop-cancel-" + interruption, async () => {
    const f = desktopFixture();
    f.move(105, 250);
    f.setNow(400);
    if (interruption === "return") f.send("mouseup", 0);
    if (interruption === "pointercancel") f.send("pointercancel", 105);
    if (interruption === "leave-window") f.send("mouseout", 105, { relatedTarget: null });
    if (interruption === "outside-window") f.send("pointerup", -210);
    if (interruption === "no-release") {
      f.c.handleSwipePointerMove({ ...f.start, type: "pointermove", clientX: 305, buttons: 0 });
      f.expire();
    }
    f.send("mouseup", 105);
    await new Promise(resolve => setImmediate(resolve));
    verifyResult(f, "cancel");
  });
}
const report={kind:"natural-swipe-offline-regression",passed:results.every(item=>item.passed),sourceHash:createHash("sha256").update(source).digest("hex"),cases:results.length,results,
 scope:"Actual app begin/move/finish/feedback/Library and extracted global binding; controlled DOM, clock, selector and I/O. No real browser/capture retarget, native input or provider audio claim."};
if(process.env.SONIC_SWIPE_GESTURE_REPORT)await writeFile(process.env.SONIC_SWIPE_GESTURE_REPORT,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
