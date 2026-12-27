import test from "node:test";
import assert from "node:assert/strict";
import music from "../api/music.js";

const feature = "apple-music-search";
const track = {
  type: "songs", id: "101", relationships: { artists: { data: [{ type: "artists", id: "99" }] } },
  attributes: { artistName: "Projeto", name: "Faixa", url: "https://music.apple.com/br/album/um/23?i=101&at=123",
    artwork: { url: "https://is1-ssl.mzstatic.com/image/thumb/Music/1/{w}x{h}bb.jpg" },
    previews: [{ url: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview123/test/101.m4a" }],
    isrc: "BR1234567890", genreNames: ["Música", "Rock"] }
};

async function request(body, method = "POST") {
  const req = { method, query: { route: feature }, headers: { host: "localhost:8080", origin: "http://localhost:8080" }, body };
  const res = { setHeader() {}, end(str) { this.body = JSON.parse(str); } };
  await music(req, res);
  assert(!JSON.stringify(res.body).includes("dummy-secret"));
  return [res.statusCode, res.body];
}

test("Apple catalog, server-only token, controlled pagination, fail closed", async t => {
  const saved = { ...process.env };
  t.after(() => { process.env = saved; });
  Object.assign(process.env, { SONIC_APPLE_MUSIC_ENABLED: "true", SONIC_APPLE_MUSIC_DEVELOPER_TOKEN: "",
    SONIC_APPLE_MUSIC_STOREFRONT: "br", SONIC_REQUIRE_DURABLE_RATE_LIMITS: "false",
    SONIC_REQUIRE_BETA_ACCESS_FOR_APIS: "false", SONIC_APPLE_MUSIC_SEARCH_DAILY_LIMIT: "0" });
  let calls = 0, upstream = {}, status = 200;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls++;
    assert.equal(options.headers.Authorization, "Bearer dummy-secret");
    assert.equal(options.redirect, "error");
    assert.equal(url.origin, "https://api.music.apple.com");
    if (url.pathname.endsWith("/search")) {
      assert.equal(url.pathname, "/v1/catalog/br/search");
      assert.equal(url.searchParams.get("term"), "som & ritmo");
      assert.equal(url.searchParams.get("types"), "songs");
      assert.equal(url.searchParams.get("offset"), "25");
    } else assert.equal(url.pathname, "/v1/catalog/br/songs/101");
    return Response.json(upstream, { status });
  });
  const query = { term: "som & ritmo", offset: 25 };
  assert.deepEqual(await request(null, "GET"), [200, { enabled: false }]);
  assert.equal((await request(query))[0], 503);
  process.env.SONIC_APPLE_MUSIC_DEVELOPER_TOKEN = "dummy-secret";
  assert.deepEqual(await request(null, "GET"), [200, { enabled: true }]);
  for (const bad of [null, { term: " " }, { id: "../101" }, { term: "a".repeat(121) },
      { ...query, offset: 1000 }, { ...query, offset: -1 }, { ...query, offset: "25" }]) {
    assert.equal((await request(bad))[0], 400);
  }
  assert.equal(calls, 0);
  const invalid = attrs => ({ ...track, attributes: { ...track.attributes, ...attrs } });
  upstream = { results: { songs: { data: [track, invalid({ previews: [] }), invalid({ artwork: null }),
    invalid({ url: "https://music.apple.com/br/song/test/102" }),
    invalid({ previews: [{ url: "https://audio-ssl.itunes.apple.com.invalid/itunes-assets/AudioPreview/test.m4a" }] }),
    invalid({ artwork: { url: "http://is1.mzstatic.com/test.jpg" } })], next: "https://invalid.test/" } } };
  const [code, result] = await request(query);
  assert.equal(code, 200);
  assert.equal(result.next, 31);
  assert.equal(result.tracks.length, 1);
  assert.deepEqual(result.tracks[0], { id: "101", artist: "Projeto", song: "Faixa", artistIds: ["99"], genre: "Rock",
    link: "https://music.apple.com/br/album/um/23?i=101", cover: "https://is1-ssl.mzstatic.com/image/thumb/Music/1/600x600bb.jpg",
    isrc: "BR1234567890", preview: track.attributes.previews[0].url });
  upstream = { data: [track] };
  assert.deepEqual(await request({ id: "101" }), [200, { tracks: result.tracks, next: null }]);
  upstream = { results: {} };
  assert.deepEqual(await request(query), [200, { tracks: [], next: null }]);
  upstream = { error: "dummy-secret" };
  status = 401;
  assert.deepEqual(await request(query), [502, { error: "catalog_unavailable" }]);
  status = 429;
  assert.equal((await request(query))[0], 429);
  assert.equal(calls, 5);
});
