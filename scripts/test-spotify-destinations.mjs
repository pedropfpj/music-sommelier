import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { createAppRuntimeTestContext } from "./app-runtime-test-harness.mjs";

const track = "https://open.spotify.com/track/" + "a".repeat(22);
const artist = "https://open.spotify.com/artist/" + "b".repeat(22);
const item = { song: "Sol / Lua", artist: "Banda & Cia", durationSec: 202 };
const hit = { ...item, spotifyTrackUrl: track, spotifyArtistUrl: artist };
const lookup = s => "https://open.spotify.com/search/" + encodeURIComponent(s);
const c = createAppRuntimeTestContext();

test("Spotify shortcuts only accept a direct link of the requested type", () => {
  for (const bad of ["https://open.spotify.com/", "https://spotify.link/abc",
    "https://open.spotify.com/search/old", "https://open.spotify.com/track/no",
    "https://open.spotify.com/album/"+ "1".repeat(22), track + "/extra", track.replace(".com/", ".com.example/")]) {
    const value = { ...item, spotifyTrackUrl: bad, spotifyUrl: bad, spotifyArtistUrl: bad };
    assert.equal(c.buildSpotifyTrackLink(value), lookup("Banda & Cia Sol / Lua"));
    assert.equal(c.buildSpotifyArtistLink(value), lookup("Banda & Cia"));
  }
  assert.equal(c.buildSpotifyTrackLink({ ...item, spotifyTrackUrl: artist }), lookup("Banda & Cia Sol / Lua"));
  assert.equal(c.buildSpotifyArtistLink({ ...item, spotifyArtistUrl: track }), lookup("Banda & Cia"));
  assert.equal(c.buildSpotifyTrackLink({ ...item, spotifyTrackUrl: lookup("old"), spotifyUrl: track.replace("/track/", "/intl-pt/track/") + "?si=z" }), track);
  assert.equal(c.buildSpotifyArtistLink({ ...item, spotifyArtistUrl: "spotify:artist:" + "b".repeat(22) }), artist);
  assert.equal(c.buildSpotifyTrackLink({ ...item, spotifyTrackUrl: track, spotifyUrl: track.slice(0,-1)+"c" }), lookup("Banda & Cia Sol / Lua"));
  assert.equal(c.buildSpotifyTrackLink({}), "");
  assert.equal(c.likedTrackHistoryEntry({ ...item, style: "rock", spotifyUrl: lookup("old") }).spotifyUrl, lookup("Banda & Cia Sol / Lua"));
});

test("late, missing, partial or different recording matches cannot replace the active buttons", async () => {
  for (const fields of [{ artist: "Outra" }, { song: "Sol / Lua Live" }, { artist: "" }, { song: "" },
    { durationSec: 320 }, { id: "c".repeat(22) }, { spotifyTrackUrl: artist }, { is_playable: false }]) {
    assert.equal(c.applySpotifyApiTrack({ ...item }, { ...hit, ...fields }), false);
  }
  const current = { ...item };
  assert.equal(c.applySpotifyApiTrack(current, hit), true);
  assert.equal(c.buildSpotifyTrackLink(current), track);
  assert.equal(c.buildSpotifyArtistLink(current), artist);
  const d = createAppRuntimeTestContext();
  d.spotifyLink = {};
  d.currentRecommendation = current;
  let finish;
  d.resolveSpotifyTrackFromApi = () => new Promise(done => { finish = done; });
  d.renderSpotifyLinks = () => assert.fail("stale track overwrote newer links");
  const pending = d.hydrateSpotifyLinkForTrack(current);
  d.currentRecommendation = { artist: "Outra", song: "Nova" };
  finish(true);
  await pending;
});

test("all new songs use current metadata when no Spotify ID is available", () => {
  const dir = new URL("../data/", import.meta.url);
  let count = 0;
  for (const name of readdirSync(dir).filter(name => /-genre-reviewed-2026122[67]\.json$/.test(name))) {
    for (const { row } of JSON.parse(readFileSync(new URL(name,dir))).records) {
      assert.equal(c.buildSpotifyTrackLink(row), lookup([row.artist,row.song].join(" ").replace(/\s+/g," ").trim()));
      assert.equal(c.buildSpotifyArtistLink(row), lookup(row.artist.replace(/\s+/g," ").trim()));
      count++;
    }
  }
  assert.equal(count,560 + 544);
});

test("catalog search uses the provider IDs and skips unavailable results", async () => {
  const { runInNewContext } = await import("node:vm");
  const source = readFileSync(new URL("../lib/api/_spotify-search.js", import.meta.url), "utf8");
  const api = runInNewContext(source + "\n;({normalizeSpotifyTrack, fetchSpotifyTracks})", {
    module: {}, URLSearchParams, Buffer,
    require: () => ({
      envText: (key, fallback) => key.includes("CLIENT") ? "test" : fallback,
      trimText: (text, size) => text.trim().slice(0, size)
    }),
    fetch: async url => {
      if (url.startsWith("https://accounts.spotify.com/")) return { ok: true, json: async () => ({ access_token: "test", expires_in: 3600 }) };
      assert.equal(new URL(url).searchParams.get("market"), "BR");
      return { ok: true, json: async () => ({ tracks: { items: [raw] } }) };
    }
  });
  const raw = { name: item.song, id: "a".repeat(22), artists: [{ name: item.artist, id: "b".repeat(22) }],
    external_urls: {spotify: "https://open.spotify.com/"} };
  for (const field of [{id:"bad"}, {is_local:true}, {is_playable:false}, {restrictions:{reason:"market"}}])
    assert.equal(api.normalizeSpotifyTrack({ ...raw, ...field }), null);
  const [resolved] = await api.fetchSpotifyTracks({ ...item, limit:5 });
  assert.equal(resolved.spotifyTrackUrl, track);
  assert.equal(resolved.spotifyArtistUrl, artist);
});
