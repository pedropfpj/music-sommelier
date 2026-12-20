import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const { chromium } = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const app = process.env.SONIC_TEST_BUNDLE === "1" ? null : await readFile(new URL("../app.js", import.meta.url));
const articles = [
  { id: "latest", title: "Música eletrônica em dezembro", category: "Radar", publishedAt: "2026-12-17T12:30:00Z", excerpt: "Uma semana de descobertas.", body: "A cena brasileira." },
  { id: "body", title: "Festival de fim de ano", city: "São Paulo", category: "Pista", publishedAt: "2026-12-10T12:30:00Z", body: "Entre os shows de dezembro está Teto Preto, com um novo repertório." },
  { id: "lineup", title: "Noite especial", city: "Curitiba", category: "Pista", publishedAt: "2026-12-08T10:30:00Z", body: "Atrações no palco sul.", lineup: [{name: "Música Cósmica", role: "DJ"}] }
];
const items = [{ title: "Techno e música eletrônica em São Paulo", source: "Alataj", publishedAt: new Date().toISOString(), url: "https://example.org/techno", summary: "A cena das pistas brasileiras." }];
const preview = await startTestPreviewServer();
const browser = await chromium.launch({ headless: true, args: ["--mute-audio"] });

async function run(width, mode) {
  const page = await browser.newPage({ viewport: { width, height: 876 }, serviceWorkers: "block", locale: "pt-BR" });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(to, ...args) {
      if (to === this.context.destination) return to;
      return connect.call(this, to, ...args);
    };
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException("No playback", "NotAllowedError"));
  });
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== preview.baseUrl || request.resourceType() === "media") return route.abort();
    if (app && url.pathname === "/app.min.js") return route.fulfill({ contentType: "text/javascript", body: app });
    if (url.pathname === "/api/news-editor") {
      await gate;
      if (mode === "failure") return route.fulfill({ status: 503, json: { ok: false } });
      return route.fulfill({ json: { ok: true, articles } });
    }
    if (url.pathname === "/api/news-feed") return route.fulfill({ json: { ok: true, items } });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, items: [], enabled: false } });
    return route.continue();
  });
  try {
    await page.goto(preview.baseUrl + "/?visitor=1&lang=pt&tab=news", { waitUntil: "domcontentloaded" });
    const radar = page.locator('#dailyNewsList .daily-news-link[href="https://example.org/techno"]');
    await radar.waitFor({state: "attached"});
    const consent = page.locator("#privacyEssentialBtn");
    if (await consent.isVisible()) await consent.click();
    await page.evaluate(() => document.fonts.ready);
    const measure = () => radar.evaluate(link => {
      const r = link.getBoundingClientRect();
      return { y: r.top, visible: r.width > 0 && getComputedStyle(link).visibility === "visible" };
    });
    const before = await measure();
    if (mode !== "timeout") release();
    await radar.waitFor();
    const top = await measure();
    if (mode === "timeout") release();
    await page.waitForTimeout(400);
    const after = await measure();
    console.log(width, mode, "radar", before, top, after);
    if (mode === "success") {
      await page.locator("#sonicEditorialLatest .sonic-editorial-card").waitFor();
      await page.locator("#sonicEditorialArchive > summary").click();
      for (const [query, id] of [["sao paulo","body"], ["TETO PRETO","body"], ["musica cosmica","lineup"], ["xyz987", null]]) {
        await page.locator("#sonicEditorialArchiveFilter").fill(query);
        const found = await page.locator("#sonicEditorialArchiveList [data-sonic-article-id]:visible").evaluateAll(els => els.map(el => el.dataset.sonicArticleId));
        assert.deepEqual(found, id ? [id] : [], query);
      }
      await page.locator("#sonicEditorialArchiveFilter").fill("Teto Preto");
      await page.locator('#sonicEditorialArchiveList [data-sonic-article-id="body"]').click();
      assert.match(await page.locator("#sonicNewsReader[open] #sonicNewsReaderBody").innerText(), /Teto Preto/);
      for (const pressed of ["true","false"]) {
        await page.locator("#sonicNewsReaderSize").click();
        assert.equal(await page.locator("#sonicNewsReaderSize").getAttribute("aria-pressed"), pressed);
      }
      await page.locator("#sonicNewsReaderClose").click();
      assert.equal(await page.locator("#sonicNewsReader").isVisible(), false);
    } else {
      assert.equal(await page.locator("#sonicEditorialLatest .sonic-editorial-card").count(), 0);
      assert.equal(await page.locator("#sonicEditorialStatus.is-error").isVisible(), true);
    }
    assert.equal(before.visible, false, "Radar must not be clickable in place of a pending cover");
    assert(Math.abs(top.y - after.y) < 1, "Loading bar removal or late edition shifted radar links");
    assert.deepEqual(errors, []);
  } finally {
    release();
    await page.close();
  }
}
try {
  await run(393, "success");
  await run(1440, "success");
  await run(320, "failure");
  await run(393, "timeout");
} finally {
  await browser.close();
  await preview.stop();
}
