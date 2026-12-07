import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const handlerPath = require.resolve("../lib/api/_discover-trends.js");
const recordingId = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const releaseId = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb";
const previewUrl = "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/aa/bb/cc/demo/sample.m4a";
const artworkUrl = "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/example/cover.jpg/100x100bb.jpg";

function appleSong(id, properties = {}) {
  return {
    kind: "song", trackId: id, trackName: "Exact", artistName: "Artist", collectionName: "Album",
    trackViewUrl: `https://music.apple.com/br/song/${id}`, previewUrl, trackTimeMillis: 123000,
    collectionId: 50, trackNumber: 2, discNumber: 1, ...properties
  };
}

function listenBrainzChart() {
  return {
    payload: {
      from_ts: 1697000000, to_ts: 1698000000, last_updated: 1698000000,
      recordings: [{
        recording_mbid: recordingId, track_name: "Exact", artist_name: "Artist",
        release_name: "Album", caa_release_mbid: releaseId, listen_count: 100
      }]
    }
  };
}

async function request(t, period, upstream) {
  delete require.cache[handlerPath];
  t.mock.method(globalThis, "fetch", async (href, options) => Response.json(await upstream(new URL(href), options)));
  let payload;
  const response = {
    setHeader() {},
    end(value) { payload = JSON.parse(value); }
  };
  await require(handlerPath)({ method: "GET", query: { period }, headers: {} }, response);
  assert.equal(response.statusCode, 200);
  return payload.tracks;
}

test("a daily ranking only uses the exact iTunes ID and Apple's preview host", async t => {
  const tracks = await request(t, "day", url => {
    if (url.hostname === "rss.marketingtools.apple.com") {
      return { feed: {
        updated: "2026-12-06",
        results: ["100", "102"].map(id => ({ id, name: "Exact", artistName: "Artist", url: `https://music.apple.com/br/song/${id}` }))
      } };
    }
    assert.equal(url.hostname, "itunes.apple.com");
    assert.equal(url.searchParams.get("id"), "100,102");
    return { results: [
      appleSong(100, { previewUrl: previewUrl.replace(".com/", ".com.invalid/") }),
      appleSong(101), appleSong(102)
    ] };
  });
  assert.deepEqual(tracks.map(track => [track.id, track.previewStatus, track.previewTrackId]), [
    ["100", "unavailable", undefined], ["102", "available", "102"]
  ]);
  assert.equal(tracks[1].previewSource, "iTunes");
  assert.equal(tracks[1].previewUrl, previewUrl);
});

async function alternateReleaseCase(t, ambiguous) {
  const tracks = await request(t, "month", (url, options) => {
    if (url.hostname === "api.listenbrainz.org") return listenBrainzChart();
    if (url.hostname === "labs.api.listenbrainz.org") {
      assert.equal(options.method, "POST");
      assert.deepEqual(JSON.parse(options.body), [{ recording_mbid: recordingId }]);
      return [];
    }
    if (url.hostname === "musicbrainz.org") {
      if (url.pathname.includes("/release/")) return null;
      assert.equal(url.pathname, `/ws/2/recording/${recordingId}`);
      return {
        id: recordingId, title: "Exact", length: 123000, "artist-credit": [{ name: "Artist" }],
        releases: [
          { title: "Album", barcode: "123456789010", status: "Official", media: [{ format: "Vinyl" }] },
          { title: "Exact", barcode: "123456789011", status: "Official", media: [{ format: "Digital Media" }] },
          { title: "Exact", barcode: "123456789012", status: "Official", media: [{ format: "Digital Media" }] }
        ]
      };
    }
    assert.equal(url.hostname, "itunes.apple.com");
    const secondEdition = url.searchParams.get("upc") === "123456789012";
    assert.ok(secondEdition || url.searchParams.get("upc") === "123456789011");
    return { results: [
      appleSong(200, { collectionName: "Exact - Single", trackName: "Exact (Acoustic)" }),
      appleSong(201, { collectionName: "Exact - Single", artistName: "Tribute Artist" }),
      appleSong(202, { collectionName: "Exact - Single", trackTimeMillis: 135000 }),
      appleSong(secondEdition && ambiguous ? 206 : 203, { collectionName: "Exact - Single", artworkUrl100: artworkUrl })
    ] };
  });
  assert.equal(tracks[0].id, recordingId);
  assert.equal(tracks[0].releaseIds, undefined);
  return tracks[0];
}

test("an official later digital release can supply the exact ranked recording", async t => {
  const track = await alternateReleaseCase(t, false);
  assert.equal(track.previewStatus, "available");
  assert.equal(track.previewTrackId, "203");
  assert.equal(track.artworkUrl, "");
});

test("an ambiguous alternate release never substitutes another recording", async t => {
  const track = await alternateReleaseCase(t, true);
  assert.equal(track.previewStatus, "unavailable");
  assert.equal(track.previewUrl, undefined);
});

test("optional preview outages preserve the ranking", async t => {
  const [track] = await request(t, "quarter", url => {
    if (url.hostname === "api.listenbrainz.org") return listenBrainzChart();
    throw new Error("provider unavailable");
  });
  assert.equal(track.title, "Exact");
  assert.equal(track.previewStatus, "unavailable");
});

const comeOverMbid = "53b9351d-c7af-4755-9f16-5549bb91d125";
const normalMbid = "98faaa53-eb11-4a49-9b69-33262055efb7";
const comeOver = appleSong(6777857413, {
  trackName: "Come Over", artistName: "BTS", collectionName: "Come Over - Single",
  collectionId: 6777857411, trackTimeMillis: 178604, trackExplicitness: "notExplicit",
  artworkUrl100: `${artworkUrl}?unused=1`
});
const normal = appleSong(1868482080, {
  trackName: "NORMAL", artistName: "BTS", collectionName: "ARIRANG",
  collectionId: 1868481904, trackTimeMillis: 181649, trackExplicitness: "explicit",
  artworkUrl100: artworkUrl.replace("mzstatic.com/", "mzstatic.com.invalid/")
});

function btsChart() {
  const chart = listenBrainzChart();
  chart.payload.recordings = [
    { recording_mbid: comeOverMbid, track_name: "Come Over", caa_release_mbid: releaseId },
    { recording_mbid: normalMbid, track_name: "NORMAL", caa_release_mbid: recordingId }
  ].map(row => ({ ...row, artist_name: "BTS", release_name: "ARIRANG", listen_count: 100, caa_id: 321 }));
  return chart;
}

test("a cold quarterly chart can look up reviewed recordings without the release providers", async t => {
  const requests = [];
  const tracks = await request(t, "quarter", url => {
    requests.push(url.hostname);
    if (url.hostname === "api.listenbrainz.org") {
      assert.equal(url.searchParams.get("range"), "quarter");
      return btsChart();
    }
    assert.equal(url.hostname, "itunes.apple.com");
    assert.equal(url.searchParams.get("id"), "6777857413,1868482080");
    assert.equal(url.searchParams.get("country"), "br");
    return { results: [comeOver, normal] };
  });
  assert.deepEqual(requests, ["api.listenbrainz.org", "itunes.apple.com"]);
  assert.deepEqual(tracks.map(track => [track.id, track.previewStatus, track.previewTrackId]), [
    [comeOverMbid, "available", "6777857413"], [normalMbid, "available", "1868482080"]
  ]);
  assert.equal(tracks[0].artworkUrl, artworkUrl);
  assert.equal(tracks[0].artworkFallbackUrl, `https://coverartarchive.org/release/${releaseId}/321-250`);
  assert.equal(tracks[1].artworkUrl, `https://coverartarchive.org/release/${recordingId}/321-250`);
  assert.equal(tracks[1].artworkFallbackUrl, undefined);
});

test("reviewed recordings still reject a mismatched release or edited recording", async t => {
  const tracks = await request(t, "quarter", url => {
    if (url.hostname === "api.listenbrainz.org") return btsChart();
    if (url.hostname !== "itunes.apple.com") return null;
    return { results: [
      { ...comeOver, collectionId: 100 },
      { ...normal, trackExplicitness: "cleaned" },
      { ...normal, trackId: 1885720624, collectionId: 1885720384, trackTimeMillis: 184480 }
    ] };
  });
  assert.deepEqual(tracks.map(track => [track.id, track.previewStatus, track.previewUrl]), [
    [comeOverMbid, "unavailable", undefined], [normalMbid, "unavailable", undefined]
  ]);
});
