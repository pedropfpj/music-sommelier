import assert from "node:assert/strict";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const [engine = "chromium"] = process.argv.slice(2);
assert.ok(["chromium", "webkit"].includes(engine));
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const bundle = /^(?:true|1)$/i.test(process.env.SONIC_SWIPE_BUNDLE || "");
assert.ok(!(bundle && process.env.SONIC_SWIPE_APP_SOURCE), "Bundle mode cannot also replace the served asset with source");
const appPath = bundle ? new URL("../app.min.js", import.meta.url) : process.env.SONIC_SWIPE_APP_SOURCE || new URL("../app.js", import.meta.url);
const app = await fs.readFile(appPath, "utf8");
const sha = value => crypto.createHash("sha256").update(value).digest("hex");
const preview = await startTestPreviewServer({ envName: "SONIC_SWIPE_ORIGIN" });
const browser = await pw[engine].launch();
const context = await browser.newContext({ ...pw.devices[engine === "webkit" ? "iPhone 13" : "Pixel 7"],
  viewport: { width: 393, height: 1100 }, locale: "pt-BR", reducedMotion: "no-preference", serviceWorkers: "block" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const report = { engine, mode: bundle ? "bundle" : "source", origin: preview.baseUrl, expectedAppHash: sha(app), testHash: sha(await fs.readFile(new URL(import.meta.url))),
  swipeCssHash: sha(await fs.readFile(new URL("../web-swipe.css", import.meta.url))),
  fixture: `${bundle ? "Unmodified served app.min.js; response hash must match the local canonical bundle." : "Source app.js served as app.min.js."} Actual catalog restore + actual feedback and selector; generated cover; all remote/provider/API requests blocked or empty. Real mouse pointer gestures + synthetic touch cancellation in mobile browser emulation. This is motion QA, not audio or hardware proof.`, geometry: [], votes: [], checks: [] };
const out = process.env.SONIC_SWIPE_MOTION_REPORT || new URL(`../.vercel/swipe-motion-20261209/${engine}-${bundle ? "bundle" : "source"}.json`, import.meta.url);
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#286c74"/></svg>';
await page.route("**/*", async route => {
  const url = new URL(route.request().url());
  if (url.origin !== preview.baseUrl) return route.abort();
  if (url.pathname === "/__motion_cover.svg") return route.fulfill({ contentType: "image/svg+xml", body: svg });
  if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
  if (!bundle && url.pathname === "/app.min.js") return route.fulfill({ contentType: "text/javascript", body: app });
  return route.continue();
});

async function present(index) {
  const key = await page.evaluate(({ index, cover }) => {
    stopPlaybackForFeedbackTransition("motion_fixture_selection");
    const votedKeys = new Set([...likedTrackHistory, ...dislikedTrackHistory].map(likedTrackKeyFromEntry));
    const pool = CURATED_FRIENDLY_OPENING_TRACKS.filter(track => isTrackEligibleForRecommendation(track) && !votedKeys.has(recommendationTrackKey(track)));
    const selected = pool[index % pool.length];
    if (!selected) throw new Error("No eligible real fixture recording");
    const track = { ...selected, coverArtUrl: cover, coverUrl: cover, imageUrl: "", artistImageUrl: "", artistImageSource: "" };
    setActiveAppTab("discover");
    styleEl.value = ""; contextEl.value = ""; energyEl.value = ""; bpmEl.value = ""; vocalsEl.value = "";
    restoreRecommendationSurfaceSnapshot({ track, prefs: prefsFromManualControls(), discovery: null }, { restartPreview: false });
    firstRecommendationCompleted = true;
    return recommendationTrackKey(track);
  }, { index, cover: `${preview.baseUrl}/__motion_cover.svg` });
  await page.waitForFunction(() => topSwipeImage.complete && topSwipeImage.naturalWidth > 0);
  await page.locator("#topSwipeCard").scrollIntoViewIfNeeded();
  await page.waitForTimeout(260);
  return key;
}
async function history() {
  return page.evaluate(() => ({ likes: likedTrackHistory.length, passes: dislikedTrackHistory.length, signals: userStats.swipeTrainingSignals }));
}
async function trace() {
  await page.evaluate(() => {
    window.motionTrace = [];
    window.motionTraceRunning = true;
    const start = performance.now();
    const read = el => {
      if (!el) return null;
      const rect = el.getBoundingClientRect(), style = getComputedStyle(el), matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, tx: matrix.m41, ty: matrix.m42, a: matrix.a, b: matrix.b, opacity: Number(style.opacity) };
    };
    const sample = () => {
      const ghost = document.querySelector(".web-swipe-exit-ghost");
      motionTrace.push({ ms: performance.now() - start, key: recommendationTrackKey(currentRecommendation), busy: swipeFeedbackBusy,
        ghost: read(ghost), card: read(topSwipeCard), hidden: topSwipeCard.classList.contains("is-swipe-awaiting"),
        likeDisabled: topSwipeLikeBtn.disabled, passDisabled: topSwipePassBtn.disabled,
        scrollWidth: document.documentElement.scrollWidth, width: document.documentElement.clientWidth });
      if (window.motionTraceRunning && performance.now() - start < 30000) requestAnimationFrame(sample);
    };
    sample();
  });
}
async function finishTrace() {
  return page.evaluate(() => { window.motionTraceRunning = false; return window.motionTrace; });
}
async function settle(key) {
  await page.waitForFunction(key => !swipeFeedbackBusy && recommendationTrackKey(currentRecommendation) !== key, key, { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector(".web-swipe-exit-ghost,.web-swipe-reaction") && topSwipeCard.getAnimations().length === 0,
    undefined, { timeout: 3000 });
  await page.waitForTimeout(60);
  assert.equal(await page.locator(".web-swipe-exit-ghost, .web-swipe-reaction").count(), 0);
  assert.equal(await page.evaluate(() => topSwipeCard.classList.contains("is-swipe-awaiting")), false);
  assert.equal(await page.locator("#topSwipeLikeBtn").isEnabled(), true);
  assert.equal(await page.locator("#topSwipePassBtn").isEnabled(), true);
}
async function vote(kind, index, { reduced = false, fault = false, doubleTap = false } = {}) {
  const key = await present(index), before = await history();
  await trace();
  let drag = null;
  if (fault) await page.evaluate(() => {
    window.motionOriginalAnimate = Element.prototype.animate;
    Element.prototype.animate = function(...args) {
      if (this.id === "topSwipeCard" || this.classList.contains("web-swipe-exit-ghost") || this.classList.contains("web-swipe-reaction")) {
        throw new DOMException("QA decorative WAAPI fault", "InvalidStateError");
      }
      return window.motionOriginalAnimate.apply(this, args);
    };
  });
  if (kind === "drag") {
    const box = await page.locator("#topSwipeCard").boundingBox();
    const x = box.x + box.width * .62, y = box.y + Math.min(box.height / 2, 140);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - 110, y + 3, { steps: 8 });
    drag = await page.locator("#topSwipeCard").evaluate(el => {
      const style = getComputedStyle(el), matrix = new DOMMatrixReadOnly(style.transform);
      return { tx: matrix.m41, rotation: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI, locked: swipeDragState?.locked, pointerType: swipeDragState?.pointerType };
    });
    assert.equal(drag.locked, true, "Real pointer movement must lock the horizontal gesture");
    assert.ok(drag.tx < -80, `Real drag must displace the card: ${JSON.stringify(drag)}`);
    await page.mouse.up();
  } else {
    const button = page.locator(kind === "like" ? "#topSwipeLikeBtn" : "#topSwipePassBtn");
    if (doubleTap) await button.dblclick({ delay: 0 });
    else await button.click();
  }
  await settle(key);
  if (fault) await page.evaluate(() => { Element.prototype.animate = window.motionOriginalAnimate; delete window.motionOriginalAnimate; });
  const frames = await finishTrace(), after = await history();
  const decision = kind === "like" ? "likes" : "passes";
  const matchingEntries = await page.evaluate(({ key, decision }) => (decision === "likes" ? likedTrackHistory : dislikedTrackHistory).filter(row => likedTrackKeyFromEntry(row) === key).length, { key, decision });
  assert.equal(matchingEntries, 1, "The displayed recording must receive exactly one feedback entry");
  if (doubleTap) {
    // A second physical click may arrive after the next recording is already
    // rendered and unlocked. It can vote once on that different recording.
    assert.ok(after[decision] >= before[decision] + 1 && after[decision] <= before[decision] + 2);
    const keys = await page.evaluate(decision => (decision === "likes" ? likedTrackHistory : dislikedTrackHistory).map(likedTrackKeyFromEntry), decision);
    assert.equal(new Set(keys).size, keys.length, "Rapid clicks cannot duplicate recording feedback");
  } else assert.equal(after[decision], before[decision] + 1, "One gesture/button must persist exactly one feedback entry");
  const ghosts = frames.filter(frame => frame.ghost);
  const entries = frames.filter(frame => frame.key !== key && !frame.hidden && frame.card.opacity > .35 && frame.card.opacity < .99);
  if (!reduced && !fault) {
    assert.ok(ghosts.length >= 2, "Exit must be rendered on multiple animation frames");
    const translations = ghosts.map(frame => frame.ghost.tx);
    assert.ok(Math.max(...translations) - Math.min(...translations) > 18, "Ghost must actually travel, not only exist");
    assert.ok(ghosts.some(frame => frame.ghost.opacity > .1 && frame.ghost.opacity < .99), "Exit must visibly fade");
    assert.ok(entries.length, "Next actual card must visibly enter");
  } else assert.equal(ghosts.length, 0, "Reduced motion/failing decoration must not leave a visible ghost");
  const last = frames.at(-1);
  assert.ok(Math.abs(last.card.tx) < .1 && Math.abs(last.card.ty) < .1 && last.card.opacity === 1, "Next card must settle at its center");
  assert.ok(frames.every(frame => frame.scrollWidth <= frame.width), "Animation must not create horizontal document overflow");
  report.votes.push({ kind, reduced, fault, doubleTap, key, before, after, drag, frames, ghostFrames: ghosts.length, entryFrames: entries.length });
}

try {
  const assetResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/app.min.js");
  await page.goto(`${preview.baseUrl}/?qa=1&lang=pt&recommendation=0`, { waitUntil: "domcontentloaded" });
  const response = await assetResponse;
  const servedApp = await response.body();
  report.appHash = sha(servedApp);
  report.appAsset = { url: response.url(), status: response.status(), bytes: servedApp.length, sha256: report.appHash };
  assert.equal(response.status(), 200, "The app asset must be served successfully");
  assert.equal(report.appHash, report.expectedAppHash, "The actual executed app bytes must match the selected local source/canonical bundle");
  await page.waitForFunction(() => typeof completeSwipeFeedback === "function");
  for (const selector of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  await page.locator("html.sonic-web-refresh").waitFor();
  await page.evaluate(() => {
    window.swipeMotionEvents = [];
    for (const name of ["animateTopSwipeExit", "animateTopSwipeEntry", "clearSwipeVisualGhosts", "resetSwipeCardPosition", "updateSwipeFeedbackCard", "advanceAfterSwipeFeedback", "tryInstantSwipeRecommendation"]) {
      const original = window[name];
      if (typeof original !== "function") continue;
      window[name] = function(...args) {
        const start = performance.now();
        const event = { name, start, busy: swipeFeedbackBusy, key: recommendationTrackKey(currentRecommendation), ghosts: document.querySelectorAll(".web-swipe-exit-ghost").length,
          stack: name === "clearSwipeVisualGhosts" ? new Error().stack : undefined };
        window.swipeMotionEvents.push(event);
        try { return original.apply(this, args); }
        finally { event.syncMs = performance.now() - start; }
      };
    }
  });
  report.build = await page.evaluate(() => SONIC_APP_BUILD_ID);
  for (const width of [393, 1440]) {
    await page.setViewportSize({ width, height: 1100 });
    await present(width === 393 ? 0 : 1);
    const geometry = await page.evaluate(() => {
      const bounds = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
      const before = { card: bounds(topSwipeCard), art: bounds(topSwipeCard.querySelector(".swipe-hero-art")), copy: bounds(topSwipeCard.querySelector(".swipe-hero-copy")) };
      const start = performance.now(); animateTopSwipeExit("like");
      const elapsedMs = performance.now() - start, ghost = document.querySelector(".web-swipe-exit-ghost");
      const after = { card: bounds(ghost), art: bounds(ghost.querySelector(".swipe-hero-art")), copy: bounds(ghost.querySelector(".swipe-hero-copy")) };
      const result = { before, after, elapsedMs, inert: ghost.inert, media: ghost.querySelectorAll("audio,video,iframe").length, duplicateIds: ghost.querySelectorAll("[id]").length };
      clearSwipeVisualGhosts(); return result;
    });
    report.geometry.push({ width, ...geometry });
    assert.equal(geometry.inert, true); assert.equal(geometry.media, 0); assert.equal(geometry.duplicateIds, 0);
    for (const node of ["card", "art", "copy"]) for (const key of ["x", "y", "width", "height"]) {
      assert.ok(Math.abs(geometry.before[node][key] - geometry.after[node][key]) < 2, `${width}px ${node}.${key}: ghost must preserve the actual card geometry (${geometry.before[node][key]} vs ${geometry.after[node][key]})`);
    }
  }
  report.checks.push("Mobile/desktop decorative clone preserves the real card, artwork and text geometry without media, IDs or interactions");
  await page.setViewportSize({ width: 393, height: 1100 });
  await vote("like", 2);
  await vote("pass", 3);
  await vote("drag", 4);
  await vote("like", 5, { doubleTap: true });
  report.checks.push("Actual button like/pass and real pointer drag animate exit + next card entry and release feedback controls");
  report.checks.push("Rapid double tap votes at most once per displayed recording and releases controls; a second vote after replacement is reported separately");

  await present(5);
  const beforeCancel = await history();
  const cancelKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
  const cancelBox = await page.locator("#topSwipeCard").boundingBox();
  const cancelX = cancelBox.x + cancelBox.width / 2, cancelY = cancelBox.y + 120;
  await page.mouse.move(cancelX, cancelY); await page.mouse.down();
  await page.mouse.move(cancelX + 3, cancelY + 80, { steps: 8 }); await page.mouse.up();
  assert.equal(await page.evaluate(() => swipeDragState), null);
  assert.equal(await page.evaluate(() => recommendationTrackKey(currentRecommendation)), cancelKey);
  assert.deepEqual(await history(), beforeCancel);
  report.checks.push("Real vertical pointer movement cancels horizontal voting and preserves the displayed recording");
  await page.locator("#topSwipeCard").dispatchEvent("pointerdown", { pointerId: 701, pointerType: "touch", isPrimary: true, clientX: 90, clientY: 260, button: 0, buttons: 1 });
  await page.locator("#topSwipeCard").dispatchEvent("pointermove", { pointerId: 701, pointerType: "touch", isPrimary: true, clientX: 145, clientY: 263, buttons: 1 });
  assert.ok(await page.locator("#topSwipeCard").evaluate(el => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 > 40));
  await page.locator("#topSwipeCard").dispatchEvent("pointercancel", { pointerId: 701, pointerType: "touch", isPrimary: true });
  await page.waitForTimeout(450);
  assert.deepEqual(await history(), beforeCancel);
  assert.equal(await page.evaluate(() => swipeDragState), null);
  assert.ok(await page.locator("#topSwipeCard").evaluate(el => Math.abs(new DOMMatrixReadOnly(getComputedStyle(el).transform).m41) < .1));
  report.checks.push("Touch pointercancel returns the moved card to center without feedback");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await vote("pass", 6, { reduced: true });
  report.checks.push("Reduced-motion button fallback commits feedback, has no decorative animation and unlocks");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await vote("like", 7, { fault: true });
  report.checks.push("Decorative WAAPI throw cannot trap real feedback or the next card");
  assert.deepEqual(errors, []);
  report.passed = true;
} catch (error) {
  report.passed = false; report.error = error.stack;
  report.failureState = await page.evaluate(() => ({ busy: swipeFeedbackBusy, key: recommendationTrackKey(currentRecommendation), likes: likedTrackHistory.length, passes: dislikedTrackHistory.length,
    animations: [...document.querySelectorAll(".web-swipe-exit-ghost,.web-swipe-reaction")].map(el => ({ className: el.className, animations: el.getAnimations().map(a => ({ time: a.currentTime, state: a.playState, rate: a.playbackRate })) })),
    frames: window.motionTrace })).catch(() => null);
  throw error;
} finally {
  report.pageErrors = errors;
  report.passiveEvents = await page.evaluate(() => window.swipeMotionEvents).catch(() => null);
  await fs.mkdir(new URL("../.vercel/swipe-motion-20261209/", import.meta.url), { recursive: true });
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  await context.close(); await browser.close(); await preview.stop();
  console.log(JSON.stringify({ engine, passed: report.passed, error: report.error, report: String(out), geometry: report.geometry.map(({ width, elapsedMs }) => ({ width, elapsedMs })), votes: report.votes.map(({ kind, reduced, fault, ghostFrames, entryFrames }) => ({ kind, reduced, fault, ghostFrames, entryFrames })) }));
}
