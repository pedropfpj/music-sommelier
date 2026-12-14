import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const source = await readFile(process.env.SONIC_HYDRATION_APP_PATH || new URL("../app.js", import.meta.url), "utf8");
const flush = () => new Promise(resolve => setImmediate(resolve));
const original = { artist: "Original recording", song: "Before", style: "french_house" };
const next = { artist: "Next recording", song: "After", style: "french_house" };
const prefs = { style: "french_house", context: "", energy: "", bpm: "", vocals: "" };

function setup() {
  const c = createAppRuntimeTestContext(source);
  let clock = 0, timerId = 0, resolveImport, rejectImport;
  const timers = new Map(), events = [];
  const pendingImport = new Promise((resolve, reject) => { resolveImport = resolve; rejectImport = reject; });
  c.Date = class extends Date { static now() { return clock; } };
  c.window.setTimeout = (callback, ms) => { const id = ++timerId; timers.set(id, { callback, at: clock + ms }); return id; };
  c.window.clearTimeout = id => timers.delete(id);
  c.currentAuthUser = { mode: "guest", username: "Offline deadline fixture" };
  c.recommendationSessionGeneration = 7;
  c.currentRecommendation = original; c.lastPrefs = prefs;
  c.canUseMusicDiscovery = () => true;
  c.t = key => key;
  c.playUiSfx = () => {};
  c.setRecommendationRunBusy = value => events.push({ type: "busy", value });
  c.beginSearchOverlay = () => events.push({ type: "overlay-begin" });
  c.finishSearchOverlay = () => events.push({ type: "overlay-finish" });
  c.setSearchMessage = () => {}; c.setSearchProgress = () => {};
  c.hydrateExternalDatasetPackInBackground = () => { events.push({ type: "hydrate" }); return pendingImport; };
  c.pickReviewedStyleRecommendation = (requested, exclusions) => {
    events.push({ type: "select", requested, exclusions });
    return next;
  };
  c.presentDiscoveryRecommendationWithPlayback = async ({ track, prefs: requested }) => {
    events.push({ type: "present", track, requested });
    c.currentRecommendation = track;
    return true;
  };
  assert.equal(c.hasReviewedStyleCatalog(prefs.style), true, "Use an actual reviewed style, not a stubbed branch predicate");
  function start(options = {}) {
    const observed = { settled: false, value: undefined, error: undefined };
    observed.promise = c.generateRecommendationWithOverlay(prefs, { avoidTrackKey: "Original recording::Before", ...options }, "catalog")
      .then(value => { observed.settled = true; observed.value = value; }, error => { observed.settled = true; observed.error = error; });
    return observed;
  }
  async function advance(ms) {
    clock += ms;
    for (const [id, timer] of [...timers]) if (timer.at <= clock) { timers.delete(id); timer.callback(); }
    await flush();
  }
  function count(type) { return events.filter(event => event.type === type).length; }
  function falseAndReleased(run) {
    assert.equal(run.settled, true, "The foreground operation must finish by its hydration deadline");
    assert.equal(run.error, undefined); assert.equal(run.value, false);
    assert.equal(c.recommendationRunBusy, false, "The actual wrapper finally must release its own busy state");
    assert.equal(count("overlay-finish"), 1);
    assert.equal(count("select"), 0); assert.equal(count("present"), 0);
    assert.equal(c.currentRecommendation, original);
  }
  return { c, events, pendingImport, resolveImport, rejectImport, start, advance, count, falseAndReleased };
}

const results = [];
async function check(name, run) {
  try { await run(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.message }); }
}

await check("never-resolving-import-releases-only-after-deadline", async () => {
  const f = setup(), run = f.start(); await flush();
  assert.equal(run.settled, false); assert.equal(f.c.recommendationRunBusy, true);
  await f.advance(f.c.SURPRISE_PREVIEW_LOOKUP_MS - 1);
  assert.equal(run.settled, false); assert.equal(f.c.recommendationRunBusy, true);
  await f.advance(1); f.falseAndReleased(run);
});
await check("late-import-cannot-select-or-overwrite-after-timeout", async () => {
  const f = setup(), run = f.start(); await flush();
  await f.advance(f.c.SURPRISE_PREVIEW_LOOKUP_MS); f.falseAndReleased(run);
  f.resolveImport({ imported: 1 }); await flush();
  assert.equal(f.count("select"), 0); assert.equal(f.count("present"), 0);
  assert.equal(f.c.currentRecommendation, original); assert.equal(f.c.recommendationRunBusy, false);
});
await check("successful-import-selects-once-with-same-preferences-and-exclusions", async () => {
  const f = setup(), run = f.start(); await flush();
  f.resolveImport({ imported: 1 }); await flush();
  assert.equal(run.settled, true); assert.equal(run.error, undefined); assert.equal(run.value, true);
  assert.equal(f.count("select"), 1); assert.equal(f.count("present"), 1);
  assert.equal(f.c.currentRecommendation, next); assert.equal(f.c.recommendationRunBusy, false);
  const selection = f.events.find(event => event.type === "select");
  assert.equal(selection.requested.style, prefs.style); assert.equal(selection.requested.bpm, "");
  assert.equal(selection.exclusions.excludedTrackKeys.has(f.c.normalize("Original recording::Before")), true);
  assert.equal(f.count("overlay-finish"), 1);
});
await check("retry-can-use-the-same-import-promise-after-late-warmup", async () => {
  const f = setup(), first = f.start(); await flush();
  await f.advance(f.c.SURPRISE_PREVIEW_LOOKUP_MS); f.falseAndReleased(first);
  f.resolveImport({ imported: 1 }); await flush();
  const retry = f.start(); await flush();
  assert.equal(retry.settled, true); assert.equal(retry.error, undefined); assert.equal(retry.value, true);
  assert.equal(f.count("select"), 1); assert.equal(f.count("present"), 1);
  assert.equal(f.c.currentRecommendation, next); assert.equal(f.c.recommendationRunBusy, false);
});
await check("profile-generation-change-cannot-commit-or-release-new-owner", async () => {
  const f = setup(), run = f.start(); await flush();
  const otherProfileTrack = { artist: "Other profile", song: "Retained", style: "jazz" };
  f.c.recommendationSessionGeneration += 1;
  f.c.currentRecommendation = otherProfileTrack;
  f.c.recommendationRunBusy = true;
  f.resolveImport({ imported: 1 }); await flush();
  assert.equal(run.settled, true); assert.equal(run.error, undefined); assert.equal(run.value, false);
  assert.equal(f.count("select"), 0); assert.equal(f.count("present"), 0);
  assert.equal(f.c.currentRecommendation, otherProfileTrack);
  assert.equal(f.c.recommendationRunBusy, true, "An old request must not release another profile's operation");
  assert.equal(f.events.filter(event => event.type === "busy" && event.value === false).length, 0);
});
await check("rejected-import-is-an-honest-released-failure", async () => {
  const f = setup(), run = f.start(); await flush();
  f.rejectImport(new Error("Controlled unavailable catalog")); await flush(); f.falseAndReleased(run);
});
await check("already-imported-null-result-is-successful-completion", async () => {
  const f = setup(); f.c.hydrateExternalDatasetPackInBackground = () => null;
  const run = f.start(); await flush();
  assert.equal(run.settled, true); assert.equal(run.error, undefined); assert.equal(run.value, true);
  assert.equal(f.count("select"), 1); assert.equal(f.count("present"), 1);
});
await check("exhausted-budget-never-starts-an-import-or-selection", async () => {
  const f = setup(), budget = f.c.createSurpriseSearchBudget();
  await f.advance(f.c.SURPRISE_SEARCH_BUDGET_MS + 1);
  const run = f.start({ searchBudget: budget }); await flush(); f.falseAndReleased(run);
  assert.equal(f.count("hydrate"), 0);
});

const report = { kind: "reviewed-hydration-deadline-offline-regression", passed: results.every(item => item.passed),
  sourceHash: createHash("sha256").update(source).digest("hex"), cases: results.length, results,
  scope: "Actual generator, search budget, timed wait and wrapper/finally; controlled clock, hydration and selection/presentation boundaries. No network, browser or audio." };
if (process.env.SONIC_HYDRATION_REPORT) await writeFile(process.env.SONIC_HYDRATION_REPORT, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
