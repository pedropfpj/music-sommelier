import assert from "node:assert/strict";
import test from "node:test";
import { preparePlaylist, createPlaylist } from "../spotify-playlist.js";

const token = "only-for-the-offline-test";
const id = n => String(n).padStart(22, "A");
const saved = n => ({ artist: "Sonic", song: "Faixa " + n, spotifyUrl: "https://open.spotify.com/track/" + id(n) });
const search = "/v1/search";
const create = "/v1/me/playlists";
const items = playlistId => "/v1/playlists/" + playlistId + "/items";
const privatePlaylist = { name: "Músicas curtidas no Sonic Search", public: false };
const signal = () => new AbortController().signal;
const noop = () => {};
const ok = (body, status = 200) => Response.json(body, { status });
const denied = status => Response.json({ error: { status } }, { status });

// No network or Spotify account. Use Request/Response so header casing,
// query escaping, JSON bodies and cancellation behave as in a browser.
function spotify(t, reply) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const request = new Request(input, options);
    request.signal.throwIfAborted();
    const url = new URL(request.url);
    assert.equal(url.origin, "https://api.spotify.com");
    assert.equal(request.headers.get("authorization"), "Bearer " + token);
    assert(!request.url.includes(token));
    const call = { path: url.pathname, method: request.method, query: url.searchParams };
    if (request.method === "POST") {
      assert.match(request.headers.get("content-type") || "", /^application\/json/i);
      call.body = await request.json();
    }
    calls.push(call);
    return reply(call, calls.length);
  });
  return calls;
}

test("resolve likes by direct ID or precise search, report mistakes and deduplicate the resolved IDs", async t => {
  const matched = { artist: "A & B", song: "Céu + mar", spotifyUrl: "https://open.spotify.com/search/test" };
  const missing = { artist: "Sonic", song: "Pista" };
  const calls = spotify(t, ({ path, method, query }) => {
    assert.equal(path, search);
    assert.equal(method, "GET");
    assert.equal(query.get("type"), "track");
    assert.equal(query.get("limit"), "10");
    const q = query.get("q");
    const found = q.includes("Céu + mar");
    const song = found ? matched.song : missing.song + " (Live)";
    return ok({ tracks: { items: [{ type: "track", id: id(found ? 2 : 3), name: song,
      artists: [{ name: found ? matched.artist : missing.artist }] }] } });
  });
  const result = await preparePlaylist([saved(1), matched, saved(2), missing, saved(1)], token, signal(), noop);
  assert.deepEqual(result.ids, [id(1), id(2)]);
  assert.deepEqual(result.missing, [missing]);
  assert.equal(result.duplicates, 2);
  assert.equal(calls.length, 2);
  assert(calls.some(c => c.query.get("q").includes("Pista")));
});

test("each export creates its own private playlist and appends unique tracks in order, 100 at most", async t => {
  let serial = 1000;
  const calls = spotify(t, ({ path }) =>
    path === create ? ok({ id: id(++serial), public: false }, 201) : ok({ snapshot_id: "ok" }, 201));
  const ids = Array.from({ length: 205 }, (_, i) => id(i));
  const a = await createPlaylist([...ids, ids[1]], token, signal(), noop);
  const b = await createPlaylist([ids[0]], token, signal(), noop);
  assert.equal(a.id, id(1001));
  assert.equal(a.added, 205);
  assert.equal(b.id, id(1002));
  assert.equal(b.added, 1);
  assert.deepEqual(calls.map(c => c.method), Array(6).fill("POST"));
  assert.deepEqual(calls.map(c => c.path), [create, items(a.id), items(a.id), items(a.id), create, items(b.id)]);
  assert.deepEqual(calls[0].body, privatePlaylist);
  assert.deepEqual(calls[4].body, privatePlaylist);
  const batches = calls.slice(1, 4).map(c => c.body.uris);
  assert.deepEqual(batches.map(b => b.length), [100, 100, 5]);
  assert.deepEqual(batches.flat(), ids.map(value => "spotify:track:" + value));
  assert.deepEqual(calls[5].body.uris, ["spotify:track:" + ids[0]]);
});

test("do not create an empty playlist or start a write with an invalid track ID", async t => {
  const calls = spotify(t, () => ok({ id: id(900) }, 201));
  for (const ids of [[], ["bad"], [id(3), "spotify:track:" + id(4)], ["../bad"]]) {
    await assert.rejects(() => createPlaylist(ids, token, signal(), noop));
  }
  assert.equal(calls.length, 0);
});

for (const status of [403, 429]) {
  test("propagate HTTP " + status + " from search and creation without creating alternative playlists", async t => {
    const calls = spotify(t, () => denied(status));
    await assert.rejects(() => preparePlaylist([{ artist: "Teste", song: "Lua" }], token, signal(), noop));
    await assert.rejects(() => createPlaylist([id(6)], token, signal(), noop));
    assert.deepEqual(calls.map(c => c.path), [search, create]);
  });
}

test("report the created playlist and only confirmed batches on a later failure, with no replay", async t => {
  const playlistId = id(999);
  const calls = spotify(t, (_, n) =>
    n === 1 ? ok({ id: playlistId, public: false }, 201) : n === 2 ? ok({ snapshot_id: "1" }, 201) : denied(429));
  const ids = Array.from({ length: 206 }, (_, i) => id(i));
  await assert.rejects(() => createPlaylist(ids, token, signal(), noop), { playlistId, added: 100 });
  assert.deepEqual(calls.map(c => c.path), [create, items(playlistId), items(playlistId)]);
});

test("a lost response to a write is never retried automatically", async t => {
  const playlistId = id(1000);
  const calls = spotify(t, ({ path }) => {
    if (path === create) return ok({ id: playlistId, public: false }, 201);
    throw new TypeError("offline");
  });
  await assert.rejects(() => createPlaylist([id(1)], token, signal(), noop), { playlistId, added: 0 });
  assert.deepEqual(calls.map(c => c.path), [create, items(playlistId)]);
});

test("honor cancellation before search or playlist creation", async t => {
  const calls = spotify(t, () => ok({ id: id(10) }, 201));
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(() => preparePlaylist([{ artist: "Sonic", song: "Pista" }], token, stop.signal, noop));
  await assert.rejects(() => createPlaylist([id(1)], token, stop.signal, noop));
  assert.equal(calls.length, 0);
});

test("cancellation after the first confirmed 100 stops before the next batch", async t => {
  const stop = new AbortController();
  const playlistId = id(560);
  const calls = spotify(t, ({ path }) =>
    path === create ? ok({ id: playlistId, public: false }, 201) : ok({ snapshot_id: "saved" }, 201));
  const progress = [];
  const onProgress = (done, total) => { progress.push([done, total]); stop.abort(); };
  const ids = Array.from({ length: 150 }, (_, i) => id(i));
  await assert.rejects(() => createPlaylist(ids, token, stop.signal, onProgress), { playlistId, added: 100 });
  assert.deepEqual(progress, [[100, 150]]);
  assert.deepEqual(calls.map(c => c.path), [create, items(playlistId)]);
});

test("never send likes to an unexpectedly public or malformed playlist", async t => {
  const calls = spotify(t, (_, n) => ok(n === 1 ? { id: id(55), public: true } : { id: "../bad" }, 201));
  await assert.rejects(() => createPlaylist([id(1)], token, signal(), noop));
  await assert.rejects(() => createPlaylist([id(2)], token, signal(), noop));
  assert.deepEqual(calls.map(c => c.path), [create, create]);
});

test("a successful HTTP status without a snapshot is not a confirmed batch", async t => {
  const playlistId = id(680);
  const calls = spotify(t, ({ path }) => ok(path === create ? { id: playlistId, public: false } : {}, 201));
  await assert.rejects(() => createPlaylist([id(1)], token, signal(), noop), { playlistId, added: 0 });
  assert.deepEqual(calls.map(c => c.path), [create, items(playlistId)]);
});

test("a replayed creation response must never append to the first playlist", async t => {
  const playlistId = id(440);
  const calls = spotify(t, ({ path }) => path === create
    ? ok({ id: playlistId, public: false }, 201) : ok({ snapshot_id: "saved" }, 201));
  await createPlaylist([id(5)], token, signal());
  await assert.rejects(() => createPlaylist([id(5)], token, signal()), { kind: "unconfirmed" });
  assert.deepEqual(calls.map(c => c.path), [create, items(playlistId), create]);
});
