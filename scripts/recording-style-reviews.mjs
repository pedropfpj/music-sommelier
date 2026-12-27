import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const reviews = JSON.parse(readFileSync(new URL("./recording-style-reviews.json", import.meta.url)));
const styleNames = {
  hardstyle: "Hardstyle", hardstep: "Hardstep", big_room_house: "Big Room House",
  electronic_dance_pop: "Electronic Dance Pop", dubstep: "Dubstep", coldwave: "Coldwave", darkwave: "Darkwave"
};

export function matchesRecording(row, review) {
  if (!row || row.song !== review.song || row.artist !== review.artist ||
      Number(row.duration_sec) !== review.seconds || (row.recording_id && row.recording_id !== review.id)) return false;
  if (review.deezer && row.deezer_track_id !== review.deezer) return false;
  if (review.id.startsWith("deezer:")) return review.id === "deezer:" + row.deezer_track_id;
  try {
    const url = new URL(row.source_url);
    return url.origin === "https://music.apple.com" && review.id === "apple_music:" + url.searchParams.get("i");
  } catch { return false; }
}

// Apply only after each edition has passed the original provider and repair checks.
// Keep excluded entries for saved-library lookups, never as a fallback recommendation.
export function reviewPlacement(row, review) {
  if (row.style !== review.from || !matchesRecording(row, review)) return row;
  if (!review.to) return { ...row, source_tags: [row.source_tags, "excluded_style_review"].filter(Boolean).join(";") };
  if (!styleNames[review.to]) throw new Error("Missing style label for " + review.to);
  const tags = (row.source_tags || "").split(";").filter(tag => tag &&
    tag.toLowerCase().replaceAll(" ", "_") !== review.from && tag !== "curated_artist" && !tag.endsWith("_anchor_artist_depth"));
  const fixed = { ...row, style: review.to, artist_genre: styleNames[review.to], genre_evidence_url: review.evidence,
    source_tags: [review.to, "recording_style_review", ...tags].join(";") };
  delete fixed.artist_profile_hint;
  if (review.vocals) fixed.vocals = review.vocals;
  return fixed;
}

// Compact lookup for stale local data and live imports. No extra HTTP request on startup.
export function clientReviewTable() {
  return reviews.map(({from, to, artist, song, id, deezer}) => [from, to, artist, song, id, ...(deezer ? [deezer] : [])]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes("--sync-client")) {
  const file = new URL("../app.js", import.meta.url);
  const source = readFileSync(file, "utf8");
  const table = /const RECORDING_STYLE_EDITS = \[\n[\s\S]*?\n\];/;
  if (!table.test(source)) throw new Error("Missing recording style table");
  const rows = clientReviewTable().map(r => "  " + JSON.stringify(r)).join(",\n");
  writeFileSync(file, source.replace(table, () => "const RECORDING_STYLE_EDITS = [\n" + rows + "\n];"));
}
