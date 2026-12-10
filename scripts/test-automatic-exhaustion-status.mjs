import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createAppRuntimeTestContext} from './app-runtime-test-harness.mjs';
const discovery = createRequire(import.meta.url)('../discovery-experience.js');
const sourcePath = process.argv.find(arg => arg.startsWith('--app-source='))?.slice('--app-source='.length);
const source = await readFile(sourcePath || new URL('../app.js', import.meta.url), 'utf8');
const payload = JSON.parse(await readFile(new URL('../data/automatic-style-previews/hardgroove_techno.json', import.meta.url), 'utf8'));
function element() {
  const classes = new Set(), attributes = new Map();
  return {dataset: {}, textContent: '', disabled: false, classList: {add: (...names) => names.forEach(name => classes.add(name)), remove: (...names) => names.forEach(name => classes.delete(name)), contains: name => classes.has(name), toggle(name, force) { if (force) classes.add(name); else classes.delete(name); }},
    setAttribute: (key, value) => attributes.set(key, String(value)), getAttribute: key => attributes.get(key) || null, removeAttribute: key => attributes.delete(key)};
}
function fixture(language = 'pt') {
  const c = createAppRuntimeTestContext(source), calls = {play: 0, pause: 0, load: 0}, frames = [];
  c.window.SonicDiscoveryExperience = discovery; c.window.location.protocol = 'http:';
  c.document.documentElement.dataset.webAudience = 'true'; c.currentLanguage = language;
  c.currentAuthUser = {mode: 'guest', username: 'Offline exhaustion status'};
  c.saveProgress = () => {}; c.saveDynamicCatalogCache = () => {}; c.showToast = () => {}; c.setActiveAppTab = () => {};
  c.trackRecommendationEvent = () => {}; c.trackBetaReactionMilestone = () => {};
  c.window.requestAnimationFrame = callback => { frames.push(callback); return frames.length; };
  c.window.setTimeout = () => 1; c.window.clearTimeout = () => {};
  c.catalog.length = 0; c.registerReviewedStyleCatalog(payload.style, payload);
  c.mergeExternalDatasetRows(payload.records.map(record => record.row), 'dataset_local_runtime_' + payload.style);
  const track = c.styleScopedEligibleTracks({style: payload.style, bpm: ''}).find(c.trackHasAutomaticDiscoveryPreview);
  assert.ok(track); c.currentRecommendation = track; c.markAutomaticDiscoveryPreview(track);
  c.lastPrefs = {style: track.style, bpm: '', context: '', energy: '', vocals: ''}; c.styleEl = {value: track.style};
  c.previewPlayBtn = element(); c.previewPanel = element(); c.previewStatus = element(); c.feedbackMessage = element();
  c.topSwipeCard = element(); c.primaryTrackCard = element(); c.artistVisualCard = element();
  const audio = element(); let declared = '', residual = '';
  Object.defineProperties(audio, {src: {get: () => declared, set(value) { declared = String(value); residual = declared; }}, currentSrc: {get: () => residual}});
  audio.getAttribute = key => key === 'src' ? declared || null : null;
  audio.removeAttribute = key => { if (key === 'src') declared = ''; };
  audio.pause = () => { calls.pause++; audio.paused = true; };
  audio.load = () => { calls.load++; };
  audio.play = () => { calls.play++; throw Error('Exhaustion must never replay audio'); };
  Object.assign(audio, {paused: false, currentTime: 3, readyState: 4, muted: false, volume: .8, error: null});
  c.trackPreview = audio;
  assert.equal(c.commitTrackPreviewSource(track, track.previewUrl, c.recommendationPreviewRenderToken), true);
  audio.paused = false;
  c.setActivePlayback({type: 'preview', trackKey: c.recommendationTrackKey(track), player: audio, state: 'playing'});
  c.setPreviewPrimaryPlaybackState('playing'); c.setTrackPreviewVisualState('playing');
  c.previewStatus.textContent = c.t('previewLoaded');
  c.markRecommendationPresented(track);
  c.registerTrackFeedback(track, true, {source: 'swipe_like', heard: true, deferEffects: true});
  c.firstRecommendationCompleted = true; c.recommendationBlockedByKnown = true;
  return {c, track, calls, audio};
}
function memory(c) {
  return JSON.stringify({artists: [...c.seenArtistsMemory], tracks: [...c.seenTrackKeysMemory], ids: [...c.seenRecordingIdsMemory], liked: c.likedTrackHistory, rejected: [...c.rejectedArtists], prefs: c.lastPrefs});
}
const cases = [];
for (const language of ['pt', 'en', 'es']) {
  const {c, calls, audio, track} = fixture(language);
  c.stopPlaybackForFeedbackTransition('swipe_like');
  assert.equal(c.activePlayback.type, 'none'); assert.equal(c.ownedTrackPreviewSource(track, audio), '');
  assert.equal(audio.currentSrc, track.previewUrl, 'Model Safari residual currentSrc after the real source reset');
  const beforeCalls = {...calls}, beforeMemory = memory(c), generation = c.playbackGeneration;
  c.presentRecommendationFailure({announce: false});
  assert.equal(c.previewStatus.textContent, c.recommendationRecoveryCopy().empty, 'Stopped/exhausted automatic audio must not still announce playing');
  assert.equal(c.previewPlayBtn.dataset.playbackState, 'ready'); assert.equal(c.previewPlayBtn.disabled, true);
  assert.equal(c.previewPlayBtn.classList.contains('hidden'), true); assert.equal(audio.classList.contains('hidden'), true);
  assert.equal(c.topSwipeCard.classList.contains('is-preview-playing'), false);
  assert.equal(c.ownedTrackPreviewSource(track, audio), ''); assert.equal(c.activePlayback.type, 'none');
  assert.deepEqual(calls, beforeCalls, 'Updating failure UI must not play, pause, reload or clear another source');
  assert.equal(c.playbackGeneration, generation); assert.equal(memory(c), beforeMemory, 'No exclusions, feedback or filters are cleared');
  cases.push({language, status: c.previewStatus.textContent, passed: true});
}
for (const mode of ['owned-playing', 'other-player', 'manual', 'native', 'stale-generation']) {
  const {c, calls, track} = fixture();
  if (mode !== 'owned-playing') c.stopPlaybackForFeedbackTransition('swipe_like');
  if (mode === 'other-player') c.setActivePlayback({type: 'dj', state: 'playing', player: {}});
  if (mode === 'manual') c.automaticDiscoveryPreviewTracks.delete(track);
  if (mode === 'native') c.document.documentElement.dataset.sonicNativeApp = 'true';
  const before = {text: c.previewStatus.textContent, state: c.previewPlayBtn.dataset.playbackState, disabled: c.previewPlayBtn.disabled, memory: memory(c), calls: {...calls}, generation: c.playbackGeneration};
  c.presentRecommendationFailure({announce: false, generation: mode === 'stale-generation' ? c.recommendationSessionGeneration - 1 : c.recommendationSessionGeneration});
  assert.equal(c.previewStatus.textContent, before.text, mode + ': do not replace the current transport status');
  assert.equal(c.previewPlayBtn.dataset.playbackState, before.state); assert.equal(c.previewPlayBtn.disabled, before.disabled);
  assert.equal(memory(c), before.memory); assert.deepEqual(calls, before.calls); assert.equal(c.playbackGeneration, before.generation);
}
console.log(JSON.stringify({passed: true, localizedStoppedAutomaticCases: cases, protectedCases: 5, scope: 'Offline real feedback stop/reset/owner and failure functions with deterministic DOM/audio boundaries; no media/network or new browser playback claim'}));
