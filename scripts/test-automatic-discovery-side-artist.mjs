import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';

const discovery = createRequire(import.meta.url)('../discovery-experience.js');
const sourcePath = process.argv.find(arg => arg.startsWith('--app-source='))?.slice('--app-source='.length);
const source = await readFile(sourcePath || new URL('../app.js', import.meta.url), 'utf8');
const payload = JSON.parse(await readFile(new URL('../data/automatic-style-previews/hardgroove_techno.json', import.meta.url), 'utf8'));
const coreRows = JSON.parse(await readFile(new URL('../data/runtime-catalog-v1/core.json', import.meta.url), 'utf8'));
const styleRows = JSON.parse(await readFile(new URL('../data/runtime-catalog-v1/styles/hardgroove_techno.json', import.meta.url), 'utf8'));
// Recreate the two-artist sequence that originally exposed the side-card bug.
const originalArtists = new Set(['Ben Sims', 'Mark Broom']);
const fixtureRecords = payload.records.filter(record => originalArtists.has(record.row.artist));
const fixtureIds = new Set(fixtureRecords.map(record => record.row.recording_id));
const fixturePayload = {...payload, records: fixtureRecords,
  recordingParticipants: payload.recordingParticipants.filter(credit => fixtureIds.has(credit.recordingId))};
const style = 'hardgroove_techno', prefs = {style, bpm: '', context: '', energy: '', vocals: ''};
function element() {
  const classes = new Set();
  return {textContent: '', classList: {add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value)}};
}
function fixture(includeRepaired = false) {
  const c = createAppRuntimeTestContext(source), timers = [], starts = [];
  c.window.SonicDiscoveryExperience = discovery;
  c.window.location.protocol = 'http:'; c.document.documentElement.dataset.webAudience = 'true';
  c.window.setTimeout = (callback, ms) => { timers.push({callback, ms}); return timers.length; };
  c.window.clearTimeout = () => {};
  c.fetch = async () => { throw Error('No network in side-artist regression'); };
  const storage = new Map();
  c.localStorage = {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key)};
  c.currentAuthUser = {mode: 'guest', username: 'Offline real side-artist regression'};
  c.saveDynamicCatalogCache = () => {};
  const inFixture = row => fixtureIds.has(row.recording_id) ||
    (row.source !== 'style_depth_reviewed_20261210' && !row.preview_url?.includes('audio-ssl.itunes.apple.com')) ||
    (includeRepaired && row.recording_id === 'apple_music:1654715853');
  c.mergeExternalDatasetRows(coreRows.filter(row => row.style !== style || inFixture(row)), 'dataset_local_runtime_core');
  c.registerReviewedStyleCatalog(style, fixturePayload);
  // Legacy rows may also have direct audio now. Keep the exhaustion case
  // limited to its two recordings, then exercise a repaired third card below.
  const inputs = styleRows.filter(inFixture);
  const merged = c.mergeExternalDatasetRows([...fixtureRecords.map(record => record.row), ...inputs], `dataset_local_runtime_${style}`);
  c.finalizeExternalDatasetRuntimeMerge(merged);
  c.discoveryCatalog = c.discoveryCatalog.filter(artist => artist.style === style && originalArtists.has(artist.name));
  assert.equal(c.discoveryCatalog.length, 2, 'Use the actual published Hardgroove secondary artists');
  c.styleEl = {value: style, options: [{value: style}]};
  for (const name of ['context', 'energy', 'bpm', 'vocals']) c[name + 'El'] = {value: ''};
  c.discoveryModeEl = {checked: true}; c.lastPrefs = {...prefs}; c.swipeUserAnchoredStyle = style;
  c.discoveryCard = element(); c.discoveryArtistName = element(); c.discoveryMeta = element(); c.discoveryBio = element();
  // Isolate DOM painting/media/telemetry boundaries. The real presenter, its
  // deferred side-card callback, artist picker, renderer, history and selectors run.
  for (const name of ['renderRecommendation', 'renderStyleInfoBubble', 'applyGenreVibeTheme', 'renderSwipeStyleRail', 'renderDiscoveryFilterSummary', 'renderRecommendationRecovery', 'scrollResultPanelIntoView', 'savePreferences', 'saveProgress', 'saveDynamicCatalogCache', 'scheduleSuggestionQueueRefresh', 'trackRecommendationEvent', 'trackBetaEventOnce', 'recordDailyMusicAction']) c[name] = () => {};
  c.renderPreview = track => { starts.push(track.catalogMetadata.recording_id); return Promise.resolve(true); };
  const direct = c.styleScopedEligibleTracks(prefs).filter(c.trackHasAutomaticDiscoveryPreview);
  assert.equal(direct.length, includeRepaired ? 3 : 2);
  for (const id of [...fixtureIds].filter(v => v.startsWith('apple_music:'))) assert.ok(direct.some(t => t.catalogMetadata.recording_id === id));
  return {c, timers, starts, direct};
}
{
  const {c, direct} = fixture(true);
  for (const name of originalArtists) c.registerDiscoveredArtist(name);
  const remaining = c.pickInstantPrimaryNextTrack(direct.find(t => t.artist === 'Ben Sims'), style);
  assert.equal(remaining?.artist, 'DJ Shufflemaster');
  assert.equal(remaining.catalogMetadata.recording_id, 'apple_music:1654715853');
  c.registerDiscoveredArtist(remaining.artist);
  assert.equal(c.pickInstantPrimaryNextTrack(remaining, style), null);
}
const results = [];
for (const firstArtist of ['Ben Sims', 'Mark Broom']) {
  for (const positive of [true, false]) {
    const {c, timers, starts, direct} = fixture();
    const first = direct.find(track => track.artist === firstArtist), other = direct.find(track => track !== first);
    assert.equal(c.presentInstantSwipeRecommendation({track: first, prefs}), true);
    assert.equal(c.automaticDiscoveryPreviewRequired(first), true);
    const deferred = timers.filter(timer => timer.ms === 0);
    assert.equal(deferred.length, 1, 'Run the actual deferred side-card callback');
    deferred[0].callback();
    assert.equal(c.currentDiscovery.name, other.artist);
    assert.equal(c.discoveryArtistName.textContent, other.artist, 'The secondary suggestion remains visible');
    assert.equal(c.artistSetHasTrackMatch(c.buildGlobalArtistExclusionSet(), other), false,
      'Rendering an incidental artist suggestion cannot consume the other unheard automatic recording');
    c.registerTrackFeedback(first, positive, {source: positive ? 'swipe_like' : 'swipe_pass', reason: 'taste_mismatch', heard: true, deferEffects: true});
    const selected = c.pickInstantSwipeTrack({sourceTrack: first, positive});
    assert.ok(selected, 'The real feedback selector must still find the unheard artist');
    assert.equal(selected.track, other); assert.equal(selected.prefs.style, style); assert.equal(selected.prefs.bpm, '');
    assert.equal(c.presentInstantSwipeRecommendation({track: selected.track, prefs: selected.prefs}), true);
    assert.equal(c.currentRecommendation.artist, other.artist);
    assert.deepEqual(starts, [first.catalogMetadata.recording_id, other.catalogMetadata.recording_id]);
    assert.equal(c.pickInstantPrimaryNextTrack(other, style), null, 'After both actual cards, exhaustion remains honest');
    assert.equal(c.pickInstantSwipeTrack({sourceTrack: other, positive: !positive}), null);
    results.push({firstArtist, reaction: positive ? 'like' : 'pass', secondaryArtist: other.artist, twoOwnRecordingsPresented: true, exhaustedWithoutReplay: true});
  }
}
for (const mode of ['manual', 'native']) {
  const {c, direct} = fixture(), first = direct[0];
  c.currentRecommendation = first;
  if (mode === 'native') {
    c.markAutomaticDiscoveryPreview(first);
    c.document.documentElement.dataset.sonicNativeApp = 'true';
  }
  c.renderDiscovery({name: 'Existing manual artist', style, bio: 'Explicit legacy fixture'});
  assert.equal(c.artistSetHasMatch(c.seenArtistsMemory, 'Existing manual artist'), true, `${mode}: preserve the existing artist-exposure behavior`);
}
{
  const {c, direct, timers} = fixture(), first = direct[0], other = direct[1];
  c.presentInstantSwipeRecommendation({track: first, prefs}); timers.find(timer => timer.ms === 0).callback();
  c.registerDiscoveredArtist(other.artist);
  assert.equal(c.artistSetHasTrackMatch(c.buildGlobalArtistExclusionSet(), other), true, 'An explicit artist action still records that identity');
  assert.equal(c.pickInstantPrimaryNextTrack(first, style), null, 'Do not clear a deliberately known artist to manufacture another track');
}
console.log(JSON.stringify({passed: true, feedbackCases: results, legacyAndExplicitActionCases: 3, scope: 'Offline paired real reviewed recordings and discovery artists with real scheduled presenter/side-render/history/selectors. DOM/media transport boundaries are fixtures; not a new audio or browser proof.'}));
