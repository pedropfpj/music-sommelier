import assert from "node:assert/strict";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const playwright = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const engine = process.env.SONIC_BROWSER_ENGINE || "chromium";
const periods = ["day", "week", "month", "quarter"];
const localizedSearch = {
  pt: ["rock psicodelico", "psychedelic_rock", "Rock psicodélico"],
  en: ["post punk", "post_punk", "Post-punk"],
  es: ["rock clasico", "classic_rock", "Rock clásico"]
};
const section = "#discoverTrends";
const heading = `${section} [data-trends-heading]`;
const results = `${section} [data-trends-results]`;
const status = `${section} [data-trends-status]`;
const source = `${section} [data-trends-source]`;
const catalogTrack = {
  id: "1772767443", title: "Caged Bird (Full Vocal Media Mix)", artist: "Kerri Chandler & Nae",
  url: "https://music.apple.com/br/song/1772767443",
  artworkUrl: null, listenCount: null
};
const listeningTrack = {
  id: "42a5cb17-6346-4450-bf91-4e3908d4483d", artist: "Fixture Artist",
  url: "https://listenbrainz.org/track/42a5cb17-6346-4450-bf91-4e3908d4483d/",
  artworkUrl: null, listenCount: 240
};
const quarterlyArtwork = "https://is1-ssl.mzstatic.com/image/thumb/sonic-test/cover.jpg/100x100bb.jpg";
const quarterlyFallback = "https://coverartarchive.org/release/sonic-test/front-250";
const noPreviewTrack = {
  id: "8bd89f32-6434-4311-82bd-d4f82198820a", title: "Fixture unavailable track",
  url: "https://listenbrainz.org/track/8bd89f32-6434-4311-82bd-d4f82198820a/", previewStatus: "unavailable"
};
const paramsFor = period => `/api/discover-trends?period=${period}`;
const now = Date.now();

function payloadFor(period) {
  const source = period === "day" ? "apple_music" : "listenbrainz";
  const days = { week: 7, month: 30, quarter: 90 };
  const track = period === "day" ? catalogTrack : { ...listeningTrack, title: `Fixture ${period} track` };
  const previewTrackId = period === "day" ? track.id : String(1000000000 + periods.indexOf(period));
  const preview = {
    previewStatus: "available", previewSource: "iTunes", previewTrackId,
    previewUrl: `https://audio-ssl.itunes.apple.com/sonic-test/${previewTrackId}.wav`,
    previewTrackUrl: `https://music.apple.com/br/song/${previewTrackId}`
  };
  const tracks = [{ ...track, ...preview }];
  if (period === "quarter") {
    Object.assign(tracks[0], { artworkUrl: quarterlyArtwork, artworkFallbackUrl: quarterlyFallback });
    tracks.push({ ...listeningTrack, ...noPreviewTrack });
  }
  return {
    period, source, updatedAt: new Date(now).toISOString(),
    from: days[period] ? new Date(now - days[period] * 86400000).toISOString() : null,
    to: days[period] ? new Date(now).toISOString() : null, tracks
  };
}

function testPreviewAudio() {
  const sampleRate = 8000;
  const dataSize = 12 * sampleRate * 2;
  const audio = Buffer.alloc(44 + dataSize);
  audio.write("RIFF", 0);
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.write("WAVEfmt ", 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(sampleRate, 24);
  audio.writeUInt32LE(2 * sampleRate, 28);
  audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34);
  audio.write("data", 36);
  audio.writeUInt32LE(dataSize, 40);
  // Zero-filled PCM exercises the media clock and mute state silently.
  return audio;
}

async function checkPreviewInteraction(page) {
  const audio = testPreviewAudio();
  await page.route("https://audio-ssl.itunes.apple.com/sonic-test/**", route => {
    const bytes = route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
    const start = Number(bytes?.[1] || 0);
    const end = Math.min(bytes?.[2] ? Number(bytes[2]) : audio.length - 1, audio.length - 1);
    return route.fulfill({ status: bytes ? 206 : 200, body: audio.subarray(start, end + 1), headers: {
      "content-type": "audio/wav", "accept-ranges": "bytes",
      ...(bytes ? { "content-range": `bytes ${start}-${end}/${audio.length}` } : {})
    } });
  });
  const url = page.url();
  for (const period of ["day", "month"]) {
    await openPeriod(page, period);
    const track = payloadFor(period).tracks[0];
    const button = page.locator(`${results} [data-trends-play]`);
    await button.click();
    await page.waitForFunction(track => {
      const audio = document.getElementById("trackPreview");
      return audio.currentSrc === track.previewUrl && !audio.paused && !audio.muted && audio.currentTime > 0.15 &&
        audio.played.length > 0 && document.getElementById("topSwipeTitle").textContent === track.title;
    }, track);
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#previewPanel").getAttribute("data-trends-recording-id"), track.previewTrackId);
    const credit = page.locator("[data-trends-preview-credit]");
    assert.ok(await credit.isVisible());
    assert.equal(await credit.locator("a").getAttribute("href"), track.previewTrackUrl);
    await button.click();
    await page.waitForFunction(() => document.querySelector("[data-trends-play]").dataset.playbackState === "paused");
    const pausedAt = await page.locator("#trackPreview").evaluate(audio => audio.currentTime);
    await button.click();
    await page.waitForFunction(pausedAt => {
      const audio = document.getElementById("trackPreview");
      return !audio.paused && audio.currentTime > pausedAt + 0.1;
    }, pausedAt);
    assert.equal(await page.locator("#appTabBar [aria-current=page]").getAttribute("data-app-tab-target"), "discover");
    assert.equal(page.url(), url);
  }
  await openPeriod(page, "quarter");
  assert.equal(await page.locator(`${results} [data-trends-play="${noPreviewTrack.id}"]`).isDisabled(), true);
  assert.equal(await page.locator(`${results} [data-trends-action]`).count(), 2);
  await page.waitForFunction(source => {
    const image = document.querySelector("#discoverTrends .discover-trends-cover img");
    return image?.currentSrc === source && image.naturalWidth === 16;
  }, quarterlyFallback);
  const store = page.locator(`${results} .discover-trends-artwork-store`);
  assert.equal(await store.getAttribute("href"), payloadFor("quarter").tracks[0].previewTrackUrl);
  assert.equal(await store.locator("img").getAttribute("src"), "assets/itunes-store/pt.svg");
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

async function boot(page, baseUrl) {
  const response = await page.goto(`${baseUrl}/?qa=1&lang=pt&screenshot=1&recommendation=0`, {
    waitUntil: "domcontentloaded"
  });
  assert.ok(response?.ok(), "The Discover entry point loaded");
  await page.locator("#appContent:not(.hidden)").waitFor();
  const essential = page.locator("#privacyEssentialBtn");
  if (await essential.isVisible()) await essential.click();
  await page.locator(section).waitFor();
  // Guests should not need to scroll to start a cold request.
  await page.waitForFunction(() => document.querySelector("[data-trends-results]")?.getAttribute("aria-busy") === "false");
  await page.locator(section).scrollIntoViewIfNeeded();
}

async function openPeriod(page, period) {
  const button = page.locator(`${section} [data-trends-period="${period}"]`);
  await button.click();
  await page.waitForFunction(
    ([section, period]) => document.querySelector(`${section} [data-trends-period="${period}"]`)?.getAttribute("aria-pressed") === "true",
    [section, period]
  );
  assert.equal(await page.locator(`${section} [data-trends-period][aria-pressed="true"]`).count(), 1);
}

async function checkTrack(page, period) {
  const payload = payloadFor(period);
  const expected = payload.tracks[0];
  const row = page.locator(`${results} li`).filter({ has: page.getByText(expected.title, { exact: true }) });
  await row.getByText(expected.title, { exact: true }).waitFor();
  await row.getByText(expected.artist, { exact: true }).waitFor();
  const link = row.locator(`a[href="${expected.url}"]`);
  assert.equal(await link.count(), 1, `${period} links to the exact recording page`);
  assert.equal(await link.getAttribute("target"), "_blank");
  assert.match(await link.getAttribute("rel"), /noopener/);
  assert.ok((await link.getAttribute("aria-label")).includes(expected.title));
  const renderedSource = await page.locator(source).innerText();
  assert.match(renderedSource, payload.source === "apple_music" ? /Apple Music/i : /ListenBrainz/i);
  assert.equal(await page.locator("#appTabBar [aria-current=page]").getAttribute("data-app-tab-target"), "discover");
}

async function checkLocales(page) {
  const originalTitle = await page.locator(heading).innerText();
  assert.match(originalTitle, /tendências do momento/i);
  for (const [language, [query, style, label]] of Object.entries(localizedSearch)) {
    await page.evaluate(language => setLanguage(language, { persist: false }), language);
    assert.equal(await page.locator("html").getAttribute("lang"), language === "pt" ? "pt-BR" : language);
    if (language !== "pt") {
      const translatedTitle = await page.locator(heading).innerText();
      assert.notEqual(translatedTitle, originalTitle);
      assert.match(translatedTitle, language === "es" ? /tendencias/i : /trend/i);
    }
    await page.locator("#discoverGenreSearch").fill(query);
    const match = page.locator(`#discoverGenreResults button[data-discover-style="${style}"]`);
    await match.waitFor();
    assert.equal((await match.textContent()).trim(), label);
    assert.equal(await page.locator("#appTabBar [aria-current=page]").getAttribute("data-app-tab-target"), "discover");
  }
}

async function checkResponsive(page) {
  for (const width of [320, 393, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const sizes = await page.locator(section).evaluate(node => ({
      width: node.clientWidth,
      scrollWidth: node.scrollWidth,
      controls: [...node.querySelectorAll("[data-trends-period]")].map(control => control.getBoundingClientRect().height)
    }));
    assert.ok(sizes.width > 0 && sizes.scrollWidth <= sizes.width + 1, `Trends fits at ${width}px`);
    assert.equal(sizes.controls.length, periods.length);
    assert.ok(sizes.controls.every(size => size >= 40), `Period buttons are touch-sized at ${width}px`);
  }
}

async function checkFailureStates(browser, baseUrl) {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
  let attempt = 0;
  try {
    await page.route("**/api/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname !== "/api/discover-trends") {
        return route.fulfill({ json: { ok: true, enabled: false, tracks: [], count: 0 } });
      }
      if (++attempt === 1) return route.fulfill({ status: 503, json: { error: "trends_unavailable" } });
      return route.fulfill({ json: { ...payloadFor(url.searchParams.get("period")), tracks: [] } });
    });
    await boot(page, baseUrl);
    await page.waitForFunction(selector => /não foi possível|indisponível|não conseguimos/i.test(document.querySelector(selector)?.textContent || ""), status);
    assert.equal(await page.locator(results).locator("a").count(), 0);
    await page.locator(`${section} :is([data-trends-retry], [data-trends-action="retry"])`).click();
    await page.waitForFunction(selector => /nenhuma|sem faixas|sem dados|não há dados/i.test(document.querySelector(selector)?.textContent || ""), status);
    assert.equal(await page.locator(results).locator("a").count(), 0);
    assert.equal(attempt, 2);
  } finally {
    await page.close();
  }
}

async function checkAppStoreGuard(browser, baseUrl) {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
  let trendRequests = 0;
  try {
    await page.addInitScript(() => { window.SONIC_SEARCH_APP_STORE_MODE = true; });
    await page.route("**/api/**", route => {
      if (new URL(route.request().url()).pathname === "/api/discover-trends") trendRequests++;
      return route.fulfill({ json: { ok: true, enabled: false, tracks: [], count: 0 } });
    });
    await page.goto(`${baseUrl}/?qa=1&lang=pt&screenshot=1&recommendation=0`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => typeof setActiveAppTab === "function" && isAppStoreRuntimeMode());
    await page.evaluate(() => {
      setActiveAppTab("discover");
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const panel = page.locator(section);
    assert.equal(await panel.getAttribute("aria-hidden"), "true");
    assert.equal(await panel.isVisible(), false);
    assert.equal(trendRequests, 0);
  } finally {
    await page.close();
  }
}

async function checkLive(baseUrl) {
  const responses = await Promise.all(periods.map(async period => {
    const response = await fetch(`${baseUrl}${paramsFor(period)}`, {
      headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000)
    });
    assert.equal(response.status, 200, `Live trends request ${period}`);
    const data = await response.json();
    assert.equal(data.period, period);
    assert.ok((period === "day" ? ["apple_music", "itunes"] : ["listenbrainz"]).includes(data.source), `${period} has a named source`);
    assert.ok(Number.isFinite(Date.parse(data.updatedAt)), `${period} has a valid update date`);
    for (const field of ["from", "to"]) {
      assert.ok(data[field] === null || Number.isFinite(Date.parse(data[field])), `${period} has a valid ${field} bound`);
    }
    assert.ok(Array.isArray(data.tracks));
    assert.ok(data.tracks.length > 0, `${period} exposes real provider tracks`);
    assert.equal(new Set(data.tracks.map(track => track.id)).size, data.tracks.length, `${period} excludes duplicates`);
    for (const track of data.tracks) {
      assert.ok(String(track.title).trim() && String(track.artist).trim(), `${period} has real credits`);
      const url = new URL(track.url);
      assert.equal(url.protocol, "https:");
      assert.equal(url.username || url.password || url.port, "");
      if (data.source !== "listenbrainz") {
        assert.equal(url.hostname, "music.apple.com");
        assert.equal(url.searchParams.get("i") || url.pathname.split("/").at(-1), String(track.id));
      } else {
        assert.equal(url.hostname, "listenbrainz.org");
        assert.match(url.pathname, /^\/track\/[0-9a-f-]{36}\/?$/i);
        assert.ok(Number.isFinite(track.listenCount) && track.listenCount > 0);
      }
    }
    return `${period}: ${data.tracks.length} via ${data.source}`;
  }));
  console.log(`Live trend sources passed (${responses.join(", ")}).`);
}

const preview = await startTestPreviewServer({ envName: "SONIC_TRENDS_PREVIEW_URL" });
let browser;
try {
  browser = await playwright[engine].launch({
    headless: true,
    ...(engine === "chromium" && process.env.SONIC_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.SONIC_CHROMIUM_EXECUTABLE } : {})
  });
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" });
  const errors = [];
  const requests = [];
  const delayed = deferred();
  let pendingPeriod = null;
  let delayedResponse;
  page.on("pageerror", error => errors.push(error.message));
  await page.route(quarterlyArtwork, route => route.fulfill({ status: 404, body: "" }));
  await page.route(quarterlyFallback, route => route.fulfill({ contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#3c7657"/></svg>' }));
  await page.route("**/api/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname !== "/api/discover-trends") {
      return route.fulfill({ json: { ok: true, enabled: false, tracks: [], count: 0 } });
    }
    const period = url.searchParams.get("period");
    requests.push({ period, method: request.method() });
    const payload = payloadFor(period);
    if (period === pendingPeriod) {
      await delayed.promise;
      await route.fulfill({ json: payload }).catch(() => {});
      delayedResponse.resolve();
      return;
    }
    return route.fulfill({ json: payload });
  });
  await boot(page, preview.baseUrl);

  const starterPeriod = await page.locator(`${section} [data-trends-period][aria-pressed="true"]`).getAttribute("data-trends-period");
  assert.ok(periods.includes(starterPeriod));
  await checkTrack(page, starterPeriod);
  assert.equal(requests.length, 1, "Scrolling to a fresh chart must not fetch it twice");

  const [slow, fast] = periods.filter(period => period !== starterPeriod);
  pendingPeriod = slow;
  delayedResponse = deferred();
  await Promise.all([openPeriod(page, slow), page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === "/api/discover-trends" && url.searchParams.get("period") === slow;
  })]);
  await openPeriod(page, fast);
  await checkTrack(page, fast);
  delayed.resolve();
  await delayedResponse.promise;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await checkTrack(page, fast);
  assert.equal(await page.locator(results).getByText(payloadFor(slow).tracks[0].title, { exact: true }).count(), 0, "A stale response cannot replace the selected period");
  pendingPeriod = null;

  for (const period of periods) {
    await openPeriod(page, period);
    await checkTrack(page, period);
  }

  assert.deepEqual([...new Set(requests.map(request => request.period))].sort(), periods.slice().sort());
  assert.ok(requests.every(request => request.method === "GET"));
  await checkPreviewInteraction(page);
  await checkResponsive(page);
  await checkLocales(page);
  assert.deepEqual(errors, []);
  await checkFailureStates(browser, preview.baseUrl);
  await checkAppStoreGuard(browser, preview.baseUrl);

  if (process.env.SONIC_TRENDS_LIVE === "true") await checkLive(preview.baseUrl);
  console.log(`Trends UI passed on ${engine}: four periods, preview playback and transport, source links, stale-response protection, unavailable and empty states, PT/EN/ES, genre search, 320/393/1440px layouts and the App Store runtime guard.`);
} finally {
  await browser?.close();
  await preview.stop();
}
