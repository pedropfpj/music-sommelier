// Private candidate test: shipped app remains unchanged. No browser/network.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
const root = new URL('../', import.meta.url), require = createRequire(import.meta.url);
const discovery = require('../discovery-experience.js');
const load = async file => JSON.parse(await readFile(new URL(file, root)));
const option = (name, fallback = '') => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const candidatePath = option('app-source', 'app.js'), baselinePath = option('baseline');
const base = baselinePath ? await readFile(new URL(baselinePath, root), 'utf8') : null;
const candidate = await readFile(new URL(candidatePath, root), 'utf8');
const testSourceHash = createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex');
const hash = value => createHash('sha256').update(value).digest('hex');
const manifest = await load('data/runtime-catalog-v1/manifest.json');
const results = [], sourceHashes = { ...(baselinePath ? { [baselinePath]: hash(base) } : {}), [candidatePath]: hash(candidate) };
function context(source, mode, storage = new Map()) {
  const c = createAppRuntimeTestContext(source); c.window.SonicDiscoveryExperience = discovery;
  c.window.location = { origin: 'http://localhost', hostname: 'localhost', protocol: 'http:', search: '' };
  c.currentAuthUser = { mode, username: 'candidate-memory-unit' };
  c.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) };
  // Exclude presentation effects only; actual save/load/ledger helpers run.
  c.updateStats = () => {}; c.updateSwipeFeedbackCard = () => {}; c.renderTrackRating = () => {}; c.renderMusicalSpirit = async () => {};
  c.saveDynamicCatalogCache = () => {};
  const requests = []; c.fetch = async url => { requests.push(String(url)); throw Error('No transport in offline identity test'); };
  c.loadProgress(); return { c, storage, requests };
}
for (const [name, source] of [...(base ? [['baseline', base]] : []), ['subject', candidate]]) {
  // Both credits must still carry the same provider ID. Synergia now has
  // independent Apple and Deezer bindings after the catalog repair.
  for (const [style, first, second, song] of [['dark_psy', 'Bethad', 'Tetraktyz', 'Anima'], ['psy_comercial', 'Ranji', 'Berg', 'Lay Me Down']]) {
    for (const mode of ['guest', 'login']) {
      const { c, storage, requests } = context(source, mode); c.styleEl = { value: style, options: [] };
      const prefs = c.lastPrefs = { style, context: '', energy: '', bpm: '', vocals: '' };
      c.externalDatasetImportDone = true;
      const file = 'data/runtime-catalog-v1/' + manifest.styles[style], bytes = await readFile(new URL(file, root)); sourceHashes[file] = hash(bytes);
      c.finalizeExternalDatasetRuntimeMerge(c.mergeExternalDatasetRows(JSON.parse(bytes), 'dataset_local_runtime_' + style)); c.externalDatasetImportedStyles.add(style);
      const pool = c.catalogTracksForStyle(style), a = pool.find(t => t.artist === first && t.song === song), b = pool.find(t => t.artist === second && t.song === song);
      assert.ok(a && b); assert.equal(c.catalogTrackRecordingIds(a)[0], c.catalogTrackRecordingIds(b)[0]);
      const snapshot = JSON.stringify([a, b]), saved = c.likedTrackHistoryEntry(a), replayBefore = c.findCatalogReplayTrack(saved);
      assert.equal(replayBefore, a); c.currentRecommendation = a; c.registerRecommendationDelivery(a, prefs);
      const blocked = c.trackBlockedByKnownSignals(b), expected = name === 'subject'; assert.equal(blocked, expected);
      const reopened = context(source, mode, storage).c;
      assert.equal(reopened.trackBlockedByKnownSignals(structuredClone(b)), expected, `${name}/${mode} must retain its exact provider result after real storage reload`);
      assert.equal(JSON.stringify([a, b]), snapshot, 'Identity memory must not change source/metadata/candidates/credits');
      assert.equal(c.findCatalogReplayTrack(saved), a, 'Explicit Library replay must remain the same actual catalog object');
      assert.equal(requests.length, 0);
      results.push({ source: name, style, mode, providerId: c.catalogTrackRecordingIds(a)[0], fullDeliveryCompleted: true, duplicateBlocked: blocked,
        duplicateBlockedAfterReload: reopened.trackBlockedByKnownSignals(structuredClone(b)), unchangedTrackSnapshotsAndLibraryReplay: true });
      console.log(`${name} ${style}/${mode}: duplicateBlocked=${blocked}, reload=${expected}, Library/source unchanged`);
    }
  }
}
// Synthetic negatives exercise exact ID comparison only, never playback.
const { c } = context(candidate, 'login');
const original = { artist: 'Fixture First', song: 'Fixture Original', deezerTrackId: '123456' };
c.markRecommendationPresented(original);
assert.equal(c.trackBlockedByKnownSignals({ artist: 'Other credit', song: 'Same recording', deezerTrackId: '123456' }), true);
for (const track of [
  { artist: 'Other credit', song: 'New ID', deezerTrackId: '123457' },
  { artist: 'Other credit', song: 'Other provider', bandcampTrackId: '123456' },
  { artist: 'Other credit', song: 'Fixture Original' },
  { artist: 'Other credit', song: 'Named Remix', deezerTrackId: '123458' }
]) assert.equal(c.trackBlockedByKnownSignals(track), false);
for (const [provider, first, others] of [
  ['spotify', 'A'.repeat(22), ['a' + 'A'.repeat(21)]],
  ['youtube', 'Abc-defg_12', ['abc-defg_12', 'Ab-cdefg_12']]
]) {
  const id = provider + ':' + first; const keys = [id, ...others.map(value => provider + ':' + value)].map(value => c.providerRecordingIdentityKey(value));
  assert.equal(new Set(keys.map(value => c.normalize(value))).size, keys.length, 'Opaque IDs must remain distinct after history normalization');
  c.markRecommendationPresented({ artist: 'Opaque first', song: id, recordingId: id });
  assert.equal(c.trackBlockedByKnownSignals({ artist: 'Opaque second', song: 'Same opaque ID', recordingId: id }), true);
  for (const other of others) assert.equal(c.trackBlockedByKnownSignals({ artist: 'Opaque second', song: 'Different opaque ID', recordingId: provider + ':' + other }), false);
}
for (const id of ['apple_music:123456', 'deezer:123456', 'bandcamp:123456', 'soundcloud:123456']) assert.equal(c.providerRecordingIdentityKey(id), c.normalize(`__recording_provider__${id}`), 'Numeric provider keys retain compatibility');
const multi = { artist: 'Declared eight-route fixture', song: 'Only a memory input, not audio', recordingId: 'youtube:Abc-defg_12',
  isrc: 'BRABC2600001', recordingMusicBrainzId: '0d1f8c42-437d-482b-b0dc-e10893fd09fd', deezerTrackId: '123456', bandcampTrackId: '123456', soundcloudTrackId: '123456',
  spotifyTrackUrl: 'https://open.spotify.com/track/' + 'A'.repeat(22), catalogMetadata: { recording_id: 'apple_music:321' } };
const multiSession = context(candidate, 'guest');
assert.equal(multiSession.c.anonymousExposureRecordingKeys(multi).length, 8, 'Discard non-portable prefixes before the eight-slot reader');
multiSession.c.rememberAnonymousExposure(multi);
const reopenedMulti = context(candidate, 'guest', multiSession.storage).c;
const persistedMultiIds = reopenedMulti.readAnonymousExposureLedger().tracks[0].recordingIds;
assert.equal(persistedMultiIds.length, 8);
for (const id of ['youtube:Abc-defg_12', 'apple_music:321', 'deezer:123456', 'bandcamp:123456', 'soundcloud:123456', 'spotify:' + 'A'.repeat(22), 'isrc:BRABC2600001', 'mbid:0d1f8c42-437d-482b-b0dc-e10893fd09fd']) {
  const identityOnly = { artist: 'Unrelated display', song: 'Same exact declared ID', recordingId: id };
  assert.equal(reopenedMulti.trackBlockedByKnownSignals(identityOnly), true, 'All eight declared IDs survive real anonymous serialization/reload: ' + id);
}
for (const id of ['youtube:abc-defg_12', 'youtube:Ab-cdefg_12', 'spotify:' + 'a' + 'A'.repeat(21)]) assert.equal(reopenedMulti.trackBlockedByKnownSignals({ artist: 'Different opaque', song: id, recordingId: id }), false);
const acorn = require(require.resolve('acorn', { paths: [require.resolve('terser')] }));
const functions = source => new Map(acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' }).body.filter(node => node.type === 'FunctionDeclaration').map(node => [node.id.name, source.slice(node.start, node.end)]));
let byteIdentity = null;
if (base) {
  const beforeFunctions = functions(base), afterFunctions = functions(candidate), changedFunctions = [];
  for (const [name, text] of beforeFunctions) if (text !== afterFunctions.get(name)) changedFunctions.push(name);
  assert.deepEqual(changedFunctions.sort(), ['anonymousExposureRecordingKeys', 'recordingIdentityKeys']);
  let reconstructed = candidate;
  for (const name of changedFunctions) reconstructed = reconstructed.replace(afterFunctions.get(name), beforeFunctions.get(name));
  const buildDeclaration = text => text.match(/const SONIC_APP_BUILD_ID\s*=\s*"[^"]+";/)?.[0];
  reconstructed = reconstructed.replace(afterFunctions.get('providerRecordingIdentityKey') + '\n\n', '').replace(buildDeclaration(candidate), buildDeclaration(base));
  assert.equal(reconstructed, base, 'Everything outside the two history functions, new key helper and build ID is byte-identical');
  byteIdentity = { changedExistingFunctions: changedFunctions, newFunction: 'providerRecordingIdentityKey', unchangedExistingFunctions: beforeFunctions.size - changedFunctions.length, otherBytesUnchangedExceptBuildId: true,
    explicitLibrarySourcePreviewRenderFunctionsUnchanged: [...beforeFunctions.keys()].filter(name => /library|replay|preview|render|metadata|source/i.test(name)).length };
}
const report = { sourceOnlyOfflineTest: true, serverAssetsModified: false, nonDefaultAppSource: candidatePath !== 'app.js', baselinePath: baselinePath || null, passed: true, testSourceHash, sourceHashes, method: 'Actual full delivery, real in-memory save/load/anonymous ledger, actual shipped style rows; only DOM updates/cache persistence suppressed. No browser, HTTP or playback.',
  byteIdentity,
  multiProviderReload: { declaredPortableOrStrongIds: 8, persistedIds: persistedMultiIds, topLevelAndOpaqueIdsRetained: true },
  results, negatives: ['different IDs', 'same numeric ID other provider', 'homonymous title without ID', 'distinct remix ID', 'top-level recordingId preserved', 'Spotify case', 'YouTube case and hyphen position', 'numeric legacy-key compatibility', 'all eight multi-provider/ISRC/MBID entries survive anonymous reload'],
  scope: 'Exact declared provider reuse suppression only; no independent identity/provider approval assertion, artist aliases or metadata/source/Library changes.' };
const reportPath = option('report');
if (reportPath) {
  const target = new URL(reportPath, root); await mkdir(path.dirname(fileURLToPath(target)), { recursive: true });
  await writeFile(target, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
console.log(`PASS exact-ID exposure history:${base ? '4 real before/after pairs' : '4 real guest/login cases'}, storage reload, unchanged Library/source, and opaque-ID namespace negatives. No playback claim.`);
