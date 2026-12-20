import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// Real player, recommendations, mouse and volume events. All provider media
// is replaced with zero-valued PCM so unmute can be tested without sound.
const engine = process.argv[2] || "webkit";
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const server = await startTestPreviewServer({ envName: "SONIC_DESKTOP_ORIGIN" });
const bundle = await readFile(new URL("../app.min.js", import.meta.url));
const browser = await pw[engine].launch({ args: engine === "chromium" ? ["--mute-audio"] : [] });
const context = await browser.newContext({ viewport: { width: 1440, height: 940 }, serviceWorkers: "block", locale: "pt-BR" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const samples = 16000 * 60;
const wav = Buffer.alloc(44 + samples * 2);
wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
await page.route("**/*", route => {
  const req = route.request(), url = new URL(req.url());
  if (req.resourceType() === "media" || url.hostname === "audio-ssl.itunes.apple.com") {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers().range || "");
    const start = Number(range?.[1] || 0);
    const end = Math.min(Number(range?.[2] || wav.length - 1), wav.length - 1);
    const headers = { "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*" };
    if (range) headers["Content-Range"] = `bytes ${start}-${end}/${wav.length}`;
    return route.fulfill({ status: range ? 206 : 200, headers, contentType: "audio/wav", body: wav.subarray(start, end + 1) });
  }
  if (url.origin !== server.baseUrl && req.resourceType() === "image") {
    return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#218377"/></svg>' });
  }
  if (url.origin !== server.baseUrl) return route.abort();
  if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
  return route.continue();
});
await page.addInitScript(() => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...args) {
    if (to === this.context.destination) return to;
    return connect.call(this, to, ...args);
  };
  const play = HTMLMediaElement.prototype.play;
  window.testPlays = [];
  window.testRelease = 0;
  window.addEventListener("pointerup", () => {
    window.onExitRelease?.();
    const marker = ++window.testRelease;
    setTimeout(() => { if (window.testRelease === marker) window.testRelease = 0; }, 0);
  }, true);
  HTMLMediaElement.prototype.play = function (...args) {
    if (this.id === "trackPreview") {
      window.testPlays.push({ owner: this.dataset.previewTrackKey, released: window.testRelease > 0 });
      if (window.denyAutoplay) {
        return Promise.reject(new DOMException("gesture", "NotAllowedError"));
      }
    }
    return play.apply(this, args);
  };
});
const read = () => page.evaluate(() => ({
  key: recommendationTrackKey(currentRecommendation), artist: currentRecommendation?.artist, style: currentRecommendation?.style,
  likes: likedTrackHistory.length, passes: dislikedTrackHistory.length, play: window.testPlays.at(-1),
  count: window.testPlays.length, seconds: trackPreview.currentTime, muted: trackPreview.muted, paused: trackPreview.paused,
  volume: trackPreview.volume, sound: audioToggleBtn.dataset.audioState, status: previewStatus.textContent, busy: discoveryActionBusy()
}));
const started = key => page.waitForFunction(k => currentRecommendation && recommendationTrackKey(currentRecommendation) !== k &&
  !swipeFeedbackBusy && !discoveryActionBusy() && !trackPreview.paused && trackPreview.currentTime > 0.25 &&
  trackPreviewElementMatchesTrack(currentRecommendation), key, {timeout:10000});
const drag = async (dx, back = false) => {
  const sleeve = page.locator("#topSwipeImage");
  await sleeve.scrollIntoViewIfNeeded();
  const box = await sleeve.boundingBox();
  const x = box.x + box.width * (dx < 0 ? 0.18 : 0.82), y = box.y + box.height * 0.46;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + Math.sign(dx) * 32, y + 1, { steps: 3 });
  const stamp = page.locator(dx > 0 ? "#topSwipeCard .swipe-stamp-like" : "#topSwipeCard .swipe-stamp-pass");
  assert.equal(await stamp.evaluate(n => getComputedStyle(n).fontSize), "0px");
  await page.mouse.move(x + dx, y + 3, { steps: 4 });
  assert(await stamp.evaluate(n => parseFloat(getComputedStyle(n).fontSize) > 0));
  if (back) await page.mouse.move(x, y, { steps: 4 });
  await page.waitForTimeout(170);
  await page.mouse.up();
};
try {
  const response = page.waitForResponse(r => new URL(r.url()).pathname === "/app.min.js");
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  assert.equal(Buffer.compare(await (await response).body(), bundle), 0);
  await page.waitForFunction(() => typeof finishSwipePointer === "function");
  for (const sel of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(sel).isVisible()) await page.locator(sel).click();
  }
  await page.locator("#topSwipeSurpriseBtn").waitFor();
  assert(await page.evaluate(() => matchMedia("(pointer: fine)").matches));
  await page.evaluate(() => { styleEl.value = "techno"; });
  await page.locator("#topSwipeSurpriseBtn").click();
  await started("");
  const first = await read();
  console.log("First", first.key);
  await drag(-102, true);
  await page.waitForTimeout(350);
  const center = await read();
  for (const k of ["key", "likes", "passes", "count"]) assert.equal(center[k], first[k]);
  // Assert actual surface identity, not just the presence of a canvas. An
  // already decoded sleeve must survive the handoff without a release-time
  // redraw. Capture phase starts the clock before the app handles pointerup.
  await page.waitForFunction(() => topSwipeArtworkRequest?.surface?.width > 0);
  await page.evaluate(() => {
    window.exitSamples = [];
    window.onExitRelease = () => {
      const surface = topSwipeArtworkRequest?.surface;
      const at = performance.now();
      let previous = at;
      const sample = { warm: Boolean(surface), reused: false, maxGap: 0, frames: 0 };
      window.exitSamples.push(sample);
      const paint = () => {
        const now = performance.now();
        sample.maxGap = Math.max(sample.maxGap, now - previous);
        previous = now;
        const ghost = document.querySelector(".web-swipe-exit-ghost");
        if (!ghost) { sample.done = true; return; }
        sample.reused ||= Boolean(surface && ghost.contains(surface));
        sample.frames++;
        if (now - at < 1200) requestAnimationFrame(paint);
      };
      requestAnimationFrame(paint);
    };
  });
  const artists = new Set(), songs = new Set();
  for (const dx of [72, -76, 190, engine === "webkit" ? -202 : -160, 91, -100, 121]) {
    const before = await read();
    assert.equal(before.style, "techno");
    artists.add(before.artist); songs.add(before.key);
    await drag(dx);
    await started(before.key);
    const after = await read();
    console.log(dx, after.key, after.seconds);
    assert.equal(after.count, before.count + 1);
    assert.equal(after.play.owner, after.key);
    assert.equal(after.play.released, true, "Start the next preview in the release task");
    assert.equal(after.likes, before.likes + Number(dx > 0));
    assert.equal(after.passes, before.passes + Number(dx < 0));
    assert.equal(after.muted, false);
    assert.equal(after.style, "techno");
    assert(!artists.has(after.artist) && !songs.has(after.key), "Duplicate artist or song");
  }
  await page.waitForFunction(() => window.exitSamples.at(-1)?.done);
  const exits = await page.evaluate(() => {
    delete window.onExitRelease;
    return window.exitSamples;
  });
  assert.equal(exits.length, 7);
  assert(exits[0].warm && exits.every(sample => !sample.warm || sample.reused),
    "A warm outgoing cover must use the already decoded surface " + JSON.stringify(exits));
  // Event-loop latency depends on host load. Report actual intervals and
  // check deterministic ownership separately from performance measurements.
  console.log("Release to exit, largest frame gaps (ms)", exits.map(sample => Math.round(sample.maxGap)));
  const before = await read();
  await page.evaluate(() => { trackPreview.muted = true; });
  await page.waitForFunction(() => audioToggleBtn.dataset.audioState === "off");
  await page.locator("#audioToggleBtn").click();
  await page.waitForFunction(() => !trackPreview.muted && audioToggleBtn.dataset.audioState === "on");
  const unmuted = await read();
  assert.equal(unmuted.count, before.count);
  assert(unmuted.seconds >= before.seconds);
  await page.evaluate(() => { trackPreview.volume = 0; });
  await page.waitForFunction(() => audioVolumeSlider.value === "0" && audioToggleBtn.dataset.audioState === "off");
  await page.evaluate(() => { trackPreview.volume = 0.43; });
  await page.waitForFunction(() => audioVolumeSlider.value === "43" && !trackPreview.muted);
  await page.locator(".web-volume-menu > summary").click();
  await page.locator("#audioVolumeSlider").press("Home");
  await page.waitForFunction(() => trackPreview.muted && audioToggleBtn.dataset.audioState === "off");
  await page.locator("#topSwipePassBtn").click();
  await page.waitForFunction(k => recommendationTrackKey(currentRecommendation) !== k && !discoveryActionBusy(), before.key);
  const off = await read();
  assert(off.paused && off.muted && off.status.includes("Som desligado"));
  await page.locator("#audioToggleBtn").click();
  await started(before.key);
  const on = await read();
  assert(Math.abs(on.volume - 0.43) < 0.001 && !on.muted);
  // The prepared player can be denied while the previously unlocked
  // element can still play. Block both to exercise the manual retry UI.
  await page.evaluate(() => { window.denyAutoplay = true; });
  await page.locator("#topSwipeLikeBtn").click();
  await page.waitForFunction(() => previewPlayBtn.dataset.playbackState === "retry");
  const denied = await read();
  assert(denied.status.includes("navegador"));
  const attempts = await page.evaluate(start => window.testPlays.slice(start), on.count);
  assert(attempts.length >= 1 && attempts.length <= 2);
  assert(attempts.every(attempt => attempt.owner === denied.key));
  await page.evaluate(() => { window.denyAutoplay = false; });
  await page.locator("#previewPlayBtn").click();
  await started(on.key);
  assert.equal((await read()).key, denied.key);
  // Cold styles await the catalog. Browsers can withhold user activation
  // after that await, even when the selected recording itself is healthy.
  for (const style of ["full_on_morning", "slambient"]) {
    const previous = await read();
    await page.evaluate(() => { window.denyAutoplay = true; });
    const generated = await page.evaluate(style => runSwipeStyleRecommendation(style), style);
    const blocked = await read();
    assert.equal(generated, true, "Keep a usable card when the browser requires a gesture");
    assert.equal(blocked.style, style);
    assert.equal(blocked.count, previous.count + 1, "No point cycling recordings on permission errors");
    assert.equal(blocked.play.owner, blocked.key);
    assert.equal(blocked.paused, true);
    const retry = page.locator("#previewPlayBtn");
    assert.equal(await retry.getAttribute("data-retry-reason"), "permission");
    assert(await retry.isVisible());
    await retry.click();
    await page.waitForFunction(() => previewPlayBtn.dataset.retryReason === "permission");
    assert(await retry.isVisible(), "Keep retry available after another denied request");
    assert.equal((await read()).key, blocked.key);
    await page.evaluate(() => { window.denyAutoplay = false; });
    await retry.click();
    await started(previous.key);
    const recovered = await read();
    assert.equal(recovered.key, blocked.key);
    assert.equal(recovered.play.owner, blocked.key);
    assert.equal(recovered.count, blocked.count + 2);
    assert.equal(recovered.muted, false);
    console.log("PASS permission retry", style, recovered.key, recovered.seconds);
  }
  assert.deepEqual(errors, []);
  console.log("PASS", engine, "Techno, mouse release, reversal, autoplay, sound controls, permission retry");
} catch (e) {
  console.error("State", await read().catch(() => null), errors);
  throw e;
} finally {
  await browser.close();
  await server.stop();
}
