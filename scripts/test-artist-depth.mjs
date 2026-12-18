// Offline regression for the web player. Run with --all to replay every style.
// It exercises the normal filter, prepared deck, feedback handlers and history.
// Playback is stubbed here. The release checks below verify the saved audio receipts.
import assert from 'node:assert/strict';
import { assertStyleCatalogContract } from './style-catalog-contract.mjs';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
import { AUTOMATIC_REVIEWED_STYLE_SOURCES, WEB_GENRE_SOURCES } from './catalog-runtime-sources.mjs';

const root = new URL('../', import.meta.url);
const read = async name => JSON.parse(await readFile(new URL(name, root), 'utf8'));
const source = await readFile(new URL(process.env.SONIC_VARIETY_SOURCE || 'app.js', root), 'utf8');
const discovery = createRequire(import.meta.url)('../discovery-experience.js');
const manifest = await read('data/runtime-catalog-v1/manifest.json');
const styles = Object.keys(manifest.styles).sort();
assertStyleCatalogContract(styles);

function unique(seen, values, description) {
  assert.ok(values.length, 'Missing identity: ' + description);
  for (const key of new Set(values)) {
    assert.ok(key && !seen.has(key), description + ' repeated: ' + key);
    seen.add(key);
  }
}

async function verifyReceipts() {
  const app = createAppRuntimeTestContext(source);
  const ids = new Set(), urls = new Set(), audio = new Set();
  const packs = [...AUTOMATIC_REVIEWED_STYLE_SOURCES, ...WEB_GENRE_SOURCES, ['data/batida-reviewed-recordings.json', 'batida'],
    ['data/french-house-reviewed-recordings.json', 'french_house'],
    ['data/bleep-techno-reviewed-recordings.json', 'bleep_techno']];
  let legacy = 0;
  const recovered = new Set(), editions = new Set(), incoming = new Set();
  const added = new Set(), addedArtists = new Set(), addedStyles = new Set();
  for (const [file, style] of packs) {
    const pack = await read(file);
    let shard;
    for (const {row, proof} of pack.records) {
      const existingTitle = proof.requiredTags?.includes('catalog_single_review_20261217');
      const alternate = proof.requiredTags?.includes('catalog_edition_recovery_46');
      const newTitle = proof.requiredTags?.includes('automatic_variety_20261218') ||
        proof.requiredTags?.includes('automatic_variety_20261218b') ||
        proof.requiredTags?.includes('automatic_variety_20261218c');
      if (!existingTitle && !alternate && !newTitle && !proof.requiredTags?.includes('automatic_variety_20261217')) continue;
      assert.equal(row.style, style);
      assert.ok(app.reviewedCatalogRowMatches(row, proof), row.recording_id);
      assert.equal(new URL(proof.evidenceUrl).protocol, 'https:');
      const { browserPlayback: playback, previewCheck: check, coverCheck: cover } = proof;
      assert.ok(playback.sourceBound && playback.muted && playback.extraPlayCalls === 0);
      assert.equal(playback.engine, 'WebKit');
      assert.equal(playback.recordingId, row.recording_id);
      assert.equal(playback.previewUrl, row.preview_url);
      assert.ok(playback.minimumObservedSeconds >= 3);
      assert.equal(check.httpStatus, 200);
      assert.equal(check.finalUrl, row.preview_url);
      assert.ok(check.decode.succeeded && check.decode.pcmBytes > 0);
      assert.ok(cover.httpStatus === 200 && cover.width >= 300 && cover.height >= 300);
      assert.match(cover.sha256, /^[a-f0-9]{64}$/);
      assert.match(check.sha256, /^[a-f0-9]{64}$/);
      if (newTitle) {
        unique(incoming, [row.recording_id], 'Discovery recording');
        assert.match(playback.receiptSha256, /^[a-f0-9]{64}$/);
        assert.match(proof.metadataSha256, /^[a-f0-9]{64}$/);
        assert.equal(new URL(row.source_url).searchParams.get('i'), proof.appleTrackId);
        assert.equal(new URL(row.source_url).pathname.split('/').pop(), proof.appleCollectionId);
        // Three styles have a web-only supplement that loads beside the runtime shard.
        shard ??= AUTOMATIC_REVIEWED_STYLE_SOURCES.has(file) || WEB_GENRE_SOURCES.has(file)
          ? await read('data/runtime-catalog-v1/' + manifest.styles[style])
          : app.registerReviewedStyleCatalog(style, pack);
        assert.ok(shard.some(r => r.recording_id === row.recording_id && r.preview_url === row.preview_url));
        if (proof.evidenceKind === 'same_artist_release') {
          const anchor = shard.find(r => r.recording_id === proof.anchorRecordingId);
          const link = new URL(proof.evidenceUrl);
          assert.ok(anchor && anchor.recording_id !== row.recording_id, proof.anchorRecordingId);
          assert.equal(anchor.recording_id, 'apple_music:' + link.searchParams.get('i'));
          assert.equal(link.pathname.split('/').pop(), proof.appleCollectionId);
          const norm = a => a.normalize('NFKD').toLowerCase().replace(/&/g, 'and').replace(/ø/g, 'o').replace(/[^a-z0-9]/g, '');
          assert.equal(norm(anchor.artist), norm(row.artist));
          assert.equal(proof.anchorTrackName, anchor.song);
        } else if (proof.playlist) {
          assert.equal(new URL(proof.playlist.url).pathname.split('/').pop(), proof.appleTrackId);
          assert.match(proof.playlist.sha256, /^[a-f0-9]{64}$/);
          assert.ok(proof.playlist.position > 0);
        }
      } else if (existingTitle || alternate) {
        // These are original titles with an Apple URL that was previously
        // filtered out. They must remain bound to the original catalog row.
        const rows = await read('data/runtime-catalog-v1/' + manifest.styles[style]);
        const original = rows.find(item => item.source === proof.priorStyleSource &&
          item.artist === row.artist && item.song === row.song);
        assert.ok(original, row.recording_id);
        assert.equal(proof.evidenceKind, 'existing_curated_style_recording');
        assert.equal(createHash('sha256').update(JSON.stringify(original)).digest('hex'), proof.priorRowSha256);
        if (alternate) {
          const norm = value => value.toLowerCase().normalize('NFKD')
            .replaceAll('&', 'and').replaceAll('ø', 'o').replaceAll('ł', 'l').replace(/[^a-z0-9]/g, '');
          assert.equal(row.recording_id, 'apple_music:' + proof.appleTrackId);
          assert.equal(new URL(row.source_url).hostname, 'music.apple.com');
          assert.equal(new URL(row.source_url).searchParams.get('i'), proof.appleTrackId);
          assert.equal(row.artist_genre, original.artist_genre);
          assert.equal(proof.priorStyleTags, original.source_tags || '');
          assert.equal(norm(proof.appleArtistName), norm(row.artist));
          assert.equal(norm(proof.appleTrackName), norm(row.song));
          assert.equal(+row.duration_sec, Math.round(proof.appleDurationMillis / 1000));
          if (original.duration_sec) {
            assert.ok(Math.abs(proof.appleDurationMillis - original.duration_sec * 1000) <= 2100);
          }
          assert.match(proof.metadataSha256, /^[a-f0-9]{64}$/);
          assert.match(playback.receiptSha256, /^[a-f0-9]{64}$/);
          unique(editions, [row.recording_id], 'Recovered edition');
        } else {
          assert.ok(original.source_tags.split(';').includes('curated_artist'));
          assert.ok(original.source_tags.split(';').includes(style));
          assert.equal(original.source_url, row.source_url);
          assert.equal(original.preview_url, row.preview_url);
          assert.equal(original.duration_sec, row.duration_sec);
          assert.match(playback.receiptSha256, /^[a-f0-9]{64}$/);
          unique(recovered, [row.recording_id], 'Recovered recording');
        }
      } else {
        unique(added, [row.recording_id], 'New recording');
        addedArtists.add(proof.appleArtistId);
        addedStyles.add(style);
      }
      unique(urls, [row.preview_url], 'New preview URL');
      unique(audio, [check.sha256], 'New audio');
    }
    if (!pack.varietyCheck) continue;
    const artists = new Set();
    for (const id of pack.varietyCheck.addedIds) {
      const { row, proof } = pack.records.find(item => item.row.recording_id === id);
      assert.equal(style, row.style);
      assert.ok(app.reviewedCatalogRowMatches(row, proof), id);
      assert.ok(proof.requiredTags.includes('automatic_variety_20261214'));
      assert.equal(new URL(proof.evidenceUrl).protocol, 'https:');
      const check = proof.previewCheck, played = proof.browserPlayback;
      assert.equal(check.httpStatus, 200);
      assert.ok(check.decode.succeeded && check.decode.pcmBytes > 0);
      assert.equal(check.finalUrl, row.preview_url);
      assert.match(check.sha256, /^[a-f0-9]{64}$/);
      assert.equal(played.sourceBound, true);
      assert.equal(played.muted, false);
      assert.equal(played.extraPlayCalls, 0);
      assert.ok(played.minimumObservedSeconds >= 3);
      assert.equal(played.previewUrl, row.preview_url);
      assert.equal(played.recordingId, id);
      assert.match(played.receiptSha256, /^[a-f0-9]{64}$/);
      unique(ids, [id], 'Recording ID');
      unique(artists, [proof.appleArtistId], style + ' Apple artist');
      unique(urls, [row.preview_url], 'URL');
      unique(audio, [check.sha256], 'Audio');
      if (!row.preview_url.includes('/itunes-assets/Music')) continue;
      legacy++;
      assert.equal(app.reviewedLegacyApplePreviewMatches(proof, row.preview_url), true);
      const badHash = { ...proof, previewCheck: { ...check, sha256: '0'.repeat(64) } };
      assert.equal(app.reviewedLegacyApplePreviewMatches(badHash, row.preview_url), false);
      const other = row.preview_url.replace(/[^/]+\.m4a$/, 'unapproved.m4a');
      const badUrl = { ...proof, previewUrl: other, previewCheck: { ...check, finalUrl: other },
        browserPlayback: { ...played, previewUrl: other } };
      assert.equal(app.reviewedLegacyApplePreviewMatches(badUrl, other), false);
    }
  }
  assert.equal(incoming.size, 1348 + 3599 + 785);
  for (const id of incoming) assert.ok(!ids.has(id) && !added.has(id) && !editions.has(id) && !recovered.has(id), id);
  assert.equal(legacy, 27);
  assert.equal(ids.size, 890);
  assert.equal(editions.size, 62);
  for (const id of editions) assert.ok(!ids.has(id) && !added.has(id) && !recovered.has(id), 'Reused recording ' + id);
  assert.equal(recovered.size, 41);
  for (const id of recovered) assert.ok(!ids.has(id) && !added.has(id), 'Reused recording ' + id);
  assert.equal(added.size, 403);
  assert.equal(addedArtists.size, 401);
  assert.equal(addedStyles.size, 89);
  for (const id of added) assert.ok(!ids.has(id), 'Reused recording ' + id);
  for (const [style, a, b] of [['shangaan_electro', 'Zinja Hlungwani', 'Nozinja'], ['freeform', 'AtWork', 'At Work']]) {
    const left = app.reviewedCatalogArtistKeys({ style, artist: a });
    const right = app.reviewedCatalogArtistKeys({ style, artist: b });
    assert.ok([...left].some(key => right.has(key)), 'Unlinked credits: ' + a);
  }
  console.log('Audio receipts verified:', ids.size, 'including pinned legacy assets:', legacy);
}

async function replay(style) {
  const app = createAppRuntimeTestContext(source);
  app.window.SonicDiscoveryExperience = discovery;
  let seed = createHash('sha256').update(style).digest().readUInt32BE();
  app.Math = Object.assign(Object.create(Math), {
    random: () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  });
  app.currentCurationUserSeed = () => 'offline';
  app.currentCurationVisitId = () => 'offline-visit';
  app.curationOpenSeed = 'offline-opening';
  app.window.location.protocol = 'http:';
  app.document.documentElement.dataset.webAudience = 'true';
  const noop = () => {};
  const element = () => ({
    dataset: {}, children: [], append(...rows) { this.children.push(...rows); },
    insertBefore(v) { this.children.unshift(v); }, querySelector: () => null,
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false }
  });
  app.document.createElement = element;
  app.styleEl = { ...element(), value: '', options: styles.map(value => ({ value })) };
  app.configureWebRockWaveDiscovery();
  app.configureWebGenreDiscovery();
  app.AbortController = AbortController;
  app.window.setTimeout = setTimeout;
  app.window.clearTimeout = clearTimeout;
  app.fetch = async (input, options = {}) => {
    const url = new URL(input, 'http://localhost');
    assert.equal(url.origin, 'http://localhost');
    assert.ok(url.pathname.startsWith('/data/'));
    assert.equal(options.method || 'GET', 'GET');
    return { ok: true, status: 200, json: () => read(url.pathname.slice(1)) };
  };
  app.window.SonicCatalogRuntime = {
    loadCore: () => assert.fail('Missing style'),
    loadStyle: id => read('data/runtime-catalog-v1/' + manifest.styles[id])
  };
  app.styleEl.value = app.swipeUserAnchoredStyle = style;
  app.currentAuthUser = { mode: 'guest' };
  app.currentActiveAppTabName = () => 'discover';
  app.discoveryModeEl = { checked: true };
  app.bpmEl = { value: '' };
  const saved = new Map();
  app.sessionStorage = app.localStorage = {
    getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k)
  };
  for (const key of [
    'saveProgress', 'saveDynamicCatalogCache', 'savePreferences', 'trackRecommendationEvent', 'trackBetaEventOnce',
    'recordGlobalDiscoveryExposure', 'renderStyleInfoBubble', 'applyGenreVibeTheme', 'renderSwipeStyleRail',
    'renderRecommendation', 'renderDiscovery', 'scrollResultPanelIntoView', 'schedulePostBootIdleTask',
    'scheduleSwipeUiUpdate', 'scheduleSuggestionQueueRefresh', 'prewarmPlaybackCandidates', 'renderSuggestionQueue',
    'reportDiscoveryInteractionLatency', 'playUiSfx', 'stopPlaybackForFeedbackTransition', 'syncQuickKnownDecision',
    'registerSpiritSignal', 'burstConfetti', 'showToast', 'setRecommendationRunBusy', 'presentRecommendationFailure'
  ]) app[key] = noop;
  app.withSearchOverlay = async (_, fn) => fn(noop);
  const plays = [];
  app.renderPreview = async (track, options) => {
    if (options?.autoplay === false) return true;
    const [url] = app.automaticDiscoveryPreviewCandidates(track);
    assert.ok(url && app.trackHasAutomaticDiscoveryPreview(track));
    app.directPreviewListening = { track, source: url, session: app.recommendationSessionGeneration,
      renderToken: app.recommendationPreviewRenderToken, audibleSeconds: 5 };
    plays.push({ track, url });
    return true;
  };
  await app.hydrateExternalDatasetPackInBackground({ style });
  const tasks = new Map();
  let id = 0;
  app.window.setTimeout = (fn, ms) => { tasks.set(++id, { fn, ms }); return id; };
  app.window.clearTimeout = key => tasks.delete(key);
  const artists = new Set(), ids = new Set(), titles = new Set(), recordings = new Set(), urls = new Set();
  const limit = 30;
  for (let turn = 0; turn < limit; turn++) {
    if (!turn) {
      assert.ok(await app.runManualFilterSurprise({ preferReadyStylePreview: true }), style);
    } else {
      app.swipeFeedbackBusy = true;
      try {
        const like = process.argv.includes('--likes-only') || (!process.argv.includes('--passes-only') && turn % 2);
        const ok = await (like ? app.likeCurrentTrackFromSwipe() : app.passCurrentTrackFromSwipe());
        assert.ok(ok, style + ' exhausted after ' + turn);
      } finally {
        app.swipeFeedbackBusy = false;
      }
      app.pendingSwipeAdvance = null;
    }
    const track = app.currentRecommendation;
    assert.equal(plays.length, turn + 1, style);
    assert.equal(plays[turn].track, track);
    assert.equal(track.style, style);
    assert.ok(app.trackMatchesRequestedSubgenreEvidence(track, { style, bpm: '' }));
    unique(artists, [...app.reviewedCatalogArtistKeys(track)], style + ' artist');
    unique(ids, [...app.catalogTrackRecordingIds(track)], style + ' ID');
    unique(titles, [app.recommendationTrackKey(track)], style + ' track');
    unique(recordings, [...app.recordingIdentityKeys(track)], style + ' recording');
    unique(urls, [plays[turn].url], style + ' audio');
    let iterations = 0;
    while (tasks.size) {
      assert.ok(++iterations < 1500, 'Prepared deck did not settle');
      const [key, task] = tasks.entries().next().value;
      tasks.delete(key);
      if (task.ms > 0) task.fn();
    }
  }
}

await verifyReceipts();
const selected = process.argv.includes('--all') ? styles : [
  'slambient', 'psycore', 'full_on_morning', 'psybreaks', 'hi_tech', 'rawstyle'
];
for (const style of selected) await replay(style);
console.log('Verified swipe depth (30 distinct choices per style):', selected.length);
