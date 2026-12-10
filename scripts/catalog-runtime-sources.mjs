import webGenres from "../web-genres.js";

export const WEB_GENRE_CATALOG_SOURCE = webGenres.source;
export const WEB_GENRE_CATALOG_TAGS = webGenres.requiredTags;
export const WEB_GENRE_STYLES = new Map(webGenres.groups.flatMap(group => group.styles).map(style => [style.id, style]));
export const WEB_GENRE_SOURCES = new Map(Array.from(WEB_GENRE_STYLES.values(), style => [style.catalogPath, style.id]));

export const FULL_ON_NIGHT_OPENING_SOURCES = [
  "full_on_night_nightfusion_v70_20261111",
  "full_on_night_sectar_v73_20261111"
];
export const FULL_ON_NIGHT_PUBLISHER_SOURCES = [
  ...FULL_ON_NIGHT_OPENING_SOURCES,
  "full_on_night_revalidated_20261117"
];
export const HOUSE_OPENING_SOURCE = "house_opening_editorial_v31_20261110";
export const TECHNO_OPENING_SOURCE = "techno_opening_editorial_20261207";

export const WEB_ROCK_SUBGENRE_SOURCES = new Map([
  "alternative_rock", "indie_rock", "classic_rock", "hard_rock", "psychedelic_rock", "grunge", "shoegaze", "post_punk"
].map(style => [`data/${style.replaceAll("_", "-")}-web-reviewed-recordings.json`, style]));

export const REVIEWED_DEPTH_SOURCES = new Map([
  "dark_experimental", "dark_progressive", "forest_psy", "full_on", "full_on_morning",
  "hypnotic_techno", "industrial_techno", "peak_time_techno", "progressive_trance",
  "psybreaks", "speedcore", "twilight_psy", "witch_house"
].map(style => [`data/${style}-depth-reviewed-20261208.json`, style]));

export const REVIEWED_PLAYBACK_RECOVERY_SOURCES = new Map([
  ["data/hardgroove-audio-reviewed-20261208.json", "hardgroove_techno"]
]);
export const AUTOMATIC_REVIEWED_CATALOG_SOURCE = "style_depth_reviewed_20261210";
export const AUTOMATIC_REVIEWED_STYLE_SOURCES = new Map(
  ["brazilian_funk", "breakbeat", "breakcore", "dark_experimental", "dark_progressive", "deep_house", "detroit_techno", "drum_and_bass", "dubstep", "ebm", "electro", "experimental_bass", "forest_psy", "frenchcore", "full_on", "full_on_morning", "gabber", "halftime_bass", "hard_techno", "hard_trance", "hardgroove_techno", "hi_tech", "hypnotic_techno", "industrial_techno", "jackin_house", "jungle", "neurofunk", "peak_time_techno", "progressive_psy", "psycore", "raw_techno", "riddim", "schranz", "synthwave", "trance_uplifting", "tribal_techno", "wave"]
    .map(style => [`data/automatic-style-previews/${style}.json`, style])
);
export const REVIEWED_RUNTIME_SOURCES = new Map([
  ...WEB_ROCK_SUBGENRE_SOURCES, ...REVIEWED_DEPTH_SOURCES, ...REVIEWED_PLAYBACK_RECOVERY_SOURCES, ...WEB_GENRE_SOURCES,
  ...AUTOMATIC_REVIEWED_STYLE_SOURCES
]);

export const CATALOG_RUNTIME_SOURCE_FILES = Array.from(new Set([
  "data/web-rock-wave-recordings-v1.json",
  ...WEB_ROCK_SUBGENRE_SOURCES.keys(),
  ...REVIEWED_DEPTH_SOURCES.keys(),
  ...REVIEWED_PLAYBACK_RECOVERY_SOURCES.keys(),
  ...WEB_GENRE_SOURCES.keys(),
  ...AUTOMATIC_REVIEWED_STYLE_SOURCES.keys(),
  "data/electronic_editorial_recordings_v26_20261110.csv",
  "data/full_on_night_recordings_v26_20261110.csv",
  ...FULL_ON_NIGHT_PUBLISHER_SOURCES.map(source => `data/${source}.csv`),
  `data/${HOUSE_OPENING_SOURCE}.csv`,
  `data/${TECHNO_OPENING_SOURCE}.csv`,
  "data/electronic_label_recordings_v25_20261105.csv",
  "data/electronic_artist_diversity_v24_20261105.csv",
  "data/electronic_editorial_v24_20261105.csv",
  "data/electronic_label_v24_20261105.csv",
  "data/curated_diversity_v23_20261105.csv",
  "data/curated_diversity_v22_20261030.csv",
  "data/low_coverage_subgenre_expansion_v21_20260820.csv",
  "data/underrepresented_subgenre_expansion_v18_20260820.csv",
  "data/big_beat_chemical_brothers_v1_20260713.csv",
  "data/psy_festival_lineups_202607_artist_profiles.csv",
  "data/berlin_club_radar_202607_artist_profiles.csv",
  "data/berghain_klubnacht_20260704_artist_profiles.csv",
  "data/datasetlocal_hypnotic_techno_ignez_enrichment_v1_20260705.csv",
  "data/uk_garage_mattik_bridge_v1_20260704.csv",
  "data/indietronica_bridge_enrichment_v1_20260704.csv",
  "data/catalog_playable_focus_club_v17_20260622.csv",
  "data/catalog_playable_depth_v16_20260622.csv",
  "data/electronic_subgenre_expansion_v15_20260621.csv",
  "data/verified_track_expansion_v10.csv",
  "data/verified_track_expansion_v9.csv",
  "data/verified_track_expansion_v8.csv",
  "data/verified_track_expansion_v7.csv",
  "data/verified_track_expansion_v6.csv",
  "data/verified_track_expansion_v5.csv",
  "data/festival_2026_2027_recommendations_20260622.csv",
  "reports/catalog_extra_bulk_local_20260621.rows.json",
  "data/artist_expansion_seeds_v1.csv",
  "data/artist_expansion_seeds_v2.csv",
  "data/artist_expansion_seeds_v3.csv",
  "data/artist_expansion_seeds_v4.csv",
  "data/artist_expansion_seeds_v5.csv",
  "data/artist_expansion_seeds_v6.csv",
  "data/artist_expansion_seeds_v7.csv",
  "data/artist_expansion_seeds_v8.csv",
  "data/artist_expansion_seeds_v9.csv",
  "data/artist_expansion_seeds_v10.csv",
  "data/artist_expansion_seeds_v11.csv",
  "data/artist_expansion_seeds_v12.csv",
  "data/artist_expansion_seeds_v13.csv",
  "data/verified_track_expansion_v1.csv",
  "data/verified_track_expansion_v2.csv",
  "data/verified_track_expansion_v3.csv",
  "data/verified_track_expansion_v4.csv",
  "data/varazslo_absurdus_playable_tracks_20260622.csv",
  "data/moonclipse_astrix_techno_project_20260622.csv",
  "data/club_styles_enrichment_v1_20260620.csv",
  "data/club_styles_enrichment_v2_20260621.csv",
  "data/club_styles_artist_profiles_v2_20260621.csv",
  "data/electronic_subgenre_artist_profiles_v15_20260621.csv",
  "data/michael_bibi_artist_profile_20260621.csv",
  "data/michael_bibi_playable_tracks_20260621.csv",
  "data/psycore_artist_profiles_v4_20260621.csv",
  "data/psycore_artist_profiles_v5_20260621.csv",
  "data/techno_enrichment_v3_20260621.csv",
  "data/techno_enrichment_v4_20260621.csv",
  "data/techno_enrichment_v5_20260621.csv",
  "data/techno_artist_profiles_v3_20260621.csv",
  "data/techno_artist_profiles_v4_20260621.csv",
  "data/hive_festival_2026_artist_profiles.csv",
  "data/cosmic_crew_2026_artist_profiles.csv",
  "data/cosmic_crew_2026_playable_tracks.csv",
  "data/mop_brasil_2026_rage_artist_profiles.csv",
  "data/mop_brasil_2026_rage_playable_tracks.csv",
  "data/pachamama_2026_artist_profiles.csv",
  "data/pachamama_2026_playable_tracks.csv",
  "data/hive_festival_2026_artist_subgenres.csv",
  "data/codex_dataset_pack_v14/tracks.json",
  "data/codex_dataset_pack_v14/tracks.csv",
  "data/codex_dataset_pack_v14/prog_dark_tracks.csv",
  "data/codex_dataset_pack_v14/artists.json",
  "data/codex_dataset_pack_v14/artists.csv",
  "data/codex_dataset_pack_v14/recent_artist_signals.json",
  "data/codex_dataset_pack_v14/data/psytrance_db_v14.jsonl",
  "data/codex_dataset_pack_v14/data/psycore_db_v14.jsonl",
  "data/codex_dataset_pack_v14/psytrance_artist_enriched_bios.csv",
  "data/codex_dataset_pack_v14/psytrance_artist_seed_subset.csv"
]));
