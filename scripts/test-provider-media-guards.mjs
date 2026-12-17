import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const music = require("../lib/api/_music-apis");
const { createStorage } = require("../lib/api/_authorized-media");
const { readProviderJson } = require("../lib/api/_provider-json");
const route = require.resolve("../api/soundcloud-search.js");

// No real credentials, provider requests, audio or persistent quota writes.
async function request(t, rows, preview, params = {}) {
  const calls = [];
  delete require.cache[route];
  t.mock.method(music, "requireMusicApi", () => true);
  t.mock.method(music, "enforceDurableMusicDailyLimit", async () => true);
  t.mock.method(music, "envText", () => "fixture");
  t.mock.method(music, "envInt", (_, fallback) => fallback);
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    calls.push({ url, options });
    if (url.origin === "https://secure.soundcloud.com") return Response.json({ access_token: "fixture" });
    if (url.pathname === "/tracks") return rows instanceof Response ? rows : Response.json({ collection: rows });
    return preview(url);
  });
  let body;
  const res = { setHeader() {}, end(value) { body = JSON.parse(value); } };
  await require(route)({ headers: {}, method: "POST", body: { query: "Fixture", ...params } }, res);
  for (const { url, options } of calls) {
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.signal, calls[0].options.signal);
    if (url.hostname !== "secure.soundcloud.com") assert.equal(options.headers.Authorization, "OAuth fixture");
  }
  return { body, status: res.statusCode, calls: calls.map(x => x.url.href) };
}

const transcode = (url, protocol = "progressive") => ({ url, format: { protocol, mime_type: "audio/mpeg" } });
const track = (...transcodings) => ({
  title: "Track", user: { username: "Artist", avatar_url: "https://i1.sndcdn.com/profile.jpg" },
  permalink_url: "https://soundcloud.com/artist/track", media: { transcodings }
});
const direct = "https://api.soundcloud.com/media/fixture/stream/progressive";
const hls = "https://api-v2.soundcloud.com/media/fixture/stream/hls";

test("only approved API hosts receive authorization, signed progressive and HLS URLs remain intact", async t => {
  const mp3 = "https://cf-media.sndcdn.com/audio.mp3?Signature=signed%2Bvalue&Expires=1";
  const stream = "https://cf-hls-media.sndcdn.com/stream.m3u8?Policy=" + "a".repeat(2000);
  const result = await request(t, [
    track(transcode(direct)),
    track(transcode("https://other.invalid/stream"), transcode(hls, "hls")),
    track(transcode(direct))
  ], url => Response.json({ url: url.href === hls ? stream : mp3 }), { limit: 2 });
  assert.equal(result.status, 200);
  assert.deepEqual(result.calls.slice(2), [direct, hls]);
  assert.deepEqual(result.body.tracks.map(t => t.previewUrl), [mp3, stream]);
  assert.equal(result.body.tracks[0].artworkUrl, "https://i1.sndcdn.com/profile.jpg");
});

test("untrusted transcodings never cause a fetch and valid public links remain usable", async t => {
  const rows = ["https://media.sndcdn.com/clip", "http://api.soundcloud.com/media/test",
    "https://api.soundcloud.com.example.invalid/media/test", "https://api.soundcloud.com:8443/media/test",
    "https://fixture@api.soundcloud.com/media/test", "relative/path"].map(value => track(transcode(value)));
  const result = await request(t, rows);
  assert.equal(result.calls.length, 2);
  assert.equal(result.body.count, rows.length);
  assert.ok(result.body.tracks.every(t => !t.previewResolved && t.soundcloudTrackUrl === rows[0].permalink_url));
});

test("reject untrusted provider links and artwork while preserving the authorized fallback", async t => {
  const valid = track(transcode(direct));
  const result = await request(t, [
    { ...valid, permalink_url: "https://other.invalid/track" },
    { ...valid, artwork_url: "https://other.invalid/cover" }
  ], () => Response.json({ url: "https://other.invalid/audio" }));
  assert.deepEqual(result.calls.slice(2), [direct]);
  assert.equal(result.body.count, 1);
  assert.deepEqual(result.body.tracks[0].previewCandidates, []);
  assert.equal(result.body.tracks[0].artworkUrl, valid.user.avatar_url);
});

test("provider error details stay on the server", async t => {
  const result = await request(t, Response.json({ error_description: "fixture-private" }, { status: 503 }));
  assert.equal(result.status, 503);
  assert.deepEqual(result.body, { error: "soundcloud_search_failed" });
});

test("reject excessive declared and streamed JSON and cancel the rest of the transfer", async () => {
  for (const headers of [{ "content-length": "70000" }, {}]) {
    let canceled = false;
    const body = new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(4096)); },
      cancel() { canceled = true; }
    });
    assert.equal(await readProviderJson(new Response(body, { headers }), 65536), null);
    assert.ok(canceled);
  }
  assert.equal(await readProviderJson(new Response("invalid"), 100), null);
});

test("private storage accepts only bounded bucket metadata and read-only approved object names", async () => {
  let calls = 0;
  const storage = createStorage({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SECRET_KEY: "fixture" },
    async () => {
      calls++;
      return Response.json({ id: "authorized-web-previews", public: false, name: "x".repeat(65536) });
    });
  assert.equal(await storage.isPrivate(), false);
  assert.throws(() => storage.object("unlisted.wav"), /invalid_preview_object_request/);
  assert.throws(() => storage.object("b".repeat(64) + ".mp3", "POST"), /invalid_preview_object_request/);
  assert.equal(calls, 1);
});
