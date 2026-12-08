const { requireMusicApi, sendJson, trimText } = require("./_music-apis");

const ranges = Object.freeze({ week: "this_week", month: "this_month", quarter: "quarter" });
const periods = new Set(["day", ...Object.keys(ranges)]);
const methods = ["GET", "OPTIONS"];
const chart = "https://rss.marketingtools.apple.com/api/v2/br/music/most-played/10/songs.json";
const storeChart = "https://itunes.apple.com/br/rss/topsongs/limit=10/json";
const recordings = "https://api.listenbrainz.org/1/stats/sitewide/recordings";
const appleMappings = "https://labs.api.listenbrainz.org/apple-music-id-from-mbid/json";
const appleLookup = "https://itunes.apple.com/lookup";
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const appleId = /^[1-9]\d{0,19}$/;
const dayMs = 86_400_000;
const displayLimit = 8;
const chartDeadlineMs = 10000;
const previewDeadlineMs = 6000;
const maxReleaseLookups = 3;
const maxAlternateRecordings = 2;
// Exact MusicBrainz recordings checked against the Brazilian iTunes catalog.
// Come Over's digital single and NORMAL's explicit edition need distinct release matches.
const reviewedAppleRecordings = {
  "53b9351d-c7af-4755-9f16-5549bb91d125": {
    artist: "BTS", title: "Come Over", trackId: "6777857413", collectionId: "6777857411",
    durationMs: 178604, explicitness: "notExplicit"
  },
  "98faaa53-eb11-4a49-9b69-33262055efb7": {
    artist: "BTS", title: "NORMAL", trackId: "1868482080", collectionId: "1868481904",
    durationMs: 181649, explicitness: "explicit"
  }
};
const cache = new Map();
const inFlight = new Map();
const releaseCache = new Map();
const inFlightReleases = new Map();
const recordingPreviewCache = new Map();
let nextMusicBrainzRequestAt = 0;

function safeAppleUrl(value, id) {
  try {
    const url = new URL(value);
    if (url.origin !== "https://music.apple.com" || url.username || url.password) return "";
    const songPath = /^\/br\/song\/(?:[^/]+\/)?(\d+)\/?$/.exec(url.pathname);
    if (songPath?.[1] === id) return `https://music.apple.com/br/song/${id}`;
    if (/^\/br\/album\//.test(url.pathname) && url.searchParams.get("i") === id) {
      return `${url.origin}${url.pathname}?i=${id}`;
    }
  } catch (_error) {}
  return "";
}

function safeAppleArtwork(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
        /^is\d+-ssl\.mzstatic\.com$/.test(url.hostname) && url.pathname.startsWith("/image/thumb/")) {
      url.search = "";
      url.hash = "";
      return url.href;
    }
  } catch (_error) {}
  return "";
}

function safeApplePreview(value) {
  try {
    const url = new URL(value);
    if (url.origin === "https://audio-ssl.itunes.apple.com" && !url.username && !url.password &&
        /^\/itunes-assets\/AudioPreview\d*\/[^?#]+\.m4a$/i.test(url.pathname)) {
      return url.origin + url.pathname + url.search;
    }
  } catch (_error) {}
  return "";
}

function availablePreview(id, previewUrl, previewTrackUrl) {
  return { previewStatus: "available", previewTrackId: id, previewUrl, previewTrackUrl, previewSource: "iTunes" };
}

function previewFromLookup(row) {
  const id = String(row?.trackId || "");
  if (row?.kind !== "song" || !appleId.test(id)) return null;
  const url = safeAppleUrl(row.trackViewUrl, id);
  const preview = safeApplePreview(row.previewUrl);
  if (!url || !preview) return null;
  const artworkUrl = safeAppleArtwork(row.artworkUrl100) || safeAppleArtwork(row.artworkUrl60);
  return { ...availablePreview(id, preview, url), artworkUrl };
}

function exactText(value) {
  return trimText(value, 250).normalize("NFKC").toLowerCase().replace(/\p{Pd}/gu, "-").replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ");
}

function uniqueTracks(rows, normalize) {
  const seen = new Set();
  const tracks = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const track = normalize(row);
    if (!track || seen.has(track.id)) continue;
    seen.add(track.id);
    tracks.push(track);
    if (tracks.length === displayLimit) break;
  }
  return tracks;
}

function appleChart(payload, source) {
  const feed = payload?.feed;
  const isStore = source === "itunes";
  const updated = Date.parse(isStore ? feed?.updated?.label : feed?.updated);
  const rows = isStore && Array.isArray(feed?.entry) ? feed.entry.map(entry => ({
    id: entry?.id?.attributes?.["im:id"],
    name: entry?.["im:name"]?.label,
    artistName: entry?.["im:artist"]?.label,
    url: entry?.id?.label,
    artworkUrl100: Array.isArray(entry?.["im:image"]) ? entry["im:image"].at(-1)?.label : "",
    preview: Array.isArray(entry?.link) ? entry.link.find(link => {
      const attributes = link?.attributes;
      return attributes?.rel === "enclosure" && attributes?.["im:assetType"] === "preview";
    })?.attributes?.href : ""
  })) : feed?.results;
  if (!Array.isArray(rows) || !Number.isFinite(updated)) throw new Error("invalid_apple_chart");
  const tracks = uniqueTracks(rows, row => {
    const id = trimText(row?.id, 25);
    const title = trimText(row?.name, 180);
    const artist = trimText(row?.artistName, 180);
    const url = appleId.test(id) && safeAppleUrl(row?.url, id);
    if (!url || !title || !artist) return null;
    const enclosure = isStore && safeApplePreview(row?.preview);
    return {
      id, title, artist, url, artworkUrl: safeAppleArtwork(row?.artworkUrl100), listenCount: null,
      ...(enclosure && availablePreview(id, enclosure, url))
    };
  });
  return { period: "day", source, updatedAt: new Date(updated).toISOString(), from: null, to: null, tracks };
}

function listenedTracks(period, data) {
  const payload = data?.payload;
  const from = Number(payload?.from_ts) * 1000;
  const end = Number(payload?.to_ts) * 1000;
  const updated = Number(payload?.last_updated) * 1000;
  if (!Array.isArray(payload?.recordings) || ![from, end, updated].every(time => Number.isFinite(time) && time > 0)) {
    throw new Error("invalid_listenbrainz_chart");
  }
  // The API uses an exclusive end, which can be the end of an ongoing month.
  // Its statistics cover completed UTC days, so use the latest available day.
  const lastDay = Math.min(end, Math.floor(updated / dayMs) * dayMs) - dayMs;
  const tracks = uniqueTracks(payload.recordings, row => {
    const id = String(row?.recording_mbid || "").toLowerCase();
    const artist = trimText(row?.artist_name, 180);
    const title = trimText(row?.track_name, 180);
    const listenCount = Number(row?.listen_count);
    if (!uuid.test(id) || !artist || !title || !Number.isSafeInteger(listenCount) || listenCount <= 0) return null;
    const release = String(row?.caa_release_mbid || "").toLowerCase();
    const recordingRelease = String(row?.release_mbid || "").toLowerCase();
    const art = String(row?.caa_id || "");
    const artworkUrl = uuid.test(release) && /^\d{1,20}$/.test(art)
      ? `https://coverartarchive.org/release/${release}/${art}-250` : "";
    return {
      id, title, artist, url: `https://listenbrainz.org/track/${id}/`, artworkUrl, listenCount,
      releaseIds: [...new Set([release, recordingRelease].filter(value => uuid.test(value)))],
      releaseName: trimText(row?.release_name, 180)
    };
  });
  return {
    period, source: "listenbrainz", updatedAt: new Date(updated).toISOString(),
    from: new Date(from).toISOString(), to: new Date(Math.max(from, lastDay)).toISOString(), tracks
  };
}

async function fetchChart(url, timeoutMs = 6500, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json", "User-Agent": "SonicSearch/1.0 (https://sonicsearch.app/)", ...options.headers
    },
    redirect: "error",
    signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs)
  });
  if (response.status === 204) return null;
  if (!response.ok) {
    const error = new Error("trends_provider_failed");
    error.status = response.status;
    throw error;
  }
  const contentType = response.headers?.get("content-type") || "";
  if (/^(?:text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
    // A provider can return an HTML challenge with HTTP 200. It is not chart data.
    const error = new Error("trends_provider_not_json");
    error.retryable = false;
    throw error;
  }
  return response.json();
}

async function lookupApple(params, signal) {
  const query = new URLSearchParams({ ...params, entity: "song", country: "br" });
  const data = await fetchChart(`${appleLookup}?${query}`, 3000, { signal });
  return Array.isArray(data?.results) ? data.results : [];
}

async function reviewedRecordingPreviews(recordings, signal) {
  if (!recordings.size) return new Map();
  const ids = [...recordings.values()].map(recording => recording.trackId);
  const rows = await lookupApple({ id: ids.join(",") }, signal);
  return new Map([...recordings].map(([id, recording]) => {
    const match = rows.find(row => String(row?.trackId) === recording.trackId &&
      String(row.collectionId) === recording.collectionId && row.trackExplicitness === recording.explicitness &&
      exactText(row.artistName) === exactText(recording.artist) && exactText(row.trackName) === exactText(recording.title) &&
      Math.abs(row.trackTimeMillis - recording.durationMs) <= 2000);
    return [id, previewFromLookup(match)];
  }));
}

async function directRecordingPreviews(tracks, signal) {
  if (!tracks.length) return new Map();
  const data = await fetchChart(appleMappings, 2500, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tracks.map(track => ({ recording_mbid: track.id }))),
    signal
  });
  const mappings = new Map();
  for (const row of Array.isArray(data) ? data : []) {
    const track = tracks.find(item => item.id === row?.recording_mbid);
    if (!track || exactText(track.artist) !== exactText(row.artist_name) ||
        exactText(track.title) !== exactText(row.track_name) || !track.releaseName ||
        exactText(track.releaseName) !== exactText(row.release_name)) continue;
    const ids = Array.isArray(row.apple_music_track_ids)
      ? row.apple_music_track_ids.filter(id => typeof id === "string" && appleId.test(id)).slice(0, 2) : [];
    if (ids.length) mappings.set(track.id, ids);
  }
  const ids = [...new Set([...mappings.values()].flat())];
  const candidates = ids.length ? await lookupApple({ id: ids.join(",") }, signal) : [];
  return new Map(tracks.map(track => {
    const matches = candidates.filter(row => mappings.get(track.id)?.includes(String(row?.trackId)) &&
      exactText(track.artist) === exactText(row.artistName) &&
      exactText(track.releaseName) === exactText(row.collectionName)).map(previewFromLookup).filter(Boolean);
    // The MBID mapping supplies the track identity even when iTunes localizes its title.
    return [track.id, matches.length === 1 ? matches[0] : null];
  }));
}

function saveProviderResult(cache, key, value, ttl, limit) {
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expiresAt: Date.now() + ttl });
}

async function fetchMusicBrainz(path, signal) {
  const now = Date.now();
  const delay = Math.max(0, nextMusicBrainzRequestAt - now);
  if (delay > 2500 || signal.aborted) return null;
  // MusicBrainz requests at most one API call per second.
  nextMusicBrainzRequestAt = now + delay + 1050;
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));
  return fetchChart(`https://musicbrainz.org/ws/2/${path}`, 2200, { signal });
}

function getMusicBrainz(path, signal) {
  return fetchMusicBrainz(path, signal).catch(error => {
    if (error.status === 503) return fetchMusicBrainz(path, signal);
    throw error;
  });
}

async function linkedRelease(id, signal) {
  const saved = releaseCache.get(id);
  if (saved?.expiresAt > Date.now()) return saved.value;
  if (inFlightReleases.has(id)) return inFlightReleases.get(id);
  const pending = (async () => {
    const released = await getMusicBrainz(`release/${id}?inc=recordings&fmt=json`, signal);
    if (released?.id !== id || released.status !== "Official" || !/^\d{12,14}$/.test(released.barcode || "")) {
      return null;
    }
    const rows = await lookupApple({ upc: released.barcode }, signal);
    const value = { released, rows };
    saveProviderResult(releaseCache, id, value, (rows.length ? 60 : 5) * 60 * 1000, 48);
    return value;
  })().catch(() => null).finally(() => inFlightReleases.delete(id));
  inFlightReleases.set(id, pending);
  return pending;
}

function onlyPreview(matches) {
  const unique = [...new Map(matches.map(preview => [preview.previewTrackId, preview])).values()];
  return unique.length === 1 ? unique[0] : null;
}

async function alternateDigitalPreview(track, signal) {
  const recording = await getMusicBrainz(`recording/${track.id}?inc=artist-credits+releases+media&fmt=json`, signal);
  const artists = recording?.["artist-credit"]?.map(credit => (credit.name || "") + (credit.joinphrase || "")).join("");
  if (recording?.id !== track.id || exactText(recording.title) !== exactText(track.title) ||
      exactText(artists) !== exactText(track.artist) || !recording.length) return null;
  const candidates = new Map();
  for (const release of Array.isArray(recording.releases) ? recording.releases : []) {
    if (release.status !== "Official" || !/^\d{12,14}$/.test(release.barcode || "") ||
        !release.media?.some(disc => disc.format === "Digital Media")) continue;
    const title = exactText(release.title);
    if (title === exactText(track.title) || title === exactText(track.releaseName)) {
      const priority = release.country === "BR" ? 0 : !release.country || release.country === "XW" ? 1 : 2;
      const previous = candidates.get(release.barcode);
      if (!previous || priority < previous.priority) candidates.set(release.barcode, { title, priority });
    }
  }
  // A single may come out after the ranked album edition and still carry the same recording MBID.
  const offers = [...candidates].sort((a, b) => a[1].priority - b[1].priority).slice(0, 2);
  const matches = await Promise.all(offers.map(async ([upc, { title }]) => {
    const rows = await lookupApple({ upc }, signal).catch(() => []);
    return rows.filter(row => exactText(row.trackName) === exactText(track.title) &&
      exactText(row.artistName) === exactText(track.artist) &&
      exactText(row.collectionName).replace(/ - (single|ep)$/, "") === title &&
      Math.abs(row.trackTimeMillis - recording.length) <= 2000
    ).map(previewFromLookup).filter(Boolean);
  }));
  return onlyPreview(matches.flat());
}

async function listenBrainzPreviews(tracks, signal) {
  const previews = new Map();
  for (const track of tracks) {
    const saved = recordingPreviewCache.get(track.id);
    if (saved?.expiresAt > Date.now()) previews.set(track.id, saved.value);
  }
  const missing = tracks.filter(track => !previews.has(track.id));
  if (!missing.length) return previews;
  const reviewed = new Map();
  for (const track of missing) {
    const recording = reviewedAppleRecordings[track.id];
    if (recording && exactText(track.artist) === exactText(recording.artist) && exactText(track.title) === exactText(recording.title)) {
      reviewed.set(track.id, recording);
    }
  }
  // Start the exact lookup without waiting for a MusicBrainz release slot or a warm chart cache.
  const verified = reviewedRecordingPreviews(reviewed, signal).catch(() => new Map());
  const direct = directRecordingPreviews(missing.filter(track => !reviewed.has(track.id)), signal).catch(() => new Map());
  const common = new Map();
  for (const { releaseIds: [id] } of missing) {
    if (id) common.set(id, (common.get(id) || 0) + 1);
  }
  // Concurrently resolve widely shared releases while ListenBrainz looks up individual MBIDs.
  const primary = [...common].filter(([, count]) => count > 1).sort((a, b) => b[1] - a[1])
    .slice(0, maxReleaseLookups).map(([id]) => id);
  const releases = new Map(await Promise.all(primary.map(async id => [id, await linkedRelease(id, signal)])));
  const [verifiedPreviews, directPreviews] = await Promise.all([verified, direct]);
  for (const [id, preview] of [...verifiedPreviews, ...directPreviews]) {
    if (preview) previews.set(id, preview);
  }
  for (const track of missing) {
    const preview = exactReleasePreview(track, releases.get(track.releaseIds[0]));
    if (preview && !previews.has(track.id)) previews.set(track.id, preview);
  }
  const missingFromRelease = missing.filter(track => !previews.has(track.id));
  const alternatives = await Promise.all(missingFromRelease.slice(0, maxAlternateRecordings).map(async track =>
    [track.id, await alternateDigitalPreview(track, signal).catch(() => null)]
  ));
  for (const [id, preview] of alternatives) {
    if (preview) previews.set(id, preview);
  }
  const missingFromDigital = missingFromRelease.filter(track => !previews.has(track.id));
  const extra = [...new Set(missingFromDigital.flatMap(track => track.releaseIds))].filter(id => !releases.has(id))
    .slice(0, maxReleaseLookups - primary.length);
  for (const [id, release] of await Promise.all(extra.map(async id => [id, await linkedRelease(id, signal)]))) {
    releases.set(id, release);
  }
  for (const track of missingFromDigital) {
    const preview = track.releaseIds.map(id => exactReleasePreview(track, releases.get(id))).find(Boolean);
    if (preview) previews.set(track.id, preview);
  }
  for (const track of missing) {
    if (previews.has(track.id)) {
      saveProviderResult(recordingPreviewCache, track.id, previews.get(track.id), 60 * 60 * 1000, 96);
    }
  }
  return previews;
}

function exactReleasePreview(track, releaseData) {
  const { released, rows } = releaseData || {};
  if (!released || !track.releaseName || exactText(track.releaseName) !== exactText(released.title)) return null;
  const positions = released.media?.flatMap(disc => (disc.tracks || []).filter(item =>
    item.recording?.id === track.id && exactText(item.title) === exactText(track.title)
  ).map(item => ({ disc: disc.position, position: item.position, duration: item.length })));
  if (positions?.length !== 1 || !positions[0].duration) return null;
  const [position] = positions;
  const versions = new Map(rows.filter(row => row?.wrapperType === "collection")
    .map(row => [row.collectionId, row.collectionExplicitness]));
  const edition = exactText(released.disambiguation);
  const preferredVersion = edition === "explicit" ? "explicit" : edition === "clean" ? "cleaned" : "";
  const matches = rows.filter(row => exactText(row.trackName) === exactText(track.title) &&
    exactText(row.artistName) === exactText(track.artist) && exactText(row.collectionName) === exactText(track.releaseName) &&
    row.discNumber === position.disc && row.trackNumber === position.position &&
    Math.abs(row.trackTimeMillis - position.duration) <= 2000 &&
    (!preferredVersion || versions.get(row.collectionId) === preferredVersion)
  ).map(previewFromLookup).filter(Boolean);
  return onlyPreview(matches);
}

async function addPreviews(data) {
  const { tracks, source } = data;
  const controller = new AbortController();
  const signal = controller.signal;
  let deadline;
  let previews = new Map();
  const enrich = async () => {
    if (tracks.length && source === "listenbrainz") return listenBrainzPreviews(tracks, signal);
    const found = new Map();
    if (tracks.some(track => !track.previewUrl)) {
      const ids = tracks.filter(track => !track.previewUrl).map(track => track.id);
      const rows = await lookupApple({ id: ids.join(",") }, signal);
      for (const row of rows) {
        const preview = previewFromLookup(row);
        if (preview && ids.includes(preview.previewTrackId)) found.set(preview.previewTrackId, preview);
      }
    }
    return found;
  };
  try {
    // Preview providers are optional. Neither malformed metadata nor an ignored
    // abort signal may discard or indefinitely hold the verified ranking.
    previews = await Promise.race([enrich(), new Promise(resolve => {
      deadline = setTimeout(() => { controller.abort(); resolve(new Map()); }, previewDeadlineMs);
    })]);
  } catch (_error) {
    previews = new Map();
  } finally {
    clearTimeout(deadline);
    controller.abort();
  }
  return {
    ...data,
    tracks: tracks.map(({ releaseIds, releaseName, ...track }) => {
      const { artworkUrl: verifiedArtwork, ...preview } = previews.get(track.id) || {};
      const result = { previewStatus: "unavailable", ...track, ...preview };
      if (data.period === "quarter" && verifiedArtwork) {
        if (track.artworkUrl) result.artworkFallbackUrl = track.artworkUrl;
        result.artworkUrl = verifiedArtwork;
      }
      return result;
    })
  };
}

async function loadChart(period) {
  if (period === "day") {
    const daily = await fetchChart(chart, 3500).then(data => appleChart(data, "apple_music")).catch(() => null);
    if (daily?.tracks.length) return daily;
    return appleChart(await fetchChart(storeChart), "itunes");
  }
  // Both attempts share a budget; optional previews have a separate 6s cap.
  // A cold request stays below the client's 18s deadline even after a retry.
  const signal = AbortSignal.timeout(chartDeadlineMs);
  const request = async range => {
    const data = await fetchChart(`${recordings}?range=${range}&count=12`, 6500, { signal });
    return data && listenedTracks(period, data);
  };
  let failed;
  try {
    const current = await request(ranges[period]);
    if (current?.tracks.length) return current;
  } catch (error) {
    if (error.retryable === false || (error.status && error.status < 500)) throw error;
    failed = error;
  }
  // Previous week/month are real statistics with their own explicit dates.
  // Quarter has no alternate range; retry it only after a transient failure.
  if (period === "week" || period === "month" || failed) {
    const previous = await request(period);
    if (previous) return previous;
  }
  if (failed) throw failed;
  return { period, source: "listenbrainz", updatedAt: null, from: null, to: null, tracks: [] };
}

async function getChart(period) {
  const saved = cache.get(period);
  const now = Date.now();
  if (saved?.expiresAt > now) return saved.data;
  if (inFlight.has(period)) return inFlight.get(period);
  const pending = loadChart(period).then(addPreviews).then(data => {
    const savedAt = Date.now();
    const duration = period === "day" ? 15 * 60 * 1000 : 60 * 60 * 1000;
    const complete = data.tracks.length && data.tracks.every(track => track.previewUrl);
    cache.set(period, { data, expiresAt: savedAt + (complete ? duration : 5 * 60 * 1000), savedAt });
    return data;
  }).catch(error => {
    if (saved?.data.tracks.length && now - saved.savedAt < dayMs) return { ...saved.data, stale: true };
    throw error;
  }).finally(() => inFlight.delete(period));
  inFlight.set(period, pending);
  return pending;
}

module.exports = async function handler(req, res) {
  if (!requireMusicApi(req, res, {
    methods: ["GET"], feature: "discover-trends", enabledEnv: "SONIC_DISCOVER_TRENDS_ENABLED",
    defaultEnabled: true, allowGlobalFallback: false, dailyLimitEnv: "SONIC_DISCOVER_TRENDS_DAILY_LIMIT", defaultDailyLimit: 240
  })) return;
  const period = req.query?.period ?? "day";
  if (!periods.has(period)) {
    sendJson(req, res, 400, { error: "invalid_trends_period" }, methods);
    return;
  }
  try {
    const result = await getChart(period);
    sendJson(req, res, 200, result, methods);
  } catch (error) {
    const reason = error.message === "trends_provider_not_json" ? "provider_not_json"
      : ["AbortError", "TimeoutError"].includes(error.name) ? "provider_timeout" : "provider_failed";
    // Do not log provider bodies, headers or request/account identifiers.
    console.warn("discover_trends_unavailable", { period, reason, status: Number(error.status) || null });
    sendJson(req, res, 503, { error: "trends_unavailable" }, methods);
  }
};
