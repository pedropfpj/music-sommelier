const { sendJson } = require("../lib/api/_music-apis");
const { rateLimitClientKey } = require("../lib/api/_request-security");

const handlers = {
  "access-context": require("../lib/api/_access-context"),
  "admin-analytics": require("../lib/api/_admin-analytics"),
  "apple-music-search": require("../lib/api/_apple-music-search"),
  "artist-profile": require("../lib/api/_artist-profile"),
  "authorized-audio": require("../lib/api/_authorized-audio"),
  "authorized-catalog": require("../lib/api/_authorized-catalog"),
  "beta-access": require("../lib/api/_beta-access"),
  "beta-events": require("../lib/api/_beta-events"),
  comments: require("../lib/api/_comments"),
  community: require("../lib/api/_community"),
  "cover-art": require("../lib/api/_cover-art"),
  "daily-radar": require("../lib/api/_daily-radar"),
  "deezer-preview": require("../lib/api/_deezer-preview"),
  "discover-trends": require("../lib/api/_discover-trends"),
  "discovery-exposure": require("../lib/api/_discovery-exposure"),
  "event-radar": require("../lib/api/_event-radar"),
  friends: require("../lib/api/_friends"),
  "lastfm-artist": require("../lib/api/_lastfm-artist"),
  "music-universes": require("../lib/api/_music-universes"),
  "news-editor": require("../lib/api/_news-editor"),
  "news-feed": require("../lib/api/_news-feed"),
  "news-translate": require("../lib/api/_news-translate"),
  "opening-slot": require("../lib/api/_opening-slot"),
  "radio-browser": require("../lib/api/_radio-browser"),
  "spotify-search": require("../lib/api/_spotify-search"),
  "track-insight": require("../lib/api/_track-insight"),
  "track-metadata": require("../lib/api/_track-metadata"),
  "tv-sets": require("../lib/api/_tv-sets"),
  "universal-catalog": require("../lib/api/_universal-catalog"),
  "user-profile": require("../lib/api/_user-profile"),
  "privacy-requests": require("../lib/api/_privacy-requests"),
  waitlist: require("../lib/api/_waitlist")
};

// Keep short bursts isolated per instance and route, alongside the durable
// feature quotas. Discovery, playback, public feeds and preflight stay out.
const burstRules = new Map([
  ["apple-music-search", { methods: ["POST"], limit: 10 }],
  ["admin-analytics", { methods: ["GET"], limit: 12 }],
  ["news-editor", { methods: ["POST", "PATCH"], limit: 12 }],
  ["beta-access", { methods: ["POST"], limit: 6 }],
  ["privacy-requests", { methods: ["POST"], limit: 4 }],
  ["waitlist", { methods: ["POST"], limit: 4 }]
]);
const burstWindows = new Map();
const WINDOW_MS = 15000;
const MAX_WINDOWS = 2048;

function retryAfterSeconds(req, route) {
  const rule = burstRules.get(route);
  if (!rule?.methods.includes(req.method)) return 0;
  const clientKey = rateLimitClientKey(req);
  if (!clientKey) return 0; // Never merge clients with unknown addresses.
  const key = `${route}:${clientKey}`;
  const now = Date.now();
  const current = burstWindows.get(key);
  if (!current || current.until <= now) {
    // Insertion order is expiration order. Bound memory without scanning.
    burstWindows.delete(key);
    if (burstWindows.size >= MAX_WINDOWS) burstWindows.delete(burstWindows.keys().next().value);
    burstWindows.set(key, { until: now + WINDOW_MS, count: 1 });
    return 0;
  }
  if (current.count >= rule.limit) return Math.ceil((current.until - now) / 1000);
  current.count++;
  return 0;
}

function routeFromRequest(req) {
  // Vercel rewrites may set query.route without changing the original URL.
  // Both representations must agree when present.
  const query = req?.query;
  const route = query && Object.hasOwn(query, "route") ? query.route : undefined;
  if (route !== undefined && typeof route !== "string") return "";
  const url = req?.url;
  if (typeof url === "string" && url.includes("?")) {
    const values = new URLSearchParams(url.slice(url.indexOf("?") + 1)).getAll("route");
    if (values.length > 1) return "";
    if (values.length === 1) return route === undefined || route === values[0] ? values[0] : "";
  }
  return route || "";
}

module.exports = async function handler(req, res) {
  const route = routeFromRequest(req);
  if (!Object.hasOwn(handlers, route) || typeof handlers[route] !== "function") {
    return sendJson(req, res, 404, { error: "music_route_not_found" });
  }
  const retryAfter = retryAfterSeconds(req, route);
  if (retryAfter) {
    res.setHeader("Retry-After", String(retryAfter));
    res.setHeader("Cache-Control", "private, no-store");
    return sendJson(req, res, 429, { ok: false, error: "too_many_attempts" }, [req.method, "OPTIONS"]);
  }
  return handlers[route](req, res);
};
