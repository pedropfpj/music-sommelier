import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const handlerPath = require.resolve('../lib/api/_discover-trends.js');
const recordingId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const releaseId = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
function chart({ title = 'Exact', start = 1795996800, end = 1796601600 } = {}) {
  return { payload: { from_ts: start, to_ts: end, last_updated: end,
    recordings: [{ recording_mbid: recordingId, track_name: title, artist_name: 'Artist',
      release_name: 'Album', caa_release_mbid: releaseId, listen_count: 100 }] } };
}
async function request(t, period, upstream) {
  delete require.cache[handlerPath];
  t.mock.method(globalThis, 'fetch', async (href, options) => upstream(new URL(href), options));
  let payload;
  const response = { setHeader() {}, end(value) { payload = JSON.parse(value); } };
  await require(handlerPath)({ method: 'GET', query: { period }, headers: {} }, response);
  return { status: response.statusCode, payload };
}

for (const period of ['week', 'month']) {
  test(`${period} recovers a failed current range using the real previous period`, async t => {
    const ranges = [];
    const result = await request(t, period, url => {
      if (url.hostname === 'api.listenbrainz.org') {
        ranges.push(url.searchParams.get('range'));
        if (ranges.length === 1) return new Response(null, { status: 503 });
        return Response.json(chart());
      }
      throw new Error('optional preview unavailable');
    });
    assert.equal(result.status, 200);
    assert.deepEqual(ranges, [`this_${period}`, period]);
    assert.equal(result.payload.period, period);
    assert.equal(result.payload.source, 'listenbrainz');
    assert.equal(result.payload.from, '2026-11-30T00:00:00.000Z');
    assert.equal(result.payload.tracks[0].id, recordingId);
    assert.equal(result.payload.tracks[0].previewStatus, 'unavailable');
  });
}

test('a transient quarterly failure retries the same quarterly range', async t => {
  const ranges = [];
  const result = await request(t, 'quarter', url => {
    if (url.hostname === 'api.listenbrainz.org') {
      ranges.push(url.searchParams.get('range'));
      if (ranges.length === 1) throw new DOMException('Timeout', 'TimeoutError');
      return Response.json(chart());
    }
    throw new Error('optional preview unavailable');
  });
  assert.equal(result.status, 200);
  assert.deepEqual(ranges, ['quarter', 'quarter']);
  assert.equal(result.payload.period, 'quarter');
  assert.equal(result.payload.tracks[0].id, recordingId);
});

test('a malformed optional release cannot discard a valid chart', async t => {
  const result = await request(t, 'week', url => {
    if (url.hostname === 'api.listenbrainz.org') return Response.json(chart());
    if (url.hostname === 'labs.api.listenbrainz.org') return Response.json([]);
    if (url.hostname === 'musicbrainz.org' && url.pathname.includes('/release/')) {
      return Response.json({ id: releaseId, title: 'Album', status: 'Official', barcode: '123456789012', media: {} });
    }
    if (url.hostname === 'itunes.apple.com') return Response.json({ results: [] });
    return Response.json(null);
  });
  assert.equal(result.status, 200);
  assert.equal(result.payload.tracks[0].id, recordingId);
  assert.equal(result.payload.tracks[0].previewStatus, 'unavailable');
  assert.equal(result.payload.tracks[0].releaseIds, undefined);
  assert.equal(result.payload.tracks[0].releaseName, undefined);
});

test('an optional provider ignoring abort still returns the original chart within its budget', async t => {
  const started = Date.now();
  const result = await request(t, 'quarter', url => {
    if (url.hostname === 'api.listenbrainz.org') return Response.json(chart());
    return new Promise(() => {});
  });
  assert.equal(result.status, 200);
  assert.ok(Date.now() - started < 7000, 'Optional provider cannot hold ranking beyond the 6s enrichment budget');
  assert.equal(result.payload.tracks[0].id, recordingId);
  assert.equal(result.payload.tracks[0].previewStatus, 'unavailable');
});

test('a failed ranking never substitutes a daily chart or an unrelated period', async t => {
  const hosts = [];
  const result = await request(t, 'quarter', url => {
    hosts.push(url.hostname);
    return new Response(null, { status: 503 });
  });
  assert.equal(result.status, 503);
  assert.deepEqual(result.payload, { error: 'trends_unavailable' });
  assert.ok(hosts.every(host => host === 'api.listenbrainz.org'));
});

test('an HTTP 200 HTML challenge remains an honest unavailable ranking without retrying the challenge', async t => {
  const requests = [];
  const logs = [];
  t.mock.method(console, 'warn', (...args) => logs.push(args));
  const result = await request(t, 'month', url => {
    requests.push(url.href);
    return new Response('<!DOCTYPE html><title>Verifying your browser</title><p>private-provider-body</p>', {
      status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
  });
  assert.equal(result.status, 503);
  assert.deepEqual(result.payload, { error: 'trends_unavailable' });
  assert.equal(requests.length, 1);
  assert.deepEqual(logs, [['discover_trends_unavailable', { period: 'month', reason: 'provider_not_json', status: null }]]);
  assert.ok(!JSON.stringify(logs).includes('private-provider-body'));
});

test("iTunes JSON served as text/javascript still supplies an exact preview", async t => {
  const result = await request(t, 'day', url => {
    const value = url.hostname === 'rss.marketingtools.apple.com' ? { feed: {
      updated: '2026-12-06', results: [{ id: '100', name: 'Exact', artistName: 'Artist', url: 'https://music.apple.com/br/song/100' }]
    } } : { results: [{ kind: 'song', trackId: 100, trackViewUrl: 'https://music.apple.com/br/song/100',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/aa/bb/cc/demo/sample.m4a' }] };
    return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
  });
  assert.equal(result.status, 200);
  assert.equal(result.payload.tracks[0].previewStatus, 'available');
  assert.equal(result.payload.tracks[0].previewTrackId, '100');
});

test('a provider rate limit does not trigger an immediate second request', async t => {
  let calls = 0;
  t.mock.method(console, 'warn', () => {});
  const result = await request(t, 'week', () => { calls++; return new Response(null, { status: 429 }); });
  assert.equal(result.status, 503);
  assert.equal(calls, 1);
});

test('an already aborted optional budget preserves the chart', async t => {
  const Controller = globalThis.AbortController;
  t.mock.method(globalThis, 'AbortController', class extends Controller { constructor() { super(); this.abort(); } });
  const result = await request(t, 'quarter', (url, options) => {
    if (url.hostname === 'api.listenbrainz.org') return Response.json(chart());
    assert.equal(options.signal.aborted, true);
    throw options.signal.reason;
  });
  assert.equal(result.status, 200);
  assert.equal(result.payload.tracks[0].id, recordingId);
  assert.equal(result.payload.tracks[0].previewStatus, 'unavailable');
});

test('concurrent cold requests share their chart retrieval and optional budget', async t => {
  delete require.cache[handlerPath];
  let finishChart;
  let chartCalls = 0;
  t.mock.method(globalThis, 'fetch', (href) => {
    if (new URL(href).hostname === 'api.listenbrainz.org') {
      chartCalls++;
      return new Promise(resolve => { finishChart = () => resolve(Response.json(chart())); });
    }
    return Promise.reject(new Error('optional provider unavailable'));
  });
  const handler = require(handlerPath);
  const responses = [0, 1].map(() => ({ setHeader() {}, end(value) { this.payload = JSON.parse(value); } }));
  const pending = responses.map(response => handler({ method: 'GET', query: { period: 'week' }, headers: {} }, response));
  assert.equal(chartCalls, 1);
  finishChart();
  await Promise.all(pending);
  assert.deepEqual(responses.map(response => response.statusCode), [200, 200]);
  assert.deepEqual(responses[0].payload, responses[1].payload);
});
