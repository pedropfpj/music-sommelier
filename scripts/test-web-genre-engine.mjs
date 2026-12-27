import assert from "node:assert/strict";
import { readFile, mkdir, writeFile, appendFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const partial = process.env.SONIC_GENRE_ENGINE_ALLOW_PARTIAL === "1";
const selectedStyles = process.argv.find(arg => arg.startsWith('--styles='))?.slice(9).split(',').filter(Boolean) || null;
const reportPath = process.argv.find(arg => arg.startsWith('--report='))?.slice(9) || null;
const digest = value => createHash('sha256').update(value).digest('hex');
if (reportPath) { await mkdir(path.dirname(reportPath), { recursive: true }); await writeFile(reportPath, '', { mode: 0o600, flag: 'wx' }); }
const record = async value => { if (reportPath) await appendFile(reportPath, JSON.stringify({ at: new Date().toISOString(), ...value }) + '\n'); };
const discovery = createRequire(import.meta.url)("../discovery-experience.js");
const clone = value => JSON.parse(JSON.stringify(value));
class Node {
  constructor(tag = "option") { this.tag = tag; this.children = []; this.dataset = {}; this.value = ""; }
  append(...nodes) { for (const node of nodes) { if (node.parentElement) node.parentElement.children = node.parentElement.children.filter(item => item !== node); node.parentElement = this; this.children.push(node); } }
  insertBefore(node, reference) { this.append(node); const index = this.children.indexOf(reference); if (index >= 0) { this.children.pop(); this.children.splice(index, 0, node); } }
  get options() { return this.children.flatMap(node => node.tag === "option" ? [node] : node.options); }
  querySelector(selector) { return this.children.find(node => selector === "[data-web-genre-group]" ? node.dataset.webGenreGroup : selector === "[data-web-rock-wave]" ? node.dataset.webRockWave : selector === "optgroup" && node.tag === "optgroup") || null; }
}
function context() {
  const c = createAppRuntimeTestContext();
  c.window.location.protocol = "http:";
  Object.assign(c.window, { setTimeout, clearTimeout });
  c.window.SonicDiscoveryExperience = discovery;
  c.document.documentElement.dataset.webAudience = "true";
  c.document.createElement = tag => new Node(tag);
  c.styleEl = new Node("select");
  for (const id of Object.keys(c.STYLE_BPM_RULES)) { const option = new Node(); option.value = id; c.styleEl.append(option); }
  c.configureWebRockWaveDiscovery();
  const before = c.styleEl.options.length;
  assert.equal([...c.WEB_GENRE_STYLES.keys()].some(id => c.STYLE_BPM_RULES[id]), false, "New canonical IDs must not collide with electronic styles");
  c.configureWebGenreDiscovery();
  assert.equal(c.styleEl.options.length, before + c.WEB_GENRE_STYLES.size);
  c.configureWebGenreDiscovery();
  assert.equal(c.styleEl.options.length, before + c.WEB_GENRE_STYLES.size, "Registration is idempotent");
  c.saveProgress = () => {};
  c.saveDynamicCatalogCache = () => {};
  return c;
}
const initial = context();
assert.equal(initial.WEB_GENRE_STYLES.size, 49);
assert.equal(initial.WEB_GENRE_GROUPS.length, 10);
for (const style of initial.WEB_GENRE_STYLES.values()) {
  assert.equal(initial.musicUniverseOfStyle(style.id), style.universe);
  assert.equal(initial.familyOf(style.id), style.family);
  assert.equal(initial.REVIEWED_STYLE_CATALOG_PATHS[style.id], style.catalogPath);
  assert.equal(initial.webRockWaveSelectionLacksBpm(style.id), true);
  for (const alias of style.aliases) assert.equal(initial.normalizeDatasetStyle(alias), style.id, `Alias ${alias}`);
}
assert.equal(initial.normalizeDatasetStyle("trap"), "trap");
const sceneFilters = ["indie_brasileiro", "rock_brasileiro", "indie_folk", "lofi_beats"];
for (const [query, style] of [["independente", "indie_brasileiro"], ["rock nacional", "rock_brasileiro"], ["folk indie", "indie_folk"], ["lofi", "lofi_beats"],
  ["pop coreano", "kpop"], ["indiepop", "indie_pop"], ["bachata", "bachata"], ["cumbia", "cumbia"],
  ["ama piano", "amapiano"], ["blackmetal", "black_metal"], ["deathmetal", "death_metal"]]) {
  assert.equal(initial.matchSwipeStyles(initial.getAllSelectableStyles(), query)[0], style, query);
  assert.ok(initial.similarFallbackStylesFor(style).length >= 2, style + ": continuation requires neighbors");
}
assert.deepEqual(new Set(initial.matchSwipeStyles(sceneFilters, "indie")), new Set(["indie_brasileiro", "indie_folk"]));
const trapFilters = ["trap", "edm_trap", "trap_brasileiro", "trap_rap"];
for (const [query, expected] of [["trap nacional", "trap_brasileiro"], ["trap br", "trap_brasileiro"], ["trap gringo", "trap_rap"], ["trap americano", "trap_rap"]]) {
  assert.deepEqual([...initial.matchSwipeStyles(trapFilters, query)], [expected], query + ": show only the requested rap scene");
}
assert.deepEqual(new Set(initial.matchSwipeStyles(trapFilters, "trap")), new Set(trapFilters), "Both rap scenes and both electronic filters remain discoverable");
assert.equal(initial.normalizeDatasetStyle("brazilian_funk"), "brazilian_funk");
assert.equal(initial.normalizeDatasetStyle("dub_techno"), "dub_techno");
for (const language of ["pt", "en", "es"]) {
  initial.currentLanguage = language;
  assert.match(initial.t("welcomeDesc"), /hip-hop/i);
  assert.match(initial.documentLanguageMetadataCopy().description, /reggae/i);
}

const payloads = new Map(), skipped = [], dataHashes = {};
assert.ok(!selectedStyles || selectedStyles.every(style => initial.WEB_GENRE_STYLES.has(style)), 'Diagnostic styles must exist');
for (const genre of initial.WEB_GENRE_STYLES.values()) {
  if (selectedStyles && !selectedStyles.includes(genre.id)) continue;
  try { const bytes = await readFile(new URL(`../${genre.catalogPath}`, import.meta.url)); dataHashes[genre.catalogPath] = digest(bytes); payloads.set(genre.id, JSON.parse(bytes)); }
  catch (error) { if (partial && error.code === "ENOENT") skipped.push(genre.id); else throw error; }
}
assert.ok(payloads.size, "The engine test needs real shipped recording proofs");
const hardRockPayload = JSON.parse(await readFile(new URL("../data/hard-rock-web-reviewed-recordings.json", import.meta.url), "utf8"));
const appHash = digest(await readFile(new URL('../app.js', import.meta.url)));
await record({ type: 'started', targetStyles: payloads.size, selectedStyles, appBuild: initial.SONIC_APP_BUILD_ID, appHash, dataHashes });
function load(c, style) {
  const payload = style === "hard_rock" ? hardRockPayload : payloads.get(style);
  const rows = c.registerReviewedStyleCatalog(style, clone(payload));
  c.mergeExternalDatasetRows(rows, `dataset_local_runtime_${style}`);
  c.externalDatasetImportedStyles.add(style);
  return c.catalogTracksForStyle(style).filter(track => c.reviewedCatalogRecording(track));
}
// Each web catalog is authoritative. A cold request validates its evidence,
// and a warm request reuses it without also fetching a duplicate shard.
{
  const c = context();
  c.AbortController = AbortController;
  c.window.SonicCatalogRuntime = { loadCore: assert.fail, loadStyle: assert.fail };
  let requests = 0;
  for (const [style, payload] of payloads) {
    c.fetch = async input => {
      requests++;
      assert.equal(input, c.WEB_GENRE_STYLES.get(style).catalogPath + '?v=' + c.SONIC_APP_BUILD_ID);
      return { ok: true, json: () => clone(payload) };
    };
    const rows = await c.loadExternalDatasetRuntimeRows(style);
    assert.equal(rows.length, payload.records.length);
    assert.equal(await c.loadExternalDatasetRuntimeRows(style), rows);
  }
  assert.equal(requests, payloads.size);
}
const sequences = [];
for (const [style, payload] of payloads) {
  const c = context();
  const tracks = load(c, style);
  assert.ok(payload.records.length >= 48, `${style}: depth release needs at least 48 independently reviewed recordings`);
  assert.equal(tracks.length, payload.records.length, `${style}: every reviewed recording must hydrate`);
  const availableArtists = new Set(tracks.map(track => c.artistMatchKey(track.artist))).size;
  assert.ok(availableArtists >= 24, `${style}: depth release needs at least 24 artist identities`);
  assert.equal(c.reviewedStyleAllowsTrackDepth(style), true);
  const { row, proof } = payload.records[0];
  assert.equal(c.reviewedCatalogRowMatches(row, proof), true);
  assert.equal(row.source_tags.includes("audio_browser_verified"), false, "Provider proof must not claim a browser playback test");
  for (const [field, value] of [["artist", "Other Artist"], ["song", "Other Recording"], ["recording_id", "apple_music:1"], ["preview_url", "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview/other.m4a"], ["universe", "electronic"], ["source", "untrusted"]]) {
    assert.equal(c.reviewedCatalogRowMatches({ ...row, [field]: value }, proof), false, `${style}: tampered ${field}`);
  }
  for (const tag of c.WEB_GENRE_STYLES.get(style).requiredTags) {
    assert.equal(c.reviewedCatalogRowMatches({ ...row, source_tags: row.source_tags.split(";").filter(item => item !== tag).join(";") }, proof), false, `${style}: missing ${tag}`);
  }
  const track = tracks[0];
  assert.equal(c.isTrackEligibleForRecommendation(track), true);
  assert.equal(track.bpmExact, undefined);
  assert.equal(track.bpm, "");
  assert.equal(track.energy, "unknown");
  assert.equal(c.trackMatchesBpmPreference(track, "90-110"), false);
  assert.equal(c.reviewedStylePlaybackCandidates({ style, bpm: "90-110" }).length, 0);
  const copy = clone(track);
  assert.ok(c.reviewedCatalogRecording(copy), "Bound metadata survives serialization");
  delete copy.catalogMetadata.source;
  assert.equal(c.reviewedCatalogRecording(copy), null, "A cache entry cannot lose the reviewed source binding");
  const liked = c.likedTrackHistoryEntry(track);
  const fresh = context(); load(fresh, style);
  const replay = fresh.findCatalogReplayTrack(clone(liked));
  assert.ok(replay && fresh.reviewedCatalogRecording(replay), "A cold saved recording resolves through fresh proof");
  assert.equal(fresh.catalogTrackRecordingIds(replay).includes(liked.recordingId), true, JSON.stringify({ style, liked, replayIds: fresh.catalogTrackRecordingIds(replay) }));
  for (const apply of [
    () => { c.window.Capacitor = { isNativePlatform: () => true }; },
    () => { c.window.SONIC_SEARCH_APP_STORE_MODE = true; },
    () => { c.window.SONIC_SEARCH_SIMULATION = true; },
    () => { c.window.location.search = "?iosApp=1"; }
  ]) {
    apply(); assert.equal(c.isTrackEligibleForRecommendation(track), false);
    c.window.Capacitor = undefined; c.window.SONIC_SEARCH_APP_STORE_MODE = false;
    c.window.SONIC_SEARCH_SIMULATION = false; c.window.location.search = "";
  }
  const prefs = { style, context: "", energy: "", bpm: "", vocals: "" };
  const ids = new Set(), titles = new Set(), trackKeys = new Set(), artists = new Set();
  let firstArtistReappearance = null;
  const count = Math.min(60, tracks.length);
  const deliver = next => {
    const id = c.reviewedCatalogRecording(next).recordingId, title = c.normalize(next.song);
    assert.equal(ids.has(id), false, `${style}: repeated recording`);
    const trackKey = c.recommendationTrackKey(next);
    assert.equal(trackKeys.has(trackKey), false, `${style}: repeated artist/title recording`);
    const artist = c.artistMatchKey(next.artist);
    const blockedArtists = c.buildGlobalArtistExclusionSet([c.currentRecommendation?.artist || '']);
    const sourceKeys = c.reviewedCatalogArtistKeys(c.currentRecommendation);
    const fresh = tracks.filter(candidate => !ids.has(c.reviewedCatalogRecording(candidate).recordingId) &&
      !c.trackBlockedByKnownSignals(candidate) && ![...c.reviewedCatalogArtistKeys(candidate)].some(key => blockedArtists.has(key) || sourceKeys.has(key)));
    if (artists.has(artist)) {
      assert.equal(fresh.length, 0, `${style}: ${next.artist} reappeared while ${fresh.length} unheard recordings from fresh artists remained`);
      if (firstArtistReappearance === null) firstArtistReappearance = { delivery: ids.size, distinctArtistCredits: artists.size, freshRecordingsRemaining: fresh.length };
    }
    assert.notEqual(artist, c.artistMatchKey(c.currentRecommendation?.artist || ''), `${style}: consecutive artist repetition`);
    assert.equal(next.style, style, `${style}: depth cannot leave the requested style`);
    ids.add(id); titles.add(title); trackKeys.add(trackKey); artists.add(c.artistMatchKey(next.artist));
    c.currentRecommendation = next; c.markRecommendationPresented(next);
  };
  for (let index = 0; index < count; index += 1) {
    const next = c.pickReviewedStyleRecommendation(prefs, { sourceTrack: c.currentRecommendation });
    assert.ok(next, `${style}: exhausted after ${index} of the required ${count} unheard recordings`);
    deliver(next);
  }
  assert.ok(artists.size >= 24, `${style}: insufficient artist diversity across the long sequence`);
  if (availableArtists >= 40) assert.ok(artists.size >= 40, `${style}: a 40+ artist pool must deliver at least 40 fresh artists before depth`);
  const breadthSequenceArtists = artists.size;
  const longSequenceCount = ids.size;
  // Continue to actual exhaustion, then verify every ordinary selector stays
  // locked rather than recycling a known recording or changing the filter.
  for (let remaining = 0; remaining <= tracks.length; remaining += 1) {
    const next = c.pickReviewedStyleRecommendation(prefs, { sourceTrack: c.currentRecommendation });
    if (!next) break;
    deliver(next);
    assert.ok(ids.size <= tracks.length, `${style}: depth cannot invent recordings`);
  }
  const held = c.currentRecommendation;
  assert.equal(c.pickReviewedStyleRecommendation(prefs, { sourceTrack: held }), null, `${style}: explicit reviewed exhaustion`);
  assert.equal(c.pickRecommendation(prefs, new Set()), null, `${style}: ordinary recommendation respects exhaustion`);
  assert.equal(c.pickInstantPrimaryNextTrack(held, style, { allowSeenTrack: true }), null, `${style}: next cannot recycle at exhaustion`);
  assert.equal(await c.generateRecommendationFromPrefs(prefs), false, `${style}: generation reports explicit exhaustion`);
  assert.equal(c.recommendationBlockedByKnown, true);
  assert.equal(c.currentRecommendation, held, `${style}: exhaustion preserves the current card`);
  assert.equal(await c.generateRecommendationFromPrefs({ ...prefs, bpm: '90-110' }), false);
  assert.equal(c.recommendationBlockedByKnown, false, `${style}: an unsupported BPM range is not history exhaustion`);
  assert.equal(c.currentRecommendation, held, `${style}: strict BPM cannot fall back to another recording`);
  const depth = new Map();
  for (const track of tracks) { const artist = c.artistMatchKey(track.artist); depth.set(artist, (depth.get(artist) || 0) + 1); }
  sequences.push({ style, recordings: longSequenceCount, artists: artists.size, available: tracks.length, exhaustedAfter: ids.size, availableArtists,
    breadthSequenceArtists, firstArtistReappearance, artistReappearanceRecordings: ids.size - artists.size,
    distinctTitles: titles.size, sharedTitleDistinctRecordings: ids.size - titles.size,
    artistsWithTwoOrMoreRecordings: [...depth.values()].filter(count => count >= 2).length, artistsWithThreeOrMoreRecordings: [...depth.values()].filter(count => count >= 3).length });
  for (const exclusion of ['known-artist', 'disliked-recording']) {
    const hard = context(), hardTracks = load(hard, style), target = hardTracks[0];
    // A lead artist may have a featured guest who has a solo track here.
    // Register every credit this fixture reserves for the explicit block.
    const targetKeys = hard.reviewedCatalogArtistKeys(target);
    if (exclusion === 'known-artist') {
      for (const key of targetKeys) hard.knownArtistsMemory.add(key);
    } else hard.dislikedTrackHistory = [hard.likedTrackHistoryEntry(target)];
    for (const candidate of hardTracks) {
      const isTarget = exclusion === 'known-artist' ? [...hard.reviewedCatalogArtistKeys(candidate)].some(key => targetKeys.has(key)) : hard.recommendationTrackKey(candidate) === hard.recommendationTrackKey(target);
      if (!isTarget) { hard.markRecommendationPresented(candidate); hard.currentRecommendation = candidate; }
    }
    assert.equal(hard.pickReviewedStyleRecommendation(prefs, { sourceTrack: hard.currentRecommendation }), null, `${style}: track depth cannot relax ${exclusion}`);
  }
  await record({ type: 'style_passed', completedStyles: sequences.length, targetStyles: payloads.size, ...sequences.at(-1), strictBpm: true, nativeClosed: true, hardKnownArtist: true, hardDislikedRecording: true });
  if (reportPath) console.log(`PASS ${sequences.length}/${payloads.size} ${style}: ${longSequenceCount} long-sequence / ${ids.size} exhausted, ${breadthSequenceArtists} artist credits in breadth, ${ids.size - artists.size} depth reappearances; hard-known/dislike, BPM and native closed`);
}

// Real memberships must survive loading other genres first. The global pool
// still owns one row per title; only independently bound memberships join a
// style's selector and exact replay candidates.
const sharedMemberships = [
  { styles: ["hip_hop", "rnb"], id: "apple_music:281701718" },
  { styles: ["soul", "funk_soul"], id: "apple_music:1440808985" },
  { styles: ["soul", "funk_soul"], id: "apple_music:1444101111" },
  { styles: ["hard_rock", "metal"], id: "apple_music:1862662882" },
  { styles: ["hard_rock", "metal"], id: "apple_music:1440922031" }
].filter(test => test.styles.every(style => style === "hard_rock" || payloads.has(style)));
for (const test of sharedMemberships) {
  for (const [savedStyle, preloadStyle] of [test.styles, [...test.styles].reverse()]) {
    const original = context();
    const savedTrack = load(original, savedStyle).find(track => original.catalogTrackRecordingIds(track).includes(test.id));
    assert.ok(savedTrack, `${savedStyle}: real shared recording ${test.id}`);
    const saved = clone(original.likedTrackHistoryEntry(savedTrack));
    const fresh = context();
    load(fresh, preloadStyle); load(fresh, savedStyle);
    for (const style of test.styles) {
      const expected = (style === "hard_rock" ? hardRockPayload : payloads.get(style)).records.length;
      const tracks = fresh.catalogTracksForStyle(style).filter(track => fresh.isTrackEligibleForRecommendation(track));
      assert.equal(tracks.length, expected, `${preloadStyle} → ${savedStyle}: retain all ${style} memberships`);
      const member = tracks.find(track => fresh.catalogTrackRecordingIds(track).includes(test.id));
      assert.ok(member && fresh.reviewedCatalogRecording(member), `${style}: independent proof`);
    }
    const replay = fresh.findCatalogReplayTrack(saved);
    assert.ok(replay, `${preloadStyle} → ${savedStyle}: saved replay ${test.id}`);
    assert.equal(replay.style, savedStyle);
    assert.equal(replay.source, savedTrack.source);
    assert.deepEqual(clone(replay.catalogMetadata), clone(savedTrack.catalogMetadata), "Retain the incoming style's original bound metadata");
    const prepared = fresh.prepareCatalogReplayTrack(replay, saved.recordingId);
    assert.equal(prepared.style, savedStyle);
    assert.equal(prepared.previewUrl, savedTrack.previewUrl);
    assert.equal(fresh.reviewedCatalogRecording(prepared).recordingId, test.id);
    assert.equal(fresh.catalog.filter(track => fresh.recommendationTrackKey(track) === saved.key).length, 1, "Cross-style membership must not duplicate the global title pool");
    const other = fresh.catalogTracksForStyle(preloadStyle).find(track => fresh.catalogTrackRecordingIds(track).includes(test.id));
    assert.equal(fresh.reviewedCatalogRecording({ ...replay, catalogMetadata: other.catalogMetadata }), null, "Another membership cannot supply this style's proof");
    fresh.markRecommendationPresented(other);
    assert.equal(fresh.trackBlockedByKnownSignals(replay), true, "Switching membership cannot repeat the recording");
  }
}
const combined = context();
for (const style of [...payloads.keys(), "hard_rock"]) load(combined, style);
for (const style of [...payloads.keys(), "hard_rock"]) {
  const expected = (style === "hard_rock" ? hardRockPayload : payloads.get(style)).records.length;
  const tracks = combined.catalogTracksForStyle(style);
  assert.equal(tracks.length, expected, `${style}: complete pool after all selected catalogs load`);
  assert.equal(tracks.filter(track => combined.isTrackEligibleForRecommendation(track) && combined.reviewedCatalogRecording(track)).length, expected);
}

if (["reggae", "roots_reggae", "dub"].every(style => payloads.has(style))) {
  const c = context();
  for (const style of ["reggae", "roots_reggae", "dub"]) load(c, style);
  const ids = new Set(), keys = new Set();
  for (const style of ["reggae", "roots_reggae", "reggae", "dub", "roots_reggae", "reggae", "dub", "roots_reggae", "reggae", "dub", "roots_reggae", "reggae"]) {
    const next = c.pickReviewedStyleRecommendation({ style }, { sourceTrack: c.currentRecommendation });
    assert.ok(next, `Alternating styles exhausted ${style}`);
    const id = c.reviewedCatalogRecording(next).recordingId, key = c.recommendationTrackKey(next);
    assert.equal(ids.has(id), false, "Switching styles cannot repeat a recording");
    assert.equal(keys.has(key), false, "Switching styles cannot repeat an artist/title recording");
    ids.add(id); keys.add(key); c.currentRecommendation = next; c.markRecommendationPresented(next);
  }
  // Structural history fixture: the same exact provider recording may be
  // presented under a different credit in a second valid style membership.
  const original = load(context(), "reggae")[0];
  const history = context(); load(history, "reggae");
  history.markRecommendationPresented(original);
  const saved = history.likedTrackHistoryEntry(original);
  const credited = { ...clone(saved), artist: `${saved.artist} feat. Fixture Guest`, song: `${saved.song} (alternate credit)`, style: "roots_reggae" };
  assert.equal(history.trackBlockedByKnownSignals(credited), true, "A provider recording cannot become new by changing credit, title or style");
  const reopened = context();
  reopened.seenRecordingIdsMemory = new Set(clone([...history.seenRecordingIdsMemory]));
  assert.equal(reopened.trackBlockedByKnownSignals(credited), true, "Provider recording history survives a serialized account restore");
  assert.equal(reopened.trackBlockedByKnownSignals({ ...credited, recordingId: "apple_music:1" }), false, "A different provider recording remains independent");
}
assert.equal(digest(await readFile(new URL('../app.js', import.meta.url))), appHash, 'App source must remain unchanged throughout engine acceptance');
for (const [file, hash] of Object.entries(dataHashes)) assert.equal(digest(await readFile(new URL('../' + file, import.meta.url))), hash, 'Reviewed source must remain unchanged: ' + file);
const summary = { passed: true, complete: skipped.length === 0 && payloads.size === initial.WEB_GENRE_STYLES.size, selectedStyles, sequences, sharedMembershipReplayCases: sharedMemberships.length * 2, combinedCatalogs: payloads.size + 1,
  totalLongSequenceDeliveries: sequences.reduce((total, row) => total + row.recordings, 0), totalExhaustionDeliveries: sequences.reduce((total, row) => total + row.exhaustedAfter, 0), appHash, dataHashes, skipped,
  evidence: "Real reviewed catalogs and actual selector/history/replay helpers; no network or audio playback" };
await record({ type: 'completed', ...summary });
console.log(JSON.stringify(summary));
