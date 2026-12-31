const { requireMusicApi, sendJson } = require("./_music-apis");

// Only these channel/series pairs qualify. No client-supplied URLs, IDs,
// credentials or listening history leave the app. Never request media.
const YOUTUBE = "https://www.youtube.com";
const { sources, eligibleFeed } = require("../../sonic-tv-program");

async function read(url, signal, maxBytes) {
  const res = await fetch(url, { redirect: "error", credentials: "omit", signal });
  if (!res.ok || Number(res.headers.get("content-length")) > maxBytes) {
    await res.body?.cancel();
    return "";
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of res.body) {
    bytes += chunk.length;
    if (bytes > maxBytes) return "";
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// Parse only the plain text fields in YouTube's Atom entries.
function field(entry, tag) {
  const text = entry.match(new RegExp("<" + tag + ">([^<]*)</" + tag + ">"))?.[1] || "";
  const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (_, key) => entities[key]).trim();
}

function candidates(xml, [channelId, expectedChannel, theme]) {
  const rows = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = field(entry, "yt:videoId");
    if (!/^[\w-]{11}$/.test(id) || field(entry, "id") !== "yt:video:" + id ||
        field(entry, "yt:channelId") !== channelId ||
        field(entry, "uri") !== YOUTUBE + "/channel/" + channelId ||
        !entry.includes('<link rel="alternate" href="' + YOUTUBE + '/watch?v=' + id + '"')) continue;

    // Skip fresh uploads and likely scheduled premieres, even with an iframe.
    const age = Date.now() - Date.parse(field(entry, "published"));
    const views = Number(entry.match(/<media:statistics views="(\d+)"/)?.[1]);
    if (!(age >= 86400000 && views >= 100)) continue;
    const title = field(entry, "title");
    const channel = field(entry, "name");
    if (channel !== expectedChannel ||
        /[<>\x00-\x1f]/.test(channel + title) ||
        !eligibleFeed({ title, channel, theme }, field(entry, "media:description"))) continue;
    rows.push({ id, theme, title, channel });
    if (rows.length === 3) break;
  }
  return rows;
}

// oEmbed confirms the public embed metadata, not playback in every region.
async function available({ id, title, channel }, signal) {
  const watch = YOUTUBE + "/watch?v=" + id;
  const json = await read(YOUTUBE + "/oembed?format=json&url=" + encodeURIComponent(watch), signal, 16384);
  if (!json) return false;
  const video = JSON.parse(json);
  const src = video.html?.match(/^<iframe\b[^>]*\ssrc="([^"]+)"/)?.[1];
  return video.type === "video" && video.provider_name === "YouTube" &&
    video.title === title && video.author_name === channel &&
    src?.split("?")[0] === YOUTUBE + "/embed/" + id;
}

async function collect(source, signal) {
  const xml = await read(YOUTUBE + "/feeds/videos.xml?channel_id=" + source[0], signal, 262144);
  const sets = [];
  for (const row of candidates(xml, source)) {
    if (signal.aborted) break;
    if (await available(row, signal).catch(() => false)) sets.push(row);
  }
  return sets;
}

let cache = { expires: 0, sets: [] };
let pending;
async function refresh() {
  const signal = AbortSignal.timeout(6500);
  const batches = await Promise.all(sources.map(source => collect(source, signal).catch(() => [])));
  const ids = new Set(), titles = new Set();
  const sets = batches.flat().filter(({ id, title }) => {
    const key = title.toLowerCase().replace(/\s+/g, " ");
    if (ids.has(id) || titles.has(key)) return false;
    ids.add(id);
    titles.add(key);
    return true;
  });
  // No stale fallback for a withdrawn video. The built-in catalog stays usable.
  cache = { sets, expires: Date.now() + (sets.length ? 21600 : 900) * 1000 };
}

module.exports = async function handler(req, res) {
  if (!requireMusicApi(req, res, {
    methods: ["GET"], feature: "tv-sets", enabledEnv: "SONIC_TV_SETS_ENABLED",
    defaultEnabled: true, allowGlobalFallback: false, betaAccess: false
  })) return;
  if (Date.now() >= cache.expires) {
    pending ||= refresh().finally(() => { pending = null; });
    await pending;
  }
  const ttl = Math.max(0, Math.floor((cache.expires - Date.now()) / 1000));
  res.setHeader("Cache-Control", "public, max-age=" + Math.min(900, ttl) + ", s-maxage=" + ttl);
  return sendJson(req, res, 200, { sets: cache.sets }, ["GET", "OPTIONS"]);
};
