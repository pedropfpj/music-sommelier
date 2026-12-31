import assert from "node:assert/strict";
import sharp from "sharp";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// Render the real page with a cross-origin color fixture. No provider,
// account or media requests leave the machine. PLAYING alone cannot pass the pixel check.
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const engine = process.argv[2] || "webkit";
const first = "jtVnqzRzRq8", second = "XyUmOeBUasA";
const colors = { [first]: [50, 190, 110], [second]: [217, 88, 164] };
const server = await startTestPreviewServer();
let browser;

async function verify(mobile) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 940 },
    isMobile: mobile, hasTouch: mobile, locale: "pt-BR", timezoneId: "UTC", serviceWorkers: "block"
  });
  await context.route("**/*", route => {
    const req = route.request(), url = new URL(req.url());
    if (req.resourceType() === "media") return route.abort();
    if (url.origin === server.baseUrl) {
      if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { enabled: false, items: [], tracks: [] } });
      return route.continue();
    }
    const color = colors[url.pathname.split("/").pop()];
    if (url.origin === "https://player.invalid" && color)
      return route.fulfill({ contentType: "text/html", body: '<!doctype html><style>html{background:rgb(' + color + ')}</style>' });
    return route.abort();
  });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  // Thursday morning before 06:00 puts deep house before techno.
  await page.clock.setFixedTime(new Date("2026-12-31T03:00:00Z"));
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.SonicTV && typeof setActiveAppTab === "function");
  for (const selector of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    const button = page.locator(selector);
    if (await button.isVisible()) await button.click();
  }
  await page.evaluate(ids => {
    const sets = ids.map(id => sonicTvSets.find(s => s.id === id));
    sonicTvSets.splice(0, sonicTvSets.length, ...sets);
    const stats = window.tvTest = { starts: [], hosts: [], destroyed: 0 };
    window.YT = { Player: class {
      constructor(mount, { videoId, events, playerVars, host, width, height }) {
        if (width < 200 || height < 200) throw Error("Player created before layout");
        stats.hosts.push(host);
        stats.starts.push(playerVars.start || 0);
        this.id = videoId;
        this.events = events;
        this.frame = document.createElement("iframe");
        this.frame.width = width;
        this.frame.height = height;
        this.frame.onload = () => events.onReady({ target: this });
        this.frame.src = "https://player.invalid/" + videoId;
        mount.replaceWith(this.frame);
      }
      getVideoData() { return { video_id: this.id }; }
      getIframe() { return this.frame; }
      getCurrentTime() { return 42; }
      mute() {} unMute() {} setVolume() {}
      playVideo() { this.events.onStateChange({ target: this, data: 1 }); }
      loadVideoById(id) {
        this.id = id;
        this.frame.onload = () => this.playVideo();
        this.frame.src = "https://player.invalid/" + id;
      }
      destroy() { stats.destroyed++; this.frame.remove(); }
    }};
  }, [first, second]);

  const tab = name => page.locator('#appTabBar [data-app-tab-target="' + name + '"]');
  const frame = page.locator("#tvFrame iframe"), cover = page.locator("#tvCover");
  async function check(id, count) {
    await page.locator('#tvFrame iframe[src$="/' + id + '"]').waitFor();
    await page.locator("#tvStatus").getByText("Tocando agora").waitFor();
    assert.equal(await frame.count(), 1);
    assert.equal(await cover.isVisible(), false);
    assert.equal(await page.locator("#tvPastCount").textContent(), count + " hoje");
    assert.match(await page.locator("#tvName").textContent(), id === first ? /D'Julz/ : /DVS1/);
    assert.equal(await page.locator("#tvLink").getAttribute("href"), "https://www.youtube.com/watch?v=" + id);
    await frame.scrollIntoViewIfNeeded();
    const [x, y] = await frame.evaluate(f => {
      const screen = getComputedStyle(f.closest(".tv-screen"));
      if (screen.overflow !== "visible" && screen.borderRadius !== "0px")
        throw Error("The player is inside a rounded clipping layer");
      const r = f.getBoundingClientRect(), host = f.parentElement.getBoundingClientRect();
      if (r.height < 200 || r.width < 200 || Math.abs(r.width-host.width) > 1 || Math.abs(r.height-host.height) > 1)
        throw Error("Unexpected iframe bounds: " + JSON.stringify(r));
      const x = Math.floor(r.x + r.width/2), y = Math.floor(r.y + r.height/2);
      if (document.elementFromPoint(x, y) !== f) throw Error("Player obscured");
      return [x, y];
    });
    const pixel = await sharp(await page.screenshot({ scale: "css" })).extract({ left: x, top: y, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    assert(colors[id].every((value, i) => Math.abs(pixel[i] - value) <= 5), id + " got RGB " + [...pixel]);
  }
  await tab("tv").click();
  await cover.click();
  await check(first, 1);
  await page.locator("#tvNext").click();
  await check(second, 2);
  assert.deepEqual(await page.evaluate(() => tvTest.starts), [0]);
  const reload = page.locator("#tvReload");
  for (let i = 0; i < 2; i++) {
    await reload.click();
    await check(second, 2);
  }
  assert.deepEqual(await page.evaluate(() => tvTest), {
    hosts: ["https://www.youtube.com", "https://www.youtube-nocookie.com", "https://www.youtube.com"],
    starts: [0, 42, 42], destroyed: 2
  });
  await tab("library").click();
  assert.equal(await frame.count(), 0);
  assert(await page.evaluate(() => tvTest.destroyed === tvTest.starts.length));
  await tab("tv").click();
  assert.equal(await frame.count(), 0);
  assert.equal(await page.locator("#tvPastCount").textContent(), "2 hoje");
  assert.deepEqual(errors, []);
  console.log("PASS", engine, mobile ? "mobile" : "desktop", "D'Julz → DVS1, pixels, single player, two reloads at 42s, history and teardown");
  await context.close();
}

try {
  browser = await pw[engine].launch({ args: engine === "chromium" ? ["--mute-audio"] : [] });
  for (const mobile of [false, true]) await verify(mobile);
} finally {
  await browser?.close();
  await server.stop();
}
