import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compactRow } from './build-runtime-catalog.mjs';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

const c = createAppRuntimeTestContext();
Object.assign(c, {
  currentLanguage: 'pt', likedTrackHistory: [], dislikedTrackHistory: [],
  catalogRecordingPlayback: new Map(),
  librarySessionMatchesOnlineAccount: () => true,
  socialState: { session: { user: { id: 'library-bpm-fixture' } } },
  portableCatalogRecordingId: value => typeof value === 'string' ? value : '',
  catalogTrackRecordingIds: track => track.recordingId ? [track.recordingId] : [],
  recordingIdentityKeys: () => [],
  buildSpotifyTrackLink: () => '', buildYouTubeTrackLink: () => '', buildSoundCloudTrackLink: () => ''
});
const base = { key: 'exact recording', artist: 'Fixture Artist', song: 'Exact Recording', style: 'full_on_night',
  bpm: '145-155', bpmExact: 148, label: 'Fixture Label', recordingId: 'apple_music:1348713422' };
const at = '2026-11-23T12:00:00.000Z';

for (const bpmExact of [146, 148, 154, '150', 148.5]) {
  const entry = c.likedTrackHistoryEntry({ ...base, bpmExact }, 'liked', at);
  assert.equal(entry.bpmExact, Number(bpmExact));
  assert.equal(entry.bpm, '145-155', 'Display range and exact evidence remain separate fields');
  c.likedTrackHistory = [entry];
  const row = c.socialTrackRowsForSync()[0];
  assert.equal(row.metadata.bpmExact, Number(bpmExact));
  const restored = c.socialLikedTrackFromRow({ ...row, metadata: JSON.stringify(row.metadata) });
  assert.equal(restored.bpmExact, Number(bpmExact));
  assert.equal(restored.recordingId, entry.recordingId);
  assert.equal(restored.source, 'liked');
  assert.equal(restored.likedAt, at);
  assert.equal(c.sanitizeLikedTrackHistory([restored])[0].bpmExact, Number(bpmExact), 'Local restore keeps the same exact evidence');
}
for (const fields of [
  { bpmExact: undefined }, { bpmExact: null }, { bpmExact: '' }, { bpmExact: 0 }, { bpmExact: -148 },
  { bpmExact: NaN }, { bpmExact: Infinity }, { bpmExact: '145-155' }, { bpmExact: 90 }, { bpmExact: 145 }, { bpmExact: 155 },
  { bpmExact: undefined, bpm: '148' },
  { style: 'unknown_style', bpmExact: 148 },
  { style: 'dubstep', bpm: '135-145', bpmExact: 140 }
]) {
  const entry = c.likedTrackHistoryEntry({ ...base, ...fields }, 'liked', at);
  assert.equal(Object.hasOwn(entry, 'bpmExact'), false, `No precise signal is invented from ${JSON.stringify(fields)}`);
  c.likedTrackHistory = [entry];
  const row = c.socialTrackRowsForSync()[0];
  assert.equal(Object.hasOwn(row.metadata, 'bpmExact'), false);
  assert.equal(Object.hasOwn(c.socialLikedTrackFromRow(row), 'bpmExact'), false);
  const injected = c.socialLikedTrackFromRow({ target_key: base.key, artist: base.artist, song: base.song,
    style: fields.style || base.style, metadata: { bpm: fields.bpm || base.bpm, bpmExact: fields.bpmExact, recordingId: base.recordingId } });
  assert.equal(Object.hasOwn(injected, 'bpmExact'), false, 'Cloud metadata is revalidated before entering history');
}
for (const source of ['disliked', 'unheard_pass', 'preview_issue', 'preview_issue_button']) {
  const entry = c.likedTrackHistoryEntry(base, source, at);
  c.dislikedTrackHistory = [entry];
  const row = c.socialDislikedTrackRowsForSync()[0];
  const restored = c.socialDislikedTrackFromRow(row);
  assert.equal(restored.bpmExact, 148);
  assert.equal(restored.recordingId, base.recordingId);
  assert.equal(restored.source, source, 'Tempo metadata cannot change the meaning of history');
  assert.equal(c.isTasteDislike(restored), source === 'disliked');
}
const legacy = c.socialLikedTrackFromRow({ target_key: base.key, artist: base.artist, song: base.song,
  style: base.style, metadata: { bpm: '145-155', recordingId: base.recordingId, likedAt: at } });
assert.equal(Object.hasOwn(legacy, 'bpmExact'), false, 'Older cloud ranges do not become their midpoint');
assert.equal(legacy.recordingId, base.recordingId);
console.log('Library BPM roundtrip passed: explicit valid exact values, local/cloud restore, exact recording/source preservation, legacy ranges, invalid and ambiguous tempo rejection.');

// UK Garage has a typical range of 128–140. The generic ranking bucket
// around its midpoint is not a measurement of an individual recording.
const uk = { ...base, style: 'uk_garage', displayScope: 'subgenre', bpm: c.mapBpmToRange(134), bpmExact: undefined };
assert.equal(uk.bpm, '132-145');
const tempo = c.resolveBpmDisplay(uk);
assert.equal(tempo.typical, '128-140 BPM típicos');
assert.match(tempo.lineText, /não verificado/);
assert.equal(tempo.exact, 0);
assert.equal(c.trackMatchesBpmPreference(uk, '132-145'), false);
for (const action of ['liked', 'disliked']) {
  const saved = c.likedTrackHistoryEntry(uk, action, at);
  assert.equal(saved.bpm, uk.bpm);
  assert.ok(c.likedTrackMetaParts(saved).includes(tempo.typical));
}
const measured = { ...uk, bpmExact: 138 };
assert.equal(c.trackMatchesBpmPreference(measured, '132-145'), true);
assert.equal(c.resolveBpmDisplay(measured).exact, 138);
assert.ok(c.likedTrackMetaParts(measured).includes('138 BPM'));
assert.match(c.resolveBpmDisplay({ ...uk, bpm: '124-132' }).lineText, /estimativa 124-132/);
assert.equal(c.resolveBpmDisplay({ ...uk, bpm: '' }).typical, tempo.typical);
console.log('PASS UK Garage style range, precise BPM filtering, display and history');

// Preserve fractional BPM at the edges of manual music filters.
const imports = createAppRuntimeTestContext();
imports.currentLanguage = 'pt';
for (const [style, title, bpm, excluded, included] of [
  ['uk_garage', "Sincere (Re-Cue'D)", 132.51, '124-132', '132-145'],
  ['acid_techno', 'Amazon', 132.1, '124-132', '132-145'],
  ['hardstyle', 'Louder', 154.85, '155-175', '145-155']
]) {
  const rows = JSON.parse(readFileSync(new URL(`../data/runtime-catalog-v1/styles/${style}.json`, import.meta.url)));
  const row = rows.find(x => x.song === title && Number(x.bpm) === bpm);
  assert.ok(row, title);
  imports.mergeExternalDatasetRows([row], 'dataset_local_runtime_' + style);
  const track = imports.catalog.find(x => x.song === title && x.artist === row.artist && x.style === style);
  assert.equal(track?.bpmExact, bpm, title);
  assert.equal(imports.trackMatchesBpmPreference(track, excluded), false);
  assert.equal(imports.trackMatchesBpmPreference(track, included), true);
  assert.equal(imports.trackMatchesBpmPreference(track, String(bpm)), true);
  const label = String(bpm).replace('.', ',');
  assert.equal(imports.resolveBpmDisplay(track).formatted, label);
  assert.ok(imports.likedTrackMetaParts(imports.likedTrackHistoryEntry(track)).includes(label + ' BPM'));
}
assert.equal(c.parseDatasetBpm('132,1 BPM'), 132.1);
assert.equal(c.resolveBpmDisplay({ ...uk, bpm: '148' }).exact, 0);
for (const text of ['128-140', '128–140 BPM', '≈ 134 BPM', '132 / 66', '135+', 'unknown', null]) {
  assert.equal(c.parseDatasetBpm(text), 0);
  assert.equal(c.trackMatchesBpmPreference({ ...uk, bpmExact: text }, '132-145'), false);
}
for (const guide of ['tempo_profile', 'bpm_guide']) {
  const row = compactRow({style: 'uk_garage', artist: 'Test', song: 'Guide', [guide]: '134', bandcamp_track_id: '12'}, 'fixture.csv');
  assert.ok(row);
  assert.equal(row.bpm, undefined);
}
console.log('PASS catalog precision, manual filter edges, guide metadata and displayed decimals');
