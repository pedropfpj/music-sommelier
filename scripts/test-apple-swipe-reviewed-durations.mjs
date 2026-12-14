import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLine } from './apple-swipe-credits.mjs';
import { compactRow, applyDiscoveryPreviewRepair } from './build-runtime-catalog.mjs';
import { validateAppleBinding } from './materialize-apple-swipe-repairs.mjs';
import { withReviewedAppleDuration } from './apple-swipe-reviewed-durations.mjs';

const lines = file => readFileSync(new URL('../data/' + file, import.meta.url), 'utf8').trim().split(/\r?\n/);
const bindings = lines('web-apple-swipe-repairs-v1.jsonl').map(JSON.parse);
const subjects = [
  ["288651592", "techno_enrichment_v5_20260621.csv"],
  ["1282904420", "techno_enrichment_v5_20260621.csv"],
  ["1451287298", "electronic_label_v24_20261105.csv"],
  ["1386727321", "techno_enrichment_v3_20260621.csv"],
  ["1319334796", "techno_enrichment_v3_20260621.csv"],
  ["1654715853", "techno_enrichment_v3_20260621.csv"],
  ["1089014515", "techno_enrichment_v3_20260621.csv"],
  ["1282881621", "techno_enrichment_v5_20260621.csv"],
  ["1284200421", "techno_enrichment_v5_20260621.csv"],
  ["915785999", "techno_enrichment_v5_20260621.csv"],
  ["1782550312", "techno_enrichment_v5_20260621.csv"],
  ["904675146", "techno_enrichment_v5_20260621.csv"],
  ["1501576510", "techno_enrichment_v5_20260621.csv"],
  ["1034310835", "techno_enrichment_v3_20260621.csv"],
  ["556567543", "techno_enrichment_v3_20260621.csv"],
  ["1876627243", "techno_enrichment_v5_20260621.csv"],
  ["1474490557", "electronic_label_v24_20261105.csv"],
  ["1487792183", "electronic_label_v24_20261105.csv"],
  ["1479666515", "electronic_label_v24_20261105.csv"],
  ["1573770326", "electronic_label_v24_20261105.csv"],
  ["1503153828", "electronic_label_v24_20261105.csv"],
  ["1577966911", "techno_enrichment_v5_20260621.csv"],
  ["1363112293", "techno_enrichment_v3_20260621.csv"],
  ["1488552290", "techno_enrichment_v5_20260621.csv"],
  ["593477229", "techno_enrichment_v5_20260621.csv"],
  ["6832558583", "techno_enrichment_v3_20260621.csv"],
];
test('editorial Apple duration requires the same recording, label, source and playback evidence', () => {
  for (const [id, file] of subjects) {
    const binding = bindings.find(t => t.id === id);
    assert.ok(binding, 'Missing reviewed Apple binding ' + id);
    const [header, ...rows] = lines(file).map(parseLine);
    const match = rows.map(values => compactRow(Object.fromEntries(header.map((k, i) => [k, values[i]])), file))
      .find(row => row && row.artist === binding.artist && row.song === binding.song && row.style === binding.style);
    assert.ok(match && !match.duration_sec);
    const source = withReviewedAppleDuration(match, binding);
    assert.equal(source.duration_sec, String(binding.durationSeconds));
    assert.equal(source.bpm, match.bpm);
    validateAppleBinding(source, binding);
    assert.equal(applyDiscoveryPreviewRepair(source, binding).preview_url, binding.previewUrl);
    assert.throws(() => withReviewedAppleDuration({ ...match, label: 'Other' }, binding));
    assert.throws(() => withReviewedAppleDuration({ ...match, duration_sec: '1' }, binding));
    assert.throws(() => withReviewedAppleDuration(match, { ...binding, durationSeconds: 1 }));
    const changed = { ...binding, previewUrl: binding.previewUrl + 'other' };
    assert.throws(() => validateAppleBinding(withReviewedAppleDuration(match, changed), changed));
    const unreviewed = { ...binding, proof: { ...binding.proof, bindingSha256: '0'.repeat(64) } };
    assert.equal(withReviewedAppleDuration(match, unreviewed), match);
    assert.throws(() => validateAppleBinding(match, unreviewed));
  }
});
