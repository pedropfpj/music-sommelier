import assert from "node:assert/strict";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const id = "lx4M6xI-bcA";
const seed = { name: "Umbra Lumen", platform: "YouTube", setUrl: "https://www.youtube.com/watch?v=" + id };

test("Umbra Lumen uses the video title and the picker explains the Forest / Dark Psy group", () => {
  const a = createAppRuntimeTestContext();
  a.currentDjIntent = { filterValue: "psy_forest_dark" };
  a.djActiveChoiceHint = {};
  const umbra = a.filteredDjRecommendationPool().find(item => item.name === seed.name);
  assert.equal(umbra.setTitle, "Umbra Lumen @ Hitech Revolution Festival 2026 (Full Set)");
  assert.equal(umbra.setUrl, seed.setUrl);
  assert.equal(umbra.style, "dark_experimental");
  for (const [language, prefix] of [["pt", "Inclui"], ["en", "Includes"], ["es", "Incluye"]]) {
    a.currentLanguage = language;
    a.renderDjIntentUi();
    const option = a.djIntentRefinementOptions("psy").find(item => item.value === "psy_forest_dark");
    assert.ok(option.hint.startsWith(prefix));
    assert.match(option.hint, /Twilight.*Dark Progressive.*Dark Experimental/);
    assert.equal(a.djActiveChoiceHint.textContent, option.hint);
    assert.equal(a.djActiveChoiceHint.hidden, false);
  }
  a.currentDjIntent = { filterValue: "psy_psycore" };
  a.renderDjIntentUi();
  assert.equal(a.djActiveChoiceHint.hidden, true);
  assert.equal(a.djActiveChoiceHint.textContent, "");
});

// The SDK has not changed its video when cueVideoById returns.
function playerFixture() {
  const a = createAppRuntimeTestContext();
  const element = () => {
    const classes = new Set();
    return { style: {}, dataset: {}, classList: {
      toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
      contains: key => classes.has(key)
    } };
  };
  const timers = new Map();
  a.window.setTimeout = (fn, ms) => { timers.set(fn, ms); return fn; };
  a.window.clearTimeout = key => timers.delete(key);
  a.currentDjRecommendation = seed;
  a.djPreviewRecovery = element();
  a.djPreviewYoutubeShell = element();
  a.djPreviewFrame = { ...element(), removeAttribute() { this.src = ""; } };
  a.loadDjYoutubeIframeApi = async () => ({});
  a.djYoutubePlayerReady = true;
  const player = {
    current: "oldvideo123",
    getVideoData() { return { video_id: this.current }; },
    cueVideoById(value) { this.pending = value; }
  };
  a.djYoutubePlayer = player;
  return { a, player, timers };
}

test("old artwork and controls stay hidden until the SDK confirms the current set", async () => {
  const { a, player } = playerFixture();
  await a.renderDjYoutubePreview(seed, id);
  assert.equal(player.pending, id);
  const assertCovered = () => {
    assert.equal(a.djPreviewYoutubeShell.style.visibility, "hidden");
    assert.equal(a.djPreviewRecovery.classList.contains("hidden"), false);
  };
  assertCovered();
  a.handleDjYoutubePlayerReady({ target: player });
  a.handleDjYoutubePlayerStateChange({ target: player, data: 5 });
  assertCovered();
  player.current = id;
  a.handleDjYoutubePlayerStateChange({ target: player, data: -1 });
  assertCovered();
  a.handleDjYoutubePlayerStateChange({ target: player, data: 5 });
  assert.equal(a.djPreviewYoutubeShell.style.visibility, "");
  assert.equal(a.djPreviewRecovery.classList.contains("hidden"), true);
});

test("a silent SDK falls back to the exact source and late callbacks cannot replace it", async () => {
  const { a, player, timers } = playerFixture();
  await a.renderDjYoutubePreview(seed, id);
  assert.equal(timers.size, 1);
  [...timers.keys()][0]();
  assert.equal(a.djYoutubePendingVideoId, "");
  player.current = id;
  a.handleDjYoutubePlayerReady({ target: player });
  [...timers.keys()][0]();
  assert.equal(a.djPreviewYoutubeShell.classList.contains("hidden"), true);
  assert.equal(a.djPreviewFrame.src, a.djSetEmbedUrl(seed));
});

test("a pending frame switch removes the previous source immediately", () => {
  const { a } = playerFixture();
  a.djPreviewFrame.src = "https://w.soundcloud.com/player/?url=old";
  a.scheduleDjPreviewFrame("https://w.soundcloud.com/player/?url=new");
  assert.equal(a.djPreviewFrame.src, "");
});
