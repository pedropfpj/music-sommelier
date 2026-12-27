const { envText, requireMusicApi, enforceDurableMusicDailyLimit, parseBody, sendJson } = require("./_music-apis");

const feature = "apple-music-search";
const quota = { feature, dailyLimitEnv: "SONIC_APPLE_MUSIC_SEARCH_DAILY_LIMIT", defaultDailyLimit: 120, methods: ["POST"] };
const methods = ["GET", "POST"];
const idPattern = /^[1-9]\d{0,19}$/;
const limit = 25;
const text = value => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";

function safeUrl(value, host) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port && host.test(url.hostname)) return url;
  } catch {}
  return null;
}

function song(row, country) {
  const a = row?.attributes;
  if (row?.type !== "songs" || typeof row.id !== "string" || !idPattern.test(row.id) || !a || !text(a.name) || !text(a.artistName)) return null;
  const link = safeUrl(a.url, /^music\.apple\.com$/);
  const path = link?.pathname.match(/^\/([a-z]{2})\/(album|song)\/(?:[^/]+\/)?([1-9]\d{0,19})\/?$/);
  if (!path || path[1] !== country || (path[2] === "song" ? path[3] : link.searchParams.get("i")) !== row.id) return null;
  link.search = path[2] === "album" ? "?i=" + row.id : "";
  link.hash = "";
  const art = safeUrl(text(a.artwork?.url).replace(/\{[wh]\}/g, "600"), /^is\d+(-ssl)?\.mzstatic\.com$/);
  const preview = Array.isArray(a.previews) && a.previews.map(p => safeUrl(p?.url, /^audio-ssl\.itunes\.apple\.com$/))
    .find(u => /^\/itunes-assets\/AudioPreview[^/]*\/.+\.m4a$/i.test(u?.pathname));
  if (!art || !preview || /%7[bd]/i.test(art.href)) return null;
  const artists = row.relationships?.artists?.data;
  return {
    id: row.id, artist: text(a.artistName), song: text(a.name), link: link.href,
    artistIds: Array.isArray(artists) ? artists.filter(r => r?.type === "artists" && idPattern.test(r.id)).map(r => String(r.id)) : [],
    genre: Array.isArray(a.genreNames) ? text(a.genreNames.find(g => g !== "Music" && g !== "Música")) : "",
    isrc: /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(a.isrc) ? a.isrc.toUpperCase() : "",
    cover: art.href, preview: preview.href
  };
}

module.exports = async function appleMusicSearch(req, res) {
  if (!requireMusicApi(req, res, { feature, methods, enabledEnv: "SONIC_APPLE_MUSIC_ENABLED",
    defaultEnabled: true, allowGlobalFallback: false, budgetOnStart: false })) return;
  res.setHeader("Cache-Control", "private, no-store");
  const reply = (status, payload) => sendJson(req, res, status, payload, [...methods, "OPTIONS"]);
  const token = envText("SONIC_APPLE_MUSIC_DEVELOPER_TOKEN");
  const country = envText("SONIC_APPLE_MUSIC_STOREFRONT", "br").toLowerCase();
  const enabled = Boolean(token && /^[a-z]{2}$/.test(country));
  if (req.method === "GET") return reply(200, { enabled });
  if (!enabled) return reply(503, { error: "catalog_unconfigured" });
  const { term, offset = 0, id } = parseBody(req) || {};
  const lookup = id !== undefined;
  if (lookup ? typeof id !== "string" || !idPattern.test(id) || term !== undefined :
      text(term).length < 2 || text(term).length > 120 || !Number.isInteger(offset) || offset < 0 || offset > 975) {
    return reply(400, { error: "invalid_search" });
  }
  if (!await enforceDurableMusicDailyLimit(req, res, quota)) return;
  const url = new URL("https://api.music.apple.com/v1/catalog/" + country + (lookup ? "/songs/" + id : "/search"));
  if (!lookup) url.search = new URLSearchParams({ term: text(term), types: "songs", limit, offset });
  try {
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token, Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(5500)
    });
    if (!response.ok) return reply(response.status === 429 ? 429 : 502, { error: "catalog_unavailable" });
    const payload = await response.json();
    const page = lookup ? payload : payload.results?.songs;
    if ((!lookup && !payload.results) || (page && !Array.isArray(page.data))) throw new Error("invalid_catalog");
    const rows = (page?.data || []).slice(0, limit);
    const tracks = rows.map(r => song(r, country)).filter(t => t && (!lookup || t.id === id));
    // Only advance inside this fixed catalog endpoint. Never follow provider URLs.
    const next = offset + rows.length;
    return reply(200, { tracks, next: !lookup && rows.length && page.next && next <= 975 ? next : null });
  } catch {
    return reply(502, { error: "catalog_unavailable" });
  }
};
