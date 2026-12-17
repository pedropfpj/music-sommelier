const { enforceDurableMusicDailyLimit, envInt, envText, parseBody, requireMusicApi, sendJson, trimText } = require("../lib/api/_music-apis");

const { readProviderJson } = require("../lib/api/_provider-json");

const TOKEN_URL = "https://secure.soundcloud.com/oauth/token";
const TRACKS_URL = "https://api.soundcloud.com/tracks";
const SOUNDCLOUD_SOURCE_DETAIL = {
  name: "SoundCloud",
  provider: "SoundCloud API",
  dataType: "track search result, public permalink and optional preview transcoding",
  url: "https://developers.soundcloud.com/docs/api",
  license: "SoundCloud API Terms of Use",
  attribution: "Track metadata from the SoundCloud API."
};
let cachedToken = null;

function safeLimit(value, fallback = 12) {
  const parsed = Number.parseInt(String(value || ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.min(50, parsed));
}

function parseBpmFromText(...values) {
  const text = values.filter(Boolean).join(" ");
  const explicit = text.match(/\b([1-2]\d{2}|9\d)\s*bpm\b/i);
  if (explicit) return Number(explicit[1]) || 0;
  const bracketed = text.match(/(?:^|\D)([1-2]\d{2})(?=\D|$)/);
  const parsed = Number(bracketed?.[1] || 0);
  return parsed >= 80 && parsed <= 240 ? parsed : 0;
}

function cleanTitle(value = "") {
  return trimText(value, 160)
    .replace(/\s+\|\s+free\s+download.*$/i, "")
    .replace(/\s+\[\s*free\s+download\s*\].*$/i, "")
    .replace(/\s+\(\s*free\s+download\s*\).*$/i, "")
    .trim();
}

// Only the API hosts may receive OAuth. A signed media URL is for the
// browser, never an authenticated server fetch. Keep its query intact.
const API_HOSTS = new Set(["api.soundcloud.com", "api-v2.soundcloud.com"]);
function soundCloudUrl(value, kind) {
  if (typeof value !== "string" || value.length > 8192) return "";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    if (kind === "api") return API_HOSTS.has(url.hostname) ? url.href : "";
    const belongsTo = domain => url.hostname === domain || url.hostname.endsWith("." + domain);
    return belongsTo("soundcloud.com") || (kind === "media" && belongsTo("sndcdn.com")) ? url.href : "";
  } catch {
    return "";
  }
}

function selectPlayableTranscoding(row) {
  const transcodings = Array.isArray(row?.media?.transcodings) ? row.media.transcodings : [];
  const playable = transcodings.filter((item) => soundCloudUrl(item?.url, "api"));
  if (!playable.length) return null;

  const progressiveMp3 = playable.find((item) => {
    const protocol = String(item?.format?.protocol || "").toLowerCase();
    const mime = String(item?.format?.mime_type || "").toLowerCase();
    return protocol === "progressive" && /mpeg|mp3/.test(mime);
  });
  if (progressiveMp3) return progressiveMp3;

  const progressive = playable.find((item) =>
    String(item?.format?.protocol || "").toLowerCase() === "progressive"
  );
  if (progressive) return progressive;

  // Most current SoundCloud tracks expose HLS rather than a progressive MP3.
  // iOS/WebKit plays the signed m3u8 URL natively, and retaining it also gives
  // the client enough evidence to fall back to the universal SoundCloud embed.
  return playable.find((item) =>
    String(item?.format?.protocol || "").toLowerCase() === "hls"
  ) || null;
}

async function resolvePreviewUrl(row, token, signal) {
  if (row?.streamable === false) return "";
  const transcoding = selectPlayableTranscoding(row);
  const endpoint = soundCloudUrl(transcoding?.url, "api");
  if (!endpoint) return "";

  try {
    const response = await fetch(endpoint, {
      redirect: "error", signal,
      headers: {
        Authorization: `OAuth ${token}`,
        Accept: "application/json"
      }
    });
    const payload = await readProviderJson(response, 64 * 1024);
    return soundCloudUrl(payload?.url, "media");
  } catch (_err) {
    return "";
  }
}

async function normalizeTrack(row, style, token, { resolvePreview = false, signal } = {}) {
  const user = row?.user || {};
  const publisherArtist = trimText(row?.publisher_metadata?.artist || "", 90);
  const userName = trimText(user.username || "", 90);
  const genre = trimText(row?.genre || "", 90);
  const tags = trimText(row?.tag_list || "", 220);
  const title = cleanTitle(row?.title || "");
  const artist = publisherArtist || userName;
  const permalink = soundCloudUrl(row?.permalink_url, "link");
  if (!title || !artist || !permalink) return null;

  const publisherLabel = row?.publisher_metadata?.p_line || row?.publisher_metadata?.label_name || "";
  const label = trimText(row?.label_name || publisherLabel || user.username || "SoundCloud", 90);
  const bpm = Number(row?.bpm) || parseBpmFromText(row?.title, row?.description, genre, tags);
  const durationMs = Number(row?.duration) || 0;
  const createdAt = String(row?.created_at || "").slice(0, 10);
  const releaseDate = String(row?.release_date || row?.display_date || createdAt || "").slice(0, 10);
  const previewUrl = resolvePreview ? await resolvePreviewUrl(row, token, signal) : "";

  return {
    id: String(row.id || permalink),
    title,
    song: title,
    artist,
    soundcloudUser: userName,
    publisherArtist,
    label,
    style,
    genre,
    tags,
    bpmExact: bpm > 0 ? bpm : 0,
    durationSec: durationMs > 0 ? Math.round(durationMs / 1000) : 0,
    releaseDate: releaseDate || "SoundCloud",
    previewUrl,
    preview: previewUrl,
    previewCandidates: previewUrl ? [previewUrl] : [],
    previewSource: previewUrl ? "soundcloud_transcoding" : "",
    previewResolved: Boolean(previewUrl),
    streamable: row?.streamable !== false,
    soundcloudTrackUrl: permalink,
    artworkUrl: soundCloudUrl(row.artwork_url, "media") || soundCloudUrl(user.avatar_url, "media"),
    description: trimText(row.description || "", 700),
    playbackCount: Number(row.playback_count) || 0,
    likesCount: Number(row.likes_count) || 0,
    source: "soundcloud_api",
    sourceDetails: [{
      ...SOUNDCLOUD_SOURCE_DETAIL,
      url: permalink
    }],
    attribution: {
      providers: ["SoundCloud"],
      line: "Track data: SoundCloud.",
      details: [{
        ...SOUNDCLOUD_SOURCE_DETAIL,
        url: permalink
      }]
    },
    soundcloudVerified: true,
    existenceVerified: true
  };
}

function soundCloudAttribution(tracks = []) {
  const details = [];
  tracks.forEach((track) => {
    const detail = Array.isArray(track?.sourceDetails) ? track.sourceDetails[0] : null;
    if (!detail) return;
    if (!details.some((item) => item.provider === detail.provider)) details.push(detail);
  });
  const providers = Array.from(new Set(details.map((detail) => detail.name || detail.provider).filter(Boolean)));
  return {
    providers,
    line: providers.length ? `Track data: ${providers.join(", ")}.` : "",
    details
  };
}

async function getSoundCloudToken(signal) {
  const now = Date.now();
  if (cachedToken?.value && cachedToken.expiresAt > now + 30000) return cachedToken.value;

  const clientId = envText("SOUNDCLOUD_CLIENT_ID");
  const clientSecret = envText("SOUNDCLOUD_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    const error = new Error("missing_soundcloud_credentials");
    error.statusCode = 503;
    throw error;
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch(TOKEN_URL, {
    redirect: "error", signal,
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json"
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }).toString()
  });

  const payload = await readProviderJson(response, 64 * 1024);
  if (typeof payload?.access_token !== "string" || !payload.access_token) {
    const error = new Error("soundcloud_auth_failed");
    error.statusCode = response.status >= 400 && response.status <= 599 ? response.status : 502;
    throw error;
  }

  const expiresIn = Math.max(60, Number(payload.expires_in) || 3600);
  cachedToken = {
    value: payload.access_token,
    expiresAt: now + (expiresIn * 1000) - 60000
  };
  return cachedToken.value;
}

async function fetchSoundCloudTracks({ query, style, limit, previewResolveLimit: requestedPreviewResolveLimit = null }) {
  const signal = AbortSignal.timeout(8000);
  const token = await getSoundCloudToken(signal);
  const requestedLimit = Number.parseInt(String(requestedPreviewResolveLimit ?? ""), 10);
  const previewResolveLimit = envInt(
    "SONIC_SOUNDCLOUD_PREVIEW_RESOLVE_LIMIT",
    Number.isFinite(requestedLimit)
      ? Math.max(0, Math.min(20, requestedLimit))
      : Math.min(Number(limit) || 16, 16),
    0,
    20
  );
  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
    linked_partitioning: "0"
  });

  const response = await fetch(`${TRACKS_URL}?${params.toString()}`, {
    redirect: "error", signal,
    headers: {
      Authorization: `OAuth ${token}`,
      Accept: "application/json"
    }
  });

  const payload = await readProviderJson(response, 2 * 1024 * 1024);
  if (!payload) {
    const error = new Error("soundcloud_search_failed");
    error.statusCode = response.status >= 400 && response.status <= 599 ? response.status : 502;
    throw error;
  }

  const rawRows = Array.isArray(payload) ? payload : Array.isArray(payload.collection) ? payload.collection : [];
  const tracks = (await Promise.all(
    rawRows.slice(0, limit).map((row, index) => normalizeTrack(row, style, token, {
      signal, resolvePreview: index < previewResolveLimit
    }))
  )).filter(Boolean);

  return tracks;
}

module.exports = async function handler(req, res) {
  if (!requireMusicApi(req, res, {
    methods: ["POST"],
    feature: "soundcloud-search",
    enabledEnv: "SONIC_SOUNDCLOUD_ENABLED",
    defaultEnabled: true,
    allowGlobalFallback: false,
    dailyLimitEnv: "SONIC_SOUNDCLOUD_SEARCH_DAILY_LIMIT",
    defaultDailyLimit: 80,
    budgetOnStart: false
  })) return;

  if (!await enforceDurableMusicDailyLimit(req, res, {
    feature: "soundcloud-search",
    dailyLimitEnv: "SONIC_SOUNDCLOUD_SEARCH_DAILY_LIMIT",
    defaultDailyLimit: 80,
    methods: ["POST"]
  })) return;

  const body = parseBody(req);
  const query = trimText(body.query, 140);
  const style = trimText(body.style, 80);
  const limit = safeLimit(body.limit, envInt("SONIC_SOUNDCLOUD_SEARCH_LIMIT", 12, 1, 50));
  const requestedPreviewResolveLimit = Number.parseInt(String(body.previewResolveLimit || ""), 10);

  if (!query) {
    sendJson(req, res, 400, { error: "missing_query" });
    return;
  }

  try {
    const tracks = await fetchSoundCloudTracks({ query, style, limit, previewResolveLimit: requestedPreviewResolveLimit });
    sendJson(req, res, 200, {
      ok: true,
      source: "soundcloud",
      attribution: soundCloudAttribution(tracks),
      query,
      style,
      count: tracks.length,
      tracks
    });
  } catch (error) {
    // Never relay raw transport or provider messages to the browser.
    const known = ["missing_soundcloud_credentials", "soundcloud_auth_failed", "soundcloud_search_failed"].includes(error?.message);
    sendJson(req, res, known ? error.statusCode : 502, {
      error: known ? error.message : "soundcloud_search_failed"
    });
  }
};
