import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const engine = process.argv[2] || "chromium";
const origin = process.env.SONIC_VISUAL_ORIGIN || "";
const local = origin ? null : await startTestPreviewServer();
const base = origin || local.baseUrl;
const out = path.resolve(".vercel/visual-refresh-20261209/ui", engine);
await fs.mkdir(out, { recursive: true });
const browser = await playwright[engine].launch();
const checks = [], errors = [], missingAssets = [];

async function enter(page, lang) {
  await page.goto(`${base}/?qa=1&lang=${lang}&recommendation=0`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof setActiveAppTab === "function");
  for (const selector of ["#privacyEssentialBtn", `#languageScreen [data-lang="${lang}"]`, "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  await page.locator("html.sonic-web-refresh").waitFor();
  await page.evaluate(() => document.fonts.ready);
}

try {
  for (const width of [320, 393, 768, 844, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: width === 844 ? 390 : 960 }, locale: "pt-BR", reducedMotion: "reduce", colorScheme: "light", serviceWorkers: "block" });
    const page = await context.newPage();
    page.on("pageerror", e => errors.push({ width, message: e.message }));
    page.on("response", res => { if (res.url().startsWith(base) && /\.(?:css|js|png)(?:\?|$)/.test(res.url()) && res.status() >= 400) missingAssets.push({ url: res.url(), status: res.status() }); });
    // UI/layout fixtures only. Actual audio/cover acceptance runs separately.
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname)) return route.continue();
      if (url.origin !== new URL(base).origin) return route.abort();
      if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
      return route.continue();
    });
    await page.addInitScript(() => localStorage.setItem("sonic_search:privacy:analytics:v1", "no"));
    await enter(page, "pt");
    for (const lang of ["pt", "en", "es"]) {
      if (lang !== "pt") await page.evaluate(value => setLanguage(value), lang);
      for (const tab of ["discover", "library", "djs", "news", "profile"]) {
        const button = page.locator(`#appTabBar [data-app-tab-target="${tab}"]`);
        await button.click();
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await page.evaluate(() => currentActiveAppTabName()), tab);
        if (tab === "profile") await page.waitForFunction(() => {
          const title = document.getElementById("summaryPanelTitle").getBoundingClientRect();
          const hero = document.querySelector("#appContent > .hero").getBoundingClientRect();
          return title.top >= hero.bottom - 1 && title.bottom <= innerHeight;
        }, undefined, { timeout: 2500 });
        const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, navParent: document.getElementById("appTabBar").parentElement.className, active: document.activeElement?.dataset?.appTabTarget, background: getComputedStyle(document.body).backgroundColor }));
        assert.ok(layout.scroll <= width + 1, `${width}/${lang}/${tab} overflow ${JSON.stringify(layout)}`);
        assert.ok(layout.navParent.includes("hero"));
        assert.equal(layout.background, "rgb(17, 25, 30)");
        const targets = await page.locator("#appTabBar [data-primary-app-tab]").evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { name: node.textContent.trim(), w: r.width, h: r.height, x: r.x, right: r.right, display: getComputedStyle(node).display }; }));
        assert.equal(targets.length, 5);
        assert.ok(targets.every(t => t.h >= 43.9 && t.w >= 43.9 && t.x >= -1 && t.right <= width + 1 && t.display !== "none"), JSON.stringify({ width, lang, tab, targets }));
        if (lang === "pt" && [393, 1440].includes(width)) await page.screenshot({ path: path.join(out, `${tab}-${width}.png`) });
        checks.push({ width, lang, tab, passed: true });
      }
    }
    await page.locator('#appTabBar [data-app-tab-target="discover"]').click();
    const catalog = await page.locator("#webStylePicker button[data-web-picker-style]").evaluateAll(nodes => nodes.map(n => n.dataset.webPickerStyle));
    assert.equal(catalog.length, 180); assert.equal(new Set(catalog).size, 180);
    assert.equal(await page.locator("#webStylePicker details.web-style-picker__group[open]").count(), 8);
    const pickerTargets = await page.locator('#discoverGenreSearch, #webStyleCategory, #webStylePicker button[data-web-picker-style]').evaluateAll(nodes => nodes.map(n => ({ id: n.id || n.dataset.webPickerStyle, height: n.getBoundingClientRect().height })));
    assert.ok(pickerTargets.every(t => t.height >= 43.9), JSON.stringify({ width, pickerTargets }));
    const volumeSummary = page.locator('.web-volume-menu > summary');
    await volumeSummary.click();
    await page.locator('#audioVolumeSlider').waitFor({ state: 'visible' });
    await page.locator('#audioVolumeSlider').fill('67');
    assert.equal(await page.locator('#audioVolumeValue').textContent(), '67%');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.web-volume-menu').getAttribute('open'), null);
    assert.equal(await volumeSummary.evaluate(n => n === document.activeElement), true);
    await page.locator('#showUsageGuideBtn').click();
    await page.locator('#usageGuideScreen').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#appContent').isVisible(), false);
    await page.locator('#usageGuideContinueBtn').click();
    await page.locator('#appContent').waitFor({ state: 'visible' });
    await page.locator("#discoverGenreSearch").fill("hypnotic");
    await page.waitForFunction(() => document.querySelectorAll('#discoverGenreResults button[data-discover-style]:not([hidden])').length > 0);
    assert.equal(await page.locator('#discoverGenreResults button[data-discover-style="hypnotic_techno"]').isVisible(), true);
    await page.locator("#discoverGenreSearch").fill("");
    await page.locator("#webStyleCategory").selectOption("techno");
    assert.equal(await page.locator('#webStylePicker details.web-style-picker__group:not([hidden])').count(), 1);
    const selectedBeforeHiddenResult = await page.locator('#style').inputValue();
    await page.locator('#discoverGenreSearch').fill('rock');
    await page.locator('#discoverGenreSearch').press('Enter');
    assert.equal(await page.locator('#style').inputValue(), selectedBeforeHiddenResult);
    if (width <= 393) assert.ok(await page.locator("#discoverGenreSearch").evaluate(e => parseFloat(getComputedStyle(e).fontSize) >= 16));
    await context.close();
  }
  assert.deepEqual(errors, []); assert.deepEqual(missingAssets, []);
  await fs.writeFile(path.join(out, "checks.json"), JSON.stringify({ engine, checks, errors, missingAssets, note: "UI fixtures; not audio evidence" }, null, 2));
  console.log(JSON.stringify({ engine, passed: true, layouts: checks.length, catalog: 180 }));
} finally {
  await browser.close();
  await local?.stop();
}
