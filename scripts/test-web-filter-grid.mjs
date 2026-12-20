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
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof finishSwipePointer === "function");
  for (const sel of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(sel).isVisible()) await page.locator(sel).click();
  }
  await page.locator("#discoverFiltersBtn").click();
  const rail = page.locator("#swipeStyleRail");
  const toggle = page.locator("#swipeStyleToggle");
  const isCarousel = () => rail.evaluate(el => {
    const css = getComputedStyle(el);
    return css.display === "flex" && css.overflowX === "auto" && !el.classList.contains("is-browsing");
  });
  assert(await isCarousel());
  await toggle.click();
  for (const width of [320, 393, 512, 800, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const result = await rail.evaluate(async el => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const buttons = [...el.querySelectorAll(".swipe-style-pill")];
      const rects = buttons.map(btn => btn.getBoundingClientRect());
      const bad = buttons.filter((btn, i) => {
        const box = rects[i];
        if (btn.scrollWidth > btn.clientWidth + 1 || btn.scrollHeight > btn.clientHeight + 1 || box.height < 44) return true;
        for (const item of btn.children) {
          const range = document.createRange();
          range.selectNodeContents(item);
          const r = range.getBoundingClientRect();
          if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) return true;
        }
        return rects.some((r, j) => j < i && r.top < box.bottom - 1 && r.bottom > box.top + 1 &&
          r.left < box.right - 1 && r.right > box.left + 1);
      });
      return { count: buttons.length, overflow: el.scrollWidth > el.clientWidth + 1, bad: bad.map(btn => btn.innerText) };
    });
    assert(result.count >= 216, "The full style list should be expanded");
    assert(!result.overflow, "Unexpected horizontal overflow at width " + width);
    assert.deepEqual(result.bad, [], "Text or button overflow at width " + width);
    console.log("PASS", width, result.count, "styles");
  }
  await toggle.click();
  assert(await isCarousel());
} finally {
  await browser.close();
  await server.stop();
}
