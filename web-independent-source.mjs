// Only the existing packs with reviewed non-Apple provider editions.
export const reviewedSources = Object.freeze({
  batida: "data/batida-reviewed-recordings.json",
  bleep_techno: "data/bleep-techno-reviewed-recordings.json",
  french_house: "data/french-house-reviewed-recordings.json",
  ...Object.fromEntries([
    "dark_experimental", "dark_progressive", "forest_psy", "full_on", "full_on_morning",
    "hardgroove_techno", "hypnotic_techno", "industrial_techno", "peak_time_techno",
    "progressive_trance", "twilight_psy"
  ].map(style => [style, "data/automatic-style-previews/" + style + ".json"]))
});

function titleKey(value) {
  const folded = value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "");
  return folded.replace(/[^\p{L}\p{N}]+/gu, " ").trim() || folded;
}

export function uniqueTracks(tracks) {
  const ids = new Set();
  const titles = new Set();
  return tracks.filter(track => {
    const key = titleKey(track.artist) + "\n" + titleKey(track.song);
    if (ids.has(track.id) || titles.has(key)) return false;
    ids.add(track.id);
    titles.add(key);
    return true;
  });
}

function evidenceLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      !/(^|\.)(apple\.com|mzstatic\.com)$/i.test(url.hostname) && !/\.(?:m4a|mp3|wav|aac|ogg|flac)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function officialTrack(id, url) {
  if (typeof id !== "string" || typeof url !== "string") return false;
  if (/^bandcamp:[1-9]\d*$/.test(id)) {
    return /^https:\/\/[a-z0-9-]+\.bandcamp\.com\/track\/[a-z0-9_-]+$/i.test(url);
  }
  return /^soundcloud:[1-9]\d*$/.test(id) &&
    /^https:\/\/soundcloud\.com\/(?!search\/|sets\/)[a-z0-9_-]+\/(?!sets$)[a-z0-9_-]+$/i.test(url);
}

// These are release tags, not an inferred style for every song by the artist.
function releaseGenre(proof) {
  if (proof.provider !== "bandcamp" || proof.evidenceBasis !== "exact publisher release tag" ||
      !Array.isArray(proof.publisherTags) || proof.releaseTrackId !== proof.bandcampTrackId ||
      proof.releaseTrackUrl !== proof.recordingUrl || !proof.bandcampAlbumId) return;
  const audio = proof.audioVerification;
  if (audio?.httpStatus !== 206 || audio.mediaError !== null || !(audio.readyState >= 2) ||
      !(audio.currentTimeAfter > audio.currentTimeBefore)) return;
  if (proof.style === "hypnotic_techno" && proof.publisherTags.includes("atmospheric techno") &&
      proof.evidenceKind === "publisher_release_tags") return "atmospheric_techno";
  if (proof.evidenceKind !== "publisher_editorial_compilation") return;
  if (proof.style === "progressive_trance" && proof.publisherTags.includes("classic trance") &&
      String(proof.bandcampAlbumId) === "3028613321") return "classic_trance";
  if (proof.style === "peak_time_techno" && proof.publisherTags.includes("psytechno") &&
      String(proof.bandcampAlbumId) === "841398395") return "psytechno";
}

function reviewedTrack(style, row, proof) {
  if (!row || !proof || !["bandcamp", "soundcloud"].includes(proof.provider) ||
      row.style !== style || proof.style !== style || row.artist !== proof.artist || row.song !== proof.song ||
      typeof row.artist !== "string" || !row.artist.trim() || typeof row.song !== "string" || !row.song.trim() ||
      row.recording_id !== proof.recordingId || row.source_url !== proof.recordingUrl ||
      row.genre_evidence_url !== proof.evidenceUrl || !evidenceLink(proof.evidenceUrl) ||
      (Number(row.bpm) || 0) !== (Number(proof.bpmExact) || 0)) return;
  const tags = new Set(String(row.source_tags || "").split(";"));
  if (tags.has("excluded_style_review") || !tags.has("recording_identity_verified") ||
      !tags.has("audio_browser_verified") || !Array.isArray(proof.requiredTags) ||
      !proof.requiredTags.length || !proof.requiredTags.every(tag => tags.has(tag))) return;
  const { provider, recordingUrl: url, recordingId: id, evidenceUrl: evidence } = proof;
  const trackId = proof[provider + "TrackId"];
  if (!/^[1-9]\d*$/.test(trackId) || id !== provider + ":" + trackId ||
      row[provider + "_track_id"] !== trackId || row[provider + "_track_url"] !== url) return;
  if (!officialTrack(id, url)) return;
  const genre = releaseGenre(proof);
  return { id, artist: row.artist, song: row.song, style, ...(genre && { genre }), url, evidence };
}

export function reviewedTracks(payload) {
  if (payload?.version !== 1 || !Object.hasOwn(reviewedSources, payload.style) || !Array.isArray(payload.records)) return [];
  return uniqueTracks(payload.records.map(record => reviewedTrack(payload.style, record?.row, record?.proof)).filter(Boolean));
}

export const publisherCsv = "data/electronic_artist_diversity_v24_20261105.csv";
export const publisherReport = "reports/public-release-20261105/catalog-v24-evidence.json";
// Only the style keys are needed to populate the menu before the first
// request for a publisher release. The build checks this against the CSV.
export const publisherStyles = new Set([
  "hard_trance", "wave", "breakbeat", "darkwave", "riddim", "trance_uplifting", "brazilian_funk",
  "deep_house", "drum_and_bass", "dubstep", "ebm", "experimental_bass", "halftime_bass",
  "raw_techno", "schranz", "acid_techno", "acid_trance", "ambient_dub", "ambient_house",
  "atmospheric_jungle", "ballroom_vogue_beats", "bassline", "berlin_school", "big_room_techno",
  "brostep", "chicago_house", "chillout", "chillstep", "complextro", "darkstep", "darksynth",
  "deconstructed_club", "disco_house", "edm", "edm_trap", "euphoric_hardstyle", "eurodance",
  "footwork_juke", "funky_house", "future_house", "futurepop", "ghetto_house", "ghettotech", "hard_dance"
]);

// Each recording retains its original style and at most one secondary filter.
// Use the publisher's whole tag, never a substring of the title or an artist tag.
const publisherGenres = [
  ["synthpop", ["synthpop", "synth pop"]],
  ["disco", ["disco"]],
  ["grime", ["grime"]],
  ["hyperpop", ["hyperpop"]],
  ["drone", ["drone"]],
  ["industrial", ["industrial"]]
];

function publisherTrack(row, receipt) {
  if (!receipt || !row || row.status !== "published" || row.confidence !== "high" ||
      row.source !== "electronic_artist_diversity_v24_20261105" || !/^[a-z0-9_]+$/.test(row.style) ||
      typeof row.artist !== "string" || !row.artist.trim() || typeof row.song !== "string" || !row.song.trim() ||
      !["style", "artist", "song", "artist_genre", "source_url", "source", "status", "source_tags",
        "genre_evidence_url", "bandcamp_track_url", "bandcamp_track_id", "duration_sec"]
        .every(key => row[key] === receipt[key])) return;
  const tags = new Set(String(row.source_tags || "").split(";"));
  if (tags.has("excluded_style_review") || !["recording_identity_verified", "publisher_genre_verified",
    "audio_http_checked", "official_bandcamp_player"].every(tag => tags.has(tag))) return;
  const { artist, song, style, bandcamp_track_id: trackId, bandcamp_track_url: url, genre_evidence_url: evidence } = row;
  if (!officialTrack("bandcamp:" + trackId, url) || row.source_url !== url ||
      !/^https:\/\/[a-z0-9-]+\.bandcamp\.com\/album\/[a-z0-9_-]+$/i.test(evidence) ||
      new URL(url).origin !== new URL(evidence).origin) return;
  const check = receipt.evidence;
  if (check?.audioStatus !== 206 || check.audioMediaType !== "audio/mpeg" ||
      !Array.isArray(check.tags) || !check.tags.every(tag => typeof tag === "string")) return;
  const releaseTags = check.tags.map(tag => tag.toLowerCase().trim());
  if (!row.artist_genre || !releaseTags.some(tag => titleKey(tag) === titleKey(row.artist_genre))) return;
  const genre = publisherGenres.find(([, exact]) => exact.some(tag => releaseTags.includes(tag)))?.[0];
  return { id: "bandcamp:" + trackId, artist, song, style, ...(genre && { genre }), url, evidence };
}

export function publisherTracks(rows, report) {
  if (!Array.isArray(rows) || !report?.styles) return [];
  const receipts = new Map();
  for (const [style, batch] of Object.entries(report.styles)) {
    if (!Array.isArray(batch?.accepted)) continue;
    for (const receipt of batch.accepted) {
      if (receipt?.style !== style) continue;
      const id = receipt.bandcamp_track_id;
      receipts.set(id, receipts.has(id) ? null : receipt);
    }
  }
  return uniqueTracks(rows.map(row => publisherTrack(row, receipts.get(row?.bandcamp_track_id))).filter(Boolean));
}
