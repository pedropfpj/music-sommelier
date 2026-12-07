const { requireMusicApi, sendJson, trimText } = require("./_music-apis");

const ranges = Object.freeze({ week: "this_week", month: "this_month", quarter: "quarter" });
const periods = new Set(["day", ...Object.keys(ranges)]);
const methods = ["GET", "OPTIONS"];
const chart = "https://rss.marketingtools.apple.com/api/v2/br/music/most-played/10/songs.json";
const storeChart = "https://itunes.apple.com/br/rss/topsongs/limit=10/json";
const recordings = "https://api.listenbrainz.org/1/stats/sitewide/recordings";
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const dayMs = 86_400_000;
const displayLimit = 8;
const cache = new Map();
const inFlight = new Map();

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
    artworkUrl100: Array.isArray(entry?.["im:image"]) ? entry["im:image"].at(-1)?.label : ""
  })) : feed?.results;
  if (!Array.isArray(rows) || !Number.isFinite(updated)) throw new Error("invalid_apple_chart");
  const tracks = uniqueTracks(rows, row => {
    const id = trimText(row?.id, 25);
    const title = trimText(row?.name, 180);
    const artist = trimText(row?.artistName, 180);
    const url = /^\d{1,20}$/.test(id) && safeAppleUrl(row?.url, id);
    if (!url || !title || !artist) return null;
    return { id, title, artist, url, artworkUrl: safeAppleArtwork(row?.artworkUrl100), listenCount: null };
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
    const art = String(row?.caa_id || "");
    const artworkUrl = uuid.test(release) && /^\d{1,20}$/.test(art)
      ? `https://coverartarchive.org/release/${release}/${art}-250` : "";
    return { id, title, artist, url: `https://listenbrainz.org/track/${id}/`, artworkUrl, listenCount };
  });
  return {
    period, source: "listenbrainz", updatedAt: new Date(updated).toISOString(),
    from: new Date(from).toISOString(), to: new Date(Math.max(from, lastDay)).toISOString(), tracks
  };
}

async function fetchChart(url, timeoutMs = 6500) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "SonicSearch/1.0 (https://sonicsearch.app/)" },
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (response.status === 204) return null;
  if (!response.ok) throw new Error("trends_provider_failed");
  return response.json();
}

async function loadChart(period) {
  if (period === "day") {
    const daily = await fetchChart(chart, 3500).then(data => appleChart(data, "apple_music")).catch(() => null);
    if (daily?.tracks.length) return daily;
    return appleChart(await fetchChart(storeChart), "itunes");
  }
  const request = range => fetchChart(`${recordings}?range=${range}&count=12`);
  const data = await request(ranges[period]);
  const current = data && listenedTracks(period, data);
  if (current?.tracks.length) return current;
  if (period === "week" || period === "month") {
    const previous = await request(period);
    if (previous) return listenedTracks(period, previous);
  }
  return { period, source: "listenbrainz", updatedAt: null, from: null, to: null, tracks: [] };
}

async function getChart(period) {
  const saved = cache.get(period);
  const now = Date.now();
  if (saved?.expiresAt > now) return saved.data;
  if (inFlight.has(period)) return inFlight.get(period);
  const pending = loadChart(period).then(data => {
    const savedAt = Date.now();
    const duration = period === "day" ? 15 * 60 * 1000 : 60 * 60 * 1000;
    cache.set(period, { data, expiresAt: savedAt + (data.tracks.length ? duration : 5 * 60 * 1000), savedAt });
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
  } catch (_error) {
    sendJson(req, res, 503, { error: "trends_unavailable" }, methods);
  }
};
