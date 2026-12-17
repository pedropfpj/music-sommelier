import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

function setup() {
  const c = createAppRuntimeTestContext();
  const labels = { strong: {}, small: {} }, jobs = [];
  c.resumeDiscoveryBtn = { hidden: true, disabled: false, querySelector: name => labels[name] };
  c.currentAuthUser = { mode: "guest" };
  c.isWebVisualRefreshEnabled = () => true;
  c.currentActiveAppTabName = () => "discover";
  c.schedulePostBootIdleTask = f => jobs.push(f);
  c.styleEl = { value: "", options: [{ value: "techno" }] };
  c.styleLabelByValue = () => "Techno";
  c.externalDatasetImportedStyles.add("techno");
  c.currentLanguage = "pt";
  c.likedTrackHistory = [{ artist: "Dave Clarke", style: "techno", song: "Red 2", source: "swipe_like" }];
  const flush = async () => {
    while (jobs.length) {
      jobs.shift()();
      await new Promise(resolve => setImmediate(resolve));
    }
  };
  return { c, labels, flush };
}

test("the shortcut uses a real eligible artist and the same one-tap picker without a vote or autoplay on mount", async () => {
  const { c, labels, flush } = setup();
  const rows = JSON.parse(await readFile(new URL("../data/runtime-catalog-v1/styles/techno.json", import.meta.url), "utf8"));
  c.mergeExternalDatasetRows(c.registerAppleCatalogReviews("techno", rows), "dataset_local_runtime_techno");
  const candidate = c.resumeDiscoveryCandidate(c.likedTrackHistory[0]);
  assert.ok(candidate && c.trackHasAutomaticDiscoveryPreview(candidate));
  assert.notEqual(candidate.artist, "Dave Clarke");
  c.seenArtistsMemory.add(candidate.artist);
  const next = c.resumeDiscoveryCandidate(c.likedTrackHistory[0]);
  assert.ok(next && next.artist !== candidate.artist);
  c.seenTrackKeysMemory.add(c.recommendationTrackKey(next));
  assert.notEqual(c.resumeDiscoveryCandidate(c.likedTrackHistory[0]), next);
  const choices = [];
  c.chooseWebDiscoveryStyle = style => { choices.push(style); return true; };
  c.scheduleResumeDiscovery();
  assert.equal(c.resumeDiscoveryBtn.hidden, true);
  await flush();
  assert.equal(c.resumeDiscoveryBtn.hidden, false);
  assert.equal(labels.strong.textContent, "Continuar em Techno");
  assert.match(labels.small.textContent, /Dave Clarke/);
  assert.equal(c.styleEl.value, "");
  assert.equal(choices.length, 0);
  const action = c.resumeDiscovery();
  void c.resumeDiscovery();
  assert.deepEqual(choices, ["techno"]);
  await action;
  assert.equal(c.resumeDiscoveryBtn.disabled, false);
  assert.equal(c.likedTrackHistory.length, 1);
});

test("no suggestion for a new guest, inferred affinity, different explicit style, exhausted style or active deck", async () => {
  const { c, flush } = setup();
  const likes = c.likedTrackHistory;
  c.catalogTracksForStyle = () => [];
  for (const history of [[], [{ ...likes[0], source: "positive_signal" }], likes]) {
    c.likedTrackHistory = history;
    c.scheduleResumeDiscovery(); await flush();
    assert.ok(c.resumeDiscoveryBtn.hidden);
  }
  c.resumeDiscoveryCandidate = () => ({ artist: "Another artist" });
  c.styleEl.value = "house";
  c.scheduleResumeDiscovery(); await flush();
  assert.ok(c.resumeDiscoveryBtn.hidden);
  c.styleEl.value = "";
  c.scheduleResumeDiscovery();
  c.currentRecommendation = { artist: "Already playing" };
  await flush();
  assert.ok(c.resumeDiscoveryBtn.hidden);
});

test("a stale preload cannot expose a previous profile or play a now blocked track", async () => {
  const { c, labels, flush } = setup();
  c.externalDatasetImportedStyles.clear();
  c.window.SonicCatalogRuntime = { loadStyle() {} };
  let finish, merges = 0;
  c.loadExternalDatasetRuntimeRows = () => new Promise(resolve => { finish = resolve; });
  c.hydrateExternalDatasetPackInBackground = () => merges++;
  c.resumeDiscoveryCandidate = () => ({ artist: "Fresh" });
  c.scheduleResumeDiscovery(); await flush();
  c.recommendationSessionGeneration++;
  finish(); await flush();
  assert.equal(merges, 0);
  assert.ok(c.resumeDiscoveryBtn.hidden);
  c.externalDatasetImportedStyles.add("techno");
  c.currentLanguage = "es";
  c.scheduleResumeDiscovery(); await flush();
  assert.equal(labels.strong.textContent, "Seguir con Techno");
  c.resumeDiscoveryCandidate = () => null;
  c.chooseWebDiscoveryStyle = () => assert.fail("stale choice");
  await c.resumeDiscovery();
  assert.ok(c.resumeDiscoveryBtn.hidden);
  assert.equal(labels.small.textContent, "");
});

test("save-data, an incompatible tempo or a native view must not start a new style load", async () => {
  const { c, flush } = setup();
  c.externalDatasetImportedStyles.clear();
  c.window.SonicCatalogRuntime = { loadStyle() {} };
  let loads = 0;
  c.loadExternalDatasetRuntimeRows = () => { loads++; };
  c.navigator.connection = { saveData: true };
  c.scheduleResumeDiscovery(); await flush();
  c.navigator.connection.saveData = false;
  c.bpmEl = { value: "220+" };
  c.scheduleResumeDiscovery(); await flush();
  assert.equal(c.bpmEl.value, "220+");
  c.bpmEl.value = "";
  c.isWebVisualRefreshEnabled = () => false;
  c.scheduleResumeDiscovery(); await flush();
  assert.equal(loads, 0);
  assert.ok(c.resumeDiscoveryBtn.hidden);
});
