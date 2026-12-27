import test from "node:test";
import assert from "node:assert/strict";
import { spotifyTrackId, spotifyQuery, selectSpotifyTrack } from "../spotify-match.js";

const id = "4AABcdefghij0123456789";
const other = id.replace("4", "9");
const isrc = "BRABC2101234";
const song = { artist: "Ana Luz", song: "Céu", spotifyUrl: "https://open.spotify.com/search/Ana%20Luz" };
const hit = { id, type: "track", name: "Ceu", artists: [{ name: "ANA LUZ" }], external_ids: { isrc } };

test("accept saved Spotify track links, country prefixes and URIs only", () => {
  const url = "https://open.spotify.com/track/" + id;
  for (const spotifyUrl of [url, "https://open.spotify.com/intl-pt/track/" + id + "?si=x", "spotify:track:" + id]) {
    assert.equal(spotifyTrackId({ ...song, spotifyUrl }), id);
  }
  assert.equal(spotifyTrackId({ ...song, spotifyTrackUrl: url }), id);
  assert.equal(spotifyTrackId({ spotifyUrl: url, spotifyVerified: false }), "");
  assert.equal(spotifyTrackId({ spotifyUrl: url, spotifyTrackUrl: "spotify:track:" + other }), "");
  for (const spotifyUrl of [song.spotifyUrl, url + "X", url.slice(0,-1), url + "/suffix",
    url.replace("track", "artist"), url.replace("track", "playlist"), url.replace(".com", ".com.invalid"),
    url.replace(".com", ".com@elsewhere.invalid"), "https://example.org/?track=" + url, null]) {
    assert.equal(spotifyTrackId({ spotifyUrl }), "");
  }
});

test("query a normalized ISRC or use bounded quoted track and lead artist fields", () => {
  assert.equal(spotifyQuery({ ...song, isrc: "br-abc-21-01234" }), "isrc:" + isrc);
  assert.equal(spotifyQuery({ ...song, isrc: "bad" }), 'track:"Céu" artist:"Ana Luz"');
  assert.equal(spotifyQuery({ ...song, artist: "Ana Luz & Sofía" }), 'track:"Céu" artist:"Ana Luz"');
  assert.equal(spotifyQuery({ ...song, song: 'Céu"\n artist:"Ana*' }), 'track:"Céu artist Ana" artist:"Ana Luz"');
  assert.equal(spotifyQuery({}), "");
  assert(spotifyQuery({ song: "a".repeat(300), artist: "b".repeat(300) }).length < 250);
});

test("require the requested version and exact artist, even behind earlier near matches", () => {
  const bad = [{ name: "Céu - Live" }, { name: "Céu (Radio Edit)" }, { name: "Céu Remix" },
    { artists: [{ name: "Ana Luz Jr" }] }, { artists: [{name: "Dani"}, ...hit.artists] }];
  const rejected = bad.map(entry => ({ ...hit, id: other, ...entry }));
  assert.equal(selectSpotifyTrack(song, rejected), "");
  assert.equal(selectSpotifyTrack(song, [...rejected, hit]), id);
  const remix = { ...song, song: "Céu (A.R. Remix)" };
  assert.equal(selectSpotifyTrack(remix, [hit,{ ...hit, id: other, name: "Ceu - A.R. Remix" }]), other);
  const duet = { ...song, artist: "Ana Luz & Sofía" };
  assert.equal(selectSpotifyTrack(duet, [hit]), "");
  assert.equal(selectSpotifyTrack(duet, [{ ...hit, artists: [...hit.artists, { name: "Sofia" }] }]), id);
});

test("only collapse multiple Spotify records that share the recording identity", () => {
  const compilation = { ...hit, id: other };
  const rerecording = { ...compilation, external_ids: { isrc: "GBABC2301234" } };
  assert.equal(selectSpotifyTrack(song, [hit, compilation]), id);
  assert.equal(selectSpotifyTrack(song, [hit, rerecording]), "");
  assert.equal(selectSpotifyTrack(song, [hit, { ...compilation, external_ids: {} }]), "");
  assert.equal(selectSpotifyTrack({ ...song, isrc }, [rerecording, hit]), id);
  assert.equal(selectSpotifyTrack({ ...song, isrc }, [rerecording]), "");
});

test("skip missing, restricted, non-track and malformed results", () => {
  assert.equal(selectSpotifyTrack(song, null), "");
  assert.equal(selectSpotifyTrack(null, [hit]), "");
  for (const bad of [{ id: "" }, { id: "spotify:track:" + id }, { type: "episode" },
    { is_playable: false }, { restrictions: { reason: "market" } }, { is_local: true }, { artists: [] }]) {
    assert.equal(selectSpotifyTrack(song, [null, { ...hit, ...bad }]), "");
  }
});
