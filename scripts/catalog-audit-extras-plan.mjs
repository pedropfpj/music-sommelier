// Source-locator validation for the supplementary audit. No browser/network.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';
import { compactRow } from './build-runtime-catalog.mjs';
import { recordingIdsForRow } from './verify-reviewed-genre-recordings.mjs';

export function canonicalSnapshot(value) {
  if (typeof value === 'string') return value.normalize('NFKC');
  if (Array.isArray(value)) return value.map(canonicalSnapshot);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalSnapshot(value[key])]));
  return value;
}
const encoded = value => JSON.stringify(canonicalSnapshot(value));
const sha256 = value => createHash('sha256').update(value).digest('hex');
export const snapshotHash = value => sha256(encoded(value));

// Self-contained so the exact tested predicate can be installed as an audit
// observer. It does not mutate or project the actual runtime object.
export function inlineTrackSnapshotMatches(track, fixture) {
  function canonical(value) {
    if (typeof value === 'string') return value.normalize('NFKC');
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
    return value;
  }
  return Boolean(track && fixture?.originalTrack && JSON.stringify(canonical(track)) === JSON.stringify(canonical(fixture.originalTrack)));
}

export async function validateSupplementPlan(plan, expectedBytes) {
  const c = createAppRuntimeTestContext((await expectedBytes('app.js')).toString());
  c.window.location.protocol = 'https:'; c.window.location.origin = 'https://sonicsearch.app'; c.window.location.hostname = 'sonicsearch.app';
  const discovery = { module: { exports: {} }, URL };
  vm.runInNewContext((await expectedBytes('discovery-experience.js')).toString(), discovery);
  c.window.SonicDiscoveryExperience = discovery.module.exports;
  assert.ok(c.catalogTrackRecordingIds({ deezerTrackId: '123' }).includes('deezer:123'));
  const paths = { ...c.REVIEWED_STYLE_CATALOG_PATHS, ...c.ADDITIVE_REVIEWED_STYLE_CATALOG_PATHS, ...c.WEB_ROCK_WAVE_REVIEWED_CATALOG_PATHS,
    ...Object.fromEntries([...c.WEB_GENRE_STYLES.values()].map(style => [style.id, style.catalogPath])) };
  const unique = values => [...new Set(values.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
  const binding = ({ style, artist, title, ids, metadata, candidates, cover, embeds }) => ({ style, artist, title, primaryRecordingId: ids[0] || null,
    publishedMetadataSnapshot: { recordingId: metadata.recording_id || '', declaredPreviewUrl: metadata.preview_url || '', normalizedPreviewUrl: c.normalizePreviewUrl(metadata.preview_url || ''),
      coverArtUrl: metadata.cover_art_url || '', sourceUrl: metadata.source_url || '', editorialEvidenceUrl: metadata.genre_evidence_url || '' },
    publishedCandidateUrls: unique(candidates), publishedCoverUrl: cover || '', exactProviderDeclarations: embeds });
  const same = (actual, expected, message) => assert.equal(encoded(actual), encoded(expected), message);
  const packs = new Map(); let inline = 0, reviewed = 0;
  assert.equal(new Set(plan.cases.map(item => item.caseKey)).size, plan.cases.length, 'Supplement case keys must be unique');
  for (const item of plan.cases) {
    assert.ok(item.origins?.length, 'Missing source locator');
    let ids, snapshot, source;
    if (item.kind === 'inline') {
      assert.equal(item.origins.length, 1); const locator = item.origins[0];
      assert.equal(locator.source, 'app.js:catalog'); assert.equal(locator.index, item.fixture.catalogIndex);
      assert.ok(Number.isSafeInteger(locator.index) && locator.index >= 0);
      const track = c.catalog[locator.index]; assert.ok(track, 'Inline locator is out of range');
      same(item.fixture.originalTrack, track, 'Inline fixture differs from published source[index]');
      assert.equal(item.fixture.originalTrackHash, snapshotHash(track), 'Inline originalTrackHash mismatch');
      assert.equal(item.fixture.expectedSource, typeof track.source === 'string' ? track.source : null);
      const friendlyIndex = c.CURATED_FRIENDLY_OPENING_TRACKS.indexOf(track);
      assert.equal(locator.friendlyOpeningIndex ?? -1, friendlyIndex);
      const m = c.catalogTrackMetadata(track); ids = c.catalogTrackRecordingIds(track);
      assert.equal(item.fixture.metadataIsEmpty, Object.keys(m).length === 0);
      snapshot = binding({ style: track.style, artist: track.artist, title: track.song, ids, metadata: m,
        candidates: [track.previewUrl, ...(track.previewCandidates || []), m.preview_url], cover: m.cover_art_url || track.coverArtUrl || track.coverUrl || '',
        embeds: { bandcampTrackId: track.bandcampTrackId || m.bandcamp_track_id || '', bandcampTrackUrl: track.bandcampTrackUrl || m.bandcamp_track_url || '',
          soundcloudTrackId: track.soundcloudTrackId || m.soundcloud_track_id || '', soundcloudTrackUrl: track.soundcloudTrackUrl || m.soundcloud_track_url || '', youtubeTrackUrl: track.youtubeTrackUrl || m.youtube_track_url || '' } });
      inline++;
    } else {
      assert.equal(item.kind, 'reviewed-extra');
      for (const locator of item.origins) {
        assert.equal(locator.source, paths[item.style], 'Reviewed locator must be the app-registered source for this style');
        const bytes = await expectedBytes(locator.source);
        assert.equal(locator.sourceBytesSha256, sha256(bytes));
        if (!packs.has(locator.source)) {
          const pack = JSON.parse(bytes); const rows = c.registerReviewedStyleCatalog(item.style, pack);
          assert.equal(rows.length, pack.records.length); packs.set(locator.source, pack);
        }
        assert.ok(Number.isSafeInteger(locator.index) && locator.index >= 0);
        const record = packs.get(locator.source).records[locator.index]; assert.ok(record, 'Reviewed locator is out of range');
        assert.equal(locator.originalRecordHash, snapshotHash(record), 'Reviewed originalRecordHash mismatch');
        const row = compactRow(record.row, locator.source); assert.ok(row);
        same(item.fixture.row, row, 'Reviewed fixture differs from real compactRow(source[index])');
        same(item.fixture.proof, record.proof, 'Reviewed fixture proof differs from source[index]');
        ids = recordingIdsForRow(row); source = `dynamic_dataset_local_reviewed_${item.style}`;
        snapshot = binding({ style: row.style, artist: row.artist, title: row.song, ids, metadata: row, candidates: [row.preview_url], cover: row.cover_art_url,
          embeds: { bandcampTrackId: row.bandcamp_track_id || '', bandcampTrackUrl: row.bandcamp_track_url || '', soundcloudTrackId: row.soundcloud_track_id || '', soundcloudTrackUrl: row.soundcloud_track_url || '', youtubeTrackUrl: row.youtube_track_url || '' } });
      }
      assert.equal(item.fixture.expectedSource, source); reviewed++;
    }
    same(item.recordingIds, ids, 'Supplement declared recording IDs mismatch');
    same(item.binding, snapshot, 'Supplement binding differs from its actual source locator');
    assert.equal(item.style, snapshot.style); assert.equal(item.artist, snapshot.artist); assert.equal(item.title, snapshot.title);
    assert.equal(item.bindingHash, snapshotHash(snapshot));
    const suffix = item.kind === 'inline' ? `:${item.origins[0].index}` : '';
    assert.equal(item.caseKey, `supplement|${item.kind}|${item.style}|${item.bindingHash.slice(0, 24)}${suffix}`);
  }
  assert.equal(inline, plan.supplement.inline); assert.equal(reviewed, plan.supplement.reviewed);
  assert.equal(inline + reviewed, plan.supplement.uniqueCases);
  return { validatedCases: inline + reviewed, inline, reviewed, sourceLocatorAndFixtureHashesVerified: true, runtimeInlinePredicate: 'exact canonical NFKC object snapshot; no source or metadata projection' };
}
