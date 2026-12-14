import assert from "node:assert/strict";
import webGenres from "../web-genres.js";
import {assertStyleCatalogContract,EXPECTED_WEB_STYLE_IDS,EXPECTED_WEB_GROUP_COUNT} from "./style-catalog-contract.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const engine = process.argv[2] || "chromium";
const origin = process.env.SONIC_VISUAL_ORIGIN || "";
const local = origin ? null : await startTestPreviewServer();
const base = origin || local.baseUrl;
const out = path.resolve(process.env.SONIC_VISUAL_OUTPUT || ".vercel/visual-refresh-20261209/ui", engine);
await fs.mkdir(out, { recursive: true });
const browser = await playwright[engine].launch();
const checks = [], cardChecks = [], genreChecks = [], errors = [], missingAssets = [];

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
    const context = await browser.newContext({ viewport: { width, height: width === 844 ? 390 : width === 320 ? 568 : width === 393 ? 740 : 960 }, locale: "pt-BR", reducedMotion: "reduce", colorScheme: "light", serviceWorkers: "block" });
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
    await page.locator('#discoverQuickGenres').waitFor();
    if (width <= 393) {
      const entrance = await page.evaluate(() => {
        const action = document.getElementById('topSwipeSurpriseBtn').getBoundingClientRect();
        return { height: innerHeight, actionBottom: action.bottom, hintVisible: document.getElementById('swipeHeroHint').getClientRects().length > 0, cardVisible: document.getElementById('topSwipeCard').getClientRects().length > 0 };
      });
      assert.ok(entrance.hintVisible && !entrance.cardVisible && entrance.actionBottom <= entrance.height - 12, `First listening action must fit on a small phone: ${JSON.stringify(entrance)}`);
    }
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
      if ([393, 1440].includes(width)) {
        await page.locator('#appTabBar [data-app-tab-target="discover"]').click();
        await page.locator('#discoverGenreSearch').fill('');
        for (const group of webGenres.groups) {
          await page.locator('#webStyleCategory').selectOption(group.id);
          assert.equal(await page.locator(`#webStyleCategory option[value="${group.id}"]`).textContent(), group.labels[lang]);
          const actual = await page.locator('#webStylePicker button[data-web-picker-style]:visible').evaluateAll(nodes => nodes.map(node => ({ id: node.dataset.webPickerStyle, text: node.textContent })));
          assert.deepEqual(actual.map(row => row.id).sort(), group.styles.map(style => style.id).sort(), `${width}/${lang}/${group.id}: category must contain exactly its own styles`);
          for (const style of group.styles) assert.equal(actual.find(row => row.id === style.id)?.text, style.labels[lang]);
        }
        await page.locator('#webStyleCategory').selectOption('');
        const quickGroups = ['psytrance', 'techno', 'house', 'hip_hop_rap', 'reggae_dub', 'rock_wave'];
        assert.deepEqual(await page.locator('[data-quick-genre]').evaluateAll(nodes => nodes.map(node => node.dataset.quickGenre)), quickGroups);
        const styleBeforeBrowsing = await page.locator('#style').inputValue();
        for (const id of quickGroups) {
          await page.locator(`[data-quick-genre="${id}"]`).click();
          assert.equal(await page.locator('#webStyleCategory').inputValue(), id);
          assert.equal(await page.locator('#style').inputValue(), styleBeforeBrowsing, 'Browsing a genre must not silently play or select a subgenre');
          assert.equal(await page.locator('[data-quick-genre][aria-pressed="true"]').count(), 1);
          assert.deepEqual(await page.locator('.web-style-picker__group:not([hidden])').evaluateAll(nodes => nodes.map(node => node.dataset.styleGroup)), [id]);
          if (id === 'psytrance') assert.equal(await page.locator('#webStylePicker [data-web-picker-style="psycore"]').isVisible(), true);
        }
        await page.locator('#webStyleCategory').selectOption('');
        for (const [query, id] of [['rap nacional', 'rap_brasileiro'], ['roots reggae', 'roots_reggae'], ['reggaetón', 'reggaeton'], ['Bossa Nova', 'bossa_nova']]) {
          await page.locator('#discoverGenreSearch').fill(query);
          await page.locator(`#discoverGenreResults button[data-discover-style="${id}"]`).waitFor({ state: 'visible' });
          const found = await page.locator('#discoverGenreResults button[data-discover-style]:visible').evaluateAll(nodes => nodes.map(node => node.dataset.discoverStyle));
          assert.equal(found[0], id, `${lang}: exact configured alias must rank first`);
          assert.ok(!found.includes('trap') && !found.includes('dub_techno'), `${lang}: new genre alias must not collide with electronic Trap/Dub Techno`);
        }
        await page.locator('#discoverGenreSearch').fill('');
        genreChecks.push({ width, lang, groups: webGenres.groups.length, styles: webGenres.groups.flatMap(group => group.styles).length, passed: true });
      }
    }
    await page.locator('#appTabBar [data-app-tab-target="discover"]').click();
    const catalog = await page.locator("#webStylePicker button[data-web-picker-style]").evaluateAll(nodes => nodes.map(n => n.dataset.webPickerStyle));
    assertStyleCatalogContract(catalog);
    assert.equal(await page.locator("#webStylePicker details.web-style-picker__group").count(), EXPECTED_WEB_GROUP_COUNT);
    if (width > 760) assert.equal(await page.locator("#webStylePicker details.web-style-picker__group[open]").count(), EXPECTED_WEB_GROUP_COUNT);
    const pickerTargets = await page.locator('#discoverGenreSearch, #webStyleCategory, #webStylePicker details.web-style-picker__group > summary:visible, #webStylePicker button[data-web-picker-style]:visible').evaluateAll(nodes => nodes.map(n => ({ id: n.id || n.dataset.webPickerStyle, height: n.getBoundingClientRect().height })));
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
    // Render an actual eligible catalog recording through the real renderer.
    // Providers remain offline: this verifies populated layout, never playback.
    await page.waitForFunction(() => !discoveryActionBusy());
    await page.evaluate(() => {
      const track = CURATED_FRIENDLY_OPENING_TRACKS.find(isTrackEligibleForRecommendation);
      if (!track) throw new Error('No eligible catalog fixture');
      stopPlaybackForFeedbackTransition('populated_layout_fixture');
      setActiveAppTab('discover');
      firstRecommendationCompleted = true;
      restoreRecommendationSurfaceSnapshot({ track, prefs: normalizeRecommendationPrefs({ style: track.style }), discovery: null }, { restartPreview: false });
    });
    for (const lang of ['pt', 'en', 'es']) {
      await page.evaluate(value => setLanguage(value), lang);
      await page.locator('#topSwipeCard + .swipe-hero-actions').evaluate(node => node.scrollIntoView({ block: 'end', behavior: 'instant' }));
      await page.waitForFunction(() => getComputedStyle(topSwipeSurpriseBtn).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(topSwipeLikeBtn).backgroundColor === 'rgb(70, 220, 210)', undefined, { timeout: 2500 });
      const actions = await page.locator('#topSwipePassBtn,#topSwipeLikeBtn,#topSwipeSurpriseBtn').evaluateAll(nodes => Object.fromEntries(nodes.map(node => {
        const r = node.getBoundingClientRect(), s = getComputedStyle(node);
        return [node.id, { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, background: s.backgroundColor, display: s.display }];
      })));
      const pass = actions.topSwipePassBtn, like = actions.topSwipeLikeBtn, next = actions.topSwipeSurpriseBtn;
      const detail = JSON.stringify({ width, lang, actions });
      assert.ok(Object.values(actions).every(r => r.display !== 'none' && r.width >= 43.9 && r.height >= 43.9 && r.left >= -1 && r.right <= width + 1), detail);
      assert.ok(Math.abs(pass.top - like.top) <= 1 && pass.right <= like.left + 1, `Votes must share a row without overlap: ${detail}`);
      assert.ok(next.top >= Math.max(pass.bottom, like.bottom) + 5, `Next track must be on its own row: ${detail}`);
      assert.ok(next.width < pass.width + like.width, `Next track is a compact secondary action: ${detail}`);
      assert.equal(like.background, 'rgb(70, 220, 210)', detail);
      assert.equal(pass.background, 'rgba(0, 0, 0, 0)', detail);
      assert.equal(next.background, 'rgba(0, 0, 0, 0)', detail);
      if (lang === 'pt' && [393, 1440].includes(width)) await page.screenshot({ path: path.join(out, `populated-${width}.png`) });
      cardChecks.push({ width, lang, passed: true });
    }
    await context.close();
  }
  assert.deepEqual(errors, []); assert.deepEqual(missingAssets, []);
  await fs.writeFile(path.join(out, "checks.json"), JSON.stringify({ engine, checks, cardChecks, genreChecks, expectedStyles: EXPECTED_WEB_STYLE_IDS.length, expectedGroups: EXPECTED_WEB_GROUP_COUNT, errors, missingAssets, note: "UI fixtures; not audio evidence" }, null, 2));
  console.log(JSON.stringify({ engine, passed: true, layouts: checks.length, populatedLayouts: cardChecks.length, catalog: EXPECTED_WEB_STYLE_IDS.length, groups: EXPECTED_WEB_GROUP_COUNT }));
} finally {
  await browser.close();
  await local?.stop();
}
