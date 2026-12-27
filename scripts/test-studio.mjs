import assert from "node:assert/strict";
import { startTestPreviewServer } from "./test-preview-server.mjs";

// node scripts/test-studio.mjs [chromium|webkit] [viewport width] [viewport height]
const engine = process.argv[2] || "chromium";
const width = Number(process.argv[3]) || 1440;
const height = Number(process.argv[4]) || (width <= 450 ? 852 : 940);
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");

// Leave the real media clock, seek, autoplay and volume behavior in place.
// Media elements receive one minute of signed 16-bit mono PCM silence.
function silentWave() {
  const samples = 16000 * 60;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

// Only the separate CORS read sees these samples. Never attach them to the
// player. Identical recordings at different URLs must give identical bars.
function envelopeWave() {
  const wav = silentWave();
  for (let i = 20 * 16000; i < 60 * 16000; i++) {
    const amplitude = i < 40 * 16000 ? 3000 : 24000;
    wav.writeInt16LE(Math.round(amplitude * Math.sin(2 * Math.PI * 440 * i / 16000)), 44 + i * 2);
  }
  return wav;
}

const denySpectrum = process.env.SONIC_TEST_DENY_SPECTRUM === "1";
const appleOrigin = "https://audio-ssl.itunes.apple.com";
const envelopeRequests = new Set();
let corsAttempts = 0;
const denied = new Set(), recovered = new Set();
async function offline(context, origin) {
  const wav = silentWave();
  const envelope = envelopeWave();
  await context.route("**/*", route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === appleOrigin && req.resourceType() === "fetch") {
      if (req.method() !== "GET" || req.headers().range) return route.abort();
      envelopeRequests.add(url.href);
      return route.fulfill({
        status: 200, contentType: "audio/wav", body: envelope,
        headers: { "Access-Control-Allow-Origin": denySpectrum ? "https://blocked.invalid" : "*" }
      });
    }
    if (req.resourceType() === "media" || url.origin === appleOrigin) {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers().range || "");
      const start = Number(range?.[1] || 0);
      const end = Math.min(Number(range?.[2] || wav.length - 1), wav.length - 1);
      const headers = { "Accept-Ranges": "bytes" };
      if (req.headers().origin && url.origin === appleOrigin) {
        corsAttempts++;
        if (denySpectrum) denied.add(url.href);
      } else if (denied.has(url.href)) recovered.add(url.href);
      // Playwright can supply a matching origin when the header is absent.
      headers["Access-Control-Allow-Origin"] = denySpectrum ? "https://blocked.invalid" : "*";
      if (start > end) return route.fulfill({ status: 416, headers: { "Content-Range": "bytes */" + wav.length } });
      if (range) headers["Content-Range"] = `bytes ${start}-${end}/${wav.length}`;
      return route.fulfill({ status: range ? 206 : 200, headers, contentType: "audio/wav", body: wav.subarray(start, end + 1) });
    }
    if (url.origin !== origin && req.resourceType() === "image") {
      return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#218377"/></svg>' });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
    return route.continue();
  });
  // Suppress synthesized UI sounds as well, without touching the app's mute setting.
  await context.addInitScript(apple => {
    window.waveReads = [];
    window.waveRejections = [];
    window.addEventListener("unhandledrejection", event => window.waveRejections.push(String(event.reason)));
    const fetch = window.fetch;
    window.fetch = function (input, init) {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.startsWith(apple + "/")) return fetch.call(this, input, init);
      const req = new Request(input, init);
      const read = { url, mode: req.mode, credentials: req.credentials, source: document.getElementById("trackPreview")?.currentSrc };
      window.waveReads.push(read);
      return fetch.call(this, input, init).then(response => {
        read.status = response.status;
        return response;
      }, error => {
        read.error = error.name;
        throw error;
      });
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination) return dest;
      return connect.call(this, dest, ...args);
    };
  }, appleOrigin);
}

const server = await startTestPreviewServer();
let browser;
try {
  browser = await pw[engine].launch({ args: engine === "chromium" ? ["--mute-audio"] : [] });
  const context = await browser.newContext({
    viewport: { width, height }, isMobile: width <= 450, hasTouch: width <= 450,
    serviceWorkers: "block", locale: "pt-BR"
  });
  await offline(context, server.baseUrl);
  const appleTest = process.argv[5] === "apple" ? await import("./test-apple-catalog-studio.mjs") : null;
  if (appleTest) await appleTest.stubCatalog(context);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(server.baseUrl + "/?qa=1&lang=pt&recommendation=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof finishSwipePointer === "function");
  for (const sel of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(sel).isVisible()) await page.locator(sel).click();
  }

  if (appleTest) {
    await appleTest.checkCatalog(page, errors);
    console.log("Apple Music queue OK", engine, width);
  } else {
  const card = page.locator(".studio-live #topSwipeCard");
  const play = page.locator(".studio-live #previewPlayBtn");
  const seek = page.locator('.studio-live input.studio-seek[type="range"]');
  const next = page.locator("#topSwipeSurpriseBtn");
  const votes = () => page.evaluate(() => ({
    key: recommendationTrackKey(currentRecommendation),
    likes: likedTrackHistory.length, passes: dislikedTrackHistory.length
  }));
  // Re-read the promoted element after every handoff, including warm swipes.
  const started = async (previous = "") => {
    await page.waitForFunction(old => {
      const key = currentRecommendation && recommendationTrackKey(currentRecommendation);
      const range = document.querySelector(".studio-live .studio-seek");
      return key && key !== old && !swipeFeedbackBusy && !discoveryActionBusy() &&
        topSwipeCard.dataset.swipeTrackKey === key && trackPreview.dataset.previewTrackKey === key &&
        trackPreviewElementMatchesTrack(currentRecommendation) && previewPlayBtn.dataset.playbackState === "playing" &&
        !trackPreview.paused && trackPreview.currentTime > 0.3 &&
        range && !range.disabled && Math.abs(range.valueAsNumber - trackPreview.currentTime) < 0.6;
    }, previous);
    assert.equal(await seek.count(), 1);
    assert.equal(await play.count(), 1);
    assert.equal(await page.locator(".studio-clock span").last().textContent(), "01:00");
    assert(Number(await seek.inputValue()) < 15, "The next song must not inherit the previous seek position");
    // These are siblings of the controls, not a disclosure, the swipe
    // ghost, or part of the lazy queue. Check the new destinations each time.
    const group = page.locator(".studio-live .swipe-hero-actions + section.listening-platforms");
    assert.equal(await page.locator(".studio-native,details.listening-platforms").count(), 0);
    assert.equal(await page.locator("#trackPreview").count(), 1);
    assert(await group.isVisible());
    assert(await group.evaluate(section => {
      const links = Array.from(section.querySelectorAll("a"));
      const expected = [
        buildSpotifyTrackLink(currentRecommendation), buildSpotifyArtistLink(currentRecommendation),
        appleMusicRecordingLink(currentRecommendation), buildYouTubeTrackLink(currentRecommendation),
        buildSoundCloudTrackLink(currentRecommendation),
        bandcampLinkTrusted(currentRecommendation) ? buildBandcampTrackLink(currentRecommendation) : ""
      ];
      const top = section.previousElementSibling.getBoundingClientRect().bottom;
      return links.length === expected.length && !section.closest("details") &&
        section.getBoundingClientRect().top >= top - 1 &&
        links.every((a, i) => {
          const r = a.getBoundingClientRect();
          if (!expected[i]) return a.hidden && !a.hasAttribute("href") && !r.width;
          return a.href === new URL(expected[i]).href && a.target === "_blank" &&
            a.relList.contains("noopener") && a.relList.contains("noreferrer") &&
            r.height >= 44 && r.width >= 44 && r.left >= 0 && r.right <= innerWidth + 1 &&
            a.getAttribute("aria-label")?.startsWith(a.dataset.lookup === "search" ? "Buscar" : "Abrir");
        });
    }), "Visible platform shortcuts must match this track");
    return votes();
  };
  const paused = () => page.waitForFunction(() =>
    trackPreview.paused && previewPlayBtn.dataset.playbackState === "ready");
  const time = () => page.evaluate(() => trackPreview.currentTime);
  const resumed = position => page.waitForFunction(from =>
    !trackPreview.paused && previewPlayBtn.dataset.playbackState === "playing" &&
    trackPreview.currentTime > from + 0.2, position, { timeout: 8000 });

  await next.waitFor();
  const surprise = page.locator("#studioSurpriseBtn");
  const checkSurprise = async parent => {
    assert.equal(await surprise.count(), 1);
    assert.equal(await surprise.textContent(), "Surpreenda-me");
    assert(await surprise.isVisible());
    assert(await surprise.evaluate((el, selector) => {
      const r = el.getBoundingClientRect();
      return el.parentElement.matches(selector) && el.querySelector("svg") &&
        r.height >= 44 && r.left >= 0 && r.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
    }, parent), "Keep the surprise action visible and reachable without clipping");
  };
  await checkSurprise(".studio-choices");
  assert(!(await page.locator(".listening-platforms").isVisible()));
  await page.evaluate(() => { styleEl.value = "techno"; });
  await next.click();
  const first = await started();
  const wave = page.locator(".studio-live .studio-scale");
  const shape = () => wave.locator("path").first().getAttribute("d");
  const mode = () => wave.getAttribute("data-wave-mode");
  const pixels = () => wave.locator("canvas").evaluate(el => {
    const pixels = el.getContext("2d").getImageData(0, 0, el.width, el.height).data;
    let hash = 0;
    for (let i = 3; i < pixels.length; i += 4) hash = (hash * 31 + pixels[i]) | 0;
    return hash;
  });
  const envelopes = new Set();
  let referenceShape;
  const moving = async key => {
    await wave.scrollIntoViewIfNeeded();
    const src = await page.locator("#trackPreview").evaluate(el => el.currentSrc);
    const apple = new URL(src).origin === appleOrigin;
    const expected = denySpectrum || !apple ? ["clock"] : engine === "webkit" ? ["envelope"] : ["spectrum", "envelope"];
    await page.waitForFunction(({ key, expected }) => {
      const state = document.querySelector(".studio-live .studio-scale")?.dataset.waveMode;
      return trackPreview.dataset.previewTrackKey === key && expected.includes(state);
    }, { key, expected });
    const state = await mode();
    assert(expected.includes(state));
    if (state === "envelope") {
      assert(await wave.locator("svg").first().isVisible(), "Decoded bars remain visible beneath the live trace");
      assert(await wave.locator("canvas").isVisible());
      assert.notEqual(await wave.locator("svg").last().evaluate(el => getComputedStyle(el).clipPath), "none");
      assert(envelopeRequests.has(src), "Only the promoted recording can supply its waveform");
      const d = await shape();
      assert.equal(await wave.locator("path").last().getAttribute("d"), d);
      const heights = Array.from(d.matchAll(/v([\d.]+)/g), m => Number(m[1]));
      assert.equal(heights.length, 136);
      // Avoid the bins straddling the 20 s and 40 s boundaries.
      const silence = heights.slice(1, 43), quiet = heights.slice(48, 88), loud = heights.slice(94, 134);
      assert.equal(Math.max(...silence), 0, "Silent PCM must not generate artificial bars");
      assert(Math.min(...quiet) > 0 && Math.min(...loud) > Math.max(...quiet), "The SVG must reflect both PCM levels");
      assert(Math.max(...heights) <= 80);
      if (referenceShape) assert.equal(d, referenceShape, "Matching PCM must produce the same envelope");
      referenceShape = d;
      envelopes.add(key);
    } else if (state === "clock") {
      assert(!await shape(), "A blocked or unsupported recording must show only the ruler");
      const position = await time();
      await page.waitForFunction(t => !trackPreview.paused && trackPreview.currentTime > t + 0.15, position);
      assert.equal(await mode(), "clock");
    } else {
      assert(await wave.locator("canvas").isVisible());
    }
  };
  await moving(first.key);
  if (engine === "webkit" && !denySpectrum && envelopes.has(first.key)) {
    // Inspect the actual trace, not a frame counter or the moving playhead.
    // Jump backwards as well to catch an animation running on wall time.
    const amplitudes = [];
    for (const position of [5, 48, 28, 6]) {
      await page.evaluate(t => { document.getElementById("trackPreview").currentTime = t; }, position);
      await resumed(position);
      await page.waitForFunction(() => document.querySelector('.studio-scale[data-wave-mode="envelope"]'));
      amplitudes.push(await wave.locator("canvas").evaluate(canvas => {
        const { width, height } = canvas;
        const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
        let top = height, bottom = -1;
        for (let k = 0; k < pixels.length; k += 4) {
          if (pixels[k] !== 255 || pixels[k + 1] !== 153 || pixels[k + 2] !== 115) continue;
          const y = Math.floor(k / (4 * width));
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
        return bottom - top + 1;
      }));
    }
    const [silent, loud, quiet, back] = amplitudes;
    assert(silent > 0 && silent <= 5 && back === silent && quiet > silent && loud > quiet * 3,
      "The rendered PCM trace must follow silence, loud and quiet intervals after seeking");
    console.log("PASS trace heights on seek", amplitudes);
  }
  // A real resize must update the playhead without reading layout in the paint loop.
  for (const size of [width - 32, width]) {
    await page.setViewportSize({ width: size, height });
    await page.waitForFunction(() => {
      const scale = document.querySelector(".studio-live .studio-scale");
      const head = scale?.querySelector("i");
      const player = document.getElementById("trackPreview");
      if (!head?.style.transform || !player?.duration) return false;
      const rect = scale.getBoundingClientRect();
      const offset = head.getBoundingClientRect().left - rect.left;
      return rect.width > 0 && Math.abs(offset - rect.width * player.currentTime / player.duration) < 4;
    }, null, { timeout: 5000 });
  }
  // Count the work itself, not only the resulting track labels. The browser
  // should never have to parse waveform geometry during the outgoing swipe.
  await page.evaluate(() => {
    const paths = document.querySelectorAll(".studio-scale svg path");
    window.waveWrites = [];
    for (const path of paths) {
      const set = path.setAttribute;
      path.setAttribute = function(name, value) {
        if (name === "d" && value) waveWrites.push({ key: topSwipeCard.dataset.swipeTrackKey,
          exiting: !!swipeVisualGhosts.size || swipeVisualMotions.has(topSwipeCard) });
        return set.call(this, name, value);
      };
    }
  });
  // Standby players can produce a burst of events during an exit.
  // Verify the moving sleeve does not force synchronous media reads,
  // and that the clock resumes on the current recording afterwards.
  const duringDrag = await page.evaluate(() => {
    const player = trackPreview;
    const duration = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "duration").get;
    let reads = 0;
    Object.defineProperty(player, "duration", { configurable: true, get() {
      reads++;
      return duration.call(player);
    } });
    topSwipeCard.classList.add("is-dragging");
    try {
      for (let i = 0; i < 5; i++) player.dispatchEvent(new Event("durationchange"));
      return reads;
    } finally {
      topSwipeCard.classList.remove("is-dragging");
      delete player.duration;
    }
  });
  assert.equal(duringDrag, 0, "Clock polling must yield while the sleeve moves");
  await page.waitForFunction(() => {
    const clock = document.querySelector(".studio-live .studio-seek");
    return !clock.disabled && Math.abs(clock.valueAsNumber - trackPreview.currentTime) < 0.35;
  });
  const brand = await page.locator("#webAppHeader .hero-logo-mark").evaluate(async logo => {
    await logo.decode();
    const style = getComputedStyle(logo);
    return {
      loaded: logo.naturalWidth > 0,
      palette: style.filter.includes("#studio-wordmark") && !!document.getElementById("studio-wordmark"),
      visible: logo.clientHeight <= logo.parentElement.clientHeight && logo.clientWidth > 0
    };
  });
  assert.deepEqual(brand, { loaded: true, palette: true, visible: true });
  const record = () => card.evaluate(node => {
    const sleeve = node.querySelector(".swipe-hero-art");
    const layer = getComputedStyle(sleeve, "::after");
    const cover = node.querySelector(".swipe-hero-image");
    return {
      name: layer.animationName, state: layer.animationPlayState, display: layer.display, duration: layer.animationDuration,
      spin: layer.transform, cover: getComputedStyle(cover).transform,
      sleeve: getComputedStyle(sleeve).transform, source: cover.currentSrc
    };
  });
  const verifyRotation = async () => {
    const a = await record();
    assert.equal(a.display, "block");
    assert.equal(a.name, "studio-vinyl-turn");
    assert.equal(a.duration, "1.8s");
    assert.equal(a.state, "running");
    await page.waitForTimeout(210);
    const b = await record();
    assert.notEqual(b.spin, a.spin, "The etched band must move during playback");
    assert.equal(a.source, b.source);
    for (const layer of [a,b]) {
      assert.equal(layer.cover, "none");
      assert.equal(layer.sleeve, "none");
    }
  };
  await verifyRotation();
  await checkSurprise(".studio-tools");

  assert(await play.isVisible());
  assert(await seek.isVisible());
  assert(await seek.getAttribute("aria-label"));
  assert(await play.getAttribute("aria-label"));
  assert.equal(await page.locator("#trackPreview").isVisible(), false);
  assert(await page.locator("#trackPreview").evaluate(el =>
    !el.controls && el.parentNode.dataset.studioTransport === "wave" && !el.paused));
  await play.click();
  await paused();

  await page.waitForTimeout(500);
  assert.equal(await mode(), null);
  const frozen = await pixels();
  const stopped = await record();
  assert.equal(stopped.state, "paused");
  await page.waitForTimeout(180);
  assert.equal((await record()).spin, stopped.spin);
  assert.equal(await pixels(), frozen);

  // Midpoint click and both arrow keys operate only the focused range.
  await seek.click();
  await page.waitForFunction(() => !trackPreview.seeking && trackPreview.currentTime > 20 && trackPreview.currentTime < 40);
  const midpoint = await time();
  await seek.press("ArrowRight");
  await page.waitForFunction(from => !trackPreview.seeking && trackPreview.currentTime > from + 0.05, midpoint);
  await seek.press("ArrowLeft");
  await page.waitForFunction(from => !trackPreview.seeking && Math.abs(trackPreview.currentTime - from) < 0.05, midpoint);
  assert(await page.evaluate(() => trackPreview.paused));
  assert.deepEqual(await votes(), first);
  assert.match(await seek.getAttribute("aria-valuetext"), /^00:[23]\d \/ 01:00$/);
  await play.click();
  await resumed(midpoint);
  await verifyRotation();
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal((await record()).name, "none");
  await page.waitForFunction(() => !document.querySelector(".studio-scale[data-wave-mode]"));
  assert(await wave.locator("svg").first().isVisible());
  assert(!(await wave.locator("canvas").isVisible()));
  assert(await page.evaluate(() => !trackPreview.paused));
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await card.press("Space");
  await paused();
  const position = await time();
  await card.press("Space");
  await resumed(position);
  assert.deepEqual(await votes(), first);

  await card.press("ArrowRight");
  const liked = await started(first.key);
  assert(await page.locator("#trackPreview").evaluate(el => !el.controls && !el.paused));
  await moving(liked.key);
  assert.equal(liked.likes, first.likes + 1);
  assert.equal(liked.passes, first.passes);
  await card.press("ArrowLeft");
  const passed = await started(liked.key);
  await verifyRotation();
  await moving(passed.key);
  assert.equal(passed.likes, liked.likes);
  assert.equal(passed.passes, liked.passes + 1);
  await next.click();
  const skipped = await started(passed.key);
  assert.equal(new Set([first.key, liked.key, passed.key, skipped.key]).size, 4);

  await moving(skipped.key);
  const writes = await page.evaluate(() => window.waveWrites);
  assert(!writes.some(row => row.exiting), "Wave geometry competed with a swipe");
  assert(writes.every(row => envelopes.has(row.key)), "A ruler or live spectrum must not fabricate SVG samples");
  for (const key of [liked.key, passed.key, skipped.key]) {
    if (envelopes.has(key)) assert(writes.some(row => row.key === key), "Missing SVG after the recording changed");
  }
  const reads = await page.evaluate(() => window.waveReads);
  assert(reads.every(r => r.mode === "cors" && r.credentials === "omit" && r.url === r.source),
    "Only the current Apple preview may be read, without credentials");
  if (denySpectrum) {
    assert.equal(envelopes.size, 0);
    assert(!reads.some(r => r.status === 200), "Rejected CORS must not yield readable audio");
    if (engine === "webkit") assert(reads.some(r => r.error === "TypeError"), "Exercise the CORS rejection on WebKit");
  } else if (engine === "webkit") {
    assert(envelopes.size > 1, "Verify real PCM on both sides of a track change");
  }
  await page.locator(".studio-live #discoverFiltersBtn").click();
  await page.waitForFunction(() => currentActiveAppTabName() === "filters");
  await page.waitForFunction(() => !document.querySelector(".studio-scale[data-wave-mode]"));
  await page.locator("#appTabBar [data-app-tab-target=discover]").click();
  await card.waitFor();
  assert.deepEqual(await votes(), skipped);
  assert.equal(await seek.count(), 1);
  // Chart previews can be played but do not accept votes. Check both
  // entering Studio on such a track and switching back to discovery.
  await page.evaluate(() => updateSwipeFeedbackCard(null));
  await page.waitForFunction(() => !document.querySelector(".studio-live"));
  assert(!(await page.locator(".listening-platforms").isVisible()));
  assert(await page.locator("#trackPreview").evaluate(el => el.controls));
  await page.evaluate(() => {
    discoverTrendsTrackDetails.set(currentRecommendation, {});
    updateSwipeFeedbackCard(currentRecommendation);
  });
  await card.waitFor();
  assert.equal(await card.getAttribute("aria-describedby"), null);
  assert.equal(await card.getAttribute("aria-keyshortcuts"), "Space");
  assert.equal(await page.locator(".studio-keys kbd:not([hidden])").count(), 1);
  await page.evaluate(() => {
    discoverTrendsTrackDetails.delete(currentRecommendation);
    updateSwipeFeedbackCard(currentRecommendation);
  });
  assert.equal(await card.getAttribute("aria-keyshortcuts"), "ArrowLeft ArrowRight Escape Space");
  assert.equal(await page.locator(".studio-keys kbd:not([hidden])").count(), 3);
  assert.deepEqual(await votes(), skipped);
  if (engine === "chromium") {
    if (denySpectrum) {
      assert.equal(denied.size, 1, "Only one request should probe a refusing host");
      assert.equal(recovered.size, 1, "A refusal must restore the ordinary media request");
      assert.equal(await page.evaluate(() => studioSpectrumAccess), "denied");
    } else {
      assert(corsAttempts > 0);
      assert.equal(await page.evaluate(() => studioSpectrumAccess), "allowed");
    }
    // Chromium is launched with --mute-audio. Send short, separated tones
    // into a same-origin blob, without a microphone or a network request.
    await wave.scrollIntoViewIfNeeded();
    const probe = await page.evaluate(async header => {
      const samples = 16000 * 5;
      const pcm = new Uint8Array(44 + 2 * samples);
      pcm.set(header);
      const view = new DataView(pcm.buffer);
      view.setUint32(4, pcm.length - 8, true);
      view.setUint32(40, samples * 2, true);
      for (let i = 0; i < samples; i++) {
        const hz = [110, 1000, 4400, 0, 0][Math.floor(i / 16000)];
        view.setInt16(44 + i * 2, Math.round(2800 * Math.sin(2 * Math.PI * hz * i / 16000)), true);
      }
      const readings = [];
      const get = AnalyserNode.prototype.getByteFrequencyData;
      const player = document.getElementById("trackPreview");
      const scale = document.querySelector(".studio-scale");
      const url = URL.createObjectURL(new Blob([pcm], { type: "audio/wav" }));
      AnalyserNode.prototype.getByteFrequencyData = function (bins) {
        get.call(this, bins);
        if (this.fftSize === 1024) {
          const db = Math.max(...bins);
          readings.push([player.currentTime, bins.indexOf(db) * this.context.sampleRate / this.fftSize, db]);
        }
      };
      try {
        player.src = url;
        await player.play();
        await new Promise(r => setTimeout(r, 3950));
        return {
          mode: scale.dataset.waveMode, count: readings.length, playing: !player.paused,
          tones: [110, 1000, 4400].map((hz, i) => readings.some(([time, freq, level]) =>
            time > i + 0.25 && time < i + 1 && Math.abs(freq - hz) < 60 && level > 80)),
          silence: readings.some(([time, , level]) => time > 3.5 && level < 25) };
      } finally {
        AnalyserNode.prototype.getByteFrequencyData = get;
        player.pause();
        URL.revokeObjectURL(url);
      }
    }, Array.from(silentWave().subarray(0, 44)));
    assert.equal(probe.mode, "spectrum");
    assert.deepEqual(probe.tones, [true, true, true]);
    assert(probe.playing && probe.silence);
    console.log("PASS spectrum samples", probe.count);
  }
  // The secondary list is built on demand. Exercise the real details
  // toggle, including an obsolete button after a closed-panel refresh.
  const queueTest = await page.evaluate(async () => {
    const panel = document.getElementById("resultMoreDetails");
    const list = document.getElementById("suggestionQueueList");
    const toggle = async open => {
      if (panel.open === open) return;
      const changed = new Promise(resolve => panel.addEventListener("toggle", resolve, { once: true }));
      panel.open = open;
      await changed;
    };
    await toggle(false);
    const original = suggestionQueueTracks;
    const other = catalog.find(item => item !== currentRecommendation && item.song !== currentRecommendation.song);
    try {
      suggestionQueueTracks = [currentRecommendation, other];
      renderSuggestionQueue();
      const closed = list.childElementCount;
      await toggle(true);
      const count = list.childElementCount;
      const previous = list.lastElementChild;
      const matches = previous?.querySelector(".queue-track")?.textContent === other.song + " • " + other.artist;
      await toggle(false);
      suggestionQueueTracks = [currentRecommendation];
      renderSuggestionQueue();
      await toggle(true);
      return [closed, count, matches, previous?.isConnected, list.childElementCount];
    } finally {
      await toggle(false);
      suggestionQueueTracks = original;
      renderSuggestionQueue();
    }
  });
  assert.deepEqual(queueTest, [0, 2, true, false, 1]);
  assert.deepEqual(await page.evaluate(() => window.waveRejections), []);
  // A deliberate surprise must respect a chosen style, even if a deck is
  // already prepared. Keyboard activation starts a new preview without a vote.
  await page.evaluate(() => { styleEl.value = "techno"; });
  const beforeSurprise = await votes();
  await surprise.focus();
  await page.keyboard.press("Enter");
  const surprised = await started(beforeSurprise.key);
  assert.equal(surprised.likes, beforeSurprise.likes);
  assert.equal(surprised.passes, beforeSurprise.passes);
  assert.deepEqual(await page.evaluate(() => [styleEl.value, currentRecommendation.style]), ["techno", "techno"]);
  // Let the browser open a real tab but intercept navigation locally.
  // The new destination must not consume a vote or lose the preview on return.
  await context.route(/^https:\/\/(?:[a-z0-9-]+\.)*(?:spotify\.com|music\.apple\.com|youtube\.com|soundcloud\.com|bandcamp\.com)\//, route =>
    route.fulfill({ contentType: "text/html", body: "<title>Local platform test</title>" }));
  const outbound = page.locator(".listening-platforms a:visible").first();
  const target = await outbound.getAttribute("href");
  const beforeOpen = await time();
  const [tab] = await Promise.all([context.waitForEvent("page"), outbound.click()]);
  await tab.waitForURL(target);
  assert.equal(await tab.evaluate(() => window.opener === null), true);
  await tab.close();
  await page.bringToFront();
  await paused();
  assert.equal(await outbound.getAttribute("id"), "spotifyLink");
  const copySpotify = page.locator("#copySpotifyQuery");
  assert(await copySpotify.isVisible());
  assert.equal(await copySpotify.getAttribute("data-query"),
    await page.evaluate(() => [currentRecommendation.artist, currentRecommendation.song].join(" ")));
  assert.deepEqual(await votes(), surprised);
  assert(await time() >= beforeOpen - .1, "Leave the paused track ready to resume");
  await play.click();
  await resumed(beforeOpen);

  const guards = await page.evaluate(() => {
    const bandcamp = document.getElementById("bandcampLink");
    const old = bandcamp.getAttribute("href");
    const results = [];
    for (const url of ["https://music.bandcamp.com/track/test","https://bandcamp.com.example.org/track/test",
      "https://user@music.bandcamp.com/","javascript:void(0)", ""]) {
      setPlatformLink(bandcamp, url);
      results.push(!bandcamp.hidden && !!bandcamp.getAttribute("href"));
    }
    setPlatformLink(bandcamp, old);
    return results;
  });
  assert.deepEqual(guards, [true, false, false, false, false]);
  // WebKit also reports the intentionally refused network request through
  // pageerror. Match only that diagnostic for an exact denied fixture URL.
  const expectedDenials = new Set();
  if (denySpectrum && engine === "webkit") {
    for (const read of reads) {
      if (read.error !== "TypeError" || !envelopeRequests.has(read.url)) continue;
      const u = new URL(read.url);
      expectedDenials.add("/" + u.host + u.pathname + " due to access control checks.");
    }
  }
  assert.deepEqual(errors.filter(message => !expectedDenials.has(message)), []);
  console.log("PASS Estúdio", engine, width, height, "reactive wave, vinyl, fixed cover, reduced motion, autoplay, pause, seek, resume, Space, votes, skip, filters, surprise, platform shortcuts and return");
  }
} finally {
  await browser?.close();
  await server.stop();
}
