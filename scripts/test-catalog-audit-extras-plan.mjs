import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateSupplementPlan, inlineTrackSnapshotMatches, snapshotHash } from './catalog-audit-extras-plan.mjs';
const root = new URL('../', import.meta.url);
const source = file => readFile(new URL(file, root));
const plan = JSON.parse(await source('.vercel/genre-depth-audit-20261209/supplement-plan-final3.json'));
assert.deepEqual(await validateSupplementPlan(plan, source), { validatedCases: 569, inline: 260, reviewed: 309, sourceLocatorAndFixtureHashesVerified: true,
  runtimeInlinePredicate: 'exact canonical NFKC object snapshot; no source or metadata projection' });
const firstInline = plan.cases.findIndex(item => item.kind === 'inline');
const firstReviewed = plan.cases.findIndex(item => item.kind === 'reviewed-extra');
for (const [index, change] of [
  [firstInline, item => { item.fixture.catalogIndex++; }],
  [firstInline, item => { item.fixture.originalTrack.previewUrl = 'https://example.test/invented.m4a'; item.fixture.originalTrackHash = snapshotHash(item.fixture.originalTrack); }],
  [firstInline, item => { item.binding.publishedCandidateUrls.push('https://example.test/invented.m4a'); }],
  [firstReviewed, item => { item.origins[0].index++; }],
  [firstReviewed, item => { item.origins[0].originalRecordHash = '0'.repeat(64); }],
  [firstReviewed, item => { item.fixture.row.recording_id = 'apple_music:999'; }],
  [firstReviewed, item => { item.fixture.proof.recordingId = 'apple_music:999'; }]
]) {
  const changed = structuredClone(plan); change(changed.cases[index]);
  await assert.rejects(validateSupplementPlan(changed, source), { name: 'AssertionError' });
}
const fixture = plan.cases[firstInline].fixture;
assert.equal(inlineTrackSnapshotMatches(structuredClone(fixture.originalTrack), fixture), true);
for (const change of [track => { track.source = 'invented'; }, track => { track.previewUrl = 'https://example.test/wrong.m4a'; }, track => { track.catalogMetadata = { recording_id: 'apple_music:999' }; }, track => { track.song += ' alternate'; }]) {
  const changed = structuredClone(fixture.originalTrack); change(changed);
  assert.equal(inlineTrackSnapshotMatches(changed, fixture), false, 'Runtime matching must not select a nearby identity/URL/source snapshot');
}
console.log('PASS supplement plan:569 real source locators and fixture hashes; inline index/object/binding and reviewed index/hash/row/proof tampering rejected. Runtime predicate rejects changed source, URL, metadata and title. Offline only; no browser/HTTP/playback.');
