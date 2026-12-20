import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

// Return headers immediately. The first body stalls until its deadline fires.
// Drive the real signal with a fake clock so these tests never need the network.
function stalledBody() {
  const c = createAppRuntimeTestContext();
  const timers = new Map();
  const reads = [];
  c.AbortController = AbortController;
  c.window.setTimeout = (callback, ms) => { timers.set(callback, ms); return callback; };
  c.window.clearTimeout = id => timers.delete(id);
  c.fetch = async (url, { signal }) => {
    const read = () => {
      reads.push({ url, signal });
      if (timers.size !== 1) throw new Error("Missing or duplicate body deadline");
      const [expire] = timers.keys();
      reads.at(-1).ms = timers.get(expire);
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        expire();
      });
    };
    return { ok: true, json: read, text: read };
  };
  return { c, reads, timers };
}

test("a stalled reviewed style releases both listeners and permits a fresh verified import", async () => {
  const { c, reads, timers } = stalledBody();
  const style = "batida";
  const payload = JSON.parse(await readFile(new URL("../data/batida-reviewed-recordings.json", import.meta.url), "utf8"));
  c.window.SonicCatalogRuntime = { loadCore: async () => [], loadStyle: async () => [] };
  c.catalog.length = 0;
  const open = () => c.hydrateExternalDatasetPackInBackground({ style, fetchTimeoutMs: 3100 });
  const joined = await Promise.allSettled([open(), open()]);
  for (const result of joined) assert.equal(result.reason?.name, "AbortError");
  assert.equal(reads.length, 1);
  assert.equal(reads[0].ms, 3100);
  assert.equal(timers.size, 0);
  assert.equal(c.externalDatasetStylePromises.has(style), false);
  assert.equal(c.externalDatasetImportedStyles.has(style), false);
  assert.equal(c.catalog.length, 0);
  c.fetch = async (url, { signal }) => {
    assert.equal(url, reads[0].url);
    assert.equal(signal.aborted, false);
    return { ok: true, json: async () => payload };
  };
  await open();
  assert.equal(c.externalDatasetImportedStyles.has(style), true);
  assert.ok(c.catalog.some(track => c.reviewedCatalogRecording(track)));
  assert.equal(timers.size, 0);
});

test("a stalled opening fallback returns empty rows and clears its deadline", async () => {
  const { c, reads, timers } = stalledBody();
  for (const extension of ["json", "csv", "jsonl"]) {
    const rows = await c.readExternalDatasetRowsFromPath("opening." + extension, 500);
    assert.equal(rows.length, 0);
    assert.equal(reads.at(-1).signal.aborted, true);
    assert.equal(timers.size, 0);
  }
});

test("a stalled optional preview catalog releases the shared request", async () => {
  const { c, reads, timers } = stalledBody();
  c.window.location.search = "?authorizedPreview=1";
  await c.loadAuthorizedPreviewCatalog();
  assert.equal(reads[0].signal.aborted, true);
  assert.equal(reads[0].ms, 1400);
  assert.equal(c.authorizedPreviewCatalogRequest, null);
  assert.equal(timers.size, 0);
});
