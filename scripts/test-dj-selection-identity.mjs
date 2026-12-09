import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Run the actual selection and player callbacks offline. Fake SDK events test
// ownership/races, not whether any third-party set is currently playable.
const app = createAppRuntimeTestContext();
app.currentLanguage = "pt";
app.window.location.protocol = "https:";
app.currentDjIntent = { filterValue: "psy_psycore" };
const additions = app.buildReviewedPsycoreDjSetSeeds();
const metadataReview = JSON.parse(await readFile(new URL("../reports/dj-psycore-review-20261209.json", import.meta.url), "utf8"));
assert.equal(additions.length, 4);
assert.equal(metadataReview.records.length, additions.length);
assert.equal(new Set(additions.map(seed => seed.name)).size, 4);
assert.equal(new Set(additions.map(seed => seed.setUrl)).size, 4);
for (const seed of additions) {
  const proof = metadataReview.records.find(record => record.id === seed.id);
  assert.ok(proof, `${seed.name} needs its own primary metadata review`);
  assert.equal(proof.artist, seed.name);
  assert.equal(proof.setTitle, seed.setTitle);
  assert.equal(proof.setUrl, seed.setUrl);
  assert.equal(proof.roleKind, seed.roleKind);
  assert.equal(proof.playbackVerifiedByThisReview, false);
  assert.ok(proof.primarySources.includes(seed.sourceUrl));
  assert.ok(seed.sourceUrl.startsWith("https://"));
  assert.match(seed.setTitle, /psycore/i);
  assert.doesNotMatch(seed.setTitle, /hi[- ]?tech/i);
  const normalized = app.normalizeDjRecommendationTaxonomy(seed);
  assert.equal(normalized.style, "psycore");
  assert.equal(app.djSeedMatchesLane(normalized, "psy_psycore"), true);
  assert.equal(app.djSeedMatchesLane(normalized, "psy_hi_tech"), false);
}
const pool = app.filteredDjRecommendationPool();
assert.equal(pool.length, 5, "four reviewed sets supplement the one legacy direct Psycore source");
assert.equal(new Set(pool.map(seed => app.normalize(seed.name))).size, 5);
assert.ok(pool.every(seed => seed.style === "psycore" && !app.djSeedIsSearchFallback(seed)));
app.djRadarCount = {};
app.djRadarLiked = null;
app.djRadarScope = null;
app.renderDjRadarSummary();
assert.match(app.djRadarCount.textContent, /^5 nesta seleção • 5 por descobrir$/);
for (const [language, expected] of [["en", "5 in this selection • 5 unseen"], ["es", "5 en esta selección • 5 por descubrir"]]) {
  app.currentLanguage = language;
  app.renderDjRadarSummary();
  assert.equal(app.djRadarCount.textContent, expected);
}
app.currentLanguage = "pt";
app.randomDjPoolIndex = () => 0;
const delivered = [];
for (let index = 0; index < pool.length; index += 1) {
  const seed = app.pickDjRecommendation();
  delivered.push(seed);
  app.currentDjRecommendation = seed;
  app.rememberDjRecommendation(seed);
}
assert.equal(new Set(delivered.map(seed => app.djRecommendationKey(seed))).size, 5);
assert.equal(new Set(delivered.map(seed => app.normalize(seed.name))).size, 5);
assert.equal(app.currentDjFilterValue(), "psy_psycore");
app.renderDjRadarSummary();
assert.match(app.djRadarCount.textContent, /^5 nesta seleção • rodada completa$/);
const nextRound = app.pickDjRecommendation();
assert.equal(nextRound.style, "psycore", "exhaustion never widens the selected style");

// A temporarily unavailable embed stays selected when the user returns to DJs.
const chosen = delivered[0];
app.currentDjRecommendation = chosen;
app.currentDjRecommendationSource = "manual";
app.unavailableDjPreviewKeys.add(app.djRecommendationKey(chosen));
app.renderDjIntentUi = () => {};
const rendered = [];
app.renderDjRecommendation = seed => rendered.push(seed);
app.selectDjRecommendation = () => { throw new Error("Returning to the tab must not choose a different DJ"); };
app.ensureDjDiscoveryReady();
assert.equal(app.currentDjRecommendation, chosen);
assert.equal(rendered.at(-1), chosen);
app.unavailableDjPreviewKeys.clear();

// Embed/browser errors do not establish that the public source disappeared.
// Only YouTube's removed/private/not-found signal (100) removes a future pick.
app.currentDjRecommendation = additions[0];
const chosenVideoId = app.youtubeVideoIdFromUrl(additions[0].setUrl);
app.djPreviewMeta = {};
app.djSwipeStatus = {};
app.setDjPreviewRecovery = () => {};
for (const code of [2, 5, 101, 150, 153]) {
  await app.recoverDjPreviewAfterYoutubeError(code, chosenVideoId);
  assert.equal(app.currentDjRecommendation, additions[0]);
  assert.equal(app.filteredDjRecommendationPool().length, 5, `error ${code} keeps direct sources in the pool`);
  assert.equal(app.unavailableDjPreviewKeys.size, 0);
}
assert.match(app.djPreviewBlockedCopy(150), /incorporada/);
assert.match(app.djPreviewBlockedCopy(5), /agora/);
assert.doesNotMatch(app.djPreviewBlockedCopy(153), /permite|removido|privado/);
await app.recoverDjPreviewAfterYoutubeError(100, chosenVideoId);
assert.equal(app.currentDjRecommendation, additions[0]);
assert.equal(app.filteredDjRecommendationPool().length, 4);
assert.equal(app.unavailableDjPreviewKeys.size, 1);
assert.match(app.djRadarCount.textContent, /^4 nesta seleção/);
assert.ok(!app.filteredDjRecommendationPool().some(seed => seed.id === additions[0].id));
app.unavailableDjPreviewKeys.clear();

const spf = app.ensureDjSetRecommendationSeeds().find(seed => seed.name === "SPFDJ");
assert.equal(spf?.setUrl, "https://www.youtube.com/watch?v=vQANrgpnztw");
const expectedId = "vQANrgpnztw";
let videoId = expectedId;
const calls = [];
const player = {
  getVideoData: () => ({ video_id: videoId }),
  cueVideoById(id) { calls.push(["cue", id]); videoId = id; },
  pauseVideo() { calls.push(["pause"]); }
};
app.djYoutubePlayer = player;
app.djYoutubePlayerReady = false;
app.currentDjRecommendation = spf;
app.currentDjRecommendationSource = "manual";
app.djYoutubePendingVideoId = expectedId;
const recoveries = [];
app.setDjPreviewRecovery = state => recoveries.push(state);
app.handleDjYoutubePlayerReady({ target: player });
assert.equal(app.djYoutubePlayerReady, true);
assert.equal(calls.length, 0);

// An old player's callbacks cannot change ownership or the selected source.
const oldPlayer = { getVideoData: () => ({ video_id: "oldvideo123" }), cueVideoById() { throw new Error("stale cue"); } };
app.handleDjYoutubePlayerReady({ target: oldPlayer });
app.handleDjYoutubePlayerStateChange({ target: oldPlayer, data: 1 });
app.handleDjYoutubePlayerError({ target: oldPlayer, data: 150 });
assert.equal(app.djYoutubePlayer, player);
assert.equal(app.currentDjRecommendation, spf);
assert.equal(app.unavailableDjPreviewKeys.size, 0);

// A callback with no reported video ID cannot attribute a removal to this DJ.
videoId = "";
app.handleDjYoutubePlayerError({ target: player, data: 100 });
assert.equal(app.unavailableDjPreviewKeys.size, 0);
assert.equal(app.currentDjRecommendation, spf);
app.handleDjYoutubePlayerStateChange({ target: player, data: 1 });
assert.deepEqual(calls, [["pause"], ["cue", expectedId]], "unidentified playback cannot play under the selected DJ's name");
calls.length = 0;

// A related/different video must stop instead of playing under SPFDJ's name.
videoId = "otherDJ1234";
app.handleDjYoutubePlayerStateChange({ target: player, data: 1 });
assert.deepEqual(calls, [["pause"], ["cue", expectedId]]);
assert.equal(app.currentDjRecommendation, spf);
assert.equal(app.currentDjRecommendation.setUrl, spf.setUrl);
assert.equal(videoId, expectedId);
const beforeMatching = recoveries.length;
app.handleDjYoutubePlayerStateChange({ target: player, data: 1 });
assert.equal(recoveries.length, beforeMatching + 1);
assert.equal(recoveries.at(-1).visible, false);

// Delayed ready after a switch to SoundCloud or a closed chooser cannot cue YouTube.
const sc = additions.find(seed => seed.platform === "SoundCloud");
app.currentDjRecommendation = sc;
app.djYoutubePendingVideoId = "";
const callsBeforeSwitch = calls.length;
app.handleDjYoutubePlayerReady({ target: player });
app.handleDjYoutubePlayerError({ target: player, data: 150 });
assert.equal(calls.length, callsBeforeSwitch);
app.handleDjYoutubePlayerStateChange({ target: player, data: 1 });
assert.deepEqual(calls.at(-1), ["pause"]);
assert.equal(app.currentDjRecommendation, sc);
assert.equal(app.unavailableDjPreviewKeys.size, 0);

// A pending API load from a previous selection must not mount a stale player.
app.currentDjRecommendation = spf;
app.djYoutubeRenderToken = 10;
app.djYoutubePlayer = null;
let resolveApi;
let mounted = 0;
app.loadDjYoutubeIframeApi = () => new Promise(resolve => { resolveApi = resolve; });
const pending = app.renderDjYoutubePreview(spf, expectedId, 10);
app.currentDjRecommendation = sc;
app.djYoutubeRenderToken = 11;
app.djYoutubePendingVideoId = "";
resolveApi({ Player: function () { mounted += 1; return player; } });
assert.equal(await pending, false);
assert.equal(mounted, 0);
assert.equal(app.currentDjRecommendation, sc);

console.log("DJ selection identity passed: five strict Psycore artists, no repeat before exhaustion, stale/related YouTube isolation, manual/daily source preserved. Offline only.");
