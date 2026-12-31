import assert from "node:assert/strict";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// Offline test of the shipped bundle. No user profile, real audio or production traffic.
const engine = process.argv[2] || "webkit";
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const server = await startTestPreviewServer();
let browser;
try {
  browser = await pw[engine].launch({ args: engine === "chromium" ? ["--mute-audio"] : [] });
  const mobile = engine === "webkit";
  const viewport = mobile ? { width: 393, height: 852 } : { width: 1366, height: 880 };
  const errors = [], hits = [];
  const origin = new URL(server.baseUrl).origin;
  // A reload can reuse a preloaded stylesheet in Safari, bypassing the fault injection.
  async function newTestPage(blockedAsset = "") {
    let blocked = false;
    const context = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile, hasTouch: mobile, locale: "pt-BR", serviceWorkers: "block" });
    await context.route("**/*", route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== origin || req.resourceType() === "media") return route.abort();
      if (blockedAsset && url.pathname === "/" + blockedAsset) {
        blocked = true;
        return route.abort();
      }
      hits.push(url.pathname);
      if (url.pathname.startsWith("/api/")) {
        return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0,
          period: "day", source: "apple_music", updatedAt: new Date().toISOString() } });
      }
      return route.continue();
    });
    await context.addInitScript(() => {
      const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (destination, ...args) {
        if (destination !== this.context.destination) return connect.call(this, destination, ...args);
        return destination;
      };
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", err => errors.push(err.message));
    await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
    if (blockedAsset) assert.ok(blocked, blockedAsset);
    return page;
  }
  const page = await newTestPage();
  const privacy = page.locator("#privacyEssentialBtn");
  if (await privacy.isVisible()) await privacy.click();
  await page.locator("#topSwipeSurpriseBtn").waitFor();
  const overlay = page.locator("#searchOverlay");
  await page.waitForFunction(() => document.documentElement.classList.contains("sonic-web-refresh"));
  const start = await page.evaluate(async () => {
    let started = false, shown = false;
    const node = document.getElementById("searchOverlay");
    const watch = new MutationObserver(() => { if (!node.classList.contains("hidden")) shown = true; });
    watch.observe(node, { attributes: true, attributeFilter: ["class"] });
    const run = withSearchOverlay("Test", () => { started = true; return 7; });
    const inline = started;
    const result = await run;
    await new Promise(resolve => setTimeout(resolve, 250));
    watch.disconnect();
    return { inline, result, shown };
  });
  assert.deepEqual(start, { inline: true, result: 7, shown: false });
  await page.evaluate(() => {
    window.pendingSelection = withSearchOverlay("Test", update => new Promise(resolve => {
      window.endSelection = resolve;
      window.reportStage = update;
      update(15, t("searchOverlayCatalog"));
    }), { style: "full_on_morning" });
  });
  await overlay.waitFor();
  assert.equal(await overlay.getAttribute("data-search-stage"), "1");
  assert.match(await page.locator("#searchTitle").textContent(), /Full.On Morning/i);
  async function checkStudioPalette(panel = overlay) {
    for (const selector of [".search-progress-track", ".search-visual", ".search-stage-list"]) {
      assert.equal(await panel.locator(selector).isVisible(), false, selector);
    }
    const disc = panel.locator(".studio-press");
    assert.ok(await disc.isVisible());
    assert.equal(await disc.evaluate(el => getComputedStyle(el).color), "rgb(255, 101, 75)");
    assert.equal(await panel.locator(".search-stage-label").evaluate(el => getComputedStyle(el).color), "rgb(255, 129, 107)");
  }
  await checkStudioPalette();
  // The web loader should also work independently of the deferred shell.
  await page.evaluate(() => document.documentElement.classList.remove("sonic-web-refresh"));
  await checkStudioPalette();
  await page.evaluate(() => document.documentElement.classList.add("sonic-web-refresh"));
  await page.evaluate(() => window.reportStage(32, t("searchOverlayCatalog")));
  await page.waitForTimeout(500);
  assert.equal(await overlay.getAttribute("data-search-stage"), "2");
  await checkStudioPalette();
  if (process.env.SONIC_LOADING_SHOT) await page.screenshot({ path: process.env.SONIC_LOADING_SHOT, scale: "css" });
  const arm = () => overlay.locator(".press-needle").evaluate(el => getComputedStyle(el).transform);
  const before = await arm();
  await page.evaluate(() => window.reportStage(70, t("searchOverlayGenerating")));
  await page.waitForFunction(t => getComputedStyle(document.querySelector(".press-needle")).transform !== t, before);
  assert.equal(await overlay.getAttribute("data-search-stage"), "3");
  await checkStudioPalette();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  await page.evaluate(() => window.reportStage(90, t("searchOverlayFinishing")));
  assert.equal(await overlay.getAttribute("data-search-stage"), "4");
  await checkStudioPalette();
  await page.setViewportSize({ width: 320, height: 510 });
  assert.equal(await overlay.evaluate(n => n.scrollWidth > n.clientWidth), false);
  assert.equal(await overlay.evaluate(n => n.getAnimations({ subtree: true }).filter(a => a.playState === "running").length), 0);
  const state = await page.evaluate(async () => {
    try { await withSearchOverlay("Test", () => { throw Error("fixture"); }); }
    catch (error) { if (error.message !== "fixture") throw error; }
    const visible = () => !!document.getElementById("searchOverlay").offsetHeight;
    const nested = visible();
    window.endSelection(true);
    await window.pendingSelection;
    return { nested, done: !visible() };
  });
  assert.deepEqual(state, { nested: true, done: true });
  await page.setViewportSize(viewport);
  await page.waitForFunction(() => document.querySelector("#webStylePicker summary img") &&
    [...document.querySelectorAll("#webStylePicker summary img, #discoverQuickGenres img, .sonic-credit-logo")]
      .filter(img => img.loading !== "lazy" || img.getBoundingClientRect().top < innerHeight)
      .every(img => img.complete && img.naturalWidth));
  assert.equal(await page.evaluate(() => scrollY), 0, "Content should be ready before scrolling");
  assert.equal(hits.filter(url => url === "/api/discover-trends").length, 1);
  assert.equal(hits.filter(url => url === "/app.min.js").length, 1);
  const startButton = page.locator("#topSwipeSurpriseBtn");
  await page.keyboard.press("Tab");
  await startButton.evaluate(el => el.focus({ preventScroll: true }));
  const ring = await startButton.evaluate(el => {
    const style = getComputedStyle(el);
    return [el.matches(":focus-visible"), style.backgroundColor, style.outlineStyle,
      style.outlineColor === style.color, parseFloat(style.outlineWidth), parseFloat(style.outlineOffset)];
  });
  assert.deepEqual(ring.slice(0, 4), [true, "rgb(255, 101, 75)", "solid", true]);
  assert.ok(ring[4] >= 2 && ring[5] <= -ring[4], "Keep the focus ring inside the clipped swipe area");
  // Safari defers distant group art until it approaches the viewport.
  // Cover every group while scrolling instead of forcing all downloads at boot.
  for (const img of await page.locator("#webStylePicker summary img").all()) {
    if (await img.evaluate(el => !el.complete || !el.naturalWidth)) {
      await img.scrollIntoViewIfNeeded();
      await page.waitForFunction(el => el.complete && el.naturalWidth > 0, await img.elementHandle());
    }
    assert.ok(await img.evaluate(el => el.naturalWidth > 0));
  }
  if (mobile) await page.evaluate(() => { document.querySelector("#webStylePicker details[data-style-group]").open = true; });
  const icon = page.locator("#webStylePicker button[data-web-picker-style] img").first();
  await icon.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector("#webStylePicker button[data-web-picker-style] img")?.naturalWidth > 0);
  assert.deepEqual(await icon.evaluate(n => [n.naturalWidth, getComputedStyle(n).objectFit, n.width]), [864, "none", 44]);
  assert.equal(hits.filter(url => url.includes("ink-thumbnails-")).length, 1);
  assert.ok(hits.filter(url => url.includes("/v1/ink/")).length <= 1, "Only the daily pick can require a full illustration");
  // A late shell or a missing stylesheet must not expose the native search UI.
  for (const asset of ["release-flags.js", "styles.min.css", "web-visual-refresh.css", "web-visual-refresh.js", "discovery-experience.js"]) {
    const page = await newTestPage(asset);
    const overlay = page.locator("#searchOverlay");
    assert.equal(await overlay.isVisible(), false, "Search must stay hidden at startup without " + asset);
    const brand = await page.locator("#heroLogoBtn .hero-logo-mark").evaluate(el => getComputedStyle(el).filter);
    assert.ok(brand.includes("studio-wordmark"), asset);
    if (asset === "release-flags.js") {
      const flags = await page.evaluate(() => {
        const { socialV2, premiumPromotion, publicProfiles, friends } = document.documentElement.dataset;
        return [socialV2, premiumPromotion, publicProfiles, friends];
      });
      assert.deepEqual(flags, ["false", "false", "false", "false"]);
    }
    await page.waitForFunction(() => typeof withSearchOverlay === "function");
    await page.evaluate(() => {
      window.searchTest = withSearchOverlay("Test", () => new Promise(resolve => { window.endTest = resolve; }));
    });
    await overlay.waitFor();
    await checkStudioPalette(overlay);
    const centered = await overlay.evaluate(el => {
      const { left, right, top, bottom } = el.querySelector(".studio-press").getBoundingClientRect();
      return getComputedStyle(el).position === "fixed" && left >= 0 && top >= 0 &&
        right <= innerWidth + 1 && bottom <= innerHeight + 1 && Math.abs((left + right) / 2 - innerWidth / 2) < 2;
    });
    assert.ok(centered, "Keep the record visible and centered without " + asset);
    await page.evaluate(async () => { window.endTest(); await window.searchTest; });
    await overlay.waitFor({ state: "hidden" });
    await page.context().close();
  }
  // Check the streaming first paint before the intro's status script and shell.
  await page.evaluate(() => {
    document.documentElement.classList.remove("sonic-web-refresh");
    document.getElementById("introScreen").classList.remove("web-opening", "hidden");
  });
  const css = (p, selector, property, pseudo = null) =>
    p.locator(selector).evaluate((el, [key, pseudo]) => getComputedStyle(el, pseudo)[key], [property, pseudo]);
  assert.equal(await css(page, "body", "backgroundColor"), "rgb(17, 17, 20)");
  assert.equal(await css(page, ".floating-sonic-layer", "display"), "none");
  assert.equal(await css(page, "#introScreen .intro-card", "backgroundImage"), "none");
  assert.match(await css(page, "#introScreen .intro-logo-mark", "filter"), /studio-wordmark/);
  await page.context().close();

  const accent = "rgb(255, 129, 107)";
  for (const missing of ["", "news-visual-refresh.css", "dj-visual-refresh.css"]) {
    const tabPage = await newTestPage(missing);
    const consent = tabPage.locator("#privacyEssentialBtn");
    if (await consent.isVisible()) await consent.click();
    await tabPage.locator("#topSwipeSurpriseBtn").waitFor();
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await tabPage.route("**/api/news-editor**", async route => {
      await gate;
      await route.fulfill({ json: { ok: true, articles: [] } });
    });
    try {
      for (const tab of ["library", "djs", "tv", "news", "profile", "discover"]) {
        const selector = '#appTabBar [data-app-tab-target="' + tab + '"]';
        const control = tabPage.locator(selector);
        if (mobile) await control.tap();
        else await control.click();
        assert.equal(await control.getAttribute("aria-pressed"), "true", tab);
        assert.match(await css(tabPage, selector, "webkitTapHighlightColor"), /^rgba\(255, 129, 107, /, tab);
        const panels = await tabPage.locator("#appContent > .app-tab-panel.active:visible").evaluateAll(rows =>
          rows.map(el => ({ id: el.id, opacity: getComputedStyle(el).opacity, animation: getComputedStyle(el).animationName })));
        assert.ok(panels.length && panels.every(o => o.opacity === "1" && !o.animation.includes("fade-up")), JSON.stringify(panels));
        if (tab === "djs") {
          await tabPage.evaluate(() => setDjPreviewRecovery({ visible: true, tone: "loading" }));
          const back = await css(tabPage, "#djPreviewRecovery", "backgroundImage");
          if (missing === "dj-visual-refresh.css") assert.equal(back, "none");
          else assert.match(back, /^radial-gradient\(.*rgb\(80, 41, 32\).*70%\)/);
          assert.equal(await css(tabPage, "#djPreviewRecovery .dj-preview-recovery-pulse", "borderTopColor"), accent);
          await tabPage.evaluate(() => setDjPreviewRecovery({ visible: false }));
        }
        if (tab === "news") {
          await tabPage.locator("#dailyNewsPanel[data-edition-pending]").waitFor();
          assert.equal(await css(tabPage, "#sonicEditorialStatus", "color"), accent);
          assert.equal(await css(tabPage, "#dailyNewsProgressFill", "backgroundColor"), accent);
          assert.equal(await css(tabPage, "#dailyNewsProgressFill", "backgroundImage"), "none");
          assert.equal(await css(tabPage, "#dailyNewsPanel", "content", "::before"), "none");
          assert.equal(await tabPage.locator("#dailyNewsList").isVisible(), false);
          release();
          await tabPage.locator("#dailyNewsPanel[data-edition-pending]").waitFor({ state: "detached" });
        }
        if (tab === "profile") {
          for (const selector of ["#spiritCollectibleGenerationFill", "#weeklyHighlightsProgress"]) {
            assert.equal(await css(tabPage, selector, "backgroundColor"), accent);
            assert.equal(await css(tabPage, selector, "backgroundImage"), "none");
          }
        }
      }
      await tabPage.evaluate(() => {
        document.getElementById("networkStatusBanner").classList.add("is-online");
        document.getElementById("authGoogleBtn").classList.add("is-primary-provider");
      });
      for (const selector of ["#networkStatusBanner", "#authGoogleBtn", "#authAppleBtn"]) {
        assert.equal(await css(tabPage, selector, "backgroundImage"), "none", selector);
      }
    } finally {
      release();
      await tabPage.context().close();
    }
  }
  assert.deepEqual(errors, []);
  console.log(engine, "PASS: instant/slow/nested searches, Studio colors and focus, real phases, reduced motion, gallery, first-scroll assets, six tabs, pending news and DJ player, login and profile");
} finally {
  await browser?.close();
  await server.stop();
}
