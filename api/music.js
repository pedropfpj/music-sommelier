const { sendJson } = require("../lib/api/_music-apis");

const handlers = {
  "access-context": require("../lib/api/_access-context"),
  "admin-analytics": require("../lib/api/_admin-analytics"),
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
  "universal-catalog": require("../lib/api/_universal-catalog"),
  "user-profile": require("../lib/api/_user-profile"),
  "privacy-requests": require("../lib/api/_privacy-requests"),
  waitlist: require("../lib/api/_waitlist")
};

function routeFromRequest(req) {
  const queryRoute = Array.isArray(req?.query?.route) ? req.query.route[0] : req?.query?.route;
  if (queryRoute) return String(queryRoute).trim();
  try {
    const url = new URL(req?.url || "", `https://${req?.headers?.host || "sonicsearch.app"}`);
    return String(url.searchParams.get("route") || "").trim();
  } catch (_error) {
    return "";
  }
}

module.exports = async function handler(req, res) {
  const route = routeFromRequest(req);
  const routeHandler = handlers[route];
  if (!routeHandler) {
    return sendJson(req, res, 404, {
      error: "music_route_not_found",
      route,
      availableRoutes: Object.keys(handlers)
    });
  }
  return routeHandler(req, res);
};
