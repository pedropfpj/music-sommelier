import assert from "node:assert/strict";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const engine = process.argv[2] || "chromium";
assert.ok(["chromium", "webkit"].includes(engine));
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const local = await startTestPreviewServer({ envName: "SONIC_SWIPE_ORIGIN" });
const expectedBundle = await fs.readFile(new URL("../app.min.js", import.meta.url));
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const browser = await pw[engine].launch();
const page = await browser.newPage({ viewport: { width: 393, height: 740 }, locale: "pt-BR", reducedMotion: "no-preference", serviceWorkers: "block" });
const report = { engine, origin: local.baseUrl, appBundleSha256: hash(expectedBundle),
  fixture: "Real compiled application, initial listening action and continuous feedback/selector pipeline. Provider media, fonts and APIs are offline. No selector, feedback or animation implementation is replaced. This is UI continuity, not playback or physical-device evidence.",
  actions: [], pageErrors: [], passed: false };
let servedBundle;
page.on("pageerror", error => report.pageErrors.push(error.message));
page.on("response", async response => {
  if (new URL(response.url()).pathname === "/app.min.js") servedBundle = response.body();
});
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  if (url.origin !== local.baseUrl) return route.abort();
  if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
  return route.continue();
});
const state = () => page.evaluate(() => ({
  key: recommendationTrackKey(currentRecommendation), busy: swipeFeedbackBusy,
  runBusy: recommendationRunBusy, firstBusy: firstRecommendationBusy,
  awaiting: topSwipeCard.classList.contains("is-swipe-awaiting"),
  drag: Boolean(swipeDragState), likes: likedTrackHistory.length, passes: dislikedTrackHistory.length,
  recovery: !document.getElementById("recommendationRecovery").hidden,
  ghosts: document.querySelectorAll(".web-swipe-exit-ghost,.web-swipe-reaction").length,
  likeDisabled: topSwipeLikeBtn.disabled, passDisabled: topSwipePassBtn.disabled,
  scrollWidth: document.documentElement.scrollWidth, width: innerWidth
}));
try {
  await page.goto(`${local.baseUrl}/?qa=1&lang=pt&recommendation=0`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof setActiveAppTab === "function");
  for (const selector of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  assert.equal(hash(await servedBundle), hash(expectedBundle), "Exercise the actual canonical minified bundle");
  await page.locator("#topSwipeSurpriseBtn").click();
  await page.waitForFunction(() => currentRecommendation && !discoveryActionBusy(), undefined, { timeout: 20000 });
  const voted = new Set();
  for (let index = 0; index < 12; index++) {
    const kind = ["like", "pass", "drag-like", "drag-pass"][index % 4];
    await page.waitForFunction(() => !document.querySelector(".web-swipe-exit-ghost,.web-swipe-reaction") && topSwipeCard.getAnimations().length === 0, undefined, { timeout: 5000 });
    const before = await state();
    assert.ok(before.key && !before.busy && !before.awaiting && !before.likeDisabled && !before.passDisabled);
    assert.ok(!voted.has(before.key), "Continuous discovery must not vote on a repeated recording");
    const startedAt = Date.now();
    if (kind.startsWith("drag")) {
      await page.locator("#topSwipeCard").scrollIntoViewIfNeeded();
      const box = await page.locator("#topSwipeCard").boundingBox();
      const x = box.x + box.width / 2, y = box.y + Math.min(box.height / 2, 120);
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + (kind === "drag-like" ? 145 : -145), y + 3, { steps: 10 });
      await page.mouse.up();
    } else await page.locator(kind === "like" ? "#topSwipeLikeBtn" : "#topSwipePassBtn").click();
    await page.waitForFunction(key => !swipeFeedbackBusy && !recommendationRunBusy && !firstRecommendationBusy && recommendationTrackKey(currentRecommendation) !== key,
      before.key, { timeout: 20000 });
    const after = await state();
    const direction = kind.includes("like") ? "likes" : "passes";
    assert.equal(after[direction], before[direction] + 1, "Exactly one feedback entry per displayed recording");
    assert.ok(!after.awaiting && !after.drag && !after.likeDisabled && !after.passDisabled);
    assert.ok(after.scrollWidth <= after.width + 1, "Decorative exit must not create horizontal page overflow");
    voted.add(before.key);
    report.actions.push({ index, kind, before, after, observedTransitionMs: Date.now() - startedAt });
  }
  await page.waitForFunction(() => !document.querySelector(".web-swipe-exit-ghost,.web-swipe-reaction") && topSwipeCard.getAnimations().length === 0, undefined, { timeout: 5000 });
  report.finalState = await state();
  assert.deepEqual(report.pageErrors, []);
  report.passed = true;
} catch (error) {
  report.error = error.stack;
  report.finalState = await state().catch(() => null);
  throw error;
} finally {
  report.finishedAt = new Date().toISOString();
  const output = process.env.SONIC_SWIPE_CONTINUITY_REPORT || new URL(`../.vercel/swipe-motion-20261209/${engine}-continuity.json`, import.meta.url);
  await fs.mkdir(new URL("../.vercel/swipe-motion-20261209/", import.meta.url), { recursive: true });
  await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n");
  await browser.close(); await local.stop();
  console.log(JSON.stringify({ engine, passed: report.passed, actions: report.actions.length, error: report.error, report: String(output) }));
}
