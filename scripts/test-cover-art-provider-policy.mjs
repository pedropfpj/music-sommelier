import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../lib/api/_cover-art.js', import.meta.url), 'utf8');
const helpersSource = await readFile(new URL('../lib/api/_music-apis.js', import.meta.url), 'utf8');
const request = { artist: 'Fixture Artist', album: 'Fixture Album', song: 'Fixture Song' };
const caaImage = 'https://coverartarchive.org/release-group/fixture/front-500.jpg';
const deezerImage = 'https://e-cdns-images.dzcdn.net/images/cover/fixture/500x500.jpg';

function fixture(initialEnv = {}, initialMode = 'missing') {
  const env = { ...initialEnv }, calls = [], enrichments = [], unexpected = [];
  // Use the actual shared envFlag/parser contract without process env or any
  // real API/usage-store dependencies. All request gates are separate stubs.
  const helpersContext = vm.createContext({ module: { exports: {} }, process: { env }, require: name => {
    assert.ok(['./_usage-store', './_beta-grants', './_request-security'].includes(name));
    return {};
  } });
  vm.runInContext(helpersSource, helpersContext);
  const helpers = {
    ...helpersContext.module.exports,
    requireMusicApi: () => true,
    enforceDurableMusicDailyLimit: async () => true,
    sendJson: (_req, res, status, payload) => { res.status = status; res.payload = payload; }
  };
  let mode = initialMode, now = Date.now();
  const context = vm.createContext({
    module: { exports: {} }, URLSearchParams, AbortController, setTimeout, clearTimeout,
    // Deterministic clock keeps the real MusicBrainz spacing code and cache
    // expiry checks, without sleeping in an offline fixture.
    Date: class extends Date { static now() { now += 2000; return now; } },
    require: name => {
      if (name === './_music-apis') return helpers;
      if (name === './_catalog-enrichment-store') return { persistCatalogEnrichments: async value => { enrichments.push(value); } };
      throw Error('Unexpected module: ' + name);
    },
    fetch: async (value, options) => {
      const url = new URL(value); calls.push({ url, options });
      assert.equal(options.method, 'GET');
      let body;
      if (url.hostname === 'musicbrainz.org' && url.pathname === '/ws/2/release-group/') {
        body = { 'release-groups': mode === 'cover' ? [{ id: 'fixture', title: request.album, 'artist-credit-phrase': request.artist, score: 100 }] : [] };
      } else if (url.hostname === 'musicbrainz.org' && url.pathname === '/ws/2/release/') {
        body = { releases: [] };
      } else if (url.hostname === 'coverartarchive.org' && url.pathname === '/release-group/fixture') {
        body = { images: [{ front: true, thumbnails: { '500': caaImage } }] };
      } else if (url.hostname === 'api.deezer.com' && url.pathname === '/search/album') {
        body = { data: [{ id: 42, title: request.album, artist: { name: request.artist }, cover_xl: deezerImage }] };
      } else if (url.hostname === 'api.deezer.com' && url.pathname === '/search') {
        body = { data: [{ id: 43, title: request.song, artist: { name: request.artist }, album: { id: 42, title: request.album, cover_xl: deezerImage } }] };
      } else {
        unexpected.push(url.href);
        throw Error('Unexpected fixture URL');
      }
      return { ok: true, json: async () => body };
    }
  });
  vm.runInContext(source, context);
  return {
    env, calls, enrichments,
    setMode(value) { mode = value; },
    deezerCalls() { return calls.filter(call => call.url.hostname === 'api.deezer.com'); },
    async call(body = request) {
      const res = {};
      await context.module.exports({ method: 'POST', body, query: {} }, res);
      assert.deepEqual(unexpected, [], 'Every fixture URL must match an explicit stub; no network fallback exists');
      assert.equal(res.status, 200);
      return res.payload;
    }
  };
}

for (const env of [{}, { SONIC_DEEZER_ENABLED: 'false' }, { SONIC_DEEZER_ENABLED: '0' }]) {
  const f = fixture(env);
  for (let attempt = 0; attempt < 2; attempt++) {
    const payload = await f.call();
    assert.equal(f.deezerCalls().length, 0, 'Unset/false Deezer flag must produce ZERO Deezer requests');
    assert.equal(payload.cover, null, 'A disabled provider cannot supply a fallback cover');
    assert.equal(payload.imageUrl, '');
    assert.notEqual(payload.source, 'deezer');
    assert.notEqual(payload.cached, true, 'A missing approved cover must not poison the cache');
  }
  assert.equal(f.enrichments.length, 0);
  assert.ok(f.calls.some(call => call.url.hostname === 'musicbrainz.org'), 'Approved MusicBrainz remains active');
}

{
  const f = fixture({ SONIC_DEEZER_ENABLED: 'false' }, 'cover');
  const first = await f.call();
  assert.equal(first.source, 'cover-art-archive');
  assert.equal(first.imageUrl, caaImage);
  assert.equal(f.deezerCalls().length, 0);
  assert.equal(f.enrichments[0].source, 'cover-art-archive');
  const calls = f.calls.length;
  assert.equal((await f.call()).cached, true);
  assert.equal(f.calls.length, calls, 'Approved CAA positive cache remains usable with Deezer off');
}

for (const enabled of ['true', 'yes']) {
  const f = fixture({ SONIC_DEEZER_ENABLED: enabled });
  const first = await f.call();
  assert.equal(first.source, 'deezer');
  assert.equal(first.cover.source, 'deezer');
  assert.equal(first.imageUrl, deezerImage);
  assert.equal(f.deezerCalls().length, 1, 'Explicitly enabled fallback may make its expected bounded request');
  assert.equal(f.deezerCalls()[0].url.pathname, '/search/album');
  const calls = f.calls.length;
  assert.equal((await f.call()).cached, true);
  assert.equal(f.calls.length, calls, 'Enabled provider retains its positive cache');

  f.env.SONIC_DEEZER_ENABLED = 'false';
  f.setMode('cover');
  const off = await f.call();
  assert.equal(off.source, 'cover-art-archive', 'Turning the flag off must reject the old Deezer cache and resolve an approved cover');
  assert.equal(off.imageUrl, caaImage);
  assert.notEqual(off.cached, true);
  assert.equal(f.deezerCalls().length, 1, 'Flag transition must not make another Deezer request');
  const approvedCalls = f.calls.length;
  assert.equal((await f.call()).cached, true);
  assert.equal(f.calls.length, approvedCalls);
}

{
  const f = fixture({ SONIC_DEEZER_ENABLED: 'true' });
  assert.equal((await f.call()).source, 'deezer');
  delete f.env.SONIC_DEEZER_ENABLED;
  const off = await f.call();
  assert.equal(off.cover, null, 'Removing the flag must also reject a cached Deezer cover');
  assert.equal(off.imageUrl, '');
  assert.notEqual(off.cached, true);
  assert.equal(f.deezerCalls().length, 1);
}

{
  const f = fixture({ SONIC_DEEZER_ENABLED: 'true' });
  assert.equal((await f.call({ ...request, album: '' })).imageUrl, deezerImage);
  assert.equal(f.deezerCalls().length, 1);
  assert.equal(f.deezerCalls()[0].url.pathname, '/search', 'Explicitly enabled song fallback preserves the existing path');
}

console.log('Cover provider policy passed: actual shared envFlag, unset/false = zero Deezer calls, enabled album/song fallback, enabled→off cache invalidation, MusicBrainz/CAA and approved cache retained. Fetches were simulated; no network.');
