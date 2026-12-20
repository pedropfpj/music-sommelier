import assert from "node:assert/strict";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// node scripts/test-studio.mjs [chromium|webkit] [viewport width] [viewport height]
const engine = process.argv[2] || "chromium";
const width = Number(process.argv[3]) || 1440;
const height = Number(process.argv[4]) || (width <= 450 ? 852 : 940);
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");

// Leave the real media clock, seek, autoplay and volume behavior in place.
// All media responses are one minute of signed 16-bit mono PCM silence.
function silentWave() {
  const samples = 16000 * 60;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

async function offline(context, origin) {
  const wav = silentWave();
  await context.route("**/*", route => {
    const req = route.request(), url = new URL(req.url());
    if (req.resourceType() === "media" || url.hostname === "audio-ssl.itunes.apple.com") {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers().range || "");
      const start = Number(range?.[1] || 0);
      const end = Math.min(Number(range?.[2] || wav.length - 1), wav.length - 1);
      const headers = { "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*" };
      if (start > end) return route.fulfill({ status: 416, headers: { "Content-Range": "bytes */" + wav.length } });
      if (range) headers["Content-Range"] = `bytes ${start}-${end}/${wav.length}`;
      return route.fulfill({ status: range ? 206 : 200, headers, contentType: "audio/wav", body: wav.subarray(start, end + 1) });
    }
    if (url.origin !== origin && req.resourceType() === "image") {
      return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#218377"/></svg>' });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
    return route.continue();
  });
  // Suppress synthesized UI sounds as well, without touching the app's mute setting.
  await context.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination) return dest;
      return connect.call(this, dest, ...args);
    };
  });
}

const server = await startTestPreviewServer();
let browser;
try {
  browser = await pw[engine].launch({ args: engine === "chromium" ? ["--mute-audio"] : [] });
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: width <= 450, hasTouch: width <= 450,
    serviceWorkers: "block", locale: "pt-BR"
  });
  await offline(context, server.baseUrl);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof finishSwipePointer === "function");
  for (const sel of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(sel).isVisible()) await page.locator(sel).click();
  }

  const card = page.locator(".studio-live #topSwipeCard");
  const play = page.locator(".studio-live #previewPlayBtn");
  const seek = page.locator('.studio-live input.studio-seek[type="range"]');
  const next = page.locator("#topSwipeSurpriseBtn");
  const votes = () => page.evaluate(() => ({
    key: recommendationTrackKey(currentRecommendation),
    likes: likedTrackHistory.length, passes: dislikedTrackHistory.length
  }));
  // Re-read the promoted element after every handoff, including warm swipes.
  const started = async (previous = "") => {
    await page.waitForFunction(old => {
      const key = currentRecommendation && recommendationTrackKey(currentRecommendation);
      const range = document.querySelector(".studio-live .studio-seek");
      return key && key !== old && !swipeFeedbackBusy && !discoveryActionBusy() &&
        topSwipeCard.dataset.swipeTrackKey === key && trackPreview.dataset.previewTrackKey === key &&
        trackPreviewElementMatchesTrack(currentRecommendation) && previewPlayBtn.dataset.playbackState === "playing" &&
        !trackPreview.paused && trackPreview.currentTime > 0.3 &&
        range && !range.disabled && Math.abs(range.valueAsNumber - trackPreview.currentTime) < 0.6;
    }, previous);
    assert.equal(await seek.count(), 1);
    assert.equal(await play.count(), 1);
    assert.equal(await page.locator(".studio-clock span").last().textContent(), "01:00");
    assert(Number(await seek.inputValue()) < 15, "The next song must not inherit the previous seek position");
    return votes();
  };
  const paused = () => page.waitForFunction(() =>
    trackPreview.paused && previewPlayBtn.dataset.playbackState === "ready");
  const time = () => page.evaluate(() => trackPreview.currentTime);
  const resumed = position => page.waitForFunction(from =>
    !trackPreview.paused && previewPlayBtn.dataset.playbackState === "playing" &&
    trackPreview.currentTime > from + 0.2, position, { timeout: 8000 });

  await next.waitFor();
  await page.evaluate(() => { styleEl.value = "techno"; });
  await next.click();
  const first = await started();
  const brand = await page.locator("#webAppHeader .hero-logo-mark").evaluate(async logo => {
    await logo.decode();
    const style = getComputedStyle(logo);
    return {
      loaded: logo.naturalWidth > 0,
      palette: style.filter.includes("#studio-wordmark") && !!document.getElementById("studio-wordmark"),
      visible: logo.clientHeight <= logo.parentElement.clientHeight && logo.clientWidth > 0
    };
  });
  assert.deepEqual(brand, { loaded: true, palette: true, visible: true });
  const record = () => card.evaluate(node => {
    const sleeve = node.querySelector(".swipe-hero-art");
    const layer = getComputedStyle(sleeve, "::after");
    const cover = node.querySelector(".swipe-hero-image");
    return {
      name: layer.animationName, state: layer.animationPlayState, display: layer.display,
      spin: layer.transform, cover: getComputedStyle(cover).transform,
      sleeve: getComputedStyle(sleeve).transform, source: cover.currentSrc
    };
  });
  const verifyRotation = async () => {
    const a = await record();
    assert.equal(a.display, "block");
    assert.equal(a.name, "studio-vinyl-turn");
    assert.equal(a.state, "running");
    await page.waitForTimeout(210);
    const b = await record();
    assert.notEqual(b.spin, a.spin, "The etched band must move during playback");
    assert.equal(a.source, b.source);
    for (const layer of [a,b]) {
      assert.equal(layer.cover, "none");
      assert.equal(layer.sleeve, "none");
    }
  };
  await verifyRotation();

  assert(await play.isVisible());
  assert(await seek.isVisible());
  assert(await seek.getAttribute("aria-label"));
  assert(await play.getAttribute("aria-label"));
  const native = page.locator(".studio-native");
  assert(await page.locator("#trackPreview").evaluate(el =>
    !el.controls && el.parentNode.dataset.studioTransport === "wave" && !el.paused));
  await native.click();
  assert(await page.locator("#trackPreview").evaluate(el =>
    el.controls && !el.parentNode.dataset.studioTransport && !el.paused));
  assert.equal(await native.getAttribute("aria-expanded"), "true");
  assert(await page.locator("#trackPreview").isVisible());
  await native.click();
  assert.equal(await native.getAttribute("aria-expanded"), "false");
  assert.equal(await page.locator("#trackPreview").isVisible(), false);
  assert(await page.locator("#trackPreview").evaluate(el => el.controls && !el.paused));
  await play.click();
  await paused();

  await page.waitForTimeout(500);
  const stopped = await record();
  assert.equal(stopped.state, "paused");
  await page.waitForTimeout(180);
  assert.equal((await record()).spin, stopped.spin);

  // Midpoint click and both arrow keys operate only the focused range.
  await seek.click();
  await page.waitForFunction(() => !trackPreview.seeking && trackPreview.currentTime > 20 && trackPreview.currentTime < 40);
  const midpoint = await time();
  await seek.press("ArrowRight");
  await page.waitForFunction(from => !trackPreview.seeking && trackPreview.currentTime > from + 0.05, midpoint);
  await seek.press("ArrowLeft");
  await page.waitForFunction(from => !trackPreview.seeking && Math.abs(trackPreview.currentTime - from) < 0.05, midpoint);
  assert(await page.evaluate(() => trackPreview.paused));
  assert.deepEqual(await votes(), first);
  assert.match(await seek.getAttribute("aria-valuetext"), /^00:[23]\d \/ 01:00$/);
  await play.click();
  await resumed(midpoint);
  await verifyRotation();
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal((await record()).name, "none");
  assert(await page.evaluate(() => !trackPreview.paused));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await card.press("Space");
  await paused();
  const position = await time();
  await card.press("Space");
  await resumed(position);
  assert.deepEqual(await votes(), first);

  await card.press("ArrowRight");
  const liked = await started(first.key);
  assert(await page.locator("#trackPreview").evaluate(el => el.controls && !el.paused));
  assert.equal(liked.likes, first.likes + 1);
  assert.equal(liked.passes, first.passes);
  await card.press("ArrowLeft");
  const passed = await started(liked.key);
  await verifyRotation();
  assert.equal(passed.likes, liked.likes);
  assert.equal(passed.passes, liked.passes + 1);
  await next.click();
  const skipped = await started(passed.key);
  assert.equal(new Set([first.key, liked.key, passed.key, skipped.key]).size, 4);

  await page.locator(".studio-live #discoverFiltersBtn").click();
  await page.waitForFunction(() => currentActiveAppTabName() === "filters");
  await page.locator("#appTabBar [data-app-tab-target=discover]").click();
  await card.waitFor();
  assert.deepEqual(await votes(), skipped);
  assert.equal(await seek.count(), 1);
  // Chart previews can be played but do not accept votes. Check both
  // entering Studio on such a track and switching back to discovery.
  await page.evaluate(() => updateSwipeFeedbackCard(null));
  await page.waitForFunction(() => !document.querySelector(".studio-live"));
  await page.evaluate(() => {
    discoverTrendsTrackDetails.set(currentRecommendation, {});
    updateSwipeFeedbackCard(currentRecommendation);
  });
  await card.waitFor();
  assert.equal(await card.getAttribute("aria-describedby"), null);
  assert.equal(await card.getAttribute("aria-keyshortcuts"), "Space");
  assert.equal(await page.locator(".studio-keys kbd:not([hidden])").count(), 1);
  await page.evaluate(() => {
    discoverTrendsTrackDetails.delete(currentRecommendation);
    updateSwipeFeedbackCard(currentRecommendation);
  });
  assert.equal(await card.getAttribute("aria-keyshortcuts"), "ArrowLeft ArrowRight Escape Space");
  assert.equal(await page.locator(".studio-keys kbd:not([hidden])").count(), 3);
  assert.deepEqual(await votes(), skipped);
  assert.deepEqual(errors, []);
  console.log("PASS Estúdio", engine, width, height, "vinyl, fixed cover, reduced motion, autoplay, pause, seek, resume, Space, votes, skip, filters");
} finally {
  await browser?.close();
  await server.stop();
}
