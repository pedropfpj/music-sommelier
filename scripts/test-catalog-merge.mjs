import assert from "node:assert/strict";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

test('web hydration drops only exact copies from the second catalog source', () => {
  const app = createAppRuntimeTestContext();
  const song = { recording_id: 'apple_music:123', artist: 'A', song: 'T', preview_url: 'first' };
  const richer = { ...song, label: 'Example' };
  const corrected = { ...song, preview_url: 'second' };
  const other = { ...song, recording_id: 'apple_music:456' };
  const proofRows = Object.freeze([song]);
  const shard = Object.freeze([{ ...song }, richer, other, corrected]);
  const combined = app.mergeReviewedStyleRows(proofRows, shard);
  assert.deepEqual(Array.from(combined), [song, richer, other, corrected]);
  assert.equal(combined[0], song);
  assert.equal(combined[3], corrected);
});
