import assert from 'node:assert/strict';

// Corroboration of an existing style assignment only. A loop in an excerpt
// cannot establish either a genre or the exact BPM of the entire recording.
export function reviewedPreviewPulse(row, binding) {
  const { rhythm, audioSha256, pcmMs } = binding.proof;
  if (!rhythm) return null;
  assert.ok(row.style === binding.style && row.artist_genre?.trim() && !row.bpm && !row.recording_id);
  assert.equal(rhythm.id, binding.id);
  assert.equal(rhythm.sha256, audioSha256);
  assert.ok(Number.isFinite(Date.parse(rhythm.at)));
  assert.ok(Number.isFinite(rhythm.seconds) && rhythm.seconds >= 25 &&
    rhythm.seconds <= 100 && Math.abs(rhythm.seconds * 1000 - pcmMs) <= 100);
  const evidence = ['low', 'flux', 'lowA', 'fluxA', 'lowB', 'fluxB'].map(key => rhythm[key]);
  for (const values of evidence) {
    assert.ok(Array.isArray(values) && values.length === 5 && values.every(Number.isFinite));
    const [tempo, score, margin, first, fourth] = values;
    assert.ok(tempo >= 70 && tempo <= 245 && margin >= 0 &&
      [score, first, fourth].every(x => Math.abs(x) <= 1.25));
  }

  // Both full-length onset signals and each half must support the pulse.
  // Half-time is allowed only with three direct observations, never by
  // doubling or halving the result merely to fit the target style.
  const whole = evidence.slice(0, 2);
  for (const [estimate] of whole) {
    const pulse = Math.round(estimate);
    const direct = ([tempo]) => Math.abs(tempo - pulse) <= 0.36;
    const fits = x => direct(x) || Math.abs(x[0] * 2 - pulse) <= 0.45;
    if (!whole.every(x => fits(x) && x[1] >= 0.44 && x[3] >= 0.36)) continue;
    if (!whole.some(x => x[1] >= 0.60)) continue;
    if (![2, 4].every(i => evidence.slice(i, i + 2).some(x => fits(x) && x[1] >= 0.42))) continue;
    if (evidence.filter(x => direct(x) && x[1] >= 0.42).length < 3) continue;
    if (evidence.filter(x => fits(x) && x[1] >= 0.38).length >= 5) return pulse;
  }
  // A breakdown can obscure one half. In that case require independent
  // spectral peaks on BOTH onset streams overwhelmingly above the noise
  // floor and the next-best tempo, plus three direct lag observations.
  if (rhythm.lowGrid || rhythm.fluxGrid) {
    const grids = [rhythm.lowGrid, rhythm.fluxGrid];
    for (const grid of grids) {
      assert.ok(Array.isArray(grid) && grid.length === 3 && grid.every(Number.isFinite));
    }
    for (const x of whole) {
      const pulse = Math.round(x[0]);
      const direct = sample => Math.abs(sample[0] - pulse) <= 0.36;
      if (!direct(x) || x[1] < 0.44 || x[3] < 0.36) continue;
      if (evidence.filter(sample => direct(sample) && sample[1] >= 0.30).length < 3) continue;
      if (!evidence.some(sample => direct(sample) && sample[1] >= 0.60)) continue;
      if (grids.every(([tempo, snr, ratio]) =>
        Math.abs(tempo - pulse) <= 0.85 && snr >= 20 && ratio >= 2)) return pulse;
    }
  }
  throw new Error('Inconsistent preview pulse for ' + binding.id);
}
