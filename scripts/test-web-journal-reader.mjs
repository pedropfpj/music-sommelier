// SONIC_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/test-web-journal-reader.mjs
// Optional: SONIC_BROWSER_ENGINE=chromium, SONIC_TEST_BUNDLE=1.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const engine = process.env.SONIC_BROWSER_ENGINE || "webkit";
const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const source = process.env.SONIC_TEST_BUNDLE === "1" ? null : await readFile(new URL("../app.js", import.meta.url), "utf8");

// The weekly feed repeats the lead paragraph and each URL (Ouvir, Fonte, relatedLinks).
const releases = [
  ["Gui Boratto — Chromophobia", "https://guiboratto.bandcamp.com/album/chromophobia",
    "Techno / house · Lançado em 2007-02-26",
    "A estreia na Kompakt aproxima a produção brasileira do techno de Colônia. Comece pelos acordes de Beautiful Life."],
  ["Kaitlyn Aurelia Smith — EARS", "https://kaitlynaureliasmith.bandcamp.com/album/ears",
    "Electronic · Lançado em 2016-04-01",
    "A síntese modular abre espaço para as madeiras e a voz. Repare nas camadas que se alternam ao longo do disco."],
  ["Spacecraft — To the Heavens as Stars", "https://spacecraft.bandcamp.com/album/to-the-heavens-as-stars",
    "Ambient / space ambient · Lançado em 2026-12-11",
    "A seleção termina com uma passagem pelo ambient. Na última faixa, os sons mais baixos aparecem aos poucos."]
];
const extra = { label: "Site do artista", url: "https://guiboratto.bandcamp.com/" };
const excerpt = "Da pista ao ambient, três discos para ouvir esta semana.";
const article = {
  id: "d8461e4a-a167-46e0-b6d8-19a9f87559b2",
  slug: "sonic-search-recomenda-2026-12-17",
  title: "Sonic Search Recomenda · 2026-12-17",
  authorName: "Sonic Search",
  category: "Sonic Search Recomenda",
  publishedAt: "2026-12-17T12:05:50.958+00:00",
  excerpt,
  body: [
    excerpt, "## Recomendações da semana",
    ...releases.flatMap(([name, url, meta, note], i) => [
      "## " + (i + 1) + ". " + name, meta, note, "Ouvir: " + url, "Fonte: " + url
    ]),
    "2026-12-11 — 2026-12-17 · Toda quinta-feira, uma nova seleção de descobertas e lançamentos verificados."
  ].join("\n\n"),
  serviceInfo: { relatedLinks: [...releases.map(([name, url]) => ({ label: "Ouvir: " + name, url })), extra] }
};

// Check actual text runs, including nested labels on backgrounds with alpha.
async function inspectReader(dialog) {
  await document.fonts.ready;
  await Promise.all(dialog.getAnimations().map(animation => animation.finished.catch(() => {})));
  const close = dialog.querySelector("#sonicNewsReaderClose");
  const article = dialog.querySelector("article");
  const problems = new Set();
  // The screen-reader-only publication label is intentionally clipped to 1 × 1.
  const clipped = el => el.clientWidth === 1 && el.clientHeight === 1 && getComputedStyle(el).clipPath !== "none";
  const texts = [];
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    if (!node.textContent.trim() || clipped(node.parentElement) || getComputedStyle(node.parentElement).visibility !== "visible") continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    if (range.getClientRects().length) texts.push(range);
  }

  // Composite CSS backgrounds from the reader down to each text node.
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  function luminance() {
    const rgb = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).map(n => n / 255)
      .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  }
  function paint(color) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
  }
  let minContrast = Infinity;
  for (const el of new Set(texts.map(range => range.startContainer.parentElement))) {
    const style = getComputedStyle(el);
    const layers = [];
    for (let p = el; p && dialog.contains(p); p = p.parentElement) layers.unshift(getComputedStyle(p).backgroundColor);
    ctx.clearRect(0, 0, 1, 1);
    layers.forEach(paint);
    const before = luminance();
    paint(style.color);
    const after = luminance();
    const contrast = (Math.max(before, after) + 0.05) / (Math.min(before, after) + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.67 && parseFloat(style.fontWeight) >= 700);
    if (contrast < (large ? 3 : 4.5)) problems.add("contrast " + contrast.toFixed(2) + " for " + (el.id || el.tagName));
    minContrast = Math.min(minContrast, contrast);
  }

  const scroller = dialog.querySelector(".sonic-news-reader-sheet");
  const max = scroller.scrollHeight - scroller.clientHeight;
  if (max <= 1) throw new Error("Fixture no longer exercises vertical scrolling");
  const width = dialog.getBoundingClientRect();
  for (const el of new Set([dialog, scroller, article, ...article.querySelectorAll("*")])) {
    if (el.clientWidth && !clipped(el) && el.scrollWidth > el.clientWidth + 1) {
      problems.add("horizontal overflow at " + (el.id || el.className || el.tagName) + " " + el.scrollWidth + "/" + el.clientWidth);
    }
  }
  for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
    scroller.scrollTo({ top: Math.round(max * progress), behavior: "instant" });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const button = close.getBoundingClientRect();
    if (!scroller.contains(close) && button.bottom > scroller.getBoundingClientRect().top + 1) {
      problems.add("close control overlaps reading surface");
    }
    if (button.top < 0 || button.bottom > innerHeight || button.left < 0 || button.right > innerWidth ||
        !close.contains(document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2))) {
      problems.add("close control unavailable at " + progress);
    }
    for (const text of texts) {
      for (const rect of text.getClientRects()) {
        if (rect.left < width.left - 1 || rect.right > width.right + 1) problems.add("text crosses reader edge");
        const left = Math.max(rect.left, button.left), right = Math.min(rect.right, button.right);
        const top = Math.max(rect.top, button.top), bottom = Math.min(rect.bottom, button.bottom);
        if (right - left < 1 || bottom - top < 1) continue;
        // Text scrolled behind an opaque sticky toolbar isn't visible under the button.
        const behind = document.elementsFromPoint((left + right) / 2, (top + bottom) / 2).find(el => !close.contains(el));
        if (behind === text.startContainer.parentElement) problems.add("close covers " + behind.tagName + " at " + progress);
      }
    }
  }
  if (scroller.scrollTop < max - 2) problems.add("end of article unreachable");
  return { minContrast: minContrast.toFixed(2), problems: [...problems] };
}

async function checkReader(browser, baseUrl, viewport) {
  const mobile = viewport.width < 600;
  const page = await browser.newPage({
    viewport, isMobile: mobile, hasTouch: mobile, locale: "pt-BR",
    serviceWorkers: "block", reducedMotion: "reduce"
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(12_000);
  try {
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== baseUrl || route.request().resourceType() === "media") return route.abort();
      if (source && url.pathname === "/app.min.js") return route.fulfill({ contentType: "application/javascript", body: source });
      if (url.pathname === "/api/news-editor") {
        return route.fulfill({ json: { ok: true, articles: [article], pagination: { hasMore: false } } });
      }
      if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [] } });
      return route.continue();
    });
    await page.goto(baseUrl + "/?visitor=1&lang=pt&tab=news", { waitUntil: "domcontentloaded" });
    const cover = page.locator("#sonicEditorialLatest .sonic-editorial-card");
    await cover.waitFor();
    const consent = page.locator("#privacyEssentialBtn");
    if (await consent.isVisible()) await consent.click();
    await cover.click();
    const reader = page.locator("dialog#sonicNewsReader[open]");
    await reader.waitFor();
    const normal = await reader.evaluate(inspectReader);
    const text = (await reader.innerText()).replace(/\s+/g, " ");
    assert.deepEqual(normal.problems, [], engine + " " + viewport.width);
    assert.equal(text.split(excerpt).length, 2, "Lead should appear once");
    assert.doesNotMatch(text, /https?:\/\//i, "Display labels instead of raw URLs");
    for (const [name, url, , note] of releases) {
      assert.ok(name.split(" — ").every(part => text.includes(part)) && text.includes(note), "Missing recommendation: " + name);
      assert.equal(await reader.locator('#sonicNewsReaderBody a[href="' + url + '"]').count(), 1, "Listening link should stay with its review");
    }

    const links = await reader.locator("a[href]").evaluateAll(anchors => anchors.map(a => ({
      url: a.href, visible: a.getClientRects().length > 0, label: a.innerText.trim(),
      safe: a.protocol === "https:" && a.target === "_blank" && a.relList.contains("noopener")
    })));
    const expected = article.serviceInfo.relatedLinks.map(link => link.url).sort();
    assert.deepEqual(links.map(link => link.url).sort(), expected, "One link per URL, including footer-only links");
    for (const link of links) assert.ok(link.safe && link.visible && link.label, JSON.stringify(link));

    const size = reader.locator("#sonicNewsReaderSize");
    const paragraph = reader.locator("#sonicNewsReaderBody p").filter({ hasText: releases[0][3] }).first();
    const fontSize = () => paragraph.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    const original = await fontSize();
    assert.equal(await size.getAttribute("aria-pressed"), "false");
    await size.click();
    assert.equal(await size.getAttribute("aria-pressed"), "true");
    const large = await reader.evaluate(inspectReader);
    assert.ok(await fontSize() > original, "Larger text control should increase paragraph size");
    assert.deepEqual(large.problems, [], engine + " " + viewport.width + " enlarged");
    await reader.locator("#sonicNewsReaderClose").click();
    await reader.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log(engine, viewport.width, "OK", links.length, "links, minimum contrast", normal.minContrast, large.minContrast);
  } finally {
    await page.close();
  }
}

const preview = await startTestPreviewServer();
let browser;
try {
  browser = await playwright[engine].launch({
    headless: true,
    ...(engine === "chromium" ? { args: ["--mute-audio"], executablePath: process.env.SONIC_CHROMIUM_EXECUTABLE } : {})
  });
  for (const viewport of [{ width: 320, height: 568 }, { width: 393, height: 852 }, { width: 1440, height: 960 }]) {
    await checkReader(browser, preview.baseUrl, viewport);
  }
} finally {
  await browser?.close();
  await preview.stop();
}
