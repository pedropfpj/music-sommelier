import { reviews, reviewPlacement } from "./recording-style-reviews.mjs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CATALOG_RUNTIME_SOURCE_FILES,
  FULL_ON_NIGHT_OPENING_SOURCES,
  FULL_ON_NIGHT_PUBLISHER_SOURCES,
  HOUSE_OPENING_SOURCE,
  TECHNO_OPENING_SOURCE,
  WEB_ROCK_SUBGENRE_SOURCES,
  WEB_GENRE_SOURCES,
  AUTOMATIC_REVIEWED_CATALOG_SOURCE,
  REVIEWED_RUNTIME_SOURCES
} from "./catalog-runtime-sources.mjs";
import { isReviewedWebGenreRow, validateReviewedWebGenreCatalog } from "./web-genre-catalog-validation.mjs";
import { assertStyleCatalogContract } from "./style-catalog-contract.mjs";
import { restoredTitle } from "./apple-swipe-credits.mjs";
import { reviewedAppleSingleTitleDigest } from "./apple-single-title-reviews.mjs";
import { withReviewedAppleDuration } from "./apple-swipe-reviewed-durations.mjs";
import { validateAppleBinding } from "./materialize-apple-swipe-repairs.mjs";
import { verifiedHistoricalAudio } from "./apple-swipe-historical-assets.mjs";
import { reviewedRemixer } from "./apple-swipe-mix-credits.mjs";
import { reviewedPreviewPulse } from "./apple-swipe-rhythm.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outputDir = path.join(rootDir, "data", "runtime-catalog-v1");
const CORE_TRACKS_PER_STYLE = 12;

function token(value = "") {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeStyle(value = "") {
  const raw = token(value);
  const compact = raw.replace(/_/g, "");
  if (!raw) return "";
  if (compact.includes("fullon") && compact.includes("night")) return "full_on_night";
  if (compact.includes("fullon") && compact.includes("morning")) return "full_on_morning";
  if (compact.includes("fullon")) return "full_on";
  if (compact.includes("hitech")) return "hi_tech";
  if (compact.includes("psycore")) return "psycore";
  if (compact.includes("slambient")) return "slambient";
  if (compact.includes("darkexperimental")) return "dark_experimental";
  if (compact.includes("darkprogressive")) return "dark_progressive";
  if (compact.includes("darkpsy")) return "dark_psy";
  if (compact.includes("forest")) return "forest_psy";
  if (compact.includes("progressivepsy")) return "progressive_psy";
  if (compact.includes("acidtechno")) return "acid_techno";
  if (compact.includes("hardtechno")) return "hard_techno";
  if (compact.includes("minimaltechno")) return "minimal_techno";
  if (compact.includes("melodictechno")) return "melodic_techno";
  if (compact.includes("industrialtechno")) return "industrial_techno";
  if (compact.includes("peaktimetechno")) return "peak_time_techno";
  if (compact.includes("deeptechno")) return "deep_techno";
  if (compact.includes("ambienttechno")) return "ambient_techno";
  if (compact.includes("bleeptechno")) return "bleep_techno";
  if (compact.includes("tribaltechno")) return "tribal_techno";
  if (compact.includes("hardgroove")) return "hardgroove_techno";
  if (compact.includes("brokentechno") || compact.includes("basstechno")) return "broken_techno";
  if (compact.includes("drumandbass")) return "drum_and_bass";
  if (compact.includes("liquiddnb")) return "liquid_dnb";
  if (compact.includes("jumpup")) return "jump_up";
  if (compact.includes("ukgarage")) return "uk_garage";
  if (compact.includes("futuregarage")) return "future_garage";
  if (compact.includes("goatrance")) return "goa_trance";
  if (compact.includes("upliftingtrance")) return "trance_uplifting";
  if (compact.includes("psytrance") || compact === "psy") return "psytrance";
  return raw;
}

function parseDelimited(text, delimiter = ",") {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && char === delimiter) {
      row.push(value);
      value = "";
    } else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => String(cell).trim())) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  row.push(value);
  if (row.some((cell) => String(cell).trim())) rows.push(row);
  return rows;
}

function parseCsv(text) {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/).find((line) => line.trim()) || "";
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows = parseDelimited(clean, delimiter);
  if (rows.length < 2) return [];
  const headers = rows[0].map((header, index) => String(header || "").trim() || `column_${index}`);
  return rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, String(cells[index] || "").trim()])));
}

function rowsFromJson(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of ["tracks", "songs", "items", "rows", "artists", "data"]) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return [payload];
}

async function readRows(relativePath) {
  const absolutePath = path.join(rootDir, relativePath);
  const text = await readFile(absolutePath, "utf8");
  if (relativePath.endsWith(".csv")) return parseCsv(text);
  if (relativePath.endsWith(".jsonl")) {
    return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).flatMap((line) => {
      try { return rowsFromJson(JSON.parse(line)); } catch { return []; }
    });
  }
  const payload = JSON.parse(text);
  const reviewedStyle = REVIEWED_RUNTIME_SOURCES.get(relativePath);
  if (!reviewedStyle) return rowsFromJson(payload);
  if (WEB_GENRE_SOURCES.has(relativePath)) return validateReviewedWebGenreCatalog(payload, reviewedStyle, relativePath);
  if (payload?.version !== 1 || payload.style !== reviewedStyle || !Array.isArray(payload.records) || !payload.records.length) {
    throw new Error(`Invalid reviewed catalog: ${relativePath}`);
  }
  return payload.records.map(({ row, proof }) => {
    if (row?.style !== reviewedStyle || proof?.style !== reviewedStyle || !row.recording_id || row.recording_id !== proof.recordingId) {
      throw new Error(`Mismatched reviewed recording: ${relativePath}`);
    }
    return row;
  });
}

function rowFields(row) {
  return new Map(Object.entries(row || {}).map(([key, value]) => [token(key), value]));
}

function valueFrom(fields, aliases) {
  for (const alias of aliases) {
    const value = fields.get(token(alias));
    if (Array.isArray(value)) {
      const joined = value.map((item) => String(item || "").trim()).filter(Boolean).join("|");
      if (joined) return joined;
    }
    if (value && typeof value === "object") continue;
    const clean = String(value ?? "").trim();
    if (clean) return clean;
  }
  return "";
}

const FIELD_ALIASES = {
  universe: ["universe", "universe_slug", "music_universe"],
  style: ["style", "subgenre", "sub_genre", "genre", "primary_genre", "main_style"],
  artist: ["artist", "artist_name", "name", "project", "dj", "act"],
  song: ["song", "track", "track_name", "title", "faixa", "music"],
  label: ["label", "record_label", "release_label", "album", "imprint"],
  bpm: ["bpm_exact", "bpm", "tempo", "tempo_bpm", "track_bpm"],
  preview_url: ["preview_url", "preview", "sample_url", "audio_preview"],
  spotify_track_url: ["spotify_track_url", "spotify_url", "spotify", "spotify_link"],
  youtube_track_url: ["youtube_track_url", "youtube_watch_url", "youtube_video_url", "youtube_url", "youtube"],
  soundcloud_track_url: ["soundcloud_track_url", "soundcloud_permalink", "soundcloud_url", "soundcloud"],
  bandcamp_track_url: ["bandcamp_track_url", "bandcamp_track", "bandcamp_url", "bandcamp"],
  bandcamp_track_id: ["bandcamp_track_id", "bandcamp_id", "bandcamp_embed_id"],
  deezer_track_id: ["deezer_track_id", "deezer_id", "deezerTrackId"],
  cover_art_url: ["cover_art_url", "cover_url", "artwork_url", "image_url"],
  release_date: ["release_date", "released", "date", "year", "ano"],
  duration_sec: ["duration_sec", "duration", "duration_seconds", "track_time", "length", "duracao"],
  artist_country: ["artist_country", "country", "origin_country", "pais", "nacionalidade"],
  city: ["city", "origin_city", "state", "region", "area", "cidade"],
  artist_genre: ["artist_genre", "genre_signal", "genre_tags", "tags"],
  artist_profile_hint: ["artist_profile_hint", "profile_hint", "description", "bio", "source_note"],
  confidence: ["confidence", "catalog_confidence", "verification_confidence"],
  genre_evidence_url: ["genre_evidence_url"],
  source_url: ["source_url", "source_link", "reference_url", "track_url", "track_link"],
  recording_id: ["recording_id"],
  source_tags: ["source_tags", "catalog_tags", "tags"],
  energy: ["energy_band", "energy_profile", "energy"],
  vocals: ["vocals", "vocal_profile"],
  context: ["context", "contexts", "listening_contexts"],
  source: ["source", "source_name", "catalog_source"]
};

export function compactRow(row, sourceFile) {
  const fields = rowFields(row);
  const output = Object.fromEntries(Object.entries(FIELD_ALIASES).map(([key, aliases]) => [key, valueFrom(fields, aliases)]));
  output.universe = token(output.universe);
  if (!output.universe) delete output.universe;
  output.style = normalizeStyle(output.style);
  output.source = output.source || path.basename(sourceFile);
  if (!output.style || !output.artist || !output.song) return null;
  if (!(output.preview_url || output.deezer_track_id || output.bandcamp_track_id || output.bandcamp_track_url || output.soundcloud_track_url || output.youtube_track_url)) return null;
  return Object.fromEntries(Object.entries(output).filter(([, value]) => String(value || "").trim()));
}

export function previewIsCurrent(value, now = Date.now()) {
  if (!value) return false;
  try {
    const url = new URL(value);
    const token = [url.searchParams.get('hdnea'), url.searchParams.get('hdnts'), url.searchParams.get('token'), url.search].filter(Boolean).join('&');
    const expiry = token.match(/(?:^|[~&?])exp=(\d{9,12})(?:$|[~&])/i)?.[1];
    return !expiry || Number(expiry) > Math.floor(now / 1000) + 30;
  } catch { return false; }
}

export function playbackScore(row) {
  return Number(previewIsCurrent(row.preview_url)) * 10 +
    Number(/^\d+$/.test(String(row.bandcamp_track_id || ""))) * 6 +
    Number(/^https:\/\/(?:www\.)?soundcloud\.com\/(?!search(?:[/?]|$))[^/?#]+\/[^/?#]+/i.test(row.soundcloud_track_url || "")) * 5 +
    Number(/^https:\/\/(?:(?:www\.)?youtube\.com\/watch\?[^#]*v=[\w-]{11}(?:[&#]|$)|youtu\.be\/[\w-]{11}(?:[?#]|$))/i.test(row.youtube_track_url || "")) * 4 +
    Number(Boolean(row.deezer_track_id)) * 3 +
    Number(Boolean(row.bpm)) * 2 +
    Number(Boolean(row.cover_art_url));
}

function reviewedRecordingRow(row) {
  if (isReviewedWebGenreRow(row)) return true;
  const source = String(row?.source || "");
  const tags = String(row?.source_tags || "").split(/[;,|]/).map(value => value.trim());
  return [AUTOMATIC_REVIEWED_CATALOG_SOURCE, "style_depth_reviewed_20261208", "web_rock_wave_v1_20261201", "big_beat_editorial_v26_20261110", "full_on_night_recordings_v26_20261110", HOUSE_OPENING_SOURCE, TECHNO_OPENING_SOURCE, ...FULL_ON_NIGHT_PUBLISHER_SOURCES].includes(source) &&
    tags.includes("recording_identity_verified") && /^(?:apple_music|bandcamp):\d+$/.test(row.recording_id || "");
}

export function mergeRows(current, candidate) {
  // A reviewed recording is an atomic provider/version snapshot. Borrowing an
  // older preview or provider ID could silently select a different master.
  if (reviewedRecordingRow(candidate)) return { ...candidate };
  if (reviewedRecordingRow(current)) return { ...current };
  const preferred = playbackScore(candidate) > playbackScore(current) ? candidate : current;
  const secondary = preferred === candidate ? current : candidate;
  return Object.fromEntries(
    Array.from(new Set([...Object.keys(preferred), ...Object.keys(secondary)]))
      .map((key) => [key, preferred[key] || secondary[key]])
  );
}

function fullOnNightOpeningPriority(row) {
  return Number(FULL_ON_NIGHT_OPENING_SOURCES.includes(row.source) &&
    reviewedRecordingRow(row) && previewIsCurrent(row.preview_url));
}

// Accept a tempo only when both original and verified titles explicitly
// identify a single BPM. Never infer it from genre, artist or duration.
export function verifiedTitleBpm(original, repair) {
  if (original.bpm || original.song !== repair.proof?.song) return "";
  const tempo = original.song.match(/ \((\d{2,3})\s*BPM\)$/i);
  if (!tempo || (original.song.match(/bpm\b/gi) || []).length !== 1) return "";
  const value = Number(tempo[1]);
  return value >= 40 && value <= 400 ? String(value) : "";
}

function previewCover(artwork) {
  if (!/^https:\/\/is\d+-ssl\.mzstatic\.com\/image\/thumb\/[A-Za-z0-9._/-]+\/100x100bb\.jpg$/.test(artwork)) {
    throw new Error("Invalid Apple preview cover");
  }
  return artwork.replace(/\/100x100bb\.jpg$/, "/600x600bb.jpg");
}

export function applyDiscoveryPreviewRepair(row, repair) {
  if (!row || row.style !== repair.style || row.artist !== repair.artist || row.song !== repair.song) {
    throw new Error(`Playback repair must match an existing recording: ${repair.style} / ${repair.artist} / ${repair.song}`);
  }
  const { provider, id, recordingUrl, previewUrl } = repair;
  const recording = new URL(recordingUrl);
  const recordingId = `${provider}:${id}`;
  if (recording.protocol !== 'https:' || !/^[1-9]\d*$/.test(id) ||
      (reviewedRecordingRow(row) && row.recording_id !== recordingId)) {
    throw new Error(`Conflicting playback repair identity: ${recordingId}`);
  }
  const artist = repair.creditedArtist || row.artist;
  if (repair.creditedArtist && !artist.split(/[&,]/).some(credit => token(credit) === token(row.artist))) {
    throw new Error(`Official recording credit does not include the catalog artist: ${recordingId}`);
  }
  const evidence = repair.genreEvidenceUrl ? new URL(repair.genreEvidenceUrl) : null;
  if (evidence && (evidence.protocol !== 'https:' || evidence.username || evidence.password || evidence.port || evidence.pathname === '/')) {
    throw new Error(`Invalid genre evidence: ${recordingId}`);
  }
  if (repair.bpm !== undefined && (!evidence || !Number.isFinite(repair.bpm) || repair.bpm <= 0 ||
      (row.bpm && Math.abs(Number(row.bpm) - repair.bpm) > 1))) {
    throw new Error(`Conflicting or unsupported BPM: ${recordingId}`);
  }
  const song = repair.creditedSong || row.song;
  if (repair.creditedSong && (!evidence || provider !== 'apple_music' || !song.startsWith(`${row.song} (`) || !song.endsWith(')'))) {
    throw new Error(`Official release title does not match the catalog track: ${recordingId}`);
  }
  if (repair.reviewedExactEdition && (!evidence || provider !== 'apple_music')) {
    throw new Error(`Missing evidence for reviewed edition: ${recordingId}`);
  }
  const editionTags = repair.reviewedExactEdition
    ? ['reviewed_recording_style_v27', 'recording_identity_verified', 'audio_browser_verified'] : [];
  const verified = {
    ...row,
    artist,
    song,
    recording_id: recordingId,
    source_url: recording.href,
    ...(evidence ? { genre_evidence_url: evidence.href } : {}),
    ...(repair.bpm ? { bpm: String(repair.bpm) } : {}),
    source_tags: [row.source_tags, 'discovery_preview_repair_v1', ...editionTags].filter(Boolean).join(';')
  };
  if (provider === 'apple_music') {
    const preview = new URL(previewUrl);
    if (recording.origin !== 'https://music.apple.com' ||
        (recording.searchParams.get('i') || recording.pathname.split('/').at(-1)) !== id ||
        preview.origin !== 'https://audio-ssl.itunes.apple.com' || preview.search || preview.hash ||
        (!/^\/itunes-assets\/AudioPreview\d+\/.+\.m4a$/.test(preview.pathname) &&
          !verifiedHistoricalAudio(id, previewUrl, repair.proof?.audioSha256)) ||
        !Number.isFinite(Number(row.duration_sec)) || !Number.isFinite(repair.durationSeconds) ||
        Math.abs(Number(row.duration_sec) - repair.durationSeconds) > 2.5) {
      throw new Error(`Unbound Apple audio: ${recordingId}`);
    }
    return { ...verified, preview_url: preview.href };
  }
  const previousUrls = [row.source_url, row.bandcamp_track_url];
  const release = repair.releaseUrl ? new URL(repair.releaseUrl) : null;
  const matchesDuration = Number.isFinite(Number(row.duration_sec)) && Number.isFinite(repair.durationSeconds) &&
    Math.abs(Number(row.duration_sec) - repair.durationSeconds) <= 2.5;
  const matchesRelease = release?.origin === recording.origin && (
    (release.pathname.startsWith('/album/') && (previousUrls.includes(release.href) || matchesDuration)) ||
    (release.href === recording.href && matchesDuration)
  );
  if (provider === 'bandcamp' && recording.hostname.endsWith('.bandcamp.com') && recording.pathname.startsWith('/track/') &&
      (previousUrls.includes(recording.href) || matchesRelease)) {
    return { ...verified, bandcamp_track_id: id, bandcamp_track_url: recording.href };
  }
  throw new Error(`Unbound playback repair: ${recordingId}`);
}

export function selectCoreTracks(rows, limit = CORE_TRACKS_PER_STYLE) {
  // Keep the opening label selections available before the full shard loads.
  const priority = row => {
    if (row.style === "full_on_night" && fullOnNightOpeningPriority(row)) return 3;
    if (row.source === TECHNO_OPENING_SOURCE || row.source === HOUSE_OPENING_SOURCE) return 2;
    return Number(Boolean(row.recording_id && !row.source_tags?.includes("apple_swipe_audio_verified") &&
      previewIsCurrent(row.preview_url)));
  };
  const candidates = rows.slice().sort((a, b) => priority(b) - priority(a));
  const artists = new Map();
  for (const row of candidates) {
    const key = token(row.artist);
    if (!artists.has(key)) artists.set(key, []);
    artists.get(key).push(row);
  }
  const selected = [];
  // Keep each artist's best audio routes first, but give other artists a turn.
  for (let depth = 0; selected.length < limit; depth += 1) {
    let added = false;
    for (const tracks of artists.values()) {
      if (!tracks[depth]) continue;
      selected.push(tracks[depth]);
      added = true;
      if (selected.length === limit) break;
    }
    if (!added) break;
  }
  return selected;
}

export function runtimeCoreTracksForStyle(style, rows) {
  if (new Set([...WEB_ROCK_SUBGENRE_SOURCES.values(), ...WEB_GENRE_SOURCES.values()]).has(style)) return [];
  return selectCoreTracks(rows.filter(row => !row.source_tags?.includes("excluded_style_review") && row.source !== "style_depth_reviewed_20261208" && row.source !== AUTOMATIC_REVIEWED_CATALOG_SOURCE));
}

export function runtimeRowKey(row) {
  const titleKey = [row.style, row.artist, row.song].map(token).join("::");
  // Keep this edition alongside earlier sources for the same artist and title.
  // Native clients can still use the earlier recording after filtering web-only previews.
  if (row.source === AUTOMATIC_REVIEWED_CATALOG_SOURCE &&
      row.source_tags?.split(";").includes("independent_preview_edition") && row.recording_id) {
    return titleKey + "::" + row.recording_id;
  }
  return titleKey;
}

export async function buildRuntimeCatalog() {
  const deduped = new Map();
  let sourceBytes = 0;
  let sourcesRead = 0;
  for (const sourceFile of CATALOG_RUNTIME_SOURCE_FILES) {
    try {
      sourceBytes += (await stat(path.join(rootDir, sourceFile))).size;
      const rows = await readRows(sourceFile);
      sourcesRead += 1;
      for (const row of rows) {
        const compact = compactRow(row, sourceFile);
        if (!compact) continue;
        const key = runtimeRowKey(compact);
        deduped.set(key, deduped.has(key) ? mergeRows(deduped.get(key), compact) : compact);
      }
    } catch (error) {
      if (error?.code !== "ENOENT" || REVIEWED_RUNTIME_SOURCES.has(sourceFile)) throw error;
    }
  }

  const repairs = JSON.parse(await readFile(path.join(rootDir, 'data/web-discovery-preview-repairs-v1.json'), 'utf8'));
  if (repairs.version !== 1 || !Array.isArray(repairs.records)) throw new Error('Invalid discovery playback repairs');
  const beforeAudioRepair = new WeakMap();
  const repairedTracks = new Set();
  for (const repair of repairs.records) {
    const key = `${token(repair.style)}::${token(repair.artist)}::${token(repair.song)}`;
    if (repairedTracks.has(key)) throw new Error(`Duplicate playback repair: ${key}`);
    const fixed = applyDiscoveryPreviewRepair(deduped.get(key), repair);
    if (repair.provider === "apple_music" && repair.artwork) {
      beforeAudioRepair.set(fixed, { ...fixed });
      fixed.cover_art_url = previewCover(repair.artwork);
    }
    const fixedKey = `${token(fixed.style)}::${token(fixed.artist)}::${token(fixed.song)}`;
    if (fixedKey !== key && deduped.has(fixedKey)) throw new Error(`Duplicate corrected recording credit: ${fixedKey}`);
    deduped.delete(key);
    deduped.set(fixedKey, fixed);
    repairedTracks.add(key);
  }

  // Automatic previews replace a legacy playback path on an existing title.
  // The old provider ID is not an identity claim about the Apple edition.
  const bindings = await readFile(path.join(rootDir, "data/web-apple-swipe-repairs-v1.jsonl"), "utf8");
  for (const line of bindings.trim().split("\n").filter(Boolean)) {
    const repair = JSON.parse(line);
    const key = runtimeRowKey(repair);
    const original = withReviewedAppleDuration(deduped.get(key), repair);
    if (repairedTracks.has(key) || !original || reviewedRecordingRow(original)) {
      throw new Error("Conflicting Apple preview binding: " + key);
    }
    validateAppleBinding(original, repair);
    const fixed = applyDiscoveryPreviewRepair(original, repair);
    const pulse = reviewedPreviewPulse(original, repair);
    if (pulse) {
      fixed.apple_preview_pulse = pulse;
      fixed.apple_pulse_review = repair.proof.bindingSha256;
    }
    const singleTitleDigest = reviewedAppleSingleTitleDigest(repair);
    if (singleTitleDigest) fixed.apple_single_title_review = singleTitleDigest;
    delete fixed.deezer_track_id;
    if (repair.genre) fixed.album_keywords = repair.genre;
    if (repair.proof.collaboration) {
      fixed.recording_credit = repair.proof.collaboration.fullCredit;
      // Preserve the history key while showing the exact edition on the card.
      const remixer = reviewedRemixer(repair);
      if (remixer) fixed.recording_remixer = remixer;
      const extendedTitle = repair.proof.selection === "reviewed_complete_credit" &&
        repair.proof.song.toLowerCase().startsWith(original.song.toLowerCase() + " ");
      if (repair.proof.song !== original.song &&
          (extendedTitle || remixer || /\b(?:feat(?:uring)?|ft)\.?\s/i.test(repair.proof.song))) {
        fixed.recording_title = repair.proof.song;
      }
    }
    if (repair.proof.edition?.fullCredit) fixed.recording_credit = repair.proof.edition.fullCredit;
    if (repair.proof.edition?.guest) fixed.recording_credit = original.artist + " feat. " + repair.proof.edition.guest;
    if (repair.proof.selection === "legacy_full_title_exact_album") {
      const { base, guest } = restoredTitle(original, repair.proof.song);
      if (guest) fixed.recording_credit = original.artist + " feat. " + guest;
      if (base !== original.song) fixed.recording_title = base;
    }
    fixed.cover_art_url = previewCover(repair.artwork);
    const tempo = verifiedTitleBpm(original, repair);
    if (tempo) {
      fixed.bpm = tempo;
      fixed.source_tags += ";explicit_title_bpm";
    }
    fixed.source_tags += ";apple_swipe_audio_verified";
    beforeAudioRepair.set(fixed, original);
    deduped.set(key, fixed);
    repairedTracks.add(key);
  }

  for (const review of reviews) {
    const key = runtimeRowKey({ ...review, style: review.from });
    const row = deduped.get(key);
    if (!row) throw new Error("Missing recording for style review: " + key);
    const fixed = reviewPlacement(row, review);
    if (fixed === row) throw new Error("Style review no longer matches its recording: " + key);
    const newKey = runtimeRowKey(fixed);
    if (newKey !== key && deduped.has(newKey)) throw new Error("Duplicate destination: " + newKey);
    deduped.delete(key);
    deduped.set(newKey, fixed);
    if (beforeAudioRepair.has(row)) beforeAudioRepair.set(fixed, beforeAudioRepair.get(row));
  }

  const byStyle = new Map();
  for (const row of deduped.values()) {
    if (!byStyle.has(row.style)) byStyle.set(row.style, []);
    byStyle.get(row.style).push(row);
  }
  const byPlayback = (a, b) => playbackScore(b) - playbackScore(a) ||
    a.artist.localeCompare(b.artist) || a.song.localeCompare(b.song);
  // Style ingestion learns artist seeds in row order. A replacement preview
  // must not move a recording ahead of the sources that established its style.
  for (const rows of byStyle.values()) {
    rows.sort((a, b) => byPlayback(beforeAudioRepair.get(a) || a, beforeAudioRepair.get(b) || b));
  }
  assertStyleCatalogContract([...byStyle.keys()], "Builder must preserve the legacy catalog and ship every configured new style");

  const titleKeys = new Set(Array.from(deduped.values(), row => `${token(row.artist)}::${token(row.song)}`));
  const catalogSummary = {
    titleCount: titleKeys.size,
    styleCount: byStyle.size,
    countingMethod: "distinct_artist_and_title_including_named_versions",
    scope: "bundled_catalog_metadata_not_audio_availability"
  };

  await mkdir(path.join(outputDir, "styles"), { recursive: true });
  const manifest = { version: 1, core: "core.json", catalogSummary, styles: {}, counts: {} };
  const core = [];
  const openingPools = [];
  let runtimeBytes = 0;
  for (const [style, rows] of Array.from(byStyle.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    const fileName = `${token(style)}.json`;
    const payload = `${JSON.stringify(rows)}\n`;
    await writeFile(path.join(outputDir, "styles", fileName), payload);
    runtimeBytes += Buffer.byteLength(payload);
    manifest.styles[style] = `styles/${fileName}`;
    manifest.counts[style] = rows.length;
    // These tracks can only become eligible with their on-demand style proof.
    // Additive and web-only recordings require their on-demand proof before
    // importing; preserve startup's legacy core without guessing new genres.
    // The opening deck still prioritizes the actual available playback routes.
    const ranked = rows.slice().sort(byPlayback);
    const primary = runtimeCoreTracksForStyle(style, ranked);
    core.push(...primary);
    const remaining = ranked.filter(row =>
      row.preview_url?.startsWith("https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview") &&
      row.cover_art_url?.startsWith("https://"));
    openingPools.push({ style, remaining });
  }
  // Keep a small, independently fetchable opening reserve. Use the same
  // source restrictions as core, preferring artists outside the entire
  // primary catalog. Two styles can still share a recording or an audio URL.
  const opening = [];
  const primaryArtists = new Set(core.map(row => token(row.artist)));
  const openingArtists = new Set();
  const previews = new Set(core.map(row => row.preview_url));
  const recordingKey = row => token(row.artist) + "::" + token(row.song);
  const recordings = new Set(core.map(recordingKey));
  for (const { style, remaining } of openingPools) {
    const choices = runtimeCoreTracksForStyle(style, remaining.filter(row =>
      !previews.has(row.preview_url) && !recordings.has(recordingKey(row)) &&
      !openingArtists.has(token(row.artist))));
    const extra = choices.find(row => !primaryArtists.has(token(row.artist))) || choices[0];
    if (extra) {
      openingArtists.add(token(extra.artist));
      previews.add(extra.preview_url);
      recordings.add(recordingKey(extra));
      opening.push(extra);
    }
  }
  const openingPayload = `${JSON.stringify(opening)}\n`;
  await writeFile(path.join(outputDir, "opening.json"), openingPayload);
  runtimeBytes += Buffer.byteLength(openingPayload);
  const corePayload = `${JSON.stringify(core)}\n`;
  await writeFile(path.join(outputDir, "core.json"), corePayload);
  runtimeBytes += Buffer.byteLength(corePayload);
  await writeFile(path.join(outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const indexPath = path.join(rootDir, "index.html");
  let index = await readFile(indexPath, "utf8");
  for (const [id, count] of [["betaCatalogTitlesCount", catalogSummary.titleCount], ["betaCatalogStylesCount", catalogSummary.styleCount]]) {
    const expression = new RegExp(`(<strong id="${id}" data-catalog-count=")[^"]*(">)[^<]*(</strong>)`);
    if (!expression.test(index)) throw new Error(`Missing published catalog count: ${id}`);
    index = index.replace(expression, (_match, prefix, middle, suffix) => `${prefix}${count}${middle}${count.toLocaleString("pt-BR")}${suffix}`);
  }
  await writeFile(indexPath, index);

  const summary = {
    sourcesRead,
    sourceBytes,
    tracks: deduped.size,
    styles: byStyle.size,
    coreTracks: core.length,
    runtimeBytes
  };
  console.log(`Built runtime catalog: ${summary.tracks} tracks, ${summary.styles} styles, ${summary.coreTracks} core tracks.`);
  return summary;
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  await buildRuntimeCatalog();
}
