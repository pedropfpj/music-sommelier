import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// CDP generates trusted touch/PointerEvents, including implicit child capture.
// Selection and cover fixtures isolate gesture mechanics; this is not audio QA.
const source = await fs.readFile(process.env.SONIC_TOUCH_APP_SOURCE || new URL("../app.js", import.meta.url), "utf8");
const arg = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const output = path.resolve(repoRoot, arg("report") || process.env.SONIC_TOUCH_REPORT || ".vercel/touch-swipe-20261209/trusted-touch-regression.json");
const requestedOrigin = arg("origin") || process.env.SONIC_TOUCH_ORIGIN || "";
const useBundle = process.argv.includes("--bundle") || process.env.SONIC_TOUCH_BUNDLE === "1";
if (process.argv.includes("--help")) {
  console.log("node scripts/test-web-swipe-touch.mjs [--bundle] [--origin=https://sonicsearch.app --published-confirmed] [--report=.vercel/touch-swipe-20261209/run.json]\nDefault: local source route, real CDP touch, offline providers and explicit selection/cover fixtures. Hosted mode requires --bundle and --published-confirmed; this is gesture QA, not audio verification.");
  process.exit(0);
}
if (requestedOrigin) {
  const url = new URL(requestedOrigin);
  const local = ["127.0.0.1", "localhost"].includes(url.hostname);
  assert.ok(local || (url.protocol === "https:" && (url.hostname === "sonicsearch.app" || url.hostname === "www.sonicsearch.app" || /^music-sommelier1-[a-z0-9-]+-cbklabs\.vercel\.app$/.test(url.hostname))));
  if (!local) assert.ok(useBundle && process.argv.includes("--published-confirmed"), "Hosted checks require explicit confirmation and the actual published bundle");
}
const digest = value => createHash("sha256").update(value).digest("hex");
const expectedBundleHash = digest(await fs.readFile(new URL("../app.min.js", import.meta.url)));
await fs.mkdir(path.dirname(output), { recursive: true });
await fs.writeFile(output, "", { flag: "wx" });
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const preview = requestedOrigin ? { baseUrl: new URL(requestedOrigin).origin, stop: async () => {} } : await startTestPreviewServer();
const browser = await pw.chromium.launch();
const context = await browser.newContext({ ...pw.devices["Pixel 7"], viewport: { width: 393, height: 852 }, serviceWorkers: "block" });
const page = await context.newPage();
const report = { kind: "trusted-touch-capture-regression", engine: "chromium", input: "CDP Input.dispatchTouchEvent", origin: preview.baseUrl, sourceSha256: digest(source), expectedBundleHash, sourceOverride: !useBundle,
  fixture: "Actual served catalog and feedback; selection snapshot without preview restart; generated SVG cover; providers/API offline. No audio availability claim.", cases: [], errors: [], appAssets: [] };
page.on("pageerror", error => report.errors.push({ message: error.message, stack: error.stack }));
page.on("response", async response => {
  if (new URL(response.url()).origin === preview.baseUrl && new URL(response.url()).pathname === "/app.min.js") {
    try {
      const actual = digest(await response.body());
      report.appAssets.push({ url: response.url(), status: response.status(), hash: actual, matchesExpected: actual === (useBundle ? expectedBundleHash : digest(source)) });
    } catch (error) { report.appAssets.push({ url: response.url(), status: response.status(), matchesExpected: false, error: error.message }); }
  }
});
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.origin !== preview.baseUrl || url.pathname.startsWith("/api/")) return route.abort();
  if (url.pathname === "/__touch_cover.svg") return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#304650"/></svg>' });
  if (!useBundle && url.pathname === "/app.min.js") return route.fulfill({ contentType: "text/javascript", body: source });
  return route.continue();
});
try {
  await page.goto(preview.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof finishSwipePointer === "function");
  for (let step = 0; step < 15; step += 1) {
    if (await page.locator("#appContent:not(.hidden) #topSwipeSurpriseBtn").isVisible()) break;
    let clicked = false;
    for (const selector of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#startBtn", "#tasteCalibrationSkipBtn"]) {
      if (await page.locator(selector).isVisible()) { await page.locator(selector).click(); clicked = true; break; }
    }
    if (!clicked) await page.waitForTimeout(100);
  }
  await page.locator("#appContent:not(.hidden) #topSwipeSurpriseBtn").waitFor();
  await page.evaluate(() => {
    window.__touchCaptureEvents = [];
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "gotpointercapture", "lostpointercapture"]) {
      document.addEventListener(type, event => {
        const inside = Boolean(event.target?.closest?.("#topSwipeCard"));
        window.__touchCaptureEvents.push({ type, inside, at: performance.now(), trusted: event.isTrusted, pointerType: event.pointerType, pointerId: event.pointerId,
          target: event.target.tagName + "#" + event.target.id, cardCaptured: topSwipeCard.hasPointerCapture(event.pointerId),
          drag: swipeDragState ? { locked: swipeDragState.locked, id: swipeDragState.pointerId, dx: swipeDragState.dx } : null });
      }, { capture: true, passive: true });
    }
  });
  const cdp = await context.newCDPSession(page);
  const state = () => page.evaluate(() => ({ key: recommendationTrackKey(currentRecommendation), likes: likedTrackHistory.map(likedTrackKeyFromEntry), passes: dislikedTrackHistory.map(likedTrackKeyFromEntry),
    busy: swipeFeedbackBusy, drag: Boolean(swipeDragState), awaiting: topSwipeCard.classList.contains("is-swipe-awaiting"), ghosts: document.querySelectorAll(".web-swipe-exit-ghost,.web-swipe-reaction").length,
    likeDisabled: topSwipeLikeBtn.disabled, passDisabled: topSwipePassBtn.disabled, scrollY }));
  const cases = [
    { name: "cover-like", surface: "cover", dx: 135, commit: "like" },
    { name: "cover-pass", surface: "cover", dx: -135, commit: "pass" },
    { name: "title-like", surface: "title", dx: 135, commit: "like" },
    { name: "padding-like", surface: "padding", dx: 135, commit: "like" },
    { name: "cover-vertical", surface: "cover", dx: 3, dy: -95 },
    { name: "cover-short-return", surface: "cover", dx: 20 },
    { name: "cover-touch-cancel", surface: "cover", dx: 120, cancel: true },
    { name: "cover-multitouch", surface: "cover", dx: 35, multitouch: true },
    { name: "reduced-motion-cover-pass", surface: "cover", dx: -135, commit: "pass", reduced: true },
    { name: "page-vertical", surface: "page", dx: 0, dy: -120 }
  ];
  for (let index = 0; index < cases.length; index += 1) {
    const spec = cases[index];
    await page.emulateMedia({ reducedMotion: spec.reduced ? "reduce" : "no-preference" });
    await page.evaluate(({ index, cover }) => {
      stopPlaybackForFeedbackTransition("trusted_touch_fixture");
      const eligible = CURATED_FRIENDLY_OPENING_TRACKS.filter(isTrackEligibleForRecommendation);
      const track = { ...eligible[index % eligible.length], coverArtUrl: cover, coverUrl: cover, imageUrl: "", artistImageUrl: "", artistImageSource: "" };
      setActiveAppTab("discover"); styleEl.value = ""; contextEl.value = ""; energyEl.value = ""; bpmEl.value = ""; vocalsEl.value = "";
      restoreRecommendationSurfaceSnapshot({ track, prefs: prefsFromManualControls(), discovery: null }, { restartPreview: false }); firstRecommendationCompleted = true;
    }, { index, cover: preview.baseUrl + "/__touch_cover.svg" });
    await page.locator("#topSwipeImage").waitFor({ state: "visible" });
    await page.locator("#topSwipeTitle").scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    // Consent can mount after Guest entry; resolve it through the real CTA,
    // never by removing an overlay or dispatching a gesture through it.
    if (await page.locator("#privacyEssentialBtn").isVisible()) {
      await page.locator("#privacyEssentialBtn").click();
      await page.locator("#privacyEssentialBtn").waitFor({ state: "hidden" });
      await page.locator("#topSwipeTitle").scrollIntoViewIfNeeded();
    }
    const point = await page.evaluate(surface => {
      const card = topSwipeCard.getBoundingClientRect();
      // Chromium may redirect a touch in a narrow gutter to the sleeve. Start
      // well outside it and verify the actual trusted target on pointerdown.
      const targetEl = surface === "page" ? document.getElementById("discoveryFilterSummary")
        : surface === "title" ? topSwipeTitle : topSwipeImage;
      if (surface === "page") targetEl.scrollIntoView({ block: "center", behavior: "instant" });
      const target = targetEl.getBoundingClientRect();
      let x = target.x + target.width / 2, y = target.y + target.height / 2;
      if (surface === "padding") {
        let found = false;
        for (let py = Math.max(4, card.y + 3); py < Math.min(card.bottom - 3, innerHeight - 4) && !found; py += 4) {
          for (let px = card.x + 3; px < card.right - 3; px += 4) if (document.elementFromPoint(px, py) === topSwipeCard) { x = px; y = py; found = true; break; }
        }
        if (!found) throw new Error("No padding point hits the actual card");
      }
      const hit = document.elementFromPoint(x, y);
      return { x, y, target: hit?.tagName + "#" + hit?.id, inside: Boolean(hit?.closest("#topSwipeCard")), targetBounds: { x: target.x, y: target.y, width: target.width, height: target.height }, viewport: { width: innerWidth, height: innerHeight } };
    }, spec.surface);
    report.lastPlannedTouch = { name: spec.name, point };
    assert.equal(point.inside, spec.surface !== "page", `${spec.name}: intended touch surface must be hit`);
    if (spec.surface === "cover") assert.match(point.target, /^IMG#/);
    if (spec.surface === "padding") assert.equal(point.target, "ARTICLE#topSwipeCard");
    const before = await state(), start = await page.evaluate(() => window.__touchCaptureEvents.length);
    const touch = (x, y, id = 0) => ({ x, y, id, radiusX: 2, radiusY: 2, force: 1 });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch(point.x, point.y)] });
    const stepCount = spec.multitouch ? 2 : 9;
    for (let step = 1; step <= stepCount; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [touch(point.x + spec.dx * step / stepCount, point.y + (spec.dy || 3) * step / stepCount)] });
      await page.waitForTimeout(24);
    }
    const during = await page.evaluate(() => ({ drag: Boolean(swipeDragState), locked: swipeDragState?.locked, captured: swipeDragState ? topSwipeCard.hasPointerCapture(swipeDragState.pointerId) : false, transform: getComputedStyle(topSwipeCard).transform }));
    if (spec.multitouch) await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch(point.x + spec.dx, point.y + 3), touch(point.x + 65, point.y + 15, 1)] });
    await cdp.send("Input.dispatchTouchEvent", { type: spec.cancel ? "touchCancel" : "touchEnd", touchPoints: [] });
    if (spec.commit) await page.waitForFunction(key => recommendationTrackKey(currentRecommendation) !== key && !swipeFeedbackBusy, before.key, { timeout: 20000 });
    // Animation completion is frame-driven; a delayed rendering task can outlive a fixed timer.
    const cleanupStartedAt = performance.now();
    await page.waitForFunction(() => {
      if (document.querySelector(".web-swipe-exit-ghost, .web-swipe-reaction") || swipeDragState) return false;
      const style = getComputedStyle(topSwipeCard);
      const matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
      return Number(style.opacity) === 1 && Math.abs(matrix.m41) < 0.1 && Math.abs(matrix.m42) < 0.1;
    }, null, { timeout: 3000 });
    const cleanupWaitMs = Math.round(performance.now() - cleanupStartedAt);
    if (spec.surface === "page") {
      await page.waitForFunction(y => scrollY > y + 10, before.scrollY, { timeout: 2000 });
    }
    const after = await state(), events = await page.evaluate(start => window.__touchCaptureEvents.slice(start), start);
    report.cases.push({ ...spec, point, before, during, after, events, cleanupWaitMs });
    assert.ok(events.length && events.every(event => event.trusted && event.pointerType === "touch"), `${spec.name}: only trusted touch input counts`);
    assert.equal(events.find(event => event.type === "pointerdown")?.inside, point.inside, "Check the actual trusted start target");
    assert.equal(after.busy, false); assert.equal(after.drag, false); assert.equal(after.awaiting, false); assert.equal(after.ghosts, 0);
    assert.equal(after.likeDisabled, false); assert.equal(after.passDisabled, false);
    if (spec.commit) {
      assert.equal(during.locked, true, `${spec.name}: implicit-capture transfer must not cancel horizontal drag`);
      const voted = spec.commit === "like" ? after.likes : after.passes;
      assert.equal(voted.filter(key => key === before.key).length, 1, `${spec.name}: recording feedback exactly once`);
      assert.notEqual(after.key, before.key);
    } else {
      assert.deepEqual(after.likes, before.likes); assert.deepEqual(after.passes, before.passes); assert.equal(after.key, before.key);
      if (spec.name === "cover-vertical") {
        assert.equal(during.drag, false, "Vertical movement cancels the pending vote before release");
        assert.equal(after.scrollY, before.scrollY, "A touch on the cover stays with the sleeve");
      }
      if (spec.surface === "page") {
        assert.equal(during.drag, false);
        assert.ok(after.scrollY > before.scrollY + 10, "Outside the sleeve a trusted touch must scroll the actual page");
      }
    }
  }
  assert.deepEqual(report.errors, []);
  assert.ok(report.appAssets.length && report.appAssets.every(asset => asset.status === 200 && asset.matchesExpected), "Executed app bytes must match the intended source or bundle");
  report.passed = true;
  console.log(JSON.stringify({ passed: true, cases: report.cases.length, sourceSha256: report.sourceSha256, output: String(output) }));
} catch (error) { report.error = { message: error.message, stack: error.stack }; throw error; }
finally {
  await context.close(); await browser.close(); await preview.stop();
  await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n");
}
