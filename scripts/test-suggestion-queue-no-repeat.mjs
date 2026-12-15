#!/usr/bin/env node

import assert from "node:assert/strict";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const failures = [];

function fixture() {
  const ctx = createAppRuntimeTestContext();
  ctx.Math = Object.assign(Object.create(Math), { random: () => 0.5 });
  const house = ctx.catalog.filter((track) => track.style === "house" && ctx.trackHasReliableAudioPreview(track));
  assert.ok(house.length >= 2, "Queue regressions need two real playable house recordings");
  ctx.catalog = house;
  return { ctx, first: house[0], second: house[1] };
}

async function check(name, run) {
  try {
    await run();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function activationFixture(selectedTrack, ctx, currentTrack, prefs = { style: "house" }) {
  const deliveries = [];
  const renders = [];
  ctx.lastPrefs = prefs;
  ctx.currentRecommendation = currentTrack;
  ctx.suggestionQueueTracks = [selectedTrack];
  ctx.suggestionQueueContextKey = ctx.recommendationContextKey(prefs);
  ctx.canUseMusicDiscovery = () => true;
  ctx.refreshSuggestionQueue = () => {};
  ctx.captureRecommendationSurfaceSnapshot = () => ({ track: currentTrack });
  ctx.discoveryModeEl = { checked: false };
  ctx.setRecommendationRunBusy = () => {};
  ctx.renderRecommendation = (track) => renders.push(track);
  ctx.renderDiscovery = () => {};
  ctx.renderPreview = async () => true;
  ctx.registerRecommendationDelivery = (track) => deliveries.push(track);
  ctx.scrollResultPanelIntoView = () => {};
  ctx.playUiSfx = () => {};
  ctx.savePreferences = () => {};
  return { deliveries, renders };
}

await check("A background queue refresh waits for dragging and motion, and rechecks its anchor", async () => {
  for (const replacement of ["none", "next track", "other edition"]) {
    const { ctx, first, second } = fixture();
    const jobs = [], refreshed = [];
    ctx.currentRecommendation = first;
    ctx.lastPrefs = { style: "house" };
    ctx.schedulePostBootIdleTask = fn => jobs.push(fn);
    ctx.refreshSuggestionQueue = (_prefs, track) => refreshed.push(track);
    ctx.swipeDragState = { pointerId: 1 };
    ctx.scheduleSuggestionQueueRefresh(ctx.lastPrefs, first);
    jobs.shift()();
    assert.equal(refreshed.length, 0);
    ctx.swipeDragState = null;
    let cancel;
    const motion = { animation: { finished: new Promise((_, reject) => { cancel = reject; }) } };
    ctx.swipeVisualGhosts.add(motion);
    jobs.shift()();
    assert.equal(jobs.length, 0, "A live animation owns the next callback");
    if (replacement === "next track") ctx.currentRecommendation = second;
    if (replacement === "other edition") ctx.currentRecommendation = { ...first, isrc: "USABC2600022" };
    ctx.swipeVisualGhosts.delete(motion);
    cancel(new Error("Gesture canceled"));
    await new Promise(resolve => setImmediate(resolve));
    jobs.shift()();
    assert.deepEqual(refreshed, replacement === "none" ? [first] : []);
  }
});

await check("Refreshing the queue immediately supersedes a pending refresh for the same card", () => {
  const { ctx, first } = fixture();
  const jobs = [];
  let builds = 0;
  ctx.currentRecommendation = first;
  ctx.lastPrefs = { style: "house" };
  ctx.schedulePostBootIdleTask = fn => jobs.push(fn);
  ctx.buildSuggestionQueueFromPrefs = () => { builds++; return [first]; };
  ctx.renderSuggestionQueue = ctx.prewarmSuggestionQueue = () => {};
  ctx.scheduleSuggestionQueueRefresh(ctx.lastPrefs, first);
  ctx.refreshSuggestionQueue(ctx.lastPrefs, first);
  jobs.shift()();
  assert.equal(builds, 1);
});

await check("A scarce queue keeps its anchor without recycling heard recordings", () => {
  const { ctx, first, second } = fixture();
  ctx.seenTrackKeysMemory.add(ctx.recommendationTrackKey(first));
  ctx.seenTrackKeysMemory.add(ctx.recommendationTrackKey(second));
  const queue = ctx.buildSuggestionQueueFromPrefs({ style: "house" }, first);
  assert.equal(queue.length, 1, "Only the current anchor should remain when other recordings were already heard");
  assert.equal(queue[0], first);
});

await check("A scarce queue cannot recycle another recording by a heard artist", () => {
  const { ctx, first, second } = fixture();
  ctx.registerSeenArtist(second.artist);
  const unseenSong = { ...second, song: `${second.song} (unheard recording)` };
  ctx.catalog = [first, unseenSong];
  const queue = ctx.buildSuggestionQueueFromPrefs({ style: "house" }, first);
  assert.equal(queue.length, 1, "Another song cannot bypass the already-heard artist exclusion");
});

await check("Upcoming queue cards do not share collaborators with the anchor", () => {
  const { ctx, first, second } = fixture();
  const collaboration = { ...second, artist: `${first.artist} & ${second.artist}`, song: "Queue collaboration fixture" };
  ctx.catalog = [first, collaboration, second];
  const queue = ctx.buildSuggestionQueueFromPrefs({ style: "house" }, first);
  assert.ok(!queue.includes(collaboration), "An artist credit containing the anchor artist cannot repeat them in the queue");
  assert.ok(queue.includes(second), "The independent unfamiliar artist should remain available");
});

await check("Alternate credits for the same recording cannot occupy two queue cards", () => {
  const { ctx, first, second } = fixture();
  const original = { ...first, isrc: "USABC2600001" };
  const alternate = { ...second, isrc: original.isrc };
  ctx.catalog = [original, alternate];
  const queue = ctx.buildSuggestionQueueFromPrefs({ style: "house" }, original);
  assert.equal(queue.length, 1, "The same recording identity must appear only once in the queue");
});

await check("A stale queue cannot activate a recording heard after queue creation", async () => {
  const { ctx, first, second } = fixture();
  const { deliveries, renders } = activationFixture(first, ctx, second);
  ctx.seenTrackKeysMemory.add(ctx.recommendationTrackKey(first));
  assert.equal(await ctx.activateSuggestionQueueIndex(0), false);
  assert.equal(deliveries.length, 0);
  assert.equal(renders.length, 0, "An already-heard queue card must be rejected before playback/rendering");
});

await check("Artist history still blocks a stale queue after the short recent window", async () => {
  const { ctx, first, second } = fixture();
  const unseenSong = { ...first, song: `${first.song} (unheard stale queue fixture)` };
  const { deliveries } = activationFixture(unseenSong, ctx, second);
  ctx.registerSeenArtist(first.artist);
  ctx.recentPresentedArtists = [];
  assert.equal(await ctx.activateSuggestionQueueIndex(0), false);
  assert.equal(deliveries.length, 0);
});

await check("A stale queue cannot activate another credit for a heard recording", async () => {
  const { ctx, first, second } = fixture();
  const selected = { ...first, isrc: "USABC2600002" };
  const { deliveries } = activationFixture(selected, ctx, second);
  ctx.rememberRecordingIdentity({ ...second, isrc: selected.isrc });
  assert.equal(await ctx.activateSuggestionQueueIndex(0), false);
  assert.equal(deliveries.length, 0);
});

await check("Queue activation enforces the current BPM filter", async () => {
  const { ctx, first, second } = fixture();
  const { deliveries } = activationFixture(first, ctx, second, { style: "house", bpm: "132-144" });
  assert.equal(await ctx.activateSuggestionQueueIndex(0), false);
  assert.equal(deliveries.length, 0);
});

await check("A fresh eligible queue card still activates normally", async () => {
  const { ctx, first, second } = fixture();
  const { deliveries, renders } = activationFixture(first, ctx, second);
  assert.equal(await ctx.activateSuggestionQueueIndex(0), true);
  assert.equal(deliveries[0], first);
  assert.equal(renders[0], first);
});

for (const boundary of ["initial preview", "replacement search", "replacement preview"]) {
  await check(`A late ${boundary} cannot commit or restore the old profile's queue`, async () => {
    const { ctx, first, second } = fixture();
    const { deliveries, renders } = activationFixture(first, ctx, second);
    const alternate = { ...first, song: "Replacement for old profile" };
    const newProfileTrack = { ...second, song: "New profile selection" };
    let resolveStage;
    let announceStage;
    const stageReached = new Promise(resolve => { announceStage = resolve; });
    const hold = value => new Promise(resolve => {
      resolveStage = () => resolve(value);
      announceStage();
    });
    ctx.restoreRecommendationSurfaceSnapshot = () => assert.fail("A stale request restored the old profile");
    ctx.pickPlayableReplacementForPrefs = () => boundary === "replacement search" ? hold(alternate) : Promise.resolve(alternate);
    ctx.renderPreview = track => {
      if (boundary === "initial preview") return hold(true);
      if (track === first) return Promise.resolve(false);
      return hold(true);
    };
    const pending = ctx.activateSuggestionQueueIndex(0);
    await stageReached;
    const renderedBeforeSwitch = renders.length;
    ctx.recommendationSessionGeneration += 1;
    ctx.currentRecommendation = newProfileTrack;
    ctx.recommendationRunBusy = true; // A different search now owns this lock.
    resolveStage();
    assert.equal(await pending, false);
    assert.equal(ctx.currentRecommendation, newProfileTrack);
    assert.equal(ctx.recommendationRunBusy, true);
    assert.equal(deliveries.length, 0);
    assert.equal(renders.length, renderedBeforeSwitch);
  });
}

await check("Queue ranking preserves ordering and scopes artist overrides to the current pass", () => {
  const { ctx, first } = fixture();
  const prefs = { style: "house" };
  const keys = tracks => Array.from(tracks, track => ctx.recommendationTrackKey(track));
  assert.deepEqual(keys(ctx.buildSuggestionQueueFromPrefs(prefs, first)), keys(ctx.rankSuggestionQueue(prefs, first)));

  const name = "Queue fixture artist and Duo";
  const styles = [];
  ctx.styleScopedEligibleTracks = () => {
    styles.push([...ctx.allowedStylesForArtist(name)]);
    return [];
  };
  ctx.buildSuggestionQueueFromPrefs(prefs);
  ctx.ARTIST_STYLE_OVERRIDES["queue fixture artist"] = ["house"];
  ctx.buildSuggestionQueueFromPrefs(prefs);
  assert.deepEqual(styles, [[], ["house"]], "An import between rankings must invalidate a previous alias miss");
  ctx.styleScopedEligibleTracks = () => { throw new Error("ranking interrupted"); };
  assert.throws(() => ctx.buildSuggestionQueueFromPrefs(prefs), /ranking interrupted/);
  assert.equal(ctx.suggestionQueueArtistStyleMatches, null);
  assert.equal(ctx.isArtistMatch("Alpha & Duo", "Alpha (project)"), true, "A canonical prefix can match when the raw prefix does not");
  assert.equal(ctx.isArtistMatch("Alphafeat Duo", "Alpha"), true, "The existing joiner permits no preceding space");
  assert.equal(ctx.isArtistMatch("AlphaBeta and Duo", "Alpha"), false);
});

await check("a short queue scores each available recording at most once", () => {
  const { ctx, first, second } = fixture();
  const visits = [];
  ctx.styleScopedEligibleTracks = () => [first, second];
  ctx.recommendationScore = track => { visits.push(track); return 1; };
  ctx.buildSuggestionQueueFromPrefs({ style: "house" }, first);
  assert.ok(visits.includes(second));
  assert.equal(visits.length, new Set(visits).size);
});

assert.equal(failures.length, 0, failures.join("\n"));
console.log("Suggestion queue passed: no automatic track/artist recycling, collaborator and recording deduplication, stale-card safety, fresh activation.");
