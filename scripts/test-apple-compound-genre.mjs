import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAppRuntimeTestContext } from './app-runtime-test-harness.mjs';

test('verified Apple compound release genres keep word boundaries without trusting artist hints', () => {
  const app = createAppRuntimeTestContext(readFileSync(new URL('../app.js', import.meta.url), 'utf8'));
  app.window.location.protocol = 'http:';
  app.document.documentElement.dataset.webAudience = 'true';
  const track = {
    style: 'liquid_dnb', source: 'dynamic_dataset_local_runtime_liquid_dnb',
    sourceType: 'deezer_artist_top_track_depth', artistGenre: 'drum and bass',
    artist: 'Calibre', song: 'Dema Beats',
  };
  const blocked = (genre, metadata = {}, fields = {}) => app.hasNonElectronicReleaseConflict({
    ...track,
    catalogMetadata: { recording_id: 'apple_music:123', source_tags: ['apple_swipe_audio_verified'],
      album_keywords: [genre], ...metadata },
    ...fields
  });
  const dnb = "Jungle/Drum'n'bass";
  assert.equal(blocked(dnb), false);
  assert.equal(blocked('Electronic'), false);
  assert.equal(blocked(dnb, { source_tags: [] }), true);
  assert.equal(blocked(dnb, { recording_id: 'deezer:123' }), true);
  assert.equal(blocked(dnb, {}, { source: 'dynamic_artist' }), true);
  assert.equal(blocked(dnb, {}, { song: 'Dema Beats (Acoustic)' }), true);
  assert.equal(blocked('Classical/Jungle'), true);
  assert.equal(blocked('Pop/Rock'), true);
  assert.equal(blocked(''), true);
});
