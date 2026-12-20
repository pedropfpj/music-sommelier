#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const appSource = fs.readFileSync(path.join(rootDir, "app.js"), "utf8");

function extractFunction(name) {
  const marker = `function ${name}`;
  const markerIndex = appSource.indexOf(marker);
  if (markerIndex < 0) throw new Error(`Missing function: ${name}`);
  const asyncIndex = appSource.lastIndexOf("async ", markerIndex);
  const start = asyncIndex >= markerIndex - 8 ? asyncIndex : markerIndex;
  const signatureEnd = appSource.indexOf(") {", markerIndex);
  if (signatureEnd < 0) throw new Error(`Missing function body: ${name}`);
  const bodyStart = signatureEnd + 2;
  let depth = 0;
  let quote = "";
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = bodyStart; index < appSource.length; index += 1) {
    const character = appSource[index];
    const next = appSource[index + 1];
    if (lineComment) {
      if (character === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      if (character === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = "";
      continue;
    }
    // An escaped slash immediately before the end of a URL regex is
    // part of the pattern, even when a block opens on the same line.
    if (character === "/" && next === "/" && appSource[index - 1] !== "\\") {
      lineComment = true;
      index += 1;
      continue;
    }
    if (character === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{") depth += 1;
    if (character === "}") depth -= 1;
    if (depth === 0) return appSource.slice(start, index + 1);
  }
  throw new Error(`Unclosed function: ${name}`);
}

function assertSourcePolicy() {
  const renderPreviewSource = extractFunction("renderPreview");
  const bootstrapAudioSource = extractFunction("bootstrapAudio");
  const previewAutoplaySource = extractFunction("previewAutoplayRequested");
  const startPreviewSource = extractFunction("startTrackPreviewPlayback");
  const soundCloudSyncSource = extractFunction("syncSoundCloudWidgetPlayback");
  const soundCloudResetSource = extractFunction("resetSoundCloudPreviewEmbed");
  const youtubeResetSource = extractFunction("resetYouTubePreviewEmbed");
  const bandcampResetSource = extractFunction("resetBandcampPreviewEmbed");
  const embeddedFrameResetSource = extractFunction("resetEmbeddedPreviewFrame");
  const soundCloudBindingSource = extractFunction("scheduleSoundCloudWidgetPlaybackBinding");
  const preferredEmbedSource = extractFunction("preferredEmbeddedAutoplaySource");
  const resumeCurrentPreviewSource = extractFunction("resumeCurrentPreviewFromUserGesture");
  const youtubeShowSource = extractFunction("showYouTubePreviewEmbed");
  const bandcampShowSource = extractFunction("showBandcampPreviewEmbed");
  const bandcampUrlSource = extractFunction("buildBandcampEmbedUrl");
  const soundcloudShowSource = extractFunction("showSoundCloudPreviewEmbed");
  const continueFromUsageGuideSource = extractFunction("continueFromUsageGuide");
  const enterAppFromWelcomeSource = extractFunction("enterAppFromWelcome");
  const feedbackTransitionStopSource = extractFunction("stopPlaybackForFeedbackTransition");
  const swipeLikeSource = extractFunction("likeCurrentTrackFromSwipe");
  const swipePassSource = extractFunction("passCurrentTrackFromSwipe");
  const previewDislikeSource = extractFunction("swapAfterPreviewFeedback");

  assert.match(appSource, /const AUTOMATIC_TRACK_PLAYBACK_ENABLED = true;/);
  assert.match(
    continueFromUsageGuideSource,
    /enterAppFromWelcome\(\{ surprise: false, autoRecommendation: false \}\)/
  );
  assert.doesNotMatch(continueFromUsageGuideSource, /autoRecommendation:\s*true/);
  assert.match(enterAppFromWelcomeSource, /stopAllActivePlayback\(\{ reason: "app_entry" \}\)/);
  assert.match(bootstrapAudioSource, /registerAudioUnlockGestures\(\)/);
  assert.match(previewAutoplaySource, /AUTOMATIC_TRACK_PLAYBACK_ENABLED/);
  assert.match(previewAutoplaySource, /audioEnabled/);
  assert.match(renderPreviewSource, /stopAllActivePlayback\(\{ reason: "render_preview" \}\)/);
  assert.match(feedbackTransitionStopSource, /recommendationPreviewRenderToken \+= 1/);
  assert.match(feedbackTransitionStopSource, /previewRecoveryToken \+= 1/);
  assert.match(feedbackTransitionStopSource, /stopAllActivePlayback/);
  assert.ok(
    swipeLikeSource.indexOf("stopPlaybackForFeedbackTransition") <
      swipeLikeSource.indexOf("await advanceAfterSwipeFeedback"),
    "swipe like must stop and invalidate the liked preview before selecting the next card"
  );
  assert.ok(
    swipePassSource.indexOf("stopPlaybackForFeedbackTransition") <
      swipePassSource.indexOf("await advanceAfterSwipeFeedback"),
    "swipe dislike must stop and invalidate the rejected preview before selecting the next card"
  );
  assert.ok(
    previewDislikeSource.indexOf("stopPlaybackForFeedbackTransition") <
      previewDislikeSource.indexOf("tryAdvanceNegativeFeedbackInstantly"),
    "preview dislike must stop and invalidate playback before selecting the replacement"
  );
  assert.match(renderPreviewSource, /attemptRenderedPreviewAutoplay/);
  assert.match(renderPreviewSource, /if \(!autoplayStarted && activePlayback\?\.type === "none"\)/);
  assert.match(renderPreviewSource, /setPreviewPrimaryPlaybackState\("ready"\)/);
  assert.match(appSource, /Keep the deck's "Agora" slot anchored/);
  assert.match(appSource, /track,\s*\.\.\.suggestionQueueTracks\.filter/);
  assert.ok(
    renderPreviewSource.indexOf("startPreferredEmbeddedPreviewAutoplay(track)") <
      renderPreviewSource.indexOf("await waitForPromiseWithTimeout(resolvePreviewForTrack"),
    "external autoplay should be created before the first asynchronous lookup"
  );
  assert.match(renderPreviewSource, /setPreviewPrimaryPlaybackState\("ready"\)/);
  assert.match(startPreviewSource, /!userInitiated && !automatic/);
  assert.equal((startPreviewSource.match(/\.play\s*\(/g) || []).length, 1);
  assert.doesNotMatch(startPreviewSource, /mutedFallback|setTimeout|audioEl\.muted\s*=\s*true/);

  [youtubeShowSource, bandcampShowSource, soundcloudShowSource].forEach((source) => {
    assert.match(source, /userInitiated/);
    assert.match(source, /playbackToken === playbackGeneration/);
  });
  assert.doesNotMatch(bandcampUrlSource, /autoplay=true/);
  assert.match(appSource, /const requiresExplicitPlayerTap = source === "bandcamp"/);
  assert.match(soundCloudSyncSource, /widgetGeneration !== soundcloudWidgetGeneration/);
  assert.match(soundCloudSyncSource, /userInitiated/);
  assert.match(soundCloudSyncSource, /activePlaybackMatches/);
  assert.match(soundCloudResetSource, /soundcloudWidgetGeneration \+= 1/);
  assert.match(soundCloudResetSource, /soundcloudWidgetController = null/);
  assert.match(soundCloudResetSource, /\.unbind/);
  assert.match(soundCloudResetSource, /resetEmbeddedPreviewFrame/);
  assert.match(youtubeResetSource, /resetEmbeddedPreviewFrame/);
  assert.match(bandcampResetSource, /resetEmbeddedPreviewFrame/);
  assert.match(embeddedFrameResetSource, /about:blank/);
  assert.match(embeddedFrameResetSource, /replaceChild/);
  assert.match(soundCloudBindingSource, /SOUNDCLOUD_WIDGET_BIND_TIMEOUT_MS/);
  assert.match(soundCloudBindingSource, /SOUNDCLOUD_WIDGET_BIND_RETRY_MS/);
  assert.match(soundCloudBindingSource, /bindSoundCloudWidgetPlaybackEvents/);
  assert.match(soundCloudBindingSource, /syncSoundCloudWidgetPlayback/);
  assert.ok(
    preferredEmbedSource.indexOf("trackHasDirectSoundCloudTrack") <
      preferredEmbedSource.indexOf("trackHasEmbeddableBandcampTrack"),
    "SoundCloud should be the first automatic embedded source"
  );
  assert.match(resumeCurrentPreviewSource, /startPreferredEmbeddedPreviewAutoplay/);
  assert.match(resumeCurrentPreviewSource, /attemptRenderedPreviewAutoplay/);

  assert.match(appSource, /btnPreviewPlay: "Ouvir faixa"/);
  assert.match(appSource, /btnPreviewPlay: "Listen to track"/);
  assert.match(appSource, /btnPreviewPlay: "Escuchar tema"/);
  assert.match(appSource, /trackRecommendationEvent\("preview_play_attempted"/);
  assert.match(appSource, /trackRecommendationEvent\("preview_played"/);
  assert.match(appSource, /trackPlaybackLifecycleEvent\("preview_play_failed"/);
  assert.match(appSource, /trackPlaybackLifecycleEvent\("preview_stopped"/);
}

function createStopHarness({ throwSource = "" } = {}) {
  const stopped = [];
  const fixture = (name, implementation = null) => (...args) => {
    stopped.push(name);
    if (throwSource === name) throw new Error(`${name}_fixture`);
    return implementation?.(...args);
  };
  const context = vm.createContext({
    JSON,
    String,
    Number,
    document: { documentElement: { dataset: {} } },
    window: { clearTimeout: fixture("dj_timer") },
    trackPreview: {},
    voicePlayback: { pause: fixture("voice_recording"), currentTime: 7 },
    djPreviewFrameLoadTimer: 9,
    djYoutubePlayer: { stopVideo: fixture("dj_youtube") },
    djPreviewFrame: {
      contentWindow: { postMessage: fixture("dj_message") },
      removeAttribute: fixture("dj_frame")
    },
    currentRecommendation: { artist: "Fixture", song: "Track" },
    lastPrefs: {},
    resetTrackPreviewElement: fixture("preview"),
    resetSoundCloudPreviewEmbed: fixture("soundcloud"),
    resetYouTubePreviewEmbed: fixture("youtube"),
    resetBandcampPreviewEmbed: fixture("bandcamp"),
    stopRadioBrowserPlayer: fixture("radio"),
    stopActiveVoicePlayback: fixture("voice_effect"),
    stopVoiceMiniTrack: fixture("voice_mini"),
    clearIntroAmbientArp: fixture("ambient_timer"),
    setIntroAmbientActive: fixture("ambient"),
    stopSearchAudioPulse: fixture("search_audio"),
    trackRecommendationEvent: fixture("analytics")
  });

  vm.runInContext(`
    var playbackGeneration = 0;
    var directPreviewStartWatch = null;
    var activePlayback = { type: "none", trackKey: "", generation: 0, player: null, state: "stopped" };
    ${extractFunction("cancelDirectPreviewStartWatch")}
    ${extractFunction("setActivePlayback")}
    ${extractFunction("activePlaybackMatches")}
    ${extractFunction("clearActivePlayback")}
    ${extractFunction("trackPlaybackLifecycleEvent")}
    ${extractFunction("stopAllActivePlayback")}
  `, context);
  return { context, stopped };
}

function activePlaybackCount(context) {
  return context.activePlayback?.type && context.activePlayback.type !== "none" ? 1 : 0;
}

function testStopAllIsIdempotentAndIsolated() {
  const harness = createStopHarness({ throwSource: "soundcloud" });
  harness.context.setActivePlayback({
    type: "soundcloud",
    trackKey: "fixture::one",
    generation: 1,
    player: {},
    state: "playing"
  });
  harness.context.stopAllActivePlayback({ reason: "transition" });
  assert.equal(activePlaybackCount(harness.context), 0);
  ["preview", "soundcloud", "youtube", "bandcamp", "radio", "voice_recording", "voice_effect", "voice_mini", "dj_youtube", "dj_frame", "ambient", "search_audio"]
    .forEach((source) => assert(harness.stopped.includes(source), `${source} was not stopped`));

  assert.doesNotThrow(() => harness.context.stopAllActivePlayback({ reason: "idempotent" }));
  assert.equal(activePlaybackCount(harness.context), 0);
}

function testEveryTransitionKeepsOneAuthority() {
  const harness = createStopHarness();
  const sources = ["preview", "soundcloud", "youtube", "bandcamp", "radio", "voice-effect", "voice-mini"];
  for (let index = 0; index < sources.length; index += 1) {
    const generation = harness.context.stopAllActivePlayback({ reason: `to_${sources[index]}` });
    harness.context.setActivePlayback({
      type: sources[index],
      trackKey: `fixture::${index}`,
      generation,
      player: { source: sources[index] },
      state: "playing"
    });
    assert(activePlaybackCount(harness.context) <= 1);
  }
  harness.context.stopAllActivePlayback({ reason: "done" });
  assert.equal(activePlaybackCount(harness.context), 0);
}

function testNegativeFeedbackInvalidatesRejectedPreviewWork() {
  const stoppedReasons = [];
  const context = vm.createContext({
    recommendationPreviewRenderToken: 4,
    previewRecoveryToken: 7,
    previewRecoveryBusy: true,
    stopAllActivePlayback({ reason }) {
      stoppedReasons.push(reason);
      return 12;
    }
  });
  vm.runInContext(extractFunction("stopPlaybackForFeedbackTransition"), context);

  const generation = context.stopPlaybackForFeedbackTransition("swipe_pass");
  assert.equal(context.recommendationPreviewRenderToken, 5);
  assert.equal(context.previewRecoveryToken, 8);
  assert.equal(context.previewRecoveryBusy, false);
  assert.deepEqual(stoppedReasons, ["swipe_pass"]);
  assert.equal(generation, 12);
}

function createPreviewHarness() {
  const playResolvers = [];
  const listeners = new Map();
  const audio = {
    dataset: {},
    currentSrc: "https://audio.example/stale-previous.m4a",
    source: "https://audio.example/fixture.m4a",
    srcAssignments: 0,
    get src() { return this.source; },
    set src(url) { this.source = url; this.srcAssignments += 1; },
    currentTime: 8,
    loadCalls: 0,
    playCalls: 0,
    pauseCalls: 0,
    getAttribute() { return this.src; },
    hasAttribute(name) { return name === "src" && Boolean(this.source); },
    querySelector() { return null; },
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
    removeAttribute(name) { if (name === "src") this.source = ""; },
    load() { this.loadCalls += 1; },
    pause() { this.pauseCalls += 1; this.paused = true; },
    play() {
      this.playCalls += 1;
      return new Promise((resolve, reject) => playResolvers.push({ resolve, reject }));
    }
  };
  const context = vm.createContext({
    Promise,
    String,
    window: { setTimeout, clearTimeout },
    currentRecommendation: { artist: "Fixture", song: "Track", previewUrl: audio.src },
    recommendationPreviewRenderToken: 1,
    recommendationTrackKey: () => "fixture::track",
    trackPreviewElementMatchesTrack: () => audio.dataset.previewTrackKey === "fixture::track",
    isReviewedCatalogSource: () => false,
    reviewedExactAppleProof: () => null,
    audioEnabled: false,
    audioUnavailable: false,
    audioVolume: 0.35,
    appliedPreviewVolume: null,
    setAudioEnabled(enabled) { context.audioEnabled = enabled; },
    primeAudioFromUserGesture() {},
    trackPreview: audio
  });
  vm.runInContext(appSource.match(/^const AUTHORIZED_PREVIEW_SOURCE = .+;$/m)[0], context);
  vm.runInContext(appSource.match(/^const DIRECT_PREVIEW_START_TIMEOUT_MS = .+;$/m)[0], context);
  vm.runInContext(`
    var playbackGeneration = 0;
    var directPreviewStartWatch = null;
    var activePlayback = { type: "none", trackKey: "", generation: 0, player: null, state: "stopped" };
    ${extractFunction("setActivePlayback")}
    ${extractFunction("activePlaybackMatches")}
    ${extractFunction("clearActivePlayback")}
    ${extractFunction("cancelDirectPreviewStartWatch")}
    ${extractFunction("watchDirectPreviewStart")}
    ${extractFunction("declaredMediaElementSource")}
    ${extractFunction("ownedTrackPreviewSource")}
    ${extractFunction("syncPreviewAudioState")}
    ${extractFunction("prepareExplicitPreviewAudio")}
    ${extractFunction("resetTrackPreviewElement")}
    ${extractFunction("commitTrackPreviewSource")}
    var stopCalls = 0;
    function stopAllActivePlayback({ preserve } = {}) {
      stopCalls += 1;
      cancelDirectPreviewStartWatch();
      if (preserve !== "preview") resetTrackPreviewElement(trackPreview);
      playbackGeneration += 1;
      setActivePlayback({ type: "none", generation: playbackGeneration, state: "stopped" });
      return playbackGeneration;
    }
    ${extractFunction("startTrackPreviewPlayback")}
  `, context);
  return { context, audio, playResolvers, listeners };
}

{
  const { context, audio } = createPreviewHarness();
  const pending = [];
  context.queueMicrotask = fn => pending.push(fn);
  context.resetTrackPreviewElement(audio, true);
  assert.ok(audio.paused);
  assert.equal(audio.loadCalls, 0);
  audio.src = "https://audio.example/next.m4a";
  pending.shift()();
  assert.equal(audio.loadCalls, 0, "an immediate successor must not be reloaded");
  context.resetTrackPreviewElement(audio, true);
  pending.shift()();
  assert.equal(audio.loadCalls, 1, "clear the stopped player if no successor claimed it");
}

function testEmptyPreviewReset() {
  const { context, audio } = createPreviewHarness();
  Object.assign(audio, { paused: true, networkState: 0, source: "", currentSrc: "",
    hasAttribute() { return Boolean(this.source); }, querySelector() { return null; } });
  audio.dataset = { previewTrackKey: "old", previewRetryPosition: "11", previewRenderToken: "4" };
  context.resetTrackPreviewElement(audio);
  assert.deepEqual(audio.dataset, {});
  assert.equal(audio.loadCalls, 0);
  assert.equal(audio.pauseCalls, 0);
  for (const active of [{ paused: false }, { networkState: 2 }, { source: "pending" },
    { currentSrc: "previous" }, { srcObject: {} }, { querySelector: () => ({}) }]) {
    const loads = audio.loadCalls;
    const copy = { ...audio, ...active };
    context.resetTrackPreviewElement(copy);
    assert.equal(copy.loadCalls, loads + 1);
  }
}

async function testPreparedDirectSourceIsRetained() {
  for (const scenario of ["prepared", "manual", "stale token", "wrong owner", "media error"]) {
    const { context, audio, playResolvers } = createPreviewHarness();
    const track = context.currentRecommendation;
    assert.equal(context.commitTrackPreviewSource(track, track.previewUrl, context.recommendationPreviewRenderToken), true);
    const loads = audio.loadCalls, assignments = audio.srcAssignments, pauses = audio.pauseCalls;
    if (scenario === "stale token") {
      audio.dataset.previewRenderToken = "0";
      track.previewUrl = "https://audio.example/new-edition.m4a";
    }
    if (scenario === "wrong owner") audio.dataset.previewTrackKey = "previous::card";
    if (scenario === "media error") audio.error = { code: 2 };
    const manual = scenario === "manual";
    const attempt = context.startTrackPreviewPlayback(audio, { automatic: !manual, userInitiated: manual, resumeAt: manual ? 2.5 : 0 });
    if (scenario === "prepared") {
      assert.equal(audio.loadCalls, loads, scenario + ": the committed request must keep loading");
      assert.equal(audio.srcAssignments, assignments, scenario + ": reassigning src also restarts the request");
      assert.equal(audio.pauseCalls, pauses, scenario + ": starting playback must preserve this element");
    } else {
      assert.ok(audio.loadCalls > loads && audio.srcAssignments > assignments, scenario + ": the source must be loaded again");
    }
    assert.equal(audio.src, track.previewUrl, scenario + ": never start the preceding currentSrc");
    assert.equal(audio.currentTime, manual ? 2.5 : 0);
    assert.equal(audio.playCalls, 1);
    playResolvers[0].resolve();
    assert.equal((await attempt).ok, true);
  }
}

function testSwipeSourceCommitGuards() {
  for (const scenario of ["stopped", "stale", "other player", "playing", "src", "srcObject", "source child"]) {
    const { context, audio } = createPreviewHarness();
    const track = context.currentRecommendation;
    const stopped = context.stopAllActivePlayback();
    // Safari can retain the previous currentSrc after the stop removed src.
    assert.equal(audio.src, "");
    assert.ok(audio.currentSrc);
    if (scenario === "other player") context.setActivePlayback({ type: "dj", generation: stopped, state: "playing" });
    if (scenario === "playing") audio.paused = false;
    if (scenario === "src") audio.src = "https://audio.example/pending.m4a";
    if (scenario === "srcObject") audio.srcObject = {};
    if (scenario === "source child") audio.querySelector = name => name === "source" ? {} : null;
    const generation = scenario === "stale" ? stopped - 1 : stopped;
    const loads = audio.loadCalls, pauses = audio.pauseCalls;
    assert.equal(context.commitTrackPreviewSource(track, track.previewUrl, context.recommendationPreviewRenderToken, generation), true);
    const resets = scenario === "stopped" ? 0 : 1;
    assert.equal(audio.pauseCalls - pauses, resets, scenario);
    assert.equal(audio.loadCalls - loads, resets + 1, scenario);
    assert.equal(audio.src, track.previewUrl, scenario);
  }
}

async function testSwipePlaybackStopReuse() {
  for (const scenario of ["stopped", "stale", "other player", "wrong owner", "stale token", "manual", "retry"]) {
    const { context, audio, playResolvers } = createPreviewHarness();
    const track = context.currentRecommendation;
    const stopped = context.stopAllActivePlayback();
    assert.equal(context.commitTrackPreviewSource(track, track.previewUrl, context.recommendationPreviewRenderToken, stopped), true);
    if (scenario === "other player") context.setActivePlayback({ type: "radio", generation: stopped, state: "playing" });
    if (scenario === "wrong owner") audio.dataset.previewTrackKey = "previous::card";
    if (scenario === "stale token") audio.dataset.previewRenderToken = "0";
    const manual = scenario === "manual";
    const attempt = context.startTrackPreviewPlayback(audio, {
      automatic: !manual, userInitiated: manual,
      stoppedGeneration: scenario === "retry" ? undefined : scenario === "stale" ? stopped - 1 : stopped
    });
    assert.equal(audio.playCalls, 1, scenario + ": play must start inside the gesture");
    assert.equal(context.stopCalls, scenario === "stopped" ? 1 : 2, scenario);
    assert.equal(context.playbackGeneration, stopped + 1, scenario);
    assert.equal(context.activePlayback.generation, stopped + 1, scenario);
    assert.equal(context.activePlayback.state, "loading", scenario);
    assert.equal(audio.src, track.previewUrl, scenario);
    assert.equal(audio.muted, !manual, scenario);
    playResolvers[0].resolve();
    assert.equal((await attempt).ok, true, scenario);
  }
}

async function testLateDirectPlayCannotPauseNewPlayback() {
  const { context, audio, playResolvers, listeners } = createPreviewHarness();
  const first = context.startTrackPreviewPlayback(audio, { userInitiated: true });
  const second = context.startTrackPreviewPlayback(audio, { userInitiated: true });
  const cancelled = await first;
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.reason, "stale_playback", "The superseded request must settle without waiting for its media promise");
  playResolvers[1].resolve();
  assert.equal((await second).ok, true);
  const pauses = audio.pauseCalls;
  playResolvers[0].resolve();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(audio.pauseCalls, pauses, "A late success from the first request must not pause the second playback");
  assert.equal(context.activePlayback.generation, 2);
  assert.equal(context.activePlayback.state, "playing");
  assert.equal(context.directPreviewStartWatch, null, "The completed request must release its timer and listener");
  assert.equal(listeners.get("playing")?.size, 0, "No listener from the completed or cancelled request may remain");
}

async function testAutomaticPlaybackAndRapidRequests() {
  const harness = createPreviewHarness();
  const blocked = await harness.context.startTrackPreviewPlayback(harness.audio);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "playback_not_requested");
  assert.equal(harness.audio.playCalls, 0);
  assert.equal(activePlaybackCount(harness.context), 0);

  const automatic = harness.context.startTrackPreviewPlayback(harness.audio, { automatic: true });
  assert.equal(harness.audio.playCalls, 1);
  assert.equal(harness.audio.src, "https://audio.example/fixture.m4a");
  harness.playResolvers[0].resolve();
  const automaticResult = await automatic;
  assert.equal(automaticResult.ok, true);
  assert.equal(harness.context.audioEnabled, false, "Automatic playback must respect the global mute");
  assert.equal(harness.audio.muted, true);
  assert.equal(activePlaybackCount(harness.context), 1);

  const first = harness.context.startTrackPreviewPlayback(harness.audio, { userInitiated: true });
  const second = harness.context.startTrackPreviewPlayback(harness.audio, { userInitiated: true });
  assert.equal(harness.context.audioEnabled, true, "An explicit play must enable audio");
  assert.equal(harness.audio.muted, false);
  assert.equal(harness.audio.volume, 0.35, "Explicit play must retain the chosen volume");
  assert.equal(harness.audio.playCalls, 3);
  harness.playResolvers[1].resolve();
  harness.playResolvers[2].resolve();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(firstResult.ok, false);
  assert.equal(firstResult.reason, "stale_playback");
  assert.equal(secondResult.ok, true);
  assert.equal(activePlaybackCount(harness.context), 1);
  assert.equal(harness.context.activePlayback.generation, 3);
  harness.context.audioVolume = 0;
  harness.context.prepareExplicitPreviewAudio();
  assert.equal(harness.audio.muted, true, "Explicit play must not raise a deliberately zero volume");
}

function testStaleSoundCloudReadyCannotPlay() {
  const calls = { play: 0, volume: 0 };
  const widget = {
    setVolume() { calls.volume += 1; },
    play() { calls.play += 1; }
  };
  const context = vm.createContext({
    Math,
    audioVolume: 0.8,
    soundcloudWidgetGeneration: 4,
    playbackGeneration: 9,
    activePlaybackMatches({ type, generation, player }) {
      return type === "soundcloud" && generation === 9 && player === widget;
    }
  });
  vm.runInContext(extractFunction("syncSoundCloudWidgetPlayback"), context);
  context.syncSoundCloudWidgetPlayback(widget, {
    autoplay: true,
    userInitiated: true,
    playbackToken: 8,
    widgetGeneration: 3
  });
  assert.equal(calls.play, 0);
  context.syncSoundCloudWidgetPlayback(widget, {
    autoplay: true,
    userInitiated: true,
    playbackToken: 9,
    widgetGeneration: 4
  });
  assert.equal(calls.play, 1);
}

const tests = [
  ["source policy enables safe recommendation autoplay", assertSourcePolicy],
  ["central stop is idempotent and isolates failures", testStopAllIsIdempotentAndIsolated],
  ["all source transitions keep one active authority", testEveryTransitionKeepsOneAuthority],
  ["negative feedback invalidates rejected preview work", testNegativeFeedbackInvalidatesRejectedPreviewWork],
  ["automatic playback works and rapid requests stay singular", testAutomaticPlaybackAndRapidRequests],
  ["empty previews discard ownership without redundant loads", testEmptyPreviewReset],
  ["automatic playback keeps its prepared source and manual retries reload it", testPreparedDirectSourceIsRetained],
  ["a stopped swipe player loads once unless another source or owner intervened", testSwipeSourceCommitGuards],
  ["only a current automatic swipe can skip the global stop and still acquire a new generation", testSwipePlaybackStopReuse],
  ["late direct play success cannot pause the current recording", testLateDirectPlayCannotPauseNewPlayback],
  ["stale SoundCloud READY callback cannot restart playback", testStaleSoundCloudReadyCannotPlay]
];

for (const [name, test] of tests) {
  await test();
  console.log(`✓ ${name}`);
}

console.log("Single playback policy tests passed.");
