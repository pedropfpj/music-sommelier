import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// Real player, recommendations, mouse and volume events. All provider media
// is replaced with zero-valued PCM so unmute can be tested without sound.
const engine = "chromium";
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const server = await startTestPreviewServer({});
const bundle = await readFile(new URL(process.env.SONIC_TEST_BUNDLE === "1" ? "../app.min.js" : "../app.js", import.meta.url));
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
  if (url.pathname === "/app.min.js") return route.fulfill({contentType:"application/javascript", body:bundle});
  if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
  return route.continue();
});
await page.addInitScript(() => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...args) {
    if (to === this.context.destination) return to;
    return connect.call(this, to, ...args);
  };
});
try {
  const response = page.waitForResponse(r => new URL(r.url()).pathname === "/app.min.js");
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  assert.equal(Buffer.compare(await (await response).body(), bundle), 0);
  await page.waitForFunction(() => typeof finishSwipePointer === "function");
  for (const sel of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(sel).isVisible()) await page.locator(sel).click();
  }
  await page.locator("#topSwipeSurpriseBtn").waitFor();
  const form = page.locator("#recommendBtn");
  const recovery = page.locator("#recommendationRecovery");
  const keyboardAction = async trigger => {
    await trigger.scrollIntoViewIfNeeded();
    await trigger.press("Enter");
    await page.waitForFunction(() => !discoveryActionBusy() && !recommendationRecoveryRetryBusy);
    await page.locator("#searchOverlay").waitFor({state: "hidden"});
  };
  await page.locator("#discoverFiltersBtn").click();
  await page.locator(".precision-filters > summary").click();
  await page.locator("#style").selectOption("dark_psy");
  await page.locator("#context").selectOption("peak");
  await page.locator("#bpm").selectOption("155-175");
  assert(await page.locator("#discoveryMode").isChecked());
  await page.waitForFunction(() => externalDatasetImportedStyles.has("dark_psy"));
  await keyboardAction(form);
  await page.waitForFunction(() => document.activeElement === topSwipeCard && trackPreview.currentTime > 0.2);
  const chosen = await page.evaluate(() => {
    const card = topSwipeCard.getBoundingClientRect();
    const header = document.getElementById("webAppHeader").getBoundingClientRect();
    return { key: recommendationTrackKey(currentRecommendation), style: currentRecommendation.style,
      bpm: currentRecommendation.bpmExact, visible: card.top >= header.bottom && card.bottom <= innerHeight };
  });
  assert.equal(chosen.style, "dark_psy");
  assert(chosen.bpm >= 155 && chosen.bpm <= 175 && chosen.visible, JSON.stringify(chosen));
  // Make the precise range run out in the local profile. Keep the catalog,
  // filter pipeline and all recommendations unchanged.
  await page.evaluate(() => {
    for (const track of catalogTracksForStyle("dark_psy")) {
      if (trackMatchesBpmPreference(track, "155-175")) addArtistKeysToSet(seenArtistsMemory, track.artist);
    }
  });
  const checkEmpty = async () => {
    await recovery.waitFor();
    await page.waitForFunction(() => document.activeElement.id === "recommendationRecoveryRetry");
    const state = await page.evaluate(() => ({
      key: recommendationTrackKey(currentRecommendation),
      prefs: prefsFromManualControls(),
      feedback: feedbackMessage.textContent,
      panel: document.getElementById("recommendationRecovery").getBoundingClientRect().bottom,
      card: topSwipeCard.getBoundingClientRect().top,
      height: innerHeight
    }));
    assert.equal(state.key, chosen.key);
    assert.equal(state.prefs.style, chosen.style);
    assert.equal(state.prefs.bpm, "155-175");
    assert.match(state.feedback, /filtros/);
    assert(state.panel <= state.height && state.card >= state.panel && state.card - state.panel < 100, JSON.stringify(state));
    assert.match(await recovery.innerText(), /155–175 BPM/);
  };
  await keyboardAction(page.locator("#topSwipeSurpriseBtn"));
  await checkEmpty();
  await keyboardAction(page.locator("#recommendationRecoveryRetry"));
  await checkEmpty();
  await page.locator("#recommendationRecoveryFilters").click();
  await page.locator("#context").selectOption("");
  await keyboardAction(form);
  await checkEmpty();
  const reset = await page.evaluate(async () => {
    const next = chooseWebDiscoveryStyle("full_on_morning");
    const notice = toastEl.textContent;
    return { notice, ok: await next, style: currentRecommendation.style, bpm: bpmEl.value };
  });
  assert.equal(reset.ok, true);
  assert.equal(reset.style, "full_on_morning");
  assert.equal(reset.bpm, "");
  assert.match(reset.notice, /142–149 BPM/);
  assert.equal(await recovery.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("PASS keyboard submission, exact tempo, retained card and history, retry, context change and explicit style selection");
} finally {
  await browser.close();
  await server.stop();
}
