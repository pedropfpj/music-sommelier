import assert from "node:assert/strict";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Real scoring and starter catalog. No media, network or persisted user data.
function fixture() {
  const c = createAppRuntimeTestContext();
  c.window.location.protocol = "http:";
  c.document.documentElement.dataset.webAudience = "true";
  c.currentAuthUser = { mode: "login", username: "offline-pivot" };
  c.currentActiveAppTabName = () => "discover";
  c.Math = Object.assign(Object.create(Math), { random: () => 0 });
  c.styleEl = { value: "", options: Object.keys(c.STYLE_BPM_RULES).map(value => ({value, text:value})) };
  c.discoveryModeEl = { checked: true };
  c.bpmEl = { value: "" };
  c.canUseMusicDiscovery = () => true;
  const [first, source, favorite, bridge, other] =
    ["house", "deep_house", "tech_house", "uk_garage", "melodic_techno"].map(style =>
      c.catalog.find(t => t.style === style && c.trackHasAutomaticDiscoveryPreview(t)));
  c.currentRecommendation = source;
  c.lastPrefs = { style: source.style };
  const prefs = c.preparedSwipePreferences();
  c.preparedSwipeContext = c.recommendationSessionGeneration + "|" + c.recommendationContextKey(prefs);
  c.preparedSwipeTracks = [favorite, bridge];
  c.socialState = {session:{user:{id:"local"}},profile:{id:"local", musical_preferences:[favorite.style]}};
  c.adaptiveModel.likedStyles.set(favorite.style, 32);
  c.likedTrackHistory = Array.from({length: 9}, (_,i) => ({
    style: favorite.style, artist: "Old artist " + i, song: "Old track " + i, likedAt: "2026-01-01T00:00:00Z"
  }));
  c.registerSwipeStyleExposure(bridge.style);
  const pass = track => {
    c.recordStylePass(track, "taste_mismatch");
    c.dislikedTrackHistory.unshift({...track, source:"swipe_pass", likedAt: "2026-01-02T00:00:00Z"});
    c.applySwipeStyleFeedback(c.adaptiveModel, track, false);
  };
  const pick = () => c.pickPreparedSwipeTrack(source, false, "taste_mismatch", source.artist)?.track;
  pass(first);
  return {c, source, favorite, bridge, other, prefs, pass, pick};
}

test("a second distinct heard rejection can outweigh an established favorite without banning the family", () => {
  const {c, source, favorite, bridge, prefs, pass, pick} = fixture();
  assert.equal(pick(), favorite);
  pass(source);
  assert.equal(pick(), bridge);
  assert.deepEqual(c.preparedSwipeTracks, [favorite, bridge]);
  c.preparedSwipeTracks = [favorite, {...bridge, artist:source.artist}];
  assert.equal(pick(), favorite, "never replay an artist to force a detour");
  c.preparedSwipeTracks = [favorite, bridge];
  c.resetSwipeFamilyPasses(source.style);
  assert.equal(c.recentSwipeTaste(prefs).detours, null);
  assert.equal(pick(), favorite);
});

test("the first five cards also respect heard rejections while the prepared deck is cold", () => {
  const {c, source, favorite, bridge, prefs, pass} = fixture();
  pass(source);
  c.catalog = [favorite, bridge];
  c.catalogIndexLength = -1;
  const opening = p => c.pickWebOpeningSequenceTrack(p, source, {reaction:"pass"});
  assert.equal(opening(prefs), bridge);
  assert.equal(opening({...prefs, style:favorite.style}), favorite);
});

test("the next heard pass can prepare an unplayed bridge without changing the listener's actual taste", () => {
  const {c, source, favorite, bridge, prefs} = fixture();
  const fresh = c.catalog.find(t => t.style === "liquid_dnb" && c.trackHasAutomaticDiscoveryPreview(t));
  c.catalog = [favorite, bridge, fresh];
  c.catalogIndexLength = -1;
  const taste = c.recentSwipeTaste(prefs);
  const prediction = c.recentSwipeTaste(prefs, source, false);
  const next = () => c.preparedSwipeSeeds(source.style, taste, new Map(), prediction).next().value;
  assert.equal(next(), fresh);
  c.recentStyleExits.set(fresh.style, 3);
  assert.equal(next(), bridge);
  assert.equal(c.recentSwipeTaste(prefs).detours, null);
  assert.equal(c.dislikedTrackHistory.length, 1);
});

test("a long skip streak ranks a bridge ahead of the rejected family when preparing a change of style", () => {
  const { c, source, favorite, bridge, prefs, pass } = fixture();
  pass(source);
  const choices = c.swipeContinuationStyles(source.style, true, prefs);
  assert.ok(choices.includes(bridge.style) && choices.includes(favorite.style));
  assert.ok(choices.indexOf(bridge.style) < choices.indexOf(favorite.style));
});

test("preloading and the actual gesture agree on the pivot within the existing four-slot budget", () => {
  const { c, source, favorite, bridge, other, pass, pick } = fixture();
  const tasks = [], warmed = [];
  c.performance = { now: () => 0 };
  c.window.setTimeout = fn => tasks.push(fn);
  c.prewarmPlaybackCandidates = rows => warmed.push(...rows);
  c.preparedSwipeTracks = [];
  c.catalog = [favorite, bridge, other];
  c.catalogIndexLength = -1;
  c.registerSwipeStyleExposure(other.style);
  c.schedulePreparedSwipeDeck({ allowRefill: false });
  for (let i = 0; tasks.length && i < 100; i++) tasks.shift()();
  assert.equal(tasks.length, 0);
  assert.equal(c.dislikedTrackHistory.length, 1);
  assert.ok(warmed.length <= 4);
  assert.equal(warmed[0], favorite);
  assert.equal(warmed[1], bridge);
  pass(source);
  assert.equal(pick(), warmed[1]);
});

test("cold Surprise and neutral Next consider the same detours without recording votes", () => {
  const {c, source, favorite, bridge, pass} = fixture();
  c.catalog = [favorite, bridge];
  c.catalogIndexLength = -1;
  c.pickAuthorizedPreviewTrack = () => null;
  const next = surprise => c.pickInstantPrimaryNextTrack(source, "", {surprise});
  assert.equal(next(false), favorite);
  assert.equal(next(true), bridge, "Surprise should explore outside the current family even before preload");
  pass(source);
  assert.equal(next(false), bridge, "Next should remember the recent rejections");
  for (const k of [1,2,3,4,5,6]) c.seenTrackKeysMemory.add("heard-" + k);
  c.suggestionQueueTracks = [favorite, bridge];
  assert.equal(next(false), bridge);
  assert.equal(next(true), bridge);
  assert.equal(c.pickInstantPrimaryNextTrack(source, favorite.style, {surprise:true}), favorite);
  assert.equal(c.dislikedTrackHistory.length, 2);
  assert.equal(c.likedTrackHistory.length, 9);
  c.catalog = [favorite];
  c.catalogIndexLength = -1;
  c.suggestionQueueTracks = [];
  assert.equal(next(true), favorite, "never empty a playable deck solely to force variety");
});
