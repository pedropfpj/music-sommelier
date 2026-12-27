import assert from "node:assert/strict";
import fs from "node:fs/promises";
import crypto from "node:crypto";
import { startTestPreviewServer } from "./test-preview-server.mjs";

const [engine = "chromium"] = process.argv.slice(2);
assert.ok(["chromium", "webkit"].includes(engine));
const pw = await import(process.env.SONIC_PLAYWRIGHT_MODULE || "playwright");
const bundle = /^(?:true|1)$/i.test(process.env.SONIC_SWIPE_BUNDLE || "");
assert.ok(!(bundle && process.env.SONIC_SWIPE_APP_SOURCE), "Bundle mode cannot also replace the served asset with source");
const appPath = bundle ? new URL("../app.min.js", import.meta.url) : process.env.SONIC_SWIPE_APP_SOURCE || new URL("../app.js", import.meta.url);
const app = await fs.readFile(appPath, "utf8");
const sha = value => crypto.createHash("sha256").update(value).digest("hex");
const preview = await startTestPreviewServer({ envName: "SONIC_SWIPE_ORIGIN" });
const browser = await pw[engine].launch();
const context = await browser.newContext({ ...pw.devices[engine === "webkit" ? "iPhone 13" : "Pixel 7"],
  viewport: { width: 393, height: 1100 }, locale: "pt-BR", reducedMotion: "no-preference", serviceWorkers: "block" });
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const report = { engine, mode: bundle ? "bundle" : "source", origin: preview.baseUrl, expectedAppHash: sha(app), testHash: sha(await fs.readFile(new URL(import.meta.url))),
  swipeCssHash: sha(await fs.readFile(new URL("../web-swipe.css", import.meta.url))),
  fixture: `${bundle ? "Unmodified served app.min.js; response hash must match the local canonical bundle." : "Source app.js served as app.min.js."} Actual catalog restore, feedback and selection. A generated cover and a synthetic WAV served only at unambiguously declared eligible published candidates' preview URLs isolate motion from provider failures; URL-to-recording-key conflicts are rejected. All external network requests are intercepted. Playback advances before voting. Real mouse pointer gestures and synthetic touch cancellation in mobile browser emulation. Chromium additionally exercises natural no-hold trusted CDP touch through the original feedback/selection/preview flow.`, geometry: [], votes: [], checks: [], fixtureSelections: [], fixtureRefreshes: [], settleWaits: [], adversarial: [] };
const out = process.env.SONIC_SWIPE_MOTION_REPORT || new URL(`../.vercel/swipe-motion-20261209/${engine}-${bundle ? "bundle" : "source"}.json`, import.meta.url);
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#286c74"/></svg>';
const previewRecordings = new Map();
const ambiguousPreviewUrls = new Set();
const fixturePreviewRequests = [];
let fixtureRefresh = null;
let fixtureRefreshDiagnostic = null;
let fixtureRefreshSequence = 0;
function indexPreviewRecordingRows(rows) {
  for (const [url, key] of rows) {
    const keys = previewRecordings.get(url) || new Set(); keys.add(key); previewRecordings.set(url, keys);
    if (keys.size > 1) ambiguousPreviewUrls.add(url);
  }
}
async function refreshPreviewRecordings(reason) {
  // Hydration can add an actual next recording outside the friendly opening
  // subset. Read all real published candidate pools; never alter selection.
  if (fixtureRefresh) { fixtureRefreshDiagnostic.joinedCalls += 1; fixtureRefreshDiagnostic.joinedReasons.push(reason); return fixtureRefresh; }
  const diagnostic = fixtureRefreshDiagnostic = { id: ++fixtureRefreshSequence, hostStartedEpochMs: Date.now(),
    hostStartedMonotonicMs: performance.now(), reason, joinedCalls: 0, joinedReasons: [] };
  report.fixtureRefreshes.push(diagnostic);
  fixtureRefresh = page.evaluate(() => {
    const started = performance.now();
    if (typeof isTrackEligibleForRecommendation !== "function") return { rows: [], diagnostic: { notReady: true, browserStartedEpochMs: performance.timeOrigin + started, browserElapsedMs: performance.now() - started } };
    const tracks = [...catalog, ...CURATED_FRIENDLY_OPENING_TRACKS, ...suggestionQueueTracks,
      ...authorizedPreviewTracks, currentRecommendation].filter(Boolean);
    for (const editions of alternateCatalogRecordings.values()) tracks.push(...editions.values());
    for (const members of reviewedCatalogMembershipsByStyle.values()) tracks.push(...members.values());
    const rows = [], uniqueTracks = new Set(tracks);
    for (const track of uniqueTracks) {
      if (track.artistPreviewFallback || !isTrackEligibleForRecommendation(track)) continue;
      const key = recommendationTrackKey(track);
      if (!key) continue;
      for (const url of automaticDiscoveryPreviewCandidates(track)) rows.push([url, key]);
    }
    return { rows, diagnostic: { browserStartedEpochMs: performance.timeOrigin + started, browserStartedMonotonicMs: started,
      browserElapsedMs: performance.now() - started, trackReferences: tracks.length, uniqueTrackObjects: uniqueTracks.size, candidatePairs: rows.length } };
  }).then(result => {
    Object.assign(diagnostic, result.diagnostic);
    indexPreviewRecordingRows(result.rows);
    diagnostic.declaredUrlsAfter = previewRecordings.size;
  }, error => { diagnostic.error = { name: error.name, message: error.message }; throw error; }).finally(() => {
    diagnostic.hostFinishedEpochMs = Date.now(); diagnostic.hostElapsedMs = performance.now() - diagnostic.hostStartedMonotonicMs;
    fixtureRefresh = null; fixtureRefreshDiagnostic = null;
  });
  return fixtureRefresh;
}
async function bindRequestedPreview(url) {
  const started = performance.now(), cachedKeysBefore = [...(previewRecordings.get(url) || [])];
  const binding = { cachedKeysBefore, cacheKnownUnambiguous: cachedKeysBefore.length === 1,
    reason: cachedKeysBefore.length ? "cached_declaration_check_current_and_queue" : "unknown_url_check_current_and_queue" };
  if (cachedKeysBefore.length > 1) return { ...binding, reason: "cached_identity_ambiguity_rejected", hostElapsedMs: performance.now() - started };
  // A request for a declared URL must not synchronously rescan every catalog
  // object during the measured animation. Check only the actual current card
  // and queue; these can reveal a newly hydrated or reassigned URL conflict.
  const smallStarted = performance.now();
  const small = await page.evaluate(url => {
    const started = performance.now(), current = currentRecommendation;
    const tracks = new Set([current, ...suggestionQueueTracks].filter(Boolean)), rows = [];
    for (const track of tracks) {
      if (track.artistPreviewFallback || !isTrackEligibleForRecommendation(track)) continue;
      const key = recommendationTrackKey(track);
      if (key && automaticDiscoveryPreviewCandidates(track).includes(url)) rows.push([url, key]);
    }
    return { rows, currentKey: current ? recommendationTrackKey(current) : "",
      isCurrentDeclaredSource: trackPreview.getAttribute("src") === url,
      browserElapsedMs: performance.now() - started, checkedTrackObjects: tracks.size };
  }, url);
  binding.smallRead = { ...small, hostElapsedMs: performance.now() - smallStarted };
  indexPreviewRecordingRows(small.rows);
  if (!previewRecordings.has(url)) {
    binding.reason = "unknown_url_unbound_in_current_queue_full_census";
    await refreshPreviewRecordings("route_unknown_url_unbound_in_current_queue");
  } else if (!cachedKeysBefore.length) binding.reason = "unknown_url_bound_by_current_or_queue";
  const keys = previewRecordings.get(url);
  binding.currentKeyMismatch = Boolean(small.isCurrentDeclaredSource && (!small.currentKey || !keys?.has(small.currentKey)));
  if (binding.currentKeyMismatch) binding.reason = "current_declared_source_key_mismatch_rejected";
  else if (keys?.size > 1) binding.reason = "identity_ambiguity_rejected";
  binding.hostElapsedMs = performance.now() - started;
  return binding;
}
const rate = 16000, samples = rate * 30;
const wav = Buffer.alloc(44 + samples * 2);
wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
// Leave PCM zero-filled. The browser still decodes the stream and advances
// its playback clock without sending a 180 Hz tone to the test machine.
await page.route("**/*", async route => {
  const url = new URL(route.request().url());
  const previewRequest = previewRecordings.has(url.href) || route.request().resourceType() === "media" ||
    (url.origin === "https://audio-ssl.itunes.apple.com" && url.pathname.startsWith("/itunes-assets/"));
  if (previewRequest) {
    const binding = await bindRequestedPreview(url.href);
    const keys = previewRecordings.get(url.href);
    fixturePreviewRequests.push({ url: url.href, method: route.request().method(), recordingKeys: [...(keys || [])],
      binding, decision: binding.currentKeyMismatch ? "current_source_key_mismatch_rejected" : keys?.size === 1 ? "synthetic_bound_preview" : keys?.size > 1 ? "ambiguous_preview_rejected" : "undeclared_preview_rejected" });
    if (binding.currentKeyMismatch || !keys || keys.size !== 1) return route.abort();
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || "");
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), wav.length - 1) : wav.length - 1;
    const headers = { "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*" };
    if (start > end) return route.fulfill({ status: 416, headers: { ...headers, "Content-Range": `bytes */${wav.length}` } });
    if (range) headers["Content-Range"] = `bytes ${start}-${end}/${wav.length}`;
    return route.fulfill({ status: range ? 206 : 200, headers, contentType: "audio/wav", body: wav.subarray(start, end + 1) });
  }
  if (url.origin !== preview.baseUrl) return route.abort();
  if (url.pathname === "/__motion_cover.svg") return route.fulfill({ contentType: "image/svg+xml", body: svg });
  if (url.pathname.startsWith("/api/")) return route.fulfill({ json: { ok: true, enabled: false, items: [], tracks: [], count: 0 } });
  if (!bundle && url.pathname === "/app.min.js") return route.fulfill({ contentType: "text/javascript", body: app });
  return route.continue();
});

async function playingPreview(key, minimumTime) {
  await page.waitForFunction(({ key, minimumTime }) => recommendationTrackKey(currentRecommendation) === key &&
    trackPreviewElementMatchesTrack(currentRecommendation) && !trackPreview.paused && trackPreview.currentTime >= minimumTime,
    { key, minimumTime }, { polling: 50, timeout: 6000 });
  const playing = await page.evaluate(() => ({ url: trackPreview.currentSrc, time: trackPreview.currentTime }));
  const declaredKeys = previewRecordings.get(playing.url);
  assert.equal(declaredKeys?.size, 1, "The playing synthetic preview URL must bind unambiguously to one actual recording key");
  assert.ok(declaredKeys.has(key), "The playing synthetic preview must belong to the displayed recording");
  return playing;
}
async function present(index) {
  await refreshPreviewRecordings("outside_gesture_fixture_selection_preparation");
  const declaredPairs = [...previewRecordings].filter(([, keys]) => keys.size === 1).map(([url, keys]) => [url, [...keys][0]]);
  const selection = await page.evaluate(({ index, cover, declaredPairs }) => {
    stopPlaybackForFeedbackTransition("motion_fixture_selection");
    const votedKeys = new Set([...likedTrackHistory, ...dislikedTrackHistory].map(likedTrackKeyFromEntry));
    const declared = new Map(declaredPairs), excludedMusicOnly = [];
    const pool = CURATED_FRIENDLY_OPENING_TRACKS.filter(track => {
      if (!isTrackEligibleForRecommendation(track) || votedKeys.has(recommendationTrackKey(track))) return false;
      const key = recommendationTrackKey(track), candidates = automaticDiscoveryPreviewCandidates(track);
      const supported = candidates.some(url => declared.get(url) === key);
      if (!supported) excludedMusicOnly.push({ key, artist: track.artist, title: track.song, style: track.style,
        rawPreviewUrl: track.previewUrl || "", automaticCandidates: candidates,
        reason: candidates.length ? "no_unambiguous_declared_direct_preview_binding" : "no_supported_automatic_preview_candidate" });
      return supported;
    });
    const selected = pool[index % pool.length];
    if (!selected) throw new Error("No eligible source-bound automatic recording for the synthetic motion fixture");
    const track = { ...selected, coverArtUrl: cover, coverUrl: cover, imageUrl: "", artistImageUrl: "", artistImageSource: "" };
    setActiveAppTab("discover");
    styleEl.value = ""; contextEl.value = ""; energyEl.value = ""; bpmEl.value = ""; vocalsEl.value = "";
    restoreRecommendationSurfaceSnapshot({ track, prefs: prefsFromManualControls(), discovery: null }, { restartPreview: true });
    firstRecommendationCompleted = true;
    return { key: recommendationTrackKey(track), artist: track.artist, title: track.song,
      automaticCandidates: automaticDiscoveryPreviewCandidates(track), eligibleFixturePoolSize: pool.length, excludedMusicOnly };
  }, { index, cover: `${preview.baseUrl}/__motion_cover.svg`, declaredPairs });
  report.fixtureSelections.push({ requestedIndex: index, ...selection });
  const key = selection.key;
  await page.waitForFunction(() => topSwipeImage.complete && topSwipeImage.naturalWidth > 0);
  await playingPreview(key, 1);
  await page.locator("#topSwipeCard").scrollIntoViewIfNeeded();
  await page.waitForTimeout(260);
  return key;
}
async function history() {
  return page.evaluate(() => ({ likes: likedTrackHistory.length, passes: dislikedTrackHistory.length, signals: userStats.swipeTrainingSignals }));
}
async function coldStartState() {
  return page.evaluate(() => ({ key: currentRecommendation ? recommendationTrackKey(currentRecommendation) : null,
    emptyCard: topSwipeCard.classList.contains("is-empty"), firstCompleted: firstRecommendationCompleted,
    firstBusy: firstRecommendationBusy, recommendationBusy: recommendationRunBusy, swipeBusy: swipeFeedbackBusy,
    actionBusy: discoveryActionBusy(), likeDisabled: topSwipeLikeBtn.disabled, passDisabled: topSwipePassBtn.disabled,
    owner: { type: activePlayback.type, key: activePlayback.trackKey, state: activePlayback.state, samePlayer: activePlayback.player === trackPreview },
    source: trackPreview.currentSrc, declared: trackPreview.getAttribute("src") || "",
    owned: currentRecommendation ? ownedTrackPreviewSource(currentRecommendation, trackPreview) : "",
    bound: Boolean(currentRecommendation && trackPreviewElementMatchesTrack(currentRecommendation)) }));
}
async function waitForColdPreviewOwnership(key) {
  await page.waitForFunction(key => currentRecommendation && recommendationTrackKey(currentRecommendation) === key &&
    !firstRecommendationBusy && !recommendationRunBusy && !swipeFeedbackBusy && !discoveryActionBusy() &&
    !topSwipeLikeBtn.disabled && !topSwipePassBtn.disabled && trackPreviewElementMatchesTrack(currentRecommendation) &&
    activePlayback.type === "preview" && activePlayback.player === trackPreview && activePlayback.trackKey === key && activePlayback.state === "playing" &&
    trackPreview.currentSrc && trackPreview.currentSrc === trackPreview.getAttribute("src") &&
    ownedTrackPreviewSource(currentRecommendation, trackPreview) === trackPreview.currentSrc,
    key, { polling: 50, timeout: 30000 });
}
async function verifyColdStartFirstVote() {
  const cold = report.coldStart = { status: "started", stage: "fresh_empty_surface", source: "Actual first-listen and Like buttons; no selection restore, preference/state injection or forced first-complete assignment.",
    syntheticAudioOnly: true, providerAvailabilityClaim: false, physicalDeviceClaim: false, extraPlayInputs: 0, inputs: [] };
  try {
    cold.initial = await coldStartState(); cold.historyBefore = await history();
    assert.equal(cold.initial.key, null, "The fresh post-consent app must have no recommendation before the actual first-listen input");
    assert.equal(cold.initial.emptyCard, true); assert.equal(cold.initial.firstCompleted, false);
    assert.equal(cold.historyBefore.likes, 0); assert.equal(cold.historyBefore.passes, 0);
    cold.stage = "actual_first_listen";
    await page.locator("#topSwipeSurpriseBtn").click(); cold.inputs.push("#topSwipeSurpriseBtn click");
    await page.waitForFunction(() => Boolean(currentRecommendation && recommendationTrackKey(currentRecommendation)), undefined, { timeout: 30000 });
    const firstKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation)); cold.firstKey = firstKey;
    cold.firstPreview = await playingPreview(firstKey, 1);
    await waitForColdPreviewOwnership(firstKey); cold.firstReady = await coldStartState();
    cold.stage = "actual_first_like"; const before = await history();
    await page.locator("#topSwipeLikeBtn").click(); cold.inputs.push("#topSwipeLikeBtn click");
    await settle(firstKey);
    const nextKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
    assert.notEqual(nextKey, firstKey, "The first real Like must advance to another recording");
    cold.nextKey = nextKey; cold.nextPreview = await playingPreview(nextKey, 1);
    await waitForColdPreviewOwnership(nextKey); cold.after = await coldStartState(); cold.historyAfter = await history();
    cold.firstLikeEntries = await page.evaluate(key => likedTrackHistory.filter(entry => likedTrackKeyFromEntry(entry) === key).length, firstKey);
    cold.firstPassEntries = await page.evaluate(key => dislikedTrackHistory.filter(entry => likedTrackKeyFromEntry(entry) === key).length, firstKey);
    assert.equal(cold.firstLikeEntries, 1); assert.equal(cold.firstPassEntries, 0);
    assert.equal(cold.historyAfter.likes, before.likes + 1); assert.equal(cold.historyAfter.passes, before.passes);
    cold.status = "passed"; cold.stage = "completed";
    report.checks.push("Fresh actual first-listen starts owned synthetic preview, releases busy owners and controls; one actual Like records once and autoplays the different next recording without extra Play");
  } catch (error) { cold.status = "failed"; cold.error = error.stack || error.message; throw error; }
}
async function trace() {
  await page.evaluate(() => {
    window.motionTrace = [];
    window.motionTraceRunning = true;
    const start = performance.now();
    const read = el => {
      if (!el) return null;
      const rect = el.getBoundingClientRect(), style = getComputedStyle(el), matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, tx: matrix.m41, ty: matrix.m42, a: matrix.a, b: matrix.b, opacity: Number(style.opacity) };
    };
    const sample = () => {
      const ghost = document.querySelector(".web-swipe-exit-ghost");
      motionTrace.push({ ms: performance.now() - start, key: recommendationTrackKey(currentRecommendation), busy: swipeFeedbackBusy,
        ghost: read(ghost), card: read(topSwipeCard), hidden: topSwipeCard.classList.contains("is-swipe-awaiting"),
        likeDisabled: topSwipeLikeBtn.disabled, passDisabled: topSwipePassBtn.disabled,
        scrollWidth: document.documentElement.scrollWidth, width: document.documentElement.clientWidth });
      if (window.motionTraceRunning && performance.now() - start < 30000) requestAnimationFrame(sample);
    };
    sample();
  });
}
async function finishTrace() {
  return page.evaluate(() => { window.motionTraceRunning = false; return window.motionTrace; });
}
let settleSequence = 0;
async function settle(key) {
  await page.waitForFunction(key => !swipeFeedbackBusy && recommendationTrackKey(currentRecommendation) !== key, key, { timeout: 30000 });
  const diagnostic = { id: ++settleSequence, beforeKey: key, hostStartedEpochMs: Date.now(), hostStartedMonotonicMs: performance.now() };
  report.settleWaits.push(diagnostic);
  try {
    await page.waitForFunction(id => {
      // This acceptance expression and its3s/50ms polling contract are unchanged.
      const settled = !document.querySelector(".web-swipe-exit-ghost,.web-swipe-reaction") && topSwipeCard.getAnimations().length === 0;
      try {
        const now = performance.now(), motion = swipeVisualMotions.get(topSwipeCard), animations = topSwipeCard.getAnimations();
        const all = window.motionSettleDiagnostics ||= [];
        let trace = all.find(item => item.id === id);
        if (!trace) { trace = { id, firstSampleEpochMs: performance.timeOrigin + now, totalSamples: 0, shiftedSamples: 0, samples: [] }; all.push(trace); }
        trace.totalSamples += 1;
        trace.samples.push({ now, epochMs: performance.timeOrigin + now, settled, visibility: document.visibilityState, hidden: document.hidden,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          ghostCount: document.querySelectorAll(".web-swipe-exit-ghost").length, reactionCount: document.querySelectorAll(".web-swipe-reaction").length,
          cardAnimationCount: animations.length, cardAnimations: animations.map(animation => ({ kind: animation.constructor?.name || null,
            animationName: animation.animationName || null, transitionProperty: animation.transitionProperty || null,
            state: animation.playState, pending: animation.pending, currentTime: animation.currentTime, tracked: animation === motion })),
          trackedCardMotion: Boolean(motion), busy: swipeFeedbackBusy, currentKey: recommendationTrackKey(currentRecommendation),
          owner: { type: activePlayback.type, state: activePlayback.state, key: activePlayback.trackKey, generation: activePlayback.generation,
            samePlayer: activePlayback.player === trackPreview } });
        if (trace.samples.length > 96) { trace.samples.shift(); trace.shiftedSamples += 1; }
      } catch (_) { /* Passive diagnostics cannot change the original acceptance result. */ }
      return settled;
    }, diagnostic.id, { polling: 50, timeout: 3000 });
    diagnostic.pollPassed = true;
  } catch (error) { diagnostic.pollPassed = false; diagnostic.error = { name: error.name, message: error.message }; throw error; }
  finally { diagnostic.hostFinishedEpochMs = Date.now(); diagnostic.hostElapsedMs = performance.now() - diagnostic.hostStartedMonotonicMs; }
  // Visual completion does not release the independent recommendation owner.
  // Observe its ordinary release; never enable controls or retry the decision.
  const readiness = diagnostic.controlReadiness = { timeoutMs: 8000, hostStartedEpochMs: Date.now(),
    hostStartedMonotonicMs: performance.now(), before: await page.evaluate(() => window.motionFeedbackControlState?.() || null) };
  try {
    await page.waitForFunction(beforeKey => {
      const buttons = [topSwipeLikeBtn, topSwipePassBtn, swipeLikeBtn, swipePassBtn];
      return Boolean(currentRecommendation && recommendationTrackKey(currentRecommendation) !== beforeKey) &&
        !firstRecommendationBusy && !recommendationRunBusy && !swipeFeedbackBusy && !discoveryActionBusy() &&
        !firstRecommendationPromise && !pendingSwipeAdvance &&
        buttons.every(button => button?.isConnected && !button.disabled);
    }, key, { polling: 50, timeout: readiness.timeoutMs });
    readiness.passed = true;
  } catch (error) {
    readiness.passed = false; readiness.error = { name: error.name, message: error.message }; throw error;
  } finally {
    readiness.hostFinishedEpochMs = Date.now(); readiness.hostElapsedMs = performance.now() - readiness.hostStartedMonotonicMs;
    readiness.after = await page.evaluate(() => window.motionFeedbackControlState?.() || null).catch(() => null);
  }
  await page.waitForTimeout(60);
  assert.equal(await page.locator(".web-swipe-exit-ghost, .web-swipe-reaction").count(), 0);
  assert.equal(await page.evaluate(() => topSwipeCard.classList.contains("is-swipe-awaiting")), false);
  assert.equal(await page.locator("#topSwipeLikeBtn").isEnabled(), true);
  assert.equal(await page.locator("#topSwipePassBtn").isEnabled(), true);
}
async function vote(kind, index, { reduced = false, fault = false, doubleTap = false } = {}) {
  const key = await present(index), before = await history();
  await trace();
  let drag = null;
  if (fault) await page.evaluate(() => {
    window.motionOriginalAnimate = Element.prototype.animate;
    Element.prototype.animate = function(...args) {
      if (this.id === "topSwipeCard" || this.classList.contains("web-swipe-exit-ghost") || this.classList.contains("web-swipe-reaction")) {
        throw new DOMException("QA decorative WAAPI fault", "InvalidStateError");
      }
      return window.motionOriginalAnimate.apply(this, args);
    };
  });
  if (kind === "drag") {
    const box = await page.locator("#topSwipeCard").boundingBox();
    const x = box.x + box.width * .62, y = box.y + Math.min(box.height / 2, 140);
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x - 110, y + 3, { steps: 8 });
    drag = await page.locator("#topSwipeCard").evaluate(el => {
      const style = getComputedStyle(el), matrix = new DOMMatrixReadOnly(style.transform);
      return { tx: matrix.m41, rotation: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI, locked: swipeDragState?.locked, pointerType: swipeDragState?.pointerType };
    });
    assert.equal(drag.locked, true, "Real pointer movement must lock the horizontal gesture");
    assert.ok(drag.tx < -80, `Real drag must displace the card: ${JSON.stringify(drag)}`);
    await page.mouse.up();
  } else {
    const button = page.locator(kind === "like" ? "#topSwipeLikeBtn" : "#topSwipePassBtn");
    if (doubleTap) await button.dblclick({ delay: 0 });
    else await button.click();
  }
  await settle(key);
  if (fault) await page.evaluate(() => { Element.prototype.animate = window.motionOriginalAnimate; delete window.motionOriginalAnimate; });
  const frames = await finishTrace(), after = await history();
  const decision = kind === "like" ? "likes" : "passes";
  const matchingEntries = await page.evaluate(({ key, decision }) => (decision === "likes" ? likedTrackHistory : dislikedTrackHistory).filter(row => likedTrackKeyFromEntry(row) === key).length, { key, decision });
  assert.equal(matchingEntries, 1, "The displayed recording must receive exactly one feedback entry");
  if (doubleTap) {
    // A second physical click may arrive after the next recording is already
    // rendered and unlocked. It can vote once on that different recording.
    assert.ok(after[decision] >= before[decision] + 1 && after[decision] <= before[decision] + 2);
    const keys = await page.evaluate(decision => (decision === "likes" ? likedTrackHistory : dislikedTrackHistory).map(likedTrackKeyFromEntry), decision);
    assert.equal(new Set(keys).size, keys.length, "Rapid clicks cannot duplicate recording feedback");
  } else assert.equal(after[decision], before[decision] + 1, "One gesture/button must persist exactly one feedback entry");
  const ghosts = frames.filter(frame => frame.ghost);
  const entries = frames.filter(frame => frame.key !== key && !frame.hidden && frame.card.opacity > .35 && frame.card.opacity < .99);
  if (!reduced && !fault) {
    assert.ok(ghosts.length >= 2, "Exit must be rendered on multiple animation frames");
    const translations = ghosts.map(frame => frame.ghost.tx);
    assert.ok(Math.max(...translations) - Math.min(...translations) > 18, "Ghost must actually travel, not only exist");
    assert.ok(ghosts.some(frame => frame.ghost.opacity > .1 && frame.ghost.opacity < .99), "Exit must visibly fade");
    assert.ok(entries.length, "Next actual card must visibly enter");
  } else assert.equal(ghosts.length, 0, "Reduced motion/failing decoration must not leave a visible ghost");
  const last = frames.at(-1);
  assert.ok(Math.abs(last.card.tx) < .1 && Math.abs(last.card.ty) < .1 && last.card.opacity === 1, "Next card must settle at its center");
  assert.ok(frames.every(frame => frame.scrollWidth <= frame.width), "Animation must not create horizontal document overflow");
  const nextPreview = await playingPreview(last.key, .1);
  report.votes.push({ kind, reduced, fault, doubleTap, key, before, after, drag, frames, nextPreview, ghostFrames: ghosts.length, entryFrames: entries.length });
}

async function installPausedNativeMotionFixture() {
  await page.evaluate(() => {
    if (window.motionPausedNativeFixture) throw new Error("Paused motion fixture is already installed");
    const fixture = window.motionPausedNativeFixture = { original: Element.prototype.animate, records: [], playEvents: [] };
    fixture.onPlay = event => event.target === trackPreview && fixture.playEvents.push({ at: performance.now(), key: recommendationTrackKey(currentRecommendation),
      source: trackPreview.currentSrc, owned: ownedTrackPreviewSource(currentRecommendation, trackPreview) });
    document.addEventListener("play", fixture.onPlay, true);
    Element.prototype.animate = function(...args) {
      const motion = fixture.original.apply(this, args);
      if (this !== topSwipeCard && !this.classList.contains("web-swipe-exit-ghost") && !this.classList.contains("web-swipe-reaction")) return motion;
      const record = { motion, kind: this === topSwipeCard ? "entry" : this.classList.contains("web-swipe-exit-ghost") ? "ghost" : "reaction",
        createdAt: performance.now(), playCalls: 0, cancelCalls: [], finishedEventAt: null };
      fixture.records.push(record);
      motion.pause();
      // Keep the real native Animation and its native finished promise pending.
      // This deliberate fault prevents paint/fallback play from advancing it.
      Object.defineProperty(motion, "play", { configurable: true, value() { record.playCalls += 1; } });
      const cancel = motion.cancel;
      Object.defineProperty(motion, "cancel", { configurable: true, value(...cancelArgs) {
        record.cancelCalls.push(performance.now());
        return cancel.apply(this, cancelArgs);
      } });
      motion.addEventListener("finish", () => { record.finishedEventAt = performance.now(); }, { once: true });
      return motion;
    };
  });
}

async function pausedNativeMotionState() {
  return page.evaluate(() => {
    const fixture = window.motionPausedNativeFixture;
    const card = getComputedStyle(topSwipeCard), matrix = new DOMMatrixReadOnly(card.transform === "none" ? undefined : card.transform);
    return { now: performance.now(), key: recommendationTrackKey(currentRecommendation), busy: swipeFeedbackBusy,
      ghosts: document.querySelectorAll(".web-swipe-exit-ghost").length, reactions: document.querySelectorAll(".web-swipe-reaction").length,
      ownedEntry: swipeVisualMotions.has(topSwipeCard), nativeCardAnimations: topSwipeCard.getAnimations().length,
      copyOpacity: Number(getComputedStyle(topSwipeCard.querySelector(".swipe-hero-copy")).opacity), cardOpacity: Number(card.opacity),
      tx: matrix.m41, ty: matrix.m42, likeDisabled: topSwipeLikeBtn.disabled, passDisabled: topSwipePassBtn.disabled,
      pointer: swipeDragState ? { id: swipeDragState.pointerId, locked: swipeDragState.locked, dx: swipeDragState.dx, ownsCard: swipeDragState.element === topSwipeCard } : null,
      records: fixture.records.map(({ motion, ...record }) => ({ ...record, state: motion.playState, pending: motion.pending, currentTime: motion.currentTime })),
      playEvents: fixture.playEvents.slice() };
  });
}

async function restorePausedNativeMotionFixture() {
  await page.evaluate(() => {
    const fixture = window.motionPausedNativeFixture;
    if (!fixture) return;
    Element.prototype.animate = fixture.original;
    document.removeEventListener("play", fixture.onPlay, true);
    delete window.motionPausedNativeFixture;
  });
}

async function verifyPausedNativeMotionCleanup() {
  const check = { name: "paused_native_motion_watchdog", status: "started", syntheticAudioOnly: true,
    fault: "Native WAAPI objects stay paused; their play method is a no-op and native finished does not fulfill." };
  report.adversarial.push(check);
  const key = await present(8), before = await history();
  await installPausedNativeMotionFixture();
  try {
    check.key = key; check.before = before;
    await page.locator("#topSwipeLikeBtn").click();
    await page.waitForFunction(key => !swipeFeedbackBusy && recommendationTrackKey(currentRecommendation) !== key, key, { timeout: 30000 });
    check.afterDecision = await pausedNativeMotionState();
    assert.ok(check.afterDecision.records.some(record => record.kind === "ghost"), "The adversarial input must create an actual paused exit");
    assert.ok(check.afterDecision.records.some(record => record.kind === "reaction"), "The adversarial input must create an actual paused reaction");
    assert.ok(check.afterDecision.records.some(record => record.kind === "entry"), "The adversarial input must create an actual paused entry");
    await page.waitForFunction(() => !document.querySelector(".web-swipe-exit-ghost,.web-swipe-reaction") &&
      !swipeVisualMotions.has(topSwipeCard) && topSwipeCard.getAnimations().length === 0, undefined, { polling: 20, timeout: 1200 });
    check.cleaned = await pausedNativeMotionState();
    assert.ok(check.cleaned.records.every(record => record.finishedEventAt === null), "The native animations cannot naturally finish in this fixture");
    for (const record of check.cleaned.records) {
      assert.ok(record.cancelCalls.length, `The ${record.kind} must be explicitly canceled`);
      assert.ok(record.cancelCalls[0] - record.createdAt <= 1200, `The ${record.kind} cleanup must be bounded to 1200ms`);
    }
    assert.equal(check.cleaned.ghosts, 0); assert.equal(check.cleaned.reactions, 0); assert.equal(check.cleaned.ownedEntry, false);
    assert.equal(check.cleaned.nativeCardAnimations, 0); assert.equal(check.cleaned.copyOpacity, 1); assert.equal(check.cleaned.cardOpacity, 1);
    assert.equal(check.cleaned.busy, false); assert.equal(check.cleaned.likeDisabled, false); assert.equal(check.cleaned.passDisabled, false);
    check.nextPreview = await playingPreview(check.cleaned.key, 1);
    await waitForColdPreviewOwnership(check.cleaned.key);
    check.after = await history();
    assert.equal(check.after.likes, before.likes + 1); assert.equal(check.after.passes, before.passes);
    assert.equal(await page.evaluate(key => likedTrackHistory.filter(entry => likedTrackKeyFromEntry(entry) === key).length, key), 1);
    check.playEvents = (await pausedNativeMotionState()).playEvents;
    const nextPlayEvents = check.playEvents.filter(event => event.key === check.cleaned.key);
    assert.equal(nextPlayEvents.length, 1, "The next displayed recording must emit one actual preview play event, with no extra Play input");
    assert.equal(nextPlayEvents[0].source, check.nextPreview.url); assert.equal(nextPlayEvents[0].owned, check.nextPreview.url);
    check.status = "passed";
    report.checks.push("Paused native exit/reaction/entry cannot finish naturally: one real Like and next source-bound synthetic preview succeed; watchdog cancels all decorations within 1200ms and leaves copy and controls visible");
  } catch (error) { check.status = "failed"; check.error = error.stack || error.message; check.failure = await pausedNativeMotionState().catch(() => null); throw error; }
  finally { await restorePausedNativeMotionFixture(); }
}

async function verifyOldEntryCannotResetHeldDrag() {
  const check = { name: "old_entry_deadline_preserves_new_held_drag", status: "started", syntheticAudioOnly: true };
  report.adversarial.push(check);
  const key = await present(9), before = await history();
  await installPausedNativeMotionFixture();
  try {
    check.entryStartedAt = await page.evaluate(() => { animateTopSwipeEntry(currentRecommendation); return performance.now(); });
    const box = await page.locator("#topSwipeCard").boundingBox();
    const x = box.x + box.width * .62, y = box.y + Math.min(box.height / 2, 140);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 110, y + 3, { steps: 8 });
    check.initialHold = await pausedNativeMotionState();
    assert.equal(check.initialHold.pointer?.locked, true); assert.equal(check.initialHold.pointer?.ownsCard, true);
    assert.ok(check.initialHold.tx > 100); assert.equal(check.initialHold.ownedEntry, false);
    await page.waitForFunction(start => performance.now() - start >= 1200, check.entryStartedAt, { polling: 20, timeout: 3000 });
    check.lateHold = await pausedNativeMotionState();
    assert.equal(check.lateHold.key, key); assert.equal(check.lateHold.pointer?.id, check.initialHold.pointer.id);
    assert.equal(check.lateHold.pointer?.locked, true); assert.equal(check.lateHold.pointer?.ownsCard, true);
    assert.ok(Math.abs(check.lateHold.tx - check.initialHold.tx) < .1, "An old entry's deadline cannot reset the new held gesture");
    assert.equal(check.lateHold.ghosts, 0); assert.equal(check.lateHold.reactions, 0); assert.equal(check.lateHold.copyOpacity, 1);
    assert.deepEqual(await history(), before, "Holding beyond the old deadline cannot register feedback");
    await page.keyboard.press("Escape"); await page.mouse.up(); await page.waitForTimeout(450);
    check.canceled = await pausedNativeMotionState();
    assert.equal(check.canceled.pointer, null); assert.ok(Math.abs(check.canceled.tx) < .1);
    assert.equal(check.canceled.key, key); assert.deepEqual(await history(), before);
    check.preview = await playingPreview(key, 1); check.status = "passed";
    report.checks.push("A real held drag interrupts a paused old entry and survives its former deadline without pointer/transform reset or feedback; Escape returns it without changing the recording");
  } catch (error) { check.status = "failed"; check.error = error.stack || error.message; check.failure = await pausedNativeMotionState().catch(() => null); throw error; }
  finally { await restorePausedNativeMotionFixture(); }
}

// Natural touch end-to-end extension. Frozen fixture provenance:
// scripts/test-web-swipe-motion.mjs SHA256 73fd8dd4e68b393e155c6325d00f9ea3f93e3a9e47169e2cd63e1d0da4663d10.
// Reuses its exact source-to-preview binder, original controller and independent
// 3s visual / 8s owner readiness criteria. Only pre-case fixture preparation
// may restore a recording; all subsequent choices in this sequence are real.
report.naturalTouch = {
  kind: "natural-touch-original-feedback-and-bound-synthetic-audio",
  baseHarnessSha256: "73fd8dd4e68b393e155c6325d00f9ea3f93e3a9e47169e2cd63e1d0da4663d10",
  input: "Chromium CDP trusted touch; no artificial pre-move hold",
  status: engine === "chromium" ? "planned" : "not-supported-in-this-engine",
  plannedFeedbackCases: engine === "chromium" ? 10 : 0,
  plannedVerticalCancelCases: engine === "chromium" ? 1 : 0,
  plannedReservedCardVerticalCases: engine === "chromium" ? 1 : 0,
  cases: [],
  limits: ["Synthetic WAV and exact declared preview bindings do not establish provider availability.",
    "Chromium touch is not native Safari, a physical iPhone, continuous acoustic playback or measured FPS.",
    "The existing fixture restores an eligible initial recording once; the actual selector and completeSwipeFeedback are not replaced."]
};
async function naturalTouchSnapshot() {
  return page.evaluate(() => {
    const c = getComputedStyle(topSwipeCard), m = new DOMMatrixReadOnly(c.transform === "none" ? undefined : c.transform);
    return { at: performance.now(), key: recommendationTrackKey(currentRecommendation),
      firstBusy: firstRecommendationBusy, runBusy: recommendationRunBusy, swipeBusy: swipeFeedbackBusy,
      actionBusy: discoveryActionBusy(), pendingFirst: Boolean(firstRecommendationPromise), pendingAdvance: Boolean(pendingSwipeAdvance),
      gesture: swipeDragState ? { id: swipeDragState.pointerId, locked: swipeDragState.locked,
        dx: swipeDragState.dx, dy: swipeDragState.dy, suppressFlick: swipeDragState.suppressFlick,
        captured: topSwipeCard.hasPointerCapture(swipeDragState.pointerId) } : null,
      tx: m.m41, ty: m.m42, scrollY, entryOwned: swipeVisualMotions.has(topSwipeCard),
      likeDisabled: topSwipeLikeBtn.disabled, passDisabled: topSwipePassBtn.disabled,
      ghosts: document.querySelectorAll(".web-swipe-exit-ghost,.web-swipe-reaction").length,
      completeHandlerOriginal: window.__naturalCompleteReference === completeSwipeFeedback,
      preview: { source: trackPreview.currentSrc, declared: trackPreview.getAttribute("src"),
        owned: ownedTrackPreviewSource(currentRecommendation, trackPreview), bound: trackPreviewElementMatchesTrack(currentRecommendation),
        time: trackPreview.currentTime, paused: trackPreview.paused },
      history: { likes: likedTrackHistory.length, passes: dislikedTrackHistory.length, signals: userStats.swipeTrainingSignals } };
  });
}
async function naturalTouchPoint(region, allowScroll) {
  const target = page.locator(region === "title" ? "#topSwipeCard .swipe-hero-copy h4" : "#topSwipeCard .swipe-hero-art");
  if (allowScroll) await target.scrollIntoViewIfNeeded();
  const point = await target.evaluate((element, region) => {
    const box = element.getBoundingClientRect(), x = region === "gutter" ? 8 : box.left + box.width / 2, y = box.top + box.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (region !== "gutter" && CSS.supports("-webkit-touch-callout", "none") && hit !== document.getElementById("topSwipeCard")) {
      throw new Error("iOS must capture both artwork and title touches directly on the card");
    }
    return { x, y, target: hit?.tagName + "#" + (hit?.id || ""), insideCard: Boolean(hit?.closest("#topSwipeCard")),
      viewportWidth: innerWidth, viewportHeight: innerHeight };
  }, region);
  if (region === "gutter") assert.ok(!point.insideCard && point.y > 115 && point.y < point.viewportHeight - 8, "Ordinary page scroll must start in the visible gutter outside the card");
  else assert.ok(point.insideCard && point.y > 8 && point.y < point.viewportHeight - 8, "Natural input must start on the real visible card");
  return point;
}
async function naturalTouchInput(cdp, point, moves) {
  const touch = (dx, dy) => ({ x: point.x + dx, y: point.y + dy, id: 0, radiusX: 4, radiusY: 4, force: 1 });
  for (const [dx, dy] of moves) {
    assert.ok(point.x + dx > 3 && point.x + dx < point.viewportWidth - 3, "The path must remain inside the real touch viewport");
    assert.ok(point.y + dy > 3 && point.y + dy < point.viewportHeight - 3);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touch(0, 0)] });
  // Send the first move immediately after the input acknowledgement. The 16ms
  // later cadence supplies a genuine multi-event curved/oblique path, not a
  // single synthesized terminal PointerEvent or a long pre-move press.
  for (let i = 0; i < moves.length; i++) {
    const [dx, dy] = moves[i];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [touch(dx, dy)] });
    if (i + 1 < moves.length) await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function naturalTouchEvidence() {
  return page.evaluate(() => ({ events: window.__naturalEvents.slice(), plays: window.__naturalPlays.slice(),
    droppedEvents: window.__naturalEventsDropped, handlerOriginal: window.__naturalCompleteReference === completeSwipeFeedback }));
}
async function verifyNaturalTrustedTouchFlow() {
  const cdp = await context.newCDPSession(page);
  let activeCase;
  await page.evaluate(() => {
    window.__naturalCompleteReference = completeSwipeFeedback;
    window.__naturalEvents = []; window.__naturalPlays = []; window.__naturalEventsDropped = 0;
    window.__naturalListeners = [];
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "gotpointercapture", "lostpointercapture"]) {
      const listener = event => {
        if (!event.target?.closest?.("#topSwipeCard") && !swipeDragState && !(window.__naturalObserveOutsideTouch && event.pointerType === "touch")) return;
        const state = swipeDragState;
        window.__naturalEvents.push({ type, trusted: event.isTrusted, pointerType: event.pointerType, pointerId: event.pointerId,
          at: performance.now(), stamp: event.timeStamp, x: event.clientX, y: event.clientY,
          target: event.target?.tagName + "#" + (event.target?.id || ""),
          cancelable: event.cancelable, defaultPrevented: event.defaultPrevented,
          lockedBeforeHandler: state?.locked || false, dxBeforeHandler: state?.dx ?? null, dyBeforeHandler: state?.dy ?? null,
          suppressFlickBeforeHandler: state?.suppressFlick || false,
          cardOwnsCapture: state ? topSwipeCard.hasPointerCapture(state.pointerId) : false });
        if (window.__naturalEvents.length > 256) { window.__naturalEvents.shift(); window.__naturalEventsDropped++; }
      };
      document.addEventListener(type, listener, { capture: true, passive: true });
      window.__naturalListeners.push([type, listener]);
    }
    window.__naturalOnPlay = event => event.target === trackPreview && window.__naturalPlays.push({ at: performance.now(), key: recommendationTrackKey(currentRecommendation),
      source: trackPreview.currentSrc, owned: ownedTrackPreviewSource(currentRecommendation, trackPreview) });
    document.addEventListener("play", window.__naturalOnPlay, true);
  });
  try {
    const initialKey = await present(10);
    await waitForColdPreviewOwnership(initialKey);
    report.naturalTouch.initialFixtureKey = initialKey;
    const deliveredKeys = report.naturalTouch.deliveredKeys = [initialKey];
    const mirrored = points => points.map(([dx, dy]) => [-dx, dy]);
    const curved = [[30, 2], [100, 10], [10, 26], [-30, 28], [110, 24]];
    const oblique = [[6, 11], [25, 14], [60, 18], [115, 25]];
    const diagonal = [[20, 5], [55, 13], [95, 22], [130, 28]];
    const cases = [
      { name: "natural-curved-cover-right", region: "cover", direction: "like", moves: curved },
      { name: "natural-curved-cover-left", region: "cover", direction: "pass", moves: mirrored(curved) },
      { name: "natural-oblique-title-right", region: "title", direction: "like", moves: oblique },
      { name: "natural-oblique-title-left", region: "title", direction: "pass", moves: mirrored(oblique) },
      { name: "natural-diagonal-cover-right", region: "cover", direction: "like", moves: diagonal },
      { name: "natural-diagonal-title-left", region: "title", direction: "pass", moves: mirrored(diagonal) }
    ];
    async function runFeedback(spec, allowScroll = true) {
      activeCase = { name: spec.name, status: "started", region: spec.region, direction: spec.direction,
        path: spec.moves, input: "CDP trusted touch", artificialPreMoveHoldMs: 0 };
      report.naturalTouch.cases.push(activeCase);
      const key = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
      await waitForColdPreviewOwnership(key);
      const point = await naturalTouchPoint(spec.region, allowScroll), before = await naturalTouchSnapshot();
      assert.equal(before.completeHandlerOriginal, true); assert.equal(before.gesture, null);
      assert.equal(before.firstBusy || before.runBusy || before.swipeBusy || before.actionBusy, false);
      activeCase.point = point; activeCase.before = before;
      await page.evaluate(() => { window.__naturalEvents = []; window.__naturalPlays = []; window.__naturalEventsDropped = 0; });
      await trace();
      await naturalTouchInput(cdp, point, spec.moves);
      activeCase.afterRelease = await naturalTouchSnapshot();
      activeCase.eventsAtRelease = await naturalTouchEvidence();
      const events = activeCase.eventsAtRelease.events;
      assert.ok(events.length && events.every(event => event.trusted && event.pointerType === "touch"), "Every observed natural input must be real trusted touch");
      assert.equal(activeCase.eventsAtRelease.droppedEvents, 0);
      assert.equal(events.filter(event => event.type === "pointercancel").length, 0, "The committed path must not be a canceled browser touch");
      const down = events.find(event => event.type === "pointerdown"), up = events.find(event => event.type === "pointerup");
      assert.ok(down && up, "Natural case requires an actual pointer release, not controller invocation");
      const deliveredMoves = events.filter(event => event.type === "pointermove");
      let pathIndex = 0;
      for (const event of deliveredMoves) {
        const expected = spec.moves[pathIndex];
        if (expected && Math.abs(event.x - point.x - expected[0]) <= 1 && Math.abs(event.y - point.y - expected[1]) <= 1) pathIndex++;
      }
      assert.equal(pathIndex, spec.moves.length, "All curved/oblique path points must actually reach the app; coalesced input is not an exercised case");
      activeCase.firstMoveDelayMs = events.find(event => event.type === "pointermove").at - down.at;
      activeCase.inputElapsedMs = up.at - down.at;
      assert.ok(activeCase.firstMoveDelayMs < 250, "This case must not silently turn into a long-hold drag");
      await settle(key);
      const nextKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
      assert.notEqual(nextKey, key);
      assert.equal(deliveredKeys.includes(nextKey), false, "The natural touch sequence cannot deliver a previous recording");
      deliveredKeys.push(nextKey);
      activeCase.nextPreview = await playingPreview(nextKey, 1);
      await waitForColdPreviewOwnership(nextKey);
      activeCase.after = await naturalTouchSnapshot();
      activeCase.events = await naturalTouchEvidence();
      const after = activeCase.after;
      assert.equal(after.history.likes, before.history.likes + (spec.direction === "like" ? 1 : 0));
      assert.equal(after.history.passes, before.history.passes + (spec.direction === "pass" ? 1 : 0));
      assert.equal(after.history.signals, before.history.signals + 1, "Natural release must train exactly once");
      const entries = await page.evaluate(key => ({ likes: likedTrackHistory.filter(entry => likedTrackKeyFromEntry(entry) === key).length,
        passes: dislikedTrackHistory.filter(entry => likedTrackKeyFromEntry(entry) === key).length }), key);
      assert.equal(entries.likes, spec.direction === "like" ? 1 : 0); assert.equal(entries.passes, spec.direction === "pass" ? 1 : 0);
      assert.equal(after.completeHandlerOriginal, true); assert.equal(after.gesture, null); assert.equal(after.ghosts, 0);
      assert.ok(!after.likeDisabled && !after.passDisabled && Math.abs(after.tx) < .25 && Math.abs(after.ty) < .25);
      assert.equal(after.preview.bound, true); assert.equal(after.preview.source, after.preview.owned);
      const nextPlays = activeCase.events.plays.filter(event => event.key === nextKey);
      assert.equal(nextPlays.length, 1, "The actual next source starts once without an extra Play input");
      assert.equal(nextPlays[0].source, activeCase.nextPreview.url); assert.equal(nextPlays[0].owned, activeCase.nextPreview.url);
      activeCase.frames = await finishTrace();
      const ghosts = activeCase.frames.filter(frame => frame.ghost);
      const incomingFrames = activeCase.frames.filter(frame => frame.key !== key && !frame.hidden && frame.card.opacity > .35 && frame.card.opacity < .99);
      assert.ok(ghosts.length >= 2, "A natural touch exit must render on multiple frames");
      const translations = ghosts.map(frame => frame.ghost.tx);
      assert.ok(Math.max(...translations) - Math.min(...translations) > 18, "Natural touch exit must visibly move");
      assert.ok(ghosts.some(frame => frame.ghost.opacity > .1 && frame.ghost.opacity < .99), "Natural touch exit must visibly fade");
      assert.ok(incomingFrames.length, "The next actual card must visibly enter after a natural touch");
      assert.ok(activeCase.frames.every(frame => frame.scrollWidth <= frame.width), "Natural touch cannot produce horizontal page overflow");
      activeCase.ghostFrames = ghosts.length; activeCase.entryFrames = incomingFrames.length;
      activeCase.status = "passed";
    }
    for (const spec of cases) await runFeedback(spec);

    activeCase = { name: "natural-reserved-card-vertical-no-vote", status: "started", input: "CDP trusted touch" };
    report.naturalTouch.cases.push(activeCase);
    const insideKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
    await waitForColdPreviewOwnership(insideKey);
    const insidePoint = await naturalTouchPoint("cover", true), insideBefore = await naturalTouchSnapshot();
    activeCase.point = insidePoint; activeCase.before = insideBefore;
    await page.evaluate(() => { window.__naturalEvents = []; window.__naturalPlays = []; window.__naturalEventsDropped = 0; });
    const insideMoves = [[2, -30], [3, -65], [3, -105]];
    await naturalTouchInput(cdp, insidePoint, insideMoves);
    await page.waitForFunction(() => !swipeDragState && !swipeFeedbackBusy &&
      Math.abs(new DOMMatrixReadOnly(getComputedStyle(topSwipeCard).transform).m41) < .25 &&
      Math.abs(new DOMMatrixReadOnly(getComputedStyle(topSwipeCard).transform).m42) < .25, undefined, { polling: 20, timeout: 1800 });
    const insideAfter = await naturalTouchSnapshot(); activeCase.after = insideAfter; activeCase.events = await naturalTouchEvidence();
    assert.equal(insideAfter.key, insideBefore.key); assert.deepEqual(insideAfter.history, insideBefore.history);
    assert.equal(insideAfter.completeHandlerOriginal, true); assert.equal(insideAfter.gesture, null);
    assert.ok(!insideAfter.likeDisabled && !insideAfter.passDisabled && insideAfter.ghosts === 0);
    assert.ok(Math.abs(insideAfter.scrollY - insideBefore.scrollY) <= 1, "Vertical input inside the reserved card must not scroll the page");
    assert.equal(insideAfter.preview.source, insideBefore.preview.source); assert.equal(insideAfter.preview.bound, true);
    assert.equal(insideAfter.preview.source, insideAfter.preview.owned); assert.equal(insideAfter.preview.paused, false);
    const insideEvents = activeCase.events.events;
    assert.ok(insideEvents.length && insideEvents.every(event => event.trusted && event.pointerType === "touch"));
    assert.equal(activeCase.events.droppedEvents, 0); assert.equal(activeCase.events.handlerOriginal, true);
    assert.equal(insideEvents.filter(event => event.type === "pointerdown").length, 1); assert.equal(insideEvents.filter(event => event.type === "pointerup").length, 1);
    assert.equal(insideEvents.some(event => event.type === "pointercancel"), false, "Reserved-card vertical input must reject voting without UA takeover");
    let insidePathIndex = 0;
    for (const event of insideEvents.filter(event => event.type === "pointermove")) {
      const expected = insideMoves[insidePathIndex];
      if (expected && Math.abs(event.x - insidePoint.x - expected[0]) <= 1 && Math.abs(event.y - insidePoint.y - expected[1]) <= 1) insidePathIndex++;
    }
    assert.equal(insidePathIndex, insideMoves.length, "The entire reserved-card vertical path must actually be delivered");
    activeCase.status = "passed"; report.naturalTouch.completedReservedCardVerticalCases = 1;
    report.checks.push("Reserved-card trusted vertical touch returns centered with no vote, page scroll, UA cancellation or preview source change");

    activeCase = { name: "natural-outside-card-vertical-scroll-no-vote", status: "started", input: "CDP trusted touch" };
    report.naturalTouch.cases.push(activeCase);
    const key = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
    await waitForColdPreviewOwnership(key);
    const point = await naturalTouchPoint("gutter", true), before = await naturalTouchSnapshot();
    activeCase.point = point; activeCase.before = before;
    await page.evaluate(() => { window.__naturalObserveOutsideTouch = true; });
    await page.evaluate(() => { window.__naturalEvents = []; window.__naturalPlays = []; window.__naturalEventsDropped = 0; });
    await naturalTouchInput(cdp, point, [[2, -30], [3, -65], [3, -105]]);
    await page.waitForFunction(() => !swipeDragState && !swipeFeedbackBusy &&
      Math.abs(new DOMMatrixReadOnly(getComputedStyle(topSwipeCard).transform).m41) < .25, undefined, { polling: 20, timeout: 1800 });
    const after = await naturalTouchSnapshot(); activeCase.after = after; activeCase.events = await naturalTouchEvidence();
    assert.equal(after.key, before.key); assert.deepEqual(after.history, before.history); assert.equal(after.completeHandlerOriginal, true);
    assert.equal(after.gesture, null); assert.ok(!after.likeDisabled && !after.passDisabled);
    assert.ok(after.scrollY > before.scrollY + 8, "The ordinary vertical touch must retain real browser scrolling");
    assert.ok(activeCase.events.events.length && activeCase.events.events.every(event => event.trusted && event.pointerType === "touch"));
    assert.equal(activeCase.events.droppedEvents, 0); assert.equal(activeCase.events.handlerOriginal, true);
    assert.ok(activeCase.events.events.some(event => event.type === "pointerdown") && activeCase.events.events.some(event => event.type === "pointercancel" && event.trusted), "The outside-card vertical control must observe genuine UA cancellation");
    await page.evaluate(() => { window.__naturalObserveOutsideTouch = false; });
    activeCase.status = "passed";
    // No restore, retry, button vote or history reset between UA cancellation
    // and this recovery. Recompute the actual hit target after native scrolling.
    await runFeedback({ name: "natural-horizontal-after-real-vertical-cancel", region: "cover", direction: "like",
      moves: [[25, 2], [65, 4], [110, 7], [130, 9]] }, false);
    assert.equal(report.naturalTouch.cases.length, 9, "Run all seven feedback paths, the reserved-card vertical rejection and genuine outside-card vertical control");
    assert.equal(report.naturalTouch.cases.filter(item => item.direction).length, 7);
    assert.ok(report.naturalTouch.cases.every(item => item.status === "passed"));
    report.naturalTouch.status = "passed";
    report.naturalTouch.completedFeedbackCases = 7;
    report.naturalTouch.completedVerticalCancelCases = 1;
    report.checks.push("Seven genuine no-hold CDP touch releases through original feedback, persistence, selection and exact bound synthetic audio; both directions, cover/title curved and oblique paths, normal diagonals, reserved-card vertical rejection, real outside-card vertical UA cancel then unassisted horizontal recovery");
    // Continue from the selector's actual next card as soon as the preceding
    // feedback completes. Do not wait for entry animation, preview or settle()
    // between these three gestures: a finished selection cannot discard DOWN.
    for (const [index, direction] of ["pass", "like", "pass"].entries()) {
      const sign = direction === "like" ? 1 : -1;
      const moves = [[25, 3], [65, 14], [115, 28]].map(([x, y]) => [x * sign, y]);
      activeCase = { name: `consecutive-touch-${index + 1}`, direction, region: "cover", path: moves,
        status: "started", input: "CDP trusted touch", explicitWaitForPriorAnimationOrAudio: false };
      report.naturalTouch.cases.push(activeCase);
      const point = await naturalTouchPoint("cover", false), before = await naturalTouchSnapshot();
      activeCase.point = point; activeCase.before = before;
      assert.equal(before.swipeBusy || before.runBusy || before.firstBusy, false, "A presented next card cannot retain a completed selection's cooldown");
      assert.equal(before.completeHandlerOriginal, true);
      await page.evaluate(() => { window.__naturalEvents = []; window.__naturalPlays = []; window.__naturalEventsDropped = 0; });
      await naturalTouchInput(cdp, point, moves);
      await page.waitForFunction(key => !swipeFeedbackBusy && recommendationTrackKey(currentRecommendation) !== key,
        before.key, { polling: 10, timeout: 8000 });
      const after = await naturalTouchSnapshot(); activeCase.after = after; activeCase.events = await naturalTouchEvidence();
      assert.equal(after.gesture, null); assert.equal(after.runBusy || after.swipeBusy || after.firstBusy, false);
      assert.equal(after.history.likes, before.history.likes + (direction === "like" ? 1 : 0));
      assert.equal(after.history.passes, before.history.passes + (direction === "pass" ? 1 : 0));
      activeCase.persistedFeedback = await page.evaluate(key => ({
        likes: likedTrackHistory.filter(entry => likedTrackKeyFromEntry(entry) === key).map(entry => ({ source: entry.source })),
        passes: dislikedTrackHistory.filter(entry => likedTrackKeyFromEntry(entry) === key).map(entry => ({ source: entry.source }))
      }), before.key);
      assert.equal(activeCase.persistedFeedback.likes.length, direction === "like" ? 1 : 0);
      assert.equal(activeCase.persistedFeedback.passes.length, direction === "pass" ? 1 : 0);
      // A rapid pass may precede confirmed listening. It still discards the
      // card exactly once, but must not become a negative musical preference.
      const passSource = activeCase.persistedFeedback.passes[0]?.source;
      if (direction === "pass") assert.ok(["swipe_pass", "unheard_pass"].includes(passSource));
      const learned = direction === "like" || passSource === "swipe_pass";
      assert.equal(after.history.signals, before.history.signals + Number(learned));
      assert.equal(deliveredKeys.includes(after.key), false); deliveredKeys.push(after.key);
      const events = activeCase.events.events;
      assert.ok(events.every(event => event.trusted && event.pointerType === "touch"));
      assert.equal(events.some(event => event.type === "pointercancel"), false);
      assert.equal(events.filter(event => event.type === "pointerdown").length, 1);
      assert.equal(events.filter(event => event.type === "pointerup").length, 1);
      let pathIndex = 0;
      for (const event of events.filter(event => event.type === "pointermove")) {
        const expected = moves[pathIndex];
        if (expected && Math.abs(event.x - point.x - expected[0]) <= 1 && Math.abs(event.y - point.y - expected[1]) <= 1) pathIndex++;
      }
      assert.equal(pathIndex, moves.length, "The consecutive gesture's real path must be delivered");
      assert.equal(activeCase.events.handlerOriginal, true); activeCase.status = "passed";
    }
    const lastCase = report.naturalTouch.cases.at(-1);
    await settle(lastCase.before.key);
    report.naturalTouch.burstFinalPreview = await playingPreview(lastCase.after.key, 1);
    report.naturalTouch.completedConsecutiveCases = 3;
    report.naturalTouch.totalFeedbackCases = 10;
    assert.equal(report.naturalTouch.cases.length, 12);
    assert.ok(report.naturalTouch.cases.every(item => item.status === "passed"));
    report.checks.push("Three consecutive actual touch gestures accept the next card without an animation/audio readiness wait, persist once each and end on a different source-bound playing preview");
  } catch (error) {
    if (activeCase) { activeCase.status = "failed"; activeCase.error = error.stack || error.message;
      activeCase.failure = await naturalTouchSnapshot().catch(() => null); activeCase.events = await naturalTouchEvidence().catch(() => null); }
    report.naturalTouch.status = "failed";
    // Cleanup after recording the original failure cannot convert it to pass.
    try { await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] }); } catch (_) {}
    throw error;
  } finally {
    await page.evaluate(() => {
      window.__naturalObserveOutsideTouch = false;
      for (const [type, listener] of window.__naturalListeners || []) document.removeEventListener(type, listener, true);
      document.removeEventListener("play", window.__naturalOnPlay, true);
    }).catch(() => null);
    await cdp.detach();
  }
}

try {
  const assetResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/app.min.js");
  const cssResponse = page.waitForResponse(response => new URL(response.url()).pathname === "/web-swipe.css");
  await page.goto(`${preview.baseUrl}/?qa=1&lang=pt&recommendation=0`, { waitUntil: "domcontentloaded" });
  const response = await assetResponse;
  const stylesheet = await cssResponse;
  report.servedSwipeCssHash = sha(await stylesheet.body());
  assert.equal(stylesheet.status(), 200);
  assert.equal(report.servedSwipeCssHash, report.swipeCssHash, "The rendered swipe CSS must match the local stylesheet");
  const servedApp = await response.body();
  report.appHash = sha(servedApp);
  report.appAsset = { url: response.url(), status: response.status(), bytes: servedApp.length, sha256: report.appHash };
  assert.equal(response.status(), 200, "The app asset must be served successfully");
  assert.equal(report.appHash, report.expectedAppHash, "The actual executed app bytes must match the selected local source/canonical bundle");
  await page.waitForFunction(() => typeof completeSwipeFeedback === "function");
  await refreshPreviewRecordings("initial_candidate_declaration_prewarm_before_first_input");
  for (const selector of ["#privacyEssentialBtn", '#languageScreen [data-lang="pt"]', "#authGuestBtn", "#usageGuideContinueBtn", "#tasteCalibrationSkipBtn"]) {
    if (await page.locator(selector).isVisible()) await page.locator(selector).click();
  }
  await page.locator("html.sonic-web-refresh").waitFor();
  await page.evaluate(() => {
    window.swipeMotionEvents = [];
    window.motionFeedbackControlEvents = [];
    window.motionFeedbackControlEventsDropped = 0;
    window.motionFeedbackControlState = () => {
      try {
        return { now: performance.now(), key: recommendationTrackKey(currentRecommendation),
          cardKey: topSwipeCard.dataset.swipeTrackKey || "", generation: recommendationSessionGeneration,
          hasTrack: Boolean(currentRecommendation), chartPreview: Boolean(currentRecommendation && discoverTrendsTrackDetails.has(currentRecommendation)),
          firstBusy: firstRecommendationBusy, runBusy: recommendationRunBusy, swipeBusy: swipeFeedbackBusy, actionBusy: discoveryActionBusy(),
          firstCompleted: firstRecommendationCompleted, firstRetryAvailable: firstRecommendationRetryAvailable,
          pendingFirstPromise: Boolean(firstRecommendationPromise), recoveryRetryBusy: recommendationRecoveryRetryBusy, previewRecoveryBusy,
          pendingAdvance: pendingSwipeAdvance ? { key: recommendationTrackKey(pendingSwipeAdvance.track),
            likedKey: recommendationTrackKey(pendingSwipeAdvance.likedTrack), positive: pendingSwipeAdvance.positive } : null,
          buttons: [topSwipeLikeBtn, topSwipePassBtn, swipeLikeBtn, swipePassBtn].filter(Boolean).map(button => ({ id: button.id, disabled: button.disabled, connected: button.isConnected })),
          owner: { type: activePlayback.type, state: activePlayback.state, key: activePlayback.trackKey, samePlayer: activePlayback.player === trackPreview } };
      } catch (error) { return { diagnosticError: error.message }; }
    };
    for (const name of ["syncSwipeFeedbackControls", "setInitialRecommendationBusy", "setRecommendationRunBusy"]) {
      const original = window[name];
      window[name] = function(...args) {
        let event;
        try {
          event = { name, before: window.motionFeedbackControlState(),
            requestedBusy: name === "syncSwipeFeedbackControls" ? args[1]?.busy ?? null : args[0],
            argumentTrackKey: name === "syncSwipeFeedbackControls" && args[0] ? recommendationTrackKey(args[0]) : null,
            stack: new Error().stack?.split("\n").slice(0, 8).join("\n") };
          window.motionFeedbackControlEvents.push(event);
          if (window.motionFeedbackControlEvents.length > 512) { window.motionFeedbackControlEvents.shift(); window.motionFeedbackControlEventsDropped += 1; }
        } catch (_) { /* A logger cannot change the setter call or its return. */ }
        try { return original.apply(this, args); }
        finally { try { if (event) event.after = window.motionFeedbackControlState(); } catch (_) {} }
      };
    }
    for (const name of ["animateTopSwipeExit", "animateTopSwipeEntry", "clearSwipeVisualGhosts", "resetSwipeCardPosition", "updateSwipeFeedbackCard", "advanceAfterSwipeFeedback", "tryInstantSwipeRecommendation"]) {
      const original = window[name];
      if (typeof original !== "function") continue;
      window[name] = function(...args) {
        const start = performance.now();
        const event = { name, start, busy: swipeFeedbackBusy, key: recommendationTrackKey(currentRecommendation), ghosts: document.querySelectorAll(".web-swipe-exit-ghost").length,
          stack: name === "clearSwipeVisualGhosts" ? new Error().stack : undefined };
        window.swipeMotionEvents.push(event);
        try { return original.apply(this, args); }
        finally { event.syncMs = performance.now() - start; }
      };
    }
  });
  report.build = await page.evaluate(() => SONIC_APP_BUILD_ID);
  await verifyColdStartFirstVote();
  const embedResets = await page.evaluate(() => {
    const host = document.createElement("div");
    host.hidden = true;
    document.body.appendChild(host);
    let frame = host.appendChild(document.createElement("iframe"));
    const fresh = resetEmbeddedPreviewFrame(frame) === frame;
    const resetLoaded = () => {
      const previous = frame;
      frame = resetEmbeddedPreviewFrame(frame);
      return frame !== previous && !previous.isConnected && frame.isConnected &&
        !frame.hasAttribute("src") && !frame.hasAttribute("srcdoc");
    };
    try {
      frame.setAttribute("src", "about:blank#test-player");
      const src = resetLoaded();
      frame.srcdoc = "<audio controls></audio>";
      const srcdoc = resetLoaded();
      frame.contentWindow.location.hash = "navigated-without-src";
      const navigated = resetLoaded();
      frame.contentDocument.body.append(document.createElement("audio"));
      const populated = resetLoaded();
      return { fresh, src, srcdoc, navigated, populated, repeated: resetEmbeddedPreviewFrame(frame) === frame };
    } finally { host.remove(); }
  });
  assert.deepEqual(embedResets, { fresh: true, src: true, srcdoc: true, navigated: true, populated: true, repeated: true });
  report.checks.push("Unused preview iframes retain identity; active sources, srcdoc and populated or navigated documents are discarded");
  for (const width of [320, 393, 1440]) {
    await page.setViewportSize({ width, height: 1100 });
    await present(width === 393 ? 0 : 1);
    let coverRequests = 0;
    const onRequest = request => {
      if (new URL(request.url()).pathname === "/__motion_cover.svg") coverRequests++;
    };
    page.on("request", onRequest);
    const geometry = await page.evaluate(async () => {
      const bounds = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
      const before = { card: bounds(topSwipeCard), art: bounds(topSwipeCard.querySelector(".swipe-hero-art")), copy: bounds(topSwipeCard.querySelector(".swipe-hero-copy")) };
      const start = performance.now(); animateTopSwipeExit("like");
      const elapsedMs = performance.now() - start, ghost = document.querySelector(".web-swipe-exit-ghost");
      const after = { card: bounds(ghost), art: bounds(ghost.querySelector(".swipe-hero-art")), copy: bounds(ghost.querySelector(".swipe-hero-copy")) };
      const result = { before, after, elapsedMs, inert: ghost.inert, media: ghost.querySelectorAll("audio,video,iframe").length, duplicateIds: ghost.querySelectorAll("[id]").length };
      const copyOpacity = card => Number(getComputedStyle(card.querySelector(".swipe-hero-copy")).opacity);
      // The context emulates a touch device even at desktop width.
      // Coarse pointers reuse the loaded IMG, fine pointers cache a bitmap.
      const fine = matchMedia("(pointer: fine)").matches;
      const cover = ghost.querySelector(fine ? "canvas.swipe-hero-image" : "img.swipe-hero-image");
      const retained = () => Boolean(cover && cover.getBoundingClientRect().width > 0 && (fine
        ? cover.width && cover.height && cover === topSwipeArtworkRequest.surface
        : cover.complete && cover.naturalWidth > 0 && cover.naturalHeight > 0 &&
          cover.currentSrc === topSwipeImage.currentSrc && cover.src === topSwipeImage.src));
      result.hasDecodedCover = retained();
      result.incomingTextDuringExit = copyOpacity(topSwipeCard);
      result.departingTextDuringExit = copyOpacity(ghost);
      const credit = topSwipeCard.querySelector(".swipe-hero-copy").getAnimations().find(a => a.animationName === "swipe-credit-in");
      if (credit) {
        credit.pause();
        credit.currentTime = 112;
        result.creditMidExit = copyOpacity(topSwipeCard);
      }
      const exit = ghost.getAnimations()[0];
      const duration = exit.effect.getTiming().duration;
      if (duration > 150) throw new Error("Exit must complete within 150ms");
      exit.pause(); exit.currentTime = duration * .8;
      result.overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      await new Promise(resolve => requestAnimationFrame(resolve));
      result.retainedOnFrame = retained();
      clearSwipeVisualGhosts();
      result.incomingTextAfterExit = copyOpacity(topSwipeCard);
      return result;
    });
    page.off("request", onRequest);
    report.geometry.push({ width, coverRequests, ...geometry });
    assert.equal(coverRequests, 0, "Cloning the sleeve must not refetch the cover");
    assert.equal(geometry.retainedOnFrame, true, "The same decoded cover must still be present at paint");
    assert.equal(geometry.inert, true); assert.equal(geometry.media, 0); assert.equal(geometry.duplicateIds, 0);
    assert.equal(geometry.hasDecodedCover, true, "Exit must retain the decoded sleeve without a new image request");
    assert.equal(geometry.incomingTextDuringExit, 0);
    assert.equal(geometry.departingTextDuringExit, 1);
    assert.ok(geometry.creditMidExit > 0 && geometry.creditMidExit < 1, "Credits fade in before the outgoing sleeve disappears");
    assert.equal(geometry.incomingTextAfterExit, 1);
    assert.equal(geometry.overflow, 0, `${width}px exit must stay within the horizontal scrolling viewport`);
    for (const node of ["card", "art", "copy"]) for (const key of ["x", "y", "width", "height"]) {
      assert.ok(Math.abs(geometry.before[node][key] - geometry.after[node][key]) < 2, `${width}px ${node}.${key}: ghost must preserve the actual card geometry (${geometry.before[node][key]} vs ${geometry.after[node][key]})`);
    }
  }
  report.checks.push("Mobile/desktop decorative clone preserves the real card, artwork and text geometry without media, IDs or interactions");
  await page.setViewportSize({ width: 393, height: 1100 });
  await page.evaluate(() => {
    animateTopSwipeExit("like");
    animateTopSwipeEntry(currentRecommendation);
    // Hold actual animations mid-flight so host scheduling cannot hide a cascade regression.
    for (const element of [topSwipeCard, ...document.querySelectorAll(".web-swipe-exit-ghost,.web-swipe-reaction")]) {
      for (const animation of element.getAnimations()) {
        animation.pause();
        animation.currentTime = 70;
      }
    }
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const switched = await page.evaluate(() => {
    const card = getComputedStyle(topSwipeCard);
    const matrix = new DOMMatrixReadOnly(card.transform === "none" ? undefined : card.transform);
    return {
      ghost: document.querySelector(".web-swipe-exit-ghost") ? getComputedStyle(document.querySelector(".web-swipe-exit-ghost")).display : "removed",
      reaction: document.querySelector(".web-swipe-reaction") ? getComputedStyle(document.querySelector(".web-swipe-reaction")).display : "removed",
      centered: matrix.isIdentity, opacity: Number(card.opacity)
    };
  });
  assert.ok(["none", "removed"].includes(switched.ghost) && ["none", "removed"].includes(switched.reaction), "Enabling reduced motion must immediately remove or suppress in-flight decorations");
  assert.equal(switched.centered, true); assert.equal(switched.opacity, 1);
  const dragX = await page.evaluate(() => {
    topSwipeCard.classList.add("is-dragging");
    setSwipeDragVisual(50, topSwipeCard, 10);
    return new DOMMatrixReadOnly(getComputedStyle(topSwipeCard).transform).m41;
  });
  assert.equal(dragX, 50, "Reduced motion must still follow the user's horizontal drag");
  await page.evaluate(() => { clearSwipeVisualGhosts(); resetSwipeElementPosition(topSwipeCard); });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  report.checks.push("A live reduced-motion change stops visible exit, reaction and entry while retaining direct drag");
  await vote("like", 2);
  await vote("pass", 3);
  await vote("drag", 4);
  await vote("like", 5, { doubleTap: true });
  report.checks.push("Actual button like/pass and real pointer drag animate exit + next card entry and release feedback controls");
  report.checks.push("Rapid double tap votes at most once per displayed recording and releases controls; a second vote after replacement is reported separately");

  await present(5);
  const beforeCancel = await history();
  const cancelKey = await page.evaluate(() => recommendationTrackKey(currentRecommendation));
  const cancelBox = await page.locator("#topSwipeCard").boundingBox();
  const cancelX = cancelBox.x + cancelBox.width / 2, cancelY = cancelBox.y + 120;
  await page.mouse.move(cancelX, cancelY); await page.mouse.down();
  await page.mouse.move(cancelX + 3, cancelY + 80, { steps: 8 }); await page.mouse.up();
  assert.equal(await page.evaluate(() => swipeDragState), null);
  assert.equal(await page.evaluate(() => recommendationTrackKey(currentRecommendation)), cancelKey);
  assert.deepEqual(await history(), beforeCancel);
  report.checks.push("Real vertical pointer movement cancels horizontal voting and preserves the displayed recording");
  await page.locator("#topSwipeCard").dispatchEvent("pointerdown", { pointerId: 701, pointerType: "touch", isPrimary: true, clientX: 90, clientY: 260, button: 0, buttons: 1 });
  await page.locator("#topSwipeCard").dispatchEvent("pointermove", { pointerId: 701, pointerType: "touch", isPrimary: true, clientX: 145, clientY: 263, buttons: 1 });
  assert.ok(await page.locator("#topSwipeCard").evaluate(el => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 > 40));
  await page.locator("#topSwipeCard").dispatchEvent("pointercancel", { pointerId: 701, pointerType: "touch", isPrimary: true });
  await page.waitForTimeout(450);
  assert.deepEqual(await history(), beforeCancel);
  assert.equal(await page.evaluate(() => swipeDragState), null);
  assert.ok(await page.locator("#topSwipeCard").evaluate(el => Math.abs(new DOMMatrixReadOnly(getComputedStyle(el).transform).m41) < .1));
  report.checks.push("Touch pointercancel returns the moved card to center without feedback");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await vote("pass", 6, { reduced: true });
  report.checks.push("Reduced-motion button fallback commits feedback, has no decorative animation and unlocks");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await vote("like", 7, { fault: true });
  report.checks.push("Decorative WAAPI throw cannot trap real feedback or the next card");
  await verifyPausedNativeMotionCleanup();
  await verifyOldEntryCannotResetHeldDrag();
  if (engine === "chromium") await verifyNaturalTrustedTouchFlow();
  assert.deepEqual(errors, []);
  assert.equal(ambiguousPreviewUrls.size, 0, "A synthetic preview URL cannot represent different published recording keys");
  report.passed = true;
} catch (error) {
  report.passed = false; report.error = error.stack;
  report.failureState = await page.evaluate(() => {
    const describe = animation => {
      try {
        return { kind: animation.constructor?.name || null, id: animation.id || null, animationName: animation.animationName || null,
          transitionProperty: animation.transitionProperty || null, playState: animation.playState, pending: animation.pending, currentTime: animation.currentTime,
          startTime: animation.startTime, playbackRate: animation.playbackRate, replaceState: animation.replaceState,
          trackedCardMotion: animation === swipeVisualMotions.get(topSwipeCard), targetId: animation.effect?.target?.id || null,
          pseudoElement: animation.effect?.pseudoElement || null, timing: animation.effect?.getTiming?.(),
          computedTiming: animation.effect?.getComputedTiming?.(), keyframes: animation.effect?.getKeyframes?.() };
      } catch (diagnosticError) { return { diagnosticError: diagnosticError.message }; }
    };
    const describeTrack = track => {
      if (!track) return null;
      try {
        const metadata = catalogTrackMetadata(track), reviewed = reviewedCatalogRecording(track), publisher = reviewedExactAppleProof(track);
        return { key: recommendationTrackKey(track), artist: track.artist, title: track.song, style: track.style, source: track.source || "",
          rawPreviewUrl: track.previewUrl || "", rawPreviewCandidates: [...(track.previewCandidates || [])],
          publishedCandidates: previewCandidatesForTrack(track), automaticCandidates: automaticDiscoveryPreviewCandidates(track),
          automaticCapable: trackHasAutomaticDiscoveryPreview(track), automaticRequired: automaticDiscoveryPreviewRequired(track),
          eligible: isTrackEligibleForRecommendation(track), previewChecked: track.previewChecked, previewMissing: track.previewMissing,
          existenceVerified: track.existenceVerified, artistPreviewFallback: track.artistPreviewFallback || null,
          metadata: { recordingId: metadata.recording_id || null, previewUrl: metadata.preview_url || null, sourceUrl: metadata.source_url || null },
          reviewed: reviewed ? { recordingId: reviewed.recordingId, provider: reviewed.provider, previewUrl: reviewed.previewUrl || null } : null,
          publisher: publisher ? { appleTrackId: publisher.appleTrackId, applePreviewAsset: publisher.applePreviewAsset } : null };
      } catch (diagnosticError) { return { diagnosticError: diagnosticError.message }; }
    };
    const matching = [...catalog, ...CURATED_FRIENDLY_OPENING_TRACKS, ...suggestionQueueTracks];
    for (const editions of alternateCatalogRecordings.values()) matching.push(...editions.values());
    for (const members of reviewedCatalogMembershipsByStyle.values()) matching.push(...members.values());
    const key = recommendationTrackKey(currentRecommendation);
    return { observedAt: performance.now(), busy: swipeFeedbackBusy, key, likes: likedTrackHistory.length, passes: dislikedTrackHistory.length,
      firstBusy: firstRecommendationBusy, runBusy: recommendationRunBusy, actionBusy: discoveryActionBusy(),
      pendingFirstPromise: Boolean(firstRecommendationPromise),
      pendingAdvance: pendingSwipeAdvance ? { key: recommendationTrackKey(pendingSwipeAdvance.track),
        likedKey: recommendationTrackKey(pendingSwipeAdvance.likedTrack), positive: pendingSwipeAdvance.positive } : null,
      feedbackControlState: window.motionFeedbackControlState?.() || null,
      currentCandidate: describeTrack(currentRecommendation),
      sameKeyPublishedEditions: [...new Set(matching)].filter(track => recommendationTrackKey(track) === key).map(describeTrack),
      preview: { url: trackPreview.currentSrc, declared: trackPreview.getAttribute("src") || "", owned: ownedTrackPreviewSource(currentRecommendation, trackPreview),
        bound: trackPreviewElementMatchesTrack(currentRecommendation), errorCode: trackPreview.error?.code || null,
        time: trackPreview.currentTime, paused: trackPreview.paused, ended: trackPreview.ended, status: previewStatus?.textContent },
      activePlayback: { type: activePlayback.type, key: activePlayback.trackKey, state: activePlayback.state, generation: activePlayback.generation, samePlayer: activePlayback.player === trackPreview },
      cardAnimations: topSwipeCard.getAnimations().map(describe), documentVisibility: document.visibilityState,
      documentTimelineTime: document.timeline?.currentTime ?? null,
      animations: [...document.querySelectorAll(".web-swipe-exit-ghost,.web-swipe-reaction")].map(el => ({ className: el.className, animations: el.getAnimations().map(describe) })),
      frames: window.motionTrace };
  }).catch(() => null);
  // Observation after the already-failed assertion, never an acceptance wait
  // or a recovery action. Preserve and rethrow the original failure below.
  await page.waitForTimeout(1000).catch(diagnosticError => {
    report.postFailureObservationError = { name: diagnosticError.name, message: diagnosticError.message };
  });
  report.failureStateAfter1s = await page.evaluate(() => ({ observedAt: performance.now(),
    controls: window.motionFeedbackControlState?.() || null,
    preview: { url: trackPreview.currentSrc, declared: trackPreview.getAttribute("src") || "",
      owned: ownedTrackPreviewSource(currentRecommendation, trackPreview), bound: trackPreviewElementMatchesTrack(currentRecommendation),
      time: trackPreview.currentTime, paused: trackPreview.paused, status: previewStatus?.textContent },
    ownedEntry: swipeVisualMotions.has(topSwipeCard), cardAnimationCount: topSwipeCard.getAnimations().length,
    ghostCount: document.querySelectorAll(".web-swipe-exit-ghost,.web-swipe-reaction").length })).catch(() => null);
  throw error;
} finally {
  report.pageErrors = errors;
  report.syntheticPreviewFixture = { scope: "All currently hydrated eligible published candidate pools; exact URL to actual recording-key declarations only. No provider-audio availability claim.",
    declaredUrls: previewRecordings.size, ambiguousUrls: [...ambiguousPreviewUrls].map(url => ({ url, recordingKeys: [...previewRecordings.get(url)] })),
    requests: fixturePreviewRequests };
  report.passiveEvents = await page.evaluate(() => window.swipeMotionEvents).catch(() => null);
  report.feedbackControlDiagnostics = await page.evaluate(() => ({ events: window.motionFeedbackControlEvents || [],
    dropped: window.motionFeedbackControlEventsDropped || 0 })).catch(() => null);
  report.settleDiagnostics = await page.evaluate(() => window.motionSettleDiagnostics || []).catch(() => null);
  await fs.mkdir(new URL("../.vercel/swipe-motion-20261209/", import.meta.url), { recursive: true });
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  await context.close(); await browser.close(); await preview.stop();
  console.log(JSON.stringify({ engine, passed: report.passed, error: report.error, report: String(out), geometry: report.geometry.map(({ width, elapsedMs }) => ({ width, elapsedMs })), votes: report.votes.map(({ kind, reduced, fault, ghostFrames, entryFrames }) => ({ kind, reduced, fault, ghostFrames, entryFrames })) }));
}
