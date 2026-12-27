// Pure matching for the web library. A saved Spotify link can also be a
// search, an artist or a playlist. Only a canonical track link supplies an ID.
const rawId = /^[A-Za-z0-9]{22}$/;
const trackLink = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?track\/([A-Za-z0-9]{22})\/?(?:[?#][^\s]*)?$/i;
const trackUri = /^spotify:track:([A-Za-z0-9]{22})$/i;
const text = value => typeof value === "string" ? value.trim() : "";

export function spotifyTrackId(track) {
  if (!track || track.spotifyVerified === false) return "";
  let id = "";
  for (const link of [track.spotifyTrackUrl, track.spotifyUrl]) {
    const value = text(link);
    const match = trackLink.exec(value) || trackUri.exec(value);
    if (!match) continue;
    if (id && id !== match[1]) return "";
    id = match[1];
  }
  return id;
}

function isrc(value) {
  const code = text(value).replace(/[-\s]/g, "").toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(code) ? code : "";
}

const separator = /\s+(?:feat(?:uring)?\.?|ft\.?|vs\.?|x|&|\+)\s+|\s*,\s*/i;

// Keep titles and artist names inside their own filter, including when a
// restored library contains quotes or control characters. Encode q once at I/O.
function term(value, max) {
  const clean = text(value).replace(/[\s\p{C}"\\:*]+/gu, " ").trim();
  return Array.from(clean).slice(0, max).join("").trim();
}

export function spotifyQuery(track) {
  const title = term(track?.song || track?.title, 130);
  const artist = term(text(track?.artist).split(separator)[0], 90);
  if (!title || !artist) return "";
  const code = isrc(track.isrc || track.recordingIsrc);
  return code ? "isrc:" + code : 'track:"' + title + '" artist:"' + artist + '"';
}

// Preserve version words. "Song (Club Mix)" and "Song - Club Mix" agree,
// while "Song", "Song Live" and "Song - Radio Edit" stay separate.
function key(value) {
  return text(value).normalize("NFKD").toLowerCase()
    .replace(/[\p{M}'’]/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function artistMatches(artist, artists) {
  if (!Array.isArray(artists) || !artists.length) return false;
  const primary = key(artists[0]?.name);
  if (!primary) return false;
  if (key(artist) === primary) return true;
  const credits = artist.split(separator).map(key);
  return credits.length === artists.length && credits.every((credit, i) =>
    credit && credit === key(artists[i]?.name));
}

export function selectSpotifyTrack(track, items) {
  const title = key(track?.song || track?.title);
  const artist = text(track?.artist);
  if (!title || !key(artist) || !Array.isArray(items)) return "";
  const wanted = isrc(track.isrc || track.recordingIsrc);
  let id = "", recording = "";
  for (const item of items) {
    if (typeof item?.id !== "string" || !rawId.test(item.id) ||
        (item.type && item.type !== "track") || item.is_local || item.is_playable === false ||
        item.restrictions?.reason || key(item.name) !== title || !artistMatches(artist, item.artists)) continue;
    const code = isrc(item.external_ids?.isrc);
    if (wanted && code !== wanted) continue;
    // A compilation and a single may represent the same recording. Distinct
    // IDs without a shared ISRC are ambiguous. Do not guess by popularity.
    if (id && item.id !== id && (!code || recording !== code)) return "";
    id ||= item.id;
    recording ||= code;
  }
  return id;
}
