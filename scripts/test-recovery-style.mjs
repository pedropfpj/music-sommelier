import assert from "node:assert/strict";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

function setup() {
  const c = createAppRuntimeTestContext();
  c.isWebVisualRefreshEnabled = () => true;
  c.window.location.protocol = "http:";
  const buttons = new Map(), jobs = [];
  const node = () => ({
    setAttribute() {}, after(el) { buttons.set(el.id, el); },
    addEventListener(type, fn) { this[type] = fn; }, remove() { buttons.delete(this.id); }
  });
  for (const key of ["", "Title", "Text", "Style", "Filters", "Retry"]) buttons.set("recommendationRecovery" + key, node());
  c.document.getElementById = key => buttons.get(key);
  c.document.createElement = node;
  c.Event = Event;
  c.styleEl = {
    options: Object.keys(c.STYLE_BPM_RULES).map(value => ({ value, text: value })),
    value: "house", dispatchEvent(event) { assert.equal(event.type, "change"); }
  };
  c.setActiveAppTab = c.window.requestAnimationFrame = () => {};
  c.schedulePostBootIdleTask = fn => jobs.push(fn);
  const anchor = c.catalog.find(track => track.style === "house" && c.trackHasAutomaticDiscoveryPreview(track));
  assert.ok(anchor);
  c.currentRecommendation = anchor;
  c.pendingSwipeAdvance = { likedTrack: anchor };
  c.firstRecommendationCompleted = true;
  const fail = () => c.presentRecommendationFailure({ announce: false });
  const button = () => buttons.get("recommendationRecoveryNextStyle");
  const heard = style => {
    for (const track of c.catalogTracksForStyle(style)) c.addArtistKeysToSet(c.seenArtistsMemory, track.artist);
  };
  return { c, fail, button, jobs, heard };
}

test("the last choice offers a fresh, playable neighbor only on opt-in with the same history and manual filters", async () => {
  const { c, fail, button, jobs, heard } = setup();
  heard("house");
  heard("deep_house");
  for (const style of ["house", "deep_house", "garage_house"]) c.externalDatasetImportedStyles.add(style);
  c.energyEl = { value: "mid" };
  c.contextEl = { value: "warmup" };
  const before = c.prefsFromManualControls(), seen = [...c.seenArtistsMemory];
  fail();
  assert.equal(jobs.length, 1);
  assert.equal(button(), undefined);
  jobs.shift()();
  const state = c.recommendationRecoveryState;
  assert.equal(state.nextStyle, "garage_house");
  assert.deepEqual(c.prefsFromManualControls(), before);
  for (const [language, label] of [["pt", "Continuar com"], ["es", "Seguir con"], ["en", "Continue with"]]) {
    c.currentLanguage = language;
    c.renderRecommendationRecovery();
    assert.equal(button().textContent, label + " garage_house");
  }
  let picked = false;
  c.runPrimaryRecommendationAction = options => {
    assert.equal(c.webFeedbackSelections.size, 1);
    assert.equal(options.preferReadyStylePreview, true);
    assert.deepEqual({ ...c.prefsFromManualControls() }, { ...before, style: "garage_house" });
    picked = true;
    return true;
  };
  const choice = c.continueInRecoveryStyle(state);
  assert.ok(picked, "selection starts synchronously within the tap");
  assert.equal(await c.continueInRecoveryStyle(state), false, "a double tap cannot send two requests");
  assert.equal(await choice, true);
  assert.equal(c.webFeedbackSelections.size, 0);
  assert.deepEqual([...c.seenArtistsMemory], seen);
  c.clearRecommendationRecovery();
  assert.equal(button(), undefined);
  assert.equal(await c.continueInRecoveryStyle(state), false);
});

test("a playable original style, stale session, or network miss does not add a genre switch", async () => {
  const { c, fail, button, jobs, heard } = setup();
  let loads = 0;
  c.hydrateExternalDatasetPackInBackground = async () => { loads++; };
  fail();
  jobs.shift()();
  assert.equal(loads, 0, "an unplayed artist remains in house");
  heard("house");
  await c.findRecoveryStyle(c.recommendationRecoveryState);
  assert.equal(loads, 1);
  assert.equal(button(), undefined);
  c.hydrateExternalDatasetPackInBackground = async ({ style }) => {
    c.externalDatasetImportedStyles.add(style);
    c.recommendationSessionGeneration++;
  };
  await c.findRecoveryStyle(c.recommendationRecoveryState);
  assert.equal(button(), undefined);
  c.currentRecommendation = null;
  fail();
  assert.equal(jobs.length, 0, "first use without a previous card is not exhaustion");
});

test("a changed filter, new known artist or pending vote blocks a stale choice", async () => {
  const { c, fail, button, heard, jobs } = setup();
  heard("house");
  c.externalDatasetImportedStyles.add("deep_house");
  fail();
  jobs.shift()();
  const state = c.recommendationRecoveryState;
  assert.ok(button());
  c.chooseWebDiscoveryStyle = () => assert.fail("must not select a stale option");
  c.bpmEl = { value: "170-180" };
  assert.equal(await c.continueInRecoveryStyle(state), false);
  c.bpmEl.value = "";
  c.swipeFeedbackBusy = true;
  assert.equal(await c.continueInRecoveryStyle(state), false);
  c.swipeFeedbackBusy = false;
  heard("deep_house");
  assert.equal(await c.continueInRecoveryStyle(state), false);
  assert.equal(button(), undefined);
  assert.equal(c.styleEl.value, "house");
});
