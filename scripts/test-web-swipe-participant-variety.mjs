import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const source = process.env.SONIC_VARIETY_SOURCE
  ? await readFile(process.env.SONIC_VARIETY_SOURCE, "utf8") : undefined;
const discovery = createRequire(import.meta.url)("../discovery-experience.js");
const data = async path => JSON.parse(await readFile(new URL("../" + path, import.meta.url), "utf8"));

test("A verified edition shows the full title and blocks its remixer in either order", async () => {
  const storage = new Map();
  const app = webGuest(storage);
  const rows = await data("data/runtime-catalog-v1/styles/psytrance.json");
  app.mergeExternalDatasetRows(rows, "dataset_local_runtime_psytrance");
  const mix = app.catalogTracksForStyle("psytrance").find(t => t.catalogMetadata?.recording_id === "apple_music:1730639706");
  assert.ok(mix);
  assert.equal(mix.song, "Aztechno Dream");
  assert.equal(mix.catalogMetadata.recording_title, "Aztechno Dream (Faders Remix)");
  const solo = { artist: "Faders", song: "Another title", style: "psytrance" };
  assert.ok(app.recommendationArtistBlockedForPresentation(solo, mix));
  assert.ok(app.recommendationArtistBlockedForPresentation(mix, solo));
  app.markRecommendationPresented(mix);
  app.rememberAnonymousExposure(mix);
  const later = webGuest(storage);
  assert.ok(later.artistSetHasTrackMatch(later.buildGlobalArtistExclusionSet(), solo));
});

function webGuest(storage = new Map()) {
  const app = createAppRuntimeTestContext(source);
  app.window.location.protocol = "http:";
  app.window.SonicDiscoveryExperience = discovery;
  app.document.documentElement.dataset.webAudience = "true";
  app.currentAuthUser = { mode: "guest" };
  app.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  app.document.createElement = () => ({ dataset: {}, children: [], append(...options) { this.children.push(...options); } });
  app.styleEl = { value: "", querySelector: () => null, append() {}, options: [] };
  app.configureWebGenreDiscovery();
  app.saveProgress = app.recordGlobalDiscoveryExposure = () => {};
  return app;
}

test("a guest billed in the title is excluded in both directions, also after reload", async () => {
  const storage = new Map();
  const app = webGuest(storage);
  const rows = await data("data/runtime-catalog-v1/styles/darkstep.json");
  const pack = await data(app.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS.darkstep);
  const reviewed = app.registerReviewedStyleCatalog("darkstep", pack);
  app.mergeExternalDatasetRows([...reviewed, ...rows], "dataset_local_runtime_darkstep");
  const pool = app.catalogTracksForStyle("darkstep");
  const credit = pool.find(track => track.song === "Rereality Feat. Current Value");
  const solo = pool.find(track => track.artist === "Current Value" && track.song === "Warship (Original)");
  assert.ok(credit && solo);
  const guestKey = app.artistMatchKey(solo.artist);
  assert.ok(app.reviewedCatalogArtistKeys(credit).has(guestKey));
  assert.ok(app.artistSetHasTrackMatch(new Set([guestKey]), credit));
  assert.ok(app.recommendationArtistBlockedForPresentation(credit, solo));
  assert.ok(app.recommendationArtistBlockedForPresentation(solo, credit));
  // Simulate a prefilled deck which became invalid when the solo track arrived.
  app.currentRecommendation = solo;
  app.styleEl.value = app.swipeUserAnchoredStyle = "darkstep";
  app.lastPrefs = { style: "darkstep" };
  app.preparedSwipeTracks = [credit];
  app.preparedSwipeContext = app.recommendationSessionGeneration + "|" + app.recommendationContextKey(app.preparedSwipePreferences());
  assert.equal(app.pickPreparedSwipeTrack(solo, true), null);
  app.markRecommendationPresented(credit);
  app.rememberAnonymousExposure(credit);
  assert.ok(app.artistSetHasTrackMatch(app.buildGlobalArtistExclusionSet(), solo));
  assert.equal(app.trackBlockedByKnownSignals(solo), false, "The two recordings retain separate IDs");
  const later = webGuest(storage);
  assert.ok(later.artistSetHasTrackMatch(later.buildGlobalArtistExclusionSet(), solo));
  assert.equal(later.anonymousArtistWasRecentlyExposed(solo.artist), true);
  assert.equal(later.trackBlockedByKnownSignals(credit), true);
  assert.equal(later.trackBlockedByKnownSignals(solo), false);
});

test("a restored Apple title blocks its guest in either direction and after reload", async () => {
  const storage = new Map();
  const app = webGuest(storage);
  const rows = await data("data/runtime-catalog-v1/styles/electro_house.json");
  app.mergeExternalDatasetRows(rows, "dataset_local_runtime_electro_house");
  const track = app.catalogTracksForStyle("electro_house").find(t => t.artist === "Zedd" && t.song === "Clarity");
  assert.equal(track?.catalogMetadata?.recording_title, "Clarity (feat. Foxes)");
  const solo = { artist: "Foxes", song: "Youth" };
  assert.ok(app.reviewedCatalogArtistKeys(track).has("foxes"));
  assert.ok(app.recommendationArtistBlockedForPresentation(track, solo));
  assert.ok(app.recommendationArtistBlockedForPresentation(solo, track));
  app.rememberAnonymousExposure(track);
  const later = webGuest(storage);
  assert.ok(later.artistSetHasTrackMatch(later.buildGlobalArtistExclusionSet(), solo));
  const keys = app.reviewedCatalogArtistKeys({ artist: "Lead", song: "Song (feat. Aiko)",
    catalogMetadata: { recording_title: "Song [feat. Nila & Arco] (Luna Remix)" } });
  assert.ok(keys.has("aiko") && keys.has("nila") && keys.has("arco") && !keys.has("luna"));
});

test("explicit ft. and featuring credits count without treating remixes as artist lists", () => {
  const app = webGuest();
  const keys = song => app.reviewedCatalogArtistKeys({ artist: "Lead", song });
  for (const song of ["Echoes [ft. Arco & Nila]", "Echoes (featuring Arco, Nila)", "Echoes feat. Arco & Nila (Radio Edit)"]) {
    assert.ok(keys(song).has("arco") && keys(song).has("nila"), song);
  }
  assert.equal(keys("Echoes (Arco Remix)").has("arco"), false);
});

test("restored guest credits keep the final X in a name and exclude each participant", () => {
  const storage = new Map();
  const app = webGuest(storage);
  const track = { artist: "MikeQ", song: "Let It All Out 2012",
    catalogMetadata: { recording_credit: "MikeQ feat. Angel X & Jay Karan" } };
  const participants = app.reviewedCatalogArtistKeys(track);
  for (const name of ["angel x", "jay karan", "mikeq"]) assert.ok(participants.has(name), name);
  app.rememberAnonymousExposure(track);
  const later = webGuest(storage);
  for (const name of ["Angel X", "Jay Karan", "MikeQ"]) {
    assert.ok(later.artistSetHasTrackMatch(later.buildGlobalArtistExclusionSet(), { artist: name }));
  }
  assert.ok(!later.anonymousArtistWasRecentlyExposed("Another Artist"));
});

test("reviewed aliases survive a guest reload without consuming extra artist slots", async () => {
  const storage = new Map();
  const app = webGuest(storage);
  const style = "batida";
  const pack = await data(app.REVIEWED_STYLE_CATALOG_PATHS[style]);
  app.mergeExternalDatasetRows(app.registerReviewedStyleCatalog(style, pack), "dataset_local_runtime_batida");
  const recording = app.catalogTracksForStyle(style).find(track =>
    app.reviewedCatalogRecording(track) && app.reviewedCatalogArtistKeys(track).has("helviofox"));
  assert.ok(recording);
  app.rememberAnonymousExposure(recording);
  const later = webGuest(storage);
  assert.equal(later.readAnonymousExposureLedger().artists.length, 1);
  const blocked = later.buildGlobalArtistExclusionSet();
  assert.ok(blocked.has("helviofox") && blocked.has("dj helviofox"));
});

test("a swipe and its preview recovery stop at artist exhaustion while catalog depth remains available", async () => {
  const app = webGuest();
  const style = "hip_hop";
  const pack = await data(app.REVIEWED_STYLE_CATALOG_PATHS[style]);
  app.mergeExternalDatasetRows(app.registerReviewedStyleCatalog(style, pack), "dataset_local_runtime_hip_hop");
  app.styleEl.value = app.swipeUserAnchoredStyle = style;
  const prefs = app.lastPrefs = { style };
  const playable = app.reviewedStylePlaybackCandidates(prefs);
  assert.ok(playable.length > 2);
  const sourceTrack = app.currentRecommendation = playable[0];
  app.markRecommendationPresented(sourceTrack);
  for (const track of playable) app.registerSeenArtist(track.artist);
  assert.ok(app.pickReviewedStyleRecommendation(prefs), "Catalog browsing permits another recording");
  app.swipeFeedbackBusy = true;
  assert.equal(app.pickReviewedStyleRecommendation(prefs), null);
  assert.equal(app.pickInstantPrimaryNextTrack(sourceTrack, style), null);
  assert.equal(app.pickFastNegativeFeedbackTrack({ rejectedTrack: sourceTrack, prefs }), null);
  assert.equal(app.pickInteractionBudgetTrack({ prefs, sourceTrack }), null);
  app.swipeFeedbackBusy = false;
  assert.equal(app.pickInteractionBudgetTrack({ prefs, sourceTrack, freshArtistsOnly: true }), null);
  app.canUseMusicDiscovery = () => true;
  let selected = false;
  app.runPrimaryRecommendationAction = async () => {
    await Promise.resolve();
    selected = true;
    assert.equal(app.swipeFeedbackBusy, false, "This path has no animation lock");
    return Boolean(app.pickReviewedStyleRecommendation(prefs));
  };
  const pass = () => app.advanceAfterSwipeFeedback({
    likedTrack: sourceTrack, positive: false, feedbackReason: "preview_issue"
  });
  assert.equal(await pass(), false);
  assert.ok(selected);
  app.runPrimaryRecommendationAction = async () => { throw new Error("failed preview"); };
  await assert.rejects(pass(), /failed preview/);
  assert.ok(app.pickReviewedStyleRecommendation(prefs), "Manual catalog depth should be restored");
  assert.equal(app.pickReviewedStyleRecommendation({ style, bpm: "180-200" }), null);
  assert.equal(app.currentRecommendation, sourceTrack);
});


test("the complete release credit excludes collaborators without changing the primary track key", () => {
  const app = webGuest();
  const primary = { style: "ambient", artist: "Brian Eno", song: "Spinning Away" };
  const track = { ...primary, catalogMetadata: { recording_credit: "Brian Eno & John Cale" } };
  const guest = { style: "ambient", artist: "John Cale", song: "Another recording" };
  assert.equal(app.swipeRecordingCredit(track), "Brian Eno & John Cale");
  assert.equal(app.recommendationTrackKey(primary), app.recommendationTrackKey(track));
  assert.ok(app.recommendationArtistBlockedForPresentation(track, guest));
  assert.ok(app.recommendationArtistBlockedForPresentation(guest, track));
  app.rememberAnonymousExposure(track);
  assert.ok(app.anonymousArtistWasRecentlyExposed(guest.artist, 8));
});
test("one shared recording stays excluded across style changes and a guest reload", async () => {
  const styles = ["brostep", "dubstep"];
  const rows = new Map(await Promise.all(styles.map(async style =>
    [style, await data("data/runtime-catalog-v1/styles/" + style + ".json")])));
  const id = "apple_music:444335388";
  const hydrate = (app, style) => {
    app.mergeExternalDatasetRows(rows.get(style), "dataset_local_runtime_" + style);
    const track = app.styleScopedEligibleTracks({ style, bpm: "" })
      .find(t => app.catalogTrackRecordingIds(t).includes(id));
    assert.ok(track && app.trackHasAutomaticDiscoveryPreview(track), style);
    return track;
  };
  for (const [start, next] of [styles, [...styles].reverse()]) {
    const storage = new Map();
    const app = webGuest(storage);
    const first = hydrate(app, start);
    app.markRecommendationPresented(first);
    app.rememberAnonymousExposure(first);
    for (const guest of [app, webGuest(storage)]) {
      const other = hydrate(guest, next);
      assert.equal(first.previewUrl, other.previewUrl);
      assert.ok(guest.trackBlockedByKnownSignals(other));
      assert.ok(guest.artistSetHasTrackMatch(guest.buildGlobalArtistExclusionSet(), other));
      const chosen = guest.pickInteractionBudgetTrack({prefs: {style: next, bpm: ""}, freshArtistsOnly: true});
      assert.ok(chosen && chosen.style === next);
      assert.notEqual(chosen.artist, first.artist);
      assert.notEqual(chosen.previewUrl, first.previewUrl);
    }
  }
});
