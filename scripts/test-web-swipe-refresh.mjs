import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const [engine = "chromium"] = process.argv.slice(2);
assert.ok(["chromium", "webkit"].includes(engine));
const source = process.env.SONIC_SWIPE_APP_SOURCE;
const app = source ? await fs.readFile(source, "utf8") : null;
const preview = await startTestPreviewServer();
const browser = await pw[engine].launch();
const context = await browser.newContext({ ...pw.devices[engine === "webkit" ? "iPhone 13" : "Pixel 7"], locale: "pt-BR", reducedMotion: "no-preference", serviceWorkers: "block" });
const page = await context.newPage();
const requestedWidth = Number(process.env.SONIC_SWIPE_TEST_WIDTH || 0);
if (requestedWidth) await page.setViewportSize({ ...page.viewportSize(), width: requestedWidth });
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const pendingCovers = [];
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#319c91"/></svg>';
await page.route("**/*", async route => {
  const request = route.request(), url = new URL(request.url());
  if (url.pathname === "/__swipe_cover/slow.svg") {
    await new Promise(resolve => pendingCovers.push(resolve));
    return route.abort().catch(() => {});
  }
  if (url.pathname.startsWith("/__swipe_cover/")) return route.fulfill(url.pathname.includes("missing")
    ? { status: 404, body: "missing" } : { contentType: "image/svg+xml", body: svg });
  if (url.hostname === "is1-ssl.mzstatic.com") return route.fulfill(url.pathname.includes("600x600")
    ? { status: 404, body: "fixture high resolution unavailable" } : { contentType: "image/svg+xml", body: svg });
  if (url.origin !== preview.baseUrl) return route.abort();
  if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
  if (app && url.pathname === "/app.min.js") return route.fulfill({ contentType: "text/javascript", body: app });
  return route.continue();
});
const report = { engine, fixture: "real local catalog and feedback pipeline; generated cover fixtures; providers offline", checks: [] };

async function pointer(type, pointerId, x, y, extra = {}) {
  return page.evaluate(({ type, pointerId, x, y, extra }) => {
    const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType: "touch", isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: x, clientY: y, ...extra });
    topSwipeCard.dispatchEvent(event);
    return event.defaultPrevented;
  }, { type, pointerId, x, y, extra });
}
async function history() {
  return page.evaluate(() => ({ likes: likedTrackHistory.length, passes: dislikedTrackHistory.length, signals: userStats.swipeTrainingSignals }));
}
async function horizontalExtent() {
  return page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    inner: innerWidth,
    ghosts: document.querySelectorAll(".web-swipe-exit-ghost").length
  }));
}
async function present(index = 0, cover = "") {
  return page.evaluate(({ index, cover }) => {
    stopPlaybackForFeedbackTransition("swipe_fixture_selection");
    const eligible = CURATED_FRIENDLY_OPENING_TRACKS.filter(isTrackEligibleForRecommendation);
    const selected = eligible[index % eligible.length];
    const track = cover ? { ...selected, coverArtUrl: cover, coverUrl: cover, imageUrl: "", artistImageUrl: "", artistImageSource: "" } : selected;
    if (!isTrackEligibleForRecommendation(track)) throw new Error(`Fixture track is no longer eligible: ${track?.artist}`);
    setActiveAppTab("discover");
    styleEl.value = ""; contextEl.value = ""; energyEl.value = ""; bpmEl.value = ""; vocalsEl.value = "";
    restoreRecommendationSurfaceSnapshot({ track, prefs: prefsFromManualControls(), discovery: null }, { restartPreview: false });
    firstRecommendationCompleted = true;
    return recommendationTrackKey(track);
  }, { index, cover });
}

try {
  await page.goto(`${preview.baseUrl}/?qa=1&lang=pt&recommendation=0`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof completeSwipeFeedback === "function");
  for (const selector of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  await page.locator("html.sonic-web-refresh").waitFor();
  report.build = await page.evaluate(() => SONIC_APP_BUILD_ID);
  report.viewport = page.viewportSize();
  await present();
  await page.waitForTimeout(230);
  const original = await history();
  assert.equal(await page.locator("#topSwipeCard").evaluate(el => getComputedStyle(el).touchAction), "none",
    "The active web sleeve owns its gesture through release");

  if (report.viewport.width <= 760) {
    const actions = await page.evaluate(() => {
      const buttons = ["topSwipePassBtn", "previewPlayBtn", "topSwipeLikeBtn", "topSwipeSurpriseBtn", "discoverFiltersBtn"];
      return buttons.map(id => {
        const button = document.getElementById(id);
        const { x, y, width, height } = button.getBoundingClientRect();
        return { id, x, y, width, height, visible: button.contains(document.elementFromPoint(x + width / 2, y + height / 2)) };
      });
    });
    for (const [i, action] of actions.entries()) {
      assert.ok(action.visible && action.height >= 44, action.id + " must remain reachable above navigation");
      assert.ok(Math.abs(action.y - actions[i < 3 ? 0 : 3].y) < 1, action.id + " must stay on its transport or toolbar row");
      if (i && i !== 3) assert.ok(actions[i - 1].x + actions[i - 1].width <= action.x, action.id + " must not overlap");
    }
    assert.ok(actions[3].y + actions[3].height <= actions[0].y, "Skip is separate from the voting controls");
    report.checks.push("all five mobile actions remain reachable on the two Estúdio rows");
  }

  await pointer("pointerdown", 11, 90, 250);
  assert.equal(await page.evaluate(() => swipeDragState.locked), false);
  assert.equal(await pointer("pointermove", 11, 95, 340), false, "Vertical intent must not lock a horizontal swipe");
  await pointer("pointerup", 11, 95, 340);
  assert.equal(await page.evaluate(() => swipeDragState), null);
  assert.deepEqual(await history(), original);

  await pointer("pointerdown", 12, 70, 250);
  await pointer("pointermove", 12, 175, 255);
  assert.equal(await page.evaluate(() => swipeDragState.locked), true);
  assert.notEqual(await page.locator("#topSwipeCard").evaluate(el => getComputedStyle(el).transform), "none");
  await pointer("pointerup", 99, 190, 255);
  assert.equal(await page.evaluate(() => swipeDragState.pointerId), 12, "Another pointer cannot finish the primary gesture");
  await page.locator("#topSwipeCard").press("Escape");
  await pointer("pointerup", 12, 220, 255);
  assert.equal(await page.evaluate(() => swipeDragState), null);
  assert.deepEqual(await history(), original, "Escape must cancel the vote, not only reset its appearance");

  await pointer("pointerdown", 13, 80, 250);
  await pointer("pointermove", 13, 185, 252);
  await pointer("pointerdown", 14, 90, 255, { isPrimary: false });
  await pointer("pointerup", 13, 240, 255);
  assert.equal(await page.evaluate(() => swipeDragState), null);
  assert.deepEqual(await history(), original, "Multitouch cancels instead of replacing the active gesture");

  await pointer("pointerdown", 15, 80, 250);
  await pointer("pointermove", 15, 185, 252);
  await page.evaluate(() => topSwipeCard.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 15, bubbles: true })));
  await pointer("pointerup", 15, 240, 255);
  assert.deepEqual(await history(), original);

  await pointer("pointerdown", 16, 80, 250);
  await pointer("pointermove", 16, 185, 252);
  await present(1);
  await pointer("pointerup", 16, 240, 255);
  assert.deepEqual(await history(), original, "A stale gesture cannot vote on a newly selected recording");
  report.checks.push("vertical cancellation, wrong pointer, Escape, multitouch, lost capture and stale selection preserve feedback");

  const votedKey = await present(0);
  await page.waitForTimeout(230);
  const beforeDrag = await horizontalExtent();
  await pointer("pointerdown", 17, 60, 250);
  await pointer("pointermove", 17, 230, 252);
  const immediate = await page.evaluate(() => {
    topSwipeCard.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 17, isPrimary: true, pointerType: "touch", clientX: 230, clientY: 252 }));
    void completeSwipeFeedback("like", topSwipeCard);
    const ghost = document.querySelector(".web-swipe-exit-ghost");
    window.swipeGhostFrameSamples = [];
    const startedAt = performance.now();
    const sample = () => {
      const activeGhost = document.querySelector(".web-swipe-exit-ghost");
      window.swipeGhostFrameSamples.push({ elapsedMs: Math.round(performance.now() - startedAt), viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, ghost: Boolean(activeGhost), ghostRight: activeGhost ? Math.round(activeGhost.getBoundingClientRect().right) : null });
      if (activeGhost && performance.now() - startedAt < 500) requestAnimationFrame(sample);
    };
    sample();
    return { busy: swipeFeedbackBusy, ghosts: document.querySelectorAll(".web-swipe-exit-ghost").length, duplicateIds: ghost?.querySelectorAll("[id]").length || 0, inert: ghost?.inert, ghostMedia: ghost?.querySelectorAll("audio,video,iframe").length || 0, extent: { viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, inner: innerWidth } };
  });
  assert.equal(immediate.ghosts, 1);
  assert.equal(immediate.inert, true);
  assert.equal(immediate.duplicateIds, 0);
  assert.equal(immediate.ghostMedia, 0);
  await page.waitForTimeout(80);
  const duringExit = await horizontalExtent();
  await page.waitForFunction(key => recommendationTrackKey(currentRecommendation) !== key && !swipeFeedbackBusy, votedKey, { timeout: 30000 });
  assert.equal(await page.evaluate(key => likedTrackHistory.filter(row => likedTrackKeyFromEntry(row) === key).length, votedKey), 1);
  await page.waitForTimeout(450);
  assert.equal(await page.locator(".web-swipe-exit-ghost, .web-swipe-reaction").count(), 0);
  const frameSamples = await page.evaluate(() => window.swipeGhostFrameSamples);
  for (const sample of frameSamples) {
    assert.ok(sample.document <= sample.viewport && sample.body <= sample.viewport, `Exit ghost must not widen horizontal scrolling: ${JSON.stringify(sample)}`);
  }
  report.horizontalExtent = { beforeDrag, immediate: immediate.extent, after80ms: duringExit, animationFrames: frameSamples, settled: await horizontalExtent() };
  report.checks.push("one actual like commits, next actual catalog card arrives, decorative exit is inert and cleaned up");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await present(2);
  const keyboardBefore = await history();
  await page.locator("#topSwipeCard").press("Alt+ArrowRight");
  assert.deepEqual(await history(), keyboardBefore);
  await page.locator("#topSwipeCard").dispatchEvent("keydown", { key: "ArrowRight", repeat: true });
  assert.deepEqual(await history(), keyboardBefore);
  const passKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
  await page.locator("#topSwipeCard").press("ArrowLeft");
  await page.waitForFunction(key => recommendationTrackKey(currentRecommendation) !== key && !swipeFeedbackBusy, passKey, { timeout: 30000 });
  assert.equal((await history()).passes, keyboardBefore.passes + 1);
  assert.equal(await page.locator(".web-swipe-exit-ghost, .web-swipe-reaction").count(), 0);
  report.checks.push("keyboard vote works, modified/repeated arrows do not vote, reduced motion creates no animated ghost");

  for (const [id, key] of [["topSwipeLikeBtn", "Space"], ["topSwipePassBtn", "Enter"]]) {
    const button = page.locator("#" + id);
    await button.focus();
    const priorKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
    await page.keyboard.press(key);
    await page.waitForFunction(previous => recommendationTrackKey(currentRecommendation) !== previous && !swipeFeedbackBusy, priorKey);
    assert.equal(await page.evaluate(() => document.activeElement.id), id, "A keyboard vote must leave the same button ready for the next recording");
  }
  report.checks.push("Space and Enter keep keyboard focus on the activated feedback button after the next track appears");

  await present(0, `${preview.baseUrl}/__swipe_cover/slow.svg`);
  await page.waitForFunction(() => topSwipeArtworkRequest?.status === "loading");
  await page.evaluate(() => { window.oldCoverTrack = currentRecommendation; });
  await present(1, `${preview.baseUrl}/__swipe_cover/current.svg`);
  try {
    await page.waitForFunction(() => topSwipeImage.complete && topSwipeImage.naturalWidth > 0 && !topSwipeImage.classList.contains("hidden"), undefined, { timeout: 8000 });
  } catch {
    throw new Error(`Current cover failed: ${JSON.stringify(await page.evaluate(() => ({
      request: topSwipeArtworkRequest && { status: topSwipeArtworkRequest.status, candidates: topSwipeArtworkRequest.candidates, index: topSwipeArtworkRequest.index, url: topSwipeArtworkRequest.url, sameTrack: topSwipeArtworkRequest.track === currentRecommendation },
      media: { src: topSwipeImage.getAttribute("src"), complete: topSwipeImage.complete, width: topSwipeImage.naturalWidth, hidden: topSwipeImage.classList.contains("hidden") }
    })))}`);
  }
  const currentCover = await page.locator("#topSwipeImage").getAttribute("src");
  const artwork = await page.evaluate(() => {
    const art = topSwipeCard.querySelector(".swipe-hero-art");
    const box = node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height];
    };
    return {
      owned: topSwipeArtworkRequest.track === currentRecommendation && topSwipeArtworkRequest.url === topSwipeImage.currentSrc,
      unframed: [art, topSwipeImage].every(node => {
        const style = getComputedStyle(node);
        return style.borderWidth === "0px" && style.outlineWidth === "0px" &&
          style.padding === "0px" && style.boxShadow === "none";
      }),
      art: box(art), image: box(topSwipeImage), fit: getComputedStyle(topSwipeImage).objectFit,
      pulse: getComputedStyle(document.getElementById("topSwipePulse")).display
    };
  });
  assert.ok(artwork.owned && artwork.unframed, "Show the current recording without a frame");
  assert.ok(artwork.image[2] > 0 && artwork.image[3] > 0);
  assert.deepEqual(artwork.image, artwork.art);
  assert.equal(artwork.fit, "contain");
  assert.equal(artwork.pulse, "none");
  report.checks.push("unframed full artwork matches the active recording and stays clear of the player indicator");
  for (const release of pendingCovers.splice(0)) release();
  await page.evaluate(() => { renderTopSwipeArtwork(oldCoverTrack); topSwipeImage.dispatchEvent(new Event("error")); });
  await page.waitForTimeout(100);
  assert.equal(await page.locator("#topSwipeImage").getAttribute("src"), currentCover);
  assert.equal(await page.locator("#topSwipeImage").isVisible(), true);
  await present(2, "https://is1-ssl.mzstatic.com/image/thumb/fixture/100x100bb.jpg");
  await page.waitForFunction(() => topSwipeArtworkRequest.status === "loaded");
  assert.match(await page.locator("#topSwipeImage").getAttribute("src"), /100x100bb\.jpg$/, "A valid low-resolution cover remains a cover when the larger resource fails");
  assert.equal(await page.evaluate(() => topSwipeCard.classList.contains("has-cover-image")), true);
  assert.equal(await page.evaluate(() => topSwipeArtworkUrl("https://unknown.example/100x100bb.jpg")), "https://unknown.example/100x100bb.jpg");
  await present(3, `${preview.baseUrl}/__swipe_cover/missing.svg`);
  await page.waitForFunction(() => topSwipeArtworkRequest.status === "unavailable");
  assert.equal(await page.locator("#topSwipeFallback").isVisible(), true);
  assert.equal(await page.locator("#topSwipeImage").isVisible(), false);
  const artState = await page.evaluate(async () => {
    const image = topSwipeFallback.querySelector("img.sonic-style-photo");
    if (!image) throw new Error("Missing style artwork");
    await image.decode();
    renderTopSwipeArtwork(currentRecommendation);
    return {
      matches: image.src.endsWith("/ink/" + currentRecommendation.style + ".webp"),
      stable: image === topSwipeFallback.querySelector("img.sonic-style-photo"),
      clip: getComputedStyle(topSwipeFallback).clipPath
    };
  });
  assert.deepEqual(artState, { matches: true, stable: true, clip: "none" });
  await present(4, preview.baseUrl + "/__swipe_cover/next.svg");
  await page.waitForFunction(() => topSwipeArtworkRequest.status === "loaded");
  assert.equal(await page.locator("#topSwipeFallback img").count(), 0);
  assert.equal(await page.locator("#topSwipeImage").isVisible(), true);
  report.checks.push("style fallback stays with its recording and clears for the next real cover");
  report.checks.push("late cover failure cannot replace current cover; Apple size fallback preserves identity; missing cover is truthful");

  // Exercise the shared gesture functions under the actual native runtime guard.
  // Full native packaging is covered separately by the index-transform test.
  await page.evaluate(() => {
    window.Capacitor = { isNativePlatform: () => true };
    document.documentElement.classList.remove("sonic-web-refresh");
  });
  assert.equal(await page.evaluate(() => isWebVisualRefreshEnabled()), false);
  const nativeIndex = await page.evaluate(() => CURATED_FRIENDLY_OPENING_TRACKS.filter(isTrackEligibleForRecommendation).findIndex(track =>
    !likedTrackHistory.some(row => likedTrackKeyFromEntry(row) === recommendationTrackKey(track)) &&
    !dislikedTrackHistory.some(row => likedTrackKeyFromEntry(row) === recommendationTrackKey(track))));
  assert.ok(nativeIndex >= 0);
  const nativeKey = await present(nativeIndex);
  const nativeBefore = await history();
  await pointer("pointerdown", 21, 80, 250);
  await pointer("pointermove", 21, 185, 252);
  await page.locator("#topSwipeCard").press("Escape");
  await pointer("pointerup", 21, 240, 252);
  assert.deepEqual(await history(), nativeBefore, "Native guarded gestures retain safe Escape cancellation");
  await pointer("pointerdown", 22, 60, 250);
  await pointer("pointermove", 22, 230, 252);
  await pointer("pointerup", 22, 230, 252);
  assert.equal(await page.locator(".web-swipe-exit-ghost, .web-swipe-reaction").count(), 0);
  await page.waitForFunction(key => recommendationTrackKey(currentRecommendation) !== key && !swipeFeedbackBusy, nativeKey, { timeout: 30000 });
  assert.equal((await history()).likes, nativeBefore.likes + 1);
  report.checks.push("native runtime guard disables web decoration while actual shared swipe voting and Escape remain functional");
  assert.deepEqual(errors, []);
  const out = new URL(`../.vercel/visual-refresh-20261209/swipe-${engine}${requestedWidth ? `-${requestedWidth}` : ""}.json`, import.meta.url);
  await fs.mkdir(new URL(".", out), { recursive: true });
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  for (const release of pendingCovers.splice(0)) release();
  await context.close(); await browser.close(); await preview.stop();
}
