#!/usr/bin/env node
// Supplemental coverage PLAN only. No browser, provider request or asset write.
// Keeps inline metadata and inline candidate URLs separate; never fabricates a
// catalogMetadata preview or edits a track source to fit the raw-shard runner.
import { assertStyleCatalogContract } from './style-catalog-contract.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
import { compactRow } from './build-runtime-catalog.mjs';
import { recordingIdsForRow, disabledProviderPreflight } from './verify-reviewed-genre-recordings.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const option = (name, fallback = '') => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
if (args.includes('--help')) {
  console.log('Usage: node scripts/plan-catalog-audit-extras.mjs [--report=PATH] [--disabled-providers=deezer]\nPlans the union of every raw shard row, the real app inline catalog (including friendly entries), and app-registered reviewed recording packs. Uses the real compactRow helper and original auditor identity/preflight utilities by import; neither runner is executed. Writes only a private supplemental plan. No HTTP, media, browser, Git or build.');
  process.exit(0);
}
const digest = value => createHash('sha256').update(value).digest('hex');
function canonical(value) {
  if (typeof value === 'string') return value.normalize('NFKC');
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
const keyOf = value => digest(JSON.stringify(canonical(value)));
const files = new Map();
async function bytes(file) { if (!files.has(file)) files.set(file, await readFile(path.join(root, file))); return files.get(file); }
const json = async file => JSON.parse(await bytes(file));
const source = (await bytes('app.js')).toString(), c = createAppRuntimeTestContext(source);
c.window.location.protocol = 'https:'; c.window.location.origin = 'https://sonicsearch.app'; c.window.location.hostname = 'sonicsearch.app';
c.window.SonicDiscoveryExperience = createRequire(import.meta.url)('../discovery-experience.js');
assert.ok(c.catalogTrackRecordingIds({ deezerTrackId: '123' }).includes('deezer:123'), 'Actual recording normalizer must be loaded before inspecting inline identities');
const disabledProviders = [...new Set(option('disabled-providers').split(',').filter(Boolean))];
assert.ok(disabledProviders.every(provider => provider === 'deezer'));
const manifest = await json('data/runtime-catalog-v1/manifest.json');
const styles = Object.keys(manifest.styles).sort(); assertStyleCatalogContract(styles);
const proofPaths = { ...c.REVIEWED_STYLE_CATALOG_PATHS, ...c.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS, ...c.WEB_ROCK_WAVE_REVIEWED_CATALOG_PATHS,
  ...Object.fromEntries([...c.WEB_GENRE_STYLES.values()].map(style => [style.id, style.catalogPath])) };
const unique = values => [...new Set(values.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
const metadataOf = track => c.catalogTrackMetadata(track);
function binding({ style, artist, title, ids, metadata, candidates, cover, embeds }) {
  return { style, artist, title, primaryRecordingId: ids[0] || null,
    publishedMetadataSnapshot: { recordingId: metadata.recording_id || '', declaredPreviewUrl: metadata.preview_url || '', normalizedPreviewUrl: c.normalizePreviewUrl(metadata.preview_url || ''),
      coverArtUrl: metadata.cover_art_url || '', sourceUrl: metadata.source_url || '', editorialEvidenceUrl: metadata.genre_evidence_url || '' },
    publishedCandidateUrls: unique(candidates), publishedCoverUrl: cover || '', exactProviderDeclarations: embeds };
}
function rawDescriptor(row) {
  const ids = recordingIdsForRow(row);
  return { ids, binding: binding({ style: row.style, artist: row.artist, title: row.song, ids, metadata: row, candidates: [row.preview_url], cover: row.cover_art_url,
    embeds: { bandcampTrackId: row.bandcamp_track_id || '', bandcampTrackUrl: row.bandcamp_track_url || '', soundcloudTrackId: row.soundcloud_track_id || '', soundcloudTrackUrl: row.soundcloud_track_url || '', youtubeTrackUrl: row.youtube_track_url || '' } }) };
}
function inlineDescriptor(track) {
  const metadata = metadataOf(track), ids = c.catalogTrackRecordingIds(track);
  return { ids, metadata, binding: binding({ style: track.style, artist: track.artist, title: track.song, ids, metadata,
    candidates: [track.previewUrl, ...(track.previewCandidates || []), metadata.preview_url], cover: metadata.cover_art_url || track.coverArtUrl || track.coverUrl || '',
    embeds: { bandcampTrackId: track.bandcampTrackId || metadata.bandcamp_track_id || '', bandcampTrackUrl: track.bandcampTrackUrl || metadata.bandcamp_track_url || '',
      soundcloudTrackId: track.soundcloudTrackId || metadata.soundcloud_track_id || '', soundcloudTrackUrl: track.soundcloudTrackUrl || metadata.soundcloud_track_url || '', youtubeTrackUrl: track.youtubeTrackUrl || metadata.youtube_track_url || '' } }) };
}
function disabledDeezerProxy(value) {
  try { const url = new URL(value, 'https://sonicsearch.app'); return disabledProviders.includes('deezer') && url.pathname === '/api/deezer-preview'; } catch { return false; }
}
function policyFor(descriptor, rawRow = null, proof = null) {
  const b = descriptor.binding;
  const disabledCandidates = b.publishedCandidateUrls.filter(disabledDeezerProxy);
  const otherCandidates = b.publishedCandidateUrls.filter(value => !disabledDeezerProxy(value));
  const row = rawRow || {
    style: b.style, artist: b.artist, song: b.title, recording_id: descriptor.ids[0] || '', preview_url: otherCandidates[0] || '', preview_candidates: otherCandidates.slice(1),
    cover_art_url: b.publishedCoverUrl, source_url: b.publishedMetadataSnapshot.sourceUrl,
    bandcamp_track_id: b.exactProviderDeclarations.bandcampTrackId, bandcamp_track_url: b.exactProviderDeclarations.bandcampTrackUrl,
    soundcloud_track_id: b.exactProviderDeclarations.soundcloudTrackId, soundcloud_track_url: b.exactProviderDeclarations.soundcloudTrackUrl,
    youtube_track_url: b.exactProviderDeclarations.youtubeTrackUrl
  };
  // Projection above is an audit-policy DTO only. The original inline track,
  // its empty metadata and its source remain unchanged and are saved below.
  const result = disabledProviderPreflight({ row, recordingIds: descriptor.ids, proof,
    publishedPreview: c.normalizePreviewUrl(row.preview_url || ''), previewExpiryEpoch: c.previewUrlExpiryEpoch(row.preview_url || ''), expiredAtPlan: c.previewUrlIsExpired(row.preview_url || '', 0) }, disabledProviders);
  return { browserRequired: !result, metadataAssessment: result ? { ...result, reason: disabledCandidates.length && !otherCandidates.length ? 'disabled_deezer_proxy_no_bound_approved_source' : result.reason } : null,
    disabledDeclaredCandidates: disabledCandidates, played: false };
}

const rawCases = [], rawByBinding = new Map(), occurrences = new Map();
for (const style of styles) {
  const file = `data/runtime-catalog-v1/${manifest.styles[style]}`, rows = await json(file);
  assert.equal(rows.length, manifest.counts[style]);
  for (const [index, row] of rows.entries()) {
    const { ids, binding: snapshot } = rawDescriptor(row), rowHash = digest(JSON.stringify(row));
    const stable = digest(JSON.stringify({ style, recordingIds: ids, artist: row.artist, title: row.song, rowHash }));
    const occurrence = (occurrences.get(stable) || 0) + 1; occurrences.set(stable, occurrence);
    const caseKey = `${style}|${ids[0] || 'metadata-only'}|${stable.slice(0, 20)}|${occurrence}`;
    const item = { caseKey, style, file, index, rowHash, bindingHash: keyOf(snapshot) };
    rawCases.push(item); const list = rawByBinding.get(item.bindingHash) || []; list.push(caseKey); rawByBinding.set(item.bindingHash, list);
  }
}
const candidates = [], inline = c.catalog, friendly = c.CURATED_FRIENDLY_OPENING_TRACKS;
for (const [index, track] of inline.entries()) {
  const descriptor = inlineDescriptor(track), friendlyIndex = friendly.indexOf(track);
  candidates.push({ kind: 'inline', style: track.style, artist: track.artist, title: track.song, binding: descriptor.binding, recordingIds: descriptor.ids,
    identityEvidence: descriptor.ids.length ? 'declared_inline_provider_identity_only' : 'inline_artist_title_and_candidates_only', independentlyVerifiedIdentityHere: false,
    origins: [{ source: 'app.js:catalog', index, ...(friendlyIndex >= 0 ? { friendlyOpeningIndex: friendlyIndex } : {}) }],
    fixture: { type: 'existing_inline_track', catalogIndex: index, originalTrack: JSON.parse(JSON.stringify(track)), originalTrackHash: keyOf(track),
      expectedSource: typeof track.source === 'string' ? track.source : null, metadataIsEmpty: Object.keys(descriptor.metadata).length === 0,
      rule: 'Resolve the real existing track without manufacturing catalogMetadata or changing source; validate actual artist/title/style/primary ID/source/native owner and published candidates. Gated/replaced snapshots must stay explicit.' },
    policy: policyFor(descriptor) });
}
let reviewedEntries = 0;
for (const [style, file] of Object.entries(proofPaths).sort(([a], [b]) => a.localeCompare(b))) {
  const payload = await json(file);
  const registeredRows = c.registerReviewedStyleCatalog(style, payload);
  assert.equal(registeredRows.length, payload.records.length);
  for (const [index, record] of payload.records.entries()) {
    const compact = compactRow(record.row, file); assert.ok(compact, `${style}: real compactRow rejected reviewed row`);
    const descriptor = rawDescriptor(compact); reviewedEntries++;
    candidates.push({ kind: 'reviewed-extra', style, artist: compact.artist, title: compact.song, binding: descriptor.binding, recordingIds: descriptor.ids,
      identityEvidence: 'app_reviewed_recording_proof_bound', independentlyVerifiedIdentityHere: false,
      origins: [{ source: file, index, sourceBytesSha256: digest(await bytes(file)), originalRecordHash: keyOf(record) }],
      fixture: { type: 'actual_reviewed_catalog_replay', row: compact, proof: record.proof, expectedSource: `dynamic_dataset_local_reviewed_${style}`,
        rule: 'Load the actual served style proof, then use its own existing hydrated membership and real Library replay; do not change metadata or source to fit another audit kind.' },
      policy: policyFor(descriptor, compact, record.proof) });
  }
}
const covered = [], extrasByBindingAndKind = new Map();
for (const candidate of candidates) {
  const bindingHash = keyOf(candidate.binding), rawMatches = rawByBinding.get(bindingHash);
  if (rawMatches?.length) { covered.push({ kind: candidate.kind, style: candidate.style, origins: candidate.origins, bindingHash, rawCaseKeys: rawMatches }); continue; }
  // Preserve each inline declaration, including unknown-ID same-title rows.
  // A matching title is not independent proof they are the same recording.
  const inlineOccurrence = candidate.kind === 'inline' ? `:${candidate.origins[0].index}` : '';
  const key = `${candidate.kind}:${bindingHash}${inlineOccurrence}`;
  const existing = extrasByBindingAndKind.get(key);
  if (existing) existing.origins.push(...candidate.origins);
  else extrasByBindingAndKind.set(key, { ...candidate, bindingHash, caseKey: `supplement|${candidate.kind}|${candidate.style}|${bindingHash.slice(0, 24)}${inlineOccurrence}` });
}
const extras = [...extrasByBindingAndKind.values()];
for (const file of ['universal-music.js', 'web-genres.js', 'discovery-experience.js', 'scripts/app-runtime-test-harness.mjs', 'scripts/build-runtime-catalog.mjs', 'scripts/verify-reviewed-genre-recordings.mjs']) await bytes(file);
const sourceHashes = Object.fromEntries([...files].map(([file, value]) => [file, digest(value)]));
const byStyle = styles.map(style => {
  const entries = extras.filter(entry => entry.style === style);
  return { style, inlineExtras: entries.filter(entry => entry.kind === 'inline').length, reviewedExtras: entries.filter(entry => entry.kind === 'reviewed-extra').length,
    browserRequired: entries.filter(entry => entry.policy.browserRequired).length, metadataUnavailable: entries.filter(entry => !entry.policy.browserRequired).length };
});
for (const [file, initial] of files) assert.equal(digest(await readFile(path.join(root, file))), digest(initial), 'Frozen source changed while planning: ' + file);
const output = { schemaVersion: 1, planOnly: true, plannedAt: new Date().toISOString(), appBuild: c.SONIC_APP_BUILD_ID,
  plannerHash: digest(await readFile(fileURLToPath(import.meta.url))), sourceHashes, disabledProviders,
  comparison: 'Subtract only an identical required binding snapshot: style/artist/title/primary ID, published metadata URLs, actual declared candidates, cover and exact embed declarations. Inline empty metadata is preserved separately from its direct candidates. This is conservative and does not infer musical identity from titles.',
  rawPlan: { rawRows: rawCases.length, distinctRequiredBindings: rawByBinding.size, originalRunnerUnchanged: true },
  sources: { inlineCatalogEntries: inline.length, friendlyIncludedInCatalog: friendly.filter(track => inline.includes(track)).length, friendlyTotal: friendly.length, reviewedSourceEntries: reviewedEntries,
    candidateEntriesIncludingDuplicates: candidates.length, candidateEntriesAlreadyRepresentedByRaw: covered.length },
  supplement: { uniqueCases: extras.length, inline: extras.filter(entry => entry.kind === 'inline').length, reviewed: extras.filter(entry => entry.kind === 'reviewed-extra').length,
    browserRequired: extras.filter(entry => entry.policy.browserRequired).length, metadataUnavailable: extras.filter(entry => !entry.policy.browserRequired).length,
    totalUnionCaseTargetsPerEngine: rawCases.length + extras.length, targetCasesForTwoEngines: (rawCases.length + extras.length) * 2, byStyle: byStyle.filter(row => row.inlineExtras || row.reviewedExtras) },
  coveredByRaw: covered, cases: extras,
  evidence: 'Private coverage plan from actual frozen source/data and app proof/compaction helpers only; no browser, HTTP, decoder, identity lookup or playback performed. Existing raw evidence is preserved. A separate supplement runner must honor each fixture kind and source/owner rules.' };
const reportPath = path.resolve(root, option('report', '.vercel/genre-depth-audit-20261209/supplement-plan.json'));
await mkdir(path.dirname(reportPath), { recursive: true }); await writeFile(reportPath, JSON.stringify(output, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ reportPath, appBuild: output.appBuild, rawPlan: output.rawPlan, sources: output.sources, supplement: { ...output.supplement, byStyle: undefined }, playbackVerified: false }));
