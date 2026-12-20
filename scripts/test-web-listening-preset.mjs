import assert from "node:assert/strict";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const { chromium } = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const server = await startTestPreviewServer({});
const browser = await chromium.launch({ args: ["--mute-audio"] });
try {
  const page = await browser.newPage({ serviceWorkers: "block", locale: "pt-BR" });
  await page.route("**/*", route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === "media" || url.origin !== server.baseUrl) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [] } });
    return route.continue();
  });
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest === this.context.destination) return dest;
      return connect.call(this, dest, ...rest);
    };
  });
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof finishSwipePointer === "function");
  for (const sel of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(sel).isVisible()) await page.locator(sel).click();
  }
  await page.locator("#discoverFiltersBtn").click();
  await page.locator(".precision-filters > summary").click();
  await page.locator("#style").selectOption("full_on_morning");
  await page.locator("#bpm").selectOption("145-155");
  await page.locator("#context").selectOption("peak");
  // The context menu refines manual filters. Preset shortcuts replace them.
  const peak = page.locator("#presetPeakBtn");
  assert.equal(await page.locator("#style").inputValue(), "full_on_morning");
  assert.equal(await page.locator("#bpm").inputValue(), "145-155");
  assert.equal(await peak.getAttribute("aria-pressed"), "false");
  await page.evaluate(() => {
    window.presetRuns = 0;
    const run = runRecommendation;
    runRecommendation = function (...args) {
      ++window.presetRuns;
      return run(...args);
    };
  });
  assert.equal(await peak.getAttribute("aria-describedby"), "contextMomentHint");
  assert.match(await page.locator("#contextMomentHint").innerText(), /todos os estilos/);
  await peak.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !discoveryActionBusy() && currentActiveAppTabName() === "discover");
  await page.locator("#searchOverlay").waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => window.presetRuns), 1, "Enter on the outgoing tab must not request another track");
  await page.locator("#discoverFiltersBtn").click();
  assert.equal(await peak.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#style").inputValue(), "");
  assert.equal(await page.locator("#bpm").inputValue(), "");
  assert.equal(await page.locator("#context").inputValue(), "peak");
  assert.equal(await page.locator("#energy").inputValue(), "high");
  assert.equal(await page.locator("#vocals").inputValue(), "instrumental");
  assert(await page.locator("#discoveryMode").isChecked());
  console.log("PASS manual context, Peak preset, Space + Enter, reopened filters");
} finally {
  await browser.close();
  await server.stop();
}
